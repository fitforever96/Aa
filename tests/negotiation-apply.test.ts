import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, ensureSeeded, restoreVersion, saveProposal, setDB, StudioDB } from "@/lib/db";
import { approvalState, deleteProposal, withStatus } from "@/lib/actions";
import { composeTurn } from "@/lib/composer/run";
import { editableStory, editQuote, lockBlock, NewerQuote } from "@/lib/composer/edit";
import type { Costs } from "@/lib/engine/profit";
import { affected } from "@/lib/negotiation/affects";
import { applyPath, impactOf, previewPath, sayApplied } from "@/lib/negotiation/apply";
import { applyMoves, movesFromFinding, type Move } from "@/lib/negotiation/moves";
import { compare, type Path } from "@/lib/negotiation/options";
import { writeReplies } from "@/lib/negotiation/read";
import { loadTalk, newTalk, saveTalk } from "@/lib/negotiation/store";
import { loadSheet, updateSheet } from "@/lib/profit/sheet";
import { chargesOf } from "@/lib/quote/charges";
import { commercialKey } from "@/lib/quote/key";
import { matchReport } from "@/lib/quote/match";
import { routesOf } from "@/lib/quote/understood";
import type { EquipmentItem, Proposal } from "@/lib/types";
import { A } from "./claude";
import { inUnits } from "@/lib/desktop/scope";

