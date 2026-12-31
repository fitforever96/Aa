import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";
import { z } from "zod";
import { DirectFault, ping, runDirect, testKey } from "@/lib/ai/direct";
import { callJSON, requestSchema, research, type AICtx, type JSONSchema } from "@/lib/ai/engine";
import { providerLabel, type AIMeta } from "@/lib/ai/meta";
import { strict } from "@/lib/ai/openai";
import { attachmentBlocks } from "@/lib/ai/tasks/compose";
import { AIS, keyFor, maySend, picked, setAccess } from "@/lib/ai/who";
import { db, ensureSeeded, exportBackup, getSettings, importBackup, setDB, StudioDB, updateSettings } from "@/lib/db";
import { MASTER_MEMORY_ID } from "@/lib/memory";
import { OUTPUTS } from "./formats";
import { settings } from "./helpers";

/** OpenAI as the second AI: the same tasks and checks, its own language, key and permission. */

const KEY = ["sk", "proj", "sample"].join("-");
type Body = { model: string; store: boolean; instructions?: string; input: string | { role: string; content: Record<string, unknown>[] }[]; text?: { format: Record<string, unknown> }; reasoning: { effort: string }; max_output_tokens: number; tools?: Record<string, unknown>[]; max_tool_calls?: number; prompt_cache_options?: unknown };

