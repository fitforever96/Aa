import { onDesktop } from "../desktop/scope";
import type { Settings } from "../types";

/** The AI services the app can write with. One is in use at a time, and only the rep changes which. */
export type AIName = "claude" | "openai";

export interface AIService {
  id: AIName;
  /** What the rep calls it. */
  name: string;
  /** Who receives what is sent. */
  company: string;
  /** The same with a word of explanation, for the sentence that asks for permission. */
  recipient: string;
  model: string;
  /** Where credit, limits and access to models are managed. */
  console: string;
  /** Where a key is made, and what the button there is called. */
  keysUrl: string;
  keysSite: string;
  keysButton: string;
  /** How its keys begin. */
  keyStart: string;
  isKey: RegExp;
}

export const AIS: Record<AIName, AIService> = {
  claude: {
    id: "claude",
    name: "Claude",
    company: "Anthropic",
    recipient: "Anthropic, the company behind Claude",
    model: "claude-opus-5-5",
    console: "Claude Console",
    keysUrl: "https://platform.claude.com/settings/keys",
    keysSite: "platform.claude.com",
    keysButton: "Create Key",
    keyStart: "sk-ant-",
    isKey: /^sk-ant-/,
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    company: "OpenAI",
    recipient: "OpenAI, the company behind ChatGPT",
    model: "gpt-6.3-astra",
    console: "OpenAI dashboard",
    keysUrl: "https://platform.openai.com/api-keys",
    keysSite: "platform.openai.com",
    keysButton: "Create new secret key",
    keyStart: "sk-",
    isKey: /^sk-(?!ant-)/,
  },
};
export const AI_LIST = Object.values(AIS);

/** The one the rep picked. */
export const picked = (s: Settings | undefined): AIService => AIS[s?.ai.use ?? "claude"] ?? AIS.claude;

/** Each service has its own key and its own permission to be sent anything. */
export const keyFor = (s: Settings | undefined, ai: AIName): string => (ai === "openai" ? s?.ai.openai?.key : s?.ai.apiKey) ?? "";
export const maySend = (s: Settings | undefined, ai: AIName): boolean => !!(ai === "openai" ? s?.ai.openai?.consent : s?.ai.consent);

/**
 * Counts every change to an AI's key or permission, so a result of the live check can say which
 * connection it was made with. It is a plain number and says nothing about the key.
 */
export const connectionOf = (s: Settings | undefined, ai: AIName): number => s?.ai.connections?.[ai] ?? 1;

export function setAccess(s: Settings, ai: AIName, to: { key?: string; consent?: boolean }) {
  if (onDesktop() && ((to.key !== undefined && to.key !== keyFor(s, ai)) || (to.consent !== undefined && to.consent !== maySend(s, ai)))) s.ai.connections = { ...s.ai.connections, [ai]: connectionOf(s, ai) + 1 };
  if (ai === "openai") s.ai.openai = { key: to.key ?? keyFor(s, ai), consent: to.consent ?? maySend(s, ai) };
  else {
    if (to.key !== undefined) s.ai.apiKey = to.key;
    if (to.consent !== undefined) s.ai.consent = to.consent;
  }
}

/** Whose model an answer came from. */
export const madeBy = (model: string | undefined): AIService => (!model || /^claude/i.test(model) ? AIS.claude : AIS.openai);
