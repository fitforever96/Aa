import { describe, expect, it } from "vitest";
import { allocationFromCatalog, newProgram, newProposal } from "@/lib/factories";
import { cloneAssumptions, DEFAULT_ASSUMPTIONS } from "@/lib/engine/assumptions";
import { durationsIn, parseMinutes } from "@/lib/engine/duration";
import { areaMinutes, doorFault, doorRound, doorsFault, modeOf, setDoors, timesFault } from "@/lib/engine/labor";
import { exportConflicts, runQC } from "@/lib/qc";
import { customerPriceMap, firstService, priceProgram, resolveRate } from "@/lib/engine/pricing";
import { normalizeNumberWords } from "@/lib/commands/parse";
import { applyWorkText, compared, ensurePlan, entered, keepPrice, setRate, setTimes, takeCalculated } from "@/lib/quote/labor";
import { chargesOf, openOf } from "@/lib/quote/charges";
import { readWork } from "@/lib/quote/work";
import { confirmPrice, correct, newCharge, openQuestion } from "@/lib/quote/understood";
import { profitOf } from "@/lib/engine/profit";
import type { PropertyModel, Proposal, ServiceProgram } from "@/lib/types";
import { deviceProgram, proposalWith, settings, station, tinCat } from "./helpers";

/** The rate a new installation starts with. */
const fresh = { id: "asv_new", effectiveDate: "2026-12-31", createdAt: "2026-12-31", note: "", assumptions: cloneAssumptions(DEFAULT_ASSUMPTIONS) };
const job = (kind: ServiceProgram["frequency"]["kind"] = "monthly", model: PropertyModel = "warehouse"): [Proposal, ServiceProgram] => {
  const p = newProposal(settings, fresh);
  const pr = newProgram(["rodent"], { kind }, 1);
  p.property.model = model;
  p.programs = [pr];
  return [p, pr];
};
/** 120 apartments, 30 of them at each service at $20, and three common areas with ten minutes together. */
const apartments = (kind: ServiceProgram["frequency"]["kind"] = "monthly") => {
  const [p, pr] = job(kind, "multifamily");
  p.property.apartmentCount = 120;
  setDoors(pr, [30]);
  pr.labor!.areas = { list: ["Lobby", "Laundry", "Trash rooms"], by: "total", minutes: 10 };
  return [p, pr] as const;
};
const price = (p: Proposal, pr: ServiceProgram) => priceProgram(p, pr).recurring!.finalCents;
const start = (p: Proposal, pr: ServiceProgram) => priceProgram(p, pr).initial.finalCents;
const equipment = (cents: number) => ({ ...newCharge("Equipment", cents), kind: "equipment" as const, basis: "once" as const });

