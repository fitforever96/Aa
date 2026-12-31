import { perService } from "../desktop/scope";
import type { Cents, EquipmentItem, ID, Proposal, ServiceProgram } from "../types";
import { chargesOf, initialReplaces, timesBilled, type Charge, type ChargeUnit } from "../quote/charges";
import { deviceNoun, deviceTag, dropTerms, termsForProgram } from "../quote/ledger";
import { followsRegular } from "../quote/labor";
import { openQuestion } from "../quote/understood";
import { deviceStatus, devicesPerVisit, purchasedQuantity } from "./coverage";
import { deviceServiceMinutes, estimateProgram } from "./estimator";
import { frequencyLabel, termMonthsOf, visitsInTerm } from "./frequency";
import { applyPct, fmtNum, formatMoney, laborCents, roundCents } from "./money";
import { planOf } from "./labor";
import { priceProgram, priceProposal } from "./pricing";

/**
 * Price & Profit. One calculation for the worksheet, "What if" and the Negotiation Assistant.
 *
 * Posted amounts are integer cents and are rounded once, where they are produced. Hours and rates
 * keep their precision. A blank answer is unknown, never zero: profit, margin and target prices are
 * withheld until it is answered. The selling rate is never used as a labor cost. Nothing in here
 * reaches a customer document, a backup or a request to Claude.
 */

export type Phase = "initial" | "recurring";
export type View = Phase | "combined";
export type Per = "visit" | "month" | "once";
export type Group = "labor" | "equipment" | "supplies" | "commission" | "other";
/** Who a number comes from. */
export type Source = "you" | "usual" | "estimate" | "catalog" | "quote";

/** People on the job, hours each per day, and days. Person-hours are the three multiplied. */
export interface Crew {
  people: number;
  hours: number;
  days: number;
}
/** One route visit: minutes for each person besides the devices, and minutes for each device inspected. */
export interface VisitTime {
  people?: number;
  fixed?: number;
  each?: Record<ID, number>;
}
export type Commission = { kind: "none" } | { kind: "flat"; cents: Cents } | { kind: "rate"; pct: number; on: "service" | "all" };
export interface OtherCost {
  id: ID;
  label: string;
  cents: Cents;
  per: Per;
}

/** The rep's answers. Absent = not answered yet. Zero, an empty list and "none" are answers. */
export interface Costs {
  /** What one hour of one person costs, with taxes and benefits. */
  wage?: Cents;
  visit?: Record<ID, VisitTime>;
  once?: Record<ID, Crew>;
  /** Visits and billed months entered by hand, per service. */
  visits?: Record<ID, number>;
  months?: Record<ID, number>;
  /** The separately charged first visit is one of the scheduled visits, not an extra one. */
  firstCounts?: Record<ID, boolean>;
  /** Minutes an agreed extra task adds to each visit (or to a one-time job), by the term it was agreed under. */
  work?: Record<ID, number>;
  supplies?: Record<ID, { cents: Cents; per: Per }>;
  /** Purchase cost of one device, per equipment line. */
  equipment?: Record<ID, Cents>;
  other?: OtherCost[];
  sales?: Commission;
  production?: Commission;
  /** Target margin in percent. */
  target?: number;
  /** Answers that were filled in from the usual costs and not changed since. */
  usual?: string[];
}

export interface Job {
  id: ID;
  name: string;
  site: string;
  recurring: boolean;
  cadence: string;
  months: number;
  /** Regular visits in the term, and how that was counted. */
  visits: number | null;
  visitsNote: string;
  visitsBy: Source;
  /** Months billed when the price is monthly. */
  billed: number | null;
  monthly: boolean;
  /** A first visit that is charged or scheduled on its own. */
  first: boolean;
  firstCounts: boolean;
  /** The rep prices by their own time or by the door. What nobody entered is asked for, and never worked out from a price. */
  planned?: { minutes: number | null; estimate: number };
  time: { people: number; fixed: number | null; each: Record<ID, number>; minutes: number | null; by: { people: Source; fixed: Source; each: Source } };
  once: (Crew & { minutes: number; by: Source; why: "job" | "first" | "install" }) | null;
  devices: { id: ID; name: string; tag: string; total: number; perVisit: number; status: "existing" | "new" | "replacement"; buy: number }[];
}

export interface RevenueLine {
  id: string;
  jobId: ID | null;
  site: string;
  program: string;
  label: string;
  phase: Phase;
  kind: "service" | "equipment";
  unitCents: Cents;
  unit: ChargeUnit;
  units: number | null;
  cents: Cents | null;
  confirmed: boolean;
  /** Can be changed in "What if" and in a counteroffer. */
  adjustable: boolean;
}
export interface CostLine {
  id: string;
  jobId: ID | null;
  group: Group;
  label: string;
  phase: Phase;
  cents: Cents | null;
  minutes?: number;
  formula: string;
  by: Source;
}
export type Field = "quote" | "price" | "visits" | "months" | "time" | "first" | "work" | "wage" | "supplies" | "equipment" | "sales" | "production" | "other";
export interface Missing {
  id: string;
  field: Field;
  jobId?: ID;
  refId?: ID;
  question: string;
  hint: string;
}
export interface Sums {
  revenue: Cents | null;
  /** Every cost that is known so far. */
  known: Cents;
  expenses: Cents | null;
  profit: Cents | null;
  /** Percent of revenue. Null when unknown or when there is no revenue. */
  margin: number | null;
  /** Percent on top of cost. Not the same as margin. */
  markup: number | null;
  hours: number | null;
  groups: Record<Group, Cents | null>;
}
export interface Profit {
  jobs: Job[];
  revenue: RevenueLine[];
  costs: CostLine[];
  /** Optional services the customer hasn't chosen. Shown, never counted. */
  options: { label: string; cents: Cents; basis: string }[];
  missing: Missing[];
  /** Usable, but still an assumption. */
  open: string[];
  views: View[];
  sums: Record<View, Sums>;
  period: string;
  months: number | null;
}

