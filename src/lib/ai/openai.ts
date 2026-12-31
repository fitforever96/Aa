import type OpenAI from "openai";
import type { Response, ResponseCreateParamsNonStreaming, ResponseInputContent } from "openai/resources/responses/responses";
import { AIHttpError, record, type AICtx, type Ask, type Content, type JSONSchema, type Mode, type ResearchOpts, type ResearchOut, type Said } from "./engine";

/**
 * The same requests as in ./engine, spoken to OpenAI. Tasks, formats, checks and arithmetic are
 * shared; this file only translates what is sent and what comes back.
 */
export type OpenAICtx = Extract<AICtx, { ai: "openai" }>;

/** Text, pictures and PDFs. The tasks write them the way Claude takes them. */
export function parts(content: string | Content): ResponseInputContent[] {
  if (typeof content === "string") return [{ type: "input_text", text: content }];
  return content.map((b): ResponseInputContent => {
    if (b.type === "text") return { type: "input_text", text: b.text };
    if (b.type === "image" && b.source.type === "base64") return { type: "input_image", detail: "auto", image_url: `data:${b.source.media_type};base64,${b.source.data}` };
    if (b.type === "document" && b.source.type === "base64") return { type: "input_file", filename: /\.pdf$/i.test(b.title ?? "") ? b.title! : `${b.title || "document"}.pdf`, file_data: `data:application/pdf;base64,${b.source.data}` };
    throw new AIHttpError(400, `This kind of attachment can't be sent (${b.type}).`, "request");
  });
}

/**
 * OpenAI holds an answer to a format only when every field is required. A field that may be
 * missing is therefore allowed to be null, and the engine takes null as "left out".
 */
export function strict(node: JSONSchema): JSONSchema {
  const out: JSONSchema = {};
  const each = (o: unknown) => Object.fromEntries(Object.entries(o as Record<string, JSONSchema>).map(([k, v]) => [k, strict(v)]));
  for (const [k, v] of Object.entries(node)) {
    if (k === "const") out.enum = [v];
    else if (k === "anyOf") out.anyOf = (v as JSONSchema[]).map(strict);
    else if (k === "items") out.items = strict(v as JSONSchema);
    else if (k === "$defs" || k === "definitions") out[k] = each(v);
    else if (k === "properties") {
      const needed = new Set((node.required ?? []) as string[]);
      out.properties = Object.fromEntries(Object.entries(v as Record<string, JSONSchema>).map(([name, p]) => [name, needed.has(name) ? strict(p) : { anyOf: [strict(p), { type: "null" }] }]));
      out.required = Object.keys(v as object);
    } else if (k !== "required") out[k] = v;
  }
  return out;
}

/** One answer, read to its end. Whatever was cut off, declined or broken is an error, never half a proposal. */
async function answer(ctx: OpenAICtx, params: ResponseCreateParamsNonStreaming): Promise<{ text: string; response: Response }> {
  const started = Date.now();
  // Nothing is kept at OpenAI for later calls: each request carries all it needs.
  const { data: stream, request_id } = await ctx.client.responses.create({ ...params, model: ctx.model, store: false, stream: true }, { signal: ctx.signal }).withResponse();
  let response: Response | null = null;
  for await (const e of stream) {
    if (e.type === "response.completed" || e.type === "response.incomplete" || e.type === "response.failed") response = e.response;
    else if (e.type === "response.output_item.done" && e.item.type === "web_search_call" && e.item.action?.type === "search") ctx.onStep?.(e.item.action.query ?? "");
    else if (e.type === "response.content_part.added") ctx.onStep?.(null);
  }
  if (ctx.signal?.aborted) throw new DOMException("Stopped", "AbortError");
  const id = request_id ?? response?.id ?? null;
  if (!response) throw new AIHttpError(502, "The answer broke off.", "network", id);
  if (response.status === "failed") {
    const code = response.error?.code ?? "";
    throw new AIHttpError(502, response.error?.message ?? "OpenAI could not answer.", code === "rate_limit_exceeded" ? "rate" : /policy|invalid_prompt/.test(code) ? "refused" : code === "server_error" ? "overloaded" : "other", id);
  }
  if (response.status === "incomplete") {
    const why = response.incomplete_details?.reason;
    throw new AIHttpError(502, `The answer stopped early (${why ?? "no reason given"}).`, why === "content_filter" ? "refused" : "truncated", id);
  }
  let text = "";
  for (const item of response.output)
    if (item.type === "message")
      for (const c of item.content) {
        if (c.type === "refusal") throw new AIHttpError(422, "OpenAI declined this request.", "refused", id);
        if (c.type === "output_text") text += c.text;
      }
  const usage = response.usage;
  const cached = usage?.input_tokens_details?.cached_tokens ?? 0;
  record(ctx, { model: response.model, stop_reason: response.status ?? null, usage: { input_tokens: (usage?.input_tokens ?? 0) - cached, cache_read_input_tokens: cached, output_tokens: usage?.output_tokens } }, id, started);
  return { text, response };
}

