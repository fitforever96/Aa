import type { FrequencySpec, ID, Proposal, QuoteTerm, ServiceProgram, StoryBlock } from "../types";
import { countWord, visitsPerCalendarMonth } from "../engine/coverage";
import { frequencyLabel, visitsPerYear } from "../engine/frequency";
import { formatMoney } from "../engine/money";
import { profitOf } from "../engine/profit";
import { brandOf, brandsAllowed, brandsIn, ownNames, unaskedName } from "./brands";
import { chargesOf, includedOf, openOf, UNIT_LABEL, type Charge } from "./charges";
import { displayLabel } from "./display";
import { commercialKey, hashOf } from "./key";
import { normalizeNumberWords } from "../commands/parse";
import { doorRound, doorsOf, planOf } from "../engine/labor";
import { doorCoverage, doorNoun } from "./labor";
import { isWritten } from "../engine/pricing";
import { onDesktop, perService } from "../desktop/scope";
import { deviceIn, deviceText, fits } from "./devices";
import { coverageConflict, deviceNoun, isGeneralEquipment, leftOut, mentions, suppliedIn, termsOf, type LeftOut } from "./ledger";
import { movesOf, names, type Move } from "./moved";
import { periodsIn, said, serviceOnly, type Period } from "./periods";
import { readCadence, readFacts, splitSentences, type Fact, type FactOf } from "./read";
import { shownTotals, type Totals } from "./totals";
import { routeNote, routesOf, type Route } from "./understood";
import { storyOf } from "../story/resolve";
import { extraWork } from "../writer/promises";

/**
 * "Matches your instructions": every accepted requirement compared with the job, the estimate and
 * the words of the document itself. This is separate from the completeness check, which only asks
 * whether a proposal has all its parts.
 */

export type FixKind = "wording" | "expand" | "manual" | "answer" | "refresh" | "approve" | "checked" | "drop_agreement";
export const FIX_LABEL: Record<FixKind, string> = { approve: "It’s approved for this sale", wording: "Correct wording", expand: "Model expanded scope", manual: "Review manually", answer: "Answer the question", refresh: "Refresh the document", checked: "I checked it, it’s right", drop_agreement: "Leave the agreement out" };

export interface Finding {
  id: string;
  /** What kind of contradiction it is, for the way it is put right. */
  kind?: string;
  severity: "fail" | "warn";
  title: string;
  /** The rep's exact words, or "" when the rule doesn't come from a message. */
  source: string;
  /** What the job, the estimate or the document says instead. */
  found: string;
  /** What it should say, in a few words from the quote. */
  expected?: string;
  consequence: string;
  where: "job" | "estimate" | "document" | "agreement";
  fixes: FixKind[];
  programId?: ID | null;
  /** The document sentence that has to change. */
  sentence?: string;
  /** It stands in a section the rep locked, so no update touched it. */
  locked?: boolean;
  /** Work the document describes beyond the quote, ready to be priced. */
  scope?: { device?: string; perVisit?: number | "all"; total?: number; frequency?: FrequencySpec };
}

export interface Requirement {
  id: string;
  label: string;
  source: string;
  state: QuoteTerm["state"];
  job: "ok" | "conflict";
  /** "missing" and "ok" are only known once the finished PDF has been read. */
  document: "ok" | "missing" | "conflict" | "not_checked" | "not_needed";
}

export interface MatchReport {
  requirements: Requirement[];
  findings: Finding[];
  /** The text of the finished PDF was read, not only the draft. */
  checkedPdf: boolean;
}

const NEG = /\b(?:no|not|never|without|excluded?|excludes|exclusions?|outside (?:the )?scope|separately|separate written|instead of|rather than|isn't|aren't|won't|doesn't|don't|cannot)\b/i;
const TURNED_DOWN = /\b(?:rather than|instead of|as opposed to)\b[^,;:.]*/gi;
const COMPARES = /\bbetween (?:weekly|monthly|quarterly|annual|scheduled|two-week) (?:services?|visits?|checks?|inspections?)\b|\b(?:rather than|instead of|unlike|than|if|when|until|unless|only when|would|could|versus|compared)\b/i;
const NUMBERS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (n: number) => n.toLocaleString("en-US");
const clip = (s: string, n = 180) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// ───────────────────────── What the quote allows a sentence to say ─────────────────────────

/** Letters and digits only, so line breaks, hyphens and capitals in the PDF make no difference. */
const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The lines that carry the deal and must be in the finished document word for word. */
export function dealLines(p: Proposal): { programId: ID | null; what: string; line: string }[] {
  const out: { programId: ID | null; what: string; line: string }[] = [];
  for (const b of storyOf(p).blocks) {
    if (b.kind === "scope") for (const c of b.cards) out.push(...[c.title, ...c.bullets.filter((x) => c.programId && !(c.extra ?? []).includes(x))].map((line) => ({ programId: c.programId ?? null, what: `What ${c.title} includes`, line })));
    else if (b.role === "terms" && b.kind === "twoLists") out.push(...[b.left, b.right].flatMap((l) => l.items.map((line) => ({ programId: null, what: l.title, line }))));
    else if (b.role === "prices" && b.kind === "priceStrip") out.push(...b.items.map((i) => ({ programId: null, what: "Price summary", line: i.label })), ...(b.note ? [{ programId: null, what: "Price summary", line: b.note }] : []));
    else if (b.role === "options" && b.kind === "charge") out.push({ programId: null, what: "Optional service", line: b.title });
    else if (b.role === "next" && b.kind === "paragraph") out.push({ programId: null, what: "Next step", line: b.text });
  }
  return out.filter((x) => squash(x.line));
}

export interface QuoteFacts {
  p: Proposal;
  programs: { pr: ServiceProgram; once: boolean; routes: Route[] }[];
  charges: Charge[];
  /** Amounts a comparison may mention because the rep gave them. */
  mentioned: Set<number>;
  totals: () => Set<number>;
  /** Totals the rep asked to show. */
  shown: Totals;
  /** The rep asked for a document without totals. */
  noTotals: boolean;
  allOnce: boolean;
  noInterior: boolean;
  noSize: boolean;
  /** Devices or apartments take turns, so some of them wait for a later visit. */
  rotates: boolean;
  leftOut: LeftOut[];
  /** Branded Orkin programs the rep asked for by name. */
  brands: Set<string>;
  /** The customer's and the site's names, which may contain anything. */
  own: string[];
  /** What the site reported, which may name the subject of a service that was taken off. */
  concerns: string[];
  /** Numbered places the rep corrected. The old ones may not be named any more. */
  moves: Move[];
  /** Everything the rep wrote. */
  asked: string;
  source: (kind: QuoteTerm["kind"]) => string;
}

export function quoteFacts(p: Proposal, mentioned: Set<number> = new Set()): QuoteFacts {
  let totals: Set<number> | null = null;
  return {
    p,
    programs: p.programs.map((pr) => ({ pr, once: pr.chargeType === "one_time", routes: routesOf(pr) })),
    charges: chargesOf(p),
    mentioned,
    totals: () => (totals ??= derivedTotals(p)),
    shown: shownTotals(p),
    noTotals: !!p.document.options.show?.noTotals || termsOf(p).some((t) => t.kind === "display" && t.show === "total" && t.state === "excluded"),
    allOnce: p.programs.every((pr) => pr.chargeType === "one_time"),
    noInterior: termsOf(p).some((t) => t.kind === "interior"),
    noSize: termsOf(p).some((t) => t.kind === "site_size"),
    rotates: p.programs.some((pr) => !!pr.apartmentsPerVisit || routesOf(pr).some((r) => r.coverage.rotates)),
    leftOut: leftOut(p),
    brands: brandsAllowed(p),
    own: ownNames(p),
    concerns: termsOf(p).filter((t) => t.kind === "concern" && t.text).map((t) => t.text!),
    moves: movesOf(p),
    asked: [...termsOf(p).map((t) => `${t.source} ${t.text ?? ""}`), ...(p.chat ?? []).filter((t) => t.role === "user").map((t) => t.text)].join("\n"),
    source: (kind) => termsOf(p).find((t) => t.kind === kind)?.source ?? "",
  };
}

export type Conflict = Omit<Finding, "id" | "kind" | "severity" | "where" | "found" | "sentence"> & { severity?: Finding["severity"]; kind: string };
/** What the quote says instead, for the kinds that don't work it out themselves. */
function expectedFor(q: QuoteFacts, kind: string): string {
  const routes = q.programs.flatMap((x) => x.routes);
  switch (kind) {
    case "leak":
      return "Nothing about your costs, margins or labor time.";
    case "price":
    case "unit":
      return `${pricesSay(q.charges)}.`;
    case "total":
      return "Each price with its own unit, and no total.";
    case "size":
      return "No building size.";
    case "interior":
      return "Exterior service only.";
    case "recurring":
      return "One-time work. Nothing repeats.";
    case "coverage":
    case "turns":
    case "schedule":
      return quoteSays(q.programs, true);
    case "count":
      return routes.length ? `${routes.map((r) => `${num(r.total)} ${r.noun}`).join(" and ")}.` : quoteSays(q.programs);
    case "install":
      return "The devices already on site are serviced. Nothing is installed.";
    case "left_out":
      return quoteSays(q.programs);
    default:
      return "";
  }
}

export const LEAK = /\b(?:profit(?:ability)?|margins?|commissions?|labou?r (?:cost|hours?|rate|minutes?)|loaded (?:cost|rate)|mark-?up|our cost|cost basis|internal (?:notes?|use only|costs?)|target price|floor price|walk-?away|technician[- ](?:hours?|min(?:ute)?s?)|minutes? per (?:station|device|unit|apartment)|per[- ]door|negotiat\w+|worksheet|hourly (?:rate|yield))\b|\$\s?[\d,.]+\s*(?:\/|per|an)\s*(?:hour|hr)\b/i;
/**
 * How long a service takes, what an apartment costs and how the first price came about are the rep's own
 * figures. Quotes from before they were entered keep the check they had.
 */
const T = "(?:\\d+(?:\\.\\d+)?|half an?|an?|one|two|three|four|five|six|seven|eight|ten|fifteen|twenty|thirty|forty-five|sixty|ninety)[\\s-]*(?:(?:and a half)[\\s-]*)?(?:minutes?|mins?|hours?|hrs?)(?:[\\s-]+and[\\s-]+a[\\s-]+half)?";
const WORK_LEAK = new RegExp([`\\b${T}[\\s-]+(?:(?:pest|rodent|service|site|regular|scheduled)\\s+)?(?:services?|visits?|appointments?)\\b(?!\\s+(?:window|notice))`, `\\b${T}\\s+(?:of\\s+(?:service|labor|work|time)\\s+)?(?:on[- ]?site\\s+)?(?:(?:at|for|during|on)\\s+)?(?:each|every|per)\\s+(?:scheduled\\s+)?(?:service|visit)\\b`, `\\b(?:services?|visits?)\\s+(?:takes?|lasts?|runs?|will take|is (?:scheduled|planned) for)\\s+(?:about\\s+|approximately\\s+|around\\s+)?${T}\\b`, "\\b(?:\\d(?:\\.\\d+)?\\s?(?:x|×)|twice|double|triple|(?:two|three|four) times)\\s+(?:the\\s+)?(?:regular|standard|normal|recurring|usual|per[- ]service|per[- ]visit)\\s+(?:service\\s+)?(?:price|rate|charge|cost)\\b"].join("|"), "i");
/** The words that give something internal away, or null. */
const PER_HOME = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/|per|an?|each|for each)\s*(?:apartment|unit|door|home)\b/gi;
export const leakIn = (p: Proposal, s: string): string | null => {
  const always = LEAK.exec(s)?.[0];
  const plans = p.programs.flatMap((pr) => planOf(pr) ?? []);
  if (always || !plans.length) return always ?? null;
  // "24-hour service" is no time on site. "$350 per unit" for other work on the quote isn't the rep's price per door.
  const work = WORK_LEAK.exec(s.replace(/\b24[\s-]*(?:hours?|hrs?)\b/gi, "daily"))?.[0];
  return work ?? [...s.matchAll(PER_HOME)].find((m) => plans.some((x) => x.doorCents === Math.round(Number(m[1].replace(/,/g, "")) * 100)))?.[0] ?? null;
};
const INTERIOR = /\b(?:interior|indoor)\s+(?:rodent\s+|pest\s+)?(?:service|devices?|traps?|trapping|monitor\w*|inspections?|treatments?|stations?)\b|\btin\s?cats?\b/i;
const REPEATS = /\b(?:monthly|weekly|biweekly|quarterly|annual(?:ly)?|recurring|ongoing|(?:each|every|per|scheduled|follow[- ]?up|next|between)\s+(?:service\s+)?visits?|routine (?:service|visits?)|every (?:month|week|quarter)|each month)\b/i;
const INSTALLS = /\b(?:install(?:s|ing|ation)?|will be installed|place new|new stations|add new)\b/i;
/** Devices taking turns between visits. Rotating bait or stock is something else. */
const TURNS = new RegExp(
  [
    String.raw`(?<!\b(?:bait|product|stock|inventory|crop|material) )\brotat(?:e[sd]?|ing|ions?|ional)\b(?! (?:of )?(?:the |your |all |older )?(?:baits?|active|products?|stock|inventory|formulations?|materials?|pallets?|goods|ingredients?))`,
    String.raw`\balternat(?:e|es|ing) (?:visits?|groups?|halves|stations?|traps?|devices?|routes?)\b`,
    String.raw`\b(?:groups?|half|halves|sets?|portion|section|share) (?:of )?(?:the |your |all )?(?:[\w-]+ ){0,3}(?:stations?|traps?|devices?|route)\b`,
    String.raw`\b(?:stations?|traps?|devices?|visit['’]s|scheduled|assigned|both|each|the (?:first|second|third|other|next|same)) groups?\b`,
    String.raw`\b(?:stations?|traps?|devices?)\b[^.]{0,40}\b(?:in|into|by) (?:the |that |this |each |every |its |their |two |three |four |six )?groups?\b`,
    String.raw`\bthe (?:other|remaining) (?:half|\d[\d,]*|stations?|traps?|devices?)\b`,
    String.raw`\b(?:stations?|traps?|devices?) (?:that are |which are )?(?:due|assigned) (?:at|for|on|to) (?:that|each|the|this|every) visit\b`,
  ].join("|"),
  "i",
);
/** "The full set of devices" and "the same set each week" are the opposite of taking turns, and so are "the remaining stations until all 40 are done". */
const takesTurns = (s: string) => TURNS.test(onDesktop() ? s.replace(/\b(?:full|complete|entire|whole|same)\s+sets?\b/gi, " ").replace(/\b(?:other|remaining)\b(?=[^.]*\b(?:until|till)\s+(?:all|every|each)\b)/gi, " ").replace(/\bgroups?\s+of\s+(?!\d|(?:the|your|our|these|those|all)\s+(?:\d|[\w-]+\s+)?(?:stations?|devices?|traps?)\b|(?:[\w-]+\s+){0,2}(?:stations?|devices?|traps?)\b)/gi, " ") : s);
/** "three services", but not "two services a month". */
const SERVICES = /\b(two|three|four|five|six|seven|eight|nine|ten|[2-9]|1\d) (?:(?:separate|different|distinct|recurring|coordinated|scheduled|pest|ongoing) ){0,2}(?:services|programs)\b(?! (?:a|an|per|each|every|in (?:one|the same) visit)\b)/i;
const OFFERS = /\b(?:we|our|orkin|technicians?|services?|serviced|treat\w*|clean\w*|inspect\w*|visits?|will|program|includ\w+|monthly|weekly|quarterly|schedule\w*)\b/i;
const SIZE = /\b\d[\d,]*[\s-]*(?:sq\.?\s?(?:ft|feet)\b\.?|square[\s-]f(?:ee|oo)t)/i;

