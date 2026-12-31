import { normalizeNumberWords } from "../commands/parse";
import { ANY_DEVICE, deviceIn, type DeviceKey } from "./devices";

/**
 * What a word such as "monthly" says in a sentence. Five different things can happen every month: a
 * service, every device being reached once, a rotation coming round, a bill and a report. They are
 * told apart here, so "all 80 stations are checked monthly" is never read as a monthly service.
 */
export type PeriodRole = "service" | "coverage" | "rotation" | "billing" | "report";
export interface Period {
  role: PeriodRole;
  /** "Twice a month" is 2 times in 1 month, "every two months" is once in 2. */
  times: number;
  every: { n: number; unit: "week" | "month" | "quarter" | "year" };
  perYear: number;
  /** "At least once a month." */
  least: boolean;
  /** "All 80 stations": the number that was named. */
  count?: number;
  /** It says "all" or "every". "We service the 80 stations twice a month" may only mean the visits. */
  all?: true;
  device?: DeviceKey;
  /** The part of the sentence it belongs to. */
  clause: string;
  /** The words right around it: "interior service" for the first of "weekly interior and monthly exterior service". */
  about: string;
  start: number;
  end: number;
}

const PER_YEAR = { week: 52, month: 12, quarter: 4, year: 1 } as const;
type Unit = keyof typeof PER_YEAR;
const UNIT = "(week|month|quarter|year)";
const ADVERB: Record<string, Unit> = { weekly: "week", monthly: "month", quarterly: "quarter", annually: "year", annual: "year", yearly: "year" };
const FULL = "(?:calendar\\s+|single\\s+|full\\s+|given\\s+)?";
const COMES = "(?:visits?|services?|times|treatments?|inspections?|trips?|stops?|rounds?|appointments?|checks?|passes|readings?|looks?|records?|opportunit(?:y|ies)|chances?)";

/** Every way to write how often. Longest first, so "twice a month" is not read as "a month". */
const TIME = new RegExp(
  [
    // 1 least, 2 once or twice, 3 count, 4 unit: "at least once a month", "4 times per month"
    `\\b(?:(at least|no less than|a minimum of)\\s+)?(?:(once|twice)|(\\d+)\\s*(?:x|times))\\s*(?:a|per|each|every|\\/|in (?:a|each|every))\\s*${FULL}${UNIT}\\b`,
    // 5 count, 6 unit: "2 visits a month"
    `\\b(\\d+)\\s*(?:(?!(?:at|on|in|during|of|for|and|stations?|devices?|traps?)\\b)[a-z-]+\\s+){0,3}?${COMES}\\s*(?:a|per|each|every|\\/|in (?:a|each|every))\\s*${FULL}${UNIT}\\b`,
    // 7 number, 8 "other", 9 unit: "every 2 months", "every other week", "every month"
    `\\bevery\\s+(?:(\\d+)\\s+|(other)\\s+)?${FULL}${UNIT}s?\\b`,
    // 10 unit: "each month", "per month", "within the month"
    `\\b(?:each|per|(?:within|over|during|inside|in|by the end of|in the course of)\\s+(?:a|the|each|every|1|the same|any|that))\\s+(?:and every\\s+)?${FULL}(?:same\\s+)?${UNIT}\\b`,
    // 11 how many, 12 adverb: "twice monthly", "bi-weekly", "monthly"
    `\\b(?:(once|twice|\\d+\\s*(?:x|times)|semi|bi)[\\s-]*)?(weekly|monthly|quarterly|annually|annual|yearly)\\b`,
  ].join("|"),
  "g",
);

