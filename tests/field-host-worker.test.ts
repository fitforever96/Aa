import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

/** What the service worker keeps of Field Intelligence, over several releases and without internet. The caches are stand-ins. */

const HOME = "https://app.example";
const PAGE = "/intelligence/index.html", RECORDS = "/intelligence/records.8550f805.json", PARCELS = "/intelligence/parcels.926991e5.json", MAP = "/intelligence/map/topo-11-755-549.888a7e3a.jpg";
const code = readFileSync("public/sw.js", "utf8");

type Stored = { body: string; ok: boolean; clone: () => Stored };
const answer = (body: string, ok = true): Stored => ({ body, ok, clone: () => answer(body, ok) });
const path = (x: unknown) => { const u = new URL(typeof x === "string" ? x : (x as { url: string }).url, HOME); return u.pathname + u.search; };

/** A phone: its caches stay when a release comes. `site` is what the server has right now, null without internet. */
function phone() {
  const stores = new Map<string, Map<string, Stored>>();
  const store = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const s = stores.get(name)!;
    return { put: async (k: unknown, v: Stored) => void s.set(path(k), v), match: async (k: unknown) => s.get(path(k)), add: async (k: unknown) => { const r = await fetch(k); if (!r.ok) throw new Error("404"); s.set(path(k), r); } };
  };
  const caches = { open: async (n: string) => store(n), keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n), match: async (k: unknown) => [...stores.values()].map((s) => s.get(path(k))).find(Boolean) };
  let site: Record<string, string> | null = {};
  const fetch = vi.fn(async (x: unknown): Promise<Stored> => {
    if (!site) throw new TypeError("no internet");
    const body = site[path(x).replace(/^\/Aa/, "").split("?")[0]];
    return answer(body ?? "not found", body !== undefined);
  });
  const release = async (build: string, field: string[], later: string[]) => {
    const on: Record<string, (e: unknown) => void> = {};
    class Request {
      url: string;
      method = "GET";
      constructor(u: string, init: object = {}) {
        this.url = new URL(u, HOME).href;
        Object.assign(this, init);
      }
    }
    class Response {
      static error = () => answer("network error", false);
      constructor(body: string) {
        return answer(body);
      }
    }
    const text = code.replace('const BUILD = "dev";', `const BUILD = "${build}";`).replace("const FIELD = [];", `const FIELD = ${JSON.stringify(field)};`).replace("const FIELD_LATER = [];", `const FIELD_LATER = ${JSON.stringify(later)};`);
    vm.runInNewContext(text, { self: { registration: { scope: `${HOME}/Aa/` }, location: { origin: HOME }, addEventListener: (n: string, f: (e: unknown) => void) => (on[n] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } }, caches, fetch, URL, Request, Response });
    const wait = async (name: string, more: object = {}) => { const jobs: Promise<unknown>[] = []; on[name]({ waitUntil: (p: Promise<unknown>) => jobs.push(p), ...more }); await Promise.all(jobs); };
    await wait("install");
    await wait("activate");
    return {
      get: async (p: string, mode = "cors") => {
        let said: Promise<Stored> | undefined;
        on.fetch({ request: { url: `${HOME}/Aa${p}`, method: "GET", mode }, respondWith: (r: Promise<Stored>) => (said = r) });
        const r = await said!;
        await new Promise((f) => setTimeout(f));
        return r;
      },
      tell: (urls: string[]) => wait("message", { data: { type: "cache-urls", urls } }),
    };
  };
  return { release, fetch, stores, server: (s: Record<string, string> | null) => (site = s), has: (build: string) => [...(stores.get(`ops-${build}`)?.keys() ?? [])].filter((k) => k.includes("intelligence") || k.includes("field-data")).map((k) => k.replace("/Aa", "")).sort() };
}
const files = { "/": "app", [PAGE]: "page one", [RECORDS]: "records", [PARCELS]: "parcels", [MAP]: "map" };

