import type { Cents, Proposal, TotalKind } from "../types";
import { visitsPerCalendarMonth } from "../engine/coverage";
import { frequencyLabel, visitsInTerm } from "../engine/frequency";
import { chargesOf } from "./charges";
import { choicesOf } from "./display";

/**
 * Sums of the charges on the quote. The customer sees one only when the rep asked for it, and only
 * when it can be worked out exactly: a weekly service has no fixed monthly total.
 */
export interface Total {
  kind: TotalKind;
  label: string;
  caption: string;
  cents: Cents;
}
export interface Totals {
  list: Total[];
  /** Totals that were asked for and can't be given, each with the reason. */
  missing: { kind: TotalKind; why: string }[];
}

const ORDER: TotalKind[] = ["monthly", "annual", "one_time"];

/** Months a yearly total covers: twelve, or less when the agreement is shorter. */
const yearOf = (p: Proposal) => Math.min(12, (p.terms ?? []).filter((t) => t.kind === "term" && t.count).at(-1)?.count ?? 12);

/** "Show the total due at installation": the total carries the name the rep gave it. */
const dueAt = (p: Proposal) => {
  const said = (p.terms ?? []).flatMap((t) => (t.kind === "display" && t.state !== "excluded" ? [t.source.match(/\bdue (?:at|on|upon|before) (?:the )?(?:installation|start|signing|delivery|completion)\b/i)?.[0]] : [])).find(Boolean);
  return said && `Total ${said.toLowerCase()}`;
};

/** Work out these totals, whether or not they are shown. */
export function totalsFor(p: Proposal, kinds: TotalKind[], months = yearOf(p)): Totals {
  const out: Totals = { list: [], missing: [] };
  const charges = chargesOf(p).filter((c) => c.phase !== "option");
  const repeating = charges.filter((c) => c.unit === "visit" || c.unit === "month");
  const once = charges.filter((c) => c.unit === "once" || c.unit === "project");
  const of = (id: string | null) => p.programs.find((x) => x.id === id);
  for (const kind of ORDER.filter((k) => kinds.includes(k))) {
    if (kind === "one_time") {
      if (once.length < 2) continue;
      out.list.push({ kind, label: dueAt(p) ?? (once.every((c) => c.phase === "equipment") ? "Equipment total" : "One-time total"), caption: "Billed once", cents: once.reduce((n, c) => n + c.cents, 0) });
      continue;
    }
    if (!repeating.length) continue;
    if (p.portfolioSchedules.length) {
      out.missing.push({ kind, why: "The rates in the location schedule aren't added up." });
      continue;
    }
    const seasons = new Set(repeating.map((c) => (of(c.programId)?.frequency.kind === "seasonal" ? (of(c.programId)!.frequency.seasonalMonths ?? []).join() : "")));
    const parts = repeating.map((c) => {
      const f = of(c.programId)?.frequency;
      if (!f) return null;
      if (kind === "monthly") return c.unit === "month" ? c.cents : seasons.size > 1 ? null : ((n) => (n ? n * c.cents : null))(visitsPerCalendarMonth(f));
      if (c.unit === "month") return f.kind !== "seasonal" ? c.cents * months : months === 12 ? c.cents * (f.seasonalMonths?.length || 12) : null;
      return ((n) => (n ? n * c.cents : null))(visitsInTerm(f, months).visits);
    });
    const stuck = repeating.find((_, i) => parts[i] == null);
    if (stuck) {
      const f = of(stuck.programId)?.frequency;
      out.missing.push({ kind, why: seasons.size > 1 && kind === "monthly" ? "The services run in different months, so the month's total changes over the year." : `${f ? frequencyLabel(f) : "This"} service has no fixed ${kind === "monthly" ? "monthly" : `${months}-month`} total, because the number of visits changes.` });
      continue;
    }
    const cents = parts.reduce<number>((n, x) => n + (x ?? 0), 0);
    // One monthly price is already its own total.
    if (kind === "monthly" && repeating.length === 1 && repeating[0].unit === "month") continue;
    out.list.push(kind === "monthly" ? { kind, label: "Monthly total", caption: seasons.has("") ? "Every month" : "Each month in season", cents } : { kind, label: months === 12 ? "Annual service total" : `${months}-month service total`, caption: `Recurring service, ${months} months`, cents });
  }
  return out;
}

/** The totals the customer sees. */
export function shownTotals(p: Proposal): Totals {
  const show = choicesOf(p);
  const kinds = new Set<TotalKind>(show.totals ?? []);
  // The switch in the Pricing step asks for the total over the agreement.
  const contract = p.document.options.showContractTotals && !show.noTotals;
  if (contract) kinds.add("annual");
  return kinds.size ? totalsFor(p, [...kinds], contract ? p.document.options.contractMonths : undefined) : { list: [], missing: [] };
}
