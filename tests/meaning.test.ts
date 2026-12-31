import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFacts } from "@/lib/composer/facts";
import { localNew } from "@/lib/composer/local";
import { pretendDesktop } from "@/lib/desktop/scope";
import { factsOf, readFacts } from "@/lib/quote/read";
import { matchReport, quoteFacts, sentenceConflict, type MatchReport } from "@/lib/quote/match";
import { periodsIn } from "@/lib/quote/periods";
import { exportConflicts, runQC } from "@/lib/qc";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { storyOf } from "@/lib/story/resolve";
import type { Proposal } from "@/lib/types";
import { detail, facts, price, program, stations } from "./claude";
import { settings, version } from "./helpers";

/** The request of the repair brief. Every customer and figure in this file is made up. */
const ASK = "Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. Check Dock 4 on both services. No initial charge.";
const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES, length: "auto" as const };
const job = (ask: string) => localNew(`Proposal for Meridian Fold Demo Warehouse, a warehouse in Toledo, Ohio. ${ask}`, [], { length: "auto" }, deps).proposal;
/** The same proposal with one more sentence in its text. */
const saying = (p: Proposal, ...text: string[]): Proposal => {
  const q = structuredClone(p),
    story = structuredClone(storyOf(q));
  text.forEach((t, i) => story.blocks.splice(1, 0, { kind: "paragraph", id: `own-${i}`, priority: 1, text: t } as never));
  q.story = { ...story, source: "ai" };
  return q;
};
const about = (r: MatchReport, sentence: string) => r.findings.filter((f) => f.sentence === sentence);
const blocks = (p: Proposal) => exportConflicts(runQC(p)).map((c) => c.detail);

beforeEach(() => pretendDesktop(true));
afterEach(() => pretendDesktop(null));

describe("one word, five meanings", () => {
  it.each([
    ["All 80 stations are checked monthly.", "coverage 12"],
    ["Inspect 40 per service on alternating routes A and B so every station is checked monthly.", "coverage 12"],
    ["Service is twice per month with monthly coverage of all 80 stations.", "service 24, coverage 12"],
    ["Every month, all 80 stations are opened and read.", "coverage 12"],
    ["Each station: once a month", "coverage 12"],
    ["80 exterior stations, each inspected monthly", "coverage 12"],
    ["By the end of each month, the whole route has been covered once.", "coverage 12"],
    ["Monthly service", "service 12"],
    ["Monthly service of all 80 stations", "service 12"],
    ["Dock 4 is checked twice a month.", "service 24"],
    ["Twice monthly, we inspect 40 of the 80 stations.", "service 24"],
    ["$600 per month", "billing 12"],
    ["$600 per service, billed monthly", "billing 12"],
    ["A monthly service report shows the trend.", "report 12"],
    ["Activity is documented after each service and compared monthly.", "report 12"],
    ["One full rotation each month", "rotation 12"],
    ["We will inspect 40 stations at the first visit each month and the remaining 40 at the second visit.", ""],
    ["Each month's record can be compared with the last.", ""],
    ["The agreement runs for 12 months.", ""],
    // Something the customer's own trucks do is no schedule of ours.
    ["Dock traffic changes every week, so the exterior route is checked twice a month.", "service 24"],
    ["Deliveries arrive weekly.", ""],
    ["Weekly on Tuesday mornings", "service 52"],
    ["Interior rodents weekly", "service 52"],
  ])("%s", (sentence, meaning) =>
    expect(
      periodsIn(sentence)
        .map((p) => `${p.role} ${Math.round(p.perYear)}`)
        .join(", "),
    ).toBe(meaning),
  );
});

