import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import type { FactsT } from "@/lib/ai/tasks/compose";
import type { DesignWireT } from "@/lib/ai/tasks/design";
import type { StoryOutput } from "@/lib/ai/tasks/story";
import { fault, type AIMeta } from "@/lib/ai/meta";
import { db, ensureSeeded, saveProposal, setDB, StudioDB } from "@/lib/db";
import { blockPages, design } from "@/lib/design";
import { designFonts } from "@/lib/design/fonts";
import { DesignedDocument } from "@/lib/pdf/DesignedDocument";
import { analyzePdf, type PdfjsLike } from "@/lib/pdf/qa";
import { exportConflicts, runQC } from "@/lib/qc";
import { chargesOf } from "@/lib/quote/charges";
import { blockers, matchReport } from "@/lib/quote/match";
import { coverageOf } from "@/lib/engine/coverage";
import { commercialKey } from "@/lib/quote/key";
import { totalsFor } from "@/lib/quote/totals";
import { confirmPrice, correct, openQuestion, understood } from "@/lib/quote/understood";
import { priceProposal } from "@/lib/engine/pricing";
import type { Proposal } from "@/lib/types";
import { detail, facts, nothing, pagesFor, paragraph, price, program, stations, term, words } from "./claude";

/**
 * Conversations the way a rep types them, answered by prepared replies in the shape Claude gives. They
 * check what the app does with an answer: which facts count, what stays, and what the finished PDF says.
 */
type Answer = FactsT | StoryOutput | DesignWireT | Error;
const calls: { path: string; body: Record<string, unknown> }[] = [];
const queue: Answer[] = [];
const forPages = (x: Answer | undefined) => !!x && (x instanceof Error || "orientation" in x);

vi.mock("@/lib/client", async (original) => {
  const real = (await original()) as typeof import("@/lib/client");
  return {
    ...real,
    aiCall: async (path: string, body: Record<string, unknown>) => {
      calls.push({ path, body });
      const data = path === "/api/ai/design" && !forPages(queue[0]) ? pagesFor(body.pieces as Parameters<typeof pagesFor>[0], {}, body as { most: number | null; priceLater: boolean }) : queue.shift();
      if (!data) throw new Error(`Nothing prepared for ${path}`);
      if (data instanceof Error) throw data;
      const meta: AIMeta = { provider: "direct", model: "test-model", requestId: `req_${calls.length}`, at: "2026-12-29T00:00:00.000Z", ms: 5, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, cachedTokens: 0, memory: "generic" };
      return { data, meta };
    },
  };
});

import { AIError } from "@/lib/client";
import { pagesNamed } from "@/lib/composer/pages";
import { composeTurn, TurnError, type PreparedAttachment } from "@/lib/composer/run";
import { PDFDocument } from "pdf-lib";
import { inUnits } from "@/lib/desktop/scope";

