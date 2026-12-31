import { normalizeNumberWords } from "../commands/parse";
import type { MapPin } from "./types";

/**
 * Numbers the rep gave, compared only when their words can be read in exactly one way. "Two monitors at
 * the entrance" is a count. "One on each side of every door", "a monitor in the kitchen, bar and office"
 * and "a few" leave it open, and then nothing is compared. The rep sees every drawing before it is used,
 * so a wrong number that slips through is seen. A good answer that is refused is lost, however often they retry.
 */
const NAME = "monitor|sensor|detector|station|trap|light|drain|board|device|point|marker|pin";
const SORT = "more|new|additional|extra|further|exterior|interior|outside|inside|outdoor|indoor|rodent|rat|mouse|insect|fly|bug|roach|cockroach|pest|bait|snap|glue|sticky|floor|trench|uv|multi-catch|pheromone|custom|tamper-resistant|wall|wall-mounted|inspection|exclusion|monitoring";
/** A device in the text: a word that makes it one the plan already has, a number, what sort it is, its name. */
const MENTION = new RegExp(`(?:\\b(the|these|those|both|existing|current|other|which|its|my)\\s+)?(?:\\b(\\d+|an?|another)\\s+)?((?:(?:${SORT}|${NAME})\\s+)*)\\b((?:${NAME})s?)\\b`, "g");
/** What can only be a device. A drain or a lamp can belong to the building, and a "station" can be a place to work. */
const CLEAR = /monitor|trap|insect|fly|bug|uv|bait|rodent|glue|snap|sticky/;
const VAGUE = /drain|light/;
const BESIDE = "at|by|beside|near|next to|behind|under|around|between|above|below|over|against|along|across|on|in|inside|outside|upstairs|downstairs|to|for|just";
const PLACE = `${BESIDE}|left|right|north|south|east|west|front|back`;
const NEXT_TO = /\b(?:at|by|beside|near|next to|behind|under|around|between|above|below|from|to|over|against|facing|opposite|along|on|in|inside|than)\s*$/;
const EACH = /\b(?:each|every|per|either|both|apiece|all)\b/;
/** "At the doors" and "in the 3 offices" can mean one at each of them. */
const SEVERAL = /\b(?:at|by|beside|near|next to|behind|under|in|inside|on|outside)\s+(?:[a-z0-9'-]+\s+){0,4}?[a-z-]{2,}[a-hj-rtv-z]s\b/;
/** Something is repeated, stands there already, belongs to a number given before, or isn't said in English. */
const OPEN = /\b(?:dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|same|repeat\w*|mirror\w*|likewise|ditto|also|too|as well|again|cop(?:y|ies)|duplicat\w*|already|current\w*|existing|old|now|today|total|includ\w*|of (?:which|them|those|these))\b/;
/** What comes before a number that isn't exact, or that counts or names something else: "about 10", "5 to 10", "dock 4". */
const LOOSE = /(?:about|around|roughly|approximately|least|most|up to|maybe|than|over|nearly|almost|(?:max|min|maximum|minimum)(?:\s+of)?|\d\s*(?:to|or|x|by|×|-|–)|\d\s+(?:rows?|lines?|sets?|groups?)\s+of|door|dock|bay|aisle|room|zone|area|building|unit|suite|floor|level|gate|row|rack|number|no\.?|#)\s*$/;
const SENTENCES = /[;!?\n]+|\.(?!\d)/;
/** What holds the parts of a sentence together. Every second part of a split is one of these. */
const LINKS = /\s*(,|:|–|—|\s-\s|[()&+/]|\b(?:and|plus|then|with)\b)\s*/;
/** A number without a name of its own: "two at the window", "another by the fridge". */
const PART = new RegExp(`^(?:.*\\s)?(\\d+|another)\\s+(more\\s+|others?\\s+)?(?:${PLACE})\\b`);
/** What explains the two of "two monitors at the entrance, one on each side" instead of adding to it. */
const BOTH_SIDES = /^1 (?:on|at) (?:each|either) side(?: of (?:it|the [a-z -]*[a-rt-z]))?$/;

const ADDS = "add|place|put|install|include|insert|mark";
const CHANGES = `${ADDS}|move|shift|slide|relocate|remove|delete|erase|drop|take|turn|rotate|resize|widen|rename|label|make|split|open|close|draw|change|keep|leave|set|line`;
/** What says nothing about how many there are: how they stand, why, something else to do, or another thing. */
const ASIDE = new RegExp(`^(?:(?:size|please|not|no|so|as|but|because|since|which|that|where|if|they|we|i|evenly|equally|spaced|starting|beginning|close|facing|labeled|named|called|numbered|${CHANGES})\\b|it\\s|an?\\s.*\\b(?:${PLACE})\\b|\\d+\\s+(?:[a-z-]+\\s+){0,2}[a-z]+s\\b)`);

/** Spelled numbers as digits, without sizes, positions and the numbers devices already have on the plan. */
const tidy = (text: string) =>
  normalizeNumberWords(text.toLowerCase().replace(/’/g, "'"))
    .replace(/\b(?:access|entry) points?\b|\bpoints? of [a-z]+/g, "places")
    .replace(/\d+(?:\.\d+)?\s*(?:ft|feet|foot|')?\s*(?:x|×|by)\s*\d+(?:\.\d+)?/g, "size")
    .replace(/\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?/g, "it")
    .replace(/\d+(?:\.\d+)?\s*-?\s*(?:ft|feet|foot|inch(?:es)?|yards?|meters?|degrees?|°|'|"|%|sq|square)(?![a-z])/g, "size")
    .replace(new RegExp(`\\b(?:${NAME})s\\s*#?\\d+(?:\\s*(?:,|&|and|or|to|through|-|–)\\s*#?\\d+(?!\\d|\\s+(?:${SORT}|${NAME})))*`, "g"), "it")
    .replace(new RegExp(`\\b(?:${NAME})\\s*(?:#|no\\.?|number)?\\s*\\d+`, "g"), "it");

/** "Put station 5 by the gate" places a device without counting it. */
const NUMBERED = new RegExp(`\\b(?:${ADDS})\\s+(?:(?:${SORT})\\s+)*(?:${NAME})s?\\s*#?\\d`, "i");

/** How many devices the words ask for, or null when that can be read in more than one way. */
export function devicesAskedFor(text: string): number | null {
  const t = tidy(text);
  if (OPEN.test(t) || NUMBERED.test(text)) return null;
  const counts: { n: number; clear: boolean }[] = [];
  let more = 0;
  for (const sentence of t.split(SENTENCES)) {
    const bits = sentence.split(LINKS);
    let named = false;
    let link = ".";
    for (let i = 0; i < bits.length; link += bits[i + 1] ?? "", i += 2) {
      const bit = bits[i].trim();
      if (!bit) continue;
      const plus = /and|plus|[&+]/.test(link);
      link = "";
      const found = [...bit.matchAll(MENTION)].filter((m) => !m[1] && !(m[2] && NEXT_TO.test(bit.slice(0, m.index))));
      for (const m of found) {
        const said = m[3] + m[4];
        const clear = CLEAR.test(said);
        if (!m[2] || m[2] === "0" || (!clear && VAGUE.test(said)) || LOOSE.test(bit.slice(0, m.index)) || EACH.test(bit) || SEVERAL.test(bit.slice(m.index))) return null;
        counts.push({ n: Number(m[2]) || 1, clear });
      }
      if (found.length) named = true;
      if (found.length || !counts.length) continue;
      if (!plus && named && counts[counts.length - 1].n === 2 && BOTH_SIDES.test(bit)) continue;
      const part = PART.exec(bit);
      if (part) {
        // "Two in the kitchen, one by the door" can be two or three. "And one by the door" is three.
        if (!(plus || part[2] || part[1] === "another") || EACH.test(bit) || SEVERAL.test(bit)) return null;
        more += Number(part[1]) || 1;
      } else if (named ? !ASIDE.test(bit) : /\d/.test(bit) || new RegExp(`^(?:${BESIDE})\\b`).test(bit)) {
        // One more place for the same count: "a monitor in the kitchen, bar and office".
        return null;
      }
    }
  }
  const sum = counts.reduce((a, c) => a + c.n, 0);
  // "10 devices: 6 monitors and 4 bait stations": one number may already be the total.
  if (!counts.length || (counts.length > 1 && !counts.every((c) => c.clear)) || (counts.length > 2 && counts.some((c) => c.n * 2 === sum))) return null;
  return sum + more;
}

/** The number that was asked for, when these devices aren't that many. A device nobody counted makes it uncertain, and then it passes. */
export function wrongNumber(text: string, pins: Pick<MapPin, "type">[]): number | null {
  const asked = devicesAskedFor(text);
  if (asked == null || asked === pins.length) return null;
  const names = [...tidy(text).matchAll(MENTION)].map((m) => m[4].replace(/s$/, ""));
  return pins.length < asked || pins.every((p) => names.some((n) => p.type.toLowerCase().includes(n))) ? asked : null;
}

const THINGS: [string, string[]][] = [
  ["doors", ["door"]],
  ["windows", ["window"]],
  ["racks", ["rack", "shelf"]],
  ["sinks", ["sink"]],
  ["desks", ["desk"]],
  ["beds", ["bed"]],
  ["tables", ["table", "round"]],
];
const THING_SORT = "loading|receiving|shipping|dock|overhead|garage|roll-up|double|single|entrance|entry|exit|fire|emergency|front|back|rear|side|exterior|interior|pallet|storage|round|square|long|small|large|prep|hand|dining|work|office|patient|exam";
/** "A cooler with 5 doors" is one shape. */
const HOLDS = /\b(?:cooler|fridge|refrigerator|freezer|cabinet|locker|case|reach-in|truck|trailer|oven|unit|cupboard|display|counter|vanity|station)s?\b/;

/** Doors, racks and the like that are missing from a new drawing. More of them can be right: an office has a door of its own. */
export function missingShapes(text: string, shapes: { kind: string }[]): { name: string; asked: number; got: number } | null {
  const t = tidy(text);
  if (OPEN.test(t)) return null;
  for (const bit of t.split(/[;!?\n,:()]+|\.(?!\d)|\b(?:and|plus|then)\b/)) {
    for (const [names, kinds] of THINGS) {
      const m = new RegExp(`\\b(\\d+)\\s+(?:rows?\\s+of\\s+)?(?:(?:${THING_SORT})\\s+){0,3}(${names})\\b`).exec(bit);
      const before = m ? bit.slice(0, m.index) : "";
      if (!m || LOOSE.test(before) || HOLDS.test(before) || EACH.test(bit)) continue;
      const got = shapes.filter((o) => kinds.includes(o.kind)).length;
      if (got < Number(m[1])) return { name: m[2], asked: Number(m[1]), got };
    }
  }
  return null;
}

/** Words that can mean that a point goes, however the rep puts it. */
const MAY_GO = /n't\b|\b(?:remov|delet|eras|drop|tak|get|clear|without|only|just|keep|replac|instead|swap|exchang|merg|combin|join|reduc|cut|fewer|less|limit|trim|strip|clean|start|redo|redraw|new|no|not|none|scrap|skip|leav|exclud|eliminat|undo|revert|back to|consolidat|convert|into|half|halve|rather|too many)\w*/;
const SPARE = /\b(?:keep|leave)\b[^.;,]*\b(?:others?|rest|remaining|everything|all)\b[^.;,]*|\b(?:don't|do not|never|without)\s+(?:remov|delet|chang|mov|touch|los)[^.;,]*|\bnothing else\b[^.;,]*/g;
const TAKE_OFF = new RegExp(`\\b(?:remove|delete|erase|drop|take out|take away|take off|get rid of)\\s+(?:the\\s+)?(?:(?:${SORT})\\s+)*((?:${NAME})s?)\\s*(?:#|no\\.?|number)?\\s*(\\d+(?:\\s*(?:,\\s*and|,|&|and)\\s*#?\\d+)*)(?=\\s*(?:$|[.,;!]|(?:and|then|from(?!\\s+(?:the\\s+)?(?:groups?|routes?)\\b)|at|near|by|in|on|beside|behind|under|next|because|please|but|since|as)\\b))`, "g");
/** Requests in which no point can go: every sentence starts with one of these. */
const HARMLESS = new RegExp(`^\\s*(?:(?:please|then|also|now|and|can you|could you)\\s+)*(?:${ADDS}|move|shift|slide|relocate|turn|rotate|rename|label|draw|$)`);

/**
 * A point that stands where it stood although the rep named it to go, or one that went although the request can't mean that.
 * `still` are the points that didn't move: "remove monitor 2 and put it by the door" is no removal.
 */
export function wronglyKeptOrLost(text: string, before: Pick<MapPin, "type">[], kept: Set<number>, still = kept): { stayed?: number; lost?: number } | null {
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
  if (unsure) return null;
  for (const n of named) if (still.has(n)) return { stayed: n };
  if (MAY_GO.test(rest) || !rest.split(SENTENCES).every((s) => HARMLESS.test(s.replace(/^[\s,]+/, "")))) return null;
  const lost = before.findIndex((_, i) => !kept.has(i + 1) && !named.has(i + 1));
  return lost < 0 ? null : { lost: lost + 1 };
}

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
