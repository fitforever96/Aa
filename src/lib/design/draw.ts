import type { StoryBlock } from "../types";
import { NO_SITE } from "../story/hero";
import type { StoryModel } from "../story/resolve";
import { contrast, type Palette } from "./color";
import { aim, imageRatio } from "./image";
import { Column, shift, type Box, type Op } from "./ops";
import type { Fonts, TypeStyle } from "./type";
import type { Unit } from "./units";

/** The site under the customer, unless it says the same or nobody named one. */
const siteOf = (c: Pick<Ctx, "m">) => (c.m.site !== c.m.customer && c.m.site !== NO_SITE ? c.m.site : "");

/** One drawing for each kind of unit, at any width. Everything is measured, nothing is guessed. */
export interface Ctx {
  f: Fonts;
  /** One unit of the type scale in points: body text is 10.2 of them. */
  u: number;
  pal: Palette;
  face: "Lato" | "RobotoCondensed";
  /** Page titles, as a multiple of body text. */
  titleScale: number;
  m: StoryModel;
  image: (id: string) => { src: string; ratio: number; whole?: boolean; focus?: [number, number] } | null;
  tone: "plain" | "panel" | "inverse" | "accent";
  /** For a tight page limit. 1: terms as running text, closer spacing. 2: also without figures and extra detail the scope already covers. */
  dense?: 0 | 1 | 2;
}

/** A unit laid out: rows that may be split between pages, with a head that is repeated when they are. */
export interface Piece {
  head: Box | null;
  rows: Box[];
  gap: number;
}

type Of<K extends StoryBlock["kind"]> = Extract<StoryBlock, { kind: K }>;
const BODY = 10.2;

// ───────────────────────── Type styles ─────────────────────────

export const styles = (c: Ctx) => {
  const { u, pal } = c;
  const lato = (weight: TypeStyle["weight"], size: number, lead: number, fill: string, more: Partial<TypeStyle> = {}): TypeStyle => ({ face: "Lato", weight, size: size * u, lead, fill, ...more });
  const big = (size: number, fill: string, lead = 1.04): TypeStyle => (c.face === "RobotoCondensed" ? { face: "RobotoCondensed", weight: 800, size: size * u * 1.12, lead, fill, track: -0.012 } : { face: "Lato", weight: 900, size: size * u, lead: lead + 0.06, fill, track: -0.018 });
  return {
    body: lato(400, BODY, 1.44, pal.text),
    strong: lato(700, BODY, 1.44, pal.ink),
    lead: lato(400, BODY * 1.2, 1.42, pal.text),
    item: lato(900, BODY * 1.06, 1.32, pal.ink),
    sub: lato(900, BODY * 1.24, 1.26, pal.label),
    small: lato(400, 8.4, 1.42, pal.dim),
    // Small capitals stay readable in print, also when the text around them is set tighter.
    label: { ...lato(900, 7, 1.4, pal.label, { track: 0.14, upper: true }), size: Math.max(7 * u, 6.7) },
    dim: lato(400, 9.2, 1.4, pal.dim),
    title: big(BODY * c.titleScale, pal.ink),
    section: big(BODY * Math.min(1.9, c.titleScale * 0.74), pal.ink),
    cover: big(BODY * c.titleScale * 1.72, pal.ink, 0.98),
    masthead: big(BODY * Math.max(2.5, c.titleScale * 1.14), pal.ink, 1),
    figure: (size: number, fill = pal.ink): TypeStyle => ({ face: "RobotoCondensed", weight: 800, size: size * u, lead: 1.06, fill, track: -0.01 }),
  };
};

const col = (c: Ctx, w: number) => new Column(c.f, w, c.pal.bg);
const one = (b: Box): Piece => ({ head: null, rows: [b], gap: 0 });
/** Lines of a comfortable length: about 95 characters. */
const MEASURE = 45;

// ───────────────────────── Titles ─────────────────────────

/** The heading above a unit. The first one on a page is the page's title. */
export function drawTitle(u: Unit, w: number, c: Ctx, page: boolean): Box | null {
  const s = styles(c);
  if (!u.title && !u.label) return null;
  const x = col(c, w);
  if (u.title) {
    const t = page ? s.title : s.section;
    const wide = Math.min(w, page ? t.size * 19 : t.size * 24);
    x.text(u.title.text, t, { w: wide, balance: true });
    if (u.title.accent.trim()) x.text(u.title.accent, { ...t, fill: c.pal.accent }, { w: wide, balance: true });
    if (u.title.lead.trim()) x.gap(6 * c.u).text(u.title.lead, page ? s.lead : s.body, { w: Math.min(w, s.lead.size * MEASURE) });
    x.gap((page ? 14 : 9) * c.u);
  }
  if (u.label) {
    x.text(u.label, s.label);
    x.gap(6 * c.u);
  }
  return x.box();
}

// ───────────────────────── Shared shapes ─────────────────────────

