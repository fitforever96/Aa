import type { DesignColumn, DesignPlan, ID } from "../types";
import type { StoryModel } from "../story/resolve";
import { coverPage, drawTitle, drawUnit, MARK_RATIO, masthead, styles, type Ctx, type Piece } from "./draw";
import { Column, shift, type Box, type Op } from "./ops";
import { LABEL, tonesOf, type Tone } from "./plan";
import type { Fonts } from "./type";
import { COVER, MONEY, withoutUnits, type Unit, type UnitKind } from "./units";

/** Turns a plan into pages: measures every line, breaks where a break is allowed, and fills the space. */
export interface PageOut {
  w: number;
  h: number;
  bg: string;
  ops: Op[];
  /** Units with something on this page, in order. */
  ids: ID[];
  label: string;
  /** How far down the page the content reaches, 0 to 1. */
  fill: number;
  /** Columns that end well above the one beside them. */
  holes: Hole[];
}
export interface Hole {
  /** What stands in the short column, and in the tall one beside it. */
  ids: ID[];
  beside: ID[];
  /** Empty height, as a part of the page. */
  gap: number;
  /** Empty area, as a part of the page. */
  area: number;
}
export interface Laid {
  pages: PageOut[];
  /** Type size compared with the normal scale. */
  scale: number;
  dropped: ID[];
  /** More pages than allowed, whatever was tried. */
  over: boolean;
}
export interface LayOptions {
  fonts: Fonts;
  most: number | null;
  /** Amounts may not stand on the first page. */
  priceLater?: boolean;
  image: Ctx["image"];
  /** Pieces already measured, so trying several sizes stays quick on a phone. */
  cache?: Map<string, { title: Box | null; piece: Piece }>;
}

const FORMAT = {
  portrait: { W: 612, H: 792, side: 42, top: 82, foot: 54, u: 1, head: 24, rule: 58, mark: 36 },
  landscape: { W: 1020, H: 660, side: 44, top: 92, foot: 62, u: 1.46, head: 16, rule: 58, mark: 38 },
};
type Format = (typeof FORMAT)["portrait"];

/** A piece of a page with its place in the flow. */
interface Atom {
  box: Box;
  /** Space above it. */
  gap: number;
  /** Must stay on the page of what follows. */
  keep: boolean;
  id: ID;
}

function atomsOf(ids: ID[], units: Map<ID, Unit>, w: number, c: Ctx, top: boolean, wide: boolean, cache: NonNullable<LayOptions["cache"]>): Atom[] {
  const out: Atom[] = [];
  ids.forEach((id, n) => {
    const u = units.get(id);
    if (!u) return;
    const page = top && n === 0 && wide;
    const key = [id, u.title?.text ?? "", w.toFixed(1), c.u.toFixed(4), c.tone, c.pal.bg, page, c.dense ?? 0].join("|");
    let done = cache.get(key);
    if (!done) cache.set(key, (done = { title: drawTitle(u, w, c, page), piece: drawUnit(u, w, c, { lead: page && u.kind === "paragraph" }) }));
    const { title, piece } = done;
    if (!piece.rows.length) return;
    let gap = out.length ? 20 * c.u : 0;
    const put = (box: Box, keep: boolean) => {
      out.push({ box, gap, keep, id });
      gap = 0;
    };
    if (title) put(title, true);
    if (piece.head) put(piece.head, true);
    piece.rows.forEach((r, i) => {
      if (i) gap = piece.gap;
      // A title never stands with a single row under it, and the last row never goes alone.
      put(r, i < piece.rows.length - 1 && (i === 0 || i === piece.rows.length - 2));
    });
  });
  return out;
}

const heightOf = (atoms: Atom[]) => atoms.reduce((n, a) => n + a.gap + a.box.h, 0);
const PAD = 16;

interface Slab {
  h: number;
  max: number;
  ids: ID[];
  /** The columns of a band, when it has more than one. */
  cols?: { h: number; max: number; share: number; ids: ID[] }[];
  draw: (h: number) => Op[];
  /** Tables and text over the full width can go on on the next page. */
  split?: (room: number) => [Slab, Slab] | null;
  /** The same content below each other, when side by side is too tall for a page. */
  apart?: () => Slab[];
}

