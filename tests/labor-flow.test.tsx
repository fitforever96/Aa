import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import type { FactsT } from "@/lib/ai/tasks/compose";
import type { DesignWireT } from "@/lib/ai/tasks/design";
import type { StoryOutput } from "@/lib/ai/tasks/story";
import type { AIMeta } from "@/lib/ai/meta";
import { createProposal, withStatus } from "@/lib/actions";
import { db, ensureSeeded, getSettings, publishAssumptions, restoreVersion, saveProposal, setDB, snapshotVersion, StudioDB } from "@/lib/db";
import { design } from "@/lib/design";
import { designFonts } from "@/lib/design/fonts";
import { cloneAssumptions } from "@/lib/engine/assumptions";
import { coverageOf } from "@/lib/engine/coverage";
import { setDoors } from "@/lib/engine/labor";
import { customerPriceMap, priceProgram, resolveRate } from "@/lib/engine/pricing";
import { applyMoves, pricesOf, type Move } from "@/lib/negotiation/moves";
import { compare, firstChanges, NO_PLAN } from "@/lib/negotiation/options";
import { kickoffOf } from "@/lib/ops/kickoff";
import { DesignedDocument } from "@/lib/pdf/DesignedDocument";
import { analyzePdf, type PdfjsLike } from "@/lib/pdf/qa";
import { exportConflicts, runQC } from "@/lib/qc";
import { chargesOf } from "@/lib/quote/charges";
import { applyWorkText, setTimes } from "@/lib/quote/labor";
import { adoptEdits, termsOf } from "@/lib/quote/ledger";
import { SEED_EQUIPMENT } from "@/lib/seed";
import { doorsLine } from "@/lib/writer/scope";
import { leakIn, matchReport, quoteFacts, sentenceConflict } from "@/lib/quote/match";
import { correct, openQuestion, understood, understoodStrip } from "@/lib/quote/understood";
import type { Proposal } from "@/lib/types";
import { detail, facts, nothing, pagesFor, paragraph, price, program, stations, words } from "./claude";

/** From the message to the PDF and the branch: time, doors, the initial service and what stays private. Answers are prepared, not live. */
type Answer = FactsT | StoryOutput | DesignWireT;
const calls: { path: string; body: Record<string, unknown> }[] = [];
const queue: Answer[] = [];
vi.mock("@/lib/client", async (original) => ({
  ...((await original()) as object),
  aiCall: async (path: string, body: Record<string, unknown>) => {
    calls.push({ path, body });
    const data = path === "/api/ai/design" ? pagesFor(body.pieces as Parameters<typeof pagesFor>[0], {}, body as { most: number | null; priceLater: boolean }) : queue.shift();
    if (!data) throw new Error(`Nothing prepared for ${path}`);
    return { data, meta: { provider: "direct", model: "test-model", requestId: `req_${calls.length}`, at: "2026-12-31T00:00:00.000Z", ms: 5, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, cachedTokens: 0, memory: "generic" } satisfies AIMeta };
  },
}));
import { composeTurn } from "@/lib/composer/run";