/** Items side by side, in rows of equal height. */
function grid(c: Ctx, w: number, items: ((w: number) => Column)[], columns: number, gutter: number, gap: number): Piece {
  const cw = (w - gutter * (columns - 1)) / columns;
  const rows: Box[] = [];
  for (let i = 0; i < items.length; i += columns) {
    const set = items.slice(i, i + columns).map((d) => d(cw));
    rows.push({ h: Math.max(...set.map((x) => x.y)), ops: set.flatMap((x, k) => shift(x.ops, k * (cw + gutter), 0)) });
  }
  return { head: null, rows, gap };
}

/** How many items fit next to each other: never a last row with one lonely item if it can be avoided. */
function across(n: number, w: number, min: number, most = 4): number {
  let k = Math.max(1, Math.min(most, n, Math.floor(w / min)));
  while (k > 1 && n % k === 1 && n > k) k--;
  return k;
}

const head = (c: Ctx, w: number, title: string): Box | null => {
  if (!title.trim()) return null;
  const x = col(c, w);
  x.text(title, styles(c).sub, { balance: true });
  return x.gap(8 * c.u).box();
};

// ───────────────────────── Units ─────────────────────────

function paragraph(text: string, w: number, c: Ctx, lead: boolean): Piece {
  const s = styles(c);
  const t = lead ? s.lead : s.body;
  const parts = text.split(/\n{2,}|\n/).map((x) => x.trim()).filter(Boolean);
  const measure = t.size * MEASURE;
  const x = col(c, w);
  const long = w > measure * 1.4 && c.f.wrap(text, measure, t).length >= 5;
  if (!long) {
    parts.forEach((p, i) => x.gap(i ? 6 * c.u : 0).text(p, t, { w: Math.min(w, measure) }));
    return one(x.box());
  }
  // A wide page reads better in two columns.
  const gutter = 24 * c.u;
  const cw = (w - gutter) / 2;
  const lines = parts.flatMap((p, i) => [...(i ? [""] : []), ...c.f.wrap(p, cw, t)]);
  let half = Math.ceil(lines.length / 2);
  if (lines[half] === "") half++;
  const step = t.size * t.lead;
  [lines.slice(0, half), lines.slice(half)].forEach((set, k) => {
    x.y = 0;
    set.forEach((l) => (l ? x.text(l, t, { x: k * (cw + gutter), w: cw * 1.5 }) : x.gap(step * 0.6)));
  });
  x.y = Math.max(half, lines.length - half) * step;
  return one(x.box());
}

function callout(b: Of<"callout">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const bar = c.tone === "plain" ? 15 * c.u : 0;
  const x = col(c, w);
  const inner = Math.min(w - bar, s.body.size * MEASURE * 1.1);
  if (b.title.trim()) x.text(b.title, s.sub, { x: bar, w: inner, balance: true });
  x.gap(6 * c.u).text(b.text, s.body, { x: bar, w: inner });
  if (b.emphasis.trim()) x.gap(6 * c.u).text(b.emphasis, s.strong, { x: bar, w: inner });
  if (bar) x.rect(0, 2 * c.u, 2.6 * c.u, x.y - 4 * c.u, c.pal.accent);
  return one(x.box());
}

/** The three parts of the guarantee, and what governs them. */
function guarantee(b: Of<"callout">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const p = b.items?.length ? checks(b.title, b.items, w, c, true) : callout({ ...b, emphasis: "" }, w, c);
  const at = b.items?.length || c.tone !== "plain" ? 0 : 15 * c.u;
  const x = col(c, w);
  if (b.items?.length && b.text.trim()) {
    x.text(b.text, s.body, { w: Math.min(w, s.body.size * MEASURE) });
    x.gap(4 * c.u);
  }
  if (b.emphasis.trim()) {
    x.text(b.emphasis, s.dim, { x: at, w: Math.min(w - at, s.dim.size * 60) });
    x.gap(3 * c.u);
  }
  x.text("Read about the Orkin commercial guarantee", { ...s.dim, fill: c.pal.label }, { x: at, link: GUARANTEE });
  return { ...p, rows: [...p.rows, x.box()], gap: Math.max(p.gap, 11 * c.u) };
}

function checks(title: string, items: { title: string; body: string }[], w: number, c: Ctx, numbered: boolean): Piece {
  const s = styles(c);
  const k = across(items.length, w, 158 * c.u, items.length === 4 && w > 620 * c.u ? 4 : 3);
  const side = k === 1;
  const cells = items.map((it, i) => (cw: number) => {
    const x = col(c, cw);
    const n = numbered ? s.figure(side ? 17 : 23, c.pal.accent) : null;
    if (side) {
      const inset = numbered ? 30 * c.u : 14 * c.u;
      if (i) x.rule(c.pal.rule, 0.6).gap(8 * c.u);
      const y = x.y;
      if (n) x.text(String(i + 1).padStart(2, "0"), n, { w: inset });
      else x.rect(0, y + 4.6 * c.u, 4.6 * c.u, 4.6 * c.u, c.pal.accent);
      x.y = y;
      x.text(it.title, s.item, { x: inset });
      if (it.body.trim()) x.gap(1.5 * c.u).text(it.body, s.body, { x: inset });
    } else {
      x.rule(numbered ? c.pal.rule : c.pal.accent, numbered ? 0.8 : 1.6, 0, numbered ? cw : 22 * c.u).gap(8 * c.u);
      if (n) x.text(String(i + 1).padStart(2, "0"), n);
      if (n) x.gap(2 * c.u);
      x.text(it.title, s.item);
      if (it.body.trim()) x.gap(3 * c.u).text(it.body, s.body);
    }
    return x;
  });
  return { ...grid(c, w, cells, k, 20 * c.u, (side ? 8 : 16) * c.u), head: head(c, w, title) };
}