/** One column: its content, and a colored ground when it has one. */
function column(atoms: Atom[], w: number, tone: Tone, c: Ctx, pad: number, accentTop: boolean): { h: number; max: number; draw: (h: number) => Op[] } {
  const inner = heightOf(atoms);
  const grow = atoms.reduce((n, a) => n + (a.box.stretch ? Math.max(0, a.box.stretch.max - a.box.h) : 0), 0);
  const h = inner + pad * 2;
  return {
    h,
    max: h + grow,
    draw: (H) => {
      const ops: Op[] = [];
      if (tone !== "plain") {
        ops.push({ t: "rect", x: 0, y: 0, w, h: H, fill: c.pal.bg });
        if (accentTop) ops.push({ t: "rect", x: 0, y: 0, w, h: 2.4 * c.u, fill: c.pal.accent });
      }
      let extra = Math.max(0, H - h);
      let y = pad;
      for (const a of atoms) {
        y += a.gap;
        let box = a.box.h;
        let inside = a.box.ops;
        if (a.box.stretch && extra > 0) {
          const more = Math.min(extra, a.box.stretch.max - a.box.h);
          extra -= more;
          box += more;
          inside = a.box.stretch.draw(box);
        }
        ops.push(...shift(inside, pad, y));
        y += box;
      }
      return ops;
    },
  };
}

const ACCENTED = new Set(["callout", "steps", "guarantee", "next", "paragraph"]);

type Cache = NonNullable<LayOptions["cache"]>;

function slabsOf(band: DesignColumn[], units: Map<ID, Unit>, W: number, tones: Record<Tone, Ctx>, gutter: number, top: boolean, cache: Cache): Slab[] {
  const list = band.map((b) => ({ ...b, ids: b.ids.filter((id) => units.has(id)) })).filter((b) => b.ids.length);
  if (!list.length) return [];
  const sum = list.reduce((n, b) => n + b.width, 0);
  const room = W - gutter * (list.length - 1);
  const single = (b: DesignColumn, w: number, first: boolean): Slab => {
    const c = tones[b.tone];
    const pad = b.tone === "plain" ? 0 : PAD * c.u;
    const accent = b.tone === "panel" && ACCENTED.has(units.get(b.ids[0])!.kind);
    const make = (atoms: Atom[]): Slab => {
      const k = column(atoms, w, b.tone, c, pad, accent);
      return {
        ...k,
        ids: [...new Set(atoms.map((a) => a.id))],
        split: (space) => {
          let y = pad * 2;
          let cut = 0;
          for (let i = 0; i < atoms.length; i++) {
            y += atoms[i].gap + atoms[i].box.h;
            if (y > space) break;
            if (i < atoms.length - 1 && !atoms[i].keep) cut = i + 1;
          }
          if (!cut) return null;
          const rest = atoms.slice(cut).map((a, i) => (i ? a : { ...a, gap: 0 }));
          return [make(atoms.slice(0, cut)), make(rest)];
        },
      };
    };
    return make(atomsOf(b.ids, units, w - pad * 2, c, first, w >= W * 0.5, cache));
  };
  if (list.length === 1) return [single(list[0], W, top)];
  const cols = list.map((b, i) => ({ s: single(b, (room * b.width) / sum, top && i === 0), w: (room * b.width) / sum, dark: b.tone === "inverse" || b.tone === "accent" }));
  const h = Math.max(...cols.map((x) => x.s.h));
  // Only pictures take up spare room. A shaded column would just get an empty end.
  const grow = cols.filter((x) => x.s.max > x.s.h).map((x) => x.s.max);
  return [
    {
      h,
      max: grow.length ? Math.max(h, Math.min(...grow, h * 1.25)) : h,
      ids: cols.flatMap((x) => x.s.ids),
      cols: cols.map((x) => ({ h: x.s.h, max: x.s.max, share: x.w / W, ids: x.s.ids })),
      draw: (H) => {
        let x = 0;
        return cols.flatMap((k) => {
          // A dark panel with little in it ends where its text ends, instead of standing half empty.
          const ops = shift(k.s.draw(k.dark && k.s.h < H * 0.72 ? k.s.h : H), x, 0);
          x += k.w + gutter;
          return ops;
        });
      },
      apart: () => list.map((b, i) => single(b, W, top && i === 0)),
    },
  ];
}

