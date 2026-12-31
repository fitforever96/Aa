import { describe, it, expect } from "vitest";
import { deviceOnlyMinutes, estimateProgram } from "@/lib/engine/estimator";
import { laborCents, formatMoney, dollarsToCents, roundCents, applyPct } from "@/lib/engine/money";
import { priceProgram, customerPriceMap } from "@/lib/engine/pricing";
import { visitsPerYear, generateVisitDates, visitsByMonth, presentBilling, weekdayCount } from "@/lib/engine/frequency";
import { planRotation, rotationRate } from "@/lib/engine/rotation";
import { DEFAULT_ASSUMPTIONS } from "@/lib/engine/assumptions";
import { deviceProgram, proposalWith, version } from "./helpers";

const A = DEFAULT_ASSUMPTIONS;
/** The rate these examples were worked out with, and the one an older proposal in these tests has. */
const RATE = 18_000;

describe("Confirmed equipment labor (equipment only)", () => {
  it("starts new installs at $210 an hour, marked until the rep saves a rate", () => {
    expect(A.sampleRate).toBe(true);
    expect(A.laborRateCentsPerHour).toBe(21_000);
    expect(laborCents(60, A.laborRateCentsPerHour)).toBe(21_000);
    expect(laborCents(1, RATE)).toBe(300);
  });
  it("Test A: 10 Tin Cats = 10 min = $30", () => {
    const m = deviceOnlyMinutes(deviceProgram(10, 0).equipment, A);
    expect(m).toBe(10);
    expect(laborCents(m, RATE)).toBe(3000);
  });
  it("Test B: 20 exterior bait stations = 40 min = $120", () => {
    const m = deviceOnlyMinutes(deviceProgram(0, 20).equipment, A);
    expect(m).toBe(40);
    expect(laborCents(m, RATE)).toBe(12000);
  });
  it("Test C: 40 Tin Cats + 30 stations = 100 min = $300", () => {
    const m = deviceOnlyMinutes(deviceProgram(40, 30).equipment, A);
    expect(m).toBe(100);
    expect(laborCents(m, RATE)).toBe(30000);
  });
  it("Test D: 104 Tin Cats + 72 stations = 248 min = $744", () => {
    const m = deviceOnlyMinutes(deviceProgram(104, 72).equipment, A);
    expect(m).toBe(248);
    expect(laborCents(m, RATE)).toBe(74400);
  });
  it("estimator device-servicing component equals the confirmed device minutes", () => {
    const p = proposalWith(deviceProgram(50, 40));
    const e = estimateProgram(p.property, p.programs[0], p.assumptions);
    expect(e.deviceServicing.minutes).toBe(130);
    expect(e.recurring.byComponent.devices).toBe(130);
    expect(e.deviceServicing.lines.every((l) => l.provenance === "confirmed")).toBe(true);
  });
  it("full-service estimate adds fieldwork beyond device minutes", () => {
    const p = proposalWith(deviceProgram(50, 40));
    p.property.squareFeet = 120000;
    p.property.model = "warehouse";
    const e = estimateProgram(p.property, p.programs[0], p.assumptions);
    expect(e.recurring.technicianMinutes).toBeGreaterThan(130);
    expect(e.recurring.byComponent.walking).toBeGreaterThan(0);
    expect(e.recurring.byComponent.documentation).toBeGreaterThan(0);
  });
  it("activity, access and calibration never change confirmed device minutes", () => {
    const p = proposalWith(deviceProgram(40, 30));
    p.property.activityLevel = "severe";
    p.property.accessLevel = "restricted";
    p.property.complexity.complexPlacement = true;
    p.assumptions.calibration.medium_commercial = { factor: 1.4, approvedAt: "2026-10-28", basis: "test" };
    const e = estimateProgram(p.property, p.programs[0], p.assumptions);
    expect(e.deviceServicing.minutes).toBe(100);
  });
});

