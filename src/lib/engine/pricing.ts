import type { Cents, EstimatingAssumptions, LineItem, PriceOverride, Proposal, ServiceProgram } from "../types";
import { estimateProgram, type EstimateResult } from "./estimator";
import { presentBilling, termMonthsOf, visitsPerYear, type BillingPresentation } from "./frequency";
import { STARTING_RATE, planOf, planPrice, timesCents, timesFault, timesText, type Need, type PlanPrice } from "./labor";
import { applyPct, formatMoney, laborCents, roundCents } from "./money";

/**
 * Deterministic pricing engine. The AI never performs arithmetic: every number
 * shown to the user or customer is produced here and is reproducible from the
 * proposal's stored assumptions snapshot.
 *
 * Rules: labor and equipment stay separate; no hidden rounding (one half-up
 * rounding to cents per amount, disclosed); no automatic minimum, markup or
 * discount — each must be explicitly enabled and is shown as its own line.
 */

export interface PriceComponent {
  label: string;
  cents: Cents;
  formula: string;
  kind: "labor" | "line" | "adjustment" | "travel" | "times";
}

/** Where a price comes from. "estimate" = the time on site an older program was calculated with. */
export type PriceBasis = "set" | "hourly" | "doors" | "times" | "estimate" | "open";
/** What a price waits for: something about the work, the regular price, what a multiple is based on, or a decision about the initial service. */
export type PriceNeed = Need | "regular" | "base" | "initial";

export interface PricePoint {
  technicianMinutes: number;
  /** What was entered comes to this, whatever the price is. Null = nothing to work out. */
  calculatedCents: Cents | null;
  components: PriceComponent[];
  overrideCents: Cents | null;
  locked: boolean;
  /** Null = there is no price yet. It is never shown as $0. */
  finalCents: Cents | null;
  basis: PriceBasis;
  needs: PriceNeed | null;
  /** The rep set it, or entered everything it is worked out from. */
  confirmed: boolean;
  /** The amount of each service of an unequal rotation, in order. `finalCents` is the first one. */
  steps: { doors: number; cents: Cents }[] | null;
  differenceCents: Cents | null;
  /** Final price ÷ technician hours (cents/hour). Internal only. */
  effectiveHourlyYieldCents: Cents | null;
  belowTarget: boolean;
}

export interface EquipmentLine {
  allocationId: string;
  name: string;
  quantity: number;
  unitPriceCents: Cents | null;
  totalCents: Cents | null;
  priceSource: string;
}

/** A charge the customer sees on its own line, with how it repeats. */
export interface SeparateCharge {
  id: string;
  label: string;
  description: string;
  cents: Cents;
  phase: "initial" | "recurring";
  basis: "once" | "visit" | "month";
  kind: NonNullable<LineItem["kind"]>;
  shared?: boolean;
  /** The price of one, when several were bought at the same price. */
  each?: Cents;
}

export interface ProgramPricingResult {
  programId: string;
  /** The rep's own entries set the price. Without them an older program keeps the way it was calculated. */
  plan: PlanPrice | null;
  rateCentsPerHour: Cents;
  rateSource: "proposal_override" | "customer_override" | "default";
  estimate: EstimateResult;
  recurring: PricePoint | null;
  initial: PricePoint;
  equipment: { lines: EquipmentLine[]; totalCents: Cents; unpriced: string[] };
  /** Charges billed on top of the program price, each shown once. */
  charges: SeparateCharge[];
  billing: BillingPresentation | null;
  visitsPerYear: number;
  contractTotal: { months: number; visits: number; cents: Cents; formula: string } | null;
  advisories: string[];
}

/** Built from a conversation. In a proposal built step by step, the steps themselves are where a price is seen and accepted. */
export const isWritten = (p: Pick<Proposal, "templateUsed">) => p.templateUsed === "quick_build" || p.templateUsed === "proposal_engine";