/** Text that is read in lines, and tables, need this part of a portrait page when something stands beside them. */
const ROOM: Partial<Record<UnitKind, number>> = { terms: 52, scope: 50, schedules: 54, options: 50, paragraph: 36, checks: 34, steps: 34 };

/**
 * Columns side by side should end at about the same height. The plan says what stands next to what; the
 * line between them moves by a few points, the same way for all bands of a page that share it.
 */
function settle(m: StoryModel, all: Unit[], plan: DesignPlan, o: LayOptions, cache: Cache): DesignPlan {
  const F: Format = FORMAT[plan.orientation];
  const units = new Map(all.map((x) => [x.id, x]));
  const W = F.W - F.side * 2;
  const gutter = 22 * F.u;
  const room = F.H - F.top - F.foot;
  // A landscape page is wider, so a column needs less of it.
  const least = (c: DesignColumn) => Math.max(26, ...c.ids.map((id) => (ROOM[units.get(id)?.kind ?? "cover"] ?? 26) * (F.u > 1 ? 0.82 : 1)));
  return {
    ...plan,
    pages: plan.pages.map((page) => {
      const t = tonesOf(plan, page.inverse);
      const make = (tone: Tone): Ctx => ({ f: o.fonts, u: F.u, pal: t[tone], face: plan.face, titleScale: plan.titleScale, m, image: o.image, tone, dense: 0 });
      const tones = { plain: make("plain"), panel: make("panel"), inverse: make("inverse"), accent: make("accent") };
      const live = page.bands.map((b) => b.map((c) => ({ ...c, ids: c.ids.filter((id) => units.has(id)) })).filter((c) => c.ids.length));
      const lines = new Map<number, number[]>();
      live.forEach((b, i) => {
        if (b.length !== 2) return;
        const at = Math.round((b[0].width / (b[0].width + b[1].width)) * 100);
        const near = [...lines.keys()].find((k) => Math.abs(k - at) <= 3) ?? at;
        lines.set(near, [...(lines.get(near) ?? []), i]);
      });
      const bands = page.bands.slice();
      for (const [at, group] of lines) {
        const lo = Math.max(...group.map((i) => least(live[i][0])));
        const hi = 100 - Math.max(...group.map((i) => least(live[i][1])));
        const from = lo <= hi ? Math.min(hi, Math.max(lo, at)) : (lo / (lo + 100 - hi)) * 100;
        const moved = (i: number, x: number) => [{ ...live[i][0], width: x }, { ...live[i][1], width: 100 - x }];
        const height = (x: number) => group.reduce((n, i) => n + slabsOf(moved(i, x), units, W, tones, gutter, i === 0, cache).reduce((s, k) => s + k.h, 0), 0) / room;
        let best = { x: from, cost: height(from) };
        if (lo < hi)
          for (const d of [-4, 4, -8, 8, -12, 12]) {
            const x = from + d;
            if (x < lo || x > hi) continue;
            const cost = height(x) + Math.abs(d) * 0.0016;
            if (cost < best.cost - 0.004) best = { x, cost };
          }
        for (const i of group) bands[i] = moved(i, best.x);
      }
      return { ...page, bands };
    }),
  };
}

interface Draft {
  label: string;
  inverse: boolean;
  slabs: { slab: Slab; gap: number }[];
  used: number;
  room: number;
  start: number;
  cover?: Box;
  full?: boolean;
}