const message = (text: string, annotations: unknown[] = []) => ({ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations }] });
function reply(over: Record<string, unknown> = {}, type = "response.completed") {
  const response = { id: "resp_1", object: "response", model: "gpt-6.3-astra-2026-11-19", status: "completed", error: null, incomplete_details: null, output: [message("{}")], usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 700 }, output_tokens: 50, output_tokens_details: { reasoning_tokens: 10 }, total_tokens: 950 }, ...over };
  const ev = [
    ["response.created", { response: { ...response, status: "in_progress", output: [] } }],
    ["response.output_text.delta", { delta: "…", item_id: "msg_1", output_index: 0, content_index: 0 }],
    [type, { response }],
  ] as const;
  return new Response(ev.map(([t, d], i) => `event: ${t}\ndata: ${JSON.stringify({ type: t, sequence_number: i, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream", "x-request-id": "req_1" } });
}
const answered = (json: unknown) => reply({ output: [{ type: "reasoning", id: "rs_1", summary: [] }, message(typeof json === "string" ? json : JSON.stringify(json))] });
const refuse = (status: number, code: string, text: string, type = "invalid_request_error") => new Response(JSON.stringify({ error: { message: text, type, code, param: null } }), { status, headers: { "content-type": "application/json", "x-request-id": "req_no" } });

let bodies: Body[] = [];
let urls: string[] = [];
let keys: string[] = [];
function serve(...responses: (() => Response)[]) {
  bodies = [];
  urls = [];
  keys = [];
  return (async (u: RequestInfo | URL, init?: RequestInit) => {
    urls.push(String(u instanceof Request ? u.url : u));
    keys.push(new Headers(init?.headers).get("authorization") ?? new Headers(init?.headers).get("x-api-key") ?? "");
    bodies.push(init?.body ? JSON.parse(String(init.body)) : (null as never));
    return (responses[bodies.length - 1] ?? responses.at(-1)!)();
  }) as typeof globalThis.fetch;
}
function ask(...responses: (() => Response)[]): AICtx & { calls: AIMeta[] } {
  return { ai: "openai", client: new OpenAI({ apiKey: KEY, dangerouslyAllowBrowser: true, maxRetries: 0, fetch: serve(...responses) }), model: AIS.openai.model, memory: "", calls: [] };
}

const Schema = z.object({ title: z.string(), items: z.array(z.string()).max(2), note: z.string().optional(), size: z.number().nullable() });
const opts = { system: "The long standard.", content: "The request.", schema: Schema };

describe("What OpenAI is asked", () => {
  it("gets the standard first and marked for reuse, the request after it, the exact format, and keeps nothing", async () => {
    const ctx = ask(() => answered({ title: "T", items: ["a", "b", "c"], note: null, size: null }));
    // A field that may be missing comes back as null. One that may be null stays null.
    expect(await callJSON(ctx, { ...opts, effort: "low", maxTokens: 6000 })).toEqual({ title: "T", items: ["a", "b"], size: null });
    const [b] = bodies;
    const [standard, request] = b.input as { role: string; content: Record<string, unknown>[] }[];
    expect(b).toMatchObject({ model: "gpt-6.3-astra", store: false, reasoning: { effort: "low" } });
    expect(b.max_output_tokens).toBeGreaterThan(6000);
    expect(standard).toMatchObject({ role: "developer", content: [{ type: "input_text", text: "The long standard.", prompt_cache_breakpoint: { mode: "explicit" } }] });
    expect(request).toEqual({ role: "user", content: [{ type: "input_text", text: "The request." }] });
    expect(b.text!.format).toMatchObject({ type: "json_schema", strict: true });
    expect(ctx.calls).toMatchObject([{ model: "gpt-6.3-astra-2026-11-19", requestId: "req_1", inputTokens: 900, cachedTokens: 700, outputTokens: 50 }]);
    expect(providerLabel(ctx.calls[0])).toBe("OpenAI · gpt-6.3-astra-2026-11-19 · from this device");
  });

  it("sees pictures and PDFs the way it takes them", async () => {
    const ctx = ask(() => answered({ title: "T", items: [], note: null, size: 1 }));
    const content = attachmentBlocks([{ kind: "image", name: "dock.png", mediaType: "image/png", data: "AAAA" }, { kind: "pdf", name: "Agreement", mediaType: "application/pdf", data: "BBBB" }, { kind: "text", name: "notes.txt", mediaType: "text/plain", data: "Mice at door 2" }] as never);
    await callJSON(ctx, { ...opts, content });
    expect((bodies[0].input as { content: unknown[] }[])[1].content).toEqual([
      { type: "input_image", detail: "auto", image_url: "data:image/png;base64,AAAA" },
      { type: "input_file", filename: "Agreement.pdf", file_data: "data:application/pdf;base64,BBBB" },
      { type: "input_text", text: expect.stringContaining("Mice at door 2") },
    ]);
  });

  it("tries simpler forms when one is refused", async () => {
    const good = () => answered({ title: "T", items: [], note: null, size: 1 });
    await callJSON(ask(() => refuse(400, "unknown_parameter", "Unknown parameter: 'prompt_cache_options'."), good), opts);
    expect([bodies.length, "prompt_cache_options" in bodies[1], bodies[1].text!.format.strict]).toEqual([2, false, true]);
    await callJSON(ask(() => refuse(400, "invalid_json_schema", "Invalid schema for response_format 'answer'."), good), opts);
    expect([bodies.length, "text" in bodies[1]]).toEqual([2, false]);
    expect(JSON.stringify(bodies[1].input)).toContain("OUTPUT: reply with only one JSON object");
  });

  it("looks things up on the listed sites only, and the sources are addresses it really found", async () => {
    const url = "https://www.epa.gov/ipm?utm_source=openai";
    const ctx = ask(() =>
      reply({
        output: [
          // As the real one does now and then: a search that doesn't say what it was.
          { type: "web_search_call", id: "ws_0", status: "completed" },
          { type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: "rodents", sources: [{ type: "url", url }, { type: "url", url: "https://www.orkin.com/a?x=1&utm_source=openai" }] } },
          message(`Mice follow walls ([epa.gov](${url})).`, [{ type: "url_citation", start_index: 0, end_index: 5, url, title: "IPM" }]),
        ],
      }),
    );
    const r = await research(ctx, "S", "P", ["example.com"]);
    expect(bodies[0]).toMatchObject({ instructions: "S", input: "P", store: false, tools: [{ type: "web_search", filters: { allowed_domains: expect.arrayContaining(["orkin.com", "epa.gov", "example.com"]) } }] });
    expect(r).toEqual({ text: "Mice follow walls ([epa.gov](https://www.epa.gov/ipm)).", answer: "Mice follow walls ([epa.gov](https://www.epa.gov/ipm)).", cited: ["https://www.epa.gov/ipm"], searches: 1, sources: [{ url: "https://www.epa.gov/ipm", title: "IPM" }, { url: "https://www.orkin.com/a?x=1", title: "https://www.orkin.com/a?x=1" }] });
    await research(ctx, "S", "P", [], { open: true, maxUses: 3, effort: "low" });
    expect(bodies[1]).toMatchObject({ max_tool_calls: 3, tools: [{ type: "web_search", search_context_size: "low" }] });
    expect(bodies[1].tools![0]).not.toHaveProperty("filters");
  });
});

/** OpenAI's published rules for formats it enforces. */
function broken(schema: JSONSchema): string[] {
  const out: string[] = [];
  const allowed = new Set(["type", "description", "title", "enum", "anyOf", "$ref", "$defs", "definitions", "required", "properties", "items", "additionalProperties", "minItems", "maxItems"]);
  let fields = 0;
  let words = 0;
  let choices = 0;
  const walk = (s: JSONSchema, at: string, depth: number) => {
    for (const k of Object.keys(s)) if (!allowed.has(k)) out.push(`${at}: ${k}`);
    if (!s.type && !s.anyOf && !s.$ref && !s.enum) out.push(`${at}: no type`);
    if (depth > 10) out.push(`${at}: ${depth} levels`);
    for (const v of (s.enum as unknown[]) ?? []) (choices++, (words += String(v).length));
    if (s.type === "object") {
      const props = (s.properties ?? {}) as Record<string, JSONSchema>;
      if (s.additionalProperties !== false) out.push(`${at}: open object`);
      if (JSON.stringify(Object.keys(props).sort()) !== JSON.stringify([...((s.required as string[]) ?? [])].sort())) out.push(`${at}: optional field`);
      for (const [k, v] of Object.entries(props)) (fields++, (words += k.length), walk(v, `${at}.${k}`, depth + 1));
    }
    if (s.items) walk(s.items as JSONSchema, `${at}[]`, depth + 1);
    for (const [i, v] of ((s.anyOf as JSONSchema[]) ?? []).entries()) walk(v, `${at}|${i}`, depth);
    for (const [k, v] of Object.entries((s.$defs ?? s.definitions ?? {}) as Record<string, JSONSchema>)) walk(v, `#${k}`, 1);
  };
  if (schema.type !== "object") out.push("the answer is not an object");
  walk(schema, "", 0);
  if (fields > 5000 || words > 120_000 || choices > 1000) out.push(`${fields} fields, ${words} characters, ${choices} choices`);
  return out;
}

