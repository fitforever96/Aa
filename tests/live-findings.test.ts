import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFacts } from "@/lib/composer/facts";
import { withPages } from "@/lib/composer/pages";
import { pretendDesktop } from "@/lib/desktop/scope";
import type { Costs } from "@/lib/engine/profit";
import { compare, type Comparison } from "@/lib/negotiation/options";
import { fillPrice, replyIssues } from "@/lib/negotiation/reply";
import { writeReplies } from "@/lib/negotiation/read";
import { tasksOf } from "@/lib/ops/tasks";
import { termsOf } from "@/lib/quote/ledger";
import { matchReport, quoteFacts, sentenceConflict, withReach, withShare } from "@/lib/quote/match";
import { correctionFor } from "@/lib/composer/correct";
import { correct } from "@/lib/quote/understood";
import { readinessOf } from "@/lib/desktop/readiness";
import { readFacts } from "@/lib/quote/read";
import { runQC } from "@/lib/qc";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { finalizeAIStory, storyFacts } from "@/lib/story/ai";
import type { Proposal } from "@/lib/types";
import { detail, facts, nothing, price, program, stations, term } from "./claude";
import { settings, version } from "./helpers";

/** What the real AIs answered to made-up requests, word for word where it matters. Each of these once went wrong. */
const ASK = "Proposal for Meridian Fold Demo Warehouse, a distribution warehouse in Toledo, Ohio. I saw daylight under the door at Dock 4. Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. Check Dock 4 on both services. No initial charge.";
const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES, length: "auto" as const };
const said = (request: string, ...earlier: string[]) => ({ request, earlier, files: [], lookup: null, unreadable: false });
const job = (): Proposal => {
  const p = applyFacts(
    facts({
      details: [detail("customer", "Meridian Fold Demo Warehouse"), detail("city", "Toledo"), detail("state", "Ohio"), detail("property_type", "distribution warehouse")],
      facility: "warehouse",
      findings: ["Daylight was found under the door at Dock 4."],
      programs: [program({ name: "Exterior Rodent Monitoring Program", services: ["rodent", "exterior_baiting"], frequency: "twice_monthly", quote: "twice per month" })],
      devices: [stations({ status: "existing", quantity: 80, perVisit: 40, quote: "80 existing exterior stations", perVisitQuote: "Inspect 40 per service on alternating routes A and B" })],
      prices: [price("per_visit", 600, "$600 per service"), price("first_service", 0, "No initial charge")],
      terms: [
        term("timing", "Inspect 40 per service on alternating routes A and B so every station is checked monthly", { text: "We will inspect 40 stations at each service on alternating routes A and B, so every station is checked once a month." }),
        term("promise", "Check Dock 4 on both services", { text: "We will check Dock 4 at every service." }),
      ],
      title: "Exterior Rodent Monitoring Program",
      wording: "all",
    }),
    null,
    deps,
    said(ASK),
  ).proposal;
  p.chat = [{ id: "t", role: "user", text: ASK, at: "2026-12-31T00:00:00.000Z" }];
  return p;
};
const titles = (p: Proposal, list: string[]) => list.map((s) => sentenceConflict(quoteFacts(p), s)?.title ?? "ok");
const lines = (p: Proposal) => termsOf(p).filter((t) => t.kind === "instruction" || t.kind === "record").map((t) => t.text);
const offers = (p: Proposal, devices: number): Comparison => {
  const [pr] = p.programs;
  const costs: Costs = { wage: 4000, visit: { [pr.id]: { people: 1, fixed: 74, each: { [pr.equipment[0].id]: 2 } } }, supplies: { [pr.id]: { cents: 6000, per: "visit" } }, other: [{ id: "t", label: "Travel", cents: 4500, per: "visit" }], sales: { kind: "rate", pct: 15, on: "service" }, production: { kind: "none" } };
  return compare({ proposal: p, costs, items: [], samePrice: false, moves: [{ id: "m1", programId: pr.id, words: "10% off", kind: "discount", pct: 10 }], plan: { mode: "work", target: null, cents: null, pct: null, chargeId: null, devices } });
};
beforeEach(() => pretendDesktop(true));
afterEach(() => pretendDesktop(null));

