import "fake-indexeddb/auto";
import React from "react";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { registerPdfFonts } from "@/lib/pdf/ProposalDocument";
import { StoryDocument } from "@/lib/pdf/StoryDocument";
import { ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { matchReport } from "@/lib/quote/match";
import { applyPlan, buildStoryModel } from "@/lib/story/resolve";
import { fitStory } from "@/lib/story/fit";
import { printGroups, withoutBlocks } from "@/lib/story/flow";
import { saidIn } from "@/lib/writer/text";
import type { Proposal, StoryBlock } from "@/lib/types";
import { A, B, C, factsA, factsB, factsC, paragraph, words } from "./claude";

/** Prepared answers, in the order the app asks for them. Not a live test. */
const queue: unknown[] = [];
vi.mock("@/lib/client", async (original) => ({
  ...((await original()) as object),
  aiCall: async () => ({ data: queue.shift(), meta: { provider: "direct", model: "test-model", requestId: "req_test", at: "2026-12-29T00:00:00.000Z", ms: 5, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, cachedTokens: 0, memory: "generic" } }),
}));
import { composeTurn } from "@/lib/composer/run";

beforeAll(() => registerPdfFonts(path.resolve("public")));
beforeEach(async () => {
  queue.length = 0;
  const d = new StudioDB(`layout-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});

const build = async (request: string, ...answers: unknown[]) => {
  queue.push(...answers);
  return (await composeTurn({ proposalId: null, request, attachments: [], useAI: true, length: "two_page" })).proposal;
};
async function print(p: Proposal) {
  const m = buildStoryModel(p);
  const fit = await fitStory(m, async (plan, squeeze) => new Uint8Array(await renderToBuffer(<StoryDocument m={m} plan={plan} squeeze={squeeze} />)));
  const doc = await pdfjs.getDocument({ data: fit.bytes.slice() }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
  return { fit, text, flat: text.replace(/\s+/g, " "), kept: applyPlan(m.blocks, fit.plan) };
}
const heading = (title: string, accent = "", lead = "", priority: 1 | 2 | 3 = 1) => ({ kind: "heading" as const, id: "", priority, title, accent, lead });
const label = (text: string) => ({ kind: "label" as const, id: "", priority: 1 as const, text });
const steps = (title: string, priority: 1 | 2 | 3) => ({ kind: "steps" as const, id: "", priority, title, items: ["Open each scheduled station", "Record what is found", "Note blocked stations"].map((t) => ({ title: t, body: "The Orkin Pro works through the planned route and writes down the result." })) });
const goals = (priority: 1 | 2 | 3) => ({ kind: "checks" as const, id: "", priority, title: "What the program is meant to achieve", items: [{ title: "Intercept early", body: "Catch pressure at the outside wall." }, { title: "Clear records", body: "Keep a dated record of every visit." }] });

/** The order Claude used in a real run: a heading whose block was cut, directly above the scope heading. */
const threeServices = words([
  paragraph("Cedar Falls Packaging runs a food packaging plant in Lansing. We propose one 11-month program with three parts."),
  heading("Packaging plants.", "Three pressures, one program."),
  { kind: "darkColumns", id: "", priority: 3, title: "How each pressure starts", columns: ["Rodents", "Flying insects", "Drain flies"].map((t) => ({ title: t, body: "Each one uses a different way into a plant, so each one needs its own schedule and its own record." })) },
  heading("Scope of service", "What each visit covers."),
  label("Service by service"),
  { kind: "scope", id: "", priority: 1, cards: [
    { program: "p0", title: "Rodent inspection and control", bullets: ["Check the scheduled areas for droppings, rub marks and gnawing.", "Record findings by location."] },
    { program: "p1", title: "Fly light care", bullets: ["Clean the lights and review the captures."] },
    { program: "p2", title: "Drain treatment", bullets: ["Treat the listed drains and note any standing water."] },
  ] },
  label("What happens at each visit"),
  steps("", 3),
  goals(2),
  { kind: "note", id: "", priority: 3, text: "Recommendations in the service record give your maintenance team a clear list between visits." },
], { hero: { eyebrow: "COMMERCIAL PEST MANAGEMENT", subtitle: "Rodent, fly light and drain program", tagline: "Inspect | Service | Record" } });

describe("nothing goes missing between Claude's text and the finished PDF", () => {
  it("prints every service description, also under two headings and a label in a row", async () => {
    const p = await build(C, factsC, threeServices);
    const { fit, flat, text, kept } = await print(p);
    expect(fit.pages).toBeLessThanOrEqual(2);
    for (const s of ["RODENT INSPECTION AND CONTROL", "FLY LIGHT CARE", "DRAIN TREATMENT"]) expect(flat.toUpperCase()).toContain(s);
    for (const s of ["Check the scheduled areas for droppings", "Clean the lights and review the captures", "Treat the listed drains"]) expect(flat).toContain(s);
    expect(matchReport(p, { pdfText: text }).findings.filter((f) => /^Missing from the PDF/.test(f.title))).toEqual([]);
    // Every block that was kept is on the pages, once.
    for (const b of kept) if (b.kind === "steps" || b.kind === "checks") for (const i of b.items) expect(flat.toLowerCase()).toContain(i.title.toLowerCase());
  }, 60_000);

  it("takes the title along when its content is cut to fit", () => {
    const blocks = [
      { kind: "heading", id: "h1", priority: 1, title: "Packaging plants.", accent: "", lead: "" },
      { kind: "darkColumns", id: "d", priority: 3, title: "x", columns: [] },
      { kind: "heading", id: "h2", priority: 1, title: "Scope", accent: "", lead: "" },
      { kind: "scope", id: "scope", role: "scope", priority: 1, cards: [] },
      { kind: "label", id: "l", priority: 1, text: "What happens at each visit" },
      { kind: "steps", id: "s", priority: 3, title: "", items: [] },
      { kind: "checks", id: "c", priority: 1, title: "What the program is meant to achieve", items: [] },
    ] as StoryBlock[];
    const ids = (xs: StoryBlock[]) => xs.map((b) => b.id);
    expect(ids(withoutBlocks(blocks, (b) => b.priority === 3))).toEqual(["h2", "scope", "c"]);
    expect(ids(withoutBlocks(blocks))).toEqual(ids(blocks));
    // A locked title stays, whatever happens around it.
    expect(ids(withoutBlocks(blocks.map((b) => (b.id === "l" ? { ...b, locked: true } : b)), (b) => b.priority === 3))).toEqual(["h2", "scope", "l", "c"]);
  });

  it("keeps a title whose first paragraph is left out while the next one is still about it", () => {
    const text = (id: string, t: string) => ({ kind: "paragraph", id, priority: 1, text: t }) as StoryBlock;
    const name = (id: string, t: string) => ({ kind: "label", id, priority: 1, text: t }) as StoryBlock;
    const blocks = [name("fly", "Fly light service"), text("f1", "Monthly service keeps the fly lights working."), name("drain", "Drain treatment"), text("d1", "Drains are treated on the monthly visit."), text("d2", "Drains are a common breeding site for small flies."), text("aim", "Orkin assesses, implements and monitors.")];
    const left = (...gone: string[]) => withoutBlocks(blocks, (b) => gone.includes(b.id!)).map((b) => b.id);
    expect(left("d1")).toEqual(["fly", "f1", "drain", "d2", "aim"]);
    // Nothing about drains is left, so the title goes instead of naming the wrong text.
    expect(left("d1", "d2")).toEqual(["fly", "f1", "aim"]);
    expect(left("f1")).toEqual(["drain", "d1", "d2", "aim"]);
  });

  it("puts every block in exactly one printed piece, whatever the order", () => {
    const kinds = ["heading", "label", "paragraph", "scope", "twoLists", "schedules"] as const;
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let round = 0; round < 300; round++) {
      const blocks = Array.from({ length: next() % 12 }, (_, i) => ({ kind: kinds[next() % kinds.length], id: `b${i}` })) as unknown as StoryBlock[];
      const groups = printGroups(blocks);
      expect(groups.flat()).toEqual(blocks);
      for (const g of groups) expect(g.slice(0, -1).every((b) => b.kind === "heading" || b.kind === "label")).toBe(true);
    }
  });

  it("never cuts or shortens a locked section to reach the page count", async () => {
    const p = await build(C, factsC, threeServices);
    const long = "Drains are treated on the monthly visit. The record lists each drain by location. Standing water is written down with a photo. Your sanitation team gets the list the same way every month.";
    const story = p.story!;
    p.story = { ...story, blocks: [...story.blocks.slice(0, 1), { kind: "paragraph", id: "mine", priority: 3, text: long, locked: true }, ...story.blocks.slice(1)] };
    p.document.options.length = "one_page";
    expect((await print(p)).flat).toContain(long);
  }, 60_000);

  it("fails the check when a service description is not on the pages", async () => {
    const p = await build(C, factsC, threeServices);
    const { text } = await print(p);
    const cut = text.replace(/Fly light care/gi, "");
    const missing = matchReport(p, { pdfText: cut }).findings.filter((f) => /^Missing from the PDF/.test(f.title));
    expect(missing).toMatchObject([{ severity: "fail", title: "Missing from the PDF: what Fly light care includes" }]);
  }, 60_000);
});

describe("each point once", () => {
  const card = (p: Proposal) => p.story!.blocks.flatMap((b) => (b.kind === "scope" ? b.cards : []))[0];
  it("leaves out bullets, notes and figures that only repeat the deal lines", async () => {
    const p = await build(
      A,
      factsA,
      words([
        paragraph("Rodent activity was reported near the loading docks. We propose two visits a month for 12 months because early signs change within weeks."),
        { kind: "stats", id: "", priority: 2, title: "Control plan at a glance", stats: [{ value: "120", label: "Existing stations" }, { value: "60", label: "Inspected at each visit" }, { value: "2", label: "Visits each month" }, { value: "12", label: "Months" }] },
        label("What happens at each visit"),
        { kind: "steps", id: "", priority: 1, title: "", items: [{ title: "", body: "" }] },
        { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior Rodent Program", bullets: ["Service the 120 existing exterior bait stations; no new stations are installed.", "Open each station, check the bait and secure the lid."] }] },
        { kind: "note", id: "", priority: 2, text: "This proposal covers the exterior only: interior service, interior devices and new or replacement stations are not included." },
      ]),
    );
    expect(card(p).extra).toEqual(["Open each station, check the bait and secure the lid."]);
    const text = JSON.stringify(p.story!.blocks);
    expect(text).not.toContain("at a glance");
    expect(text).not.toContain("covers the exterior only");
    // A label whose block had nothing usable goes too.
    expect(text).not.toContain("What happens at each visit");
  });
  it("keeps a bullet that adds how or where the work is done", async () => {
    const p = await build(B, factsB, words([paragraph("One installation project."), { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Installation", bullets: ["All 120 stations are new and installed by Orkin at the agreed exterior locations.", "Stations are placed along exterior walls and edges where rodents travel."] }] }]));
    expect(card(p).extra).toEqual(["Stations are placed along exterior walls and edges where rodents travel."]);
  });
  it("measures how much of a sentence is already said", () => {
    const lines = ["Interior service and interior devices are not included.", "New or replacement stations are not included."];
    expect(saidIn("Interior devices are not included.", lines)).toBe(1);
    expect(saidIn("No new stations are needed because the 120 on site already cover the perimeter.", lines)).toBeLessThan(0.4);
  });
});
