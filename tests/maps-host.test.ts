import { afterEach, describe, expect, it, vi } from "vitest";
import { fault } from "@/lib/ai/meta";
import { AIError } from "@/lib/client";
import { openMapEditor, type EditorHost } from "@/lib/maps/host";
import { MapConflict } from "@/lib/maps/store";
import type { MapAnswer, MapRequest } from "@/lib/maps/types";

/** The bridge between the app and the editor's frame, with a stand-in for the window. Every site is made up. */

const HOME = "https://workspace.example";
/** REDACT marks what must not cross. INTERNAL is the technician's note: it goes to the editor and to the store, never to an AI. */
const fixture = {
  version: 1, id: "map-a", title: "Test building", area: "Lobby", width: 50, depth: 23, pitch: 50, angle: 12,
  objects: [{ kind: "bar", id: "bar-01", x: 20, y: 10, w: 22, d: 2, angle: 0, label: "Lobby bar", unknown: "REDACT" }],
  pins: [{ type: "Floor drain", id: "p1", x: 14, y: 6, where: "Behind bar", note: "INTERNAL", group: "A", unknown: "REDACT" }],
  source: "Sketch", scope: "Check drain", verified: true, demo: false, assumptions: ["Check scale"], sourceImage: "REDACT",
};
const records = [
  { id: "old", title: "Earlier property", updated: "2026-01-01T00:00:00Z", revision: "r0", maps: [] },
  { id: "new", title: "Recent property", updated: "2026-02-01T00:00:00Z", revision: "r1", maps: [fixture], apiKey: "REDACT", isResidential: false, status: "draft", segment: "commercial" },
  ...[{ locked: true }, { status: "sold" }, { isResidential: true }, { writable: false }, { segment: "residential" }, { readOnly: true }, { status: "approved" }, { archived: true }].map((p, i) => ({ id: `other${i}`, title: "REDACT", revision: "r1", updated: 0, ...p })),
];

type Message = Record<string, unknown> & { kind: string; requestId?: string; error?: string; result?: { map?: { verified?: boolean; pins: { originalIndex: number; where: string }[] }; pins?: { note?: string }[] } };
interface Init { kind: string; ai: boolean; aiName: string; proposalId?: string; mapId?: string; proposals: { id: string; maps: { pins: { note: string }[] }[] }[] }

function harness(extra: Partial<EditorHost> = {}) {
  const made: { src: string; title: string; contentWindow: { postMessage: (m: unknown, to: string) => void } }[] = [];
  const received: Message[] = [];
  const saves: Parameters<EditorHost["save"]>[0][] = [];
  const listeners = new Set<(e: unknown) => unknown>();
  let cleaned = 0;
  let closed = 0;
  class Element {
    style = {};
    appendChild() {}
    remove() {
      cleaned++;
    }
  }
  vi.stubGlobal("document", {
    createElement: (tag: string) => {
      expect(tag).toBe("iframe");
      const frame = Object.assign(new Element(), { src: "", title: "", contentWindow: { postMessage: (m: unknown, to: string) => (expect(to).toBe(HOME), void received.push(structuredClone(m) as Message)) } });
      made.push(frame);
      return frame;
    },
  });
  vi.stubGlobal("window", { location: { href: `${HOME}/Aa/proposal`, origin: HOME }, addEventListener: (_: string, f: (e: unknown) => unknown) => listeners.add(f), removeEventListener: (_: string, f: (e: unknown) => unknown) => listeners.delete(f) });
  const drafts = structuredClone(records) as unknown as Record<string, unknown>[];
  const opts: EditorHost = { container: new Element() as unknown as HTMLElement, src: "/Aa/map-editor/index.html", listProposals: async () => drafts as never, save: async (x) => void saves.push(structuredClone(x)), close: () => void closed++, ...extra };
  const send = (data: unknown, over: Record<string, unknown> = {}) => Promise.all([...listeners].map((f) => f({ origin: HOME, source: made.at(-1)?.contentWindow, data, ...over })));
  return { opts, open: () => openMapEditor(opts), send, received, saves, drafts, made, get init() { return received[0] as unknown as Init; }, stats: () => ({ closed, cleaned, listeners: listeners.size }) };
}
afterEach(() => vi.unstubAllGlobals());

const ready = { kind: "ps:ready" };
const attach = { kind: "ps:attach", requestId: "write-1", proposalId: "new", expectedRevision: "r1", map: fixture };
const drawn = (over: object = {}) => ({ map: { ...fixture, ...over }, pins: fixture.pins, apiKey: "REDACT" }) as unknown as MapAnswer;