describe("Every answer format of the app fits OpenAI's rules", () => {
  for (const [name, schema] of Object.entries(OUTPUTS))
    it(name, () => {
      const raw = z.toJSONSchema(schema, { target: "draft-7" }) as JSONSchema;
      delete raw.$schema;
      expect(broken(strict(requestSchema(raw)))).toEqual([]);
    });
});

describe("What goes wrong is said in plain words, about the right AI", () => {
  const say = async (r: () => Response) => {
    const s = structuredClone(settings);
    s.ai.use = "openai";
    setAccess(s, "openai", { key: KEY, consent: true });
    vi.stubGlobal("fetch", serve(r));
    const e = await runDirect("/api/ai/recommend", { facts: { site: "Sample" } }, s).catch((x: DirectFault) => x);
    return (e as DirectFault).fault;
  };
  beforeEach(async () => {
    const d = new StudioDB(`openai-${Math.random()}`);
    setDB(d);
    await ensureSeeded(d);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["auth", /^OpenAI doesn’t accept the API key/, () => refuse(401, "invalid_api_key", "Incorrect API key provided.")],
    ["model", /can't use the model/, () => refuse(404, "model_not_found", "The model does not exist or you do not have access to it.")],
    ["model", /can't use the model.*must be verified/s, () => refuse(400, "unsupported_value", "Your organization must be verified to stream this model.")],
    ["refused", /^OpenAI declined/, () => reply({ output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "refusal", refusal: "No." }] }] })],
    ["truncated", /cut off/, () => reply({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }, "response.incomplete")],
    ["refused", /^OpenAI declined/, () => reply({ status: "incomplete", incomplete_details: { reason: "content_filter" } }, "response.incomplete")],
    ["overloaded", /^OpenAI is overloaded/, () => reply({ status: "failed", error: { code: "server_error", message: "Try again." } }, "response.failed")],
    ["network", /connection to OpenAI dropped/, () => new Response(`event: response.created\ndata: {"type":"response.created","response":{"id":"resp_1"}}\n\n`, { headers: { "content-type": "text/event-stream" } })],
    ["invalid", /couldn't be read/, () => answered("not json")],
  ] as const)("%s", async (kind, words, r) => {
    const f = await say(r);
    expect(f.kind).toBe(kind);
    expect(f.message).toMatch(words);
    expect(`${f.message} ${f.action}`).not.toMatch(/Claude|Anthropic/);
  });

  it("tells an empty account from a busy one", async () => {
    // Both are answered with 429; only the second one is worth another try, and the package makes it.
    expect((await say(() => refuse(429, "credit_balance_exhausted", "You exceeded your current quota.", "insufficient_quota"))).kind).toBe("billing");
    expect(bodies.length).toBeLessThanOrEqual(3);
  }, 20_000);

  it("stops when the rep stops it", async () => {
    const s = structuredClone(settings);
    s.ai.use = "openai";
    setAccess(s, "openai", { key: KEY, consent: true });
    const stop = new AbortController();
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
      queueMicrotask(() => stop.abort());
      return new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError"))));
    });
    const e = await runDirect("/api/ai/recommend", { facts: { site: "Sample" } }, s, stop.signal).catch((x: DirectFault) => x);
    expect((e as DirectFault).fault.kind).toBe("cancelled");
  });
});

