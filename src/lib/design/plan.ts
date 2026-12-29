import type { DesignColumn, DesignPage, DesignPlan, DesignTone, ID } from "../types";
import { BRAND_RED, contrast, HEX, hueOf, isDark, isRed, legible, palette, type Palette } from "./color";
import { COVER, MONEY, type Unit, type UnitKind } from "./units";

export type Tone = DesignTone;
export type { DesignPlan };
type PlanColumn = DesignColumn;
type PlanPage = DesignPage;

export interface Limits {
  /** Most pages the rep allows. */
  most: number | null;
  /** Prices may not stand on the first page. */
  priceLater: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const allIds = (plan: DesignPlan) => plan.pages.flatMap((p) => p.bands.flatMap((b) => b.flatMap((c) => c.ids)));

/** What is wrong with a plan, in words Claude can act on. */
export function planProblems(plan: DesignPlan, units: Unit[], limits: Limits): string[] {
  const out: string[] = [];
  const known = new Map(units.map((u) => [u.id, u]));
  const used = allIds(plan);
  const twice = [...new Set(used.filter((id, i) => used.indexOf(id) !== i))];
  const strange = [...new Set(used.filter((id) => !known.has(id)))];
  const missing = units.filter((u) => u.must && !used.includes(u.id)).map((u) => u.id);
  if (strange.length) out.push(`These ids don't exist: ${strange.join(", ")}.`);
  if (twice.length) out.push(`These ids are placed more than once: ${twice.join(", ")}.`);
  if (missing.length) out.push(`These required ids are not placed: ${missing.join(", ")}.`);
  if (plan.pages[0]?.bands[0]?.[0]?.ids[0] !== COVER || plan.pages[0].bands[0].length > 1 || plan.pages[0].bands[0][0].ids.length > 1) out.push('"cover" must be the first band of the first page and stand alone in it.');
  if (limits.most && plan.pages.length > limits.most) out.push(`Use at most ${limits.most} ${limits.most === 1 ? "page" : "pages"}.`);
  if (limits.priceLater) for (const u of units) if (MONEY.has(u.kind) && plan.pages[0]?.bands.some((b) => b.some((c) => c.ids.includes(u.id)))) out.push(`"${u.id}" must not be on the first page.`);
  if (HEX.test(plan.backdrop) && HEX.test(plan.ink) && contrast(plan.backdrop, plan.ink) < 7) out.push("Ink and backdrop are too close. Text needs a contrast of 7 to 1.");
  return out;
}

const PAPER = "#FFFFFF";
const NIGHT = "#0D0E10";
/** Page grounds stay neutral or lightly tinted, so a document always looks like the brand. */
const ground = (c: string) => (HEX.test(c) && hueOf(c).chroma <= 44 ? c.toUpperCase() : null);

export const LABEL: Record<UnitKind, string> = { cover: "Proposal", paragraph: "Overview", callout: "Recommendation", checks: "Program", steps: "Service", columns: "Program", stats: "At a glance", scope: "Scope", bigNumber: "At a glance", photo: "On site", options: "Options", prices: "Investment", guarantee: "Guarantee", terms: "Terms", next: "Next step", schedules: "Rates", sources: "Sources", note: "Notes", cycle: "Route", devices: "Equipment" };

/**
 * A plan that can be drawn: unknown and repeated ids go, required ones that are missing are put back
 * next to what they follow in the text, widths add up, and colors are legible. The same plan gives the
 * same pages again, so an edit to the wording or a price keeps the design.
 */
export function adoptPlan(plan: DesignPlan, units: Unit[], limits: Limits): DesignPlan {
  const bg = ground(plan.backdrop) ?? PAPER;
  const accent = isRed(plan.accent) ? plan.accent.toUpperCase() : isDark(bg) ? BRAND_RED.dark : BRAND_RED.light;
  const known = new Map(units.map((u) => [u.id, u]));
  const seen = new Set<ID>([COVER]);
  const pages = plan.pages.map((p) => ({
    label: p.label.trim().slice(0, 34),
    inverse: p.inverse,
    bands: p.bands
      .map((b) => {
        const cols = b.map((c) => ({ ...c, ids: c.ids.filter((id) => known.has(id) && !seen.has(id) && !!seen.add(id)) })).filter((c) => c.ids.length).slice(0, 3);
        const total = cols.reduce((n, c) => n + Math.max(1, c.width), 0);
        const wide = cols.map((c) => ({ ...c, width: clamp((Math.max(1, c.width) / total) * 100, cols.length > 2 ? 24 : 28, 100) }));
        const sum = wide.reduce((n, c) => n + c.width, 0);
        return wide.map((c) => ({ ...c, width: (c.width / sum) * 100 }));
      })
      .filter((b) => b.length),
  }));
  // The cover opens the document, in a page of its own when it was planned that way.
  const first = plan.pages[0];
  const band = first?.bands[0]?.find((c) => c.ids.includes(COVER));
  const alone = !!first && first.bands.length === 1 && !!band;
  const cover: PlanColumn[] = [{ width: 100, tone: band?.tone ?? "plain", ids: [COVER] }];
  let list: PlanPage[] = alone ? [{ label: "", inverse: first.inverse, bands: [cover] }, ...pages.slice(1)] : pages.length ? [{ ...pages[0], bands: [cover, ...pages[0].bands] }, ...pages.slice(1)] : [{ label: "", inverse: false, bands: [cover] }];
  list = list.filter((p) => p.bands.length);
  const at = (id: ID): [PlanPage, number] | null => {
    for (const p of list) {
      const i = p.bands.findIndex((b) => b.some((c) => c.ids.includes(id)));
      if (i >= 0) return [p, i];
    }
    return null;
  };
  units.forEach((u, i) => {
    if (seen.has(u.id) || plan.leftOut.includes(u.id)) return;
    const added: PlanColumn[] = [{ width: 100, tone: "plain", ids: [u.id] }];
    const before = units.slice(0, i).reverse().find((x) => x.id !== COVER && at(x.id));
    const place = before && at(before.id);
    if (place) place[0].bands.splice(place[1] + 1, 0, added);
    else if (alone && list.length > 1) list[1].bands.unshift(added);
    else if (alone) list.push({ label: "", inverse: false, bands: [added] });
    else list[0].bands.splice(1, 0, added);
    seen.add(u.id);
  });
  // The dark panel belongs to the next step alone. A note planned into it goes beside or above it.
  const last = units.find((u) => u.kind === "next")?.id;
  for (const p of list)
    for (let i = 0; last && i < p.bands.length; i++) {
      const c = p.bands[i].find((x) => x.ids.includes(last) && x.ids.length > 1 && x.tone !== "plain" && x.tone !== "panel");
      if (!c) continue;
      const others = c.ids.filter((id) => id !== last);
      c.ids = [last];
      const beside = p.bands[i].find((x) => x !== c && (x.tone === "plain" || x.tone === "panel"));
      if (beside) beside.ids.push(...others);
      else p.bands.splice(i++, 0, [{ width: 100, tone: "plain", ids: others }]);
    }
  // No price on page one: it moves on, and what follows it in the document goes with it.
  if (limits.priceLater && list.length) {
    const money = new Set(units.filter((u) => MONEY.has(u.kind)).map((u) => u.id));
    const from = list[0].bands.findIndex((b) => b.some((c) => c.ids.some((id) => money.has(id))));
    if (from >= 0) {
      const later = list[0].bands.splice(from);
      if (list.length > 1) list[1].bands.unshift(...later);
      else list.push({ label: "", inverse: false, bands: later });
    }
  }
  return { ...plan, backdrop: bg, ink: legible(HEX.test(plan.ink) ? plan.ink : isDark(bg) ? "#FFFFFF" : "#14161A", bg, 7), accent, highlight: HEX.test(plan.highlight) ? plan.highlight.toUpperCase() : isDark(bg) ? "#D5D8DD" : accent, titleScale: clamp(plan.titleScale || 2.4, 1.7, 3.6), pages: list, leftOut: plan.leftOut.filter((id) => known.has(id) && !known.get(id)!.must) };
}

/** The colors of each tone on a page. */
export function tonesOf(plan: DesignPlan, inverse: boolean): Record<Tone, Palette> {
  const dark = isDark(plan.backdrop) !== inverse;
  const bg = inverse ? (dark ? NIGHT : "#F6F5F2") : plan.backdrop;
  const ink = inverse ? (dark ? "#FFFFFF" : "#14161A") : plan.ink;
  // A deep red turns pink when it is lightened for a dark ground, so there the brighter brand red is used.
  const bright = (h: string) => (isRed(h) ? "#F5475B" : h);
  const highlight = dark ? bright(plan.highlight) : plan.highlight;
  const plain = palette(bg, ink, dark ? BRAND_RED.dark : plan.accent, highlight);
  const other = dark ? "#F4F2EE" : "#131417";
  const flip = palette(other, dark ? "#14161A" : "#FFFFFF", isDark(other) ? BRAND_RED.dark : BRAND_RED.light, isDark(other) ? bright(plan.highlight) : BRAND_RED.light);
  const red = palette(BRAND_RED.light, "#FFFFFF", "#FFFFFF", "#FFFFFF");
  return { plain, panel: { ...palette(plain.panel, ink, dark ? BRAND_RED.dark : plan.accent, highlight), rule: plain.rule }, inverse: flip, accent: { ...red, dim: "#FFE3E6", text: "#FFFFFF" } };
}

/** The app's own arrangement: used on the device, and whenever a plan from Claude can't be used. */
export function housePlan(units: Unit[], o: { words: number; pages: number | null; gold: boolean }): DesignPlan {
  const long = o.pages ? o.pages > 4 : o.words > 1500;
  const rest = units.filter((u) => u.kind !== "cover");
  const by = (k: UnitKind) => rest.find((u) => u.kind === k);
  const bands: PlanColumn[][] = [[{ width: 100, tone: long ? "plain" : "inverse", ids: [COVER] }]];
  const full = (id: ID, tone: Tone = "plain") => bands.push([{ width: 100, tone, ids: [id] }]);
  const pair = (a: [number, Tone, ID], b: [number, Tone, ID]) => bands.push([a, b].map(([width, tone, id]) => ({ width, tone, ids: [id] })));
  const closing: UnitKind[] = ["options", "prices", "guarantee", "terms", "next", "sources"];
  const body = rest.filter((u) => !closing.includes(u.kind));
  const done = new Set<ID>();
  body.forEach((u, i) => {
    if (done.has(u.id)) return;
    const after = body.slice(i + 1).find((x) => !done.has(x.id));
    // A photo stands beside the words that belong to it.
    if (u.kind === "photo" && after && ["paragraph", "callout"].includes(after.kind) && !after.title) {
      done.add(after.id);
      return void pair([46, "plain", u.id], [54, "plain", after.id]);
    }
    if (u.kind === "paragraph" && after && after.kind === "photo") {
      done.add(after.id);
      return void pair([56, "plain", u.id], [44, "plain", after.id]);
    }
    full(u.id, u.kind === "cycle" ? "panel" : "plain");
  });
  // The offer: what it costs, what it covers, and the one thing to do next.
  const [options, prices, guarantee, terms, next, sources] = closing.map(by);
  const b = prices?.blocks[0];
  const few = b?.kind === "priceStrip" && b.items.length === 1;
  if (options) full(options.id);
  if (few && next && !guarantee) {
    pair([50, "panel", prices!.id], [50, "inverse", next.id]);
    if (terms) full(terms.id);
  } else {
    if (prices) full(prices.id, "panel");
    if (terms) full(terms.id);
    if (guarantee && next) pair([50, "plain", guarantee.id], [50, "inverse", next.id]);
    else if (next) full(next.id, "inverse");
    else if (guarantee) full(guarantee.id);
  }
  if (sources) full(sources.id);
  // Longer documents give the cover a page of its own and start a page with every heading.
  const pages: PlanPage[] = [];
  bands.forEach((band, i) => {
    const u = units.find((x) => x.id === band[0].ids[0]);
    if (i === 0 || (long && (i === 1 || !!u?.title || u?.kind === "prices"))) pages.push({ label: "", inverse: false, bands: [] });
    pages.at(-1)!.bands.push(band);
  });
  return { orientation: long ? "landscape" : "portrait", backdrop: long ? NIGHT : PAPER, ink: long ? "#FFFFFF" : "#14161A", accent: long ? BRAND_RED.dark : BRAND_RED.light, highlight: o.gold ? (long ? "#F0C784" : "#8A6414") : long ? "#D5D8DD" : BRAND_RED.light, face: "RobotoCondensed", titleScale: long ? 2.5 : 2.2, coverPhoto: "", pages, leftOut: [] };
}
