import type { QCCheck } from "../qc";
import { deviceNoun, deviceTag, fits, isKnown, MONITORS, TRAPS } from "../quote/devices";
import type { Proposal } from "../types";
import { mapsOf, printedMaps, publicMap } from "./read";
import type { PlacementMap } from "./types";

/**
 * Checks of the placement maps, next to the ones of the document. Nothing here changes a map or the quote.
 * Only private words in the customer's copy stop it from going out; everything else is advice.
 */

const quoted = (m: PlacementMap) => `“${m.area || m.title}”`;
const listOf = (a: (string | number)[]) => (a.length < 3 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

// ───────────────────────── Devices drawn and devices quoted ─────────────────────────

/** The kind of device a point stands for, as the quote calls it. A station is an outside one unless its name says something else. */
function kindOf(type: string): string {
  const name = type.replace(/^\s*insect lights?\s*$/i, "insect light trap");
  return deviceTag({ name, catalogItemId: null, location: /station|bait box/i.test(name) && !/\b(?:inside|interior|indoor)\b/i.test(name) ? "exterior" : "interior" });
}

/** How often each entry is there. */
export function tally(keys: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const k of keys) out.set(k, (out.get(k) ?? 0) + 1);
  return out;
}

/** How many devices of this kind the maps show, and how many of them are in a group. */
export function drawnOf(maps: PlacementMap[], tag: string): { points: number; grouped: number } {
  const own = maps.flatMap((m) => m.pins).filter((x) => kindOf(x.type) === tag);
  return { points: own.length, grouped: own.filter((x) => x.group).length };
}

/** Counts are compared only where one kind on the maps clearly is one kind in the quote. */
function counted(p: Proposal, maps: PlacementMap[]): QCCheck | null {
  const drawn = new Map<string, number>();
  for (const [type, n] of tally(maps.flatMap((m) => m.pins.map((x) => x.type)))) drawn.set(kindOf(type), (drawn.get(kindOf(type)) ?? 0) + n);
  drawn.delete("device");
  // For each kind: the numbers that are right. One service may be on the maps, or all of them, with or without the spare ones.
  const sold = new Map<string, { total: number; right: Set<number> }>();
  const each = p.programs.map((pr) => {
    const own = new Map<string, [number, number]>();
    for (const e of pr.equipment) if (e.quantity > 0) own.set(deviceTag(e), [(own.get(deviceTag(e))?.[0] ?? 0) + e.quantity, (own.get(deviceTag(e))?.[1] ?? 0) + (e.reserveQuantity || 0)]);
    return own;
  });
  for (const tag of new Set(each.flatMap((x) => [...x.keys()]))) {
    const all = each.flatMap((x) => (x.has(tag) ? [x.get(tag)!] : []));
    const total = all.reduce((n, [q]) => n + q, 0);
    sold.set(tag, { total, right: new Set([...all, [total, all.reduce((n, [, r]) => n + r, 0)]].flatMap(([q, r]) => [q, q + r])) });
  }
  const pairs: [string, string][] = [...drawn.keys()].filter((k) => sold.has(k)).map((k) => [k, k]);
  const rest = [[...drawn.keys()], [...sold.keys()]].map((keys) => keys.filter((k) => !pairs.some(([x]) => x === k)));
  // "Monitor" is the insect monitor of the quote when nothing else on either side could be meant.
  const same = (a: string, b: string) => fits(a, b) || fits(b, a);
  for (const k of rest[0]) {
    const [one, more] = rest[1].filter((t) => same(k, t));
    if (one && !more && rest[0].filter((d) => same(d, one)).length === 1) pairs.push([k, one]);
  }
  // A well-known device on the map, and nothing in the quote it could be.
  const family = (t: string) => [TRAPS, MONITORS].find((f) => f.includes(t)) ?? [t];
  const none = sold.size && [...sold.keys()].every(isKnown) ? [...drawn.keys()].filter((k) => isKnown(k) && !pairs.some(([x]) => x === k) && ![...sold.keys()].some((t) => same(k, t) || family(k).includes(t))) : [];
  if (!pairs.length && !none.length) return null;
  const off = pairs.filter(([k, t]) => !sold.get(t)!.right.has(drawn.get(k)!));
  const say = (n: number, t: string) => `${n.toLocaleString("en-US")} ${deviceNoun(t, n)}`;
  const [name, shows] = maps.length > 1 ? ["maps", "show"] : ["map", "shows"];
  return {
    id: "map_count",
    group: "operational",
    label: `Devices on the ${name} and in the quote`,
    status: off.length || none.length ? "warn" : "pass",
    detail: off.length || none.length ? `${[...off.map(([k, t]) => `The ${name} ${shows} ${say(drawn.get(k)!, t)} and the quote has ${sold.get(t)!.total.toLocaleString("en-US")}.`), ...none.map((k) => `The ${name} ${shows} ${say(drawn.get(k)!, k)} and the quote has none.`)].join(" ")} Check which is right.` : `The same number on both: ${listOf(pairs.map(([k, t]) => say(drawn.get(k)!, t)))}.`,
  };
}

