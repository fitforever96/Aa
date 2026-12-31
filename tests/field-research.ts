import { vi } from "vitest";
import { AIS, setAccess, type AIName } from "@/lib/ai/who";
import type { Settings } from "@/lib/types";
import { settings } from "./helpers";

/**
 * Both services as stand-ins for Field Intelligence. A test says once which pages a search finds and what
 * the AI writes about them, and gets it in the exact format of the service it asks. No request leaves the
 * tests. Every business, person, number and page is made up.
 */
export const KEYS: Record<AIName, string> = { claude: ["sk", "ant", "sample"].join("-"), openai: ["sk", "proj", "sample"].join("-") };
export const NAMES: AIName[] = ["claude", "openai"];
export const using = (ai: AIName): Settings => {
  const s = structuredClone(settings);
  s.ai.use = ai;
  setAccess(s, "claude", { key: KEYS.claude, consent: true });
  setAccess(s, "openai", { key: KEYS.openai, consent: true });
  return s;
};

export interface Finding {
  url: string;
  title?: string;
  /** When the page was last changed, as the service writes it. */
  age?: string;
  /** What stands in the same line before it, outside the citation. */
  before?: string;
  /** What the AI writes. */
  said: string;
  /** The page's own words. Without them the citation comes without an excerpt. */
  words?: string;
  /** Only OpenAI: the page's words come with the search result, the AI opened the page, or neither. */
  how?: "result" | "opened" | "neither";
  /** The page isn't among those the search found. */
  invented?: boolean;
}
export interface Search {
  queries?: string[];
  findings?: Finding[];
  /** Found, and not cited. */
  others?: string[];
  /** How many of the searches fail. */
  failed?: number;
  end?: "full" | "cut" | "declined" | "paused";
}

