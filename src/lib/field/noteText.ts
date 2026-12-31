import type { Address } from "../types";
import type { FieldNote } from "./host";

/** How field notes read inside a proposal, and how two addresses are compared. Text only: nothing here stores or sends. */

const HEAD = "Field notes, ";
const when = (at: Date) => at.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ");
/** Plain text: no control characters, and nothing that turns the writing direction around. */
const tidy = (v: string) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").trim();
const siteLine = (x: FieldNote) => [x.site, x.address].map((s) => tidy(s).replace(/\s+/g, " ")).filter(Boolean).join(", ");

/** The notes under a heading of their own, so the rep sees later when they were taken and where. */
export const noteBlock = (x: FieldNote, at: Date) => [HEAD + when(at), siteLine(x), tidy(x.notes)].filter(Boolean).join("\n");
/** Whether these very notes of this site stand in the text already. */
export const holds = (text: string, x: FieldNote) => text.includes([siteLine(x), tidy(x.notes)].filter(Boolean).join("\n"));
export const appended = (text: string, block: string) => [text.trimEnd(), block].filter(Boolean).join("\n\n");

/**
 * Field notes that were added to the stored text while another copy of it was open. They stand at the end under
 * their heading. The copy takes them over, so its next save doesn't drop them.
 */
export function withNotesOf(mine: string, stored: string): string {
  const at = stored.lastIndexOf(HEAD);
  if (at < 0 || (at > 0 && stored[at - 1] !== "\n")) return mine;
  const block = stored.slice(at);
  const known = block.split("\n", 2).join("\n");
  return mine.includes(known) ? mine : appended(mine, block);
}

// ───────────────────────── Addresses ─────────────────────────

/** "120 Birch St, Detroit, MI 48201" in its parts. What can't be told apart stays together in the first line. */
export function addressOf(text: string): Address {
  const parts = tidy(text).replace(/\s+/g, " ").replace(/,?\s*(?:USA|United States(?: of America)?)$/i, "").split(",").map((s) => s.trim()).filter(Boolean);
  // The ZIP may stand behind a comma of its own.
  if (parts.length > 3 && /^\d{5}(?:-\d{4})?$/.test(parts.at(-1)!)) parts.push(parts.splice(-2).join(" "));
  const end = /^(?:(.+?)\s+)?([A-Za-z]{2}|Michigan)\.?(?:\s+(\d{5})(?:-\d{4})?)?$/.exec(parts.at(-1) ?? "");
  const state = end && (/^michigan$/i.test(end[2]) ? "MI" : end[2].toUpperCase());
  if (end && state && !end[1] && parts.length > 2) return { line1: parts.slice(0, -2).join(", "), city: parts.at(-2)!, state, zip: end[3] ?? "" };
  if (end && state && end[1] && parts.length > 1) return { line1: parts.slice(0, -1).join(", "), city: end[1], state, zip: end[3] ?? "" };
  return { line1: parts.join(", "), city: "", state: "", zip: "" };
}

const SHORT: Record<string, string> = { north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw", mount: "mt", saint: "st", fort: "ft" };
const KIND = /^(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ct|court|way|pkwy|parkway|hwy|highway|pl|place|cir|circle|ter|terrace|trl|trail|pike|sq|square)$/;
const SIDE = /^(?:[nsew]|[ns][ew])$/;
/** House number and street without what people write in different ways: "N. Birch Street, Suite 4" and "North Birch St". */
function street(line: string): { number: string; name: string; side: string } {
  const words = line.toLowerCase().replace(/(?:,|\b(?:suite|ste|unit|floor|fl|bldg|building|dock)\b|#).*$/, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).map((w) => SHORT[w] ?? w);
  const number = /^\d/.test(words[0] ?? "") ? words.shift()! : "";
  const side = words.length > 1 && SIDE.test(words[0]) ? words.shift()! : words.length > 1 && SIDE.test(words.at(-1)!) ? words.pop()! : "";
  while (words.length > 1 && KIND.test(words.at(-1)!)) words.pop();
  return { number, name: words.join(" "), side };
}

/** How the address of a site and that of a proposal compare. "none" when the proposal has no street yet. */
export function compareAddress(site: string, a: Address): "same" | "other" | "none" {
  if (!a.line1.trim()) return "none";
  const b = addressOf(site);
  const [x, y] = [street(a.line1), street(b.line1)];
  const city = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const near = (a.zip && b.zip ? a.zip.slice(0, 5) === b.zip.slice(0, 5) : false) || !a.city || !b.city || city(a.city) === city(b.city);
  // North and south of a street are two places. A side that one of them leaves out isn't a difference.
  return x.number === y.number && x.name === y.name && near && (!x.side || !y.side || x.side === y.side) ? "same" : "other";
}