// ───────────────────────── The finished pages ─────────────────────────

/** Written with the standard letters of a PDF. Other scripts are drawn as pictures, so their words can't be read back. */
const readable = (s: string) => /^[\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018-\u201e\u2020-\u2022\u2026\u20ac\u2122]*$/.test(s);
const two = (n: number) => String(n).padStart(2, "0");

function complete(maps: PlacementMap[], pages: string[]): QCCheck[] {
  const wrong: string[] = [];
  const missing: string[] = [];
  maps.forEach((m, i) => {
    const mine = pages.filter((t) => t.includes(`MAP ${two(i + 1)} / `));
    const fronts = mine.filter((t) => t.includes(`MAP ${two(i + 1)} / OVERVIEW`));
    const first = m.area.trim().split(/\s+/)[0];
    if (!fronts.length || (readable(first) && !fronts[0].includes(first))) wrong.push(`${quoted(m)} isn’t in the finished PDF. Open the map and save it again.`);
    else if (fronts.length > 1) wrong.push(`${quoted(m)} is in the finished PDF ${fronts.length} times. Open the map and save it again.`);
    // Every number is followed by the kind of device it stands for.
    const listed = new Map<string, string[]>();
    for (const t of mine.filter((x) => /\/ (?:VIEWS|PLACEMENT INDEX)\b/.test(x))) {
      const w = t.split(/\s+/);
      w.forEach((n, k) => /^\d{2,3}$/.test(n) && listed.set(n, [...(listed.get(n) ?? []), w[k + 1] ?? ""]));
    }
    const lost = m.pins.flatMap((x, k) => {
      const kind = x.type.trim().split(/\s+/)[0];
      const after = listed.get(two(k + 1));
      return after && (!readable(kind) || after.some((w) => w && kind.startsWith(w))) ? [] : [k + 1];
    });
    if (lost.length) missing.push(`${lost.length === 1 ? "Point" : "Points"} ${listOf(lost.slice(0, 6))}${lost.length > 6 ? ` and ${lost.length - 6} more` : ""} of ${quoted(m)} ${lost.length === 1 ? "isn’t" : "aren’t"} in its list. Check ${lost.length === 1 ? "its text" : "their texts"} on the map.`);
  });
  const fronts = pages.filter((t) => /MAP \d+ \/ OVERVIEW/.test(t)).length;
  if (!wrong.length && fronts > maps.length) wrong.push("The finished PDF has more maps than this proposal. Make it again.");
  const points = maps.reduce((n, m) => n + m.pins.length, 0);
  return [
    { id: "map_pages", group: "document", label: "Placement maps in the PDF", status: wrong.length ? "warn" : "pass", detail: wrong.join(" ") || (maps.length === 1 ? "The map is in it, once." : `All ${maps.length} maps are in it, each one once.`) },
    ...(points ? [{ id: "map_points", group: "document" as const, label: "Every point on the map is listed", status: missing.length ? ("warn" as const) : ("pass" as const), detail: missing.join(" ") || `${points.toLocaleString("en-US")} numbered ${points === 1 ? "point" : "points"}, each with its kind and its place.` }] : []),
  ];
}

// ───────────────────────── What the customer must not read ─────────────────────────

const PRICE = /[$€£]\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:dollars|bucks|usd)\b/i;
/** Labor, rates and margins. Not "two per door" or "along the south margin": on a map those are places. */
const OWN_COSTS = /technician[-\s]minutes?|\blabor (?:rate|cost|time)\b|\bhourly (?:rate|yield)\b|\b(?:profit|gross|net|target|our) margins?\b|\bmargin of \d|\bcommission\b|\d+\s*min(?:ute)?s?\s*(?:per|\/|for each|each)\s*(?:tin cat|station|device|trap|monitor|point)s?\b/i;

