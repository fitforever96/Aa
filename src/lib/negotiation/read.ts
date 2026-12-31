import type { AIMeta } from "../ai/meta";
import type { NegotiationReadT } from "../ai/tasks/negotiate";
import type { RepliesT } from "../ai/tasks/reply";
import { SAME_PRICE } from "../composer/facts";
import type { DeviceKey } from "../quote/devices";
import { readFacts, splitEvidence } from "../quote/read";
import type { Proposal, Settings } from "../types";
import { movesFrom, type Reading } from "./moves";
import type { Comparison, Path, PathId } from "./options";
import { customerTerms, fillPrice, optionTerms, replyIssues } from "./reply";
import { onDesktop } from "../desktop/scope";

export type Asker = "customer" | "rep";
type Call = <T>(path: string, body: unknown, settings: Settings | undefined, signal?: AbortSignal) => Promise<{ data: T; meta: AIMeta | null }>;

const customerOf = (p: Proposal) => (p.customer.name || p.property.name || "The customer").slice(0, 300);
const clip = (a: string[]) => a.slice(0, 80).map((x) => x.slice(0, 900));

/** Claude reads the request. It gets the message and the terms the customer already has, nothing else. */
export async function readRequest(call: Call, p: Proposal, message: string, source: Asker, settings: Settings | undefined, signal?: AbortSignal): Promise<{ reading: Reading; meta: AIMeta | null }> {
  const { data, meta } = await call<NegotiationReadT>("/api/ai/negotiate", { message: message.slice(0, 20_000), source, customer: customerOf(p), terms: clip(customerTerms(p, { handles: true })), programs: p.programs.slice(0, 20).map((pr, i) => ({ id: `p${i}`, name: pr.name.slice(0, 200) })) }, settings, signal);
  return { reading: movesFrom(p, data, message), meta };
}

export interface Written {
  /** Claude's wording, with [PRICE] wherever the app inserts an approved amount. Empty when it couldn't be used. */
  text: string;
  /** Why it couldn't be used. */
  why?: string;
}

/**
 * Claude writes one reply for each option. A new price is never in the request; the app inserts it
 * and checks the result. Wording that doesn't fit goes back once with the reason, and is left out
 * if it still doesn't.
 */
export async function writeReplies(call: Call, p: Proposal, c: Comparison, message: string, source: Asker, settings: Settings | undefined, opts: { only?: PathId[]; wish?: string; signal?: AbortSignal } = {}): Promise<{ replies: Partial<Record<PathId, Written>>; meta: AIMeta | null }> {
  const paths = ([c.keep, c.accept, c.counter] as (Path | null)[]).filter((x): x is Path => !!x && (!opts.only || opts.only.includes(x.id)));
  const replies: Partial<Record<PathId, Written>> = {};
  const fix: string[] = [],
    silent = new Set<PathId>();
  let meta: AIMeta | null = null;
  const ask = async (list: Path[], wish: string) => {
    const r = await call<RepliesT>("/api/ai/reply", { message: message.slice(0, 20_000), source, customer: customerOf(p), current: clip(customerTerms(p)), options: list.map((x) => ({ path: x.id, terms: clip(optionTerms(x)) })), wish: wish.slice(0, 500) || null }, settings, opts.signal);
    meta = r.meta ?? meta;
    for (const x of list) {
      const text = (r.data.replies.find((y) => y.path === x.id)?.text ?? "").replace(/\s*—\s*/g, ", ").trim();
      silent[text ? "delete" : "add"](x.id);
      const issue = text ? replyIssues(fillPrice(text, x), x, c.keep, message)[0] : { say: "This reply was left out.", fix: `Write the ${x.id} reply.` };
      if (issue) fix.push(issue.fix);
      replies[x.id] = issue ? { text: "", why: issue.say } : { text };
    }
  };
  await ask(paths, opts.wish ?? "");
  const again = paths.filter((x) => replies[x.id]?.why);
  if (again.length) await ask(again, [opts.wish, "Your last wording couldn’t be used.", ...new Set(fix)].filter(Boolean).join(" "));
  // An answer can leave an option out altogether. On the desktop that one is asked for once more, on its own.
  if (onDesktop() && silent.size) await ask(paths.filter((x) => silent.has(x.id)), opts.wish ?? "");
  return { replies, meta };
}

