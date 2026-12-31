import { afterEach, describe, expect, it, vi } from "vitest";
import { fault } from "@/lib/ai/meta";
import { AIError } from "@/lib/client";
import { FieldProblem, openField, type Ask, type FieldHandlers, type FieldHost } from "@/lib/field/host";
import type { FieldSetup } from "@/lib/field/types";

/** The bridge between the app and the workspace's frame, with a stand-in for the window. Every name is made up. */

const HOME = "https://workspace.example";
const all: FieldSetup = { view: "radar", field: true, configured: true, ai: "Claude", research: "ask", public: true, us: true, sam: true, renewals: true, handoff: true, companion: false, copies: { health: { state: "MI", date: "2026-12-18" }, bids: { date: "2026-12-30" } } };

type Message = Record<string, unknown> & { action: string; id?: string; error?: string; result?: unknown; text?: string };
const GENERAL = "The workspace could not complete this action. Check access and try again.";
const BUSY = "Please wait for the previous request to finish.";

function harness(over: Partial<FieldHost> = {}, handlers: Partial<FieldHandlers> = {}) {
  const received: Message[] = [];
  const listeners = new Set<(e: unknown) => unknown>();
  const on: Record<string, () => void> = {};
  let removed = 0;
  const frame = {
    style: {} as Record<string, string>,
    src: "",
    title: "",
    allow: "",
    contentWindow: { postMessage: (m: unknown, to: string) => (expect(to).toBe(HOME), void received.push(structuredClone(m) as Message)) },
    addEventListener: (name: string, f: () => void) => void (on[name] = f),
    remove: () => void removed++,
  };
  vi.stubGlobal("document", { createElement: (tag: string) => (expect(tag).toBe("iframe"), frame) });
  vi.stubGlobal("window", { location: { href: `${HOME}/Aa/field?view=radar`, origin: HOME }, addEventListener: (_: string, f: (e: unknown) => unknown) => listeners.add(f), removeEventListener: (_: string, f: (e: unknown) => unknown) => listeners.delete(f) });
  const answer = async () => ({ ok: true });
  const container = { append: vi.fn() } as unknown as HTMLElement;
  const host: FieldHost = { container, view: "radar", setup: all, src: "/Aa/intelligence/index.html", handlers: { field: answer, public: answer, us: answer, radar: answer, site: answer, store: answer, ...handlers }, ...over };
  const send = (data: unknown, event: Record<string, unknown> = {}) => Promise.all([...listeners].map((f) => f({ origin: HOME, source: frame.contentWindow, data, ...event })));
  const ask = (action: string, input: unknown, id = "one") => send({ channel: "intel:1", action, input, id });
  return { host, frame, received, send, ask, loaded: () => on.load(), ready: () => send({ channel: "intel:1", action: "ready" }), stats: () => ({ removed, listeners: listeners.size }), results: () => received.filter((m) => m.action === "result") };
}
const search = (action: string, input: object) => ({ action, input });
const until = async (ok: () => boolean) => { for (let i = 0; i < 50 && !ok(); i++) await new Promise((r) => setTimeout(r, 1)); };
afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));