describe("the number of a place is not a count", () => {
  it("a dock that is checked at every service is no coverage of four stations", () => {
    const fine = ["We will check Dock 4 at every service.", "Dock 4 is checked at every service.", "The Dock 4 door is checked at every service and its condition is recorded.", "Docks 4 and 5 are checked at each visit.", "Dock doors 3, 4 and 5 are inspected every visit.", "Bays 10 through 14 are checked at every service.", "Building 12 is inspected at every service.", "We check Dock 4 on the first visit and Dock 5 on the second.", "At each service we check 12 doors."];
    expect(titles(job(), fine)).toEqual(fine.map(() => "ok"));
  });
  it("a real count still has to be right", () =>
    expect(titles(job(), ["We inspect 4 stations at every service.", "We service 60 at each visit.", "At each service we inspect 60 stations carefully.", "At each visit we check 50.", "All 80 stations are inspected at each service."])).toEqual(["Coverage doesn't match the quote", "More coverage than the quote", "More coverage than the quote", "More coverage than the quote", "More coverage than the quote"]));
  it("nor in a request", () => {
    const covers = (t: string) => readFacts(t).flatMap((f) => (f.kind === "coverage" ? [f.count ?? (f.all ? "all" : "?")] : []));
    expect(covers("Check Dock 4 at every service.")).toEqual([]);
    expect(covers("Check Dock 4 at every service. Inspect 40 stations at each service.")).toEqual([40]);
    expect(covers("Look at doors 5 and 6 on the first visit.")).toEqual([]);
  });
});

describe("all of them, twice a month", () => {
  // Real Claude wrote the first two on December 31, 2026, for 120 stations of which each visit takes 60.
  const right: [string, string][] = [
    ["We will service all 80 existing exterior bait stations twice a month.", "We will service all 80 existing exterior bait stations once a month, 40 at each visit."],
    ["We will service all 80 existing exterior bait stations twice a month, 40 at each visit, so every station is inspected once a month.", "We will service all 80 existing exterior bait stations, 40 at each visit, so every station is inspected once a month."],
    ["All 80 bait stations around the building are serviced twice a month in two groups of 40, so every station is inspected once a month.", "All 80 bait stations around the building are serviced in two groups of 40, so every station is inspected once a month."],
    ["Every station is checked twice a month.", "Every station is checked once a month, 40 at each visit."],
    ["We inspect all 80 stations two times per month and record what we find.", "We inspect all 80 stations once a month, 40 at each visit, and record what we find."],
    ["We will service all 80 stations twice a month, with no new equipment.", "We will service all 80 stations once a month, 40 at each visit, with no new equipment."],
  ];
  const fine = ["Every station is inspected once a month.", "Service comes twice a month and takes 40 of the 80 stations each time.", "Two visits a month cover all 80 stations.", "We check Dock 4 twice a month.", "Rodent monitoring twice a month"];
  const onlySaid = ["We visit twice a month and inspect all 80 stations once a month.", "Not every station is checked twice a month.", "Checking all 80 stations twice a month would take 48 more hours."];
  for (const desk of [true, false])
    describe(desk ? "on the desktop" : "on a phone", () => {
      beforeEach(() => pretendDesktop(desk));
      it("becomes how often each one is reached", () => {
        const q = quoteFacts(job());
        for (const [said, put] of right) expect(withReach(q, said), said).toBe(put);
        for (const s of [...fine, ...onlySaid]) expect(withReach(q, s), s).toBeNull();
      });
      it("never gets into a proposal, whichever AI writes", () => {
        const p = job();
        const r = finalizeAIStory({ reply: "Done.", hero: { eyebrow: "", subtitle: "", tagline: "" }, blocks: [{ kind: "paragraph", id: "", priority: 1, text: right[0][0] }] } as never, p, p.document.sections.filter((s) => s.enabled), { mode: "new", request: ASK, prev: null });
        const pages = JSON.stringify(r.story.blocks);
        expect(pages).toContain(right[0][1]);
        expect(pages).not.toContain(right[0][0]);
        expect(r.removed).toEqual([`Made clear: “${right[0][1]}” Each device isn’t checked at every visit.`]);
      });
      it("holds the PDF when the rep typed it, and one tap corrects it", () => {
        expect(titles(job(), [right[0][0], right[3][0]])).toEqual(["More coverage than the quote", "More coverage than the quote"]);
        expect(titles(job(), [...fine, ...right.map(([, put]) => put), ...(desk ? [] : onlySaid)]).filter((t) => t !== "ok")).toEqual([]);
        const p = job();
        p.story = finalizeAIStory({ reply: "Done.", hero: { eyebrow: "", subtitle: "", tagline: "" }, blocks: [{ kind: "paragraph", id: "", priority: 1, text: "Daylight was found under the door at Dock 4." }] } as never, p, p.document.sections.filter((s) => s.enabled), { mode: "new", request: ASK, prev: null }).story;
        (p.story!.blocks.find((b) => b.kind === "paragraph") as { text: string }).text = right[0][0];
        const f = matchReport(p).findings.find((x) => x.sentence === right[0][0]);
        expect([f?.title, f?.severity]).toEqual(["More coverage than the quote", "fail"]);
        expect(correctionFor(p, f!)).toBe(right[0][1]);
      });
      it("is right as it stands when every visit takes all of them", () => {
        const p = job();
        p.programs[0].equipment = p.programs[0].equipment.map((e) => ({ ...e, perVisit: null, groups: undefined, servicedFraction: 1 }));
        const q = quoteFacts(p);
        expect(q.rotates).toBe(false);
        expect([withReach(q, right[0][0]), sentenceConflict(q, right[0][0])]).toEqual([null, null]);
      });
    });
});

