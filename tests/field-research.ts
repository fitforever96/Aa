import { vi } from "vitest";
import { AIS, setAccess, type AIName } from "@/lib/ai/who";
import type { Settings } from "@/lib/types";
import { searched, type Search } from "./field-answers";
import { settings } from "./helpers";

export { searched, type Finding, type Search } from "./field-answers";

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

const sse = (events: [string, object][]) => new Response(events.map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });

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
/**
 * The next requests get these answers, one after the other. A search or its evidence can be given as plain data.
 * A second look at one address is answered by `more`. Without one it finds nothing, and `looks` counts it.
 */
export let looks = 0;
export function answers(ai: AIName, ...list: (Search | { sort: unknown } | { more: Search | (() => Response | Promise<Response>) } | (() => Response | Promise<Response>))[]) {
  sent = [];
  looks = 0;
  const mine = sent;
  let at = 0;
  vi.stubGlobal("fetch", async (u: RequestInfo | URL, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers));
    const request = { url: String(u instanceof Request ? u.url : u), key: headers["x-api-key"] ?? headers.authorization ?? "", headers, body: String(init?.body), signal: init?.signal };
    const second = request.body.includes("FIND what is still missing");
    const isMore = (x: (typeof list)[number] | undefined) => !!x && typeof x !== "function" && "more" in x;
    // Nothing was missing, so nobody asked for it.
    if (!second && isMore(list[at])) at++;
    const next = list[at];
    if (second) looks++;
    if (second && !isMore(next)) return searched[ai]({ queries: ["nothing more"] });
    mine.push(request);
    at++;
    if (!next) throw new Error(`Request ${mine.length} was not expected.`);
    if (typeof next === "function") return next();
    if ("more" in next) return typeof next.more === "function" ? next.more() : searched[ai](next.more);
    return "sort" in next ? sorted[ai](next.sort) : searched[ai](next);
  });
}