beforeEach(async () => {
  calls.length = 0;
  queue.length = 0;
  const d = new StudioDB(`conversation-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});

const say = async (p: Proposal | null, request: string, ...answers: Answer[]) => {
  queue.push(...answers);
  const r = await composeTurn({ proposalId: p?.id ?? null, request, attachments: [], useAI: true, length: "auto" });
  expect(queue, `answers nobody asked for after: ${request}`).toEqual([]);
  await noFirst(r.proposal);
  return r;
};
/**
 * These conversations are about other things, so the rep answers the one question about the initial service
 * with "No initial charge". What happens with the other answers is in labor.test.tsx.
 */
async function noFirst(p: Proposal) {
  const open = priceProposal(p).filter((r) => r.recurring && r.initial.basis === "times" && !r.initial.confirmed);
  for (const r of open) confirmPrice(r.programId, "initial", 0)(p);
  if (open.length) await saveProposal(p);
}
const money = (p: Proposal) => chargesOf(p).map((c) => [c.cents, c.unit]);
const heard = (p: Proposal) => understood(p).flatMap((g) => g.items);
const BY = { origin: "editor" as const, source: "Corrected by you." };
const asked = (path: string) => calls.filter((c) => c.path === `/api/ai/${path}`);

/** The PDF the customer would get, read back from the file. */
async function pdf(p: Proposal) {
  const fonts = await designFonts();
  const assets = await db().assets.where("proposalId").equals(p.id).toArray();
  const d = design(p, assets, fonts);
  const bytes = new Uint8Array(await renderToBuffer(<DesignedDocument pages={d.laid.pages} fonts={fonts} title={p.title} author="Orkin" />));
  const qa = await analyzePdf(bytes, pdfjs as unknown as PdfjsLike, { weak: [] });
  const pages = qa.pages.map((g) => g.text ?? "");
  const report = matchReport(p, { pdfText: qa.text, pages, pictures: qa.pictures });
  return { pages, text: qa.text ?? "", problems: report.findings.filter((f) => f.severity === "fail").map((f) => `${f.title}: ${f.found}`) };
}
const times = (text: string, amount: string) => text.split(amount).length - 1;

describe("a packaging plant in shorthand", () => {
  const first = "Packaging plant. Quality manager reported mice near receiving. 16 inside monitors. 20 outside stations. Equipment $900. Twice a month at $205 a visit. Make it customer facing.";
  const read = facts({
    details: [detail("property_type", "Packaging plant"), detail("audience", "Quality manager", "Quality manager reported mice near receiving")],
    facility: "large_industrial",
    findings: ["Mice were reported near receiving."],
    programs: [program({ name: "Rodent Management Program", frequency: "twice_monthly", quote: "Twice a month" })],
    devices: [stations({ kind: "other", name: "Inside monitor", location: "interior", quantity: 16, quote: "16 inside monitors" }), stations({ quantity: 20, quote: "20 outside stations" })],
    prices: [price("per_visit", 205, "Twice a month at $205 a visit"), price("equipment_once", 900, "Equipment $900", { label: "Equipment" })],
    title: "Gold Medal Rodent Program",
  });
  const text = words([
    paragraph("Your quality manager reported mice near receiving. Orkin will check the interior monitors and the exterior stations twice a month and record what each one shows."),
    { kind: "steps", id: "", priority: 2, title: "What each visit covers", items: [{ title: "Receiving first", body: "The monitors nearest receiving are read before the rest of the route." }, { title: "Then the exterior", body: "Stations are opened, checked and secured." }] },
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Rodent service", bullets: ["Read every monitor and record captures by location.", "Open and check each exterior station."] }] },
  ]);
  const start = async () => (await say(null, first, read, text)).proposal;

  it("keeps every count and price, and never adds a program name", async () => {
    const p = await start();
    expect(money(p)).toEqual([[20500, "visit"], [90000, "once"]]);
    expect(p.programs[0].equipment.map((e) => [e.quantity, e.location])).toEqual([[16, "interior"], [20, "exterior"]]);
    expect([p.title, ...p.programs.map((x) => x.name)].join()).not.toMatch(/gold medal/i);
    const items = heard(p).map((u) => u.label).join(" | ");
    expect(items).toContain("Packaging plant");
    expect(items).toMatch(/Quality manager/i);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.text).not.toMatch(/gold medal|total/i);
  });

  it("the next message adds one light, replaces the rate once, and shows no totals", async () => {
    const p = await start();
    const { proposal: q } = await say(
      p,
      "add one fly light $290 for equipment. actually make service $185 per visit. DO NOT do any totals.",
      facts({ reply: "Added the fly light and changed the rate.", wording: "some", devices: [stations({ kind: "insect_light_trap", name: "Fly light", location: "interior", status: "new", quantity: 1, quote: "add one fly light" })], prices: [price("equipment_once", 290, "one fly light $290 for equipment", { label: "Fly light" }), price("per_visit", 185, "make service $185 per visit", { id: "p0_recurring" })], terms: [term("no_totals", "DO NOT do any totals")] }),
      { ...text, blocks: text.blocks.map((b) => ({ ...b })) },
    );
    expect(money(q)).toEqual([[18500, "visit"], [90000, "once"], [29000, "once"]]);
    expect(q.document.options.show).toEqual({ noTotals: true });
    // The app still knows the sums. The customer doesn't see them.
    expect(totalsFor(q, ["monthly", "one_time"]).list.map((t) => t.cents)).toEqual([37000, 119000]);
    const f = await pdf(q);
    expect(f.problems).toEqual([]);
    expect([times(f.text, "$185"), times(f.text, "$900"), times(f.text, "$290"), times(f.text, "$205")]).toEqual([1, 1, 1, 0]);
    expect(f.text).not.toMatch(/\$1,190|\$370|total/i);

    const before = commercialKey(q);
    const { proposal: r } = await say(q, "Elaborate a little on rodent control", nothing("I added detail on rodent control.", { wording: "some" }), { ...text, reply: "I added detail on rodent control.", blocks: [...text.blocks, { kind: "callout", id: "", priority: 2, title: "Why receiving matters", text: "Every pallet passes through receiving, so it is the first place a mouse can enter and the first place we look.", emphasis: "" }] });
    expect(commercialKey(r)).toBe(before);
    expect(r.document.options.show).toEqual({ noTotals: true });
    const g = await pdf(r);
    expect(g.problems).toEqual([]);
    expect(g.text).toContain("Every pallet passes through receiving");
    expect([times(g.text, "$185"), times(g.text, "$900"), times(g.text, "$290")]).toEqual([1, 1, 1]);
  });
});

describe("the finished PDF, read back", () => {
  const read = facts({
    details: [detail("customer", "Willow Bend Foods"), detail("city", "Dayton"), detail("state", "Ohio"), detail("property_type", "Food production plant", "a food production plant")],
    programs: [program({ id: "p0", name: "Interior Rodent and Fly Light Service", services: ["rodent", "interior_trapping", "fly"], frequency: "visits_per_month", visits: 4, quote: "Interior service four times a month" }), program({ id: "p1", name: "Exterior Rodent Station Service", services: ["rodent", "exterior_baiting"], frequency: "monthly", quote: "Exterior service once a month" })],
    devices: [stations({ kind: "tin_cat", name: "Interior traps", location: "interior", quantity: 26, quote: "26 interior traps" }), stations({ program: "p1", name: "Exterior stations", quantity: 24, quote: "24 exterior stations" }), stations({ kind: "insect_light_trap", name: "Fly lights", location: "interior", quantity: 5, quote: "5 fly lights" })],
    prices: [price("per_visit", 345, "$345 per visit"), price("per_visit", 250, "$250 per visit", { program: "p1" })],
  });
  const text = words([
    paragraph("We service the interior traps and fly lights four times a month and the exterior stations once a month."),
    { kind: "heading", id: "", priority: 1, title: "Exterior stations", accent: "", lead: "" },
    paragraph("Each station stands where rodents run along the wall."),
    { kind: "heading", id: "", priority: 1, title: "Traps, fly lights and exterior stations", accent: "", lead: "" },
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior Rodent and Fly Light Service", bullets: ["Each trap is checked, cleaned and reset, with captures recorded by location."] }, { program: "p1", title: "Exterior Rodent Station Service", bullets: ["Each station is opened, inspected, cleaned and rebaited as needed."] }] },
  ]);
  it("a heading that names several devices is not read into the line below it, and a wrong count is still found", async () => {
    const { proposal: p } = await say(null, "Proposal for Willow Bend Foods, a food production plant in Dayton, Ohio. 26 interior traps, 24 exterior stations and 5 fly lights. Interior service four times a month at $345 per visit. Exterior service once a month at $250 per visit.", read, text);
    const f = await pdf(p);
    expect(f.text.replace(/\s+/g, " ")).toMatch(/Traps, fly lights and exterior stations .{0,80}all 26 interior traps at every visit/i);
    expect(f.problems).toEqual([]);
    const wrong = matchReport(p, { pdfText: `${f.text} Orkin will check all 40 exterior stations at every visit.` });
    expect(blockers(wrong).map((x) => x.found).join()).toContain("40 exterior stations");
  });
});

describe("a little more on one subject", () => {
  // The pieces and their lengths are those of a real conversation that went from three pages to six.
  const read = facts({
    details: [detail("property_type", "Packaging plant")],
    facility: "large_industrial",
    findings: ["Mice were reported near receiving."],
    programs: [program({ name: "Rodent Monitoring and Control", frequency: "twice_monthly", quote: "Twice a month" })],
    devices: [stations({ kind: "other", name: "Interior monitor", location: "interior", quantity: 18, quote: "18 inside monitors" }), stations({ quantity: 24, quote: "24 outside stations" }), stations({ kind: "insect_light_trap", name: "Fly light", location: "interior", status: "new", quantity: 1, quote: "one new fly light" })],
    prices: [price("per_visit", 215, "Twice a month at $215 a visit"), price("equipment_once", 940, "Equipment $940", { label: "Equipment" }), price("equipment_once", 280, "one new fly light $280", { label: "Fly light" })],
  });
  const heading = (title: string, accent = "") => ({ kind: "heading" as const, id: "", priority: 1 as const, title, accent, lead: "" });
  const text = words([
    heading("Mice reported at receiving", "Twice-monthly monitoring and control"),
    paragraph("Your quality manager reported mouse activity near receiving. We answer it with a twice-monthly rodent program: 24 exterior bait stations around the building and 18 interior monitors inside, every one inspected and serviced at every visit. We also install one new fly light at an interior location agreed with your team. Each visit ends with a visit log, so your team can see whether the reported activity is rising, falling or moving."),
    heading("Starting from the receiving area"),
    paragraph("Receiving is where pallets, cartons and open doors meet the outside, so it is where we begin each visit. The exterior bait stations are there to intercept mice before they reach the building. The interior monitors tell us whether activity is already inside and where. Read together, the two show whether the concern stays at receiving or spreads further into the plant."),
    { kind: "darkColumns", id: "", priority: 2, title: "How A.I.M. applies at receiving", columns: [{ title: "Assess", body: "We inspect the receiving area and its doors for signs such as droppings, gnaw marks and gaps a mouse can use. We also check every monitor and station for activity." }, { title: "Implement", body: "We service the devices and select any treatment according to observed conditions and product labels. Conditions your team can correct go into the visit log." }, { title: "Monitor", body: "Each visit compares the monitors and stations with the last log. A shift in where activity appears tells us whether the plan needs to change." }] },
    { kind: "note", id: "", priority: 3, text: "In plain terms, Integrated Pest Management means finding why mice are at receiving, correcting that where possible, then using the right device or product." },
    { kind: "callout", id: "", priority: 2, title: "Catching a change early", text: "The first visit of the month records what the devices show. The second one checks whether activity near receiving has dropped, held or moved since then.", emphasis: "Each visit log becomes the baseline for the next one." },
    heading("What each visit covers"),
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Rodent Monitoring and Control", bullets: ["Receiving is inspected first at every visit, given the reported mouse activity there.", "Exterior bait stations are checked for activity, bait condition and damage; interior monitors are checked so any capture or sign can be traced to its location.", "The fly light goes in at an interior location agreed with your team, and what it catches is noted in the visit log.", "Any treatment is selected according to observed conditions and product labels."] }] },
    heading("The visit log"),
    { kind: "checks", id: "", priority: 2, title: "What the visit log records", items: [{ title: "Where we checked", body: "Each monitor and station inspected, along with the areas we looked at around receiving." }, { title: "What we found", body: "Activity or signs at each device, so a change from one visit to the next is easy to see." }, { title: "What the site still has to fix", body: "Openings, conditions or damaged devices that your team needs to address." }] },
    paragraph("When the visit log names a condition, such as a door gap at receiving, your team assigns and closes the fix. At the next visit we check the nearby monitors and stations again. That shows whether the correction made a difference, and it gives your quality manager a dated record from the report to the result."),
  ]);
  const more = [
    heading("When a device shows activity"),
    paragraph("Mice can pass through very small gaps, and they tend to travel along walls and edges rather than across open floor. In a packaging plant, pallets, cartons and stored materials near receiving can give them cover and nesting material. That is why we read each monitor and station by its location: one sign on its own says little, while signs at neighboring devices can point to a route or an entry."),
    { kind: "steps" as const, id: "", priority: 2 as const, title: "What we do at a device with activity", items: [{ title: "Record the device", body: "We note which monitor or station showed activity and what it showed, such as a capture, feeding or droppings." }, { title: "Look around it", body: "We inspect the nearby walls, doors and stored materials for droppings, gnaw marks and gaps that can explain the activity." }, { title: "Service the device", body: "We service it and select any treatment according to observed conditions and product labels." }, { title: "Name the cause", body: "Openings or conditions your team can correct go into the visit log with their location." }, { title: "Compare next time", body: "The following visit checks the same device and its neighbors, so a single sign can be told apart from a pattern." }] },
  ];

  it("doesn't double the document, and Claude arranges the pages once more", async () => {
    const fonts = await designFonts();
    const p = (await say(null, "Packaging plant. Quality manager reported mice near receiving. 18 inside monitors. 24 outside stations. one new fly light $280. Equipment $940. Twice a month at $215 a visit. No totals.", read, text)).proposal;
    const units = design(p, [], fonts).units;
    const of = (kind: string) => units.filter((u) => u.kind === kind).map((u) => u.id);
    const [intro, start, log] = of("paragraph");
    const col = (width: number, tone: "plain" | "panel" | "inverse", ...ids: string[]) => ({ width, tone, ids });
    p.design = {
      ...p.design!,
      source: "ai",
      plan: {
        orientation: "portrait", backdrop: "#F6F4EF", ink: "#17181A", accent: "#C8102E", highlight: "#C8102E", face: "Lato", titleScale: 3, coverPhoto: "", leftOut: [],
        pages: [
          { label: "", inverse: false, bands: [[col(100, "inverse", "cover")], [col(100, "plain", intro)], [col(100, "plain", start)]] },
          { label: "Each visit", inverse: false, bands: [[col(100, "plain", ...of("columns"))], [col(100, "plain", ...of("note"))], [col(56, "plain", ...of("scope")), col(44, "panel", ...of("callout"), ...of("devices"))]] },
          { label: "Investment", inverse: false, bands: [[col(100, "plain", ...of("checks"))], [col(100, "plain", log)], [col(100, "panel", ...of("prices"))], [col(100, "plain", ...of("terms"))], [col(100, "inverse", ...of("next"))]] },
        ],
      },
    };
    await db().proposals.put(p);
    const before = design(p, [], fonts).laid;
    expect(before.pages).toHaveLength(3);

    calls.length = 0;
    const same = p.story!.blocks.filter((b) => !b.role || b.role === "scope").map((b) => ({ kind: "keep" as const, id: b.id! }));
    const { proposal: q } = await say(p, "Elaborate a little on rodent control", nothing("I added detail on rodent control.", { wording: "some" }), { ...text, reply: "I added detail on rodent control.", blocks: [...same.slice(0, 4), ...more, ...same.slice(4)] });
    expect(asked("design")).not.toHaveLength(0);
    // With the pages it had, the new section takes one page more. Larger type doesn't stretch it to six.
    const kept = design({ ...q, design: p.design }, [], fonts).laid;
    expect(kept.pages.length).toBeLessThanOrEqual(4);
    expect(kept.pages.flatMap((g) => g.ids).length).toBeGreaterThan(before.pages.flatMap((g) => g.ids).length);
  });
});

describe("a solar site for the owners", () => {
  const first = "Solar site. 104 existing stations, 52 each visit, other half next visit. Two visits per month. $415 each visit. No setup. Explain it to ownership.";
  const read = facts({
    details: [detail("property_type", "Solar site"), detail("audience", "Ownership", "Explain it to ownership")],
    facility: "exterior_only",
    programs: [program({ frequency: "twice_monthly", quote: "Two visits per month" })],
    devices: [stations({ status: "existing", quantity: 104, perVisit: 52, quote: "104 existing stations", perVisitQuote: "52 each visit, other half next visit" })],
    prices: [price("per_visit", 415, "$415 each visit"), price("first_service", 0, "No setup")],
  });
  const text = words([
    paragraph("Orkin will service the exterior stations that are already on site. Half are checked at each visit, so every station is checked once a month."),
    { kind: "callout", id: "", priority: 2, title: "What ownership gets", text: "One record that shows when each station was last checked and what was found there.", emphasis: "" },
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station service", bullets: ["Open each station that is due, check it and secure it."] }] },
  ]);
  const start = async () => (await say(null, first, read, text)).proposal;

  it("covers every station once a month and sells no equipment", async () => {
    const p = await start();
    expect(money(p)).toEqual([[41500, "visit"]]);
    expect(p.programs[0].equipment[0]).toMatchObject({ quantity: 104, perVisit: 52, status: "existing", billable: false });
    expect(p.reader).toMatchObject({ audience: "Ownership" });
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.text).not.toMatch(/new stations?|equipment charge of|install/i);
  });

  it("two pages, white, no price on page one: the look changes, the deal doesn't", async () => {
    const p = await start();
    const was = commercialKey(p);
    calls.length = 0;
    const { proposal: q } = await say(p, "Keep it two pages. No price on page one. White background, black text, Orkin red, no fancy illustrations.", nothing("Two pages, with the price on page two.", { length: "two_page", wording: "some", terms: [term("price_after_page_one", "No price on page one"), term("look", "White background, black text, Orkin red, no fancy illustrations", { text: "White background, black text, Orkin red, no fancy illustrations" })] }), text);
    expect(commercialKey(q)).toBe(was);
    expect(q.document.options).toMatchObject({ length: "two_page", layout: "designed", show: { priceLater: true } });
    const sent = asked("design")[0].body as { most: number; priceLater: boolean; wishes: string[] };
    expect(sent).toMatchObject({ most: 2, priceLater: true });
    expect(sent.wishes.join()).toContain("White background");
    expect(JSON.stringify(sent)).not.toMatch(/\$\s?\d|\b415\b/);
    const f = await pdf(q);
    expect(f.problems).toEqual([]);
    expect(f.pages.length).toBeLessThanOrEqual(2);
    expect(f.pages[0]).not.toMatch(/\$\d/);
    expect(f.pages.at(-1)).toContain("$415");
  });

  it("more stations per visit than the rotation needs is asked about, not guessed", async () => {
    const p = await start();
    const { proposal: q, turn } = await say(p, "Change 52 to 54 per visit", nothing("Changed it to 54 per visit.", { devices: [stations({ id: "d0", status: "existing", quantity: 104, perVisit: 54, quote: "", perVisitQuote: "Change 52 to 54 per visit" })] }));
    const open = [openQuestion(q)?.text, ...(turn.questions ?? [])].join(" ");
    const held = matchReport(q).findings.filter((f) => f.severity === "fail").map((f) => f.title).join(" ");
    expect(`${open} ${held}`).toMatch(/104|rotation|overlap|every station/i);
    expect(q.programs[0].equipment[0].quantity).toBe(104);
  });
});

describe("a stop-by-stop answer to a route that doesn't divide", () => {
  const start = async () => {
    const p = (await say(null, "Solar site. 104 existing stations, 52 each visit, other half next visit. Two visits per month. $415 each visit. No setup.", facts({ details: [detail("property_type", "Solar site")], facility: "exterior_only", programs: [program({ frequency: "twice_monthly", quote: "Two visits per month" })], devices: [stations({ status: "existing", quantity: 104, perVisit: 52, quote: "104 existing stations", perVisitQuote: "52 each visit, other half next visit" })], prices: [price("per_visit", 415, "$415 each visit"), price("first_service", 0, "No setup")] }), words([paragraph("Orkin will service the exterior stations that are already on site."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station service", bullets: ["Open each station that is due, check it and secure it."] }] }]))).proposal;
    return (await say(p, "Change 52 to 54 per visit", nothing("Changed it to 54 per visit.", { devices: [stations({ id: "d0", status: "existing", quantity: 104, perVisit: 54, quote: "", perVisitQuote: "Change 52 to 54 per visit" })] }))).proposal;
  };
  const catalog = async () => db().equipment.toArray();

  it.each([
    [/then the last 50/, [54, 50], /54 stations at the first visit each month and the remaining 50 at the second/],
    [/4 checked twice/, [54, 54], /All 104 are reached once a month, and 4 of them twice/],
    [/^52 at each visit/, [52, 52], /52 stations at the first visit each month and the remaining 52/],
  ])("%s settles it, and the document says exactly that", async (label, groups, sentence) => {
    const p = await start();
    const q = openQuestion(p)!;
    expect(q.blocking).toBe(true);
    q.options.find((o) => label.test(o.label))!.apply(p, await catalog());
    expect(openQuestion(p)?.id).not.toBe("coverage");
    const e = p.programs[0].equipment[0];
    expect([e.quantity, coverageOf(p.programs[0], e).groups]).toEqual([104, groups]);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.text.replace(/\s+/g, " ")).toMatch(sentence);
  });
});

describe("a full price list in one message", () => {
  const first = "Food plant in Dayton. 30 interior traps, 26 exterior stations, 4 fly lights. Four visits a month at $385. Monthly exterior $270 during one of those visits. Equipment is $1,240 plus three fly lights at $620 each and a $310 sconce. Installation is included.";
  const read = facts({
    details: [detail("city", "Dayton"), detail("property_type", "Food plant")],
    facility: "large_industrial",
    programs: [program({ id: "p0", name: "Interior Service", frequency: "visits_per_month", visits: 4, quote: "Four visits a month" }), program({ id: "p1", name: "Exterior Service", services: ["exterior_baiting"], frequency: "monthly", quote: "Monthly exterior" })],
    devices: [stations({ program: "p0", kind: "other", name: "Interior trap", location: "interior", quantity: 30, quote: "30 interior traps" }), stations({ program: "p1", quantity: 26, quote: "26 exterior stations" }), stations({ program: "p0", kind: "insect_light_trap", name: "Fly light", location: "interior", quantity: 4, quote: "4 fly lights" })],
    // Claude's own reading of the unit is wrong here on purpose: the words say what $385 is for.
    prices: [price("per_month", 385, "Four visits a month at $385"), price("per_visit", 270, "Monthly exterior $270", { program: "p1" }), price("equipment_once", 1240, "Equipment is $1,240", { label: "Equipment", program: "p0" }), price("equipment_each", 620, "three fly lights at $620 each", { label: "Fly lights", program: "p0" }), price("equipment_once", 310, "a $310 sconce", { label: "Decorative sconce", program: "p0" })],
    terms: [term("installation_included", "Installation is included")],
  });
  const text = words([
    paragraph("Orkin will service the interior four times a month and the exterior once a month."),
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior service", bullets: ["Check every interior trap and fly light."] }, { program: "p1", title: "Exterior service", bullets: ["Open and check each exterior station."] }] },
  ]);
  const start = async () => (await say(null, first, read, text)).proposal;

  it("lists every item once, does the sums itself and never mixes up what each price is for", async () => {
    const p = await start();
    expect(money(p)).toEqual([[38500, "visit"], [27000, "visit"], [124000, "once"], [186000, "once"], [31000, "once"]]);
    expect(totalsFor(p, ["monthly", "one_time"]).list.map((t) => t.cents)).toEqual([181000, 341000]);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(["$385", "$270", "$1,240", "$1,860", "$310"].map((x) => times(f.text, x))).toEqual([1, 1, 1, 1, 1]);
    expect(f.text).toMatch(/\$620 each/);
    expect(f.text).not.toMatch(/\$1,540|\$1,810|\$3,410/);
  });

  it("a correction changes only the line it names", async () => {
    const p = await start();
    const was = p.programs.map((x) => x.pricing.additionalInitial.map((l) => l.id));
    const { proposal: q } = await say(p, "Actually equipment is $1,190", nothing("Changed the equipment price.", { prices: [price("equipment_once", 1190, "equipment is $1,190", { id: "p0_add_initial_0", label: "Equipment", program: "p0" })] }));
    expect(money(q)).toEqual([[38500, "visit"], [27000, "visit"], [119000, "once"], [186000, "once"], [31000, "once"]]);
    expect(q.programs.map((x) => x.pricing.additionalInitial.map((l) => l.id))).toEqual(was);
    const { proposal: r } = await say(q, "make the fly lights $600 each", nothing("Changed the fly lights.", { prices: [price("equipment_each", 600, "the fly lights $600 each", { program: "p0", label: "Fly lights" })] }));
    expect(money(r).map((x) => x[0])).toEqual([38500, 27000, 119000, 180000, 31000]);
    const { proposal: s } = await say(r, "take the sconce out", nothing("Took the sconce out.", { removed: [{ id: "p0_add_initial_2", quote: "take the sconce out" }] }));
    expect(money(s).map((x) => x[0])).toEqual([38500, 27000, 119000, 180000]);
    expect((await pdf(s)).problems).toEqual([]);
  });

  it("the monthly total and the equipment total are printed when they are asked for", async () => {
    const p = await start();
    const { proposal: q } = await say(p, "Show the monthly total and the equipment total", nothing("Added both totals.", { terms: [term("show_totals", "Show the monthly total", { text: "monthly" }), term("show_totals", "the equipment total", { text: "one-time" })] }));
    expect(commercialKey(q)).toBe(commercialKey(p));
    const f = await pdf(q);
    expect(f.problems).toEqual([]);
    expect([times(f.text, "$1,810"), times(f.text, "$3,410"), times(f.text, "$21,720")]).toEqual([1, 1, 0]);
  });
});

describe("a price that can be read two ways", () => {
  it("is asked about once, and the answer settles it", async () => {
    const { proposal: p, turn } = await say(null, "Warehouse. 40 existing exterior stations. Two visits a month, $500. No setup.", facts({ details: [detail("property_type", "Warehouse")], facility: "warehouse", programs: [program({ frequency: "twice_monthly", quote: "Two visits a month" })], devices: [stations({ status: "existing", quantity: 40, quote: "40 existing exterior stations" })], prices: [price("per_month", 500, "Two visits a month, $500"), price("first_service", 0, "No setup")] }), words([paragraph("Orkin will check the exterior stations twice a month."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station service", bullets: ["Open, check and secure each station."] }] }]));
    const q = openQuestion(p)!;
    expect(q.text).toMatch(new RegExp(inUnits("\\$500(?:\\.00)? per visit or per month")));
    expect(turn.questions ?? []).toEqual([]);
    expect(blockers(matchReport(p)).map((f) => f.title)).toContain("A price needs a decision");
    q.options.find((o) => o.label === "Per month")!.apply(p, await db().equipment.toArray());
    expect(money(p)).toEqual([[50000, "month"]]);
    expect((await pdf(p)).problems).toEqual([]);
  });
});

describe("two locations", () => {
  const first = "Two locations. One clinic and one warehouse. $260 per month at each. Same monthly exterior service. No all location total.";
  const read = facts({
    details: [detail("property_type", "Clinic and warehouse")],
    facility: "campus",
    programs: [program({ id: "p0", name: "Clinic Exterior Service", services: ["exterior_pest"], frequency: "monthly", quote: "Same monthly exterior service" }), program({ id: "p1", name: "Warehouse Exterior Service", services: ["exterior_pest"], frequency: "monthly", quote: "Same monthly exterior service" })],
    prices: [price("per_month", 260, "$260 per month at each", { program: "p0" }), price("per_month", 260, "$260 per month at each", { program: "p1" })],
    terms: [term("no_totals", "No all location total")],
  });
  const text = words([
    paragraph("Orkin will service the exterior of the clinic and of the warehouse once a month."),
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Clinic", bullets: ["Inspect entrances and the building perimeter."] }, { program: "p1", title: "Warehouse", bullets: ["Inspect dock doors and the building perimeter."] }] },
  ]);

  it("keeps both prices, adds nothing up and stays outside", async () => {
    const { proposal: p } = await say(null, first, read, text);
    expect(money(p)).toEqual([[26000, "month"], [26000, "month"]]);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect([times(f.text, "$260"), times(f.text, "$520")]).toEqual([2, 0]);
    expect(f.text).not.toMatch(/interior/i);
  });

  it("an agreement nobody attached is asked for, never made up", async () => {
    const { proposal: p } = await say(null, first, read, text);
    const { proposal: q, turn } = await say(p, "Make page two shorter and put the agreement last", nothing("Shortened page two.", { wording: "some", terms: [term("agreement_last", "put the agreement last")] }), text);
    expect(commercialKey(q)).toBe(commercialKey(p));
    expect([turn.text, ...(turn.questions ?? []), ...(turn.assumptions ?? [])].join(" ")).toMatch(/agreement/i);
    const f = await pdf(q);
    expect(f.problems).toEqual([]);
    expect(f.text).not.toMatch(/terms and conditions|hereby|signature/i);
  });
});

describe("an agreement the rep supplies", () => {
  const read = () => facts({ details: [detail("property_type", "Warehouse")], facility: "warehouse", programs: [program({ frequency: "monthly", quote: "Monthly" })], devices: [stations({ status: "existing", quantity: 30, quote: "30 existing exterior stations" })], prices: [price("per_visit", 140, "$140 per visit"), price("first_service", 0, "No setup fee")] });
  const text = () => words([paragraph("Orkin will check the exterior stations every month."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station service", bullets: ["Open, check and secure each station."] }] }]);
  const paper = async (line: string): Promise<PreparedAttachment> => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    doc.addPage([612, 792]);
    return { kind: "pdf", name: "Services Agreement.pdf", mediaType: "application/pdf", data: Buffer.from(await doc.save()).toString("base64"), text: line };
  };
  const first = "Warehouse. 30 existing exterior stations. Monthly at $140 per visit. No setup fee.";

  it("is kept unchanged and named in the reply", async () => {
    queue.push(read(), text());
    const file = await paper("Services agreement. The customer pays $140.00 per visit for the services listed above.");
    const { proposal: p } = await composeTurn({ proposalId: null, request: first, attachments: [file], useAI: true, length: "auto" });
    expect(p.agreement).toMatchObject({ name: "Services Agreement.pdf", pages: 2, readable: true });
    expect(p.document.options.show?.agreement).toBeUndefined();
    const { proposal: q, turn } = await say(p, "Put the agreement last", nothing("Done.", { terms: [term("agreement_last", "Put the agreement last")] }));
    expect(q.document.options.show?.agreement).toBe(true);
    expect(turn.text).toMatch(/“Services Agreement.pdf” goes last, unchanged \(2 pages\)/);
    const saved = await db().assets.where("proposalId").equals(q.id).toArray();
    expect(saved.map((a) => [a.kind, a.id === q.agreement!.assetId, a.dataUrl.endsWith(file.data)])).toEqual([["agreement", true, true]]);
    expect(blockers(matchReport(q))).toEqual([]);
  });

  it("another price in it is asked about and holds the PDF", async () => {
    queue.push(read(), text());
    const { proposal: p, turn } = await composeTurn({ proposalId: null, request: `${first} Put the agreement last.`, attachments: [await paper("Services agreement. The customer pays $165.00 per visit for the services listed above.")], useAI: true, length: "auto" });
    expect(money(p)).toEqual([[14000, "visit"]]);
    expect(turn.text).toContain(inUnits("$165 per visit, and the proposal says $140 per visit. Which one is right?"));
    expect(blockers(matchReport(p)).map((f) => f.title)).toContain("The agreement has another price");
  });
});

describe("a restaurant that turns out to be a warehouse", () => {
  const read = facts({
    details: [detail("property_type", "Restaurant")],
    facility: "restaurant",
    programs: [program({ id: "p0", name: "Interior Pest Service", services: ["general_pest"], frequency: "weekly", quote: "Weekly interior" }), program({ id: "p1", name: "Exterior Service", services: ["general_pest"], frequency: "monthly", quote: "Exterior once a month included" })],
    prices: [price("per_visit", 155, "Weekly interior $155 per visit"), price("per_visit", 0, "Exterior once a month included", { program: "p1" })],
    terms: [term("promise", "Web removal on initial only", { text: "Web removal is part of the first visit only." })],
  });
  const text = words([
    paragraph("Orkin will treat the interior every week and the exterior once a month."),
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior service", bullets: ["Inspect and treat the kitchen, the bar and the storage areas."] }, { program: "p1", title: "Exterior service", bullets: ["Inspect doors and the building perimeter."] }] },
  ]);
  it("two services, one charge, nothing converted and nothing promised for good", async () => {
    const { proposal: p } = await say(null, "Restaurant. Weekly interior $155 per visit. Exterior once a month included. Web removal on initial only.", read, text);
    expect(money(p)).toEqual([[15500, "visit"]]);
    expect(p.programs.map((x) => x.frequency.kind)).toEqual(["weekly", "monthly"]);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(times(f.text, "$155")).toBe(1);
    expect(f.text).not.toMatch(/per month|\$620|\$671|setup fee of/i);

    const { proposal: q } = await say(p, "Actually a distribution warehouse", nothing("It is written for a distribution warehouse now.", { details: [detail("property_type", "Distribution warehouse", "a distribution warehouse")], facility: "warehouse", wording: "all" }), { ...text, blocks: [paragraph("Orkin will treat the interior every week and the exterior once a month."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior service", bullets: ["Inspect and treat the docks, the break room and the racking."] }, { program: "p1", title: "Exterior service", bullets: ["Inspect dock doors and the building perimeter."] }] }] });
    expect(q.property.propertyType).toBe("Distribution warehouse");
    expect(money(q)).toEqual(money(p));
    expect(q.programs.map((x) => x.frequency)).toEqual(p.programs.map((x) => x.frequency));
    const g = await pdf(q);
    expect(g.problems).toEqual([]);
    expect(g.text).not.toMatch(/restaurant|kitchen/i);
  });

  it("the corrected kind of site leaves the names as well, in the document and in the Library", async () => {
    const named = { ...read, title: "Weekly Restaurant Pest Service", programs: read.programs.map((x, i) => (i ? x : { ...x, name: "Weekly Interior Restaurant Service" })) };
    const { proposal: p } = await say(null, "Restaurant. Weekly interior $155 per visit. Exterior once a month included. Web removal on initial only.", named, text);
    expect([p.title, p.programs[0].name]).toEqual(["Weekly Restaurant Pest Service", "Weekly Interior Restaurant Service"]);
    const { proposal: q } = await say(p, "Actually a distribution warehouse", nothing("It is written for a distribution warehouse now.", { details: [detail("property_type", "distribution warehouse")], facility: "warehouse", wording: "all" }), { ...text, blocks: [paragraph("Orkin will service the interior every week and the exterior once a month."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior service", bullets: ["Inspect the interior areas agreed with your team."] }] }] });
    expect([q.title, q.programs[0].name]).toEqual(["Weekly Pest Service", "Weekly Interior Service"]);
    expect(q.programs[1].name).toBe(p.programs[1].name);
    expect((await pdf(q)).text).not.toMatch(/restaurant/i);
  });
});

describe("work the customer may add", () => {
  const first = "One-time job for Northern Great Lakes Regional Produce Storage and Distribution Cooperative in Grand Rapids, MI. Seal six gaps along the north wall where a mouse was seen, $1,350 for the whole job, materials included. No photos. Optional: a door sweep for the back door, $185 if they want it. One page.";
  const read = facts({
    details: [detail("customer", "Northern Great Lakes Regional Produce Storage and Distribution Cooperative"), detail("city", "Grand Rapids"), detail("state", "MI"), detail("property_type", "Produce warehouse", "Produce Storage and Distribution")],
    facility: "warehouse",
    findings: ["A mouse was seen along the north wall."],
    programs: [program({ name: "Gap Sealing at the North Wall", services: ["custom"], frequency: "one_time", quote: "One-time job" })],
    prices: [price("whole_job", 1350, "$1,350 for the whole job"), price("option", 185, "$185 if they want it", { label: "Door sweep for the back door" })],
    terms: [term("equipment_included", "materials included"), term("no_photos", "No photos")],
    title: "Gap Sealing at the North Wall",
    length: "one_page",
  });
  const text = words([
    paragraph("A mouse was seen along the north wall. We will seal the six gaps there in one job, so the wall no longer offers a way in."),
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Sealing the north wall", bullets: ["Close all six gaps along the north wall.", "Check each repair before we leave."] }] },
  ]);
  const start = async () => (await say(null, first, read, text)).proposal;

  it("keeps an option apart from the job, whoever reads it", async () => {
    const p = await start();
    expect(p.programs).toHaveLength(1);
    expect(chargesOf(p).map((c) => [c.cents, c.phase])).toEqual([[135000, "initial"], [18500, "option"]]);
    expect(totalsFor(p, ["one_time"]).list.map((t) => t.cents)).not.toContain(153500);
    expect(heard(p).map((u) => u.label)).toContain("Optional: Door sweep for the back door, $185");
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.pages).toHaveLength(1);
    expect([times(f.text, "$1,350"), times(f.text, "$185"), times(f.text, "$1,535")]).toEqual([1, 1, 0]);
    expect(f.text).toMatch(/optional/i);
    // Claude missed that it was optional: the rep's own words still keep it out of the deal.
    const { proposal: q } = await say(null, first, { ...read, prices: [read.prices[0]] }, text);
    expect(chargesOf(q).map((c) => [c.cents, c.phase])).toEqual([[135000, "initial"], [18500, "option"]]);
  });

  it("changes its price, takes it into the job, or drops it, only when the rep says so", async () => {
    const p = await start();
    const { proposal: a } = await say(p, "Make the door sweep $215", nothing("Changed the option.", { prices: [price("option", 215, "door sweep $215", { id: "option_0", label: "Door sweep for the back door" })] }));
    expect(chargesOf(a).map((c) => c.cents)).toEqual([135000, 21500]);
    const { proposal: b } = await say(a, "They want the door sweep. Add it to the job.", nothing("The door sweep is part of the job now.", { prices: [price("extra_once", 215, "They want the door sweep. Add it to the job.", { id: "option_0", label: "Door sweep for the back door" })], wording: "some" }), text);
    expect(b.specialtyItems).toEqual([]);
    expect(chargesOf(b).map((c) => [c.cents, c.phase, c.label])).toEqual([[135000, "initial", expect.any(String)], [21500, "extra", "Door sweep for the back door"]]);
    await db().proposals.put(structuredClone(a));
    const { proposal: c } = await say(a, "Leave the door sweep out", nothing("The option is out.", { removed: [{ id: "option_0", quote: "Leave the door sweep out" }] }), text);
    expect(chargesOf(c).map((x) => x.cents)).toEqual([135000]);
    const item = heard(a).find((u) => u.kind === "option")!;
    const d = structuredClone(a);
    correct(d, item, { edit: "drop" });
    expect(d.specialtyItems).toEqual([]);
  });

  it("an option without a price says so instead of making one up", async () => {
    const { proposal: p } = await say(null, first.replace(", $185 if they want it", ", price to follow"), { ...read, prices: [read.prices[0], price("option", 0, "Optional: a door sweep for the back door, price to follow", { label: "Door sweep for the back door" })] }, text);
    expect(p.specialtyItems[0].priceCents).toBeNull();
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.text).toMatch(/On request/);
    expect(f.text).not.toMatch(/\$0|free of charge/i);
  });

  it("an alternate in a bid keeps its devices and its monthly price out of the base bid", async () => {
    const bid = "Bid for the City of Fairmont Public Works transit garage. They want this order: scope, schedule, pricing, reporting. Base bid: 40 exterior stations serviced monthly, $325 per month. Alternate 1: 12 interior traps, $95 per month. Service only on weekdays between 6 and 10 a.m.";
    const { proposal: p } = await say(
      null,
      bid,
      facts({
        details: [detail("customer", "City of Fairmont Public Works"), detail("property_type", "Transit garage")],
        facility: "government",
        programs: [program({ frequency: "monthly", quote: "serviced monthly" })],
        devices: [stations({ quantity: 40, quote: "40 exterior stations" })],
        prices: [price("per_month", 325, "$325 per month"), price("option", 95, "Alternate 1: 12 interior traps, $95 per month", { label: "Alternate 1: 12 interior traps" })],
        terms: [term("timing", "Service only on weekdays between 6 and 10 a.m.", { text: "Service takes place on weekdays between 6 and 10 a.m." })],
      }),
      words([
        paragraph("Orkin will service the 40 exterior stations at the transit garage once a month."),
        { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Base bid", bullets: ["Open and check each exterior station."] }] },
        { kind: "callout", id: "", priority: 2, title: "Alternate 1", text: "Alternate 1 adds 12 interior traps and is priced on its own.", emphasis: "" },
      ]),
    );
    expect(chargesOf(p).map((c) => [c.cents, c.unit, c.phase])).toEqual([[32500, "month", "recurring"], [9500, "month", "option"]]);
    expect(p.programs[0].equipment.filter((e) => e.quantity).map((e) => e.quantity)).toEqual([40]);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect([times(f.text, "$325"), times(f.text, "$95"), times(f.text, "$420")]).toEqual([1, 1, 0]);
    expect(f.text).toMatch(/6 and 10 a\.m\./);
  });
});

describe("What I understood can be corrected", () => {
  it("kind of site, reader and display wishes, without touching the deal", async () => {
    const { proposal: p } = await say(
      null,
      "Warehouse. 30 existing exterior stations. Monthly at $140 per visit. No totals. No photos. For the plant manager.",
      facts({ details: [detail("property_type", "Warehouse"), detail("audience", "Plant manager", "For the plant manager")], facility: "warehouse", programs: [program({ frequency: "monthly", quote: "Monthly" })], devices: [stations({ status: "existing", quantity: 30, quote: "30 existing exterior stations" })], prices: [price("per_visit", 140, "$140 per visit")], terms: [term("no_totals", "No totals"), term("no_photos", "No photos")] }),
      words([paragraph("Orkin will check the exterior stations every month."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station service", bullets: ["Open, check and secure each station."] }] }]),
    );
    const was = commercialKey(p);
    const item = (label: RegExp) => heard(p).find((u) => label.test(u.label))!;
    correct(p, item(/^Warehouse/), { edit: "site", text: "Cold storage warehouse" }, BY);
    correct(p, item(/plant manager/i), { edit: "audience", text: "Operations director" }, BY);
    expect(p.document.options.show).toEqual({ noTotals: true, noPhotos: true });
    correct(p, item(/no totals/i), { edit: "drop" }, BY);
    expect(p.property.propertyType).toBe("Cold storage warehouse");
    expect(p.reader?.audience).toBe("Operations director");
    expect(p.document.options.show).toEqual({ noPhotos: true });
    expect(commercialKey(p)).toBe(was);
  });
});

describe("pages arranged by Claude", () => {
  const first = "Warehouse in Toledo, OH for Birch Hall Storage. 30 existing exterior stations. Monthly at $140 per visit. No setup fee.";
  const read = facts({ details: [detail("customer", "Birch Hall Storage"), detail("city", "Toledo"), detail("state", "OH"), detail("property_type", "Warehouse")], facility: "warehouse", programs: [program({ frequency: "monthly", quote: "Monthly" })], devices: [stations({ status: "existing", quantity: 30, quote: "30 existing exterior stations" })], prices: [price("per_visit", 140, "$140 per visit"), price("first_service", 0, "No setup fee")] });
  const text = words([paragraph("Orkin will check the 30 exterior stations at Birch Hall Storage every month."), { kind: "steps", id: "", priority: 2, title: "Each visit", items: [{ title: "Open", body: "Every station is opened." }, { title: "Record", body: "Findings are written down before we leave." }] }, { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station service", bullets: ["Open, check and secure each station."] }] }]);
  const start = async () => (await say(null, first, read, text)).proposal;

  it("the first version gets a design from Claude, and a price change keeps it", async () => {
    const p = await start();
    expect(calls.map((c) => c.path.split("/").pop())).toEqual(["compose", "story", "design"]);
    expect(p.design).toMatchObject({ source: "ai" });
    calls.length = 0;
    const { proposal: q } = await say(p, "Change the price to $150 per visit", nothing("Changed.", { prices: [price("per_visit", 150, "$150 per visit", { id: "p0_recurring" })] }));
    expect(calls.map((c) => c.path.split("/").pop())).toEqual(["compose"]);
    expect(q.design).toEqual(p.design);
  });

  it("a wish about the look asks for a new design and leaves the words alone", async () => {
    const p = await start();
    const lastPieces = asked("design").at(-1)!.body.pieces as Parameters<typeof pagesFor>[0];
    calls.length = 0;
    const other = pagesFor(lastPieces, { orientation: "landscape", backdrop: "graphite", reason: "A wide page with one idea at a time." });
    const { proposal: q, turn } = await say(p, "Completely different design", nothing("Here is a different design.", { terms: [term("look", "Completely different design", { text: "Completely different design" })] }), other);
    expect(calls.map((c) => c.path.split("/").pop())).toEqual(["compose", "design"]);
    expect(asked("design")[0].body).toMatchObject({ mode: "revise", wishes: ["Completely different design"] });
    // Only the look changed, so every word stays, also where two pieces say something alike.
    const twin = structuredClone(q);
    const at = twin.story!.blocks.findIndex((b) => b.kind === "paragraph" && !b.role);
    const text = twin.story!.blocks.flatMap((b) => (b.kind === "paragraph" && !b.role ? [b.text] : []))[0];
    twin.story!.blocks.splice(at + 1, 0, { id: "blk_twin", priority: 2, kind: "callout", title: "Said again", text: `A shorter gap between visits. ${text}`, emphasis: "" });
    await db().proposals.put(twin);
    const { proposal: r } = await say(twin, "Another design please, on white", nothing("Another design.", { terms: [term("look", "Another design please, on white")] }));
    expect(r.story!.blocks.find((b) => b.id === "blk_twin")).toMatchObject({ text: `A shorter gap between visits. ${text}` });
    expect((asked("design")[0].body as { current: object }).current).toBeTruthy();
    expect(q.story).toEqual(p.story);
    expect(commercialKey(q)).toBe(commercialKey(p));
    expect(turn.changes).toContain("Pages designed again");
  });

  it("pages that can't be used never hold up the proposal, and the rep is told", async () => {
    queue.push(read, text, new AIError(fault("invalid", "")));
    const { proposal: p, turn } = await composeTurn({ proposalId: null, request: first, attachments: [], useAI: true, length: "auto" });
    expect(p.design).toBeUndefined();
    expect(turn.text).toMatch(/standard arrangement/);
    expect((await pdf(p)).problems).toEqual([]);
  });

  it("a connection lost during the design is picked up there, with the words that were already written", async () => {
    queue.push(read, text, new AIError(fault("network", "")));
    const e = (await composeTurn({ proposalId: null, request: first, attachments: [], useAI: true, length: "auto", turnId: "turn_d" }).catch((x) => x)) as TurnError;
    expect(e).toBeInstanceOf(TurnError);
    expect(e.fault.kind).toBe("network");
    expect(await db().proposals.count()).toBe(0);
    calls.length = 0;
    const { proposal: p, turn } = await composeTurn({ proposalId: null, request: first, attachments: [], useAI: true, length: "auto", turnId: "turn_d", resume: e.resume });
    expect(calls.map((c) => c.path.split("/").pop())).toEqual(["design"]);
    expect(JSON.stringify(p.story)).toContain("30 exterior stations at Birch Hall Storage");
    expect(turn.text).toBe("Wrote the proposal.");
  });

  it("neither the writer nor the art director is told an amount", async () => {
    const p = await start();
    calls.length = 0;
    await say(p, "Rewrite the opening and mention the $140 is per visit. Go for a dark look.", nothing("Done.", { wording: "some", terms: [term("look", "Go for a dark look", { text: "Go for a dark look" })] }), text);
    for (const path of ["story", "design"]) {
      const body = JSON.stringify({ ...asked(path)[0].body, added: undefined });
      expect(body, path).not.toMatch(/\$\s?140/);
    }
  });
});

describe("a message that changes the deal and the wording at once", () => {
  const first = facts({
    details: [detail("customer", "Willow Bend Foods"), detail("property_type", "Food production plant")],
    facility: "large_industrial",
    programs: [program({ id: "p0", name: "Interior Service", frequency: "visits_per_month", visits: 4, quote: "Interior service four times a month" })],
    devices: [stations({ kind: "other", name: "Interior trap", location: "interior", quantity: 28, quote: "28 interior traps" }), stations({ kind: "insect_light_trap", name: "Fly light", location: "interior", quantity: 4, quote: "4 fly lights" })],
    prices: [price("per_visit", 355, "Interior service four times a month at $355 per visit"), price("equipment_each", 620, "three new fly lights at $620 each", { label: "Fly lights" })],
    terms: [term("installation_included", "installation included")],
  });
  const JOB = "Willow Bend Foods, food production plant. 28 interior traps and 4 fly lights. Interior service four times a month at $355 per visit. Plus three new fly lights at $620 each, installation included.";
  const start = async () => (await say(null, JOB, first, words([paragraph("We start at the dock door and read every trap there first.")]))).proposal;

  it("the new price counts, although the sentence also asks for a shorter text", async () => {
    const p = await start();
    const r = await say(p, "Make interior service $370 per visit and keep the explanation shorter.", nothing("Changed the price and shortened the explanation.", { wording: "some", prices: [price("per_visit", 370, "Make interior service $370 per visit", { id: "p0_recurring" })] }), words([paragraph("We start at the dock door.")]));
    expect(money(r.proposal)).toContainEqual([37000, "visit"]);
    expect(money(r.proposal)).not.toContainEqual([35500, "visit"]);
  });

  it("a price row that is printed next to the device table isn't read as another count", async () => {
    const p = await start();
    const row = chargesOf(p).find((c) => c.phase === "equipment")!;
    expect(row.label).toBe("3 new fly lights");
    // A table has no full stops, so its count and the next column's price row are read as one sentence.
    const text = `Equipment on this program 28 Interior traps Inside · all at each visit 4 Fly lights Inside · all at each visit Investment ${row.label} $620 each, one-time charge $1,860`;
    const wrong = (t: string) => matchReport(p, { pdfText: t, pages: [t] }).findings.filter((f) => /count|coverage/i.test(f.title)).map((f) => f.consequence);
    expect(wrong(text)).toEqual([]);
    // A sentence with a wrong count is still caught.
    expect(wrong(`${text}. We check all 9 fly lights at every visit.`)).toHaveLength(1);
  });

  it("a sentence that only asks for an explanation changes no price", async () => {
    const p = await start();
    const r = await say(p, "Explain why the interior service costs $390 per visit.", nothing("Explained the price.", { wording: "some", prices: [price("per_visit", 390, "Explain why the interior service costs $390 per visit", { id: "p0_recurring" })] }), words([paragraph("We start at the dock door and read every trap there first.")]));
    expect(money(r.proposal)).toContainEqual([35500, "visit"]);
  });

  it("the price of one piece may be printed, devices keep the rep's word, and nothing needless is asked", async () => {
    const p = await start();
    const { text, problems } = await pdf(p);
    expect(problems).toEqual([]);
    expect(exportConflicts(runQC(p))).toEqual([]);
    expect(text).toContain("$620 each");
    expect(text).toMatch(/fly lights/i);
    expect(text).not.toMatch(/light traps/i);
    // Whether these devices are new was never said, so the document doesn't claim it either.
    expect(text).not.toMatch(/Inside · New/);
    expect(openQuestion(p)?.id ?? "none").not.toMatch(/^status:/);
  });
});

describe("one question at a time", () => {
  const JOB = "Fairmont transit garage. 40 exterior stations serviced monthly, $325 per month. No setup fee. They want our license copy attached.";
  const answer = (over: Partial<FactsT>) => facts({ details: [detail("customer", "City of Fairmont")], devices: [stations({ quantity: 40, quote: "40 exterior stations" })], prices: [price("per_month", 325, "$325 per month"), price("first_service", 0, "No setup fee")], questions: ["The license copy isn't attached yet. Can you add it?"], ...over });

  it("Claude's question reaches the rep when the app's own can wait", async () => {
    const r = await say(null, JOB, answer({}), words([paragraph("Monthly service at the transit garage.")]));
    expect(openQuestion(r.proposal)?.blocking).toBe(false);
    expect(r.turn.questions).toEqual(["The license copy isn't attached yet. Can you add it?"]);
  });

  it("a price that needs an answer comes first", async () => {
    const r = await say(null, JOB.replace(", $325 per month", ""), answer({ prices: [price("first_service", 0, "No setup fee")] }), words([paragraph("Monthly service at the transit garage.")]));
    expect(openQuestion(r.proposal)?.blocking).toBe(true);
    expect(r.turn.questions).toEqual([]);
  });
});

describe("a bid that asks for an order", () => {
  it("prints the parts in that order, also when the page plan had them otherwise", async () => {
    const parts: StoryOutput["blocks"] = [
      paragraph("This bid covers rodent service at the transit garage."),
      { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Base bid", bullets: ["Open and check each station."] }] },
      { kind: "callout", id: "", priority: 1, title: "Schedule of visits", text: "Service takes place once a month, on a weekday morning.", emphasis: "" },
      { kind: "callout", id: "", priority: 1, title: "Reporting", text: "The city receives a written report after each visit.", emphasis: "" },
    ];
    const r = await say(
      null,
      "Bid for the City of Fairmont transit garage. They want this order: scope, schedule, pricing, reporting. 40 exterior stations serviced monthly, $325 per month. No setup fee.",
      facts({ details: [detail("customer", "City of Fairmont")], devices: [stations({ quantity: 40, quote: "40 exterior stations" })], prices: [price("per_month", 325, "$325 per month"), price("first_service", 0, "No setup fee")] }),
      words(parts),
    );
    // The first plan came back with the price after the report, so Claude was told and asked once more.
    const problems = asked("design").flatMap((c) => c.body.problems as string[]);
    expect(problems.join(" ")).toMatch(/The rep asked for this order: scope, schedule, pricing, reporting/);
    const { text } = await pdf(r.proposal);
    const at = [/Scope of (?:service|work)/, /Schedule of visits/, /Investment/, /Reporting/].map((h) => text.search(h));
    expect(at.every((n, i) => n >= 0 && (!i || n > at[i - 1])), `${at}`).toBe(true);
  });
});

describe("a change to one page", () => {
  it("leaves the text of every other page as it was, also when the answer touched it", async () => {
    const JOB = "Birch Hollow Distribution, a warehouse. 36 exterior stations serviced monthly, $285 per visit. No setup fee.";
    const things = ["The technician walks the outside wall in one direction", "Each station is opened, read and closed again", "Bait is replaced where it was taken", "A blocked station is written down with the reason", "The doors along the dock are looked at from both sides", "Gaps under a door are measured and noted", "Pallets against the wall are named in the notes", "The site contact hears about anything that cannot wait"];
    const long = (n: number) => [0, 1, 2, 3, 4].map((k) => `${things[(n + k) % 8]}, ${["first thing", "before the trucks", "after the shift change", "with the lights on", "while the yard is quiet", "along the fence", "near the ramp", "by the office"][(n * 3 + k) % 8]}.`).join(" ");
    const first = [
      paragraph("Drivers reported mice at dock door 2. The first visit starts there."),
      ...["Before the visit", "At the wall", "At the doors", "After the visit"].map((title, i) => ({ kind: "checks" as const, id: "", priority: 1 as const, title, items: [{ title: `${title}, first`, body: long(i * 2) }, { title: `${title}, second`, body: long(i * 2 + 1) }] })),
    ];
    const made = await say(null, JOB, facts({ details: [detail("customer", "Birch Hollow Distribution")], devices: [stations({ quantity: 36, quote: "36 exterior stations" })], prices: [price("per_visit", 285, "$285 per visit"), price("first_service", 0, "No setup fee")] }), words(first));
    const before = made.proposal.story!.blocks;
    const at = blockPages(design(made.proposal, [], await designFonts()));
    const mine = before.filter((b) => b.kind === "checks");
    expect(new Set(mine.map((b) => at.get(b.id!))).size).toBeGreaterThan(1);
    // The prepared answer shortens everything, on every page.
    const all = [paragraph("Mice at dock door 2.", { id: before.find((b) => b.kind === "paragraph")!.id! }), ...mine.map((b) => ({ kind: "checks" as const, id: b.id!, priority: 1 as const, title: (b as { title: string }).title, items: [{ title: "Short", body: "One sentence." }, { title: "Shorter", body: "Another one." }] }))];
    const r = await say(made.proposal, "Make page two shorter.", nothing("Shortened page two.", { wording: "some" }), words(all));
    for (const b of mine) {
      const now = r.proposal.story!.blocks.find((x) => x.id === b.id);
      if (at.get(b.id!) === 2) expect(JSON.stringify(now)).toContain("One sentence.");
      else expect(now).toEqual(b);
    }
    expect(r.proposal.story!.blocks.find((b) => b.kind === "paragraph")).toEqual(before.find((b) => b.kind === "paragraph"));
    expect(r.proposal.story!.hero.tagline).toBe(made.proposal.story!.hero.tagline);
  });

  it.each([
    ["Make page two shorter.", [2]],
    ["Cut the second page in half", [2]],
    ["Rewrite the last page and shorten page 1", [1, 3]],
    ["Make page two shorter. Also sound friendlier.", null],
    ["Shorten the opening", null],
    ["Two pages, no price on page one", null],
    ["Fix page 9", null],
  ])("%s", (request, pages) => expect(pagesNamed(request, 3) && [...pagesNamed(request, 3)!].sort()).toEqual(pages));
});

/** The facts below are what the live writer returned for these messages, word for word where it mattered. */
describe("corrections and yeses", () => {
  const PLANT =
    "Proposal for Willow Bend Foods, a food production plant in Dayton, Ohio. The plant manager decides. Mice were reported at the dock door in Bay 3. 28 interior traps, 22 exterior stations and 4 fly lights. Interior service four times a month at $355 per visit. Exterior service once a month at $260, during one of those visits. Equipment is $1,090, plus three new fly lights at $620 each and a $275 sconce, installation included. Show the monthly total and the total due at installation. Include the Triple Guarantee and InSite reporting.";
  const plant = facts({
    details: [detail("customer", "Willow Bend Foods"), detail("city", "Dayton"), detail("state", "Ohio"), detail("property_type", "food production plant", "a food production plant"), detail("audience", "plant manager", "The plant manager decides")],
    facility: "large_industrial",
    findings: ["Mice were reported at the dock door in Bay 3."],
    programs: [
      program({ id: "p0", name: "Interior Rodent and Fly Service", services: ["rodent", "interior_trapping", "fly"], frequency: "visits_per_month", visits: 4, quote: "Interior service four times a month" }),
      program({ id: "p1", name: "Exterior Rodent Station Service", services: ["rodent", "exterior_baiting"], frequency: "monthly", quote: "Exterior service once a month" }),
    ],
    devices: [
      stations({ program: "p0", kind: "tin_cat", name: "Interior traps", location: "interior", quantity: 28, quote: "28 interior traps" }),
      stations({ program: "p1", name: "Exterior stations", quantity: 22, quote: "22 exterior stations" }),
      stations({ program: "p0", kind: "insect_light_trap", name: "Fly lights", location: "interior", quantity: 4, quote: "4 fly lights" }),
    ],
    prices: [
      price("per_visit", 355, "$355 per visit"),
      price("per_visit", 260, "once a month at $260", { program: "p1" }),
      price("equipment_once", 1090, "Equipment is $1,090", { label: "Equipment" }),
      price("equipment_each", 620, "three new fly lights at $620 each", { label: "New fly light" }),
      price("equipment_once", 275, "a $275 sconce", { label: "Sconce" }),
    ],
    terms: [
      term("installation_included", "installation included"),
      term("timing", "during one of those visits", { text: "Exterior service is done during one of the four monthly interior visits." }),
      term("reporting", "InSite reporting", { text: "We will provide InSite reporting for the account." }),
      term("show_totals", "Show the monthly total", { text: "monthly" }),
      term("show_totals", "the total due at installation", { text: "one-time" }),
    ],
    guarantee: "include",
  });
  const about = words(
    [
      paragraph("Mice were reported at the dock door in Bay 3. The first visit starts at that door and follows the wall to the first row of pallets."),
      { kind: "callout", id: "", priority: 1, title: "Why Bay 3 comes first", text: "Bay 3 is where mice were reported, so its traps are read before the rest of the route.", emphasis: "" },
      { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior service", bullets: ["Read the traps on both sides of the Bay 3 dock door first"] }, { program: "p1", title: "Exterior service", bullets: ["Open and check each exterior station"] }] },
    ],
    { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Interior and exterior rodent service", tagline: "Mice at the Bay 3 dock door" } },
  );
  const MOVE = "Move the issue to Bay 2, make interior service $370 per visit, and keep the explanation shorter.";
  const moved = facts({ reply: "Moved the reported issue to the Bay 2 dock door.", findings: ["Mice were reported at the dock door in Bay 2."], prices: [price("per_visit", 370, "make interior service $370 per visit", { id: "p0_recurring" })], wording: "some" });
  const keepAll = (p: Proposal) => words(p.story!.blocks.filter((b) => !b.role || b.role === "scope").map((b) => ({ kind: "keep", id: b.id! }) as never));
  const concerns = (p: Proposal) => p.terms!.filter((t) => t.kind === "concern").map((t) => t.text);

  it("puts a promise under the service it is about, without its price", async () => {
    const { proposal: p } = await say(null, PLANT, plant, about);
    const [inside, outside] = p.programs;
    const scope = p.story!.blocks.find((b) => b.kind === "scope");
    const card = (id: string) => (scope?.kind === "scope" ? scope.cards.find((c) => c.programId === id)!.bullets : []);
    expect(card(outside.id)).toContain("Exterior service is done during one of the four monthly interior visits.");
    expect(card(inside.id).join(" ")).not.toMatch(/exterior/i);
    expect([...card(inside.id), ...card(outside.id)].join(" ")).not.toMatch(/\$/);
    expect([...card(inside.id), ...card(outside.id)].filter((x) => !/\.$/.test(x))).toEqual([]);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    // Nobody mentioned drains, so neither the reason for the schedule nor the customer's part does.
    expect(f.text).not.toMatch(/\bdrains?\b|breeding/i);
  });

  it("moves a finding everywhere, also in text that is kept word for word", async () => {
    const { proposal: p } = await say(null, PLANT, plant, about);
    const { proposal: q } = await say(p, MOVE, moved, keepAll(p));
    expect(concerns(q)).toEqual(["Mice were reported at the dock door in Bay 2."]);
    expect(money(q).filter(([, unit]) => unit === "visit")).toEqual([[37000, "visit"], [26000, "visit"]]);
    expect(q.programs.map((x) => x.equipment.map((e) => e.quantity))).toEqual(p.programs.map((x) => x.equipment.map((e) => e.quantity)));
    const f = await pdf(q);
    expect(f.problems).toEqual([]);
    expect(f.text).not.toMatch(/bay\s*3/i);
    expect(times(f.text, "Bay 2")).toBeGreaterThan(3);
    // Back again, and a sentence about the old place is caught from now on.
    const { proposal: r } = await say(q, "Sorry, it was Bay 3 after all.", nothing("Moved it back.", { findings: ["Mice were reported at the dock door in Bay 3."], wording: "some" }), keepAll(q));
    expect(concerns(r)).toEqual(["Mice were reported at the dock door in Bay 3."]);
    expect((await pdf(r)).text).not.toMatch(/bay\s*2/i);
  });

  it("a sentence that still names the old place is not used, and in a locked section it holds the PDF", async () => {
    const { proposal: p } = await say(null, PLANT, plant, about);
    const stale = words([...keepAll(p).blocks, paragraph("The traps at Bay 3 are read at every visit. The dock team hears about a full trap the same day it is found.")]);
    const { proposal: q, turn } = await say(p, MOVE, moved, stale);
    expect((await pdf(q)).text).not.toMatch(/bay\s*3/i);
    expect((turn.guards ?? []).join(" ")).toMatch(/You changed Bay 3 to Bay 2/);
    const locked = structuredClone(p);
    locked.story!.blocks.find((b) => b.kind === "callout" && !b.role)!.locked = true;
    await db().proposals.put(structuredClone(locked));
    const { proposal: r } = await say(locked, MOVE, moved, keepAll(locked));
    expect((await pdf(r)).problems.join(" ")).toMatch(/An earlier place is still named/);
  });

  it("a second place is one more finding, not a correction", async () => {
    const { proposal: p } = await say(null, PLANT, plant, about);
    const { proposal: q } = await say(p, "They also saw mice at the dock door in Bay 5.", nothing("Added Bay 5.", { findings: ["Mice were reported at the dock door in Bay 3.", "Mice were reported at the dock door in Bay 5."], wording: "some" }), keepAll(p));
    expect(concerns(q)).toEqual(["Mice were reported at the dock door in Bay 3.", "Mice were reported at the dock door in Bay 5."]);
    expect((await pdf(q)).text).toMatch(/Bay 3/);
  });

  const REPAIR = "One-time job for Northern Great Lakes Regional Produce Storage and Distribution Cooperative in Grand Rapids, MI. Seal six gaps along the north wall where a mouse was seen, $1,350 for the whole job, materials included. No photos. Optional: a door sweep for the back door, $185 if they want it. One page.";
  const repair = facts({
    details: [detail("customer", "Northern Great Lakes Regional Produce Storage and Distribution Cooperative"), detail("city", "Grand Rapids"), detail("state", "MI")],
    facility: "warehouse",
    findings: ["A mouse was reported seen along the north wall.", "Six gaps along the north wall need sealing."],
    programs: [program({ name: "North Wall Rodent Exclusion", services: ["rodent"], frequency: "one_time", quote: "One-time job" })],
    prices: [price("whole_job", 1350, "$1,350 for the whole job"), price("option", 185, "$185 if they want it", { label: "Door sweep for the back door" })],
    terms: [term("no_recurring_service", "One-time job"), term("equipment_included", "materials included", { text: "Materials are included in the job price." }), term("no_photos", "No photos")],
    title: "North Wall Rodent Exclusion",
    length: "one_page",
  });
  const sealing = words([paragraph("A mouse was reported along the north wall. Our answer is to seal the gaps along that wall."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "North Wall Rodent Exclusion", bullets: ["Note any further openings for your team to repair"] }] }]);
  // The words of the yes are in this message; the quote points at the message the price came from.
  const yes = (amount = 185) => nothing("The door sweep is part of the job now.", { prices: [price("extra_once", amount, "a door sweep for the back door, $185", { id: "option_0", label: "Door sweep for the back door" })], wording: "some" });

  it("a repair says how much is done, and asks the customer only for what the job needs", async () => {
    const { proposal: p } = await say(null, REPAIR, repair, sealing);
    expect(concerns(p)).toHaveLength(2);
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.text).toMatch(/Seal\s+(?:six|6)\s+gaps\s+along\s+the\s+north\s+wall/);
    expect(f.text).toMatch(/Materials\s+are\s+included\s+in\s+the\s+project\s+price/);
    expect(f.text).not.toMatch(/devices?|equipment is/i);
  });

  it.each([
    ["They want the door sweep. Add it to the job.", 185, [135000, 18500]],
    ["They said yes to the door sweep.", 185, [135000, 18500]],
    ["Add the option.", 185, [135000, 18500]],
    ["They'll take the door sweep for $150.", 150, [135000, 15000]],
    ["Include the door sweep at no extra charge.", 0, [135000]],
  ])("%s", async (request, amount, cents) => {
    const { proposal: p } = await say(null, REPAIR, repair, sealing);
    const { proposal: q } = await say(p, request, yes(amount), sealing);
    expect(q.specialtyItems).toEqual([]);
    expect(chargesOf(q).map((c) => c.cents)).toEqual(cents);
    const f = await pdf(q);
    expect(f.problems).toEqual([]);
    expect(f.text).toMatch(/Door\s+sweep\s+for\s+the\s+back\s+door\./);
    expect(f.text).not.toMatch(/\boptional\b/i);
  });

  it("the work and its charge are shown once, and leave together", async () => {
    const { proposal: p } = await say(null, REPAIR, repair, sealing);
    const { proposal: q } = await say(p, "They want the door sweep. Add it to the job.", yes(), sealing);
    const shown = understood(q).flatMap((g) => g.items).filter((i) => /door sweep/i.test(`${i.label} ${i.detail}`));
    expect(shown.map((i) => i.label)).toEqual(["Door sweep for the back door $185 once"]);
    const { proposal: r } = await say(q, "Take the door sweep off again.", nothing("The door sweep is out.", { removed: [{ id: "p0_add_initial_0", quote: "Take the door sweep off again." }] }));
    expect(chargesOf(r).map((c) => c.cents)).toEqual([135000]);
    expect((await pdf(r)).text).not.toMatch(/door\s+sweep/i);
  });

  it.each(["What would the door sweep cost by itself?", "They want to think about the door sweep.", "They want the door sweep for free.", "Make the explanation shorter."])("is not a yes: %s", async (request) => {
    const { proposal: p } = await say(null, REPAIR, repair, sealing);
    const r = await say(p, request, { ...yes(), wording: "none" });
    expect(r.proposal.specialtyItems).toHaveLength(1);
    expect(chargesOf(r.proposal).map((c) => c.phase)).toEqual(["initial", "option"]);
  });

  it("an option is named without its billing unit, and what is missing is said to the rep only", async () => {
    const bid = facts({
      details: [detail("customer", "City of Fairmont Public Works")],
      facility: "government",
      programs: [program({ frequency: "monthly", quote: "40 exterior stations serviced monthly" })],
      devices: [stations({ quantity: 40, quote: "40 exterior stations" })],
      prices: [price("per_month", 325, "$325 per month"), price("option", 95, "$95 per month", { label: "Alternate 1: 12 interior traps, $95 per month" })],
    });
    const { proposal: p, turn } = await say(
      null,
      "Bid for the City of Fairmont Public Works transit garage. Base bid: 40 exterior stations serviced monthly, $325 per month. Alternate 1: 12 interior traps, $95 per month. They also require a copy of our state pesticide license. I don't have it yet, so remind me and don't say it's attached.",
      bid,
      words([paragraph("This bid covers the exterior stations at the transit garage. The copy of our state pesticide license requested in the bid requirements is not included in this document. After each visit the city receives a written record.")]),
    );
    expect(p.specialtyItems[0].name).toBe("Alternate 1: 12 interior traps");
    const f = await pdf(p);
    expect(f.problems).toEqual([]);
    expect(f.text).not.toMatch(/licen[sc]e/i);
    expect(f.text).toMatch(/written\s+record/);
    expect((turn.guards ?? []).join(" ")).toMatch(/license/);
  });
});