/** The words that are on the map pages of any proposal (maps/src/pdf.js). A short note may happen to say the same. */
export const PRINTED = "Orkin Commercial. Placement plan. Service area. Perspective. Overhead plan. Reverse view. Overview. Views. Placements. Placement index. Placement notes. Placement details. Overhead details, 1 of 2. Detail, points. Point. From 0 to 100 ft. Map. Appendix. See appendix. ID. Type. Location. Other types. Layout only. Site plan. Service point. Location marked on plan. No service points have been placed on this map. This drawing illustrates the layout. No locations have been marked. Match each numbered point to its location in the placement index. Match each marker to the same number in the following index. See the placement notes that follow for the full scope. Highlighted area on the full plan. Numbers match the placement index. Numbers match the index. Small dots belong to another detail. Conceptual layout. Sizes and final device positions are confirmed on site. Conceptual layout, to be confirmed on site, not to scale. Reviewed, not to scale. Fictional example.";
/** What only the technician's copy says. */
const TECHNICIAN = ["internal only", "field index", "field instructions", "group a", "group b"];

const wordsOf = (s: string) => s.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Whether a text has these words in a row, up to four at a time. */
function reader(text: string) {
  const w = wordsOf(text);
  const runs: Set<string>[] = [];
  return (words: string[]) => (runs[words.length] ??= new Set(w.map((_, i) => w.slice(i, i + words.length).join(" ")))).has(words.join(" "));
}
const publicText = (m: PlacementMap): string => {
  const { title, area, scope, objects, pins } = publicMap(m);
  return [title, area, scope, ...objects.map((o) => o.label), ...pins.flatMap((x) => [x.type, x.where])].filter(Boolean).join("\n");
};

function kept(p: Proposal, maps: PlacementMap[], pages: string[] | undefined): QCCheck {
  const found: string[] = [];
  for (const m of maps) {
    const bad = PRICE.exec(publicText(m)) ?? OWN_COSTS.exec(publicText(m));
    if (bad) found.push(`The map ${quoted(m)} says “${bad[0].trim()}”. Prices and your own costs don’t belong on a map. Take it out there.`);
  }
  if (pages) {
    const text = reader(pages.join("\n"));
    const open = reader([PRINTED, ...maps.map((m) => `${publicText(m)}\n${m.pins.length} points`)].join("\n"));
    const shows = (secret: string) => {
      const w = wordsOf(secret);
      const n = Math.min(4, w.length);
      return n > 0 && w.slice(0, w.length - n + 1).some((_, i) => text(w.slice(i, i + n)) && !open(w.slice(i, i + n)));
    };
    for (const m of mapsOf(p)) {
      const secret = [...m.pins.map((x) => x.note), ...m.assumptions].find(shows);
      if (secret) found.push(`A private note from the map ${quoted(m)} is in the customer’s pages: “${secret.trim().slice(0, 60)}”. Leave this map out of the PDF, or take the words off the map.`);
    }
    if (!found.length && TECHNICIAN.some(shows)) found.push("The customer’s pages have groups or instructions for the technician in them. Leave the map out of the PDF and make it again.");
  }
  return { id: "map_private", group: "document", label: "Notes on the map stay out of the customer’s copy", status: found.length ? "fail" : "pass", detail: found.join(" ") || (pages ? "No note, group, assumption or price is in the finished map pages." : "The texts the customer reads have no price and none of your own costs in them.") };
}

/** All checks of the maps the customer gets. None for a proposal without one. `pages` is the text of the finished map pages. */
export function mapChecks(p: Proposal, pages?: string[]): QCCheck[] {
  const maps = printedMaps(p);
  if (!maps.length) return [];
  const count = counted(p, maps);
  const examples = maps.filter((m) => m.demo).map(quoted);
  return [
    ...(count ? [count] : []),
    ...(examples.length ? [{ id: "map_example", group: "document" as const, label: "Example drawings", status: "warn" as const, detail: `${listOf(examples)} ${examples.length === 1 ? "is a made-up example, and its pages say so" : "are made-up examples, and their pages say so"}. Draw the customer’s own site before this goes out.` }] : []),
    ...(pages ? complete(maps, pages) : []),
    kept(p, maps, pages),
  ];
}