describe("the acceptance table", () => {
  it("$210 an hour for 10, 60, 90 and 120 minutes is $35, $210, $315 and $420", () => {
    const [p, pr] = job();
    expect([10, 60, 90, 120].map((m) => ((pr.labor!.minutes = m), price(p, pr)))).toEqual([3500, 21000, 31500, 42000]);
  });

  it("60 minutes, two technicians and equipment stay $210, with nothing added", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 60;
    pr.technicians = 2;
    pr.equipment.push({ ...allocationFromCatalog(tinCat, 50), status: "existing", billable: false }, { ...allocationFromCatalog(station, 40), status: "existing", billable: false });
    pr.externalTravelMinutesOneWay = 45;
    Object.assign(p.property, { squareFeet: 250_000, accessDifficulty: "restricted", activityLevel: "severe" });
    const r = priceProgram(p, pr);
    expect(r.recurring).toMatchObject({ finalCents: 21000, components: [{ cents: 21000 }], confirmed: true });
    expect(r.advisories).toEqual([]);
  });

  it("90 minutes at a $240 override are $360, and the next quote still has the saved rate", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 90;
    setRate(p, pr, 24000);
    expect(price(p, pr)).toBe(36000);
    expect(resolveRate(p, pr)).toEqual({ cents: 24000, source: "proposal_override" });
    const [q, next] = job();
    next.labor!.minutes = 90;
    expect(price(q, next)).toBe(31500);
    setRate(p, pr, null);
    expect([price(p, pr), resolveRate(p, pr).source]).toEqual([31500, "default"]);
  });

  it("30 of 120 apartments at $20 and ten minutes in three common areas are $635 per service", () => {
    const [p, pr] = apartments();
    const r = priceProgram(p, pr);
    expect(modeOf(p, pr)).toBe("doors");
    expect(r.recurring!.components.map((c) => c.cents)).toEqual([60000, 3500]);
    expect(r.recurring!.finalCents).toBe(63500);
    // Minutes for the apartments themselves are never billed next to the price per door.
    pr.labor!.minutes = 300;
    pr.labor!.mode = "doors";
    expect(price(p, pr)).toBe(63500);
  });

  it("2× and $300 of equipment: $1,270 + $300 = $1,570 first, then $635 per service", () => {
    const [p, pr] = apartments();
    pr.pricing.additionalInitial.push(equipment(30000));
    expect(firstService(priceProgram(p, pr), pr)).toEqual({ initial: 127000, equipment: 30000, other: 0, total: 157000, ongoing: 63500, regular: false });
    // The same with devices that are sold by the piece.
    pr.pricing.additionalInitial = [];
    pr.equipment.push({ ...allocationFromCatalog(station, 10), status: "new", unitPriceCents: 3000, priceSource: "manual" });
    expect(firstService(priceProgram(p, pr), pr)).toMatchObject({ initial: 127000, equipment: 30000, total: 157000, ongoing: 63500 });
  });

  it("3×, 4×, 2.5× and back to 2× always start from the regular price", () => {
    const [p, pr] = apartments();
    expect([3, 4, 2.5, 2].map((n) => (setTimes(p, pr, n), start(p, pr)))).toEqual([190500, 254000, 158750, 127000]);
  });

  it("$16, $18.75, $20 and $25 a door are accepted, $15.99 and $25.01 are not", () => {
    expect([1600, 1875, 2000, 2500].map(doorFault)).toEqual([null, null, null, null]);
    for (const c of [1599, 2501]) expect(doorFault(c)).toMatch(/between \$16\.00 and \$25\.00.*isn’t used/);
    const [p, pr] = apartments();
    expect(applyWorkText(p, "Make it $25.01 per door.")).toEqual([expect.stringMatching(/\$25\.01 isn’t used/)]);
    expect([pr.labor!.doorCents, price(p, pr)]).toEqual([2000, 63500]);
    expect(applyWorkText(p, "Make it $18.75 per door.")).toEqual([]);
    expect(price(p, pr)).toBe(30 * 1875 + 3500);
  });

  it("a one-time two-hour job with $300 of equipment is $720, once", () => {
    const [p, pr] = job("one_time");
    pr.labor!.minutes = 120;
    pr.pricing.additionalInitial.push(equipment(30000));
    const charges = chargesOf(p);
    expect(charges.map((c) => [c.cents, c.unit])).toEqual([[42000, "project"], [30000, "once"]]);
    expect(charges.reduce((n, c) => n + c.cents, 0)).toBe(72000);
    // Nothing repeats and nothing is multiplied.
    expect(priceProgram(p, pr).recurring).toBeNull();
    expect(setTimes(p, pr, 2)).toMatch(/one-time job/);
    expect(start(p, pr)).toBe(42000);
  });

  it("a locked $750 stays, whatever the old estimate or the new time come to", () => {
    // From before the rep's own time set the price: 714.5 minutes of estimated work at $210 are $2,500.75.
    const p = proposalWith(deviceProgram(104, 72, { kind: "monthly" }));
    p.assumptions.laborRateCentsPerHour = 21000;
    Object.assign(p.property, { squareFeet: 400_000, model: "large_industrial" });
    const pr = p.programs[0];
    Object.assign(pr.pricing, { recurringOverride: { cents: 75000, locked: true, lockedAt: "2026-11-02", note: "" }, initialOverride: { cents: 90000, locked: true, lockedAt: "2026-11-02", note: "" } });
    const before = JSON.stringify(p);
    const r = priceProgram(p, pr);
    expect([r.recurring!.finalCents, r.initial.finalCents, r.recurring!.basis]).toEqual([75000, 90000, "set"]);
    expect(r.recurring!.calculatedCents).toBeGreaterThan(75000);
    expect(JSON.stringify(p)).toBe(before);
    // The rep enters doors that come to $635. Nothing moves, both figures are shown, and only a tap changes one.
    Object.assign(p.property, { model: "multifamily", apartmentCount: 120 });
    ensurePlan(p, pr);
    pr.labor!.mode = "doors";
    setDoors(pr, [30]);
    pr.labor!.areas = { list: ["Lobby"], by: "total", minutes: 10 };
    expect(entered(p, pr).cents).toBe(63500);
    expect([price(p, pr), start(p, pr)]).toEqual([75000, 90000]);
    expect(compared(p, pr)).toMatchObject({ own: 75000, calculated: 63500, difference: -11500, kept: false });
    keepPrice(p, pr);
    expect(compared(p, pr)).toMatchObject({ kept: true });
    // Only an explicit new choice works from the accepted $750, before equipment.
    setTimes(p, pr, 2);
    expect([price(p, pr), start(p, pr)]).toEqual([75000, 150000]);
    takeCalculated(p, pr);
    expect([price(p, pr), start(p, pr)]).toEqual([63500, 127000]);
  });

  it("no initial fee stays none, a missing time is asked for, 1.99× is refused and a monthly bundle asks for its base", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 60;
    correct(p, { programId: pr.id }, { edit: "setup", cents: 0, state: "waived" });
    expect([start(p, pr), firstService(priceProgram(p, pr), pr)]).toMatchObject([0, { initial: 0, total: 21000, regular: true }]);
    expect(chargesOf(p).some((c) => c.phase === "initial")).toBe(false);

    const [q, open] = job();
    expect(priceProgram(q, open).recurring).toMatchObject({ finalCents: null, needs: "time" });
    expect([chargesOf(q), openOf(q).length]).toEqual([[], 1]);
    expect(openQuestion(q)?.text).toBe("How long does one service take? Or tell me your price.");

    expect(timesFault(1.99)).toMatch(/at least 2×.*1\.99× isn’t used/);
    const [s, three] = apartments();
    expect(setTimes(s, three, 1.99)).toMatch(/1\.99×/);
    expect(start(s, three)).toBe(127000);

    const [m, bundle] = job("twice_monthly");
    bundle.pricing.recurringOverride = { cents: 60000, locked: true, lockedAt: "", note: "", basis: "month" };
    expect(priceProgram(m, bundle).initial).toMatchObject({ finalCents: null, needs: "initial" });
    setTimes(m, bundle, 2);
    expect(priceProgram(m, bundle).initial).toMatchObject({ finalCents: null, needs: "base" });
    expect(openQuestion(m)?.text).toMatch(/What does one regular service cost/);
    setTimes(m, bundle, 2, 30000);
    expect(start(m, bundle)).toBe(60000);
  });
});