const ASKED: Field[] = ["quote", "price", "visits", "months", "time", "first", "work", "wage", "equipment", "supplies", "other", "sales", "production"];
const GROUPS: Group[] = ["labor", "equipment", "supplies", "commission", "other"];
const add = (a: number[]) => a.reduce((x, y) => x + y, 0);
const total = (a: (Cents | null)[]): Cents | null => (a.some((x) => x == null) ? null : add(a as Cents[]));
const tidy = (n: number) => Math.round(n * 100) / 100;
export const hoursText = (minutes: number) => {
  const h = tidy(minutes / 60);
  return `${fmtNum(h, Number.isInteger(h) ? 0 : Number.isInteger(h * 10) ? 1 : 2)} ${h === 1 ? "hour" : "hours"}`;
};
const usd = (c: Cents) => formatMoney(c, { showCents: c % 100 !== 0 });
/** "120 exterior bait stations", "1 exterior bait station". */
export const devicesText = (n: number, tag: string) => `${fmtNum(n, Number.isInteger(n) ? 0 : 1)} ${deviceNoun(tag, n)}`;
const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const count = (n: number, one: string) => `${fmtNum(n, Number.isInteger(n) ? 0 : 1)} ${n === 1 ? one : `${one}s`}`;

/** Devices inspected over a number of visits. Uneven groups are counted visit by visit. */
function inspections(e: ServiceProgram["equipment"][number], visits: number): number {
  if (!e.groups?.length) return devicesPerVisit(e) * visits;
  return Math.floor(visits / e.groups.length) * add(e.groups) + add(e.groups.slice(0, visits % e.groups.length));
}

function crewOf(minutes: number, people: number): Crew {
  const each = minutes / people / 60;
  const days = Math.max(1, Math.ceil(each / 8 - 1e-9));
  return { people, hours: tidy(each / days), days };
}

/** The same without rounding the hours: the rep's own time stays what it is. */
function exactCrew(minutes: number, people: number): Crew {
  const days = Math.max(1, Math.ceil(minutes / people / 60 / 8 - 1e-9));
  return { people, hours: minutes / people / 60 / days, days };
}

/** Everything about time and quantity, before any money. */
function jobsOf(p: Proposal, costs: Costs, charges: Charge[]): Job[] {
  const usual = (id: string): Source => (costs.usual?.includes(id) ? "usual" : "you");
  const jobs = p.programs.map((pr): Job => {
    const recurring = pr.chargeType === "recurring";
    const est = estimateProgram(p.property, pr, p.assumptions);
    const months = termMonthsOf(pr, p.document.options.contractMonths);
    const crew = Math.max(1, Math.floor(pr.technicians || 1));
    const counted = visitsInTerm(pr.frequency, months, { start: pr.planStart, manual: costs.visits?.[pr.id] });
    const charge = charges.find((c) => c.programId === pr.id && c.phase === "recurring");
    const monthly = charge?.unit === "month";
    const waived = termsForProgram(p, pr).some((t) => t.kind === "initial_fee" && t.state === "waived");
    const first = recurring && (waived || charges.some((c) => c.programId === pr.id && c.phase === "initial"));
    const plan = planOf(pr);
    // An initial service with a price of its own is the first of the scheduled services, and not one more.
    const firstCounts = first && (costs.firstCounts?.[pr.id] ?? initialReplaces(pr, charges));

    const own = costs.visit?.[pr.id] ?? {};
    const each: Record<ID, number> = {};
    for (const e of pr.equipment) each[e.id] = own.each?.[e.id] ?? deviceServiceMinutes(e, p.assumptions);
    const people = own.people ?? crew;
    // The time per service is the time of everyone together. The devices are inside it: their minutes only say how it changes with the scope.
    const typedTime = plan && own.fixed == null && !own.each ? plan.minutes : null;
    const inside = add(pr.equipment.map((e) => devicesPerVisit(e) * each[e.id]));
    if (typedTime != null && inside > typedTime) for (const id of Object.keys(each)) each[id] = (each[id] * typedTime) / inside;
    const fixed = own.fixed ?? (typedTime != null ? Math.max(0, typedTime - inside) / people : plan && !own.each ? null : Math.round(Math.max(0, est.recurring.technicianMinutes - est.deviceServicing.minutes) / crew));
    const drive = est.externalTravel ? est.externalTravel.roundTripMinutes * people : 0;
    const minutes = fixed == null ? null : people * fixed + drive + add(pr.equipment.map((e) => devicesPerVisit(e) * each[e.id]));

    // Work done once: the whole job, a separate first visit, or devices to install. It costs labor even when the fee is waived.
    const why = !recurring ? "job" : first ? "first" : "install";
    const install = add(est.initial.lines.filter((l) => l.component === "install" || l.key === "init_doc_mapping").map((l) => l.minutes));
    const added = pr.equipment.some((e) => purchasedQuantity(e) > 0);
    const guess = why === "install" ? (added ? install : 0) : est.initial.technicianMinutes + (est.externalTravel?.technicianMinutes ?? 0);
    const typed = costs.once?.[pr.id];
    // The job, or a first service with a time of its own. A price says nothing about how long it takes.
    const entered = !plan || typed ? null : why === "job" ? plan.minutes : why === "first" ? (plan.firstMinutes ?? null) : null;
    const work = typed ?? (entered != null ? exactCrew(entered, crew) : plan && why !== "install" ? null : guess > 0 ? crewOf(guess, crew) : null);
    const once = work && { ...work, minutes: entered ?? work.people * work.hours * work.days * 60, by: typed ? usual(`once:${pr.id}`) : entered != null ? ("quote" as const) : ("estimate" as const), why: why as "job" | "first" | "install" };

    return {
      id: pr.id,
      name: pr.name,
      site: p.property.name || p.customer.name || "This site",
      recurring,
      cadence: frequencyLabel(pr.frequency),
      months,
      visits: recurring ? (counted.visits == null ? null : Math.max(0, counted.visits - (firstCounts ? 1 : 0))) : 0,
      visitsNote: counted.note,
      visitsBy: counted.basis === "manual" ? "you" : counted.basis === "standard" ? "estimate" : "quote",
      billed: !monthly ? null : (costs.months?.[pr.id] ?? (pr.frequency.kind === "seasonal" ? null : months)),
      monthly,
      first,
      firstCounts,
      ...(plan ? { planned: { minutes: plan.minutes, estimate: Math.round(recurring && !(why === "job") ? est.recurring.technicianMinutes : est.initial.technicianMinutes) } } : {}),
      time: { people, fixed, each, minutes, by: { people: own.people != null ? usual(`visit:${pr.id}`) : typedTime != null ? "quote" : "estimate", fixed: own.fixed != null ? usual(`visit:${pr.id}`) : typedTime != null ? "quote" : "estimate", each: own.each ? usual(`visit:${pr.id}`) : typedTime != null ? "quote" : "estimate" } },
      once,
      devices: pr.equipment.filter((e) => e.quantity > 0 || purchasedQuantity(e) > 0).map((e) => ({ id: e.id, name: capital(deviceNoun(deviceTag(e), Math.max(e.quantity, purchasedQuantity(e)))), tag: deviceTag(e), total: e.quantity, perVisit: devicesPerVisit(e), status: deviceStatus(e), buy: purchasedQuantity(e) })),
    };
  });
  // Rates by site: every row of a schedule is a site with its own price and the same schedule.
  for (const s of p.portfolioSchedules) {
    const months = p.document.options.contractMonths;
    const counted = visitsInTerm(s.frequency, months, { manual: costs.visits?.[s.id] });
    const own = costs.visit?.[s.id];
    const people = own?.people ?? 1;
    jobs.push({ id: s.id, name: s.title || s.code, site: "", recurring: true, cadence: frequencyLabel(s.frequency), months, visits: counted.visits, visitsNote: counted.note, visitsBy: counted.basis === "manual" ? "you" : "quote", billed: null, monthly: false, first: false, firstCounts: false, time: { people, fixed: own?.fixed ?? null, each: {}, minutes: own?.fixed != null ? own.fixed * people : null, by: { people: "you", fixed: "you", each: "you" } }, once: null, devices: [] });
  }
  return jobs;
}

