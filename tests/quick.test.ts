import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, ensureSeeded } from "@/lib/db";
import { profitOf, type Costs } from "@/lib/engine/profit";
import { chargesOf } from "@/lib/quote/charges";
import { priceProposal } from "@/lib/engine/pricing";
import { NEW_QUICK, QUICK, loadQuick, mapCosts, proposalFromQuick, quickProposal, saveQuick, useCosts, type Quick } from "@/lib/profit/quick";
import { understood } from "@/lib/quote/understood";
import { compared } from "@/lib/quote/labor";
import { loadSheet, updateSheet } from "@/lib/profit/sheet";
import { SEED_EQUIPMENT } from "@/lib/seed";
import { deviceProgram, proposalWith, settings, version } from "./helpers";
import { inUnits } from "@/lib/desktop/scope";

const q: Quick = { tin: 40, stations: 30, cents: 45000, unit: "visit", every: "monthly", existing: true };
// The rep's own rate of $180, saved in Settings.
const { sampleRate: _sample, ...mine } = version.assumptions;
void _sample;
const job = (over: Partial<Quick> = {}) => quickProposal({ ...q, ...over }, settings, { ...version, assumptions: mine }, SEED_EQUIPMENT);
const SERVICE = `${QUICK}-service`;
const costs: Costs = {
  wage: 3000,
  visit: { [SERVICE]: { fixed: 30, people: 1, each: { [`${QUICK}-eq_tin_cat`]: 2 } } },
  supplies: { [SERVICE]: { cents: 1500, per: "visit" } },
  other: [],
  sales: { kind: "rate", pct: 5, on: "service" },
  production: { kind: "none" },
  target: 40,
};

describe("a quick estimate before there is a proposal", () => {
  it("works out profit from the devices, the price and the schedule", () => {
    const f = profitOf(job(), costs, SEED_EQUIPMENT);
    expect(f.missing).toEqual([]);
    // 12 visits at $450. 30 min + 40 traps at 2 min + 30 stations at 2 min = 170 min of labor each.
    expect(f.sums.combined.revenue).toBe(540000);
    expect(f.sums.combined.hours).toBeCloseTo(34, 5);
    expect(f.sums.combined.expenses).toBe(34 * 3000 + 12 * 1500 + 27000);
    expect(f.sums.combined.profit).toBe(540000 - 147000);
  });
  it("prices the time at the hourly sell rate, and nothing else", () => {
    const at = (over: Partial<Quick>) => priceProposal(job({ cents: null, ...over }))[0].recurring!.finalCents;
    // The rate of these settings is $180. Devices and people don't matter.
    expect([at({ minutes: 60 }), at({ minutes: 60, tin: 0, stations: 0 }), at({ minutes: 90, rateCents: 24000 }), at({})]).toEqual([18000, 18000, 36000, null]);
    // A price typed next to a time is the rep's decision and stays.
    const both = job({ minutes: 60, cents: 45000 });
    expect([priceProposal(both)[0].recurring!.finalCents, compared(both, both.programs[0])]).toMatchObject([45000, { calculated: 18000, kept: true }]);
  });
  it("the time that was entered is the time in the worksheet", () => {
    const f = profitOf(job({ cents: null, minutes: 90 }), { ...costs, visit: {} }, SEED_EQUIPMENT);
    expect(f.missing).toEqual([]);
    expect([f.sums.combined.hours, f.sums.combined.revenue]).toEqual([18, 12 * 27000]);
  });
  it("reads a monthly price as one price for the month", () => {
    const p = job({ unit: "month", every: "twice_monthly" });
    expect(chargesOf(p, priceProposal(p)).map((c) => [c.cents, c.unit])).toEqual([[45000, "month"]]);
    expect(profitOf(p, costs, SEED_EQUIPMENT).sums.combined.revenue).toBe(540000);
  });
  it("asks for the price first and counts equipment only when it has to be bought", () => {
    expect(profitOf(job({ cents: null }), costs, SEED_EQUIPMENT).missing[0].question).toMatch(/^How long does one service take/);
    expect(profitOf(job(), costs, []).missing).toEqual([]);
    expect(profitOf(job({ existing: false }), costs, []).missing.map((m) => m.field)).toContain("equipment");
  });
  it("keeps the same ids, so the answers still belong to it after a change", () => {
    expect(job({ tin: 10 }).programs[0].equipment.map((e) => e.id)).toEqual(job().programs[0].equipment.map((e) => e.id));
    expect(job().programs[0].id).toBe(SERVICE);
  });
});

