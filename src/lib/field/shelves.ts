import type { FieldShelf } from "./types";

/**
 * What the workspace keeps on this device: saved leads, the watch list, what was seen, choices and the last scan.
 * Each shelf is one record in the app's key-value table, so it is part of a backup. No typed notes, no customers.
 */
export const SHELF_PREFIX = "field:";
const SHELVES: readonly FieldShelf[] = ["saved", "watch", "seen", "prefs", "scan"];
export const isShelf = (v: unknown): v is FieldShelf => SHELVES.includes(v as FieldShelf);
export const shelfKey = (shelf: FieldShelf) => `${SHELF_PREFIX}${shelf}`;

export const SHELF_LIMIT = 512 * 1024;

/** The value as plain data, or undefined when it is none or too large to keep. */
export function plain(value: unknown): unknown {
  try {
    const json = JSON.stringify(value);
    return json === undefined || json.length > SHELF_LIMIT ? undefined : JSON.parse(json);
  } catch {
    return undefined;
  }
}

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
/** What two entries of a list have in common when they are the same lead, bid or site. */
const same = (v: unknown) => (object(v) && v.id != null ? `#${String(v.id)}` : JSON.stringify(v));

/** A shelf of this device with what a backup adds to it. What is here stays as it is. */
function joined(mine: unknown, theirs: unknown): unknown {
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const have = new Set(mine.map(same));
    return [...mine, ...theirs.filter((v) => !have.has(same(v)))];
  }
  return object(mine) && object(theirs) ? { ...theirs, ...Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, Array.isArray(v) ? joined(v, theirs[k] ?? []) : v])) } : mine;
}

/** The records a backup brings, as they are stored. `mine` is what this device has when it keeps its own. */
export function shelvesFrom(rows: unknown, mine: { key: string; value: unknown }[] = []): { key: string; value: unknown }[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r: unknown) => {
    if (!object(r) || typeof r.id !== "string" || !r.id.startsWith(SHELF_PREFIX) || !isShelf(r.id.slice(SHELF_PREFIX.length))) return [];
    const here = mine.find((m) => m.key === r.id);
    // Choices and scans are never mixed: a list of results belongs to its place and its day.
    const value = plain(!here ? r.value : r.id === shelfKey("prefs") || r.id === shelfKey("scan") ? here.value : joined(here.value, r.value));
    return value === undefined ? [] : [{ key: r.id, value }];
  });
}
