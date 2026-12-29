import { db, type StudioDB } from "../db";
import { DEFAULT_RULE, profitOf, type Costs, type OtherCost, type Per, type Profit, type ReviewRole, type ReviewRule } from "../engine/profit";
import { nowISO, uid } from "../ids";
import { PROFIT_SETTINGS, sheetKey } from "../private";
import { commercialKey, hashOf } from "../quote/key";
import type { Cents, EquipmentItem, Proposal } from "../types";

/**
 * The saved worksheet of one proposal: the rep's costs, manager reviews and the figures of each
 * quote version. It is kept apart from the proposal, on this device only. See `lib/private.ts`.
 */
export interface Sheet {
  v: 2;
  updatedAt: string;
  costs: Costs;
  reviews: SheetReview[];
  log: SheetEntry[];
}
export interface Figures {
  revenue: Cents | null;
  expenses: Cents | null;
  profit: Cents | null;
  margin: number | null;
  hours: number | null;
}
/** What a quote version came to. */
export interface SheetEntry extends Figures {
  version: number;
  key: string;
  at: string;
}
export type Decision = "ok" | "changes";
export interface SheetReview {
  id: string;
  at: string;
  /** The exact quote and costs that were reviewed. */
  version: number;
  key: string;
  costs: string;
  role: ReviewRole;
  name: string;
  decision: Decision;
  note: string;
  figures: Figures;
  /** Typed in by hand. Only a signed-in approval could be verified, and this app has no sign-in. */
  verified: false;
}

/** Costs that are the same on most deals. They fill in a new worksheet, marked as usual costs. */
export interface UsualCosts extends Pick<Costs, "wage" | "sales" | "production" | "target"> {
  supplies?: { cents: Cents; per: Per };
  other?: OtherCost[];
}
export interface ProfitSettings {
  usual: UsualCosts | null;
  rule: ReviewRule;
}

export async function profitSettings(d: StudioDB = db()): Promise<ProfitSettings> {
  const saved = (await d.meta.get(PROFIT_SETTINGS))?.value as Partial<ProfitSettings> | undefined;
  return { usual: saved?.usual ?? null, rule: { ...DEFAULT_RULE, ...saved?.rule } };
}
export async function updateProfitSettings(change: (s: ProfitSettings) => void, d: StudioDB = db()): Promise<void> {
  await d.transaction("rw", d.meta, async () => {
    const s = await profitSettings(d);
    change(s);
    await d.meta.put({ key: PROFIT_SETTINGS, value: s });
  });
}

/** A new worksheet starts with the usual costs, each marked so the rep can see where it came from. */
export function startCosts(p: Proposal, usual: UsualCosts | null): Costs {
  if (!usual) return {};
  const costs: Costs = { usual: [] };
  for (const k of ["wage", "sales", "production", "target", "other"] as const) {
    if (usual[k] == null) continue;
    Object.assign(costs, { [k]: structuredClone(usual[k]) });
    costs.usual!.push(k);
  }
  if (usual.supplies) {
    costs.supplies = {};
    for (const id of [...p.programs, ...p.portfolioSchedules].map((x) => x.id)) {
      costs.supplies[id] = { ...usual.supplies };
      costs.usual!.push(`supplies:${id}`);
    }
  }
  return costs;
}

/** What carries over to the next deal. Hours, visits and equipment belong to one job and don't. */
export function usualFrom(p: Proposal, costs: Costs): UsualCosts {
  const jobs = [...p.programs.filter((x) => x.chargeType === "recurring"), ...p.programs, ...p.portfolioSchedules];
  const supplies = jobs.map((j) => costs.supplies?.[j.id]).find(Boolean);
  const { wage, sales, production, target, other } = structuredClone(costs);
  return { wage, sales, production, target, other, supplies: supplies && { ...supplies } };
}

export const newSheet = (p: Proposal, usual: UsualCosts | null): Sheet => ({ v: 2, updatedAt: nowISO(), costs: startCosts(p, usual), reviews: [], log: [] });

export const figuresOf = (f: Profit): Figures => {
  const { revenue, expenses, profit, margin, hours } = f.sums.combined;
  return { revenue, expenses, profit, margin, hours };
};

const isSheet = (v: unknown): v is Sheet => !!v && typeof v === "object" && (v as Sheet).v === 2;
export async function loadSheet(id: string, d: StudioDB = db()): Promise<Sheet | null> {
  const v = (await d.meta.get(sheetKey(id)))?.value;
  return isSheet(v) ? v : null;
}

/** One change at a time, on top of what is stored, so two quick answers never overwrite each other. */
export async function updateSheet(p: Proposal, change: (s: Sheet) => void, items: Pick<EquipmentItem, "id" | "purchaseCostCents">[] = [], d: StudioDB = db()): Promise<Sheet> {
  return d.transaction("rw", d.meta, async () => {
    const s = structuredClone((await loadSheet(p.id, d)) ?? newSheet(p, (await profitSettings(d)).usual));
    change(s);
    s.updatedAt = nowISO();
    logVersion(s, p, items);
    await d.meta.put({ key: sheetKey(p.id), value: s });
    return s;
  });
}

/** Keep one row of figures for each version of the quote, once they are complete. */
export function logVersion(s: Sheet, p: Proposal, items: Pick<EquipmentItem, "id" | "purchaseCostCents">[]): void {
  const f = figuresOf(profitOf(p, s.costs, items));
  if (f.profit == null) return;
  const key = commercialKey(p);
  const row: SheetEntry = { version: p.quote?.key === key ? p.quote.version : (p.quote?.version ?? 0) + 1, key, at: nowISO(), ...f };
  s.log = [...s.log.filter((x) => x.key !== key), row].sort((a, b) => a.version - b.version).slice(-12);
}

// ───────────────────────── Manager review ─────────────────────────

/** What a review was about, apart from the quote: the costs behind the figures. */
export const costsHash = (c: Costs) => {
  const { usual, target, ...rest } = c;
  void usual;
  void target;
  return hashOf(rest);
};

export function recordReview(s: Sheet, p: Proposal, f: Profit, r: Pick<SheetReview, "role" | "name" | "decision" | "note">): void {
  s.reviews.push({ id: uid("rev"), at: nowISO(), version: p.quote?.version ?? 1, key: commercialKey(p), costs: costsHash(s.costs), ...r, name: r.name.trim(), note: r.note.trim(), figures: figuresOf(f), verified: false });
}

export type ReviewState = "none" | "current" | "changes" | "outdated";
/** The last review, and whether it still fits the quote and costs on screen. */
export function reviewState(s: Pick<Sheet, "reviews" | "costs"> | null | undefined, p: Proposal): { state: ReviewState; last?: SheetReview; why?: string } {
  const last = s?.reviews.at(-1);
  if (!s || !last) return { state: "none" };
  if (last.key !== commercialKey(p)) return { state: "outdated", last, why: "The quote changed after this review." };
  if (last.costs !== costsHash(s.costs)) return { state: "outdated", last, why: "The costs changed after this review." };
  return { state: last.decision === "ok" ? "current" : "changes", last };
}
