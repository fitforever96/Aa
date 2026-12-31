import { approvalState } from "../actions";
import { visitsPerCalendarMonth } from "../engine/coverage";
import { ANY_DEVICE } from "../quote/devices";
import { termsOf } from "../quote/ledger";
import { placesIn } from "../quote/moved";
import { readFacts, splitEvidence, splitSentences } from "../quote/read";
import { wasSeen } from "../quote/seen";
import { routesOf, type Route } from "../quote/understood";
import { storyText } from "../qc";
import { storyOf } from "../story/resolve";
import type { Proposal, QuoteTerm, ServiceProgram } from "../types";
import { asSentence, capital } from "../writer/text";
import { scopeOf } from "../writer/scope";
import { areasText, doorRound, doorsOf, planOf } from "../engine/labor";
import { doorNoun } from "../quote/labor";
import { handoffState } from "./store";

/**
 * The work as the branch does it: one action for each place or route, in the order it is done. Everything
 * comes from the rep's own words and the quote. What was reported stays a report, a promise is listed only
 * when somebody made it, and whatever nobody said is an open question somewhere else.
 */
export interface Task {
  id: string;
  /** Where, or what: "Dock 4", "Route A". */
  title: string;
  /** "Both services", "First service each month". */
  when: string;
  action: string;
  /** What is known about the place: reported by the customer, or seen by the rep. */
  known: { text: string; seen: boolean }[];
}
export interface Commitment {
  text: string;
  /** The rep's exact words. */
  source: string;
  report: boolean;
}
export interface TaskPlan {
  tasks: Task[];
  /** Once, before the route starts. */
  start: Task[];
  commitments: Commitment[];
}

const num = (n: number) => n.toLocaleString("en-US");
const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
const NOT = /\b(?:not|never|don't|doesn't|no longer|stop|without|instead of|rather than)\b/i;

// ───────────────────────── Places that are checked every time ─────────────────────────

const LOOK = "(?:check|inspect|look at|look over|go over|walk|cover|watch|monitor|service|visit)";
const LOOKED = "(?:checked|inspected|looked at|walked|covered|watched|monitored|serviced|visited)";
const TIMES = "(?:(?:on|at|during|in)\\s+(both|each|every|all)\\s+(?:of\\s+(?:the|our)\\s+)?(?:[a-z]+\\s+)?(?:services?|visits?|trips?|stops?|rounds?|inspections?)|(every|each) time)";
const PLACE = "(?:the\\s+)?([A-Za-z][^.;:,]{1,48}?)";
const CHECKS = [new RegExp(`\\b${LOOK}\\s+${PLACE}\\s+${TIMES}\\b`, "i"), new RegExp(`(?:^|[;,]\\s*|\\band\\s+)${PLACE}\\s+(?:is|are|gets?|(?:has|have|needs?) to be|(?:must|should|will) be)\\s+${LOOKED}\\s+${TIMES}\\b`, "i")];
const FIRST = new RegExp(`\\b${TIMES},?\\s+(?:(?:we|please|the technician)\\s+)?(?:will\\s+)?${LOOK}\\s+${PLACE}(?=[.;,]|$)`, "i");
/** "All of them", "each station", "the route": coverage, and not one place. */
const NO_PLACE = new RegExp(`\\b(?:${ANY_DEVICE}|routes?|groups?|them|it|everything|half|all|each|every|whole|site|building|account|customer|\\d+ (?:per|of|at))\\b`, "i");
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/^(?:the|their|your)\s+/, "")
    .replace(/\s+(?:too|as well|also)$/, "")
    .replace(/s\b/g, "")
    .trim();

interface Check {
  place: string;
  both: boolean;
}
export function siteCheck(sentence: string): Check | null {
  for (const re of CHECKS) {
    const m = re.exec(sentence);
    if (m && !NO_PLACE.test(m[1])) return { place: tidy(m[1]), both: /both/i.test(m[2] ?? "") };
  }
  const m = FIRST.exec(sentence);
  return m && !NO_PLACE.test(m[3]) ? { place: tidy(m[3]), both: /both/i.test(m[1] ?? "") } : null;
}
const tidy = (s: string) => capital(s.replace(/\s+(?:too|as well|also)$/i, "").trim());

