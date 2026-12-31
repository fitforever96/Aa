import { normalizeNumberWords } from "../commands/parse";

/**
 * Time as people write it. "1.5 hours", "1 hr 30 min", "90 minutes" and "an hour and a half" are the
 * same 90 minutes. Hours are never rounded on the way.
 */
const H = "(?:hours?|hrs?|h)(?![a-z])\\.?";
const M = "(?:minutes?|mins?|m)(?![a-z])\\.?";
const N = "(\\d+(?:\\.\\d+)?|\\.\\d+)";
const HALF = "(?:a\\s+|1\\s+)?(?:half|1\\/2|½)";

const FORMS: [RegExp, (m: RegExpMatchArray) => number][] = [
  [new RegExp(`\\ban?\\s+hour\\s*(?:,|and|&|plus)?\\s*(\\d{1,2})\\s*-?\\s*${M}`), (m) => 60 + Number(m[1])],
  [new RegExp(`${N}\\s*-?\\s*(?:hours?|hrs?|h)\\.?\\s*(?:,|and|&)?\\s*(\\d{1,2})\\s*-?\\s*(?:${M}|$)`), (m) => Number(m[1]) * 60 + Number(m[2])],
  [new RegExp(`(\\d+)\\s*(?:(?:and\\s+(?:a\\s+)?half|\\s1\\/2|½)|\\s+and\\s+(?:1\\/2|½))\\s*-?\\s*${H}`), (m) => Number(m[1]) * 60 + 30],
  [new RegExp(`(?:(\\d+)|an?)\\s+hours?\\s+and\\s+(?:a\\s+|1\\s+)?(half|quarter)\\b`), (m) => Number(m[1] ?? 1) * 60 + (m[2] === "half" ? 30 : 15)],
  [/\b(?:3|three)[\s-]+quarters?\s+of\s+an?\s+hour\b/, () => 45],
  [new RegExp(`(?<![\\d.]\\s?)${HALF}[\\s-]+(?:an?\\s+|of\\s+an?\\s+)?hours?\\b`), () => 30],
  [/\b(?:a\s+|1\s+)?quarter\s+(?:of\s+)?(?:an?\s+)?hour\b/, () => 15],
  [new RegExp(`${N}\\s*-?\\s*${H}`), (m) => Number(m[1]) * 60],
  [new RegExp(`${N}\\s*-?\\s*${M}`), (m) => Number(m[1])],
  [/\b(?:an?|1)\s+(?:full\s+|whole\s+)?hour\b/, () => 60],
];

export interface Span {
  minutes: number;
  start: number;
  end: number;
  /** One end of "90-120 minutes" or "1 to 2 hours". That is how long it may take, not a time to bill. */
  range?: true;
}

/** "$240 an hour" and "240 dollars per hour" are a rate. */
export const RATE_WORDS = /(?:\$\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s*(?:dollars|bucks|usd)?)\s*(?:\/|per|an?|each|every)\s*(?:billable\s+|labor\s+|man[- ]?)?(?:hours?|hrs?)\b/g;
const exact = (n: number) => Math.round(n * 100) / 100;

const UNIT = "(?:\\s*-?\\s*(?:hours?|hrs?|h|minutes?|mins?|m))";
const FROM_TO = new RegExp(`\\bfrom\\s+(?:about\\s+|around\\s+)?\\d+(?:\\.\\d+)?${UNIT}?\\s*(?:-|–|—|to|down to|up to)\\s*$`);
const RANGE_BEFORE = new RegExp(`(?:^|[^\\w.$])\\d+(?:\\.\\d+)?${UNIT}?\\s*(?:-|–|—|\\bto\\b|\\bor\\b)\\s*$|\\bbetween\\s+(?:about\\s+)?\\d+(?:\\.\\d+)?${UNIT}?\\s+and\\s*$`);
const RANGE_AFTER = new RegExp(`^\\s*(?:-|–|—|to|or)\\s*\\d+(?:\\.\\d+)?${UNIT}\\b`);
/** "Change it from 90 to 120 minutes" names a new time. "90 to 120 minutes" doesn't name one. */
const isRange = (t: string, x: Span): boolean => {
  const before = t.slice(0, x.start);
  if (FROM_TO.test(before)) return false;
  return RANGE_BEFORE.test(before) || (RANGE_AFTER.test(t.slice(x.end)) && !/\bfrom\s+(?:about\s+|around\s+)?$/.test(before)) || (/\bbetween\s+(?:about\s+)?$/.test(before) && /^\s*and\s+\d/.test(t.slice(x.end)));
};

/** Every duration in a text that is already in lower case with its number words as digits. */
export function durationsIn(text: string): Span[] {
  let t = text.replace(RATE_WORDS, (x) => " ".repeat(x.length)).replace(/\bper\s+(?:hour|hr)\b/g, (x) => " ".repeat(x.length));
  const out: Span[] = [];
  for (const [re, of] of FORMS)
    for (let m = t.match(re); m && m.index != null; m = t.match(re)) {
      out.push({ minutes: exact(of(m)), start: m.index, end: m.index + m[0].length });
      t = t.slice(0, m.index) + " ".repeat(m[0].length) + t.slice(m.index + m[0].length);
    }
  return out.sort((a, b) => a.start - b.start).map((x) => (isRange(text, x) ? { ...x, range: true } : x));
}

/** The same text with every time blanked out, so none of its numbers is read as something else. */
export function withoutTimes(text: string): string {
  let t = text;
  for (const { start, end } of durationsIn(text)) t = t.slice(0, start) + " ".repeat(end - start) + t.slice(end);
  return t;
}

/** What somebody typed into a time field, in minutes. A bare number has the unit of the field. Null = no time in it. */
export function parseMinutes(input: string, unit: "minutes" | "hours" = "minutes"): number | null {
  const t = normalizeNumberWords(input).toLowerCase().trim();
  if (!t || /^-/.test(t)) return null;
  const clock = t.match(/^(\d{1,2}):([0-5]\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(t)) return exact(Number(t) * (unit === "hours" ? 60 : 1));
  const all = durationsIn(t);
  if (all.length !== 1) return null;
  const rest = (t.slice(0, all[0].start) + t.slice(all[0].end)).replace(/[^a-z0-9]/g, "");
  return rest ? null : all[0].minutes;
}