function attempt(m: StoryModel, units: Unit[], plan: DesignPlan, scale: number, o: LayOptions, merge: boolean, dense: 0 | 1 | 2): Draft[] {
  const F: Format = FORMAT[plan.orientation];
  const map = new Map(units.map((u) => [u.id, u]));
  const u = F.u * scale;
  const contexts = (inverse: boolean): Record<Tone, Ctx> => {
    const t = tonesOf(plan, inverse);
    const make = (tone: Tone): Ctx => ({ f: o.fonts, u, pal: t[tone], face: plan.face, titleScale: plan.titleScale, m, image: o.image, tone, dense });
    return { plain: make("plain"), panel: make("panel"), inverse: make("inverse"), accent: make("accent") };
  };
  const cache = o.cache ?? new Map();
  const W = F.W - F.side * 2;
  const gap = (dense ? 15 : 22) * u;
  const gutter = 22 * u;
  const bottom = F.H - F.foot;
  const out: Draft[] = [];
  const open = (label: string, inverse: boolean): Draft => {
    const d: Draft = { label, inverse, slabs: [], used: 0, room: bottom - F.top, start: F.top };
    out.push(d);
    return d;
  };
  const put = (d: Draft, s: Slab) => {
    const g = d.slabs.length ? gap : 0;
    d.slabs.push({ slab: s, gap: g });
    d.used += g + s.h;
  };
  const left = (d: Draft) => d.room - d.used - (d.slabs.length ? gap : 0);

  plan.pages.forEach((p, n) => {
    const tones = contexts(p.inverse);
    let bands = p.bands;
    let d: Draft;
    if (n === 0 && bands[0]?.[0].ids[0] === COVER) {
      const tone = bands[0][0].tone;
      bands = bands.slice(1).filter((b) => b.some((c) => c.ids.some((id) => map.has(id))));
      if (!bands.length) {
        d = open("", p.inverse);
        d.full = true;
        return;
      }
      const box = masthead(tones[tone], F.W, F.side, tone !== "plain");
      d = { label: "", inverse: p.inverse, slabs: [], used: 0, start: box.h + (tone === "plain" ? 16 : 22) * u, room: 0, cover: box };
      d.room = bottom - d.start;
      out.push(d);
    } else {
      const prev = out.at(-1);
      const sizes = bands.flatMap((b) => slabsOf(b, map, W, tones, gutter, true, cache));
      const need = sizes.reduce((s, x) => s + x.h + gap, 0);
      // A page that would stay mostly empty goes under the one before it.
      const money = !!o.priceLater && out.length === 1 && bands.some((b) => b.some((c) => c.ids.some((id) => MONEY.has(map.get(id)?.kind ?? "cover"))));
      if (merge && !money && prev && !prev.full && prev.inverse === p.inverse && need <= left(prev) + gap) d = prev;
      else d = open(p.label, p.inverse);
    }
    bands.forEach((b, i) => {
      let queue = slabsOf(b, map, W, tones, gutter, i === 0 && !d.slabs.length, cache);
      while (queue.length) {
        const s = queue.shift()!;
        if (s.h <= left(d)) {
          put(d, s);
          continue;
        }
        const parts = left(d) > d.room * 0.16 || !d.slabs.length ? s.split?.(left(d)) : null;
        if (parts) {
          put(d, parts[0]);
          d = open("", p.inverse);
          queue.unshift(parts[1]);
          continue;
        }
        if (d.slabs.length || d.cover) {
          if (s.apart && s.h > bottom - F.top) queue = [...s.apart(), ...queue];
          else {
            // What runs over is named after what it holds: "Visit log" is no title for the price page.
            d = open("", p.inverse);
            // It opens the page now, so its title is drawn as the page's title.
            const again = queue.length || s.apart || i < 0 ? [s] : slabsOf(b, map, W, tones, gutter, true, cache);
            queue = [...(again.length === 1 && again[0].ids.join() === s.ids.join() ? again : [s]), ...queue];
          }
          continue;
        }
        if (s.apart) queue = [...s.apart(), ...queue];
        // Nothing left to break: it is drawn as it is and reported as too long.
        else put(d, s);
      }
    });
  });
  return out.filter((d) => d.full || d.cover || d.slabs.length);
}