/** Everything the rep decided, in the order it was said. A customer's message that was pasted in is no decision. */
function directions(p: Proposal): string[] {
  const chat = (p.chat ?? []).filter((t) => t.role === "user").flatMap((t) => splitSentences(splitEvidence(t.text).directions));
  const terms = termsOf(p)
    .filter((t) => t.kind === "instruction" || t.kind === "record")
    .flatMap((t) => [t.source, t.text ?? ""]);
  return [...new Set([...chat, ...terms].map((x) => x.trim()).filter(Boolean))];
}
function checksOf(said: string[]): Check[] {
  const out = new Map<string, Check>();
  for (const s of said) {
    const c = siteCheck(s);
    // "Both services" and "every service" are the same here. The rep's own word for it is kept.
    if (c && !NOT.test(s)) out.set(plain(c.place), { ...c, both: c.both || !!out.get(plain(c.place))?.both });
    // "Don't check Dock 4 any more": what was said last counts.
    else if (NOT.test(s)) for (const [key, x] of out) if (s.toLowerCase().includes(x.place.toLowerCase())) out.delete(key);
  }
  return [...out.values()];
}

// ───────────────────────── Where something was reported or seen ─────────────────────────

const NEAR = /\b(?:near|at|in|around|by|along|inside|outside|behind|under|beside|next to|close to)\s+(?:the\s+|their\s+|one of the\s+)?([a-z][\w'-]*(?:\s+[a-z][\w'-]*){0,2}?)(?=\s+(?:after|before|during|when|while|where|that|which|is|are|was|were|on|and|overnight|at|this|last|every|since|for|in|by|near)\b|[.,;]|$)/gi;
const NO_WHERE = /^(?:night|morning|evening|afternoon|noon|once|least|times?|staff|tenants?|employees?|the|a|an|all|both|each|every|general|particular|site|once)\b/i;
export function placeIn(text: string, names: string[] = []): string | null {
  const own = (x: string) => names.some((n) => n && n.toLowerCase().includes(x.toLowerCase()));
  const numbered = placesIn(text).find((x) => !x.listed && !own(x.said));
  if (numbered) return capital(numbered.said);
  for (const m of text.matchAll(NEAR)) if (!NO_WHERE.test(m[1]) && !own(m[1])) return capital(m[1]);
  return null;
}

// ───────────────────────── Routes ─────────────────────────

/** "Alternating routes A and B": the names the rep gave the groups, when there is one for each. */
export function routeNames(said: string[], n: number): string[] | null {
  for (const s of said) {
    const list = /\b(routes?|groups?|sections?|zones?)\s+((?:[A-Z]|\d{1,2})\b(?:\s*(?:,|and|&|\/)\s*(?:(?:and|routes?|groups?)\s+)?(?:[A-Z]|\d{1,2})\b)+)/.exec(s);
    const word = capital((list?.[1] ?? "").replace(/s$/i, ""));
    const names = list ? [...list[2].matchAll(/\b(?:[A-Z]|\d{1,2})\b/g)].map((m) => `${word} ${m[0]}`) : [];
    if (names.length === n) return names;
  }
  const each = [...new Set(said.flatMap((s) => [...s.matchAll(/\b([Rr]oute|[Gg]roup)\s+([A-Z]|\d{1,2})\b/g)].map((m) => `${capital(m[1])} ${m[2]}`)))];
  return each.length === n ? each : null;
}