const visitsInPeriod = (f: FrequencySpec, every: FactOf<"cover_all">["every"]): number | null => {
  if (every.unit === "visit") return every.n;
  const months = every.unit === "month" ? every.n : every.unit === "quarter" ? every.n * 3 : every.unit === "year" ? every.n * 12 : null;
  if (months == null) return f.kind === "weekly" ? every.n : null;
  const per = visitsPerCalendarMonth(f);
  return per ? per * months : (visitsPerYear(f) * months) / 12;
};

const sameCadence = (a: FrequencySpec, b: FrequencySpec) => (a.kind === "one_time") === (b.kind === "one_time") && Math.abs(visitsPerYear(a) - visitsPerYear(b)) < 0.51 && !(a.kind !== b.kind && [a.kind, b.kind].includes("weekly") && [a.kind, b.kind].includes("custom"));

// ───────────────────────── The same words, by what they mean ─────────────────────────

type Sold = QuoteFacts["programs"][number];
const WEEKLY: FrequencySpec["kind"][] = ["weekly", "biweekly", "five_day_weekly"];
/** Visits in a year while the service runs. A season is not stretched over the winter. */
const pace = (f: FrequencySpec) => visitsPerYear(f.kind === "seasonal" ? { kind: f.seasonalBase ?? "monthly" } : f);
/** How often a year every device of a route is reached. */
const reach = (x: Sold, r: Route) => pace(x.pr.frequency) / (r.coverage.rotates ? r.coverage.visitsToCover : 1);
/** The same rhythm? A four-week round and a month are; "twice a month" and "every two weeks" are not. */
const sameRhythm = (perYear: number, p: Period, f: FrequencySpec) => Math.abs(perYear - p.perYear) <= p.perYear * 0.12 && !(p.perYear > 13 && (p.every.unit === "week") !== WEEKLY.includes(f.kind));

/** The services some words are about: the one they name, the one with the device they name, or all of them. */
function about(q: QuoteFacts, ...words: string[]): Sold[] {
  if (q.programs.length > 1)
    for (const w of words) {
      const n = q.programs.map((x) => mentions(w, x.pr)),
        most = Math.max(...n);
      const best = q.programs.filter((_, i) => n[i] > 0 && n[i] === most);
      const d = deviceIn(w.toLowerCase());
      const holds = d ? q.programs.filter((x) => x.routes.some((r) => fits(d, r.key))) : [];
      // Its name says it best, then the device it has, then the kind of work.
      for (const list of most > 1 ? [best, holds] : [holds, best]) if (list.length && list.length < q.programs.length) return list;
    }
  return q.programs;
}

/** "40 of 80 stations at each service, all 80 once per month". */
const routeSays = (r: Route) => (r.coverage.rotates ? `${num(Math.round(r.coverage.perVisit))} of ${num(r.total)} ${r.short} at each service, all ${num(r.total)} ${r.coverage.cycle}` : `All ${num(r.total)} ${r.short} at every service`);
const scheduleSays = (list: Sold[]) => [...new Set(list.map((x) => (x.once ? "One-time work" : `${frequencyLabel(x.pr.frequency)} service`)))].join(" and ");
const unique_ = (xs: string[]) => [...new Set(xs.filter(Boolean))];
/** What is on the quote for these services, the way a rep would say it. */
const quoteSays = (list: Sold[], coverage = false) => unique_([scheduleSays(list), ...(coverage || list.some((x) => x.routes.some((r) => r.coverage.rotates)) ? list.filter((x) => !x.once).flatMap((x) => x.routes.map(routeSays)) : [])]).join(". ").concat(".");
const pricesSay = (list: Charge[]) => unique_(list.filter((c) => c.phase !== "option").map((c) => `${formatMoney(c.cents).replace(/\.00$/, "")} ${UNIT_LABEL[c.unit]}`)).join(", ") || "No price";

/** "A full exterior check at every visit", while each visit takes some of the stations. */
const FULL_EACH = /\b(?:full|entire|whole|(?:a|the|one|each|our|your)\s+complete)\s+(?:(?:exterior|perimeter|station|building|site|route|outside)\s+){0,2}(?:checks?|inspections?|rounds?|circuits?|readings?|sweeps?)\s+(?:of\s+(?:the\s+|your\s+|all\s+)?(?:\w+\s+)?(?:exterior|perimeter|building|site|stations?|route|property)\s+)?(?:at|on|during|with)\s+(?:each|every|both)\s+(?:visits?|services?)\b/i;
const MORE_THAN_MEANT = "Can be read as more coverage";
const OFTEN = /\b(?:once|twice|(?:\d+|two|three|four|five|six)\s+times)\s+(?:a|per|each|every)\s+(?:week|month|quarter|year)\b|\bevery\s+(?:other\s+|(?:\d+|two|three|four|six)\s+)?(?:weeks?|months?|quarters?)\b|\b(?:twice|semi|bi)[- ]?(?:weekly|monthly)\b/i;
/**
 * "We service the exterior stations twice a month" leaves out that each visit takes only some of them.
 * The same sentence with that said: "twice a month, 40 at each visit". Null when nothing is missing.
 */
export function withShare(q: QuoteFacts, sentence: string): string | null {
  if (!onDesktop() || sentenceConflict(q, sentence)?.title !== MORE_THAN_MEANT) return null;
  const at = OFTEN.exec(sentence),
    [turn] = turningIn(q);
  if (!at || !turn) return null;
  const { groups } = turn.r.coverage,
    share = new Set(groups).size === 1 ? `${num(groups[0])} at each visit` : `in ${countWord(groups.length)} groups that take turns`;
  const [head, tail] = [sentence.slice(0, at.index + at[0].length), sentence.slice(at.index + at[0].length)];
  const put = `${head}, ${share}${/^\s+\w/.test(tail) ? "," : ""}${tail}`;
  return sentenceConflict(q, put) ? null : put;
}
/** Words that say a visit covers only some of the devices. */
const SHARES = /\b(?:rotat\w*|alternat\w*|tak(?:e|es|ing) turns|in turns?|routes?|groups?|sections?|half|halves|thirds?|quarter of|portions?|parts? of|some of|split|divid\w*|at a time|remaining|the (?:other|rest)|\d[\d,]*\s+(?:of|at|per|each|on|every))\b/i;
/** "Both routes", "4 groups": how many groups a sentence speaks of. */
const GROUPED = /\b(both|\d{1,2})\s+(?:(?:rotating|alternating|equal|even|separate|different|smaller|service|station|exterior|interior|outside|inside)\s+)*(routes?|groups?)\b(?!\s+(?:of\s+(?!\d|the\s+\d|stations?\b|devices?\b|traps?\b)|into\b|inside\b|indoors\b|in\b|out\b|from\b|to\b|onto\b|off\b|leads?\b|leading\b|for\s+(?:rodents?|mice|rats?|pests?|them)\b))/g;
const LISTED = /\broutes?\s+([a-h])\s*(?:and|&)\s*(?:routes?\s+)?([a-h])\b(?!\s*(?:,|and|&)\s*(?:routes?\s+)?[a-h]\b)/;
/** Only some of them: "the other 2 groups", "the next 2 groups". */
const SUBSET = /\b(?:other|next|remaining|following|first|last|these|those|another|per|up to|at least|more than)\s+(?:the\s+)?$/;
const TOTAL = /\b(?:divid\w*|split\w*|between|into|across|on)\s+(?:the\s+)?$/;
/** "2 groups are serviced each month", "2 groups per visit": how many at a time, said right behind them. */
const AT_A_TIME = /^[^,.;:]{0,45}?\b(?:each|every|per|a|any)\s+(?:visit|service|week|month|quarter|time)\b|^\s*at a time\b/;
const MOVES_IN = /\b(?:rodents?|mice|mouse|rats?|pests?|insects?|roaches|flies|they|trucks?|drivers?|deliver\w*)\b[^.;:]{0,60}$/;

/** "Two groups of employees" and "rodents have two routes in" are no groups of ours, and "the other two groups" are only some. */
const groupsIn = (s: string) => [...s.matchAll(GROUPED)].flatMap((m) => (SUBSET.test(s.slice(0, m.index!)) || (m[2].startsWith("route") && MOVES_IN.test(s.slice(0, m.index!))) ? [] : [{ n: m[1] === "both" ? 2 : Number(m[1]), all: m[1] === "both" || TOTAL.test(s.slice(0, m.index!)) || !AT_A_TIME.test(s.slice(m.index! + m[0].length)) }]));
const turningIn = (q: QuoteFacts) => q.programs.filter((x) => !x.once).flatMap((x) => x.routes.filter((r) => r.coverage.rotates).map((r) => ({ x, r })));

