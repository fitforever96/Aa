// Answers that look like the AI's, made by this script. No AI is ever asked.
import { put, stored } from "./stage.mjs";

/** Made up, and put together here so that nothing mistakes it for a real one. */
const KEY = { claude: ["sk", "ant", "api03", "simulated"].join("-"), openai: ["sk", "proj", "simulated"].join("-") };
export const HOST = { claude: "api.anthropic.com", openai: "api.openai.com" };

/** Connects an AI in the settings the way the app stores it. */
export async function connect(page, { use = "claude", key = true, consent = true } = {}) {
  const [s] = await stored(page, "settings");
  s.ai = { ...s.ai, use, ...(use === "openai" ? { openai: { key: key ? KEY.openai : "", consent } } : { apiKey: key ? KEY.claude : "", consent }) };
  await put(page, "settings", [s]);
}

/**
 * Plays the AI at the end of the line. `say` gets the words that were sent, and gives an object (sent as JSON), a text
 * as it is, { status, type } for a refusal, or a promise of one of these for a slow answer.
 */
export function pretend(say) {
  let n = 0;
  return async (route, q) => {
    const openai = q.url().includes(HOST.openai), id = `simulated_${++n}`;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*", "request-id": `req_${id}`, "x-request-id": `req_${id}` };
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (q.method() !== "POST") return route.fulfill({ status: 200, headers, json: { id: "simulated", type: "model", object: "model", display_name: "Simulated", created_at: "2026-01-01T00:00:00Z" } });
    const a = await say(asked(q.postData()));
    if (a?.status) return route.fulfill({ status: a.status, headers, json: { type: "error", error: { type: a.type, message: a.type } } }).catch(() => {});
    const text = typeof a === "string" ? a : JSON.stringify(a), ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const made = { id: `msg_${id}`, type: "message", role: "assistant", model: "simulated", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1 } };
    const response = { id: `resp_${id}`, object: "response", model: "simulated", status: "completed", error: null, incomplete_details: null, output: [{ type: "message", id: "m1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }], usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1200 } };
    const body = openai
      ? ev("response.created", { response: { ...response, status: "in_progress", output: [] } }) + ev("response.content_part.added", { part: { type: "output_text", text: "", annotations: [] } }) + ev("response.output_text.delta", { delta: text }) + ev("response.completed", { response })
      : ev("message_start", { message: made }) + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }) + ev("content_block_stop", { index: 0 }) + ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 300 } }) + ev("message_stop", {});
    // A page that called the request off isn't there to take the answer any more.
    await route.fulfill({ status: 200, headers: { ...headers, "content-type": "text/event-stream" }, body }).catch(() => {});
  };
}

/** What a request says: the words of the rep's turn, its pictures, and all of it as one text. */
export function asked(raw) {
  const b = JSON.parse(raw || "{}"), last = b.messages?.at(-1)?.content ?? (typeof b.input === "string" ? b.input : b.input?.at(-1)?.content) ?? "";
  const parts = typeof last === "string" ? [{ type: "text", text: last }] : last;
  return { raw, words: parts.filter((p) => /text$/.test(p.type)).map((p) => p.text).join("\n"), images: parts.flatMap((p) => p.source?.data ?? /base64,(.*)$/.exec(p.image_url ?? "")?.[1] ?? []) };
}