// ───────────────────────── Without Claude, when the rep chooses that ─────────────────────────

/** "20% off the first service" */
const OFF_THE_FIRST = /\b(?:off|discount|less|lower|reduc\w*|cheaper)\b[^.;]{0,30}\bfirst (?:service|visit|treatment|one)\b|\bfirst (?:service|visit|treatment|one)\b[^.;]{0,30}\b(?:off|discount|less|cheaper)\b/i;
const KIND: Partial<Record<DeviceKey, NegotiationReadT["changes"][number]["device"]>> = { station: "exterior_bait_station", tin_cat: "tin_cat", fly_light: "insect_light_trap", insect_monitor: "insect_monitor" };

/** Reads plain requests with the app's own rules. Only used when the rep picks it for this request. */
export function readHere(p: Proposal, message: string): Reading {
  const { directions, evidence } = splitEvidence(message);
  const changes: NegotiationReadT["changes"] = [];
  const blank = { program: "", currentTerm: "", device: "none", deviceStatus: "not_stated", everyDeviceEachVisit: false, devicesPerVisit: 0, deviceTotal: 0, devicesAdded: 0, devicesRemoved: 0, schedule: "none", visits: 0, months: 0, amount: 0, amountPer: "not_stated", percent: 0, waived: "none", work: "" } as const;
  const text = [directions, evidence].filter(Boolean).join("\n");
  for (const f of readFacts(text)) {
    const at = { ...blank, words: f.quote };
    const more = /\b(?:add(?:ing|itional)?|more|extra|another)\b/i.test(f.quote);
    if (f.kind === "coverage") changes.push({ ...at, kind: "coverage", device: f.device ? (KIND[f.device] ?? "other") : "none", everyDeviceEachVisit: !!f.all, devicesPerVisit: f.all ? 0 : (f.count ?? 0) });
    else if (f.kind === "devices" && !readFacts(f.quote).some((x) => x.kind === "coverage")) changes.push({ ...at, kind: "device_count", device: KIND[f.device] ?? "other", deviceStatus: f.status ?? "not_stated", ...(more ? { devicesAdded: f.count } : { deviceTotal: f.count }) });
    else if (f.kind === "cadence" && f.frequency.kind !== "one_time" && f.frequency.kind !== "seasonal") changes.push({ ...at, kind: "visit_frequency", schedule: f.frequency.kind === "custom" ? (f.frequency.customPerMonth ? "visits_per_month" : "visits_per_year") : f.frequency.kind, visits: f.frequency.customPerMonth ?? f.frequency.customVisitsPerYear ?? 0 });
    else if (f.kind === "term") changes.push({ ...at, kind: "term", months: f.months });
    else if (f.kind === "adjust" && f.sign < 0) changes.push({ ...at, ...(f.phase === "initial" || OFF_THE_FIRST.test(f.quote) ? { currentTerm: "Initial service" } : {}), kind: "discount", percent: f.percent ?? 0, amount: (f.cents ?? 0) / 100 });
    else if (f.kind === "price" && !["was", "discount", "labor", "door"].includes(f.role)) changes.push({ ...at, ...(f.role === "initial" ? { currentTerm: "Initial service" } : {}), kind: "price", amount: f.cents / 100, amountPer: f.unit === "visit" || f.unit === "month" ? f.unit : f.unit === "project" || f.unit === "term" ? "total" : "not_stated" });
    else if (f.kind === "fee" && f.fee !== "extra") changes.push({ ...at, kind: "waive_charge", waived: f.fee === "initial" ? "first_service" : "equipment" });
  }
  return movesFrom(p, { ask: text.slice(0, 200), changes, samePrice: SAME_PRICE.test(text), question: changes.length ? "" : "What exactly should change: the work, the schedule, the length or the price?" }, message);
}