const AIM = ["assess", "implement", "monitor"];
function columns(b: Of<"darkColumns">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const letters = b.columns.length === 3 && b.columns.every((x, i) => x.title.toLowerCase().startsWith(AIM[i]));
  const k = across(b.columns.length, w, 150 * c.u);
  const cells = b.columns.map((it) => (cw: number) => {
    const x = col(c, cw);
    if (letters) x.text(it.title[0].toUpperCase(), s.figure(42, c.pal.label));
    else x.rule(c.pal.accent, 1.6 * c.u).gap(8 * c.u);
    x.text(it.title, letters ? { ...s.item, size: s.item.size * 1.15 } : s.item);
    x.gap(3 * c.u).text(it.body, s.body);
    return x;
  });
  return { ...grid(c, w, cells, k, 20 * c.u, 14 * c.u), head: head(c, w, b.title) };
}

function stats(title: string, list: { value: string; label: string }[], w: number, c: Ctx): Piece {
  const s = styles(c);
  const k = across(list.length, w, 88 * c.u);
  if (k < list.length) {
    const cells = list.map((it) => (cw: number) => {
      const x = col(c, cw);
      x.rule(c.pal.rule, 0.8).gap(7 * c.u);
      x.text(it.value, s.figure(fitting(c, it.value, 29, cw)), { w: cw * 1.2 });
      x.gap(2 * c.u).text(it.label, s.small);
      return x;
    });
    return { ...grid(c, w, cells, k, 16 * c.u, 12 * c.u), head: head(c, w, title) };
  }
  // One row under one line. Long values get a wider place.
  const x = col(c, w);
  x.rule(c.pal.rule, 0.8).gap(8 * c.u);
  return { head: head(c, w, title), rows: [{ h: x.y + figures(c, x, list, w, 29), ops: x.ops }], gap: 0 };
}

/** The largest size at which a figure fits its place. */
function fitting(c: Ctx, value: string, size: number, w: number): number {
  const s = styles(c);
  while (size > 9 && c.f.width(value, s.figure(size)) > w) size -= 0.5;
  return size;
}

/** A row of figures with their labels. Returns its height. */
function figures(c: Ctx, x: Column, list: { value: string; label: string }[], w: number, size: number): number {
  const s = styles(c);
  const space = 18 * c.u;
  const need = (n: number) => list.map((i) => Math.max(c.f.width(i.value, s.figure(n)), Math.min(c.f.width(i.label, s.small), 74 * c.u)) + space);
  while (size > 11 && need(size).reduce((a, b) => a + b, 0) - space > w) size -= 0.5;
  const widths = need(size);
  const spare = Math.max(0, w + space - widths.reduce((a, b) => a + b, 0)) / list.length;
  const y = x.y;
  let at = 0;
  let deep = y;
  list.forEach((it, i) => {
    const cw = widths[i] + spare;
    x.y = y;
    x.text(it.value, s.figure(size), { x: at, w: cw * 1.4 });
    x.gap(1.5 * c.u).text(it.label, s.small, { x: at, w: cw - space * 0.6 });
    deep = Math.max(deep, x.y);
    at += cw;
  });
  x.y = deep;
  return deep - y;
}

const bullet = (x: Column, text: string, s: TypeStyle, c: Ctx, at = 0, w?: number) => {
  const y = x.y;
  x.text(text, s, { x: at + 11 * c.u, w: (w ?? x.w - at) - 11 * c.u });
  x.rect(at, y + s.size * 0.62, 4.5 * c.u, 1.3 * c.u, c.pal.accent);
};

function scope(b: Of<"scope">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const wide = w > 400 * c.u;
  const rows = b.cards.map((whole, i) => {
    const card = c.dense === 2 && whole.extra?.length ? { ...whole, bullets: whole.bullets.filter((t) => !whole.extra!.includes(t)) } : whole;
    const x = col(c, w);
    if (i || c.tone === "plain") x.rule(c.pal.rule, 0.8).gap(10 * c.u);
    const top = x.y;
    const left = wide ? w * 0.29 : w;
    x.text(card.title, { ...s.item, size: s.item.size * 1.12 }, { w: left, balance: true });
    x.gap(3 * c.u).text(card.eyebrow, { ...s.small, fill: c.pal.label, weight: 700 }, { w: left });
    const under = x.y;
    const at = wide ? left + 22 * c.u : 0;
    const room = w - at;
    x.y = wide ? top : under + 7 * c.u;
    const two = room > 430 * c.u && card.bullets.length > 3;
    if (!two) card.bullets.forEach((t, k) => (x.gap(k ? 4 * c.u : 0), bullet(x, t, s.body, c, at, room)));
    else {
      const cw = (room - 20 * c.u) / 2;
      const y = x.y;
      const half = Math.ceil(card.bullets.length / 2);
      let deep = y;
      [card.bullets.slice(0, half), card.bullets.slice(half)].forEach((set, n) => {
        x.y = y;
        set.forEach((t, k) => (x.gap(k ? 4 * c.u : 0), bullet(x, t, s.body, c, at + n * (cw + 20 * c.u), cw)));
        deep = Math.max(deep, x.y);
      });
      x.y = deep;
    }
    x.y = Math.max(x.y, under);
    return x.box();
  });
  return { head: null, rows, gap: 12 * c.u };
}