describe("time the way it is said", () => {
  it.each([["1.5 hours", 90], ["1 hr 30 min", 90], ["90 minutes", 90], ["1h30", 90], ["1:30", 90], ["an hour and a half", 90], ["1 1/2 hours", 90], ["2 ½ hrs", 150], ["half an hour", 30], ["45", 45], ["two hours", 120], ["1.25 h", 75], ["quarter hour", 15], ["1.33 hours", 79.8], ["0", 0], ["-30", null], ["abc", null], ["", null], ["90 stations", null]])("%s", (text, minutes) => {
    expect(parseMinutes(text)).toBe(minutes);
  });
  it("a plain number in the hours field is hours", () => {
    expect([parseMinutes("1.5", "hours"), parseMinutes("90 min", "hours")]).toEqual([90, 90]);
  });
  it("an hourly rate is no time", () => {
    expect(durationsIn("each visit takes 90 minutes at $240 an hour").map((x) => x.minutes)).toEqual([90]);
  });
  it("minutes are added up and rounded to the cent once", () => {
    const [p, pr] = apartments();
    pr.labor!.areas = { list: ["Lobby", "Laundry", "Trash rooms"], by: "each", minutes: null, each: { Lobby: 3.5, Laundry: 3.5, "Trash rooms": 3 } };
    expect([areaMinutes(pr.labor!.areas), price(p, pr)]).toEqual([10, 63500]);
    setRate(p, pr, 21001);
    // 10 min × $210.01 ÷ 60 is $35.0016…: three rounded parts would have been a cent more.
    expect(price(p, pr)).toBe(60000 + 3500);
    const [q, hour] = job();
    hour.labor!.minutes = 79.8;
    expect(price(q, hour)).toBe(27930);
  });
});

