/** Small text helpers shared by the writers, the checks and both engines. */

const wordsOf = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 || /^\d+$/.test(w)));

/** 0 = nothing in common, 1 = the same words. */
export function similarity(a: string, b: string): number {
  const x = wordsOf(a);
  const y = wordsOf(b);
  if (!x.size || !y.size) return 0;
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / new Set([...x, ...y]).size;
}

const SMALL = new Set("the and for with that this from after each every will our your are was were has have been any all into over per its their they them then than not you a an of at on in to is be by or it as no so we us".split(" "));
const meaning = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w && !SMALL.has(w)).map((w) => (w.length > 4 ? w.replace(/(?:es|s|ed|ing)$/, "") : w)));

/** How much of a sentence the other lines already say between them: 0 = nothing, 1 = all of it. */
export function saidIn(sentence: string, lines: string[]): number {
  const own = meaning(sentence);
  if (!own.size) return 0;
  const there = new Set(lines.flatMap((l) => [...meaning(l)]));
  return [...own].filter((w) => there.has(w)).length / own.size;
}

/** Drop items that say nearly the same thing as an earlier one (several services share wording). */
export function distinct(items: string[], share = 0.6): string[] {
  const kept: string[] = [];
  for (const t of items) if (t.trim() && !kept.some((k) => similarity(k, t) >= share)) kept.push(t);
  return kept;
}

export const capital = (s: string) => s.replace(/^\s*[a-z]/, (c) => c.toUpperCase());
export const lower = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
/** "a, b and c" */
export const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** A note as a sentence: capital first letter, a period at the end. */
export const asSentence = (s: string) => {
  const t = capital(s.trim().replace(/[\s,;:]+$/, ""));
  return !t || /[.!?]$/.test(t) ? t : `${t}.`;
};