/** Empty space costs most, then a changed type size. A last page may end early. */
function costOf(pages: Draft[], scale: number, most: number | null): number {
  const over = most ? Math.max(0, pages.length - most) : 0;
  const spill = pages.filter((d) => d.used > d.room + 0.5).length;
  const empty = pages.reduce((n, d, i) => {
    if (d.full) return n;
    const fill = (d.used + (d.cover?.h ?? 0)) / (d.room + (d.cover?.h ?? 0));
    const want = i === pages.length - 1 && pages.length > 1 ? 0.62 : 0.84;
    return n + Math.max(0, want - fill) ** 1.3 * 10;
  }, 0);
  return over * 1000 + spill * 500 + empty + pages.length * 0.12 + Math.abs(scale - 1) * (scale < 1 ? 7 : 3.4);
}

const DOWN = [1, 0.97, 0.94, 0.91, 0.88];
const UP = [1.03, 1.06, 1.09, 1.12, 1.16, 1.2];
/** What can be left out when a page limit is too tight, least useful first. */
const LEAST = ["sources", "note", "devices", "stats", "bigNumber", "columns", "steps", "checks", "cycle", "paragraph", "callout", "photo"];

export function layout(m: StoryModel, all: Unit[], planned: DesignPlan, opts: LayOptions): Laid {
  const o = { ...opts, cache: opts.cache ?? new Map() };
  const plan = settle(m, all, planned, o, o.cache);
  const gone = new Set<ID>(plan.leftOut);
  const spare = all.filter((u) => !u.must && !gone.has(u.id)).sort((a, b) => b.priority - a.priority || LEAST.indexOf(a.kind) - LEAST.indexOf(b.kind)).map((u) => u.id);
  let best: { d: Draft[]; s: number; cost: number } | null = null;
  const attempts = (dense: readonly (0 | 1 | 2)[]) => {
    const units = withoutUnits(all, gone);
    best = null;
    for (const level of dense)
      for (const merge of [false, true]) {
        let fewest = Infinity;
        for (const s of [...DOWN, ...UP]) {
          const d = attempt(m, units, plan, s, o, merge, level);
          if (s <= 1 && s >= 0.94) fewest = Math.min(fewest, d.length);
          // Larger type fills the pages a document has. It never adds one.
          if (s > 1 && d.length > fewest) break;
          const cost = costOf(d, s, o.most) + (merge ? 0.05 : 0) + level * 0.7;
          if (!best || cost < best.cost - 1e-6) best = { d, s, cost };
        }
      }
    return !o.most || best!.d.length <= o.most;
  };
  // Everything first. When a page limit is too tight, the terms run on in smaller text, then optional
  // pieces are left out one at a time, and last the details the scope already covers.
  while (!attempts([0, 1]) && spare.length) gone.add(spare.shift()!);
  if (o.most && best!.d.length > o.most) attempts([2]);
  const { d, s } = best!;
  return { pages: finish(m, all, plan, d, s, o), scale: s, dropped: [...gone].filter((id) => !plan.leftOut.includes(id)), over: !!o.most && d.length > o.most };
}

// ───────────────────────── Drawing the pages ─────────────────────────

/** A page without a label of its own is named after what matters most on it. */
const TELLING: UnitKind[] = ["prices", "schedules", "scope", "options", "cycle", "devices", "photo", "guarantee", "steps", "columns", "checks", "callout", "terms", "next"];
const pageLabel = (ids: ID[], kinds: Map<ID, UnitKind>) => {
  const kind = TELLING.find((k) => ids.some((id) => kinds.get(id) === k));
  return kind ? LABEL[kind] : "";
};