describe("opening", () => {
  it("only this app's own page, and only a proposal and a map that are there", async () => {
    const h = harness();
    for (const src of ["//attacker.example/maps", "javascript:alert(1)", "file:///tmp/map", "https://user@workspace.example/"]) {
      h.opts.src = src;
      await expect(h.open()).rejects.toThrow(/own address/);
    }
    h.opts.src = "/Aa/map-editor/index.html";
    h.opts.proposalId = "other0";
    await expect(h.open()).rejects.toThrow("No map can be added to or changed in this proposal any more.");
    Object.assign(h.opts, { proposalId: "old", mapId: "map-a" });
    await expect(h.open()).rejects.toThrow("This map is no longer in the proposal.");
    expect(h.made).toHaveLength(0);
    // A refused opening leaves the place free.
    Object.assign(h.opts, { proposalId: "new" });
    const close = await h.open();
    await expect(h.open()).rejects.toThrow(/already open/);
    close();
    close();
    expect(h.stats()).toEqual({ closed: 0, cleaned: 1, listeners: 0 });
  });

  it("nobody but the frame is answered, open proposals come newest first, and private fields stay out", async () => {
    let there = 0;
    const h = harness({ proposalId: "new", mapId: "map-a", ready: () => there++ });
    const close = await h.open();
    expect(h.made[0].src).toBe(`${HOME}/Aa/map-editor/index.html?ps=1`);
    expect(h.made[0].title).toBe("Map editor");
    await h.send(ready, { origin: "https://attacker.example" });
    await h.send(ready, { source: {} });
    await h.send(attach);
    expect([h.received, there]).toEqual([[], 0]);
    await h.send(ready);
    expect(there).toBe(1);
    expect(h.init).toMatchObject({ kind: "ps:init", ai: false, aiName: "", proposalId: "new", mapId: "map-a" });
    expect(h.init.proposals.map((p) => p.id)).toEqual(["new", "old"]);
    expect(JSON.stringify(h.init)).not.toContain("REDACT");
    expect(h.init.proposals[0].maps[0].pins[0].note).toBe("INTERNAL");
    expect(h.saves).toHaveLength(0);
    await h.send(attach, { origin: "https://attacker.example" });
    await h.send(attach, { source: {} });
    expect(h.saves).toHaveLength(0);
    await h.send(attach);
    expect(h.received[1]).toEqual({ kind: "ps:saved", requestId: "write-1" });
    expect(h.saves[0]).toMatchObject({ proposalId: "new", expectedRevision: "r1", map: { version: 1, id: "map-a", pitch: 50 } });
    expect(JSON.stringify(h.saves[0])).not.toContain("REDACT");
    // One map for each time it is opened.
    await h.send(attach);
    await h.send({ ...attach, requestId: "write-2" });
    expect(h.saves).toHaveLength(1);
    expect(h.received.at(-1)!.error).toMatch(/saved already/);
    await h.send({ kind: "ps:close" });
    close();
    expect(h.stats()).toEqual({ closed: 1, cleaned: 1, listeners: 0 });
  });

  it("one proposal that can't be read doesn't keep the others from getting a map", async () => {
    const h = harness();
    (h.drafts[0].maps as unknown[]) = [{ ...fixture, width: 2 }];
    await h.open();
    await h.send(ready);
    expect(h.init.proposals.map((p) => p.id)).toEqual(["new"]);
    const own = harness({ proposalId: "new" });
    (own.drafts[1].maps as unknown[]) = [fixture, fixture];
    await expect(own.open()).rejects.toThrow(/same number/);
  });
});

