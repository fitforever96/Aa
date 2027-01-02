import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { timingSafeEqual } from "node:crypto";

/**
 * Server-side AI gateway. The API key lives only in server environment variables
 * and is never sent to the browser. Proposal content is not logged.
 */

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export function aiConfigured() {
  return !!process.env.ANTHROPIC_API_KEY;
}

let _client: Anthropic | null = null;
function client() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 300_000 });
  return _client;
}

export { AIHttpError as HttpError } from "@/lib/ai/engine";
import { AIHttpError as HttpError, type AICtx } from "@/lib/ai/engine";
import { classify } from "@/lib/ai/classify";
import { AI_META_HEADER, fault, type AIMeta, type Fault, type FaultKind } from "@/lib/ai/meta";
import { GENERIC_STANDARD } from "@/lib/ai/standard";
import { MASTER_MEMORY } from "./masterMemory";

export function serverCtx(signal?: AbortSignal): AICtx & { calls: AIMeta[] } {
  return { client: client(), model: MODEL, memory: MASTER_MEMORY, memoryKind: MASTER_MEMORY === GENERIC_STANDARD ? "generic" : "master", provider: "server", calls: [], signal };
}

/** One route: check access, validate, run the task, and say which model answered. */
export async function handle<B, R>(req: Request, schema: z.ZodType<B>, run: (ctx: AICtx, body: B) => Promise<R>, maxBytes?: number): Promise<Response> {
  try {
    guard(req);
    const body = await readJson(req, schema, maxBytes);
    const ctx = serverCtx(req.signal);
    // guard() validated the passcode above. An open deployment cannot query the private standard.
    ctx.privateConsultation = !!process.env.APP_ACCESS_TOKEN?.trim();
    const data = await run(ctx, body);
    return Response.json(data, { headers: { [AI_META_HEADER]: JSON.stringify(ctx.calls), "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

const buckets = new Map<string, { count: number; reset: number }>();
function rateLimit(key: string, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  b.count++;
  if (b.count > limit) throw new HttpError(429, "Too many AI requests. Wait a minute and try again.");
}

/** Validates the optional access passcode, rate limits, and checks configuration. */
export function guard(req: Request) {
  if (!aiConfigured()) throw new HttpError(503, "AI is not configured on this deployment. Set ANTHROPIC_API_KEY on the server.");
  const expected = process.env.APP_ACCESS_TOKEN;
  if (expected) {
    const got = req.headers.get("x-studio-token") ?? "";
    const a = Buffer.from(got);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "Access passcode missing or incorrect. Enter it in Settings, under Claude.");
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  rateLimit(ip);
}

export async function readJson<T>(req: Request, schema: z.ZodType<T>, maxBytes = 400_000): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Request too large.");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request too large.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new HttpError(400, "Invalid request: " + parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; "));
  return parsed.data;
}

const STATUS: Partial<Record<FaultKind, number>> = { auth: 502, billing: 402, model: 502, rate: 429, overloaded: 503, network: 502, timeout: 504, truncated: 502, invalid: 502, refused: 422, request: 400, cancelled: 499 };

export function errorResponse(e: unknown) {
  if (e instanceof HttpError && !e.kind) return Response.json({ error: e.message, fault: { ...fault("other"), kind: e.status === 429 ? "rate" : e.status === 401 || e.status === 503 ? "key" : "request", message: e.message, action: e.status === 401 ? "Enter the access passcode in Settings under AI & Research." : e.status === 429 ? "Wait a minute, then retry." : "" } satisfies Fault }, { status: e.status });
  const f = classify(e);
  // Never echo proposal content in logs.
  if (f.kind === "other") console.error("AI route error:", e instanceof Error ? e.name + ": " + e.message.slice(0, 200) : "unknown");
  const own = f.kind === "auth" ? { ...f, message: "The server's Claude credentials were rejected.", action: "Ask whoever runs this deployment to update its key." } : f;
  return Response.json({ error: `${own.message} ${own.action}`.trim(), fault: own }, { status: STATUS[f.kind] ?? 500 });
}
