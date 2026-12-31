import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { composeTurn } from "@/lib/composer/run";
import { DEFAULT_RULE, difference, profitOf, reviewOf, targetPrice, visitHours, whatIf, withPrice, type Costs, type Profit } from "@/lib/engine/profit";
import { chargesOf } from "@/lib/quote/charges";
import { laborCents, applyPct } from "@/lib/engine/money";
import { newProgram, allocationFromCatalog } from "@/lib/factories";
import type { Proposal } from "@/lib/types";
import { A, B, C, D } from "./claude";
import { older, proposalWith, station } from "./helpers";

beforeEach(async () => {
  const d = new StudioDB(`profit-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
const quote = async (request: string): Promise<Proposal> => (await composeTurn({ request, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const dollars = (n: number) => Math.round(n * 100);

/** The brief's assumptions for the rotating service. They are never written into a customer instruction. */
const costsA = (p: Proposal): Costs => {
  const pr = p.programs[0];
  return { wage: dollars(50), visit: { [pr.id]: { people: 1, fixed: 60, each: { [pr.equipment[0].id]: 2 } } }, supplies: { [pr.id]: { cents: dollars(50), per: "visit" } }, sales: { kind: "rate", pct: 10, on: "service" }, production: { kind: "none" }, other: [], target: 50 };
};
const costsB = (p: Proposal): Costs => {
  const pr = p.programs[0];
  return { wage: dollars(50), once: { [pr.id]: { people: 3, hours: 8, days: 2 } }, equipment: { [pr.equipment[0].id]: dollars(20) }, supplies: { [pr.id]: { cents: 0, per: "once" } }, sales: { kind: "rate", pct: 10, on: "service" }, production: { kind: "none" }, other: [] };
};
const total = (f: Profit) => f.sums.combined;
const group = (f: Profit) => Object.fromEntries(Object.entries(total(f).groups).map(([k, v]) => [k, v == null ? null : v / 100]));

describe("the rotating service (example A)", () => {
  it("reaches the brief's figures over 24 visits", async () => {
    const p = await quote(A);
    const f = profitOf(p, costsA(p));
    expect(f.missing).toEqual([]);
    expect(f.jobs[0]).toMatchObject({ visits: 24, months: 12 });
    expect(group(f)).toEqual({ labor: 3600, equipment: 0, supplies: 1200, commission: 1200, other: 0 });
    expect(total(f)).toMatchObject({ revenue: dollars(12000), expenses: dollars(6000), profit: dollars(6000), margin: 50, hours: 72 });
    expect(f.period).toBe("12 months");
  });

  it("keep, accept and counter compare over the same 24 visits", async () => {
    const p = await quote(A);
    const costs = costsA(p);
    const keep = profitOf(p, costs);
    const wide = whatIf(p, costs, { allDevices: true });
    const accept = profitOf(wide.proposal, wide.costs);
    const counter = targetPrice(wide.proposal, wide.costs, 50, chargesOf(p)[0].id);
    expect(counter.ok && counter.cents).toBe(dollars(750));
    const rows = [keep, accept, counter.ok ? counter.profit : keep].map((f) => ({ stations: f.jobs[0].devices[0].perVisit, hours: total(f).hours, revenue: total(f).revenue! / 100, ...group(f), expenses: total(f).expenses! / 100, profit: total(f).profit! / 100, margin: total(f).margin }));
    expect(rows).toEqual([
      { stations: 60, hours: 72, revenue: 12000, labor: 3600, equipment: 0, supplies: 1200, commission: 1200, other: 0, expenses: 6000, profit: 6000, margin: 50 },
      { stations: 120, hours: 120, revenue: 12000, labor: 6000, equipment: 0, supplies: 1200, commission: 1200, other: 0, expenses: 8400, profit: 3600, margin: 30 },
      { stations: 120, hours: 120, revenue: 18000, labor: 6000, equipment: 0, supplies: 1200, commission: 1800, other: 0, expenses: 9000, profit: 9000, margin: 50 },
    ]);
    expect(difference(total(keep), total(accept))).toMatchObject({ hours: 48, revenue: 0, profit: dollars(-2400), margin: -20 });
    // The scenario never touches the saved quote.
    expect(p.programs[0].equipment[0]).toMatchObject({ quantity: 120, perVisit: 60 });
    expect(chargesOf(p)[0].cents).toBe(dollars(500));
  });

  it("a 10% discount alone keeps the scope and costs $1,080 of profit", async () => {
    const p = await quote(A);
    const s = whatIf(p, costsA(p), { discountPct: 10 });
    const f = profitOf(s.proposal, s.costs);
    expect(chargesOf(s.proposal)[0].cents).toBe(dollars(450));
    expect(total(f)).toMatchObject({ revenue: dollars(10800), profit: dollars(4920), hours: 72 });
    expect(total(f).margin).toBeCloseTo(45.5556, 3);
    expect(f.jobs[0].devices[0].perVisit).toBe(60);
  });

  it("a visit can be entered as total hours without losing the minutes per station", async () => {
    const p = await quote(A);
    const base = profitOf(p, costsA(p));
    const time = visitHours(base.jobs[0], 3.5);
    const f = profitOf(p, { ...costsA(p), visit: { [p.programs[0].id]: time } });
    expect(total(f).hours).toBeCloseTo(84, 6);
    const wide = whatIf(p, { ...costsA(p), visit: { [p.programs[0].id]: time } }, { allDevices: true });
    expect(total(profitOf(wide.proposal, wide.costs)).hours).toBeCloseTo(24 * 5.5, 6);
  });
});

describe("the one-time installation (example B)", () => {
  it("costs all 120 stations and 48 person-hours once", async () => {
    const p = await quote(B);
    const f = profitOf(p, costsB(p));
    expect(f.missing).toEqual([]);
    expect(group(f)).toEqual({ labor: 2400, equipment: 2400, supplies: 0, commission: 1200, other: 0 });
    expect(total(f)).toMatchObject({ revenue: dollars(12000), expenses: dollars(6000), profit: dollars(6000), margin: 50, hours: 48 });
    expect(f.views).toEqual(["combined"]);
    expect(f.period).toBe("One-time job");
    expect(reviewOf(f)).toMatchObject({ state: "review", recurring: 0, once: dollars(12000) });
  });
});

describe("three services with separate billing (example C, fictional figures)", () => {
  it("multiplies visits and billed months by their own price and adds equipment once", async () => {
    const p = await quote(C);
    const f = profitOf(p, {});
    const by = Object.fromEntries(f.revenue.map((l) => [l.unitCents / 100, [l.units, l.cents! / 100, l.phase]]));
    expect(by).toEqual({ 325: [44, 14300, "recurring"], 310: [11, 3410, "recurring"], 525: [11, 5775, "recurring"], 4850: [1, 4850, "initial"] });
    expect(f.sums.recurring.revenue).toBe(dollars(23485));
    expect(f.sums.combined.revenue).toBe(dollars(28335));
    expect(f.jobs[0].visits).toBe(44);
  });

  it("asks for what is missing and holds back profit and margin until it is answered", async () => {
    const p = await quote(C);
    const f = profitOf(p, {});
    // The prices were given and the times weren't, so the worksheet asks how long each service takes instead of estimating it.
    expect(f.missing.map((m) => m.field).sort()).toEqual(["other", "production", "sales", "supplies", "supplies", "supplies", "time", "time", "time", "wage"]);
    expect(total(f)).toMatchObject({ expenses: null, profit: null, margin: null });
    expect(targetPrice(p, {}, 50, chargesOf(p)[0].id)).toMatchObject({ ok: false });
  });
});

describe("blank, zero and None are different answers", () => {
  it("a blank wage is asked for, a wage of zero is an answer", async () => {
    const p = await quote(A);
    const { wage, ...rest } = costsA(p);
    void wage;
    expect(profitOf(p, rest).missing.map((m) => m.field)).toEqual(["wage"]);
    expect(total(profitOf(p, rest))).toMatchObject({ known: dollars(2400), expenses: null, profit: null, margin: null });
    expect(total(profitOf(p, { ...rest, wage: 0 }))).toMatchObject({ expenses: dollars(2400), profit: dollars(9600) });
  });
  it("no supplies answer is missing, $0 is not", async () => {
    const p = await quote(A);
    const { supplies, ...rest } = costsA(p);
    void supplies;
    expect(profitOf(p, rest).missing.map((m) => m.field)).toEqual(["supplies"]);
    expect(total(profitOf(p, { ...rest, supplies: { [p.programs[0].id]: { cents: 0, per: "visit" } } })).profit).toBe(dollars(7200));
  });
});

describe("losses, no revenue and targets that can't be reached", () => {
  it("shows a loss as a loss", async () => {
    const p = await quote(A);
    const f = profitOf(withPrice(p, chargesOf(p)[0].id, dollars(150)), costsA(p));
    expect(total(f)).toMatchObject({ revenue: dollars(3600), profit: dollars(3600 - 3600 - 1200 - 360) });
    expect(total(f).margin!).toBeLessThan(0);
  });
  it("has no margin without revenue", async () => {
    const p = await quote(A);
    const f = profitOf(withPrice(p, chargesOf(p)[0].id, 0), costsA(p));
    expect(total(f)).toMatchObject({ revenue: 0, margin: null, profit: dollars(-4800) });
  });
  it("says why no price reaches a target above what commission leaves", async () => {
    const p = await quote(A);
    const t = targetPrice(p, costsA(p), 90, chargesOf(p)[0].id);
    expect(t).toMatchObject({ ok: false });
    expect(t.ok ? "" : t.reason).toMatch(/90% margin and 10% commission/);
    expect(targetPrice(p, costsA(p), 95, chargesOf(p)[0].id).ok).toBe(false);
  });
  it("margin and markup are not the same", async () => {
    const p = await quote(A);
    const f = profitOf(p, costsA(p));
    expect([total(f).margin, total(f).markup]).toEqual([50, 100]);
  });
});

describe("work that is done but not charged still costs money", () => {
  it("counts installation labor and new stations when installing is free", async () => {
    const p = await quote("Proposal for Quarry Street Storage in Toledo, OH. Install 40 new exterior bait stations and service them monthly for 12 months at $300 per visit. Installation and equipment are included. No initial charge.");
    const pr = p.programs[0];
    const f = profitOf(p, { wage: dollars(40), once: { [pr.id]: { people: 2, hours: 5, days: 1 } }, visit: { [pr.id]: { people: 1, fixed: 40, each: { [pr.equipment[0].id]: 2 } } }, equipment: { [pr.equipment[0].id]: dollars(18) }, supplies: { [pr.id]: { cents: dollars(20), per: "visit" } }, sales: { kind: "none" }, production: { kind: "none" }, other: [] });
    expect(f.missing).toEqual([]);
    expect(f.costs.find((l) => l.id === `once:${pr.id}`)).toMatchObject({ phase: "initial", cents: dollars(400) });
    expect(f.costs.find((l) => l.group === "equipment")).toMatchObject({ cents: dollars(720) });
    expect(f.views).toEqual(["combined", "initial", "recurring"]);
    expect(f.sums.initial.revenue).toBe(0);
    expect(f.sums.initial.profit).toBeLessThan(0);
    expect(f.sums.initial.margin).toBeNull();
    expect(f.sums.initial.profit! + f.sums.recurring.profit!).toBe(f.sums.combined.profit);
  });
});

describe("visits and months", () => {
  const program = (kind: Parameters<typeof newProgram>[1], cents: number, month = false): Proposal => {
    const pr = newProgram(["rodent"], kind, 1);
    pr.equipment.push({ ...allocationFromCatalog(station, 40), status: "existing", billable: false });
    pr.billing = { method: month ? "fixed_monthly" : "per_visit" } as typeof pr.billing;
    pr.pricing.recurringOverride = { cents, locked: true, lockedAt: null, note: "", ...(month ? { basis: "month" as const } : {}) };
    pr.pricing.initialOverride = { cents: 0, locked: true, lockedAt: null, note: "" };
    return proposalWith(pr);
  };
  it("a monthly price with two visits bills 12 months and costs 24 visits", () => {
    const p = program({ kind: "twice_monthly" }, dollars(600), true);
    const f = profitOf(p, {});
    expect(f.revenue[0]).toMatchObject({ unit: "month", units: 12, cents: dollars(7200) });
    expect(f.jobs[0].visits).toBe(24);
  });
  it("weekly is 52 visits in a year, never 48", () => {
    expect(profitOf(program({ kind: "weekly" }, dollars(100)), {}).jobs[0].visits).toBe(52);
  });
  it("a partial term counts only its own months", () => {
    const p = program({ kind: "monthly" }, dollars(100));
    p.programs[0].termMonths = 7;
    expect(profitOf(p, {}).revenue[0]).toMatchObject({ units: 7, cents: dollars(700) });
  });
  it("a seasonal monthly price asks which months are billed", () => {
    const p = program({ kind: "seasonal", seasonalMonths: [4, 5, 6, 7, 8, 9] } as Parameters<typeof newProgram>[1], dollars(200), true);
    const f = profitOf(p, {});
    expect(f.missing.map((m) => m.field)).toContain("months");
    expect(f.sums.combined.revenue).toBeNull();
    expect(profitOf(p, { months: { [p.programs[0].id]: 6 } }).sums.combined.revenue).toBe(dollars(1200));
  });
  it("counts every one of 20 equipment lines", () => {
    const pr = newProgram(["rodent"], { kind: "one_time" }, 1);
    pr.chargeType = "one_time";
    for (let i = 0; i < 20; i++) pr.equipment.push({ ...allocationFromCatalog(station, i + 1), status: "new", billable: false, name: `Station type ${i + 1}` });
    pr.pricing.initialOverride = { cents: dollars(9000), locked: true, lockedAt: null, note: "" };
    const p = proposalWith(pr);
    const f = profitOf(p, { wage: 0, equipment: Object.fromEntries(pr.equipment.map((e) => [e.id, dollars(10)])), supplies: { [pr.id]: { cents: 0, per: "once" } }, sales: { kind: "none" }, production: { kind: "none" }, other: [] });
    expect(f.costs.filter((l) => l.group === "equipment")).toHaveLength(20);
    expect(total(f).groups.equipment).toBe(dollars(2100));
  });
});

describe("the review reminder", () => {
  // One billed month, so the revenue is the price to the cent.
  const recurring = async (cents: number, over: Partial<typeof DEFAULT_RULE> = {}) => {
    const pr = newProgram(["rodent"], { kind: "monthly" }, 1);
    pr.termMonths = 1;
    pr.pricing.recurringOverride = { cents, locked: true, lockedAt: null, note: "" };
    pr.pricing.initialOverride = { cents: 0, locked: true, lockedAt: null, note: "" };
    return reviewOf(profitOf(proposalWith(pr), {}), { ...DEFAULT_RULE, ...over });
  };
  const once = async (cents: number) => {
    const p = await quote(B);
    p.programs[0].pricing.initialOverride = { cents, locked: true, lockedAt: null, note: "" };
    return reviewOf(profitOf(p, {}));
  };
  it("appears strictly above $10,000 for each kind of sale", async () => {
    for (const make of [recurring, once]) {
      expect((await make(999_999)).state).toBe("none");
      expect((await make(1_000_000)).state).toBe("none");
      expect((await make(1_000_001)).state).toBe("review");
    }
    expect((await recurring(1_000_001)).text).toBe("$10,000.01 recurring service over 1 month is above $10,000.");
    expect((await recurring(1_000_000)).text).toBe("$10,000 recurring service over 1 month. The reminder is set for amounts above $10,000.");
  });
  it("the comparison and the limit can be changed", async () => {
    expect((await recurring(1_000_000, { compare: "at_or_above" })).state).toBe("review");
    expect((await recurring(600_000, { thresholdCents: 500_000 })).state).toBe("review");
  });
  it("asks which basis applies when only both amounts together cross it", async () => {
    const p = await quote(C);
    p.programs.forEach((pr) => (pr.termMonths = 4));
    const f = profitOf(p, {});
    expect([f.sums.recurring.revenue, f.sums.initial.revenue]).toEqual([dollars(8540), dollars(4850)]);
    expect(reviewOf(f)).toMatchObject({ state: "basis" });
    expect(reviewOf(f).text).toContain("Together they are $13,390");
    // Counting service charges only settles it.
    expect(reviewOf(f, { ...DEFAULT_RULE, charges: "service" }).state).toBe("none");
  });
  it("compares one year instead of the whole term when set that way", async () => {
    const p = await quote(A);
    p.programs[0].termMonths = 24;
    expect(reviewOf(profitOf(p, {})).recurring).toBe(dollars(24000));
    expect(reviewOf(profitOf(p, {}), { ...DEFAULT_RULE, basis: "annual" }).recurring).toBe(dollars(12000));
  });
  it("the smaller deal stays below it and still has a worksheet", async () => {
    const p = await quote(D);
    const f = profitOf(p, {});
    expect(f.sums.combined.revenue).toBe(dollars(410 * 27));
    p.programs[0].termMonths = 8;
    const r = reviewOf(profitOf(p, {}));
    expect(r).toMatchObject({ state: "none", recurring: dollars(9840) });
    expect(profitOf(p, {}).missing.length).toBeGreaterThan(0);
  });
});

describe("against an independent calculation", () => {
  it("matches 400 random deals to the cent, and each target price is the lowest that works", () => {
    let seed = 20261229;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const qty = 1 + rnd(200), per = 1 + rnd(qty), months = 1 + rnd(24), price = 1000 + rnd(90000), wage = 1500 + rnd(6000), fixed = rnd(180), each = 0.5 * (1 + rnd(10)), people = 1 + rnd(3), supply = rnd(9000), pct = rnd(200) / 10, flat = rnd(30000), setup = rnd(3) ? 0 : 5000 + rnd(50000);
      // Every other deal is an older quote.
      const before = i % 2 === 1;
      const pr = before ? older(newProgram(["rodent"], { kind: "monthly" }, 1)) : newProgram(["rodent"], { kind: "monthly" }, 1);
      pr.equipment.push({ ...allocationFromCatalog(station, qty), status: "existing", billable: false, perVisit: per, servicedFraction: per / qty });
      pr.billing = { method: "per_visit" } as typeof pr.billing;
      pr.termMonths = months;
      pr.pricing.recurringOverride = { cents: price, locked: true, lockedAt: null, note: "" };
      pr.pricing.initialOverride = { cents: setup, locked: true, lockedAt: null, note: "" };
      const p = proposalWith(pr);
      const costs: Costs = { wage, visit: { [pr.id]: { people, fixed, each: { [pr.equipment[0].id]: each } } }, once: { [pr.id]: { people: 1, hours: setup ? 3 : 0, days: 1 } }, supplies: { [pr.id]: { cents: supply, per: "visit" } }, sales: { kind: "rate", pct, on: "service" }, production: { kind: "flat", cents: flat }, other: [{ id: "t", label: "Travel", cents: 700, per: "visit" }] };
      const f = profitOf(p, costs);
      expect(f.missing, JSON.stringify(f.missing)).toEqual([]);
      const firsts = setup ? 1 : 0;
      // A first service with a price of its own is one of the scheduled ones. On an older quote it came on top of them.
      const visits = months - (before ? 0 : firsts);
      const revenue = price * visits + setup;
      const labor = laborCents(visits * (people * fixed + per * each), wage) + (setup ? laborCents(180, wage) : 0);
      const expenses = labor + supply * (visits + firsts) + 700 * (visits + firsts) + applyPct(revenue, pct) + flat;
      expect(total(f)).toMatchObject({ revenue, expenses, profit: revenue - expenses });
      if (f.views.length > 1) expect(f.sums.initial.expenses! + f.sums.recurring.expenses!).toBe(expenses);

      const target = 5 + rnd(50);
      const t = targetPrice(p, costs, target, `${pr.id}:recurring`);
      if (!t.ok) continue;
      expect(total(t.profit).margin!).toBeGreaterThanOrEqual(target - 1e-9);
      if (t.cents > 0) {
        const less = total(profitOf(withPrice(p, `${pr.id}:recurring`, t.cents - 1), costs)).margin;
        expect(less == null || less < target).toBe(true);
      }
    }
  }, 60_000);
});
