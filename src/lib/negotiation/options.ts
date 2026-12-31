import type { Cents, EquipmentItem, ID, Proposal } from "../types";
import { difference, profitOf, targetPrice, type Costs, type Difference, type Missing, type Profit } from "../engine/profit";
import { frequencyLabel, termMonthsOf } from "../engine/frequency";
import { fmtNum } from "../engine/money";
import { pct, usd } from "../profit/format";
import { chargesOf, UNIT_LABEL, type Charge, type ChargeUnit } from "../quote/charges";
import { deviceNoun } from "../quote/ledger";
import { routesOf, type Route } from "../quote/understood";
import { followsRegular } from "../quote/labor";
import { planOf, timesText } from "../engine/labor";
import { applyMoves, costsWith, describe, isMoney, mainPrice, priceText, pricesOf, routeOf, type Move, type MoveOf } from "./moves";

/**
 * The three answers to a request, side by side: keep the terms, accept the request, or make a
 * counteroffer. Each is a copy of the quote priced by the worksheet's own engine over the same
 * period. Nothing here is saved, sent to Claude or shown to the customer.
 */
export type PathId = "keep" | "accept" | "counter";
export const PATH_TITLE: Record<PathId, string> = { keep: "Keep current terms", accept: "Accept the request", counter: "Counteroffer" };
export type Mode = "margin" | "price" | "work";

/** How the counteroffer is worked out. Nothing chosen = the one that fits the request. */
export interface Plan {
  mode: Mode | null;
  /** Margin to hold, in percent. */
  target: number | null;
  /** The rep's own price. */
  cents: Cents | null;
  /** The rep's own discount, when several prices move together. */
  pct: number | null;
  /** Which price moves when there are several. */
  chargeId: string | null;
  /** Devices at each visit, or on a one-time job, in exchange for the customer's price. */
  devices: number | null;
  /** The initial service keeps its amount, although it is a multiple of the price that changes. */
  keepFirst?: boolean;
}
export const NO_PLAN: Plan = { mode: null, target: null, cents: null, pct: null, chargeId: null, devices: null };

export interface PathPrice {
  id: string;
  /** Empty when the deal has one price. */
  label: string;
  /** The label inside a sentence: "service", "Fly Light Service". */
  say: string;
  text: string;
  cents: Cents;
  unit: ChargeUnit;
  changed: boolean;
}
export interface Path {
  id: PathId;
  moves: Move[];
  proposal: Proposal;
  profit: Profit;
  /** Over its own term, when that is not the period being compared. */
  own: Profit | null;
  change: Difference;
  scope: string[];
  prices: PathPrice[];
  why: string;
  assumptions: string[];
}
export interface Counter extends Path {
  mode: Mode;
}
export interface Swap {
  programId: ID;
  key: string;
  short: string;
  total: number;
  now: number;
  once: boolean;
}
export interface Comparison {
  keep: Path;
  accept: Path;
  counter: Counter | null;
  /** Why there is no counteroffer to compare. */
  counterReason: string;
  modes: Mode[];
  target: number | null;
  /** The target is simply today's margin because none was set. */
  targetIsToday: boolean;
  /** Prices the counteroffer could change, and the one it does. */
  choices: { id: string; label: string }[];
  chargeId: string | null;
  /** The request is about every price, so the counteroffer can be one discount on all of them. */
  everyPrice: boolean;
  /** It is one: no single price was chosen instead. */
  wide: boolean;
  swap: Swap | null;
  lead: string[];
  /** Costs that have to be answered before the options can be compared. */
  missing: Missing[];
  period: string;
}

const num = (n: number) => n.toLocaleString("en-US");
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** Half a hundredth of a point: the difference between two ways of rounding, not between two deals. */
const SAME = 0.005;

export interface Input {
  proposal: Proposal;
  costs: Costs;
  items: EquipmentItem[];
  moves: Move[];
  samePrice: boolean;
  plan?: Plan;
}