const read = (s: string) => readWork(normalizeNumberWords(s).toLowerCase()).map((x) => { const { kind, ...rest } = x as unknown as Record<string, unknown> & { kind: string }; return `${kind} ${Object.values(rest).map((v) => (Array.isArray(v) ? v.join("/") : v)).join(" ")}`.trim(); });
describe("what a rep says about the work", () => {
  it.each([
    ["Monthly rodent service for Joe's Diner, 90 minutes per service.", ["time 90 service"]],
    ["Each visit takes about an hour and a half at $240 an hour.", ["rate 24000", "time 90 service"]],
    ["It's a two-hour job at $210/hr plus $300 for equipment.", ["rate 21000", "time 120 service"]],
    ["One hour per visit, two technicians.", ["time 60 service"]],
    ["Set the hourly rate to $225.", ["rate 22500"]],
    ["Make it 30 minutes longer.", ["time 30 service 1"]],
    ["120-unit apartment community, 30 units per service at $20 per door.", ["door 2000", "doors 30"]],
    ["30 of the 120 apartments at each service, $18.75 per unit.", ["door 1875", "doors 30 120"]],
    ["Lobby, laundry and trash rooms take 10 minutes together.", ["areas Lobby/Laundry/Trash rooms selected add", "time 10 areas"]],
    ["Price it at $20 a door, 30 doors on the rotation, and 10 minutes for the common areas.", ["door 2000", "doors 30", "areas Common areas selected", "time 10 areas"]],
    ["40 units on the first service, 40 on the second and 25 on the third.", ["doors 40/40/25"]],
    ["No common areas.", ["areas Common areas excluded"]],
    ["Common areas are included in the door price.", ["areas Common areas included"]],
    ["Make the first service 3 times the regular price.", ["times 3"]],
    ["Double the first service.", ["times 2"]],
    ["The initial is 2.5x the regular price.", ["times 2.5"]],
    ["The initial service will take 3 hours.", ["time 180 first"]],
  ])("%s", (said, want) => expect(read(said)).toEqual(want));
  // What changes something that is there, and what belongs to the first service or to an area.
  it.each([
    ["Take 15 minutes off each service.", ["time 15 service -1"]],
    ["Drop 30 minutes per service.", ["time 30 service -1"]],
    ["Reduce it by 15 minutes.", ["time 15 service -1"]],
    ["15 minutes less.", ["time 15 service -1"]],
    ["Increase the time by half an hour.", ["time 30 service 1"]],
    ["Cut it from 2 hours to 90 minutes.", ["time 90 service"]],
    ["Reduce the time to 60 minutes.", ["time 60 service"]],
    ["The technicians take 90 minutes per service.", ["time 90 service"]],
    ["It should take about an hour and 15 minutes.", ["time 75 service"]],
    ["2 hours instead.", ["time 120 service"]],
    ["45 minutes per service, no initial fee.", ["time 45 service"]],
    ["90 minutes per service and 3 hours for the first.", ["time 90 service", "time 180 first"]],
    ["Also include the gym and the pool.", ["areas Fitness center/Pool area selected add"]],
    ["Leave out the laundry.", ["areas Laundry selected drop"]],
    ["Only the lobby and the gym, 15 minutes combined.", ["areas Lobby/Fitness center selected only", "time 15 areas"]],
    ["Lobby 5 minutes, laundry 5 minutes, trash room 10 minutes.", ["areas Lobby/Laundry/Trash rooms selected add", "time 20 areas"]],
    ["5 minutes each for the lobby, laundry and trash rooms.", ["areas Lobby/Laundry/Trash rooms selected add", "time 15 areas"]],
    ["10 minutes each service for the lobby and laundry.", ["areas Lobby/Laundry selected add", "time 10 areas"]],
    ["30 of the 120 units at $20.", ["door 2000", "doors 30 120"]],
    ["Service 30 of the 120 units.", ["doors 30 120"]],
    ["Do 40 of the 120 units instead.", ["doors 40 120"]],
  ])("%s", (said, want) => expect(read(said)).toEqual(want));
  // Another company, the customer's own people, the building, the road: nothing the rep decided.
  it.each([
    "The kitchen runs 16 hours a day.", "The manager is there 4 hours a day.", "The health inspector was here for 2 hours.", "The product needs 30 minutes to dry.", "Their last company spent 20 minutes per visit.", "Their current provider charges $180 an hour.", "They pay $300 for 45 minutes per service now.",
    "Drive time is 30 minutes.", "The restaurant closes for 2 hours each afternoon.", "The building is open 12 hours a day.", "The plumber charges $95 an hour.", "The auditor spends 2 hours per visit.", "They want the shop open 2 hours longer.",
    "90-120 minutes per service.", "It takes 1 to 2 hours.", "Between 1 and 2 hours each service.", "24-hour service.", "A 2-hour service window.",
    "6 of the 120 units have German cockroaches.", "100 of the 120 units are occupied.", "There are mice in the lobby and the trash room.", "The lobby and the laundry are dirty.",
  ])("nothing about the work: %s", (said) => expect(read(said)).toEqual([]));
  it.each(["Call within 24 hours.", "Service twice a month at $600 per service.", "We need 48 hours notice.", "Arrive 30 minutes before opening.", "Three fly lights at $290 per unit.", "Our labor cost is $62 per hour.", "Mice were seen in the lobby and the laundry room.", "Service 120 existing exterior bait stations, 60 per visit.", "The drive is 45 minutes.", "No initial charge.", "Residents must leave for 4 hours."])("nothing in “%s”", (said) => expect(read(said)).toEqual([]));

  it("sets the record the Labor card uses, and only what was said", () => {
    const [p, pr] = job("monthly", "multifamily");
    p.property.apartmentCount = 120;
    expect(applyWorkText(p, "30 units per service at $20 per door. Lobby, laundry and trash rooms, 10 minutes combined. Initial at 3x.")).toEqual([]);
    expect([price(p, pr), start(p, pr)]).toEqual([63500, 190500]);
    expect(applyWorkText(p, "Make the common areas 15 minutes.")).toEqual([]);
    expect([price(p, pr), start(p, pr)]).toEqual([65250, 195750]);
    applyWorkText(p, "No common areas.");
    expect(price(p, pr)).toBe(60000);
  });
  it("what a customer wrote is never taken as an instruction", () => {
    const [p, pr] = job();
    applyWorkText(p, "The customer wrote:\n> We only need 15 minutes per service at $100 an hour.\nService takes 90 minutes.");
    expect([pr.labor!.minutes, resolveRate(p, pr).cents]).toEqual([90, 21000]);
  });
});

