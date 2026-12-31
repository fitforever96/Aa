import type { Cents, ID, PriceRef, Proposal, ServiceProgram } from "../types";
import { frequencyLabel } from "../engine/frequency";
import { planOf, stepName, unitBased } from "../engine/labor";
import { priceProposal, stepCount, type ProgramPricingResult } from "../engine/pricing";
import { formatMoney } from "../engine/money";
import { perService } from "../desktop/scope";
import { deviceNoun, deviceTag } from "./devices";

export type ChargeUnit = "visit" | "month" | "project" | "once";

/** One amount the customer sees. Every view, check, worksheet and reply starts from this list. */
export interface Charge {
  /** Stable key, for example "prog_x:recurring". */
  id: string;
  /** Short key used in requests to Claude ("p0_recurring"). */
  key: string;
  programId: ID | null;
  phase: "recurring" | "initial" | "equipment" | "extra" | "option";
  label: string;
  cents: Cents;
  unit: ChargeUnit;
  /** For optional services priced by something else ("per nest"). */
  basis?: string;
  ref: PriceRef;
  lineId?: ID;
  /** One charge for the whole proposal, not for a single service. */
  shared?: boolean;
  /** Priced by the piece: the amount for one. */
  each?: Cents;
  /** One service of a rotation whose services differ: which one, how many there are, and the doors it covers, by the name they have here. */
  step?: { index: number; of: number; doors: number; noun: "apartment" | "unit" };
  /** A person set or confirmed it. False = worked out from time on site and still open. */
  confirmed: boolean;
}

export const UNIT_LABEL: Record<ChargeUnit, string> = {
  get visit() {
    return perService();
  },
  month: "per month",
  project: "for the project",
  once: "one time",
};
export const UNIT_CAPTION: Record<ChargeUnit, string> = {
  get visit() {
    return "Per service";
  },
  month: "Per month",
  project: "One-time charge",
  once: "One-time charge",
};

/** How a charge is billed, as printed next to it: "Per service", "$310 each, one-time charge". */
export const captionOf = (c: Pick<Charge, "unit" | "each" | "step">): string => (c.each != null ? `${formatMoney(c.each).replace(/\.00$/, "")} each, one-time charge` : c.step ? `${UNIT_CAPTION[c.unit]}, ${c.step.doors.toLocaleString("en-US")} ${c.step.noun}${c.step.doors === 1 ? "" : "s"}` : UNIT_CAPTION[c.unit]);

/** The price of a one-time job. With equipment or another charge beside it, it isn't the total. Older quotes keep the words they went out with. */
export const jobLabel = (p: Proposal, c: Pick<Charge, "programId">, all: Pick<Charge, "programId" | "phase">[] = chargesOf(p)): string =>
  all.filter((x) => x.programId === c.programId && x.phase !== "option").length > 1 && p.programs.some((x) => x.id === c.programId && !!planOf(x)) ? "Service" : "Project total";

/**
 * On a service priced by the rep's own time or doors, an initial service with a price is the whole price of the
 * first service. It takes the place of one regular service in every sum. Older quotes keep the count they had.
 */
export const initialReplaces = (pr: ServiceProgram, charges: Pick<Charge, "programId" | "phase" | "cents">[]): boolean => pr.chargeType === "recurring" && !!planOf(pr) && charges.some((c) => c.programId === pr.id && c.phase === "initial" && c.cents > 0);
/** How often a price per service is billed in a number of regular services. Those of a rotation that differ take turns, and go on after the initial one. */
export const timesBilled = (c: Pick<Charge, "step">, services: number, afterInitial: boolean): number => (c.step ? stepCount((c.step.index + c.step.of - (afterInitial ? 1 : 0)) % c.step.of, c.step.of, services) : services);

/** "Weekly service", "Service, 3 visits per month". */
const serviceName = (label: string) => (/\bvisits?\b|\btimes\b|\bevery\b/i.test(label) ? `Service, ${label.replace(/^./, (c) => c.toLowerCase())}` : `${label} service`);

/** Device lines with a price for each piece that the rep gave in their own words. */
export function pricedByPiece(p: Proposal, pr: ServiceProgram): Set<ID> {
  const said = new Set((p.terms ?? []).filter((t) => t.kind === "price" && t.state === "confirmed" && t.phase === "equipment" && t.text === "each" && (!t.programId || t.programId === pr.id)).map((t) => t.device));
  return new Set(said.size ? pr.equipment.filter((e) => e.billable && said.has(deviceTag(e))).map((e) => e.id) : []);
}