/** What a new regular price does to an initial service that is a multiple of it. */
export interface FirstChange {
  programId: ID;
  name: string;
  times: string;
  from: Cents;
  to: Cents;
  /** The new price has no price per service to multiply, so the amount stays what it is. */
  stays?: true;
}
export function firstChanges(p: Proposal, moves: Move[], items: EquipmentItem[]): FirstChange[] {
  const list = moves.filter((m) => !m.id.startsWith(KEEP_FIRST));
  // A request about the initial service itself is a change of its own.
  const own = new Set(list.flatMap((m) => ((m.kind === "price" && m.chargeId === `${m.programId}:initial`) || (m.kind === "waive" && m.phase === "initial") ? [m.programId] : [])));
  const linked = p.programs.filter((pr) => followsRegular(pr) && !own.has(pr.id));
  if (!linked.length || !list.length) return [];
  const next = withMoves(p, list, items);
  const at = (q: Proposal) => new Map(chargesOf(q).filter((c) => c.phase === "initial").map((c) => [c.programId, c.cents]));
  const [now, then] = [at(p), at(next)];
  return linked.flatMap((pr): FirstChange[] => {
    const [from, to] = [now.get(pr.id), then.get(pr.id)];
    if (from == null || to == null) return [];
    const x = { programId: pr.id, name: p.programs.length > 1 ? pr.name : "", times: timesText(pr.pricing.initialTimes!.times), from, to };
    return from !== to ? [x] : next.programs.some((q) => q.id === pr.id && !followsRegular(q)) ? [{ ...x, stays: true }] : [];
  });
}
const KEEP_FIRST = "keep-first:";
/** The same moves, with the initial service left at its amount. */
const keepingFirst = (p: Proposal, moves: Move[], items: EquipmentItem[]): Move[] => [...moves, ...firstChanges(p, moves, items).filter((x) => !x.stays).map((x): Move => ({ id: `${KEEP_FIRST}${x.programId}`, programId: x.programId, words: "", kind: "price", chargeId: `${x.programId}:initial`, cents: x.from }))];

/** A copy of the quote with the moves applied. */
export function withMoves(p: Proposal, moves: Move[], items: EquipmentItem[]): Proposal {
  const next = structuredClone(p);
  applyMoves(next, moves, items);
  return next;
}
/** The same work over today's term, so two options are always compared over one period. */
function overTermOf(base: Proposal, next: Proposal): Proposal {
  const x = structuredClone(next);
  x.document.options.contractMonths = base.document.options.contractMonths;
  for (const pr of x.programs) pr.termMonths = base.programs.find((b) => b.id === pr.id)?.termMonths;
  return x;
}

const uneven = (r: Route) => r.coverage.groups.some((g) => g !== r.coverage.groups[0]) && r.lines.some((e) => e.groups);
/** What the customer gets, in a few words for each service. */
export function scopeText(p: Proposal): string[] {
  return p.programs.map((pr) => {
    const once = pr.chargeType === "one_time";
    const parts = routesOf(pr).map((r) => (once ? `${num(r.total)} ${r.noun}` : !r.coverage.rotates ? `All ${num(r.total)} ${r.short} every visit` : uneven(r) ? `${r.coverage.groups.map(num).join(", then ")} of ${num(r.total)} ${r.short}` : `${num(Math.round(r.coverage.perVisit))} of ${num(r.total)} ${r.short} each visit`));
    const text = [...parts, once ? "One-time job" : frequencyLabel(pr.frequency)].join(" · ");
    return p.programs.length > 1 ? `${pr.name}: ${text}` : text;
  });
}