export const adjustable = (c: Pick<Charge, "phase" | "lineId">) => c.phase === "recurring" || c.phase === "initial" || (c.phase === "extra" && !!c.lineId);

export function profitOf(p: Proposal, costs: Costs = {}, items: Pick<EquipmentItem, "id" | "purchaseCostCents">[] = []): Profit {
  const prices = priceProposal(p);
  const charges = chargesOf(p, prices);
  const jobs = jobsOf(p, costs, charges);
  const job = (id: ID | null) => jobs.find((j) => j.id === id);
  const missing: Missing[] = [];
  const open: string[] = [];
  const need = (field: Field, question: string, hint: string, ids: { jobId?: ID; refId?: ID } = {}) => missing.push({ id: [field, ids.refId ?? ids.jobId].filter(Boolean).join(":"), field, question, hint, ...ids });
  const several = jobs.length > 1;
  const named = (j: Job | undefined, text: string) => (several && j ? `${j.name}: ${text}` : text);
  const by = (id: string): Source => (costs.usual?.includes(id) ? "usual" : "you");

  // ── The quote itself ──
  const question = openQuestion(p, prices);
  if (question?.blocking) need("quote", question.text, "Answer this in the quote first. The worksheet follows it.");
  if (!jobs.length) need("quote", "Add a service first.", "There is nothing to price yet.");
  for (const r of prices) if (r.equipment.unpriced.length) need("price", `What does the customer pay for ${r.equipment.unpriced.join(" and ")}?`, "It is marked as billed separately but has no price.", { jobId: r.programId });

  // ── Revenue ──
  const revenue: RevenueLine[] = charges
    .filter((c) => c.phase !== "option")
    .map((c) => {
      const j = job(c.programId);
      const units = c.unit === "visit" ? (j?.visits == null ? null : timesBilled(c, j.visits, j.firstCounts)) : c.unit === "month" ? (c.phase === "recurring" ? (j?.billed ?? null) : (costs.months?.[c.programId!] ?? j?.months ?? null)) : 1;
      return { id: c.id, jobId: c.programId, site: j?.site ?? "", program: j?.name ?? "", label: c.label, phase: c.unit === "visit" || c.unit === "month" ? "recurring" : "initial", kind: c.phase === "equipment" ? "equipment" : "service", unitCents: c.cents, unit: c.unit, units, cents: units == null ? null : c.cents * units, confirmed: c.confirmed, adjustable: adjustable(c) } as RevenueLine;
    });
  for (const s of p.portfolioSchedules) {
    const j = job(s.id)!;
    const unpriced = s.rows.filter((r) => r.rateCents == null).length;
    if (unpriced) need("price", `${count(unpriced, "site")} in ${j.name} ${unpriced === 1 ? "has" : "have"} no price.`, "Add the missing rates to the schedule.", { jobId: s.id });
    for (const r of s.rows) if (r.rateCents != null) revenue.push({ id: `${s.id}:${r.id}`, jobId: s.id, site: r.name, program: j.name, label: r.name, phase: "recurring", kind: "service", unitCents: r.rateCents, unit: "visit", units: j.visits, cents: j.visits == null ? null : r.rateCents * j.visits, confirmed: true, adjustable: false });
  }
  for (const j of jobs) {
    if (j.recurring && j.visits == null) need("visits", named(j, "how many visits are in the term?").replace(/^h/, "H"), j.visitsNote, { jobId: j.id });
    if (j.monthly && j.billed == null) need("months", named(j, "how many months are billed?").replace(/^h/, "H"), "The service is seasonal, so confirm whether every month is billed.", { jobId: j.id });
  }
  for (const l of revenue) if (!l.confirmed && l.unitCents > 0) open.push(`${several && l.program !== l.label ? `${l.program}: ` : ""}${usd(l.unitCents)} ${l.unit === "visit" ? perService() : l.unit === "month" ? "per month" : "one time"} is a suggested price. Confirm it with the customer price.`);

  // ── Costs ──
  const lines: CostLine[] = [];
  const recurring = jobs.some((j) => j.recurring);
  const initial = revenue.some((l) => l.phase === "initial") || jobs.some((j) => !j.recurring || j.once || j.devices.some((d) => d.buy > 0));
  const oncePhase: Phase = initial || !recurring ? "initial" : "recurring";
  const sitesOf = (j: Job) => p.portfolioSchedules.find((s) => s.id === j.id)?.rows.filter((r) => r.rateCents != null).length ?? 1;

  for (const j of jobs) {
    const pr = p.programs.find((x) => x.id === j.id);
    if (j.recurring) {
      if (j.time.minutes == null) need("time", named(j, j.planned ? "how long does one service take?" : "how long is one visit?").replace(/^h/, "H"), j.planned ? `The price doesn’t say how long the work takes. For everyone together${j.planned.estimate ? `; the planning details estimate ${hoursText(j.planned.estimate)}` : ""}.` : "Average time at one site, for each person.", { jobId: j.id });
      const visits = j.visits == null ? null : j.visits * sitesOf(j);
      const devices = pr?.equipment.filter((e) => e.quantity > 0 && j.time.each[e.id] > 0) ?? [];
      const drive = (pr?.externalTravelMinutesOneWay ?? 0) * 2;
      const minutes = visits == null || j.time.fixed == null ? null : visits * j.time.people * (j.time.fixed + drive) + add(devices.map((e) => inspections(e, visits) * j.time.each[e.id]));
      const parts = [`${j.time.people > 1 ? `${j.time.people} people × ` : ""}${fmtNum(j.time.fixed, Number.isInteger(j.time.fixed) ? 0 : 1)} min`, ...(drive ? [`${j.time.people > 1 ? `${j.time.people} × ` : ""}${fmtNum(drive)} min driving`] : []), ...devices.map((e) => `${fmtNum(tidy(devicesPerVisit(e)), Number.isInteger(tidy(devicesPerVisit(e))) ? 0 : 1)} × ${tidy(j.time.each[e.id])} min`)];
      lines.push({ id: `labor:${j.id}`, jobId: j.id, group: "labor", label: named(j, "Service visits"), phase: "recurring", minutes: minutes ?? undefined, cents: minutes == null || costs.wage == null ? (minutes === 0 ? 0 : null) : laborCents(minutes, costs.wage), formula: minutes == null ? "Time per visit is still open" : `${count(visits!, "visit")} × (${parts.join(" + ")}) = ${hoursText(minutes)}${costs.wage != null ? ` × ${usd(costs.wage)}` : ""}`, by: j.time.by.fixed === "quote" ? "quote" : j.time.by.fixed === "estimate" && j.time.by.each === "estimate" ? "estimate" : j.time.by.fixed === "estimate" ? j.time.by.each : j.time.by.fixed });
    }
    if (j.planned && !j.once && (j.first || !j.recurring)) {
      need("first", named(j, j.recurring ? "how long does the first service take?" : "how long does the job take?").replace(/^h/, "H"), j.recurring ? "For everyone together. Its price is a price, and says nothing about the time." : "For everyone together.", { jobId: j.id });
      lines.push({ id: `once:${j.id}`, jobId: j.id, group: "labor", label: named(j, j.recurring ? "First visit" : "Work on site"), phase: "initial", cents: null, formula: "Time still open", by: "you" });
    }
    if (j.once) {
      const { people, hours, days, minutes } = j.once;
      lines.push({ id: `once:${j.id}`, jobId: j.id, group: "labor", label: named(j, j.once.why === "job" ? "Work on site" : j.once.why === "first" ? "First visit" : "Installation"), phase: "initial", minutes, cents: minutes === 0 ? 0 : costs.wage == null ? null : laborCents(minutes, costs.wage), formula: `${count(people, "person").replace("persons", "people")} × ${count(hours, "hour")}${days > 1 ? ` × ${days} days` : ""} = ${hoursText(minutes)}${costs.wage != null ? ` × ${usd(costs.wage)}` : ""}`, by: j.once.by });
    }
    // Work agreed on top of the route has its own time. Until it is known the job isn't fully costed.
    for (const t of pr ? termsForProgram(p, pr).filter((x) => x.kind === "instruction" && x.text && (x.origin === "negotiation" || costs.work?.[x.id] != null)) : []) {
      const each = costs.work?.[t.id];
      const visits = j.recurring ? (j.visits == null ? null : j.visits * sitesOf(j)) : 1;
      if (each == null) need("work", `How many minutes does this add${j.recurring ? " to each visit" : ""}? ${t.text}`, "Time on site for everyone together. Enter 0 if it fits in the time you already have.", { jobId: j.id, refId: t.id });
      const minutes = each == null || visits == null ? null : each * visits;
      lines.push({ id: `work:${t.id}`, jobId: j.id, group: "labor", label: named(j, t.text!.replace(/[.\s]+$/, "")), phase: j.recurring ? "recurring" : "initial", minutes: minutes ?? undefined, cents: minutes == null ? null : minutes === 0 ? 0 : costs.wage == null ? null : laborCents(minutes, costs.wage), formula: each == null ? "Time not answered" : `${j.recurring ? `${count(visits ?? 0, "visit")} × ` : ""}${fmtNum(each, Number.isInteger(each) ? 0 : 1)} min${costs.wage != null ? ` × ${usd(costs.wage)} an hour` : ""}`, by: "you" });
    }
    for (const d of j.devices) {
      if (!d.buy) {
        lines.push({ id: `equipment:${d.id}`, jobId: j.id, group: "equipment", label: d.name, phase: oncePhase, cents: 0, formula: `${fmtNum(d.total)} already on site, nothing to buy`, by: "quote" });
        continue;
      }
      const item = items.find((i) => i.id === pr?.equipment.find((e) => e.id === d.id)?.catalogItemId);
      const typed = costs.equipment?.[d.id];
      const unit = typed ?? item?.purchaseCostCents ?? null;
      if (unit == null) need("equipment", `What does one ${deviceNoun(d.tag, 1)} cost to buy?`, `${fmtNum(d.buy)} ${d.status === "replacement" ? "replacements" : "new"} for this job.`, { jobId: j.id, refId: d.id });
      lines.push({ id: `equipment:${d.id}`, jobId: j.id, group: "equipment", label: d.name, phase: "initial", cents: unit == null ? null : unit * d.buy, formula: `${fmtNum(d.buy)} ${d.status}${unit != null ? ` × ${usd(unit)}` : ""}`, by: typed != null ? by(`equipment:${d.id}`) : "catalog" });
    }
    const s = costs.supplies?.[j.id];
    if (!s) need("supplies", named(j, "supplies and materials?").replace(/^s/, "S"), j.recurring ? "Bait, products and other materials used at each visit." : "Everything used on the job besides the devices.", { jobId: j.id });
    lines.push(...spread(`supplies:${j.id}`, j.id, "supplies", named(j, "Supplies"), s, j.recurring ? (j.visits == null ? null : j.visits * sitesOf(j)) : 0, j.recurring && !j.first ? 0 : 1, j.months, j.recurring ? (j.once ? "initial" : oncePhase) : "initial", by(`supplies:${j.id}`)));
  }

  const hours = add(lines.map((l) => l.minutes ?? 0));
  if (costs.wage == null && (hours > 0 || jobs.some((j) => j.time.minutes == null))) need("wage", "What does one hour of labor cost you?", "Pay, taxes and benefits for one person. This is not your selling rate.");

  const visitsAll = total(jobs.filter((j) => j.recurring).map((j) => (j.visits == null ? null : j.visits * sitesOf(j))));
  const firsts = jobs.filter((j) => !j.recurring || j.first).length;
  const longest = Math.max(0, ...jobs.filter((j) => j.recurring).map((j) => j.months));
  if (!costs.other) {
    need("other", "Any travel, reporting or other cost?", "Mileage, permits, reports, disposal. Choose None if there isn't any.");
    lines.push({ id: "other", jobId: null, group: "other", label: "Travel, reporting and other", phase: oncePhase, cents: null, formula: "", by: "you" });
  } else for (const o of costs.other) lines.push(...spread(`other:${o.id}`, null, "other", o.label, o, visitsAll, firsts, longest || 1, oncePhase, by("other")));

  // ── Commissions: a flat amount for the deal, or a rate on a stated base ──
  const on = (kind: "service" | "all", phase?: Phase) => total(revenue.filter((l) => (!phase || l.phase === phase) && (kind === "all" || l.kind === "service")).map((l) => l.cents));
  const phases: Phase[] = [...(initial ? (["initial"] as const) : []), ...(recurring ? (["recurring"] as const) : [])];
  for (const [who, label] of [["sales", "Sales commission"], ["production", "Production commission"]] as const) {
    const c = costs[who];
    if (!c) need(who, `${label}?`, who === "sales" ? "A share of the sale, or a dollar amount." : "Paid for completed service, if your branch uses one.");
    if (c?.kind === "none") {
      lines.push({ id: who, jobId: null, group: "commission", label, phase: phases[0] ?? "initial", cents: 0, formula: "None", by: by(who) });
      continue;
    }
    const base = c?.kind === "rate" ? on(c.on) : on("all");
    const whole = !c || (c.kind === "rate" && base == null) ? null : c.kind === "rate" ? applyPct(base!, c.pct) : c.cents;
    // The two periods always add up to the whole amount, to the cent.
    let left = whole;
    phases.forEach((phase, i) => {
      const part = c?.kind === "rate" ? on(c.on, phase) : on("all", phase);
      const last = i === phases.length - 1;
      const cents = whole == null || (part == null && !last) ? null : last ? left : c!.kind === "rate" ? applyPct(part!, c!.pct) : base ? roundCents((whole * part!) / base) : 0;
      if (left != null && cents != null) left -= cents;
      const text = !c ? "" : c.kind === "rate" ? `${tidy(c.pct)}% of ${part == null ? "revenue" : usd(part)}${c.on === "service" ? " service revenue" : " revenue"}` : phases.length > 1 ? `${usd(c.cents)} for the deal, shared by revenue` : "Flat amount";
      lines.push({ id: phases.length > 1 ? `${who}:${phase}` : who, jobId: null, group: "commission", label, phase, cents, formula: text, by: by(who) });
    });
  }

  // Asked in the order a rep would think of them.
  missing.sort((a, b) => ASKED.indexOf(a.field) - ASKED.indexOf(b.field));

  // ── Totals ──
  const sum = (view: View): Sums => {
    const r = revenue.filter((l) => view === "combined" || l.phase === view);
    const c = lines.filter((l) => view === "combined" || l.phase === view);
    const blocked = missing.some((m) => m.field === "quote" || m.field === "price");
    const rev = blocked ? null : total(r.map((l) => l.cents));
    const unknown = blocked || missing.some((m) => (m.field === "visits" || m.field === "time" || m.field === "months" || m.field === "work") && view !== "initial") || missing.some((m) => m.field === "first" && view !== "recurring");
    const expenses = unknown ? null : total(c.map((l) => l.cents));
    const profit = rev == null || expenses == null ? null : rev - expenses;
    const minutes = c.filter((l) => l.group === "labor").map((l) => l.minutes);
    return {
      revenue: rev,
      known: add(c.map((l) => l.cents ?? 0)),
      expenses,
      profit,
      margin: profit != null && rev! > 0 ? (profit * 100) / rev! : null,
      markup: profit != null && expenses! > 0 ? (profit * 100) / expenses! : null,
      hours: minutes.some((m) => m == null) ? null : add(minutes as number[]) / 60,
      groups: Object.fromEntries(GROUPS.map((g) => [g, total(c.filter((l) => l.group === g).map((l) => l.cents))])) as Record<Group, Cents | null>,
    };
  };
  const months = [...new Set(jobs.filter((j) => j.recurring).map((j) => j.months))].sort((a, b) => a - b);
  const span = !months.length ? "One-time job" : months.length === 1 ? count(months[0], "month") : `${months[0]} to ${months.at(-1)} months`;
  return {
    jobs,
    revenue,
    costs: lines,
    options: charges.filter((c) => c.phase === "option").map((c) => ({ label: c.label, cents: c.cents, basis: c.basis ?? "" })),
    missing,
    open,
    views: initial && recurring ? ["combined", "initial", "recurring"] : ["combined"],
    sums: { initial: sum("initial"), recurring: sum("recurring"), combined: sum("combined") },
    period: initial && recurring && revenue.some((l) => l.phase === "initial") ? `${span} plus one-time work` : span,
    months: longest || null,
  };
}

