import type { Asset, DesignPlan, ID, Proposal } from "../types";
import { focusOf, isPlan, mayPrint, picturesIn } from "../pictures";
import { buildStoryModel, type StoryModel } from "../story/resolve";
import { pageLimit } from "../pdf/condense";
import { imageRatio } from "./image";
import { layout, type Laid } from "./layout";
import { adoptPlan, housePlan, type Limits } from "./plan";
import type { Fonts } from "./type";
import { unitsOf, type Unit } from "./units";

/** From a proposal to finished pages. The same proposal always gives the same pages. */

export const isDesigned = (p: Proposal) => p.document.options.layout === "designed";

export function limitsOf(p: Proposal): Limits {
  const o = p.document.options;
  const priceLater = !!o.show?.priceLater && !o.show.noPrices;
  const most = pageLimit(o);
  // One page can't hold a price that may not stand on page one.
  return { most: most === 1 && priceLater ? 2 : most, priceLater };
}

export interface Picture {
  src: string;
  ratio: number;
  asset: Asset;
  /** Plans are shown whole. A photo may be cropped around what matters. */
  whole: boolean;
  focus: [number, number];
}
/** Pictures that may be printed in this proposal. */
export function picturesOf(p: Proposal, assets: Asset[]): Map<ID, Picture> {
  return new Map(picturesIn(assets).filter((a) => mayPrint(p, a)).map((a) => [a.id, { src: a.dataUrl, ratio: imageRatio(a.dataUrl) ?? 4 / 3, asset: a, whole: isPlan(a), focus: focusOf(p, a) }]));
}

const wordsIn = (m: StoryModel) => m.blocks.map((b) => JSON.stringify(b)).join(" ").split(/\s+/).length;
const goldMedal = (p: Proposal) => p.programs.some((x) => /\bgold medal\b/i.test(x.name)) || /\bgold medal\b/i.test(p.title);

export interface Material {
  m: StoryModel;
  units: Unit[];
  limits: Limits;
  pictures: Map<ID, Picture>;
}
/** The pieces of a document, before anyone arranges them. */
export function materialOf(p: Proposal, assets: Asset[], plan?: DesignPlan | null): Material {
  const pictures = picturesOf(p, assets);
  // The rep's choice, then the one set by hand, then Claude's.
  const chosen = p.document.options.show?.pictures?.cover;
  const cover = [chosen, p.document.coverImageAssetId, plan?.coverPhoto].map((id) => pictures.get(id ?? "")).find((x) => x && !x.whole) ?? null;
  const m = buildStoryModel(p, cover?.src ?? null, new Map([...pictures].filter(([id]) => id !== chosen).map(([id, x]) => [id, x.src])), { focus: cover?.focus });
  return { m, units: unitsOf(p, m), limits: limitsOf(p), pictures };
}

export function standardPlan(p: Proposal, x: Material): DesignPlan {
  return housePlan(x.units, { words: wordsIn(x.m), pages: x.limits.most, gold: goldMedal(p) });
}

/** The page each block of the text stands on, as the rep sees the document: "make page two shorter". */
export function blockPages(d: Designed): Map<ID, number> {
  const page = new Map<ID, number>();
  d.laid.pages.forEach((g, i) => g.ids.forEach((id) => page.has(id) || page.set(id, i + 1)));
  const out = new Map<ID, number>();
  let above: ID[] = [];
  for (const b of d.m.blocks) {
    if (b.kind === "heading" || b.kind === "label") {
      if (b.id) above.push(b.id);
      continue;
    }
    const n = page.get(b.kind === "charge" ? "options" : (b.id ?? ""));
    if (n) for (const id of [...above, ...(b.id ? [b.id] : [])]) out.set(id, n);
    above = [];
  }
  return out;
}

/** A plan with the pages as they came out: the layout may have split a full page or merged a short one. */
export function planAsLaid(d: Designed): DesignPlan {
  const first = new Map<ID, number>();
  d.laid.pages.forEach((g, i) => g.ids.forEach((id) => first.has(id) || first.set(id, i)));
  const pages: DesignPlan["pages"] = d.laid.pages.map((g) => ({ label: g.label, inverse: false, bands: [] }));
  let at = 0;
  for (const p of d.plan.pages)
    for (const band of p.bands) {
      const ids = band.flatMap((c) => c.ids).map((id) => first.get(id)).filter((n): n is number => n != null);
      if (!ids.length) continue;
      at = Math.max(at, Math.min(...ids));
      pages[at].bands.push(band);
      pages[at].inverse = p.inverse;
    }
  return { ...d.plan, pages: pages.filter((p) => p.bands.length) };
}

const PLAIN: Partial<Record<Unit["kind"], string>> = { cycle: "Rotation diagram", devices: "Device table", sources: "Sources", photo: "A photo", stats: "Key figures", bigNumber: "A key figure" };
/** Optional parts that had to go to hold the page limit, by the name a reader would know them by. */
export const leftOutNames = (d: Designed): string[] =>
  d.laid.dropped.flatMap((id) => {
    const u = d.units.find((x) => x.id === id);
    const b = u?.blocks[0];
    const own = b && "title" in b && typeof b.title === "string" ? b.title : "";
    const name = u && (u.title?.text || own || u.label || PLAIN[u.kind] || (b && "text" in b && typeof b.text === "string" ? `“${b.text.split(/\s+/).slice(0, 6).join(" ")}…”` : ""));
    return name ? [name.replace(/[.:]+$/, "")] : [];
  });

export interface Designed {
  plan: DesignPlan;
  laid: Laid;
  m: StoryModel;
  units: Unit[];
}
/** Lay out a proposal with its saved plan, or with another one that is being tried. */
export function design(p: Proposal, assets: Asset[], fonts: Fonts, plan: DesignPlan | null = p.design?.plan ?? null): Designed {
  const x = materialOf(p, assets, plan);
  const used = adoptPlan(plan ?? standardPlan(p, x), x.units, x.limits);
  return { plan: used, laid: layout(x.m, x.units, used, { fonts, ...x.limits, image: (id) => x.pictures.get(id) ?? null }), m: x.m, units: x.units };
}
