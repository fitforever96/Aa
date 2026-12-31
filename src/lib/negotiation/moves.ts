import { perService } from "../desktop/scope";
import type { Cents, DeviceStatus, EquipmentItem, FrequencySpec, ID, Proposal, ServiceProgram } from "../types";
import type { NegotiationReadT } from "../ai/tasks/negotiate";
import { numbersIn, sameSchedule, scheduleFrom, TAG_OF } from "../composer/facts";
import { visitsPerCalendarMonth } from "../engine/coverage";
import { frequencyLabel, termMonthsOf } from "../engine/frequency";
import { applyPct, formatMoney } from "../engine/money";
import { planOf } from "../engine/labor";
import { priceProgram } from "../engine/pricing";
import { adjustable, type Costs } from "../engine/profit";
import { usd } from "../profit/format";
import { uid } from "../ids";
import { chargesOf, UNIT_LABEL, type Charge, type ChargeUnit } from "../quote/charges";
import { addTerm, deviceNoun, deviceTag, removeProgram, termsOf, writeTerms } from "../quote/ledger";
import type { Finding } from "../quote/match";
import { factsOf, readFacts, splitSentences } from "../quote/read";
import { deviceIn, fits as mayMean } from "../quote/devices";
import { correct, routesOf, type Route } from "../quote/understood";
import { scopeOf, statedTerm, timingOf } from "../writer/scope";
import { dealNow, dropOutdated } from "../quote/outdated";
import { keepPrice, followsRegular, setStep } from "../quote/labor";

/**
 * A negotiation is a list of moves on the current quote. Every option is the same quote with a
 * different list applied to a copy, so all of them are priced by the same engine, and the one that
 * is chosen is applied through the same ledger as any other direction.
 */
interface Base {
  id: ID;
  programId: ID | null;
  /** The customer's sentence this comes from. Empty when the rep or the app added it. */
  words: string;
}
export type Move = Base &
  (
    | { kind: "coverage"; device: string; perVisit: number | null }
    | { kind: "count"; device: string; count: number }
    | { kind: "add"; device: string; count: number; status: DeviceStatus }
    | { kind: "status"; device: string; status: DeviceStatus }
    | { kind: "frequency"; frequency: FrequencySpec }
    | { kind: "term"; months: number }
    | { kind: "price"; chargeId: string; cents: Cents; note?: string }
    /** Percent, or an amount in cents, off every price it reaches. */
    | { kind: "discount"; pct?: number; cents?: Cents }
    | { kind: "waive"; phase: "initial" | "equipment" }
    | { kind: "work"; text: string; minutes: number | null }
    | { kind: "remove" }
  );
export type MoveOf<K extends Move["kind"]> = Extract<Move, { kind: K }>;
export const isMoney = (m: Move) => m.kind === "price" || m.kind === "discount" || m.kind === "waive";

export const priceText = (c: { cents: Cents; unit: ChargeUnit }) => `${usd(c.cents)} ${UNIT_LABEL[c.unit]}`;
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const num = (n: number) => n.toLocaleString("en-US");

// ───────────────────────── Finding things on the quote ─────────────────────────

