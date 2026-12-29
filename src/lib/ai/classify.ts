import * as Anthropic from "@anthropic-ai/sdk";
import { AIHttpError, describeError } from "./engine";
import { fault, type Fault, type FaultKind } from "./meta";
import type { AIName } from "./who";

/** Safari reports a dropped fetch as "Load failed"; other browsers as "Failed to fetch" or a network error. In the middle of an answer Claude's package wraps it. */
const droppedFetch = (e: unknown): boolean => (e instanceof TypeError && /load failed|failed to fetch|network/i.test(e.message)) || (e instanceof Error && !!e.cause && droppedFetch(e.cause));

/** The errors both packages have, under the same names. */
type Kinds = Record<"APIError" | "APIConnectionError" | "APIConnectionTimeoutError" | "APIUserAbortError", abstract new (...args: never[]) => Error>;

/** Sort any failure into something the rep can act on. The API's own words are kept; they never contain proposal content. */
export function classify(e: unknown, ai: AIName = "claude", sdk: Kinds = Anthropic): Fault {
  const x = (e ?? {}) as { status?: number; code?: string | null; type?: string | null; message?: string; requestID?: string | null; requestId?: string | null; fault?: Fault };
  const requestId = x.requestID ?? x.requestId ?? null;
  const say = (kind: FaultKind, detail = "", id = requestId) => fault(kind, detail, id, ai);
  if (x.fault) return x.fault;
  if (e instanceof AIHttpError) {
    if (e.kind) return say(e.kind, e.kind === "other" ? e.message : e.detail);
    return { ...say(e.status === 422 ? "refused" : e.status === 413 ? "request" : e.status === 429 ? "rate" : "other"), message: e.message };
  }
  if (e instanceof sdk.APIUserAbortError || (e instanceof DOMException && e.name === "AbortError")) return say("cancelled", "", null);
  if (e instanceof sdk.APIConnectionTimeoutError) return say("timeout", "", null);
  if (e instanceof sdk.APIConnectionError || droppedFetch(e)) return say("network", "", null);
  if (e instanceof sdk.APIError) {
    const text = [x.message, x.code, x.type].filter(Boolean).join(" ");
    if (/usage limit/i.test(text)) return say("billing", describeError(e));
    if (/credit balance|billing|payment|insufficient_quota|exceeded your current quota/i.test(text)) return say("billing");
    if (/country, region|unsupported_country/i.test(text)) return say("other", describeError(e));
    // OpenAI opens some models only to accounts that have proved who they are. Its own words say where to do that.
    if (/must be verified/i.test(text)) return say("model", describeError(e));
    if (x.status === 404 || x.status === 403 || /model_not_found|missing scopes|insufficient permissions/i.test(text)) return say("model");
    if (x.status === 401 || x.code === "invalid_api_key") return say("auth");
    if (x.status === 429 || /rate_limit/i.test(text)) return say("rate");
    if (x.status === 529 || x.status === 503 || /overloaded/i.test(text)) return say("overloaded");
    if (x.status === 413) return say("request");
    if (x.status === 408 || x.status === 504) return say("timeout");
    return say(x.status === 400 ? "request" : "other", describeError(e));
  }
  return x.message && e instanceof Error ? { ...say("other"), message: x.message } : say("other");
}