function bigNumber(b: Of<"bigNumber">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const x = col(c, w);
  if (b.title.trim()) x.text(b.title, s.sub);
  let size = 50;
  while (size > 18 && c.f.width(b.value, s.figure(size)) > w * 0.9) size -= 2;
  x.text(b.value, s.figure(size, c.pal.accent));
  x.text(b.caption, s.strong);
  x.gap(4 * c.u).text(b.text, s.body, { w: Math.min(w, s.body.size * MEASURE) });
  return one(x.box());
}

function photo(b: Of<"photo">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const img = c.image(b.assetId);
  const words = col(c, w);
  if (b.finding.trim()) words.gap(7 * c.u).text(b.finding, s.strong, { w: Math.min(w, s.body.size * MEASURE) });
  const caption = [b.caption.trim(), img?.whole ? c.m.planNote : ""].filter(Boolean).join(" ");
  if (caption) words.gap(b.finding.trim() ? 2 * c.u : 7 * c.u).text(caption, s.small, { w: Math.min(w, s.small.size * 52) });
  if (!img) return one(words.box());
  if (img.whole) {
    // A plan is a drawing: all of it, on white, with a thin line around it.
    const h = Math.min(w / img.ratio, 470 * c.u);
    const pw = h * img.ratio;
    return one({ h: h + words.y, ops: [{ t: "rect", x: 0, y: 0, w: pw, h, fill: c.pal.rule }, { t: "rect", x: 0.7, y: 0.7, w: pw - 1.4, h: h - 1.4, fill: "#FFFFFF" }, { t: "image", x: 0.7, y: 0.7, w: pw - 1.4, h: h - 1.4, src: img.src, fx: 0.5, fy: 0.5 }, ...shift(words.ops, 0, h)] });
  }
  const draw = (h: number): Op[] => [{ t: "image", x: 0, y: 0, w, h: h - words.y, src: img.src, ...aim(img.ratio, w, h - words.y, img.focus ?? [0.5, 0.5]) }, ...shift(words.ops, 0, h - words.y)];
  // Tall pictures are cropped, and a picture over the whole width stays a band.
  const natural = Math.min(w * (w > 420 * c.u ? 0.5 : 0.95), Math.max(w * 0.36, w / img.ratio));
  const h = natural + words.y;
  return one({ h, ops: draw(h), stretch: { min: w * 0.32 + words.y, max: natural * 1.3 + words.y, draw } });
}

interface Charge {
  label: string;
  basis: string;
  text: string;
  amount: string;
}
/** Rows with the amount on the right. One charge on its own is shown large. */
function charges(list: Charge[], w: number, c: Ctx, title: string, note: string, totals: Charge[] = []): Piece {
  const s = styles(c);
  const rows: Box[] = [];
  if (list.length === 1 && !totals.length) {
    const [it] = list;
    const x = col(c, w);
    const beside = w > 300 * c.u;
    const size = fitting(c, it.amount, 42, w);
    const fig = s.figure(size, c.pal.ink);
    const used = c.f.width(it.amount, fig);
    x.text(it.amount, fig, { w: w * 1.2 });
    const at = beside ? used + 14 * c.u : 0;
    if (beside) x.y = (size * c.u * 1.06 - (s.item.size * 1.32 + s.dim.size * 1.4)) / 2 + 1.5 * c.u;
    x.text(it.label, s.item, { x: at });
    x.text(it.basis, s.dim, { x: at });
    x.y = Math.max(x.y, size * c.u * 1.06);
    if (it.text) x.gap(4 * c.u).text(it.text, s.body, { w: Math.min(w, s.body.size * MEASURE) });
    rows.push(x.box());
  } else {
    const amount = (t: string): TypeStyle => ({ ...s.figure(15.5), track: 0, fill: t ? c.pal.ink : c.pal.dim, align: "right" });
    const aw = Math.max(...[...list, ...totals].map((i) => c.f.width(i.amount, amount(i.amount)))) + 6 * c.u;
    const wide = w > 380 * c.u;
    const middle = wide ? Math.min(150 * c.u, w * 0.26) : 0;
    list.forEach((it) => {
      const x = col(c, w);
      x.rule(c.pal.rule, 0.8).gap(7.5 * c.u);
      const top = x.y;
      const lw = w - aw - 14 * c.u - (wide ? middle + 14 * c.u : 0);
      x.text(it.label, s.item, { w: lw });
      if (it.text) x.gap(1 * c.u).text(it.text, s.dim, { w: lw });
      if (!wide) x.text(it.basis, s.dim, { w: lw });
      let deep = x.y;
      if (wide) {
        x.y = top + 0.6 * c.u;
        x.text(it.basis, s.dim, { x: w - aw - 14 * c.u - middle, w: middle });
        deep = Math.max(deep, x.y);
      }
      x.y = top - 1.6 * c.u;
      x.text(it.amount, amount(it.amount), { x: w - aw, w: aw });
      x.y = Math.max(deep, x.y);
      rows.push(x.gap(7.5 * c.u).box());
    });
    totals.forEach((it) => {
      const x = col(c, w);
      const fill = c.pal.panel;
      const h = 26 * c.u;
      x.rect(0, 2 * c.u, w, h, fill);
      x.y = 2 * c.u + (h - s.item.size * 1.32) / 2;
      x.text(it.label, s.item, { x: 10 * c.u, w: w * 0.6, on: fill });
      x.y = 2 * c.u + (h - 15.5 * c.u * 1.06) / 2;
      x.text(it.amount, { ...amount(it.amount), fill: c.pal.label }, { x: w * 0.5, w: w * 0.5 - 10 * c.u, on: fill });
      x.y = h + 4 * c.u;
      rows.push(x.box());
    });
  }
  if (note) {
    const x = col(c, w);
    if (list.length > 1) x.rule(c.pal.rule, 0.8);
    x.gap(8 * c.u).text(note, s.dim, { w: Math.min(w, s.dim.size * 52) });
    rows.push(x.box());
  }
  return { head: title ? head(c, w, title) : null, rows, gap: 0 };
}