/** An initial service that is a multiple of the regular price isn't a price of its own: it follows. */
const follower = (p: Proposal, c: Charge) => c.phase === "initial" && p.programs.some((x) => x.id === c.programId && followsRegular(x));
export const pricesOf = (p: Proposal, programId: ID | null = null): Charge[] => chargesOf(p).filter((c) => adjustable(c) && c.cents > 0 && !follower(p, c) && (programId == null || c.programId === programId));
/** The price a customer means by "the price" of a service. */
export function mainPrice(p: Proposal, programId: ID | null = null): Charge | null {
  const all = pricesOf(p, programId);
  return all.find((c) => c.phase === "recurring") ?? all.find((c) => c.phase === "initial") ?? all[0] ?? null;
}
/** What the first service costs on its own line, also when it is a multiple of the regular price. */
const initialOf = (p: Proposal, programId: ID | null): Charge[] => chargesOf(p).filter((c) => c.phase === "initial" && c.unit === "once" && (programId == null || c.programId === programId));
const INITIAL = /\binitial\b|\bfirst (?:service|visit|treatment|one|1)\b|\b(?:set|start)[ -]?up\b/i;
/** Is an amount about the initial service? The customer's words around it decide, or else the line of the quote it was tied to. */
function aboutInitial(words: string, line: string, cents: Cents): boolean {
  // "After the first service we could do $250 per service" says itself what it is for.
  if ([...words.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/|per|an?|each|every)\s*(?:visit|service|month)\b/gi)].some((m) => Math.round(Number(m[1].replace(/,/g, "")) * 100) === cents)) return false;
  const said = factsOf(readFacts(words), "price").find((f) => f.cents === cents);
  return said?.role === "initial" || INITIAL.test(`${said?.label ?? ""}. ${line}`);
}
const stepOf = (c: Charge) => (c.step ? `service ${c.step.index + 1} of ${c.step.of}` : "");
export const routeOf = (p: Proposal, programId: ID | null, device: string): Route | null => {
  const pr = p.programs.find((x) => x.id === programId);
  return (pr && routesOf(pr).find((r) => r.key === device)) ?? null;
};