describe("opening", () => {
  it("only this app's own page", () => {
    const h = harness();
    for (const src of ["//attacker.example/x", "javascript:alert(1)", "file:///tmp/x", "https://user@workspace.example/"]) expect(() => openField({ ...h.host, src })).toThrow(/own address/);
    expect(h.stats()).toEqual({ removed: 0, listeners: 0 });
    const close = openField(h.host);
    expect(h.frame.src).toBe(`${HOME}/Aa/intelligence/index.html?ps=1`);
    expect(h.frame.title).toBe("Field Intelligence");
    close();
    close();
    expect(h.stats()).toEqual({ removed: 1, listeners: 0 });
  });

  it("nobody but the frame is heard, and it gets the flags and nothing else", async () => {
    const ready = vi.fn();
    const own = { ...all, view: "field", secret: "REDACT", copies: { ...all.copies, bids: { date: "2026-12-30", code: "REDACT" } } } as unknown as FieldSetup;
    const h = harness({ setup: Promise.resolve(own), view: "site", address: "120 Birch St, Detroit, MI", ready, reviewDraft: async () => true });
    openField(h.host);
    await h.send({ channel: "intel:1", action: "ready" }, { origin: "https://attacker.example" });
    await h.send({ channel: "intel:1", action: "ready" }, { source: {} });
    await h.send({ channel: "other", action: "ready" });
    await h.send("ready");
    await h.ask("us", { address: "120 Birch St" });
    expect([h.received, ready.mock.calls.length]).toEqual([[], 0]);
    await h.ready();
    expect(ready).toHaveBeenCalledTimes(1);
    expect(h.received).toEqual([{ channel: "intel:1", action: "configure", ...all, view: "site", address: "120 Birch St, Detroit, MI" }]);
  });

  it("says what research costs, only while there is any", async () => {
    const cost = { scan: "Usually 30 cents.", brief: "Usually 20 cents.", documents: "Usually 10 cents.", secret: "REDACT" };
    for (const configured of [true, false]) {
      const h = harness({ setup: { ...all, cost, configured } });
      openField(h.host);
      await h.ready();
      expect(h.received[0].cost).toEqual(configured ? { scan: "Usually 30 cents.", brief: "Usually 20 cents.", documents: "Usually 10 cents." } : undefined);
    }
  });

  it("offers only what somebody answers", async () => {
    const h = harness({ setup: { ...all, research: "sometimes" as never } }, { radar: undefined, field: undefined, us: undefined });
    openField(h.host);
    await h.ready();
    expect(h.received[0]).toMatchObject({ configured: false, field: false, us: false, sam: false, renewals: false, handoff: false, research: "ask" });
  });

  it("says so when the page doesn't come, sooner when another page came instead, and goes on when it comes late", async () => {
    vi.useFakeTimers();
    const late = vi.fn();
    const ready = vi.fn();
    const h = harness({ late, ready });
    openField(h.host);
    vi.advanceTimersByTime(19_000);
    expect(late).not.toHaveBeenCalled();
    h.loaded();
    vi.advanceTimersByTime(1100);
    expect(late).toHaveBeenCalledTimes(1);
    await h.ready();
    expect(ready).toHaveBeenCalledTimes(1);
    // The other way round: it answered while it loaded, so nothing is late.
    const two = harness({ late });
    openField(two.host);
    await two.ready();
    two.loaded();
    vi.advanceTimersByTime(60_000);
    expect(late).toHaveBeenCalledTimes(1);
  });
});

