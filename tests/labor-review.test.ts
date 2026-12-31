import { describe, expect, it } from "vitest";
import { newProgram, newProposal } from "@/lib/factories";
import { applyFacts } from "@/lib/composer/facts";
import { compareQuotes } from "@/lib/composer/changes";
import { localNew, localRevision } from "@/lib/composer/local";
import { cloneAssumptions, DEFAULT_ASSUMPTIONS } from "@/lib/engine/assumptions";
import { defaultSettings, SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { customerPriceMap, priceProgram, priceProposal } from "@/lib/engine/pricing";
import { captionOf, chargesOf } from "@/lib/quote/charges";
import { totalsFor } from "@/lib/quote/totals";
import { confirmPrice, openQuestion } from "@/lib/quote/understood";
import { coverDoors, setDoors } from "@/lib/engine/labor";
import { ensurePlan, setStep, setTimes, takeCalculated } from "@/lib/quote/labor";
import { exportConflicts, runQC } from "@/lib/qc";
import { matchReport } from "@/lib/quote/match";
import { applyMoves } from "@/lib/negotiation/moves";
import { compare } from "@/lib/negotiation/options";
import { readHere } from "@/lib/negotiation/read";
import { draftReply, fillPrice, replyIssues } from "@/lib/negotiation/reply";
import { profitOf } from "@/lib/engine/profit";
import { buildPdfModel } from "@/lib/pdf/model";
import { applyTemplate, STARTER_TEMPLATES } from "@/lib/templates";
import type { Proposal, ServiceProgram } from "@/lib/types";
import { detail, facts, nothing, price, program } from "./claude";
import { older } from "./helpers";

/** Found in a review before the release: each of these states what the addendum asks for. */
const version = { id: "asv_new", effectiveDate: "2026-12-31", createdAt: "2026-12-31", note: "", assumptions: cloneAssumptions(DEFAULT_ASSUMPTIONS) };
const settings = defaultSettings(version.id);
const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES } as never;
const job = (kind = "monthly", model = "warehouse"): [Proposal, ServiceProgram] => {
  const p = newProposal(settings, version);
  const pr = newProgram(["rodent"], { kind } as never, 1);
  p.property.model = model as never;
  p.programs = [pr];
  p.property.name = p.customer.name = "Birch";
  return [p, pr];
};
const say = (request: string, f: unknown, base: Proposal | null) => applyFacts(f as never, base && structuredClone(base), deps, { request, earlier: [], files: [], lookup: null, unreadable: false } as never).proposal;
const each = (p: Proposal, i = 0) => (priceProposal(p)[i].recurring?.finalCents ?? null);
const oaks = (): Proposal => {
  const [p, pr] = job("monthly", "multifamily");
  p.property.apartmentCount = 120;
  pr.labor!.mode = "doors";
  setDoors(pr, [30]);
  pr.labor!.areas = { list: ["Lobby", "Laundry", "Trash rooms"], by: "total", minutes: 10 };
  confirmPrice(pr.id, "initial", 0)(p);
  return p;
};
const hourly = (minutes = 90): Proposal => {
  const [p, pr] = job();
  pr.labor!.minutes = minutes;
  confirmPrice(pr.id, "initial", 0)(p);
  return p;
};

describe("1 a confirmed price stays", () => {
  const locked = () => { const p = hourly(); confirmPrice(p.programs[0].id, "recurring", 40000)(p); return p; };
  it("“Use the new price of $500 per service.” gives $500", () => expect(each(say("Use the new price of $500 per service.", nothing("Done.", { prices: [price("per_visit", 500, "Use the new price of $500 per service", { id: "p0_recurring" })] }), locked()))).toBe(50000));
  it("the same without an AI", () => expect(each(localRevision(locked(), "Use the new price of $500 per service.", deps).proposal)).toBe(50000));
  it("“Don't use the calculated price, keep mine.” keeps the locked $400", () => expect(each(say("Don't use the calculated price, keep mine.", nothing("Kept."), locked()))).toBe(40000));
});

