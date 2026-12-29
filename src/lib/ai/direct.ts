"use client";

import type { Settings } from "../types";
import { db } from "../db";
import { GENERIC_STANDARD } from "./standard";
import type { AICtx } from "./engine";
import { fault, type AIMeta, type Fault } from "./meta";

/**
 * On-device ("direct") mode: the app calls Claude from this phone with Anthony's own
 * API key, stored only in this device's local database (never in the app's code,
 * never in backups). Used when there is no server deployment.
 */
export const DIRECT_MODEL = "claude-opus-5-5";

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
} as const;

export const MASTER_MEMORY_DOC_ID = "doc_master_memory";

async function memory(): Promise<{ text: string; kind: AIMeta["memory"] }> {
  const doc = await db().knowledge.get(MASTER_MEMORY_DOC_ID);
  const text = doc?.text?.trim();
  return text ? { text, kind: "master" } : { text: GENERIC_STANDARD, kind: "generic" };
}

async function ctx(apiKey: string, signal?: AbortSignal): Promise<AICtx & { calls: AIMeta[] }> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // The SDK repeats a request only when no answer has started (busy, 5xx, no connection), so an
  // answer that was already being written is never paid for twice behind the rep's back.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 600_000 });
  const m = await memory();
  return { client, model: DIRECT_MODEL, memory: m.text, memoryKind: m.kind, provider: "direct", calls: [], signal };
}

export class DirectFault extends Error {
  constructor(public fault: Fault) {
    super(`${fault.message} ${fault.action}`.trim());
  }
}

export async function runDirect<T>(path: string, body: unknown, settings: Settings, signal?: AbortSignal): Promise<{ data: T; calls: AIMeta[] }> {
  const loader = TASKS[path as keyof typeof TASKS];
  if (!loader) throw new Error(`Unknown AI task ${path}`);
  const task = await loader();
  const parsed = task.Body.safeParse(body);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    throw new DirectFault(fault("request", `(${i.path.join(".") || "request"}: ${i.message})`));
  }
  const c = await ctx(settings.ai.apiKey!, signal);
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = (await task.run(c, parsed.data as any)) as T;
    return { data, calls: c.calls };
  } catch (e) {
    const { classify } = await import("./classify");
    throw new DirectFault(classify(e));
  }
}

/** Is the key still accepted, and may it use the app's model? Free: no text is written. */
export async function ping(apiKey: string): Promise<void> {
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    await new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 20_000 }).models.retrieve(DIRECT_MODEL);
  } catch (e) {
    const { classify } = await import("./classify");
    throw new DirectFault(classify(e));
  }
}

/** Smallest real request: proves the key works, has credit, and may use the app's model. */
export async function testKey(apiKey: string): Promise<{ text: string; meta: AIMeta }> {
  const c = await ctx(apiKey);
  const started = Date.now();
  try {
    const stream = c.client.messages.stream({ model: DIRECT_MODEL, max_tokens: 1024, output_config: { effort: "low" }, messages: [{ role: "user", content: "Reply with the single word: ready" }] });
    const m = await stream.finalMessage();
    if (!m.content.some((b) => b.type === "text" && /\bready\b/i.test(b.text))) throw new Error("The connection test did not receive a complete reply. Try again.");
    const meta: AIMeta = { provider: "direct", model: m.model, requestId: stream.request_id ?? null, at: new Date().toISOString(), ms: Date.now() - started, stopReason: m.stop_reason, inputTokens: m.usage.input_tokens, outputTokens: m.usage.output_tokens, cachedTokens: m.usage.cache_read_input_tokens ?? 0, memory: c.memoryKind ?? "generic" };
    return { text: `Verified with ${m.model}.`, meta };
  } catch (e) {
    const { classify } = await import("./classify");
    throw new DirectFault(classify(e));
  }
}