describe("saving", () => {
  it("into an earlier proposal goes a copy with its own number, and the original stays", async () => {
    const h = harness({ proposalId: "new", mapId: "map-a" });
    await h.open();
    await h.send(ready);
    await h.send({ ...attach, proposalId: "old", expectedRevision: "r0" });
    expect(h.saves[0]).toMatchObject({ proposalId: "old", expectedRevision: "r0" });
    expect(h.saves[0].map.id).not.toBe("map-a");
    expect((h.drafts[1].maps as { id: string }[])[0].id).toBe("map-a");
  });

  it("wrong positions, a closed proposal and an old revision never reach the store", async () => {
    const moved = vi.fn();
    const h = harness({ moved });
    await h.open();
    await h.send(ready);
    await h.send({ ...attach, proposalId: "other1" });
    await h.send({ ...attach, requestId: "two", expectedRevision: "wrong" });
    await h.send({ ...attach, requestId: "three", map: { ...fixture, pins: [{ ...fixture.pins[0], x: NaN }] } });
    expect(moved).not.toHaveBeenCalled();
    h.drafts[1].revision = "r2";
    await h.send({ ...attach, requestId: "four" });
    expect(moved).toHaveBeenCalledTimes(1);
    Object.assign(h.drafts[1], { revision: "r1", readOnly: true });
    await h.send({ ...attach, requestId: "five" });
    expect(h.received).toHaveLength(6);
    expect(h.received.slice(1).every((r) => r.kind === "ps:saved" && !!r.error)).toBe(true);
    expect(h.received[3].error).toMatch(/Check the names, sizes and positions/);
    expect(h.received[4].error).toMatch(/changed after you opened the map.*still here/);
    expect(h.received[5].error).toMatch(/can’t be changed any more.*another proposal/);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(h.saves).toHaveLength(0);
  });

  it("an edited map needs its own number, and has to be in the proposal still", async () => {
    const h = harness({ proposalId: "new", mapId: "map-a" });
    await h.open();
    await h.send(ready);
    await h.send({ ...attach, map: { ...fixture, id: "map-b" } });
    h.drafts[1].maps = [];
    await h.send({ ...attach, requestId: "two" });
    expect(h.received.slice(1).map((r) => !!r.error)).toEqual([true, true]);
    expect(h.saves).toHaveLength(0);
  });

  it("a failed save says why when the app knows it, keeps the rest to itself, and can be tried again", async () => {
    let calls = 0;
    const answers = [() => { throw new Error("REDACT"); }, () => ({ ok: false }), () => { throw new MapConflict("This proposal was sent."); }, () => true];
    const h = harness({ save: async () => answers[calls++]() });
    await h.open();
    await h.send(ready);
    for (const requestId of ["one", "two", "three", "four"]) await h.send({ ...attach, requestId });
    expect(h.received.slice(1).map((r) => r.error)).toEqual(["The map couldn’t be saved. Your drawing is still here. Try again.", expect.stringMatching(/changed after you opened the map/), "This proposal was sent.", undefined]);
    expect(JSON.stringify(h.received)).not.toContain("REDACT");
  });
});