describe("2 a sentence about something else moves no price", () => {
  it.each(["Six of the 120 units had roaches at my last inspection. Add that to the introduction.", "100 of the 120 units are occupied."])("30 doors stay 30: “%s”", (s) => expect([oaks().programs[0].apartmentsPerVisit, each(say(s, nothing("Noted."), oaks()))]).toEqual([30, 63500]));
  it("a new proposal: 6 of 120 units have roaches, 30 are serviced", () => {
    const s = "Proposal for The Oaks Apartments in Lansing, Michigan. 6 of the 120 units have German cockroaches. Monthly general pest service, 30 units at each service at $20 per door.";
    expect(each(say(s, facts({ details: [detail("customer", "The Oaks Apartments"), detail("apartments", "120", "120 units")], facility: "multifamily", programs: [program({ name: "Apartment Pest Service", services: ["general_pest"], apartmentsPerVisit: 30, quote: "Monthly general pest service" })], prices: [price("price_per_door", 20, "$20 per door")] }), null))).toBe(60000);
  });
  it.each(["The manager is there 4 hours a day.", "The kitchen runs 16 hours a day.", "Their last company spent 20 minutes per visit.", "The health inspector was here for 2 hours.", "The product needs 30 minutes to dry."])("90 minutes stay $315: “%s”", (s) => expect(each(say(s, nothing("Noted."), hourly()))).toBe(31500));
  it("a competitor's rate is not the rep's", () => expect(priceProgram(...((p) => [p, p.programs[0]] as const)(say("Their current provider charges $180 an hour.", nothing("Noted."), hourly()))).rateCentsPerHour).toBe(21000));
});

describe("3 changes to the time and the areas", () => {
  it("“Take 15 minutes off each service.” is 75 minutes", () => expect(say("Take 15 minutes off each service.", nothing("Shorter.", { prices: [price("minutes_per_service", 75, "Take 15 minutes off each service", { id: "p0_minutes_per_service" })] }), hourly()).programs[0].labor!.minutes).toBe(75));
  it("“Drop 30 minutes per service.” is 60 minutes", () => expect(say("Drop 30 minutes per service.", nothing("Shorter."), hourly()).programs[0].labor!.minutes).toBe(60));
  it("“Also include the gym and the pool.” adds to the areas", () => expect(say("Also include the gym and the pool.", nothing("Added.", { prices: [price("common_areas", 0, "Also include the gym and the pool", { id: "p0_common_areas", label: "Lobby, Laundry, Trash rooms, gym, pool" })] }), oaks()).programs[0].labor!.areas.list).toEqual(expect.arrayContaining(["Lobby", "Laundry", "Trash rooms"])));
  it("“There are mice in the lobby and the trash room.” leaves the areas alone", () => expect(say("There are mice in the lobby and the trash room.", nothing("Noted."), oaks()).programs[0].labor!.areas.list).toEqual(["Lobby", "Laundry", "Trash rooms"]));
  it("5 + 5 + 10 minutes are 20", () => {
    const s = "Lobby 5 minutes, laundry 5 minutes, trash room 10 minutes.";
    expect(say(s, nothing("Set.", { prices: [price("common_area_minutes", 20, s)] }), oaks()).programs[0].labor!.areas.minutes).toBe(20);
  });
});

describe("4 without an AI", () => {
  it("30 doors at $20 are $600 per service", () => expect(each(localNew("Proposal for The Oaks Apartments in Lansing, Michigan, 120 units. Monthly general pest service, 30 units at each service at $20 per door.", [], "auto" as never, deps).proposal)).toBe(60000));
  it("90 minutes at $240 an hour are $360", () => expect(each(localNew("Monthly rodent service for Birch Street Diner in Toledo, Ohio. An hour and a half each service at $240 an hour.", [], "auto" as never, deps).proposal)).toBe(36000));
  it("a time next to “no initial fee” is the time per service", () => expect(localNew("Weekly rodent service for Birch Street Diner in Toledo, Ohio, 45 minutes per service, no initial fee.", [], "auto" as never, deps).proposal.programs[0].labor!.minutes).toBe(45));
  it("equipment is called equipment", () => expect(chargesOf(localNew("One-time job for Birch Street Diner, 2 hours, $300 for equipment.", [], "auto" as never, deps).proposal).map((c) => c.label).join()).not.toMatch(/hour/i));
});

