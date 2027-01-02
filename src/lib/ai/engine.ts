import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { z } from "zod";
import type { AIMeta, FaultKind } from "./meta";

/**
 * Request engine shared by the server routes and on-device mode, and by both AIs: what is asked,
 * the formats and every check are the same. Only the conversation with OpenAI is in ./openai.
 * Arithmetic is never delegated to the model; all outputs are schema-validated.
 */
export type AICtx = Asking & ({ ai?: "claude"; client: Anthropic } | { ai: "openai"; client: OpenAI });
interface Asking {
  model: string;
  /** Governing proposal standard (master memory or generic). */
  memory: string;
  memoryKind?: AIMeta["memory"];
  provider?: AIMeta["provider"];
  /** Set only by a server that has verified its access passcode. */
  privateConsultation?: boolean;
  /** Every completed reply in this call, in order. */
  calls?: AIMeta[];
  signal?: AbortSignal;
  /** Told what is searched for as soon as it happens, and null when the answer is being written. */
  onStep?: (search: string | null) => void;
}

export class AIHttpError extends Error {
  requestId: string | null = null;
  detail = "";
  constructor(public status: number, message: string, public kind?: FaultKind, requestId?: string | null) {
    super(message);
    this.requestId = requestId ?? null;
  }
}

/** Record who answered. Kept with the result so a reply can always name its true source. */
export function record(ctx: AICtx, msg: { model: string; stop_reason: string | null; usage?: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } }, requestId: string | null | undefined, started: number) {
  ctx.calls?.push({
    provider: ctx.provider ?? "direct",
    model: msg.model,
    requestId: requestId ?? null,
    at: new Date().toISOString(),
    ms: Date.now() - started,
    stopReason: msg.stop_reason,
    inputTokens: (msg.usage?.input_tokens ?? 0) + (msg.usage?.cache_read_input_tokens ?? 0) + (msg.usage?.cache_creation_input_tokens ?? 0),
    outputTokens: msg.usage?.output_tokens ?? 0,
    cachedTokens: msg.usage?.cache_read_input_tokens ?? 0,
    memory: ctx.memoryKind ?? "generic",
  });
}

export type Content = Anthropic.Beta.Messages.BetaContentBlockParam[];

export interface Ask {
  system: string;
  content: string | Content;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
}

/** Some answers with status 400 are about the account, not about the request. */
const ABOUT_ACCOUNT = /credit balance|usage limit|must be verified/i;

/** How a structured call is sent; later modes are simpler fallbacks when the API rejects a request shape. */
export type Mode = "structured+fallback" | "structured" | "plain";

/**
 * Structured JSON call. Arithmetic is never delegated to the model.
 * If the API rejects the request shape (400), it is retried in simpler forms: without refusal
 * fallbacks, then as plain JSON text validated here. Every attempt's reason is kept for the error.
 * The formats in ./tasks are kept small enough for the first form (checked against the real API
 * in the live test run), so the later forms are only a safety net.
 */
export async function callJSON<T>(ctx: AICtx, opts: Ask & { schema: z.ZodType<T> }): Promise<T> {
  const raw = z.toJSONSchema(opts.schema, { target: "draft-7" }) as Record<string, unknown>;
  delete raw.$schema;
  const jsonSchema = requestSchema(raw);
  const attempts: string[] = [];
  let tooLarge = false;
  for (const mode of ["structured+fallback", "structured", "plain"] as Mode[]) {
    if (tooLarge && mode !== "plain") continue; // the same format would be refused again
    try {
      const text = await send(ctx, opts, mode, jsonSchema);
      let data: unknown;
      try {
        data = mode === "plain" ? extractJson(text) : JSON.parse(text);
      } catch {
        data = null;
      }
      if (data == null) throw new AIHttpError(502, "The answer was not valid JSON.", "invalid", ctx.calls?.at(-1)?.requestId);
      return conform(opts.schema, sanitize(data, raw, raw));
    } catch (e) {
      const { status, message = "" } = e as { status?: number; message?: string };
      // Only a rejected request shape is worth another form; anything else (key, credit, rate, refusal) is reported as is.
      if (status !== 400 || mode === "plain" || ABOUT_ACCOUNT.test(message)) {
        if (!attempts.length) throw e;
        throw new AIHttpError(status ?? 502, `${attempts.join(" Then: ")} Then: ${describeError(e)}`);
      }
      attempts.push(describeError(e));
      tooLarge ||= /grammar|schema/i.test(attempts.at(-1)!);
    }
  }
  throw new AIHttpError(502, attempts.join(" Then: "));
}

