import fs from "node:fs";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { companion } from "../companion/build.mjs";
import { handle, serve } from "../companion/companion.mjs";
import { NOW, nursing, stand } from "./field-records";

const APP = "https://fitforever96.github.io";
const CODE = "a-made-up-code-0123";
const env = { ACCESS_CODE: CODE };
let minute = 0;
/** Each test in a minute of its own, so that none uses up the searches of another. */
const ask = (path: string, body?: unknown, over: { env?: Record<string, string>; code?: string; origin?: string | null; method?: string; headers?: Record<string, string>; fetchImpl?: typeof fetch; now?: number } = {}) => {
  const headers: Record<string, string> = { ...(over.origin === null ? {} : { origin: over.origin ?? APP }), authorization: `Bearer ${over.code ?? CODE}`, ...(body === undefined ? {} : { "content-type": "application/json" }), ...over.headers };
  return handle(new Request(`https://companion.example${path}`, { method: over.method ?? (body === undefined ? "GET" : "POST"), headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), over.env ?? env, { now: over.now ?? NOW + ++minute * 120_000, fetchImpl: over.fetchImpl ?? stand(() => new Response("", { status: 500 })).fetchImpl });
};
const said = async (r: Response) => [r.status, ((await r.json()) as { error?: string }).error] as const;
const cms = stand(({ url }) => (url.pathname.includes("4pq5-n9py") ? { results: [nursing({ state: "OH", citytown: "Toledo" })], count: 1 } : new Response("", { status: 500 }))).fetchImpl;

describe("the companion server", () => {
  it("the file in the repository is the one its parts make", () => {
    expect(fs.readFileSync("companion/companion.mjs", "utf8")).toBe(companion());
  });

  it("answers the app that has the code, and says what it can do", async () => {
    const r = await ask("/api/status");
    expect(await r.json()).toEqual({ field: true, us: true, sam: false, searches: ["food", "health", "renewals", "property"] });
    expect(r.headers.get("access-control-allow-origin")).toBe(APP);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await (await ask("/api/status", undefined, { env: { ...env, SAM_API_KEY: "k" } })).json()).toMatchObject({ sam: true, searches: ["food", "health", "bids", "renewals", "property"] });
  });

  it("answers nobody else", async () => {
    expect(await said(await ask("/api/status", undefined, { code: "wrong" }))).toEqual([401, "The access code is wrong."]);
    expect(await said(await ask("/api/status", undefined, { code: `${CODE}x` }))).toEqual([401, "The access code is wrong."]);
    for (const origin of ["https://evil.example", `${APP}.evil.example`, "null", null]) {
      const r = await ask("/api/status", undefined, { origin });
      expect([r.status, r.headers.get("access-control-allow-origin")]).toEqual([403, null]);
    }
    expect((await ask("/api/status", undefined, { origin: "https://app.example", env: { ...env, ALLOWED_ORIGINS: "https://app.example/, https://other.example" } })).status).toBe(200);
    expect((await ask("/api/status", undefined, { env: { ...env, ALLOWED_ORIGINS: "https://app.example" } })).status).toBe(403);
  });

  it("refuses everything until a real code is set", async () => {
    for (const code of [undefined, "", "short"]) expect((await said(await ask("/api/status", undefined, { env: { ACCESS_CODE: code as string }, code: code ?? "" })))[0]).toBe(503);
  });

  it("lets a browser ask first, also about a server on the same computer", async () => {
    const r = await ask("/api/field", undefined, { method: "OPTIONS", headers: { authorization: "", "access-control-request-private-network": "true" } });
    expect([r.status, r.headers.get("access-control-allow-headers"), r.headers.get("access-control-allow-private-network")]).toEqual([204, "authorization, content-type", "true"]);
    expect((await ask("/api/field", undefined, { method: "OPTIONS", origin: "https://evil.example" })).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("reads nursing homes of any state from the source", async () => {
    const r = (await (await ask("/api/field", { action: "health", input: { kind: "nursing", state: "OH" } }, { fetchImpl: cms })).json()) as { from: string; facilities: { name: string; city: string }[] };
    expect(r).toMatchObject({ from: "live", facilities: [{ name: "Birch Street Care Center", city: "Toledo" }] });
  });

  it("takes only the known searches with their public fields", async () => {
    const { fetchImpl, asked } = stand(() => ({}));
    const bad: [string, unknown, number][] = [
      ["/api/field", { action: "discover", input: { topic: "surveys", where: "MI" } }, 400],
      ["/api/field", { action: "constructor", input: {} }, 400],
      ["/api/field", { action: "health", input: { kind: "nursing", state: "MI", notes: "private" } }, 400],
      ["/api/field", { action: "health", input: { kind: "nursing", state: "MI" }, proposal: 1 }, 400],
      ["/api/field", { action: "health", input: { kind: "assisted", state: "MI" } }, 400],
      ["/api/field", "[1]", 400],
      ["/api/field", "{", 400],
      ["/api/us", { address: "100 Birch St", notes: "private" }, 400],
      ["/api/other", {}, 404],
      ["/api/field", { action: "food", input: { query: "a".repeat(5000) } }, 413],
    ];
    for (const [path, body, status] of bad) expect([path, body, (await said(await ask(path, body, { fetchImpl })))[0]]).toEqual([path, body, status]);
    expect((await ask("/api/field", { action: "food" }, { headers: { "content-type": "text/plain" }, fetchImpl })).status).toBe(415);
    expect((await ask("/api/field")).status).toBe(405);
    expect(asked).toHaveLength(0);
  });

  it("counts what it reads, whatever length a request claims", async () => {
    const long = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(2000)) });
    const request = new Request("https://companion.example/api/field", { method: "POST", headers: { origin: APP, authorization: `Bearer ${CODE}`, "content-type": "application/json" }, body: long, duplex: "half" } as RequestInit);
    expect((await handle(request, env, { now: NOW + 9e8 })).status).toBe(413);
  });

  it("federal bids need the key, and the key stays inside", async () => {
    const search = { action: "bids", input: { state: "MI", days: 90 } };
    expect(await said(await ask("/api/field", search))).toEqual([503, expect.stringContaining("SAM_API_KEY")]);
    const spy = [vi.spyOn(console, "log"), vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
    const key = "made-up-key-5150";
    for (const reply of [() => new Response("", { status: 401 }), () => new Error(`failed https://api.sam.gov/?api_key=${key}`), () => ({ totalRecords: 0, opportunitiesData: [] })]) {
      const { fetchImpl, asked } = stand(reply);
      const r = await ask("/api/field", search, { env: { ...env, SAM_API_KEY: key }, fetchImpl });
      expect(asked[0].url.searchParams.get("api_key")).toBe(key);
      const all = (await r.text()) + JSON.stringify([...r.headers]);
      expect(all).not.toContain(key);
      expect(all).not.toContain("api.sam.gov");
    }
    for (const s of spy) {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    }
  });

  it("stops a flood, of searches and of guessed codes", async () => {
    const now = NOW + 5e8;
    const search = { action: "health", input: { kind: "nursing", state: "OH" } };
    const all: number[] = [];
    for (let i = 0; i < 42; i++) all.push((await ask("/api/field", search, { now, fetchImpl: cms })).status);
    expect([all.filter((s) => s === 200).length, all.at(-1)]).toEqual([40, 429]);
    const later = await ask("/api/field", search, { now: now + 61_000, fetchImpl: cms });
    expect(later.status).toBe(200);
    for (let i = 0; i < 20; i++) expect((await ask("/api/status", undefined, { now, code: "guess" })).status).toBe(401);
    const last = await ask("/api/status", undefined, { now, code: "guess" });
    expect([last.status, Number(last.headers.get("retry-after")) > 0]).toEqual([429, true]);
    expect((await ask("/api/status", undefined, { now })).status).toBe(200);
  });

  it("runs under Node as it is, for this computer only", async () => {
    const server = await serve({ env, port: 0 });
    const { address, port } = server.address() as AddressInfo;
    try {
      expect(address).toBe("127.0.0.1");
      const to = `http://127.0.0.1:${port}/api/`;
      const headers = { origin: APP, authorization: `Bearer ${CODE}`, "content-type": "application/json" };
      expect(await (await fetch(`${to}status`, { headers })).json()).toMatchObject({ field: true });
      const r = await fetch(`${to}field`, { method: "POST", headers, body: JSON.stringify({ action: "health", input: { kind: "clinic", state: "MI" } }) });
      expect(await said(r)).toEqual([400, expect.stringContaining("Choose a facility type")]);
    } finally {
      server.close();
    }
  });
});
