import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localNew } from "@/lib/composer/local";
import { lostCoverage, reachesOf } from "@/lib/desktop/coverage";
import { margin, marginView, points } from "@/lib/desktop/margin";
import { scenario, standard } from "@/lib/desktop/scenarios";
import { pretendDesktop } from "@/lib/desktop/scope";
import { setCoverage } from "@/lib/engine/coverage";
import { profitOf, targetPrice, withPrice, type Costs } from "@/lib/engine/profit";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import type { Proposal } from "@/lib/types";
import { settings, version } from "./helpers";

/** The fictional worksheet of the repair brief. None of these figures is an assumption of the app. */
const ASK = "Proposal for Meridian Fold Demo Warehouse, a warehouse in Toledo, Ohio. Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. No initial charge.";
const job = (ask = ASK) => localNew(ask, [], { length: "auto" }, { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES, length: "auto" as const }).proposal;
const costsOf = (p: Proposal): Costs => {
  const [pr] = p.programs,
    [e] = pr.equipment;
  return { wage: 4000, visit: { [pr.id]: { people: 1, fixed: 74, each: { [e.id]: 2 } } }, supplies: { [pr.id]: { cents: 6000, per: "visit" } }, other: [{ id: "travel", label: "Travel", cents: 4500, per: "visit" }], sales: { kind: "rate", pct: 15, on: "service" }, production: { kind: "none" } };
};
beforeEach(() => pretendDesktop(true));
afterEach(() => pretendDesktop(null));

describe("the worksheet of the brief", () => {
  const p = (() => (pretendDesktop(true), job()))(),
    costs = costsOf(p);
  const row = (s: ReturnType<typeof scenario>) => [s.price, margin(s.profit.sums.combined.margin), points(s.change?.margin), s.profit.sums.combined.profit];
  it("baseline, a 10% discount and all 80 at each service", () => {
    const [quoted, discount, all] = standard(p, costs, [], 10);
    expect(quoted.profit.missing).toEqual([]);
    expect(quoted.profit.sums.combined).toMatchObject({ revenue: 1_440_000, expenses: 714_400 });
    expect(row(quoted)).toEqual(["$600 per service", "50.39%", "—", 725_600]);
    expect(row(discount)).toEqual(["$540 per service", "46.54%", "−3.85 points", 603_200]);
    expect(row(all)).toEqual(["$600 per service", "41.50%", "−8.89 points", 597_600]);
    expect(all.change).toMatchObject({ profit: -128_000, revenue: 0, expenses: 128_000 });
    expect(all.change!.hours).toBeCloseTo(32, 9);
    // 15% of revenue moves with the price, and the rest stays.
    expect(discount.change!.expenses).toBe(-21_600);
    expect(quoted.profit.sums.combined.expenses! - 0.15 * 1_440_000).toBe(498_400);
    // Nothing was changed on the way.
    expect(p.programs[0].pricing.recurringOverride?.cents).toBe(60_000);
    expect(p.programs[0].equipment[0].perVisit).toBe(40);
  });
  it("a target margin finds the lowest price that keeps it, and no assumption moves", () => {
    const before = JSON.stringify([p, costs]);
    const line = profitOf(p, costs).revenue[0];
    const t = targetPrice(p, costs, 50, line.id);
    if (!t.ok) throw new Error(t.reason);
    const at = (cents: number) => profitOf(withPrice(p, line.id, cents), costs).sums.combined.margin!;
    expect(at(t.cents)).toBeGreaterThanOrEqual(50);
    expect(at(t.cents - 1)).toBeLessThan(50);
    expect(JSON.stringify([p, costs])).toBe(before);
    expect(targetPrice(p, costs, 90, line.id)).toMatchObject({ ok: false });
  });
  it("coverage in words, and what a smaller scope would lose", () => {
    expect(reachesOf(p)[0]).toMatchObject({ each: 40, total: 80, service: "40 of 80 at each service", full: "All 80 checked once per month" });
    const less = structuredClone(p);
    setCoverage(less.programs[0].equipment[0], 20);
    expect(reachesOf(less)[0]).toMatchObject({ service: "20 of 80 at each service", full: "At most 40 of 80 checked each month", months: 2 });
    expect(lostCoverage(p, less)).toBe("Monthly coverage is lost. 20 stations at two services a month is 40 of 80, so 40 stations are not checked that month. Your quote covers all 80 every month.");
    expect(lostCoverage(p, p)).toBeNull();
    // More work loses nothing.
    expect(standard(p, costs, [], 10).map((s) => s.lost)).toEqual([null, null, null]);
  });
});

describe("a margin that can't be shown as a plain number", () => {
  const p = (() => (pretendDesktop(true), job()))(),
    costs = costsOf(p);
  const at = (q: Proposal, c: Costs = costs) => {
    const f = profitOf(q, c);
    return marginView(f.sums.combined, f.period, f.missing.length);
  };
  const id = profitOf(p, costs).revenue[0].id;
  it("known: margin first, then profit and its period", () => expect(at(p)).toMatchObject({ state: "gain", text: "50.39%", profit: "$7,256", what: "estimated profit over 12 months" }));
  it("missing answers are open, never zero", () => {
    const v = at(p, { ...costs, supplies: undefined, wage: undefined });
    expect(v).toMatchObject({ state: "open", text: "—", profit: "" });
    expect(v.note).toMatch(/^2 answers to go/);
    // An answer of zero is an answer.
    expect(at(p, { ...costs, supplies: { [p.programs[0].id]: { cents: 0, per: "visit" } } })).toMatchObject({ state: "gain", text: "60.39%" });
  });
  it("a loss is shown as one", () => {
    const v = at(withPrice(p, id, 20_000));
    expect(v).toMatchObject({ state: "loss", text: "−18.83%", profit: "−$904", what: "an estimated loss over 12 months" });
  });
  it("no revenue has no margin, but its loss is shown", () => expect(at(withPrice(p, id, 0))).toMatchObject({ state: "undefined", text: "Not defined", profit: "−$4,984", what: "a loss over 12 months" }));
  it("rounding is for the eye only", () => {
    expect([margin(41.5), margin(50.388888), margin(-0.001), margin(0), margin(null)]).toEqual(["41.50%", "50.39%", "0.00%", "0.00%", "—"]);
    expect([points(-3.8456), points(-8.8888), points(0.001), points(2)]).toEqual(["−3.85 points", "−8.89 points", "No change", "+2.00 points"]);
  });
});