describe("asking the AI", () => {
  const ask = (input: object, requestId = "ask-1") => ({ kind: "ps:generate", requestId, input });

  it("gets the words and the bare drawing, and only its drawing comes back", async () => {
    let input: MapRequest | null = null;
    const h = harness({ aiName: "OpenAI", generate: async (x) => ((input = structuredClone(x)), drawn()) });
    await h.open();
    await h.send(ready);
    expect(h.init).toMatchObject({ ai: true, aiName: "OpenAI" });
    await h.send(ask({ mode: "place", text: "Add a drain", map: fixture, apiKey: "REDACT" }));
    expect(JSON.stringify(input)).not.toMatch(/REDACT|INTERNAL|Behind bar|Test building/);
    expect(Object.keys(h.received[1].result!)).toEqual(["pins"]);
    expect(h.received[1].result!.pins![0].note).toBeUndefined();
    await h.send(ask({ mode: "draft", text: "A lobby", map: fixture }, "ask-2"));
    expect(Object.keys(input!).sort()).toEqual(["images", "mode", "text"]);
    expect(h.received[2].result!.map).not.toHaveProperty("verified");
    expect(JSON.stringify(h.received.slice(1))).not.toMatch(/REDACT|INTERNAL/);
    expect(h.saves).toHaveLength(0);
  });

  it("a changed plan comes back whole, with every number once and nothing private", async () => {
    let twice = false;
    let input: MapRequest | null = null;
    const h = harness({ generate: async (x) => ((input = x), drawn({ pins: [{ ...fixture.pins[0], originalIndex: 1, x: 18, where: "Bar, right end" }, { ...fixture.pins[0], originalIndex: twice ? 1 : 0, x: 25, where: "Under counter" }] })) });
    await h.open();
    await h.send(ready);
    const change = { mode: "revise", text: "Move marker 1 east and add a point under the counter.", images: [], map: fixture };
    await h.send(ask(change));
    expect(JSON.stringify(input)).not.toMatch(/INTERNAL|REDACT|Behind bar|Test building/);
    expect(h.received[1].result!.map!.pins.map((p) => [p.originalIndex, p.where])).toEqual([[1, "Bar, right end"], [0, "Under counter"]]);
    expect(JSON.stringify(h.received[1].result)).not.toMatch(/INTERNAL|REDACT|Test building|"p1"/);
    twice = true;
    await h.send(ask(change, "ask-2"));
    expect(h.received[2].error).toMatch(/mixed up the numbers/);
  });

  it("a point that stays keeps its words, unless the rep dictates new ones", async () => {
    const h = harness({ generate: async () => drawn({ pins: [{ ...fixture.pins[0], originalIndex: 1, where: "Left of the taps" }] }) });
    await h.open();
    await h.send(ready);
    await h.send(ask({ mode: "revise", text: "Turn the bar", map: fixture }));
    await h.send(ask({ mode: "revise", text: "Label point 1 Left of the taps", map: fixture }, "ask-2"));
    expect(h.received.slice(1).map((r) => r.result!.map!.pins[0].where)).toEqual(["", "Left of the taps"]);
  });

  it("the app's own errors arrive word for word, others without their inside", async () => {
    const errors = [new AIError(fault("offline")), new Error("REDACT"), new TypeError("REDACT")];
    const h = harness({ generate: async () => { throw errors.shift(); } });
    await h.open();
    await h.send(ready);
    for (const id of ["a", "b", "c"]) await h.send(ask({ mode: "draft", text: "Office" }, id));
    expect(h.received[1].error).toBe("This device is offline. Reconnect, then retry. Everything else in the app keeps working.");
    expect(h.received[2].error).toBe("The request didn’t work. Your drawing is as it was. Try again.");
    expect(JSON.stringify(h.received)).not.toContain("REDACT");
  });

  it("what can't be asked is refused before it leaves", async () => {
    const generate = vi.fn(async () => drawn());
    const h = harness({ generate });
    await h.open();
    await h.send(ready);
    for (const [i, input] of [null, { mode: "code", text: "x" }, { mode: "draft", text: "x".repeat(6001) }, { mode: "draft", text: "x", images: ["https://example.invalid/a.jpg"] }, { mode: "revise", text: " ", map: fixture }, { mode: "revise", text: "x", images: ["data:image/jpeg;base64,AA=="], map: fixture }, { mode: "place", text: "x" }].entries()) await h.send(ask(input as object, `ask-${i}`));
    expect(h.received.slice(1).every((r) => r.kind === "ps:result" && !!r.error)).toBe(true);
    expect(h.received).toHaveLength(8);
    expect(generate).not.toHaveBeenCalled();
    const none = harness();
    await none.open();
    await none.send(ready);
    await none.send(ask({ mode: "draft", text: "Office" }));
    expect(none.received[1].error).toMatch(/^No AI is connected/);
  });

  it("one at a time. An answer that comes after the editor closed reaches nobody, and its request is stopped", async () => {
    let release: (x: MapAnswer) => void = () => {};
    let signal: AbortSignal | undefined;
    const h = harness({ generate: (_, s) => ((signal = s), new Promise((r) => (release = r))) });
    await h.open();
    await h.send(ready);
    const waiting = h.send(ask({ mode: "draft", text: "Office" }, "first"));
    await h.send(ask({ mode: "draft", text: "Office" }, "first"));
    await h.send(attach);
    expect(h.received).toHaveLength(2);
    expect(h.received[1].error).toMatch(/still running/);
    expect(signal!.aborted).toBe(false);
    await h.send({ kind: "ps:close" });
    expect(signal!.aborted).toBe(true);
    release(drawn());
    await waiting;
    expect(h.received).toHaveLength(2);
    expect(h.saves).toHaveLength(0);
  });

  it("stops one request without closing, and the next one works", async () => {
    let round = 0;
    const h = harness({
      generate: (_, signal) => (round++ ? Promise.resolve(drawn()) : new Promise((_res, no) => signal.addEventListener("abort", () => no(new AIError(fault("cancelled")))))),
    });
    await h.open();
    await h.send(ready);
    const waiting = h.send(ask({ mode: "draft", text: "Office" }, "first"));
    await h.send({ kind: "ps:stop", requestId: "another" });
    expect(h.received).toHaveLength(1);
    await h.send({ kind: "ps:stop", requestId: "first" });
    await waiting;
    expect(h.received[1]).toMatchObject({ kind: "ps:result", requestId: "first", error: expect.stringMatching(/^Stopped before it was finished\./) });
    await h.send(ask({ mode: "draft", text: "Office" }, "second"));
    expect(h.received[2].result!.map!.pins).toHaveLength(1);
    // An answer that was already on its way is dropped as well.
    let release: (x: MapAnswer) => void = () => {};
    const late = harness({ generate: () => new Promise((r) => (release = r)) });
    await late.open();
    await late.send(ready);
    const slow = late.send(ask({ mode: "draft", text: "Office" }, "slow"));
    await late.send({ kind: "ps:stop", requestId: "slow" });
    release(drawn());
    await slow;
    expect(late.received[1].error).toMatch(/^Stopped/);
  });
});