async function send(ctx: AICtx, opts: Ask, mode: Mode, jsonSchema: Record<string, unknown>): Promise<string> {
  const plain = mode === "plain";
  const system = plain ? `${opts.system}\n\nOUTPUT: reply with only one JSON object that matches this JSON Schema. No prose, no code fences.\n${JSON.stringify(jsonSchema)}` : opts.system;
  if (ctx.ai === "openai") return (await import("./openai")).send(ctx, { ...opts, system }, mode, jsonSchema);
  const params = {
    model: ctx.model,
    max_tokens: opts.maxTokens ?? 16000,
    // Long, stable system prompt (master memory) is cached across requests.
    system: [{ type: "text" as const, text: system, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: opts.content }],
    output_config: plain ? { effort: opts.effort ?? "medium" } : { effort: opts.effort ?? "medium", format: { type: "json_schema" as const, schema: jsonSchema } },
  };
  const started = Date.now();
  const stream =
    mode === "structured+fallback"
      ? ctx.client.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { signal: ctx.signal })
      : ctx.client.beta.messages.stream(params, { signal: ctx.signal });
  const msg = await stream.finalMessage();
  const requestId = stream.request_id ?? null;
  const stop = msg.stop_reason as string | null;
  if (stop === "refusal") {
    const category = (msg as { stop_details?: { category?: string | null } }).stop_details?.category;
    throw new AIHttpError(422, `Claude's safety filter declined this request${category ? ` (category: ${category})` : ""}. Rewording the request usually gets past it.`, "refused", requestId);
  }
  if (stop === "max_tokens" || stop === "model_context_window_exceeded") throw new AIHttpError(502, "Claude's answer was cut off before it finished.", "truncated", requestId);
  if (stop === "schema_enforcement_failed") throw new AIHttpError(502, "Claude's answer didn't match the required format.", "invalid", requestId);
  record(ctx, msg, requestId, started);
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

/** One line per failure: status, the API's own message and its request id (no proposal content). */
export function describeError(e: unknown): string {
  const x = e as { status?: number; requestID?: string | null; error?: { error?: { type?: string; message?: string } }; message?: string };
  const detail = x.error?.error?.message ?? x.message ?? String(e);
  return `${x.status ? `(${x.status}${x.error?.error?.type ? ` ${x.error.error.type}` : ""}) ` : ""}${detail.slice(0, 300)}${x.requestID ? ` [${x.requestID}]` : ""}`;
}

export type JSONSchema = { [k: string]: unknown };

/** Schema words the API enforces while the answer is written. Lists of allowed values are among them. */
const ENFORCED = new Set(["type", "description", "title", "enum", "const", "anyOf", "allOf", "$ref", "required", "properties", "items", "additionalProperties", "$defs", "definitions"]);
const LIMITS: Record<string, string> = { minItems: "at least {} items", maxItems: "at most {} items", minimum: "at least {}", maximum: "at most {}", exclusiveMinimum: "more than {}", exclusiveMaximum: "less than {}", minLength: "at least {} characters", maxLength: "at most {} characters", multipleOf: "a multiple of {}", pattern: "matching {}" };
/** Limits nobody would exceed only add noise to the instructions. */
const OBVIOUS = (k: string, v: unknown) => typeof v === "number" && (Math.abs(v) >= Number.MAX_SAFE_INTEGER || (k === "minimum" && v <= 0));

