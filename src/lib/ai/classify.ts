import { APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError, AuthenticationError, PermissionDeniedError, RateLimitError } from "@anthropic-ai/sdk";
import { AIHttpError, describeError } from "./engine";
import { fault, type Fault } from "./meta";

/** Safari reports a dropped fetch as "Load failed"; other browsers as "Failed to fetch" or a network error. */
const droppedFetch = (e: unknown) => e instanceof TypeError && /load failed|failed to fetch|network/i.test(e.message);

/** Sort any failure into something the rep can act on. The API's own words are kept; they never contain proposal content. */
export function classify(e: unknown): Fault {
  const requestId = (e as { requestID?: string | null; requestId?: string | null })?.requestID ?? (e as { requestId?: string | null })?.requestId ?? null;
  if (e && typeof e === "object" && "fault" in e && (e as { fault?: Fault }).fault) return (e as { fault: Fault }).fault;
  if (e instanceof AIHttpError) {
    if (e.kind) return fault(e.kind, e.kind === "other" ? e.message : e.detail, e.requestId ?? requestId);
    return { ...fault(e.status === 422 ? "refused" : e.status === 413 ? "request" : e.status === 429 ? "rate" : "other"), message: e.message, requestId: e.requestId ?? requestId };
  }
  if (e instanceof APIUserAbortError || (e instanceof DOMException && e.name === "AbortError")) return fault("cancelled");
  if (e instanceof APIConnectionTimeoutError) return fault("timeout");
  if (e instanceof APIConnectionError || droppedFetch(e)) return fault("network");
  if (e instanceof APIError) {
    const text = `${e.message}`;
    if (/credit balance|billing|payment/i.test(text)) return fault("billing", "", requestId);
    if (e instanceof AuthenticationError) return fault("auth", "", requestId);
    if (e instanceof PermissionDeniedError || e.status === 404) return fault("model", "", requestId);
    if (e instanceof RateLimitError) return fault("rate", "", requestId);
    if (e.status === 529 || /overloaded/i.test(text)) return fault("overloaded", "", requestId);
    if (e.status === 413) return fault("request", "", requestId);
    if (e.status === 408 || e.status === 504) return fault("timeout", "", requestId);
    return fault(e.status === 400 ? "request" : "other", describeError(e), requestId);
  }
  const f = fault("other");
  return e instanceof Error && e.message ? { ...f, message: e.message } : f;
}
