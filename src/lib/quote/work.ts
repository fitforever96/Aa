import type { Cents } from "../types";
import { durationsIn, RATE_WORDS } from "../engine/duration";
import { dollarsToCents } from "../engine/money";
import { deviceIn } from "./devices";

/**
 * What a sentence says about the work itself: how long a service takes, what an hour or a door sells
 * for, how many doors a service covers, which common areas belong to it, and how the initial service
 * is priced. Like the rest of the reader it never guesses, and it does no sums.
 */
export type WorkBody =
  /** `more`: "30 minutes longer" changes the time that is there. */
  | { kind: "time"; minutes: number; of: "service" | "first" | "areas"; more?: 1 | -1 }
  | { kind: "rate"; cents: Cents }
  | { kind: "door"; cents: Cents }
  | { kind: "doors"; groups: number[]; of?: number }
  /** `how`: "also the gym" adds to the areas that are there, "leave out the laundry" takes one away, "only the lobby" starts over. */
  | { kind: "areas"; list: string[]; state: "selected" | "excluded" | "included" | "no_charge"; how?: "add" | "drop" | "only" }
  | { kind: "times"; times: number };

const DOORS = "(?:apartments?|units?|doors?|apts?|homes?|suites?|residences?)";
const VISIT = "(?:scheduled\\s+|regular\\s+)?(?:service|visit|trip|stop|appointment)s?";
const FIRST = /\b(?:initial|first\s+(?:service|visit|treatment|one)|start[ -]?up|set[ -]?up|kick[ -]?off|onboarding)\b/;
const COST = /\b(?:costs?|costing|pay|pays|paid|wages?|loaded|burden\w*|salar\w+|expenses?|payroll)\b/;
/** Work that is priced for each unit on its own, and never by the door of a rotation. */
const SPECIAL = /\b(?:bed\s*bugs?|heat|canine|clean[ -]?outs?|fumigat\w*|flea|exclusion|per nest)\b/;

