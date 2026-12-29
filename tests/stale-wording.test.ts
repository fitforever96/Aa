import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { composeTurn } from "@/lib/composer/run";
import { editableStory, editQuote, lockBlock, previewQuote } from "@/lib/composer/edit";
import { applyMoves, type Move } from "@/lib/negotiation/moves";
import { leftOut, removeProgram, termsOf } from "@/lib/quote/ledger";
import { blockTexts, documentSentences, matchReport, quoteFacts, sentenceConflict } from "@/lib/quote/match";
import { routesOf, understood } from "@/lib/quote/understood";
import { finalizeAIStory } from "@/lib/story/ai";
import { storyOf } from "@/lib/story/resolve";
import type { EquipmentItem, Proposal, Story, StoryBlock } from "@/lib/types";
import { A, C, wordsA, wordsC } from "./claude";

let items: EquipmentItem[] = [];
beforeEach(async () => {
  const d = new StudioDB(`stale-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  items = await db().equipment.toArray();
});
const quote = async (request: string): Promise<Proposal> => (await composeTurn({ request, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const enabled = (p: Proposal) => p.document.sections.filter((s) => s.enabled);
/** The quote with a document that uses the old deal in every place wording can hide. */
const written = async (request: string, words: typeof wordsA): Promise<Proposal> => {
  const p = await quote(request);
  const { story } = finalizeAIStory(words, p, enabled(p), { mode: "new", request, prev: null });
  const next = { ...p, story };
  await db().proposals.put(next);
  return next;
};
const all = (s: Story) => JSON.stringify([s.hero, s.blocks]);
const move = (over: Partial<Move> & { kind: Move["kind"] }, p: Proposal, i = 0) => ({ id: "m1", programId: p.programs[i].id, words: "", ...over }) as Move;
const change = (p: Proposal, moves: Move[]) => previewQuote(p.id, (x) => applyMoves(x, moves, items));
const fails = (p: Proposal) => matchReport(p).findings.filter((f) => f.severity === "fail");

describe("no sentence outlives the deal it described", () => {
  it("a route that no longer rotates leaves no rotation in the headline, the steps or the scope", async () => {
    const p = await written(A, wordsA);
    expect(all(storyOf(p))).toMatch(/Rotate/);
    const { after, removed } = await change(p, [move({ kind: "coverage", device: routesOf(p.programs[0])[0].key, perVisit: null }, p)]);
    const now = storyOf(after);
    expect(now.hero.tagline).toBe("Inspect  |  Document");
    expect(all(now)).not.toMatch(/rotat|group of stations|60 stations/i);
    expect(removed.join(" ")).toMatch(/group of stations due at that visit/);
    expect(fails(after)).toEqual([]);
    // What is saved is what is shown.
    expect(all(after.story!)).toBe(all(now));
  });

  it("a service that was taken off is gone from the opening, the cards, the reasons and the prices", async () => {
    const p = await written(C, wordsC);
    expect(p.programs).toHaveLength(3);
    const { after } = await change(p, [move({ kind: "remove" }, p, 2)]);
    const now = storyOf(after);
    expect(after.programs).toHaveLength(2);
    // Asking the customer to keep drains clean is not an offer to service them.
    const offered = { ...now, blocks: now.blocks.filter((b) => b.role !== "terms") };
    expect(all(offered)).not.toMatch(/drain/i);
    expect(all(now)).not.toMatch(/three services/i);
    expect(now.blocks.find((b) => b.kind === "paragraph" && !b.role)).toBeTruthy();
    expect(all(after.story!)).toBe(all(now));
    expect(fails(after)).toEqual([]);
    // The rep can see that it was taken off.
    expect(understood(after).flatMap((g) => g.items).some((i) => /taken off/.test(i.label))).toBe(true);
  });

  it("old words in a locked section are kept, pointed out, and hold up the final document", async () => {
    const p = await written(C, wordsC);
    const first = editableStory(p).blocks.find((b) => b.kind === "paragraph" && !b.role)!;
    await lockBlock(p.id, first.id!, true);
    const { proposal: after } = await editQuote(p.id, (x) => removeProgram(x, x.programs[2].id, { origin: "request", source: "Take the drain service out." }), { say: "Took it off." });
    const kept = storyOf(after).blocks.find((b) => b.id === first.id)!;
    expect(blockTexts(kept).join(" ")).toMatch(/drains/);
    const bad = fails(after);
    expect(bad.map((f) => f.title)).toContain("A service that was taken off is still described");
    expect(bad.find((f) => /taken off/.test(f.title))!.source).toBe("Take the drain service out.");
    // The rep is told why the update left it alone.
    expect(bad.find((f) => /taken off/.test(f.title))!.locked).toBe(true);
  });

  it("the service coming back clears the note, and a lookalike that stays is not affected", async () => {
    const p = await quote(C);
    const x = structuredClone(p);
    const gone = x.programs[2];
    removeProgram(x, gone.id);
    expect(leftOut(x).map((g) => g.name)).toEqual([gone.name]);
    x.programs.push(gone);
    expect(leftOut(x)).toEqual([]);
    // "Rodent" is still the subject of the service that stays, so nothing about rodents may go.
    const y = structuredClone(p);
    y.programs.push({ ...structuredClone(p.programs[0]), id: "extra", name: "Exterior rodent program" });
    removeProgram(y, "extra");
    expect(leftOut(y)).toEqual([]);
    expect(termsOf(y).filter((t) => t.kind === "left_out")).toHaveLength(1);
  });

  it("reads rotation talk as rotation only when it is about devices", async () => {
    const p = await quote(A);
    const { after } = await change(p, [move({ kind: "coverage", device: routesOf(p.programs[0])[0].key, perVisit: null }, p)]);
    const q = quoteFacts(after);
    const bad = (s: string) => sentenceConflict(q, s)?.kind;
    for (const s of ["We alternate groups of stations between visits.", "Half of the stations are checked at the first visit.", "The remaining stations follow at the second visit.", "Each visit covers half the stations.", "Open each station in the scheduled group.", "Every station is inspected once a month.", "Both groups are inspected each month.", "A planned rotation covers the exterior."]) expect(bad(s), s).toBeTruthy();
    for (const s of ["Rotate stock so older pallets leave first.", "Bait rotation keeps the product fresh.", "Every station is opened and serviced at each visit.", "Rodents travel along walls rather than open ground.", "The other side of the dock stays clear."]) expect(bad(s), s).toBeUndefined();
    // On the rotating quote the same sentences are fine.
    const was = quoteFacts(p);
    expect(sentenceConflict(was, "We alternate groups of stations between visits.")).toBeNull();
  });

  it("counts services the way a customer would", async () => {
    const p = await quote(C);
    const q = quoteFacts(p);
    expect(sentenceConflict(q, "The plan combines three services.")).toBeNull();
    expect(sentenceConflict(q, "The plan combines four services.")?.kind).toBe("count");
    expect(sentenceConflict(q, "The site receives four services a month.")).toBeNull();
    expect(documentSentences(p).filter((s) => sentenceConflict(q, s))).toEqual([]);
  });
});

export type { StoryBlock };