describe("Property-size sensitivity", () => {
  it("10 Tin Cats in a 3,000 sq ft office vs a 650,000 sq ft multi-building industrial site", () => {
    const small = proposalWith(deviceProgram(10, 0));
    small.property.model = "small_office";
    small.property.squareFeet = 3000;
    const big = proposalWith(deviceProgram(10, 0));
    big.property.model = "large_industrial";
    big.property.squareFeet = 650000;
    big.property.buildingCount = 3;
    const es = estimateProgram(small.property, small.programs[0], small.assumptions);
    const eb = estimateProgram(big.property, big.programs[0], big.assumptions);
    expect(es.deviceServicing.minutes).toBe(eb.deviceServicing.minutes);
    expect(eb.recurring.byComponent.walking).toBeGreaterThan(es.recurring.byComponent.walking * 5);
  });
  it("multifamily labor is driven by apartments per visit, not total square footage", () => {
    const a = proposalWith(deviceProgram(0, 0));
    a.property.model = "multifamily";
    a.programs[0].apartmentsPerVisit = 8;
    a.property.squareFeet = 300000;
    const b = structuredClone(a);
    b.property.squareFeet = 600000;
    const ea = estimateProgram(a.property, a.programs[0], a.assumptions);
    const eb = estimateProgram(b.property, b.programs[0], b.assumptions);
    expect(ea.recurring.byComponent.inspection).toBe(eb.recurring.byComponent.inspection);
  });
});

describe("Multiple technicians", () => {
  it("distinguishes technician-hours from elapsed time and does not simply halve", () => {
    const p = proposalWith(deviceProgram(104, 72));
    p.property.squareFeet = 400000;
    p.property.model = "large_industrial";
    const one = estimateProgram(p.property, p.programs[0], p.assumptions);
    p.programs[0].technicians = 2;
    const two = estimateProgram(p.property, p.programs[0], p.assumptions);
    expect(two.recurring.technicianMinutes).toBeGreaterThanOrEqual(one.recurring.technicianMinutes);
    expect(two.recurring.elapsedMinutes).toBeLessThan(one.recurring.elapsedMinutes);
    expect(two.recurring.elapsedMinutes).toBeGreaterThan(one.recurring.elapsedMinutes / 2);
    const r = priceProgram(p, p.programs[0]);
    expect(r.recurring!.calculatedCents).toBe(laborCents(two.recurring.technicianMinutes, RATE));
  });
});