function pricesFor(p: Proposal, before: Charge[]): PathPrice[] {
  const all = chargesOf(p).filter((c) => c.phase !== "option");
  return all.map((c) => {
    const pr = p.programs.find((x) => x.id === c.programId);
    const name = p.programs.length > 1 ? (pr?.name ?? "") : "";
    const setup = pr && planOf(pr) ? "initial service" : "setup";
    const own = c.step ? `${name ? `${name}, s` : "S"}ervice ${c.step.index + 1} of ${c.step.of}` : c.phase === "recurring" ? name || "Service" : c.phase === "equipment" || c.phase === "extra" ? c.label : c.unit === "project" ? name || c.label : name ? `${name} ${setup}` : cap(setup);
    const was = before.find((b) => b.id === c.id);
    return { id: c.id, label: all.length > 1 ? own : "", say: name && c.phase !== "equipment" && c.phase !== "extra" ? own : lower(own), text: priceText(c), cents: c.cents, unit: c.unit, changed: was?.cents !== c.cents || was?.unit !== c.unit };
  });
}

/** "Checking all 120 stations every visit", "10% off": the subject of the lead sentence. */
function subject(p: Proposal, moves: Move[]): string {
  if (moves.length !== 1) return "The request";
  const m = moves[0];
  const route = "device" in m ? routeOf(p, m.programId, m.device) : null;
  const short = route?.short ?? "devices";
  switch (m.kind) {
    case "coverage":
      return m.perVisit == null ? `Checking all ${num(route?.total ?? 0)} ${short} every visit` : `Checking ${num(m.perVisit)} of the ${num(route?.total ?? 0)} ${short} at each visit`;
    case "count":
      return m.count ? `Having ${num(m.count)} ${short}` : `Taking off the ${short}`;
    case "add":
      return `Adding ${num(m.count)} ${deviceNoun(m.device, m.count)}`;
    case "frequency":
      return `${frequencyLabel(m.frequency)} service`;
    case "term":
      return `A ${m.months}-month agreement`;
    case "discount":
      return m.pct ? `${tidy(m.pct)}% off` : `${usd(m.cents ?? 0)} off`;
    case "work":
      return "The added work";
    case "waive":
      return "Waiving the charge";
    case "remove":
      return `Taking off ${describe(p, m).label}`;
    default:
      return "The change";
  }
}
const tidy = (n: number) => fmtNum(n, Number.isInteger(n) ? 0 : 2);