describe("who saw it", () => {
  it("“I saw daylight” is the rep's own observation, also when no pest is named", () => {
    expect(termsOf(job()).find((t) => t.kind === "concern")).toMatchObject({ basis: "observed", text: "Daylight was found under the door at Dock 4." });
    expect(tasksOf(job()).tasks[0]).toMatchObject({ title: "Dock 4", when: "Both services", known: [{ seen: true }] });
  });
});

describe("what the branch reads as promised", () => {
  it("the route is in the tasks, so only what was promised besides stands there", () => {
    const p = job();
    p.terms!.push(
      { id: "a", programId: null, kind: "instruction", topic: "promise", state: "confirmed", origin: "request", source: "Inspect 40 per service on alternating routes A and B so every station is checked monthly.", text: "We will alternate routes A and B, inspecting 40 exterior stations per visit so all 80 stations are checked each month." } as never,
      { id: "b", programId: null, kind: "record", state: "confirmed", origin: "request", source: "We will go over the Dock 4 findings with the warehouse manager after 60 days.", text: "We will review the Dock 4 findings with the warehouse manager after 60 days." } as never,
      { id: "c", programId: null, kind: "record", state: "confirmed", origin: "request", source: "Send a report on all 80 stations each month.", text: "We will send a report on all 80 stations every month." } as never,
    );
    const plan = tasksOf(p);
    expect(plan.tasks.map((x) => `${x.title}, ${x.when}: ${x.action}`)).toEqual(["Dock 4, Both services: Check Dock 4.", "Route A, First service each month: Inspect 40 exterior bait stations.", "Route B, Second service each month: Inspect the other 40 exterior bait stations."]);
    expect(plan.commitments.map((c) => c.text)).toEqual(["We will review the Dock 4 findings with the warehouse manager after 60 days.", "We will send a report on all 80 stations every month."]);
  });
});