describe("Pricing engine", () => {
  it("labor and equipment are separate; equipment price updates flow through", () => {
    const p = proposalWith(deviceProgram(40, 30));
    let r = priceProgram(p, p.programs[0]);
    expect(r.equipment.unpriced.length).toBe(2);
    p.programs[0].equipment[0].unitPriceCents = 2400;
    p.programs[0].equipment[1].unitPriceCents = 3100;
    r = priceProgram(p, p.programs[0]);
    expect(r.equipment.totalCents).toBe(40 * 2400 + 30 * 3100);
    expect(r.recurring!.components.every((c) => c.kind !== "line")).toBe(true);
    p.programs[0].equipment[0].unitPriceCents = 2600;
    expect(priceProgram(p, p.programs[0]).equipment.totalCents).toBe(40 * 2600 + 30 * 3100);
  });
  it("initial and recurring are calculated separately", () => {
    const p = proposalWith(deviceProgram(40, 30));
    p.property.squareFeet = 50000;
    const r = priceProgram(p, p.programs[0]);
    expect(r.initial.technicianMinutes).not.toBe(r.recurring!.technicianMinutes);
    expect(r.initial.components[0].label).toMatch(/Initial/);
  });
  it("no automatic minimum, markup or discount", () => {
    const p = proposalWith(deviceProgram(10, 0));
    p.assumptions.minimumCharge = { enabled: true, cents: 50000 };
    const r = priceProgram(p, p.programs[0]);
    expect(r.recurring!.components.some((c) => c.kind === "adjustment")).toBe(false);
    p.programs[0].pricing.applyMinimumCharge = true;
    const r2 = priceProgram(p, p.programs[0]);
    expect(r2.recurring!.finalCents).toBe(50000);
  });
  it("a price the rep set stays, and the older estimate next to it never argues with it", () => {
    const p = proposalWith(deviceProgram(104, 72));
    p.property.squareFeet = 400000;
    p.property.model = "large_industrial";
    p.programs[0].pricing.recurringOverride = { cents: 75000, locked: true, lockedAt: "2026-10-28", note: "" };
    const r = priceProgram(p, p.programs[0]);
    expect(r.recurring!.finalCents).toBe(75000);
    expect(r.recurring!.calculatedCents).toBeGreaterThan(0);
    expect(r.recurring!.differenceCents).toBe(75000 - r.recurring!.calculatedCents!);
    expect(r.recurring!.effectiveHourlyYieldCents).toBe(Math.round((75000 * 60) / r.recurring!.technicianMinutes));
    // change scope: calculated changes, locked final does not
    p.programs[0].equipment[0].quantity = 200;
    const r2 = priceProgram(p, p.programs[0]);
    expect(r2.recurring!.finalCents).toBe(75000);
    expect(r2.recurring!.calculatedCents).toBeGreaterThan(r.recurring!.calculatedCents!);
    expect(r2.advisories.filter((a) => /hr|hour/.test(a))).toEqual([]);
  });
  it("rate snapshot: changing defaults does not reprice an existing proposal", () => {
    const p = proposalWith(deviceProgram(40, 30));
    const before = priceProgram(p, p.programs[0]).recurring!.calculatedCents;
    version.assumptions.laborRateCentsPerHour = 25000; // global default changes
    const after = priceProgram(p, p.programs[0]).recurring!.calculatedCents;
    version.assumptions.laborRateCentsPerHour = RATE;
    expect(after).toBe(before);
  });
  it("customer and proposal rate overrides", () => {
    const p = proposalWith(deviceProgram(60, 0));
    p.customer.laborRateOverrideCents = 17000;
    expect(priceProgram(p, p.programs[0]).rateSource).toBe("customer_override");
    p.laborRateOverrideCents = 24000;
    const r = priceProgram(p, p.programs[0]);
    expect(r.rateSource).toBe("proposal_override");
    expect(r.rateCentsPerHour).toBe(24000);
  });
  it("no annualized contract totals unless explicitly enabled", () => {
    const p = proposalWith(deviceProgram(40, 30));
    expect(priceProgram(p, p.programs[0]).contractTotal).toBeNull();
    p.document.options.showContractTotals = true;
    p.document.options.contractMonths = 12;
    const r = priceProgram(p, p.programs[0]);
    expect(r.contractTotal!.visits).toBe(52);
  });
});

describe("Currency precision", () => {
  it("integer-cent rounding without float drift", () => {
    expect(laborCents(0.1 * 3, RATE)).toBe(90);
    expect(roundCents(34999.9999999)).toBe(35000);
    expect(dollarsToCents("$1,745.00")).toBe(174500);
    expect(dollarsToCents("0.1")).toBe(10);
    expect(dollarsToCents("19.995")).toBe(2000);
    expect(formatMoney(86800)).toBe("$868.00");
    expect(formatMoney(-1234)).toBe("-$12.34");
    expect(applyPct(10000, 7.5)).toBe(750);
    let total = 0;
    for (let i = 0; i < 1000; i++) total += laborCents(1 / 3, RATE);
    expect(Number.isInteger(total)).toBe(true);
  });
});

