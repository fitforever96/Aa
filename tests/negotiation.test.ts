import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { composeTurn } from "@/lib/composer/run";
import type { Costs } from "@/lib/engine/profit";
import type { NegotiationReadT } from "@/lib/ai/tasks/negotiate";
import { Body as ReadBody } from "@/lib/ai/tasks/negotiate";
import { Body as ReplyBody } from "@/lib/ai/tasks/reply";
import { compare, NO_PLAN, type Comparison, type Path } from "@/lib/negotiation/options";
import { describe as describeMove, movesFrom, type Move } from "@/lib/negotiation/moves";
import { readHere, readRequest, writeReplies } from "@/lib/negotiation/read";
import { customerTerms, draftReply, fillPrice, replyIssues, replyProblems } from "@/lib/negotiation/reply";
import { applyMoves } from "@/lib/negotiation/moves";
import { editableStory, editQuote, writeBlock } from "@/lib/composer/edit";
import { chargesOf } from "@/lib/quote/charges";
import { comparableAmounts, matchReport, quoteFacts, sentenceConflict } from "@/lib/quote/match";
import type { EquipmentItem, Proposal } from "@/lib/types";
import { A, B, C } from "./claude";
import { inUnits } from "@/lib/desktop/scope";

const $ = (n: number) => Math.round(n * 100);
let items: EquipmentItem[] = [];
beforeEach(async () => {
  const d = new StudioDB(`negotiate-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  items = await db().equipment.toArray();
});
const quote = async (request: string): Promise<Proposal> => (await composeTurn({ request, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const costsA = (p: Proposal): Costs => {
  const pr = p.programs[0];
  return { wage: $(50), visit: { [pr.id]: { people: 1, fixed: 60, each: { [pr.equipment[0].id]: 2 } } }, supplies: { [pr.id]: { cents: $(50), per: "visit" } }, sales: { kind: "rate", pct: 10, on: "service" }, production: { kind: "none" }, other: [], target: 50 };
};
const ASK = "Can you check all 120 stations at every visit for the same price?";
type Change = NegotiationReadT["changes"][number];
const change = (x: Partial<Change> & Pick<Change, "kind" | "words">): Change => ({ program: "", currentTerm: "", device: "none", deviceStatus: "not_stated", everyDeviceEachVisit: false, devicesPerVisit: 0, deviceTotal: 0, devicesAdded: 0, devicesRemoved: 0, schedule: "none", visits: 0, months: 0, amount: 0, amountPer: "not_stated", percent: 0, waived: "none", work: "", ...x });
const read = (p: Proposal, message: string, changes: Change[], more: Partial<NegotiationReadT> = {}) => movesFrom(p, { ask: "A change", changes, samePrice: false, question: "", ...more }, message);
const row = (x: Path) => {
  const s = x.profit.sums.combined;
  return { hours: s.hours, revenue: s.revenue! / 100, labor: s.groups.labor! / 100, supplies: s.groups.supplies! / 100, commission: s.groups.commission! / 100, expenses: s.expenses! / 100, profit: s.profit! / 100, margin: s.margin };
};
const askA = (p: Proposal) => read(p, ASK, [change({ kind: "coverage", program: "p0", words: "check all 120 stations at every visit", device: "exterior_bait_station", everyDeviceEachVisit: true })], { samePrice: true });

describe("more work at the same price", () => {
  it("gives the brief's three options over the same 24 visits", async () => {
    const p = await quote(A);
    const before = JSON.stringify(p);
    const r = askA(p);
    expect(r.question).toBeNull();
    expect(r.moves).toHaveLength(1);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: r.samePrice });
    expect([c.keep, c.accept, c.counter!].map(row)).toEqual([
      { hours: 72, revenue: 12000, labor: 3600, supplies: 1200, commission: 1200, expenses: 6000, profit: 6000, margin: 50 },
      { hours: 120, revenue: 12000, labor: 6000, supplies: 1200, commission: 1200, expenses: 8400, profit: 3600, margin: 30 },
      { hours: 120, revenue: 18000, labor: 6000, supplies: 1200, commission: 1800, expenses: 9000, profit: 9000, margin: 50 },
    ]);
    expect([c.keep, c.accept, c.counter!].map((x) => x.prices[0].text)).toEqual(["$500 per visit", "$500 per visit", "$750 per visit"].map(inUnits));
    expect([c.keep, c.accept, c.counter!].map((x) => x.scope[0])).toEqual(["60 of 120 stations each visit · Twice monthly", "All 120 stations every visit · Twice monthly", "All 120 stations every visit · Twice monthly"]);
    expect(c.lead.join(" ")).toBe(inUnits("Checking all 120 stations every visit adds 48 labor hours over the term. At $500 per visit, estimated profit falls by $2,400 and margin drops 20 percentage points. At $750 per visit, the expanded scope retains 50% margin."));
    expect(c.accept.why).toContain("modeled concession of $2,400 over 12 months");
    expect(c.missing).toEqual([]);
    // Looking at options changes nothing.
    expect(JSON.stringify(p)).toBe(before);
  });

  it("shows what changed in the customer's words and in the quote's", async () => {
    const p = await quote(A);
    const [m] = askA(p).moves;
    expect(m.words).toBe(ASK);
    expect(describeMove(p, m)).toMatchObject({ label: "Stations checked at each visit", from: "60 of 120", to: "All 120" });
    expect(describeMove(p, m).current).toMatch(/60 stations at the first visit each month/);
  });

  it("writes usable replies without Claude, each with only its own prices", async () => {
    const p = await quote(A);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: askA(p).moves, samePrice: true });
    const keep = draftReply(c, "keep");
    const accept = draftReply(c, "accept");
    const counter = draftReply(c, "counter");
    expect(keep).toContain(inUnits("$500 per visit"));
    expect(accept).toBe(inUnits("Yes, we can inspect all 120 exterior bait stations at every visit for $500 per visit. Everything else in the proposal stays the same."));
    expect(counter).toContain(inUnits("inspect all 120 exterior bait stations at every visit for $750 per visit"));
    expect(counter).toContain(inUnits("$500 per visit"));
    for (const [x, t] of [[c.keep, keep], [c.accept, accept], [c.counter!, counter]] as const) expect(replyProblems(t, x, c.keep, ASK), t).toEqual([]);
    for (const t of [keep, accept, counter]) expect(t).not.toMatch(/margin|profit|labor|cost|target/i);
  });
});

describe("a discount on the same work", () => {
  const TEN = "We like the plan. Could you take 10% off the price?";
  it("costs the brief's $1,080 and leaves the scope alone", async () => {
    const p = await quote(A);
    const r = read(p, TEN, [change({ kind: "discount", words: "take 10% off the price", percent: 10 })]);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: false });
    expect(row(c.accept)).toMatchObject({ hours: 72, revenue: 10800, profit: 4920 });
    expect(c.accept.profit.sums.combined.margin).toBeCloseTo(45.56, 2);
    expect(c.accept.prices[0].text).toBe(inUnits("$450 per visit"));
    expect(c.accept.scope).toEqual(c.keep.scope);
    // Nothing between today's price and theirs holds 50%, so the honest alternative is less work, and it says so.
    expect(c.counter!.mode).toBe("work");
    expect(c.counter!.scope[0]).toContain("40 of 120 stations");
    expect(c.counter!.profit.sums.combined.margin!).toBeGreaterThanOrEqual(50);
    expect(c.counter!.why).toContain("40 stations at each visit instead of 60");
    expect(c.lead.join(" ")).not.toMatch(/undefined|NaN|null/);
  });

  it("a lower margin to hold gives the smallest price that still reaches it", async () => {
    const p = await quote(A);
    const r = read(p, TEN, [change({ kind: "discount", words: "take 10% off the price", percent: 10 })]);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: false, plan: { ...NO_PLAN, mode: "margin", target: 48 } });
    expect(c.counter!.mode).toBe("margin");
    expect(c.counter!.profit.sums.combined.margin!).toBeGreaterThanOrEqual(48);
    expect(c.counter!.prices[0].cents).toBeLessThan($(500));
    expect(c.counter!.prices[0].cents).toBeGreaterThan($(450));
  });

  it("every price moves on a deal with several, and equipment stays", async () => {
    const p = await quote(C);
    const r = read(p, "Can you do 5% off?", [change({ kind: "discount", words: "5% off", percent: 5 })]);
    const c = compare({ proposal: p, costs: {}, items, moves: r.moves, samePrice: false });
    const changed = c.accept.prices.filter((x) => x.changed);
    expect(changed.length).toBeGreaterThan(1);
    expect(c.accept.prices.filter((x) => !x.changed).length).toBeGreaterThan(0);
    // Costs aren't known, so no profit is made up.
    expect(c.accept.profit.sums.combined.profit).toBeNull();
    expect(c.missing.length).toBeGreaterThan(0);
    expect(c.lead.join(" ")).toMatch(/answers are still needed before the options can be compared/);
  });
});

describe("reading the request", () => {
  it("a number that is not in the message is not used", async () => {
    const p = await quote(A);
    const r = read(p, "Could you check a few more stations each visit?", [change({ kind: "coverage", words: "check a few more stations each visit", device: "exterior_bait_station", devicesPerVisit: 90 })]);
    expect(r.moves).toEqual([]);
    expect(r.notes[0]).toContain("90");
  });
  it("words the customer never wrote are not used", async () => {
    const p = await quote(A);
    const r = read(p, "Thanks, looks good.", [change({ kind: "discount", words: "please lower the price by a lot", percent: 10 })]);
    expect(r.moves).toEqual([]);
    expect(r.notes).toHaveLength(1);
  });
  it("weekly stays weekly and is never turned into four a month", async () => {
    const p = await quote(A);
    const r = read(p, "We would rather have weekly visits.", [change({ kind: "visit_frequency", program: "p0", words: "weekly visits", schedule: "weekly" })]);
    expect(r.moves).toMatchObject([{ kind: "frequency", frequency: { kind: "weekly" } }]);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: false });
    expect(c.accept.profit.jobs[0].visits).toBe(52);
  });
  it("asks which unit is meant when an amount could be either", async () => {
    const p = await quote(A);
    const r = read(p, "Our budget is $900.", [change({ kind: "price", program: "p0", words: "Our budget is $900", amount: 900 })]);
    expect(r.moves).toEqual([]);
    expect(r.question!.text).toContain("$900");
    expect(r.question!.options.map((o) => o.label)).toEqual(["Yes, per visit", "No, per month"].map(inUnits));
    expect(r.question!.options[1].moves).toMatchObject([{ kind: "price", cents: $(450) }]);
  });
  it("the customer's own word decides which device is meant", async () => {
    const p = await quote("Proposal for Oak Street Bakery in Toledo, OH. Monthly service, $300 per visit. 30 exterior bait stations and 12 Tin Cats.");
    const route = (device: Change["device"], words: string, x: Partial<Change>) => read(p, words, [change({ kind: "device_count", program: "p0", words, device, ...x })]).moves;
    // Claude may not have a name for it: "the traps" are the Tin Cats, not the larger group.
    expect(route("other", "We only need 8 of the traps.", { deviceTotal: 8 })).toMatchObject([{ kind: "count", device: "tin_cat", count: 8 }]);
    expect(route("none", "We only need 20 of the stations.", { deviceTotal: 20 })).toMatchObject([{ kind: "count", device: "station", count: 20 }]);
    // A device that isn't on the quote is never taken for another one.
    expect(route("other", "Please add 2 fly lights.", { devicesAdded: 2 })).toMatchObject([{ kind: "add", device: "fly_light", count: 2 }]);
  });

  it("adds to what is there instead of replacing it", async () => {
    const p = await quote(A);
    const r = read(p, "Please add 20 more stations by the new dock.", [change({ kind: "device_count", program: "p0", words: "add 20 more stations by the new dock", device: "exterior_bait_station", devicesAdded: 20 })]);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: false });
    const lines = c.accept.proposal.programs[0].equipment.filter((e) => e.quantity > 0).map((e) => ({ n: e.quantity, status: e.status }));
    expect(lines).toEqual([{ n: 120, status: "existing" }, { n: 20, status: "new" }]);
  });
  it("a question that asks for no change leaves nothing to compare", async () => {
    const p = await quote(A);
    const r = read(p, "What day would you come?", []);
    expect(r.moves).toEqual([]);
  });
  it("other work and other names behave the same", async () => {
    const p = await quote(B);
    const r = read(p, "Could we do the whole job for $10,500?", [change({ kind: "price", program: "p0", words: "do the whole job for $10,500", amount: 10500, amountPer: "total" })]);
    expect(r.moves).toMatchObject([{ kind: "price", cents: $(10500) }]);
    const c = compare({ proposal: p, costs: {}, items, moves: r.moves, samePrice: false });
    expect(c.accept.prices[0].text).toBe("$10,500 for the project");
    expect(describeMove(p, r.moves[0]).from).toBe("$12,000 for the project");
  });
  it("the rep can have a plain request read on the device", async () => {
    const p = await quote(A);
    const r = readHere(p, ASK);
    expect(r.moves).toMatchObject([{ kind: "coverage", perVisit: null }]);
    expect(r.samePrice).toBe(true);
    expect(readHere(p, "Can we get 10% off?").moves).toMatchObject([{ kind: "discount", pct: 10 }]);
  });
});

describe("what Claude is given and what it may say", () => {
  const SENTINEL = { wage: 77_31, supplies: 88_47, target: 43.21 };
  const secret = (p: Proposal): Costs => ({ ...costsA(p), wage: SENTINEL.wage, supplies: { [p.programs[0].id]: { cents: SENTINEL.supplies, per: "visit" } }, target: SENTINEL.target });
  const leaked = (body: unknown) => ["7731", "77.31", "8847", "88.47", "43.21", "margin", "profit", "wage", "commission"].filter((x) => JSON.stringify(body).toLowerCase().includes(x));

  it("costs, target and margin are in neither request, and a new price is withheld", async () => {
    const p = await quote(A);
    const sent: { path: string; body: unknown }[] = [];
    let c: Comparison | null = null;
    const call = async (path: string, body: unknown) => {
      sent.push({ path, body });
      const data = path.endsWith("negotiate")
        ? { ask: "x", changes: [change({ kind: "coverage", program: "p0", words: "check all 120 stations at every visit", everyDeviceEachVisit: true })], samePrice: true, question: "" }
        : { replies: [{ path: "keep", text: "The current price of $500 per visit covers 60 stations at each visit, so all 120 are inspected every month." }, { path: "accept", text: "Yes. Our technician will open all 120 stations on both visits, still at $500 per visit." }, { path: "counter", text: "Opening all 120 stations on both monthly visits is [PRICE]. At today's $500 rate, 60 stations take turns and each one is still seen once a month. Which would you like?" }] };
      return { data: data as never, meta: null };
    };
    const { reading } = await readRequest(call, p, ASK, "customer", undefined);
    c = compare({ proposal: p, costs: secret(p), items, moves: reading.moves, samePrice: true });
    const { replies } = await writeReplies(call, p, c, ASK, "customer", undefined);
    expect(ReadBody.safeParse(sent[0].body).success).toBe(true);
    expect(ReplyBody.safeParse(sent[1].body).success).toBe(true);
    for (const s of sent) expect(leaked(s.body), s.path).toEqual([]);
    const price = c.counter!.prices[0].text;
    expect(JSON.stringify(sent[1].body)).not.toContain(price.replace(/ per visit$/, ""));
    expect(JSON.stringify(sent[1].body)).toContain("[PRICE]");
    expect(replies.counter!.why).toBeUndefined();
    expect(replies.counter!.text).toContain("[PRICE]");
    expect(fillPrice(replies.counter!.text, c.counter!)).toContain(`both monthly visits is ${price}. At today`);
  });

  it("puts the approved price into a reply that describes both schedules", async () => {
    const p = await quote(A);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: askA(p).moves, samePrice: true });
    const text = fillPrice("Opening all 120 stations on both monthly visits is [PRICE]. At today's $500 rate, 60 stations take turns and each one is still seen once a month. Which would you like?", c.counter!);
    expect(text).toBe(inUnits("Opening all 120 stations on both monthly visits is $750 per visit. At today's $500 rate, 60 stations take turns and each one is still seen once a month. Which would you like?"));
    expect(replyProblems(text, c.counter!, c.keep, ASK)).toEqual([]);
  });

  it("a reply with another amount, inside figures or a promise is not used", async () => {
    const p = await quote(A);
    const c = compare({ proposal: p, costs: costsA(p), items, moves: askA(p).moves, samePrice: true });
    const bad = (t: string) => replyProblems(t, c.counter!, c.keep, ASK).length > 0;
    expect(bad("We can do it for $700 per visit.")).toBe(true);
    expect(bad("We can do all 120 for $750 per visit, which keeps our margin healthy.")).toBe(true);
    expect(bad("We can do all 120 for $750 per visit and guarantee results.")).toBe(true);
    expect(bad("We can check 80 stations each visit for $750 per visit.")).toBe(true);
    expect(bad("We can inspect all 120 stations at every visit.")).toBe(true);
  });

  it("the terms list has the scope and price the customer already has", async () => {
    const p = await quote(A);
    const t = customerTerms(p, { handles: true }).join("\n");
    expect(t).toContain("p0 ");
    expect(t).toContain(inUnits("$500 per visit"));
    expect(t).toMatch(/60 stations at the first visit each month/);
  });
});

describe("no price for the extra work", () => {
  it("asks how long an added task takes instead of guessing", async () => {
    const p = await quote(A);
    const msg = "Can you also check the trailer yard each time?";
    const r = read(p, msg, [change({ kind: "add_work", program: "p0", words: "also check the trailer yard each time", work: "Check the trailer yard at each visit." })]);
    const before = compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: false });
    expect(before.accept.profit.sums.combined.profit).toBeNull();
    expect(before.missing.map((m) => m.field)).toEqual(["work"]);
    const timed = r.moves.map((m) => (m.kind === "work" ? { ...m, minutes: 15 } : m)) as Move[];
    const after = compare({ proposal: p, costs: costsA(p), items, moves: timed, samePrice: false });
    expect(after.missing).toEqual([]);
    expect(after.accept.change).toMatchObject({ hours: 6, profit: $(-300) });
  });
});

describe("a price that was replaced", () => {
  const stated = "Service is billed at $500 per visit for the exterior program.";
  const withLine = async () => {
    const p = await quote(A);
    const para = editableStory(p).blocks.find((b) => b.kind === "paragraph")!;
    await writeBlock(p.id, { ...para, text: stated } as never, "Paragraph");
    return (await db().proposals.get(p.id))!;
  };
  it("is taken out of the wording when a lower one is agreed", async () => {
    const p = await withLine();
    const r = await editQuote(p.id, (q, c) => applyMoves(q, readHere(p, "Take 10% off the price.").moves, c), { say: "Applied the agreed change." });
    expect(chargesOf(r.proposal)[0].cents).toBe($(450));
    expect(JSON.stringify(r.proposal.story)).not.toContain("$500");
    expect(r.turn.guards!.join(" ")).toContain("$500 per visit");
  });
  it("is caught when it is still in the document", async () => {
    const p = await withLine();
    const r = await editQuote(p.id, (q, c) => applyMoves(q, readHere(p, "Take 10% off the price.").moves, c), { say: "Applied the agreed change." });
    const old = { ...r.proposal, story: p.story };
    expect(matchReport(old).findings.some((f) => f.title === "Price that is not on the quote" && f.sentence === stated)).toBe(true);
  });
  it("may be repeated only as a comparison, and never when it is a customer's asking price or a cost", async () => {
    const p = await quote(A);
    const say = (t: string) => [...comparableAmounts(p, [t])].map((c) => c / 100);
    expect(say("The price is reduced from $550 to $500 per visit.")).toContain(550);
    expect(say("Charge $480 per visit.")).toEqual([]);
    expect(say("Their budget is $450 per visit.")).toEqual([]);
    expect(say("Our labor cost is $62 per hour.")).toEqual([]);
    expect(say("That comes to $1,000 per month and $12,000 for the year.")).toEqual([1000, 12000]);
    expect(say("That comes to $13,000 for the year.")).toEqual([]);
    const q = quoteFacts(p, new Set([$(550)]));
    expect(sentenceConflict(q, "The price is reduced from $550 to $500 per visit.")).toBeNull();
    expect(sentenceConflict(q, "Service costs $550 per visit.")?.kind).toBe("price");
  });
});

describe("replies real Claude wrote", () => {
  const compared = async () => {
    const p = await quote(A);
    const r = askA(p);
    return compare({ proposal: p, costs: costsA(p), items, moves: r.moves, samePrice: r.samePrice });
  };

  it("accepts a reply that turns the bigger option down or names the monthly cycle", async () => {
    const c = await compared();
    const good = [
      "We'd suggest keeping the current schedule rather than checking all 120 stations at every visit. At $500 per visit, twice monthly for 12 months, we inspect 60 of your 120 existing exterior bait stations at the first visit each month and the remaining 60 at the second, so every station is covered once per month. We document activity and access issues after each visit.",
      "Your current price of $500 per visit covers 60 of the 120 exterior bait stations at each of the two monthly visits, so every station is inspected and serviced once a month. That full monthly cycle keeps the whole exterior perimeter under regular review, and we document activity and access issues after every visit.",
    ];
    for (const t of good) expect(replyProblems(t, c.keep, c.keep, ASK)).toEqual([]);
  });

  it("still stops a reply that offers the bigger option at today's terms", async () => {
    const c = await compared();
    for (const t of ["We can check all 120 stations at every visit for $500 per visit, instead of 60.", "Instead of half the stations, we will inspect all 120 stations at every visit."]) expect(replyProblems(t, c.keep, c.keep, ASK).join(" ")).toMatch(/Promising more/);
  });

  it("never sends a new price back to Claude with the reason a reply was refused", async () => {
    const c = await compared();
    const x = c.counter!;
    const text = fillPrice("We can check all 120 stations weekly for [PRICE], or 45 stations for $750.", x);
    const issues = replyIssues(text, x, c.keep, ASK);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.fix).join(" ")).not.toMatch(/750/);
    expect(issues.map((i) => i.fix).join(" ")).toContain("[PRICE]");
  });
});