function routeTasks(pr: ServiceProgram, r: Route, names: string[] | null): Task[] {
  const { groups, rotates, twice } = r.coverage;
  if (!rotates) return [{ id: `${pr.id}:${r.key}`, title: capital(r.noun), when: "Every service", action: `Inspect and service all ${num(r.total)}.`, known: [] }];
  const perMonth = visitsPerCalendarMonth(pr.frequency);
  const label = (i: number) => (perMonth === groups.length && i < ORDINAL.length ? `${ORDINAL[i]} service each month` : `Service ${i + 1} of ${groups.length}`);
  if (groups.length > ORDINAL.length) return [{ id: `${pr.id}:${r.key}`, title: `${capital(r.short)} in ${num(groups.length)} groups`, when: "One group at each service", action: `Inspect ${num(Math.round(r.coverage.perVisit))} ${r.noun}, a different group each time.`, known: [] }];
  return groups.map((n, i) => ({ id: `${pr.id}:${r.key}:${i}`, title: names?.[i] ?? `${ORDINAL[i]} group`, when: label(i), action: `Inspect ${i && !twice ? (groups.length === 2 ? "the other " : "the next ") : ""}${num(n)} ${r.noun}.`, known: [] }));
}

/** The apartments that were sold for each service or for the job, and the common areas that belong to it. */
function unitTasks(p: Proposal, pr: ServiceProgram): Task[] {
  const plan = planOf(pr);
  const once = pr.chargeType === "one_time";
  const doors = plan && pr.apartmentsPerVisit ? doorsOf(pr) : null;
  const total = p.property.apartmentCount;
  const noun = (n: number) => doorNoun(p, n);
  const perMonth = visitsPerCalendarMonth(pr.frequency);
  const out: Task[] = (doors ?? []).map((n, i, all) => ({
    id: `${pr.id}:doors:${i}`,
    title: capital(noun(2)),
    when: once ? "On the job" : all.length < 2 ? "Every service" : perMonth === all.length && i < ORDINAL.length ? `${ORDINAL[i]} service each month` : `Service ${i + 1} of ${all.length}`,
    action: total && n >= total ? `Service all ${num(total)} ${noun(total)}.` : `Service ${num(n)}${total ? ` of the ${num(total)}` : ""} ${noun(total ? 2 : n)}${once ? "" : ", the next ones in the rotation"}.`,
    known: [],
  }));
  if (plan?.areas.list.length) out.push({ id: `${pr.id}:areas`, title: "Common areas", when: once ? "On the job" : "Every service", action: `Service the ${areasText(plan.areas.list)}.`, known: [] });
  return out;
}

// ───────────────────────── Promises ─────────────────────────

/** Words that promise a report, a record or a message, and not work on site. */
const REPORTS = /\b(?:report|document|record|log|summar|send|e-?mail|share|photo|note|write|notify|trend|map)\w*\b/i;
const WILL = /\b(?:we|orkin)(?:\s+will|[’']ll|\s+(?:are|is)\s+going\s+to)\s+(?!not\b)/i;
/** What can be promised besides the service itself. */
const BESIDES = /\b(?:go over|review|compare|discuss|meet|call|follow up|present|summar\w*|report|document|record|log|send|e-?mail|share|notify|tell|photo\w*|train|provide)\b/i;
/** "Inspecting 40 at each service so all 80 are checked monthly" is the route itself, and the route has its own tasks. */
const isRoute = (s: string) => !REPORTS.test(s) && readFacts(s, "document").some((f) => f.kind === "coverage" || f.kind === "cover_all");
const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}|\d+/g) ?? []);
/** How much of the shorter sentence is in the other one. */
const alike = (a: string, b: string) => {
  const [x, y] = [tokens(a), tokens(b)];
  return [...x].filter((w) => y.has(w)).length / Math.max(1, Math.min(x.size, y.size));
};

/**
 * "Add one sentence: we will go over the findings after 60 days." The rep dictated it and the customer
 * reads it, so the branch has to know. A sentence that was taken out of the document again isn't a promise.
 */