/** The rate the rep sells an hour at: for this service, this proposal, this customer, or the default it was made with. */
export function resolveRate(p: Pick<Proposal, "laborRateOverrideCents" | "customer" | "assumptions">, pr?: Pick<ServiceProgram, "labor">): {
  cents: Cents;
  source: ProgramPricingResult["rateSource"];
} {
  // An hour that costs nothing is no rate of a service priced by the hour. It keeps the one it had.
  const own = pr && planOf(pr) ? (p.laborRateOverrideCents || null) : p.laborRateOverrideCents;
  if (pr?.labor?.rateCents) return { cents: pr.labor.rateCents, source: "proposal_override" };
  if (own != null) return { cents: own, source: "proposal_override" };
  if (p.customer.laborRateOverrideCents != null) return { cents: p.customer.laborRateOverrideCents, source: "customer_override" };
  // A proposal from before the rep had a rate carries a sample nobody chose. Its old estimate keeps it, a service priced by the rep's own entries doesn't.
  if (pr && planOf(pr) && p.assumptions.sampleRate) return { cents: STARTING_RATE, source: "default" };
  return { cents: p.assumptions.laborRateCentsPerHour, source: "default" };
}

/**
 * Is this line billed on its own? New lines always are. An older line was added into the calculated
 * price, so it only stands alone when a set price replaced that calculation (which never included it).
 */
export const isSeparate = (l: LineItem, override: PriceOverride | null, planned = false) => l.approved && l.amountCents > 0 && (l.separate ?? (planned || override != null));

export function separateCharges(pr: ServiceProgram): SeparateCharge[] {
  const planned = !!planOf(pr);
  const of = (l: LineItem, phase: "initial" | "recurring"): SeparateCharge => ({ id: l.id, label: l.label, description: l.description, cents: l.amountCents, phase, basis: l.basis ?? (phase === "initial" ? "once" : "visit"), kind: l.kind ?? "other", shared: l.shared, ...(l.pieces && l.pieces.count > 1 && l.pieces.count * l.pieces.each === l.amountCents ? { each: l.pieces.each } : {}) });
  return [
    ...pr.pricing.additionalInitial.filter((l) => isSeparate(l, pr.pricing.initialOverride, planned)).map((l) => of(l, "initial")),
    ...(pr.chargeType === "recurring" ? pr.pricing.additionalRecurring.filter((l) => isSeparate(l, pr.pricing.recurringOverride, planned)).map((l) => of(l, "recurring")) : []),
  ];
}

const rateText = (c: Cents) => `${formatMoney(c)}/hr`;
const minText = (m: number) => (Number.isInteger(m) ? `${m}` : m.toFixed(1));

function buildPoint(
  label: string,
  minutes: number,
  rate: Cents,
  lines: LineItem[],
  override: PriceOverride | null,
  program: ServiceProgram,
  assumptions: EstimatingAssumptions,
  travelMinutes: number,
): PricePoint {
  const components: PriceComponent[] = [];
  const labor = laborCents(minutes, rate);
  components.push({
    label: `${label} labor`,
    cents: labor,
    kind: "labor",
    formula: `${minText(minutes)} technician-min ÷ 60 × ${rateText(rate)} = ${formatMoney(labor)}${Number.isInteger((minutes * rate) / 60) ? "" : " (rounded to nearest cent)"}`,
  });
  if (travelMinutes > 0 && program.pricing.billExternalTravel) {
    const t = laborCents(travelMinutes, rate);
    components.push({ label: "External travel (approved billable)", cents: t, kind: "travel", formula: `${minText(travelMinutes)} technician-min ÷ 60 × ${rateText(rate)} = ${formatMoney(t)}` });
  }
  for (const l of lines) {
    if (!l.approved || l.separate) continue;
    components.push({ label: l.label, cents: l.amountCents, kind: "line", formula: `Approved additional charge ${formatMoney(l.amountCents)}` });
  }
  const calculated = adjusted(components, program, assumptions);
  const locked = !!override?.locked;
  // A stated monthly price is authoritative; the per-visit figure is only its equivalent.
  const overrideCents = override ? (override.basis === "month" ? monthlyToVisit(override.cents, program) : override.cents) : null;
  const finalCents = overrideCents ?? calculated;
  const yieldC = minutes > 0 ? roundCents((finalCents * 60) / minutes) : null;
  return {
    technicianMinutes: minutes,
    calculatedCents: calculated,
    components,
    overrideCents,
    locked,
    finalCents,
    basis: override ? "set" : "estimate",
    needs: null,
    confirmed: !!override && !override.assumed,
    steps: null,
    differenceCents: overrideCents != null ? overrideCents - calculated : null,
    effectiveHourlyYieldCents: yieldC,
    belowTarget: yieldC != null && yieldC < rate,
  };
}