const AREA: [RegExp, string][] = [
  [/\blobb(?:y|ies)\b/, "Lobby"],
  [/\blaundr(?:y|ies)(?:\s+(?:rooms?|areas?|facilit(?:y|ies)))?\b/, "Laundry"],
  [/\b(?:trash|garbage|refuse|compactor|waste)\s*(?:rooms?|chutes?|areas?)?\b/, "Trash rooms"],
  [/\b(?:corridors?|hallways?|halls)\b/, "Corridors"],
  [/\b(?:mechanical|boiler)(?:\s+(?:rooms?|areas?|spaces?))?\b/, "Mechanical rooms"],
  [/\butility\s+(?:rooms?|areas?)\b/, "Utility rooms"],
  [/\b(?:club\s?house|community\s+(?:rooms?|center))\b/, "Clubhouse"],
  [/\b(?:gym|fitness(?:\s+(?:center|room))?)\b/, "Fitness center"],
  [/\bpool(?:\s+(?:area|house|deck))?\b/, "Pool area"],
  [/\bmail\s?rooms?\b/, "Mail room"],
  [/\b(?:leasing|management)\s+office\b/, "Leasing office"],
  [/\bstair(?:s|wells?|cases?)\b/, "Stairwells"],
  [/\belevators?\b/, "Elevators"],
  [/\bbasements?\b/, "Basement"],
  [/\b(?:garages?|parking\s+(?:garage|area|level)s?)\b/, "Garage"],
  [/\bstorage\s+(?:rooms?|areas?|lockers?)\b/, "Storage rooms"],
  [/\bdining\s+(?:rooms?|halls?|areas?)\b/, "Dining room"],
  [/\b(?:main|commercial|common|central)\s+kitchens?\b/, "Kitchen"],
  [/\b(?:public|common)\s+(?:rest\s?rooms?|bathrooms?)\b|\brest\s?rooms?\b/, "Restrooms"],
  [/\bnurs(?:e|es|ing)(?:['’]s?)?\s+stations?\b/, "Nurse stations"],
  [/\bbreak\s?rooms?\b/, "Break room"],
];
/** The areas a text names, in the order it names them. */
export const areasIn = (text: string): string[] =>
  AREA.map(([re, name]) => ({ name, at: text.toLowerCase().search(re) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.name);
const COMMON = /\b(?:common|shared|public|amenity)\s+(?:areas?|spaces?)\b/;

const MONEY = "(?:\\$\\s?(\\d[\\d,]*(?:\\.\\d{1,2})?)|\\b(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(?:dollars|bucks))";
const cents = (m: RegExpMatchArray, from = 1) => dollarsToCents((m[from] ?? m[from + 1] ?? "").replace(/,/g, ""));
const int = (s: string) => Number(s.replace(/,/g, ""));

/** "$20 per door", "$18.75/unit", "30 doors at $20 each", "door rate $20". */
const DOOR_PRICE = [new RegExp(`${MONEY}\\s*(?:\\/|per|an?|each|every|for each|for every)\\s*(?:occupied\\s+|serviced\\s+|resident\\s+)?(?:apartment|unit|door|apt|home|suite|residence)\\b`), new RegExp(`\\b(?:door|unit|apartment)\\s+(?:rate|price|charge)\\s*(?:is|of|at|to|:|=)?\\s*${MONEY}`), new RegExp(`\\bprice\\s+(?:per|a|for each)\\s+(?:door|unit|apartment)\\s*(?:is|of|at|to|:|=)?\\s*${MONEY}`), new RegExp(`(?<=\\b\\d[\\d,]*\\s+${DOORS}\\s+(?:\\w+\\s+){0,2}?(?:at|@|for|x|×)\\s*)${MONEY}(?:\\s+(?:each|apiece|a\\s?piece|per))?(?!\\s*(?:\\/|per|an?|each|every)\\s*(?:${VISIT}|month|hour|week))`)];

/** Where a price per door stands in a sentence, so it is never read as the price of a device. */
export function doorPrices(t: string): { cents: Cents; start: number; end: number }[] {
  if (deviceIn(t) || SPECIAL.test(t)) return [];
  const out: { cents: Cents; start: number; end: number }[] = [];
  for (const re of DOOR_PRICE)
    for (const m of t.matchAll(new RegExp(re.source, "g"))) {
      const c = cents(m);
      if (c != null && !out.some((x) => m.index < x.end && m.index + m[0].length > x.start)) out.push({ cents: c, start: m.index, end: m.index + m[0].length });
    }
  return out;
}

const NUMBER = "(\\d[\\d,]*)";
/** "30 of the 120 apartments at each service", "service 30 units per visit", "30 doors on the rotation". */
const PER_SERVICE = [
  new RegExp(`\\b${NUMBER}\\s+(?:of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+)?(?:\\w+\\s+)?${DOORS}\\s+(?:(?:are|get|is|will be|to be|being)\\s+)?(?:(?:serviced|treated|inspected|done|covered|scheduled|visited|rotated)\\s+)?(?:(?:at|on|for|during|in)\\s+)?(?:per|each|every|a|an|this|one)\\s+${VISIT}\\b`),
  new RegExp(`\\b${NUMBER}\\s+(?:of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+)?${DOORS}\\s+(?:(?:are|is|will be)\\s+)?(?:on|in)\\s+(?:the|each|every|this|a)\\s+rotation\\b`),
  new RegExp(`\\b${NUMBER}\\s+(?:of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+)?(?:${DOORS}\\s+)?(?:are\\s+)?(?:serviced|scheduled|rotated)\\s+(?:at\\s+\\$|(?:(?:at|on|for|during)\\s+)?(?:per|each|every|this|a)\\s+${VISIT}\\b)`),
  new RegExp(`\\b(?:rotat\\w+(?:\\s+of)?|rotation\\s+(?:of|is))\\s+${NUMBER}\\s+(?:of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+)?${DOORS}\\b`),
  new RegExp(`\\b(?:${VISIT}\\s+covers?|(?:each|every|per)\\s+${VISIT}:?,?\\s+(?:we\\s+(?:will\\s+)?)?(?:service|treat|do|cover|inspect)s?)\\s+${NUMBER}\\s+(?:of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+)?${DOORS}\\b`),
];
/** "30 of the 120 units" is a rotation only when the words around it speak of servicing them. "6 of the 120 units have roaches" isn't one. */
const SOME_OF = new RegExp(`\\b${NUMBER}\\s+of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+${DOORS}\\b`);
const SERVICED_AFTER = new RegExp(`^\\s*(?:(?:are|get|gets|will\\s+be|to\\s+be|being)\\s+)?(?:serviced|treated|inspected|covered|scheduled|rotated|done)\\b|^\\s*(?:at|@|for|x|×)\\s*\\$|^\\s*(?:at|on|for|during|per|each|every)\\s+(?:(?:each|every|the|a|one)\\s+)?(?:${VISIT}|rotation|month|week|quarter|time)\\b|^\\s*(?:monthly|weekly|biweekly|quarterly)\\b`);
const SERVICED_BEFORE = /\b(?:servic(?:e|es|ing)|treat(?:s|ing)?|cover(?:s|ing)?|inspect(?:s|ing)?|do|doing|rotat\w*|schedul\w*|quote|bill(?:\s+for)?|make\s+(?:it|that)|change\s+(?:it\s+)?to|instead)\s+(?:only\s+|just\s+|up\s+to\s+|about\s+)?$/;
/** "30 doors at $20": the price per door says what the count is. */
const WITH_PRICE = new RegExp(`\\b${NUMBER}\\s+(?:\\w+\\s+)?${DOORS}\\s+(?:\\w+\\s+){0,2}?(?:at|@|for|x|×)\\s*\\$`);
const ORDINALS = ["(?:1st|first)", "(?:2nd|second)", "(?:3rd|third)", "(?:4th|fourth)", "(?:5th|fifth)", "(?:6th|sixth)"];

function doorsIn(t: string, priced: boolean): Extract<WorkBody, { kind: "doors" }> | null {
  // "40 units on the first service, 40 on the second and 25 on the third"
  const groups: number[] = [];
  for (const o of ORDINALS) {
    const m = t.match(new RegExp(`\\b${NUMBER}\\s*(?:${DOORS}\\s+)?(?:(?:are|is)\\s+)?(?:serviced\\s+)?(?:on|at|for|during|in)?\\s*(?:the\\s+)?${o}\\b(?:\\s+(?:${VISIT}|week|one))?`));
    if (!m) break;
    groups.push(int(m[1]));
  }
  if (groups.length > 1 && new RegExp(`\\b${DOORS}\\b`).test(t)) return { kind: "doors", groups };
  // "a rotation of 40, 40 and 25 units"
  const list = t.match(new RegExp(`\\brotat\\w*(?:\\s+(?:of|is|:))?\\s+((?:\\d+\\s*(?:,|and|then|\\/)\\s*(?:and\\s+|then\\s+)?)+\\d+)\\s*${DOORS}?\\b`));
  if (list) {
    const n = [...list[1].matchAll(/\d+/g)].map((x) => Number(x[0]));
    if (n.length > 1 && new RegExp(`\\b${DOORS}\\b`).test(t)) return { kind: "doors", groups: n };
  }
  for (const re of PER_SERVICE) {
    const m = t.match(re);
    if (m) return { kind: "doors", groups: [int(m[1])], ...(m[2] ? { of: int(m[2]) } : {}) };
  }
  const some = t.match(SOME_OF);
  if (some) return SERVICED_AFTER.test(t.slice(some.index! + some[0].length)) || SERVICED_BEFORE.test(t.slice(0, some.index)) ? { kind: "doors", groups: [int(some[1])], of: int(some[2]) } : null;
  const at = priced ? t.match(WITH_PRICE) : null;
  return at ? { kind: "doors", groups: [int(at[1])] } : null;
}

// ── Whose time, price or building a sentence is about ──
/** Another company, or what the customer has now. Their figures are never the rep's. */
const OTHERS =
  /\b(?:competitors?|competition|(?:current|present|existing|last|previous|prior|old|former|other|another|outside)\s+(?:compan(?:y|ies)|providers?|vendors?|contractors?|exterminators?|suppliers?|service\s+(?:company|provider)|pest\s+(?:company|control(?:\s+(?:company|provider|service))?))|they\s+(?:(?:now|currently|already|still)\s+)*(?:charged?|pay|paid|spend|spent|took|used\s+to)|(?:is|are|was|were)\s+(?:(?:now|currently|already)\s+)*paying|used\s+to)\b/;
/** People who are on site for something else. */
const SOMEBODY = /\b(?:inspectors?|auditors?|managers?|owners?|staff|employees|cleaners?|(?:cleaning\s+)?crews?|janitors?|drivers?|guards?|residents?|tenants?|guests?|plumbers?|electricians?|roofers?|landscapers?|health\s+department)\b/;
const PAST = /\b(?:was|were|had|spent|took|stayed|lasted|ran|been|did)\b/;
/** A time that belongs to the road, the building or the clock, and not to the work. */
const NOT_THE_WORK = /\b(?:driv(?:e|es|ing)|travel\w*|commut\w*|respon(?:d|ds|se|ding)\w*|notice|arriv\w*|lead\s+time|turnaround|wait\w*|dry\w*|re-?entry|operation|operating|business\s+hours|shifts?|open(?:s|ing)?|clos(?:e|es|ed|ing)|meetings?|window|away|ago)\b/;
const NOT_WORK_BEFORE = /\b(?:within|under|less than|more than|at least|every|after|before|past|last|next|notice(?:\s+of)?|respon\w+(?:\s+(?:in|within|time(?:\s+(?:is|of))?))?|arriv\w*|window(?:\s+of)?|between|until|open|closed?|ago|hold|drive|driving|travel\w*|commute|away|advance|early|late|wait\w*|dry|drying|re-?entry|vacate\w*|leave)\s+(?:(?:is|are|of|for|about|a|an|the|it|them)\s+)*$/;
const NOT_WORK_AFTER =
  /^\s*(?:-\s*)?(?:ago|away|notice|respon\w*|in advance|ahead|before|after|early|late|(?:(?:service|arrival|access|delivery)\s+)?window|drive|driving|travel|turnaround|later|prior|earlier|from (?:the|our)|old|dry\w*|re-?entry|emergency|hotline|access|(?:a|per|each|every)\s+(?:day|night|shift|week|month)\b|daily|to\s+(?:dry|settle|get|reach|arrive|drive|travel|respond|air|ventilate|re-?enter|set|cure|open|close|call|prepare|prep|clear|empty))\b/;
/** What does the taking is the service itself, or the rep is talking to the app. */
const THE_WORK = /\b(?:services?|visits?|jobs?|works?|treatments?|appointments?|stops?|trips?|routes?|install\w*|it|this|that|each|one|technicians?|techs?|we|i|us|labor|time|duration|length|price|quote|estimate)\b/;
const THE_PLACE = /\b(?:building|site|place|property|warehouse|restaurant|diner|hotel|plant|store|shop|office|facility|school|clinic|account)\b[^,;]*\b(?:takes?|needs?|requires?)\b/;
const TOLD =
  /^\s*(?:(?:ok(?:ay)?|please|and|then|so|now|actually|no|yes|well|just|let['’]?s|go ahead|can you|could you|i(?:['’]?d| would)? (?:like|want)(?: to)?|we(?:['’]?ll| will))[\s,]+)*(?:plan|figure|allow|budget|estimate|schedule|allocate|block|book|put|enter|set|make|quote|bill|charge|assume|use|give|call|say|change|update|cut|drop|reduce|shorten|trim|knock|shave|take|subtract|deduct|minus|add|increase|extend|raise|bump|at|for|about|around|roughly|approximately)\b/;
const TAKES = /\b(?:takes?|taking|lasts?|needs?|requires?|plan(?:ned|ning)?(?:\s+(?:on|for))?|figure|allow|budget(?:ed)?|spend(?:s|ing)?|estimate[ds]?|schedule[ds]?|allocate[ds]?|block|book|put|enter|set|make|quote|bill(?:ed)?|charge(?:d)?|assume|gives?|use|is|are|be|it['’]?s|that['’]?s|at|for|say|call it|time|duration|length|hours|labor|service|visit|job|work|treatment)\s*[:=–-]?\s*(?:(?:it|them|this|that|us|me|you|the|each|every|one|a|service|visit|job|time)\s+){0,3}(?:(?:at|for|to|in|as|is|on|about|around|roughly|approximately|an?|estimated|up|only|just|maybe|probably|likely)\s+)*$/;
/** "Cut it from 2 hours to 90 minutes" */
const CHANGED_TO = /\b(?:change|reduce|cut|shorten|increase|raise|extend|go|move|make|set|bump|lower|drop|bring|update|from)\b[^.;]*\bto\s+(?:about\s+|around\s+)?$/;
const PER = new RegExp(`^\\s*(?:-\\s*)?(?:(?:of\\s+)?(?:billable\\s+)?(?:service|labor|work|time|on[- ]?site)\\s*)*(?:[,(]\\s*)?(?:(?:at|for|on|during)\\s+)?(?:per|each|every|a|one|the)\\s+(?:single\\s+|regular\\s+)?(?:${VISIT}|time|treatment|job)\\b`);
const NAMES_WORK = /^\s*(?:-\s*)?(?:(?:one[- ]time|billable|total|regular|weekly|monthly|quarterly|service)\s+)*(?:service|visit|job|treatment|appointment|stop|of\s+(?:billable\s+)?(?:service|labor|work|time)|on[- ]?site|labor|total)\b/;
const LISTED = /(?:^|[,;:(–-])\s*(?:about\s+|around\s+|roughly\s+|approximately\s+)?$/;
const FOR_FIRST = /^\s*(?:for|on|at|during)\s+the\s+(?:first|initial)\b/;
const TOGETHER = /\b(?:combined|together|altogether|in total|total for (?:all|them)|for all(?: of them)?|for the (?:areas|rooms))\b/;

// ── A change to the time that is there ──
const LESS = /\b(?:cut|drop|knock|shave|trim|subtract|deduct|remove|lose|minus)\s+(?:off\s+)?(?:another\s+|about\s+|around\s+|the\s+)?$/;
const BY = /\bby\s+(?:another\s+|about\s+|around\s+)?$/;
const DOWN = /\b(?:reduc\w*|shorten\w*|lower\w*|decreas\w*|cut|drop|trim|down)\b/;
const UP = /\b(?:increas\w*|extend\w*|lengthen\w*|rais\w*|bump|expand\w*|up)\b/;
const changeOf = (before: string, after: string): 1 | -1 | undefined => {
  if (/^\s*(?:-\s*)?(?:less|shorter|fewer|off(?![- ]?(?:site|hours)))\b/.test(after) || LESS.test(before) || (BY.test(before) && DOWN.test(before))) return -1;
  if (/^\s*(?:-\s*)?(?:more|longer|extra)\b/.test(after) || (BY.test(before) && UP.test(before)) || /\b(?:add|another|extra|additional)\s*(?:an?\s+)?$/.test(before)) return 1;
  return undefined;
};

/** "No initial fee" beside a time says nothing about the first service taking that long. */
const NO_FEE = /\b(?:no|without|waiv\w*|free|skip)\s+(?:(?:an?|the|any)\s+)?(?:initial|first|set[ -]?up|start[ -]?up)(?:\s+(?:service|visit))?(?:\s+(?:fee|charge|cost|price))?\b/g;

// ── Common areas ──
/** Something was seen there. That is no scope. */
const REPORTED = /\b(?:there(?:['’]?s|\s+(?:is|are|was|were))|seen|saw|spotted|report\w*|found|notic(?:e|ed|ing)|complain\w*|droppings|sightings?|infest\w*|problems?|issues?|activity|coming\s+from|leak\w*|dirty|clutter\w*)\b/;
const PUTS_IN = /\b(?:includ(?:e|es|ing)|add(?:ing)?|cover(?:s|ing)?|servic(?:e|es|ing)|treat(?:s|ing)?|inspect(?:s|ing)?|do|also|plus|as well)\b/;
const TAKES_OUT = /\b(?:leave\s+(?:out|off)|take\s+(?:out|off)|leaving\s+out|remove|removing|drop(?:ping)?|skip(?:ping)?|exclud(?:e|es|ing)|without|no\s+longer|except(?:\s+for)?|but\s+not|don['’]?t\s+(?:do|include|service|cover)|not)\b/;
const STARTS_OVER = /\b(?:only|just|instead|nothing\s+but|replace\w*)\b/;
const firstArea = (t: string) => Math.min(...AREA.map(([re]) => t.search(re)).filter((i) => i >= 0));

/** "Lobby 5 minutes, laundry 5 minutes" and "5 minutes each": a time for every area. They are added up, once. */
function timesOfAreas(t: string, spans: { minutes: number; start: number; end: number }[], count: number): number | null {
  if (count < 2 || !spans.length) return null;
  if (spans.length === 1) return /^\s*(?:each|apiece|per\s+(?:area|room)|for\s+each)\b(?!\s+(?:service|visit|time|trip|month|week))/.test(t.slice(spans[0].end)) ? spans[0].minutes * count : null;
  if (spans.length !== count) return null;
  const at = AREA.map(([re]) => t.search(re)).filter((i) => i >= 0).sort((x, y) => x - y);
  const beside = at.every((x, i) => x < spans[i].start && (!i || x >= spans[i - 1].end)) || at.every((x, i) => x >= spans[i].end && (i === at.length - 1 || x < spans[i + 1].start));
  return beside ? spans.reduce((n, x) => n + x.minutes, 0) : null;
}

/**
 * What one sentence says about the work. `t` is in lower case with its number words as digits. It is
 * used without anybody looking over it, so a sentence that may be about something else says nothing here.
 */
export function readWork(t: string): WorkBody[] {
  const out: WorkBody[] = [];
  if (OTHERS.test(t)) return out;

  // ── An hour, a door ──
  if (!COST.test(t) && !(/\bcharges\s+(?:us\s+|them\s+)?(?:about\s+)?\$/.test(t) && !/\borkin\s+charges\b/.test(t))) {
    const m = t.match(new RegExp(`${MONEY}\\s*(?:\\/|per|an?|each|every)\\s*(?:billable\\s+|labor\\s+|man[- ]?)?(?:hours?|hrs?)\\b`)) ?? t.match(new RegExp(`\\b(?:hourly(?:\\s+(?:sell(?:ing)?|billing|service|labor))?\\s+(?:rate|price)|(?:sell(?:ing)?|billing|labor)\\s+rate|rate\\s+(?:per|an)\\s+hour)\\s*(?:is|of|at|to|:|=)?\\s*${MONEY}`)) ?? t.match(new RegExp(`${MONEY}\\s+hourly\\b`)) ?? t.match(/()()\b(\d[\d,]*(?:\.\d{1,2})?)\s*(?:per|an|\/)\s*(?:hour|hr)\b/);
    const c = m && (m[3] ? dollarsToCents(m[3].replace(/,/g, "")) : cents(m));
    if (c) out.push({ kind: "rate", cents: c });
  }
  const door = doorPrices(t);
  for (const x of door) out.push({ kind: "door", cents: x.cents });
  const doors = deviceIn(t) && !door.length && !/\b(?:apartments?|units?|doors?)\s+(?:per|each|every)\b/.test(t) ? null : doorsIn(t, door.length > 0);
  if (doors) out.push(doors);

  // ── The initial service as a multiple ──
  if (FIRST.test(t)) {
    const m = t.match(/\b(\d+(?:\.\d+)?|\.\d+)\s*(?:x\b|×|times\b)(?!\s*(?:a|per|each|every|\/)\s*(?:week|month|year|day|quarter|visit|service)\b)/);
    const word = t.match(/\b(double|doubled|twice(?=\s+(?:the|that|its|our|what|as much|regular|normal|standard))|triple|tripled|quadruple|quadrupled)\b/)?.[1];
    const times = m ? Number(m[1]) : word ? (/^(?:double|twice)/.test(word) ? 2 : /^triple/.test(word) ? 3 : 4) : null;
    if (times) out.push({ kind: "times", times });
  }

  // ── Common areas ──
  const named = areasIn(t);
  const spans = durationsIn(t).filter((x) => !x.range && !(x.minutes >= 1440 && !/\b(?:labor|work|job|total)\b/.test(t)));
  const lead = named.length ? t.slice(0, firstArea(t)) : "";
  const said = PUTS_IN.test(lead) || TAKES_OUT.test(lead);
  if (COMMON.test(t) || (named.length > 1 ? said || (!REPORTED.test(t) && (PUTS_IN.test(t) || spans.length > 0)) : named.length === 1 && said && !REPORTED.test(t))) {
    const off = /\b(?:no|exclud(?:e|es|ed|ing)|without|not including|skip|leave out|except(?:ing)?|don['’]?t (?:do|include|service|cover))\s+(?:(?:the|any|all)\s+)?(?:common|shared|public)\s+(?:areas?|spaces?)\b|\b(?:common|shared|public)\s+(?:areas?|spaces?)\s+(?:are\s+|is\s+)?(?:excluded|not (?:included|serviced|covered|part))\b/.test(t);
    const free = /\bno (?:extra |additional )?charge for (?:the )?(?:common|shared|public)\b|\b(?:common|shared|public)\s+(?:areas?|spaces?)\b[^.]{0,40}\b(?:no|free of|without) (?:extra |additional |added )?charge\b/.test(t);
    const inside = /\b(?:common|shared|public)\s+(?:areas?|spaces?)\b[^.]{0,30}\bincluded in (?:the|that|this|our) (?:(?:door|unit|apartment|service)\s+)?(?:price|rate|charge)\b|\b(?:door|unit|apartment)\s+(?:price|rate)\s+includes\s+(?:the\s+)?common\b/.test(t);
    const how = !named.length || off ? undefined : TAKES_OUT.test(lead) && !/\bnot\s+(?:only|just)\b/.test(lead) ? ("drop" as const) : STARTS_OVER.test(t) ? ("only" as const) : ("add" as const);
    out.push({ kind: "areas", list: named.length ? named : ["Common areas"], state: off ? "excluded" : free ? "no_charge" : inside ? "included" : "selected", ...(how ? { how } : {}) });
  }

  // ── Time ──
  const together = REPORTED.test(t) ? null : timesOfAreas(t, spans, named.length);
  if (together != null) out.push({ kind: "time", minutes: together, of: "areas" });
  else
    spans.forEach((x, i) => {
      const before = t.slice(i ? spans[i - 1].end : 0, x.start).replace(RATE_WORDS, " ");
      const after = t.slice(x.end, spans[i + 1]?.start ?? t.length);
      if (NOT_WORK_BEFORE.test(before) || NOT_WORK_AFTER.test(after) || (/\bfrom\s+(?:about\s+|around\s+)?$/.test(before) && /^\s*(?:down\s+|up\s+)?to\b/.test(after))) return;
      const near = `${before.slice(-90)} ${after.slice(0, 60)}`.replace(NO_FEE, " ");
      const own = PER.test(after);
      // "10 minutes combined" belongs to the areas that were just listed.
      const area = COMMON.test(near) || areasIn(near).length > 0 || TOGETHER.test(after.slice(0, 40));
      const of = area && !(own && !COMMON.test(near) && !TOGETHER.test(after) && !areasIn(after).length) ? "areas" : !own && (FIRST.test(near) || FOR_FIRST.test(after)) ? "first" : "service";
      const more = changeOf(before, after);
      if (of !== "areas") {
        // The part of the sentence the time belongs to.
        const part = before.slice(Math.max(before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf(":")) + 1);
        if (SOMEBODY.test(part) || PAST.test(part) || NOT_THE_WORK.test(part)) return;
        const work = THE_WORK.test(part) || TOLD.test(part) || THE_PLACE.test(part);
        const alone = LISTED.test(before) && (more ? /^\s*\w+\s*(?:$|[,.;:)!?–-]|please\b|then\b)/ : /^\s*(?:$|[,.;:)!?–-]|at\s+\$|@|and\b|with\b|instead\b|now\b|please\b|then\b)/).test(after);
        const sure = own || NAMES_WORK.test(after) || (TAKES.test(before) && work) || CHANGED_TO.test(t.slice(0, x.start)) || alone || (of === "first" && FOR_FIRST.test(after)) || (more && (work || THE_WORK.test(after.slice(0, 40))));
        if (!sure) return;
      }
      out.push({ kind: "time", minutes: x.minutes, of, ...(more ? { more } : {}) });
    });
  return out;
}
