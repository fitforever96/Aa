import type { Cents, EstimatingAssumptions, LineItem, PriceOverride, Proposal, ServiceProgram } from "../types";
import { estimateProgram, type EstimateResult } from "./estimator";
import { presentBilling, termMonthsOf, visitsPerYear, type BillingPresentation } from "./frequency";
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
  kind: "labor" | "line" | "adjustment" | "travel";
}

export interface PricePoint {
  technicianMinutes: number;
  calculatedCents: Cents;
  components: PriceComponent[];
  overrideCents: Cents | null;
  locked: boolean;
  finalCents: Cents;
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

export function resolveRate(p: Pick<Proposal, "laborRateOverrideCents" | "customer" | "assumptions">): {
  cents: Cents;
  source: ProgramPricingResult["rateSource"];
} {
  if (p.laborRateOverrideCents != null) return { cents: p.laborRateOverrideCents, source: "proposal_override" };
  if (p.customer.laborRateOverrideCents != null) return { cents: p.customer.laborRateOverrideCents, source: "customer_override" };
  return { cents: p.assumptions.laborRateCentsPerHour, source: "default" };
}

/**
 * Is this line billed on its own? New lines always are. An older line was added into the calculated
 * price, so it only stands alone when a set price replaced that calculation (which never included it).
 */
export const isSeparate = (l: LineItem, override: PriceOverride | null) => l.approved && l.amountCents > 0 && (l.separate ?? override != null);

export function separateCharges(pr: ServiceProgram): SeparateCharge[] {
  const of = (l: LineItem, phase: "initial" | "recurring"): SeparateCharge => ({ id: l.id, label: l.label, description: l.description, cents: l.amountCents, phase, basis: l.basis ?? (phase === "initial" ? "once" : "visit"), kind: l.kind ?? "other", shared: l.shared, ...(l.pieces && l.pieces.count > 1 && l.pieces.count * l.pieces.each === l.amountCents ? { each: l.pieces.each } : {}) });
  return [
    ...pr.pricing.additionalInitial.filter((l) => isSeparate(l, pr.pricing.initialOverride)).map((l) => of(l, "initial")),
    ...(pr.chargeType === "recurring" ? pr.pricing.additionalRecurring.filter((l) => isSeparate(l, pr.pricing.recurringOverride)).map((l) => of(l, "recurring")) : []),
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
  const calculated = subtotal;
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
    differenceCents: overrideCents != null ? overrideCents - calculated : null,
    effectiveHourlyYieldCents: yieldC,
    belowTarget: yieldC != null && yieldC < rate,
  };
}

/** Per-visit equivalent of a monthly price (planning figures only, never shown to the customer as a price). */
function monthlyToVisit(monthly: Cents, program: ServiceProgram): Cents {
  const vpy = visitsPerYear(program.frequency);
  return vpy > 0 ? roundCents((monthly * 12) / vpy) : monthly;
}

export function priceProgram(proposal: Proposal, program: ServiceProgram): ProgramPricingResult {
  const assumptions = proposal.assumptions;
  const rate = resolveRate(proposal);
  const estimate = estimateProgram(proposal.property, program, assumptions);
  const travelTech = estimate.externalTravel?.technicianMinutes ?? 0;

  const recurring =
    program.chargeType === "recurring"
      ? buildPoint("Recurring service", estimate.recurring.technicianMinutes, rate.cents, program.pricing.additionalRecurring, program.pricing.recurringOverride, program, assumptions, travelTech)
      : null;
  const initial = buildPoint("Initial service", estimate.initial.technicianMinutes, rate.cents, program.pricing.additionalInitial, program.pricing.initialOverride, program, assumptions, travelTech);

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
  const billing = recurring ? presentBilling(recurring.finalCents, program.frequency, statedMonthly != null ? { ...program.billing, method: "fixed_monthly", fixedMonthlyApproved: true } : program.billing, statedMonthly) : null;

  let contractTotal: ProgramPricingResult["contractTotal"] = null;
  if (recurring && proposal.document.options.showContractTotals) {
    const months = termMonthsOf(program, proposal.document.options.contractMonths);
    const visits = (vpy * months) / 12;
    const monthly = billing?.fixedMonthlyCents;
    const cents = monthly != null ? monthly * months : roundCents(recurring.finalCents * visits);
    contractTotal = { months, visits, cents, formula: monthly != null ? `${formatMoney(monthly)} × ${months} months = ${formatMoney(cents)}` : `${formatMoney(recurring.finalCents)} × ${Number.isInteger(visits) ? visits : visits.toFixed(2)} visits over ${months} months = ${formatMoney(cents)}` };
  }

  const advisories: string[] = [];
  for (const [pt, name] of [
    [recurring, "recurring"],
    [initial, "initial"],
  ] as const) {
    if (pt && pt.overrideCents != null && pt.overrideCents > 0 && pt.belowTarget && pt.technicianMinutes > 0) {
      advisories.push(
        `At the estimated ${name} service duration (${(pt.technicianMinutes / 60).toFixed(2)} technician-hours), the quoted ${formatMoney(pt.finalCents)} produces an effective labor revenue of ${formatMoney(pt.effectiveHourlyYieldCents)}/hr — below your ${rateText(rate.cents)} target. Advisory only; your approved price is unchanged.`,
      );
    }
  }
  if (unpriced.length) advisories.push(`Billable equipment without an approved price: ${unpriced.join(", ")}. Set a price or mark the equipment non-billable.`);
  if (billing) advisories.push(...billing.warnings);

  return {
    programId: program.id,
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
    if (r.recurring) out[`${r.programId}:recurring`] = r.recurring.finalCents;
    out[`${r.programId}:initial`] = r.initial.finalCents;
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