describe("5 rotations with different numbers", () => {
  const three = (mode?: "doors") => { const [p, pr] = job("monthly", "multifamily"); p.property.apartmentCount = 105; if (mode) pr.labor!.mode = mode; setDoors(pr, [40, 40, 25]); confirmPrice(pr.id, "initial", 0)(p); return p; };
  it("a year of 4 × ($800 + $800 + $500) is $8,400", () => expect(totalsFor(three(), ["annual"]).list[0].cents).toBe(840000));
  it("10% off lowers each amount and keeps three of them", () => { const p = three(); applyMoves(p, readHere(p, "Can you do 10% off?").moves, SEED_EQUIPMENT); expect(chargesOf(p).map((c) => c.cents)).toEqual([72000, 72000, 45000]); });
  it("a new amount for one service leaves the others", () => { const p = three(); setStep(p, p.programs[0], 0, 70000, ""); expect(Object.values(customerPriceMap(p))).toEqual([70000, 80000, 50000, 0]); });
  it("the comparison before saving shows it", () => { const p = three("doors"), q = structuredClone(p); setStep(q, q.programs[0], 0, 70000, ""); expect(compareQuotes(p, q)).not.toEqual([]); });
  it("the customer can tell the three amounts apart in the classic layouts", () => { const c = buildPdfModel(three(), []).programs[0].charges; expect(new Set(c.map((x) => `${x.label} ${x.sub}`)).size).toBe(3); });
  it("a care facility has units", () => { const p = three("doors"); p.property.model = "healthcare"; expect(captionOf(chargesOf(p)[0])).not.toMatch(/apartment/); });
});

describe("6 the first service replaces a regular one, in every total", () => {
  it("the year in the document and in Profitability agree", () => {
    const p = hourly(); setTimes(p, p.programs[0], 2);
    const f = profitOf(p, {});
    expect(totalsFor(p, ["annual"]).list[0].cents).toBe(f.revenue.filter((x) => x.phase === "recurring").reduce((n, x) => n + x.cents!, 0));
  });
});

describe("7 nothing is quoted that nobody entered", () => {
  it("the apartment template asks for the doors", () => { const p = newProposal(settings, version); applyTemplate(p, STARTER_TEMPLATES.find((t) => t.key === "multifamily")!, SEED_EQUIPMENT); expect([each(p), openQuestion(p)?.blocking ?? false]).toEqual([null, true]); });
  it("zero minutes can't go out as $0", () => { const p = hourly(0); expect([exportConflicts(runQC(p)).length + matchReport(p).findings.filter((f) => f.severity === "fail").length, chargesOf(p).map((c) => c.cents)]).not.toEqual([0, [0]]); });
});

describe("8 older quotes", () => {
  const old = () => { const [p] = job("monthly", "multifamily"); p.property.apartmentCount = 120; const pr = older(newProgram(["general_pest"], { kind: "monthly" }, 1)); pr.apartmentsPerVisit = 30; pr.pricing.recurringOverride = { cents: 48000, locked: true, lockedAt: "", note: "" }; p.programs = [pr]; return p; };
  it("the number of apartments can still be changed after something was entered on the Labor card", () => { const p = old(); ensurePlan(p, p.programs[0], 21000); setDoors(p.programs[0], [50]); expect(p.programs[0].apartmentsPerVisit).toBe(30); coverDoors(p.programs[0], [60]); expect([p.programs[0].apartmentsPerVisit, p.programs[0].labor!.doors]).toEqual([60, [60]]); });
  it("a rate typed in Pricing counts after the calculated price was taken", () => { const p = old(); ensurePlan(p, p.programs[0], 21000).mode = "hourly"; p.programs[0].labor!.minutes = 60; takeCalculated(p, p.programs[0]); p.laborRateOverrideCents = 30000; expect(each(p)).toBe(30000); });
  it("a service added to a proposal from before starts at the rep's rate, not at the old sample", () => { const p = newProposal(settings, { ...version, assumptions: { ...version.assumptions, laborRateCentsPerHour: 18000 } }); const pr = newProgram(["fly"], { kind: "monthly" }, 1); pr.labor!.minutes = 60; p.programs.push(pr); expect(priceProgram(p, pr).recurring!.finalCents).toBe(21000); });
});

