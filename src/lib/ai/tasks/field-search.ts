import type Anthropic from "@anthropic-ai/sdk";
import type { Response, ResponseFunctionWebSearch, ResponseIncludable, ResponseOutputText } from "openai/resources/responses/responses";
import { hostOf, pageKey, plain, webUrl, type Findings } from "../../field/evidence";
import { AIHttpError, record, type AICtx } from "../engine";
import type { Fault, FaultKind } from "../meta";
import { AIS } from "../who";

/**
 * One bounded web search with the rep's own AI, and what its answer cites. The two services deliver that
 * differently, and both are brought to one form here:
 *
 * - Claude hands over an excerpt of the page with every citation.
 * - OpenAI hands over the pages it found and opened, and where in its answer it cites which. The page's own
 *   words come from the search result when they are sent along. Otherwise they count only as a quote right
 *   before the citation, from a page that was really opened in this search.
 */
export interface SearchAsk {
  /** What to look for and how to report it. */
  system: string;
  /** The public query fields, and nothing else. */
  said: string;
  searches: number;
  /** Only pages of this website and what belongs to it. */
  site?: string;
}

/** Room for the thinking and the answer. Only a ceiling. */
const ROOM = 16_000;

/** An error the rep reads as it is. */
export function refuse(ctx: AICtx, kind: FaultKind, message: string, action: string): never {
  throw Object.assign(new AIHttpError(502, message, kind), { fault: { kind, message, action, requestId: ctx.calls?.at(-1)?.requestId ?? null } satisfies Fault });
}

export async function search(ctx: AICtx, ask: SearchAsk, warnings: string[]): Promise<Findings & { text: string }> {
  const { found, text, good, failed } = ctx.ai === "openai" ? await withOpenAI(ctx, ask) : await withClaude(ctx, ask, warnings);
  if (!good) {
    const { name, console } = AIS[ctx.ai ?? "claude"];
    refuse(ctx, "other", failed ? `${name} couldn’t search the web just now.` : `${name} answered without searching the web, so there is nothing to show.`, failed ? `Retry in a minute. If it happens again, check that web search is allowed in the ${console}.` : "Retry with a more exact name, address or place.");
  }
  if (failed) warnings.push("Some searches failed or reached the limit, so this covers only part.");
  return { ...found, text };
}

interface Searched {
  found: Findings;
  /** The whole answer, for the line that names the business's own website. */
  text: string;
  good: number;
  failed: number;
}

// ───────────────────────── Claude ─────────────────────────