beforeEach(async () => {
  calls.length = queue.length = 0;
  const d = new StudioDB(`labor-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
const say = async (p: Proposal | null, request: string, ...answers: Answer[]) => {
  queue.push(...answers);
  const r = await composeTurn({ proposalId: p?.id ?? null, request, attachments: [], useAI: true, length: "auto" });
  expect(queue).toEqual([]);
  return r.proposal;
};
const tap = async (p: Proposal, label: RegExp) => {
  const o = openQuestion(p)?.options.find((x) => label.test(x.label));
  expect(o, `${openQuestion(p)?.text} ${label}`).toBeTruthy();
  o!.apply(p, SEED_EQUIPMENT);
  await saveProposal(p);
};
const money = (p: Proposal) => chargesOf(p).map((c) => [c.cents, c.unit]);
const strip = (p: Proposal) => understoodStrip(understood(p)).map((x) => x.label);
const finding = (f: { title: string; found: string }) => `${f.title}: ${f.found}`;
async function pdf(p: Proposal) {
  const fonts = await designFonts();
  const d = design(p, await db().assets.where("proposalId").equals(p.id).toArray(), fonts);
  const bytes = new Uint8Array(await renderToBuffer(<DesignedDocument pages={d.laid.pages} fonts={fonts} title={p.title} author="Orkin" />));
  const qa = await analyzePdf(bytes, pdfjs as unknown as PdfjsLike, { weak: [] });
  const report = matchReport(p, { pdfText: qa.text, pages: qa.pages.map((g) => g.text ?? ""), pictures: qa.pictures });
  return { text: (qa.text ?? "").replace(/\s+/g, " "), problems: report.findings.filter((f) => f.severity === "fail").map(finding) };
}

const DINER = "Monthly rodent service for Birch Street Diner in Toledo, Ohio. They have 12 exterior bait stations already. An hour and a half each service at $240 an hour, two technicians.";
const diner = facts({
  details: [detail("customer", "Birch Street Diner"), detail("city", "Toledo"), detail("state", "Ohio")],
  facility: "restaurant",
  programs: [program({ name: "Exterior Rodent Service", frequency: "monthly", technicians: 2, quote: "Monthly rodent service" })],
  devices: [stations({ status: "existing", quantity: 12, quote: "12 exterior bait stations already" })],
  // Claude got the time wrong here on purpose: the words say what it is.
  prices: [price("minutes_per_service", 60, "An hour and a half each service"), price("hourly_rate", 240, "$240 an hour")],
});
const dinerText = words([paragraph("Orkin will check the exterior bait stations every month and record what each one shows."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior service", bullets: ["Open, inspect and rebait each station."] }] }]);

const OAKS = "Proposal for The Oaks Apartments in Lansing, Michigan, 120 units. Monthly general pest service, 30 units at each service at $20 per door. Include the lobby, laundry and trash rooms, 10 minutes combined.";
const oaks = facts({
  details: [detail("customer", "The Oaks Apartments"), detail("city", "Lansing"), detail("state", "Michigan"), detail("apartments", "120", "120 units")],
  facility: "multifamily",
  programs: [program({ name: "Apartment Pest Service", services: ["general_pest"], frequency: "monthly", apartmentsPerVisit: 30, quote: "Monthly general pest service" })],
  prices: [price("price_per_door", 20, "$20 per door"), price("common_areas", 0, "Include the lobby, laundry and trash rooms", { label: "lobby, laundry, trash rooms" }), price("common_area_minutes", 10, "10 minutes combined")],
});
const oaksText = words([paragraph("Orkin will service thirty apartments every month, so every home is reached in turn."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Apartment service", bullets: ["Inspect and treat the kitchen and the bathroom."] }] }]);

describe("time per service, from the message to the PDF", () => {
  it("the app reads the time itself, prices it, and asks about the initial service", async () => {
    const p = await say(null, DINER, diner, dinerText);
    expect(p.programs[0].labor).toMatchObject({ minutes: 90 });
    expect(money(p)).toEqual([[72000, "once"], [36000, "visit"]]);
    expect(strip(p)).toEqual(expect.arrayContaining(["1 hr 30 min per service", "$360 per service", "$720 initial service"]));
    // Two people don't make it three hours, and stations that are already there cost nothing.
    expect(p.programs[0].technicians).toBe(2);
    expect(openQuestion(p)).toMatchObject({ blocking: true, text: "Initial service: 2× the regular price is $720.00. Is that right?" });
    expect(exportConflicts(runQC(p)).length + matchReport(p).findings.filter((f) => f.severity === "fail").length).toBeGreaterThan(0);
    await tap(p, /^3×/);
    expect(money(p)).toEqual([[108000, "once"], [36000, "visit"]]);
    expect(openQuestion(p)?.blocking ?? false).toBe(false);
    const f = await pdf(p);
    expect(f.problems, f.problems.join("\n")).toEqual([]);
    expect(f.text).toMatch(/\$360/);
    expect(f.text).toMatch(/\$1,080/);
    expect(f.text).toMatch(/per service/i);
    // How it came about stays with the rep.
    expect(f.text).not.toMatch(/\$240|\bhours?\b|\bminutes?\b|3\s?×|times the|margin|total/i);
  });

  it("neither the rate nor the price per door goes to the AI, and the time only as a fact", async () => {
    const p = await say(null, DINER, diner, dinerText);
    await tap(p, /^2×/);
    calls.length = 0;
    const q = await say(p, "Make it 2 hours per service", nothing("Two hours now.", { prices: [price("minutes_per_service", 120, "2 hours per service", { id: "p0_minutes_per_service" })] }));
    expect(money(q)).toEqual([[96000, "once"], [48000, "visit"]]);
    const current = JSON.stringify(calls[0].body.current);
    expect(current).toContain('"minutes_per_service"');
    expect(current).not.toMatch(/hourly_rate|price_per_door|24000|"amount":240\b/);
    // The writer never hears how long it takes.
    const wrote = await say(q, "Make the opening warmer", nothing("Warmer.", { wording: "some" }), dinerText);
    expect(JSON.stringify(calls.filter((c) => c.path === "/api/ai/story").map((c) => c.body.facts))).not.toMatch(/minute|hour|240|labor/i);
    expect(money(wrote)).toEqual(money(q));
  });

  it("without a time or a price it asks, shows a gap in the document and never $0", async () => {
    const p = await say(null, "Monthly rodent service for Birch Street Diner in Toledo, Ohio. They have 12 exterior bait stations already.", facts({ ...diner, programs: [{ ...diner.programs[0], technicians: 0 }], prices: [] }), dinerText);
    expect(money(p)).toEqual([]);
    expect(openQuestion(p)).toMatchObject({ blocking: true, text: "How long does one service take? Or tell me your price.", options: [{ label: "30 min · $105.00" }, { label: "1 hr · $210.00" }, { label: "1 hr 30 min · $315.00" }, { label: "2 hr · $420.00" }] });
    const f = await pdf(p);
    expect(f.text).toMatch(/To be confirmed/i);
    expect(f.text).not.toMatch(/\$\s?0\b/);
    expect(f.problems.join()).toContain("A service has no price yet");
    await tap(p, /^1 hr ·/);
    expect(money(p)).toEqual([[42000, "once"], [21000, "visit"]]);
  });

  it.each(["An hour and a half each service", "Half an hour each visit", "A quarter of an hour per service"])("“%s” is a time and not a share of the stations", async (time) => {
    const p = await say(null, DINER.replace("An hour and a half each service", time), facts({ ...diner, prices: [price("minutes_per_service", 1, time), diner.prices[1]] }), dinerText);
    expect(p.programs[0].labor!.minutes).toBe({ An: 90, Half: 30, A: 15 }[time.split(" ")[0]]);
    expect(p.programs[0].equipment.map((e) => [e.quantity, coverageOf(p.programs[0], e).rotates])).toEqual([[12, false]]);
  });

  it("a time nobody gave is not used", async () => {
    const p = await say(null, "Monthly rodent service for Birch Street Diner in Toledo, Ohio. They have 12 exterior bait stations already.", facts({ ...diner, programs: [{ ...diner.programs[0], technicians: 0 }], prices: [price("minutes_per_service", 45, "")] }), dinerText);
    expect(p.programs[0].labor!.minutes).toBeNull();
  });

  it.each([
    ["No setup fee.", [14000, 23000], ["zero", "zero"]],
    ["No setup fee on the exterior service.", [14000, 23000, 28000], [null, "zero"]],
    ["Waive the setup fee.", [14000, 23000], ["waived", "waived"]],
  ])("two services and “%s”", async (words_, amounts, states) => {
    const two = facts({
      details: [detail("customer", "Birch Street Diner"), detail("city", "Toledo"), detail("state", "Ohio")],
      programs: [program({ name: "Interior Rodent Service", services: ["interior_trapping"], frequency: "weekly", quote: "Interior trap service weekly" }), program({ id: "p1", name: "Exterior Rodent Service", services: ["exterior_baiting"], frequency: "monthly", quote: "Exterior station service monthly" })],
      // The AI files the fee under the first service. The words decide.
      prices: [price("per_visit", 140, "at $140 per service"), price("per_visit", 230, "at $230 per service", { program: "p1" }), price("first_service", 0, words_.replace(/\.$/, ""))],
    });
    const p = await say(null, `Proposal for Birch Street Diner in Toledo, Ohio. Interior trap service weekly at $140 per service. Exterior station service monthly at $230 per service. ${words_}`, two, dinerText);
    expect(chargesOf(p).map((c) => c.cents).sort((a, b) => a - b)).toEqual(amounts);
    expect(p.programs.map((pr) => termsOf(p).find((t) => t.kind === "initial_fee" && (t.programId == null || t.programId === pr.id))?.state ?? null)).toEqual(states);
  });

  it("a price given with the time is the price, and later changes only show the difference", async () => {
    const p = await say(null, `${DINER} Charge $300 per service. No initial charge.`, facts({ ...diner, prices: [...diner.prices, price("per_visit", 300, "$300 per service"), price("first_service", 0, "No initial charge")] }), dinerText);
    expect(money(p)).toEqual([[30000, "visit"]]);
    expect(openQuestion(p)?.id ?? "").not.toMatch(/^compare/);
    const q = await say(p, "Plan 3 hours per service", nothing("Planned three hours.", { prices: [price("minutes_per_service", 180, "3 hours per service")] }));
    expect(money(q)).toEqual([[30000, "visit"]]);
    expect(openQuestion(q)).toMatchObject({ text: expect.stringMatching(/^Your price is \$300\.00 per service\. 3 hr at \$240\.00 an hour comes to \$720\.00, \$420\.00 more\./), options: [{ label: "Keep my price" }, { label: "Use $720.00" }] });
    const r = await say(q, "Shorten the opening", nothing("Shorter.", { wording: "some" }), dinerText);
    expect(money(r)).toEqual([[30000, "visit"]]);
    const s = await say(r, "Use the calculated price", nothing("Used it."));
    expect(money(s)).toEqual([[72000, "visit"]]);
  });

  it("no initial charge stays that way when a price changes", async () => {
    const p = await say(null, `${DINER} No setup fee.`, facts({ ...diner, prices: [...diner.prices, price("first_service", 0, "No setup fee")] }), dinerText);
    const q = await say(p, "Use $250 an hour", nothing("Changed the rate.", { prices: [price("hourly_rate", 250, "$250 an hour")] }));
    expect(money(q)).toEqual([[37500, "visit"]]);
    expect(termsOf(q).find((t) => t.kind === "initial_fee")?.state).toBe("zero");
  });
});

describe("apartments, from the message to the PDF and the branch", () => {
  it("bills the doors of one service and the common areas once", async () => {
    const p = await say(null, OAKS, oaks, oaksText);
    expect(money(p)).toEqual([[127000, "once"], [63500, "visit"]]);
    expect(strip(p)).toEqual(expect.arrayContaining(["30 of 120 apartments per service", "Lobby, laundry and trash rooms", "$635 per service"]));
    await tap(p, /^2×/);
    const f = await pdf(p);
    expect(f.problems, f.problems.join("\n")).toEqual([]);
    expect(f.text).toMatch(/\$635/);
    expect(f.text).toMatch(/30 of (?:the )?120 apartments/i);
    expect(f.text).toMatch(/every 4 months/i);
    expect(f.text).toMatch(/lobby, laundry and trash rooms/i);
    expect(f.text).not.toMatch(/\$20\b|per door|\$210|10 minutes/i);
    // The branch gets the rotation that was sold and the areas, without a price.
    const branch = JSON.stringify(kickoffOf(p));
    expect(branch).toMatch(/30 of (?:the )?120 apartments/i);
    expect(branch).toMatch(/lobby, laundry and trash rooms/i);
    expect(branch).not.toMatch(/\$|210|per door/);
  });

  it("a change shows the writer which sentences it made untrue, also when the rep only spoke of a number", async () => {
    const opening = "We propose one general pest control visit each month: 30 apartments serviced in rotation, so every apartment is reached every four months.";
    const shared = "The lobby, laundry and trash rooms are serviced at every visit.";
    const p = await say(null, OAKS, oaks, words([paragraph(`${opening} ${shared}`), ...oaksText.blocks.slice(1)]));
    expect(calls.find((c) => c.path === "/api/ai/story")!.body.outdated).toEqual([]);
    const lead = p.story!.blocks.find((b) => b.kind === "paragraph")!;
    const answer = facts({ programs: [program({ id: "p0", name: p.programs[0].name, services: ["general_pest"], frequency: "monthly", apartmentsPerVisit: 40, quote: "40 units at each service" })] });
    const again = "Each month we service 40 of the 120 apartments, so every one of them is reached every three months.";
    const kept = p.story!.blocks.filter((b) => b.id !== lead.id && b.kind !== "scope").map((b) => ({ kind: "keep" as const, id: b.id! }));
    const q = await say(p, "Make it 40 units at each service instead.", answer, words([paragraph(`${again} ${shared}`, { id: lead.id }), ...kept] as StoryOutput["blocks"]));
    expect(calls.filter((c) => c.path === "/api/ai/story").at(-1)!.body.outdated).toEqual([{ id: lead.id, text: opening }]);
    expect(q.story!.blocks.find((b) => b.kind === "paragraph")).toMatchObject({ text: `${again} ${shared}` });
    expect(money(q)[1]).toEqual([83500, "visit"]);
  });

  it("a rotation with different numbers has a price for each service", async () => {
    const p = await say(null, OAKS.replace("120 units", "105 units").replace("30 units at each service", "40 units on the first service, 40 on the second and 25 on the third,"), facts({ ...oaks, details: [...oaks.details.slice(0, 3), detail("apartments", "105", "105 units")], programs: [{ ...oaks.programs[0], apartmentsPerVisit: 0 }], prices: [...oaks.prices, price("apartments_by_turn", 0, "40 units on the first service, 40 on the second and 25 on the third", { label: "40, 40, 25" })] }), oaksText);
    expect(money(p)).toEqual([[83500, "visit"], [83500, "visit"], [53500, "visit"]]);
    expect(openQuestion(p)).toMatchObject({ blocking: true, text: expect.stringMatching(/initial/i) });
    await tap(p, /No initial charge/);
    const f = await pdf(p);
    expect(f.problems, f.problems.join("\n")).toEqual([]);
    expect([/\$835/, /\$535/].every((x) => x.test(f.text))).toBe(true);
  });
});

describe("saved, reopened, approved and sold", () => {
  const made = async () => {
    const p = await createProposal({ template: "office_rodent", title: "Birch Hall" });
    p.programs[0].labor!.minutes = 90;
    await saveProposal(p);
    return p;
  };
  it("another default rate reaches new proposals only", async () => {
    const p = await made();
    const was = customerPriceMap(p);
    const version = await db().assumptionVersions.get((await getSettings()).activeAssumptionsVersionId);
    const { sampleRate: _s, ...own } = cloneAssumptions(version!.assumptions);
    void _s;
    await publishAssumptions({ ...own, laborRateCentsPerHour: 24000 }, "Hourly sell rate $240.00", "2026-12-31");
    const again = (await db().proposals.get(p.id))!;
    expect(customerPriceMap(again)).toEqual(was);
    const next = await made();
    expect([resolveRate(p).cents, resolveRate(next).cents, priceProgram(next, next.programs[0]).recurring!.finalCents]).toEqual([21000, 24000, 36000]);
  });
  it("an earlier version comes back with its time, rate and multiple", async () => {
    const p = await made();
    setTimes(p, p.programs[0], 3);
    await saveProposal(p);
    const was = customerPriceMap(p);
    await snapshotVersion(p, "v1", "");
    p.programs[0].labor!.minutes = 30;
    p.laborRateOverrideCents = 30000;
    setTimes(p, p.programs[0], 4);
    await saveProposal(p);
    expect(customerPriceMap(p)).not.toEqual(was);
    const [v] = await db().versions.where("proposalId").equals(p.id).toArray();
    expect(customerPriceMap(await restoreVersion(v.id))).toEqual(was);
  });
  it("an approved quote says when its price would no longer be the approved one", async () => {
    const p = await made();
    const a = withStatus(p, "approved");
    const state = (x: Proposal) => runQC(x).find((c) => c.id === "fin_approved")!.status;
    expect(state(a)).toBe("pass");
    a.programs[0].labor!.minutes = 120;
    expect(state(a)).toBe("fail");
  });
  it("a proposal from before keeps its price through every kind of message", async () => {
    const p = await made();
    delete p.programs[0].labor;
    delete p.programs[0].pricing.initialTimes;
    p.assumptions.laborRateCentsPerHour = 18000;
    p.programs[0].pricing.recurringOverride = { cents: 75000, locked: true, lockedAt: "2026-11-02", note: "" };
    await saveProposal(p);
    const was = customerPriceMap(p);
    const q = await say(p, "One service takes an hour", nothing("Noted.", { prices: [price("minutes_per_service", 60, "One service takes an hour")] }));
    expect(customerPriceMap(q), JSON.stringify([was, customerPriceMap(q)])).toEqual(was);
    expect(q.programs[0].labor).toMatchObject({ offered: true, minutes: 60 });
    expect(openQuestion(q)).toMatchObject({ blocking: false, options: [{ label: "Keep my price" }, { label: "Use $210.00" }] });
  });
});

describe("a negotiated price and the initial service that follows it", () => {
  const deal = async () => {
    const p = await say(null, OAKS, oaks, oaksText);
    setTimes(p, p.programs[0], 2);
    p.programs[0].pricing.additionalInitial.push({ id: "eq", label: "Equipment", description: "", amountCents: 30000, approved: true, separate: true, basis: "once", kind: "equipment" });
    await saveProposal(p);
    return p;
  };
  const lower = (p: Proposal): Move[] => [{ id: "m1", programId: p.programs[0].id, words: "$600", kind: "price", chargeId: `${p.programs[0].id}:recurring`, cents: 60000 }];
  const view = (p: Proposal, keepFirst: boolean) => compare({ proposal: p, costs: {}, items: [], samePrice: false, moves: lower(p), plan: { ...NO_PLAN, keepFirst } });
  it("shows what it does to the initial service, and keeps it when the rep says so", async () => {
    const p = await deal();
    const before = JSON.stringify(p);
    expect(firstChanges(p, lower(p), [])).toMatchObject([{ times: "2×", from: 127000, to: 120000 }]);
    expect(money(view(p, false).accept.proposal)).toEqual([[120000, "once"], [60000, "visit"], [30000, "once"]]);
    expect(money(view(p, true).accept.proposal)).toEqual([[127000, "once"], [60000, "visit"], [30000, "once"]]);
    // Nothing happened to the quote itself.
    expect(JSON.stringify(p)).toBe(before);
  });
  it("a discount is taken once, and equipment is never part of it", async () => {
    const p = await deal();
    expect(pricesOf(p).map((c) => c.cents)).toEqual([63500]);
    applyMoves(p, [{ id: "d", programId: p.programs[0].id, words: "10% off", kind: "discount", pct: 10 } as Move], []);
    expect(money(p)).toEqual([[114300, "once"], [57150, "visit"], [30000, "once"]]);
  });
  it("one amount of an unequal rotation changes alone", async () => {
    const p = await deal();
    p.property.apartmentCount = 105;
    setDoors(p.programs[0], [40, 40, 25]);
    p.programs[0].pricing.initialOverride = { cents: 0, locked: true, lockedAt: "", note: "" };
    const last = chargesOf(p).filter((c) => c.step).at(-1)!;
    applyMoves(p, [{ id: "s", programId: p.programs[0].id, words: "$500", kind: "price", chargeId: last.id, cents: 50000 }], []);
    expect(chargesOf(p).filter((c) => c.step).map((c) => c.cents)).toEqual([83500, 83500, 50000]);
  });
});

describe("what the customer never reads", () => {
  it.each(["Each visit takes 90 minutes.", "A 90-minute service every month.", "We charge $20 per apartment.", "The rate is $210 per hour.", "The first service costs twice the regular price."])("“%s” is caught", async (text) => {
    const p = await say(null, OAKS, oaks, oaksText);
    expect(leakIn(p, text)).toBeTruthy();
  });
  it.each(["We service 30 of the 120 apartments each month.", "Please give residents 24 hours notice before each service.", "Residents can return after two hours.", "The initial service is $1,270."])("“%s” is fine", async (text) => {
    const p = await say(null, OAKS, oaks, oaksText);
    expect(leakIn(p, text)).toBeNull();
  });
});

describe("sentences about the apartments are held to the quote", () => {
  const judge = async (text: string, request = OAKS, answer = oaks) => sentenceConflict(quoteFacts(await say(null, request, answer, oaksText)), text)?.title ?? null;
  it.each([
    "We will service 30 of the 120 apartments at each visit, rotating through the property so every one is reached every 4 months.",
    "Thirty apartments are serviced every month, so each home is reached every four months.",
    "Every apartment is serviced once every four months.",
    "German cockroaches were reported in 6 units.",
    "Service comes once a month.",
  ])("right: %s", async (text) => expect(await judge(text)).toBeNull());
  it.each([
    ["We will service 40 apartments at each visit.", /coverage/i],
    ["All 120 apartments are treated at every visit.", /coverage/i],
    ["Every apartment is serviced once a month.", /coverage/i],
    ["We will service 30 of the 150 apartments at each visit.", /coverage/i],
    ["Apartments are serviced every week.", /schedule|coverage/i],
  ])("wrong: %s", async (text, title) => expect(await judge(text)).toMatch(title));
});

describe("a rotation said in other words", () => {
  const judge = async (text: string) => sentenceConflict(quoteFacts(await say(null, OAKS.replace("30 units at each service", "40 units at each service"), facts({ ...oaks, programs: oaks.programs.map((x) => ({ ...x, apartmentsPerVisit: 40 })) }), oaksText)), text)?.title ?? null;
  it("lets what is right stand and catches what the change made wrong", async () => {
    const right = [
      "Each month we service 40 of the 120 apartments, so every one of them is reached every three months.", "With 120 apartments and 40 serviced at each monthly visit, three visits cover the whole property.", "The first group of 40 apartments, plus the lobby, laundry and trash rooms.", "The last 40 apartments and the shared spaces again, which completes the round of all 120.",
      "Rotation cycle: 3 months to reach all 120 apartments.", "A three-month rotation reaches every apartment.", "Each apartment is compared with its own visit three months earlier.", "Every apartment, every three months", "Each apartment is seen four times a year.", "Each of the 120 apartments gets one service every three months.",
      "Roaches were reported in 14 units on the third floor.", "The 14 apartments on the third floor are serviced first.", "The remaining 80 apartments follow in the next two months.", "At each visit we inspect that month's 40 apartments and the lobby.",
    ];
    const wrong = [
      "We propose one general pest control visit each month: 30 apartments serviced in rotation, so every apartment is reached every four months.", "With 120 apartments and 30 serviced at each monthly visit, four visits cover the whole property.", "The first group of 30 apartments, plus the lobby.", "At each visit we inspect that month's 30 apartments and the lobby.",
      "A four-month rotation reaches every apartment.", "Each apartment is compared with its own visit four months earlier.", "Every apartment, every four months", "Each apartment is seen three times a year.", "Every apartment is serviced every month.",
    ];
    const told = new Map<string, string | null>();
    for (const x of [...right, ...wrong]) told.set(x, await judge(x));
    expect(right.filter((x) => told.get(x))).toEqual([]);
    expect(wrong.filter((x) => !told.get(x))).toEqual([]);
  });
});

describe("the app's own sentence about a rotation passes its own check", () => {
  const kinds: Proposal["programs"][number]["frequency"][] = [{ kind: "weekly" }, { kind: "biweekly" }, { kind: "twice_monthly" }, { kind: "monthly" }, { kind: "bimonthly" }, { kind: "quarterly" }, { kind: "semiannual" }, { kind: "annual" }];
  it.each(kinds)("$kind", async (frequency) => {
    const p = await say(null, OAKS, oaks, oaksText);
    const pr = p.programs[0];
    pr.frequency = frequency;
    for (const [units, doors] of [[120, [30]], [105, [40, 40, 25]], [100, [30]], [120, [120]]] as const) {
      p.property.apartmentCount = units;
      setDoors(pr, [...doors]);
      const line = doorsLine(p, pr);
      expect([line, sentenceConflict(quoteFacts(p), line)?.title ?? null]).toEqual([line, null]);
    }
  });
});

describe("an initial service that costs nothing is a decision, and never a price of $0 beside it", () => {
  it.each([["zero", 0], ["waived", 0], ["included", 0]] as const)("%s, set by hand", async (state, cents) => {
    const p = await say(null, DINER, diner, dinerText);
    const q = structuredClone(p);
    correct(q, { programId: q.programs[0].id }, { edit: "setup", cents, state });
    adoptEdits(p, q);
    expect(termsOf(q).filter((t) => t.kind === "initial_fee" || (t.kind === "price" && t.phase === "initial")).map((t) => [t.kind, t.state])).toEqual([["initial_fee", state]]);
    expect(chargesOf(q).map((c) => c.cents)).toEqual([36000]);
    const f = await pdf(q);
    expect(f.problems, f.problems.join("\n")).toEqual([]);
  });
  it("$0 typed into the price of the initial service means no charge", async () => {
    const p = await say(null, DINER, diner, dinerText);
    const q = structuredClone(p);
    q.programs[0].pricing.initialOverride = { cents: 0, locked: true, lockedAt: "", note: "" };
    adoptEdits(p, q);
    expect(termsOf(q).filter((t) => t.kind === "initial_fee" || (t.kind === "price" && t.phase === "initial")).map((t) => [t.kind, t.state])).toEqual([["initial_fee", "zero"]]);
  });
});

describe("where a figure comes from", () => {
  it("quotes the rep's words until the figure is changed by hand", async () => {
    const p = await say(null, DINER, diner, dinerText);
    const time = (x: Proposal) => understood(x).flatMap((g) => g.items).find((i) => i.kind === "time")!;
    expect(time(p)).toMatchObject({ origin: "request", source: expect.stringContaining("An hour and a half each service") });
    const q = structuredClone(p);
    correct(q, time(p), { edit: "time", minutes: 120 });
    adoptEdits(p, q);
    expect(time(q)).toMatchObject({ label: "2 hr per service", origin: "editor", source: "Set by you." });
    // The rest is still in the rep's words, and the calculated price has not become a fixed one.
    expect(q.programs[0].labor!.said!.rate).toContain("$240 an hour");
    expect([q.programs[0].pricing.recurringOverride, termsOf(q).filter((t) => t.kind === "price")]).toEqual([null, []]);
    expect(money(q)).toEqual([[96000, "once"], [48000, "visit"]]);
  });
});

describe("on this device alone", () => {
  it("dictated work and typed work are read the same way", async () => {
    const p = await createProposal({ template: "office_rodent", title: "Birch Hall" });
    applyWorkText(p, "um so each service is about ninety minutes and bill it at two hundred forty dollars an hour");
    expect([p.programs[0].labor!.minutes, resolveRate(p).cents]).toEqual([90, 24000]);
  });
});
