"use client";

import type { Settings } from "../types";
import { db } from "../db";
import { GENERIC_STANDARD } from "./standard";
import { record, type AICtx } from "./engine";
import { fault, type AIMeta, type Fault } from "./meta";
import { AIS, keyFor, picked, type AIName } from "./who";
import { patient } from "./patient";

/**
 * On-device ("direct") mode: the app calls the chosen AI from this phone with the rep's own
 * API key, stored only in this device's local database (never in the app's code,
 * never in backups). Used when there is no server deployment.
 */

const TASKS = {
  "/api/ai/write": () => import("./tasks/write"),
  "/api/ai/research": () => import("./tasks/research"),
  "/api/ai/command": () => import("./tasks/command"),
  "/api/ai/extract": () => import("./tasks/extract"),
  "/api/ai/recommend": () => import("./tasks/recommend"),
  "/api/ai/story": () => import("./tasks/story"),
  "/api/ai/design": () => import("./tasks/design"),
  "/api/ai/look": () => import("./tasks/look"),
  "/api/ai/style": () => import("./tasks/style"),
  "/api/ai/compose": () => import("./tasks/compose"),
  "/api/ai/lookup": () => import("./tasks/lookup"),
  "/api/ai/negotiate": () => import("./tasks/negotiate"),
  "/api/ai/reply": () => import("./tasks/reply"),
  "/api/ai/talk": () => import("./tasks/talk"),
  "/api/ai/updates": () => import("./tasks/updates"),
  "/api/ai/map": () => import("./tasks/map"),
  "/api/ai/field": () => import("./tasks/field"),
} as const;

export const MASTER_MEMORY_DOC_ID = "doc_master_memory";

async function memory(): Promise<{ text: string; kind: AIMeta["memory"] }> {
  const doc = await db().knowledge.get(MASTER_MEMORY_DOC_ID);
  const text = doc?.text?.trim();
  return text ? { text, kind: "master" } : { text: GENERIC_STANDARD, kind: "generic" };
}

async function ctx(ai: AIName, apiKey: string, signal?: AbortSignal): Promise<AICtx & { calls: AIMeta[] }> {
  const m = await memory();
  const asking = { model: AIS[ai].model, memory: m.text, memoryKind: m.kind, provider: "direct" as const, calls: [] as AIMeta[], signal };
  // Both packages repeat a request only when no answer has started (busy, 5xx, no connection), so an
  // answer that was already being written is never paid for twice behind the rep's back.
  const connection = { apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 180_000, fetch: patient };
  if (ai === "openai") {
    const { default: OpenAI } = await import("openai");
    return { ...asking, ai, client: new OpenAI(connection) };
  }
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  return { ...asking, ai, client: new Anthropic(connection) };
}

/** What went wrong, in the words of the AI that was asked. */
async function sorted(e: unknown, ai: AIName): Promise<DirectFault> {
  const { classify } = await import("./classify");
  return new DirectFault(ai === "openai" ? classify(e, ai, await import("openai")) : classify(e, ai));
}

/**
 * OpenAI refuses a key without the header that lets a browser read the answer, so it looks like a lost
 * connection. Asked for its model, it does say why. When that works and no answer even started, the
 * credit may be used up: that refusal may be unreadable too.
 */
async function reason(e: unknown, ai: AIName, apiKey: string, signal?: AbortSignal): Promise<DirectFault> {
  const f = await sorted(e, ai);
  if (ai !== "openai" || f.fault.kind !== "network" || signal?.aborted || (typeof navigator !== "undefined" && navigator.onLine === false)) return f;
  const why = await ping(ai, apiKey, { maxRetries: 0, timeout: 8_000 }).then(() => "fine" as const, (x) => (x instanceof DirectFault ? x : null));
  if (why !== "fine") return why && !["network", "timeout"].includes(why.fault.kind) ? why : f;
  if (!(e instanceof (await import("openai")).APIConnectionError)) return f;
  return new DirectFault({ ...f.fault, message: "OpenAI accepts your key, but its answer didn’t arrive.", action: "Keep the app open and retry. If it happens again, your credit there may be used up: look under Billing at platform.openai.com." });
}

export class DirectFault extends Error {
  constructor(public fault: Fault) {
    super(`${fault.message} ${fault.action}`.trim());
  }
}

export async function runDirect<T>(path: string, body: unknown, settings: Settings, signal?: AbortSignal, onStep?: AICtx["onStep"]): Promise<{ data: T; calls: AIMeta[] }> {
  const loader = TASKS[path as keyof typeof TASKS];
  if (!loader) throw new Error(`Unknown AI task ${path}`);
  const task = await loader();
  const ai = picked(settings).id;
  const parsed = task.Body.safeParse(body);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    throw new DirectFault(fault("request", `(${i.path.join(".") || "request"}: ${i.message})`, null, ai));
  }
  const c = { ...(await ctx(ai, keyFor(settings, ai), signal)), onStep };
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = (await task.run(c, parsed.data as any)) as T;
    return { data, calls: c.calls };
  } catch (e) {
    throw await reason(e, ai, keyFor(settings, ai), signal);
  }
}

/** Is the key still accepted, and may it use the app's model? Free: no text is written. */
export async function ping(ai: AIName, apiKey: string, quick = { maxRetries: 1, timeout: 20_000 }): Promise<void> {
  try {
    const c = await ctx(ai, apiKey);
    if (c.ai === "openai") await c.client.models.retrieve(c.model, quick);
    else await c.client.models.retrieve(c.model, {}, quick);
  } catch (e) {
    throw await sorted(e, ai);
  }
}

/** Smallest real request: proves the key works, has credit, and may use the app's model. */
export async function testKey(ai: AIName, apiKey: string): Promise<{ text: string; meta: AIMeta }> {
  try {
    const c = await ctx(ai, apiKey);
    if (c.ai === "openai") {
      if (!/\bready\b/i.test(await (await import("./openai")).hello(c))) throw new Error(INCOMPLETE);
    } else {
      const started = Date.now();
      const stream = c.client.messages.stream({ model: c.model, max_tokens: 1024, output_config: { effort: "low" }, messages: [{ role: "user", content: "Reply with the single word: ready" }] });
      const m = await stream.finalMessage();
      if (!m.content.some((b) => b.type === "text" && /\bready\b/i.test(b.text))) throw new Error(INCOMPLETE);
      record(c, m, stream.request_id, started);
    }
    const meta = c.calls!.at(-1)!;
    return { text: `Verified with ${meta.model}.`, meta };
  } catch (e) {
    throw await reason(e, ai, apiKey);
  }
}
const INCOMPLETE = "The connection test did not receive a complete reply. Try again.";