/** "2 routes around the building", while the stations take turns in 4 groups. Rotations of several kinds can't be told apart, so they pass. */
function groupConflict(q: QuoteFacts, sentence: string): Conflict | null {
  const sold = q.programs.filter((x) => !x.once),
    turning = turningIn(q);
  if (turning.length !== 1) return null;
  const [{ x, r }] = turning,
    groups = r.coverage.groups.length,
    s = normalizeNumberWords(sentence).toLowerCase();
  const fine = new Set([1, groups, sold.length, sold.flatMap((y) => y.routes).length]);
  // "2 groups each month" can be right for 4 groups. "Divided into 2 groups" names them all.
  const wrong = groupsIn(s).some((g) => !fine.has(g.n) && (g.n > groups || g.all));
  const names = LISTED.exec(s);
  if (!wrong && !(names && groups > 2 && !fine.has(2) && names[1] === "a" && names[2] === "b")) return null;
  return { kind: "turns", title: "Rotation doesn't match the quote", source: q.source("coverage"), consequence: `The ${num(r.total)} ${r.short} take turns in ${countWord(groups)} groups.`, fixes: ["wording", "manual"], expected: quoteSays([x], true) };
}

/** The one service whose devices take turns. With several, a sentence can't say which one it means. */
const onlyTurn = (q: QuoteFacts) => {
  const all = turningIn(q);
  return all.length === 1 ? all[0] : null;
};
const saysShare = (s: string) => SHARES.test(normalizeNumberWords(s).toLowerCase());
/** "All 120 stations …" right in front of the time: "we visit twice a month and inspect all 120" speaks of the visits. */
const ALL_BEFORE = /\b(?:all|every|each)\b[^,.;:]*$/i;
const NOT_SO = /\b(?:not|never|isn't|aren't|won't|doesn't|don't|cannot|can't)\b/i;
/** "All 120 stations twice a month", while each of them is reached once a month: the pace of the visits, promised for every device. */
function paceForAll(q: QuoteFacts, s: string): boolean {
  const turn = onlyTurn(q);
  if (!turn) return false;
  const { x, r } = turn,
    f = x.pr.frequency,
    text = normalizeNumberWords(s).toLowerCase();
  return periodsIn(s).some(
    (p) =>
      p.role === "coverage" && p.all && ALL_BEFORE.test(text.slice(0, p.start)) && !NOT_SO.test(p.clause) && !COMPARES.test(p.clause) &&
      (!p.count || p.count === r.total) && (!p.device || fits(p.device, r.key)) && sameRhythm(pace(f), p, f) && !sameRhythm(reach(x, r), p, f),
  );
}
/**
 * "We will service all 120 stations twice a month" promises each of them twice, and every visit takes half of them.
 * The same sentence with how often each one is reached: "once a month, 60 at each visit". Null when nothing is wrong
 * or a few words can't put it right. On every device.
 */
export function withReach(q: QuoteFacts, sentence: string): string | null {
  if (!paceForAll(q, sentence)) return null;
  const { x, r } = onlyTurn(q)!,
    { groups, cycle } = r.coverage;
  // "…, so every station is inspected once a month" says it already. Then the wrong pace only has to go.
  const said = periodsIn(sentence).some((p) => p.role === "coverage" && sameRhythm(reach(x, r), p, x.pr.frequency));
  const often = said ? "" : ` ${cycle.replace(" per ", " a ")}`;
  const share = saysShare(sentence) ? "" : new Set(groups).size === 1 ? `, ${num(groups[0])} at each visit` : `, in ${countWord(groups.length)} groups that take turns`;
  for (const at of sentence.matchAll(new RegExp(OFTEN.source, "gi"))) {
    const [head, tail] = [sentence.slice(0, at.index).trimEnd(), sentence.slice(at.index + at[0].length)];
    // In front of its noun ("twice-monthly service") the sentence would have to be built anew.
    if (!ALL_BEFORE.test(head) || /^\s*(?:services?|visits?|inspections?|checks?|schedule|program|routes?|rotation)\b/i.test(tail)) continue;
    const put = `${head}${often}${share}${share && /^\s+\w/.test(tail) ? "," : ""}${tail}`;
    if (!paceForAll(q, put) && !sentenceConflict(q, put)) return put;
  }
  return null;
}

/** How often every device is reached, and how a rotation comes round. `split` = the sentence also says how the visits share the route. */
function reachConflict(q: QuoteFacts, s: string, split: boolean): Conflict | null {
  for (const p of periodsIn(s)) {
    if (p.role !== "coverage" && p.role !== "rotation") continue;
    const list = about(q, p.about, p.clause).filter((x) => !x.once && x.routes.length);
    const named = list.flatMap((x) => x.routes.filter((r) => !p.device || fits(p.device, r.key)).map((r) => ({ x, r })));
    const pool = named.length ? named : list.flatMap((x) => x.routes.map((r) => ({ x, r })));
    if (!pool.length) continue;
    const expected = quoteSays([...new Set(pool.map((y) => y.x))], true);
    if (p.count && !pool.some(({ r }) => [r.total, r.existing, r.added, r.replaced, Math.round(r.coverage.perVisit), ...r.coverage.groups].includes(p.count!)))
      return { kind: "count", title: "Device count doesn't match", source: q.source("devices"), consequence: `The quote has ${pool.map(({ r }) => `${num(r.total)} ${r.noun}`).join(" and ")}.`, fixes: ["wording", "manual"], expected };
    // A rotation can be named by its round or by its visits. So can "the 80 stations", and "all 80 in two groups of 40".
    const visits = p.role === "rotation" || !p.all || split;
    const right = (y: Period) => pool.some(({ x, r }) => sameRhythm(reach(x, r), y, x.pr.frequency) || (y.least && reach(x, r) > y.perYear));
    if (right(p)) continue;
    const { r } = pool[0];
    if (visits && pool.some(({ x }) => sameRhythm(pace(x.pr.frequency), p, x.pr.frequency))) {
      // "Exterior stations checked twice a month": the visits are, but each station isn't. A customer can take it for a promise.
      const text = normalizeNumberWords(s).toLowerCase();
      if (p.role === "coverage" && !p.all && !split && !SHARES.test(text) && !/\b(?:visits?|come|comes|returns?|on site|stop by)\s*$/.test(text.slice(0, p.start)) && pool.every((y) => y.r.coverage.rotates) && !periodsIn(s).some((o) => o.role === "coverage" && right(o)))
        return { kind: "coverage", severity: "warn", title: MORE_THAN_MEANT, source: q.source("coverage") || q.source("cover_all"), consequence: `Service comes that often, but each of the ${num(r.total)} ${r.short} is checked ${r.coverage.cycle}.`, fixes: ["wording", "manual"], scope: { device: r.key, perVisit: "all" }, expected };
      continue;
    }
    if (pool.every(({ x, r: y }) => reach(x, y) < p.perYear)) return { kind: "coverage", title: "More coverage than the quote", source: q.source("coverage") || q.source("cover_all"), consequence: "The scheduled visits can't reach every device that often.", fixes: ["wording", "expand", "manual"], scope: { device: r.key, perVisit: "all" }, expected };
    return { kind: "coverage", title: "Coverage doesn't match the quote", source: q.source("coverage") || q.source("cover_all"), consequence: `The quote covers every device ${r.coverage.rotates ? r.coverage.cycle : "at every visit"}, which is more often than this says.`, fixes: ["wording", "manual"], expected };
  }
  return null;
}

/** How often service happens. Each schedule in the sentence is compared with the service it speaks of. */
function scheduleConflict(q: QuoteFacts, s: string, whole: FrequencySpec[]): Conflict | null {
  const text = said(s),
    loosely = (p: Period) => /^\s*,?\s*(?:or so|or thereabouts|more or less)\b/.test(text.slice(p.end)) || /\b(?:about|roughly|around|approximately|nearly|almost)\s*$/.test(text.slice(0, p.start));
  // "Every two weeks or so" is a fair word for twice a month.
  const mine = periodsIn(s).filter((p) => p.role === "service" && !(loosely(p) && about(q, p.about, p.clause).some((x) => Math.abs(pace(x.pr.frequency) - p.perYear) <= p.perYear * 0.12)));
  const spoken = periodsIn(s).some((p) => p.role === "service");
  // "Building 2 is closed every weekend" is no weekly service.
  if (!spoken && /\bweekends?\b/.test(text) && !/\b(?:weekly|(?:every|each|per|a|once a|twice a)\s+week)\b/.test(text)) return null;
  const schedules = mine.length || spoken
    ? mine.flatMap((p) => {
        const f = readCadence(serviceOnly(s, p));
        return f ? [{ f, near: p.about, clause: p.clause }] : [];
      })
    : whole.map((f) => ({ f, near: s, clause: s }));
  for (const { f, near, clause } of schedules) {
    // "A single visit shows where mice are today" says what one visit does. It takes nothing back from the schedule.
    if (f.kind === "one_time" && !/\bone[- ]?(?:time|off)\b|\b1[- ]?time\b|\bsingle (?:service|treatment)\b|\bonce only\b|\bjust once\b/.test(said(near)) && !q.allOnce) continue;
    const list = about(q, near, clause);
    if (list.some((x) => sameCadence(x.pr.frequency, f))) continue;
    // Only a service that is really named is held to its own schedule. A pest or a place in the sentence is not enough.
    if (list.length < q.programs.length && !list.some((x) => mentions(near, x.pr) > 1 || mentions(clause, x.pr) > 1) && q.programs.some((x) => sameCadence(x.pr.frequency, f))) continue;
    return { kind: "schedule", title: "Schedule doesn't match the quote", source: q.source("cadence"), consequence: `The quote is ${unique_(list.map((x) => frequencyLabel(x.pr.frequency).toLowerCase())).join(" and ")}. This says ${frequencyLabel(f).toLowerCase()}.`, fixes: ["wording", "expand", "manual"], programId: list.length === 1 ? list[0].pr.id : undefined, scope: { frequency: f }, expected: quoteSays(list) };
  }
  return null;
}

/** When reports come. A record of each visit, or of one round of the route, needs no promise of its own. */
function reportConflict(q: QuoteFacts, s: string): Conflict | null {
  const promised = termsOf(q.p).filter((t) => t.kind === "record" && t.text);
  const when = promised.flatMap((t) => periodsIn(`${t.text}`).filter((p) => p.role !== "billing"));
  for (const p of periodsIn(s)) {
    if (p.role !== "report") continue;
    if (when.some((w) => Math.abs(w.perYear - p.perYear) < 0.5)) continue;
    if (q.programs.some((x) => !x.once && (sameRhythm(pace(x.pr.frequency), p, x.pr.frequency) || x.routes.some((r) => sameRhythm(reach(x, r), p, x.pr.frequency))))) continue;
    const words = p.every.n === 1 && p.times === 1 ? { week: "weekly", month: "monthly", quarter: "quarterly", year: "yearly" }[p.every.unit] : "different";
    return when.length
      ? { kind: "report", title: "Reporting period doesn't match", source: promised[0].source, consequence: "The customer would expect a report at another time than you agreed.", fixes: ["wording", "manual"], expected: promised[0].text }
      : { kind: "report", severity: "warn", title: `A ${words} report nobody promised`, source: "", consequence: "The customer could expect it, and the branch wouldn't know.", fixes: ["wording", "manual"], expected: promised[0]?.text ?? "The quote promises no particular report." };
  }
  return null;
}