function dictated(p: Proposal, said: string[]): Commitment[] {
  const printed = splitSentences(storyText(storyOf(p)));
  return said.flatMap((s) => {
    const at = WILL.exec(s);
    const words = at ? s.slice(at.index) : "";
    if (!BESIDES.test(words) || siteCheck(words)) return [];
    const text = printed.find((x) => WILL.test(x) && alike(words, x) >= 0.6);
    return text ? [{ text: asSentence(text), source: s, report: REPORTS.test(words) }] : [];
  });
}

// ───────────────────────── The plan ─────────────────────────

export function tasksOf(p: Proposal): TaskPlan {
  const said = directions(p);
  const own = [p.customer.name, p.property.name, p.title];
  const checks = checksOf(said);
  const spots: Task[] = checks.map((c) => ({ id: `place:${plain(c.place)}`, title: c.place, when: c.both ? "Both services" : "Every service", action: `Check ${c.place.replace(/^[A-Z](?=[a-z]+ [a-z])/, (x) => x.toLowerCase())}.`, known: [] }));
  // What was reported or seen belongs to its place. Without a place it is asked about once, all of it together.
  const loose: { text: string; seen: boolean }[] = [];
  for (const t of termsOf(p).filter((x) => x.kind === "concern" && x.state !== "excluded" && x.text)) {
    const what = { text: asSentence(t.text!), seen: wasSeen(t) };
    const place = placeIn(t.text!, own);
    const at = place && (spots.find((s) => s.id === `place:${plain(place)}`) ?? spots.find((s) => s.title.toLowerCase().includes(place.toLowerCase())));
    if (at) at.known.push(what);
    else if (place) spots.push({ id: `place:${plain(place)}`, title: place, when: "First service", action: `Check ${place.replace(/^[A-Z](?=[a-z]+(?: [a-z]|$))/, (x) => x.toLowerCase()).replace(/^(?=[a-z])/, "the ")}.`, known: [what] });
    else loose.push(what);
  }
  if (loose.length) spots.push({ id: "reported", title: loose.every((x) => x.seen) ? "Seen on the inspection" : "What was reported", when: "First service", action: "Ask the site contact to show you where.", known: loose });

  const scopes = p.programs.map((pr) => ({ pr, s: scopeOf(p, pr), routes: routesOf(pr) }));
  const names = routeNames(said, scopes.flatMap((x) => x.routes).find((r) => r.coverage.rotates)?.coverage.groups.length ?? 0);
  const tasks: Task[] = [],
    start: Task[] = [];
  const once = (id: string, title: string, action: string) => start.push({ id, title, when: "", action, known: [] });
  for (const { pr, s, routes } of scopes) {
    if (s.once) {
      for (const r of routes) {
        if (r.added) tasks.push({ id: `${pr.id}:${r.key}:new`, title: "Installation", when: "On the job", action: `Install the ${num(r.added)} ${r.noun} and record where each one stands.`, known: [] });
        if (r.replaced) tasks.push({ id: `${pr.id}:${r.key}:replace`, title: "Replacement", when: "On the job", action: `Replace ${num(r.replaced)} ${r.noun} and record where each one stands.`, known: [] });
        if (r.existing && !r.added && !r.replaced) tasks.push({ id: `${pr.id}:${r.key}`, title: capital(r.noun), when: "On the job", action: `Service all ${num(r.existing)}.`, known: [] });
      }
      const units = unitTasks(p, pr);
      tasks.push(...units);
      if (!routes.length && !units.length) tasks.push({ id: pr.id, title: pr.name, when: "On the job", action: work(p, pr), known: [] });
      continue;
    }
    for (const r of routes) {
      tasks.push(...routeTasks(pr, r, r.coverage.rotates ? names : null));
      if (r.existing) once(`${r.key}:count`, "Count", `Find the ${num(r.existing)} existing ${r.noun} and confirm the count.`);
      if (r.added) once(`${r.key}:new`, "Installation", `Install the ${num(r.added)} ${r.noun} and record where each one stands.`);
      if (r.replaced) once(`${r.key}:replace`, "Replacement", `Replace ${num(r.replaced)} ${r.noun} and record where each one stands.`);
      if (!r.lines.every((e) => e.status)) once(`${r.key}:status`, "On site or new", `Confirm whether the ${num(r.total)} ${r.noun} are already on site.`);
      if (r.coverage.rotates) once(`${r.key}:groups`, "Site map", names ? `Write down which ${r.short} belong to ${names.length === 2 ? `${names[0]} and which to ${names[1]}` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}.` : `Write down which ${r.short} belong to each group.`);
    }
    const units = unitTasks(p, pr);
    tasks.push(...units);
    if (units.some((t) => t.id.startsWith(`${pr.id}:doors`)) && (doorRound(pr, p.property.apartmentCount)?.services ?? 2) > 1) once(`${pr.id}:doors:order`, "Rotation list", `Write down the order in which the ${doorNoun(p)} take turns.`);
    if (!routes.length && !units.length) tasks.push({ id: pr.id, title: pr.name, when: s.timing, action: work(p, pr), known: [] });
  }
  const commitments = termsOf(p)
    .filter((t): t is QuoteTerm & { text: string } => (t.kind === "record" || (t.kind === "instruction" && t.topic !== "access" && t.topic !== "timing")) && t.state !== "excluded" && !!t.text?.trim())
    // A place to check is a task. It isn't promised a second time as a report.
    .filter((t) => !siteCheck(t.text) && !(siteCheck(t.source) && !REPORTS.test(t.text)) && !(isRoute(t.text) && scopes.some((x) => x.routes.length)))
    .map((t) => ({ text: asSentence(t.text), source: t.source, report: t.kind === "record" || REPORTS.test(t.text) }));
  for (const d of dictated(p, said)) if (!commitments.some((c) => alike(c.text, d.text) >= 0.6)) commitments.push(d);
  return { tasks: [...spots, ...tasks], start, commitments: commitments.filter((c, i) => commitments.findIndex((x) => x.text === c.text) === i) };
}