export function compare(input: Input): Comparison {
  const { proposal: p, items, moves, samePrice, costs } = input;
  const plan = input.plan ?? NO_PLAN;
  const today = profitOf(p, costs, items);
  const before = chargesOf(p);
  const scope = moves.filter((m) => !isMoney(m));
  const money = moves.filter(isMoney);
  const newTerm = moves.some((m) => m.kind === "term");

  const path = (id: PathId, asked: Move[]): Path => {
    const list = plan.keepFirst && asked.length ? keepingFirst(p, asked, items) : asked;
    const next = list.length ? withMoves(p, list, items) : p;
    const mine = costsWith(costs, list);
    const same = list.length && newTerm ? overTermOf(p, next) : next;
    const profit = list.length ? profitOf(same, mine, items) : today;
    return { id, moves: list, proposal: next, profit, own: same === next ? null : profitOf(next, mine, items), change: difference(today.sums.combined, profit.sums.combined), scope: scopeText(next), prices: pricesFor(next, before), why: "", assumptions: [] };
  };

  const keep = path("keep", []);
  const accept = path("accept", moves);
  const target = plan.target ?? costs.target ?? round2(today.sums.combined.margin);
  const targetIsToday = plan.target == null && costs.target == null;
  const agreed = accept.profit.sums.combined.margin;
  const agreeing = target != null && agreed != null && agreed >= target - SAME;

  // ── Counteroffer ──
  const affected = moves.find((m) => m.programId)?.programId ?? null;
  const base = moves.length ? withMoves(p, scope, items) : p;
  // An initial service that follows the regular price is a choice of its own only when the request is about it.
  const about = money.find((m): m is Move & MoveOf<"price"> => m.kind === "price")?.chargeId;
  const free = moves.length ? pricesOf(base) : [];
  const choices = [...free, ...(moves.length ? chargesOf(base).filter((c) => c.id === about && !free.some((x) => x.id === c.id)) : [])];
  const chargeId = choices.find((c) => c.id === plan.chargeId)?.id ?? about ?? (mainPrice(base, affected) ?? mainPrice(base))?.id ?? null;
  const everyPrice = money.length > 0 && !scope.length && money.every((m) => m.kind === "discount") && pricesOf(p, money[0].programId).length > 1;
  const wide = everyPrice && !plan.chargeId;
  const swap = money.some((m) => m.kind !== "waive") ? tradeRoute(p, moves) : null;
  const modes: Mode[] = ["margin", "price", ...(swap ? (["work"] as const) : [])];
  const now = before.find((c) => c.id === chargeId);
  const instead = swap ? `Choose a lower margin to hold, type your own price or offer fewer ${swap.short} at their price.` : "Choose a lower margin to hold or type your own price.";
  const already = `Agreeing already leaves ${pct(agreed)}, at or above ${targetIsToday ? "today’s" : "your"} ${pct(target)}, so there is nothing to counter. Set a higher margin to hold or type your own price.`;

  let exact: Cents | null = null;
  const priceMove = (cents: Cents): Move => ({ id: "counter-price", programId: null, words: "", kind: "price", chargeId: chargeId!, cents });
  const discountMove = (off: number): Move => ({ id: "counter-discount", programId: money[0].programId, words: "", kind: "discount", pct: off });

  const byMargin = (): Move[] | string => {
    if (target == null) return "Answer the open cost questions, or type the price you want to offer.";
    if (agreeing && money.length) return already;
    if (wide) {
      const off = largestDiscount(p, costs, items, target, money[0].programId);
      if (off == null) return "Answer the open cost questions first.";
      return off > 0 ? [discountMove(off)] : `Any discount takes the deal below ${targetIsToday ? "today’s" : "your"} ${pct(target)}. Choose a lower margin to hold or type your own discount.`;
    }
    if (!chargeId) return "This quote has no service price to change.";
    const r = targetPrice(newTerm ? overTermOf(p, base) : base, costsWith(costs, scope), target, chargeId, items);
    if (!r.ok) return r.reason;
    // A whole-dollar price reads like a price. Rounding up can only help the margin.
    const cents = Math.ceil(r.cents / 100) * 100;
    if (!scope.length && now && cents >= now.cents) return `Any lower price takes the deal below ${targetIsToday ? "today’s" : "your"} ${pct(target)}. ${instead}`;
    if (agreeing && now && cents >= now.cents) return already;
    exact = r.cents;
    return [...scope, priceMove(cents)];
  };
  const byPrice = (): Move[] | string => {
    if (wide) return plan.pct ? [discountMove(plan.pct)] : "Type the discount you want to offer.";
    return plan.cents != null && chargeId ? [...scope, priceMove(plan.cents)] : "Type the price you want to offer.";
  };
  const byWork = (): Move[] | string => {
    if (!swap) return "There are no devices to trade on this quote.";
    const most = plan.devices ?? (target == null ? null : largestRoute(p, costs, items, money, swap, target));
    if (most == null) return target == null ? "Answer the open cost questions, or type how many to offer." : `Fewer ${swap.short} can’t hold ${pct(target)} at their price. Choose a lower margin to hold.`;
    const rest = moves.filter((m) => m.kind !== "coverage" && m.kind !== "count");
    return [swap.once ? { id: "counter-work", programId: swap.programId, words: "", kind: "count", device: swap.key, count: Math.min(most, swap.total) } : { id: "counter-work", programId: swap.programId, words: "", kind: "coverage", device: swap.key, perVisit: most >= swap.total ? null : most }, ...rest];
  };

  let counterReason = "";
  let counter: Counter | null = null;
  if (moves.length) {
    let mode = plan.mode;
    let made = mode === "work" ? byWork() : mode === "price" ? byPrice() : byMargin();
    // Nothing between today's price and theirs: less work at their price is the honest alternative.
    if (mode == null && typeof made === "string" && !agreeing && swap && target != null) {
      const trade = byWork();
      if (typeof trade !== "string") [mode, made] = ["work", trade];
    }
    if (typeof made === "string") counterReason = made;
    else counter = { ...path("counter", made), mode: mode ?? "margin" };
  }

  const missing = [...new Map([keep, accept, counter].flatMap((x) => x?.profit.missing ?? []).map((m) => [m.id, m])).values()];
  const out: Comparison = { keep, accept, counter, counterReason, modes, target, targetIsToday, choices: choices.map((c) => ({ id: c.id, label: pricesFor(base, before).find((x) => x.id === c.id)?.label || priceText(c) })), chargeId, everyPrice, wide, swap, lead: [], missing, period: today.period };
  if (moves.length) explain(p, out, moves, samePrice, exact);
  return out;
}