/** Markup, discount and the minimum charge, each only when the rep switched it on. Adds its lines and returns the sum. */
function adjusted(components: PriceComponent[], program: ServiceProgram, assumptions: EstimatingAssumptions): Cents {
  let subtotal = components.reduce((s, c) => s + c.cents, 0);
  if (program.pricing.markupPct) {
    const m = applyPct(subtotal, program.pricing.markupPct);
    components.push({ label: `Markup ${program.pricing.markupPct}%`, cents: m, kind: "adjustment", formula: `${formatMoney(subtotal)} × ${program.pricing.markupPct}% = ${formatMoney(m)}` });
    subtotal += m;
  }
  if (program.pricing.discountPct) {
    const d = -applyPct(subtotal, program.pricing.discountPct);
    components.push({ label: `Discount ${program.pricing.discountPct}%`, cents: d, kind: "adjustment", formula: `${formatMoney(subtotal)} × −${program.pricing.discountPct}% = ${formatMoney(d)}` });
    subtotal += d;
  }
  if (program.pricing.applyMinimumCharge && assumptions.minimumCharge.enabled && subtotal < assumptions.minimumCharge.cents) {
    const add = assumptions.minimumCharge.cents - subtotal;
    components.push({ label: "Minimum charge adjustment", cents: add, kind: "adjustment", formula: `Configured minimum ${formatMoney(assumptions.minimumCharge.cents)} − ${formatMoney(subtotal)} = ${formatMoney(add)}` });
    subtotal += add;
  }
  return subtotal;
}

/** A price from what the rep entered: the time at the hourly sell rate, or the doors. */
function plannedPoint(plan: PlanPrice, rate: Cents, override: PriceOverride | null, program: ServiceProgram, assumptions: EstimatingAssumptions, travelMinutes: number): PricePoint {
  const extra: PriceComponent[] = travelMinutes > 0 && program.pricing.billExternalTravel ? [{ label: "External travel (approved billable)", cents: laborCents(travelMinutes, rate), kind: "travel", formula: `${minText(travelMinutes)} min at ${rateText(rate)} = ${formatMoney(laborCents(travelMinutes, rate))}` }] : [];
  const sum = (parts: PriceComponent[]) => adjusted(parts, program, assumptions);
  const components: PriceComponent[] = [...plan.parts.map((x) => ({ ...x, kind: "labor" as const })), ...extra];
  const calculated = plan.cents == null ? null : sum(components);
  const steps = plan.steps?.map((x) => ({ doors: x.doors, cents: sum([{ label: "", cents: x.cents, formula: "", kind: "labor" }, ...extra]) })) ?? null;
  const overrideCents = override ? (override.basis === "month" ? monthlyToVisit(override.cents, program) : override.cents) : null;
  // With a price the rep set, the time is there to compare. Without one, a fixed price is still open.
  const own = plan.mode === "fixed" ? null : calculated;
  const agreed = override?.steps && plan.steps && override.steps.length === plan.steps.length ? plan.steps.map((x, i) => ({ doors: x.doors, cents: override.steps![i] })) : null;
  return {
    technicianMinutes: plan.minutes ?? 0,
    calculatedCents: calculated,
    components: calculated == null ? [] : components,
    overrideCents,
    locked: !!override?.locked,
    finalCents: overrideCents ?? own,
    basis: override ? "set" : own == null ? "open" : plan.mode === "doors" ? "doors" : "hourly",
    needs: override || own != null ? null : plan.mode === "fixed" ? "price" : plan.needs,
    confirmed: override ? !override.assumed : own != null,
    steps: override ? agreed : steps,
    differenceCents: overrideCents != null && calculated != null ? overrideCents - calculated : null,
    effectiveHourlyYieldCents: null,
    belowTarget: false,
  };
}