function finish(m: StoryModel, all: Unit[], plan: DesignPlan, drafts: Draft[], scale: number, o: LayOptions): PageOut[] {
  const F = FORMAT[plan.orientation];
  const u = F.u;
  const units = new Map<ID, number>();
  const kinds = new Map(all.map((x) => [x.id, x.kind]));
  drafts.forEach((d, i) => d.slabs.forEach((s) => s.slab.ids.forEach((id) => units.has(id) || units.set(id, i))));
  const investment = units.get("prices");
  return drafts.map((d, i) => {
    const t = tonesOf(plan, d.inverse).plain;
    const c: Ctx = { f: o.fonts, u, pal: t, face: plan.face, titleScale: plan.titleScale, m, image: o.image, tone: "plain" };
    const ops: Op[] = [];
    if (d.full) return { w: F.W, h: F.H, bg: t.bg, ops: coverPage({ ...c, u: u * Math.min(1.1, Math.max(1, scale)) }, F.W, F.H, F.side), ids: [COVER], label: "", fill: 1, holes: [] };
    let y = d.start;
    if (d.cover) ops.push(...shift(d.cover.ops, F.side, 0));
    const free = Math.max(0, d.room - d.used);
    // Pictures take spare room first, then the space between bands.
    const grow = d.slabs.map((s) => Math.max(0, s.slab.max - s.slab.h));
    const total = grow.reduce((a, b) => a + b, 0);
    const stretch = Math.min(free, total);
    const gaps = d.slabs.length - 1;
    const air = gaps > 0 ? Math.min((free - stretch) / gaps, 15 * u) : 0;
    d.slabs.forEach((s, k) => {
      y += k ? s.gap + air : 0;
      const h = s.slab.h + (total ? (stretch * grow[k]) / total : 0);
      if (s.slab.ids.includes("prices") && investment === i) ops.push({ t: "anchor", x: F.side, y: Math.max(0, y - 20), id: "investment" });
      ops.push(...shift(s.slab.draw(h), F.side, y));
      y += h;
    });
    const ids = [...(d.cover ? [COVER] : []), ...new Set(d.slabs.flatMap((s) => s.slab.ids))];
    // "Reporting" at the top of a page is also its name.
    const own = all.find((x) => x.id === ids[0])?.title?.text ?? "";
    const label = d.label || (own.length <= 22 ? own : "") || pageLabel(ids, kinds);
    furniture(ops, c, F, { label: d.cover ? "" : label, header: !d.cover, page: i + 1, of: drafts.length, investment: investment != null && investment !== i, place: m.address.split(",").slice(-2).join(",").trim() });
    const page = F.H - F.foot - F.top;
    const holes = d.slabs.flatMap(({ slab }) => {
      const tall = slab.cols?.reduce((a, b) => (b.h > a.h ? b : a));
      return (slab.cols ?? []).flatMap((k): Hole[] => {
        const gap = (slab.h - Math.min(slab.h, k.max)) / page;
        return gap > 0.02 ? [{ ids: k.ids, beside: tall!.ids, gap, area: gap * k.share }] : [];
      });
    });
    return { w: F.W, h: F.H, bg: t.bg, ops, ids, label, fill: (y - (d.cover ? 0 : F.top)) / (F.H - F.foot - (d.cover ? 0 : F.top)), holes };
  });
}