/** A cost per visit, per month or once, placed in the period it belongs to. */
function spread(id: string, jobId: ID | null, group: Group, label: string, c: { cents: Cents; per: Per } | undefined, visits: number | null, firsts: number, months: number, oncePhase: Phase, by: Source): CostLine[] {
  const line = (phase: Phase, cents: Cents | null, formula: string, part = ""): CostLine => ({ id: id + part, jobId, group, label, phase, cents, formula, by });
  if (!c) return [line(visits ? "recurring" : oncePhase, null, "")];
  if (c.cents === 0) return [line(visits ? "recurring" : oncePhase, 0, "None")];
  if (c.per === "once") return [line(oncePhase, c.cents, "Once")];
  if (c.per === "month") return [line(visits === 0 ? oncePhase : "recurring", c.cents * months, `${count(months, "month")} × ${usd(c.cents)}`)];
  const out: CostLine[] = [];
  if (visits !== 0) out.push(line("recurring", visits == null ? null : c.cents * visits, visits == null ? "Visits are still open" : `${count(visits, "visit")} × ${usd(c.cents)}`));
  if (firsts) out.push(line("initial", c.cents * firsts, `${visits === 0 ? count(firsts, "job") : count(firsts, "first visit")} × ${usd(c.cents)}`, visits === 0 ? "" : ":first"));
  return out;
}

