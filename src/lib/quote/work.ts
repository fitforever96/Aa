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
  | { kind: "areas"; list: string[]; state: "selected" | "excluded" | "included" | "no_charge" }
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
  new RegExp(`\\b${NUMBER}\\s+of\\s+(?:(?:the|our|their|its|all)\\s+)*${NUMBER}\\s+${DOORS}\\b`),
];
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
  for (const re of [...PER_SERVICE, ...(priced ? [WITH_PRICE] : [])]) {
    const m = t.match(re);
    if (m) return { kind: "doors", groups: [int(m[1])], ...(m[2] ? { of: int(m[2]) } : {}) };
  }
  return null;
}

const NOT_WORK_BEFORE = /\b(?:within|under|less than|more than|at least|every|after|before|past|last|next|notice(?:\s+of)?|respon\w+(?:\s+(?:in|within|time(?:\s+(?:is|of))?))?|arriv\w*|window(?:\s+of)?|between|until|open|closed?|ago|hold|drive|driving|travel\w*|commute|away|advance|early|late|wait\w*|dry|drying|re-?entry|vacate\w*|leave)\s+(?:(?:is|are|of|for|about|a|an|the|it|them)\s+)*$/;
const NOT_WORK_AFTER = /^\s*(?:-\s*)?(?:ago|away|notice|respon\w*|in advance|ahead|before|after|early|late|window|drive|driving|travel|turnaround|later|prior|earlier|from (?:the|our)|old|dry\w*|re-?entry|emergency|hotline|access)\b/;
const TAKES = /\b(?:takes?|taking|lasts?|runs?|running|needs?|requires?|plan(?:ned|ning)?(?:\s+(?:on|for))?|figure|allow|budget(?:ed)?|spend(?:s|ing)?|estimate[ds]?|schedule[ds]?|allocate[ds]?|block|book|put|enter|set|make|quote|bill(?:ed)?|charge(?:d)?|assume|gives?|use|is|are|be|it['’]?s|that['’]?s|at|for|say|call it|time|duration|length|hours|labor|service|visit|job|work|treatment)\s*[:=–-]?\s*(?:(?:it|them|this|that|us|me|you|the|each|every|one|a|service|visit|job|time)\s+){0,3}(?:(?:at|for|to|in|as|is|on|about|around|roughly|approximately|an?|estimated|up|only|just|maybe|probably|likely)\s+)*$/;
const PER = new RegExp(`^\\s*(?:-\\s*)?(?:(?:of\\s+)?(?:billable\\s+)?(?:service|labor|work|time|on[- ]?site)\\s*)*(?:[,(]\\s*)?(?:(?:at|for|on|during)\\s+)?(?:per|each|every|a|one|the)\\s+(?:single\\s+|regular\\s+)?(?:${VISIT}|time|treatment|day|job)\\b`);
const NAMES_WORK = /^\s*(?:-\s*)?(?:(?:one[- ]time|billable|total|regular|weekly|monthly|quarterly|service)\s+)*(?:service|visit|job|treatment|appointment|stop|of\s+(?:billable\s+)?(?:service|labor|work|time)|on[- ]?site|labor|total)\b/;
const LISTED = /(?:^|[,;:(–-])\s*(?:about\s+|around\s+|roughly\s+|approximately\s+)?$/;
const TOGETHER = /\b(?:combined|together|altogether|in total|total for (?:all|them)|for all(?: of them)?|for the (?:areas|rooms))\b/;

/** What one sentence says about the work. `t` is in lower case with its number words as digits. */
export function readWork(t: string): WorkBody[] {
  const out: WorkBody[] = [];

  // ── An hour, a door ──
  if (!COST.test(t)) {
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
  const spans = durationsIn(t).filter((x) => !(x.minutes >= 1440 && !/\b(?:labor|work|job|total)\b/.test(t)));
  if (COMMON.test(t) || (named.length > 1 && !/\b(?:activity|seen|saw|report\w*|found|complain\w*|droppings|sightings?)\b/.test(t))) {
    const off = /\b(?:no|exclud(?:e|es|ed|ing)|without|not including|skip|leave out|except(?:ing)?|don['’]?t (?:do|include|service|cover))\s+(?:(?:the|any|all)\s+)?(?:common|shared|public)\s+(?:areas?|spaces?)\b|\b(?:common|shared|public)\s+(?:areas?|spaces?)\s+(?:are\s+|is\s+)?(?:excluded|not (?:included|serviced|covered|part))\b/.test(t);
    const free = /\bno (?:extra |additional )?charge for (?:the )?(?:common|shared|public)\b|\b(?:common|shared|public)\s+(?:areas?|spaces?)\b[^.]{0,40}\b(?:no|free of|without) (?:extra |additional |added )?charge\b/.test(t);
    const inside = /\b(?:common|shared|public)\s+(?:areas?|spaces?)\b[^.]{0,30}\bincluded in (?:the|that|this|our) (?:(?:door|unit|apartment|service)\s+)?(?:price|rate|charge)\b|\b(?:door|unit|apartment)\s+(?:price|rate)\s+includes\s+(?:the\s+)?common\b/.test(t);
    out.push({ kind: "areas", list: named.length ? named : ["Common areas"], state: off ? "excluded" : free ? "no_charge" : inside ? "included" : "selected" });
  }

  // ── Time ──
  spans.forEach((x, i) => {
    const before = t.slice(i ? spans[i - 1].end : 0, x.start).replace(RATE_WORDS, " ");
    const after = t.slice(x.end, spans[i + 1]?.start ?? t.length);
    if (NOT_WORK_BEFORE.test(before) || NOT_WORK_AFTER.test(after)) return;
    const near = `${before.slice(-90)} ${after.slice(0, 60)}`;
    const own = PER.test(after);
    // "10 minutes combined" belongs to the areas that were just listed.
    const area = COMMON.test(near) || areasIn(near).length > 0 || TOGETHER.test(after.slice(0, 40));
    const of = area && !(own && !COMMON.test(near) && !TOGETHER.test(after)) ? "areas" : FIRST.test(near) ? "first" : "service";
    const more = /^\s*(?:-\s*)?(?:more|longer|extra)\b/.test(after) || (/\b(?:add|another|extra|additional)\s*(?:an?\s+)?$/.test(before) && of === "service") ? 1 : /^\s*(?:-\s*)?(?:less|shorter|fewer)\b/.test(after) ? -1 : undefined;
    if (of !== "areas" && !more && !own && !NAMES_WORK.test(after) && !TAKES.test(before) && !(LISTED.test(before) && /^\s*(?:$|[,.;:)!?–-]|at\s+\$|@|and\b|with\b)/.test(after))) return;
    out.push({ kind: "time", minutes: x.minutes, of, ...(more ? { more } : {}) });
  });
  return out;
}