describe("a line the change made untrue leaves the job", () => {
  it("with an agreed counteroffer: the old coverage goes, the promise about the dock stays", () => {
    const p = job(),
      { counter, keep } = offers(p, 20);
    expect(lines(counter!.proposal)).toEqual(["We will check Dock 4 at every service."]);
    expect(lines(keep.proposal)).toHaveLength(2);
    expect(lines(p)).toHaveLength(2);
  });
  it("with a change in the chat, and the reply says so", () => {
    const say = "Make it 20 stations per service.";
    const r = applyFacts(nothing("Changed it.", { devices: [stations({ status: "existing", quantity: 80, perVisit: 20, quote: "", perVisitQuote: "20 stations per service" })] }), job(), deps, said(say, ASK));
    expect(r.proposal.programs[0].equipment[0].perVisit).toBe(20);
    expect(lines(r.proposal)).toEqual(["We will check Dock 4 at every service."]);
    expect(r.dropped.join(" ")).toContain("Left out “We will inspect 40 stations at each service");
  });
  it("a line that was already wrong stays, so the comparison keeps pointing at it", () => {
    const p = job();
    p.terms!.find((t) => /40 stations/.test(t.text ?? ""))!.text = "We will inspect 60 stations at each service.";
    expect(lines(offers(p, 20).counter!.proposal)).toContain("We will inspect 60 stations at each service.");
  });
});

describe("the reply for a smaller scope", () => {
  /** The real reply. It was turned down because of “Dock 4 at every service”. */
  const COUNTER = "We can offer a lower price by changing how the stations are covered. We'd keep twice-monthly visits and check Dock 4 at every service, but inspect 20 of the 80 exterior bait stations each visit, so every station is reached every 2 months, for [PRICE] with no initial charge. The alternative is the current plan at $600 per service, with 40 stations each visit so every station is checked once a month. Which works better for your team?";
  const KEEP = "We'd like to keep the price at $600 per service, with no initial charge. That covers twice-monthly visits where we inspect 40 of the 80 exterior bait stations each time on alternating routes, so every station is checked once a month, plus a check of Dock 4 at every service.";
  const ACCEPT = "Yes, we can adjust the price for you. You'll keep the same twice-monthly plan: 40 of the 80 exterior bait stations inspected each visit on alternating routes so every station is checked once a month, and Dock 4 checked at every service. The price will be [PRICE], with no initial charge.";
  const MESSAGE = "We like the plan. Could you take 10% off the price?";
  it("is accepted as it was written", () => {
    const c = offers(job(), 20);
    expect(replyIssues(fillPrice(COUNTER, c.counter!), c.counter!, c.keep, MESSAGE)).toEqual([]);
    expect(replyIssues(KEEP, c.keep, c.keep, MESSAGE)).toEqual([]);
    expect(replyIssues(fillPrice(ACCEPT, c.accept), c.accept, c.keep, MESSAGE)).toEqual([]);
  });
  it("an option the AI leaves out is asked for once more, on its own", async () => {
    const p = job(),
      c = offers(p, 20),
      asked: string[][] = [];
    const call = async (_: string, body: { options: { path: string }[] }) => {
      asked.push(body.options.map((o) => o.path));
      const all = [
        { path: "keep", text: asked.length > 1 ? KEEP : `${KEEP} We guarantee it.` },
        { path: "accept", text: ACCEPT },
        { path: "counter", text: asked.length === 1 ? `${COUNTER} We guarantee it.` : asked.length === 2 ? "" : COUNTER },
      ];
      return { data: { replies: all.filter((x) => x.text && asked.at(-1)!.includes(x.path)) }, meta: null };
    };
    const r = await writeReplies(call as never, p, c, MESSAGE, "customer", undefined);
    expect(asked).toEqual([["keep", "accept", "counter"], ["keep", "counter"], ["counter"]]);
    expect(r.replies.counter?.text).toBe(COUNTER);
    pretendDesktop(false);
    asked.length = 0;
    await writeReplies(call as never, p, c, MESSAGE, "customer", undefined);
    expect(asked).toHaveLength(2);
  });
});