/** What a service without devices does, in the words the customer read. */
function work(p: Proposal, pr: ServiceProgram): string {
  const card = storyOf(p)
    .blocks.flatMap((b) => (b.kind === "scope" ? b.cards : []))
    .find((c) => c.programId === pr.id);
  const line = [...(card?.extra ?? []), ...(card?.bullets ?? [])].find((x) => x.trim());
  return line ? asSentence(line) : "Do the work in the scope below.";
}

/** "Dock 4, both services: Check Dock 4. Daylight was found under the door." for the printed sheet and the email. */
export const taskLine = (t: Task) => [`${t.title}${t.when ? `, ${t.when.replace(/^./, (c) => c.toLowerCase())}` : ""}: ${t.action}`, ...t.known.map((k) => k.text)].join(" ");

// ───────────────────────── Draft, approved or sold ─────────────────────────

export interface ScopeState {
  tag: string;
  tone: "warn" | "ok";
  text: string;
}
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
/** How far the branch may rely on this scope. */
export function scopeState(p: Proposal): ScopeState {
  const v = p.quote?.version ?? 1;
  if (p.sold) return handoffState(p) === "amended" ? { tag: "Changed since the sale", tone: "warn", text: `These tasks follow version ${v}. The branch keeps working from the last sheet until you release this one.` } : { tag: "Sold scope", tone: "ok", text: `Version ${p.sold.version}, accepted on ${day(p.sold.at)}.` };
  const approval = approvalState(p);
  if (approval === "current") return { tag: "Approved scope", tone: "ok", text: `Version ${v}, approved on ${day(p.approvedSnapshot!.approvedAt)}. It isn’t sold yet, so nothing is scheduled.` };
  return { tag: "Draft scope", tone: "warn", text: approval === "superseded" ? `Version ${v} was changed after the approval and isn’t approved. Read it as a plan, not as an order.` : `Version ${v} isn’t approved or sold. Read it as a plan, not as an order.` };
}
