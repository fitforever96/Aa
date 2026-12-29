import { describe, it, expect, beforeAll } from "vitest";
import React from "react";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { registerPdfFonts } from "@/lib/pdf/ProposalDocument";
import { StoryDocument } from "@/lib/pdf/StoryDocument";
import { buildStoryModel } from "@/lib/story/resolve";
import { composeStory } from "@/lib/story/compose";
import { finalizeAIStory, reconcileStory, storyFacts } from "@/lib/story/ai";
import { fitStory } from "@/lib/story/fit";
import { analyzePdf, type PdfjsLike } from "@/lib/pdf/qa";
import { runQC } from "@/lib/qc";
import type { StoryOutput } from "@/lib/ai/tasks/story";
import { chargesOf } from "@/lib/quote/charges";
import type { DocLength, Proposal } from "@/lib/types";
import { warehouse, restaurant } from "../scripts/samples";

beforeAll(() => registerPdfFonts(path.resolve("public")));

async function textOf(buf: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: buf.slice() }).promise;
  let s = "";
  for (let i = 1; i <= doc.numPages; i++) s += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
  return s.replace(/\s+/g, " ");
}

async function renderStory(p: Proposal, length: DocLength) {
  p.document.options.length = length;
  const m = buildStoryModel(p);
  return fitStory(m, async (plan, squeeze) => new Uint8Array(await renderToBuffer(<StoryDocument m={m} plan={plan} squeeze={squeeze} />)));
}

describe("Portrait story proposal", () => {
  for (const [length, max] of [["one_page", 1], ["two_page", 2], ["full", 3]] as const) {
    it(`${length}: at most ${max} page(s), every price exact, terms complete, clean layout`, async () => {
      const p = warehouse();
      const fit = await renderStory(p, length);
      expect(fit.pages).toBeLessThanOrEqual(max);
      const text = await textOf(fit.bytes);
      // Whole-dollar prices drop the cents, exactly as the engine computed them.
      for (const price of ["$950", "$325", "$2,409", "$360"]) expect(text).toContain(price);
      for (const e of p.document.sections.find((s) => s.type === "exclusions")!.body.split("\n")) expect(text).toContain(e.replace(/^- /, "").slice(0, 50));
      expect(text).toMatch(/governed by the executed Orkin service agreement/);
      expect(text).not.toMatch(/\$180|technician-min|yield/i);
      const qa = await analyzePdf(fit.bytes, pdfjs as unknown as PdfjsLike);
      for (const id of ["vis_clip", "vis_overlap", "vis_font", "vis_blank"]) {
        const c = qa.checks.find((x) => x.id === id)!;
        expect(c.status, `${id}: ${c.detail}`).toBe("pass");
      }
    }, 120000);
  }

  it("is portrait letter and opens with the site name and stat bar", async () => {
    const fit = await renderStory(restaurant(), "two_page");
    const doc = await pdfjs.getDocument({ data: fit.bytes.slice() }).promise;
    const page = await doc.getPage(1);
    expect(page.view.slice(2)).toEqual([612, 792]);
    const text = await textOf(fit.bytes);
    expect(text).toMatch(/SCOPE OF SERVICE/i);
    // The bar under the title carries figures from the quote.
    const hero = buildStoryModel(restaurant()).hero;
    expect(hero.stats.length).toBeGreaterThan(1);
    for (const x of hero.stats) expect(text.toLowerCase()).toContain(x.value.toLowerCase());
  }, 60000);

  it("rules story never writes amounts in prose", () => {
    const story = composeStory(warehouse(), warehouse().document.sections);
    const prose = JSON.stringify(story.blocks.map((b) => ({ ...b, price: undefined })));
    expect(prose).not.toMatch(/\$\s?\d/);
  });
});

