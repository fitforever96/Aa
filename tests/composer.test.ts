import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FactsT } from "@/lib/ai/tasks/compose";
import type { DesignWireT } from "@/lib/ai/tasks/design";
import type { StoryOutput } from "@/lib/ai/tasks/story";
import { fault, type AIMeta } from "@/lib/ai/meta";
import { ensureSeeded, setDB, StudioDB, db, saveProposal, updateSettings } from "@/lib/db";
import { chargesOf } from "@/lib/quote/charges";
import { matchReport } from "@/lib/quote/match";
import { termsOf } from "@/lib/quote/ledger";
import { openQuestion, routesOf, understood, understoodStrip } from "@/lib/quote/understood";
import { priceProposal } from "@/lib/engine/pricing";
import { visitsInTerm } from "@/lib/engine/frequency";
import { coreCheck } from "@/lib/composer/changes";
import { updateSheet } from "@/lib/profit/sheet";
import type { Proposal } from "@/lib/types";
import { A, B, B2, C, D, detail, facts, factsA, factsB, factsC, factsD, nothing, pagesFor, paragraph, price, program, stations, term, words, wordsA, wordsB, wordsC } from "./claude";

/** Every request the app makes, and the answers waiting for it. */
const calls: { path: string; body: Record<string, unknown> }[] = [];
const queue: (FactsT | StoryOutput | DesignWireT | { notes: string; sources: [] } | Error | (() => Promise<unknown>))[] = [];
/** An answer that was meant for the page design, and not for the next request. */
const forPages = (x: (typeof queue)[number] | undefined) => !!x && (typeof x === "function" || x instanceof Error || "orientation" in x);

vi.mock("@/lib/client", async (original) => {
  const real = (await original()) as typeof import("@/lib/client");
  return {
    ...real,
    aiCall: async (path: string, body: Record<string, unknown>) => {
      calls.push({ path, body });
      // Pages are designed for whatever the text turned out to be, so there is always an answer for them.
      const next = path === "/api/ai/design" && !forPages(queue[0]) ? pagesFor(body.pieces as Parameters<typeof pagesFor>[0], {}, body as { most: number | null; priceLater: boolean }) : queue.shift();
      if (!next) throw new Error(`Nothing prepared for ${path}`);
      const data = typeof next === "function" ? await next() : next;
      if (data instanceof Error) throw data;
      const meta: AIMeta = { provider: "direct", model: "test-model", requestId: `req_${calls.length}`, at: "2026-12-29T00:00:00.000Z", ms: 5, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, cachedTokens: 0, memory: "generic" };
      return { data, meta };
    },
  };
});

import { AIError } from "@/lib/client";
import { composeTurn, refreshWording, REFRESH, rewriteBlock, TurnError, type TurnRequest } from "@/lib/composer/run";
import { startRefresh, stopRefresh, postponeRefresh } from "@/lib/composer/refresh";
import { applyPath } from "@/lib/negotiation/apply";
import { reasonFor } from "@/lib/writer/plan";
import { isLeftOut, writeBlock } from "@/lib/composer/edit";
import { blockPages, design } from "@/lib/design";
import { designFonts } from "@/lib/design/fonts";
import { refreshKey } from "@/lib/private";
import { inUnits } from "@/lib/desktop/scope";