export function chargesOf(p: Proposal, prices: ProgramPricingResult[] = priceProposal(p)): Charge[] {
  const out: Charge[] = [];
  p.programs.forEach((pr, i) => {
    const r = prices.find((x) => x.programId === pr.id);
    if (!r) return;
    const once = pr.chargeType === "one_time";
    const base = { programId: pr.id, confirmed: true };
    if (r.initial.finalCents)
      out.push({ ...base, id: `${pr.id}:initial`, key: `p${i}_initial`, phase: "initial", label: once ? pr.name : "Initial service", cents: r.initial.finalCents, unit: once ? "project" : "once", ref: { program: i, programId: pr.id, part: "initial" }, confirmed: r.initial.confirmed });
    if (r.recurring?.steps && !pr.pricing.recurringOverride?.included)
      r.recurring.steps.forEach((x, step, all) => out.push({ ...base, id: `${pr.id}:recurring${step ? `:${step}` : ""}`, key: `p${i}_recurring${step ? `_${step}` : ""}`, phase: "recurring", label: stepName(pr, step, all.length), cents: x.cents, unit: "visit", step: { index: step, of: all.length, doors: x.doors, noun: unitBased(p) ? "apartment" : "unit" }, ref: { program: i, programId: pr.id, part: "recurring", ...(step ? { step } : {}) }, confirmed: r.recurring!.confirmed }));
    // A service without a price yet has no charge. It is never listed at $0.
    else if (r.recurring?.finalCents != null && !pr.pricing.recurringOverride?.included) {
      const monthly = r.billing?.fixedMonthlyCents;
      out.push({ ...base, id: `${pr.id}:recurring`, key: `p${i}_recurring`, phase: "recurring", label: serviceName(frequencyLabel(pr.frequency)), cents: monthly ?? r.recurring.finalCents, unit: monthly != null ? "month" : "visit", ref: { program: i, programId: pr.id, part: "recurring" }, confirmed: r.recurring.confirmed });
    }
    // Devices the rep priced by the piece are listed one kind at a time. The rest is one equipment charge.
    if (!r.equipment.unpriced.length) {
      const own = pricedByPiece(p, pr);
      const rest = r.equipment.lines.filter((l) => !own.has(l.allocationId)).reduce((n, l) => n + (l.totalCents ?? 0), 0);
      if (rest > 0) out.push({ ...base, id: `${pr.id}:equipment`, key: `p${i}_equipment`, phase: "equipment", label: "Equipment", cents: rest, unit: "once", ref: { program: i, programId: pr.id, part: "equipment" } });
      for (const l of r.equipment.lines) {
        const e = pr.equipment.find((x) => x.id === l.allocationId);
        if (!own.has(l.allocationId) || !e || !l.totalCents || l.unitPriceCents == null) continue;
        out.push({ ...base, id: `${pr.id}:equipment:${e.id}`, key: `p${i}_equipment_${pr.equipment.indexOf(e)}`, phase: "equipment", label: `${l.quantity.toLocaleString("en-US")} ${deviceNoun(deviceTag(e), l.quantity)}`, cents: l.totalCents, unit: "once", ref: { program: i, programId: pr.id, part: "equipment", allocationId: e.id }, ...(l.quantity > 1 ? { each: l.unitPriceCents } : {}) });
      }
    }
    for (const phase of ["initial", "recurring"] as const)
      r.charges
        .filter((c) => c.phase === phase)
        .forEach((c, j) => out.push({ ...base, id: `${pr.id}:charge:${c.id}`, key: `p${i}_add_${phase}_${j}`, phase: c.kind === "equipment" ? "equipment" : "extra", label: c.label, cents: c.cents, unit: c.basis, lineId: c.id, shared: c.shared, ...(c.each != null ? { each: c.each } : {}), ref: { line: c.label, lineId: c.id, program: i, programId: pr.id, phase } }));
  });
  // A fee for the whole proposal follows the services it belongs to.
  out.sort((a, b) => Number(!!a.shared) - Number(!!b.shared));
  p.specialtyItems
    .filter((s) => s.approved && s.priceCents != null)
    .forEach((s, j) => out.push({ id: `specialty:${s.id}`, key: `specialty_${j}`, programId: null, phase: "option", label: s.name, cents: s.priceCents!, unit: /month/.test(s.basis) ? "month" : /visit/.test(s.basis) ? "visit" : "once", basis: s.basis, ref: { specialty: s.name }, confirmed: true }));
  return out;
}

/** Services that are on the quote and still wait for their price. */
export function openOf(p: Proposal, prices: ProgramPricingResult[] = priceProposal(p)): { program: number; programId: ID; label: string; unit: ChargeUnit; ref: PriceRef }[] {
  return p.programs.flatMap((pr, program) => {
    const r = prices.find((x) => x.programId === pr.id);
    const once = pr.chargeType === "one_time";
    const point = once ? r?.initial : r?.recurring;
    return point && point.finalCents == null ? [{ program, programId: pr.id, label: once ? pr.name : serviceName(frequencyLabel(pr.frequency)), unit: once ? ("project" as const) : ("visit" as const), ref: { program, programId: pr.id, part: once ? ("initial" as const) : ("recurring" as const) } }] : [];
  });
}

/** Services the customer gets without an amount of their own, because the rep said another price covers them. */
export function includedOf(p: Proposal): { program: number; programId: ID; label: string }[] {
  return p.programs.flatMap((pr, program) => {
    const once = pr.chargeType === "one_time";
    const own = once ? pr.pricing.initialOverride : pr.pricing.recurringOverride;
    return own?.included ? [{ program, programId: pr.id, label: once ? pr.name : serviceName(frequencyLabel(pr.frequency)) }] : [];
  });
}