/** Does the finished text say how often this service happens? A monthly report or a monthly bill is no answer. */
export function statesSchedule(x: Sold, text: string): boolean {
  const f = x.pr.frequency;
  return splitSentences(text).some((s) => {
    const all = periodsIn(s);
    if (all.some((p) => p.role === "coverage" && x.routes.length > 0 && x.routes.every((r) => !r.coverage.rotates) && sameRhythm(pace(f), p, f))) return true;
    const mine = all.filter((p) => p.role === "service");
    return (mine.length ? mine : [undefined]).some((p) => {
      const one = readCadence(serviceOnly(s, p));
      return !!one && sameCadence(one, f);
    });
  });
}

const OPTION_FILLER = new Set(["optional", "option", "alternate", "alternative", "service", "add", "the", "for", "and", "with", "new", "one"]);
/** Is this sentence about optional work? It has to name it, not only share a word with it. */
function offersOption(p: Proposal, s: string): boolean {
  const words = (t: string) => t.toLowerCase().match(/[a-z]{3,}|\d+/g)?.map((w) => w.replace(/s$/, "")) ?? [];
  const said = new Set(words(s));
  return p.specialtyItems.some((o) => {
    const name = o.approved ? words(o.name).filter((w) => !OPTION_FILLER.has(w)) : [];
    return name.length > 0 && name.filter((w) => said.has(w)).length / name.length > 0.6;
  });
}

/** Does this sentence promise something the quote doesn't? Null when it agrees or says nothing about the deal. */
export function sentenceConflict(q: QuoteFacts, sentence: string, scope: "all" | "strict" = "all"): Conflict | null {
  const s = sentence.trim();
  if (!s) return null;
  const negative = NEG.test(s);
  const routes = q.programs.flatMap((x) => x.routes);

  if (leakIn(q.p, s)) return { kind: "leak", title: "Internal information", source: "", consequence: "Costs, margins, labor time and negotiation notes stay inside the company.", fixes: ["wording"] };

  const name = unaskedName(s, q);
  if (name?.kind === "brand") return { kind: "brand", title: `“${name.said}” is named, but nobody asked for it`, source: "", consequence: "It is a separate Orkin program with its own standard. The type of site or an audit doesn’t make a job one of them.", fixes: ["wording", "approve", "manual"] };
  if (name?.kind === "reporting") return { kind: "standard", title: "InSite is named, but nobody asked for it", source: "", consequence: "Orkin InSite comes with some accounts only. Ask for it in the chat when this customer has it.", fixes: ["wording", "manual"] };
  if (name && (name.kind === "standard" || scope === "all")) return { kind: "standard", severity: name.kind === "audit" ? "warn" : "fail", title: name.kind === "audit" ? "An audit nobody mentioned" : `“${name.said}” is claimed, but nobody mentioned it`, source: "", consequence: "The customer could read it as a statement about their site or as something the service delivers.", fixes: ["wording", "manual"] };

  const old = q.moves.find((m) => names(s, m.from));
  if (old) return { kind: "moved", title: "An earlier place is still named", source: termsOf(q.p).find((t) => t.moved?.some((m) => m.from === old.from))?.source ?? "", consequence: old.to ? `You changed ${old.from} to ${old.to}. The customer would read the old one.` : `${old.from} is no longer part of what was reported.`, fixes: ["wording", "manual"] };

  // "Keep the rotation rather than checking all 120 at every visit" offers the rotation, not the rest.
  const facts = readFacts(s.replace(TURNED_DOWN, " "), "document");
  const own = onDesktop();
  const of = <K extends Fact["kind"]>(k: K) => facts.filter((f): f is FactOf<K> => f.kind === k);

  // Amounts.
  for (const m of s.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)) {
    const cents = Math.round(Number(m[1].replace(/,/g, "")) * 100);
    if (!Number.isFinite(cents) || cents === 0) continue;
    const hits = q.charges.filter((c) => c.cents === cents || c.each === cents);
    if (q.shown.list.some((t) => t.cents === cents)) continue;
    if (!hits.length && q.noTotals && q.totals().has(cents)) return { kind: "total", title: "A total is printed", source: termsOf(q.p).find((t) => t.kind === "display" && t.show?.startsWith("total") && t.state === "excluded")?.source ?? "", consequence: `You asked for no totals, and ${formatMoney(cents)} is one.`, fixes: ["wording", "manual"] };
    if (!hits.length) {
      // An earlier price may only appear as one: "reduced from $550". Stated as the price it is wrong.
      const as = scope === "strict" ? null : of("price").find((x) => x.cents === cents);
      if (q.mentioned.has(cents) && (!as || as.role === "was" || as.role === "discount" || q.totals().has(cents))) continue;
      return { kind: "price", title: "Price that is not on the quote", source: q.source("price"), consequence: `${formatMoney(cents)} is printed but nothing on the quote costs that.`, fixes: ["wording", "manual"] };
    }
    // In the finished PDF the captions of neighbouring prices run together, so only the words right after an amount count.
    const after = s.slice(m.index! + m[0].length);
    const near = (own ? after.replace(/^(\s*per )service\b(?! visit)/i, "$1visit") : after).match(/^\s*(?:per (?:service )?(visit)\b|\/\s*(visit)\b|(?:per|a|each) (month)\b|\/\s*(month|mo)\b|(monthly)(?=\s*(?:[.,;:)]|$|and\b|or\b|for\b|plus\b)))/i); // "$140 Monthly service" and "$310 Monthly total" name what follows
    const printed = near ? { unit: near[1] || near[2] ? ("visit" as const) : ("month" as const) } : null;
    const f = scope === "strict" ? printed : of("price").find((x) => x.cents === cents);
    if (f && (f.unit === "visit" || f.unit === "month") && hits.every((c) => c.unit !== f.unit)) return { kind: "unit", title: "Wrong billing unit", source: q.source("price"), consequence: `The quote charges ${formatMoney(cents)} ${UNIT_LABEL[hits[0].unit]}, not per ${own && f.unit === "visit" ? "service" : f.unit}.`, fixes: ["wording"], programId: hits[0].programId };
  }

  // Work the customer may add has its own devices, schedule and words. Only its price has to be right.
  if (offersOption(q.p, s)) return null;

  if (q.noSize && SIZE.test(s)) return { kind: "size", title: "Building size is shown", source: q.source("site_size"), consequence: "You asked to leave the size out.", fixes: ["wording"] };
  if (q.noInterior && !negative && INTERIOR.test(s)) return { kind: "interior", title: "Interior work is described", source: q.source("interior"), consequence: "The quote has no interior service, so this would be done without being paid for.", fixes: ["wording", "expand"], scope: {} };
  if (q.allOnce && !negative && REPEATS.test(s)) return { kind: "recurring", title: "Ongoing service is described", source: q.source("recurring_service") || q.source("cadence"), consequence: "This is a one-time job. The customer could expect visits nobody has priced.", fixes: ["wording", "manual"] };
  const extra = scope === "all" && !negative ? extraWork(s, q.asked) : null;
  if (extra) return { kind: "extra", severity: "warn", title: "Extra work nobody priced", source: "", consequence: `The quote doesn’t include ${extra}, but the customer could expect it.`, fixes: ["wording", "manual"] };
  if (scope === "strict") {
    const every = of("coverage").find((f) => f.all);
    if (!every) return null;
  }

  // What is no longer part of the deal.
  if (scope === "all" && !negative) {
    const gone = q.leftOut.find((x) => x.named(s));
    // The problem on site can still be named, as long as the sentence doesn't offer the work.
    if (gone && (OFFERS.test(s) || !q.concerns.some((c) => gone.named(c)))) return { kind: "left_out", title: "A service that was taken off is still described", source: gone.term.source, consequence: `${gone.name} isn’t on the quote. The customer could expect work nobody has priced.`, fixes: ["wording", "manual"] };
    if (!q.rotates && routes.length > 0 && !q.allOnce && takesTurns(s)) return { kind: "turns", title: "A rotation is described", source: q.source("coverage"), consequence: `The quote covers ${routes.length === 1 ? `all ${num(routes[0].total)} ${routes[0].short}` : "every device"} at every visit, so nothing takes turns.`, fixes: ["wording", "manual"] };
    const n = SERVICES.exec(s)?.[1].toLowerCase();
    const said = n ? (NUMBERS[n] ?? Number(n)) : null;
    if (said && ![q.programs.length, new Set(q.programs.flatMap((x) => x.pr.services)).size, ...q.programs.map((x) => x.pr.services.length)].includes(said)) return { kind: "count", title: "Number of services doesn't match", source: "", consequence: `The quote has ${q.programs.length === 1 ? "one service" : `${countWord(q.programs.length)} services`}.`, fixes: ["wording", "manual"] };
  }

  const homes = HOMES.test(s) && !deviceIn(normalizeNumberWords(s).toLowerCase()) ? apartmentsAsRoute(q) : null;
  if (!homes) return dealConflict(q, s, scope);
  const { wrong: turn, text: told } = scope === "all" ? roundOf(q, s) : { wrong: null, text: s };
  const as = told.replace(ALL_HOMES, (w) => (/s$/i.test(w) ? "stations" : "station")).replace(/\beach (?=station\b)/gi, "every ").replace(/\b(?:treated|entered)\b/gi, "serviced");
  const c = turn ?? dealConflict(homes, as, scope, true);
  const noun = doorNoun(q.p);
  // "Expand the scope" adds devices, so it is no answer here.
  return c && { ...c, title: c.title.replace(/^Device/, noun.replace(/s$/, "").replace(/^./, (x) => x.toUpperCase())), consequence: c.consequence.replace(/\bstations\b/g, noun).replace(/\bevery device\b/g, `every ${noun.replace(/s$/, "")}`), fixes: c.fixes.filter((f) => f !== "expand"), scope: undefined };
}

/** Homes of an apartment building, whatever they are called. */
const HOMES = /\b(?:apartments?|units?|homes?|residences?|households?|suites?)\b/i;
const ALL_HOMES = new RegExp(HOMES.source, "gi");
/**
 * Apartments take turns the way devices do, so their sentences are held to the quote by the same rules.
 * Null when the quote says nothing about them that could be compared.
 */
function apartmentsAsRoute(q: QuoteFacts): QuoteFacts | null {
  const noun = doorNoun(q.p);
  const programs = q.programs.map((x) => {
    const c = doorCoverage(q.p, x.pr);
    return { ...x, routes: c ? [{ key: "station", noun, short: noun, location: "interior" as const, total: c.coverage.total, existing: c.coverage.total, added: 0, replaced: 0, coverage: c.coverage, lines: [] }] : [] };
  });
  return programs.some((x) => x.routes.length) ? { ...q, programs } : null;
}