describe("Claude-written story safety", () => {
  const draft = (extra: StoryOutput["blocks"] = []): StoryOutput => ({
    reply: "Done.",
    hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Rodent Program", tagline: "Trapping  |  Exclusion" },
    blocks: [
      { kind: "paragraph", id: "", priority: 1, text: "Activity was reported at the docks. Service costs only $99 per visit. Devices sit on wall lines." },
      { kind: "heading", id: "", priority: 1, title: "Scope of service", accent: "", lead: "" },
      { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Weekly service", bullets: ["Keep device records by location."] }] },
      ...extra,
    ],
  });
  const finalize = (p: Proposal, out: StoryOutput) => finalizeAIStory(out, p, p.document.sections, { mode: "new", request: "Write the proposal.", prev: null, mentioned: new Set() });

  it("removes an amount nobody gave, and prints every approved charge from the quote exactly once", () => {
    const p = warehouse();
    const { story, removed } = finalize(p, draft());
    const json = JSON.stringify(story);
    expect(json).not.toMatch(/\$99/);
    expect(removed.join(" ")).toMatch(/\$99/);
    expect(json).toContain("Activity was reported at the docks.");
    const strip = story.blocks.filter((b) => b.kind === "priceStrip");
    expect(strip).toHaveLength(1);
    const refs = strip.flatMap((b) => (b.kind === "priceStrip" ? b.items.map((i) => JSON.stringify(i.price)) : []));
    expect(refs.sort()).toEqual(chargesOf(p).filter((c) => c.phase !== "option").map((c) => JSON.stringify(c.ref)).sort());
    // The device counts and the terms come from the quote, whatever Claude left out.
    const scope = story.blocks.find((b) => b.kind === "scope");
    expect(scope?.kind === "scope" && scope.cards.length).toBe(p.programs.length);
    expect(JSON.stringify(scope)).toMatch(/50 /);
    expect(story.blocks.some((b) => b.kind === "twoLists")).toBe(true);
    expect(story.source).toBe("ai");
  });

  const cardsOf = (p: Proposal, ...bullets: string[][]) => {
    const out = draft();
    out.blocks[2] = { kind: "scope", id: "", priority: 1, cards: bullets.map((b, i) => ({ program: `p${i}`, title: `Service ${i + 1}`, bullets: b })) };
    const scope = finalize(p, out).story.blocks.find((b) => b.kind === "scope");
    return scope?.kind === "scope" ? scope.cards : [];
  };

  it("two services done the same way each keep their own description", () => {
    const p = warehouse();
    p.programs = [p.programs[0], { ...structuredClone(p.programs[0]), id: "prg_second", name: "Second building" }];
    const same = ["Doors, corners and storage edges are checked for new activity.", "Findings go to your site contact before the technician leaves the building."];
    const [first, second] = cardsOf(p, same, same);
    expect(first.extra).toEqual(same);
    expect(second.extra).toEqual(same);
    // On the page the second one points to the first instead of repeating every line.
    const q = { ...p, story: { ...finalize(p, draft()).story } };
    q.story.blocks = q.story.blocks.map((b) => (b.kind === "scope" ? { ...b, cards: [first, second] } : b));
    const seen = buildStoryModel(q).blocks.find((b) => b.kind === "scope");
    expect(seen?.kind === "scope" && seen.cards.map((c) => c.extra)).toEqual([same, [`The same work as listed for ${first.title}.`]]);
    // The same when the text is carried over into the next revision.
    const story = { ...finalize(p, draft()).story };
    story.blocks = story.blocks.map((b) => (b.kind === "scope" ? { ...b, cards: [first, second] } : b));
    const next = reconcileStory(story, p, p.document.sections).story.blocks.find((b) => b.kind === "scope");
    expect(next?.kind === "scope" && next.cards.map((c) => c.extra)).toEqual([same, same]);
    // Said twice for one service, it still stands there once.
    expect(cardsOf(warehouse(), [...same, same[0]])[0].extra).toEqual(same);
  });

  it("a line of the quote isn't said again in other words", () => {
    const p = warehouse();
    const line = cardsOf(p, [])[0].bullets.find((b) => /\d/.test(b))!;
    const again = `${line.replace(/\.$/, "")}, so that nothing is missed.`;
    const more = "Droppings, gnawing and rub marks near the dock doors are noted with their location.";
    expect(cardsOf(p, [again, more])[0].extra).toEqual([more]);
  });

  it("a reason under its own heading takes that heading instead of a second one", () => {
    const heading = (title: string) => ({ kind: "heading" as const, id: "", priority: 1 as const, title, accent: "", lead: "" });
    const reason = (title: string) => ({ kind: "callout" as const, id: "", priority: 1 as const, title, text: "Weekly visits show a change before it spreads.", emphasis: "" });
    const titles = (...extra: Parameters<typeof draft>) => finalize(warehouse(), draft(...extra)).story.blocks.flatMap((b) => (b.kind === "heading" || b.kind === "callout" ? [`${b.kind}: ${b.title}`] : []));
    expect(titles([heading("Why this visit schedule"), reason("")]).filter((t) => /why/i.test(t))).toEqual(["callout: Why this visit schedule"]);
    // A title of its own stays, and a reason that stands alone still gets one.
    expect(titles([heading("The schedule"), reason("Why weekly")])).toEqual(expect.arrayContaining(["heading: The schedule", "callout: Why weekly"]));
    expect(titles([reason("")])).toContain("callout: Why this plan");
    // More text under the same heading needs the heading.
    expect(titles([heading("The schedule"), reason(""), { kind: "paragraph", id: "", priority: 1, text: "The route starts at the docks." }])).toEqual(expect.arrayContaining(["heading: The schedule", "callout: Why this plan"]));
  });

  it("facts sent to Claude carry no prices, costs or internal rates", () => {
    const p = warehouse();
    p.internalNotes = "SENTINEL-FLOOR 4400";
    const facts = JSON.stringify(storyFacts(p, p.document.sections));
    expect(facts).not.toMatch(/\$\s?\d|18000|laborRate|technicianMinutes|Cents|SENTINEL/);
  });

  it("an emergency or eradication promise is taken out before it can reach the document, and still fails the legal check if typed by hand", () => {
    const p = warehouse();
    const promise: StoryOutput["blocks"][number] = { kind: "callout", id: "", priority: 2, title: "Fast", text: "Orkin will be on-site within 24 hours and will eliminate all rodents.", emphasis: "" };
    const { story, removed } = finalize(p, draft([promise]));
    expect(removed, JSON.stringify(removed)).toHaveLength(2);
    expect(JSON.stringify(story)).not.toMatch(/24 hours|eliminate all/);
    p.story = { ...story, blocks: [...story.blocks, { ...promise, id: "typed" }] };
    expect(runQC(p).filter((c) => c.status === "fail" && c.group === "legal").length).toBeGreaterThan(0);
  });
});