function terms(b: Of<"twoLists">, w: number, c: Ctx): Piece {
  const s = styles(c);
  const lists = [b.left, b.right].filter((l) => l.items.length);
  const list = (l: (typeof lists)[number]) => (cw: number) => {
    const x = col(c, cw);
    if (c.dense) {
      x.text(l.title, s.label);
      x.gap(3 * c.u).text(l.items.join(" "), { ...s.small, fill: c.pal.text });
      return x;
    }
    x.text(l.title, s.sub, { balance: true });
    x.gap(6 * c.u);
    l.items.forEach((t, i) => {
      if (i) x.gap(4.5 * c.u).rule(c.pal.rule, 0.6).gap(4.5 * c.u);
      x.text(t, s.body);
    });
    return x;
  };
  const gutter = (c.dense ? 24 : 26) * c.u;
  // Sentences need room: in a narrow column the lists stand below each other.
  if (lists.length < 2 || w <= (c.dense ? 330 : 390) * c.u) return grid(c, w, lists.map(list), 1, gutter, (c.dense ? 10 : 16) * c.u);
  // The longer list gets the wider column, so both end at about the same height.
  const room = w - gutter;
  const pick = [0.34, 0.38, 0.42, 0.46, 0.5, 0.54, 0.58, 0.62, 0.66].map((share) => ({ share, h: Math.max(list(lists[0])(room * share).y, list(lists[1])(room * (1 - share)).y) })).sort((a, b) => a.h - b.h || Math.abs(a.share - 0.5) - Math.abs(b.share - 0.5))[0];
  return one({ h: pick.h, ops: [...list(lists[0])(room * pick.share).ops, ...shift(list(lists[1])(room * (1 - pick.share)).ops, room * pick.share + gutter, 0)] });
}

function next(text: string, w: number, c: Ctx): Piece {
  const s = styles(c);
  const x = col(c, w);
  const rep = c.m.preparedBy[0];
  const wide = w > 430 * c.u && !!rep;
  const cw = wide ? w * 0.6 : w;
  x.text("Next step", s.label);
  x.gap(5 * c.u).text(text.replace(/^next step:\s*/i, "").replace(/^./, (l) => l.toUpperCase()), { ...s.lead, weight: 700, fill: c.pal.ink }, { w: Math.min(cw, s.lead.size * 36) });
  if (rep) {
    const under = x.y;
    const at = wide ? cw + 26 * c.u : 0;
    x.y = wide ? 0 : under + 11 * c.u;
    if (wide) x.text("Your contact", s.label, { x: at });
    if (wide) x.gap(5 * c.u);
    x.text(rep.name, s.item, { x: at });
    x.text(rep.title, s.dim, { x: at });
    if (rep.phone) x.text(rep.phone, s.dim, { x: at, link: `tel:${rep.phone.replace(/[^\d+]/g, "")}` });
    if (rep.email) x.text(rep.email, s.dim, { x: at, link: `mailto:${rep.email}` });
    x.y = Math.max(x.y, under);
  }
  return one(x.box());
}