describe("twice monthly service, 40 of 80 stations each time, every station once a month", () => {
  const p = (() => (pretendDesktop(true), job(ASK)))();
  it("the request is read as it was meant", () => {
    const [pr] = p.programs;
    expect(pr.frequency.kind).toBe("twice_monthly");
    expect(pr.equipment.map((e) => [e.quantity, e.perVisit, e.status])).toEqual([[80, 40, "existing"]]);
    expect(pr.pricing.recurringOverride?.cents).toBe(60000);
    expect(matchReport(p).findings).toEqual([]);
  });
  it.each([
    "All 80 stations are checked monthly.",
    "Every station is checked monthly.",
    "Alternating routes A and B mean that all 80 stations are checked monthly.",
    "Twice-monthly service reaches every one of the 80 stations each month.",
    "Two services per month cover the full route monthly.",
    "Route A and Route B alternate, so each station is inspected once a month.",
    "Monthly coverage of all 80 stations",
    "80 of 80 stations each month",
    "The rotation completes every month.",
    "We inspect 40 stations at each service.",
    "Service is billed after each completed service at $600 per service.",
    // Sentences real AIs wrote for a rotating route. Without "all", the words speak of the visits.
    "We will service the 80 exterior bait stations already on site twice a month, so every station is read once a month.",
    "We will service the 80 bait stations already around the building twice a month: 40 at the first visit, the other 40 at the second.",
    "All 80 bait stations around the building are serviced twice a month in two groups of 40, so every station is inspected once a month.",
    "We service half of them at each of two visits a month, so every station is inspected once a month and the visit records show how activity changes over the year.",
    "Dock 4 is checked at both services.",
    "Findings are recorded after each service, so each month's record can be compared with the last.",
  ])("may say: %s", (s) => {
    const q = saying(p, s);
    expect(about(matchReport(q), s).filter((f) => f.severity === "fail")).toEqual([]);
    expect(blocks(q)).toEqual([]);
  });
  it.each([
    ["Service is provided once a month.", "Schedule doesn't match the quote", /Twice monthly service/],
    ["Monthly exterior rodent service keeps the stations working.", "Schedule doesn't match the quote", /Twice monthly service/],
    ["One visit per month covers the route.", "Schedule doesn't match the quote", /Twice monthly service/],
    ["Weekly service keeps the time between checks short.", "Schedule doesn't match the quote", /Twice monthly service/],
    ["All 80 stations are inspected at each service.", "More coverage than the quote", /40 of 80 stations at each service, all 80 once per month/],
    ["We inspect 80 stations per service.", "More coverage than the quote", /40 of 80 stations/],
    ["All 80 stations are checked twice a month.", "More coverage than the quote", /40 of 80 stations/],
    ["Every station is checked weekly.", "More coverage than the quote", /40 of 80 stations/],
    ["Every station is checked quarterly.", "Coverage doesn't match the quote", /once per month/],
    ["All 120 stations are checked monthly.", "Device count doesn't match", /80/],
    ["The price is $600 per month.", "Wrong billing unit", /\$600 per/],
    ["The price is $540 per service.", "Price that is not on the quote", /\$600 per/],
  ])("may not say: %s", (s, title, expected) => {
    const q = saying(p, s);
    const [f] = about(matchReport(q), s);
    expect(f).toMatchObject({ severity: "fail", title, sentence: s });
    // The rep sees the words, what the quote says and one way to put it right.
    expect(f.expected).toMatch(expected);
    expect(f.fixes[0]).toBe("wording");
    expect(blocks(q).length).toBeGreaterThan(0);
  });
  it("a report nobody promised is pointed out, and a promised one keeps its own time", () => {
    expect(about(matchReport(saying(p, "You receive a quarterly report.")), "You receive a quarterly report.")).toMatchObject([{ severity: "warn", title: "A quarterly report nobody promised" }]);
    // One round of the route is a month, so a monthly record promises nothing new.
    expect(about(matchReport(saying(p, "The monthly record shows where activity is.")), "The monthly record shows where activity is.")).toEqual([]);
    const promised = job(`${ASK} Send a written summary of activity every quarter.`);
    expect(promised.terms?.some((t) => t.kind === "record")).toBe(true);
    expect(promised.programs[0].frequency.kind).toBe("twice_monthly");
    expect(about(matchReport(saying(promised, "You receive a quarterly summary.")), "You receive a quarterly summary.")).toEqual([]);
    expect(about(matchReport(saying(promised, "You receive a yearly summary.")), "You receive a yearly summary.")).toMatchObject([{ severity: "fail", title: "Reporting period doesn't match" }]);
  });
  it("a document that never says how often is incomplete, whatever else happens every month", () => {
    const text = "Exterior rodent monitoring for Meridian Fold Demo Warehouse. We inspect 40 stations at the first service and 40 at the second service. All 80 existing exterior bait stations are checked monthly. $600.00 per service. There is no initial charge. A monthly report follows.";
    const missing = (t: string, q = p) => matchReport(q, { pdfText: t }).findings.filter((f) => /^(?:Missing from the document: twice monthly|How often)/i.test(f.title));
    expect(missing(text)).toMatchObject([{ severity: "fail", expected: "Twice monthly." }]);
    expect(missing(text.replace("All 80", "Service is twice a month. All 80"))).toEqual([]);
    // The same when the schedule was set by hand and no sentence of the rep stands behind it.
    const plain = { ...structuredClone(p), terms: p.terms!.filter((t) => t.kind !== "cadence") };
    expect(missing(text, plain)).toMatchObject([{ severity: "fail", expected: "Twice monthly service." }]);
    expect(missing(text.replace("A monthly report", "Twice monthly service. A monthly report"), plain)).toEqual([]);
  });
});