describe("taking the figures into a proposal", () => {
  const to = () => proposalWith({ ...deviceProgram(12, 0, { kind: "weekly" }), id: "prg_a", name: "Rodent Service" });
  it("shows where each figure goes, and what it would replace", () => {
    const p = to();
    const tin = p.programs[0].equipment[0].id;
    const rows = mapCosts(job(), costs, p, { wage: 2800, target: 40 });
    expect(rows.map((r) => [r.label, r.value, r.where, r.now])).toEqual([
      ["Cost per person, per hour", "$30", "The whole job", "$28"],
      ["Time per visit besides the devices", "30 min", "Rodent Service", null],
      ["People on each visit", "1 person", "Rodent Service", null],
      ["Supplies", inUnits("$15 per visit"), "Rodent Service", null],
      ["Time for one interior Tin Cat trap", "2 min", "Rodent Service", null],
      ["Other costs", "None", "The whole job", null],
      ["Sales commission", "5% of the service", "The whole job", null],
      ["Production commission", "None", "The whole job", null],
    ]);
    const c: Costs = { wage: 2800, target: 40, usual: ["wage", "target"] };
    rows.forEach((r) => r.put(c));
    expect(c.wage).toBe(3000);
    expect(c.usual).toEqual(["target"]);
    expect(c.visit!.prg_a).toEqual({ fixed: 30, people: 1, each: { [tin]: 2 } });
    expect(c.supplies!.prg_a).toEqual({ cents: 1500, per: "visit" });
    expect(profitOf(p, c, SEED_EQUIPMENT).missing.map((m) => m.field)).not.toContain("wage");
  });
  it("has nothing to offer when the proposal already has the same figures", () => {
    const p = to();
    const c: Costs = {};
    mapCosts(job(), costs, p, c).forEach((r) => r.put(c));
    expect(mapCosts(job(), costs, p, c)).toEqual([]);
  });
});

describe("what stays on this device", () => {
  beforeEach(async () => void (await db().meta.clear()));
  it("remembers the estimate and saves only the chosen figures", async () => {
    expect(await loadQuick()).toEqual(NEW_QUICK);
    await saveQuick(q);
    expect(await loadQuick()).toEqual({ ...NEW_QUICK, ...q });
    const p = proposalWith({ ...deviceProgram(12, 0), id: "prg_b" });
    await db().proposals.put(p);
    const rows = mapCosts(job(), costs, p, {});
    await useCosts(p, rows.filter((r) => r.id === "wage"), SEED_EQUIPMENT);
    expect((await loadSheet(p.id))!.costs.wage).toBe(3000);
    expect((await loadSheet(p.id))!.costs.sales).toBeUndefined();
  });
  it("starts a proposal that already has the devices, the price, the schedule and the answers", async () => {
    await ensureSeeded(db());
    for (const existing of [true, false]) {
      const quick = { ...q, existing }, from = quickProposal(quick, settings, version, SEED_EQUIPMENT);
      await updateSheet(from, (x) => void (x.costs = structuredClone(costs)));
      const p = await proposalFromQuick(quick, from, SEED_EQUIPMENT);
      expect(p.programs).toHaveLength(1);
      expect(p.programs[0].equipment.map((e) => [e.quantity, e.status, e.billable])).toEqual([[40, existing ? "existing" : "new", false], [30, existing ? "existing" : "new", false]]);
      expect(p.programs[0].frequency.kind).toBe("monthly");
      const sheet = await loadSheet(p.id);
      const f = profitOf(p, sheet!.costs, SEED_EQUIPMENT);
      // Nothing about the quote is asked again. The first service is new, so its time is open, and new devices need their own cost.
      expect(f.missing.map((m) => m.field).sort()).toEqual(existing ? ["first"] : ["equipment", "equipment", "first"]);
      // Eleven services at $450, and the first one at twice that.
      expect(f.sums.combined.revenue).toBe(11 * 45000 + 90000);
      expect(understood(p).flatMap((g) => g.items).filter((x) => x.kind === "initial_fee").map((x) => x.label)).toEqual(["$900 initial service"]);
      // The stored proposal is the same one.
      expect((await db().proposals.get(p.id))!.programs[0].equipment.every((e) => e.billable === false)).toBe(true);
    }
  });
});