const circle = (x: number, y: number, r: number) => `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0Z`;
const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
/** The route: one dot for each device, filled in at the visit that checks it. */
function cycle(u: Unit, w: number, c: Ctx): Piece {
  const s = styles(c);
  const r = u.routes![0];
  const groups = r.coverage.groups;
  const per = r.coverage.cycle.match(/^once per month$/) ? " visit each month" : " visit";
  const k = groups.length <= 3 || w > 560 * c.u ? groups.length : Math.ceil(groups.length / 2);
  const cells = groups.map((n, g) => (cw: number) => {
    const x = col(c, cw);
    const before = groups.slice(0, g).reduce((a, b) => a + b, 0);
    const title = (i: number) => `${ORDINAL[i] ?? i + 1}${per}`;
    // One of the labels may need two lines. The rows of dots still start side by side.
    const heights = groups.map((_, i) => {
      const probe = col(c, cw);
      probe.text(title(i), s.label);
      return probe.y;
    });
    x.text(title(g), s.label);
    x.y = Math.max(x.y, ...heights);
    x.gap(2 * c.u).text(`${n.toLocaleString("en-US")} ${r.short}`, { ...s.figure(18), track: 0 });
    x.gap(5 * c.u);
    // Dots fill the width and stay between 3 and 7 units wide.
    const step = Math.max(6.2 * c.u, Math.min(12 * c.u, Math.sqrt((cw * 82 * c.u) / r.total)));
    const room = Math.floor(cw / step);
    // Whole rows for each group, when the numbers allow it.
    const across = Array.from({ length: Math.ceil(room / 2) }, (_, i) => room - i).find((a) => groups.every((g) => g % a === 0)) ?? room;
    const dot = step * 0.33;
    const on: string[] = [];
    const off: string[] = [];
    for (let i = 0; i < r.total; i++) (i >= before && i < before + n ? on : off).push(circle((i % across) * step + dot, Math.floor(i / across) * step + dot, dot));
    const h = Math.ceil(r.total / across) * step;
    x.ops.push({ t: "path", x: 0, y: x.y, w: cw, h, vw: cw, vh: h, d: off.join(""), fill: c.pal.rule }, { t: "path", x: 0, y: x.y, w: cw, h, vw: cw, vh: h, d: on.join(""), fill: c.pal.accent });
    x.gap(h);
    return x;
  });
  const p = grid(c, w, cells, k, 22 * c.u, 14 * c.u);
  const note = col(c, w);
  note.gap(7 * c.u).text(`Each dot is one ${r.noun.replace(/s$/, "")}. Red dots are checked at that visit. Which ones belong to each group is agreed on site.`, s.small, { w: Math.min(w, s.small.size * 60) });
  return { ...p, head: head(c, w, `How the ${r.total.toLocaleString("en-US")} ${r.short} take turns`), rows: [...p.rows, note.box()], gap: 4 * c.u };
}

/** Every type of device with its count, where it stands and how often it is checked. */
function devices(u: Unit, w: number, c: Ctx): Piece {
  const s = styles(c);
  // Whether devices are new is printed only when somebody said so.
  const state = (r: NonNullable<Unit["routes"]>[number]) => r.lines.every((e) => e.status) && [r.existing && (r.existing === r.total ? "On site today" : `${r.existing} on site`), r.added && (r.added === r.total ? "New" : `${r.added} new`), r.replaced && `${r.replaced} replaced`].filter(Boolean).join(", ");
  const rows = u.routes!.map((r) => {
    const x = col(c, w);
    x.rule(c.pal.rule, 0.8).gap(7 * c.u);
    const top = x.y;
    const n = { ...s.figure(19), track: 0 };
    x.text(r.total.toLocaleString("en-US"), n, { w: 60 * c.u });
    const deep = x.y;
    x.y = top + 3 * c.u;
    x.text(r.noun.replace(/^./, (l) => l.toUpperCase()), s.item, { x: 52 * c.u });
    x.text([r.location === "interior" ? "Inside" : "Outside", state(r), r.coverage.rotates ? `${Math.round(r.coverage.perVisit)} at each visit` : "all at each visit"].filter(Boolean).join(" · "), s.dim, { x: 52 * c.u });
    x.y = Math.max(x.y, deep);
    return x.gap(6 * c.u).box();
  });
  return { head: head(c, w, "Equipment on this program"), rows, gap: 0 };
}

function schedules(w: number, c: Ctx): Piece {
  const s = styles(c);
  const rows: Box[] = [];
  c.m.schedules.forEach((sch, si) => {
    const cols = [["Property", 0.44], ["Units", 0.13], ["Rot./mo.", 0.14], ["Apts/visit", 0.14], [sch.rateLabel, 0.15]] as const;
    const top = col(c, w);
    if (si) top.gap(14 * c.u);
    top.text(`Schedule ${sch.code}: ${sch.title}`, s.sub);
    top.gap(6 * c.u);
    const y = top.y;
    let at = 0;
    cols.forEach(([t, share], i) => {
      top.y = y;
      top.text(t, { ...s.label, align: i ? "right" : "left" }, { x: at, w: w * share });
      at += w * share;
    });
    rows.push(top.gap(4 * c.u).box());
    sch.rows.forEach((r) => {
      const x = col(c, w);
      x.rule(c.pal.rule, 0.6).gap(4.5 * c.u);
      const line = x.y;
      x.text(r.name, s.strong, { w: w * 0.44 });
      if (r.address) x.text(r.address, s.small, { w: w * 0.44 });
      const deep = x.y;
      let left = w * 0.44;
      [r.units, r.rot, r.apv, r.rate].forEach((v, i) => {
        const cw = w * cols[i + 1][1];
        x.y = line;
        if (v) x.text(v, { ...(i === 3 ? s.strong : s.body), align: "right" }, { x: left, w: cw });
        left += cw;
      });
      x.y = Math.max(deep, x.y);
      rows.push(x.gap(4.5 * c.u).box());
    });
  });
  return { head: null, rows, gap: 0 };
}