// ───────────────────────── Changing the inputs ─────────────────────────

/** Enter one visit as total person-hours. Minutes per device are kept, so a change in scope still changes the time. */
export function visitHours(j: Job, hours: number): VisitTime {
  const devices = add(j.devices.map((d) => d.perVisit * (j.time.each[d.id] ?? 0)));
  const rest = hours * 60 - devices;
  if (rest >= 0 || devices === 0) return { people: j.time.people, fixed: Math.max(0, rest) / j.time.people, each: j.time.each };
  return { people: j.time.people, fixed: 0, each: Object.fromEntries(Object.entries(j.time.each).map(([id, m]) => [id, (m * hours * 60) / devices])) };
}

/** The same quote with one price changed. The original is never touched. */
export function withPrice(p: Proposal, chargeId: string, cents: Cents): Proposal {
  const c = chargesOf(p).find((x) => x.id === chargeId);
  const next = structuredClone(p);
  const pr = next.programs.find((x) => x.id === c?.programId);
  if (!c || !pr || !adjustable(c)) return next;
  const price = { cents, locked: true, lockedAt: null, note: "" };
  if (c.lineId) {
    const line = [...pr.pricing.additionalInitial, ...pr.pricing.additionalRecurring].find((l) => l.id === c.lineId);
    if (line) line.amountCents = cents;
  } else if (c.step) {
    const now = priceProgram(next, pr).recurring?.steps?.map((x) => x.cents) ?? [];
    now[c.step.index] = cents;
    pr.pricing.recurringOverride = { ...price, cents: now[0], steps: now };
  } else if (c.phase === "recurring") {
    // A monthly price has no price per service to multiply, so an initial service that followed one keeps its amount.
    const first = c.unit === "month" && followsRegular(pr) ? priceProgram(next, pr).initial.finalCents : null;
    pr.pricing.recurringOverride = { ...price, ...(c.unit === "month" ? { basis: "month" as const } : {}) };
    if (first) pr.pricing.initialOverride = { ...price, cents: first };
  } else pr.pricing.initialOverride = price;
  // An amount nobody has placed yet belongs to the old price, so it is no longer an open question here.
  dropTerms(next, (t) => t.kind === "price" && t.state === "unknown" && (t.programId === pr.id || (t.programId == null && next.programs.length === 1)));
  return next;
}