describe("the AI's answer is held against the rep's words", () => {
  const REQUEST = `Proposal for Meridian Fold Demo Warehouse in Toledo, OH. ${ASK}`;
  const answer = (over: Parameters<typeof program>[0]) =>
    facts({
      details: [detail("customer", "Meridian Fold Demo Warehouse")],
      programs: [program({ name: "Exterior Rodent Monitoring", services: ["exterior_baiting"], ...over })],
      devices: [stations({ status: "existing", quantity: 80, perVisit: 40, quote: "There are 80 existing exterior stations", perVisitQuote: "Inspect 40 per service" })],
      prices: [price("per_visit", 600, "$600 per service"), price("first_service", 0, "No initial charge")],
    });
  const said = (request: string) => ({ request, earlier: [], files: [], lookup: null, unreadable: false });
  it.each([
    ["the right sentence", { frequency: "twice_monthly" as const, quote: "Offer exterior rodent monitoring twice per month at $600 per service" }],
    // A slip of the AI: it takes the sentence about the stations for the schedule.
    ["the sentence about the stations", { frequency: "monthly" as const, quote: "Inspect 40 per service on alternating routes A and B so every station is checked monthly" }],
  ])("the schedule is twice a month when it quotes %s", (_, over) => {
    const p = applyFacts(answer(over), null, deps, said(REQUEST)).proposal;
    expect(p.programs).toHaveLength(1);
    expect(p.programs[0].frequency.kind).toBe("twice_monthly");
    expect(p.programs[0].equipment.map((e) => [e.quantity, e.perVisit])).toEqual([[80, 40]]);
    expect(p.terms!.filter((t) => t.kind === "cadence").map((t) => t.frequency!.kind)).toEqual(["twice_monthly"]);
    expect(matchReport(p).findings.filter((f) => f.severity === "fail")).toEqual([]);
  });
  it("a later word about the stations doesn't change how often we come", () => {
    const first = applyFacts(answer({ frequency: "twice_monthly", quote: "twice per month" }), null, deps, said(REQUEST)).proposal;
    const again = "Say clearly that every station is checked monthly.";
    const shown = { ...answer({ frequency: "twice_monthly", quote: "" }), programs: [program({ id: "p0", name: "Exterior Rodent Monitoring", services: ["exterior_baiting"], frequency: "monthly", quote: "every station is checked monthly" })] };
    const next = applyFacts({ ...shown, details: [], devices: [], prices: [] }, first, deps, said(again)).proposal;
    expect(next.programs[0].frequency.kind).toBe("twice_monthly");
    const real = "Change it to monthly service.";
    const changed = applyFacts({ ...shown, details: [], devices: [], prices: [], programs: [program({ id: "p0", name: "Exterior Rodent Monitoring", services: ["exterior_baiting"], frequency: "monthly", quote: "Change it to monthly service" })] }, first, deps, said(real)).proposal;
    expect(changed.programs[0].frequency.kind).toBe("monthly");
  });
});