const HOME_COUNT = new RegExp(`\\b(\\d[\\d,]*)\\s+(?:(?:more|other|remaining|scheduled|different|new|of\\s+(?:the|them|those|these)(?:\\s+\\d[\\d,]*)?)\\s+)?${HOMES.source.replace(/^\\b/, "")}`, "gi");
const IN_TURN = /\b(?:rotat\w*|groups?|rounds?|turns?|cycle|serviced?|servicing|(?:at|on|during)\s+(?:each|every|that|this|one)|per\s+(?:visit|service|month)|(?:each|every)\s+(?:visit|month|service)|month['’]s|(?:monthly|weekly|scheduled|regular)\s+visits?)\b/i;
/** Some of the building: "the 14 apartments on the third floor". That number is no part of the rotation. */
const PART_OF = /\b(?:floors?|wings?|buildings?|phases?|stairwells?|stacks?|bed\s?rooms?|report\w*|found|seen|activity|complain\w*|vacant|occupied|empty)\b/i;
/** How often each apartment gets its turn: "every 3 months", "4 times a year", "each quarter". */
const TURN_EVERY = "(?:(?:once|1\\s+(?:service|visit|treatment|turn))\\s+)?(?:(?:every|each|in|within|over)\\s+(\\d+)\\s+months?|(\\d+)\\s+times\\s+(?:a|per|each)\\s+year|(?:every|each|per|a)\\s+quarter|quarterly)";
const EACH_HOME = "(?:every|each)\\s+(?:(?:1\\s+)?of\\s+(?:them|those|these|(?:the|our|your)\\s+(?:\\d[\\d,]*\\s+)?(?:apartments?|units?|homes?))|(?:single\\s+|individual\\s+)?(?:apartment|unit|home|one|1)(?:\\s+of\\s+(?:them|those|these))?)";
const HOME_MONTHLY = /\b(?:every|each|all)\s+(?:(?:1\s+)?(?:of\s+)?(?:the\s+|our\s+|your\s+)?(\d[\d,]*)\s+)?(?:single\s+|individual\s+)?(?:apartments?|units?|homes?)\s+(?:(?:is|are|gets?|will\s+be)\s+)?(?:serviced|treated|inspected|visited|covered|reached|(?:a\s+)?(?:service|visit|treatment))\s+(?:once\s+)?(?:every|each|a|per)\s+month\b/;
const HOME_TURN = new RegExp(`\\b${EACH_HOME}\\b[^.;]{0,60}?\\b${TURN_EVERY}\\b`);
/**
 * The writer says a rotation in many ways: "the first group of 30 apartments", "four visits cover the
 * whole property", "each apartment is reached every four months". The rest of the reader looks for the
 * count at a visit. This looks at what follows from it, and hands on the sentence with its turn in the
 * words the rest knows, so "every apartment, every three months" is not taken for a quarterly service.
 */
function roundOf(q: QuoteFacts, s: string): { wrong: Conflict | null; text: string } {
  const turning = q.programs.filter((x) => doorCoverage(q.p, x.pr)?.coverage.rotates);
  const total = q.p.property.apartmentCount;
  const pr = turning.length === 1 ? turning[0].pr : null;
  const round = pr && total ? doorRound(pr, total) : null;
  if (!pr || !total || !round) return { wrong: null, text: s };
  const doors = doorsOf(pr)!;
  const t = normalizeNumberWords(s).toLowerCase();
  const wrong = (kind: Conflict["kind"], title: string) => ({
    text: s,
    wrong: { kind, title, source: q.source("coverage"), consequence: `The quote covers ${doors.map(num).join(", then ")} of ${num(total)} apartments at each service, so all of them are reached ${round.text}.`, fixes: ["wording", "manual"] } as Conflict,
  });
  if (IN_TURN.test(t) && !PART_OF.test(t)) {
    const fine = new Set([total]);
    for (let i = 0, sum = 0; sum < total; i++) {
      const now = Math.min(doors[i % doors.length], total - sum);
      if (now <= 0) break;
      for (const n of [doors[i % doors.length], now, (sum += now), total - sum]) fine.add(n);
    }
    for (const m of t.matchAll(HOME_COUNT)) {
      const n = Number(m[1].replace(/,/g, ""));
      // "160 apartment services per month" counts the services of a month, not apartments.
      if (/^\s+(?:services?|visits?|treatments?)\b/.test(t.slice(m.index + m[0].length))) continue;
      if (n > 4 && !fine.has(n)) return wrong("coverage", "Coverage doesn't match the quote");
    }
  }
  // How long one round takes, in services and in months.
  const visits = visitsPerCalendarMonth(pr.frequency);
  const months = visits ? round.services / visits : null;
  const off = (n: number, right: number | null) => right != null && Math.abs(n - right) > 0.01;
  const covers = t.match(/\b(\d+)\s+(?:(?:monthly|weekly|scheduled|regular|consecutive)\s+)?(?:visits?|services?|trips?)\s+(?:to\s+)?(?:covers?|reach(?:es)?|completes?|finish(?:es)?)\b[^.;]*\b(?:all|whole|entire|every|full|property|building|round)\b/);
  const long = t.match(/\b(\d+)[\s-]+months?[\s-]+(?:rotation|round|cycle)\b/);
  const since = t.match(new RegExp(`\\b${EACH_HOME}\\b[^.;]*\\b(\\d+)\\s+months?\\s+(?:earlier|before|ago|later)\\b`));
  if ((covers && off(Number(covers[1]), round.services)) || (long && off(Number(long[1]), months)) || (since && off(Number(since[1]), months))) return wrong("turns", "The rotation takes another time");
  // "Every apartment is serviced every month", when it takes its turn.
  const all = t.match(HOME_MONTHLY);
  if (all && (!all[1] || Number(all[1].replace(/,/g, "")) === total) && off(1, months)) return wrong("coverage", "More coverage than the quote");
  const turn = t.match(HOME_TURN);
  if (!turn || months == null) return { wrong: null, text: s };
  if (off(turn[1] ? Number(turn[1]) : turn[2] ? 12 / Number(turn[2]) : 3, months)) return wrong("turns", "The rotation takes another time");
  return { wrong: null, text: `${t.slice(0, turn.index)}every one is reached every ${months} months${t.slice(turn.index! + turn[0].length)}` };
}

/** Devices, how many at each visit, how often every one is reached, and the schedule. For apartments the count alone is no promise: "roaches were reported in 6 units". */
function dealConflict(q: QuoteFacts, s: string, scope: "all" | "strict", homes = false): Conflict | null {
  const negative = NEG.test(s);
  const own = onDesktop();
  const routes = q.programs.flatMap((x) => x.routes);
  const facts = readFacts(s.replace(TURNED_DOWN, " "), "document");
  const of = <K extends Fact["kind"]>(k: K) => facts.filter((f): f is FactOf<K> => f.kind === k);

  // How many devices at each visit.
  for (const f of of("coverage")) {
    // Only a number of groups: compared below, where it is told apart from groups of something else.
    if (own && f.groupCount && !f.count && !f.all && !f.share && !f.groups && (turningIn(q).length === 1 || !groupsIn(normalizeNumberWords(s).toLowerCase()).length)) continue;
    const targets = routes.filter((r) => !f.device || r.key === f.device);
    if (!targets.length) continue;
    const agrees = targets.some((r) => {
      const c = r.coverage;
      if (f.of && f.of !== r.total) return false;
      if (f.all) return !c.rotates && (!f.count || f.count === r.total);
      if (f.groups) return c.groups.length === f.groups.length && c.groups.every((g, i) => g === f.groups![i]);
      if (f.share) return Math.abs(f.share - c.perVisit / r.total) < 0.02;
      if (f.count) return Math.round(c.perVisit) === f.count || c.groups.includes(f.count);
      return !f.groupCount || c.groups.length === f.groupCount;
      // "16 monitors and 20 stations, every one checked at every visit": the number belongs to the other route.
    }) || (own && !!f.count && !f.of && routes.some((r) => !r.coverage.rotates && r.total === f.count));
    if (agrees) continue;
    const r = targets[0];
    const quoted = r.coverage.rotates ? `${num(Math.round(r.coverage.perVisit))} of ${num(r.total)}` : `all ${num(r.total)}`;
    const more = f.all || (f.count ?? 0) > r.coverage.perVisit;
    return { kind: "coverage", title: more ? "More coverage than the quote" : "Coverage doesn't match the quote", source: q.source("coverage") || q.source("cover_all"), consequence: more ? `The price covers ${quoted} at each visit. Promising more adds labor on every visit.` : `The quote covers ${quoted} at each visit.`, fixes: more ? ["wording", "expand", "manual"] : ["wording", "manual"], scope: { device: r.key, perVisit: f.all ? "all" : f.count } };
  }
  if (own && scope === "all") {
    const g = groupConflict(q, s.replace(TURNED_DOWN, " "));
    if (g) return g;
    const [turn] = turningIn(q);
    if (turn && FULL_EACH.test(s) && !SHARES.test(s) && turningIn(q).length === q.programs.filter((x) => !x.once).flatMap((x) => x.routes).length)
      return { kind: "coverage", severity: "warn", title: MORE_THAN_MEANT, source: q.source("coverage") || q.source("cover_all"), consequence: `Each visit takes ${num(Math.round(turn.r.coverage.perVisit))} of the ${num(turn.r.total)} ${turn.r.short}.`, fixes: ["wording", "manual"], expected: quoteSays([turn.x], true) };
    const c = reachConflict(q, s.replace(TURNED_DOWN, " "), of("coverage").some((f) => !f.all));
    if (c) return c;
  }
  // The desktop compares every rhythm above. A phone has to notice at least the pace that is promised for all of them.
  if (!own && scope === "all" && paceForAll(q, s) && !saysShare(s)) {
    const { r } = onlyTurn(q)!;
    return { kind: "coverage", title: "More coverage than the quote", source: q.source("coverage") || q.source("cover_all"), consequence: `Each of the ${num(r.total)} ${r.short} is checked ${r.coverage.cycle}. Promising more adds labor on every visit.`, fixes: ["wording", "expand", "manual"], scope: { device: r.key, perVisit: "all" } };
  }
  // On the desktop only "over 3 visits" is left for this: everything with a week, a month or a year is compared above.
  for (const f of of("cover_all").filter((x) => !own || x.every.unit === "visit")) {
    // "Every station once a month" is less than all of them at each of two visits.
    if (scope === "all" && !q.rotates && /\bonce (?:a|per|each|every) \w+\b/i.test(s) && q.programs.some((x) => !x.once && x.routes.length && (visitsInPeriod(x.pr.frequency, f.every) ?? 0) > 1.01)) return { kind: "coverage", title: "Coverage doesn't match the quote", source: q.source("coverage") || q.source("cover_all"), consequence: "The quote covers every device at every visit, which is more often than this says.", fixes: ["wording", "manual"] };
    if (f.count && !routes.some((r) => r.total === f.count)) return { kind: "count", title: "Device count doesn't match", source: q.source("devices"), consequence: `The quote has ${routes.map((r) => `${num(r.total)} ${r.noun}`).join(" and ") || "no devices"}.`, fixes: ["wording", "manual"] };
    const bad = q.programs.filter((x) => !x.once && x.routes.length).every((x) => {
      const visits = visitsInPeriod(x.pr.frequency, f.every);
      return visits != null && x.routes.every((r) => r.coverage.perVisit * visits < r.total - 0.5);
    });
    if (bad && q.programs.some((x) => !x.once && x.routes.length)) return { kind: "coverage", title: "More coverage than the quote", source: q.source("coverage") || q.source("cover_all"), consequence: "The scheduled visits can't reach every device that often.", fixes: ["wording", "expand", "manual"], scope: { perVisit: "all" } };
  }

  // How many devices.
  const counts = new Set(routes.flatMap((r) => [r.total, r.existing, r.added, r.replaced, Math.round(r.coverage.perVisit), ...r.coverage.groups]).filter((n) => n > 0));
  for (const f of homes ? [] : of("devices")) {
    const own = routes.filter((r) => r.key === f.device);
    if (own.length ? !own.some((r) => [r.total, r.existing, r.added, r.replaced, Math.round(r.coverage.perVisit), ...r.coverage.groups].includes(f.count)) : !negative && !counts.has(f.count)) {
      const have = (own.length ? own : routes).map((r) => `${num(r.total)} ${r.noun}`).join(" and ") || "no devices";
      return { kind: "count", title: "Device count doesn't match", source: q.source("devices"), consequence: `The quote has ${have}. This says ${num(f.count)} ${deviceNoun(f.device, f.count)}.`, fixes: ["wording", "expand", "manual"], scope: { device: f.device, total: f.count } };
    }
  }

  // Existing devices are serviced, not installed.
  const known = !homes && routes.length > 0 && routes.every((r) => r.lines.every((e) => e.status));
  if (known && !negative && routes.every((r) => !r.added && !r.replaced) && INSTALLS.test(s) && /\b(?:stations?|devices?|traps?|equipment)\b/i.test(s) && !/\binstalled\b/i.test(s)) return { kind: "install", title: "Installation is described", source: q.source("devices") || q.source("new_equipment"), consequence: "The devices are already on site. No purchase or installation is on the quote.", fixes: ["wording", "expand"], scope: {} };

  // The schedule, and when reports come.
  if (own) return scope !== "all" ? null : ((negative || COMPARES.test(s) ? null : scheduleConflict(q, s.replace(TURNED_DOWN, " "), of("cadence").map((f) => f.frequency))) ?? (negative ? null : reportConflict(q, s)));
  for (const f of of("cadence")) {
    if (negative || COMPARES.test(s)) continue;
    if (!q.programs.some((x) => sameCadence(x.pr.frequency, f.frequency))) return { kind: "schedule", title: "Schedule doesn't match the quote", source: q.source("cadence"), consequence: `The quote is ${[...new Set(q.programs.map((x) => frequencyLabel(x.pr.frequency).toLowerCase()))].join(" and ")}. This says ${frequencyLabel(f.frequency).toLowerCase()}.`, fixes: ["wording", "expand", "manual"], scope: { frequency: f.frequency } };
  }
  return null;
}

// ───────────────────────── Sentences of the document ─────────────────────────

const unique = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

export function blockTexts(b: StoryBlock): string[] {
  switch (b.kind) {
    case "heading":
      return [b.title, b.accent, b.lead];
    case "label":
    case "paragraph":
    case "note":
      return [b.text];
    case "callout":
      return [b.title, b.text, ...(b.items ?? []).flatMap((i) => [i.title, i.body]), b.emphasis];
    case "checks":
    case "steps":
      return [b.title, ...b.items.flatMap((i) => [i.title, i.body])];
    case "darkColumns":
      return [b.title, ...b.columns.flatMap((i) => [i.title, i.body])];
    case "stats":
      return [b.title, ...b.stats.map((x) => `${x.value} ${x.label}`)];
    case "scope":
      return b.cards.flatMap((c) => [c.eyebrow, c.title, ...c.bullets]);
    case "bigNumber":
      return [b.title, `${b.value} ${b.caption}`, b.text];
    case "charge":
      return [b.title, b.text];
    case "twoLists":
      return [...b.left.items, ...b.right.items.map((x) => (NEG.test(x) ? x : `Not included: ${x}`))];
    case "priceStrip":
      return [b.note ?? ""];
    case "photo":
      return [b.caption, b.finding];
    default:
      return [];
  }
}

/** Everything the customer will read, one statement at a time. */
export function documentSentences(p: Proposal): string[] {
  const classic = (p.document.options.layout ?? "story") === "classic";
  const out: string[] = [];
  if (!classic) {
    const { hero: h, blocks } = storyOf(p);
    out.push(h.eyebrow, h.title, h.subtitle, h.tagline, ...h.stats.map((s) => `${s.value} ${s.label}`));
    for (const b of blocks) if (b.role !== "guarantee") out.push(...blockTexts(b).flatMap(splitSentences));
  } else
    for (const s of p.document.sections)
      if (s.enabled && s.type !== "triple_guarantee") {
        const not = s.type === "exclusions" ? (x: string) => (NEG.test(x) ? x : `Not included: ${x}`) : (x: string) => x;
        out.push(s.headline, s.headlineAccent, ...splitSentences(s.body).map(not), ...s.items.flatMap((i) => [i.title, ...splitSentences(i.body)]).map(not), ...splitSentences(s.callout));
      }
  return unique(out);
}

/** The text of a finished PDF as statements. Bullets and headings are separate; wrapped lines are joined. */
/**
 * A table has no full stops, so the app's own price rows would be read together with whatever is printed
 * next to them: "all at each visit" from a device list and "3 new fly lights" from a price. They are taken
 * out here. They come straight from the quote, and their presence is checked separately.
 */
export function withoutPriceRows(text: string, p: Proposal): string {
  const rows = storyOf(p).blocks.flatMap((b) => (b.role === "prices" && b.kind === "priceStrip" ? b.items.map((i) => i.label.trim()) : [])).filter(Boolean);
  return rows
    .sort((a, b) => b.length - a.length)
    .reduce((t, row) => t.replace(new RegExp(row.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "gi"), " • "), text);
}

/**
 * The text of a finished PDF without the lines that were already checked one by one. A PDF has no line ends: a
 * footer, a heading and the bullet below it come out as one sentence, so "Traps and exterior stations" and "all 28
 * traps" would be read together as 28 stations. What is left is what only the file says. A heading is only taken
 * out where it stands by itself: "40 exterior stations" in a sentence is not the heading "Exterior stations".
 */
export function onlyInFile(text: string, lines: string[]): string {
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = squash(text[i]);
    if (c) at.push(i);
    flat += c;
  }
  const gone = new Uint8Array(text.length);
  const inWord = (i: number) => /[a-z0-9]/i.test(text[i] ?? "");
  for (const line of unique(lines)) {
    const l = squash(line);
    if (l.length < 6) continue;
    const first = line[line.search(/[a-z0-9]/i)];
    for (let i = flat.indexOf(l); i >= 0; i = flat.indexOf(l, i + 1)) {
      const from = at[i], to = at[i + l.length - 1] + 1;
      const said = text.slice(from, to);
      if (!inWord(from - 1) && !inWord(to) && (text[from] === first || said === said.toUpperCase())) gone.fill(1, from, to);
    }
  }
  let out = "";
  for (let i = 0; i < text.length; i++) if (!gone[i]) out += text[i];
    else if (!i || !gone[i - 1]) out += " • ";
  return out;
}

export function pdfSentences(text: string): string[] {
  return unique(
    text
      .replace(/-\s*\n\s*/g, "-")
      .split(/[•▪●]|\n\s*\n/)
      .flatMap((x) => splitSentences(x.replace(/\s+/g, " "))),
  );
}

// ───────────────────────── Accepted terms against the job ─────────────────────────

export function termLabel(t: QuoteTerm): string {
  const money = t.cents != null ? formatMoney(t.cents).replace(/\.00$/, "") : "";
  switch (t.kind) {
    case "devices":
      return `${num(t.count ?? 0)} ${t.status ? `${t.status} ` : ""}${deviceNoun(t.device ?? "device", t.count ?? 2)}`;
    case "coverage":
      return t.share === 1 ? "Every device at every visit" : t.groups ? `${t.groups.join(", then ")} at each visit in turn` : t.count ? `${num(t.count)} at each visit` : "A share of the route at each visit";
    case "cover_all":
      return `Every device ${t.every?.n === 1 ? `once per ${t.every.unit}` : `every ${t.every?.n} ${t.every?.unit}s`}`;
    case "cadence":
      return frequencyLabel(t.frequency ?? { kind: "monthly" });
    case "term":
      return `${t.count} months`;
    case "price":
      if (t.state === "included") return "Included, no charge of its own";
      if (t.text === "each") return `${money} for each ${deviceNoun(t.device ?? "device", 1)}`;
      return t.state === "unknown" ? `${money}, not placed yet` : `${money} ${t.unit === "visit" ? perService() : t.unit === "month" ? "per month" : t.unit === "project" ? "for the job" : t.phase === "equipment" ? `for ${isGeneralEquipment(t.text) ? "equipment" : t.text!.toLowerCase()}, once` : `once${t.text ? ` for ${t.text.toLowerCase()}` : ""}`}`;
    case "initial_fee":
      return t.state === "waived" ? "Initial charge waived" : t.state === "included" ? "Initial service included" : "No initial charge";
    case "equipment_fee":
      return t.state === "included" ? `${suppliedIn(t)} included` : t.state === "waived" ? "Equipment charge waived" : "No equipment charge";
    case "extra_fees":
      return "No additional fees";
    case "installation":
      return t.state === "included" ? "Installation included" : t.state === "excluded" ? "No installation" : "Installation only";
    case "recurring_service":
      return "No recurring service";
    case "monthly_charge":
      return "No monthly charge";
    case "new_equipment":
      return "No new equipment";
    case "interior":
      return "No interior service";
    case "site_size":
      return "Leave out the building size";
    case "left_out":
      return `${t.text} taken off`;
    case "program_name":
      return t.state === "excluded" ? `Not a ${t.text} proposal` : `Named ${t.text}`;
    case "display":
      return displayLabel(t);
    default:
      return t.text ?? "";
  }
}

function jobConflict(q: QuoteFacts, t: QuoteTerm): { found: string; consequence: string } | null {
  const p = q.p;
  const programs = t.programId ? q.programs.filter((x) => x.pr.id === t.programId) : q.programs;
  if (!programs.length) return null;
  const routes = programs.flatMap((x) => x.routes);
  const charges = q.charges.filter((c) => (!t.programId || c.programId === t.programId) && c.phase !== "option");
  switch (t.kind) {
    case "devices": {
      const own = routes.filter((r) => r.key === t.device);
      const n = own.reduce((a, r) => a + (t.status === "existing" ? (r.lines.every((e) => e.status) ? r.existing : r.total) : t.status === "new" ? r.added || r.total : t.status === "replacement" ? r.replaced : r.total), 0);
      return n === t.count ? null : { found: n ? `${num(n)} ${deviceNoun(t.device ?? "device", n)} on the job` : "None on the job", consequence: "Labor, equipment and the document would be based on the wrong count." };
    }
    case "coverage": {
      const r = routes.find((x) => !t.device || x.key === t.device);
      if (!r || programs.every((x) => x.once)) return null;
      const want = t.share ? r.total * t.share : t.groups ? t.groups.reduce((a, b) => a + b, 0) / t.groups.length : (t.count ?? r.total);
      return Math.abs(r.coverage.perVisit - Math.min(want, r.total)) < 0.51 || (t.count && r.coverage.groups[0] === t.count) ? null : { found: `${num(Math.round(r.coverage.perVisit))} at each visit on the job`, consequence: "Visit labor would be planned for a different number of devices." };
    }
    case "cadence":
      return programs.some((x) => t.frequency && sameCadence(x.pr.frequency, t.frequency)) ? null : { found: `The job is ${frequencyLabel(programs[0].pr.frequency).toLowerCase()}`, consequence: "Visits, revenue and labor would all be counted wrong." };
    case "term": {
      const months = programs[0].pr.termMonths ?? p.document.options.contractMonths;
      return months === t.count ? null : { found: `The job uses ${months} months`, consequence: "Totals over the agreement would be wrong." };
    }
    case "price": {
      if (t.state === "unknown") return { found: "Not on the quote yet", consequence: "This amount needs a decision before the proposal can go out." };
      if (t.state === "included") return includedOf(p).some((x) => x.programId === t.programId) ? null : { found: charges.map((c) => `${formatMoney(c.cents)} ${UNIT_LABEL[c.unit]}`).join(", ") || "Not on the job", consequence: "The customer would be charged for something you said is included." };
      if (t.text === "each") return routes.some((r) => r.key === t.device && r.lines.some((e) => e.billable && e.unitPriceCents === t.cents)) ? null : { found: "A different price for each one, or none", consequence: "The customer would be charged a different amount." };
      const units: (string | undefined)[] = t.unit === "project" ? ["project", "once"] : [t.unit];
      return charges.some((c) => c.cents === t.cents && units.includes(c.unit)) ? null : { found: charges.length ? charges.map((c) => `${formatMoney(c.cents)} ${UNIT_LABEL[c.unit]}`).join(", ") : "No price on the job", consequence: "The customer would be charged a different amount." };
    }
    case "initial_fee": {
      const c = charges.find((x) => x.phase === "initial" && x.unit !== "project");
      return c ? { found: `${formatMoney(c.cents)} initial charge on the job`, consequence: "The customer would be billed for something you ruled out." } : null;
    }
    case "equipment_fee": {
      const c = charges.find((x) => x.phase === "equipment");
      return c ? { found: `${formatMoney(c.cents)} for equipment on the job`, consequence: "The customer would be billed for something you ruled out." } : null;
    }
    case "extra_fees": {
      const c = charges.find((x) => x.phase === "extra");
      return c ? { found: `${formatMoney(c.cents)} for ${c.label.toLowerCase()}`, consequence: "You said there are no additional fees." } : null;
    }
    case "recurring_service":
      return programs.some((x) => !x.once) ? { found: `${programs.find((x) => !x.once)!.pr.name} still repeats`, consequence: "The customer would be quoted ongoing service you ruled out." } : null;
    case "monthly_charge": {
      const c = charges.find((x) => x.unit === "month");
      return c ? { found: `${formatMoney(c.cents)} per month on the job`, consequence: "You ruled out a monthly charge." } : null;
    }
    case "new_equipment":
      return routes.some((r) => r.lines.every((e) => e.status) && (r.added || r.replaced)) ? { found: "New devices are on the job", consequence: "Equipment would be bought and installed that nobody asked for." } : null;
    case "installation":
      return t.state === "excluded" && routes.some((r) => r.lines.every((e) => e.status) && (r.added || r.replaced)) ? { found: "New devices are on the job", consequence: "Installation was ruled out." } : null;
    case "interior":
      return routes.some((r) => r.location === "interior") || programs.some((x) => x.pr.zones.some((z) => z.interior)) ? { found: "Interior devices or areas are on the job", consequence: "Interior work was ruled out." } : null;
    case "site_size":
      return p.property.squareFeet != null ? { found: `${num(p.property.squareFeet)} square feet is on file`, consequence: "It could be printed in the document." } : null;
    default:
      return null;
  }
}

// ───────────────────────── Accepted terms in the finished text ─────────────────────────

const FREQ_WORDS: Partial<Record<FrequencySpec["kind"], RegExp>> = {
  weekly: /\bweekly\b|\b(?:every|each|per|a) week\b/i,
  biweekly: /\bevery (?:two|2|other) weeks?\b|\bbi-?weekly\b/i,
  twice_monthly: /\btwice[- ](?:monthly|a month|per month|each month)\b|\b(?:two|2) (?:scheduled |service )?visits? (?:a|per|each|every) month\b|\b(?:second|both) visits? each month\b|\bfirst visit each month\b/i,
  monthly: /\bmonthly\b|\b(?:every|each|per|once a) month\b/i,
  bimonthly: /\bevery (?:other|two|2) months?\b|\bbi-?monthly\b/i,
  quarterly: /\bquarterly\b|\bevery (?:three|3) months\b|\b(?:four|4) times a year\b/i,
  semiannual: /\bsemi-?annual\w*\b|\btwice (?:a|per) year\b|\btwice[- ]yearly\b|\bevery (?:six|6) months\b/i,
  annual: /\bannual\w*\b|\byearly\b|\b(?:once|1 time) a year\b/i,
  five_day_weekly: /\bfive days (?:a|per) week\b/i,
  one_time: /\bone[- ]time\b|\bproject\b/i,
};
const STOP = new Set("the and for with that this from after each every will our your are was were has have been any all into over per its their they them then than not".split(" "));
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w));
/** Same meaning, allowing for "documented" against "document". */
const covers = (text: string, wanted: string, share = 0.6) => {
  const w = words(wanted);
  if (!w.length) return true;
  const t = text.toLowerCase();
  return w.filter((x) => t.includes(x.slice(0, Math.max(4, x.length - 3)))).length / w.length >= share;
};
const countIn = (text: string, n: number, noun: RegExp) => new RegExp(`\\b${num(n).replace(/,/g, ",?")}\\b[^.•]{0,60}?${noun.source}`, "i").test(text) || new RegExp(`${noun.source}[^.•]{0,40}?\\b${num(n).replace(/,/g, ",?")}\\b`, "i").test(text);
const nounOf = deviceText;
/** "$500" and "$500.00" are the same amount; "$5,000" is not. */
const amountPattern = (cents: number) => `\\$\\s?${num(Math.trunc(cents / 100)).replace(/,/g, ",?")}${cents % 100 ? `\\.${String(cents % 100).padStart(2, "0")}` : "(?:\\.00)?"}(?![\\d,.]*\\d)`;
const amountIn = (text: string, cents: number) => new RegExp(amountPattern(cents)).test(text);