describe("what each station gets, and how many groups take turns", () => {
  const two = () => job(),
    four = () => offers(job(), 20).counter!.proposal;
  const READ = "Can be read as more coverage",
    GROUPS = "Rotation doesn't match the quote";
  it("the visits come twice a month, each station doesn't", () => {
    // Real headlines and openings. The writer no longer gets away with them.
    const real = ["Exterior stations checked twice a month", "We will service the 80 bait stations already around the building twice a month, so a change in rodent activity outside the warehouse shows up early.", "We will service the 80 exterior bait stations around the building twice a month, so each visit adds to a record."];
    expect(titles(two(), real)).toEqual(real.map(() => READ));
    expect(sentenceConflict(quoteFacts(two()), real[0])).toMatchObject({ severity: "warn", consequence: "Service comes that often, but each of the 80 stations is checked once per month." });
    expect(sentenceConflict(quoteFacts(four()), real[0])?.consequence).toBe("Service comes that often, but each of the 80 stations is checked every 2 months.");
  });
  it("sentences that say how it is shared, or speak of the visits, are fine", () => {
    const fine = ["We service the exterior stations twice a month, 40 at each visit.", "The stations are serviced twice a month on alternating routes.", "Exterior rodent monitoring twice a month", "Twice-monthly service for the 80 exterior stations", "We visit twice a month to inspect the exterior stations.", "Station checks twice a month show a change early.", "Why twice a month", "Service the stations twice a month, with every station checked once a month.", "Dock 4 is checked twice a month."];
    expect(titles(two(), fine)).toEqual(fine.map(() => "ok"));
  });
  it("two routes are not four groups", () => {
    const old = ["Two routes around the building", "Both routes are reviewed together.", "Dividing the exterior stations between two routes gives us time to inspect each station thoroughly.", "Because routes A and B cover different stations, a difference may reflect location.", "The stations are divided into two groups.", "We propose twice-monthly exterior rodent monitoring: the 80 bait stations already around the building are serviced on two alternating routes, and Dock 4 is checked at every visit."];
    expect(titles(two(), old)).toEqual(old.map(() => "ok"));
    expect(titles(four(), old)).toEqual(old.map(() => GROUPS));
    expect(titles(two(), ["Dividing the exterior stations into four groups gives us time to inspect each group thoroughly."])).toEqual([GROUPS]);
    expect(titles(four(), ["We cover two groups a month.", "Two groups are serviced each month, so every station is reached every two months.", "The other two groups follow the next month.", "Each visit covers one group in full.", "The stations are divided into four groups of 20."])).toEqual(["ok", "ok", "ok", "ok", "ok"]);
  });
  it("routes of rodents and groups of people are none of ours", () => {
    const other = ["Rodents have two routes into the warehouse.", "Mice use both routes along the dock wall.", "There are two routes in from the yard.", "Two groups of employees share the break room."];
    expect(titles(four(), other)).toEqual(other.map(() => "ok"));
  });
  it("such a sentence is completed, not cut", () => {
    const q = quoteFacts(two());
    expect(withShare(q, "Exterior stations checked twice a month")).toBe("Exterior stations checked twice a month, 40 at each visit");
    expect(withShare(q, "Orkin will service the exterior stations twice a month and report what each visit finds.")).toBe("Orkin will service the exterior stations twice a month, 40 at each visit, and report what each visit finds.");
    expect(withShare(q, "We will service the 80 bait stations already around the building twice a month, so a change shows up early.")).toBe("We will service the 80 bait stations already around the building twice a month, 40 at each visit, so a change shows up early.");
    expect(withShare(quoteFacts(four()), "Exterior stations checked twice a month")).toBe("Exterior stations checked twice a month, 20 at each visit");
    for (const fine of ["All 80 stations are checked twice a month.", "The stations are serviced twice a month on alternating routes.", "Dock 4 is checked twice a month."]) expect(withShare(q, fine)).toBeNull();
    // In the document, and the rep is told.
    const p = two(),
      r = finalizeAIStory({ reply: "Done.", hero: { eyebrow: "", subtitle: "", tagline: "" }, blocks: [{ kind: "heading", id: "", priority: 1, title: "Daylight under the Dock 4 door", accent: "Exterior stations checked twice a month", lead: "" }] } as never, p, p.document.sections.filter((s) => s.enabled), { mode: "new", request: ASK, prev: null });
    expect(JSON.stringify(r.story.blocks)).toContain("Exterior stations checked twice a month, 40 at each visit");
    expect(r.removed).toEqual(["Made clear: “Exterior stations checked twice a month, 40 at each visit” Each device isn’t checked at every visit."]);
  });
  it("the writer is told before it writes", () => {
    // On a phone as well. Without it real Claude promised all 120 stations twice a month there.
    for (const desk of [true, false]) {
      pretendDesktop(desk);
      const facts = JSON.stringify(storyFacts(two(), []));
      expect(facts).toContain('"groupsThatTakeTurns":2');
      expect(facts).toContain("Each one is checked once per month, not at every service. Never write that the stations are checked or serviced twice monthly.");
    }
  });
});