describe("9 an initial service that is charged once doesn't make the job a one-time job", () => {
  const read = (text: string) => {
    const p = localNew(text, [], "auto" as never, deps).proposal;
    return [p.programs[0].frequency.kind, ...chargesOf(p).map((c) => `${c.phase} ${c.cents / 100}`)];
  };
  it.each([
    ["Monthly rodent service at $450 per service with a one-time initial service of $900.", "monthly", ["initial 900", "recurring 450"]],
    ["Monthly rodent service at $450 per service. One time initial service $900.", "monthly", ["initial 900", "recurring 450"]],
    ["Monthly rodent service at $450 per service. Initial one-time service fee of $900.", "monthly", ["initial 900", "recurring 450"]],
    ["Weekly rodent service at $150. The one-time first service is $300.", "weekly", ["initial 300", "recurring 150"]],
    ["Monthly rodent service at $450 per service, no initial fee, and a one-time installation of 12 stations for $600.", "monthly", ["recurring 450", "equipment 600"]],
    ["One-time rodent service for $900.", "one_time", ["initial 900"]],
    ["One-time installation of 12 bait stations for $600, no recurring service.", "one_time", ["equipment 600"]],
  ])("%s", (text, kind, charges) => {
    const [got, ...rest] = read(`Proposal for Birch Street Diner. ${text}`);
    expect(got).toBe(kind);
    for (const c of charges) expect(rest).toContain(c);
    if (kind === "monthly" || kind === "weekly") expect(rest.some((c) => c.startsWith("initial") && !charges.includes(c))).toBe(false);
  });
  it("says a lower price and the initial service that follows it in one clean sentence, and lets it through", () => {
    const p = hourly(120);
    setTimes(p, p.programs[0], 2);
    const ask = "We like it. Could you do $375 per service?";
    const c = compare({ proposal: p, costs: {}, items: [], moves: readHere(p, ask).moves, samePrice: false });
    const each = c.accept.prices.find((x) => x.unit === "visit")!.text;
    for (const t of ["Yes, we can do that for [PRICE]. Everything else in the proposal stays the same.", "Yes, we can do that. Monthly service would be [PRICE], and we keep the same schedule."]) {
      const text = fillPrice(t, c.accept);
      expect(text).toContain(`${each}, with a one-time initial service of $750`);
      expect(replyIssues(text, c.accept, c.keep, ask)).toEqual([]);
    }
    for (const id of ["keep", "accept"] as const) expect(replyIssues(draftReply(c, id), c[id], c.keep, ask), id).toEqual([]);
  });
});

describe("10 a one-time job with equipment beside it", () => {
  const labels = (p: Proposal) => buildPdfModel(p, []).programs[0].charges.map((c) => `${c.label} ${c.value}`);
  it("calls the price of the work a service, because it isn't the total", () => {
    const [p, pr] = job("one_time");
    pr.chargeType = "one_time";
    ensurePlan(p, pr).minutes = 120;
    expect(labels(p)).toEqual(["Project total $420.00"]);
    pr.pricing.additionalInitial.push({ id: "x1", label: "Equipment", amountCents: 30000, approved: true, kind: "equipment" } as never);
    expect(labels(p)).toEqual(["Service $420.00", "Equipment $300.00"]);
  });
});