describe("other schedules", () => {
  it("every device at every visit: once a month is less than the quote", () => {
    const p = job("Service 40 existing exterior stations twice a month, all of them at every visit, $300 per visit, no setup fee.");
    expect(p.programs[0].frequency.kind).toBe("twice_monthly");
    const at = (s: string) => about(matchReport(saying(p, s)), s).map((f) => f.title);
    expect(at("All 40 stations are checked monthly.")).toEqual(["Coverage doesn't match the quote"]);
    expect(at("All 40 stations are checked twice a month.")).toEqual([]);
    expect(at("All 40 stations are inspected at every service.")).toEqual([]);
  });
  it("a schedule that stands only in the words about the stations is still the schedule", () => {
    const p = job("40 existing exterior stations, all checked every month, $240 per visit, no setup fee.");
    expect(p.programs[0].frequency.kind).toBe("monthly");
    expect(factsOf(readFacts("40 existing exterior stations, all checked every month."), "cadence")).toHaveLength(1);
    // In a finished document the same words say how often each station is reached, and nothing else.
    expect(factsOf(readFacts("40 existing exterior stations, all checked every month.", "document"), "cadence")).toHaveLength(0);
    const s = "All 40 stations are checked monthly.";
    expect(about(matchReport(saying(p, s)), s)).toEqual([]);
  });
  it("weekly groups come round in about a month", () => {
    const p = job("Service 80 existing exterior stations weekly, 20 at each visit, $150 per visit, no setup fee.");
    const at = (s: string) => about(matchReport(saying(p, s)), s).map((f) => f.title);
    expect(at("Every station is checked monthly.")).toEqual([]);
    expect(at("Every station is checked weekly.")).toEqual(["More coverage than the quote"]);
    expect(at("Service is provided four times a month.")).toEqual(["Schedule doesn't match the quote"]);
  });
  it("several services: each sentence is held against the one it names", () => {
    const say = "Proposal for Sample Ridge Foods in Toledo, OH. Interior rodent service weekly at $140 per visit. Exterior station service monthly at $230 per visit, 30 existing exterior stations. No setup fee.";
    const p = applyFacts(
      facts({
        details: [detail("customer", "Sample Ridge Foods")],
        programs: [program({ name: "Interior Rodent Service", services: ["interior_trapping"], frequency: "weekly", quote: "Interior rodent service weekly" }), program({ id: "p1", name: "Exterior Station Service", services: ["exterior_baiting"], frequency: "monthly", quote: "Exterior station service monthly" })],
        devices: [stations({ program: "p1", status: "existing", quantity: 30, quote: "30 existing exterior stations" })],
        prices: [price("per_visit", 140, "$140 per visit"), price("per_visit", 230, "$230 per visit", { program: "p1" }), price("first_service", 0, "No setup fee")],
      }),
      null,
      deps,
      { request: say, earlier: [], files: [], lookup: null, unreadable: false },
    ).proposal;
    expect(p.programs.map((x) => x.frequency.kind)).toEqual(["weekly", "monthly"]);
    const q = quoteFacts(p);
    for (const s of ["Interior rodent service is weekly and exterior station service is monthly.", "Weekly interior service and monthly exterior station service", "All 30 stations are checked monthly.", "The exterior stations are serviced once a month.", "Interior visits happen every week."]) expect(sentenceConflict(q, s), s).toBeNull();
    // Another service has this schedule, so it is only wrong for the one that is named.
    for (const s of ["Exterior station service is weekly.", "Interior rodent service is monthly.", "All 30 stations are checked weekly."]) expect(sentenceConflict(q, s), s).toMatchObject({ kind: expect.stringMatching(/schedule|coverage/) });
    expect(sentenceConflict(q, "Exterior station service is weekly.")!.expected).toMatch(/^Monthly service/);
  });
  it("one-time work has no rhythm", () => {
    const p = job("One-time rodent station installation only. Install 60 exterior bait stations for a flat $4,800 including equipment and labor. No recurring service.");
    expect(p.programs[0].chargeType).toBe("one_time");
    for (const s of ["All 60 stations are checked monthly.", "Monthly service follows the installation.", "We return every month."]) expect(about(matchReport(saying(p, s)), s), s).toMatchObject([{ severity: "fail" }]);
    for (const s of ["All 60 stations are installed in one visit.", "The work is done once."]) expect(about(matchReport(saying(p, s)), s), s).toEqual([]);
  });
});

describe("only the Commercial desktop reads this way", () => {
  it("everything else keeps the reading it had", () => {
    pretendDesktop(false);
    const said = "All 80 stations are checked monthly.";
    expect(factsOf(readFacts(said), "cadence").map((f) => f.frequency.kind)).toEqual(["monthly"]);
    expect(factsOf(readFacts(said), "cover_all")).toEqual([]);
    const f = matchReport(saying(job(ASK), "The price is $600 per month.")).findings.find((x) => x.title === "Wrong billing unit");
    expect(f).toBeTruthy();
    expect(f && "expected" in f).toBe(false);
  });
});