const sse = (events: [string, object][], headers: Record<string, string> = {}) =>
  new Response(events.map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream", ...headers } });
const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

function fromClaude({ queries = ["birch hall foods toledo"], findings = [], others = [], failed = 0, end = "full" }: Search): Response {
  let index = 0;
  const block = (start: object, ...deltas: object[]): [string, object][] => {
    const at = index++;
    return [["content_block_start", { index: at, content_block: start }], ...deltas.map((delta): [string, object] => ["content_block_delta", { index: at, delta }]), ["content_block_stop", { index: at }]];
  };
  const pages = [...new Map(findings.filter((f) => !f.invented).map((f) => [f.url, f])).values()];
  return sse(
    [
      ["message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: AIS.claude.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1 } } }],
      ...queries.flatMap((query, i) => [
        ...block({ type: "server_tool_use", id: `srvtoolu_${i}`, name: "web_search", input: {} }, { type: "input_json_delta", partial_json: JSON.stringify({ query }) }),
        ...block({
          type: "web_search_tool_result",
          tool_use_id: `srvtoolu_${i}`,
          content: i < failed ? { type: "web_search_tool_result_error", error_code: "unavailable" } : [...pages.map((p) => ({ url: p.url, title: p.title ?? "A page", page_age: p.age ?? null })), ...others.map((url) => ({ url, title: "Another page", page_age: null }))].map((p) => ({ type: "web_search_result", encrypted_content: "ENCRYPTED", ...p })),
        }),
      ]),
      ...findings.flatMap((f) => [
        ...(f.before ? block({ type: "text", text: "" }, { type: "text_delta", text: f.before }) : []),
        ...block({ type: "text", text: "", citations: [] }, { type: "text_delta", text: f.said }, { type: "citations_delta", citation: { type: "web_search_result_location", url: f.url, title: f.title ?? "A page", encrypted_index: "INDEX", cited_text: f.words ?? "" } }),
        ...block({ type: "text", text: "" }, { type: "text_delta", text: "\n" }),
      ]),
      ["message_delta", { delta: { stop_reason: { full: "end_turn", cut: "max_tokens", declined: "refusal", paused: "pause_turn" }[end], stop_sequence: null }, usage: { output_tokens: 90, server_tool_use: { web_search_requests: queries.length - failed } } }],
      ["message_stop", {}],
    ],
    { "request-id": "req_claude" },
  );
}

function fromOpenAI({ queries = ["birch hall foods toledo"], findings = [], others = [], failed = 0, end = "full" }: Search): Response {
  const own = (url: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=openai`;
  const pages = [...new Map(findings.filter((f) => !f.invented).map((f) => [f.url, f])).values()];
  let text = "";
  const annotations = findings.map((f) => {
    text += `- ${f.before ?? ""}${f.said}${f.words ? ` "${f.words}"` : ""} `;
    const start_index = [...text].length;
    text += `([${host(f.url)}](${own(f.url)}))`;
    const end_index = [...text].length;
    text += "\n";
    return { type: "url_citation", start_index, end_index, url: own(f.url), title: f.title ?? "A page" };
  });
  const output = [
    { type: "reasoning", id: "rs_1", summary: [] },
    ...queries.map((q, i) => ({
      type: "web_search_call",
      id: `ws_${i}`,
      status: i < failed ? "failed" : "completed",
      action: { type: "search", queries: [q], sources: i < failed ? [] : [...pages.map((p) => p.url), ...others].map((url) => ({ type: "url", url })) },
      results: i < failed ? null : findings.filter((f) => !f.invented && f.words && f.how === "result").map((f) => ({ type: "text_result", url: f.url, title: f.title ?? "A page", snippet: `Home. ${f.words} Read more.` })),
    })),
    ...pages.filter((p) => (p.how ?? "opened") === "opened").map((p, i) => ({ type: "web_search_call", id: `op_${i}`, status: "completed", action: { type: "open_page", url: p.url } })),
    { type: "message", id: "msg_1", role: "assistant", status: "completed", content: end === "declined" ? [{ type: "refusal", refusal: "No." }] : [{ type: "output_text", text, annotations }] },
  ];
  const cut = end === "cut" || end === "paused";
  const response = { id: "resp_1", object: "response", model: AIS.openai.model, status: cut ? "incomplete" : "completed", error: null, incomplete_details: cut ? { reason: "max_output_tokens" } : null, output, usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 90, output_tokens_details: { reasoning_tokens: 10 }, total_tokens: 990 } };
  return sse(
    [
      ["response.created", { sequence_number: 0, response: { ...response, status: "in_progress", output: [] } }],
      ...output.map((item, i): [string, object] => ["response.output_item.done", { sequence_number: i + 1, output_index: i, item }]),
      [cut ? "response.incomplete" : "response.completed", { sequence_number: 99, response }],
    ],
    { "x-request-id": "req_openai" },
  );
}
/** The search as the service answers it. */
export const searched: Record<AIName, (s: Search) => Response> = { claude: fromClaude, openai: fromOpenAI };

/** The second request: the evidence, sorted into the format. */
export const sorted: Record<AIName, (data: unknown, end?: "full" | "cut" | "declined") => Response> = {
  claude: (data, end = "full") =>
    sse([
      ["message_start", { message: { id: "msg_2", type: "message", role: "assistant", model: AIS.claude.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 9, output_tokens: 0 } } }],
      ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { index: 0, delta: { type: "text_delta", text: typeof data === "string" ? data : JSON.stringify(data) } }],
      ["content_block_stop", { index: 0 }],
      ["message_delta", { delta: { stop_reason: { full: "end_turn", cut: "max_tokens", declined: "refusal" }[end], stop_sequence: null }, usage: { output_tokens: 5 } }],
      ["message_stop", {}],
    ]),
  openai: (data, end = "full") => {
    const content = end === "declined" ? [{ type: "refusal", refusal: "No." }] : [{ type: "output_text", text: typeof data === "string" ? data : JSON.stringify(data), annotations: [] }];
    const response = { id: "resp_2", object: "response", model: AIS.openai.model, status: end === "cut" ? "incomplete" : "completed", error: null, incomplete_details: end === "cut" ? { reason: "max_output_tokens" } : null, output: [{ type: "message", id: "msg_2", role: "assistant", status: "completed", content }], usage: { input_tokens: 9, output_tokens: 5, total_tokens: 14 } };
    return sse([["response.created", { sequence_number: 0, response: { ...response, status: "in_progress", output: [] } }], [end === "cut" ? "response.incomplete" : "response.completed", { sequence_number: 1, response }]]);
  },
};
/** A refused request, the way each service words it. */
export const refused = (ai: AIName, status: number, type: string, message: string) =>
  new Response(JSON.stringify(ai === "claude" ? { type: "error", error: { type, message } } : { error: { message, type, code: type, param: null } }), { status, headers: { "content-type": "application/json", [ai === "claude" ? "request-id" : "x-request-id"]: "req_no" } });

export interface Sent {
  url: string;
  key: string;
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal | null;
}
export let sent: Sent[] = [];
/** The next requests get these answers, one after the other. A search or its evidence can be given as plain data. */
export function answers(ai: AIName, ...list: (Search | { sort: unknown } | (() => Response | Promise<Response>))[]) {
  sent = [];
  const mine = sent;
  vi.stubGlobal("fetch", async (u: RequestInfo | URL, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers));
    mine.push({ url: String(u instanceof Request ? u.url : u), key: headers["x-api-key"] ?? headers.authorization ?? "", headers, body: String(init?.body), signal: init?.signal });
    const next = list[mine.length - 1];
    if (!next) throw new Error(`Request ${mine.length} was not expected.`);
    if (typeof next === "function") return next();
    return "sort" in next ? sorted[ai](next.sort) : searched[ai](next);
  });
}
