// The only way out of Residential: one request to Claude, with the key of Residential. There is no other
// destination, no second provider and no prepared answer. A failure is said, never covered up.

const API = "https://api.anthropic.com/v1/";
/** An answer arrives bit by bit, with a sign of life every few seconds. After this long without one, the line is dead. */
const SILENT_MS = 60_000;
const LONGEST_MS = 240_000;
/** Claude thinks before it writes, and that counts here too. A complete proposal needs well under a tenth of this. */
const MAX_TOKENS = 16_000;

export type StopKind = "key" | "credit" | "model" | "busy" | "network" | "stopped" | "incomplete" | "input";
export class Stop extends Error {
  kind: StopKind;
  constructor(kind: StopKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export type Question = { key: string; model: string; system: string; messages: { role: "user" | "assistant"; content: string }[] };
export type Said = { text: string; model: string; usage: { input: number; output: number } };

const headers = (key: string) => ({
  "Content-Type": "application/json",
  "x-api-key": key,
  "anthropic-version": "2023-06-01",
  "anthropic-dangerous-direct-browser-access": "true",
});
const closed = { credentials: "omit", mode: "cors", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store" } as const;

function refused(status: number, why: string, model: string): Stop {
  if (/credit balance|billing/i.test(why)) return new Stop("credit", "Your Anthropic account is out of credit. Add credit at platform.claude.com under Billing, then send it again.");
  if (status === 401 || status === 403) return new Stop("key", "Claude rejected the key or account permissions. Paste a working key in Residential settings.");
  if (status === 404) return new Stop("model", `This key can't use the model ${model}. Choose another one in Residential settings.`);
  if (status === 429) return new Stop("busy", "Claude's rate limit is reached. Wait a minute, then send it again.");
  if (status >= 500) return new Stop("busy", "Claude is overloaded right now. Wait a minute, then send it again.");
  return new Stop("model", "Claude did not accept the model or request. Confirm the model ID and account access.");
}
const reason = async (res: Response) => {
  try {
    return String((JSON.parse(await res.text()) as { error?: { message?: string } }).error?.message ?? "");
  } catch {
    return "";
  }
};

type Block = { type: string; text?: string };
type Message = { model?: string; stop_reason?: string | null; content?: Block[]; usage?: { input_tokens?: number; output_tokens?: number } };

/** Puts the events of an answer back together. `onText` hears how many characters are written so far. */
async function read(body: ReadableStream<Uint8Array>, onText: (chars: number) => void): Promise<Message> {
  const reader = body.getReader(), decoder = new TextDecoder();
  const message: Message = { content: [] };
  let waiting = "", chars = 0, done = false;
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silence = new Promise<never>((_, drop) => (timer = setTimeout(() => drop(new TypeError("silent")), SILENT_MS)));
    const part = await Promise.race([reader.read(), silence]).finally(() => clearTimeout(timer));
    waiting += part.value ? decoder.decode(part.value, { stream: true }) : "";
    const events = waiting.split(/\r?\n\r?\n/);
    waiting = part.done ? "" : events.pop()!;
    for (const event of events) {
      const data = event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("\n");
      if (!data.trim()) continue;
      const e = JSON.parse(data);
      if (e.type === "message_start") Object.assign(message, e.message, { content: [] });
      else if (e.type === "content_block_start") message.content![e.index] = { ...e.content_block };
      else if (e.type === "content_block_delta" && e.delta?.type === "text_delta") {
        message.content![e.index].text = (message.content![e.index].text ?? "") + e.delta.text;
        onText((chars += e.delta.text.length));
      } else if (e.type === "message_delta") {
        message.stop_reason = e.delta?.stop_reason;
        message.usage = { ...message.usage, ...e.usage };
      } else if (e.type === "message_stop") done = true;
      else if (e.type === "error") throw refused(e.error?.type === "rate_limit_error" ? 429 : 529, "", "");
    }
    if (part.done) break;
  }
  if (!done) throw new TypeError("broke off");
  return message;
}

/** Sends the conversation and waits for the complete answer. Nothing is retried by itself. */
export async function askClaude(q: Question, stop: AbortController, onText: (chars: number) => void = () => {}): Promise<Said> {
  const timer = setTimeout(() => stop.abort(), LONGEST_MS);
  let message: Message | null;
  try {
    const res = await fetch(`${API}messages`, {
      method: "POST",
      ...closed,
      // If a safety filter declines a harmless request by mistake, Anthropic lets another Claude model answer it.
      headers: { ...headers(q.key), "anthropic-beta": "server-side-fallback-2026-07-01" },
      body: JSON.stringify({ model: q.model, max_tokens: MAX_TOKENS, output_config: { effort: "medium" }, fallbacks: "default", stream: true, system: q.system, messages: q.messages }),
      signal: stop.signal,
    });
    if (!res.ok) throw refused(res.status, await reason(res), q.model);
    message = res.body && res.headers.get("content-type")?.includes("event-stream") ? await read(res.body, onText) : await res.json().catch(() => null);
  } catch (e) {
    if (e instanceof Stop) throw e;
    if (stop.signal.aborted) throw new Stop("stopped", "Request stopped. Your previous draft is unchanged.");
    throw new Stop("network", "Claude could not be reached. Check your connection, then send it again. Nothing was changed.");
  } finally {
    clearTimeout(timer);
  }
  if (message?.stop_reason === "refusal") throw new Stop("incomplete", "Claude did not finish: it declined this request. Reword it and send it again.");
  if (message?.stop_reason !== "end_turn" || !Array.isArray(message.content)) throw new Stop("incomplete", "Claude did not finish a complete response. The prior job is unchanged.");
  const blocks = message.content.filter(Boolean);
  const texts = blocks.slice(blocks.findLastIndex((b) => b.type === "fallback") + 1).filter((b) => b.type === "text");
  if (texts.length !== 1 || typeof texts[0].text !== "string" || !texts[0].text.trim()) throw new Stop("incomplete", "Expected one complete text response. The previous job is unchanged.");
  return { text: texts[0].text, model: String(message.model || q.model), usage: { input: message.usage?.input_tokens ?? 0, output: message.usage?.output_tokens ?? 0 } };
}

/** Is the key accepted, and may it use the model? Free: nothing is written, and no document or job is sent. */
export async function checkKey(key: string, model: string): Promise<void> {
  let res: Response;
  try {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20_000);
    res = await fetch(`${API}models/${encodeURIComponent(model)}`, { ...closed, headers: headers(key), signal: stop.signal }).finally(() => clearTimeout(timer));
  } catch {
    throw new Stop("network", "Claude could not be reached. Check your connection and try again.");
  }
  if (!res.ok) throw refused(res.status, await reason(res), model);
}