const unset: Omit<PricePoint, "needs"> = { technicianMinutes: 0, calculatedCents: null, components: [], overrideCents: null, locked: false, finalCents: null, basis: "open", confirmed: false, steps: null, differenceCents: null, effectiveHourlyYieldCents: null, belowTarget: false };

/** Is there one clear price for a regular service, and what is it? A monthly bundle and an unequal rotation have none. */
export function regularPrice(pr: ServiceProgram, recurring: PricePoint | null): Cents | null {
  const own = pr.pricing.recurringOverride;
  if (!recurring || own?.basis === "month" || own?.included || recurring.steps) return null;
  return recurring.finalCents;
}

/** Two, three or more times one regular service. It is the whole price of the first service. */
function timesPoint(pr: ServiceProgram, recurring: PricePoint, written: boolean): PricePoint | null {
  const rule = pr.pricing.initialTimes;
  if (!rule || timesFault(rule.times)) return null;
  const one = regularPrice(pr, recurring);
  const base = one ?? rule.baseCents ?? null;
  // The preselected multiple needs one clear price. For a bundle the rep says what it is based on, or enters the price.
  if (base == null) return rule.by === "default" && recurring.finalCents != null ? null : { ...unset, needs: recurring.finalCents == null ? "regular" : "base" };
  const cents = timesCents(rule.times, base);
  return { ...unset, calculatedCents: cents, finalCents: cents, components: [{ label: "Initial service", cents, kind: "times", formula: `${timesText(rule.times)} ${formatMoney(base)} = ${formatMoney(cents)}` }], basis: "times", needs: null, confirmed: recurring.confirmed && (rule.by === "you" || !written) };
}

/** Per-visit equivalent of a monthly price (planning figures only, never shown to the customer as a price). */
function monthlyToVisit(monthly: Cents, program: ServiceProgram): Cents {
  const vpy = visitsPerYear(program.frequency);
  return vpy > 0 ? roundCents((monthly * 12) / vpy) : monthly;
}

