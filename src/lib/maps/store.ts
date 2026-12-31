import type { ID, Proposal, ProposalStatus } from "../types";
import { db, snapshotVersion, stampQuote, type StudioDB } from "../db";
import { nowISO, uid } from "../ids";
import { KINDS } from "./kinds";
import { mapsOn } from "./on";
import { mapsOf } from "./read";
import type { MapObject, MapPin, PlacementMap } from "./types";

export { mapsOf };

/**
 * Placement maps inside their proposals. A map is a drawing: saving, removing or leaving one out changes
 * nothing else in the proposal, and nothing at all in one that somebody already relies on.
 */

/** A proposal a map can go into, as the editor's list shows it. */
export interface MapDraft {
  id: ID;
  title: string;
  updated: string;
  /** Changes with every save, so a map never lands on a proposal that has moved on. */
  revision: string;
  maps: PlacementMap[];
}

/** The map wasn't saved: the proposal changed or was closed since the editor opened, or the map can't be printed as it is. The drawing stays where it is. */
export class MapConflict extends Error {}

export const revisionOf = (p: Proposal): string => p.updatedAt;

// ───────────────────────── Which proposals are open ─────────────────────────

const CLOSED: Partial<Record<ProposalStatus, string>> = {
  awaiting_approval: "This proposal is waiting for approval.",
  approved: "This proposal is approved.",
  sent: "This proposal was sent.",
  active: "This proposal is an active account.",
  archived: "This proposal is archived.",
};

/** Why no map may be added to or changed in this proposal, and what to do instead. Null while it is open. */
export function whyClosed(p: Proposal): string | null {
  if (p.sold) return "This proposal is sold, and what was sold stays as it is. Under Proposals, choose “Make a copy to change” and put the map in the copy.";
  const why = CLOSED[p.status];
  return why ? `${why} In the Review step, set it back to Draft to add or change a map. What it is now stays under Earlier versions.` : null;
}

/** Whether a map may still be added to or changed in this proposal. */
export const mayHold = (p: Proposal): boolean => !whyClosed(p);

