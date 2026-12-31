import type { Cents, ID, PriceRef, Proposal, ServiceProgram } from "../types";
import { frequencyLabel } from "../engine/frequency";
import { priceProposal, type ProgramPricingResult } from "../engine/pricing";
import { formatMoney } from "../engine/money";
import { onDesktop, perService } from "../desktop/scope";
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
    return onDesktop() ? "Per service" : "Per service visit";
  },
  month: "Per month",
  project: "One-time charge",
  once: "One-time charge",
};

/** How a charge is billed, as printed next to it: "Per service visit", "$310 each, one-time charge". */
export const captionOf = (c: Pick<Charge, "unit" | "each">): string => (c.each != null ? `${formatMoney(c.each).replace(/\.00$/, "")} each, one-time charge` : UNIT_CAPTION[c.unit]);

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
    if (r.initial.finalCents > 0)
      out.push({ ...base, id: `${pr.id}:initial`, key: `p${i}_initial`, phase: "initial", label: once ? pr.name : "Initial service", cents: r.initial.finalCents, unit: once ? "project" : "once", ref: { program: i, programId: pr.id, part: "initial" }, confirmed: !!pr.pricing.initialOverride && !pr.pricing.initialOverride.assumed });
    if (r.recurring && !pr.pricing.recurringOverride?.included) {
      const monthly = r.billing?.fixedMonthlyCents;
      out.push({ ...base, id: `${pr.id}:recurring`, key: `p${i}_recurring`, phase: "recurring", label: serviceName(frequencyLabel(pr.frequency)), cents: monthly ?? r.recurring.finalCents, unit: monthly != null ? "month" : "visit", ref: { program: i, programId: pr.id, part: "recurring" }, confirmed: !!pr.pricing.recurringOverride && !pr.pricing.recurringOverride.assumed });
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

/** Services the customer gets without an amount of their own, because the rep said another price covers them. */
export function includedOf(p: Proposal): { program: number; programId: ID; label: string }[] {
  return p.programs.flatMap((pr, program) => {
    const once = pr.chargeType === "one_time";
    const own = once ? pr.pricing.initialOverride : pr.pricing.recurringOverride;
    return own?.included ? [{ program, programId: pr.id, label: once ? pr.name : serviceName(frequencyLabel(pr.frequency)) }] : [];
  });
}