describe("true sentences that were once left out", () => {
  /** Word for word from real first drafts. None of them says anything the quote doesn't. */
  it("with a rotating route of two groups", () => {
    const real = [
      "Splitting the 80 stations into two routes keeps each visit thorough while every station is still inspected once a month, and Dock 4 is seen every two weeks or so rather than once a month.",
      "A full exterior check every month",
      "Together they give a complete reading of the perimeter every month.",
      "The second completes the monthly inspection and shows whether the other group has a similar pattern of activity.",
      "A single visit shows where mice are today.",
    ];
    expect(titles(job(), real)).toEqual(real.map(() => "ok"));
  });
  it("with four groups", () => {
    const real = ["Four station groups around the building", "Four station groups", "Working through one group of 20 stations per visit keeps each visit thorough, and the four groups together bring every one of the 80 stations back into view every 2 months, while Dock 4 is looked at every time."];
    expect(titles(offers(job(), 20).counter!.proposal, real)).toEqual(real.map(() => "ok"));
  });
  it("with every device at each visit", () => {
    const p = applyFacts(
      facts({
        programs: [program({ name: "Rodent Control Program", services: ["rodent"], frequency: "twice_monthly", quote: "twice a month" })],
        devices: [stations({ status: "existing", quantity: 20, quote: "20 existing exterior stations" }), stations({ kind: "insect_monitor", name: "Interior monitors", location: "interior", status: "existing", quantity: 16, quote: "16 existing interior monitors" })],
        prices: [price("per_visit", 205, "$205 per visit")],
      }),
      null,
      deps,
      said("Rodent control twice a month at $205 per visit. 20 existing exterior stations and 16 existing interior monitors, all checked at every visit."),
    ).proposal;
    const real = ["We answer that with a rodent control route serviced twice a month: 16 interior monitors and 20 exterior bait stations, every one checked at every visit.", "Each service covers the full set of devices on its respective route.", "Checking the same set of devices each week lets us compare findings over the same interval.".replace("each week", "each time"), "We check the remaining stations until all 20 have been opened, serviced and closed.", "The City may select Alternate 1 separately if it wants to add interior trapping.", "If feeding continues at the dock 5 stations, we look closely at the dock area for gaps."];
    expect(titles(p, real)).toEqual(real.map(() => "ok"));
    // What really takes turns, or comes at another time, is still caught.
    expect(titles(p, ["Half of the stations are checked at each visit.", "A full exterior check every month", "We rotate the stations in two groups.", "This is a one-time service."])).toEqual(["A rotation is described", "Coverage doesn't match the quote", "A rotation is described", "Schedule doesn't match the quote"]);
  });
  it("typed notes still count what stands behind a place", () => {
    const counts = (t: string) => readFacts(t).flatMap((f) => (f.kind === "devices" ? [`${f.count} ${f.device}`] : f.kind === "coverage" && f.count ? [`${f.count} each`] : []));
    expect(counts("Dock 5 stations, warehouse 12 tin cats.").sort()).toEqual(["12 tin_cat", "5 station"]);
    expect(counts("Office 12 tin cats each visit.")).toContain("12 each");
    expect(counts("Warehouse 40 stations each visit.")).toContain("40 each");
  });
});