function inDocument(q: QuoteFacts, t: QuoteTerm, text: string): "ok" | "missing" | "not_needed" {
  const has = (re: RegExp) => (re.test(text) ? "ok" : "missing");
  const pr = q.programs.find((x) => x.pr.id === t.programId) ?? q.programs[0];
  const own = onDesktop();
  switch (t.kind) {
    case "devices":
      return countIn(text, t.count ?? 0, nounOf(t.device)) ? "ok" : "missing";
    case "coverage":
    case "cover_all": {
      const r = pr?.routes.find((x) => !t.device || x.key === t.device);
      if (!r || pr.once) return "not_needed";
      if (!r.coverage.rotates) return has(own ? /\b(?:at|on|during|each|every|per)\s+(?:each\s+|every\s+)?(?:visits?|services?)\b/i : /\b(?:at|on|during|each|every|per)\s+(?:each\s+|every\s+)?visits?\b/i);
      const per = [...new Set(r.coverage.groups)];
      return per.every((n) => new RegExp(`\\b(?:remaining\\s+|other\\s+)?${num(n)}\\b[^.•]{0,80}?\\b${own ? "(?:visits?|services?)" : "visits?"}\\b`, "i").test(text)) ? "ok" : "missing";
    }
    case "cadence":
      if (own && pr) return statesSchedule(pr, text) ? "ok" : "missing";
      if (t.frequency?.kind === "custom") {
        const per = t.frequency.customPerMonth;
        const said = ["", "one", "two", "three", "four", "five", "six", "seven", "eight"][per ?? 0];
        return per ? has(new RegExp(`\\b(?:${per}${said ? `|${said}` : ""})\\s+(?:scheduled\\s+|service\\s+)?(?:visits?|times)\\s+(?:a|per|each|every)\\s+month\\b`, "i")) : text.toLowerCase().includes(frequencyLabel(t.frequency).toLowerCase()) ? "ok" : "missing";
      }
      return t.frequency?.kind === "seasonal" ? has(/\bseason|\bthrough\b/i) : FREQ_WORDS[t.frequency?.kind ?? "monthly"] ? has(FREQ_WORDS[t.frequency?.kind ?? "monthly"]!) : "ok";
    case "term":
      return has(new RegExp(`\\b${t.count}[- ]months?\\b`, "i"));
    case "price":
      if (t.state === "included") return has(/\bincluded\b|\bno (?:separate|additional|extra) charge\b/i);
      return t.state === "unknown" || t.text === "each" ? "not_needed" : has(new RegExp(amountPattern(t.cents ?? 0)));
    case "initial_fee":
      return has(/\bno (?:separate )?(?:initial|set-?up)\b|\binitial (?:charge|service|visit) is (?:waived|included)\b|\bno (?:additional|other) (?:charges?|fees?)\b/i);
    case "equipment_fee":
      return t.state === "included" ? has(/\b(?:equipment|materials?)\b[^.•]{0,60}\binclud|\binclud\w*\b[^.•]{0,60}\b(?:equipment|materials?)\b/i) : has(/\bno (?:separate )?(?:[\w-]+ (?:charge )?(?:or|and) (?:no )?)?equipment (?:charge|fee|cost)\b/i);
    case "installation":
      return t.state === "included" ? has(/\binstall\w*\b[^.•]{0,60}\binclud|\binclud\w*\b[^.•]{0,80}\binstall/i) : "not_needed";
    case "interior":
      return has(/\binterior\b[^.•]{0,80}\bnot included\b|\bexterior only\b|\bno interior\b/i);
    case "record":
    case "instruction":
      return covers(text, t.text ?? "") ? "ok" : "missing";
    case "concern":
      return covers(text, t.text ?? "", 0.5) ? "ok" : "missing";
    case "program_name":
      return t.state === "excluded" ? "not_needed" : brandsIn(text).some((b) => b.key === brandOf(t.text)) ? "ok" : "missing";
    default:
      return "not_needed";
  }
}