export type Target = { ok: true; cents: Cents; unit: ChargeUnit; profit: Profit } | { ok: false; reason: string };

/**
 * The lowest price of one charge that reaches a target margin for the whole deal.
 * Solved from the actual costs and commission bases, then proven by running the full calculation:
 * the price returned reaches the target and one cent less does not.
 */
export function targetPrice(p: Proposal, costs: Costs, pct: number, chargeId: string, items: Pick<EquipmentItem, "id" | "purchaseCostCents">[] = []): Target {
  const now = profitOf(p, costs, items);
  const line = now.revenue.find((l) => l.id === chargeId);
  const { revenue, expenses } = now.sums.combined;
  if (!line || !line.adjustable || !line.units) return { ok: false, reason: "This price can't be changed here." };
  if (now.missing.length || revenue == null || expenses == null) return { ok: false, reason: "Answer the open cost questions first." };
  const m = pct / 100;
  // An initial service that is a multiple of this price moves with it.
  const rule = line.phase === "recurring" && line.unit !== "month" ? p.programs.find((x) => x.id === line.jobId && !x.pricing.initialOverride && x.pricing.initialTimes?.baseCents == null)?.pricing.initialTimes : undefined;
  const first = rule ? now.revenue.find((l) => l.id === `${line.jobId}:initial`) : undefined;
  const units = line.units + (first ? rule!.times : 0);
  const moving = line.cents! + (first?.cents ?? 0);
  let fixed = expenses;
  let share = 0;
  let elsewhere = 0;
  for (const who of ["sales", "production"] as const) {
    const c = costs[who];
    if (c?.kind !== "rate") continue;
    fixed -= add(now.costs.filter((l) => l.id === who || l.id.startsWith(`${who}:`)).map((l) => l.cents ?? 0));
    const base = add(now.revenue.filter((l) => c.on === "all" || l.kind === "service").map((l) => l.cents ?? 0));
    const counted = c.on === "all" || line.kind === "service";
    if (counted) share += c.pct / 100;
    elsewhere += (c.pct / 100) * (base - (counted ? moving : 0));
  }
  const left = 1 - m - share;
  if (left <= 1e-9) return { ok: false, reason: `A ${tidy(pct)}% margin and ${tidy(share * 100)}% commission leave nothing to cover the costs, so no price reaches this target.` };
  const rest = revenue - moving;
  let cents = Math.max(0, Math.ceil((fixed + elsewhere - rest * (1 - m)) / (units * left) - 1e-6));
  if (!Number.isSafeInteger(cents) || cents > 100_000_000) return { ok: false, reason: "The price this needs is too high to be useful." };
  const at = (c: Cents) => profitOf(withPrice(p, chargeId, c), costs, items);
  const reaches = (x: Profit) => x.sums.combined.margin != null && x.sums.combined.margin >= pct - 1e-9;
  let profit = at(cents);
  for (let i = 0; i < 200 && !reaches(profit); i++) profit = at(++cents);
  if (!reaches(profit)) return { ok: false, reason: "No reliable price was found for this target." };
  for (let i = 0; i < 200 && cents > 0; i++) {
    const less = at(cents - 1);
    if (!reaches(less)) break;
    profit = less;
    cents--;
  }
  return { ok: true, cents, unit: line.unit, profit };
}