describe("what a rep could type about the site", () => {
  const all = () => offers(job(), 80).counter!.proposal;
  it("is no promise of ours", () => {
    const fine = ["We complete inspections twice a month.", "Door 3 is repainted every year.", "Building 2 is closed every weekend.", "Dock 4 is swept every week by your team.", "Trucks back into docks 3 to 9 every week.", "Line 3 runs every other week.", "A complete inspection report goes to the site contact after each visit.", "Two routes lead to the yard.", "There are two routes to the roof.", "Two groups of doors face the yard.", "Both groups of employees eat inside.", "Orkin visits twice a month.", "We walk the full perimeter at each visit."];
    for (const p of [job(), offers(job(), 20).counter!.proposal]) expect(titles(p, fine)).toEqual(fine.map(() => "ok"));
    expect(titles(all(), ["Both groups of employees eat inside.", "Two groups of doors face the yard."])).toEqual(["ok", "ok"]);
  });
  it("and what is one has to be right", () => {
    expect(titles(job(), ["Dock 4 is checked weekly.", "We service the site weekly.", "A full exterior check twice a month.", "A full exterior check at every visit."])).toEqual(["Schedule doesn't match the quote", "Schedule doesn't match the quote", "More coverage than the quote", "Can be read as more coverage"]);
    expect(titles(job(), ["A full exterior check at every visit on its own route.", "Every visit includes a full inspection of the dock doors."])).toEqual(["ok", "ok"]);
  });
});

describe("phones and tablets keep what they had", () => {
  it("in every one of these points", () => {
    pretendDesktop(false);
    const p = job();
    expect(titles(p, ["We will check Dock 4 at every service."])).toEqual(["Coverage doesn't match the quote"]);
    expect(titles(p, ["Exterior stations checked twice a month", "Both routes are reviewed together."])).toEqual(["ok", "ok"]);
    expect(termsOf(p).find((t) => t.kind === "concern")?.basis).toBe("reported");
  });
  it("but a line that a change made untrue goes, as on the desktop", () => {
    // Real OpenAI had put the rotation into a line of its own. After the deal for all of them it held up the PDF on a phone.
    pretendDesktop(false);
    const p = job();
    expect(lines(p)).toHaveLength(2);
    expect(lines(offers(p, 20).counter!.proposal)).toEqual(["We will check Dock 4 at every service."]);
  });
});

