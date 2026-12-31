import { AIS, type AIName } from "../src/lib/ai/who";

/**
 * What the two services send back when Field Intelligence searches the web: one description of pages and
 * findings, delivered in the exact stream format of each. Used by the unit tests and by the stand-in AI of
 * the test runs in scripts/live.
 */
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
  /** Only OpenAI: the page's words stand behind the citation instead of before it. */
  after?: boolean;
  /** Only OpenAI: the page's words come with the search result, also when the answer doesn't quote them, the AI opened the page, or neither. */
  how?: "result" | "unquoted" | "opened" | "neither";
  /** Only OpenAI: everything the service sends of this page, in its own form. The answer quotes only `words`. */
  page?: string;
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
  /** What the answer ends with, without a citation. */
  last?: string;
  end?: "full" | "cut" | "declined" | "paused";
}

const sse = (events: [string, object][], headers: Record<string, string> = {}) =>
  new Response(events.map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream", ...headers } });
const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

function fromClaude({ queries = ["birch hall foods toledo"], findings = [], others = [], failed = 0, last, end = "full" }: Search): Response {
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
      ...(last ? block({ type: "text", text: "" }, { type: "text_delta", text: last }) : []),
      ["message_delta", { delta: { stop_reason: { full: "end_turn", cut: "max_tokens", declined: "refusal", paused: "pause_turn" }[end], stop_sequence: null }, usage: { output_tokens: 90, server_tool_use: { web_search_requests: queries.length - failed } } }],
      ["message_stop", {}],
    ],
    { "request-id": "req_claude" },
  );
}

function fromOpenAI({ queries = ["birch hall foods toledo"], findings = [], others = [], failed = 0, last, end = "full" }: Search): Response {
  const own = (url: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=openai`;
  const pages = [...new Map(findings.filter((f) => !f.invented).map((f) => [f.url, f])).values()];
  let text = "";
  const annotations = findings.map((f) => {
    text += `- ${f.before ?? ""}${f.said}${f.words && !f.after && f.how !== "unquoted" ? ` "${f.words}"` : ""} `;
    const start_index = [...text].length;
    text += `([${host(f.url)}](${own(f.url)}))`;
    const end_index = [...text].length;
    text += f.words && f.after ? `: “${f.words}”\n` : "\n";
    return { type: "url_citation", start_index, end_index, url: own(f.url), title: f.title ?? "A page" };
  });
  if (last) text += last;
  const output = [
    { type: "reasoning", id: "rs_1", summary: [] },
    ...queries.map((q, i) => ({
      type: "web_search_call",
      id: `ws_${i}`,
      status: i < failed ? "failed" : "completed",
      action: { type: "search", queries: [q], sources: i < failed ? [] : [...pages.map((p) => p.url), ...others].map((url) => ({ type: "url", url })) },
      results: i < failed ? null : findings.filter((f) => !f.invented && (f.page || (f.words && (f.how === "result" || f.how === "unquoted")))).map((f) => ({ type: "text_result", url: f.url, title: f.title ?? "A page", snippet: f.page ? `\ue200cite\ue202turn1search0\ue201 [wordlim: 200] Published: 8 months ago; Crawled: today; is_stale_for_shopping=false; ${f.page}` : `Home. ${f.words} Read more.` })),
    })),
    // As the real one does now and then: a search that doesn't say what it was.
    { type: "web_search_call", id: "ws_bare", status: "completed" },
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
