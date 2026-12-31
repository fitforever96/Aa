import { ANY_DEVICE, DEVICE_WORDS, deviceIn, type DeviceKey } from "./devices";
import type { BillUnit, Cents, DeviceStatus, FrequencySpec, ServiceCategory } from "../types";
import { detectServices, excludesInterior, normalizeNumberWords, parseFrequency } from "../commands/parse";
import { durationsIn, withoutTimes } from "../engine/duration";
import { dollarsToCents } from "../engine/money";
import { onDesktop } from "../desktop/scope";
import { periodsIn, serviceOnly } from "./periods";
import { withoutResearch } from "./research";
import { doorPrices, readWork, type WorkBody } from "./work";

/**
 * Reads plain sentences into facts about the sale. The same reader is used for what the rep typed
 * and for the text of the finished PDF, so a promise is understood the same way on both sides.
 * It never guesses: a sentence it can't read produces nothing.
 */

export type FeeState = "zero" | "waived" | "included";

type Body =
  | WorkBody
  | { kind: "devices"; device: DeviceKey; count: number; status?: DeviceStatus }
  /** Devices at each visit. `count` for equal groups, `groups` when the visits differ, `all` for every device. */
  | { kind: "coverage"; device?: DeviceKey; count?: number; of?: number; share?: number; groupCount?: number; groups?: number[]; all?: boolean; overlap?: true }
  | { kind: "cover_all"; count?: number; every: { n: number; unit: "visit" | "week" | "month" | "quarter" | "year" } }
  /** `implied`: it stands only in what is said about every device, so any stated schedule beats it. */
  | { kind: "cadence"; frequency: FrequencySpec; implied?: true }
  | { kind: "term"; months: number }
  | { kind: "fee"; fee: "initial" | "equipment" | "extra"; state: FeeState }
  | { kind: "exclude"; what: "interior" | "recurring" | "monthly_charge" | "new_equipment" | "site_size" | "installation" }
  | { kind: "installation"; state: "included" | "only" }
  | { kind: "record"; text: string }
  | { kind: "concern"; text: string; basis: "reported" | "observed" }
  | {
      kind: "price";
      cents: Cents;
      unit: BillUnit | "hour" | "each" | "term" | null;
      role: PriceRole;
      label: string;
      subject: string;
      services: ServiceCategory[];
      includes: boolean;
      /** What was counted right before the amount: "3 fly lights at". */
      pieces?: { count: number; what: string; link: string };
      /** "Two visits a month, $500": one visit or the whole month? */
      either?: true;
      /** "add", "plus", "another" right before it: one more item, not a new amount for what is there. */
      adds?: true;
    }
  /** "10% off", "$25 more per visit": the app works out the new price from the current one. */
  | { kind: "adjust"; sign: 1 | -1; percent?: number; cents?: Cents; phase: "initial" | "recurring" | null };

/** A sentence that is only about an option. */
const OPTION_FIRST = /^\W*(?:\d+[.)]\s*)?(?:an? |the )?(?:optional|option\b(?! to)|add[- ]ons?\b|(?:bid |add |deduct )?alternates?\b)/i;
/** Work the customer decides about later: "optional door sweep", "alternate 1", "$185 if they want it". */
export const OPTIONAL = /\boptional(?:ly)?\b|\b(?:as an?|the) option\b|\badd[- ]ons?\b|\balternates?\s*(?:no\.?\s*)?(?:#?\d+|[a-c]\b)|\b(?:bid|add|deduct)\s+alternates?\b|\bif (?:they|the customer|the client|he|she|ownership) (?:(?:do|does|would|wants?|decides?|choose|chooses|likes?|approves?|agrees?|go(?:es)? for)\b)/i;

export type PriceRole =
  /** Something the customer may add or leave. */
  | "option"
  | "recurring"
  | "initial"
  | "equipment"
  | "project"
  | "open" // a price with no words saying what it is for
  | "was" // a regular or earlier price that was replaced
  | "discount" // an amount taken off
  | "labor"
  | "door" // for one door of a rotation, never for a device
  | "ask"; // a budget or something the customer asked for; never an accepted price

export type Fact = Body & {
  /** The sentence as it was written. */
  quote: string;
  /** Position of the sentence in the text, so the latest statement can win. */
  index: number;
};
export type FactOf<K extends Body["kind"]> = Extract<Fact, { kind: K }>;

// ───────────────────────── Sentences ─────────────────────────

const ABBREV = /(?:\b(?:st|ave|rd|dr|blvd|hwy|ln|ct|pl|n|s|e|w|sq|ft|approx|vs|etc|inc|co|corp|ltd|no|mr|mrs|ms|bldg|ste|apt|e\.g|i\.e)|\b[A-Z])\.$/i;

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.replace(/\r/g, "").split(/\n+/)) {
    const clean = line.replace(/^\s*(?:[-•*·]|\d+[.)])\s+/, "").trim();
    if (!clean) continue;
    let from = 0;
    for (const m of clean.matchAll(/[.!?;]+(?=\s|$)/g)) {
      const end = (m.index ?? 0) + m[0].length;
      const part = clean.slice(from, end);
      // "St. Louis", "sq. ft." and initials are not sentence ends; "MI. This" is.
      if (/\.$/.test(m[0]) && ABBREV.test(part) && !/\b[A-Z]{2}\.$/.test(part) && end < clean.length) continue;
      if (part.trim()) out.push(part.trim());
      from = end;
    }
    if (clean.slice(from).trim()) out.push(clean.slice(from).trim());
  }
  return out;
}

const HEADER = /^\s*(?:from|sent|to|cc|date|subject)\s*:/i;
const RESUME = /^\s*(?:my (?:notes?|directions?|instructions?)|instructions?|directions?|what i want|for the proposal)\s*:/i;

// "The customer just wrote", "Dana got back to me with", "they asked".
const WHO = "(?:[Cc]ustomer|[Cc]lient|[Pp]rospect|[Bb]uyer|[Oo]wner|[Mm]anager|[Cc]ontact|[Tt]enant|[Bb]oard|GM|he|she|they|[A-Z][a-z]+)";
const ADV = "(?:\\s+(?:just|also|now|then|already|recently|finally|even|has|have|had|is|was|are|were))*";
const WROTE = "(?:wrote|writes|e-?mailed|replied|replies|responded|responds|answered|texted|messaged|asked|asks|asking|sent(?:\\s+(?:me|us|over|back|this|in))*|came back(?:\\s+with)?|got back(?:\\s+to\\s+(?:me|us))?(?:\\s+with)?)";
const SAID = `(?:${WROTE}|said|says|saying|told\\s+(?:me|us)|wants to know)`;
const TAIL = "(?:\\s+(?:back|me|us|this|today|yesterday|this (?:morning|afternoon|week)|by (?:e-?mail|text)|in an? (?:e-?mail|text)|that|if|whether))*";
const MAIL = "(?:e-?mail|message|text|reply|response)";
const LETTER = `(?:(?:[Tt]he |[Tt]heir |[Tt]his |[Aa] |[Hh]er |[Hh]is )?(?:[Cc]ustomer|[Cc]lient)(?:['’]s)?\\s+${MAIL}|(?:[Tt]heir|[Hh]er|[Hh]is)\\s+${MAIL}|${MAIL.replace("e-?mail", "[Ee]-?mail").replace("message", "[Mm]essage").replace("reply", "[Rr]eply")}\\s+from\\s+(?:the\\s+)?[\\w ]{2,30}?)(?:\\s+(?:says|said|reads))?`;
/** Words in quotation marks after someone else speaks. */
const QUOTED = new RegExp(`((?:\\b${WHO}${ADV}\\s+${SAID}${TAIL}|\\b${LETTER})\\s*[:,]?\\s*)["“]([^"”]{3,4000})["”]`, "g");
/** The same without quotation marks: the rest of the line is theirs. */
const COLON = new RegExp(`^(.*?(?:\\b${WHO}${ADV}\\s+${WROTE}${TAIL}|\\b${LETTER})\\s*:)\\s*(\\S.*)$`);

/**
 * Separate the rep's own directions from correspondence pasted into the message. A customer's
 * email is evidence: it can explain a request but never sets a price or a scope by itself.
 */
