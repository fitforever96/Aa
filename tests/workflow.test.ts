import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFacts } from "@/lib/composer/facts";
import { localNew } from "@/lib/composer/local";
import { db, setDB, StudioDB } from "@/lib/db";
import { dealFacts, nextStep, stageOf } from "@/lib/desktop/next";
import { pretendDesktop } from "@/lib/desktop/scope";
import type { Costs } from "@/lib/engine/profit";
import { linking, placeOf, unlinking } from "@/lib/intel/link";
import { addQuestion, getTalk, linkTalk, toSend } from "@/lib/intel/talks";
import { changeUnsent, moveUnsent, unsentAt } from "@/lib/intel/unsent";
import { compare } from "@/lib/negotiation/options";
import { draftReply, replyIssues } from "@/lib/negotiation/reply";
import { chargesOf, UNIT_CAPTION, UNIT_LABEL } from "@/lib/quote/charges";
import { commercialKey } from "@/lib/quote/key";
import { termsOf } from "@/lib/quote/ledger";
import { splitEvidence } from "@/lib/quote/read";
import { asSuggestion, researchIn, withoutResearch } from "@/lib/quote/research";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import type { Proposal } from "@/lib/types";
import { detail, facts } from "./claude";
import { settings, version } from "./helpers";

/** Fictional throughout. */
const ASK = "Proposal for Meridian Fold Demo Warehouse, a warehouse in Toledo, Ohio. Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. No initial charge.";
const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES, length: "auto" as const };
const job = (ask = ASK) => localNew(ask, [], { length: "auto" }, deps).proposal;
beforeEach(() => {
  pretendDesktop(true);
  setDB(new StudioDB(`workflow-${Math.random()}`));
});
afterEach(() => pretendDesktop(null));

describe("a research conversation belongs to one account at most", () => {
  const A = "pro_a",
    B = "pro_b";
  it.each([
    ["an unlinked question takes its words along", { talk: null, link: null, from: null }, B, { talk: "new", unsent: "along" }],
    ["words typed for A never go to B", { talk: null, link: A, from: A }, B, { talk: "new", unsent: "stays" }],
    ["also after A was unlinked", { talk: null, link: null, from: A }, B, { talk: "new", unsent: "stays" }],
    ["and they come back with A", { talk: null, link: null, from: A }, A, { talk: "new", unsent: "along" }],
    ["an open conversation without a link can get one", { talk: {}, link: null, from: null }, B, { talk: "same", unsent: "along" }],
    ["a conversation about A is not carried to B", { talk: { proposalId: A }, link: A, from: A }, B, { talk: "new", unsent: "stays" }],
    ["and back the other way", { talk: { proposalId: B }, link: B, from: null }, A, { talk: "new", unsent: "stays" }],
  ] as const)("%s", (_, view, to, plan) => expect(linking(view, to)).toEqual(plan));
  it("taking the link off a conversation starts a question of its own", () => {
    expect(unlinking({ talk: { proposalId: A } })).toEqual({ unsent: "stays" });
    expect(unlinking({ talk: null })).toEqual({ unsent: "along" });
    expect([placeOf("t1", A), placeOf(null, A), placeOf(null, null)]).toEqual(["talk:t1", "new:pro_a", "new:"]);
  });
  it("unsent words and files stay with their place, and nothing is lost", () => {
    const file = (name: string) => ({ kind: "text" as const, name, mediaType: "text/plain", data: "x" });
    changeUnsent("new:pro_a", () => ({ text: "About the gap at Dock 4", files: [file("a.txt")], from: A }));
    changeUnsent("new:pro_b", () => ({ text: "Mine", from: B }));
    expect(unsentAt("new:")).toMatchObject({ text: "", files: [], from: null });
    moveUnsent("new:pro_a", "new:pro_b", B);
    expect(unsentAt("new:pro_b")).toMatchObject({ text: "Mine\n\nAbout the gap at Dock 4", files: [{ name: "a.txt" }], from: B });
    expect(unsentAt("new:pro_a").text).toBe("");
  });
  it("what is sent is the conversation, and never the link or anything of the proposal", async () => {
    const t = await addQuestion(null, "What draws rodents to a dock?", [], "pro_meridian");
    expect((await getTalk(t.id))!.proposalId).toBe("pro_meridian");
    await linkTalk(t.id, "pro_other");
    expect((await getTalk(t.id))!.proposalId).toBe("pro_other");
    expect(await toSend((await getTalk(t.id))!.turns)).toEqual([{ role: "user", text: "What draws rodents to a dock?", attachments: [] }]);
    expect(JSON.stringify(await toSend((await getTalk(t.id))!.turns))).not.toMatch(/pro_/);
  });
});

