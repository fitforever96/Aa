import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewChange } from "@/components/negotiation/ReviewChange";
import { compareQuotes } from "@/lib/composer/changes";
import { localNew } from "@/lib/composer/local";
import { ensureSeeded, saveProposal, setDB, StudioDB } from "@/lib/db";
import { cloneAssumptions, DEFAULT_ASSUMPTIONS } from "@/lib/engine/assumptions";
import { modeOf, setDoors } from "@/lib/engine/labor";
import { priceProgram } from "@/lib/engine/pricing";
import { profitOf, targetPrice, whatIf } from "@/lib/engine/profit";
import { newProgram, newProposal } from "@/lib/factories";
import { applyPath, previewPath } from "@/lib/negotiation/apply";
import { applyMoves, movesFrom, type Move } from "@/lib/negotiation/moves";
import { compare, firstChanges, NO_PLAN } from "@/lib/negotiation/options";
import { readHere } from "@/lib/negotiation/read";
import { kickoffOf } from "@/lib/ops/kickoff";
import { tasksOf } from "@/lib/ops/tasks";
import { buildPdfModel } from "@/lib/pdf/model";
import { chargesOf } from "@/lib/quote/charges";
import { compared, setTimes } from "@/lib/quote/labor";
import { matchReport } from "@/lib/quote/match";
import { totalsFor } from "@/lib/quote/totals";
import { generateDocument } from "@/lib/writer/generate";
import { rotationCheck } from "@/lib/writer/rationale";
import { confirmPrice, newCharge } from "@/lib/quote/understood";
import { SEED_CAPABILITIES, SEED_EQUIPMENT, defaultSettings } from "@/lib/seed";
import type { PropertyModel, Proposal, ServiceProgram } from "@/lib/types";
import { older } from "./helpers";