async function withClaude(ctx: Exclude<AICtx, { ai: "openai" }>, ask: SearchAsk, warnings: string[]): Promise<Searched> {
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: ask.said }];
  const out: Searched = { found: { pages: [], cited: [] }, text: "", good: 0, failed: 0 };
  // The service may pause a long search once. It goes on where it stopped, within the same number of searches.
  for (let part = 1; part <= 2; part++) {
    const started = Date.now();
    const stream = ctx.client.beta.messages.stream(
      {
        model: ctx.model,
        max_tokens: ROOM,
        // Once something is marked, the service also keeps the pages it has read, so each further search costs a fraction.
        system: [{ type: "text", text: ask.system, cache_control: { type: "ephemeral" } }],
        messages,
        // This version puts every result in front of the model itself, so each citation carries its excerpt.
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: ask.searches, user_location: { type: "approximate", country: "US" }, ...(ask.site ? { allowed_domains: [ask.site] } : {}) }],
        output_config: { effort: "medium" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal: ctx.signal },
    );
    stream.on("contentBlock", (b) => {
      if (b.type === "server_tool_use" && b.name === "web_search") ctx.onStep?.(`Searching: ${plain((b.input as { query?: unknown })?.query, 160)}`);
      if (b.type === "web_search_tool_result" && Array.isArray(b.content) && b.content.length) ctx.onStep?.(`Reading ${b.content.length} ${b.content.length === 1 ? "page" : "pages"}`);
    });
    const msg = await stream.finalMessage();
    const id = stream.request_id ?? null;
    if (msg.stop_reason === "refusal") throw new AIHttpError(422, "Claude declined this request.", "refused", id);
    if (msg.stop_reason === "max_tokens" || msg.stop_reason === "model_context_window_exceeded") throw new AIHttpError(502, "Claude's answer was cut off.", "truncated", id);
    record(ctx, msg, id, started);
    let text = "";
    const marks: { from: number; b: Anthropic.Beta.Messages.BetaTextBlock }[] = [];
    for (const b of msg.content) {
      if (b.type === "web_search_tool_result") {
        if (!Array.isArray(b.content)) out.failed++;
        else {
          out.good++;
          for (const r of b.content) if (r.type === "web_search_result") out.found.pages.push({ url: r.url, title: r.title, date: r.page_age ?? undefined });
        }
      }
      if (b.type === "text") marks.push({ from: text.length, b });
      text += b.type === "text" ? b.text : "\n";
    }
    out.text += `${text}\n`;
    // One line often comes in pieces, and only the piece with the citation is backed by it.
    for (const { from, b } of marks) {
      const behind = text.indexOf("\n", from + b.text.trimEnd().length);
      const line = text.slice(text.lastIndexOf("\n", from - 1) + 1, behind < 0 ? undefined : behind);
      for (const c of b.citations ?? []) if (c.type === "web_search_result_location") out.found.cited.push({ url: c.url, title: c.title ?? undefined, claim: bare(b.text), line: bare(line), excerpt: c.cited_text });
    }
    if (msg.stop_reason !== "pause_turn") return out;
    messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
  }
  if (!out.found.cited.length) throw new AIHttpError(502, "Claude's search didn't finish.", "truncated", ctx.calls?.at(-1)?.requestId);
  warnings.push("The search stopped before it was finished, so this covers only part.");
  return out;
}

// ───────────────────────── OpenAI ─────────────────────────