const plain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[^a-z0-9$%.']+/g, " ").trim();
/** The sentence of the message that holds these words, exactly as the customer wrote it. */
export function sentenceWith(message: string, words: string): string | null {
  const w = plain(words);
  if (!w) return null;
  const all = splitSentences(message);
  const hit = all.find((s) => plain(s).includes(w));
  if (hit) return hit;
  if (plain(message).includes(w)) return words.trim();
  const tokens = [...new Set(w.split(" "))];
  const best = all.map((s) => ({ s, n: tokens.filter((t) => ` ${plain(s)} `.includes(` ${t} `)).length / tokens.length })).sort((a, b) => b.n - a.n)[0];
  return best && best.n >= 0.75 ? best.s : null;
}

// ───────────────────────── Claude's reading → moves ─────────────────────────

export interface Question {
  text: string;
  options: { label: string; moves: Move[] }[];
}
export interface Reading {
  ask: string;
  moves: Move[];
  samePrice: boolean;
  question: Question | null;
  /** Things that were asked but change nothing here, or that couldn't be used. */
  notes: string[];
}

/** Tie each change to the quote. A number that isn't in the message is never used. */
export function movesFrom(p: Proposal, r: NegotiationReadT, message: string): Reading {
  const said = new Set(numbersIn(message));
  if (/\bhalf\b/i.test(message)) said.add(50);
  const out: Reading = { ask: r.ask.trim(), moves: [], samePrice: r.samePrice, question: r.question.trim() ? { text: r.question.trim(), options: [] } : null, notes: [] };
  const ask = (text: string, options: Question["options"] = []) => {
    out.question ??= { text, options };
  };
  for (const c of r.changes) {
    const words = sentenceWith(message, c.words);
    if (!words) {
      out.notes.push(`“${c.words.slice(0, 90)}” isn’t in the message, so it wasn’t used.`);
      continue;
    }
    const wrong = [c.devicesPerVisit, c.deviceTotal, c.devicesAdded, c.devicesRemoved, c.visits, c.amount, c.percent].find((n) => n > 0 && !said.has(n)) ?? (c.months > 0 && !said.has(c.months) && !said.has(c.months / 12) ? c.months : undefined);
    if (wrong != null) {
      out.notes.push(`${num(wrong)} isn’t in “${words.slice(0, 90)}”, so that point wasn’t used.`);
      continue;
    }
    const named = p.programs[Number(/^p(\d+)$/.exec(c.program.trim())?.[1] ?? NaN)] as ServiceProgram | undefined;
    const base = { id: uid("move"), words };
    const tag = c.device === "none" || c.device === "other" ? null : (TAG_OF[c.device] ?? null);
    const pool = (named ? [named] : p.programs).flatMap((pr) => routesOf(pr).map((route) => ({ pr, route })));
    // The customer's own word decides between the devices on the quote. Without one, the largest route is meant.
    const word = deviceIn(words.toLowerCase()) ?? (["trap", "monitor"] as const).find((k) => new RegExp(`\\b${k}s?\\b`, "i").test(words));
    const at =
      (tag && pool.find((x) => x.route.key === tag)) || (word && pool.find((x) => x.route.key === word || mayMean(word, x.route.key))) || (tag || word ? undefined : [...pool].sort((a, b) => b.route.total - a.route.total)[0]);
    const push = (m: Move) => {
      if (!out.moves.some((o) => o.kind === m.kind && o.programId === m.programId && JSON.stringify({ ...o, id: 0, words: 0 }) === JSON.stringify({ ...m, id: 0, words: 0 }))) out.moves.push(m);
    };

    if (c.kind === "coverage") {
      if (!at || at.pr.chargeType === "one_time") {
        ask("Which devices should be checked at each visit?");
        continue;
      }
      const { total, coverage, short } = at.route;
      const all = c.everyDeviceEachVisit || c.devicesPerVisit >= total;
      if (all ? !coverage.rotates : c.devicesPerVisit === Math.round(coverage.perVisit)) out.notes.push(all ? `All ${num(total)} ${short} are already checked at every visit.` : `${num(c.devicesPerVisit)} ${short} are already checked at each visit.`);
      else if (all || c.devicesPerVisit) push({ ...base, programId: at.pr.id, kind: "coverage", device: at.route.key, perVisit: all ? null : c.devicesPerVisit });
      else ask(`How many ${short} should be checked at each visit?`);
    } else if (c.kind === "device_count" || (c.kind === "add_work" && c.devicesAdded > 0 && tag)) {
      if (c.devicesAdded) push({ ...base, programId: (at?.pr ?? named ?? p.programs[0]).id, kind: "add", device: at?.route.key ?? tag ?? word ?? "station", count: c.devicesAdded, status: c.deviceStatus === "existing" || c.deviceStatus === "replacement" ? c.deviceStatus : "new" });
      else if (!at) ask("Which devices should change, and how many should there be?");
      else {
        const next = c.deviceTotal || (c.devicesRemoved ? Math.max(0, at.route.total - c.devicesRemoved) : 0);
        if (!next && !c.devicesRemoved) ask(`How many ${at.route.short} should there be?`);
        else if (next === at.route.total) out.notes.push(`The quote already has ${num(next)} ${at.route.noun}.`);
        else push({ ...base, programId: at.pr.id, kind: "count", device: at.route.key, count: next });
      }
    } else if (c.kind === "device_status") {
      if (!at || c.deviceStatus === "not_stated") ask("Should the devices be existing, new or replaced?");
      else push({ ...base, programId: at.pr.id, kind: "status", device: at.route.key, status: c.deviceStatus });
    } else if (c.kind === "visit_frequency") {
      const recurring = p.programs.filter((x) => x.chargeType === "recurring");
      const next = c.schedule === "none" ? null : scheduleFrom({ frequency: c.schedule, visits: c.visits, months: [] });
      const target = named ?? (recurring.length === 1 ? recurring[0] : undefined);
      if (!next) ask("How often should service happen?");
      else if (next.kind === "one_time") out.notes.push("A single visit in place of the service is a new proposal, not a change to this one.");
      else if (!recurring.length) out.notes.push("This is a one-time job, so there is no schedule to change. Start a new proposal for ongoing service.");
      else if (!target) ask(`Which service should change to ${frequencyLabel(next).toLowerCase()}?`, recurring.map((pr) => ({ label: pr.name, moves: [{ ...base, programId: pr.id, kind: "frequency", frequency: next }] })));
      else if (sameSchedule(target.frequency, next)) out.notes.push(`The schedule is already ${frequencyLabel(next).toLowerCase()}.`);
      else push({ ...base, programId: target.id, kind: "frequency", frequency: next });
    } else if (c.kind === "term") {
      if (!c.months) ask("How many months should the agreement run?");
      else if (p.programs.every((x) => x.chargeType === "one_time")) out.notes.push("This is a one-time job, so there is no agreement length to change.");
      else if (termMonthsOf(named ?? p.programs[0], p.document.options.contractMonths) === c.months && statedTerm(p, named ?? p.programs[0])) out.notes.push(`The quote is already for ${c.months} months.`);
      else push({ ...base, programId: named && p.programs.length > 1 ? named.id : null, kind: "term", months: c.months });
    } else if (c.kind === "price") {
      const cents = Math.round(c.amount * 100);
      if (!cents) {
        ask("What price is the customer asking for?");
        continue;
      }
      const target = mainPrice(p, named?.id ?? (p.programs.length === 1 ? p.programs[0].id : null));
      const list = pricesOf(p, named?.id ?? null);
      const to = (x: Charge): Move => ({ ...base, programId: x.programId, kind: "price", chargeId: x.id, cents });
      const option = (x: Charge) => ({ label: `${[p.programs.length > 1 || !x.step ? (p.programs.find((q) => q.id === x.programId)?.name ?? x.label) : "", stepOf(x)].filter(Boolean).join(", ").replace(/^./, (l) => l.toUpperCase())}, now ${priceText(x)}`, moves: [to(x)] });
      // "Can you do the first service for $400?" leaves the regular price alone.
      if (aboutInitial(words, c.currentTerm, cents)) {
        const first = initialOf(p, named?.id ?? null);
        if (first.length > 1) ask(`Which initial service should be ${usd(cents)}?`, first.slice(0, 5).map(option));
        else if (!first.length) ask(`There is no initial charge on the quote. Which price should be ${usd(cents)}?`, list.slice(0, 5).map(option));
        else if (first[0].cents === cents) out.notes.push(`The initial service is already ${usd(cents)}.`);
        else push(to(first[0]));
      } else if (!target) ask("Which price should change?");
      else if (!named && p.programs.length > 1) ask(`Which price should be ${usd(cents)}?`, list.slice(0, 5).map(option));
      else if (target.step) {
        // Each service of this rotation has its own price, so one amount can mean one of them or all.
        const steps = list.filter((x) => x.step);
        const each = c.amountPer === "visit" || c.amountPer === "not_stated";
        ask(each ? `The services of this rotation have different prices. Which one should be ${usd(cents)}?` : `The services of this rotation have different prices. What should each one cost?`, each ? [...steps.slice(0, 6).map(option), { label: `Every service ${usd(cents)}`, moves: steps.map((x) => ({ ...to(x), id: uid("move") })) }] : []);
      } else {
        const m = priceMove(p, target, cents, c.amountPer);
        if ("text" in m) ask(m.text, m.options.map((o) => ({ label: o.label, moves: [{ ...base, programId: target.programId, kind: "price", chargeId: target.id, cents: o.cents, note: o.note }] })));
        else if (m.cents === target.cents) out.notes.push(`The price is already ${priceText(target)}.`);
        else push({ ...base, programId: target.programId, kind: "price", chargeId: target.id, cents: m.cents, note: m.note });
      }
    } else if (c.kind === "discount") {
      const programId = named && p.programs.length > 1 ? named.id : null;
      // "20% off the first service" is an amount for that one.
      const first = INITIAL.test(c.currentTerm) ? initialOf(p, named?.id ?? null) : [];
      if (first.length === 1 && (c.percent || c.amount)) push({ ...base, programId: first[0].programId, kind: "price", chargeId: first[0].id, cents: Math.max(0, first[0].cents - (c.percent ? applyPct(first[0].cents, c.percent) : Math.round(c.amount * 100))) });
      else if (!pricesOf(p, programId).length) ask("Which price should the discount apply to?");
      else if (c.percent) push({ ...base, programId, kind: "discount", pct: c.percent });
      else if (c.amount) push({ ...base, programId, kind: "discount", cents: Math.round(c.amount * 100) });
      else ask("How much of a discount is the customer asking for?");
    } else if (c.kind === "waive_charge") {
      const phase = c.waived === "equipment" ? ("equipment" as const) : ("initial" as const);
      const charge = chargesOf(p).find((x) => x.phase === phase && x.unit === "once" && (!named || x.programId === named.id));
      if (c.waived === "none") ask("Which charge should be waived?");
      else if (!charge) out.notes.push(phase === "initial" ? "There is no setup charge to waive." : "There is no equipment charge to waive.");
      else push({ ...base, programId: charge.programId, kind: "waive", phase });
    } else if (c.kind === "add_work") {
      const pr = named ?? p.programs.find((x) => x.chargeType === "recurring") ?? p.programs[0];
      push({ ...base, programId: pr.id, kind: "work", text: sentence(c.work || c.words), minutes: null });
    } else if (c.kind === "remove_work") {
      if (tag && at) push({ ...base, programId: at.pr.id, kind: "count", device: at.route.key, count: 0 });
      else if (named && p.programs.length > 1) push({ ...base, programId: named.id, kind: "remove" });
      else ask("What exactly should come off the quote?");
    } else out.notes.push(`Also asked, with no effect on scope or price: “${words.slice(0, 160)}”`);
  }
  return out;
}

const sentence = (s: string) => {
  const t = cap(s.trim().replace(/\s+/g, " "));
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

type Per = NegotiationReadT["changes"][number]["amountPer"];
/** Put a requested amount into the unit the quote bills in. Ask when that would mean guessing. */
function priceMove(p: Proposal, c: Charge, cents: Cents, per: Per): { cents: Cents; note?: string } | { text: string; options: { label: string; cents: Cents; note?: string }[] } {
  const pr = p.programs.find((x) => x.id === c.programId);
  if (c.unit === "project" || c.unit === "once") return { cents };
  const months = pr ? termMonthsOf(pr, p.document.options.contractMonths) : 12;
  const perMonth = pr ? visitsPerCalendarMonth(pr.frequency) : null;
  const month = (): { cents: Cents; note: string } | null => (perMonth && cents % perMonth === 0 ? { cents: cents / perMonth, note: `${usd(cents)} a month is ${usd(cents / perMonth)} ${perService()} at ${perMonth} ${perMonth === 1 ? "visit" : "visits"} a month.` } : null);
  if (per === c.unit) return { cents };
  if (per === "month" && c.unit === "visit") {
    const m = month();
    return m ?? { text: `${usd(cents)} a month doesn’t divide evenly into visits. What should one visit cost?`, options: [] };
  }
  if (per === "visit" && c.unit === "month") return perMonth ? { cents: cents * perMonth, note: `${usd(cents)} ${perService()} is ${usd(cents * perMonth)} a month at ${perMonth} ${perMonth === 1 ? "visit" : "visits"} a month.` } : { text: `The quote bills by the month. What monthly price matches ${usd(cents)} ${perService()}?`, options: [] };
  if (per === "year" || per === "total") {
    const span = per === "year" ? 12 : months;
    const units = c.unit === "month" ? span : perMonth ? perMonth * span : null;
    if (!units) return { text: `How should ${usd(cents)} be billed per ${c.unit}?`, options: [] };
    const each = Math.floor(cents / units);
    return { cents: each, note: `${usd(cents)} ${per === "year" ? "a year" : `over ${span} months`} is ${usd(each)} per ${c.unit}${each * units === cents ? "" : `, or ${usd(each * units)} in all`}.` };
  }
  // No unit given: near today's price it can only mean the same unit.
  if (cents > c.cents * 0.4 && cents < c.cents * 1.6) return { cents, note: `${usd(cents)} was read as ${UNIT_LABEL[c.unit]}, like today’s price.` };
  const m = c.unit === "visit" ? month() : null;
  return { text: `Is ${usd(cents)} the price ${UNIT_LABEL[c.unit]}?`, options: [{ label: `Yes, ${UNIT_LABEL[c.unit]}`, cents }, ...(m ? [{ label: "No, per month", ...m }] : [])] };
}

/** Work the document describes but the quote doesn't have, as moves, so it can be priced before anyone decides. */
export function movesFromFinding(p: Proposal, f: Finding): Move[] {
  const s = f.scope;
  if (!s) return [];
  const words = f.sentence ?? "";
  const pool = p.programs.filter((x) => !f.programId || x.id === f.programId).flatMap((pr) => routesOf(pr).map((route) => ({ pr, route })));
  const at = s.device ? pool.find((x) => x.route.key === s.device) : [...pool].sort((a, b) => b.route.total - a.route.total)[0];
  const base = { id: uid("move"), words };
  if (s.frequency) return [{ ...base, programId: f.programId ?? p.programs.find((x) => x.chargeType === "recurring")?.id ?? p.programs[0].id, kind: "frequency", frequency: s.frequency }];
  if (s.perVisit != null && at) return [{ ...base, programId: at.pr.id, kind: "coverage", device: at.route.key, perVisit: s.perVisit === "all" || s.perVisit >= at.route.total ? null : s.perVisit }];
  if (s.total != null) return at ? [{ ...base, programId: at.pr.id, kind: "count", device: at.route.key, count: s.total }] : [{ ...base, programId: f.programId ?? p.programs[0].id, kind: "add", device: s.device ?? "station", count: s.total, status: "new" }];
  return words ? [{ ...base, programId: f.programId ?? p.programs[0].id, kind: "work", text: sentence(words), minutes: null }] : [];
}

// ───────────────────────── What a move changes, in words ─────────────────────────

export interface MoveText {
  label: string;
  from: string;
  to: string;
  /** The current term, as the customer was told. */
  current: string;
}

export function describe(p: Proposal, m: Move): MoveText {
  const pr = p.programs.find((x) => x.id === m.programId) ?? p.programs[0];
  const lines = scopeOf(p, pr).lines;
  const covers = lines.find((l) => l.role === "coverage" || l.role === "devices" || l.role === "install")?.text ?? "";
  const main = lines.find((l) => l.role === "coverage")?.text ?? covers;
  const route = "device" in m ? routeOf(p, m.programId, m.device) : null;
  switch (m.kind) {
    case "coverage":
      return { label: `${cap(route?.short ?? "Devices")} checked at each visit`, from: route ? (route.coverage.rotates ? `${num(Math.round(route.coverage.perVisit))} of ${num(route.total)}` : `All ${num(route.total)}`) : "", to: m.perVisit == null ? `All ${num(route?.total ?? 0)}` : `${num(m.perVisit)} of ${num(route?.total ?? 0)}`, current: main };
    case "count":
      return { label: cap(route?.noun ?? deviceNoun(m.device, 2)), from: num(route?.total ?? 0), to: m.count ? num(m.count) : "None", current: covers };
    case "add":
      return { label: `${m.status === "replacement" ? "Replacement" : m.status === "new" ? "New" : "More"} ${deviceNoun(m.device, 2)}`, from: route ? `${num(route.total)} on the quote` : "None", to: `${num(m.count)} more`, current: covers };
    case "status":
      return { label: cap(route?.noun ?? "Devices"), from: route?.added ? "New" : route?.replaced ? "Replaced" : "Already on site", to: m.status === "existing" ? "Already on site" : m.status === "new" ? "New" : "Replaced", current: covers };
    case "frequency":
      return { label: "Schedule", from: frequencyLabel(pr.frequency), to: frequencyLabel(m.frequency), current: timingOf(p, pr) };
    case "term": {
      const now = termMonthsOf(pr, p.document.options.contractMonths);
      return { label: "Length of the agreement", from: `${now} months`, to: `${m.months} months`, current: statedTerm(p, pr) ? timingOf(p, pr) : `${now} months is used for planning. The quote doesn’t state a length.` };
    }
    case "price": {
      const c = chargesOf(p).find((x) => x.id === m.chargeId);
      return { label: c?.phase === "initial" && c.unit === "once" ? (planOf(pr) ? "Initial service" : "Setup charge") : c?.phase === "extra" ? c.label : c?.step ? `Price of ${stepOf(c)}` : "Price", from: c ? priceText(c) : "", to: c ? priceText({ ...c, cents: m.cents }) : usd(m.cents), current: c ? priceText(c) : "" };
    }
    case "discount": {
      const all = pricesOf(p, m.programId);
      const off = m.pct ? `${m.pct}% off` : `${usd(m.cents ?? 0)} off`;
      return all.length === 1 ? { label: "Price", from: priceText(all[0]), to: `${priceText({ ...all[0], cents: reduced(all[0], m) })} (${off})`, current: priceText(all[0]) } : { label: "All service prices", from: "As quoted", to: off, current: all.map(priceText).join(", ") };
    }
    case "waive": {
      const c = chargesOf(p).find((x) => x.phase === m.phase && x.programId === m.programId);
      return { label: m.phase === "initial" ? (planOf(pr) ? "Initial service" : "Setup charge") : "Equipment charge", from: c ? priceText(c) : "", to: "Waived", current: c ? priceText(c) : "" };
    }
    case "work":
      return { label: "Added work", from: "Not included", to: m.text, current: main };
    case "remove":
      return { label: pr.name, from: "Included", to: "Taken off", current: timingOf(p, pr) };
  }
}

const reduced = (c: Charge, m: MoveOf<"discount">) => Math.max(0, c.cents - (m.pct ? applyPct(c.cents, m.pct) : (m.cents ?? 0)));

// ───────────────────────── Moves → quote ─────────────────────────

const ORDER: Move["kind"][] = ["remove", "status", "count", "add", "frequency", "term", "coverage", "work", "waive", "discount", "price"];

/** Apply moves through the ledger of accepted terms. Used on a copy for every option, and once for the one that is chosen. */
export function applyMoves(p: Proposal, moves: Move[], catalog: EquipmentItem[]): void {
  const was = dealNow(p);
  const tied = p.programs.filter(followsRegular).map((pr) => ({ id: pr.id, cents: priceProgram(p, pr).initial.finalCents }));
  for (const m of [...moves].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))) {
    const text = describe(p, m);
    const by = { origin: "negotiation" as const, source: `Agreed change. ${text.label}: ${text.to.replace(/\.$/, "")}.` };
    const pr = p.programs.find((x) => x.id === m.programId) ?? p.programs[0];
    const line = "device" in m ? pr.equipment.find((e) => e.quantity > 0 && deviceTag(e) === m.device) : undefined;
    if (m.kind === "coverage") addTerm(p, { ...by, kind: "coverage", programId: pr.id, state: "confirmed", device: m.device, ...(m.perVisit == null ? { share: 1 } : { count: m.perVisit }) });
    else if (m.kind === "count" && line) correct(p, { programId: pr.id, refId: line.id }, { edit: "count", value: m.count }, by);
    else if (m.kind === "status" && line) correct(p, { programId: pr.id, refId: line.id }, { edit: "status", status: m.status }, by);
    else if (m.kind === "add") {
      // The devices already there are stated first, or a new count would replace them.
      const same = pr.equipment.filter((e) => deviceTag(e) === m.device && e.quantity > 0);
      for (const e of same) if (!termsOf(p).some((t) => t.kind === "devices" && t.programId === pr.id && (t.refId ? t.refId === e.id : t.device === m.device && (t.status ?? e.status) === e.status))) addTerm(p, { origin: "default", source: "", kind: "devices", programId: pr.id, state: "confirmed", device: m.device, count: e.quantity, status: e.status ?? "existing", refId: e.id });
      const already = same.filter((e) => e.status === m.status).reduce((n, e) => n + e.quantity, 0);
      const known = new Set(pr.equipment.map((e) => e.id));
      const t = addTerm(p, { ...by, kind: "devices", programId: pr.id, state: "confirmed", device: m.device, count: already + m.count, status: m.status });
      writeTerms(p, catalog);
      // A stable id, so a purchase cost entered while comparing still belongs to these devices afterwards.
      const fresh = pr.equipment.find((e) => !known.has(e.id) && deviceTag(e) === m.device);
      if (fresh) for (const x of termsOf(p)) if (x.refId === fresh.id || x === t) x.refId = m.id;
      if (fresh) fresh.id = m.id;
    } else if (m.kind === "frequency") correct(p, { programId: pr.id }, { edit: "cadence", frequency: m.frequency }, by);
    else if (m.kind === "term") {
      if (m.programId) correct(p, { programId: pr.id }, { edit: "months", value: m.months }, by);
      else {
        for (const x of p.programs) if (x.termMonths) correct(p, { programId: x.id }, { edit: "months", value: m.months }, by);
        correct(p, { programId: null }, { edit: "months", value: m.months }, by);
      }
    } else if (m.kind === "work") {
      const t = addTerm(p, { ...by, kind: "instruction", programId: pr.id, state: "confirmed", text: m.text });
      t.id = m.id;
    } else if (m.kind === "waive") {
      if (m.phase === "initial") correct(p, { programId: pr.id }, { edit: "setup", cents: 0, state: "waived" }, by);
      else addTerm(p, { ...by, kind: "equipment_fee", programId: pr.id, state: "waived", cents: 0 });
    } else if (m.kind === "remove" && p.programs.length > 1) removeProgram(p, pr.id, by);
    else if (m.kind === "discount") for (const c of pricesOf(p, m.programId)) setPrice(p, c, reduced(c, m), by);
    else if (m.kind === "price") {
      const c = chargesOf(p).find((x) => x.id === m.chargeId);
      if (c) setPrice(p, c, m.cents, by);
    }
  }
  writeTerms(p, catalog);
  // A monthly price has no price per service to multiply. An initial service that followed one keeps the amount it had.
  for (const { id, cents } of tied) {
    const pr = p.programs.find((x) => x.id === id);
    if (cents && pr && followsRegular(pr) && priceProgram(p, pr).initial.finalCents == null) correct(p, { programId: id }, { edit: "setup", cents }, { origin: "negotiation", source: `The initial service stays ${formatMoney(cents)}.` });
  }
  // The amount was agreed with the time in view. Asking again whether the calculated price should replace it would undo the deal.
  for (const m of moves) {
    const pr = m.kind === "price" ? p.programs.find((x) => m.chargeId.startsWith(`${x.id}:`)) : undefined;
    if (pr) keepPrice(p, pr);
  }
  dropOutdated(was, p);
}