export function priceProgram(proposal: Proposal, program: ServiceProgram): ProgramPricingResult {
  const assumptions = proposal.assumptions;
  const rate = resolveRate(proposal, planOf(program) ? program : undefined);
  const estimate = estimateProgram(proposal.property, program, assumptions);
  const travelTech = estimate.externalTravel?.technicianMinutes ?? 0;
  // Billable time is never counted once for each person.
  const drive = estimate.externalTravel?.roundTripMinutes ?? 0;
  const active = planOf(program);
  const plan = active ? planPrice(proposal, program, rate.cents) : null;
  const repeats = program.chargeType === "recurring";
  const { recurringOverride, initialOverride } = program.pricing;

  const recurring = !repeats ? null : plan ? plannedPoint(plan, rate.cents, recurringOverride, program, assumptions, drive) : buildPoint("Recurring service", estimate.recurring.technicianMinutes, rate.cents, program.pricing.additionalRecurring, recurringOverride, program, assumptions, travelTech);
  const set = (o: PriceOverride): PricePoint => ({ ...unset, overrideCents: o.cents, locked: o.locked, finalCents: o.cents, basis: "set", needs: null, confirmed: !o.assumed });
  const first = recurring && !initialOverride ? timesPoint(program, recurring, isWritten(proposal)) : null;
  const initial = first ?? (!plan ? buildPoint("Initial service", estimate.initial.technicianMinutes, rate.cents, program.pricing.additionalInitial, initialOverride, program, assumptions, travelTech) : !repeats ? plannedPoint(plan, rate.cents, initialOverride, program, assumptions, drive) : initialOverride ? set(initialOverride) : { ...unset, needs: "initial" as const });

  const lines: EquipmentLine[] = program.equipment
    .filter((e) => e.billable && e.quantity + (e.reserveQuantity ?? 0) > 0)
    .map((e) => {
      const qty = e.quantity + (e.reserveQuantity ?? 0);
      return {
        allocationId: e.id,
        name: e.name,
        quantity: qty,
        unitPriceCents: e.unitPriceCents,
        totalCents: e.unitPriceCents != null ? e.unitPriceCents * qty : null,
        priceSource: e.priceSource,
      };
    });
  const unpriced = lines.filter((l) => l.unitPriceCents == null).map((l) => l.name);
  const equipmentTotal = lines.reduce((s, l) => s + (l.totalCents ?? 0), 0);

  const vpy = visitsPerYear(program.frequency);
  const statedMonthly = program.pricing.recurringOverride?.basis === "month" ? program.pricing.recurringOverride.cents : null;
  const billing = recurring && recurring.finalCents != null && !recurring.steps ? presentBilling(recurring.finalCents, program.frequency, statedMonthly != null ? { ...program.billing, method: "fixed_monthly", fixedMonthlyApproved: true } : program.billing, statedMonthly) : null;

  let contractTotal: ProgramPricingResult["contractTotal"] = null;
  if (recurring && recurring.finalCents != null && proposal.document.options.showContractTotals) {
    const months = termMonthsOf(program, proposal.document.options.contractMonths);
    // On a service priced by the rep's own entries, an initial service with a price takes the place of the first regular one.
    const first = active && initial.finalCents ? 1 : 0;
    const visits = Math.max(0, (vpy * months) / 12 - first);
    const monthly = billing?.fixedMonthlyCents;
    // Services of an unequal rotation take turns, so each amount is counted as often as it comes up.
    const each = recurring.steps?.map((x) => x.cents) ?? [recurring.finalCents];
    const cents = monthly != null ? monthly * months : each.length > 1 ? stepsTotal(first ? [...each.slice(1), each[0]] : each, Math.round(visits)) : roundCents(each[0] * visits);
    contractTotal = { months, visits, cents, formula: monthly != null ? `${formatMoney(monthly)} × ${months} months = ${formatMoney(cents)}` : each.length > 1 ? `${each.map((x) => formatMoney(x)).join(", then ")} over ${Math.round(visits)} visits = ${formatMoney(cents)}` : `${formatMoney(each[0])} × ${Number.isInteger(visits) ? visits : visits.toFixed(2)} visits over ${months} months = ${formatMoney(cents)}` };
  }

  // The rep decides how long it takes. An estimate of the time never argues with a price they set.
  const advisories: string[] = [];
  if (unpriced.length) advisories.push(`No price yet for: ${unpriced.join(", ")}. Set one, or switch off charging for it.`);
  if (billing) advisories.push(...billing.warnings);

  return {
    programId: program.id,
    plan,
    rateCentsPerHour: rate.cents,
    rateSource: rate.source,
    estimate,
    recurring,
    initial,
    equipment: { lines, totalCents: equipmentTotal, unpriced },
    charges: separateCharges(program),
    billing,
    visitsPerYear: vpy,
    contractTotal,
    advisories,
  };
}