async function withOpenAI(ctx: Extract<AICtx, { ai: "openai" }>, ask: SearchAsk): Promise<Searched> {
  const started = Date.now();
  const start = (include: ResponseIncludable[]) =>
    ctx.client.responses
      .create(
        {
          model: ctx.model,
          store: false,
          stream: true,
          instructions: ask.system,
          input: ask.said,
          tools: [{ type: "web_search", user_location: { type: "approximate", country: "US" }, ...(ask.site ? { filters: { allowed_domains: [ask.site] } } : {}) }],
          // Opening a page counts too. Only the searches themselves have a price of their own.
          max_tool_calls: ask.searches * 2,
          include,
          reasoning: { effort: "medium" },
          max_output_tokens: ROOM * 2,
        },
        { signal: ctx.signal },
      )
      .withResponse();
  // The pages' own words come only when they are asked for. Should an account not take that word, the rest still works: a refused request costs nothing.
  const { data: stream, request_id } = await start(["web_search_call.action.sources", "web_search_call.results"]).catch((e: { status?: number; message?: string }) => {
    if (e.status === 400 && /include|web_search_call/i.test(e.message ?? "")) return start(["web_search_call.action.sources"]);
    throw e;
  });
  let response: Response | null = null;
  for await (const e of stream) {
    if (e.type === "response.completed" || e.type === "response.incomplete" || e.type === "response.failed") response = e.response;
    else if (e.type === "response.output_item.done" && e.item.type === "web_search_call") {
      const words = doing(e.item);
      if (words) ctx.onStep?.(words);
    }
  }
  if (ctx.signal?.aborted) throw new DOMException("Stopped", "AbortError");
  const id = request_id ?? response?.id ?? null;
  if (!response) throw new AIHttpError(502, "The answer broke off.", "network", id);
  if (response.status === "failed") {
    const code = response.error?.code ?? "";
    throw new AIHttpError(502, response.error?.message ?? "OpenAI could not answer.", code === "rate_limit_exceeded" ? "rate" : /policy|invalid_prompt/.test(code) ? "refused" : code === "server_error" ? "overloaded" : "other", id);
  }
  if (response.status === "incomplete") throw new AIHttpError(502, "The answer stopped early.", response.incomplete_details?.reason === "content_filter" ? "refused" : "truncated", id);
  const said = response.output.flatMap((o) => (o.type === "message" ? (o.content ?? []) : []));
  if (said.some((c) => c.type === "refusal")) throw new AIHttpError(422, "OpenAI declined this request.", "refused", id);
  const { input_tokens = 0, output_tokens, input_tokens_details } = response.usage ?? {};
  const cached = input_tokens_details?.cached_tokens ?? 0;
  record(ctx, { model: response.model, stop_reason: response.status ?? null, usage: { input_tokens: input_tokens - cached, cache_read_input_tokens: cached, output_tokens } }, id, started);

  const calls = response.output.filter((o) => o.type === "web_search_call");
  const searches = calls.filter((c) => c.action?.type === "search");
  const pages: Findings["pages"] = [];
  const own = new Map<string, string>();
  const opened = new Set<string>();
  for (const c of calls) {
    // One that failed, or that came without saying what it was, found nothing.
    if (c.status === "failed" || !c.action) continue;
    if (c.action.type === "search") for (const s of c.action.sources ?? []) pages.push({ url: s.url });
    else if (c.action.url && webUrl(c.action.url)) {
      pages.push({ url: c.action.url });
      opened.add(pageKey(webUrl(c.action.url)!));
    }
    for (const r of c.results ?? []) {
      const url = r.type === "text_result" ? webUrl(r.url) : undefined;
      if (r.type !== "text_result" || !url) continue;
      const words = native(r.snippet ?? "");
      pages.push({ url, title: r.title, words });
      if (words) own.set(pageKey(url), `${own.get(pageKey(url)) ?? ""}\n${words}`.trim());
    }
  }
  return {
    found: { pages, cited: said.flatMap((c) => (c.type === "output_text" ? citations(c, own, opened) : [])) },
    text: said.map((c) => (c.type === "output_text" ? c.text : "")).join("\n"),
    good: searches.filter((c) => c.status !== "failed").length,
    failed: searches.filter((c) => c.status === "failed").length,
  };
}

/** A page's own words, without the service's notes in front of them. What it left out stays visible as "…". */
const native = (s: string) =>
  s
    .replace(/\ue200[^\ue201]*\ue201/g, " ")
    .replace(/^\s*(?:\[wordlim: \d+\]\s*|(?:Published|Updated|Crawled): [^;\n]{1,40};\s*|is_stale_for_shopping=\w+;\s*)+/i, "")
    .replace(/\s*\.\.\.(?=\s|$)/g, " … ")
    .replace(/\s+/g, " ")
    .trim();