describe("what may cross", () => {
  it("each search takes its own keys, short words, numbers and yes or no", async () => {
    const field = vi.fn(async (_: unknown) => ({ facilities: [] }));
    const h = harness({}, { field });
    openField(h.host);
    await h.ready();
    const good = [
      search("food", { query: "Birch", days: 90, signal: "sanitation" }),
      search("health", { kind: "nursing", state: "MI", sanitationOnly: true }),
      search("bids", { state: "MI", city: "Detroit", days: 90 }),
      search("renewals", { state: "MI", within: 180 }),
      search("property", { kind: "housing", state: "MI", zip: "48201", days: 365 }),
      search("discover", { topic: "audits", where: "Detroit, MI", query: "public schools" }),
    ];
    for (const [i, x] of good.entries()) await h.ask("field", x, `good${i}`);
    expect(field.mock.calls.map(([x]) => x)).toEqual(good);
    for (const [i, x] of [
      search("food", { query: "Birch", proposal: "REDACT" }),
      search("food", { query: "x".repeat(161) }),
      search("food", { days: Infinity }),
      search("food", { query: { toString: "x" } }),
      search("renewals", { state: "MI", query: "x" }),
      search("constructor", {}),
      search("food", [] as never),
      null,
      [],
    ].entries()) await h.ask("field", x, `bad${i}`);
    expect(field).toHaveBeenCalledTimes(good.length);
    expect(h.results().slice(good.length).map((r) => r.error)).toEqual(Array(9).fill(GENERAL));
  });

  it("a public read loses what doesn't belong to it", async () => {
    const read = vi.fn(async (_: unknown) => []);
    const h = harness({}, { public: read });
    openField(h.host);
    await h.ready();
    await h.ask("public", search("detroit", { address: "120 Birch St", city: null, lat: 42.3, notes: "REDACT" }));
    expect(read.mock.calls[0][0]).toEqual({ action: "detroit", input: { address: "120 Birch St", lat: 42.3 } });
    await h.ask("public", search("permits", { days: "x".repeat(200) }), "two");
    await h.ask("public", search("toString", {}), "three");
    expect(read).toHaveBeenCalledTimes(1);
    expect(h.results().slice(1).map((r) => r.error)).toEqual([GENERAL, GENERAL]);
  });

  it("research gets the place and nothing else", async () => {
    const [radar, site, us] = [vi.fn(async (_: unknown) => ({})), vi.fn(async (_: unknown) => ({})), vi.fn(async (_: unknown) => ({}))];
    const h = harness({}, { radar, site, us });
    openField(h.host);
    await h.ready();
    await h.ask("radar", { territory: "Detroit, MI", categories: ["bid"], days: 90, geocode: "yes", notes: "REDACT" }, "r1");
    await h.ask("site", { address: "120 Birch St, Detroit, MI", geocode: true, price: "REDACT" }, "s1");
    await h.ask("us", { address: "120 Birch St, Detroit, MI", customer: "REDACT" }, "u1");
    expect(radar.mock.calls[0][0]).toEqual({ territory: "Detroit, MI", categories: ["bid"], days: 90, geocode: false, onlySam: false });
    expect(site.mock.calls[0][0]).toEqual({ address: "120 Birch St, Detroit, MI", geocode: true });
    expect(us.mock.calls[0][0]).toEqual({ address: "120 Birch St, Detroit, MI" });
    const wrong: [string, unknown][] = [["radar", { territory: "x", categories: ["bid"], days: 90 }], ["radar", { territory: "Detroit", categories: [], days: 90 }], ["radar", { territory: "Detroit", categories: Array(9).fill("bid"), days: 90 }], ["radar", { territory: "Detroit", categories: ["bid"], days: 400 }], ["site", { address: "x" }], ["site", { address: "x".repeat(241) }], ["us", { address: "x".repeat(161) }], ["us", { address: " " }], ["open", { kind: "settings" }], ["toString", {}]];
    for (const [i, [action, input]] of wrong.entries()) await h.ask(action, input, `w${i}`);
    expect([radar, site, us].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    expect(h.results().slice(3).every((r) => r.error === GENERAL)).toBe(true);
  });

  it("without an AI nothing paid runs, and a scan is for federal notices only", async () => {
    const [radar, site, field] = [vi.fn(async (_: unknown) => ({})), vi.fn(async (_: unknown) => ({})), vi.fn(async (_: unknown) => ({}))];
    const h = harness({ setup: { ...all, configured: false, ai: "" } }, { radar, site, field });
    openField(h.host);
    await h.ready();
    await h.ask("site", { address: "120 Birch St, Detroit, MI" }, "a");
    await h.ask("field", search("discover", { topic: "audits", where: "Detroit" }), "b");
    await h.ask("radar", { territory: "Detroit, MI", categories: ["bid"], days: 90, onlySam: false }, "c");
    expect(site).not.toHaveBeenCalled();
    expect(field).not.toHaveBeenCalled();
    expect(radar.mock.calls.map(([x]) => x)).toEqual([expect.objectContaining({ onlySam: true })]);
  });

  it("the shelves are the five there are, and never wait for a search", async () => {
    const store = vi.fn(async (_: unknown) => ({ value: [1] }));
    let end = () => {};
    const h = harness({}, { store, field: () => new Promise((r) => (end = () => r({}))) });
    openField(h.host);
    await h.ready();
    const running = h.ask("field", search("food", { query: "Birch" }), "slow");
    await h.ask("store", { op: "get", key: "saved" }, "a");
    await h.ask("store", { op: "set", key: "watch", value: ["x"], extra: "REDACT" }, "b");
    for (const [i, x] of [{ op: "get", key: "settings" }, { op: "get", key: "__proto__" }, { op: "delete", key: "saved" }].entries()) await h.ask("store", x, `bad${i}`);
    expect(store.mock.calls.map(([x]) => x)).toEqual([{ op: "get", key: "saved" }, { op: "set", key: "watch", value: ["x"] }]);
    expect(h.results().map((r) => r.error ?? r.result)).toEqual([{ value: [1] }, { value: [1] }, GENERAL, GENERAL, GENERAL]);
    end();
    await running;
  });
});

describe("one request at a time", () => {
  /** A handler that waits until it is told to answer. */
  const slow = () => {
    const asks: (Ask & { answer: (v: unknown) => void; fail: (e: unknown) => void })[] = [];
    return { asks, run: vi.fn((_: unknown, ask: Ask) => new Promise<unknown>((answer, fail) => (asks.push({ ...ask, answer, fail }), ask.signal.addEventListener("abort", () => fail(new Error("aborted")))))) };
  };

  it("three free searches start together, the fourth waits, and one paid runs next to them", async () => {
    const [free, paid] = [slow(), slow()];
    const h = harness({}, { field: (x, ask) => (x.action === "discover" ? paid : free).run(x, ask), us: free.run, radar: paid.run, site: paid.run });
    openField(h.host);
    await h.ready();
    void h.ask("field", search("food", { query: "", days: 90, signal: "sanitation" }), "f1");
    void h.ask("field", search("renewals", { state: "MI", within: 180 }), "f2");
    void h.ask("field", search("property", { kind: "housing", state: "MI" }), "f3");
    void h.ask("field", search("bids", { state: "MI", days: 90 }), "f4");
    void h.ask("us", { address: "120 Birch St, Detroit, MI" }, "u1");
    void h.ask("site", { address: "120 Birch St, Detroit, MI" }, "s1");
    void h.ask("site", { address: "9 Harbor Rd, Romulus, MI" }, "s2");
    void h.ask("field", search("discover", { topic: "audits", where: "Detroit, MI", query: "schools" }), "d1");
    void h.ask("radar", { territory: "Detroit, MI", categories: ["opening"], days: 90 }, "r1");
    await until(() => h.results().length === 5);
    expect(h.results().map((r) => [r.id, r.error])).toEqual(["f4", "u1", "s2", "d1", "r1"].map((id) => [id, BUSY]));
    expect([free.asks.length, paid.asks.length]).toEqual([3, 1]);
    // One that is done makes room for the next.
    free.asks[1].answer({ contracts: [] });
    await until(() => h.results().length === 6);
    void h.ask("field", search("bids", { state: "MI", days: 90 }), "f5");
    await until(() => free.asks.length === 4);
    expect(h.results().at(-1)).toMatchObject({ id: "f2", result: { contracts: [] } });
  });

  it("three public reads, and the same number twice is one request", async () => {
    const p = slow();
    const h = harness({}, { public: p.run });
    openField(h.host);
    await h.ready();
    for (const i of [1, 2, 3, 4]) void h.ask("public", search("permits", { days: 30 }), `p${i}`);
    void h.ask("public", search("sales", { days: 30 }), "p1");
    await until(() => h.results().length === 1);
    expect(h.results()[0]).toMatchObject({ id: "p4", error: BUSY });
    expect(p.asks).toHaveLength(3);
    p.asks[0].answer({ found: 1 });
    await until(() => h.results().length === 2);
    expect(h.results()[1]).toMatchObject({ id: "p1", result: { found: 1 } });
  });

  it("the same paid question joins the one that runs, and stops only when nobody waits for it", async () => {
    const s = slow();
    const h = harness({}, { site: s.run });
    openField(h.host);
    await h.ready();
    const place = { address: "120 Birch St, Detroit, MI" };
    for (const id of ["a", "b", "c"]) void h.ask("site", place, id);
    void h.ask("site", { address: "9 Harbor Rd, Romulus, MI" }, "other");
    await until(() => h.results().length === 1);
    expect(h.results()[0]).toMatchObject({ id: "other", error: BUSY });
    expect(s.run).toHaveBeenCalledTimes(1);
    s.asks[0].onStep("Searching: 120 Birch St Detroit");
    expect(h.received.filter((m) => m.action === "progress").map((m) => [m.id, m.text])).toEqual(["a", "b", "c"].map((id) => [id, "Searching: 120 Birch St Detroit"]));
    await h.send({ channel: "intel:1", action: "cancel", id: "a" });
    await h.send({ channel: "intel:1", action: "cancel", id: "b" });
    expect(s.asks[0].signal.aborted).toBe(false);
    s.asks[0].answer({ site: {}, warnings: [] });
    await until(() => h.results().length === 2);
    expect(h.results().slice(1).map((r) => r.id)).toEqual(["c"]);
    // Asked once more after the answer it is a new request.
    void h.ask("site", place, "d");
    await until(() => s.asks.length === 2);
    await h.send({ channel: "intel:1", action: "cancel", id: "d" });
    expect(s.asks[1].signal.aborted).toBe(true);
    // Right after a cancel a tap starts afresh, and doesn't join what is being stopped.
    void h.ask("site", place, "e");
    await until(() => s.asks.length === 3);
    expect(s.asks[2].signal.aborted).toBe(false);
    expect(h.results().map((r) => r.id)).toEqual(["other", "c"]);
  });

  it("leaving stops everything, and nothing is said afterwards", async () => {
    const [s, p] = [slow(), slow()];
    const h = harness({}, { site: s.run, public: p.run });
    const close = openField(h.host);
    await h.ready();
    void h.ask("site", { address: "120 Birch St, Detroit, MI" }, "a");
    void h.ask("public", search("permits", { days: 30 }), "b");
    await until(() => s.asks.length + p.asks.length === 2);
    close();
    expect([s.asks[0].signal.aborted, p.asks[0].signal.aborted]).toEqual([true, true]);
    await new Promise((r) => setTimeout(r, 5));
    expect(h.results()).toEqual([]);
  });

  it("errors keep the app's own words, and say nothing about the inside of anything else", async () => {
    const said: unknown[] = [new FieldProblem("Choose a state first."), new AIError(fault("billing", "", null, "claude")), new TypeError("REDACT"), new Error("REDACT"), "REDACT", new FieldProblem("x".repeat(400))];
    const h = harness({}, { field: async () => { throw said.shift(); } });
    openField(h.host);
    await h.ready();
    for (const i of [0, 1, 2, 3, 4, 5]) await h.ask("field", search("food", { query: "Birch" }), `e${i}`);
    const errors = h.results().map((r) => r.error!);
    expect(errors[0]).toBe("Choose a state first.");
    expect(errors[1]).toMatch(/credit|billing|account/i);
    expect(errors.slice(2, 5)).toEqual([GENERAL, GENERAL, GENERAL]);
    expect(errors[5]).toHaveLength(300);
  });

  it("an answer that can't be handed over is an error, not a silence", async () => {
    const h = harness({}, { field: async () => ({ run: () => 1 }) });
    openField(h.host);
    await h.ready();
    await h.ask("field", search("food", { query: "Birch" }));
    expect(h.results()).toEqual([expect.objectContaining({ id: "one", error: GENERAL })]);
  });
});

describe("the rep's notes", () => {
  it("cross only for a review, cut to size, and only a yes is a yes", async () => {
    const answers: unknown[] = [true, false, "yes"];
    const reviewDraft = vi.fn(async (_: unknown) => answers.shift() as boolean);
    const h = harness({ reviewDraft });
    openField(h.host);
    await h.ready();
    const note = { address: "120 Birch St, Detroit, MI", site: "Birch Street Diner", notes: "  Door gap at the dock  " };
    for (const id of ["a", "b", "c"]) await h.ask("handoff", { ...note, price: "REDACT" }, id);
    expect(reviewDraft.mock.calls[0][0]).toEqual({ ...note, notes: "Door gap at the dock" });
    expect(h.results().map((r) => r.result)).toEqual([{ ok: true }, { ok: false }, { ok: false }]);
    await h.ask("handoff", { ...note, notes: " " }, "d");
    await h.ask("handoff", { ...note, notes: "x".repeat(8001) }, "e");
    await h.ask("handoff", { notes: "Only words", site: 7 }, "f");
    expect(reviewDraft.mock.calls.slice(3).map(([x]) => x)).toEqual([{ address: "", site: "", notes: "Only words" }]);
    expect(h.results().slice(3, 5).map((r) => r.error)).toEqual([GENERAL, GENERAL]);
  });
});

describe("moving", () => {
  it("the frame says where it is, and the app sends it elsewhere without loading it again", async () => {
    const state = vi.fn();
    const h = harness({ state });
    const frame = openField(h.host);
    // Asked for before it was there: it opens at the right place.
    frame.show("field");
    await h.ready();
    expect(h.received[0]).toMatchObject({ action: "configure", view: "field" });
    expect(h.received[0]).not.toHaveProperty("address");
    await h.send({ channel: "intel:1", action: "state", view: "site", address: " 120 Birch St, Detroit, MI ", unsaved: true });
    await h.send({ channel: "intel:1", action: "state", view: "site", address: "x", unsaved: true, kept: true });
    await h.send({ channel: "intel:1", action: "state", view: "settings", address: "", unsaved: false });
    await h.send({ channel: "intel:1", action: "state", view: "radar", address: 7, unsaved: "yes" });
    expect(state.mock.calls.map(([x]) => x)).toEqual([{ view: "site", address: "120 Birch St, Detroit, MI", unsaved: true }, { view: "site", address: "x", unsaved: false }, { view: "radar", address: "", unsaved: false }]);
    frame.show("site", "9 Harbor Rd, Romulus, MI");
    expect(h.received.at(-1)).toEqual({ channel: "intel:1", action: "show", view: "site", address: "9 Harbor Rd, Romulus, MI" });
    frame();
    frame.show("radar");
    expect(h.received).toHaveLength(2);
  });

  it("closes when the workspace says so, unless the app has to ask first", async () => {
    const answers = [false as const, undefined];
    const close = vi.fn(() => answers.shift());
    const h = harness({ close: close as () => void | false });
    openField(h.host);
    await h.ready();
    await h.send({ channel: "intel:1", action: "close" });
    expect(h.stats()).toEqual({ removed: 0, listeners: 1 });
    await h.send({ channel: "intel:1", action: "close" });
    expect(h.stats()).toEqual({ removed: 1, listeners: 0 });
    expect(close).toHaveBeenCalledTimes(2);
  });
});