export interface Difference {
  hours: number | null;
  revenue: Cents | null;
  expenses: Cents | null;
  profit: Cents | null;
  /** Percentage points. */
  margin: number | null;
}
export function difference(from: Sums, to: Sums): Difference {
  const sub = (a: number | null, b: number | null) => (a == null || b == null ? null : b - a);
  return { hours: sub(from.hours, to.hours), revenue: sub(from.revenue, to.revenue), expenses: sub(from.expenses, to.expenses), profit: sub(from.profit, to.profit), margin: sub(from.margin, to.margin) };
}

export interface WhatIf {
  /** One charge, or every service price when absent. */
  chargeId?: string;
  cents?: Cents;
  discountPct?: number;
  /** Inspect every device at every visit. */
  allDevices?: boolean;
  /** Extra person-minutes at each visit, or on a one-time job. */
  extraMinutes?: number;
}
/** A scenario on copies. Nothing in the saved quote or worksheet changes. */
export function whatIf(p: Proposal, costs: Costs, w: WhatIf): { proposal: Proposal; costs: Costs } {
  let next = structuredClone(p);
  const mine = structuredClone(costs);
  // One that follows the regular price is discounted through it, once.
  const follows = (c: Charge) => c.phase === "initial" && p.programs.some((x) => x.id === c.programId && !x.pricing.initialOverride && !!x.pricing.initialTimes && x.pricing.initialTimes.baseCents == null);
  const charges = chargesOf(p).filter((c) => (w.chargeId ? c.id === w.chargeId : adjustable(c) && !follows(c)));
  if (w.cents != null && w.chargeId) next = withPrice(next, w.chargeId, w.cents);
  else if (w.discountPct) for (const c of charges) next = withPrice(next, c.id, Math.max(0, c.cents - applyPct(c.cents, w.discountPct)));
  if (w.allDevices) for (const pr of next.programs) if (pr.chargeType === "recurring") for (const e of pr.equipment) Object.assign(e, { perVisit: null, groups: undefined, servicedFraction: 1 });
  if (w.extraMinutes)
    for (const j of profitOf(p, costs).jobs) {
      if (j.recurring && j.time.fixed != null) mine.visit = { ...mine.visit, [j.id]: { people: j.time.people, each: j.time.each, fixed: Math.max(0, j.time.fixed + w.extraMinutes / j.time.people) } };
      else if (j.once) mine.once = { ...mine.once, [j.id]: { people: 1, days: 1, hours: Math.max(0, j.once.minutes + w.extraMinutes) / 60 } };
    }
  return { proposal: next, costs: mine };
}