const PRINTED = /\$\s?\d[\d,]*(?:\.\d\d)?/;

/** Was a direction about showing something followed in the finished file? Null when nothing in the file can tell. */
function displayConflict(q: QuoteFacts, t: QuoteTerm, file: { text: string; pages?: string[]; pictures?: number }): Pick<Finding, "severity" | "title" | "found" | "consequence"> | "ok" | "not_needed" {
  const on = t.state !== "excluded";
  const show = q.p.document.options.show ?? {};
  switch (t.show) {
    case "price_first": {
      if (on || show.noPrices || !file.pages) return "not_needed";
      const amount = PRINTED.exec(file.pages[0] ?? "")?.[0];
      return amount ? { severity: "fail", title: "A price is on page one", found: `Page one shows ${amount}.`, consequence: "You asked to keep the price off the first page." } : "ok";
    }
    case "prices": {
      if (on) return "not_needed";
      const amount = PRINTED.exec(file.text)?.[0];
      return amount ? { severity: "fail", title: "A price is in the document", found: `The PDF shows ${amount}.`, consequence: "You asked to leave prices out of it." } : "ok";
    }
    case "photos":
      if (on || file.pictures == null) return "not_needed";
      return file.pictures ? { severity: "fail", title: "A photo is in the document", found: `The PDF has ${file.pictures === 1 ? "one photo" : `${file.pictures} photos`}.`, consequence: "You asked for no photos." } : "ok";
    case "total":
    case "total_monthly":
    case "total_annual":
    case "total_one_time": {
      if (!on) return "ok"; // Every amount in the text is compared with the totals one by one.
      const kind = t.show === "total" ? null : t.show.slice(6);
      const missing = q.shown.missing.filter((x) => !kind || x.kind === kind);
      if (missing.length) return { severity: "warn", title: "A total you asked for isn’t in the document", found: missing[0].why, consequence: "The customer sees each price with its unit, but not this total." };
      const lost = q.shown.list.filter((x) => (!kind || x.kind === kind) && !amountIn(file.text, x.cents));
      return lost.length ? { severity: "fail", title: "A total you asked for isn’t in the document", found: `The PDF doesn’t show the ${lost[0].label.toLowerCase()} of ${formatMoney(lost[0].cents)}.`, consequence: "You asked for it to be shown." } : "ok";
    }
    case "agreement":
      if (!on) return "ok";
      return q.p.agreement ? "ok" : { severity: "warn", title: "No agreement is attached", found: "You asked for the agreement at the end, and no file is on this proposal.", consequence: "The PDF would go out without it. Attach the approved PDF; the app never writes one." };
    default:
      return "not_needed";
  }
}
/** Missing these holds up a finished document; the rest are worth a look. */
const MANDATORY = new Set<QuoteTerm["kind"]>(["devices", "coverage", "cover_all", "cadence", "price", "record"]);

/** Prices in the supplied agreement that the quote doesn't have. */
export function agreementConflicts(p: Proposal): string[] {
  const a = p.document.options.show?.agreement ? p.agreement : null;
  if (!a || a.checked === commercialKey(p)) return [];
  const charges = chargesOf(p);
  const unitOf = { visit: perService(), month: "per month", initial: "to start" } as const;
  const text = (cents: number) => formatMoney(cents).replace(/\.00$/, "");
  return a.prices.flatMap((x) => {
    const same = charges.filter((c) => (x.unit === "initial" ? c.phase === "initial" : c.unit === x.unit));
    if (same.some((c) => c.cents === x.cents)) return [];
    const ours = same.length ? same : charges.filter((c) => c.phase !== "option").slice(0, 2);
    return [`The agreement says ${text(x.cents)} ${unitOf[x.unit]}, and the proposal says ${ours.map((c) => `${text(c.cents)} ${UNIT_LABEL[c.unit]}`).join(" and ") || "nothing about that"}.`];
  });
}

