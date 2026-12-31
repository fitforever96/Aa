import { asFault, fault, type Fault, type FaultKind } from "../ai/meta";
import { AIS, picked, type AIName, type AIService } from "../ai/who";
import { aiCall, AIError } from "../client";
import type { Settings } from "../types";
import { CATEGORIES, LIMITS, TOPICS, publicText, type Category, type FoundDocument, type Opportunity, type SiteBrief, type Topic } from "./evidence";
import { FieldProblem } from "./problem";

/**
 * The three paid researches of Field Intelligence, asked with the AI the rep picked and its own key.
 * One tap is one request: the same question asked again while it runs joins it, cancel stops it, and
 * nothing is repeated by itself, because every run costs something on the rep's account.
 */
export interface ResearchCtx {
  settings: Settings | undefined;
  signal?: AbortSignal;
  /** What is searched or read right now, in words for the screen. */
  onStep?: (text: string) => void;
  /** Finds an address in the public register of the Census. Without it a result has no position on the map. */
  locate?: (address: string, signal: AbortSignal) => Promise<{ lat: number; lon: number } | null>;
}

/**
 * The line next to each paid action, for both AIs. Worked out from LIMITS and the prices of 2026-12-31 for a
 * million tokens: Claude 4 dollars in and 20 out, OpenAI 8 and 40, and one cent for a search with both. The pages of
 * one search are taken as 10,000 tokens with Claude and 5,000 to 9,000 with OpenAI. What was read before is read again
 * at every further step, at a twentieth of the price. A run that needs half of its searches costs the lower
 * amount (with Claude: scan 41 cents, brief 32, documents 16), one that uses them all the higher one (with OpenAI: 112,
 * 87, 52). The live test in scripts/live/field.mjs reports what a run really cost.
 */
export const COST = {
  scan: "Usually 40 cents to a dollar on your own account.",
  brief: "Usually 30 to 90 cents on your own account.",
  documents: "Usually 15 to 50 cents on your own account.",
} as const;

export const radarScan = (input: { territory: string; categories: string[]; days: number; geocode?: boolean }, ctx: ResearchCtx) => {
  const territory = publicText(input.territory, 160);
  const categories = CATEGORIES.filter((c) => Array.isArray(input.categories) && input.categories.includes(c));
  need(territory.length >= 2, "Enter a city and state, a county or a state, and nothing else.");
  need(categories.length, "Choose at least one kind of signal.");
  need(Number.isInteger(input.days) && input.days >= 1 && input.days <= 365, "Choose a time from 1 to 365 days.");
  return ask<{ opportunities: Opportunity[]; warnings: string[] }>("scan", { territory, categories, days: input.days }, ctx, input.geocode ? (r) => r.opportunities : undefined);
};

export const siteBrief = (input: { address: string; geocode?: boolean }, ctx: ResearchCtx) => {
  const address = publicText(input.address, 240);
  // The rules for a match start with the street number, so a name in front of it would weaken them.
  need(address.length >= 5 && /^(?:\d+\S*|one|two|three|four|five|six|seven|eight|nine|ten)\s+\S/i.test(address), "Enter a commercial street address with city and state. Start with the street number, and add nothing else.");
  return ask<{ site: SiteBrief; warnings: string[] }>("brief", { address }, ctx, input.geocode ? (r) => [r.site] : undefined);
};

export const findDocuments = (input: { topic: string; where?: string; query?: string }, ctx: ResearchCtx) => {
  const topic = TOPICS.find((t) => t === input.topic);
  const [where, query] = [publicText(input.where, 95), publicText(input.query ?? "", 150)];
  need(topic, "Choose what to look for.");
  need(where.length >= 2, "Enter a city and state or an address.");
  need(!input.query?.trim() || query, "Use only a public name, an address or a kind of business.");
  need(query.length >= 2 || topic === "tender" || topic === "awards", "Add the name of a business, its address or a kind of business.");
  return ask<{ documents: FoundDocument[]; warnings: string[]; checkedAt: string }>("documents", { topic, where, query }, ctx);
};

function need(ok: unknown, why: string): asserts ok {
  if (!ok) throw new FieldProblem(why);
}

// ───────────────────────── One request ─────────────────────────

type Task = keyof typeof LIMITS;
type Query = { territory: string; categories: Category[]; days: number } | { address: string } | { topic: Topic; where: string; query: string };
type Place = { address: string; lat?: number; lon?: number };
type Result = { warnings: string[] };

function ask<T extends Result>(task: Task, query: Query, ctx: ResearchCtx, places?: (r: T) => Place[]): Promise<T> {
  const { settings } = ctx;
  const ai = picked(settings).id;
  need(settings?.ai.researchEnabled !== false, `${AIS[ai].name} may not look things up on the web. Turn web lookups on in Settings first.`);
  const locate = places && ctx.locate;
  return shared<T>(JSON.stringify([ai, task, query, !!places]), ctx, async (stop, say) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      stop.abort();
    }, LIMITS[task].ms);
    try {
      stop.signal.throwIfAborted();
      say(`Asking ${AIS[ai].name}`);
      const { data } = await aiCall<T>("/api/ai/field", { task, ...query }, settings, stop.signal, (words) => words && say(words));
      clearTimeout(timer);
      if (locate) await pin(places(data), locate, stop.signal, data.warnings, say);
      return data;
    } catch (e) {
      throw new AIError(aboutResearch(late ? fault("timeout", "", null, ai) : asFault(e), ai, task));
    } finally {
      clearTimeout(timer);
    }
  });
}