const GUARANTEE = "https://www.orkin.com/commercial/about/orkin-guarantee";

export interface Drawn {
  lead?: boolean;
}
export function drawUnit(u: Unit, w: number, c: Ctx, o: Drawn = {}): Piece {
  const s = styles(c);
  const b = u.blocks[0];
  if (u.kind === "cycle") return cycle(u, w, c);
  if (u.kind === "devices") return devices(u, w, c);
  if (!b) return { head: null, rows: [], gap: 0 };
  if (u.kind === "next") return next(b.kind === "paragraph" ? b.text : "", w, c);
  switch (b.kind) {
    case "paragraph":
      return paragraph(b.text, w, c, !!o.lead);
    case "callout": {
      if (u.kind !== "guarantee") return callout(b, w, c);
      return guarantee(b, w, c);
    }
    case "checks":
      return checks(b.title, b.items, w, c, false);
    case "steps":
      return checks(b.title, b.items, w, c, true);
    case "darkColumns":
      return columns(b, w, c);
    case "stats":
      return stats(b.title, b.stats, w, c);
    case "scope":
      return scope(b, w, c);
    case "bigNumber":
      return bigNumber(b, w, c);
    case "photo":
      return photo(b, w, c);
    case "priceStrip":
      {
        const rows = (total: boolean) => b.items.flatMap((i) => { const amount = !!i.total === total ? c.m.price(i.price) : null; return amount ? [{ label: i.label, basis: i.caption, text: "", amount }] : []; });
        return charges(rows(false), w, c, u.title ? "" : "Investment", b.note ?? "", rows(true));
      }
    case "charge":
      return charges(u.blocks.flatMap((x) => (x.kind === "charge" ? [{ label: x.title, basis: x.priceLabel.replace(/^\s*\/\s*/, "per ") || "Optional", text: x.text, amount: c.m.price(x.price) ?? "" }] : [])), w, c, u.title ? "" : "Optional services", "");
    case "twoLists":
      return terms(b, w, c);
    case "schedules":
      return schedules(w, c);
    case "note":
      return paragraph(b.text, w, { ...c, pal: { ...c.pal, text: c.pal.dim } }, false);
    case "sources": {
      const x = col(c, w);
      x.text("Technical basis", s.label);
      x.gap(4 * c.u);
      b.items.forEach((t, i) => x.text(`${i + 1}. ${t}`, s.small));
      return one(x.box());
    }
    default:
      return { head: null, rows: [], gap: 0 };
  }
}

// ───────────────────────── Cover ─────────────────────────

const mark = (x: number, y: number, w: number): Op => ({ t: "mark", x, y, w });
export const MARK_RATIO = 82.1 / 164.1;

/** The words of the cover. A tagline written as a sentence is the headline; a list of methods is not. */
export function coverWords(m: StoryModel) {
  const said = m.hero.tagline.trim();
  const headline = said && !said.includes("|") ? said : m.hero.subtitle || m.programTitle;
  return { headline, program: headline === m.hero.subtitle ? "" : m.hero.subtitle, label: m.hero.eyebrow, methods: said.includes("|") ? said.split("|").map((x) => x.trim()).filter(Boolean).join("  /  ") : "" };
}

