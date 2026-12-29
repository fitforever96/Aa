import type { Proposal } from "../types";
import { frequencyLabel } from "../engine/frequency";
import { chargesOf } from "../quote/charges";
import { termsOf } from "../quote/ledger";
import { routesOf } from "../quote/understood";
import { feesNote, saleExclusions, statedTerm } from "../writer/scope";
import { priceText } from "./moves";

export interface Area {
  key: "site" | "quantity" | "visits" | "coverage" | "term" | "price" | "fees" | "exclusions" | "work";
  label: string;
  now: string;
  then: string;
  changed: boolean;
}

const num = (n: number) => n.toLocaleString("en-US");

function read(p: Proposal): Record<Area["key"], string> {
  const several = p.programs.length > 1;
  const each = (fn: (pr: Proposal["programs"][number]) => string) =>
    p.programs
      .map((pr) => [pr.name, fn(pr)] as const)
      .filter(([, t]) => t)
      .map(([name, t]) => (several ? `${name}: ${t}` : t))
      .join("; ");
  const charges = chargesOf(p).filter((c) => c.phase !== "option");
  const name = (id: string | null) => (several ? `${p.programs.find((x) => x.id === id)?.name ?? ""}: ` : "");
  const main = charges.filter((c) => c.phase === "recurring" || c.unit === "project");
  const site = p.property.name || p.customer.name;
  return {
    site: [site, [p.property.address.city, p.property.address.state].filter(Boolean).join(", "), several ? p.programs.map((x) => x.name).join(", ") : ""].filter(Boolean).join(" · "),
    quantity: each((pr) => routesOf(pr).map((r) => `${num(r.total)} ${r.noun}${r.existing === r.total ? ", already on site" : r.added === r.total ? ", new" : r.added ? `, ${num(r.added)} new` : ""}`).join(" and ")),
    visits: each((pr) => frequencyLabel(pr.frequency)),
    coverage: each((pr) => (pr.chargeType === "one_time" ? "" : routesOf(pr).map((r) => (r.coverage.rotates ? `${num(Math.round(r.coverage.perVisit))} of ${num(r.total)} ${r.short} at each visit, every one ${r.coverage.cycle}` : `All ${num(r.total)} ${r.short} at every visit`)).join(" and "))),
    term: each((pr) => (pr.chargeType === "one_time" ? "" : statedTerm(p, pr) ? `${statedTerm(p, pr)} months` : "Not stated")),
    price: main.map((c) => `${name(c.programId)}${priceText(c)}`).join("; "),
    fees: [...charges.filter((c) => !main.includes(c)).map((c) => `${c.label}, ${priceText(c)}`), feesNote(p)].filter(Boolean).join(". "),
    exclusions: saleExclusions(p).join(" "),
    work: termsOf(p).filter((t) => t.kind === "instruction" && t.origin === "negotiation").map((t) => t.text ?? "").join(" "),
  };
}

const LABEL: Record<Area["key"], string> = { site: "Site", quantity: "Quantities", visits: "Visits", coverage: "Coverage", term: "Term", price: "Price", fees: "Fees", exclusions: "Exclusions", work: "Added work" };

/** Each part of the deal, as it is now and as it would be. Parts the deal doesn't have are left out. */
export function affected(a: Proposal, b: Proposal): Area[] {
  const x = read(a);
  const y = read(b);
  return (Object.keys(LABEL) as Area["key"][]).filter((k) => x[k] || y[k]).map((k) => ({ key: k, label: LABEL[k], now: x[k], then: y[k], changed: x[k] !== y[k] }));
}