const DONE = "(?:inspected|serviced|checked|covered|reached|visited|opened|seen|read|looked at|maintained|tended|completed|done)";
const DOES = "(?:inspect|service|check|cover|reach|visit|open|read|look at|maintain|tend|complete)(?:s|es|ing)?";
const NOT_TIME = "(?!\\s*(?:other\\s+)?(?:\\d+\\s+)?(?:day|week|month|quarter|year|time|visit|service|trip|people|person|hour|minute|site|building|location)s?\\b)";
const DETERMINER = "(?:(?:all|every|each|both|any|these|those|your|our|its|of|the|same|full|entire|whole|\\d[\\d,]*)\\s+)*";
/** Every device, or a stated number of them. */
const SET = new RegExp(
  [
    `\\b(?:all|every|each|both|any)\\b${NOT_TIME}(?:\\s+(?:of|the|your|our|these|those|its|\\d[\\d,]*))*\\s+(?:${ANY_DEVICE}|routes?|groups?|sets?|points?|units?)\\b`,
    `\\b(?:all|each|every (?:1|one)|every single (?:1|one)|both)\\s+(?:(?:is|are|get|gets|will|being|still)\\b|of\\s+(?:them|these|those)\\b|(?:of\\s+)?(?:the\\s+|your\\s+)?\\d[\\d,]*\\b${NOT_TIME}|(?:[a-z]+ly\\s+)?${DONE}\\b)`,
    "\\bevery (?:1|one)\\b(?!\\s+of\\s+(?:our|your)\\b)",
    "\\b(?:full|complete|entire|whole|total)\\s+(?:[\\w-]+\\s+){0,2}?(?:coverage|routes?|set)\\b",
    // "A full exterior check every month", "a complete reading of the perimeter": all of it once. "We complete inspections" is a verb.
    "\\b(?:full|entire|whole|(?:a|the|1|each|every|another|our|your|single)\\s+complete)\\s+(?:[\\w-]+\\s+){0,2}?(?:checks?|inspections?|readings?|rounds?|circuits?|sweeps?|pass(?:es)?)\\b",
    "\\b100\\s?%\\s+(?:of\\b|coverage\\b)",
    "\\bcoverage\\b",
  ].join("|"),
);
// "Every one of the 80 stations" is all of them, and not one of 80.
const PART = /(?<!\b(?:every|each)\s)\b(\d[\d,]*)\s+(?:out\s+)?of\s+(?:the\s+|your\s+|all\s+)*(\d[\d,]*)\b/;
/** "80 of 80" is every device. "40 of 80" is one group of them, whatever else the words say. */
const whole = (t: string) => {
  const part = PART.exec(t);
  return part ? part[1] === part[2] : SET.test(t);
};
/** "Stations are checked", "inspects the stations": the devices themselves are what happens monthly. */
const TENDED = `\\b${ANY_DEVICE}\\s+(?:(?:is|are|get|gets|will be|being|to be|stay|stays)\\s+)?(?:[a-z]+ly\\s+|each\\s+|still\\s+)?${DONE}\\b`;
const TENDS = `\\b${DOES}\\s+${DETERMINER}${ANY_DEVICE}\\b`;
const PASSIVE = new RegExp(TENDED);
const THINGS = new RegExp(`${TENDED}|${TENDS}`);
const ACTS = new RegExp(`\\b(?:${DONE}|${DOES}|coverage|gets?|receives?)\\b`);
const NAMED = new RegExp(`\\b${ANY_DEVICE}\\b`);
/** "Dock 4", "doors 5 and 6": a numbered place. */
const AT_PLACE = /\b(?:docks?|doors?|bays?|rooms?|buildings?|suites?|units?|floors?|lines?|aisles?|zones?|areas?|gates?|warehouses?|levels?|wings?|coolers?|freezers?|sections?|halls?|kitchens?)\s+(?:doors?\s+)?\d{1,3}\b(?!\s*(?:%|percent|times|visits?|services?|weeks?|months?))/;

/** Where one thing ends and the next begins. A comma inside a number is none. */
const BREAK = /[;:—–()]|,(?!\d{3}\b)|\.(?=\s|$)|\s-\s|\b(?:so that|so|which|while|whereas|but|because|since|then|meaning|giving|keeping|letting|leaving)\b|\band(?=\s+(?:we|you|they|it|each|every|all|both|the|your|our|a|an|its|\d|invoic|bill|report|record|send|shar)\b)/g;