export function matchReport(p: Proposal, opts: { pdfText?: string | null; pages?: string[]; pictures?: number; mentioned?: Set<number> } = {}): MatchReport {
  const q = quoteFacts(p, opts.mentioned ?? mentionedAmounts(p));
  const desk = onDesktop();
  const findings: Finding[] = [];
  const add = (f: Omit<Finding, "id">) => {
    const id = `${f.where}:${hashOf(`${f.title}|${f.source}|${f.sentence ?? f.found}`)}`;
    if (!findings.some((x) => x.id === id || (f.sentence && x.sentence === f.sentence))) findings.push({ id, ...f });
  };
  const text = opts.pdfText?.trim() ? opts.pdfText.replace(/\s+/g, " ") : null;

  const requirements: Requirement[] = termsOf(p).filter((t) => t.kind !== "left_out" || q.leftOut.some((x) => x.term === t)).map((t) => {
    const bad = jobConflict(q, t);
    if (bad) add({ severity: "fail", title: t.kind === "price" && t.state === "unknown" ? "A price needs a decision" : `Not on the job as you asked: ${termLabel(t).toLowerCase()}`, source: t.source, found: bad.found, consequence: bad.consequence, ...(desk ? { expected: `${termLabel(t).replace(/^./, (c) => c.toUpperCase())}.` } : {}), where: "job", fixes: t.kind === "price" && t.state === "unknown" ? ["answer"] : ["refresh", "manual"], programId: t.programId });
    if (t.kind === "display") {
      const r = text ? displayConflict(q, t, { text, pages: opts.pages, pictures: opts.pictures }) : null;
      if (r && typeof r === "object") add({ ...r, source: t.source, where: "document", fixes: ["manual"] });
      return { id: t.id, label: termLabel(t), source: t.source, state: t.state, job: "ok" as const, document: !r ? ("not_checked" as const) : typeof r === "object" ? ("conflict" as const) : r };
    }
    // Without prices in the document there is nothing to look for.
    const unpriced = p.document.options.show?.noPrices && ["price", "initial_fee", "equipment_fee", "extra_fees"].includes(t.kind);
    const doc = !text ? "not_checked" : unpriced ? "not_needed" : inDocument(q, t, text);
    if (doc === "missing") add({ severity: MANDATORY.has(t.kind) ? "fail" : "warn", title: t.kind === "coverage" || t.kind === "cover_all" ? "The rotation is missing from the document" : `Missing from the document: ${termLabel(t).toLowerCase()}`, source: t.source, found: "The finished PDF doesn't say this.", consequence: t.kind === "coverage" || t.kind === "cover_all" ? "The customer could expect every device at every visit." : t.kind === "record" ? "The customer asked for it and could think it was left out." : "The customer won't see something you agreed.", ...(desk ? { expected: `${termLabel(t).replace(/[.\s]+$/, "")}.` } : {}), where: "document", fixes: ["wording", "manual"], programId: t.programId });
    return { id: t.id, label: termLabel(t), source: t.source, state: t.state, job: bad ? "conflict" : "ok", document: doc };
  });

  // A schedule nobody typed in is still part of the deal, and the customer has to read it.
  if (desk && text)
    for (const x of q.programs.filter((y) => !y.once && !termsOf(p).some((t) => t.kind === "cadence" && (t.programId === y.pr.id || (t.programId == null && q.programs.length === 1)))))
      if (!statesSchedule(x, text)) add({ severity: "fail", title: `How often ${q.programs.length > 1 ? x.pr.name : "service"} happens isn’t in the document`, source: "", found: "The finished PDF names no schedule.", expected: `${frequencyLabel(x.pr.frequency)} service.`, consequence: "The customer can’t tell how often we come, or what the price covers.", where: "document", fixes: ["refresh", "manual"], programId: x.pr.id });

  const clash = coverageConflict(p);
  if (clash) add({ severity: "fail", title: "The rotation numbers don't add up", source: q.source("coverage") || q.source("cover_all"), found: clash.text, consequence: clash.options.length ? "The customer copy has to say which stations are checked when." : "The promise can't be kept with this many visits.", where: "job", fixes: ["answer", "manual"] });

  const other = agreementConflicts(p);
  if (other.length) add({ severity: "fail", title: other.length === 1 ? "The agreement has another price" : "The agreement has other prices", source: p.agreement!.prices.find((x) => !q.charges.some((c) => c.cents === x.cents))?.source ?? "", found: other.join(" "), consequence: "The customer would get two different prices in one file.", where: "agreement", fixes: ["checked", "drop_agreement"] });
  if (p.document.options.show?.agreement && p.agreement && !p.agreement.readable) add({ severity: "warn", title: "The agreement couldn’t be compared", source: p.agreement.name, found: "It is a scan without readable text.", consequence: "Check its prices and terms yourself. It goes out exactly as it is.", where: "agreement", fixes: ["drop_agreement"] });

  // Sentences the customer will read.
  const locked = new Set(storyOf(p).blocks.flatMap((b) => (b.locked ? blockTexts(b).flatMap(splitSentences) : [])));
  const check = (s: string, scope: "all" | "strict") => {
    const c = sentenceConflict(q, s, scope);
    if (!c) return;
    const { kind, severity, ...rest } = c;
    if (desk) rest.expected ||= expectedFor(q, kind) || undefined;
    add({ ...(desk ? { kind } : {}), severity: severity ?? "fail", ...rest, found: `“${clip(s)}”`, sentence: s, where: "document", ...(locked.has(s) ? { locked: true } : {}) });
  };
  // "Keep drains clean" asks something of the customer. It doesn't offer a drain service.
  const theirs = new Set(storyOf(p).blocks.flatMap((b) => (b.kind === "twoLists" ? b.left.items.flatMap(splitSentences) : [])).concat(p.document.sections.filter((s) => s.type === "customer_responsibilities").flatMap((s) => splitSentences(s.body))));
  for (const name of [p.title, ...p.programs.map((pr) => pr.name)]) check(name, "all");
  const read = documentSentences(p);
  read.forEach((s) => theirs.has(s) && q.leftOut.some((x) => x.named(s)) ? undefined : check(s, "all"));
  // The device table comes straight from the quote. What is not included is printed without the words in front.
  const own = [...read, ...read.map((s) => s.replace(/^Not included: /, "")), ...p.programs.flatMap((pr) => routesOf(pr).map((r) => `${r.total} ${r.noun} ${routeNote(r)}`))];
  if (opts.pdfText?.trim()) pdfSentences(onlyInFile(withoutPriceRows(opts.pdfText, p), own)).forEach((s) => check(s, "strict"));

  // Nothing that carries the deal may be left out of the finished pages, whatever the page count.
  if (text && (p.document.options.layout ?? "story") !== "classic") {
    const printed = squash(text);
    const gone = new Map<string, { programId: ID | null; lines: string[] }>();
    for (const l of dealLines(p)) if (!printed.includes(squash(l.line))) gone.set(l.what, { programId: l.programId, lines: [...(gone.get(l.what)?.lines ?? []), l.line] });
    for (const [what, g] of gone) add({ severity: "fail", title: `Missing from the PDF: ${what.replace(/^W/, "w")}`, source: "", found: `The finished PDF doesn’t say “${clip(g.lines[0], 120)}”${g.lines.length > 1 ? ` and ${g.lines.length - 1} more` : ""}.`, consequence: "The customer would not see everything they are paying for.", ...(desk ? { expected: `“${clip(g.lines[0], 160)}”` } : {}), where: "document", fixes: ["refresh", "manual"], programId: g.programId });
  }

  // The same charge printed more than once reads as two fees.
  if (text)
    for (const c of q.charges.filter((x) => x.phase !== "option")) {
      const same = q.charges.filter((x) => x.cents === c.cents).length + q.shown.list.filter((x) => x.cents === c.cents).length;
      const amount = formatMoney(c.cents);
      const n = [...text.matchAll(new RegExp(amountPattern(c.cents), "g"))].length;
      if (n > same) add({ severity: "warn", ...(desk ? { kind: "twice" } : {}), title: "A charge is printed more than once", source: q.source("price"), found: `${amount} appears ${n} times`, consequence: "It can look like a second fee.", where: "document", fixes: ["wording", "manual"], programId: c.programId });
    }

  // A calculated price nobody confirmed is fine in a draft but can't go out. In a proposal built step
  // by step, the Pricing step is that confirmation.
  for (const x of openOf(p)) add({ severity: "fail", title: "A service has no price yet", source: "", found: `${p.programs[x.program].name}: no price`, consequence: "The document shows where it goes. Enter the time or your price before the proposal goes out.", ...(desk ? { expected: "The time per service, or your own price." } : {}), where: "estimate", fixes: ["answer"], programId: x.programId });
  const written = isWritten(p);
  const start = (c: Charge) => c.phase === "initial" && !p.programs.find((x) => x.id === c.programId)?.pricing.initialOverride && !!p.programs.find((x) => x.id === c.programId)?.pricing.initialTimes;
  for (const c of written ? q.charges.filter((x) => !x.confirmed && start(x)) : []) add({ severity: "fail", title: "The initial service isn’t confirmed", source: "", found: `${formatMoney(c.cents)} one time${p.programs.length > 1 ? ` for ${p.programs.find((x) => x.id === c.programId)?.name ?? c.label}` : ""}`, consequence: "You didn’t mention an initial charge, so it starts at a multiple of the regular price. Confirm it, choose another or take it out.", ...(desk ? { expected: "An initial price you have confirmed, or none." } : {}), where: "estimate", fixes: ["answer"], programId: c.programId });
  for (const c of written ? q.charges.filter((x) => !x.confirmed && !start(x)) : []) add({ severity: "fail", title: "A calculated price isn't confirmed", source: "", found: `${formatMoney(c.cents)} ${UNIT_LABEL[c.unit]}${p.programs.length > 1 ? ` for ${p.programs.find((x) => x.id === c.programId)?.name ?? c.label}` : ""}`, consequence: "It was worked out from time on site. Confirm it or set your own before the proposal goes out.", ...(desk ? { expected: "A price you have confirmed or typed yourself." } : {}), where: "estimate", fixes: ["answer"], programId: c.programId });

  const order = (f: Finding) => (f.severity === "fail" ? 0 : 1);
  findings.sort((a, b) => order(a) - order(b));
  return { requirements, findings, checkedPdf: !!text };
}

/** Anything here must be settled before the proposal is marked ready, approved, downloaded as final or shared. */
export const blockers = (r: MatchReport): Finding[] => r.findings.filter((f) => f.severity === "fail");

const AMOUNT = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:dollars|bucks)\b/gi;

/** Totals that follow from the prices on the quote: a month, a year, the whole term. */
export function derivedTotals(p: Proposal): Set<number> {
  const f = profitOf(p, {});
  const out = new Set<number>([...Object.values(f.sums).map((x) => x.revenue), ...f.revenue.map((l) => l.cents)].filter((x): x is number => !!x));
  let all: number | null = 0;
  for (const c of chargesOf(p)) {
    if (c.phase !== "recurring") continue;
    const pr = p.programs.find((x) => x.id === c.programId);
    const visits = pr && visitsPerCalendarMonth(pr.frequency);
    const month = c.unit === "month" ? c.cents : visits ? c.cents * visits : null;
    if (month) out.add(month).add(month * 12);
    all = month == null || all == null ? null : all + month;
  }
  if (all) out.add(all).add(all * 12);
  return out;
}

/**
 * Amounts a document may repeat although nothing on the quote costs that: an earlier price the rep
 * compared with, a discount, or a total that is still right. A price that has been replaced, a
 * customer's asking price and a cost never count.
 */
export function comparableAmounts(p: Proposal, texts: string[]): Set<number> {
  const totals = derivedTotals(p);
  const out = new Set<number>();
  for (const t of texts) {
    const amounts = [...t.matchAll(AMOUNT)].map((m) => Math.round(Number((m[1] ?? m[2]).replace(/,/g, "")) * 100));
    if (!amounts.length) continue;
    const prices = readFacts(t).filter((f): f is FactOf<"price"> => f.kind === "price");
    for (const cents of amounts) {
      const said = prices.filter((f) => f.cents === cents);
      if (totals.has(cents) || !said.length || said.some((f) => f.role === "was" || f.role === "discount")) out.add(cents);
    }
  }
  return out;
}

/** The same for everything the rep has said in this conversation and accepted since. */
export const mentionedAmounts = (p: Proposal): Set<number> => comparableAmounts(p, [...(p.chat ?? []).filter((t) => t.role === "user").map((t) => t.text), ...termsOf(p).map((t) => t.source)]);

/** Accepted terms that apply to a program, as short lines for Claude and for the checks. */
export const acceptedLines = (p: Proposal): string[] =>
  termsOf(p)
    .filter((t) => t.state !== "unknown" && (t.kind !== "left_out" || leftOut(p).some((x) => x.term === t)))
    .map((t) => {
      const pr = p.programs.length > 1 && t.programId ? p.programs.find((x) => x.id === t.programId) : null;
      return `${pr ? `${pr.name}: ` : ""}${termLabel(t)}${t.source ? ` (“${clip(t.source, 160)}”)` : ""}`;
    });