/** Running header and footer. */
function furniture(ops: Op[], c: Ctx, F: Format, p: { label: string; header: boolean; page: number; of: number; investment: boolean; place: string }) {
  const s = styles(c);
  const W = F.W - F.side * 2;
  const put = (x: Column, y: number) => ops.push(...shift(x.ops, F.side, y));
  if (p.header) {
    ops.push({ t: "mark", x: F.side, y: F.head, w: F.mark });
    const mid = F.head + (F.mark * MARK_RATIO) / 2;
    const t = { ...s.label, size: 6.7 * c.u };
    if (c.m.customer) ops.push({ t: "rect", x: F.side + F.mark + 10 * c.u, y: mid - 5.5 * c.u, w: 0.7, h: 11 * c.u, fill: c.pal.rule });
    const x = new Column(c.f, W, c.pal.bg);
    x.text(c.m.customer, { ...t, fill: c.pal.ink }, { x: F.mark + 20 * c.u, w: W * 0.6 });
    x.y = 0;
    if (p.label) x.text(p.label, { ...t, align: "right" }, { x: W * 0.5, w: W * 0.5 });
    put(x, mid - (t.size * t.lead) / 2);
    ops.push({ t: "rect", x: F.side, y: F.rule, w: W, h: 0.7, fill: c.pal.rule });
  }
  const f = new Column(c.f, W, c.pal.bg);
  ops.push({ t: "rect", x: F.side, y: F.H - F.foot + 18 * (F.u > 1 ? 1.1 : 1), w: W, h: 0.7, fill: c.pal.rule });
  const small = { ...s.small, size: 7.2 * c.u };
  const line = (text: string, more: object, at: object) => ((f.y = 0), f.text(text, { ...small, ...more }, at));
  line(["Orkin Commercial", p.place].filter(Boolean).join(" / "), {}, { w: W * 0.6 });
  const count = p.of > 1 ? `${String(p.page).padStart(2, "0")} / ${String(p.of).padStart(2, "0")}` : "";
  const cw = c.f.width("00 / 00", { face: "Lato", weight: 700, size: small.size });
  if (count) {
    line(count, { align: "right", weight: 700, fill: c.pal.ink }, { x: W * 0.6, w: W * 0.4 });
    f.rect(W - cw - 22 * c.u, small.size * 0.68, 13 * c.u, 1.3 * c.u, c.pal.accent);
  }
  if (p.investment) line("View investment", { fill: c.pal.ink, weight: 700, align: "right" }, { x: W * 0.4, w: W * 0.6 - cw - 32 * c.u, link: "#investment" });
  put(f, F.H - F.foot + 26 * (F.u > 1 ? 1.12 : 1));
}

// ───────────────────────── Measuring for a plan ─────────────────────────

const SAMPLE: DesignPlan = { orientation: "portrait", backdrop: "#FFFFFF", ink: "#14161A", accent: "#C8102E", highlight: "#C8102E", face: "Lato", titleScale: 2.4, coverPhoto: "", pages: [], leftOut: [] };

/** The part of a page each piece fills, at full and at half width. */
export function measure(m: StoryModel, units: Unit[], orientation: DesignPlan["orientation"], fonts: Fonts, image: Ctx["image"]): Map<ID, { full: number; half: number }> {
  const F: Format = FORMAT[orientation];
  const W = F.W - F.side * 2;
  const room = F.H - F.top - F.foot;
  const c: Ctx = { f: fonts, u: F.u, pal: tonesOf(SAMPLE, false).plain, face: SAMPLE.face, titleScale: SAMPLE.titleScale, m, image, tone: "plain" };
  const map = new Map(units.map((u) => [u.id, u]));
  const cache = new Map();
  const share = (id: ID, w: number) => Math.round((heightOf(atomsOf([id], map, w, c, true, true, cache)) / room) * 100) / 100;
  return new Map(units.map((u) => (u.id === COVER ? [u.id, { full: Math.round((masthead(c, F.W, F.side, true).h / F.H) * 100) / 100, half: 1 }] : [u.id, { full: share(u.id, W), half: share(u.id, (W - 22 * F.u) / 2) }])));
}

/** How full each page of a plan would be at the normal type size. */
export function loadsOf(m: StoryModel, all: Unit[], planned: DesignPlan, o: LayOptions): number[] {
  const plan = settle(m, all, planned, o, o.cache ?? new Map());
  const units = withoutUnits(all, new Set(plan.leftOut));
  return plan.pages.map((page) => {
    const drafts = attempt(m, units, { ...plan, pages: [page] }, 1, o, false, 0);
    if (drafts[0]?.full) return 1;
    return drafts.reduce((n, d) => n + (d.used + (d.cover?.h ?? 0)) / (d.room + (d.cover?.h ?? 0)), 0);
  });
}

/** Which units stand on which page, for "make page two shorter". */
export const pagesOf = (laid: Laid): ID[][] => laid.pages.map((p) => p.ids);