describe("words from research stay a suggestion", () => {
  const TIP = "Rodents were reported near the compactor at many similar sites. Seal gaps wider than a quarter inch.";
  it("are marked in the message, and the app takes no finding, price or schedule from them", () => {
    const p = job(),
      message = asSuggestion(`${TIP} Weekly service at $900 per visit is common.`, "proposal");
    expect(message).toMatch(/^Add this to the proposal as a research suggestion, not as something seen on site: “/);
    expect(researchIn(message)).toContain("near the compactor");
    expect(withoutResearch(message)).toBe("Add this to the proposal as a research suggestion, not as something seen on site: ");
    expect(splitEvidence(message)).toEqual({ directions: "Add this to the proposal as a research suggestion, not as something seen on site:", evidence: "" });
    const next = applyFacts(facts({ reply: "Added it.", wording: "some", findings: ["Rodents were reported near the compactor."] }), p, deps, { request: message, earlier: [ASK], files: [], lookup: null, unreadable: false }).proposal;
    expect(termsOf(next).filter((t) => t.kind === "concern")).toEqual([]);
    expect(next.programs[0].frequency.kind).toBe("twice_monthly");
    expect(chargesOf(next).map((c) => c.cents)).toEqual([60000]);
  });
  it("can start a new proposal, with the customer marked as looked up", () => {
    const message = asSuggestion('Northline Demo Packaging makes cartons in Findlay, Ohio. It calls itself "the box people". Mice were reported in the warehouse last year.', "new");
    expect(message).toContain("'the box people'");
    const r = applyFacts(facts({ details: [detail("customer", "Northline Demo Packaging"), detail("city", "Findlay")], findings: ["Mice were reported in the warehouse."] }), null, deps, { request: message, earlier: [], files: [], lookup: null, unreadable: false });
    expect(r.proposal.customer.name).toBe("Northline Demo Packaging");
    expect(r.assumptions.join(" ")).toMatch(/Found online, so check it: .*Northline Demo Packaging/);
    expect(termsOf(r.proposal).filter((t) => t.kind === "concern")).toEqual([]);
  });
  it("phones and tablets read messages as before", () => {
    pretendDesktop(false);
    expect(splitEvidence(asSuggestion(TIP, "proposal")).directions).toContain("near the compactor");
  });
});