beforeEach(async () => {
  calls.length = 0;
  queue.length = 0;
  const d = new StudioDB(`composer-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  await updateSettings((x) => void Object.assign(x.profile, { name: "Jordan Sample", title: "Account Manager", phone: "(313) 555-0142" }));
});

const ask = (request: string, over: Partial<TurnRequest> = {}) => composeTurn({ proposalId: null, request, attachments: [], useAI: true, length: "two_page", ...over });
async function build(request: string, ...answers: typeof queue) {
  queue.push(...answers);
  return (await ask(request)).proposal;
}
const revise = async (p: Proposal, request: string, ...answers: typeof queue) => {
  queue.push(...answers);
  return ask(request, { proposalId: p.id });
};
const money = (p: Proposal) => chargesOf(p).map((c) => [c.cents, c.unit]);
const text = (p: Proposal) => JSON.stringify(p.story?.blocks);
const labels = (p: Proposal) => understoodStrip(understood(p)).map((x) => x.label);

describe("the four example deals through the Claude path (prepared answers)", () => {
  it("A: rotating service keeps every count, price and exclusion", async () => {
    const p = await build(A, factsA, wordsA);
    expect(calls.map((c) => c.path)).toEqual(["/api/ai/compose", "/api/ai/story", "/api/ai/design"]);
    expect(p.programs).toHaveLength(1);
    expect(p.programs[0].equipment).toHaveLength(1);
    expect(p.programs[0].equipment[0]).toMatchObject({ quantity: 120, perVisit: 60, status: "existing", location: "exterior" });
    expect(p.programs[0].frequency.kind).toBe("twice_monthly");
    expect(visitsInTerm(p.programs[0].frequency, 12)).toMatchObject({ visits: 24 });
    expect(money(p)).toEqual([[50000, "visit"]]);
    expect(p.property.squareFeet).toBeNull();
    expect(labels(p)).toEqual(["120 existing stations", "60 per visit", "2 visits a month", "$500 per visit", "No setup fee"].map(inUnits));
    expect(text(p)).toContain("We will inspect 60 stations at the first visit each month and the remaining 60 at the second visit.");
    expect(text(p)).toContain("loading docks");
    expect(matchReport(p).findings.filter((f) => f.severity === "fail")).toEqual([]);
    expect(openQuestion(p)).toBeNull();
    expect(p.chat?.at(-1)).toMatchObject({ mode: "ai", guards: [], source: { provider: "direct", model: "test-model", requestIds: ["req_1", "req_2", "req_3"] } });
  });

  it("A: wrong facts and invented wording from Claude never reach the quote", async () => {
    const sloppy = facts({
      ...factsA,
      programs: [program({ frequency: "monthly", quote: "" })],
      devices: [stations({ status: "new", quantity: 60, quote: "" }), { ...stations({ quantity: 26, quote: "" }), kind: "tin_cat", name: "Tin Cat", location: "interior" }],
      prices: [price("per_visit", 500, "Charge $500 per visit"), price("first_service", 1725.6, "a setup charge of $1,725.60")],
    });
    const bad = words([
      paragraph("Rodent activity was reported near the loading docks. The program costs $1,725.60 to start and $99 per visit after that. All 120 stations are inspected at every visit. We respond within 24 hours. Our margin on this is 40%."),
      paragraph("Interior Tin Cat traps will be installed along the walls. Weekly service keeps pressure on incoming rodents."),
      paragraph("The dock doors are the places to watch."),
    ]);
    const { proposal: p, turn } = await (async () => (queue.push(sloppy, bad), ask(A)))();
    expect(p.programs[0].frequency.kind).toBe("twice_monthly");
    expect(p.programs[0].equipment).toHaveLength(1);
    expect(p.programs[0].equipment[0]).toMatchObject({ quantity: 120, perVisit: 60, status: "existing" });
    expect(money(p)).toEqual([[50000, "visit"]]);
    const t = text(p);
    for (const wrong of ["1,725", "$99", "every visit", "24 hours", "margin", "Tin Cat", "Weekly"]) expect(t).not.toContain(wrong);
    expect(t).toContain("The dock doors are the places to watch.");
    expect(turn.guards?.join(" ")).toMatch(/1,725\.60/);
    expect(matchReport(p).findings.filter((f) => f.severity === "fail")).toEqual([]);
  });

  it("B: a one-time project has one price and nothing recurring, before and after the correction", async () => {
    const p = await build(B, factsB, wordsB);
    const check = (x: Proposal) => {
      expect(money(x)).toEqual([[1200000, "project"]]);
      expect(x.programs).toHaveLength(1);
      expect(x.programs[0].chargeType).toBe("one_time");
      expect(x.programs[0].equipment).toHaveLength(1);
      expect(x.programs[0].equipment[0]).toMatchObject({ quantity: 120, status: "new", location: "exterior" });
      expect(x.property.squareFeet).toBeNull();
      expect(matchReport(x).findings.filter((f) => f.severity === "fail")).toEqual([]);
      expect(text(x)).not.toMatch(/per visit|monthly charge of|sq ft/i);
    };
    check(p);
    const { proposal: q } = await revise(p, B2, nothing("The quote already matches.", { terms: [term("no_recurring_service", "This is a one time job only"), term("no_interior", "Remove the interior traps"), term("no_site_size", "Do not include square footage"), term("installation_included", "including installation")], prices: [price("whole_job", 12000, "Total price $12,000 including installation"), price("first_service", 0, "Remove the initial setup charge")], devices: [stations({ id: "d0", quantity: 120, status: "new", quote: "Keep the 120 exterior stations" })] }), wordsB);
    check(q);
    expect(q.document.options.length).toBe("one_page");
  });

  it("C: three services keep their own schedules, units and the separate equipment charge", async () => {
    const p = await build(C, factsC, wordsC);
    expect(money(p)).toEqual([[32500, "visit"], [31000, "month"], [52500, "month"], [485000, "once"]]);
    expect(p.document.options.contractMonths).toBe(11);
    expect(p.programs.map((pr) => visitsInTerm(pr.frequency, 11).visits)).toEqual([44, 11, 11]);
    expect(priceProposal(p).map((r) => r.initial.finalCents)).toEqual([0, 0, 0]);
    expect(matchReport(p).findings.filter((f) => f.severity === "fail")).toEqual([]);
  });

  it("D: other names, numbers and phrasing work the same way", async () => {
    const p = await build(D, factsD, words([paragraph("Mice were seen along the east wall of the cold storage building. Orkin will service the exterior stations on a rotating route.")]));
    expect(p.programs[0].equipment[0]).toMatchObject({ quantity: 84, perVisit: 28, status: "existing" });
    expect(visitsInTerm(p.programs[0].frequency, 9)).toMatchObject({ visits: 27 });
    expect(p.document.options.contractMonths).toBe(9);
    expect(money(p)).toEqual([[41000, "visit"]]);
    expect(labels(p)).toEqual(["84 existing stations", "28 per visit", "3 visits a month", "$410 per visit", "No setup fee"].map(inUnits));
    expect(p.document.options.length).toBe("one_page");
  });

  it("reads the same deal when Claude's facts come back empty", async () => {
    for (const [request, names] of [[A, factsA], [D, factsD]] as const) {
      const p = await build(request, facts({ details: names.details }), words([paragraph("Orkin will service the exterior stations.")]));
      expect(p.programs[0].equipment[0].status).toBe("existing");
      expect(money(p)).toEqual([[request === A ? 50000 : 41000, "visit"]]);
    }
  });
});

describe("a deal with several services, a stated initial price and a stated discount", () => {
  const E = "1500 Sample Ridge Rd Lansing, MI 48901 Proposal for Riverbend Outpatient Center pest control. Coverage for rodents, roaches, ants, spiders, occasional invaders and flies. Comprehensive, AIM, triple guarantee. Tincat traps interior 10. Exterior bait stations 8. Equipment cost is $540. Precision pest control discounted from $188 to $176. Initial service is $905 which includes equipment. Monthly service is $176 per month. Rodent repellent monthly for $142 blended with an insecticide. Twice per year perimeter treatment $610.";
  const factsE = facts({
    details: [detail("customer", "Riverbend Outpatient Center"), detail("street", "1500 Sample Ridge Rd"), detail("city", "Lansing"), detail("state", "MI"), detail("zip", "48901")],
    facility: "healthcare",
    programs: [
      program({ id: "p0", name: "Precision Pest Control", services: ["general_pest", "german_cockroach", "ant", "fly", "rodent"], frequency: "monthly", quote: "Monthly service is $176 per month" }),
      program({ id: "p1", name: "Rodent Repellent and Insecticide Service", services: ["rodent", "exterior_pest"], frequency: "monthly", quote: "Rodent repellent monthly" }),
      program({ id: "p2", name: "Seasonal Perimeter Treatment", services: ["exterior_pest"], frequency: "semiannual", quote: "Twice per year perimeter treatment" }),
    ],
    devices: [stations({ kind: "tin_cat", name: "Tin Cat", location: "interior", quantity: 10, quote: "Tincat traps interior 10" }), stations({ quantity: 8, quote: "Exterior bait stations 8" })],
    prices: [price("first_service", 905, "Initial service is $905 which includes equipment"), price("per_month", 176, "Monthly service is $176 per month"), price("per_month", 142, "Rodent repellent monthly for $142", { program: "p1" }), price("per_visit", 610, "Twice per year perimeter treatment $610", { program: "p2" })],
    terms: [term("equipment_included", "Initial service is $905 which includes equipment")],
    title: "Commercial Pest Management Program",
    length: "full",
    guarantee: "include",
  });
  const wordsE = words([
    paragraph("Precision pest control has been discounted from $188 to $176 per month."),
    paragraph("A comparable center paid $999 last year.", { priority: 2 } as never),
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Precision pest control", bullets: ["Interior and exterior service."] }, { program: "p1", title: "Rodent repellent with insecticide", bullets: ["Repellent blended with insecticide."] }, { program: "p2", title: "Seasonal perimeter treatment", bullets: ["Applied along the foundation line."] }] },
  ]);

  it("keeps every price with its own service, and the equipment inside the initial price", async () => {
    // A street address was given, so the app looks the site up first.
    const p = await build(E, { notes: "", sources: [] }, factsE, wordsE);
    expect(chargesOf(p).map((c) => [p.programs.findIndex((x) => x.id === c.programId), c.phase, c.cents, c.unit])).toEqual([
      [0, "initial", 90500, "once"],
      [0, "recurring", 17600, "month"],
      [1, "recurring", 14200, "month"],
      [2, "recurring", 61000, "visit"],
    ]);
    expect(p.programs.map((x) => x.frequency.kind)).toEqual(["monthly", "monthly", "semiannual"]);
    expect(p.document.options.length).toBe("full");
    expect(p.document.sections.some((x) => x.type === "triple_guarantee" && x.enabled)).toBe(true);
    // A comparison the rep gave stays; an amount nobody gave does not.
    expect(text(p)).toContain("discounted from $188 to $176");
    expect(text(p)).not.toContain("$999");
    expect(p.story!.blocks.filter((b) => b.kind === "priceStrip")).toHaveLength(1);
    expect(coreCheck(p).filter((c) => !c.ok)).toEqual([]);
    const bad = matchReport(p).findings.filter((f) => f.severity === "fail");
    expect(bad, JSON.stringify(bad, null, 1)).toEqual([]);
  });
});

describe("what leaves the device", () => {
  const SECRET = "SENTINEL-7731";
  it("no internal note, cost, rate or worksheet figure is in any request, for a new proposal or a revision", async () => {
    const p = await build(A, factsA, wordsA);
    p.internalNotes = `${SECRET} floor is $441`;
    // The branch brief is internal too: its answers, questions and email never go to Claude.
    p.handoff = { released: null, answers: { branch: SECRET }, extra: [{ id: "q", text: `${SECRET}?` }], email: { subject: SECRET, body: SECRET, key: "x" }, history: [] };
    await updateSheet(p, (s) => void Object.assign(s.costs, { wage: 773101, target: 47.31, other: [{ id: "x", label: SECRET, cents: 4731, per: "once" }] }));
    await saveProposal(p);
    calls.length = 0;
    await revise(p, "Make the opening warmer", nothing("Warmer.", { wording: "some" }), words([paragraph("Thank you for walking the loading docks with us.")]));
    const target = (await db().proposals.get(p.id))!.story!.blocks.find((b) => b.kind === "callout" || b.kind === "steps" || b.kind === "paragraph")!;
    queue.push(words([paragraph("Shorter.", { id: target.id! } as never)]));
    await rewriteBlock({ proposalId: p.id, blockId: target.id!, title: "Opening", instruction: "Shorter" }).catch(() => {});
    expect(calls.length).toBeGreaterThanOrEqual(3);
    const sent = JSON.stringify(calls);
    expect(sent).not.toContain(SECRET);
    // A block's random id can hold any digits, "blk_35e4731e-…" among them. It says nothing about a cost.
    const readable = sent.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "id");
    for (const word of ["47.31", "7731", "4731", "laborRate", "rateCents", "MinutesEach", "yieldPerTech", "margin", "commission"]) expect(readable).not.toContain(word);
  });

  it("the conversation, the accepted terms and the attached files do reach Claude", async () => {
    const p = await build(A, factsA, wordsA);
    calls.length = 0;
    queue.push(nothing("Read the photo.", { wording: "some" }), words([paragraph("The photo shows the dock doors.")]));
    await ask("Mention what the photo shows", { proposalId: p.id, attachments: [{ kind: "image", name: "dock.jpg", mediaType: "image/jpeg", data: "aGVsbG8=" }, { kind: "text", name: "notes.txt", mediaType: "text/plain", data: "Dock 4 has a gap under the door." }] as never });
    for (const c of calls) {
      const sent = JSON.stringify(c.body);
      expect(sent).toContain("aGVsbG8=");
      expect(sent).toContain("Dock 4 has a gap under the door.");
      expect(sent).toContain("Create a two page rodent management proposal for Harbor Point Logistics");
    }
    expect(JSON.stringify(calls[0].body.accepted)).toMatch(/60 .*first visit/);
  });
});

describe("prices belong to the rep", () => {
  const RIVER = "Rodent program for Riverside Foods, 1234 Woodward Ave, Detroit, MI 48226. Weekly service at $350 a visit. 20 Tin Cats and 16 exterior stations.";
  const river = facts({
    details: [detail("customer", "Riverside Foods"), detail("street", "1234 Woodward Ave"), detail("city", "Detroit"), detail("state", "MI"), detail("zip", "48226")],
    programs: [program({ name: "Commercial Rodent Program", frequency: "weekly", quote: "Weekly service" })],
    devices: [{ ...stations({ quantity: 20, quote: "20 Tin Cats" }), kind: "tin_cat", name: "Tin Cat", location: "interior" }, stations({ quantity: 16, quote: "16 exterior stations" })],
    prices: [price("per_visit", 350, "$350 a visit")],
  });
  const story = words([paragraph("Activity is concentrated along the dock wall."), { kind: "callout", id: "", priority: 1, title: "Why weekly service", text: "Weekly service is needed because the dock doors open every day.", emphasis: "" }]);
  const first = async (f = river, request = RIVER) => {
    queue.push({ notes: "", sources: [] });
    return build(request, f, story);
  };

  it("keeps a stated price exactly and invents no contact details", async () => {
    const p = await first();
    expect(p.programs[0].pricing.recurringOverride).toMatchObject({ cents: 35000 });
    // Nobody mentioned an initial service, so it starts at twice the regular price and waits for the rep's yes.
    expect(money(p)).toEqual([[70000, "once"], [35000, "visit"]]);
    expect(openQuestion(p)).toMatchObject({ blocking: true, options: [{ label: "2× · $700.00" }, { label: "3× · $1,050.00" }, { label: "4× · $1,400.00" }, { label: "No initial charge" }] });
    expect([p.customer.email, p.customer.phone, p.customer.contactName]).toEqual(["", "", ""]);
    expect(p.programs[0].frequency.kind).toBe("weekly");
    expect(text(p)).toContain("Weekly service is needed");
    expect(text(p)).not.toMatch(/\$\d/);
  });

  it("refuses a price nobody gave, and asks how long the service takes instead of guessing it", async () => {
    const p = await first(river, RIVER.replace(" at $350 a visit", ""));
    expect(p.programs[0].pricing.recurringOverride).toBeNull();
    expect(p.chat?.at(-1)?.guards?.join(" ")).toMatch(/\$350(\.00)? was not in your messages/);
    expect(openQuestion(p)).toMatchObject({ blocking: true, text: "How long does one service take? Or tell me your price." });
    expect(matchReport(p).findings.map((f) => f.title)).toContain("A service has no price yet");
    // Devices and square footage never turn into a time or a price.
    expect([money(p), priceProposal(p)[0].recurring!.finalCents]).toEqual([[], null]);
  });

  it("keeps a monthly price monthly on weekly service", async () => {
    const p = await first({ ...river, prices: [price("per_month", 1200, "$1,200 a month")] }, RIVER.replace("$350 a visit", "$1,200 a month"));
    expect(money(p)).toEqual([[120000, "month"]]);
    expect(p.programs[0].frequency.kind).toBe("weekly");
  });

  it("adds a stated extra charge once", async () => {
    const p = await first({ ...river, prices: [...river.prices, price("extra_once", 480, "door sweeps for $480", { label: "Door sweeps" })] }, `${RIVER} Add door sweeps for $480.`);
    expect(p.programs[0].pricing.additionalInitial.map((l) => [l.label, l.amountCents])).toEqual([["Door sweeps", 48000]]);
    expect(money(p)).toEqual([[70000, "once"], [35000, "visit"], [48000, "once"]]);
    expect(coreCheck(p).filter((c) => !c.ok).map((c) => c.item)).toEqual([]);
  });

  it("null, zero and waived stay different", async () => {
    const quiet = await first();
    const zero = await first(river, `${RIVER} No setup fee.`);
    const waived = await first(river, `${RIVER} Waive the setup fee.`);
    const setup = (p: Proposal) => termsOf(p).find((t) => t.kind === "initial_fee")?.state ?? null;
    expect([setup(quiet), setup(zero), setup(waived)]).toEqual([null, "zero", "waived"]);
    expect(quiet.programs[0].pricing).toMatchObject({ initialOverride: null, initialTimes: { times: 2, by: "default" } });
    expect(zero.programs[0].pricing.initialOverride?.assumed).toBeFalsy();
    // A round trip through a revision that touches something else keeps all three.
    for (const [p, state] of [[quiet, null], [zero, "zero"], [waived, "waived"]] as const) {
      const { proposal } = await revise(p, "Make it $360 a visit", nothing("Updated the price.", { prices: [price("per_visit", 360, "$360 a visit", { id: "p0_recurring" })] }));
      expect(setup(proposal)).toBe(state);
      // Only the initial service nobody ruled out follows the new price.
      expect(money(proposal)).toEqual([...(state ? [] : [[72000, "once"]]), [36000, "visit"]]);
    }
  });
});

describe("revisions change only what was asked", () => {
  const start = () => build(A, factsA, wordsA);

  it("a price change needs one request and keeps every sentence", async () => {
    const p = await start();
    calls.length = 0;
    const { proposal: q, turn } = await revise(p, "Change the price to $465 per visit", nothing("The price is now $465 per visit.", { prices: [price("per_visit", 465, "$465 per visit", { id: "p0_recurring" })] }));
    expect(calls.map((c) => c.path)).toEqual(["/api/ai/compose"]);
    expect(money(q)).toEqual([[46500, "visit"]]);
    expect(turn.changes).toEqual([inUnits("Exterior Rodent Program · recurring price: $500.00 per visit → $465.00 per visit")]);
    expect(q.story?.blocks.filter((b) => b.kind !== "priceStrip")).toEqual(p.story?.blocks.filter((b) => b.kind !== "priceStrip"));
    expect(q.quote).toMatchObject({ version: 2 });
  });

  it("the app works out a discount, whatever Claude says", async () => {
    const p = await start();
    const { proposal: q } = await revise(p, "Take 10% off", nothing("Done.", { prices: [price("per_visit", 455, "10% off", { id: "p0_recurring" })] }));
    expect(money(q)).toEqual([[45000, "visit"]]);
  });

  it("a wording request leaves the deal alone even when Claude returns changed facts", async () => {
    const p = await start();
    const { proposal: q, turn } = await revise(p, "Rewrite the opening paragraph so it is more direct.", facts({ reply: "Rewrote it.", wording: "some", programs: [program({ frequency: "monthly" })], devices: [stations({ id: "d0", quantity: 60 })], prices: [price("per_visit", 450, "")] }), { ...wordsA, reply: "The opening is more direct.", blocks: wordsA.blocks.map((b, i) => (i === 1 ? paragraph("Rodents are active near the loading docks. Orkin will service the exterior stations twice a month and report what each visit finds.") : b)) });
    expect(money(q)).toEqual(money(p));
    expect(q.programs).toEqual(p.programs);
    expect(turn.text).toBe("The opening is more direct.");
    expect(text(q)).toContain("report what each visit finds");
    // Every block is new here, so the pages are arranged again as well.
    expect(turn.changes).toEqual(["Proposal text updated", "Pages designed again"]);
    expect(q.quote).toEqual(p.quote);
  });

  it("a customer's request is shown, never applied", async () => {
    const p = await start();
    const { proposal: q, turn } = await revise(p, "Can you check all 120 stations at every visit for the same price?", nothing("They are asking for every station at every visit.", { devices: [stations({ id: "d0", quantity: 120, perVisit: 0, status: "existing", quote: "all 120 stations", perVisitQuote: "check all 120 stations at every visit" })] }));
    expect(q.programs).toEqual(p.programs);
    expect(turn.ask).toContain("all 120 stations");
    expect(q.quote).toEqual(p.quote);
  });

  it("pasted correspondence is evidence, not a direction", async () => {
    const p = await start();
    const mail = "They sent this, what do you think?\n\nFrom: Pat Example\nSent: Monday\nSubject: Price\nWe can only do $400 per visit and need weekly service.";
    const { proposal: q } = await revise(p, mail, nothing("They want $400 per visit and weekly service.", { prices: [price("per_visit", 400, "$400 per visit", { id: "p0_recurring" })], programs: [program({ frequency: "weekly", quote: "need weekly service" })] }));
    expect(money(q)).toEqual([[50000, "visit"]]);
    expect(q.programs[0].frequency.kind).toBe("twice_monthly");
  });

  it("changing one service leaves the others exactly as they were", async () => {
    const p = await build(C, factsC, wordsC);
    const { proposal: q } = await revise(p, "Raise the drain service to $560 per month", nothing("Raised it.", { prices: [price("per_month", 560, "$560 per month", { id: "p2_recurring", program: "p2" })] }));
    expect(money(q)).toEqual([[32500, "visit"], [31000, "month"], [56000, "month"], [485000, "once"]]);
    expect(q.programs.slice(0, 2)).toEqual(p.programs.slice(0, 2));
  });

  it("expanded coverage rewrites the scope line and every sentence that contradicted it", async () => {
    const p = await start();
    const { proposal: q, turn } = await revise(p, "Inspect all 120 stations at every visit. Price is $750 per visit.", facts({ reply: "Updated coverage and price.", wording: "some", devices: [stations({ id: "d0", quantity: 120, perVisit: 0, status: "existing", quote: "all 120 stations at every visit", perVisitQuote: "all 120 stations at every visit" })], prices: [price("per_visit", 750, "$750 per visit", { id: "p0_recurring" })] }), { ...wordsA, blocks: wordsA.blocks });
    expect(q.programs[0].equipment[0].servicedFraction ?? 1).toBe(1);
    expect(money(q)).toEqual([[75000, "visit"]]);
    expect(text(q)).not.toMatch(/60 stations/);
    expect(turn.guards?.join(" ")).toMatch(/60 stations/);
    expect(matchReport(q).findings.filter((f) => f.severity === "fail")).toEqual([]);
  });
});

describe("failures, retries and late answers", () => {
  const down = () => new AIError(fault("overloaded", "", "req_x"));

  it("a failed wording step saves nothing and a retry repeats only that step", async () => {
    const p = await build(A, factsA, wordsA);
    calls.length = 0;
    queue.push(facts({ reply: "Weekly now.", wording: "some", programs: [program({ frequency: "weekly", quote: "Make it weekly" })] }), down());
    const failed = await ask("Make it weekly", { proposalId: p.id, turnId: "turn_x" }).catch((e: TurnError) => e);
    expect(failed).toBeInstanceOf(TurnError);
    const e = failed as TurnError;
    expect(e.fault).toMatchObject({ kind: "overloaded", requestId: "req_x" });
    expect(await db().proposals.get(p.id)).toEqual(p);
    expect(await db().versions.where("proposalId").equals(p.id).count()).toBe(0);
    queue.push(wordsA);
    const { proposal: q } = await ask("Make it weekly", { proposalId: p.id, turnId: "turn_x", resume: e.resume });
    expect(calls.map((c) => c.path)).toEqual(["/api/ai/compose", "/api/ai/story", "/api/ai/story", "/api/ai/design"]);
    expect(q.programs[0].frequency.kind).toBe("weekly");
    // The same request arriving once more changes nothing and costs nothing.
    calls.length = 0;
    const again = await ask("Make it weekly", { proposalId: p.id, turnId: "turn_x" });
    expect(calls).toEqual([]);
    expect(again.proposal.updatedAt).toBe(q.updatedAt);
  });

  it("an answer for an older version is not applied", async () => {
    const p = await build(A, factsA, wordsA);
    queue.push(async () => {
      const now = structuredClone((await db().proposals.get(p.id))!);
      now.customer.contactName = "Edited meanwhile";
      now.updatedAt = "2026-12-29T23:59:59.000Z";
      await db().proposals.put(now);
      return nothing("New price.", { prices: [price("per_visit", 465, "$465 per visit", { id: "p0_recurring" })] });
    });
    await expect(ask("Change the price to $465 per visit", { proposalId: p.id })).rejects.toThrow(/changed while/);
    const now = (await db().proposals.get(p.id))!;
    expect(now.customer.contactName).toBe("Edited meanwhile");
    expect(money(now)).toEqual([[50000, "visit"]]);
  });

  it("never writes with the offline engine when Claude fails", async () => {
    queue.push(down());
    await expect(ask(A)).rejects.toBeInstanceOf(TurnError);
    expect(await db().proposals.count()).toBe(0);
  });

  it("looks things up only for a street address or on request, and never when research is off", async () => {
    await build(A, factsA, wordsA);
    expect(calls.some((c) => c.path === "/api/ai/lookup")).toBe(false);
    calls.length = 0;
    const street = A.replace("a warehouse in Detroit, MI", "a warehouse at 100 Sample St, Detroit, MI 48226");
    await build(street, { notes: "Warehouse", sources: [] }, factsA, wordsA);
    expect(calls[0].path).toBe("/api/ai/lookup");
    calls.length = 0;
    await db().settings.update("settings", { "ai.researchEnabled": false });
    await build(street, factsA, wordsA);
    expect(calls.some((c) => c.path === "/api/ai/lookup")).toBe(false);
  });
});

describe("one section at a time", () => {
  it("rewrites that block and nothing else, and undo restores it", async () => {
    const p = await build(A, factsA, wordsA);
    const target = p.story!.blocks.find((b) => b.kind === "callout")!;
    queue.push(words([{ kind: "callout", id: target.id!, priority: 1, title: "Why two visits a month", text: "Dock traffic changes every week, so the exterior route is checked twice a month.", emphasis: "" }], { reply: "Shortened it." }));
    const { proposal: q, turn } = await rewriteBlock({ proposalId: p.id, blockId: target.id!, title: "Why two visits a month", instruction: "Shorter" });
    expect(q.story!.blocks.map((b) => b.id)).toEqual(p.story!.blocks.map((b) => b.id));
    expect(q.story!.blocks.filter((b, i) => JSON.stringify(b) !== JSON.stringify(p.story!.blocks[i])).map((b) => b.id)).toEqual([target.id]);
    expect(q.programs).toEqual(p.programs);
    expect(q.quote).toEqual(p.quote);
    const { restoreVersion } = await import("@/lib/db");
    await restoreVersion(turn.beforeVersionId!);
    expect((await db().proposals.get(p.id))!.story).toEqual(p.story);
  });

  it("a section the page design left out comes back onto the pages once the rep works on it", async () => {
    const p = await build(A, factsA, wordsA);
    const target = p.story!.blocks.find((b) => b.kind === "callout")!;
    const hidden = structuredClone(p);
    hidden.design!.plan = { ...hidden.design!.plan, leftOut: [target.id!], pages: hidden.design!.plan.pages.map((g) => ({ ...g, bands: g.bands.map((b) => b.map((c) => ({ ...c, ids: c.ids.filter((id) => id !== target.id) })).filter((c) => c.ids.length)).filter((b) => b.length) })) };
    const saved = await saveProposal(hidden);
    expect(isLeftOut(saved, target.id)).toBe(true);
    const wording = { ...target, text: "The route is checked twice a month because dock traffic changes every week." } as typeof target;
    const byHand = await writeBlock(saved.id, wording, "Why two visits a month");
    expect(isLeftOut(byHand.proposal, target.id)).toBe(false);
    const again = await saveProposal({ ...structuredClone(byHand.proposal), design: hidden.design });
    queue.push(words([{ kind: "callout", id: target.id!, priority: 1, title: "Why two visits a month", text: "Two visits keep pace with the docks.", emphasis: "" }], { reply: "Shorter." }));
    const { proposal: q } = await rewriteBlock({ proposalId: again.id, blockId: target.id!, title: "Why two visits a month", instruction: "Shorter" });
    expect(isLeftOut(q, target.id)).toBe(false);
    expect(blockPages(design(q, [], await designFonts())).get(target.id!)).toBeGreaterThan(0);
  });

  it("a locked block survives a full rewrite word for word", async () => {
    const p = await build(A, factsA, wordsA);
    const locked = structuredClone(p);
    const target = locked.story!.blocks.find((b) => b.kind === "callout")!;
    target.locked = true;
    const saved = await saveProposal(locked);
    const { proposal: q } = await revise(saved, "Rewrite everything in a warmer tone", nothing("Rewrote it.", { wording: "all" }), words([paragraph("A different opening about the loading docks."), { kind: "callout", id: target.id!, priority: 1, title: "Changed", text: "Changed.", emphasis: "" }]));
    expect(q.story!.blocks.find((b) => b.id === target.id)).toEqual(target);
    await expect(rewriteBlock({ proposalId: q.id, blockId: target.id!, title: "x", instruction: "Shorter" })).rejects.toThrow(/locked/);
  });
});

describe("the heading over the reason for a schedule", () => {
  const why = (p: Proposal) => p.programs.map((pr) => reasonFor(p, pr)?.title);

  it("names the schedule once, in words a person would use", async () => {
    expect(why(await build(D, factsD, wordsA))).toEqual(["Why three visits a month"]);
    const p = await build(C, factsC, wordsC);
    expect(why(p)).toEqual(["Why Rodent Service has four visits a month", "Why Fly Light Service is monthly", "Why Drain Service is monthly"]);
    p.programs[1].name = "Monthly Exterior Pest Control";
    expect(why(p)[1]).toBe("Why Exterior Pest Control is monthly");
  });
});

describe("a count nobody gave", () => {
  const guess = [stations({ quantity: 20, perVisit: 0, quote: "", perVisitQuote: "" })];

  it("is not guessed for equipment the rep has already priced, and the rep is asked for it", async () => {
    const { proposal: p, turn } = await (async () => {
      queue.push({ ...factsC, devices: guess }, wordsC);
      return ask(C);
    })();
    expect(p.programs.flatMap((x) => x.equipment)).toEqual([]);
    expect(turn.guards?.join(" ")).toMatch(/not how many devices it covers/);
    // The time it was written can contain any number.
    expect(JSON.stringify({ ...p.story, updatedAt: "" })).not.toMatch(/\b20\b/);
  });

  it("is a labeled suggestion for a bare request", async () => {
    const vague = "Rodent proposal for Maple Row Foods in Toledo, OH. Mice near receiving. $285 per month.";
    queue.push(facts({ details: [detail("customer", "Maple Row Foods"), detail("city", "Toledo"), detail("state", "OH")], findings: ["Mice near receiving."], programs: [program({ frequency: "monthly", quote: "" })], devices: guess, prices: [price("per_month", 285, "$285 per month")] }), wordsA);
    const { proposal: p, turn } = await ask(vague);
    expect(p.programs.flatMap((x) => x.equipment.map((e) => e.quantity))).toEqual([20]);
    expect(turn.assumptions?.join(" ")).toMatch(/Suggested devices, not stated by you: 20/);
  });
});

describe("devices keep the rep's words from the request to the quote", () => {
  const E = "Two page proposal for Maple Row Foods, a food production plant in Toledo, OH. Mice were reported near receiving. Weekly service. 24 exterior bait stations and 18 interior glue boards, all already on site, all checked at every visit. $310 per visit for 12 months, no setup fee.";
  /** The exact list real Claude gave for this request. */
  const boards = { id: "", program: "p0", kind: "other", name: "Interior glue boards", location: "interior", status: "existing", quantity: 18, perVisit: 0, quote: "18 interior glue boards", perVisitQuote: "all checked at every visit" } as const;
  const factsE = (over: Partial<(typeof factsA)["devices"][number]> = {}) =>
    facts({
      details: [detail("customer", "Maple Row Foods"), detail("city", "Toledo"), detail("state", "OH")],
      facility: "large_industrial",
      findings: ["Mice were reported near receiving."],
      programs: [program({ name: "Weekly Rodent Control Program", services: ["rodent", "exterior_baiting", "interior_trapping"], frequency: "weekly", quote: "Weekly service." })],
      devices: [stations({ status: "existing", quantity: 24, quote: "24 exterior bait stations", perVisitQuote: "all checked at every visit" }), { ...boards, ...over }],
      prices: [price("per_visit", 310, "$310 per visit"), price("first_service", 0, "no setup fee")],
      terms: [term("agreement_months", "for 12 months", { value: 12 })],
      length: "two_page",
    });
  const wordsE = words([paragraph("Mice were reported near receiving at Maple Row Foods. Every week we check the 24 exterior bait stations and the 18 interior glue boards already on site."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Weekly service", bullets: ["Open and check each device."] }] }]);
  const devices = (p: Proposal) => p.programs[0].equipment.map((e) => [e.quantity, e.name, e.status]);

  it("glue boards stay existing glue boards, however Claude files them", async () => {
    for (const over of [{}, { kind: "insect_monitor" as const }, { name: "Glue board" }]) {
      const p = await build(E, factsE(over), wordsE);
      expect(devices(p)).toEqual([[24, "Exterior rodent bait station", "existing"], [18, "Interior glue boards", "existing"]]);
      expect(matchReport(p).findings.filter((f) => f.severity === "fail").map((f) => f.title)).toEqual([]);
      expect(labels(p).join(" ")).toMatch(/18 existing glue boards/);
      expect(text(p)).not.toMatch(/insect monitor/i);
      const story = calls.findLast((c) => c.path === "/api/ai/story")!.body as { facts: { programs: { devices: { what: string; alreadyOnSite: number }[] }[] } };
      expect(story.facts.programs[0].devices.map((d) => [d.what, d.alreadyOnSite])).toEqual([["exterior bait stations", 24], ["interior glue boards", 18]]);
    }
  });

  it("a later change to the boards changes that line", async () => {
    const p = await build(E, factsE(), wordsE);
    const { proposal: q } = await revise(p, "Make it 22 glue boards.", nothing("Changed the count.", { devices: [{ ...boards, id: "d1", quantity: 22, quote: "22 glue boards", perVisitQuote: "" }], wording: "some" }), wordsE);
    expect(devices(q)).toEqual([[24, "Exterior rodent bait station", "existing"], [22, "Interior glue boards", "existing"]]);
  });

  it("inside monitors and outside stations, as a rep types it", async () => {
    const p = await build("Packaging plant. Quality manager reported mice near receiving. 14 inside monitors. 18 outside stations. Equipment $840. Twice a month at $215 a visit. Make it customer facing.", facts({
      details: [detail("property_type", "Packaging plant", "Packaging plant")],
      findings: ["The quality manager reported mice near receiving."],
      programs: [program({ name: "Rodent Service", frequency: "twice_monthly", quote: "Twice a month" })],
      devices: [{ ...boards, kind: "insect_monitor", name: "Interior monitors", status: "not_stated", quantity: 14, quote: "14 inside monitors", perVisitQuote: "" }, stations({ quantity: 18, quote: "18 outside stations" })],
      prices: [price("per_visit", 215, "Twice a month at $215 a visit"), price("equipment_once", 840, "Equipment $840", { label: "Equipment" })],
    }), wordsA);
    expect(p.programs[0].equipment.map((e) => [e.quantity, e.name])).toEqual([[14, "Interior monitors"], [18, "Exterior rodent bait station"]]);
    expect(money(p)).toEqual([[43000, "once"], [21500, "visit"], [84000, "once"]]);
  });
});

describe("the wording follows a negotiated change by itself", () => {
  /** A: 60 stations per visit become all 120, as the Negotiation Assistant applies it. */
  const agreed = async () => {
    const p = await build(A, factsA, wordsA);
    const r = await applyPath(p, [{ id: "m1", programId: p.programs[0].id, words: "check all 120 stations at every visit", kind: "coverage", device: routesOf(p.programs[0])[0].key, perVisit: null }], p.updatedAt);
    calls.length = 0;
    return r.proposal;
  };
  const fresh = words([paragraph("Rodent activity was reported near the loading docks, so all 120 stations are now checked at each visit.")], { reply: "The opening now matches the full route." });
  const marker = async (id: string) => !!(await db().meta.get(refreshKey(id)));

  it("goes straight to the text: no facts are read again, and the deal stays as agreed", async () => {
    const p = await agreed();
    queue.push(fresh);
    const { proposal: next, turn } = await refreshWording({ proposalId: p.id });
    expect(calls.map((c) => c.path).filter((x) => x !== "/api/ai/design")).toEqual(["/api/ai/story"]);
    expect(calls[0].body).toMatchObject({ mode: "revise", request: REFRESH });
    expect(text(next)).toContain("all 120 stations are now checked at each visit");
    expect(money(next)).toEqual(money(p));
    expect(routesOf(next.programs[0])[0].coverage.groups).toEqual([120]);
    expect(next.quote).toEqual(p.quote);
    // One reply, without words the rep never typed.
    expect(next.chat!.slice(p.chat!.length)).toEqual([turn]);
    expect(turn).toMatchObject({ role: "assistant", mode: "ai", text: "The opening now matches the full route." });
    expect(turn.beforeVersionId).toBeTruthy();
  });

  it("a change made while Claude writes is kept, and Claude writes again for that version", async () => {
    const p = await agreed();
    const seen: Proposal[] = [];
    queue.push(async () => {
      await saveProposal({ ...(await db().proposals.get(p.id))!, title: "Renamed by hand" });
      return fresh;
    }, fresh);
    await startRefresh(p.id, { onStored: (x) => void seen.push(x) });
    const now = (await db().proposals.get(p.id))!;
    expect(now.title).toBe("Renamed by hand");
    expect(text(now)).toContain("all 120 stations are now checked at each visit");
    expect(calls.filter((c) => c.path === "/api/ai/story")).toHaveLength(2);
    expect(seen).toHaveLength(1);
    await vi.waitFor(async () => expect(await marker(p.id)).toBe(false));
  });

  it("stopped: nothing is saved. Failed: the deal stays, and it is remembered for the next try", async () => {
    const p = await agreed();
    queue.push(async () => {
      stopRefresh(p.id);
      return fresh;
    });
    await startRefresh(p.id);
    expect((await db().proposals.get(p.id))!.updatedAt).toBe(p.updatedAt);
    await vi.waitFor(async () => expect(await marker(p.id)).toBe(false));

    queue.length = 0;
    queue.push(new AIError(fault("network")));
    await startRefresh(p.id);
    expect((await db().proposals.get(p.id))!.updatedAt).toBe(p.updatedAt);
    expect(await marker(p.id)).toBe(true);
    queue.push(fresh);
    await startRefresh(p.id);
    expect(text((await db().proposals.get(p.id))!)).toContain("all 120 stations are now checked at each visit");
    postponeRefresh(p.id);
    await vi.waitFor(async () => expect(await marker(p.id)).toBe(true));
  });
});