const round2 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);

/** Devices that could be checked less often, or installed in a smaller number, for a lower price. */
function tradeRoute(p: Proposal, moves: Move[]): Swap | null {
  if (moves.some((m) => m.kind === "coverage" || m.kind === "count" || m.kind === "add" || m.kind === "remove")) return null;
  const id = moves.find((m) => m.programId)?.programId;
  const all = p.programs
    .filter((x) => !id || x.id === id)
    .flatMap((pr) => routesOf(pr).map((r): Swap => ({ programId: pr.id, key: r.key, short: r.short, total: r.total, now: pr.chargeType === "one_time" ? r.total : Math.round(r.coverage.perVisit), once: pr.chargeType === "one_time" })));
  return all.sort((a, b) => b.now - a.now).find((r) => r.now > 1) ?? null;
}

/** The most devices that hold the target at the customer's price: whole groups for a route, fives for a job. */
function largestRoute(p: Proposal, costs: Costs, items: EquipmentItem[], money: Move[], r: Swap, target: number): number | null {
  const holds = (n: number) => {
    const trade: Move = r.once ? { id: "trade", programId: r.programId, words: "", kind: "count", device: r.key, count: n } : { id: "trade", programId: r.programId, words: "", kind: "coverage", device: r.key, perVisit: n >= r.total ? null : n };
    const m = profitOf(withMoves(p, [trade, ...money], items), costs, items).sums.combined.margin;
    return m != null && m >= target - SAME;
  };
  if (!holds(1)) return null;
  let [lo, hi] = [1, r.now];
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (holds(mid)) lo = mid;
    else hi = mid - 1;
  }
  const even = r.once ? (lo >= 20 ? lo - (lo % 5) : lo) : Math.ceil(r.total / Math.ceil(r.total / lo));
  return even < r.now ? even : null;
}

/** The largest discount on every price that holds the target, to a tenth of a percent. Null when costs are open. */
function largestDiscount(p: Proposal, costs: Costs, items: EquipmentItem[], target: number, programId: ID | null): number | null {
  const margin = (off: number) => profitOf(withMoves(p, off ? [{ id: "all", programId, words: "", kind: "discount", pct: off }] : [], items), costs, items).sums.combined.margin;
  const now = margin(0);
  if (now == null) return null;
  let [lo, hi] = [0, 1000];
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const m = margin(mid / 10);
    if (m != null && m >= target - 1e-9) lo = mid;
    else hi = mid - 1;
  }
  return lo / 10;
}

// ───────────────────────── The words around the numbers ─────────────────────────

/** "20 percentage points", "1 percentage point". */
const points = (n: number) => {
  const r = Math.abs(Math.round(n * 100) / 100);
  return `${tidy(r)} percentage ${r === 1 ? "point" : "points"}`;
};
const hours = (n: number) => {
  const r = Math.abs(Math.round(n * 10) / 10);
  return `${fmtNum(r, Number.isInteger(r) ? 0 : 1)} labor ${r === 1 ? "hour" : "hours"}`;
};

