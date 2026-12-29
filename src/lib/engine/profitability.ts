import type { Proposal } from "../types";
import { priceProposal } from "./pricing";
import { roundCents, applyPct } from "./money";
import { frequencyLabel } from "./frequency";

export const sheetKey = (id: string) => "profitability:v1:" + id;
export const reviewAbove = (recurring: number, once: number) => recurring > 1_000_000 || once > 1_000_000;
export type Values = Record<string, string>;
export function numberField(s?: string): number | null {
  const t = s?.trim();
  if (!t || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) && n <= 99999999 ? n : null;
}

/** No margins or cost assumptions belong to the customer proposal or AI transcript. */
export function dealRevenue(p: Proposal, visits: Values = {}) {
  const months = p.document.options.contractMonths;
  let recurring = 0, once = 0, minutes = 0, extraMinutes = 0;
  const problems: string[] = [];
  const rows = priceProposal(p).map((r,i) => {
    const pr = p.programs[i];
    const monthly = r.billing?.fixedMonthlyCents;
    const fixed = monthly != null;
    const average = r.visitsPerYear * months / 12;
    const uncertain = (["custom","seasonal"].includes(pr.frequency.kind) || months % 12 !== 0 && ["weekly","biweekly","five_day_weekly"].includes(pr.frequency.kind) || !Number.isInteger(average));
    const manual = visits[pr.id]?.trim();
    const count = !r.recurring ? 0 : manual ? Number(manual) : uncertain ? 0 : average;
    if (r.recurring && (!Number.isSafeInteger(count) || count < 1 || count > 100000 || (manual && !/^[0-9]+$/.test(manual)))) problems.push("Confirm a whole visit count for " + pr.name + ".");
    if (fixed && pr.frequency.kind === "seasonal") problems.push("Confirm seasonal billing months separately.");
    if (r.equipment.unpriced.length) problems.push("Price the billable equipment in Equipment.");
    if (r.recurring && (!Number.isInteger(months) || months < 1)) problems.push("Confirm contract months in Pricing.");
    if (r.recurring && (pr.chargeType === "one_time" || pr.billing.method === "one_time" || pr.frequency.kind === "one_time")) problems.push("Confirm the billing method in Services.");
    const units = fixed ? months : count;
    const amount = r.recurring ? (monthly ?? r.recurring.finalCents) * units : 0;
    const initial = r.initial.finalCents + r.equipment.totalCents;
    recurring += amount;
    once += initial;
    const travel = r.estimate.externalTravel?.technicianMinutes ?? 0;
    if (r.recurring) minutes += count * (r.recurring.technicianMinutes + travel);
    if (!r.recurring || r.initial.finalCents > 0 || pr.equipment.some(e => e.installMinutesEach > 0 && e.quantity > 0))
      minutes += r.initial.technicianMinutes + travel;
    for (const e of pr.equipment) extraMinutes += count * e.quantity * (1 - (e.servicedFraction ?? 1)) * e.serviceMinutesEach;
    return { id:pr.id, name:pr.name, cadence: frequencyLabel(pr.frequency), count, uncertain, units, fixed, amount, initial,
      rate: r.recurring ? monthly ?? r.recurring.finalCents : initial, recurring: !!r.recurring };
  });
  if (p.portfolioSchedules.length || p.specialtyItems.some(s => s.approved)) problems.push("Review portfolio or specialty pricing separately. This worksheet covers program charges only.");
  if (!rows.length) problems.push("Add a program first.");
  if (!Number.isSafeInteger(recurring + once) || recurring + once < 0) problems.push("Check the quote amounts.");
  const revenue = problems.length ? null : recurring + once;
  return { months, rows, recurring, once, revenue, review: revenue != null && reviewAbove(recurring,once), problems,
    suggestedHours: Math.round(minutes / .6) / 100, fullCoverageHours: Math.round(extraMinutes / .6) / 100 };
}

/** Percentages apply to total revenue only when chosen. Flat commissions are dollar costs. */
export function profit(revenue: number | null, fields: Values, extraHours = 0) {
  const names = ["hours","wage","equipment","supplies","sales","production","misc"];
  const n = names.map(k => numberField(fields[k]));
  if (revenue == null || !Number.isSafeInteger(revenue) || revenue < 0 || n.some(value => value == null)) return null;
  const [hours,wage,equipment,supplies,sales,production,misc] = n as number[];
  const flat = fields.commission === "flat";
  if (!flat && (sales > 100 || production > 100)) return null;
  const labor = roundCents((hours + extraHours) * Math.round(wage * 100));
  const cost = labor + Math.round(equipment*100) + Math.round(supplies*100) + Math.round(misc*100);
  const commission = flat ? Math.round(sales*100) + Math.round(production*100) : applyPct(revenue,sales) + applyPct(revenue,production);
  const expenses = cost + commission;
  if (!Number.isSafeInteger(expenses) || expenses < 0) return null;
  const earnings = revenue - expenses;
  const margin = revenue > 0 ? earnings * 100 / revenue : null;
  const goal = numberField(fields.target);
  const available = goal == null ? 0 : 10000 - Math.round(goal*100) - (flat ? 0 : Math.round((sales+production)*100));
  const fixed = cost + (flat ? commission : 0);
  let target = available > 0 && Number.isSafeInteger(fixed * 10000) ? Math.max(1, Math.ceil(fixed * 10000 / available)) : null;
  // Rounding two commissions separately can move the target by a cent.
  if (target != null && goal != null && !flat) {
    const goalBp = Math.round(goal*100);
    while (Number.isSafeInteger(target*10000) && (target-cost-applyPct(target,sales)-applyPct(target,production))*10000 < target*goalBp) target++;
    if (!Number.isSafeInteger(target*10000)) target = null;
  }
  return { labor, commission, expenses, earnings, margin, target, goal };
}