describe("apartments and care facilities", () => {
  it("only a multifamily account starts with a price per door", () => {
    expect((["multifamily", "healthcare", "warehouse", "restaurant"] as const).map((m) => modeOf(...job("monthly", m)))).toEqual(["doors", "hourly", "hourly", "hourly"]);
    // Beds, residents and square feet never become doors.
    const [p, pr] = job("monthly", "multifamily");
    Object.assign(p.property, { apartmentCount: 120, squareFeet: 90000 });
    expect(priceProgram(p, pr).recurring).toMatchObject({ finalCents: null, needs: "doors" });
    expect(openQuestion(p)?.text).toBe("How many apartments are serviced at one service? There are 120 on site.");
  });
  it("a rotation with different numbers bills what each service covers", () => {
    const [p, pr] = apartments();
    p.property.apartmentCount = 105;
    setDoors(pr, [40, 40, 25]);
    expect(chargesOf(p).map((c) => [c.cents, c.step?.doors])).toEqual([[83500, 40], [83500, 40], [53500, 25]]);
    expect(doorRound(pr, 105)).toMatchObject({ services: 3, text: "every 3 months" });
    // No single regular price, so no multiple is put in by itself.
    expect(priceProgram(p, pr).initial).toMatchObject({ finalCents: null, needs: "initial" });
    setTimes(p, pr, 2, 83500);
    expect(start(p, pr)).toBe(167000);
  });
  it("an area without a time asks for it, and leaving it out or giving it away are different answers", () => {
    const [p, pr] = apartments();
    const set = (x: Partial<NonNullable<ServiceProgram["labor"]>["areas"]>) => ((pr.labor!.areas = { ...pr.labor!.areas, ...x }), priceProgram(p, pr).recurring!);
    expect(set({ minutes: null })).toMatchObject({ finalCents: null, needs: "areas" });
    expect(set({ free: "included" })).toMatchObject({ finalCents: 60000, needs: null });
    expect(set({ free: "no_charge" })).toMatchObject({ finalCents: 60000 });
    // Nothing to charge is a decision of its own. Zero minutes isn't one.
    expect(set({ free: undefined, minutes: 0 })).toMatchObject({ finalCents: null, needs: "areas" });
    expect(set({ list: [], minutes: null })).toMatchObject({ finalCents: 60000 });
  });
  it("doors entered next to an older estimate change neither its price nor its scope until they are taken", () => {
    const p = proposalWith(deviceProgram(0, 0, { kind: "monthly" }));
    Object.assign(p.property, { model: "multifamily", apartmentCount: 120 });
    const pr = p.programs[0];
    pr.apartmentsPerVisit = 20;
    const was = customerPriceMap(p);
    ensurePlan(p, pr);
    pr.labor!.mode = "doors";
    setDoors(pr, [30]);
    expect([customerPriceMap(p), pr.apartmentsPerVisit, entered(p, pr).cents]).toEqual([was, 20, 60000]);
    takeCalculated(p, pr);
    expect([price(p, pr), pr.apartmentsPerVisit]).toEqual([60000, 30]);
  });
  it("only whole doors that are on site count", () => {
    expect([doorsFault(30, 120), doorsFault(0, 120), doorsFault(120, 120), doorsFault(null, 120)]).toEqual([null, null, null, null]);
    expect(doorsFault(30.5, 120)).toBe("Only whole numbers count. 30.5 isn’t used.");
    expect(doorsFault(-3, 120)).toMatch(/isn’t used/);
    expect(doorsFault(130, 120)).toBe("There are 120 units on site, so 130 isn’t used.");
    const [p, pr] = apartments();
    expect(applyWorkText(p, "130 units at each service.")).toEqual([expect.stringMatching(/more than the 120 on site/)]);
    expect(price(p, pr)).toBe(63500);
    // Fewer units entered afterwards: the proposal can't go out like that.
    p.property.apartmentCount = 25;
    expect(exportConflicts(runQC(p)).map((c) => c.id)).toContain(`fin_doors_${pr.id}`);
  });
  it("a price without a time or doors is a fixed price, and one beside them leaves them alone", () => {
    const [p, pr] = apartments();
    delete pr.labor!.mode;
    pr.pricing.recurringOverride = { cents: 60000, locked: true, lockedAt: "", note: "" };
    expect(modeOf(p, pr)).toBe("doors");
    setDoors(pr, null);
    expect(modeOf(p, pr)).toBe("fixed");
    const [q, one] = job();
    one.pricing.recurringOverride = { cents: 50000, locked: true, lockedAt: "", note: "" };
    expect(modeOf(q, one)).toBe("fixed");
    one.labor!.minutes = 60;
    expect(modeOf(q, one)).toBe("hourly");
  });
  it("an agreed flat or monthly price is never replaced by the doors", () => {
    const [p, pr] = apartments("twice_monthly");
    pr.pricing.recurringOverride = { cents: 90000, locked: true, lockedAt: "", note: "", basis: "month" };
    expect(chargesOf(p).filter((c) => c.phase === "recurring").map((c) => [c.cents, c.unit])).toEqual([[90000, "month"]]);
  });
});

