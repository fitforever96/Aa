import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emailKey, kickoffEmail } from "@/lib/ops/email";
import { kickoffOf, mapLine, openQuestions, settledQuestions } from "@/lib/ops/kickoff";
import { cancelSale, confirmSale, emptyHandoff, handoffState, mapsForBranch, releaseHandoff } from "@/lib/ops/store";
import { changeStatus, deleteProposal, duplicateProposal } from "@/lib/actions";
import { composeTurn } from "@/lib/composer/run";
import { toFacts } from "@/lib/composer/facts";
import { ensureSeeded, exportBackup, importBackup, restoreVersion, saveProposal, setDB, snapshotVersion, StudioDB, withMapsOf } from "@/lib/db";
import { priceProposal } from "@/lib/engine/pricing";
import { leaveOut, MapConflict, mapDrafts, mapsOf, mayHold, putBack, removeMap, revisionOf, saveMap, soundMap, whyClosed } from "@/lib/maps/store";
import { KINDS } from "@/lib/maps/kinds";
import { ownMaps } from "@/lib/maps/read";
import type { PlacementMap } from "@/lib/maps/types";
import { customerTerms } from "@/lib/negotiation/reply";
import { commercialKey, documentKey } from "@/lib/quote/key";
import { storyFacts } from "@/lib/story/ai";
import { storyBody } from "@/lib/story/request";
import type { Proposal } from "@/lib/types";
import { writerContext } from "@/lib/writer/aiPayload";
import { A, B, nothing, pagesFor, wordsA } from "./claude";
import { blank, dense, perimeter, pin, receiving, shape } from "./maps";
import "../maps/src/scene.js";

/** Everything that would have gone to the AI, and the answers prepared for it. */
const asked = vi.hoisted(() => ({ sent: [] as { path: string; body: unknown }[], answers: [] as unknown[] }));
vi.mock("@/lib/client", async (real) => ({
  ...(await real<object>()),
  aiCall: async (path: string, body: { pieces: Parameters<typeof pagesFor>[0]; most: number | null; priceLater: boolean }) => {
    asked.sent.push({ path, body });
    const data = path === "/api/ai/design" ? pagesFor(body.pieces, {}, body) : asked.answers.shift();
    if (!data) throw new Error(`Nothing prepared for ${path}`);
    return { data, meta: null };
  },
}));