/** "The first visit each month": one of several, so it doesn't count the visits. */
const POSITION = /\b(?:1st|2nd|3rd|\dth|first|second|third|fourth|fifth|sixth|last|final|next|other|same|both|either|busiest)\s+(?:scheduled\s+|service\s+|regular\s+)?(?:visits?|services?|trips?|days?|weeks?|half)?\s*(?:of|in|during)?\s*$/;
/** "Two complete readings of the perimeter each month": counted, with words in between. */
const COUNTED = new RegExp(`\\b(\\d+)\\s+(?:(?!(?:at|on|in|during|for|stations?|devices?|traps?)\\b)[a-z-]+\\s+){0,3}?${COMES}\\b[^.]{0,50}$`);
/** Words right after "monthly" that say what it is. A verb or an "and" in between starts something else. */
const LINK = "(?:(?!(?:and|or|but|to|that|which|who|is|are|was|were|we|you|it|keeps?|helps?|gives?|shows?|lets?|adds?|means?|for|at|on|in|of|with|from|by)\\b)[a-z-]+\\s+)";
const BILL_AFTER = new RegExp(`^\\s*${LINK}{0,2}?(?:prices?|charges?|fees?|rates?|billing|bills?|invoic\\w*|payments?|costs?|amounts?|totals?|statements?|budget|subscription|spend|investment|installments?|line)\\b`);
const REPORT_AFTER = new RegExp(`^\\s*${LINK}{0,2}?(?:reports?|reporting|summar(?:y|ies)|logs?|records?|reviews?|meetings?|calls?|check-?ins?|trends?|updates?|scorecards?|comparisons?|documentation|paperwork|history|picture|analysis|findings|notes?|snapshots?)\\b`);
const TURN_AFTER = new RegExp(`^\\s*${LINK}{0,2}?(?:rotations?|cycles?|rounds?|alternation)\\b`);
const COVER_AFTER = new RegExp(`^\\s*${LINK}{0,2}?coverage\\b|^\\s*${LINK}{0,3}?(?:checks?|inspections?|servicing|look|visits?)\\s+(?:of|to|for|at)\\s+${DETERMINER}(?:${ANY_DEVICE}|routes?|groups?|(?:1|one|them)\\b)|^\\s*(?:${ANY_DEVICE})\\s+(?:checks?|inspections?)\\b`);
const SERVICE_AFTER = new RegExp(`^\\s*(?:(?:and|&)\\s+)?(?:${LINK}|(?:and|&)\\s+){0,5}?(?:services?|visits?|programs?|treatments?|monitoring|maintenance|trips?|stops?|appointments?|plan|pest control|rodent control|control|frequency|cadence|intervals?|rhythm|pace|schedule)\\b`);
const BILL_BEFORE = /\b(?:bill(?:ed|ing|s)?|invoic\w*|charg(?:e|ed|es|ing)|pay(?:able|s|ments?)?|paid|due|priced)\b[^$]{0,40}$/;
const REPORT_BEFORE = /\b(?:report(?:s|ed|ing)?|summari[sz]\w*|summary|document(?:s|ed|ing)?|logged|logs?|record(?:s|ed|ing)?|shar(?:e|es|ed|ing)|sen[dt]s?|e-?mail\w*|review(?:s|ed|ing)?|compar(?:e|es|ed|ing)|meet(?:s|ing)?|discuss\w*|go(?:es)? over|track(?:s|ed|ing)?|updated?)\b[^.]{0,70}$/;
const REPORT_WORDS = /\b(?:a|the|your)?\s*(?:written |complete |full )?(?:report|record|summary|log|review)s?\b/g;
const TURN_BEFORE = /\b(?:rotat\w*|alternat\w*|cycles?|rounds?)\b[^.]{0,50}$/;

