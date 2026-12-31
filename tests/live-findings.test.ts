import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFacts } from "@/lib/composer/facts";
import { pretendDesktop } from "@/lib/desktop/scope";
import type { Costs } from "@/lib/engine/profit";
import { compare, type Comparison } from "@/lib/negotiation/options";
import { fillPrice, replyIssues } from "@/lib/negotiation/reply";
import { writeReplies } from "@/lib/negotiation/read";
import { tasksOf } from "@/lib/ops/tasks";
import { termsOf } from "@/lib/quote/ledger";
import { quoteFacts, sentenceConflict } from "@/lib/quote/match";
import { readFacts } from "@/lib/quote/read";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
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

describe("phones and tablets keep what they had", () => {
  it("in every one of these points", () => {
    pretendDesktop(false);
    const p = job();
    expect(titles(p, ["We will check Dock 4 at every service."])).toEqual(["Coverage doesn't match the quote"]);
    expect(termsOf(p).find((t) => t.kind === "concern")?.basis).toBe("reported");
    expect(lines(offers(p, 20).counter!.proposal)).toHaveLength(2);
  });
});