/** What happens right now, from the search itself. */
function doing({ action }: Partial<Pick<ResponseFunctionWebSearch, "action">>): string {
  // OpenAI now and then reports a search without saying what it was.
  if (!action) return "";
  if (action.type === "search") {
    // It asks several things at once, in the language of search engines. The rep reads the first one in plain words.
    const all = [...new Set((action.queries?.length ? action.queries : [action.query ?? ""]).map((q) => plain(q.replace(/\b(?:site|filetype|inurl|intitle):\S+/gi, " ").replace(/\bOR\b|["()]/g, " "), 120)))].filter(Boolean);
    return all.length ? `Searching: ${all[0]}${all.length > 1 ? ` and ${all.length - 1} more` : ""}` : "";
  }
  const url = webUrl(action.url);
  return url ? `Reading ${hostOf(url)}` : "";
}

/** A line without its bullet, its number and its bold letters. */
const bare = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();
const QUOTE = /[“"]([^“”"]{8,400})[”"]/;
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();

/** A result can be long. What counts are the places in it that speak of the claim: its numbers first, then its names. */
function passages(words: string, claim: string): string[] {
  const parts = words.split("\n");
  if (words.length <= 300) return parts;
  const wanted = [/\+?\(?\d[\d().,/–-]*(?:\s?[\d().,/–-]*\d)*(?:\s(?:million|thousand))?/gu, /\p{Lu}[\p{L}'’-]+(?:\s\p{Lu}[\p{L}'’.-]*)+/gu].flatMap((r) => claim.match(r) ?? []).map(letters).filter((w) => w.replace(/ /g, "").length > 2);
  const out: { part: string; from: number; to: number }[] = [];
  for (const w of wanted)
    for (const part of parts) {
      const m = new RegExp(`(?<![\\p{L}\\d])${w.split(" ").join("[^\\p{L}\\d]+")}(?![\\p{L}\\d])`, "iu").exec(part);
      if (!m || out.length > 2 || out.some((o) => o.part === part && m.index >= o.from && m.index + m[0].length <= o.to)) continue;
      out.push({ part, from: Math.max(0, m.index - 130), to: Math.min(part.length, m.index + m[0].length + 130) });
    }
  // Whole words only: half a house number would be another address.
  return out.length ? out.map(({ part, from, to }) => part.slice(from && from + part.slice(from).search(/\s|$/), to < part.length ? part.slice(0, to).search(/\S*$/) : to).trim()) : [parts[0]];
}

/** Each citation with the sentence in front of it, and the page's own words where they can be shown to be that. */
function citations(c: ResponseOutputText, own: Map<string, string>, opened: Set<string>): Findings["cited"] {
  // The service counts whole characters, also those that take two places in a string here.
  const text = [...c.text];
  let end = 0;
  let line = "";
  const marks = (c.annotations ?? []).flatMap((a) => (a.type === "url_citation" ? [a] : [])).sort((a, b) => a.start_index - b.start_index);
  return marks.flatMap((a, i) => {
    const between = text.slice(end, a.start_index).join("");
    end = Math.max(end, a.end_index);
    // A second source right behind the first one belongs to the same sentence.
    if (/[\p{L}\d]{2}/u.test(between)) line = between.trimEnd().split("\n").at(-1)!;
    // The quote belongs in front of the citation. When it stands behind the last one of its line, it is still this one's.
    const rest = text.slice(end, marks[i + 1]?.start_index).join("");
    const behind = QUOTE.test(line) || (marks[i + 1] && !rest.includes("\n")) ? "" : rest.split("\n")[0].replace(/^[\s)\].:,;]+/, "");
    const claim = bare(QUOTE.test(behind) ? `${line} ${behind}` : line).replace(/[\s([,;]+$/, "");
    const url = webUrl(a.url);
    if (!url || !claim) return [];
    const words = own.get(pageKey(url)) ?? "";
    // Whatever was left out of a quote ends it: two places of a page aren't one.
    const quotes = [...claim.matchAll(new RegExp(QUOTE, "g"))].flatMap((m) => m[1].split(/\s*\[?(?:…|\.{3})\]?\s*/)).filter((q) => q.length >= 8);
    const shown = quotes.filter((q) => ` ${letters(words)} `.includes(` ${letters(q)} `)).map((excerpt) => ({ excerpt }));
    const copied = quotes.filter((q) => opened.has(pageKey(url)) && !shown.some((s) => s.excerpt === q)).map((excerpt) => ({ excerpt, copied: true }));
    const excerpts: { excerpt: string; copied?: boolean }[] = [...shown, ...copied];
    if (!excerpts.length) excerpts.push(...passages(words, claim).map((excerpt) => ({ excerpt })));
    return excerpts.map((x) => ({ url, title: a.title, claim, ...x }));
  });
}