/** "$535.00 to $835.00": the services of an unequal rotation have no single price. */
export const stepsText = (steps: { cents: Cents }[]) => {
  const all = steps.map((x) => x.cents);
  return `${formatMoney(Math.min(...all))} to ${formatMoney(Math.max(...all))}`;
};
/** The price of a service for a list: one amount, a range, or null while there is none. */
export function priceText(r: ProgramPricingResult | undefined): string | null {
  const point = r?.recurring ?? r?.initial;
  return !point || point.finalCents == null ? null : point.steps ? stepsText(point.steps) : formatMoney(point.finalCents);
}

/** How often the i-th service of a rotation comes up in a number of services. */
export const stepCount = (i: number, of: number, services: number) => Math.floor(services / of) + (i < services % of ? 1 : 0);
export const stepsTotal = (each: Cents[], services: number): Cents => each.reduce((n, c, i) => n + c * stepCount(i, each.length, services), 0);

export interface FirstService {
  /** Null = not decided, or not priced yet. */
  initial: Cents | null;
  equipment: Cents;
  /** Other amounts that are billed once. */
  other: Cents;
  /** What the customer pays for the first service, with the equipment. */
  total: Cents | null;
  /** Every service after it. */
  ongoing: Cents | null;
  /** No charge of its own: the first service costs what every service costs. */
  regular: boolean;
}
/** The four figures a rep reads out: initial service, one-time equipment, the first service together, and every service after it. */
export function firstService(r: ProgramPricingResult, pr: ServiceProgram): FirstService | null {
  if (!r.recurring) return null;
  const monthly = pr.pricing.recurringOverride?.basis === "month";
  const once = r.charges.filter((c) => c.phase === "initial");
  const equipment = r.equipment.totalCents + once.filter((c) => c.kind === "equipment").reduce((n, c) => n + c.cents, 0);
  const other = once.filter((c) => c.kind !== "equipment").reduce((n, c) => n + c.cents, 0);
  const initial = r.initial.finalCents;
  const ongoing = monthly ? null : r.recurring.finalCents;
  const regular = initial === 0;
  const first = initial == null ? null : regular ? ongoing : initial;
  return { initial, equipment, other, total: first == null ? null : first + equipment + other, ongoing, regular };
}

export function priceProposal(proposal: Proposal): ProgramPricingResult[] {
  return proposal.programs.map((p) => priceProgram(proposal, p));
}

/**
 * The full set of customer-facing prices that must be preserved through
 * writing/design revisions and approval. Keys are stable identifiers.
 */
export function customerPriceMap(proposal: Proposal): Record<string, Cents> {
  const out: Record<string, Cents> = {};
  for (const r of priceProposal(proposal)) {
    if (r.recurring?.steps) r.recurring.steps.forEach((x, i) => (out[`${r.programId}:recurring${i ? `:${i}` : ""}`] = x.cents));
    else if (r.recurring?.finalCents != null) out[`${r.programId}:recurring`] = r.recurring.finalCents;
    if (r.initial.finalCents != null) out[`${r.programId}:initial`] = r.initial.finalCents;
    if (r.billing?.fixedMonthlyCents != null) out[`${r.programId}:monthly`] = r.billing.fixedMonthlyCents;
    for (const l of r.equipment.lines) if (l.unitPriceCents != null) out[`${r.programId}:equip:${l.allocationId}`] = l.unitPriceCents;
    for (const c of r.charges) out[`${r.programId}:charge:${c.id}`] = c.cents;
  }
  for (const s of proposal.specialtyItems) {
    if (s.priceCents != null) out[`specialty:${s.id}`] = s.priceCents;
    if (s.priceHighCents != null) out[`specialty:${s.id}:high`] = s.priceHighCents;
  }
  for (const sch of proposal.portfolioSchedules) for (const row of sch.rows) if (row.rateCents != null) out[`schedule:${sch.id}:${row.id}`] = row.rateCents;
  return out;
}