// ───────────────────────── Review reminder ─────────────────────────

export type ReviewRole = "branch" | "region_sales" | "region";
export const ROLE_LABEL: Record<ReviewRole, string> = { branch: "Branch Manager", region_sales: "Region Sales Manager", region: "Region Manager" };

/** When a deal should be looked at by a manager. Editable, and provisional until Finance confirms it. */
export interface ReviewRule {
  thresholdCents: Cents;
  compare: "above" | "at_or_above";
  /** Compare each site on its own, or the whole opportunity. */
  by: "opportunity" | "site";
  charges: "all" | "service";
  /** Recurring service over the quoted term, or over one year. */
  basis: "term" | "annual";
  role: ReviewRole;
  confirmed: boolean;
}
export const DEFAULT_RULE: ReviewRule = { thresholdCents: 1_000_000, compare: "above", by: "opportunity", charges: "all", basis: "term", role: "branch", confirmed: false };

export interface Review {
  state: "none" | "review" | "basis" | "unknown";
  recurring: Cents;
  once: Cents;
  /** What was compared, in words. */
  text: string;
  reasons: string[];
  parts: { label: string; cents: Cents }[];
}

export function reviewOf(f: Profit, rule: ReviewRule = DEFAULT_RULE): Review {
  const over = (c: Cents) => (rule.compare === "above" ? c > rule.thresholdCents : c >= rule.thresholdCents);
  const counted = f.revenue.filter((l) => rule.charges === "all" || l.kind === "service");
  const months = (l: RevenueLine) => f.jobs.find((j) => j.id === l.jobId)?.months ?? 12;
  const value = (l: RevenueLine) => (l.phase === "recurring" && rule.basis === "annual" && l.cents != null ? roundCents((l.cents * 12) / Math.max(1, months(l))) : (l.cents ?? 0));
  const sites = rule.by === "site" ? [...new Set(counted.map((l) => l.site))] : [null];
  const rows = sites.map((site) => {
    const mine = counted.filter((l) => site == null || l.site === site);
    return { site, recurring: add(mine.filter((l) => l.phase === "recurring").map(value)), once: add(mine.filter((l) => l.phase === "initial").map(value)), lines: mine };
  });
  const span = rule.basis === "annual" ? "in one year" : f.months ? `over ${count(f.months, "month")}` : "over the term";
  // Cents matter next to the limit: $10,000.01 must not read as $10,000.
  const money = (c: Cents) => formatMoney(c, { showCents: c % 100 !== 0 });
  const limit = money(rule.thresholdCents);
  const at = (r: (typeof rows)[number]) => (r.site ? ` at ${r.site}` : "");
  const top = rows.find((r) => over(r.recurring) || over(r.once)) ?? rows.find((r) => over(r.recurring + r.once)) ?? [...rows].sort((a, b) => b.recurring + b.once - a.recurring - a.once)[0] ?? { site: null, recurring: 0, once: 0, lines: [] };
  const reasons: string[] = [];
  if (f.missing.some((m) => m.field === "quote" || m.field === "price")) reasons.push("A price in the quote is still open.");
  if (f.missing.some((m) => m.field === "visits" || m.field === "months")) reasons.push("The number of visits or billed months isn't confirmed.");
  if (f.revenue.some((l) => !l.confirmed && l.unitCents > 0)) reasons.push("A price hasn't been confirmed yet.");
  const crossed = over(top.recurring) || over(top.once);
  const state: Review["state"] = crossed ? "review" : reasons.length ? "unknown" : over(top.recurring + top.once) ? "basis" : "none";
  const parts = [top.recurring ? `${money(top.recurring)} recurring service ${span}` : "", top.once ? `${money(top.once)} one-time` : ""].filter(Boolean).join(" and ") || "Nothing is priced yet";
  const word = rule.compare === "above" ? "above" : "at or above";
  const text =
    state === "review"
      ? `${over(top.recurring) ? `${money(top.recurring)} recurring service ${span}` : `${money(top.once)} one-time revenue`}${at(top)} is ${word} ${limit}.`
      : state === "basis"
        ? `${parts}${at(top)}. Neither is ${word} ${limit} alone. Together they are ${money(top.recurring + top.once)}.`
        : state === "unknown"
          ? `${parts}${at(top)} so far. The reminder is set for amounts ${word} ${limit}.`
          : `${parts}${at(top)}. The reminder is set for amounts ${word} ${limit}.`;
  return { state, recurring: top.recurring, once: top.once, text, reasons, parts: top.lines.filter((l) => l.cents != null).map((l) => ({ label: [f.jobs.length > 1 || rule.by === "site" ? l.program || l.site : "", l.label].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(": "), cents: value(l) })) };
}