function explain(p: Proposal, c: Comparison, moves: Move[], samePrice: boolean, exact: Cents | null) {
  const scope = moves.filter((m) => !isMoney(m));
  const { keep, accept, counter } = c;
  const main = (x: Path) => x.prices.find((y) => y.id === c.chargeId) ?? x.prices[0];
  const priceNow = main(keep)?.text ?? "";
  const a = accept.change;
  const period = c.period.replace(/ plus one-time work$/i, "");
  const over = /one-time/i.test(period) ? "on this job" : `over ${period}`;
  const waived = moves.find((m): m is Move & MoveOf<"waive"> => m.kind === "waive");
  const flat = a.margin != null && Math.abs(a.margin) < SAME;

  // Lead: the decision in up to three sentences.
  if (a.hours && Math.abs(a.hours) >= 0.05) c.lead.push(`${subject(p, scope.length ? scope : moves)} ${a.hours > 0 ? "adds" : "saves"} ${hours(a.hours)} over the ${/one-time/i.test(period) ? "job" : "term"}.`);
  if (a.profit != null && a.margin != null) {
    const what = accept.prices.filter((x) => x.changed).length > 1 ? "With the discount on every price" : waived && !accept.prices.some((x) => x.changed) ? `Without the ${waived.phase === "initial" ? "setup" : "equipment"} charge` : `At ${main(accept)?.text ?? priceNow}`;
    c.lead.push(!a.profit && flat ? `${what}, estimated profit and margin stay the same.` : `${what}, estimated profit ${!a.profit ? "stays the same" : `${a.profit < 0 ? "falls" : "rises"} by ${usd(Math.abs(a.profit))}`} and margin ${flat ? "stays the same" : `${a.margin < 0 ? "drops" : "gains"} ${points(a.margin)}`}.`);
  } else if (c.missing.length) c.lead.push(`${c.missing.length === 1 ? "One answer is" : `${c.missing.length} answers are`} still needed before the options can be compared in dollars.`);
  const held = counter?.profit.sums.combined.margin;
  if (counter && held != null) {
    const trade = counter.moves.find((m) => m.id === "counter-work");
    const off = counter.moves.find((m): m is Move & MoveOf<"discount"> => m.id === "counter-discount");
    if (trade) c.lead.push(`At ${main(counter)?.text}, ${lower(trade.kind === "count" ? `installing ${num(trade.count)} of the ${num(c.swap!.total)} ${c.swap!.short}` : subject(p, [trade]))} retains ${pct(held)} margin.`);
    else if (off) c.lead.push(`${tidy(off.pct ?? 0)}% off retains ${pct(held)} margin.`);
    else c.lead.push(`At ${main(counter)?.text}, the ${scope.length ? `${a.hours != null && a.hours < 0 ? "smaller" : a.hours ? "expanded" : "new"} scope` : "deal"} retains ${pct(held)} margin.`);
  }

  // Why each one deserves a look.
  const less = (a.hours ?? 0) < 0 && !moves.some(isMoney);
  const end = accept.profit.sums.combined.profit;
  keep.why = `Nothing changes. The reply explains what ${keep.prices.length > 1 ? "today’s prices already cover" : `${priceNow} already covers`}.`;
  accept.why =
    a.profit == null
      ? "What agreeing costs will show once the open cost questions are answered."
      : end != null && end < 0
        ? `The job would lose ${usd(-end)} ${over}. Agreeing means paying to do the work.`
        : a.profit < 0
          ? less
            ? `Less work and less revenue. Estimated profit falls by ${usd(-a.profit)} ${over}${flat ? " at the same margin" : ""}.`
            : `A modeled concession of ${usd(-a.profit)} ${over}. It makes sense only if keeping this customer is worth that much.`
          : a.profit > 0
            ? `The customer gets what they asked for and estimated profit goes up ${usd(a.profit)} ${over}.`
            : "The customer gets what they asked for and the deal earns the same.";
  if (counter) {
    const trade = counter.moves.find((m) => m.id === "counter-work");
    const holds = c.targetIsToday ? `keeps today’s ${pct(c.target)}` : `reaches your ${pct(c.target)}`;
    counter.why =
      trade && c.swap
        ? c.swap.once
          ? `Meets their price with a smaller job: ${num((trade as MoveOf<"count">).count)} ${c.swap.short} instead of ${num(c.swap.total)}. The customer has to agree to it.`
          : `Meets their price with less work: ${num((trade as MoveOf<"coverage">).perVisit ?? c.swap.total)} ${c.swap.short} at each visit instead of ${num(c.swap.now)}. The customer has to agree to the lighter coverage.`
        : counter.mode === "price"
          ? `Your own ${c.wide ? "discount" : "price"}${scope.length ? " for the requested work" : ""}.`
          : scope.length
            ? `The customer gets the full request and the deal ${holds} margin.`
            : `A smaller reduction that still ${holds} margin.`;
  }

  // What the figures rest on.
  const notes = (x: Path, more: (string | false | null | undefined)[]) => {
    const jobs = x.profit.jobs.filter((j) => j.recurring && (!moves.some((m) => m.programId) || moves.some((m) => m.programId === j.id)));
    const time = jobs.flatMap((j) => {
      if (j.time.fixed == null || j.time.minutes == null) return [];
      const each = j.devices.filter((d) => d.perVisit > 0 && j.time.each[d.id]).map((d) => ` plus ${tidy(j.time.each[d.id])} minutes for each ${deviceNoun(d.tag, 1).replace(/^(?:exterior|interior) /, "")}`);
      return [`${jobs.length > 1 ? `${j.name}: ` : ""}${j.time.people === 1 ? "one person" : `${j.time.people} people`}, ${tidy(j.time.fixed)} minutes a visit${each.join("")}${j.time.by.fixed === "estimate" ? " (the app’s estimate)" : ""}.`.replace(/^o/, "O")];
    });
    x.assumptions = [...more.filter((y): y is string => !!y), ...time];
  };
  const termNote = moves.some((m) => m.kind === "term") && `Compared over the same ${termMonthsOf(p.programs[0], p.document.options.contractMonths)} months.`;
  const equipment = chargesOf(p).some((x) => x.phase === "equipment") && moves.some((m) => m.kind === "discount") && "The equipment charge stays as quoted.";
  const supplies = scope.length > 0 && scope.every((m) => m.kind === "coverage") && accept.profit.costs.some((l) => l.group === "supplies" && !!l.cents) && "Supplies per visit stay the same.";
  notes(keep, []);
  notes(accept, [termNote, ...moves.flatMap((m) => (m.kind === "price" && m.note ? [m.note] : [])), scope.length > 0 && !moves.some(isMoney) && (samePrice ? "The customer asked for the same price." : "No price was mentioned, so today’s price is used."), supplies, equipment]);
  if (counter) notes(counter, [termNote, counter.mode !== "price" && c.targetIsToday && `No target is set, so this holds today’s margin of ${pct(c.target)}.`, exact != null && exact % 100 !== 0 && counter.mode === "margin" && `The exact minimum is ${usd(exact)} ${UNIT_LABEL[main(counter)!.unit]}, rounded up to a whole dollar.`, c.swap?.once && counter.mode === "work" && "Crew time stays as entered.", supplies, equipment]);
}

/** Terms the customer was given that would no longer be true, and the ones that replace them. */
export function termChanges(before: string[], after: string[]): { gone: string[]; added: string[] } {
  return { gone: before.filter((x) => !after.includes(x)), added: after.filter((x) => !before.includes(x)) };
}