/** Rotations with different numbers, the first service in every sum, and what a negotiation does to both. Fictional figures. */
const version = { id: "asv_new", effectiveDate: "2026-12-31", createdAt: "2026-12-31", note: "", assumptions: cloneAssumptions(DEFAULT_ASSUMPTIONS) };
const deps = { settings: defaultSettings(version.id), version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES };
const job = (kind: ServiceProgram["frequency"]["kind"] = "monthly", model: PropertyModel = "warehouse"): [Proposal, ServiceProgram] => {
  const p = newProposal(deps.settings, version);
  const pr = newProgram(["general_pest"], { kind }, 1);
  p.property.model = model;
  p.property.name = p.customer.name = "Meridian Works";
  p.programs = [pr];
  p.document.options.showContractTotals = true;
  return [p, pr];
};
/** 105 apartments, 40, 40 and 25 of them in turn: $800, $800 and $500. */
const turns = (kind: ServiceProgram["frequency"]["kind"] = "monthly", model: PropertyModel = "multifamily") => {
  const [p, pr] = job(kind, model);
  p.property.apartmentCount = 105;
  if (model !== "multifamily") pr.labor!.mode = "doors";
  setDoors(pr, [40, 40, 25]);
  return [p, pr] as const;
};
/** 90 minutes: $315 per service, $630 the first time. */
const hourly = (kind: ServiceProgram["frequency"]["kind"] = "monthly") => {
  const [p, pr] = job(kind);
  pr.labor!.minutes = 90;
  setTimes(p, pr, 2);
  return [p, pr] as const;
};
const amounts = (p: Proposal) => chargesOf(p).map((c) => c.cents);
const ask = (p: Proposal, message: string) => readHere(p, message);
beforeAll(async () => {
  const d = new StudioDB(`rotations-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
const after = (p: Proposal, moves: Move[]) => {
  const next = structuredClone(p);
  applyMoves(next, moves, SEED_EQUIPMENT);
  return next;
};
const costs = (p: Proposal) => ({ wage: 3000, other: [], sales: { kind: "none" as const }, production: { kind: "none" as const }, supplies: Object.fromEntries(p.programs.map((x) => [x.id, { cents: 0, per: "visit" as const }])), once: Object.fromEntries(p.programs.map((x) => [x.id, { people: 1, hours: 1, days: 1 }])), visit: Object.fromEntries(p.programs.map((x) => [x.id, { people: 1, fixed: 60, each: {} }])) });
/** What repeats over twelve months, in the document, over the agreement and in the worksheet. */
const year = (p: Proposal) => [totalsFor(p, ["annual"]).list[0]?.cents ?? null, priceProgram(p, p.programs[0]).contractTotal!.cents, profitOf(p, {}).revenue.filter((x) => x.phase === "recurring").reduce((n, x) => n + x.cents!, 0)];

describe("an amount of the rep's own", () => {
  it("never changes the way a service is priced, and is still compared with it", () => {
    const [p, pr] = job("monthly", "multifamily");
    p.property.apartmentCount = 120;
    setDoors(pr, [30]);
    confirmPrice(pr.id, "recurring", 55000)(p);
    expect(modeOf(p, pr)).toBe("doors");
    expect(compared(p, pr)).toMatchObject({ own: 55000, calculated: 60000 });
    setDoors(pr, [40]);
    expect([amounts(p).at(-1), compared(p, pr)]).toMatchObject([55000, { own: 55000, calculated: 80000 }]);
    // Only the rep's own tap does.
    pr.labor!.mode = "fixed";
    expect(modeOf(p, pr)).toBe("fixed");
  });
});

describe("a rotation with different numbers", () => {
  it("keeps three prices through a discount, and one agreed amount leaves the others", async () => {
    const [p, pr] = turns();
    confirmPrice(pr.id, "initial", 0)(p);
    expect(amounts(after(p, ask(p, "Can you do 10% off?").moves))).toEqual([72000, 72000, 45000]);
    expect(amounts(whatIf(p, {}, { discountPct: 10 }).proposal)).toEqual([72000, 72000, 45000]);
    // The same once it is saved.
    const saved = await saveProposal(structuredClone(p));
    expect(amounts((await applyPath(saved, ask(saved, "Can you do 10% off?").moves, saved.updatedAt)).proposal)).toEqual([72000, 72000, 45000]);
    const third: Move = { id: "m", programId: pr.id, words: "", kind: "price", chargeId: `${pr.id}:recurring:2`, cents: 45000 };
    const next = after(p, [third]);
    expect(amounts(next)).toEqual([80000, 80000, 45000]);
    // Before anything is saved the comparison names the service that changed, and only that one.
    expect(compareQuotes(p, next)).toEqual([{ group: "price", label: `${pr.name} · service 3 of 3`, before: "$500.00 per service", after: "$450.00 per service" }]);
  });

  it("“$700 per service” can mean one of them or all, so it asks", () => {
    const [p, pr] = turns();
    confirmPrice(pr.id, "initial", 0)(p);
    const r = ask(p, "Can you do $700 per service?");
    expect([r.moves, r.question?.text]).toEqual([[], "The services of this rotation have different prices. Which one should be $700?"]);
    expect(r.question!.options.map((o) => o.label)).toEqual(["Service 1 of 3, now $800 per service", "Service 2 of 3, now $800 per service", "Service 3 of 3, now $500 per service", "Every service $700"]);
    expect(amounts(after(p, r.question!.options[1].moves))).toEqual([80000, 70000, 50000]);
    expect(amounts(after(p, r.question!.options[3].moves))).toEqual([70000, 70000, 70000]);
  });

  it("names each service in the options of a negotiation and finds a price for one of them", () => {
    const [p, pr] = turns();
    confirmPrice(pr.id, "initial", 0)(p);
    const c = compare({ proposal: p, costs: costs(p), items: [], samePrice: false, moves: ask(p, "Can you do 10% off?").moves, plan: NO_PLAN });
    expect(c.accept.prices.map((x) => `${x.label}: ${x.text}`)).toEqual(["Service 1 of 3: $720 per service", "Service 2 of 3: $720 per service", "Service 3 of 3: $450 per service"]);
    const t = targetPrice(p, costs(p), 95, `${pr.id}:recurring:2`);
    expect(t).toMatchObject({ ok: true });
    if (t.ok) expect(t.profit.revenue.map((x) => x.cents)).toEqual([320000, 320000, 4 * t.cents]);
  });

  it("adds up a year by the real round, also after an initial service", () => {
    const [p, pr] = turns();
    confirmPrice(pr.id, "initial", 0)(p);
    expect(year(p)).toEqual([840000, 840000, 840000]);
    // The initial service is the first of the round, so eleven follow: the second, the third, the first …
    confirmPrice(pr.id, "initial", 160000)(p);
    expect(year(p)).toEqual([3 * 80000 + 4 * 80000 + 4 * 50000, 760000, 760000]);
    expect(totalsFor(p, ["annual"]).list[0]).toMatchObject({ label: "Annual service total after the initial service" });
    // The classic layouts print the total over the agreement, and say the same.
    expect(buildPdfModel(p, []).programs[0].contractTotal).toBe("$7,600.00 over 12 months, after the initial service");
  });

  it("has a monthly total only when whole rounds fit into a month", () => {
    expect(totalsFor(turns()[0], ["monthly"])).toEqual({ list: [], missing: [{ kind: "monthly", why: "The services of this rotation have different prices, so the month's total changes." }] });
    const [p, pr] = turns("twice_monthly");
    p.property.apartmentCount = 65;
    setDoors(pr, [40, 25]);
    confirmPrice(pr.id, "initial", 0)(p);
    expect(totalsFor(p, ["monthly"]).list).toMatchObject([{ cents: 130000, label: "Monthly total", caption: "Every month" }]);
    expect(year(p)).toEqual([12 * 130000, 12 * 130000, 12 * 130000]);
  });

  it("is told apart in the classic layouts, and a care facility has units", () => {
    const lines = (p: Proposal) => buildPdfModel(p, []).programs[0].charges.map((c) => `${c.label}: ${c.value} ${c.sub}`);
    expect(lines(turns()[0])).toEqual(["Service 1 of 3, monthly: $800.00 per service, 40 apartments", "Service 2 of 3, monthly: $800.00 per service, 40 apartments", "Service 3 of 3, monthly: $500.00 per service, 25 apartments"]);
    expect(lines(turns("monthly", "healthcare")[0])[2]).toBe("Service 3 of 3, monthly: $500.00 per service, 25 units");
  });
});

describe("the first service takes the place of a regular one", () => {
  it("in the document, over the agreement and in the worksheet, whether its price is a multiple, typed or kept", () => {
    const [p, pr] = hourly();
    expect(year(p)).toEqual([11 * 31500, 11 * 31500, 11 * 31500]);
    confirmPrice(pr.id, "initial", 50000)(p);
    expect(year(p)).toEqual([11 * 31500, 11 * 31500, 11 * 31500]);
    // Without a price of its own it costs what every service costs.
    confirmPrice(pr.id, "initial", 0)(p);
    expect(year(p)).toEqual([12 * 31500, 12 * 31500, 12 * 31500]);
  });

  it("so a negotiation that keeps its amount counts the same services as one that follows", () => {
    const [p] = hourly();
    const moves = ask(p, "Can you do $250 per service?").moves;
    const at = (keepFirst: boolean) => compare({ proposal: p, costs: costs(p), items: [], samePrice: false, moves, plan: { ...NO_PLAN, keepFirst } }).accept.profit;
    expect([at(false), at(true)].map((f) => [f.jobs[0].visits, f.sums.combined.revenue])).toEqual([[11, 50000 + 11 * 25000], [11, 63000 + 11 * 25000]]);
  });

  it("and an older quote keeps the count it had", () => {
    const [p] = job();
    const pr = older(newProgram(["general_pest"], { kind: "monthly" }, 1));
    p.programs = [pr];
    Object.assign(pr.pricing, { recurringOverride: { cents: 15000, locked: true, lockedAt: "", note: "" }, initialOverride: { cents: 40000, locked: true, lockedAt: "", note: "" } });
    expect(year(p)).toEqual([12 * 15000, 12 * 15000, 12 * 15000]);
    expect(totalsFor(p, ["annual"]).list[0]).toMatchObject({ label: "Annual service total", caption: "Recurring service, 12 months" });
    expect(buildPdfModel(p, []).programs[0].contractTotal).toBe("$1,800.00 over 12 months");
  });

  it("a monthly price is billed every month, and the monthly total says from when it holds", () => {
    const [p, pr] = hourly("twice_monthly");
    expect(totalsFor(p, ["monthly"]).list).toMatchObject([{ cents: 63000, label: "Monthly total after the first month" }]);
    pr.billing = { ...pr.billing, method: "fixed_monthly", fixedMonthlyApproved: true };
    expect(year(p)).toEqual([12 * 63000, 12 * 63000, 12 * 63000]);
    expect(totalsFor(p, ["annual"]).list[0].label).toBe("Annual service total");
    expect(buildPdfModel(p, []).programs[0].contractTotal).toBe("$7,560.00 over 12 months");
  });
});

describe("an initial service in a negotiation", () => {
  const billedMonthly = () => {
    const [p, pr] = hourly("twice_monthly");
    pr.billing = { ...pr.billing, method: "fixed_monthly", fixedMonthlyApproved: true };
    return [p, pr] as const;
  };
  it("keeps its amount when only a monthly price is left, and the review says so", () => {
    const [p, pr] = billedMonthly();
    expect(chargesOf(p).map((c) => [c.cents, c.unit])).toEqual([[63000, "once"], [63000, "month"]]);
    const moves = ask(p, "Can you do $550 a month?").moves;
    const next = after(p, moves);
    expect(chargesOf(next).map((c) => [c.cents, c.unit])).toEqual([[63000, "once"], [55000, "month"]]);
    expect(next.programs[0].pricing.initialOverride).toMatchObject({ cents: 63000, locked: true });
    expect(firstChanges(p, moves, [])).toMatchObject([{ programId: pr.id, from: 63000, to: 63000, stays: true }]);
    // The same in "What if" and when the app looks for a price.
    expect(amounts(whatIf(p, {}, { discountPct: 10 }).proposal)).toEqual([63000, 56700]);
    const t = targetPrice(p, costs(p), 60, `${pr.id}:recurring`);
    if (t.ok) expect(t.profit.revenue.map((x) => x.unitCents)).toEqual([63000, t.cents]);
    expect(t.ok).toBe(true);
  });
  it("the review has one line for it and nothing to choose, and what is applied is what it showed", async () => {
    const p = await saveProposal(billedMonthly()[0]);
    const moves = ask(p, "Can you do $550 a month?").moves;
    const c = compare({ proposal: p, costs: costs(p), items: [], samePrice: false, moves, plan: NO_PLAN });
    const v = await previewPath(p, c.accept.moves);
    const html = renderToStaticMarkup(<ReviewChange v={v} x={c.accept} keep={c.keep} sure={false} onSure={() => {}} linked={firstChanges(p, moves, [])} />);
    expect(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("The initial service stays $630.00. A monthly price has no price per service to multiply.");
    expect(html).not.toMatch(/tied to this price|Change to/);
    const { proposal } = await applyPath(p, c.accept.moves, p.updatedAt);
    expect([amounts(v.after), amounts(proposal)]).toEqual([[63000, 55000], [63000, 55000]]);
  });

  it("“the first service for $400” is about the initial service alone", () => {
    const [p, pr] = hourly();
    for (const words of ["Can you do the first service for $400?", "Could the initial service be $400?", "Can you do the first one for $400?"]) {
      const r = ask(p, words);
      expect(r.moves, words).toMatchObject([{ kind: "price", chargeId: `${pr.id}:initial`, cents: 40000 }]);
      const next = after(p, r.moves);
      expect(chargesOf(next).map((c) => [c.phase, c.cents]), words).toEqual([["initial", 40000], ["recurring", 31500]]);
      expect(firstChanges(p, r.moves, [])).toEqual([]);
      expect(compareQuotes(p, next)).toEqual([{ group: "price", label: `${pr.name} · initial service`, before: "$630.00", after: "$400.00" }]);
    }
  });
  it("also when the AI ties the amount to its line, and next to a new regular price", () => {
    const [p, pr] = hourly();
    const blank = { program: "p0", currentTerm: "", device: "none", deviceStatus: "not_stated", everyDeviceEachVisit: false, devicesPerVisit: 0, deviceTotal: 0, devicesAdded: 0, devicesRemoved: 0, schedule: "none", visits: 0, months: 0, amount: 0, amountPer: "not_stated", percent: 0, waived: "none", work: "" } as const;
    const said = "We could sign at $250 per service if you bring the start down to $400.";
    const r = movesFrom(p, { ask: "", samePrice: false, question: "", changes: [{ ...blank, kind: "price", amount: 250, amountPer: "visit", words: said, currentTerm: "Monthly service: $315 per service" }, { ...blank, kind: "price", amount: 400, amountPer: "total", words: said, currentTerm: "Initial service: $630 one time" }] }, said);
    expect(r.moves).toMatchObject([{ chargeId: `${pr.id}:recurring`, cents: 25000 }, { chargeId: `${pr.id}:initial`, cents: 40000 }]);
    expect(amounts(after(p, r.moves))).toEqual([40000, 25000]);
    expect(amounts(after(p, ask(p, "Can you do $250 per service and the first service for $400?").moves))).toEqual([40000, 25000]);
    expect(amounts(after(p, ask(p, "After the initial service can you do $250 per service?").moves))).toEqual([50000, 25000]);
  });
  it("a discount on the first service leaves the regular price alone", () => {
    const [p] = hourly();
    for (const words of ["Can you take 20% off the first service?", "Could we get $126 off the initial service?"]) expect(amounts(after(p, ask(p, words).moves)), words).toEqual([50400, 31500]);
    expect(amounts(after(p, ask(p, "Can you do 10% off?").moves))).toEqual([56700, 28350]);
  });
  it("the counteroffer is about the same price", () => {
    const [p, pr] = hourly();
    const c = compare({ proposal: p, costs: costs(p), items: [], samePrice: false, moves: ask(p, "Can you do the first service for $400?").moves, plan: { ...NO_PLAN, mode: "price", cents: 50000 } });
    expect([c.chargeId, c.choices.map((x) => x.label)]).toEqual([`${pr.id}:initial`, ["Service", "Initial service"]]);
    expect(amounts(c.counter!.proposal)).toEqual([50000, 31500]);
  });
  it("without an initial charge on the quote it asks which price is meant", () => {
    const [p, pr] = hourly();
    confirmPrice(pr.id, "initial", 0)(p);
    const r = ask(p, "Can you do the first service for $200?");
    expect([r.moves, r.question?.text]).toEqual([[], "There is no initial charge on the quote. Which price should be $200?"]);
  });
});

describe("without an AI", () => {
  const built = (words: string) => localNew(words, [], "auto" as never, deps).proposal;
  it.each([
    ["The Oaks Apartments in Lansing, MI, 120 units. Monthly general pest, 30 units per service at $20 per door.", 60000],
    ["Monthly rodent service for Birch Street Diner in Toledo, Ohio. 90 minutes each service at $240 an hour.", 36000],
    ["Monthly rodent service for Birch Street Diner in Toledo, Ohio. Hourly rate $240, 90 minutes.", 36000],
    ["Monthly rodent service for Birch Street Diner in Toledo, Ohio. 2 hours at $240.", 48000],
    ["Monthly rodent service for Birch Street Diner in Toledo, Ohio, $240 an hour.", null],
    ["The Oaks Apartments, Lansing, MI, 120 units. $20 a door, monthly.", null],
    ["Monthly rodent service for Birch Street Diner in Toledo, Ohio. Their budget is $200.", null],
    ["Monthly rodent service for Birch Street Diner in Toledo, Ohio. 90 minutes at $300 per service.", 30000],
    ["Monthly rodent service at $240 for Birch Street Diner in Toledo, Ohio.", 24000],
  ])("“%s”", (words, cents) => {
    const p = built(words);
    expect(priceProgram(p, p.programs[0]).recurring!.finalCents).toBe(cents);
    expect(JSON.stringify(chargesOf(p).map((c) => c.label))).not.toMatch(/hour|minute/i);
  });
  it("equipment next to a time is called equipment", () => {
    for (const words of ["One-time job for Birch Street Diner, 2 hours, $300 for equipment.", "One-time rodent job for Birch Street Diner, two hours at $210 an hour plus $300 equipment."])
      expect(chargesOf(built(words)).map((c) => [c.phase, c.phase === "equipment" ? c.label : "", c.cents]), words).toEqual([["initial", "", 42000], ["equipment", "Equipment", 30000]]);
  });
});

describe("the classic and compact layouts", () => {
  it("say “per service” for a service priced by the rep's own entries, and an older quote keeps its words", () => {
    const [p, pr] = hourly();
    pr.pricing.additionalRecurring.push({ ...newCharge("Fly light bulbs", 2500), basis: "visit" });
    const m = buildPdfModel(p, []).programs[0];
    expect([m.charges.map((c) => `${c.label}, ${c.sub}`), m.billedEach]).toEqual([["Per service, Monthly", "Initial service, one-time, before recurring service", "Fly light bulbs, per completed service"], "completed service"]);
    const old = older(newProgram(["general_pest"], { kind: "monthly" }, 1));
    old.pricing.recurringOverride = { cents: 15000, locked: true, lockedAt: "", note: "" };
    old.pricing.additionalRecurring.push({ ...newCharge("Fly light bulbs", 2500), basis: "visit" });
    p.programs = [old];
    const was = buildPdfModel(p, []).programs[0];
    expect([was.charges.filter((c) => c.kind !== "initial").map((c) => `${c.label}, ${c.sub}`), was.billedEach]).toEqual([["Per service visit, Monthly", "Fly light bulbs, per completed service visit"], "completed service visit"]);
  });
});

describe("what the branch gets", () => {
  it("a one-time apartment job names the apartments and the areas", () => {
    const [p, pr] = job("one_time", "multifamily");
    p.property.apartmentCount = 120;
    pr.chargeType = "one_time";
    pr.labor!.mode = "doors";
    setDoors(pr, [30]);
    pr.labor!.areas = { list: ["Lobby", "Laundry"], by: "total", minutes: 10 };
    expect(tasksOf(p).tasks.map((t) => `${t.title}, ${t.when}: ${t.action}`)).toEqual(["Apartments, On the job: Service 30 of the 120 apartments.", "Common areas, On the job: Service the lobby and laundry."]);
    expect(JSON.stringify(kickoffOf(p))).toMatch(/30 (?:of the 120 )?apartments/);
    expect(JSON.stringify([tasksOf(p), kickoffOf(p)])).not.toMatch(/rotation\.|Every service|\$/);
  });
  it("without doors or areas a job keeps its one line", () => {
    const [p] = job("one_time");
    expect(tasksOf(p).tasks).toHaveLength(1);
  });
});

describe("what the app writes about a rotation is true", () => {
  const kinds: ServiceProgram["frequency"]["kind"][] = ["weekly", "five_day_weekly", "biweekly", "twice_monthly", "monthly", "bimonthly", "quarterly"];
  it.each(kinds)("%s, for every size of round", (kind) => {
    const held: string[] = [];
    for (const doors of [60, 50, 40, 30, 20, 8, 120]) {
      const [p, pr] = job(kind, "multifamily");
      p.kind = "multifamily_rotation";
      p.property.apartmentCount = 120;
      pr.labor!.areas = { list: ["Lobby", "Laundry"], by: "total", minutes: 10 };
      setDoors(pr, [doors]);
      confirmPrice(pr.id, "initial", 0)(p);
      p.document.sections = generateDocument(p, { settings: deps.settings, capabilities: deps.capabilities, includeGuarantee: false, includeReporting: false });
      for (const f of matchReport(p).findings.filter((x) => x.severity === "fail" && x.kind !== "price")) held.push(`${doors}: ${f.title}: ${f.found}`);
    }
    expect(held).toEqual([]);
  });
  it("says a round of less than a month in weeks", () => {
    const time = (kind: ServiceProgram["frequency"]["kind"], doors: number) => {
      const [p, pr] = job(kind, "multifamily");
      p.property.apartmentCount = 120;
      setDoors(pr, [doors]);
      return rotationCheck(p.property, pr)!.time;
    };
    expect([time("weekly", 60), time("weekly", 40), time("weekly", 30), time("weekly", 8), time("five_day_weekly", 40), time("monthly", 30)]).toEqual(["about 2 weeks", "about 3 weeks", "about 1 month", "about 4 months", "3 service days", "about 4 months"]);
  });
  it("the classic layout names the rotation and the common areas beside the price", () => {
    const [p, pr] = job("monthly", "multifamily");
    p.property.apartmentCount = 120;
    pr.labor!.areas = { list: ["Lobby", "Laundry", "Trash rooms"], by: "total", minutes: 10 };
    setDoors(pr, [30]);
    const { covers } = buildPdfModel(p, []).programs[0];
    expect(covers).toMatch(/30 of the 120 apartments/);
    expect(covers).toMatch(/lobby, laundry and trash rooms/);
    expect(covers).not.toMatch(/\$|minute|hour/);
  });
  it("an hour that costs nothing is no rate", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 60;
    const was = priceProgram(p, pr).recurring!.finalCents;
    p.laborRateOverrideCents = 0;
    expect(priceProgram(p, pr).recurring!.finalCents).toBe(was);
  });
});

describe("after an agreed negotiation", () => {
  it("the app no longer asks whether the calculated price should replace the deal", () => {
    const [p, pr] = job();
    pr.labor!.minutes = 90;
    confirmPrice(pr.id, "initial", 0)(p);
    applyMoves(p, readHere(p, "Can you do $250 per service?").moves, SEED_EQUIPMENT);
    expect(chargesOf(p).map((c) => c.cents)).toEqual([25000]);
    expect(compared(p, pr)).toMatchObject({ own: 25000, calculated: 31500, kept: true });
    // Another time afterwards is a new comparison, and still only that.
    pr.labor!.minutes = 120;
    expect(compared(p, pr)).toMatchObject({ own: 25000, calculated: 42000, kept: false });
  });
});