function setPrice(p: Proposal, c: Charge, cents: Cents, by: { origin: "negotiation"; source: string }) {
  const note = { ...by, source: `Agreed price: ${priceText({ ...c, cents })}.` };
  const at = { programId: c.programId, refId: c.phase === "recurring" ? "recurring" : "initial" };
  const own = c.step && p.programs.find((x) => x.id === c.programId);
  if (own) setStep(p, own, c.step!.index, cents, note.source);
  else if (c.lineId) addTerm(p, { ...note, kind: "price", programId: c.programId, state: "confirmed", phase: "charge", cents, unit: c.unit, text: c.label, refId: c.lineId });
  else if (c.phase === "recurring") correct(p, at, { edit: "money", cents, unit: c.unit === "month" ? "month" : "visit" }, note);
  else if (c.unit === "project") correct(p, at, { edit: "money", cents }, note);
  else correct(p, at, { edit: "setup", cents }, note);
}

/** Time for agreed extra work travels with the move until the change is applied. */
export function costsWith(costs: Costs, moves: Move[]): Costs {
  const work = moves.filter((m): m is Move & MoveOf<"work"> => m.kind === "work" && m.minutes != null);
  return work.length ? { ...costs, work: { ...costs.work, ...Object.fromEntries(work.map((m) => [m.id, m.minutes!])) } } : costs;
}
