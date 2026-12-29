import { AIS, madeBy, type AIName, type AIService } from "./who";

/**
 * Who answered, and what went wrong when nobody did. Shared by the app and the server; it does
 * not load an AI's SDK, so the app stays light until one is actually used.
 */

/** Which engine actually produced something. "local" never contacts an AI. */
export type Provider = "direct" | "server" | "local";

/** Response header carrying the details below from the company server to the app. */
export const AI_META_HEADER = "x-studio-ai";

/** Proof of one real reply. Contains no proposal content and no credential. */
export interface AIMeta {
  provider: Exclude<Provider, "local">;
  /** The model that answered (a fallback model is named as itself). */
  model: string;
  requestId: string | null;
  at: string;
  ms: number;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  /** Which governing standard was sent with the request. */
  memory: "master" | "generic";
}

export type FaultKind = "auth" | "billing" | "model" | "rate" | "overloaded" | "network" | "timeout" | "truncated" | "invalid" | "refused" | "offline" | "consent" | "key" | "request" | "cancelled" | "other";

export interface Fault {
  kind: FaultKind;
  /** What happened, in plain words. */
  message: string;
  /** What to do about it. */
  action: string;
  requestId: string | null;
}

type Named = Pick<AIService, "name" | "company" | "console">;
/** Used where nobody said which AI was asked, so a text never names the wrong one. */
const SOME_AI: Named = { name: "The AI", company: "AI", console: "account’s own website" };

const FIX: Record<FaultKind, (ai: Named) => { message: string; action: string }> = {
  auth: (ai) => ({ message: `${ai.name} doesn’t accept the API key any more.`, action: "It was probably deleted, turned off or replaced. A new key puts this right in a minute." }),
  billing: (ai) => ({ message: `The ${ai.company} account is out of credit.`, action: `Add credit in the ${ai.console} under Billing, then retry.` }),
  model: (ai) => ({ message: "This API key can't use the model the app needs.", action: `Give the key access to the model in the ${ai.console}, or use another key.` }),
  rate: () => ({ message: "The account reached its rate limit.", action: "Wait a minute, then retry." }),
  overloaded: (ai) => ({ message: `${ai.name} is overloaded right now.`, action: "Wait a minute, then retry." }),
  network: (ai) => ({ message: `The connection to ${ai.name} dropped.`, action: "Keep the app open with the screen on while it writes (iPhone pauses connections in the background), then retry." }),
  timeout: (ai) => ({ message: `${ai.name} took too long to answer.`, action: "Retry. If it happens again, ask for a shorter document or split the request." }),
  truncated: (ai) => ({ message: `The answer from ${ai.name} was cut off before it finished.`, action: "Ask for a shorter document, or make one change at a time." }),
  invalid: (ai) => ({ message: `The answer from ${ai.name} couldn't be read as a proposal.`, action: "Retry. Nothing from that answer was used." }),
  refused: (ai) => ({ message: `${ai.name} declined this request.`, action: "Reword the request and retry." }),
  offline: () => ({ message: "This device is offline.", action: "Reconnect, then retry. Everything else in the app keeps working." }),
  consent: (ai) => ({ message: `Sending proposal content to ${ai.name} is turned off.`, action: `Turn it on in Settings, under ${ai.name}.` }),
  key: (ai) => ({ message: `${ai.name} isn't connected.`, action: `Paste your ${ai.name} key once, and it stays on this device.` }),
  request: () => ({ message: "The request couldn't be sent in this form.", action: "Remove large attachments or shorten the message, then retry." }),
  cancelled: () => ({ message: "Stopped before it was finished.", action: "Nothing was changed. Retry when you're ready." }),
  other: () => ({ message: "Something went wrong.", action: "Retry. If it keeps happening, open Settings and run the connection check." }),
};

export function fault(kind: FaultKind, detail = "", requestId: string | null = null, ai?: AIName): Fault {
  const { message, action } = FIX[kind](ai ? AIS[ai] : SOME_AI);
  return { kind, message: detail ? `${message} ${detail}` : message, action, requestId };
}

/** The provider line shown on a reply, e.g. "Claude · claude-opus-5-5 · this device". */
export function providerLabel(m: { provider: Provider; model?: string } | null | undefined): string {
  if (!m || m.provider === "local") return "Offline engine";
  return `${madeBy(m.model).name} · ${m.model ?? "model not reported"} · ${m.provider === "server" ? "company server" : "from this device"}`;
}

/** What went wrong, from anything that was thrown. */
export const asFault = (e: unknown): Fault => (e as { fault?: Fault }).fault ?? { ...fault("other"), message: e instanceof Error && e.message ? e.message : fault("other").message };