/**
 * The form of a schema the API accepts. Allowed values (enum, const) stay enforced, so a choice
 * can only be one of the listed ones. Sizes and ranges are not enforced by the API: they are
 * written into the description, and the reply is trimmed to them on return.
 */
export function requestSchema(node: JSONSchema): JSONSchema {
  const map = (o: unknown) => Object.fromEntries(Object.entries((o ?? {}) as Record<string, JSONSchema>).map(([k, v]) => [k, requestSchema(v)]));
  if (node.$ref) return { $ref: node.$ref, ...(node.$defs ? { $defs: map(node.$defs) } : {}), ...(node.definitions ? { definitions: map(node.definitions) } : {}) };
  const out: JSONSchema = {};
  const notes: string[] = [];
  for (const [k, v] of Object.entries(node)) {
    if (k === "oneOf") out.anyOf = (v as JSONSchema[]).map(requestSchema);
    else if (k === "anyOf" || k === "allOf") out[k] = (v as JSONSchema[]).map(requestSchema);
    else if (k === "properties" || k === "$defs" || k === "definitions") out[k] = map(v);
    else if (k === "items") out.items = requestSchema(v as JSONSchema);
    else if (k === "minItems" && (v === 0 || v === 1)) out.minItems = v;
    else if (ENFORCED.has(k)) out[k] = v;
    else if (LIMITS[k] && !OBVIOUS(k, v)) notes.push(LIMITS[k].replace("{}", String(v)));
  }
  if (out.type === "object") out.additionalProperties = false;
  if (notes.length) out.description = [out.description, `(${notes.join(", ")})`].filter(Boolean).join(" ");
  return out;
}

/**
 * Size and range limits (max items, min/max values) are only hints to the model, so a long
 * answer can exceed them. Trim and clamp to the schema instead of rejecting the whole answer.
 */