/** Nobody waits longer than this for pins. The research is done by then, and what has no position is still in the list. */
const PINS_MS = 25_000;
/** Looks up the first twelve addresses. The research is paid for by then, so a failed lookup never costs the result. */
async function pin(all: Place[], locate: NonNullable<ResearchCtx["locate"]>, signal: AbortSignal, warnings: string[], say: (words: string) => void) {
  const open = all.filter((p) => p.address);
  const some = open.slice(0, 12);
  if (!some.length) return;
  say(`Finding ${some.length === 1 ? "the address" : `${some.length} addresses`} on the map`);
  const end = Date.now() + PINS_MS;
  let found = 0;
  for (let i = 0; i < some.length && !signal.aborted && Date.now() < end; i += 3)
    await Promise.all(
      some.slice(i, i + 3).map(async (p) => {
        const at = await locate(p.address, signal).catch(() => null);
        if (!at || !Number.isFinite(at.lat) || !Number.isFinite(at.lon)) return;
        Object.assign(p, { lat: at.lat, lon: at.lon });
        found++;
      }),
    );
  if (found) warnings.push("Positions come from the Census address register and are approximate. Verify the place before you use it.");
  if (found < open.length) warnings.push("Some addresses have no single match in the Census register, so they have no pin.");
}

// ───────────────────────── One tap, one request ─────────────────────────

interface Running<T> {
  answer: Promise<T>;
  stop: AbortController;
  /** Everybody who waits for it. */
  ears: Set<(words: string) => void>;
  last: string;
}
const running = new Map<string, Running<unknown>>();

/** The same question while it runs is one request. It stops when nobody waits for it any more. */
function shared<T>(key: string, { signal, onStep }: ResearchCtx, work: (stop: AbortController, say: (words: string) => void) => Promise<T>): Promise<T> {
  let run = running.get(key) as Running<T> | undefined;
  if (!run) {
    const [stop, ears] = [new AbortController(), new Set<(words: string) => void>()];
    const fresh: Running<T> = { stop, ears, last: "", answer: undefined as never };
    running.set(key, fresh as Running<unknown>);
    fresh.answer = Promise.resolve().then(() => work(stop, (words) => ((fresh.last = words), ears.forEach((f) => f(words)))));
    const over = () => void (running.get(key) === fresh && running.delete(key));
    fresh.answer.then(over, over);
    run = fresh;
  }
  const mine = run;
  return new Promise<T>((done, failed) => {
    const ear = (words: string) => onStep?.(words);
    const leave = () => {
      mine.ears.delete(ear);
      if (!mine.ears.size) {
        // A new tap after this starts afresh instead of joining something that is being stopped.
        if (running.get(key) === mine) running.delete(key);
        mine.stop.abort();
      }
      failed(new AIError(aboutResearch(fault("cancelled"), "claude", "scan")));
    };
    mine.ears.add(ear);
    if (mine.last) ear(mine.last);
    if (signal?.aborted) return leave();
    signal?.addEventListener("abort", leave, { once: true });
    mine.answer.then(done, failed).finally(() => {
      mine.ears.delete(ear);
      signal?.removeEventListener("abort", leave);
    });
  });
}

// ───────────────────────── When it doesn't work ─────────────────────────

const PAID = "What was already searched may be on your account’s bill.";
const SMALLER: Record<Task, string> = {
  scan: "Choose fewer signals or a smaller area, then retry.",
  brief: "Retry. If it happens again, look up the business on its own website.",
  documents: "Use a shorter name or a smaller area, then retry.",
};
/** What helps with a search, where the app's own words speak of a document. */
function aboutResearch(f: Fault, name: AIName, task: Task): Fault {
  const ai: AIService = AIS[name];
  const say: Partial<Record<FaultKind, Partial<Pick<Fault, "message" | "action">>>> = {
    consent: { message: `${ai.name} isn’t allowed to be asked yet.`, action: `Allow it in Settings, under ${ai.name}. A search sends only the public words you type.` },
    timeout: { action: `${SMALLER[task]} ${PAID}` },
    truncated: { action: SMALLER[task] },
    network: { action: `Keep the app open while it searches, then retry. ${PAID}` },
    invalid: { message: `The answer from ${ai.name} couldn’t be read.`, action: "Retry. Nothing from that answer was used." },
    refused: { action: "Check that the search names only a public business, address or place, then retry." },
    request: { action: "Check the address or place, then retry." },
    cancelled: { message: "The search was stopped.", action: `Your earlier results are unchanged. ${PAID}` },
  };
  // The owner of an account can switch web search off. That comes back as a refused request.
  if (f.kind === "request" && /web.?search/i.test(f.message)) return { ...f, message: `Web search is turned off for this ${ai.name} account.`, action: `Turn it on in the ${ai.console}, then retry.` };
  const usual = fault(f.kind, "", null, name);
  // Words that were written for this very case stay.
  return f.action === usual.action || f.kind === "cancelled" ? { ...f, ...say[f.kind] } : f;
}