/** Words of our own work. "We inspect the docks weekly" is a schedule, "trucks arrive weekly" is not. */
const OURS = new RegExp(`\\b(?:servic\\w*|visit\\w*|inspect\\w*|check\\w*|treat\\w*|monitor\\w*|maint\\w*|programs?|control|technicians?|orkin|we|our|pros?|specialists?|routes?|coverage|schedul\\w*|frequency|returns?|trips?|stops?|rounds?|cover\\w*|plan|agreement|the work|appl(?:y|ied|ication\\w*)|spray\\w*|bait\\w*|trapp\\w*)\\b|\\b${ANY_DEVICE}\\b`);
const PLACE = /\b(?:rodents?|mice|rats?|roach\w*|cockroach\w*|ants?|fly|flies|insects?|pests?|birds?|interior|exterior|inside|outside|perimeter)\b/;
const HAPPENS = /\b(?:chang\w*|arriv\w*|shift\w*|vary|varies|varied|mov(?:e|es|ed|ing)|pass(?:es|ed|ing)?|turn(?:s|ed|ing)?|deliver\w*|ship\w*|receiv\w*|comes?|came|coming|grow\w*|ris(?:e|es|ing)|build\w*|enter\w*|appear\w*)\b/;
const SMALL = /\b(?:a|an|the|on|at|in|of|to|for|and|or|by|from|with|between|after|before|during|per|each|every|is|are|starting|start|hours?|am|pm|a\.m\.|p\.m\.|mornings?|afternoons?|evenings?|nights?|weekdays?|weekends?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|march|april|may|june|july|august|september|october|november|december|\d+)\b/g;
/** Something that happens at the customer's and not our service: "dock traffic changes every week". */
const theirs = (words: string) => !OURS.test(words) && (HAPPENS.test(words) || (!PLACE.test(words) && (words.replace(SMALL, " ").match(/[a-z][a-z'-]*/g) ?? []).length > 1));

/** Reads a sentence. Numbers in words count, and the positions belong to the text `said` returns. */
export const said = (sentence: string) => normalizeNumberWords(sentence).toLowerCase().replace(/[’‘]/g, "'");

export const periodsIn = (sentence: string): Period[] => read(sentence).flatMap((x) => ("role" in x ? [x] : []));

/** Every time word: a period, or only its place in the text when it counts nothing. */
function read(sentence: string): (Period | { start: number; end: number })[] {
  const t = said(sentence);
  const cuts = [0, ...[...t.matchAll(BREAK)].flatMap((m) => [m.index!, m.index! + m[0].length]), t.length];
  const all = [...t.matchAll(TIME)];
  return all.map((m, i) => {
    const [start, end] = [m.index!, m.index! + m[0].length];
    const unit = (m[4] ?? m[6] ?? m[9] ?? m[10] ?? ADVERB[m[12] ?? ""]) as Unit | undefined;
    // "Each month's record" and "the first visit each month" say when, not how often.
    if (!unit || /^'s?\b/.test(t.slice(end)) || (m[10] && POSITION.test(t.slice(0, start)))) return { start, end };
    // "Every 12 months for 24 months" counts the agreement, and "this year" is no schedule.
    const how = m[11]?.replace(/\s+/g, "");
    let times = m[2] === "twice" || how === "twice" ? 2 : m[3] ? Number(m[3]) : m[5] ? Number(m[5]) : how && /^\d/.test(how) ? parseInt(how, 10) : how === "semi" ? 2 : 1;
    const n = m[7] ? Number(m[7]) : m[8] ? 2 : how === "bi" ? 2 : 1;
    if (!times || !n) return { start, end };
    // "Semi-annual" is twice a year; "semi-monthly" twice a month.
    let perYear = (PER_YEAR[unit] * times) / n;
    const from = Math.max(...cuts.filter((c) => c <= start)),
      to = Math.min(...cuts.filter((c) => c >= end));
    // "Every month, all 80 stations are opened": time words on their own belong to the words next to them.
    const alone = !/[a-z0-9]/.test(t.slice(from, start) + t.slice(end, to));
    const next = alone ? cuts.filter((c) => c > to).find((c) => /[a-z0-9]/.test(t.slice(to, c))) : undefined;
    const [a, z] = alone && !/[a-z0-9]/.test(t.slice(0, from)) && next ? [from, next] : [from, to];
    const clause = t.slice(a, z);
    // Two of them in one breath share it: "twice a month | with monthly coverage of all 80 stations".
    const left = Math.max(a, ...all.slice(0, i).map((x) => x.index! + x[0].length)),
      right = Math.min(z, ...all.slice(i + 1).map((x) => x.index!));
    const visits = m[10] ? COUNTED.exec(t.slice(left, start)) : null;
    if (visits) [times, perYear] = [Number(visits[1]), PER_YEAR[unit] * Number(visits[1])];
    const found = roleOf({
      before: t.slice(left, start),
      after: m[12] && !alone ? t.slice(end, right) : "",
      own: t.slice(left, right),
      rest: `${t.slice(left, start)} ${t.slice(end, right)}`,
      clause,
      back:
        t
          .slice(0, a)
          .split(/[.;](?:\s|$)/)
          .at(-1) ?? "",
      alone,
      counted: !!m[5] || !!visits,
      span: m[10] != null && /^(?:within|over|during|inside|in|by)\b/.test(m[0]),
    });
    if (!found) return { start, end };
    const [role, near] = found;
    // "All 80 stations", "80 of 80", "the 80 bait stations".
    const total = /\b(?:all|each of|the)\s+(?:of\s+)?(?:the\s+|your\s+)?(\d[\d,]*)\b(?!\s*(?:day|week|month|quarter|year|time|visit|service|people|person|hour|minute|group|route|set|section)s?\b)/.exec(near) ?? /\b\d[\d,]*\s+of\s+(?:the\s+|your\s+|all\s+)?(\d[\d,]*)\b/.exec(near) ?? new RegExp(`\\b(\\d[\\d,]*)\\s+${ANY_DEVICE}\\b`).exec(near);
    return {
      role,
      times,
      every: { n, unit },
      perYear,
      least: !!m[1],
      ...(role === "coverage" && total ? { count: Number(total[1].replace(/,/g, "")) } : {}),
      ...(role === "coverage" && whole(near) ? { all: true as const } : {}),
      device: deviceIn(near) ?? deviceIn(t),
      clause: clause.trim(),
      about: `${t
        .slice(left, start)
        .split(/\band\b|,/)
        .at(-1)} ${t.slice(end, right).split(/\band\b|,/)[0]}`
        .replace(/\s+/g, " ")
        .trim(),
      start,
      end,
    };
  });
}

interface Around {
  /** The words before it, up to the last time word or the start of the clause. */ before: string;
  /** The words after it, when it can describe them: "monthly report", but not "once a month we report". */ after: string;
  own: string;
  /** The same words without the time word itself. */ rest: string;
  clause: string;
  /** The sentence before this clause. */ back: string;
  /** The clause is the time word and nothing else. */ alone: boolean;
  /** "2 visits a month": the visits are counted. */ counted: boolean;
  /** "Within the month", "over the year". */ span: boolean;
}
const PEOPLE = /\b(?:we|orkin|technicians?|service|program|visits?)\b/;

/** What it is about, and the words that say so. Null when it counts nothing. */
function roleOf({ before, after, own, rest, clause, back, alone, counted, span }: Around): [PeriodRole, string] | null {
  if (/\$\s?[\d,.]+\s*(?:k\b)?\s*(?:flat|even|total)?\s*$/.test(before) || (!counted && BILL_AFTER.test(after))) return ["billing", clause];
  if (counted) return ["service", clause];
  // "The second visit completes the monthly inspection": the round that comes to its end.
  if (TURN_AFTER.test(after) || (/\b(?:complet|finish|clos)\w*\s+(?:the|each|every|a|our|your|its)\s*$/.test(before) && /^\s*(?:inspections?|checks?|rounds?|reviews?|readings?)\b/.test(after))) return ["rotation", clause];
  if (COVER_AFTER.test(after)) return ["coverage", clause];
  if (REPORT_AFTER.test(after)) return ["report", clause];
  if (SERVICE_AFTER.test(after)) return ["service", clause];
  // "Dock 4 is seen every two weeks": a place comes up as often as the visits do, whatever was said about the stations before.
  if (AT_PLACE.test(own) && !NAMED.test(own) && !SET.test(own)) return !alone && theirs(rest) ? null : ["service", own];
  // "80 exterior stations, each checked monthly" and "each station: once a month": what is checked was named just before.
  const near = alone || !(SET.test(own) || NAMED.test(own)) ? `${back} ${clause}` : own;
  if (span) return whole(own) && ACTS.test(own) ? ["coverage", own] : null;
  if (REPORT_BEFORE.test(before) && !new RegExp(`\\b(?:${DONE}|${DOES})\\b`).test(own.replace(REPORT_WORDS, " "))) return ["report", clause];
  const part = PART.exec(near);
  const reached = part && part[1] !== part[2] ? false : alone ? whole(near) || PASSIVE.test(near) : whole(own) || THINGS.test(own) || (NAMED.test(own) && THINGS.test(clause)) || (new RegExp(`\\b(?:${DONE}|each|them)\\b`).test(own) && (whole(near) || NAMED.test(near)) && !PEOPLE.test(own));
  if (reached && !/\b(?:service|program|visits?)\s+(?:is|are|runs?|happens?|takes? place)\b/.test(before)) return ["coverage", near];
  if (TURN_BEFORE.test(before)) return ["rotation", clause];
  if (BILL_BEFORE.test(before)) return ["billing", clause];
  if (REPORT_BEFORE.test(before)) return ["report", clause];
  return !alone && theirs(rest) ? null : ["service", clause];
}

/** The same text with nothing but its schedule left: every other time word is blanked. `only` keeps one of several. */
export function serviceOnly(sentence: string, only?: Period): string {
  let t = said(sentence);
  for (const p of read(sentence)) if (only ? p.start !== only.start : !("role" in p) || p.role !== "service") t = t.slice(0, p.start) + " ".repeat(p.end - p.start) + t.slice(p.end);
  return t;
}