export function sanitize(value: unknown, schema: JSONSchema, root: JSONSchema): unknown {
  const ref = schema.$ref as string | undefined;
  if (ref) {
    const target = ref.replace(/^#\//, "").split("/").reduce<unknown>((o, k) => (o as JSONSchema | undefined)?.[k], root) as JSONSchema | undefined;
    return target ? sanitize(value, target, root) : value;
  }
  const anyOf = schema.anyOf as JSONSchema[] | undefined;
  if (anyOf) {
    if (value === null) return value;
    // Pick the variant whose constant fields (e.g. kind) match.
    const v = value as JSONSchema;
    const match = anyOf.find((alt) => {
      const a = resolve(alt, root);
      const props = (a.properties ?? {}) as Record<string, JSONSchema>;
      const consts = Object.entries(props).filter(([, p]) => "const" in p);
      if (a.type === "null") return false;
      if (consts.length) return typeof v === "object" && v !== null && consts.every(([k, p]) => v[k] === p.const);
      return (a.type === "object") === (typeof v === "object" && !Array.isArray(v));
    });
    return match ? sanitize(value, match, root) : value;
  }
  if ((schema.type === "number" || schema.type === "integer") && typeof value === "number") {
    let n = value;
    if (typeof schema.minimum === "number") n = Math.max(schema.minimum, n);
    if (typeof schema.maximum === "number") n = Math.min(schema.maximum, n);
    if (schema.type === "integer") n = Math.round(n);
    const allowed = schema.enum as number[] | undefined;
    if (allowed?.length && !allowed.includes(n)) n = allowed.reduce((best, x) => (Math.abs(x - n) < Math.abs(best - n) ? x : best));
    return n;
  }
  if (schema.type === "array" && Array.isArray(value)) {
    const items = schema.items as JSONSchema | undefined;
    const out = items ? value.map((x) => sanitize(x, items, root)) : value;
    return typeof schema.maxItems === "number" ? out.slice(0, schema.maxItems) : out;
  }
  if (schema.type === "object" && value && typeof value === "object" && !Array.isArray(value)) {
    const props = (schema.properties ?? {}) as Record<string, JSONSchema>;
    const needed = new Set((schema.required ?? []) as string[]);
    const out: JSONSchema = { ...(value as JSONSchema) };
    for (const [k, p] of Object.entries(props)) {
      // "Nothing" for a field that may be missing means it is missing.
      if (out[k] === null && !needed.has(k) && !takesNull(p, root)) delete out[k];
      else if (k in out) out[k] = sanitize(out[k], p, root);
    }
    return out;
  }
  return value;
}

function takesNull(s: JSONSchema, root: JSONSchema): boolean {
  const r = resolve(s, root);
  return r.type === "null" || (Array.isArray(r.type) && r.type.includes("null")) || !!(r.enum as unknown[] | undefined)?.includes(null) || !!(r.anyOf as JSONSchema[] | undefined)?.some((x) => takesNull(x, root));
}

function resolve(s: JSONSchema, root: JSONSchema): JSONSchema {
  const ref = s.$ref as string | undefined;
  if (!ref) return s;
  return (ref.replace(/^#\//, "").split("/").reduce<unknown>((o, k) => (o as JSONSchema | undefined)?.[k], root) as JSONSchema) ?? s;
}

/**
 * Validate; if one list item is malformed (e.g. a layout block missing a field), drop that item
 * and keep the rest rather than failing the whole proposal. Anything else is reported precisely.
 */
export function conform<T>(schema: z.ZodType<T>, input: unknown): T {
  let data = input;
  for (let attempt = 0; attempt < 40; attempt++) {
    const r = schema.safeParse(data);
    if (r.success) return r.data;
    const issue = r.error.issues[0];
    const path = issue.path as (string | number)[];
    // Too long or out of range: trim or clamp in place.
    const here = path.reduce<unknown>((o, k) => (o as Record<string | number, unknown>)?.[k], data);
    const limit = (issue as { maximum?: unknown; minimum?: unknown }).maximum ?? (issue as { minimum?: unknown }).minimum;
    if (path.length && typeof limit === "number" && ((issue.code === "too_big" && Array.isArray(here)) || ((issue.code === "too_big" || issue.code === "too_small") && typeof here === "number"))) {
      data = structuredClone(data);
      const holder = path.slice(0, -1).reduce<unknown>((o, k) => (o as Record<string | number, unknown>)[k], data) as Record<string | number, unknown>;
      holder[path[path.length - 1]] = Array.isArray(here) ? here.slice(0, limit) : limit;
      continue;
    }
    // Deepest list element on the path that can be removed.
    let cut = -1;
    for (let i = path.length - 1; i >= 0; i--) {
      if (typeof path[i] !== "number") continue;
      const parent = path.slice(0, i).reduce<unknown>((o, k) => (o as Record<string | number, unknown>)?.[k], data);
      if (Array.isArray(parent)) {
        cut = i;
        break;
      }
    }
    if (cut < 0) throw new AIHttpError(502, `The answer did not match the expected structure (${path.join(".") || "root"}: ${issue.message}).`, "invalid");
    data = structuredClone(data);
    const parent = path.slice(0, cut).reduce<unknown>((o, k) => (o as Record<string | number, unknown>)[k], data) as unknown[];
    parent.splice(path[cut] as number, 1);
  }
  throw new AIHttpError(502, "The answer did not match the expected structure.", "invalid");
}

export const RESEARCH_DOMAINS = [
  "orkin.com",
  "epa.gov",
  "cdc.gov",
  "usda.gov",
  "osha.gov",
  "fda.gov",
  "npic.orst.edu",
  "ipm.ucanr.edu",
  "extension.psu.edu",
  "edis.ifas.ufl.edu",
  "extension.umn.edu",
  "entomology.ca.uky.edu",
  "extension.purdue.edu",
  "extension.illinois.edu",
  "uaex.uada.edu",
  "extension.okstate.edu",
  "citybugs.tamu.edu",
  "entomology.unl.edu",
  "content.ces.ncsu.edu",
];

export interface ResearchOut {
  /** Everything that was written, including words between the searches. */
  text: string;
  /** What was written after the last search. */
  answer: string;
  /** Every page the search found. `cited` are the addresses of those the answer names. */
  sources: { title: string; url: string }[];
  cited: string[];
  searches: number;
}

export interface ResearchOpts {
  open?: boolean;
  maxUses?: number;
  effort?: "low" | "medium";
  /** False answers without searching, for a rep who turned web lookups off. */
  web?: boolean;
  /** So many characters at the start of the instructions stay the same from question to question. The AI keeps them for a few minutes, so a long standard isn't paid in full every time. */
  same?: number;
}

/** One side of a conversation. The last one is the question to answer. */
export interface Said {
  role: "user" | "assistant";
  content: string | Content;
}

/** Live research using the AI's own web search, restricted to authoritative domains. */
export async function research(ctx: AICtx, system: string, prompt: string | Said[], extraDomains: string[] = [], opts: ResearchOpts = {}): Promise<ResearchOut> {
  const domains = [...new Set([...RESEARCH_DOMAINS, ...extraDomains])].slice(0, 60);
  if (ctx.ai === "openai") return (await import("./openai")).research(ctx, system, prompt, domains, opts);
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = typeof prompt === "string" ? [{ role: "user", content: prompt }] : [...prompt];
  const sources = new Map<string, string>();
  const cited = new Set<string>();
  let searches = 0;
  let finalText = "";
  let answer = "";
  for (let turn = 0; turn < 4; turn++) {
    const started = Date.now();
    const stream = ctx.client.beta.messages.stream({
      model: ctx.model,
      max_tokens: 16000,
      system: opts.same ? [{ type: "text", text: system.slice(0, opts.same), cache_control: { type: "ephemeral" } }, { type: "text", text: system.slice(opts.same).trimStart() }] : system,
      messages,
      // Open search is used only to identify a property from its address; topic research stays on authoritative domains.
      ...(opts.web === false ? {} : { tools: [opts.open ? { type: "web_search_20260209" as const, name: "web_search" as const, max_uses: opts.maxUses ?? 8 } : { type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 6, allowed_domains: domains }] }),
      output_config: { effort: opts.effort ?? "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    }, { signal: ctx.signal });
    if (ctx.onStep) stream.on("streamEvent", (e) => e.type === "content_block_start" && e.content_block.type === "text" && ctx.onStep!(null));
    if (ctx.onStep) stream.on("contentBlock", (b) => b.type === "server_tool_use" && b.name === "web_search" && ctx.onStep!(String((b.input as { query?: unknown })?.query ?? "")));
    const msg = await stream.finalMessage();
    record(ctx, msg, stream.request_id, started);
    for (const b of msg.content) {
      // Words before the last search only announce it.
      if (b.type === "server_tool_use" || b.type === "web_search_tool_result") answer = "";
      if (b.type === "server_tool_use") searches++;
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.type === "web_search_result") sources.set(r.url, r.title);
      if (b.type === "text") {
        finalText += b.text;
        answer += b.text;
        for (const c of b.citations ?? []) if (c.type === "web_search_result_location") (sources.set(c.url, c.title ?? c.url), cited.add(c.url));
      }
    }
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content as unknown as Content });
      finalText = "";
      continue;
    }
    if (msg.stop_reason === "refusal") throw new AIHttpError(422, "Claude declined this request.", "refused", stream.request_id);
    break;
  }
  return { text: finalText, answer, cited: [...cited], sources: [...sources.entries()].map(([url, title]) => ({ url, title })), searches };
}

/** Pull the first JSON object/array out of model text (used where structured output can't be combined with tools). */
export function extractJson(text: string): unknown {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : text;
  const start = body.search(/[\[{]/);
  if (start < 0) return null;
  for (let end = body.length; end > start; end--) {
    const ch = body[end - 1];
    if (ch !== "}" && ch !== "]") continue;
    try {
      return JSON.parse(body.slice(start, end));
    } catch {
      /* keep shrinking */
    }
  }
  return null;
}