describe("Only the AI the rep picked is asked, with its own key", () => {
  beforeEach(async () => {
    const d = new StudioDB(`pick-${Math.random()}`);
    setDB(d);
    await ensureSeeded(d);
    await db().knowledge.put({ id: MASTER_MEMORY_ID, name: "Master memory", mime: "text/plain", size: 1, uploadedAt: "2026-12-29T00:00:00.000Z", text: "Sample house rule: walk the dock first.", chunks: [], facts: [], extractionMethod: "text", notes: "" } as never);
    await updateSettings((s) => {
      setAccess(s, "claude", { key: "sk-ant-sample", consent: true });
      setAccess(s, "openai", { key: KEY, consent: true });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const go = async () => {
    vi.stubGlobal("fetch", serve(() => refuse(400, "x", "stop here")));
    await runDirect("/api/ai/recommend", { facts: { site: "Sample" } }, (await getSettings())!).catch(() => null);
  };

  it("Claude unless something else was picked", async () => {
    await go();
    expect(new Set(urls.map((u) => new URL(u).host))).toEqual(new Set(["api.anthropic.com"]));
    expect(keys.join()).not.toContain(KEY);
  });

  it("OpenAI after one tap, with the master memory, and Claude's key stays out of it", async () => {
    await updateSettings((s) => void (s.ai.use = "openai"));
    await go();
    expect(new Set(urls.map((u) => new URL(u).host))).toEqual(new Set(["api.openai.com"]));
    expect(new Set(keys)).toEqual(new Set([`Bearer ${KEY}`]));
    expect(JSON.stringify(bodies[0].input)).toContain("Sample house rule: walk the dock first.");
  });

  it("each has its own permission, and removing one key leaves the other", async () => {
    await updateSettings((s) => setAccess(s, "openai", { consent: false }));
    let s = (await getSettings())!;
    expect([maySend(s, "claude"), maySend(s, "openai"), keyFor(s, "openai")]).toEqual([true, false, KEY]);
    await updateSettings((x) => setAccess(x, "openai", { key: "", consent: false }));
    s = (await getSettings())!;
    expect([keyFor(s, "claude"), keyFor(s, "openai")]).toEqual(["sk-ant-sample", ""]);
  });

  it("no key is in a backup, and restoring one keeps the keys and the choice of this device", async () => {
    await updateSettings((s) => void (s.ai.use = "openai"));
    const file = await exportBackup();
    expect(JSON.stringify(file)).not.toMatch(/sk-(ant|proj)-sample/);
    await updateSettings((s) => void (s.profile.name = "Changed"));
    await importBackup(file, "merge");
    const s = (await getSettings())!;
    expect([picked(s).id, keyFor(s, "claude"), keyFor(s, "openai"), maySend(s, "openai")]).toEqual(["openai", "sk-ant-sample", KEY, true]);
  });

  it("the free check and the smallest real request go to the right place", async () => {
    vi.stubGlobal("fetch", serve(() => new Response(JSON.stringify({ id: "gpt-6.3-astra", object: "model" }), { headers: { "content-type": "application/json" } })));
    await ping("openai", KEY);
    expect(urls).toEqual(["https://api.openai.com/v1/models/gpt-6.3-astra"]);
    vi.stubGlobal("fetch", serve(() => answered("ready")));
    expect(await testKey("openai", KEY)).toMatchObject({ text: "Verified with gpt-6.3-astra-2026-11-19.", meta: { requestId: "req_1" } });
    expect(bodies[0]).toMatchObject({ store: false, model: "gpt-6.3-astra" });
  });
});