describe("a frequency nobody gave", () => {
  const NO_FREQUENCY = "Offer exterior rodent monitoring at $600 per service. There are 80 existing exterior stations. Inspect 40 per service. No initial charge.";
  const guess = () => {
    const r = applyFacts(facts({ programs: [program({ name: "Exterior Rodent Monitoring Program", services: ["rodent"], frequency: "twice_monthly", quote: "" })], devices: [stations({ status: "existing", quantity: 80, perVisit: 40, quote: "80 existing exterior stations", perVisitQuote: "Inspect 40 per service" })], prices: [price("per_visit", 600, "$600 per service")] }), null, deps, said(NO_FREQUENCY));
    r.proposal.chat = [{ id: "u", role: "user", text: NO_FREQUENCY, at: "2026-12-31T00:00:00.000Z" }, { id: "a", role: "assistant", text: "Wrote it.", at: "2026-12-31T00:00:01.000Z", assumptions: r.assumptions }];
    return r.proposal;
  };
  const note = (p: Proposal) => readinessOf({ current: true, error: null, report: matchReport(p), checks: runQC(p), blocking: [], pages: 2 }).notes.find((n) => n.id === "op_freq_given");
  it("is pointed out in the review, until it is given or changed", () => {
    const p = guess();
    expect(p.chat![1].assumptions).toContain("No schedule was given. I used twice monthly service.");
    expect(note(p)).toMatchObject({ title: "Service frequency isn’t given", text: "You didn’t say how often. The proposal says twice monthly. Tell the chat, or change it under Services.", step: 1 });
    const told = guess();
    correct(told, { programId: told.programs[0].id }, { edit: "cadence", frequency: { kind: "twice_monthly" } }, { origin: "manual", source: "" } as never);
    expect(note(told)).toBeUndefined();
    const byHand = guess();
    byHand.programs[0].frequency = { kind: "monthly" };
    expect(note(byHand)).toBeUndefined();
    expect(note(job())).toBeUndefined();
  });
  it("is given once the rep confirms it in the chat, also when nothing changes by that", () => {
    // Both real AIs assumed monthly. "Service is once a month" then changed nothing, and the note stayed.
    const tell = (words: string, f = nothing("It is already twice a month.")) => {
      const p = applyFacts(f, guess(), deps, said(words, NO_FREQUENCY)).proposal;
      p.chat = guess().chat;
      return p;
    };
    const p = tell("Service is twice a month.");
    expect(p.programs[0].frequency.kind).toBe("twice_monthly");
    expect(termsOf(p).filter((x) => x.kind === "cadence")).toMatchObject([{ source: "Service is twice a month.", state: "confirmed" }]);
    expect(note(p)).toBeUndefined();
    expect(note(tell("Service is twice a month.", nothing("Noted.", { programs: [program({ id: "p0", name: "Exterior Rodent Monitoring Program", services: ["rodent"], frequency: "twice_monthly", quote: "twice a month" })] })))).toBeUndefined();
    // Another remark is no confirmation.
    expect(note(tell("Make the opening shorter."))).toBeDefined();
  });
  it("on phones and tablets nothing is added", () => {
    pretendDesktop(false);
    expect(runQC(guess()).some((c) => c.id === "op_freq_given")).toBe(false);
  });
});

describe("the reply gives the real number of pages", () => {
  it("when it named another one", () => {
    expect(withPages("I wrote a two-page proposal built around the gap at Dock 4.", 3)).toBe("I wrote a three-page proposal built around the gap at Dock 4.");
    expect(withPages("It runs two pages, with the price last.", 3)).toBe("It runs three pages, with the price last.");
    expect(withPages("Two pages, as short as the job allows.", 1)).toBe("One page, as short as the job allows.");
    expect(withPages("The document is 2 pages long.", 4)).toBe("The document is 4 pages long.");
  });
  it("and leaves everything else alone", () => {
    for (const same of ["I wrote a two-page proposal.", "The change is on page two.", "I moved it from one page to two pages.", "Done."]) expect(withPages(same, 2)).toBe(same);
    expect(withPages("The change is on page two.", 3)).toBe("The change is on page two.");
    expect(withPages("I wrote a two-page proposal.", 0)).toBe("I wrote a two-page proposal.");
  });
});

describe("the older frequency check", () => {
  const freq = (p: Proposal) => runQC(p).find((c) => c.id === "op_freq_text")!;
  const saying = (text: string) => {
    const p = job();
    p.story = finalizeAIStory({ reply: "Done.", hero: { eyebrow: "", subtitle: "", tagline: "" }, blocks: [] } as never, p, p.document.sections.filter((s) => s.enabled), { mode: "new", request: ASK, prev: null }).story;
    p.story.blocks.splice(1, 0, { kind: "paragraph", id: "x", priority: 1, text });
    return p;
  };
  it("goes by what the words mean, like the comparison", () => {
    expect(freq(saying("Every station is still inspected once a month, and Dock 4 is seen every two weeks or so rather than once a month."))).toMatchObject({ status: "pass" });
    expect(freq(saying("We service the site weekly."))).toMatchObject({ status: "warn", detail: "“We service the site weekly.”" });
    pretendDesktop(false);
    expect(freq(saying("Dock 4 is seen every two weeks or so."))).toMatchObject({ status: "warn" });
  });
});
