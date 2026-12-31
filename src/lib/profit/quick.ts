import { createProposal } from "../actions";
import { db, saveProposal, type StudioDB } from "../db";
import type { Commission, Costs, Crew } from "../engine/profit";
import { hourly } from "../engine/labor";
import { resolveRate } from "../engine/pricing";
import { fmtNum } from "../engine/money";
import { allocationFromCatalog, newProgram, newProposal } from "../factories";
import { parseIntake } from "../commands/parse";
import { sheetKey } from "../private";
import { adoptEdits, assumeNoSetup, deviceNoun, deviceTag } from "../quote/ledger";
import type { AssumptionVersion, Cents, EquipmentItem, FrequencySpec, Proposal, ServiceProgram, Settings } from "../types";
import { PER_LABEL, pct, usd } from "./format";
import { loadSheet, updateSheet } from "./sheet";

/** The estimate on the Estimates page: the time per service or a price, and a schedule, before there is a proposal. */
export const QUICK = "quick-estimate";
export interface Quick {
  tin: number;
  stations: number;
  /** Billable time of one service, everyone together. Null = not entered. */
  minutes?: number | null;
  /** Another hourly sell rate than the rep's default. */
  rateCents?: Cents | null;
  /** The rep's own price. Null = the time at the hourly sell rate. */
  cents: Cents | null;
  unit: "visit" | "month";
  every: FrequencySpec["kind"];
  /** The devices are already on site, so none have to be bought. */
  existing: boolean;
}
export const NEW_QUICK: Quick = { tin: 0, stations: 0, minutes: null, rateCents: null, cents: null, unit: "visit", every: "monthly", existing: true };
/** Kept with the worksheets: on this device only, and gone when everything is replaced from a backup. */
const INPUTS = `${sheetKey(QUICK)}:inputs`;

export const loadQuick = async (d: StudioDB = db()): Promise<Quick> => ({ ...NEW_QUICK, ...((await d.meta.get(INPUTS))?.value as Partial<Quick> | undefined) });
export const saveQuick = async (q: Quick, d: StudioDB = db()): Promise<void> => void (await d.meta.put({ key: INPUTS, value: q }));

const priceIt = (pr: ServiceProgram, q: Quick) => {
  const own = (cents: Cents) => ({ cents, locked: false, lockedAt: null, note: "" });
  pr.pricing.recurringOverride = q.cents == null ? null : { ...own(q.cents), ...(q.unit === "month" ? { basis: "month" as const } : {}) };
  pr.pricing.initialOverride = own(0);
};

/** The time and the rate go on the same record a proposal has, so the same code works out the price. A price typed next to them is a decision, not a question. */
const timeIt = (p: Proposal, pr: ServiceProgram, q: Quick) => {
  if (q.rateCents != null) p.laborRateOverrideCents = q.rateCents;
  if (!pr.labor || q.minutes == null) return;
  pr.labor.minutes = q.minutes;
  if (q.cents != null) pr.labor.kept = hourly(q.minutes, resolveRate(p, pr).cents).cents;
};

/** The estimate as a job, so the same worksheet can work it out. The price covers the devices. It is never stored as a proposal. */
export function quickProposal(q: Quick, settings: Settings, version: AssumptionVersion, catalog: EquipmentItem[]): Proposal {
  const p = newProposal(settings, version);
  p.id = QUICK;
  p.title = "Quick estimate";
  const pr = newProgram(["rodent"], { kind: q.every }, 1);
  pr.id = `${QUICK}-service`;
  pr.name = "Rodent service";
  for (const [item, n] of [["eq_tin_cat", q.tin], ["eq_exterior_bait_station", q.stations]] as const) {
    const found = catalog.find((x) => x.id === item);
    if (found && n > 0) pr.equipment.push({ ...allocationFromCatalog(found, n), id: `${QUICK}-${item}`, status: q.existing ? "existing" : "new", billable: false });
  }
  timeIt(p, pr, q);
  priceIt(pr, q);
  p.programs = [pr];
  return p;
}

// ───────────────────────── Into a proposal ─────────────────────────

/** One figure that can go into another worksheet: what it is, where it lands and what it would replace. */
export interface CostRow {
  id: string;
  label: string;
  value: string;
  where: string;
  now: string | null;
  put: (c: Costs) => void;
}

const people = (n: number) => `${fmtNum(n)} ${n === 1 ? "person" : "people"}`;
const num = (n: number) => fmtNum(n, Number.isInteger(n) ? 0 : 1);
const commission = (c: Commission) => (c.kind === "none" ? "None" : c.kind === "flat" ? usd(c.cents) : `${pct(c.pct)} of ${c.on === "all" ? "everything sold" : "the service"}`);
const crew = (c: Crew) => `${people(c.people)}, ${num(c.hours)} h a day, ${num(c.days)} ${c.days === 1 ? "day" : "days"}`;
const others = (c: NonNullable<Costs["other"]>) => (c.length ? c.map((o) => `${o.label} ${usd(o.cents)} ${PER_LABEL[o.per]}`).join(", ") : "None");
const tags = (pr: ServiceProgram) => new Set(pr.equipment.map(deviceTag));

