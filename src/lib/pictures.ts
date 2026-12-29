import type { Asset, ID, PictureMark, PictureSubject, Proposal } from "./types";

/**
 * Which pictures may be printed. The same rules decide what Claude may choose from, what every
 * layout draws and what the checks expect, so a picture that was left out can't come back.
 */

export const SUBJECT_LABEL: Record<PictureSubject, string> = {
  site: "The site",
  problem: "A problem on site",
  equipment: "A device",
  service: "Service work",
  plan: "A floor plan or map",
  food: "Food",
  product: "Products or packaging",
  stock: "A stock or advertising picture",
  people: "People",
  document: "A document or screenshot",
  other: "Something else",
};
/** Never in a customer document, whatever the industry. */
const NEVER: PictureSubject[] = ["food", "product", "stock"];
/** Evidence Claude may pick by itself. The rest only when the rep chooses it. */
const EVIDENCE: PictureSubject[] = ["site", "problem", "equipment", "service", "plan"];

const REASON: Partial<Record<PictureSubject, string>> = { food: "shows food", product: "shows products or packaging", stock: "is a stock picture", people: "shows people", document: "is a document", other: "doesn’t show the job" };

export const isPlan = (a: Pick<Asset, "kind" | "seen">) => a.kind === "floor_plan" || a.seen?.subject === "plan";
export const isPicture = (a: Asset) => a.kind !== "agreement";
const choices = (p: Proposal) => p.document.options.show?.pictures;

/** All pictures of a proposal in the order they were added. "The third picture" counts from here. */
export const picturesIn = (assets: Asset[]): Asset[] => assets.filter(isPicture).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** Why a picture stays out of the document, or null when it may be printed. */
export function whyNot(p: Proposal, a: Asset): string | null {
  if (!isPicture(a)) return "is not a picture";
  if (choices(p)?.out?.includes(a.id)) return "you left it out";
  if (a.seen && NEVER.includes(a.seen.subject)) return REASON[a.seen.subject]!;
  if (!isPlan(a) && p.document.options.show?.noPhotos) return "you asked for no photos";
  return null;
}
export const mayPrint = (p: Proposal, a: Asset) => !whyNot(p, a);

/** Pictures Claude may place. One nobody has looked at, or that isn't clear, waits for the rep. */
export function mayChoose(p: Proposal, a: Asset): boolean {
  if (!mayPrint(p, a)) return false;
  if (isPlan(a) || choices(p)?.use?.includes(a.id)) return true;
  return !!a.seen?.sure && EVIDENCE.includes(a.seen.subject);
}
/** The same in a few words, for the picture list. */
export function status(p: Proposal, a: Asset): string | null {
  const no = whyNot(p, a);
  if (no) return no;
  if (mayChoose(p, a)) return null;
  if (!a.seen) return "not looked at yet";
  return EVIDENCE.includes(a.seen.subject) ? "isn’t clear enough" : (REASON[a.seen.subject] ?? null);
}

/** Which pictures the document holds, worked out without making the PDF. */
export function usedIn(p: Proposal, list: Asset[]): { id: ID; page: null }[] {
  const ok = list.filter((a) => mayPrint(p, a));
  if (p.document.options.layout === "classic") {
    const has = (type: string) => p.document.sections.some((s) => s.enabled && s.type === type);
    return ok.filter((a) => a.id === p.document.coverImageAssetId || (a.kind !== "cover" && has(isPlan(a) ? "floor_plans" : "photos"))).map((a) => ({ id: a.id, page: null }));
  }
  const inText = new Set(p.story?.blocks.flatMap((b) => (b.kind === "photo" ? [b.assetId] : [])));
  const cover = [choices(p)?.cover, p.document.coverImageAssetId, p.design?.plan.coverPhoto].find((id) => ok.some((a) => a.id === id && !isPlan(a)));
  return ok.filter((a) => a.id === cover || inText.has(a.id)).map((a) => ({ id: a.id, page: null }));
}

export const captionOf = (a: Asset): string => a.caption.trim() || (a.seen?.about ?? "");
export const focusOf = (p: Proposal, a: Asset): [number, number] => {
  const m = markOn(p, a.id);
  return m ? [m.x, m.y] : (a.seen?.focus ?? [0.5, 0.5]);
};
export const markOn = (p: Proposal, id: ID): PictureMark | null => choices(p)?.marks?.[id] ?? null;

/** Device positions on a plan are only final once somebody has walked the site. */
export const planNote = (p: Proposal) => (p.programs.some((pr) => pr.equipment.some((e) => e.status !== "existing")) ? "Final device positions are confirmed on site." : "");