/** A cover on a page of its own. */
export function coverPage(c: Ctx, W: number, H: number, margin: number): Op[] {
  const s = styles(c);
  const words = coverWords(c.m);
  const img = c.m.coverImage ? { src: c.m.coverImage, ratio: imageRatio(c.m.coverImage) ?? 1.5 } : null;
  const wide = W > H;
  const ops: Op[] = [];
  const room = img && wide ? W * 0.56 - margin : wide ? W * 0.62 - margin : W - margin * 2;
  if (img && wide) ops.push({ t: "image", x: W * 0.44, y: 0, w: W * 0.56, h: H, src: img.src, ...aim(img.ratio, W * 0.56, H, c.m.coverFocus) }, { t: "fade", x: W * 0.44 - 1, y: 0, w: W * 0.34, h: H, color: c.pal.bg, from: "left", strength: 1 });
  if (img && !wide) ops.push({ t: "image", x: 0, y: 0, w: W, h: H * 0.46, src: img.src, ...aim(img.ratio, W, H * 0.46, c.m.coverFocus) }, { t: "fade", x: 0, y: H * 0.26, w: W, h: H * 0.2 + 1, color: c.pal.bg, from: "bottom", strength: 1 });
  const mw = 78 * c.u;
  ops.push(mark(margin, img && !wide ? H * 0.46 + 6 * c.u : margin, mw));
  const x = new Column(c.f, room, c.pal.bg);
  const rule = 20 * c.u;
  x.rect(0, 4.4 * c.u, rule, 1.6 * c.u, c.pal.accent);
  x.text(words.label, s.label, { x: rule + 9 * c.u });
  x.gap(13 * c.u).text(words.headline, s.cover, { balance: true });
  if (words.program) x.gap(12 * c.u).text(words.program, { ...s.lead, weight: 700, fill: c.pal.label });
  const top = wide ? H * 0.3 : img ? H * 0.46 + 66 * c.u : H * 0.26;
  ops.push(...shift(x.ops, margin, top));
  const y = new Column(c.f, room, c.pal.bg);
  y.text(c.m.customer, { ...s.item, size: 16 * c.u });
  y.text([siteOf(c), c.m.address].filter(Boolean).join(", "), s.dim);
  const rep = c.m.preparedBy[0];
  y.gap(9 * c.u).text([rep && `Prepared by ${rep.name}`, rep?.title].filter(Boolean).join(", "), s.dim);
  y.text(c.m.dateLabel, s.dim);
  ops.push(...shift(y.ops, margin, H - margin - y.y));
  // Without a photo the key figures carry the right side of the page.
  if (!img && c.m.hero.stats.length > 1) {
    const w = wide ? W * 0.2 : W - margin * 2;
    if (wide) {
      const z = new Column(c.f, w, c.pal.bg);
      c.m.hero.stats.forEach((st, i) => {
        if (i) z.gap(13 * c.u);
        z.rule(c.pal.rule, 0.9).gap(9 * c.u);
        let size = 34;
        while (size > 14 && c.f.width(st.value, s.figure(size)) > w) size -= 1;
        z.text(st.value, s.figure(size), { w: w * 1.2 });
        z.text(st.label, s.dim);
      });
      ops.push(...shift(z.ops, W - margin - w, H - margin - z.y));
    } else {
      const g = stats("", c.m.hero.stats, w, c).rows;
      const h = g.reduce((n, r) => n + r.h, 0);
      let at = Math.max(top + x.y + 26 * c.u, H - margin - y.y - 34 * c.u - h);
      for (const r of g) (ops.push(...shift(r.ops, margin, at)), (at += r.h));
    }
  }
  return ops;
}

/** The cover when it shares the first page: a band across the top. `bleed` is how far it reaches past the margins. */
export function masthead(c: Ctx, W: number, margin: number, filled: boolean): Box {
  const s = styles(c);
  const words = coverWords(c.m);
  const w = W - margin * 2;
  const img = c.m.coverImage;
  const pw = img ? W * 0.36 : 0;
  const room = img ? w - pw + margin - 22 * c.u : w;
  const x = new Column(c.f, room, c.pal.bg);
  const mw = 60 * c.u;
  x.gap((c.dense ? 20 : 26) * c.u);
  const top = x.y;
  x.ops.push(mark(0, top, mw));
  const rep = c.m.preparedBy[0];
  const lines = [rep ? `Prepared by ${rep.name}` : "", c.m.dateLabel].filter(Boolean);
  if (!img) lines.forEach((t, i) => ((x.y = top + 4 * c.u + i * s.small.size * 1.42), x.text(t, { ...s.small, align: "right" }, { x: w * 0.5, w: w * 0.5 })));
  x.y = top + mw * MARK_RATIO + (c.dense ? 12 : 17) * c.u;
  x.rect(0, x.y + 4.2 * c.u, 16 * c.u, 1.5 * c.u, c.pal.accent);
  x.text(words.label, s.label, { x: 24 * c.u });
  x.gap(6 * c.u).text(words.headline, s.masthead, { w: Math.min(room, s.masthead.size * 17), balance: true });
  x.gap(7 * c.u).text(c.m.customer, { ...s.lead, weight: 700, fill: c.pal.ink });
  // "Rodent control at the transit garage · Transit garage" says it twice.
  const site = siteOf(c);
  x.text([words.program, words.program.toLowerCase().includes(site.toLowerCase()) ? "" : site, c.m.address].filter(Boolean).join("  ·  "), s.dim);
  if (img) x.text(lines.join("  ·  "), s.dim);
  if (c.m.hero.stats.length > 1 && c.dense !== 2) {
    x.gap(13 * c.u);
    figures(c, x, c.m.hero.stats, room, 19);
  }
  x.gap((filled ? 20 : 14) * (c.dense ? 0.75 : 1) * c.u);
  const h = x.y;
  const back: Op[] = filled ? [{ t: "rect", x: -margin, y: 0, w: W, h, fill: c.pal.bg }] : [{ t: "rect", x: 0, y: h - 0.9, w: img ? room : w, h: 0.9, fill: c.pal.rule }];
  const pic: Op[] = img ? [{ t: "image", x: W - margin - pw, y: 0, w: pw, h, src: img, ...aim(imageRatio(img) ?? 1.5, pw, h, c.m.coverFocus) }] : [];
  return { h, ops: [...back, ...pic, ...x.ops] };
}

/** Texts whose color doesn't stand out enough from what is behind them. */
export const weakText = (ops: Op[]) => ops.filter((o) => o.t === "text" && contrast(o.fill, o.on) < (o.size >= 18 || (o.size >= 14 && o.weight >= 700) ? 3 : 4.5));