const started = (p: Proposal) => new Date(p.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** What a proposal is called in the list, from short to long. The longer names are only used where two would read the same. */
function namesOf(p: Proposal): string[] {
  const name = tidy(p.customer.name || p.property.name || p.title) || "Untitled proposal";
  const full = [...new Set([name, tidy(p.title)])].filter(Boolean).join(", ");
  return [name, full, `${full}, started ${started(p)}`].map((x) => x.slice(0, 300));
}

/** Every proposal a map may go into, the last one changed first. */
export async function mapDrafts(d: StudioDB = db()): Promise<MapDraft[]> {
  if (!mapsOn()) return [];
  const open = (await d.proposals.orderBy("updatedAt").reverse().toArray()).filter(mayHold).map((p) => ({ p, names: namesOf(p) }));
  const times = new Map<string, number>();
  const key = (name: string, i: number) => `${i} ${name.toLowerCase()}`;
  for (const k of open.flatMap((x) => x.names.map(key))) times.set(k, (times.get(k) ?? 0) + 1);
  const alone = (name: string, i: number) => times.get(key(name, i)) === 1;
  return open.map(({ p, names }) => ({ id: p.id, title: names.find(alone) ?? names[names.length - 1], updated: p.updatedAt, revision: revisionOf(p), maps: mapsOf(p) }));
}

// ───────────────────────── Saving ─────────────────────────

const GONE = "This proposal is no longer on this device, so the map wasn’t saved. Choose another proposal for it.";
const CHANGED = "This proposal changed after you opened the map, so nothing was saved to it. Your drawing is still here. Save an editable copy of it, open the proposal again and load the copy.";

/** Always later than the last save, also when two come in the same moment or the clock was set back. */
const later = (was: string) => new Date(Math.max(Date.now(), (Date.parse(was) || 0) + 1)).toISOString();

type Changed = { maps: PlacementMap[]; /** A drawing is lost by it: the proposal is kept as a version first. */ keep?: string } | null;
/** Reads the proposal again and writes only its maps, in one step, so nothing can come in between. */
function change(o: { proposalId: ID; expectedRevision: string }, d: StudioDB, edit: (maps: PlacementMap[], p: Proposal) => Changed | Promise<Changed>): Promise<Proposal> {
  return d.transaction("rw", [d.proposals, d.versions], async () => {
    const p = await d.proposals.get(o.proposalId);
    if (!p) throw new MapConflict(GONE);
    const closed = whyClosed(p);
    if (closed) throw new MapConflict(closed);
    if (revisionOf(p) !== o.expectedRevision) throw new MapConflict(CHANGED);
    const r = await edit(p.placementMaps ?? [], p);
    if (!r) return p;
    if (r.keep) await snapshotVersion(p, r.keep, "", d);
    const { placementMaps: _, ...rest } = p;
    // A map is no change of the deal, so a quote that has its version keeps it.
    const next: Proposal = { ...(p.quote ? rest : stampQuote(rest)), ...(r.maps.length ? { placementMaps: r.maps } : {}), updatedAt: later(p.updatedAt) };
    await d.proposals.put(next);
    return next;
  });
}

/** The name of the site as the customer reads it on the map. */
async function siteName(title: string, p: Proposal, isNew: boolean, d: StudioDB): Promise<string> {
  const called = (x: Proposal) => namesOf(x).map((n) => n.slice(0, 120).trim().toLowerCase());
  const said = title.toLowerCase();
  const own = namesOf(p)[0].slice(0, 120).trim();
  if (!title || said === "untitled site") return own;
  // The editor fills in the name from its list. What was only there to tell two proposals apart is not for the customer.
  if (called(p).includes(said)) return own;
  // A map drawn for one customer and put into the proposal of another takes the new name. The first one is nobody else's business.
  const other = isNew && tidy(p.property.name).toLowerCase() !== said && (await d.proposals.toArray()).some((x) => x.id !== p.id && (called(x).includes(said) || tidy(x.property.name).toLowerCase() === said));
  return other ? own : title;
}

/** Add a map to a proposal, or put it in the place of the one with the same id. */
export async function saveMap(x: { proposalId: ID; expectedRevision: string; map: PlacementMap }, d: StudioDB = db()): Promise<Proposal> {
  const drawn = soundMap(x.map);
  return change(x, d, async (maps, p) => {
    const old = maps.find((m) => m.id === drawn.id);
    const next: PlacementMap = { ...drawn, title: await siteName(drawn.title, p, !old, d), savedAt: nowISO(), ...(old?.leftOut ? { leftOut: true } : {}) };
    return old ? { maps: maps.map((m) => (m === old ? next : m)), keep: `Before: the map “${old.area}” was changed` } : { maps: [...maps, next] };
  });
}

export async function removeMap(x: { proposalId: ID; expectedRevision: string; mapId: ID }, d: StudioDB = db()): Promise<Proposal> {
  return change(x, d, (maps) => {
    const old = maps.find((m) => m.id === x.mapId);
    return old ? { maps: maps.filter((m) => m !== old), keep: `Before: the map “${old.area}” was removed` } : null;
  });
}

/** Undo of a removal: the map stands where it stood, printed or left out as before. Nothing happens when it is there already. */
export async function putBack(x: { proposalId: ID; expectedRevision: string; map: PlacementMap; at: number }, d: StudioDB = db()): Promise<Proposal> {
  const map: PlacementMap = { ...soundMap(x.map), ...(x.map.savedAt ? { savedAt: x.map.savedAt } : {}), ...(x.map.leftOut ? { leftOut: true } : {}) };
  return change(x, d, (maps) => (maps.some((m) => m.id === map.id) ? null : { maps: [...maps.slice(0, Math.max(0, x.at)), map, ...maps.slice(Math.max(0, x.at))] }));
}

/** Keep a map with the proposal without printing it, or print it again. */
export async function leaveOut(x: { proposalId: ID; expectedRevision: string; mapId: ID; out: boolean }, d: StudioDB = db()): Promise<Proposal> {
  return change(x, d, (maps) => {
    const old = maps.find((m) => m.id === x.mapId);
    if (!old || !!old.leftOut === x.out) return null;
    const { leftOut: _, ...rest } = old;
    return { maps: maps.map((m) => (m === old ? (x.out ? { ...rest, leftOut: true } : rest) : m)) };
  });
}

/** A copy of a proposal has drawings of its own. */
export const ownMaps = (p: Proposal): Proposal => (p.placementMaps ? { ...p, placementMaps: p.placementMaps.map((m) => ({ ...m, id: uid("map") })) } : p);

// ───────────────────────── What a map may hold ─────────────────────────

export const MOST_SHAPES = 300;
export const MOST_POINTS = 500;

/** Plain text: no control characters, and nothing that turns the writing direction around. */
const tidy = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").trim() : "");

/**
 * The map as it is stored, field by field, with the limits the editor and its bridge have. Anything else that
 * came along, such as a picture somebody traced, is left behind. Throws what the rep has to put right.
 */
export function soundMap(m: PlacementMap): PlacementMap {
  const no = (say: string): never => {
    throw new MapConflict(`${say} Then save the map again.`);
  };
  const num = (v: unknown, min: number, max: number, say: string): number => (typeof v === "number" && v >= min && v <= max ? v : no(say));
  const text = (v: unknown, most: number, what: string): string => {
    const s = tidy(v);
    return s.length > most ? no(`${what} is too long. Shorten it to ${most.toLocaleString("en-US")} characters.`) : s;
  };
  if (!m || typeof m !== "object" || !Array.isArray(m.objects) || !Array.isArray(m.pins)) return no("This isn’t a complete map. Open it in the editor.");
  if (m.objects.length > MOST_SHAPES || m.pins.length > MOST_POINTS) return no(`A map holds up to ${MOST_SHAPES} shapes and ${MOST_POINTS} points. Split this one into two areas.`);
  const size = "The site can be 8 to 2,000 ft wide and deep. Correct its size.";
  const width = num(m.width, 8, 2000, size);
  const depth = num(m.depth, 8, 2000, size);
  const used = new Set<string>();
  const own = (v: unknown): ID => {
    const id = tidy(v);
    const mine = id && id.length <= 160 && !used.has(id) ? id : uid();
    used.add(mine);
    return mine;
  };
  const turn = (v: unknown, or: number, say: string) => num(v ?? or, -360_000, 360_000, say);
  const objects = m.objects.map((o, i): MapObject => {
    const name = `Shape ${i + 1}`;
    if (!(KINDS as readonly string[]).includes(o?.kind)) return no(`${name} is a kind this version doesn’t know. Remove it.`);
    const inside = `${name} is outside the site. Move it.`;
    const fits = `${name} has no usable size. Correct it.`;
    return { id: own(o.id), kind: o.kind, label: text(o.label, 120, `The label of ${name.toLowerCase()}`), x: num(o.x, 0, width, inside), y: num(o.y, 0, depth, inside), w: num(o.w, 0.01, 3000, fits), d: num(o.d, 0.01, 3000, fits), angle: turn(o.angle, 0, fits) };
  });
  const pins = m.pins.map((x, i): MapPin => {
    const name = `Point ${i + 1}`;
    const inside = `${name} is outside the site. Move it.`;
    return { id: own(x?.id), type: text(x?.type, 80, `The type of ${name.toLowerCase()}`) || "Device", where: text(x?.where, 512, `The location of ${name.toLowerCase()}`), note: text(x?.note, 4000, `The note of ${name.toLowerCase()}`), group: x?.group === "A" || x?.group === "B" ? x.group : "", x: num(x?.x, 0, width, inside), y: num(x?.y, 0, depth, inside) };
  });
  const view = "The saved view can’t be read. Turn the site and save the angle.";
  const source = text(m.source, 120, "The source of the drawing");
  return {
    version: 1,
    id: tidy(m.id).slice(0, 160) || uid("map"),
    title: text(m.title, 240, "The name of the site"),
    area: text(m.area, 240, "The name of the area") || "Site plan",
    width,
    depth,
    angle: turn(m.angle, -16, view),
    pitch: Math.min(80, Math.max(25, turn(m.pitch, 52, view))),
    demo: m.demo === true,
    verified: m.verified === true,
    scope: text(m.scope, 10_000, "The description"),
    source: /^(?:data|blob|https?):/i.test(source) ? "Sketch" : source || "Sketch",
    assumptions: (Array.isArray(m.assumptions) ? m.assumptions : []).slice(0, 100).map((a) => text(a, 1000, "An assumption")).filter(Boolean),
    objects,
    pins,
  };
}
