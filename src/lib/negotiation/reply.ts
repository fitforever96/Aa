import type { Proposal, ServiceProgram } from "../types";
import { normalizeNumberWords } from "../commands/parse";
import { numbersIn } from "../composer/facts";
import { fewer } from "../desktop/coverage";
import { onDesktop, perService } from "../desktop/scope";
import { chargesOf } from "../quote/charges";
import { leakIn, quoteFacts, sentenceConflict } from "../quote/match";
import { deviceNoun } from "../quote/ledger";
import { splitSentences } from "../quote/read";
import { routesOf } from "../quote/understood";
import { cadencePhrase, feesNote, offerFor, saleExclusions, scopeOf } from "../writer/scope";
import { priceText, routeOf, type Move } from "./moves";
import type { Comparison, Path, PathId, PathPrice } from "./options";

/** What the app puts in place of a price Claude is not given. */
export const PRICE = "[PRICE]";
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const num = (n: number) => n.toLocaleString("en-US");
const and = (a: string[]) => (a.length < 2 ? (a[0] ?? "") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

/**
 * The quote as the customer sees it, one line per term. This is all Claude gets to read a request
 * or to write a reply. `hidden` prices are written as [PRICE].
 */
export function customerTerms(p: Proposal, opts: { handles?: boolean; hidden?: Set<string> } = {}): string[] {
  const charges = chargesOf(p);
  const out = p.programs.flatMap((pr, i) => {
    const s = scopeOf(p, pr);
    const name = opts.handles ? `p${i} ${pr.name}` : p.programs.length > 1 ? pr.name : "";
    const lead = name ? `${name}: ` : "";
    return [
      `${lead}${s.timing}`,
      ...s.lines.map((l) => `${lead}${l.text}`),
      ...(s.lines.length ? [] : [`${lead}${offerFor({ ...p, programs: [pr] })}`]),
      ...charges.filter((c) => c.programId === pr.id && !opts.hidden?.has(c.id)).map((c) => `${lead}${c.label}: ${priceText(c)}`),
    ];
  });
  if (opts.hidden?.size) out.push(`Price: ${PRICE}`);
  for (const c of charges) if (c.phase === "option") out.push(`Optional: ${c.label}, ${priceText(c)}`);
  const fees = feesNote(p);
  if (fees) out.push(fees);
  out.push(...saleExclusions(p));
  return out;
}

/** The terms of one option for Claude: a price that differs from today's is left as [PRICE]. */
export const optionTerms = (x: Path) => customerTerms(x.proposal, { hidden: new Set(x.prices.filter((c) => c.changed).map((c) => c.id)) });

/**
 * "$750 per visit", or "$308.75 per visit for Rodent Service and $294.50 per month for Fly Light Service".
 * An initial service comes after the price it belongs to: "$450 per service, with a one-time initial service of $900".
 */
const say = (list: PathPrice[]): string => {
  const first = list.filter((c) => c.unit === "once" && c.id.endsWith(":initial"));
  const rest = list.filter((c) => !first.includes(c));
  if (!first.length || !rest.length) return list.length === 1 ? list[0].text : and(list.map((c) => `${c.text} for ${c.say}`));
  const each = first.map((c) => `a one-time initial service of ${dollars(c.cents)}${first.length > 1 ? ` for ${c.say}` : ""}`);
  return `${say(rest)}, with ${and(each)}`;
};
/** The prices an option is about: the ones it changes, or every price when none change. */
export const pricesOfPath = (x: Path): PathPrice[] => (x.prices.some((c) => c.changed) ? x.prices.filter((c) => c.changed) : x.prices);
export const priceOf = (x: Path): string => say(pricesOfPath(x));

/** Put the approved price in, once, without repeating its unit. */
export const fillPrice = (text: string, x: Path): string =>
  text
    .replace(/\[\s*PRICE\s*\](?:\s+(?:per|a|each)\s+(?:visit|month|service)|\s+one time|\s+for the (?:project|job))?/gi, () => priceOf(x))
    .replace(/[ \t]{2,}/g, " ")
    .trim();

// ───────────────────────── The app's own wording ─────────────────────────

/** What one service does, after "we can": "inspect 60 stations at the first visit each month and the remaining 60 at the second visit". */
function work(p: Proposal, pr: ServiceProgram): string {
  const s = scopeOf(p, pr);
  const full = routesOf(pr).filter((r) => !r.coverage.rotates && !s.once);
  if (full.length && full.length === s.routes.length) return and(full.map((r) => `inspect all ${num(r.total)} ${r.noun} at every visit`));
  const lines = s.lines.filter((l) => l.role === "coverage" || (s.once && (l.role === "install" || l.role === "devices")));
  if (lines.length) return and(lines.map((l) => lower(l.text.replace(/^We will /, "").replace(/ at agreed (?:exterior|interior) locations/, "").replace(/\.$/, ""))));
  return `provide ${pr.name}, ${lower(s.timing)}`;
}

/** One change as something the rep can offer: "move to weekly service". */
function offer(p: Proposal, next: Proposal, m: Move): string {
  const pr = next.programs.find((x) => x.id === m.programId) ?? next.programs[0];
  const was = p.programs.find((x) => x.id === m.programId) ?? p.programs[0];
  const route = "device" in m ? (routeOf(next, m.programId, m.device) ?? routeOf(p, m.programId, m.device)) : null;
  switch (m.kind) {
    case "coverage":
      return work(next, pr);
    case "count":
      return m.count ? (pr.chargeType === "one_time" ? work(next, pr) : `cover ${num(m.count)} ${route?.noun ?? "devices"}`) : `take the ${route?.noun ?? "devices"} off`;
    case "add":
      return `add ${num(m.count)} ${m.status === "new" ? "new " : m.status === "replacement" ? "replacement " : ""}${deviceNoun(m.device, m.count)}`;
    case "status":
      return m.status === "existing" ? `service the ${route?.noun ?? "devices"} already on site` : `${m.status === "new" ? "install new" : "replace the"} ${route?.noun ?? "devices"}`;
    case "frequency":
      return `move to ${lower(cadencePhrase(pr))}`;
    case "term":
      return `set the agreement at ${m.months} months`;
    case "waive":
      return `waive the ${m.phase === "initial" ? "setup" : "equipment"} charge`;
    case "work":
      return lower(m.text.replace(/[.\s]+$/, ""));
    case "remove":
      return `take ${was.name} off`;
    default:
      return "";
  }
}

/** A sentence with its price: " … for $750 per visit." A long route or several prices get a sentence of their own. */
const priced = (does: string, list: PathPrice[]) =>
  list.length !== 1 || /, rotating /.test(does) ? `${does}. The ${list.length === 1 ? "price is" : "prices are"} ${say(list)}.` : `${does} for ${list[0].unit === "project" ? `a total of ${list[0].text.replace(/ for the project$/, "")}` : list[0].text}.`;

/** A correct, plain reply made from the quote. Used until Claude has written one, and when an answer can't be used. */
export function draftReply(c: Comparison, id: PathId): string {
  const x = id === "keep" ? c.keep : id === "accept" ? c.accept : c.counter;
  if (!x) return "";
  const asked = c.accept.moves;
  const touched = [...new Set(asked.map((m) => m.programId).filter(Boolean))];
  const p = c.keep.proposal;
  const about = p.programs.filter((pr) => !touched.length || touched.includes(pr.id));
  const once = about.every((pr) => pr.chargeType === "one_time");
  const own = (list: PathPrice[]) => {
    const ids = new Set([...pricesOfPath(c.counter ?? c.accept), ...pricesOfPath(c.accept)].map((y) => y.id));
    const mine = list.filter((y) => about.some((pr) => y.id.startsWith(`${pr.id}:`)) && (ids.has(y.id) || !c.accept.prices.some((z) => z.changed)));
    return mine.length ? mine : list;
  };
  const today = own(c.keep.prices);
  const now = about.length > 1 ? "" : work(p, about[0]);

  if (id === "keep") {
    const close = `We can ${once ? "go ahead" : "continue"} on these terms if that works for your team.`;
    if (!now) return `The current prices are ${say(today)}. They cover everything in the proposal. ${close}`;
    const cycle = routesOf(about[0]).find((r) => r.coverage.rotates && !/visits$/.test(r.coverage.cycle));
    const covers = cycle ? `, so every ${cycle.short.replace(/s$/, "")} is covered ${cycle.coverage.cycle}` : "";
    const fees = once ? ` ${feesNote(p)}` : "";
    return today.length === 1 && !once ? `At ${today[0].text}, we ${now}${covers}. ${close}` : `The current ${today.length === 1 ? "price is" : "prices are"} ${say(today)}. We will ${now}${covers}.${fees} ${close}`;
  }

  const does = and(x.moves.map((m) => offer(p, x.proposal, m)).filter(Boolean));
  // The route, when the change alone doesn't say how the devices are covered.
  const lines = (q: Proposal) => q.programs.flatMap((pr) => scopeOf(q, pr).lines.filter((l) => l.role === "coverage" && routesOf(pr).some((r) => r.coverage.rotates)).map((l) => l.text));
  const detail = x.moves.some((m) => m.kind === "coverage") ? "" : lines(x.proposal).filter((l) => !lines(p).includes(l)).join(" ");
  const price = pricesOfPath(x).filter((y) => x.prices.some((z) => z.changed) || own(x.prices).some((z) => z.id === y.id));
  const same = once ? "do the same work" : "keep the same service";
  const back = now ? `If you prefer the ${once ? "original plan" : "current arrangement"}, we can ${priced(`${once ? "" : "continue to "}${now}`, today)}` : "";
  const waives = x.moves.some((m) => m.kind === "waive") && !x.prices.some((y) => y.changed);

  if (id === "accept") return [`Yes, we can ${waives ? `${does}.` : priced(does || same, price)}`, detail, "Everything else in the proposal stays the same."].filter(Boolean).join(" ");
  if (c.counter!.mode === "work") return [`We can meet ${say(price)} if we ${does}.`, back, "Which works better for your team?"].filter(Boolean).join(" ");
  if (!does) return `We can ${priced(`offer the same ${once ? "work" : "service"}`, price)}${now ? ` That still means we ${now}.` : ""} Does that work for your team?`;
  return [`We can ${priced(does, price)}`, detail, back, "Which works better for your team?"].filter(Boolean).join(" ");
}

// ───────────────────────── Checking a reply before it is offered ─────────────────────────

const PROMISE = /\b(?:guarantee[ds]?|same[- ]day|within \d+ (?:hours?|minutes?)|immediate(?:ly)?|right away|eradicat\w+|eliminat\w+|has been (?:approved|updated|changed)|is (?:now )?approved)\b/i;
const UNIT = /^\s*(?:(?:per|a|each) (visit|month)\b|\/\s*(visit|month|mo)\b|(monthly)\b)/i;
/** On the desktop the same price is said "per service". */
const afterAmount = (t: string) => (onDesktop() ? t.replace(/^(\s*(?:per|a|each) |\s*\/\s*)(?:completed )?service\b/i, "$1visit") : t);
/** Every amount with the unit written right after it, if there is one. */
const amounts = (t: string) =>
  [...t.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)].map((m) => {
    const unit = UNIT.exec(afterAmount(t.slice(m.index! + m[0].length)));
    return { cents: Math.round(Number(m[1].replace(/,/g, "")) * 100), unit: unit ? (/^visit$/i.test(unit[1] ?? unit[2] ?? "") ? "visit" : "month") : null };
  });
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0 })}`;

export interface Issue {
  /** For the rep. */
  say: string;
  /** For Claude, when it is asked to fix its own wording. Never names a new price or an internal figure. */
  fix: string;
}

/**
 * Anything in a reply that the option doesn't support, or that must never leave the app. The same
 * check runs on Claude's wording and on what the rep typed.
 */
export function replyIssues(text: string, x: Path, keep: Path, message: string): Issue[] {
  const out = new Map<string, Issue>();
  // A new price stays out of what goes back to Claude, also inside a sentence quoted from its own reply.
  const veil = (t: string) => pricesOfPath(x).filter((c) => c.changed).reduce((a, c) => a.replaceAll(c.text, PRICE).replaceAll(dollars(c.cents), PRICE), t);
  const add = (say: string, fix: string) => void out.set(say, { say, fix: veil(fix) });
  if (/\[\s*PRICE\s*\]/i.test(text)) add("The price is missing.", `Write ${PRICE} only for the price of this option.`);
  const known = [...x.prices, ...keep.prices];
  const found = amounts(text);
  for (const a of found) {
    const hits = known.filter((c) => c.cents === a.cents);
    if (!hits.length) add(`${dollars(a.cents)} isn’t a price in this option.`, `Write no amount other than a current price and ${PRICE}.`);
    else if (a.unit && !hits.some((c) => c.unit === a.unit)) add(`${dollars(a.cents)} isn’t charged ${a.unit === "visit" ? perService() : "per month"}.`, "Write each price with the unit it has in the terms.");
  }
  const changed = x.prices.filter((c) => c.changed);
  if (changed.length && !changed.some((c) => found.some((a) => a.cents === c.cents))) add(`It doesn’t give the new price of ${priceOf(x)}.`, `Write ${PRICE} exactly once.`);
  // Less coverage is part of the offer, so the customer has to read it before they agree.
  const less = onDesktop() ? fewer(keep.proposal, x.proposal) : null;
  if (less && !new RegExp(`\\b${less.each}\\b`).test(normalizeNumberWords(text))) add(`It doesn’t say that only ${num(less.each)} of ${num(less.total)} would be checked at each service.`, `Say that ${num(less.each)} of the ${num(less.total)} are checked at each service, and how long it takes until every one was checked.`);
  const inside = leakIn(x.proposal, text);
  if (inside) add(`“${inside}” is internal and shouldn’t go to the customer.`, `Leave out “${inside}”.`);
  const terms = [...customerTerms(x.proposal), ...customerTerms(keep.proposal)];
  const promise = PROMISE.exec(text)?.[0];
  if (promise && !terms.some((t) => t.toLowerCase().includes(promise.toLowerCase()))) add(`“${promise}” promises something the quote doesn’t.`, `Leave out “${promise}”.`);
  // A sentence may describe this option or today's terms, but nothing that is neither.
  const [mine, theirs] = [quoteFacts(x.proposal), quoteFacts(keep.proposal)];
  const numbers = new Set([...numbersIn([...terms, message].join("\n")), 1, 2]);
  for (const s of splitSentences(text)) {
    const c = sentenceConflict(mine, s);
    if (c && sentenceConflict(theirs, s) && !["price", "unit", "leak"].includes(c.kind)) add(c.consequence, `This sentence doesn’t match the terms of the option: “${s.slice(0, 200)}”`);
    const odd = numbersIn(s.replace(/\$\s?\d[\d,.]*/g, "")).find((n) => !numbers.has(n));
    if (odd != null) add(`${num(odd)} isn’t in this option or the current terms.`, `Leave out the number ${num(odd)}.`);
  }
  return [...out.values()];
}
export const replyProblems = (text: string, x: Path, keep: Path, message: string): string[] => replyIssues(text, x, keep, message).map((i) => i.say);