let d: StudioDB;
beforeEach(async () => {
  d = new StudioDB(`maps-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
afterEach(() => vi.unstubAllEnvs());

const quote = async (request = A): Promise<Proposal> => (await composeTurn({ request, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const stored = async (id: string) => (await d.proposals.get(id))!;
const put = async (p: Proposal, map: PlacementMap = receiving()) => saveMap({ proposalId: p.id, expectedRevision: revisionOf(await stored(p.id)), map });
/** Everything about a proposal that isn't a drawing or the time of the last save. */
const rest = ({ placementMaps: _, updatedAt: _at, ...p }: Proposal) => p;
/** The whole priced result, down to every component and explanation. */
const priced = (p: Proposal) => JSON.parse(JSON.stringify(priceProposal(p)));

describe("a map in a proposal", () => {
  it("is added, and nothing else in the proposal moves", async () => {
    const before = await quote();
    const p = await put(before);
    expect(mapsOf(p).map((m) => [m.area, m.pins.length, m.objects.length])).toEqual([["Receiving suite", 6, 43]]);
    expect(mapsOf(p)[0].savedAt).toBe((await stored(p.id)).placementMaps![0].savedAt);
    expect(rest(await stored(p.id))).toEqual(rest(before));
    expect(priced(p)).toEqual(priced(before));
    expect([commercialKey(p), p.quote]).toEqual([commercialKey(before), before.quote]);
    expect(p.updatedAt > before.updatedAt).toBe(true);
    // The customer's PDF is out of date, the deal is not.
    expect(documentKey(p)).not.toBe(documentKey(before));
    expect(await d.versions.where("proposalId").equals(p.id).count()).toBe(0);
  });

  it("keeps a quote version that an app update would have counted up", async () => {
    const q = await quote();
    await d.proposals.put({ ...q, quote: { ...q.quote!, version: 3, key: "from-an-earlier-app" } });
    const p = await put(q);
    expect(p.quote).toEqual({ ...q.quote!, version: 3, key: "from-an-earlier-app" });
  });

  it("is replaced in its place when it is edited, stays left out, and the earlier drawing can be brought back", async () => {
    let p = await put(await quote());
    p = await put(p, perimeter());
    const [first, second] = mapsOf(p);
    p = await leaveOut({ proposalId: p.id, expectedRevision: revisionOf(p), mapId: first.id, out: true });
    const was = documentKey(p);
    p = await put(p, { ...first, area: "Receiving and dispatch", pins: first.pins.slice(0, 2), leftOut: undefined });
    expect(mapsOf(p).map((m) => [m.id, m.area, m.leftOut ?? false, m.pins.length])).toEqual([[first.id, "Receiving and dispatch", true, 2], [second.id, "Building perimeter", false, 6]]);
    // It isn't printed, so the finished PDF is still right.
    expect(documentKey(p)).toBe(was);
    const kept = (await d.versions.where("proposalId").equals(p.id).toArray()).at(-1)!;
    expect(kept.reason).toBe("Before: the map “Receiving suite” was changed");
    const back = await restoreVersion(kept.id);
    expect(mapsOf(back)[0]).toMatchObject({ area: "Receiving suite", leftOut: true });
    expect(mapsOf(back)[0].pins).toHaveLength(6);
    p = await leaveOut({ proposalId: back.id, expectedRevision: revisionOf(back), mapId: first.id, out: false });
    expect(mapsOf(p)[0]).not.toHaveProperty("leftOut");
  });

  it("can be removed, and a proposal without maps is again exactly what it was", async () => {
    const before = await quote();
    let p = await put(before);
    const [m] = mapsOf(p);
    p = await removeMap({ proposalId: p.id, expectedRevision: revisionOf(p), mapId: m.id });
    expect(p).not.toHaveProperty("placementMaps");
    expect(rest(await stored(p.id))).toEqual(rest(before));
    expect(documentKey(p)).toBe(documentKey(before));
    // Nothing to remove, nothing to save.
    expect(await removeMap({ proposalId: p.id, expectedRevision: revisionOf(p), mapId: m.id })).toEqual(p);
    expect(mapsOf(await restoreVersion((await d.versions.where("proposalId").equals(p.id).toArray())[0].id))).toHaveLength(1);
  });

  it("comes back after a removal: same place, same state, once, and only where it may", async () => {
    let p = await put(await put(await put(await quote()), perimeter()), blank({ id: "third", pins: [pin({})] }));
    const at = 1;
    const map = mapsOf(p)[at];
    p = await leaveOut({ proposalId: p.id, expectedRevision: revisionOf(p), mapId: map.id, out: true });
    const was = mapsOf(p);
    const removed = await removeMap({ proposalId: p.id, expectedRevision: revisionOf(p), mapId: map.id });
    p = await putBack({ proposalId: p.id, expectedRevision: revisionOf(removed), map: was[at], at });
    expect(mapsOf(await stored(p.id))).toEqual(was);
    expect(mapsOf(p)[at]).toMatchObject({ leftOut: true, savedAt: map.savedAt });
    // A second tap changes nothing, not even the time of the last save.
    expect(await putBack({ proposalId: p.id, expectedRevision: revisionOf(p), map: was[at], at })).toEqual(p);
    // A place that is no longer there is the end of the list.
    p = await removeMap({ proposalId: p.id, expectedRevision: revisionOf(p), mapId: map.id });
    await expect(putBack({ proposalId: p.id, expectedRevision: revisionOf(removed), map: was[at], at })).rejects.toThrow(/changed after you opened the map/);
    await expect(putBack({ proposalId: p.id, expectedRevision: revisionOf(p), map: { ...was[at], width: 1 }, at })).rejects.toThrow(MapConflict);
    p = await putBack({ proposalId: p.id, expectedRevision: revisionOf(p), map: was[at], at: 9 });
    expect(mapsOf(p).map((m) => m.id)).toEqual([was[0].id, was[2].id, was[1].id]);
    const sent = await changeStatus(p.id, "sent");
    await expect(putBack({ proposalId: p.id, expectedRevision: revisionOf(sent), map: receiving({ id: "other" }), at: 0 })).rejects.toThrow(/set it back to Draft/);
  });

  it("carries the site's name, and never what only tells two proposals apart in the list", async () => {
    const one = await quote();
    const two = await duplicateProposal(one.id);
    const list = await mapDrafts();
    expect(list.map((x) => x.title)).toEqual([`${one.customer.name}, ${one.title} (copy)`, `${one.customer.name}, ${one.title}`]);
    expect(mapsOf(await put(two, blank({ id: "a", title: list[0].title, pins: [pin({})] })))[0].title).toBe("Harbor Point Logistics");
    expect(mapsOf(await put(two, blank({ id: "b", title: "Untitled site", pins: [pin({})] })))[1].title).toBe("Harbor Point Logistics");
    expect(mapsOf(await put(two, blank({ id: "c", title: "Harbor Point, gate 4", pins: [pin({})] })))[2].title).toBe("Harbor Point, gate 4");
    await duplicateProposal(one.id);
    expect((await mapDrafts()).slice(0, 2).every((x) => /\(copy\), started \w{3} \d+, \d+:\d\d [AP]M$/.test(x.title))).toBe(true);
  });

  it("put into the proposal of another customer, it doesn't take the first one's name along", async () => {
    const harbor = await quote();
    const lakeside = await quote(B);
    const [m] = mapsOf(await put(harbor, receiving({ title: "Harbor Point Logistics" })));
    const copy = mapsOf(await put(lakeside, { ...m, id: "copy" }))[0];
    expect([copy.title, copy.area]).toEqual(["Lakeside Demo Warehouse", m.area]);
    // A name the rep typed stays, also when the map is saved again.
    expect(mapsOf(await put(lakeside, { ...copy, title: "Lakeside, building 2" }))[0].title).toBe("Lakeside, building 2");
    expect(mapsOf(await put(lakeside, { ...copy, title: "Harbor Point Logistics" }))[0].title).toBe("Harbor Point Logistics");
  });
});

describe("a map never lands where it doesn't belong", () => {
  it("not on a proposal that changed in the meantime, and nothing of it is saved", async () => {
    const p = await quote();
    const [draft] = await mapDrafts();
    expect(draft).toMatchObject({ id: p.id, title: "Harbor Point Logistics", updated: p.updatedAt, maps: [] });
    await new Promise((r) => setTimeout(r, 3));
    await saveProposal({ ...(await stored(p.id)), internalNotes: "Changed in another window." });
    const now = await stored(p.id);
    await expect(saveMap({ proposalId: p.id, expectedRevision: draft.revision, map: receiving() })).rejects.toThrow(MapConflict);
    await expect(saveMap({ proposalId: p.id, expectedRevision: draft.revision, map: receiving() })).rejects.toThrow(/changed after you opened the map, so nothing was saved to it\. Open the map again/);
    expect(await stored(p.id)).toEqual(now);
  });

  it("only one of two maps saved from the same state goes in, the other one is told", async () => {
    const p = await quote();
    const at = revisionOf(p);
    const both = await Promise.allSettled([saveMap({ proposalId: p.id, expectedRevision: at, map: receiving() }), saveMap({ proposalId: p.id, expectedRevision: at, map: perimeter() })]);
    expect(both.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(mapsOf(await stored(p.id))).toHaveLength(1);
  });

  it("not on one that somebody relies on, whatever its state is called", async () => {
    const p = await put(await quote());
    const [m] = mapsOf(p);
    for (const status of ["awaiting_approval", "approved", "sent", "active", "archived"] as const) {
      const q = status === "active" ? await saveProposal({ ...(await stored(p.id)), status }) : await changeStatus(p.id, status);
      const now = await stored(p.id);
      const at = { proposalId: p.id, expectedRevision: revisionOf(q) };
      expect(mayHold(q), status).toBe(false);
      expect((await mapDrafts()).map((x) => x.id), status).not.toContain(p.id);
      for (const write of [() => saveMap({ ...at, map: perimeter() }), () => saveMap({ ...at, map: { ...m, area: "Other" } }), () => removeMap({ ...at, mapId: m.id }), () => leaveOut({ ...at, mapId: m.id, out: true })]) await expect(write(), status).rejects.toThrow(/set it back to Draft/);
      expect(await stored(p.id), status).toEqual(now);
    }
    // The app's own way back. What was sent is still there as a version, with its map.
    const open = await changeStatus(p.id, "draft");
    expect(mayHold(open)).toBe(true);
    expect(mapsOf(await put(open, perimeter()))).toHaveLength(2);
    const sent = (await d.versions.where("proposalId").equals(p.id).toArray()).find((v) => v.reason === "Status: Sent")!;
    expect(mapsOf(sent.snapshot).map((x) => x.area)).toEqual(["Receiving suite"]);
    expect(mayHold(await changeStatus(p.id, "in_review"))).toBe(true);
  });

  it("not on one that was sold, not even when its status is set back. A copy is the way", async () => {
    const p = await put(await quote());
    const sold = await confirmSale(p.id);
    const copyOf = async () => (await d.versions.get(sold.sold!.versionId))!.snapshot;
    const before = await copyOf();
    const again = await changeStatus(p.id, "draft");
    expect([again.status, mayHold(again), whyClosed(again)]).toEqual(["draft", false, whyClosed(sold)]);
    await expect(put(again, perimeter())).rejects.toThrow(/sold.*Make a copy to change/);
    const copy = await duplicateProposal(p.id);
    expect(mapsOf(await put(copy, perimeter())).map((m) => m.area)).toEqual(["Receiving suite", "Building perimeter"]);
    expect(await copyOf()).toEqual(before);
    expect(mapsOf(await stored(p.id))).toHaveLength(1);
    // A sale recorded by mistake is taken back, and the proposal is open again.
    expect(mayHold(await cancelSale(p.id))).toBe(true);
  });

  it("says so when the proposal is gone", async () => {
    const p = await quote();
    await deleteProposal(p.id);
    await expect(saveMap({ proposalId: p.id, expectedRevision: revisionOf(p), map: receiving() })).rejects.toThrow(/no longer on this device/);
  });

  it("lists the open proposals, the last one changed first, with their own maps only", async () => {
    const one = await quote();
    await new Promise((r) => setTimeout(r, 3));
    const two = await quote(B);
    await new Promise((r) => setTimeout(r, 3));
    await put(one, receiving());
    const list = await mapDrafts();
    expect(list.map((x) => [x.id, x.maps.map((m) => m.area)])).toEqual([[one.id, ["Receiving suite"]], [two.id, []]]);
    // The editor gets names and drawings. Prices, notes and the conversation stay here.
    expect(Object.keys(list[0]).sort()).toEqual(["id", "maps", "revision", "title", "updated"]);
  });
});

describe("copies, versions and backups", () => {
  it("a copy has drawings of its own", async () => {
    const p = await put(await quote());
    const copy = await duplicateProposal(p.id);
    const [mine, theirs] = [mapsOf(p)[0], mapsOf(copy)[0]];
    expect(theirs.id).not.toBe(mine.id);
    expect({ ...theirs, id: "" }).toEqual({ ...mine, id: "" });
    await removeMap({ proposalId: copy.id, expectedRevision: revisionOf(copy), mapId: theirs.id });
    expect(mapsOf(await stored(p.id))).toHaveLength(1);
    // A proposal without maps is copied as it always was.
    expect(ownMaps(rest(p) as Proposal)).not.toHaveProperty("placementMaps");
  });

  it("maps come back from a backup, and older proposals stay valid", async () => {
    const p = await put(await put(await quote()), perimeter({ leftOut: true }));
    const old = await quote(B);
    const file = JSON.parse(JSON.stringify(await exportBackup()));
    const fresh = new StudioDB(`restored-${Math.random()}`);
    await ensureSeeded(fresh);
    await importBackup(file, "replace", fresh);
    expect((await fresh.proposals.get(p.id))!.placementMaps).toEqual((await stored(p.id)).placementMaps);
    expect(await fresh.proposals.get(old.id)).toEqual(await stored(old.id));
    expect(await fresh.proposals.get(old.id)).not.toHaveProperty("placementMaps");
  });

  it("going back to a version brings its maps, undoing a change of the quote leaves the maps alone", async () => {
    let p = await put(await quote());
    const v = await snapshotVersion(p, "Saved by you");
    p = await put(p, perimeter());
    expect(mapsOf(await restoreVersion(v.id, d, { keepMaps: true })).map((m) => m.area)).toEqual(["Receiving suite", "Building perimeter"]);
    expect(mapsOf(await restoreVersion(v.id)).map((m) => m.area)).toEqual(["Receiving suite"]);
  });

  it("a screen that still holds the proposal from before a map was drawn takes it over", async () => {
    const before = await quote();
    const after = await put(before);
    expect(withMapsOf(before, after).placementMaps).toEqual(after.placementMaps);
    expect(withMapsOf(after, before)).not.toHaveProperty("placementMaps");
    expect(withMapsOf(after, structuredClone(after))).toBe(after);
    expect(withMapsOf(before, before)).toBe(before);
  });
});

describe("what a map may hold", () => {
  const refused = (over: Partial<PlacementMap>) => () => soundMap(blank({ pins: [pin({})], ...over }));
  it("the largest map the editor makes goes in, with its limits kept", () => {
    const m = dense();
    expect(soundMap(m)).toEqual(m);
    expect(refused({ pins: [...m.pins, pin({})] })).toThrow(/up to 300 shapes and 500 points/);
    expect(refused({ objects: [...m.objects, shape({})] })).toThrow(/up to 300 shapes and 500 points/);
  });
  it("says which point or shape has to be put right, and what to do then", () => {
    expect(refused({ width: 5 })).toThrow("The site can be 8 to 2,000 ft wide and deep. Correct its size. Then save the map again.");
    expect(refused({ depth: Number.NaN })).toThrow(/Correct its size/);
    expect(refused({ pins: [pin({}), pin({ x: 90 })] })).toThrow("Point 2 is outside the site. Move it. Then save the map again.");
    expect(refused({ objects: [shape({ w: 0 })] })).toThrow(/Shape 1 has no usable size/);
    expect(refused({ objects: [shape({ kind: "helipad" })] })).toThrow(/Shape 1 is a kind this version doesn’t know/);
    expect(refused({ pins: [pin({ where: "x".repeat(600) })] })).toThrow(/The location of point 1 is too long\. Shorten it to 512 characters/);
    expect(() => soundMap(null as never)).toThrow(MapConflict);
  });
  it("keeps only what belongs to a map", () => {
    const m = soundMap({ ...blank({ source: "data:image/jpeg;base64,AAAA", pitch: 5, pins: [pin({ id: "same", group: "C" as never }), pin({ id: "same", x: 2, where: "  Left\u202e of the door\u0007 " })] }), photo: "data:image/jpeg;base64,AAAA", price: 100 } as never);
    expect(JSON.stringify(m)).not.toMatch(/base64|price/);
    expect([m.source, m.pitch, m.pins[0].group, m.pins[1].where]).toEqual(["Sketch", 25, "", "Left  of the door"]);
    expect(new Set(m.pins.map((x) => x.id)).size).toBe(2);
  });
  it("knows every shape the renderer draws", () => {
    expect([...KINDS].sort()).toEqual([...(globalThis as unknown as { MapScene: { kinds: string[] } }).MapScene.kinds].sort());
  });
});

describe("the branch's sheet", () => {
  const grouped = (m: PlacementMap) => ({ ...m, pins: m.pins.map((x, i) => ({ ...x, group: i < 3 ? ("A" as const) : i < 5 ? ("B" as const) : ("" as const), note: `NOTE ${i}` })) });
  const mapsOn = (p: Proposal, maps?: PlacementMap[]) => kickoffOf(p, maps).sites[0].lists.find((l) => l.key === "maps")?.items;

  it("names every map with its points by kind and group", () => {
    expect(mapLine(receiving({ verified: true }))).toBe("Receiving suite, 6 points. Multi-catch trap: 3. Insect monitor: 2. Inspection point: 1.");
    expect(mapLine(grouped(receiving({ verified: true })))).toBe("Receiving suite, 6 points. Multi-catch trap: 3 (group A). Insect monitor: 2 (group B). Inspection point: 1 (no group).");
    expect(mapLine(perimeter({ leftOut: true, pins: perimeter().pins.map((x, i) => ({ ...x, group: i % 3 ? "A" : "" })) }))).toBe("Building perimeter, 6 points. Bait station: 6 (4 in group A, 2 in no group). Sizes and positions still have to be checked on site. Not in the customer’s proposal.");
    expect(mapLine(blank({ verified: true }))).toBe("Office suite, the layout only.");
  });

  it("has them on the sheet and in the email, and is what it always was without a map", async () => {
    const before = await quote();
    const p = await put(await put(before, grouped(receiving())), perimeter());
    expect(mapsOn(p)).toEqual([...mapsOf(p).map(mapLine), "The technician’s map is a separate internal PDF with the position, group and note of every point."]);
    const mail = kickoffEmail(p, kickoffOf(p), handoffState(p)).body;
    expect(mail).toContain("Placement maps\n- Receiving suite, 6 points. Multi-catch trap: 3 (group A).");
    // Notes stay in the technician's map: the email may be forwarded.
    expect(mail).not.toContain("NOTE");
    const { sites, ...others } = kickoffOf(p);
    expect({ ...others, sites: [{ ...sites[0], lists: sites[0].lists.filter((l) => l.key !== "maps") }] }).toEqual(kickoffOf(before));
    expect(emailKey(p)).not.toBe(emailKey(before));
    vi.stubEnv("NEXT_PUBLIC_PLACEMENT_MAPS", "off");
    expect([kickoffOf(p), emailKey(p)]).toEqual([kickoffOf(before), emailKey(before)]);
  });

  it("takes the maps of what was sold, not a later change", async () => {
    const p = await put(await quote(), receiving());
    expect((await mapsForBranch(p)).map((m) => m.area)).toEqual(["Receiving suite"]);
    const sold = await releaseHandoff((await confirmSale(p.id)).id);
    // Only another way in could still change them, such as a backup of another device.
    await d.proposals.put({ ...sold, placementMaps: [perimeter()] });
    const later = await stored(p.id);
    expect((await mapsForBranch(later)).map((m) => m.area)).toEqual(["Receiving suite"]);
    expect(mapsOn(later, await mapsForBranch(later))![0]).toMatch(/^Receiving suite/);
    // Without the saved copy there is only the proposal itself.
    await d.versions.clear();
    expect((await mapsForBranch(later)).map((m) => m.area)).toEqual(["Building perimeter"]);
  });

  it("doesn't ask what the map shows, and keeps an answer that was given before", async () => {
    const p = await quote(B); // 120 new stations
    const asked = (q: Proposal) => openQuestions(kickoffOf(q)).map((x) => x.text).join("\n");
    const stations = (n: number) => blank({ width: 400, depth: 200, pins: Array.from({ length: n }, (_, i) => pin({ id: `s${i}`, x: 1 + i * 3, group: "A" })) });
    expect(asked(p)).toMatch(/Where do the 120 new stations go\?/);
    expect(asked({ ...p, placementMaps: [stations(119)] })).toMatch(/Where do the 120 new stations go\?/);
    expect(asked({ ...p, placementMaps: [stations(120)] })).not.toMatch(/Where do the 120 new stations go\?/);
    const id = kickoffOf(p).questions.find((q) => q.id.startsWith("place:"))!.id;
    const told = { ...p, placementMaps: [stations(120)], handoff: { ...emptyHandoff(), answers: { [id]: "North side first." } } };
    expect(settledQuestions(kickoffOf(told)).map((q) => q.answer)).toEqual(["North side first."]);
    // Groups count only when every station is in one.
    const route = await quote(A);
    expect(asked({ ...route, placementMaps: [stations(120)] })).not.toMatch(/are in each group/);
    expect(asked({ ...route, placementMaps: [{ ...stations(120), pins: stations(120).pins.map((x, i) => (i ? x : { ...x, group: "" })) }] })).toMatch(/Which stations are in each group\?/);
  });
});

describe("what never leaves", () => {
  const mark = (x: string) => `SENTINEL ${x}`;
  const marked = () => receiving({ title: mark("title"), area: mark("area"), scope: mark("scope"), assumptions: [mark("assumption")], objects: [shape({ label: mark("label") })], pins: [pin({ type: mark("type"), where: mark("where"), note: mark("note"), group: "A" })] });

  it("no part of a map is in a request to the AI, and the map is still there afterwards", async () => {
    const p = await put(await quote(), marked());
    asked.answers.push(nothing("Shorter now.", { wording: "all" }), wordsA);
    const { proposal } = await composeTurn({ proposalId: p.id, request: "Make it shorter and a little friendlier. New page design, please.", attachments: [], useAI: true, length: "auto" });
    expect([...new Set(asked.sent.map((x) => x.path))]).toEqual(["/api/ai/compose", "/api/ai/story", "/api/ai/design"]);
    expect(JSON.stringify(proposal)).toContain("SENTINEL");
    expect(JSON.stringify(asked.sent)).not.toContain("SENTINEL");
    expect((await stored(p.id)).placementMaps).toEqual(p.placementMaps);
  });

  it("nor in any of the parts such requests are made of", async () => {
    const p = await put(await quote(), marked());
    const sections = p.document.sections;
    const sent = [toFacts(p), storyFacts(p, sections), writerContext(p), customerTerms(p, { handles: true }), storyBody(p, sections, { mode: "revise", request: "Shorter, please.", chat: p.chat ?? [], prev: p.story ?? null })];
    expect(JSON.stringify(p)).toContain("SENTINEL");
    expect(JSON.stringify(sent)).not.toContain("SENTINEL");
  });

  it("switched off, there are no maps anywhere, and the saved ones stay", async () => {
    const p = await put(await quote());
    const on = documentKey(p);
    vi.stubEnv("NEXT_PUBLIC_PLACEMENT_MAPS", "off");
    expect([mapsOf(p), await mapDrafts()]).toEqual([[], []]);
    expect(documentKey(p)).toBe(documentKey(rest(p) as Proposal));
    vi.unstubAllEnvs();
    expect(documentKey(await stored(p.id))).toBe(on);
  });
});
