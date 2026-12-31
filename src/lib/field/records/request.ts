import { FieldProblem } from "../problem";
import type { ReadOptions } from "./types";

/**
 * The one way out to a public source: only to the hosts a reader names, without credentials, never on to another
 * address, with a limit on time and size, and it can be cancelled. The readers turn every failure into the same
 * general sentence, so the reason is kept here and told to the rep.
 */
export type Trouble = "offline" | "slow" | "busy" | "large" | "down";

export interface Network {
  fetch: typeof fetch;
  /** Why the last request failed. Nothing when they all answered. */
  readonly trouble: Trouble | undefined;
}

interface Limits {
  /** Milliseconds for one answer. */
  time?: number;
  /** Bytes of one answer. */
  size?: number;
}

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Reads an answer up to a limit. A source that suddenly sends hundreds of megabytes must not fill the phone's memory. */
async function limited(res: Response, size: number): Promise<string> {
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    read += value.byteLength;
    if (read > size) {
      await reader.cancel().catch(() => null);
      throw new RangeError("too large");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function network(hosts: string[], { fetchImpl = globalThis.fetch, signal }: ReadOptions = {}, { time = 25_000, size = 12_000_000 }: Limits = {}): Network {
  let trouble: Trouble | undefined;
  const read = async (url: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const to = new URL(String(url));
    if (to.protocol !== "https:" || !hosts.includes(to.hostname) || to.username || to.password) throw new Error("Not a public source of this reader");
    // Only what the question needs. A program's own name in the header would make a browser ask for permission first.
    const headers = Object.fromEntries([...new Headers(init.headers)].filter(([name]) => name === "accept" || name === "content-type"));
    const clock = new AbortController();
    const slow = setTimeout(() => clock.abort(new DOMException("Too slow", "TimeoutError")), time);
    const stops = [signal, init.signal, clock.signal].filter((s): s is AbortSignal => !!s);
    const stop = new AbortController();
    const halt = () => stop.abort(stops.find((s) => s.aborted)?.reason);
    for (const s of stops) s.addEventListener("abort", halt, { once: true });
    try {
      if (stops.some((s) => s.aborted)) halt();
      stop.signal.throwIfAborted();
      const res = await fetchImpl(to.href, { method: init.method ?? "GET", body: init.body, headers, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", mode: "cors", signal: stop.signal });
      const text = await limited(res, size);
      stop.signal.throwIfAborted();
      if (!res.ok) trouble = res.status === 429 ? "busy" : "down";
      return { ok: res.ok, status: res.status, headers: res.headers, text: async () => text, json: async () => JSON.parse(text) } as Response;
    } catch (e) {
      const why = stop.signal.aborted ? (stop.signal.reason as { name?: string } | undefined)?.name : undefined;
      if (why === "TimeoutError") trouble = "slow";
      else if (!stop.signal.aborted) trouble = e instanceof RangeError ? "large" : offline() ? "offline" : "down";
      throw e;
    } finally {
      clearTimeout(slow);
      for (const s of stops) s.removeEventListener("abort", halt);
    }
  };
  return { fetch: read as typeof fetch, get trouble() { return trouble; } };
}

const sentence: Record<Trouble, (source: string) => string> = {
  offline: () => "This device is offline. Connect to the internet and search again.",
  slow: (source) => `${source} took too long to answer. Try again in a moment.`,
  busy: (source) => `${source} takes no more searches right now. Wait a minute and try again.`,
  large: (source) => `${source} sent more than one search can take. Narrow the search and try again.`,
  down: (source) => `${source} isn't answering right now. Nothing was found or ruled out. Try again later.`,
};

/** Runs a reader. A wrong question and a source that fails become sentences for the rep. Cancelling stays a cancel. */
export async function told<T>(source: string, net: Network, signal: AbortSignal | undefined, run: () => Promise<T>): Promise<T> {
  try {
    const answer = await run();
    signal?.throwIfAborted();
    return answer;
  } catch (e) {
    signal?.throwIfAborted();
    if (e instanceof FieldProblem) throw e;
    if ((e as { status?: number }).status === 400) throw new FieldProblem((e as Error).message);
    throw new FieldProblem(sentence[net.trouble ?? "down"](source));
  }
}
