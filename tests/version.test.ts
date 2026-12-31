// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepVersion, openNewVersion } from "@/lib/shell/version";

/** A service worker as far as the page sees it. */
function worker(state: string) {
  const w = Object.assign(new EventTarget(), {
    state,
    said: [] as unknown[],
    postMessage(m: unknown) {
      w.said.push(m);
    },
    to(next: string) {
      w.state = next;
      w.dispatchEvent(new Event("statechange"));
    },
  });
  return w;
}
type Fake = ReturnType<typeof worker>;
function browser(now: { active?: Fake; installing?: Fake | null; waiting?: Fake | null }) {
  const reg = Object.assign(new EventTarget(), { active: worker("activated"), installing: null, waiting: null, update: vi.fn(async () => undefined), ...now });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: vi.fn(async () => reg), getRegistration: async () => reg, ready: Promise.resolve(reg) } });
  return reg as typeof reg & { installing: Fake | null; waiting: Fake | null };
}
const TAKE_OVER = { type: "take-over" };

describe("a new version", () => {
  const reload = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    reload.mockClear();
    vi.stubGlobal("location", { href: "https://example.org/Aa/", reload });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  });

  it("takes over in a calm moment, never while the rep is doing something", async () => {
    const reg = browser({});
    await keepVersion();
    const next = worker("installing");
    reg.installing = next;
    reg.dispatchEvent(new Event("updatefound"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(next.said).toEqual([]);
    next.to("installed");
    for (let i = 0; i < 6; i++) {
      window.dispatchEvent(new Event("pointerdown"));
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(next.said).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(next.said).toEqual([TAKE_OVER]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(next.said).toHaveLength(1);
  });

  it("that waits since the last visit takes over as well, once the page is there", async () => {
    const waiting = worker("installed");
    browser({ waiting });
    const state = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    await keepVersion();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(waiting.said).toEqual([]);
    state.mockReturnValue("complete");
    await vi.advanceTimersByTimeAsync(300);
    expect(waiting.said).toEqual([TAKE_OVER]);
    state.mockRestore();
  });

  it("opens after a tap on Update as soon as it is stored and in charge", async () => {
    const next = worker("installing");
    const reg = browser({ installing: next });
    const done = openNewVersion();
    await vi.advanceTimersByTimeAsync(3_000);
    expect([reg.update.mock.calls.length, reload.mock.calls.length, next.said]).toEqual([1, 0, []]);
    next.to("installed");
    expect(next.said).toEqual([TAKE_OVER]);
    await vi.advanceTimersByTimeAsync(100);
    expect(reload).not.toHaveBeenCalled();
    next.to("activated");
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("opens at once when nothing has to be stored, and after twenty seconds in any case", async () => {
    browser({});
    const quick = openNewVersion();
    await vi.advanceTimersByTimeAsync(0);
    await quick;
    expect(reload).toHaveBeenCalledTimes(1);
    browser({ installing: worker("installing") });
    void openNewVersion();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(reload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("the service worker", () => {
  const run = async (active: object | null) => {
    const on: Record<string, (e: unknown) => void> = {}, skipWaiting = vi.fn();
    const store = { add: async () => undefined, put: async () => undefined, match: async () => undefined };
    vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
      self: { registration: { scope: "https://example.org/Aa/", active }, location: { origin: "https://example.org" }, addEventListener: (n: string, f: (e: unknown) => void) => (on[n] = f), skipWaiting, clients: { claim: async () => undefined } },
      caches: { open: async () => store, keys: async () => [], match: async () => undefined }, URL, Request: class { constructor(public url: string) {} }, Response, Promise, fetch: async () => undefined,
    });
    const jobs: Promise<unknown>[] = [];
    on.install({ waitUntil: (p: Promise<unknown>) => jobs.push(p) });
    await Promise.all(jobs);
    return { skipWaiting, say: (data: unknown) => on.message({ data, waitUntil: () => undefined }) };
  };

  it("starts at once where there is none, and waits for the word of the page beside one in use", async () => {
    expect((await run(null)).skipWaiting).toHaveBeenCalledTimes(1);
    const w = await run({});
    expect(w.skipWaiting).not.toHaveBeenCalled();
    w.say({ type: "something else" });
    expect(w.skipWaiting).not.toHaveBeenCalled();
    w.say(TAKE_OVER);
    expect(w.skipWaiting).toHaveBeenCalledTimes(1);
  });
});