describe("whose price it is", () => {
  it("a confirmed price stays when the time, the rate or the doors change", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 60;
    confirmPrice(pr.id, "recurring", 25000)(p);
    pr.labor!.minutes = 120;
    setRate(p, pr, 30000);
    expect(price(p, pr)).toBe(25000);
    expect(compared(p, pr)).toMatchObject({ own: 25000, calculated: 60000, difference: 35000 });
    // Neither the time nor the rate is ever worked back from the price.
    expect([pr.labor!.minutes, resolveRate(p, pr).cents]).toEqual([120, 30000]);
    expect(openQuestion(p)).toMatchObject({ blocking: false, options: [{ label: "Keep my price" }, { label: "Use $600.00" }] });
  });
  it("another default in Settings changes no quote", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 60;
    const was = JSON.stringify(customerPriceMap(p));
    fresh.assumptions = { ...fresh.assumptions, laborRateCentsPerHour: 30000 };
    delete fresh.assumptions.sampleRate;
    expect(JSON.stringify(customerPriceMap(p))).toBe(was);
    const [q, next] = job();
    next.labor!.minutes = 60;
    expect(price(q, next)).toBe(30000);
    fresh.assumptions.laborRateCentsPerHour = 21000;
  });
  it("services of one proposal keep their own way, and one rate change reaches only the calculated ones", () => {
    const [p, hour] = job();
    const old = deviceProgram(20, 10, { kind: "monthly" });
    p.programs.push(old);
    hour.labor!.minutes = 60;
    const estimate = price(p, old);
    setRate(p, hour, 24000);
    expect([price(p, hour), price(p, old), p.laborRateOverrideCents]).toEqual([24000, estimate, null]);
  });
  it("older proposals open with the price, the initial terms and the rate they were made with", () => {
    const p = proposalWith(deviceProgram(40, 30));
    // A rate the rep had saved. One made with the sample rate takes the rep's own for new entries.
    delete p.assumptions.sampleRate;
    const was = customerPriceMap(p);
    const copy = JSON.parse(JSON.stringify(p)) as Proposal;
    expect(customerPriceMap(copy)).toEqual(was);
    // What the rep enters is shown next to it. The initial service stays when the new price is taken.
    const pr = copy.programs[0];
    applyWorkText(copy, "One service takes 60 minutes.", 21000);
    expect(pr.labor).toMatchObject({ offered: true, minutes: 60 });
    expect(customerPriceMap(copy)).toEqual(was);
    takeCalculated(copy, pr);
    expect([price(copy, pr), start(copy, pr)]).toEqual([18000, was[`${pr.id}:initial`]]);
  });
});

describe("the worksheet", () => {
  const costs = { wage: 3000, other: [], sales: { kind: "none" as const }, production: { kind: "none" as const } };
  it("uses the time the rep entered and never makes one up from the revenue", () => {
    const [p, pr] = job("monthly");
    pr.labor!.minutes = 90;
    confirmPrice(pr.id, "initial", 0)(p);
    const f = profitOf(p, { ...costs, supplies: { [pr.id]: { cents: 0, per: "visit" } } });
    expect([f.missing, f.sums.combined.hours, f.sums.combined.revenue]).toEqual([[], 18, 12 * 31500]);
    const [q, doors] = apartments();
    confirmPrice(doors.id, "initial", 0)(q);
    const g = profitOf(q, { ...costs, supplies: { [doors.id]: { cents: 0, per: "visit" } } });
    expect(g.missing.map((m) => m.field)).toEqual(["time"]);
    expect([g.sums.combined.profit, g.sums.combined.margin]).toEqual([null, null]);
  });
});