describe("Frequency & billing", () => {
  it("weekly vs every-two-weeks vs twice-monthly are distinct", () => {
    expect(visitsPerYear({ kind: "weekly" })).toBe(52);
    expect(visitsPerYear({ kind: "biweekly" })).toBe(26);
    expect(visitsPerYear({ kind: "twice_monthly" })).toBe(24);
    expect(visitsPerYear({ kind: "five_day_weekly" })).toBe(260);
  });
  it("weekly service produces five visits in some months", () => {
    const by = visitsByMonth({ kind: "weekly" }, "2026-10-01", 12);
    expect(Object.values(by).some((n) => n === 5)).toBe(true);
    expect(Object.values(by).every((n) => n === 4 || n === 5)).toBe(true);
    expect(weekdayCount(2026, 10, 4)).toBe(5); // Thursdays in Oct 2026
  });
  it("twice monthly always produces exactly two visits per full month", () => {
    const by = visitsByMonth({ kind: "twice_monthly" }, "2026-01-05", 12);
    expect(Object.values(by).every((n) => n === 2)).toBe(true);
  });
  it("seasonal schedule only visits in active months", () => {
    const d = generateVisitDates({ kind: "seasonal", seasonalMonths: [4, 5, 6, 7, 8, 9, 10], seasonalBase: "monthly" }, "2027-01-15", 12);
    expect(d.length).toBe(7);
    expect(d.every((x) => { const m = Number(x.slice(5, 7)); return m >= 4 && m <= 10; })).toBe(true);
  });
  it("per-visit billing is not converted into a fixed monthly price", () => {
    const b = presentBilling(15000, { kind: "weekly" }, { method: "per_visit", fixedMonthlyApproved: false, terms: "" });
    expect(b.fixedMonthlyCents).toBeNull();
  });
  it("fixed monthly only when approved; uses actual visits/yr", () => {
    const pending = presentBilling(15000, { kind: "weekly" }, { method: "fixed_monthly", fixedMonthlyApproved: false, terms: "" });
    expect(pending.fixedMonthlyCents).toBeNull();
    const ok = presentBilling(15000, { kind: "weekly" }, { method: "fixed_monthly", fixedMonthlyApproved: true, terms: "" });
    expect(ok.fixedMonthlyCents).toBe(65000);
    const tm = presentBilling(15000, { kind: "twice_monthly" }, { method: "fixed_monthly", fixedMonthlyApproved: true, terms: "" });
    expect(tm.fixedMonthlyCents).toBe(30000);
  });
});

describe("Multifamily rotation", () => {
  it("plans visits from unit count and cycle", () => {
    expect(planRotation(312, 12, { kind: "weekly" })).toMatchObject({ rotationPerMonth: 26, aptsPerVisit: 7 });
    expect(planRotation(264, 12, { kind: "twice_monthly" })).toMatchObject({ rotationPerMonth: 22, aptsPerVisit: 11 });
    expect(planRotation(180, 3, { kind: "weekly" })).toMatchObject({ rotationPerMonth: 60, aptsPerVisit: 15 });
    expect(rotationRate(17, 1500)).toBe(25500);
    expect(rotationRate(8, 1500, 2500)).toBe(14500);
  });
});

describe("Customer price map", () => {
  it("captures final prices for approval snapshots", () => {
    const p = proposalWith(deviceProgram(40, 30));
    p.programs[0].pricing.recurringOverride = { cents: 15000, locked: true, lockedAt: null, note: "" };
    const m = customerPriceMap(p);
    expect(m[`${p.programs[0].id}:recurring`]).toBe(15000);
  });
});

import { collectRows, groupStats } from "@/lib/engine/calibration";
describe("Calibration", () => {
  it("suggests the median ratio after 3 observations and never touches confirmed device minutes", () => {
    const p = proposalWith(deviceProgram(40, 30));
    p.property.squareFeet = 50000;
    const est = estimateProgram(p.property, p.programs[0], p.assumptions).recurring.technicianMinutes;
    for (const m of [1.2, 1.1, 1.3]) p.programs[0].actuals.push({ id: String(m), date: "2026-10-01", phase: "recurring", actualTechnicianMinutes: est * m, technicians: 1, estimatedTechnicianMinutes: est, notes: "" });
    const g = groupStats(collectRows([p]), (r) => r.model)[0];
    expect(g.n).toBe(3);
    expect(g.medianRatio).toBeCloseTo(1.2, 5);
    p.assumptions.calibration[p.property.model] = { factor: g.medianRatio, approvedAt: "x", basis: "test" };
    const after = estimateProgram(p.property, p.programs[0], p.assumptions);
    expect(after.deviceServicing.minutes).toBe(100);
    expect(after.recurring.technicianMinutes).toBeGreaterThan(est);
  });
});