/** The service of the other job that is most like this one. */
function counterpart(pr: ServiceProgram, to: Proposal): ServiceProgram | undefined {
  const mine = tags(pr);
  const like = (x: ServiceProgram) => (x.chargeType === pr.chargeType ? 1 : 0) + [...tags(x)].filter((t) => mine.has(t)).length * 2;
  return [...to.programs].sort((a, b) => like(b) - like(a))[0];
}

/** Every answered cost of one worksheet and where it goes in another. Nothing changes until `put` is called. */
export function mapCosts(from: Proposal, a: Costs, to: Proposal, b: Costs): CostRow[] {
  const rows: CostRow[] = [];
  const all = to.programs.length > 1 ? "All services" : "The whole job";
  const own = (c: Costs, id: string) => c.usual && (c.usual = c.usual.filter((x) => x !== id));
  const add = <T,>(id: string, label: string, where: string, mine: T | undefined, theirs: T | undefined, text: (v: T) => string, put: (c: Costs, v: T) => void) => {
    if (mine === undefined || (theirs !== undefined && text(theirs) === text(mine))) return;
    rows.push({ id, label, where, value: text(mine), now: theirs === undefined ? null : text(theirs), put: (c) => (own(c, id), put(c, structuredClone(mine))) });
  };
  add("wage", "Cost per person, per hour", all, a.wage, b.wage, usd, (c, v) => void (c.wage = v));
  for (const pr of from.programs) {
    const x = counterpart(pr, to);
    if (!x) continue;
    const t = a.visit?.[pr.id];
    const u = b.visit?.[x.id];
    const job = (c: Costs) => ((c.visit ??= {})[x.id] ??= {});
    add(`visit:${x.id}`, "Time per visit besides the devices", x.name, t?.fixed, u?.fixed, (v) => `${num(v)} min`, (c, v) => void (job(c).fixed = v));
    add(`people:${x.id}`, "People on each visit", x.name, t?.people, u?.people, people, (c, v) => void (job(c).people = v));
    const o = a.once?.[pr.id];
    if (x.chargeType === pr.chargeType) add(`once:${x.id}`, "One-time work", x.name, o, b.once?.[x.id], crew, (c, v) => void ((c.once ??= {})[x.id] = v));
    add(`supplies:${x.id}`, "Supplies", x.name, a.supplies?.[pr.id], b.supplies?.[x.id], (v) => `${usd(v.cents)} ${PER_LABEL[v.per]}`, (c, v) => void ((c.supplies ??= {})[x.id] = v));
    for (const e of pr.equipment) {
      const same = x.equipment.find((y) => deviceTag(y) === deviceTag(e));
      if (!same) continue;
      const name = deviceNoun(deviceTag(e), 1);
      add(`each:${same.id}`, `Time for one ${name}`, x.name, t?.each?.[e.id], u?.each?.[same.id], (v) => `${num(v)} min`, (c, v) => void ((job(c).each ??= {})[same.id] = v));
      add(`equipment:${same.id}`, `What one ${name} costs`, x.name, a.equipment?.[e.id], b.equipment?.[same.id], usd, (c, v) => void ((c.equipment ??= {})[same.id] = v));
    }
  }
  add("other", "Other costs", all, a.other, b.other, others, (c, v) => void (c.other = v));
  add("sales", "Sales commission", all, a.sales, b.sales, commission, (c, v) => void (c.sales = v));
  add("production", "Production commission", all, a.production, b.production, commission, (c, v) => void (c.production = v));
  add("target", "Target margin", all, a.target, b.target, pct, (c, v) => void (c.target = v));
  return rows;
}

/** Puts the chosen figures into a proposal's worksheet. */
export async function useCosts(to: Proposal, rows: CostRow[], items: EquipmentItem[], d: StudioDB = db()): Promise<void> {
  if (rows.length) await updateSheet(to, (s) => rows.forEach((r) => r.put(s.costs)), items, d);
}

/** A new proposal with the time, price, schedule, devices and costs of the estimate. */
export async function proposalFromQuick(q: Quick, from: Proposal, items: EquipmentItem[]): Promise<Proposal> {
  const before = await createProposal({ template: "office_rodent", intake: { ...parseIntake(`${q.tin} tin cats ${q.stations} exterior bait stations weekly rodent`), tinCats: q.tin, exteriorStations: q.stations }, title: "Quick estimate" });
  const p = structuredClone(before);
  const pr = p.programs[0];
  pr.frequency = { kind: q.every };
  timeIt(p, pr, q);
  if (q.cents != null) {
    priceIt(pr, q);
    // The estimate says nothing about a setup fee, so the proposal keeps that open.
    pr.pricing.initialOverride = null;
    assumeNoSetup(p);
  }
  // The price covers the devices. Nothing here says that they are charged separately.
  for (const e of pr.equipment) Object.assign(e, { status: q.existing ? "existing" : "new", billable: false });
  adoptEdits(before, p);
  await saveProposal(p);
  const sheet = await loadSheet(QUICK);
  await useCosts(p, mapCosts(from, sheet?.costs ?? {}, p, {}), items);
  return p;
}
