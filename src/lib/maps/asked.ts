import { normalizeNumberWords } from "../commands/parse";
import type { MapPin } from "./types";

/**
 * Numbers the rep gave, read only where they can be read in one way. "Two monitors at the entrance"
 * is a count. "One on each side of every door", "about ten" and "a few" leave it open, and then
 * nothing is compared: a good answer must never be refused because of how it was asked for.
 */
const NAME = "monitor|sensor|detector|station|trap|light|drain|board|device|point|marker|pin";
const SORT = "more|new|additional|extra|further|exterior|interior|outside|inside|outdoor|indoor|rodent|rat|mouse|insect|fly|bug|roach|cockroach|pest|bait|snap|glue|sticky|floor|trench|uv|multi-catch|pheromone|custom|tamper-resistant|wall|wall-mounted|inspection|service|exclusion|entry|access|monitoring";
/** A device in the text: a word that makes it one the plan already has, a number, what sort it is, its name. */
const MENTION = new RegExp(`(?:\\b(the|these|those|both|existing|current|other|which|its|my)\\s+)?(?:\\b(\\d+|an?|another)\\s+)?(?:(?:${SORT})\\s+)*\\b((?:${NAME})s?)\\b`, "g");
const PLACE = "at|by|beside|near|next|behind|under|around|between|above|below|over|against|along|across|on|in|inside|outside|upstairs|downstairs|to|for|just";
const NEXT_TO = /\b(?:at|by|beside|near|next to|behind|under|around|between|above|below|from|to|over|against|facing|opposite|along|on|in|inside|than)\s*$/;
const EACH = /\b(?:each|every|per|either|both|apiece|all)\b/;
/** "At the doors" can mean one at each of them. */
const SEVERAL = /\b(?:at|by|beside|near|next to|behind|under|in|inside|on|outside)\s+(?:the\s+)?(?:[a-z-]+\s+){0,2}(?:doors|docks|corners|windows|walls|racks|rooms|offices|sinks|entrances|exits|aisles|columns|tables|desks|machines|buildings|bays|gates|shelves|counters|sides|ends)\b/;
/** What comes before a number that isn't exact, or that counts or names something else: "about 10", "5 to 10", "dock 4". */
const LOOSE = /(?:about|around|roughly|approximately|least|most|up to|maybe|than|over|nearly|almost|max|min|maximum|minimum|\d\s*(?:to|or|x|by|×|-|–)|\d\s+(?:rows?|lines?|sets?|groups?)\s+of|door|dock|bay|aisle|room|zone|area|building|unit|suite|floor|level|gate|row|rack|number|no\.?|#)\s*$/;
const SENTENCES = /[;!?\n]+|\.(?!\d)/;

/** Spelled numbers as digits, without sizes, positions and the numbers devices already have on the plan. */
const tidy = (text: string) =>
  normalizeNumberWords(text.toLowerCase())
    .replace(/\d+(?:\.\d+)?\s*(?:ft|feet|foot|')?\s*(?:x|×|by|,)\s*\d+(?:\.\d+)?/g, "it")
    .replace(/\d+(?:\.\d+)?\s*-?\s*(?:ft|feet|foot|inch(?:es)?|yards?|meters?|degrees?|°|'|"|%|sq|square)(?![a-z])/g, "it")
    .replace(new RegExp(`\\b(?:${NAME})s\\s*#?\\d+(?:\\s*(?:,|&|and|or|to|through|-|–)\\s*#?\\d+(?!\\d|\\s+(?:${SORT}|${NAME})))*`, "g"), "it")
    .replace(new RegExp(`\\b(?:${NAME})\\s*(?:#|no\\.?|number)?\\s*\\d+`, "g"), "it");

/** How many devices the words ask for: one number, two when they can be read both ways, or null when it stays open. */
export function devicesAskedFor(text: string): number[] | null {
  const t = tidy(text);
  if (/\d+\s+(?:\w+\s+)?(?:existing|current|old)\b/.test(t)) return null;
  const counts: number[] = [];
  for (const sentence of t.split(SENTENCES)) {
    let last = "";
    let link = "";
    for (const bit of sentence.split(/\s*(,|:|–|—|\b(?:and|plus|then|with)\b)\s*/)) {
      if (/^(?:,|:|–|—|and|plus|then|with|)$/.test(bit)) {
        link += bit;
        continue;
      }
      const explains = /^[,:–—]$/.test(link);
      link = "";
      const found = [...bit.matchAll(MENTION)].filter((m) => !m[1] && !(m[2] && NEXT_TO.test(bit.slice(0, m.index))));
      for (const m of found) {
        if (!m[2] || LOOSE.test(bit.slice(0, m.index)) || EACH.test(bit) || SEVERAL.test(bit.slice(m.index))) return null;
        counts.push(Number(m[2]) || 1);
      }
      if (found.length) last = bit;
      if (found.length || !last) continue;
      const more = new RegExp(`^(?:.*\\s)?(\\d+|another)\\s+(?:more\\s+|others?\\s+)?(?:${PLACE})\\b`).exec(bit);
      if (more) {
        // "Two monitors inside the entrance, one on each side": that explains the two.
        if (EACH.test(bit) && explains && counts.at(-1)! > 1) continue;
        if (EACH.test(bit) || SEVERAL.test(bit)) return null;
        counts.push(Number(more[1]) || 1);
        continue;
      }
      // "Two inside and two there", or "a monitor at the sink and the fridge", which can be one or two.
      if (/\d(?!\s+(?:[a-z-]+\s+){0,2}[a-z]+s\b)/.test(bit)) return null;
      if (!/\bbetween\b/.test(last) && new RegExp(`^(?:the|left|right|north|south|east|west|front|back|rear|top|bottom|${PLACE})\\b`).test(bit)) return null;
      last = "";
    }
  }
  if (!counts.length) return null;
  const sum = counts.reduce((a, b) => a + b, 0);
  const most = Math.max(...counts);
  // "80 stations, 40 on route A and 40 on route B": the largest number may already be the total.
  return counts.length > 2 && most * 2 === sum ? [sum, most] : [sum];
}

/** The number that was asked for when these devices aren't that many. A device nobody counted makes it uncertain, and then it passes. */
export function wrongNumber(text: string, pins: Pick<MapPin, "type">[]): number | null {
  const asked = devicesAskedFor(text);
  if (!asked || asked.includes(pins.length)) return null;
  const names = [...tidy(text).matchAll(MENTION)].map((m) => m[3].replace(/s$/, ""));
  const counted = pins.every((p) => names.some((n) => p.type.toLowerCase().includes(n)));
  const n = Math.min(...asked);
  return counted || pins.length < n ? n : null;
}

const THINGS: [string, string[]][] = [
  ["doors", ["door"]],
  ["windows", ["window"]],
  ["racks|shelves", ["rack", "shelf"]],
  ["sinks", ["sink"]],
  ["desks", ["desk"]],
  ["beds", ["bed"]],
  ["tables", ["table", "round"]],
];
const THING_SORT = "loading|receiving|shipping|dock|overhead|garage|roll-up|sliding|double|single|entrance|entry|exit|fire|emergency|front|back|rear|side|exterior|interior|glass|pallet|storage|round|square|long|small|large|prep|hand|dining|work|office|patient|exam";

/** Doors, racks and the like that are missing from a new drawing. More of them can be right: an office has a door of its own. */
export function missingShapes(text: string, shapes: { kind: string }[]): { name: string; asked: number; got: number } | null {
  for (const bit of tidy(text).split(/[;!?\n,:]+|\.(?!\d)|\b(?:and|plus|then|with)\b/)) {
    for (const [names, kinds] of THINGS) {
      const m = new RegExp(`\\b(\\d+)\\s+(?:rows?\\s+of\\s+)?(?:(?:${THING_SORT})\\s+){0,3}(${names})\\b`).exec(bit);
      if (!m || LOOSE.test(bit.slice(0, m.index)) || EACH.test(bit)) continue;
      const got = shapes.filter((o) => kinds.includes(o.kind)).length;
      if (got < Number(m[1])) return { name: m[2], asked: Number(m[1]), got };
    }
  }
  return null;
}

/** Words that can mean that a point goes, however the rep puts it. */
const MAY_GO = /\b(?:remov|delet|eras|drop|tak|get|clear|without|only|just|keep|replac|instead|swap|exchang|merg|combin|join|reduc|cut|fewer|less|limit|trim|strip|clean|start|redo|redraw|new|no|not|none|scrap|skip|leav|exclud|eliminat|undo|revert|back to|consolidat|convert|into|half|halve|rather|too many)\w*/;
const SPARE = /\b(?:keep|leave)\b[^.;,]*\b(?:others?|rest|remaining|everything|all)\b[^.;,]*|\b(?:don't|do not|never|without)\s+(?:remov|delet|chang|mov|touch|los)[^.;,]*|\bnothing else\b[^.;,]*/g;
const TAKE_OFF = new RegExp(`\\b(?:remove|delete|erase|drop|take out|take away|take off|get rid of)\\s+(?:the\\s+)?(?:(?:${SORT})\\s+)*((?:${NAME})s?)\\s*(?:#|no\\.?|number)?\\s*(\\d+(?:\\s*(?:,\\s*and|,|&|and)\\s*#?\\d+)*)(?=\\s*(?:$|[.,;!]|(?:and|then|from|at|near|by|in|on|beside|behind|under|next|because|please|but|since|as)\\b))`, "g");

/** A point that stayed although the rep named it, or one that went although nothing in the request says so. */
export function wronglyKeptOrLost(text: string, before: Pick<MapPin, "type">[], kept: Set<number>): { stayed?: number; lost?: number } | null {
  const t = normalizeNumberWords(text.toLowerCase().replace(/’/g, "'")).replace(SPARE, " ");
  const named = new Set<number>();
  let unsure = false;
  const rest = t.replace(TAKE_OFF, (_, name: string, list: string) => {
    for (const n of list.match(/\d+/g)!.map(Number)) {
      const type = before[n - 1]?.type.toLowerCase();
      // "Monitor 2" is point 2 only when that is a monitor.
      if (type && (/^(?:device|point|marker|pin)/.test(name) || type.includes(name.replace(/s$/, "")))) named.add(n);
      else unsure = true;
    }
    return " ";
  });
  for (const n of named) if (kept.has(n)) return { stayed: n };
  if (unsure || MAY_GO.test(rest)) return null;
  const lost = before.findIndex((_, i) => !kept.has(i + 1) && !named.has(i + 1));
  return lost < 0 ? null : { lost: lost + 1 };
}

const ADDS = "add|place|put|install|include|insert|mark";
const CHANGES = `${ADDS}|move|shift|slide|relocate|remove|delete|erase|drop|take|turn|rotate|resize|widen|rename|label|make|split|open|close|draw|change|keep|leave|set|line`;

/** The part of a change that adds devices. "Move point 3 and add two monitors" adds two. Empty when that can't be told apart. */
export function additions(text: string): string {
  if (/\b(?:replac|swap|duplicat|cop(?:y|ies)|doubl|tripl|mirror|exchang|instead|convert|into)\w*/i.test(text)) return "";
  return text
    .split(new RegExp(`[.;!?\\n]+|(?:,|\\band\\b|\\bthen\\b|\\balso\\b)\\s*(?:(?:and|then|also)\\s+)?(?=(?:${CHANGES})\\b)`, "i"))
    .map((s) => s.trim().replace(/^(?:please|also|then|now|and)\s+/i, ""))
    .filter((s) => new RegExp(`^(?:${ADDS})\\b`, "i").test(s))
    .join(". ");
}

/** Whether the rep dictates these words for the place of a device: "Label point 2 Left of the entrance". */
export const dictated = (text: string, place: string): boolean => !!place && /\b(?:re)?(?:name|label|call|describe|title|word|text|say)(?:s|ed)?\b/i.test(text) && text.toLowerCase().includes(place.toLowerCase());