const $ = (n: number) => Math.round(n * 100);
let items: EquipmentItem[] = [];
beforeEach(async () => {
  const d = new StudioDB(`apply-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  items = await db().equipment.toArray();
});
const quote = async (): Promise<Proposal> => (await composeTurn({ request: A, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const costsA = (p: Proposal): Costs => {
  const pr = p.programs[0];
  return { wage: $(50), visit: { [pr.id]: { people: 1, fixed: 60, each: { [pr.equipment[0].id]: 2 } } }, supplies: { [pr.id]: { cents: $(50), per: "visit" } }, sales: { kind: "rate", pct: 10, on: "service" }, production: { kind: "none" }, other: [], target: 50 };
};
const ASK = "Can you check all 120 stations at every visit for the same price?";
const every = (p: Proposal): Move[] => [{ id: "m1", programId: p.programs[0].id, words: ASK, kind: "coverage", device: routesOf(p.programs[0])[0].key, perVisit: null }];
const options = (p: Proposal, moves = every(p), costs = costsA(p)) => compare({ proposal: p, costs, items, moves, samePrice: true });
const stored = async (id: string) => (await db().proposals.get(id))!;
const text = (p: Proposal) => JSON.stringify([editableStory(p).hero, editableStory(p).blocks]);
const price = (p: Proposal) => chargesOf(p).find((c) => c.phase === "recurring")!.cents;
const coverage = (p: Proposal) => routesOf(p.programs[0])[0].coverage;

describe("applying an agreed change", () => {
  it("nothing is saved while options are compared and reviewed", async () => {
    const p = await quote();
    const was = JSON.stringify(await stored(p.id));
    const versions = await db().versions.count();
    const c = options(p);
    const v = await previewPath(p, c.counter!.moves);
    expect(price(v.after)).toBe($(750));
    expect(JSON.stringify(await stored(p.id))).toBe(was);
    expect(await db().versions.count()).toBe(versions);
  });

  it("saves the counteroffer as a new version that matches itself everywhere", async () => {
    const p = await quote();
    await updateSheet(p, (s) => void (s.costs = costsA(p)), items);
    const c = options(p);
    const v = await previewPath(p, c.counter!.moves);
    const { proposal: next, turn } = await applyPath(p, c.counter!.moves, v.before.updatedAt);
    expect([price(next), coverage(next).perVisit, coverage(next).rotates, next.quote!.version]).toEqual([$(750), 120, false, p.quote!.version + 1]);
    expect(commercialKey(next)).toBe(commercialKey(v.after));
    // The document says the new deal and nothing of the old one.
    expect(matchReport(next).findings.filter((f) => f.severity === "fail")).toEqual([]);
    expect(text(next)).not.toMatch(/\$500|60 stations|remaining 60/);
    // A saved edit elsewhere doesn't bring the old price back.
    expect(price((await editQuote(next.id, (x) => void (x.title = "Renamed"), { say: "Renamed." })).proposal)).toBe($(750));
    // The worksheet keeps the figures of both versions.
    const log = (await loadSheet(p.id))!.log;
    expect(log.at(-1)).toMatchObject({ version: next.quote!.version });
    // The history can be read by Claude later, so it holds customer terms only.
    expect(turn.text).toContain(inUnits("$750 per visit"));
    expect(turn.text).not.toMatch(/profit|margin|cost|labor|target|expense|50%/i);
  });

  it("undo brings back the exact deal and wording, and the next save keeps them", async () => {
    const p = await quote();
    const c = options(p);
    const { turn } = await applyPath(p, c.counter!.moves, (await stored(p.id)).updatedAt);
    const back = await restoreVersion(turn.beforeVersionId!);
    expect([commercialKey(back), text(back)]).toEqual([commercialKey(p), text(p)]);
    const again = (await editQuote(p.id, (x) => void (x.title = "Renamed"), { say: "Renamed." })).proposal;
    expect([price(again), coverage(again).perVisit]).toEqual([$(500), 60]);
  });

  it("is refused when the quote changed in the meantime, and leaves that change alone", async () => {
    const p = await quote();
    const c = options(p);
    const stamp = (await stored(p.id)).updatedAt;
    await new Promise((r) => setTimeout(r, 3));
    const other = (await editQuote(p.id, (x) => applyMoves(x, [{ id: "x", words: "", programId: p.programs[0].id, kind: "term", months: 24 }], items), { say: "Two years." })).proposal;
    await expect(applyPath(p, c.counter!.moves, stamp)).rejects.toBeInstanceOf(NewerQuote);
    expect(commercialKey(await stored(p.id))).toBe(commercialKey(other));
  });

  it("ten percent off changes the price and nothing else", async () => {
    const p = await quote();
    const c = compare({ proposal: p, costs: costsA(p), items, moves: [{ id: "d", words: "", programId: null, kind: "discount", pct: 10 }], samePrice: false });
    const { proposal: next } = await applyPath(p, c.accept.moves, (await stored(p.id)).updatedAt);
    expect(price(next)).toBe($(450));
    expect(coverage(next)).toEqual(coverage(p));
    expect(affected(p, next).filter((a) => a.changed).map((a) => a.key)).toEqual(["price"]);
    expect(text(next)).not.toContain("$500");
    const s = c.accept.profit.sums.combined;
    expect([s.revenue, s.profit, Math.round(s.margin! * 100) / 100]).toEqual([$(10800), $(4920), 45.56]);
  });

  it("names what the request touches and what it leaves alone", async () => {
    const p = await quote();
    const areas = affected(p, options(p).accept.proposal);
    expect(areas.filter((a) => a.changed)).toEqual([{ key: "coverage", label: "Coverage", now: "60 of 120 stations at each visit, every one once per month", then: "All 120 stations at every visit", changed: true }]);
    expect(areas.map((a) => a.key)).toEqual(expect.arrayContaining(["site", "quantity", "visits", "term", "price", "fees", "exclusions"]));
  });

  it("a locked section with the old terms is shown before anything is applied", async () => {
    const p = await quote();
    const b = editableStory(p).blocks.find((x) => x.kind === "paragraph" && /60/.test(JSON.stringify(x))) ?? editableStory(p).blocks.find((x) => x.kind === "paragraph")!;
    const locked = await lockBlock(p.id, b.id!, true);
    const said = JSON.stringify(b);
    const v = await previewPath(locked, options(locked).counter!.moves);
    if (/60/.test(said)) expect(v.open.length).toBeGreaterThan(0);
    // Locked words are never rewritten behind the rep's back.
    expect(JSON.stringify(editableStory(v.after).blocks.find((x) => x.id === b.id))).toContain(JSON.stringify("text" in b ? b.text : "").slice(1, 40));
  });
});

describe("approvals, sales and handoffs belong to a version", () => {
  it("an approval is superseded by the change and says so beforehand", async () => {
    const p = await saveProposal(withStatus(await quote(), "approved"));
    expect(approvalState(p)).toBe("current");
    const c = options(p);
    expect(impactOf(p, [], null).map((i) => i.title)).toEqual(["Customer proposal", "Approval"]);
    const { proposal: next } = await applyPath(p, c.counter!.moves, (await stored(p.id)).updatedAt);
    expect(approvalState(next)).toBe("superseded");
    expect(next.approvedSnapshot!.version).toBe(p.quote!.version);
  });

  it("a sold deal stays on record and the change is an amendment", async () => {
    const q = await quote();
    const sold = { at: "2026-12-01T12:00:00.000Z", key: commercialKey(q), version: q.quote!.version, versionId: "v1" };
    const p = await saveProposal({ ...withStatus(q, "active"), sold, handoff: { released: sold, answers: {}, extra: [], email: null, history: [] } });
    const c = options(p);
    const impact = impactOf(p, [], null);
    expect(impact.map((i) => i.title)).toEqual(["Amendment to a sold deal", "Customer proposal", "Operations handoff"]);
    expect(sayApplied(p, c.counter!.moves)).toMatch(/^Applied the amendment\./);
    const { proposal: next, turn } = await applyPath(p, c.counter!.moves, (await stored(p.id)).updatedAt);
    expect(next.sold).toEqual(sold);
    expect(next.quote!.version).toBe(2);
    const back = await restoreVersion(turn.beforeVersionId!);
    expect([back.sold, back.status, commercialKey(back)]).toEqual([sold, "active", sold.key]);
  });
});

describe("the comparison itself", () => {
  it("is still there after closing and reopening, and goes with the proposal", async () => {
    const p = await quote();
    const t = { ...newTalk(), message: ASK, asked: ASK, key: commercialKey(p), reading: { ask: "", moves: every(p), samePrice: true, question: null, notes: [] }, chosen: "counter" as const };
    await saveTalk(p.id, t);
    expect(await loadTalk(p.id)).toMatchObject({ asked: ASK, chosen: "counter", reading: { samePrice: true } });
    // Never inside the proposal, so it can't reach a backup, a customer file or a request.
    expect(JSON.stringify(await stored(p.id))).not.toContain(ASK);
    await deleteProposal(p.id);
    expect(await loadTalk(p.id)).toBeNull();
  });

  it("work the document describes but the quote doesn't have can be priced", async () => {
    const p = await quote();
    const f = { id: "f", severity: "fail" as const, title: "", source: "", found: "", consequence: "", where: "document" as const, fixes: [], programId: p.programs[0].id, sentence: "We check all 120 stations at every visit." };
    expect(movesFromFinding(p, { ...f, scope: { device: "station", perVisit: "all" } })).toMatchObject([{ kind: "coverage", perVisit: null }]);
    expect(movesFromFinding(p, { ...f, scope: { device: "station", total: 150 } })).toMatchObject([{ kind: "count", count: 150 }]);
    expect(movesFromFinding(p, { ...f, scope: { frequency: { kind: "weekly" } } })).toMatchObject([{ kind: "frequency", frequency: { kind: "weekly" } }]);
    expect(movesFromFinding(p, { ...f, scope: { device: "fly_light", total: 4 } })).toMatchObject([{ kind: "add", device: "fly_light", count: 4, status: "new" }]);
    expect(movesFromFinding(p, { ...f, scope: undefined })).toEqual([]);
  });
});

describe("wording Claude has to write again", () => {
  it("goes back once with the reason and never with a private or new figure", async () => {
    const p = await quote();
    const c = options(p);
    const sent: { options: { path: Path["id"] }[]; wish: string | null }[] = [];
    const call = async <T,>(_: string, body: unknown) => {
      sent.push(body as (typeof sent)[number]);
      const first = sent.length === 1;
      const say = { keep: "We can keep the current $500 per visit.", accept: "We can do that for $500 per visit.", counter: first ? "We can do that for $600 per visit." : "We can inspect all 120 stations at every visit for [PRICE]." };
      return { data: { replies: (body as (typeof sent)[number]).options.map((o) => ({ path: o.path, text: say[o.path] })) } as T, meta: null };
    };
    const r = await writeReplies(call, p, c, ASK, "customer", undefined);
    expect(sent.map((s) => s.options.map((o) => o.path))).toEqual([["keep", "accept", "counter"], ["counter"]]);
    expect(r.replies.counter).toEqual({ text: "We can inspect all 120 stations at every visit for [PRICE]." });
    expect(JSON.stringify(sent)).not.toMatch(/750|profit|margin|2,400|6,000|\b50%|hour/i);
  });

  it("is left out when the second try doesn't fit either, with the reason", async () => {
    const p = await quote();
    const call = async <T,>(_: string, body: unknown) => ({ data: { replies: (body as { options: { path: string }[] }).options.map((o) => ({ path: o.path, text: "We guarantee it for $1 per visit." })) } as T, meta: null });
    const r = await writeReplies(call, p, options(p), ASK, "customer", undefined, { only: ["counter"] });
    expect(r.replies.counter!.text).toBe("");
    expect(r.replies.counter!.why).toBeTruthy();
  });
});