describe("the dashboard leads with the deal and one next step", () => {
  it("scope, schedule and price basis of the brief's proposal", () =>
    expect(dealFacts(job())).toEqual([
      { label: "Scope", value: "80 exterior bait stations", note: "40 at each service" },
      { label: "Schedule", value: "Twice monthly", note: "All 80 checked once per month" },
      { label: "Price basis", value: "$600 per service", note: "No initial charge" },
    ]));
  it("genuine monthly and project prices keep their unit", () => {
    expect(dealFacts(job("Service 40 existing exterior stations for Sample Ridge Foods in Toledo, OH, once a month at $310 per month. No setup fee."))[2].value).toBe("$310 per month");
    expect(dealFacts(job("One-time rodent station installation only for Sample Ridge Foods in Toledo, OH. Install 60 exterior bait stations for a flat $4,800 including equipment and labor. No recurring service."))[2].value).toBe("$4,800 for the project");
  });
  it("moves with what was recorded", () => {
    const p = job();
    const with_ = (x: Partial<Proposal>): Proposal => ({ ...p, ...x });
    const snapshot = { approvedAt: "2026-12-30T12:00:00.000Z", version: 1, prices: {}, key: commercialKey(p) } as never;
    const sold = { version: 1, key: commercialKey(p), at: "2026-12-30T12:00:00.000Z", versionId: "v" };
    expect([nextStep(p).label, stageOf(p)]).toEqual(["Review and send", 0]);
    expect([nextStep(with_({ status: "approved", approvedSnapshot: snapshot })).label, stageOf(with_({ status: "approved", approvedSnapshot: snapshot }))]).toEqual(["Send the proposal", 1]);
    expect([nextStep(with_({ status: "sent", approvedSnapshot: snapshot })).label, stageOf(with_({ status: "sent", approvedSnapshot: snapshot }))]).toEqual(["Record the sale", 2]);
    expect([nextStep(with_({ status: "active", sold })).label, stageOf(with_({ status: "active", sold }))]).toEqual(["Release to operations", 3]);
  });
});

describe("a price that is charged each time is per service, on every device", () => {
  it("the unit doesn't depend on the device", () => {
    const words = () => [UNIT_LABEL.visit, UNIT_LABEL.month, UNIT_LABEL.project, UNIT_CAPTION.visit];
    expect(words()).toEqual(["per service", "per month", "for the project", "Per service"]);
    pretendDesktop(false);
    expect(words()).toEqual(["per service", "per month", "for the project", "Per service"]);
  });
  it("an approval doesn't lapse because of it", () => {
    const p = job(),
      here = commercialKey(p);
    pretendDesktop(false);
    expect(commercialKey(p)).toBe(here);
  });
});

describe("a counteroffer with less coverage", () => {
  const p = (() => (pretendDesktop(true), job()))();
  const [pr] = p.programs;
  const costs: Costs = { wage: 4000, visit: { [pr.id]: { people: 1, fixed: 74, each: { [pr.equipment[0].id]: 2 } } }, supplies: { [pr.id]: { cents: 6000, per: "visit" } }, other: [{ id: "t", label: "Travel", cents: 4500, per: "visit" }], sales: { kind: "rate", pct: 15, on: "service" }, production: { kind: "none" }, target: 47.5 };
  const c = () => compare({ proposal: p, costs, items: [], samePrice: false, moves: [{ id: "m1", programId: pr.id, words: "10% off", kind: "discount", pct: 10 }], plan: { mode: "work", target: null, cents: null, pct: null, chargeId: null, devices: 20 } });
  it("the customer is told how many are checked, and the app says so when a reply leaves it out", () => {
    const { counter, keep } = c();
    expect(counter!.proposal.programs[0].equipment[0].perVisit).toBe(20);
    const reply = draftReply(c(), "counter");
    expect(reply).toMatch(/\$540 per service/);
    expect(reply).toMatch(/20 of the 80 stations/);
    expect(replyIssues(reply, counter!, keep, "10% off")).toEqual([]);
    expect(replyIssues("We can meet $540 per service. Does that work for your team?", counter!, keep, "10% off").map((i) => i.say)).toEqual(["It doesn’t say that only 20 of 80 would be checked at each service."]);
    expect(replyIssues("At $540 per month we would inspect 20 of the 80 stations at each service.", counter!, keep, "10% off").map((i) => i.say)).toEqual(["$540 isn’t charged per month."]);
    // Costs and margins never reach the customer.
    expect(replyIssues(`${reply} That keeps our margin at 47%.`, counter!, keep, "10% off").map((i) => i.say).join(" ")).toMatch(/internal/);
  });
});
void db;
