import type { Proposal } from "../types";
import { normalizeNumberWords } from "../commands/parse";
import { termsOf } from "./ledger";

/** A numbered place the rep corrected: "Move the issue to Bay 2". Without `to`, the old one is simply no longer true. */
export interface Move {
  from: string;
  to: string;
}

interface Place {
  noun: string;
  n: string;
  /** Where the number stands. */
  at: number;
  end: number;
  said: string;
  /** One of several behind the same word: "doors 3 and 4". */
  listed: boolean;
}

const PLACES = /^(?:bay|door|dock|room|building|bldg|suite|unit|floor|line|aisle|zone|area|gate|warehouse|level|wing|cooler|freezer|row|section|block|lot|hall|kitchen|office|restroom|lab|silo|tank|pad|array|inverter|site|store|apartment|apt|tower|plant|column|rack|hangar|garage|entrance|exit|corridor|platform|pier|field|pod|stall|booth|shed|barn|station|trap|drain|manhole|route|number|no)$/;
const GROUP = /\b([A-Za-z]+)\.?\s+(?:no\.?\s*|number\s+|#\s*)?(\d{1,4}[a-z]?)\b((?:\s*(?:,|and|&|or|to|through|-)\s*(?:\d{1,4}[a-z]?)\b)*)/gi;
const one = (w: string) => w.toLowerCase().replace(/s$/, "");

/** Every numbered place in a text: "Bay 3", "dock doors 5 and 6". Counts such as "120 stations" are not places. */
export function placesIn(text: string): Place[] {
  const out: Place[] = [];
  for (const m of text.matchAll(GROUP)) {
    const noun = one(m[1]);
    // A capital in the middle of a sentence is a name: "Barn 7", "Hall C". Verbs in front of a count are not.
    if (!PLACES.test(noun) && !(/^[A-Z]/.test(m[1]) && m.index > 0 && !/[.!?:]\s*$/.test(text.slice(0, m.index)) && !/\d/.test(m[1]) && !/^(?:January|February|March|April|May|June|July|August|September|October|November|December|About|Around|Only|Within)$/i.test(m[1]))) continue;
    const start = m.index + m[0].length - m[3].length - m[2].length;
    out.push({ noun, n: m[2].toLowerCase(), at: start, end: start + m[2].length, said: `${m[1]} ${m[2]}`, listed: !!m[3] });
    for (const x of m[3].matchAll(/\d{1,4}[a-z]?/gi)) {
      const at = start + m[2].length + x.index;
      out.push({ noun, n: x[0].toLowerCase(), at, end: at + x[0].length, said: `${one(m[1]).replace(/^./, (c) => (/^[A-Z]/.test(m[1]) ? c.toUpperCase() : c))} ${x[0]}`, listed: true });
    }
  }
  return out;
}
const same = (a: Pick<Place, "noun" | "n">, b: Pick<Place, "noun" | "n">) => a.noun === b.noun && a.n === b.n;
const placeOf = (said: string) => placesIn(`at ${said}`)[0] as Place | undefined;

/** Does this text name the place? */
export function names(text: string, place: string): boolean {
  const p = placeOf(place);
  return !!p && placesIn(normalizeNumberWords(text)).some((x) => same(x, p));
}

/** The numbered places that differ between two versions of the same finding. */
export function placesMoved(before: string, after: string): Move[] {
  const a = placesIn(normalizeNumberWords(before)), b = placesIn(normalizeNumberWords(after));
  const gone = a.filter((x) => !b.some((y) => same(x, y)));
  const fresh = b.filter((x) => !a.some((y) => same(x, y)));
  return gone.map((x) => {
    const to = fresh.filter((y) => y.noun === x.noun);
    return { from: x.said, to: to.length === 1 && gone.filter((y) => y.noun === x.noun).length === 1 ? to[0].said : "" };
  });
}

/** Corrections that hold for the whole document. A place that something else on the quote still names is left alone. */
export function movesOf(p: Proposal): Move[] {
  const terms = termsOf(p);
  return terms.flatMap((t) => t.moved ?? []).filter((m) => !terms.some((t) => t.text && names(t.text, m.from)));
}

/** Writes the corrected places into every sentence of something that holds text. */
export function withPlaces<T>(x: T, moves: Move[]): T {
  const known = moves.flatMap((m) => {
    const from = placeOf(m.from), to = m.to ? placeOf(m.to) : undefined;
    return from && to ? [{ from, to }] : [];
  });
  if (!known.length) return x;
  const text = (s: string) =>
    placesIn(s)
      .reverse()
      .reduce((t, p) => {
        const to = known.find((k) => same(k.from, p))?.to;
        return to ? `${t.slice(0, p.at)}${to.n}${t.slice(p.end)}` : t;
      }, s);
  const walk = (v: unknown): unknown => (typeof v === "string" ? text(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, walk(y)])) : v);
  return walk(x) as T;
}