describe("the workspace on a phone", () => {
  it("comes with the app, but its outlines and pictures only when somebody opens it", async () => {
    const p = phone();
    p.server(files);
    const w = await p.release("one", [PAGE, RECORDS], [PARCELS, MAP]);
    expect(p.has("one")).toEqual([PAGE, RECORDS]);
    await w.get(PARCELS);
    expect(p.has("one")).toEqual([PAGE, PARCELS, RECORDS]);
    // Afterwards it opens without internet, whatever stands behind the question mark.
    p.server(null);
    for (const [f, body] of [[`${PAGE}?ps=1`, "page one"], [RECORDS, "records"], [PARCELS, "parcels"]]) expect((await w.get(f, f.includes("?") ? "navigate" : "cors")).body).toBe(body);
    expect((await w.get(MAP)).ok).toBe(false);
  });

  it("without internet and never stored it is an empty page, not the app inside the app", async () => {
    const p = phone();
    p.server(null);
    const w = await p.release("one", [PAGE], []);
    const r = await w.get(`${PAGE}?ps=1`, "navigate");
    expect(r.ok).toBe(true);
    expect(r.body).toContain("<title>Field Intelligence</title>");
    expect(r.body).not.toMatch(/app|script/i);
  });

  it("an update brings the new page, and what was loaded once isn't loaded again", async () => {
    const p = phone();
    p.server(files);
    const one = await p.release("one", [PAGE, RECORDS], [PARCELS, MAP]);
    await one.get(PARCELS);
    await one.get(MAP);
    for (const build of ["two", "three", "four"]) {
      p.server({ ...files, [PAGE]: `page ${build}` });
      p.fetch.mockClear();
      const w = await p.release(build, [PAGE, RECORDS], [PARCELS, MAP]);
      expect((await w.get(PAGE)).body).toBe(`page ${build}`);
      expect(p.fetch.mock.calls.map(([x]) => path(x)).filter((x) => x.includes(PARCELS) || x.includes(MAP))).toEqual([]);
      expect(p.has(build)).toEqual([PAGE, MAP, PARCELS, RECORDS].sort());
    }
    expect(p.stores.size).toBe(2);
  });

  it("a window that is still open from the last release finds its own records", async () => {
    const p = phone();
    p.server(files);
    await p.release("one", [PAGE, RECORDS], [PARCELS]);
    const next = "/intelligence/records.0a1b2c3d.json";
    p.server({ ...files, [RECORDS]: undefined as never, [next]: "new records" });
    const w = await p.release("two", [PAGE, next], [PARCELS]);
    expect((await w.get(RECORDS)).body).toBe("records");
    expect((await w.get(next)).body).toBe("new records");
    // One it never had is gone with its release. The workspace says so itself.
    expect((await w.get("/intelligence/map/topo-1.ffffffff.jpg")).ok).toBe(false);
  });

  it("the agency copies are the newest there are, and the last ones without internet", async () => {
    const p = phone();
    p.server({ ...files, "/field-data/notices.json": "Monday" });
    const w = await p.release("one", [PAGE], []);
    expect(p.has("one")).toEqual([PAGE]);
    expect((await w.get("/field-data/notices.json")).body).toBe("Monday");
    p.server({ ...files, "/field-data/notices.json": "Tuesday" });
    expect((await w.get("/field-data/notices.json")).body).toBe("Tuesday");
    p.server(null);
    expect((await w.get("/field-data/notices.json")).body).toBe("Tuesday");
    expect((await w.get("/field-data/care-mi.json")).ok).toBe(false);
  });

  it("the page isn't stored a second time under the name the app asks for", async () => {
    const p = phone();
    p.server(files);
    const w = await p.release("one", [PAGE], []);
    await w.tell([`${HOME}/Aa${PAGE}?ps=1`, `${HOME}/Aa/field-data/notices.json`, `${HOME}/Aa/`]);
    expect(p.has("one")).toEqual([PAGE]);
  });
});