export function splitEvidence(said: string): { directions: string; evidence: string } {
  // What was marked as research on the desktop is neither: nobody saw it on site, sold it or asked for it.
  const text = onDesktop() ? withoutResearch(said) : said;
  const keep: string[] = [];
  const quoted: string[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let inside = false;
  lines.forEach((line, i) => {
    if (RESUME.test(line)) inside = false;
    else if (/^\s*>/.test(line)) return void quoted.push(line.replace(/^\s*>+\s?/, ""));
    else if (!inside && ((HEADER.test(line) && lines.slice(i + 1, i + 5).some((l) => HEADER.test(l))) || /^\s*on .{6,80}\bwrote:\s*$/i.test(line) || /^\s*-{2,}\s*(?:original|forwarded) message/i.test(line) || /^\s*(?:(?:the )?(?:customer|client)(?:'s)?|their)\s+(?:e-?mail|message|text|reply|note|response)\b[^:]{0,30}:\s*$/i.test(line))) inside = true;
    (inside ? quoted : keep).push(line);
  });
  const theirs = (_m: string, lead: string, q: string) => {
    quoted.push(q);
    return lead;
  };
  // A quotation in the middle of a sentence: The customer said "…".
  const directions = keep
    .join("\n")
    .replace(QUOTED, theirs)
    .split("\n")
    .map((line) => line.replace(COLON, theirs))
    .join("\n");
  // The rest of an unquoted report of what the customer wants is a request, not a decision.
  return { directions: directions.trim(), evidence: quoted.join("\n").trim() };
}

// ───────────────────────── Vocabulary ─────────────────────────

const N = "(\\d[\\d,]*)";
const int = (s: string) => Number(s.replace(/,/g, ""));
const ANY = ANY_DEVICE;
const DEVICES = DEVICE_WORDS;
const VISIT = "(?:scheduled\\s+|service\\s+)?(?:visits?|services?|trips?|stops?|rounds?)";
const EACH = "(?:per|each|every|a)";
/** What happens to a device at a visit. */
const DONE = "(?:inspected|serviced|checked|covered|reached|visited|opened|seen|read|looked at)";

const deviceOf = deviceIn;

/** Blank out what was already read so one number is never used twice. */
class Reader {
  constructor(public s: string) {}
  take(re: RegExp): RegExpMatchArray | null {
    const m = this.s.match(re);
    if (m && m.index != null) this.s = this.s.slice(0, m.index) + " ".repeat(m[0].length) + this.s.slice(m.index + m[0].length);
    return m;
  }
  has(re: RegExp) {
    return re.test(this.s);
  }
}

// ───────────────────────── Coverage ─────────────────────────

const SHARE: [RegExp, number][] = [
  [/\b(?:half|50\s?%|1\/2)\b/, 1 / 2],
  [/\b(?:a third|1 third|one[- ]third|third|33\s?%|1\/3)\b/, 1 / 3],
  [/\b(?:a quarter|1 quarter|one[- ]quarter|quarter|25\s?%|1\/4)\b/, 1 / 4],
];

/** "54 every visit with some overlap", "4 of them get checked twice": the visits add up to more than the site on purpose. */
const OVERLAP = /\b(?:with|some|allow|allowing|small|slight|a little|an|the|will|can|to)\s+(?:\w+\s+)?overlap\w*\b|\boverlap\w*\s+(?:is|of|by|a few|some|\d)|\b(?:of (?:them|those|the stations|the devices)|some|a few|\d+(?:\s+stations?)?)\s+(?:(?:is|are|get|gets|will be|being)\s+)?(?:${DONE}|done)?\s*(?:twice|2x|2 times)\b(?!\s*(?:a|per|each|every)\b)/;

function readCoverage(r: Reader): Body[] {
  const overlap = OVERLAP.test(r.s);
  const out = readRoute(r);
  if (overlap) for (const f of out) if (f.kind === "coverage" && f.count) f.overlap = true;
  return out;
}

/**
 * "Dock 4 at every service" is a place, and not four of anything. On the desktop a number behind the
 * word for a place is never read as a count.
 */
const NUMBERED = "(?:bay|door|dock|room|building|bldg|suite|unit|floor|line|aisle|zone|area|gate|warehouse|level|wing|cooler|freezer|row|section|block|lot|hall|kitchen|office|restroom|lab|silo|tank|pad|site|store|apartment|apt|tower|plant|column|rack|hangar|garage|entrance|exit|corridor|platform|pier|field|pod|stall|booth|shed|barn|route|group)s?";
const counted = () => (onDesktop() ? `(?:(?=\\d[\\d,]*\\s*(?:of\\s+(?:the\\s+)?\\d[\\d,]*\\s*)?(?:${ANY}))|(?<!\\b${NUMBERED}\\s+(?:no\\.?\\s*|number\\s+|#\\s*)?(?:\\d{1,4}[a-z]?\\s*(?:,\\s*(?:and\\s+)?|and\\s+|&\\s*|or\\s+|to\\s+|through\\s+|-\\s*))*))` : "");
/** In a finished text "the dock 5 stations" stand at dock 5. In typed notes "dock 5 stations" can just as well be five of them. */
const atPlace = (mode?: "directions" | "document") => (onDesktop() && mode === "document" ? `(?<!\\bthe\\s+(?:dock|door|bay|gate|aisle|line|zone|building|room|area)s?\\s+)` : "");
/** "Check 12 doors at each visit": twelve of something that isn't a device. */
const NOTHING_ELSE = "(?!\\s*(?!(?:of|and|or|at|on|per|each|every|in|so|then|with|while|to|a|the)\\b)[a-z]{2,})\\b";

function readRoute(r: Reader): Body[] {
  const out: Body[] = [];
  const device = deviceOf(r.s);

  // "all 120 stations are inspected once per month"
  const unit = "(visit|week|month|quarter|year)";
  const whole =
    r.take(new RegExp(`\\b(?:all|every(?:\\s+(?:one|1)\\b(?:\\s+of)?)?|each|the full|the entire)\\s+(?:of\\s+)?(?:the\\s+|them\\s+)?(?:${N}\\s*)?(?:${ANY}\\s*)?(?:(?:is|are|get|gets|will be|to be|being)\\s+)?(?:still\\s+)?(?:${DONE}|done)?\\s*(?:at least\\s+)?(?:once|1x|1 time)\\s+${EACH}\\s+(?:(\\d+)\\s+)?(?:calendar\\s+)?${unit}s?\\b`)) ??
    r.take(new RegExp(`\\b(?:cover|inspect|service|check|reach)(?:s|ing|ed)?\\s+(?:all|every)\\s+(?:of\\s+)?(?:the\\s+)?(?:${N}\\s*)?(?:${ANY}\\s*)?(?:once|1x|1 time)\\s+${EACH}\\s+(?:(\\d+)\\s+)?(?:calendar\\s+)?${unit}s?\\b`)) ??
    r.take(new RegExp(`\\b${N}\\s*${ANY}\\s+(?:(?:is|are|get|gets|will be|to be|being)\\s+)?(?:still\\s+)?${DONE}\\s+(?:at least\\s+)?(?:once|1x|1 time)\\s+${EACH}\\s+(?:(\\d+)\\s+)?(?:calendar\\s+)?${unit}s?\\b`));
  if (whole) out.push({ kind: "cover_all", count: whole[1] ? int(whole[1]) : undefined, every: { n: whole[2] ? int(whole[2]) : 1, unit: whole[3] as "month" } });
  const overVisits = r.take(new RegExp(`\\b(?:all|every(?:\\s+(?:one|1)\\b)?)\\s+(?:of\\s+)?(?:the\\s+)?(?:${N}\\s*)?(?:${ANY}\\s*)?(?:is|are|will be)?\\s*${DONE}\\s+(?:every|over|across|in)\\s+(\\d+)\\s+(visit|week|month)s?\\b`));
  if (overVisits) out.push({ kind: "cover_all", count: overVisits[1] ? int(overVisits[1]) : undefined, every: { n: int(overVisits[2]), unit: overVisits[3] as "visit" } });

  // "half of the 80 stations each visit", "rotate a third at a time". Read before plain counts so the total is not mistaken for the share.
  for (const [re, share] of SHARE) {
    const m = r.take(new RegExp(`${re.source}\\s+(?:of\\s+)?(?:the\\s+|all\\s+|those\\s+|them\\s*)*(?:${N}\\s+)?(?:${ANY}\\s*)?(?:(?:is|are|get|will be)\\s+)?${DONE}?\\s*(?:(?:on|at|during|in)\\s+)?(?:(?:each|every|per|a|the first|the 1st)\\s+${VISIT}|at a time)\\b`));
    if (!m) continue;
    out.push({ kind: "coverage", share, of: m[1] ? int(m[1]) : undefined, device });
    break;
  }

  // "all 120 stations at every visit", "every station each visit", "all 120 on both visits"
  const all =
    r.take(new RegExp(`\\b(?:all|every|the full|the entire)\\s+(?:of\\s+)?(?:the\\s+)?(?:${N}\\s*)?(?:of\\s+(?:the\\s+|them\\s*)?)?(?:${ANY}\\s*)?(?:(?:is|are|get|will be|to be)\\s+)?${DONE}?\\s*(?:(?:on|at|during|in)\\s+)?(?:each|every|both|per|all)\\s+(?:of the\\s+)?(?:\\d+\\s+)?${VISIT}\\b`)) ??
    r.take(new RegExp(`\\b(?:at|on|during)\\s+(?:each|every|both)\\s+${VISIT},?\\s+(?:we\\s+(?:will\\s+)?|inspect\\s+|check\\s+|service\\s+)*(?:all|every)\\s+(?:of\\s+)?(?:the\\s+)?(?:${N}\\s*)?(?:${ANY})?\\b`));
  // "Every one checked at every visit": the one is no number of devices.
  if (all) out.push({ kind: "coverage", all: true, count: all[1] && !(onDesktop() && /\bevery\s+1\b/.test(all[0])) ? int(all[1]) : undefined, device });

  // "60 stations on the first visit and the other 60 on the second", "40, 40 and 40"
  const first = out.some((f) => f.kind === "coverage") ? null : r.take(new RegExp(`${counted()}(?<![$\\d.,])\\b${N}\\s*(?:of\\s+(?:(?:the|those|these|your|our|its)\\s+)?(?:${N}\\s+)?)?(?:${ANY}\\s*)?(?:(?:on|at|during|in)\\s+)?(?:the\\s+|your\\s+)?(?:1st|first)\\s+${VISIT}(?:\\s+(?:each|every|per|of the|of each|of every)\\s+month)?\\b`));
  if (first) {
    const groups = [int(first[1])];
    let rest = false;
    for (let k = 0; k < 6; k++) {
      const next = r.take(new RegExp(`\\b(?:and\\s+)?(?:then\\s+)?(?:the\\s+)?(?:(?:other|remaining|rest|next|second|2nd)\\s*)?(?:of\\s+(?:the\\s+)?)?(?:${N}\\s*)?(?:${ANY}\\s*)?(?:are\\s+)?(?:(?:on|at|during|in)\\s+)(?:the\\s+)?(?:2nd|second|3rd|third|4th|fourth|5th|fifth|6th|sixth|next|following|other|last|final)\\b(?:\\s+${VISIT})?`));
      if (!next) break;
      if (next[1]) groups.push(int(next[1]));
      else rest = true;
    }
    const of = first[2] ? int(first[2]) : undefined;
    if (rest && of && of > groups.reduce((a, b) => a + b, 0)) groups.push(of - groups.reduce((a, b) => a + b, 0));
    out.push(groups.length > 1 && groups.some((g) => g !== groups[0]) ? { kind: "coverage", groups, of, device } : { kind: "coverage", count: groups[0], groupCount: groups.length > 1 ? groups.length : rest ? 2 : undefined, of, device });
  }

  // "60 per visit", "60 of the 120 stations at each visit"
  if (!first && !out.some((f) => f.kind === "coverage")) {
    const per = r.take(new RegExp(`${counted()}(?<![$\\d.,])\\b${N}\\s*(?:of\\s+(?:(?:the|those|these|your|our|its)\\s+)?(?:${N}\\s*)?)?(?:${ANY}\\s*)?(?:(?:is|are|get|will be|to be)\\s+)?${DONE}?\\s*(?:(?:on|at|during|in)\\s+)?(?:${EACH})\\s+${VISIT}\\b`));
    if (per && !/^\s*[12]\s*$/.test(per[1])) out.push({ kind: "coverage", count: int(per[1]), of: per[2] ? int(per[2]) : undefined, device });
    else if (!per) {
      // "at each visit, inspect 60 stations"
      const lead = r.take(new RegExp(`\\b(?:at|on|during)?\\s*(?:each|every)\\s+${VISIT},?\\s+(?:we\\s+(?:will\\s+)?)?(?:inspect|check|service|cover)s?\\s+${N}\\s*(?:of\\s+(?:the\\s+)?(?:${N}\\s*)?)?${onDesktop() ? `(?:${ANY}\\b|${NOTHING_ELSE})` : `(?:${ANY})?\\b`}`));
      if (lead) out.push({ kind: "coverage", count: int(lead[1]), of: lead[2] ? int(lead[2]) : undefined, device });
    }
  }

  // "two rotating groups of 60", "split into three groups"
  if (!out.some((f) => f.kind === "coverage")) {
    const g = r.take(/\b(\d+)\s+(?:rotating\s+|alternating\s+|equal\s+|even\s+)*groups?(?:\s+of\s+(\d[\d,]*))?\b/) ?? null;
    if (g && int(g[1]) > 1) out.push({ kind: "coverage", groupCount: int(g[1]), count: g[2] ? int(g[2]) : undefined, device });
    else {
      // "Alternate 1" is an item of a bid. A rotation names its devices, or says "at a time".
      const at = r.take(new RegExp(`\\b(?:rotat\\w+|alternat\\w+)\\s+(?:between\\s+|through\\s+)?${N}\\s*${onDesktop() ? `(?:(?:${ANY})(?:\\s*at a time)?|at a time)` : `(?:${ANY}\\s*)?(?:at a time)?`}\\b`));
      if (at) out.push({ kind: "coverage", count: int(at[1]), device });
    }
  }
  return out;
}

// ───────────────────────── Devices ─────────────────────────

const INSTALL_VERB = /\b(?:install\w*|add|adding|place|placing|provide|supply|supplying|furnish\w*|put in|set up|deploy\w*|purchase|buy|new)\b/;
const EXISTING_WORD = /\b(?:existing|already (?:in place|on site|installed|there)|currently (?:installed|in place|on site)|in place|on site now|their own|current)\b|\b(?:have|has|got|are|is)\b.{0,90}\balready\b/;

function statusOf(phrase: string, sentence: string): DeviceStatus | undefined {
  if (/\breplac/.test(phrase) || /\breplac\w*\s+(?:the\s+|any\s+|all\s+)?(?:\d[\d,]*\s+)?$/.test(phrase)) return "replacement";
  if (/\bexisting|current|installed\b/.test(phrase)) return "existing";
  if (/\bnew|additional\b/.test(phrase)) return "new";
  if (EXISTING_WORD.test(sentence) && !/\bnew\b(?!\s+(?:equipment|devices?|stations?))/.test(sentence.replace(/\bno new\b/g, ""))) return "existing";
  if (INSTALL_VERB.test(sentence.replace(/\b(?:no|without|not|don'?t)\s+(?:\w+\s+){0,2}(?:new|install\w*|add\w*)\b/g, ""))) return "new";
  return undefined;
}

function readDevices(r: Reader, sentence: string, mode?: "directions" | "document"): Body[] {
  const out: Body[] = [];
  const replaced = r.take(new RegExp(`\\breplac(?:e|ing|ement of)\\s+(?:the\\s+|any\\s+)?${N}\\s*(?:of\\s+(?:the\\s+)?)?(${ANY})?\\b`));
  if (replaced) out.push({ kind: "devices", device: deviceOf(replaced[0]) ?? "station", count: int(replaced[1]), status: "replacement" });
  for (const [device, re] of DEVICES) {
    for (let k = 0; k < 4; k++) {
      // "4 station groups" are groups, and "2 station checks" are checks.
      const m = r.take(new RegExp(`${atPlace(mode)}(?<![$\\d.,-])\\b${N}\\s+((?:${re}))\\b(?!\\s*(?:minutes?|hours?${onDesktop() ? "|groups?|routes?|sets?|sections?|rounds?|types?|kinds?|checks?|visits?|inspections?|services?" : ""}))`));
      if (!m) break;
      // A warehouse can mention interior stations; only exterior ones are the bait-station route.
      out.push({ kind: "devices", device, count: int(m[1]), status: statusOf(m[2], sentence) });
    }
    // "service the existing 90"
    if (deviceOf(sentence) === device) {
      const m = r.take(new RegExp(`\\bexisting\\s+${N}\\b(?!\\s*(?:visits?|months?|weeks?|%))`));
      if (m) out.push({ kind: "devices", device, count: int(m[1]), status: "existing" });
    }
    // "Exterior bait stations 9", "Tin Cat traps within the interior is 12", "stations: 40"
    if (!out.some((f) => f.kind === "devices" && f.device === device)) {
      const m = r.take(new RegExp(`\\b((?:${re}))\\s*(?:(?:within|in|on|for|at)\\s+(?:the\\s+)?(?:interior|exterior|inside|outside|perimeter)\\s*)?(?:is|are|=|:|x|-|–|count(?:\\s+is)?|total(?:s|ing)?|qty|quantity)?\\s*:?\\s*${N}\\b(?!\\s*(?:visits?|times|months?|weeks?|days?|per|a |each|every|x\\b|%|feet|ft|minutes?|hours?|of\\b|"|'))`));
      if (m && (out.length || !/^\s*$/.test(m[2]))) out.push({ kind: "devices", device, count: int(m[2]), status: statusOf(m[1], sentence) });
    }
  }
  return out;
}

// ───────────────────────── Schedule and term ─────────────────────────

const PER_PERIOD = /\b(\d+)\s*(?:scheduled\s+|service\s+|separate\s+|full\s+)*(?:visits?|services?|times|treatments?|inspections?|x|trips?)\s*(?:a|per|each|every|\/|in a|during each)\s*(?:calendar\s+)?(day|week|month|quarter|year)\b/;

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const monthIndex = (s: string) => MONTH_NAMES.findIndex((m) => m.startsWith(s.slice(0, 3))) + 1;

function seasonIn(t: string): number[] | null {
  const m = t.match(new RegExp(`\\b${MONTH_RE}\\s*(?:through|thru|to|until|-|–)\\s*${MONTH_RE}\\b`));
  if (!m) return null;
  const a = monthIndex(m[1]);
  const b = monthIndex(m[2]);
  const n = ((b - a + 12) % 12) + 1;
  return Array.from({ length: n }, (_, i) => ((a - 1 + i) % 12) + 1).sort((x, y) => x - y);
}

/** Read a schedule. "Four visits each month" stays four a month; it is never turned into weekly. */
export function readCadence(sentence: string): FrequencySpec | null {
  const t = normalizeNumberWords(sentence)
    .toLowerCase()
    // The option being turned down is not the schedule: "instead of weekly", "not monthly", "from monthly to weekly".
    .replace(/\b(?:instead of|rather than|not|versus|vs\.?|no longer)\s+(?:a\s+|the\s+)?(?:\w+[\s-]+){0,2}?(?:weekly|monthly|biweekly|bi-weekly|quarterly|annual\w*|semi-?annual\w*|twice monthly|visits?(?:\s+(?:a|per)\s+\w+)?)\b/g, " ")
    .replace(/\bfrom\s+(?:\w+[\s-]+){0,2}?(?:weekly|monthly|biweekly|bi-weekly|quarterly|annual\w*|\d+ visits? (?:a|per) \w+)\s+to\b/g, " ")
    .replace(/\b(?:no|without|remove|drop|cancel|exclude|skip)\s+(?:(?:the|any|all)\s+)?(?:recurring|ongoing|monthly|weekly|follow[- ]?up)\b/g, " ")
    // Billing and record words are not a schedule, and a "monthly cycle" doesn't say how many visits it takes.
    .replace(/\b(?:monthly|weekly|annual|yearly)\s+(?:price|charge|fee|rate|billing|bill|invoice|payment|cost|amount|total|report\w*|summary|record\w*|log|cycle|rotation|round|coverage|comparison|trend|history|picture)\b/g, " ")
    .replace(/\bbilled\s+(?:monthly|quarterly|annually|once)\b/g, " ")
    .replace(/\bmonth[- ]to[- ]month\b/g, " ")
    // "Reached over 4 weekly visits" says how long one round takes. It is no four visits a week.
    .replace(/\b(over|across|after|within|through|takes?)\s+(?:the\s+(?:next|following|first)\s+)?\d+\s+(?:scheduled\s+|regular\s+)?((?:month|week)ly)\s+(?:service\s+)?visits\b/g, "$1 several $2 visits")
    // "Both monthly visits" are two a month, and "the second monthly visit" doesn't say how many there are.
    .replace(/\b(both|[2-5])\s+(?:of\s+(?:the|your|our)\s+)?(?:scheduled\s+|regular\s+)?(month|week)ly\s+(?:service\s+)?visits\b/g, (_m, n: string, unit: string) => `${n === "both" ? 2 : n} visits per ${unit}`)
    .replace(/\b(?:first|second|third|fourth|last|other)\s+(?:monthly|weekly)\s+(?:service\s+)?visits?\b/g, " visit ");
  const season = seasonIn(t);
  const base = baseCadence(t);
  // A range of months is a schedule when service is what happens in it: "activity rose from June to August" is not.
  const report = /\b(?:activity|report\w*|seen|saw|notic\w*|complain\w*|since|last (?:year|summer|spring|fall|winter)|closed|closure|renovat\w*)\b/.test(t);
  if (season && season.length < 12 && !report && base?.kind !== "one_time" && (base || /\bseason(?:al(?:ly)?)?\b|\b(?:servic\w*|treat\w*|visits?|spray\w*|program|schedul\w*|appl(?:y|ied|ication\w*)|only)\b/.test(t))) {
    const kind = base?.kind;
    return { kind: "seasonal", seasonalMonths: season, seasonalBase: kind === "weekly" || kind === "biweekly" || kind === "twice_monthly" ? kind : "monthly" };
  }
  return base;
}

function baseCadence(t: string): FrequencySpec | null {
  const m = t.match(PER_PERIOD);
  if (m) {
    const n = Number(m[1]);
    const unit = m[2];
    if (n > 0 && unit === "month") {
      if (n === 1) return { kind: "monthly" };
      if (n === 2) return { kind: "twice_monthly" };
      return { kind: "custom", customPerMonth: n, customVisitsPerYear: n * 12, customLabel: `${n} visits per month` };
    }
    if (n > 0 && unit === "week") {
      if (n === 1) return { kind: "weekly" };
      if (n === 5) return { kind: "five_day_weekly" };
      return { kind: "custom", customVisitsPerYear: n * 52, customLabel: `${n} visits per week` };
    }
    if (n > 0 && unit === "quarter") return n === 1 ? { kind: "quarterly" } : { kind: "custom", customVisitsPerYear: n * 4, customLabel: `${n} visits per quarter` };
    if (n > 0 && unit === "year") {
      const named: Record<number, FrequencySpec["kind"]> = { 1: "annual", 2: "semiannual", 4: "quarterly", 6: "bimonthly", 12: "monthly" };
      return named[n] ? { kind: named[n] } : { kind: "custom", customVisitsPerYear: n, customLabel: `${n} visits per year` };
    }
  }
  if (/\b(?:1|one)[\s-]*time\b/.test(t) && !ONE_TIME.test(t)) t = t.replace(/\b(?:1|one)[\s-]*time\b/g, " ");
  const every = t.match(/\bevery\s+(\d+)\s+(day|week|month)s?\b/);
  if (every) {
    const n = Number(every[1]);
    if (every[2] === "week") return n === 1 ? { kind: "weekly" } : n === 2 ? { kind: "biweekly" } : { kind: "custom", customIntervalDays: n * 7, customLabel: `Every ${n} weeks` };
    if (every[2] === "day") return { kind: "custom", customIntervalDays: n, customLabel: `Every ${n} days` };
    const named: Record<number, FrequencySpec["kind"]> = { 1: "monthly", 2: "bimonthly", 3: "quarterly", 6: "semiannual", 12: "annual" };
    if (named[n]) return { kind: named[n] };
    if (12 % n === 0) return { kind: "custom", customVisitsPerYear: 12 / n, customLabel: `Every ${n} months` };
  }
  const f = parseFrequency(t);
  // "Seasonal" on its own names no months, so it is not a schedule yet.
  return f?.kind === "seasonal" ? null : f;
}

function readTerm(t: string): number | null {
  const s = t.replace(/\b(?:every|last|past|within|previous|recent|each|next few)\s+(?:the\s+)?(?:\d+\s+)(?:months?|years?)\b/g, " ").replace(/\b\d+\s+(?:months?|years?)\s+ago\b/g, " ");
  const m =
    s.match(/\b(?:for|over|across|lasting|term(?:\s+(?:of|is))?:?|agreement(?:\s+(?:of|is|for))?:?|contract(?:\s+(?:of|is|for))?:?)\s+(?:a\s+|the\s+|an?\s+initial\s+)?(\d+)[\s-]*(?:full\s+|calendar\s+|consecutive\s+)?months?\b/) ??
    s.match(/\b(\d+)[\s-]*(?:full\s+|calendar\s+|consecutive\s+)?months?\s*(?:initial\s+)?(?:term|contract|agreement|program|commitment|of service|service)\b/) ??
    s.match(/^\W*(\d+)\s+(?:full\s+|calendar\s+|consecutive\s+)?months?\W*$/) ??
    s.match(/\b(\d+)\s+full\s+(?:calendar\s+)?months\b/);
  if (m) return Number(m[1]);
  // "change the term to 24 months", "extend it to 2 years"
  const to = s.match(/\b(?:term|agreement|contract|length|extend\w*|shorten\w*|lengthen\w*|make it|make this|run(?:s|ning)?)\b[^.$]{0,40}?\bto\s+(?:a\s+)?(\d+)[\s-]*(months?|years?)\b/) ?? s.match(/\bmake (?:it|this) (?:a\s+)?(\d+)[\s-]*(months?|years?)\b/);
  if (to) return Number(to[1]) * (to[2].startsWith("y") ? 12 : 1);
  const y = s.match(/\b(?:for|over|term(?:\s+of)?:?)\s+(?:a\s+|the\s+)?(\d+|a|full)\s*-?\s*years?\b/) ?? s.match(/\b(\d+)[\s-]*years?\s*(?:initial\s+)?(?:term|contract|agreement|commitment)\b/);
  if (y) return (Number(y[1]) || 1) * 12;
  if (/\b(?:annual|yearly)\s+(?:term|contract|agreement)\b/.test(s)) return 12;
  return null;
}

// ───────────────────────── Fees and exclusions ─────────────────────────

const INITIAL = "(?:initial(?:\\s+(?:service|visit|set[ -]?up|treatment|clean[ -]?out|start[ -]?up))?|set[ -]?up|start[ -]?up|onboarding|activation)";
const CHARGE = "(?:\\s*(?:charges?|fees?|costs?|price))?";
const EQUIP = "(?:equipment|devices?|hardware|stations?)";
const UPFRONT = "up[ -]?front";
const NO = "(?:no|without(?:\\s+(?:a|an|any))?|zero|0|\\$\\s?0(?:\\.00?)?|never an?|not an?|do(?:n'?t| not) (?:charge|bill)(?: them)?(?: for)?(?: (?:a|an|any|the))?)";
const DROP = "(?:remove|drop|delete|skip|omit|exclude|eliminate|take off|take out|get rid of|leave off|leave out)";
const EXTRA = "(?:(?:the|any|a|an|all|separate|extra|additional|other)\\s+)*";

function readFees(r: Reader): Body[] {
  const out: Body[] = [];
  const t = r.s;
  const re = (x: string) => new RegExp(x);
  if (re(`\\bwaiv(?:e|es|ed|ing)\\s+${EXTRA}${INITIAL}\\b`).test(t) || re(`\\b${INITIAL}${CHARGE}\\s+(?:(?:is|are|was|has been|will be|to be)\\s+)?waived\\b`).test(t)) out.push({ kind: "fee", fee: "initial", state: "waived" });
  else if (re(`\\b(?:${NO}|${DROP})\\s+${EXTRA}${INITIAL}\\b`).test(t) || re(`\\b${INITIAL}${CHARGE}\\s*(?:(?:is|are|of|will be|at)\\s*|[:=]\\s*)?(?:\\$\\s?0(?:\\.00?)?(?![\\d,.]*[1-9])|zero|free|none|no charge|n\\/a|at no (?:charge|cost)|for free)\\b`).test(t) || re(`\\bfree\\s+${INITIAL}\\b`).test(t) || re(`\\b(?:nothing|no money|not (?:a thing|anything)|\\$\\s?0(?:\\.00?)?)\\s+(?:due\\s+|owed\\s+|charged\\s+|to pay\\s+)?(?:${UPFRONT}|down|to (?:start|get started|begin))\\b`).test(t) || re(`\\b${NO}\\s+${EXTRA}${UPFRONT}${CHARGE}(?:\\s+payment)?\\b`).test(t))
    out.push({ kind: "fee", fee: "initial", state: "zero" });
  else if (re(`\\b${INITIAL}${CHARGE}\\s+(?:is|are|cost is)?\\s*(?:already\\s+)?included\\b`).test(t) || re(`\\binclud(?:es?|ing)\\s+${EXTRA}(?:[\\w-]+\\s+(?:and|,)\\s+)?${INITIAL}\\b`).test(t)) out.push({ kind: "fee", fee: "initial", state: "included" });

  if (re(`\\b(?:${NO}|${DROP})\\s+${EXTRA}${EQUIP}\\s+(?:charges?|fees?|costs?)\\b`).test(t) || re(`\\b${EQUIP}\\s+(?:is|are)\\s+(?:free|at no (?:charge|cost)|no charge)\\b`).test(t)) out.push({ kind: "fee", fee: "equipment", state: "zero" });
  else if (re(`\\bwaiv(?:e|ed|ing)\\s+${EXTRA}${EQUIP}\\b`).test(t)) out.push({ kind: "fee", fee: "equipment", state: "waived" });
  else if (re(`\\binclud(?:es?|ing)\\s+(?:all\\s+|the\\s+|of\\s+)*(?:[\\w-]+\\s+(?:and|,)\\s+)?(?:the\\s+)?${EQUIP}\\b`).test(t) || re(`\\b${EQUIP}(?:\\s+(?:and|&)\\s+[\\w\\s]{3,30}?)?(?:\\s+(?:cost|charge))?\\s+(?:is|are)?\\s*included\\b`).test(t) || /\ball[- ]inclusive\b/.test(t)) out.push({ kind: "fee", fee: "equipment", state: "included" });

  if (/\bno\s+(?:additional|other|extra|hidden|further)\s+(?:fees?|charges?|costs?)\b/.test(t)) out.push({ kind: "fee", fee: "extra", state: "zero" });
  return out;
}

/**
 * "A one-time initial service of $900" is a charge beside the regular service, and so is "a one-time installation
 * for $600" next to a monthly service. Neither says how often service comes, so "one-time" is taken out there.
 */
const FIRST_ONCE = /\b(?:1|one)[\s-]*time[\s,]+(?=(?:\$?[\w.,-]+\s+){0,2}?(?:initial|first|introductory|start(?:ing)?[\s-]?up|set[\s-]?up)\b)|(?<=\b(?:initial|start[\s-]?up|set[\s-]?up)\s)(?:1|one)[\s-]*time\s+/g;
const FITTED_ONCE = /\b(?:1|one)[\s-]*time[\s,]+(?=(?:\$?[\w.,-]+\s+){0,3}?(?:install(?:ation|ing)?|equipment|devices?|stations?|traps?|hardware|charges?|fees?|costs?|purchase|payment)\b)/g;
const INSTEAD = /\b(?:only|instead|rather than|replac\w+|no (?:recurring|ongoing|monthly|weekly))\b|\b(?:to|into)\s+(?:a\s+|an\s+)?(?:1|one)[\s-]*time\b/;
const chargedOnce = (t: string, regular: boolean) => {
  const out = t.replace(FIRST_ONCE, "");
  return regular && !INSTEAD.test(out) ? out.replace(FITTED_ONCE, "") : out;
};
const ONCE_WORD = /\b(?:1|one)[\s-]*time\b/i;

/** The whole job happens once. "$900 one time" is a charge, not a one-time job. */
const ONE_TIME = /\b(?:1|one)[\s-]*time\s+(?:only|(?:[\w-]+\s+){0,3}(?:job|project|service|installation|install|treatment|visit|work|cleanout|clean[- ]?out))\b|\b(?:1|one)[\s-]*time\b[^.$]{0,40}\bonly\b|\b(?:single|one-off)\s+(?:visit|job|service|treatment|installation)\b/;

function readExclusions(t: string): Body[] {
  const out: Body[] = [];
  const add = (what: FactOf<"exclude">["what"]) => out.push({ kind: "exclude", what });
  if (excludesInterior(t) || /\bnothing\s+(?:is\s+)?(?:(?:needed|done|serviced|included|placed)\s+)?(?:inside|indoors|on the inside|in(?:side)? the (?:interior|building|warehouse|plant|facility))\b|\bdo(?:n'?t| not) need (?:anything|service) (?:inside|indoors)\b|\b(?:do(?:n'?t| not) (?:go|service|treat|work) (?:inside|indoors|the (?:interior|inside))|stay outside|outside work only)\b/.test(t)) add("interior");
  const drop = "(?:no|without|remove|removing|drop|exclude|cancel|skip|omit|delete|eliminate|take out|not (?:a|an))";
  // "Remove the initial setup charge and all recurring service" drops both.
  const ongoing = "(?:recurring|ongoing|follow[- ]?up|continuing)(?:\\s+(?:service|visits?|charges?|billing|program|fees?|maintenance|monitoring|treatments?))?|(?:monthly|weekly)\\s+(?:service|visits?|program|maintenance|monitoring|treatments?)";
  if (new RegExp(`\\b${drop}\\s+(?:(?:the|any|all)\\s+)*(?:[\\w-]+\\s+){0,4}?(?:(?:,|and|or|&)\\s+)?(?:(?:the|any|all)\\s+)*(?:${ongoing})\\b`).test(t) || ONE_TIME.test(t)) add("recurring");
  if (/\b(?:no|without|remove|drop|exclude|omit)\s+(?:(?:the|any|all)\s+)*monthly\s+(?:charges?|fees?|billing|payments?|price)\b/.test(t)) add("monthly_charge");
  if (/\bno (?:new|additional) (?:equipment|devices?|stations?|traps?|hardware)\b|\b(?:do(?:n'?t| not)|without) (?:add|install|adding|installing) (?:any )?(?:new|more|additional)?\s*(?:equipment|devices?|stations?|traps?)\b|\bexisting equipment only\b/.test(t)) add("new_equipment");
  if (/\bno installation\b|\bwithout installation\b|\bno install\b/.test(t)) add("installation");
  if (/\b(?:do(?:n'?t| not) (?:include|mention|show|list|add)|remove|omit|no|without|leave (?:out|off)|drop) (?:the |any )?(?:square (?:footage|feet)|sq\.? ?ft\.?|building size|size of the building)\b/.test(t)) add("site_size");
  return out;
}

// ───────────────────────── Records and concerns ─────────────────────────

const cap = (s: string) => s.replace(/^\s*[a-z]/, (c) => c.toUpperCase());
const LEAD_IN = /^(?:please|also|and|then|plus|always|just|be sure to|make sure (?:to|you|we)|we (?:will|need to|should)|you (?:should|need to)|i want (?:you|us|them) to|(?:the )?(?:tech|technician|orkin pro)s? (?:should|must|will|needs? to)|they want us to|customer wants us to)\s+/i;
const PESTS = "(?:activity|mice|mouse|rats?|rodents?|droppings|(?:cock)?roach(?:es)?|ants?|flies|fly|spiders?|bed ?bugs?|burrows?|sightings?|gnaw\\w*|nests?|captures?|pests?|wasps?|birds?|termites?)";
const WHERE = "(?:near|at|in|around|by|along|inside|outside|behind|under|on|throughout|beside|next to|close to)";

function readRecord(raw: string): Body | null {
  const s = raw.replace(/[.;!]+$/, "").trim().replace(LEAD_IN, "").replace(LEAD_IN, "");
  if (!/^(?:document|report|record|log|photograph|take (?:a )?photos?|note|track|notify|send|provide|submit|share|e-?mail|leave|keep|flag|tag)\b/i.test(s)) return null;
  if (!/\b(?:report|activity|issues?|access|findings?|photos?|logs?|records?|notes?|map|conditions?|damage\w*|captures?|trends?|summary|blocked|missing|inaccessible|tickets?|barcodes?|scans?)\b/i.test(s)) return null;
  if (/\b(?:proposal|quote|pdf|price|pricing|draft|estimate)\b/i.test(s) || /\$/.test(s)) return null;
  return { kind: "record", text: `${cap(s)}.` };
}

const PLURAL = /(?:mice|rats|rodents|droppings|roaches|cockroaches|ants|flies|spiders|bugs|burrows|sightings|nests|captures|pests|wasps|birds|termites|marks)$/i;

function readConcern(raw: string): Body | null {
  const s = raw.replace(/[.;!]+$/, "").trim();
  const t = s.toLowerCase();
  if (!new RegExp(`\\b${PESTS}\\b`).test(t)) return null;
  // Work instructions and prices mention pests too; those are not concerns.
  if (/^(?:please\s+)?(?:create|build|make|write|draft|service|inspect|install|charge|quote|document|report|record|log|check|treat|include|exclude|remove|add|do|no|proposal|prepare|generate|put|use|cover|coverage|remove|keep|send|provide)\b/.test(t) || /\$/.test(t)) return null;
  if (!/\b(?:report\w*|seen|seeing|saw|spotted|sighted|notic\w*|complain\w*|found|observ\w*|noted|have|has|having|getting|issues?|problems?|evidence|signs?|heavy|active|evident|present|coming)\b/.test(t)) return null;
  const observed = /\b(?:i|we)\s+(?:\w+\s+)?(?:found|saw|observed|noted|counted|documented|identified|noticed)\b|\b(?:my|our|the|during (?:the|my|our|an?)|on (?:the|my|our)) (?:site )?(?:inspection|walk[- ]?through|walk|survey|visit)\b|\binspection (?:found|showed|identified|noted)\b/.test(t);
  const loc = s.match(new RegExp(`^(.*?\\b${PESTS})\\b(?:\\s+(?:is|are|was|were|has been|have been|being))?(?:\\s+(?:reported|seen|found|noticed|spotted|sighted|observed|noted|present|evident))?\\s+(${WHERE}\\b.+)$`, "i"));
  if (loc) {
    const what = loc[1]
      .replace(/^(?:(?:i|we|they|he|she|staff|tenants?|residents?|employees?|the customer|customer|the client|client|management|manager)\s+)?(?:(?:have|has|had|is|are|were|was|been|keep|keeps)\s+)*(?:(?:having|had|seeing|seen|saw|getting|reporting|reported|reports?|found|noticed|noticing|spotted|observed|noted|counted|documented|identified|complaining (?:of|about)|complained (?:of|about))\s+)?(?:(?:an?|the|some|a lot of|lots of|heavy|issues? with|problems? with|evidence of|signs? of)\s+)*/i, "")
      .trim();
    const subject = what && new RegExp(`\\b${PESTS}\\b`, "i").test(what) ? what : (loc[1].match(new RegExp(`\\b${PESTS}\\b`, "i"))?.[0] ?? "activity");
    const extra = /\bsigns? of\b/i.test(loc[1]) ? "Signs of " : /\bevidence of\b/i.test(loc[1]) ? "Evidence of " : /\bheavy\b/i.test(loc[1]) ? "Heavy " : "";
    const verb = extra.startsWith("Signs") || PLURAL.test(subject) ? "were" : "was";
    const where = loc[2].replace(/\s+(?:during|on)\s+(?:my|our|the|an?)\s+(?:site\s+)?(?:inspection|walk[- ]?through|walk|survey|visit)\b.*$/i, "");
    return { kind: "concern", basis: observed ? "observed" : "reported", text: observed ? `${extra}${extra ? subject.toLowerCase() : cap(subject)} ${verb} found ${where} during the site inspection.` : `${extra}${extra ? subject.toLowerCase() : cap(subject)} ${verb} reported ${where}.` };
  }
  return { kind: "concern", basis: observed ? "observed" : "reported", text: `${cap(s.replace(/^(?:we|they) (?:have|are)\s+(?:seeing|having|getting)?\s*/i, ""))}.` };
}

// ───────────────────────── Prices ─────────────────────────

const PLAIN = new Set(
  "take off bump knock give them discount discounted reduced increased raised lowered an a the and or at for of to is are be will it its this that we our us you your they their i my me make makes set change changes update updates charge charges charged price prices priced pricing cost costs quote quoted total flat rate rates fee fees amount now new just only exactly per visit visits month monthly months weekly biweekly quarterly week weeks year yearly years service services program programs job project entire whole full each every day days from with by on in as plus add adding additional extra also then keep lock use should would like want need please put include includes including included twice once time one-time times bill billed billing separately comes come down up raise lower increase decrease reduce go was were instead not no but so if when which has have been can do does customer client cover covers coverage scheduled recurring regular current existing half all".split(" "),
);

/** What a price is for, in the rep's own words, with the ordinary price words taken out. Empty = the main price. */
function subjectOf(near: string, after: string): string {
  const pick = (x: string) =>
    x
      .replace(/[^\w\s&'-]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !PLAIN.has(w) && !/^\d/.test(w))
      .join(" ")
      .trim();
  const own = pick(near);
  if (own) return own;
  // "a $310 sconce", "another $90 trap"
  const named = /^(?:\w+\s+)*(?:a|an|1|the|another|new)$/.test(near.trim()) ? after.match(/^\s+((?:[a-z][a-z-]*\s+){0,3}[a-z][a-z-]*)/)?.[1] : undefined;
  if (named && pick(named) && !/^(?:per|for|to|each|every|a|an|once|more|off|extra|total|and|or|on|at|in|of)\b/.test(named)) return pick(named);
  const m = after.match(/^\s*(?:once|1[\s-]*time|one[\s-]*time|total|flat|extra|more)?\s*(?:for|to)\s+(?:the\s+|a\s+|an\s+)?([^,.;$]{3,70})/);
  return m && pick(m[1]) ? m[1].trim() : "";
}

/** "4 visits a month", "twice a month": how often somebody comes, not what an amount is for. */
const SCHEDULE = "\\b(?:once|twice|(\\d+)\\s*(?:x|times?|(?:(?:scheduled|service|regular|full|exterior|interior)\\s+)*(?:visits?|services|trips?|treatments?|stops?)))\\s*(?:a|per|each|every|\\/)\\s*(?:calendar\\s+)?(?:month|mo|week|quarter|year)\\b";
const SCHEDULES = new RegExp(SCHEDULE, "g");
const SCHEDULE_LAST = new RegExp(`(${SCHEDULE})(?:\\s+(?:service|program|schedule))?\\s*(at|@)?\\s*(?:for|is|are|=|[,:\\u2013-])?\\s*$`);
const VISITS = /^(?:(?:scheduled|service|regular|full|weekly|monthly|exterior|interior)\s+)*(?:visits?|services|trips?|treatments?|stops?)\b/;
const PLACES = /\b(?:locations?|sites?|buildings?|propert(?:y|ies)|stores?|branch(?:es)?|offices?|clinics?|warehouses?|restaurants?|plants?)\b/;
const EACH_ONE = /^\s*(?:each|apiece|a\s?piece|ea)\b\.?(?!\s+(?:completed\s+|service\s+|scheduled\s+)*(?:visit|service|month|week|time|trip|treatment|stop|application|quarter|year)\b)/;

/** "3 fly lights at", "1 decorative sconce": the things counted right before an amount. */
function countedBefore(near: string): { count: number; what: string; link: string } | undefined {
  const m = near.match(/\b(\d[\d,]*)\s+((?:[a-z][a-z-]*\s+){0,4}?[a-z][a-z-]*)(?:\s+(at|for|are|is|x)|\s*(@|=))?\s*$/);
  return m ? { count: Number(m[1].replace(/,/g, "")), what: m[2], link: m[3] ?? m[4] ?? "" } : undefined;
}

/** The words add something to what is there instead of changing it. */
export const ADDS = /\b(?:add(?:s|ed|ing)?|plus|another|additional|extra|also|too|as well|on top|in addition|besides|separate(?:ly)?)\b|\b(?:\d+|one|two|three|four|five|a few|some)\s+more\b/i;
/** "installation included" says nothing about the price of the devices. */
const LABOR_INSIDE = /\b(?:install\w*|labou?r|freight|shipping|delivery|tax(?:es)?)(?:\s+(?:and|&)\s+(?:install\w*|labou?r|freight|shipping|delivery))?\s+(?:is\s+|are\s+|will be\s+)?includ\w*|\binclud(?:es?|ing)\s+(?:all\s+|the\s+)*(?:install\w*|labou?r)\b(?!\s+(?:and|&)\s+equipment)/g;
/** "20 stations, $95 per visit" is the price of the service. Equipment that is paid for again and again is called that. */
const CHARGED_AGAIN = /\b(?:equipment|hardware|rent(?:al|ed)?|lease[ds]?)\b|\b(?:devices?|stations?|traps?)\s+(?:cost|charge|price|fee|package|purchase)s?\b/i;
const UNIT_AFTER = /^\s*(?:(?:flat|total|even|exactly)\s+)?(?:\/|per|a|an|each|every|for (?:each|every)|for the|for an?)\s*(?:completed\s+|service\s+|scheduled\s+|entire\s+|whole\s+|full\s+)*(visit|service|treatment|trip|stop|application|month|mo|week|year|yr|hour|hr|station|device|trap|unit|apartment|door|job|project|installation|proposal|time)\b/i;

const unitFrom = (w: string): FactOf<"price">["unit"] => {
  if (/^(?:visit|service|treatment|trip|stop|application|time)$/i.test(w)) return "visit";
  if (/^(?:month|mo)$/i.test(w)) return "month";
  if (/^(?:hour|hr)$/i.test(w)) return "hour";
  if (/^(?:station|device|trap|unit|apartment|door)$/i.test(w)) return "each";
  if (/^(?:job|project|installation|proposal)$/i.test(w)) return "project";
  if (/^(?:year|yr)$/i.test(w)) return "term";
  return null;
};

/** "Two hours at $200": what an hour sells for, unless the words after it say what else the amount is. */
function hourPrices(t: string): { cents: Cents; start: number; end: number }[] {
  if (/\b(?:costs?|pays?|paid|wages?)\b/.test(t)) return [];
  return durationsIn(t).flatMap((d) => {
    const m = t.slice(d.end).match(/^\s*(?:at|@)\s*\$\s?(\d[\d,]*(?:\.\d{1,2})?)(?![\d,.]*\d)(?!\s*(?:k\b|\/|(?:per|an?|each|every|for|total|flat|once|even|altogether|in all|all in)\b))/);
    const cents = m && dollarsToCents(m[1].replace(/,/g, ""));
    return m && cents ? [{ cents, start: d.end + m[0].indexOf("$"), end: d.end + m[0].length }] : [];
  });
}

/** Every amount in one sentence, with what the words around it say it is for. */
function readPrices(raw: string, normalized: string, blocked: string, doors: { start: number; end: number }[] = [], hours: { start: number; end: number }[] = []): Body[] {
  const t = normalized;
  const out: FactOf<"price">[] = [];
  const adjust: Body[] = [];
  const phaseIn = (x: string): "initial" | "recurring" | null => (/\b(?:initial|set[ -]?up|start[ -]?up)\b/.test(x) ? "initial" : /\b(?:visit|month|recurring|service)/.test(x) ? "recurring" : null);
  const spots: { cents: number; start: number; end: number }[] = [];
  for (const m of t.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(k\b)?/gi)) {
    const v = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
    const cents = m[2] ? Math.round(v * 100) : dollarsToCents(m[1].replace(/,/g, ""));
    if (cents != null) spots.push({ cents, start: m.index!, end: m.index! + m[0].length });
  }
  for (const m of t.matchAll(/\b(\d[\d,]*(?:\.\d{1,2})?)\s*(?:dollars|bucks|usd)\b/gi)) {
    if (spots.some((s) => m.index! < s.end && m.index! + m[0].length > s.start)) continue;
    const cents = dollarsToCents(m[1].replace(/,/g, ""));
    if (cents != null) spots.push({ cents, start: m.index!, end: m.index! + m[0].length });
  }
  // "350 a visit" is a price when it isn't a device count that was already read.
  if (!spots.length)
    for (const m of t.matchAll(/(?<![$\d.,])\b(\d[\d,]*(?:\.\d{1,2})?)\s*(?=(?:\/|per|a|an|each)\s*(?:visit|service|month|treatment|week|time)\b)/gi)) {
      if (!blocked.slice(m.index!, m.index! + m[1].length).trim()) continue;
      if (/\b(?:visits?|times?|stations?|devices?|traps?)\s*$/.test(t.slice(0, m.index!))) continue;
      const cents = dollarsToCents(m[1].replace(/,/g, ""));
      if (cents) spots.push({ cents, start: m.index!, end: m.index! + m[1].length });
    }
  spots.sort((a, b) => a.start - b.start);

  spots.forEach((s, i) => {
    const from = i ? spots[i - 1].end : 0;
    const to = spots[i + 1]?.start ?? t.length;
    const before = t.slice(from, s.start);
    const after = t.slice(s.end, to);
    const near = before.split(/[,;:]|\band\b|\bbut\b|\bplus\b/).filter((x) => x.trim()).at(-1) ?? before;
    // "2 hours, $300 for equipment": a time is not what the amount after it is for.
    const about = withoutTimes(near);
    const unitWord = after.match(UNIT_AFTER);
    let unit = unitWord ? unitFrom(unitWord[1]) : null;
    const pieces = countedBefore(about);
    const schedule = before.match(SCHEDULE_LAST);
    const often = schedule ? (schedule[2] ? Number(schedule[2]) : /^twice/.test(schedule[1]) ? 2 : 1) : 0;
    let either = false;
    // "4 visits a month at $385" is for one of them. "Two visits a month, $500" could be either.
    if (!unit && ((schedule?.[3] && often > 1) || (pieces && VISITS.test(pieces.what) && (EACH_ONE.test(after) || pieces.link === "at" || pieces.link === "@")))) unit = "visit";
    else if (!unit && EACH_ONE.test(after) && !PLACES.test(near) && (pieces || deviceIn(near))) unit = "each";
    // The schedule itself says nothing about the billing.
    const lead = before.replace(SCHEDULES, (x) => " ".repeat(x.length));
    if (!unit) {
      if (/^\s*(?:(?:total|flat)\s+)?(?:(?:for|over|across)\s+(?:the\s+|a\s+)?(?:full\s+|whole\s+|entire\s+)?(?:year|term|contract|agreement|\d+\s+months?)|per\s+year|a\s+year|\/\s?(?:yr|year)|annual(?:ly)?|yearly)\b/.test(after) || /\b(?:annual|yearly|contract|agreement)\s+(?:price|total|cost|value|amount)\b[^.$]{0,20}$/.test(before)) unit = "term";
      else if (/^\s*(?:monthly|\/\s?mo\b)/.test(after) || /\b(?:monthly (?:price|charge|fee|rate|service|billing|cost|total)|per month|a month)\b[^.$]{0,40}$/.test(lead)) unit = "month";
      else if (/\b(?:per[- ]visit|each visit|visit price|per[- ]service)\b[^.$]{0,30}$/.test(lead)) unit = "visit";
      else if (/^\s*(?:billed\s+|as\s+an?\s+)?(?:once|1[\s-]*time|one[\s-]*time)\b/.test(after) && !ONE_TIME.test(t)) unit = "once";
      else if (/\b(?:flat|entire (?:job|project)|whole (?:job|project)|for the (?:job|project)|1[\s-]*time|one[\s-]*time|total (?:price|cost|charge|project))\b/.test(before.slice(-60) + " " + after.slice(0, 60))) unit = "project";
      else if (/^\s*(?:billed\s+)?(?:once|1[\s-]*time|one[\s-]*time)\b/.test(after)) unit = "once";
      else if (often > 1) either = true;
    }
    let role: PriceRole = "open";
    // "from $150 to $140": the new price belongs to whatever the old one did, not to the words after it.
    const lowered = i > 0 && out[i - 1]?.role === "was" && /^\s*(?:\w+\s+){0,3}?(?:down\s+)?to\s*$/.test(before);
    const more = /^\s*(?:more|extra|higher|increase)\b/.test(after) || /\b(?:rais(?:e|ed|ing)|increas(?:e|ed|ing)|bump(?:ed)?|go(?:es)? up)\b[^.$]{0,40}\bby\s*$/.test(before) || /\bbump(?:ed)?\s+(?:(?:it|that|the|price|rate|visit|monthly)\s+)*(?:up\s+)?$/.test(before);
    if (more && unit !== "hour") {
      adjust.push({ kind: "adjust", sign: 1, cents: s.cents, phase: phaseIn(`${near} ${after.slice(0, 30)}`) });
      return;
    }
    if (unit === "hour" || hours.some((h) => s.start < h.end && s.end > h.start) || /\b(?:hourly(?:\s+(?:sell(?:ing)?|billing|service|labor))?\s+(?:rate|price)|(?:sell(?:ing)?|billing)\s+rate)\b[^.$]{0,25}$/.test(before) || /^\s*hourly\b/.test(after)) role = "labor";
    else if (doors.some((d) => s.start < d.end && s.end > d.start)) role = "door";
    else if (/^\s*(?:off|discount|less|credit|savings?|reduction|cheaper|lower)\b/.test(after) || /\b(?:discount(?:ed)?(?:\s+\w+){0,3}\s+by|save|saving|credit of|discount of|reduce(?:d)?(?:\s+\w+){0,3}\s+by|less|minus|take off|knock(?:ed)? off|lower(?:ed)?(?:\s+\w+){0,3}\s+by)\s*$/.test(before)) role = "discount";
    else if (/\b(?:budget|wants? (?:it |to pay )?(?:for|at)?|asked (?:for|about)|asking (?:for)?|offered|hoping for|looking for|willing to pay|competitor(?:'s)?(?:\s+\w+){0,3}|can(?:'t| not|not)? (?:pay|afford)(?:\s+\w+){0,2})\s*(?:is|of|at|around|about)?\s*$/.test(before)) role = "ask";
    else if (/\b(?:instead of|rather than|not|down from|was|were|used to be|previously|normally|regular(?:ly)?|usual(?:ly)?|originally|standard|list price(?: of| is)?|reject(?:ed)?|declined)\s*(?:priced at|at|is)?\s*$/.test(before)) role = "was";
    else if (OPTIONAL.test(before) || OPTIONAL.test(after.split(/;|,(?!\s*(?:if|only if|optional)\b)/)[0])) role = "option";
    else if (/\bfrom\s*$/.test(before) && spots[i + 1] && /^\s*(?:\w+\s+){0,3}(?:to|down to)\s*$/.test(after)) role = "was";
    else if (lowered) role = unit === "visit" || unit === "month" ? "recurring" : "open";
    else if (/\b(?:initial|set[ -]?up|start[ -]?up|first (?:service|visit|month))\b/.test(near) || /^\s*(?:for (?:the )?)?(?:initial|set[ -]?up|start[ -]?up)\b/.test(after)) role = "initial";
    else if (/\b(?:equipment|devices?|stations?|traps?|hardware)\s*(?:cost|charge|price|fee|total|package|purchase)?s?\s*(?:(?:is|are|of|at|:|=|now|just|only|will be|billed|charged|separately|once|priced|for|to|a|an|1[\s-]*time)\s*)*$/.test(near) || /^\s*(?:for|in|of)?\s*(?:the\s+)?(?:separately billed\s+)?(?:equipment|devices|hardware)\b/.test(after)) role = (unit === "visit" || unit === "month") && !CHARGED_AGAIN.test(near) ? "recurring" : "equipment";
    else if (unit === "each" && (deviceIn(near) || pieces || /^\s*(?:per|a|each|every|\/)\s*(?:\w+\s+)?(?:station|device|trap)\b/.test(after))) role = "equipment";
    else if (unit === "project") role = "project";
    else if (unit === "visit" || unit === "month" || either) role = "recurring";
    // What the price belongs to is usually named before it, sometimes after it.
    const context = lowered ? out[i - 1].label : `${near} ${after.split(/[.;]|,\s/)[0] ?? ""}`;
    out.push({ kind: "price", cents: s.cents, unit, role, label: lowered ? out[i - 1].label : near.trim(), subject: lowered ? out[i - 1].subject : subjectOf(about, after), services: detectServices(context), includes: /\binclud/.test(after.slice(0, 80).replace(LABOR_INSIDE, " ")), ...(pieces ? { pieces } : {}), ...(either ? { either: true } : {}), ...(ADDS.test(before) || /^\s*(?:on top|in addition|as well|separately|extra)\b/.test(after) ? { adds: true } : {}), quote: "", index: 0 } as FactOf<"price">);
  });
  // "$20 off" and "take 10% off" change the current price; the app does the sum.
  for (const f of out) if (f.role === "discount" && !out.some((o) => o !== f && (o.role === "was" || o.role === "initial"))) adjust.push({ kind: "adjust", sign: -1, cents: f.cents, phase: phaseIn(`${f.label} ${t.slice(-40)}`) });
  const pct = t.match(/\b(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(off|discount|less|lower|reduction|cheaper|more|higher|increase|raise)?/);
  if (pct && !/\b(?:margin|commission|profit|half|of the stations)\b/.test(t)) {
    const lead = t.slice(0, pct.index);
    const up = /more|higher|increase|raise/.test(pct[2] ?? "") || (!pct[2] && /\b(?:rais|increas|bump|go up)\w*\b/.test(lead));
    const down = /off|discount|less|lower|reduction|cheaper/.test(pct[2] ?? "") || (!pct[2] && /\b(?:discount|lower|reduc|drop|cut|take|knock)\w*\b/.test(lead));
    if (up || down) adjust.push({ kind: "adjust", sign: up ? 1 : -1, percent: Number(pct[1]), phase: phaseIn(t) });
  }
  void raw;
  return [...out, ...adjust];
}

// ───────────────────────── Everything together ─────────────────────────

/**
 * Read every sentence. `index` is the sentence position, so the last word on a subject can win.
 * In `directions`, "all 40 stations are checked monthly" is the schedule when no other one is given.
 * In a finished `document` it only says how often every station is reached.
 */
export function readFacts(text: string, from: "directions" | "document" = "directions"): Fact[] {
  const out: Fact[] = [];
  const own = onDesktop();
  /** Schedules that stand only in what is said about every device. */
  const implied: Fact[] = [];
  const all = splitSentences(text);
  /** Service comes again and again: a one-time installation beside it is a charge. */
  const regular = ONCE_WORD.test(text) && all.some((x) => { const f = readCadence(chargedOnce(normalizeNumberWords(x).toLowerCase(), true)); return !!f && f.kind !== "one_time"; });
  all.forEach((raw, index) => {
    const t = chargedOnce(normalizeNumberWords(raw).toLowerCase(), regular);
    const push = (b: Body | null) => b && out.push({ ...b, quote: raw, index } as Fact);
    // "An hour and a half each service" is a time, and not half of the stations.
    const r = new Reader(withoutTimes(t));
    // An option has its own devices and schedule. Here only its price counts.
    const option = OPTION_FIRST.test(t);
    if (!option) readCoverage(r).forEach(push);
    const rest = r.s;
    const hours = from === "directions" ? hourPrices(t) : [];
    readPrices(raw, t, rest, from === "directions" ? doorPrices(t) : [], hours).forEach(push);
    if (!option) for (const h of hours) push({ kind: "rate", cents: h.cents });
    if (option) return;
    if (from === "directions") readWork(t).forEach(push);
    readFees(new Reader(t)).forEach(push);
    readExclusions(t).forEach(push);
    if (/\binstall(?:ation)?\s+only\b|\bonly\s+(?:the\s+)?install(?:ation)?\b/.test(t)) push({ kind: "installation", state: "only" });
    else if (/\binclud(?:es?|ing)\b[^.]{0,60}\binstall(?:ation)?\b|\binstall(?:ation)?(?:\s+labor)?\s+(?:is\s+)?included\b/.test(t)) push({ kind: "installation", state: "included" });
    readDevices(r, t, from).forEach(push);
    // Coverage and prices are taken out first: "covered once per month" and "$500 per month" are not schedules.
    const unpriced = rest.replace(/\$\s?[\d,.]+\s*(?:k\b)?\s*(?:\/|per|a|each|every)?\s*(?:visit|month|mo|service|week)?\b/g, " ");
    if (own) {
      const periods = periodsIn(unpriced);
      for (const p of periods) if (p.role === "coverage" && p.times === 1) push({ kind: "cover_all", every: p.every, ...(p.count ? { count: p.count } : {}) });
      const schedule = readCadence(serviceOnly(unpriced));
      if (schedule) push({ kind: "cadence", frequency: schedule });
      else if (from === "directions" && periods.some((p) => p.role === "coverage")) {
        const f = readCadence(unpriced);
        if (f) implied.push({ kind: "cadence", frequency: f, implied: true, quote: raw, index });
      }
    } else {
      const cadence = readCadence(unpriced);
      if (cadence) push({ kind: "cadence", frequency: cadence });
    }
    const months = readTerm(t);
    if (months) push({ kind: "term", months });
    push(readRecord(raw));
    push(readConcern(raw));
  });
  if (implied.length && !out.some((f) => f.kind === "cadence")) out.push(implied.at(-1)!);
  return out;
}

export const factsOf = <K extends Body["kind"]>(facts: Fact[], kind: K) => facts.filter((f): f is FactOf<K> => f.kind === kind);
