import { difference, profitOf, whatIf, type Costs, type Difference, type Profit, type WhatIf } from "../engine/profit";
import { usd } from "../profit/format";
import { chargesOf, UNIT_LABEL } from "../quote/charges";
import type { Cents, EquipmentItem, Proposal } from "../types";
import { lostCoverage, reachesOf, type Reach } from "./coverage";

type Items = Pick<EquipmentItem, "id" | "purchaseCostCents">[];
/** One column of a comparison: a price and a scope, with everything they lead to. Worked out on copies. */
export interface Scenario {
  id: string;
  title: string;
  proposal: Proposal;
  profit: Profit;
  /** Against the quote. Null for the quote itself. */
  change: Difference | null;
  price: string;
  reach: Reach[];
  /** What the customer would no longer get. */
  lost: string | null;
}

/** The leading price in words: "$540 per service", or how many prices there are. */
export function priceOf(p: Proposal): string {
  const all = chargesOf(p).filter((c) => c.phase !== "option" && (c.phase === "recurring" || c.cents > 0));
  const main = all.filter((c) => c.phase === "recurring");
  const lead = main.length ? main : all;
  return !lead.length ? "No price" : lead.length > 2 ? `${lead.length} prices` : lead.map((c) => `${usd(c.cents)} ${UNIT_LABEL[c.unit]}`).join(" and ");
}

export function scenario(id: string, title: string, p: Proposal, costs: Costs, items: Items, change: WhatIf | null, base?: Profit): Scenario {
  const s = change ? whatIf(p, costs, change) : { proposal: p, costs };
  const profit = profitOf(s.proposal, s.costs, items);
  return { id, title, proposal: s.proposal, profit, change: base ? difference(base.sums.combined, profit.sums.combined) : null, price: priceOf(s.proposal), reach: reachesOf(s.proposal), lost: base ? lostCoverage(p, s.proposal) : null };
}

/** Does any route take turns? Only then is "every device at each service" more work than quoted. */
export const rotates = (p: Proposal) => reachesOf(p).some((r) => r.each < r.total);
export const allTitle = (p: Proposal) => {
  const r = reachesOf(p).filter((x) => x.each < x.total);
  return r.length === 1 ? `All ${r[0].total.toLocaleString("en-US")} each service` : "Every device each service";
};

/** The quote, a discount on it, and all devices at each service. The rep's own scenario is added by the screen. */
export function standard(p: Proposal, costs: Costs, items: Items, off: number): Scenario[] {
  const quoted = scenario("quoted", "As quoted", p, costs, items, null);
  return [quoted, ...(off > 0 ? [scenario("discount", `${Number(off.toFixed(2))}% discount`, p, costs, items, { discountPct: off }, quoted.profit)] : []), ...(rotates(p) ? [scenario("all", allTitle(p), p, costs, items, { allDevices: true }, quoted.profit)] : [])];
}
export type { Cents };