/** OpenAI counts its thinking in this limit, so it gets room for that. It is only a ceiling. */
const ceiling = (tokens = 16000) => Math.min(tokens * 2, 100_000);

export async function send(ctx: OpenAICtx, ask: Ask, mode: Mode, schema: JSONSchema): Promise<string> {
  // The long, stable part comes first and is marked, so the next request reads it at a fraction of the price.
  const mark = mode === "structured+fallback";
  const { text } = await answer(ctx, {
    input: [
      { role: "developer", content: [{ type: "input_text", text: ask.system, ...(mark ? { prompt_cache_breakpoint: { mode: "explicit" as const } } : {}) }] },
      { role: "user", content: parts(ask.content) },
    ],
    ...(mark ? { prompt_cache_options: { mode: "explicit" as const } } : {}),
    ...(mode === "plain" ? {} : { text: { format: { type: "json_schema" as const, name: "answer", strict: true, schema: strict(schema) } } }),
    reasoning: { effort: ask.effort ?? "medium" },
    max_output_tokens: ceiling(ask.maxTokens),
  });
  return text;
}

/** OpenAI adds its own name to the addresses it found. */
const address = (url: string) => url.replace(/([?&])utm_source=openai(&|$)/g, (_, a: string, b: string) => (b ? a : "")).replace(/[?&]$/, "");

/** Live research with OpenAI's web search, on the same list of authoritative sites. */
export async function research(ctx: OpenAICtx, system: string, prompt: string | Said[], domains: string[], opts: ResearchOpts): Promise<ResearchOut> {
  const web: Partial<ResponseCreateParamsNonStreaming> = {
    tools: [{ type: "web_search", ...(opts.effort === "low" ? { search_context_size: "low" as const } : {}), ...(opts.open ? {} : { filters: { allowed_domains: domains } }) }],
    max_tool_calls: opts.maxUses ?? (opts.open ? 8 : 6),
    include: ["web_search_call.action.sources"],
  };
  const { text, response } = await answer(ctx, {
    instructions: system,
    input: typeof prompt === "string" ? prompt : prompt.map((s) => (s.role === "user" ? { role: "user" as const, content: parts(s.content) } : { role: "assistant" as const, content: typeof s.content === "string" ? s.content : "" })),
    ...(opts.web === false ? {} : web),
    reasoning: { effort: opts.effort ?? "medium" },
    max_output_tokens: ceiling(),
  });
  const sources = new Map<string, string>();
  const cited = new Set<string>();
  let searches = 0;
  let last = "";
  for (const item of response.output) {
    if (item.type === "web_search_call") {
      last = "";
      // A search that failed can come without saying what it was.
      if (item.action?.type === "search") {
        searches++;
        for (const s of item.action.sources ?? []) if (!sources.has(address(s.url))) sources.set(address(s.url), address(s.url));
      } else if (item.action?.type === "open_page" && item.action.url) sources.set(address(item.action.url), address(item.action.url));
    }
    if (item.type === "message")
      for (const c of item.content)
        if (c.type === "output_text") {
          last += c.text;
          for (const a of c.annotations) if (a.type === "url_citation") (sources.set(address(a.url), a.title || address(a.url)), cited.add(address(a.url)));
        }
  }
  const clean = (s: string) => s.replace(/https?:\/\/[^\s)"'<>\]]+/g, address);
  return { text: clean(text), answer: clean(last), cited: [...cited], sources: [...sources].map(([url, title]) => ({ url, title })), searches };
}

/** The smallest real request. */
export async function hello(ctx: OpenAICtx): Promise<string> {
  return (await answer(ctx, { input: "Reply with the single word: ready", reasoning: { effort: "low" }, max_output_tokens: 1024 })).text;
}
