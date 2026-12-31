import { uid } from "../ids";
import type { ID } from "../types";
import { dictated } from "./asked";
import { KINDS } from "./kinds";
import { MapConflict, type MapDraft } from "./store";
import type { MapAnswer, MapObject, MapPin, MapRequest, PlacementMap } from "./types";

/**
 * Opens the map editor in a frame of this app and speaks with it. The editor is a page of its own, so
 * whatever comes from it is checked again here: who sent it, what it is, and whether the proposal is
 * still the one the editor was opened with. Opening it writes nothing.
 */
export interface EditorHost {
  container: HTMLElement;
  /** The editor's page, on this app's own address. */
  src: string;
  proposalId?: ID;
  mapId?: ID;
  /** What the rep calls the AI that answers. */
  aiName?: string;
  /** Only proposals a map may go into. */
  listProposals: () => Promise<MapDraft[]>;
  /** Resolves when the map is stored. Compares the revision again in the same step as it writes. */
  save: (x: { proposalId: ID; expectedRevision: string; map: PlacementMap }) => Promise<unknown>;
  /** Left out when no AI is connected. */
  generate?: (x: MapRequest, signal: AbortSignal) => Promise<MapAnswer>;
  /** The editor is there and has its data. */
  ready?: () => void;
  /** The proposal changed since the editor was opened, so nothing can be saved to it before the editor is opened again. */
  moved?: () => void;
  close?: () => void;
}

/** A reason the rep reads as it is. */
export class MapProblem extends Error {}
const CHECK_MAP = "Check the names, sizes and positions on this map first.";
function check(ok: unknown, say = CHECK_MAP): asserts ok {
  if (!ok) throw new MapProblem(say);
}

type Loose = Record<string, unknown>;
const object = (v: unknown): v is Loose => v !== null && typeof v === "object" && !Array.isArray(v);
const validId = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= 160 && !/[\u0000-\u001f\u007f]/.test(v);
function plain(v: unknown, most: number, needed = false): string {
  check(typeof v === "string" && v.length <= most && (!needed || v.trim()) && !/[\x00-\x08\x0B\x0C\x0E-\x1F\u202A-\u202E\u2066-\u2069]/.test(v));
  return v;
}
function number(v: unknown, min: number, max: number): number {
  check(typeof v === "number" && v >= min && v <= max);
  return v;
}
function own(v: Loose): ID {
  if (v.id == null) return uid();
  check(validId(v.id));
  return v.id;
}
const TURN = 360_000;

// ───────────────────────── What may cross ─────────────────────────

type Geometry = NonNullable<MapRequest["map"]>;
/** The bare drawing: all an AI gets to see of a map. */
function geometry(v: unknown): Geometry {
  check(object(v) && Array.isArray(v.pins) && v.pins.length <= 500 && Array.isArray(v.objects) && v.objects.length <= 300);
  const m = { width: number(v.width, 8, 2000), depth: number(v.depth, 8, 2000) };
  return {
    ...m,
    objects: Array.from(v.objects, (o: unknown) => {
      check(object(o) && (KINDS as readonly unknown[]).includes(o.kind));
      return { kind: o.kind as string, label: plain(o.label ?? "", 120), x: number(o.x, 0, m.width), y: number(o.y, 0, m.depth), w: number(o.w, 0.01, 3000), d: number(o.d, 0.01, 3000), angle: number(o.angle ?? 0, -TURN, TURN) };
    }),
    pins: Array.from(v.pins, (p: unknown) => {
      check(object(p));
      return { type: plain(p.type, 80, true), x: number(p.x, 0, m.width), y: number(p.y, 0, m.depth), group: groupOf(p.group ?? "") };
    }),
  };
}
function groupOf(v: unknown): MapPin["group"] {
  check(v === "" || v === "A" || v === "B");
  return v;
}

/** A whole map, field by field. Whatever else came along, such as a picture somebody traced, stays behind. */
function whole(v: unknown): PlacementMap {
  const g = geometry(v);
  const m = v as Loose & { objects: Loose[]; pins: Loose[] };
  const assumptions = m.assumptions ?? [];
  check(Array.isArray(assumptions) && assumptions.length <= 100);
  const source = typeof m.source === "string" && m.source.length <= 120 && !/^(?:data:|https?:|blob:)/i.test(m.source) ? plain(m.source, 120) : "";
  return {
    version: 1,
    id: own(m),
    title: plain(m.title ?? "", 240),
    area: plain(m.area ?? "", 240),
    width: g.width,
    depth: g.depth,
    angle: number(m.angle ?? -16, -TURN, TURN),
    pitch: number(m.pitch ?? 52, -TURN, TURN),
    demo: m.demo === true,
    verified: m.verified === true,
    scope: plain(m.scope ?? "", 10_000),
    source,
    assumptions: Array.from(assumptions, (s) => plain(s, 1000)),
    objects: g.objects.map((o, i): MapObject => ({ id: own(m.objects[i]), ...o })),
    pins: g.pins.map((p, i): MapPin => ({ id: own(m.pins[i]), ...p, where: plain(m.pins[i].where ?? "", 512), note: plain(m.pins[i].note ?? "", 4000) })),
  };
}

/** What a list of open proposals must never hold, in case somebody widens it. */
const closed = (p: Loose) =>
  !!(p.readOnly || p.locked || p.sold || p.archived || p.residential || p.isResidential) ||
  [p.writable, p.canEdit, p.commercial].includes(false) ||
  (p.status != null && String(p.status).toLowerCase() !== "draft") ||
  [p.segment, p.kind, p.lineOfBusiness, p.type].some((v) => v != null && String(v).toLowerCase() !== "commercial");

type Listed = Omit<MapDraft, "updated"> & { updated: number };
/** The proposals as the editor gets them, the last one changed first. One that can't be read is not offered, unless it is the open one. */
async function listed(list: () => Promise<unknown>, open: ID | undefined): Promise<Listed[]> {
  const all = await list();
  check(Array.isArray(all), "Your proposals can’t be read right now. Close the map and try again.");
  const seen = new Set<string>();
  const out: Listed[] = [];
  for (const p of all as unknown[]) {
    if (!object(p) || closed(p)) continue;
    try {
      const updated = typeof p.updated === "string" ? Date.parse(p.updated) : p.updated;
      check(validId(p.id) && !seen.has(p.id) && typeof updated === "number" && Number.isFinite(updated) && validId(p.revision), "This proposal can’t be read. Close the map and open the proposal again.");
      seen.add(p.id);
      check(Array.isArray(p.maps ?? []));
      const maps = Array.from((p.maps ?? []) as unknown[], (m) => {
        check(object(m) && validId(m.id), "A map in this proposal can’t be read.");
        return whole(m);
      });
      check(new Set(maps.map((m) => m.id)).size === maps.length, "Two maps in this proposal have the same number. Remove one of them first.");
      out.push({ id: p.id, title: plain(p.title, 320, true), updated, revision: p.revision, maps });
    } catch (e) {
      if (p.id === open || !(e instanceof MapProblem)) throw e;
    }
  }
  return out.sort((a, b) => b.updated - a.updated);
}

/** A request for the AI, without anything but the words, the pictures and the bare drawing. */
function request(v: unknown): MapRequest {
  check(object(v) && (v.mode === "draft" || v.mode === "place" || v.mode === "revise"), "This request can’t be read. Close the map and open it again.");
  const { mode, images = [] } = v;
  const text = plain(v.text ?? "", 6000);
  check(Array.isArray(images) && images.length <= 4 && images.every((s) => typeof s === "string" && s.startsWith("data:image/jpeg;base64,") && s.length <= 4_194_327), "Use up to four JPEG photos of at most 3 MB each.");
  if (mode === "revise") check(text.trim() && images.length === 0, "Describe the change in words, without photos.");
  return { mode, text, images: [...images], ...(mode === "draft" ? {} : { map: geometry(v.map) }) };
}

const NO_PLAN = "The answer can’t be used on this map. Nothing was changed. Try again.";
/** The answer of an AI, once more against the drawing it was made for. */
function answer(v: unknown, x: MapRequest): MapAnswer {
  check(object(v), NO_PLAN);
  const pinOf = (p: Loose, g: Geometry["pins"][number]) => ({ ...g, where: plain(p.where ?? "", 512) });
  if (x.mode === "place") {
    const there = x.map!;
    check(Array.isArray(v.pins) && v.pins.length > 0 && v.pins.length + there.pins.length <= 500, NO_PLAN);
    const { pins } = geometry({ ...there, objects: [], pins: v.pins });
    return { pins: pins.map((p, i) => pinOf((v.pins as Loose[])[i], p)) };
  }
  check(object(v.map), NO_PLAN);
  const m = v.map as Loose & { pins: Loose[] };
  const g = geometry(m);
  const notes = m.assumptions ?? [];
  check(Array.isArray(notes) && notes.length <= (x.mode === "draft" ? 100 : 30), NO_PLAN);
  const assumptions = Array.from(notes, (s) => plain(s, 1000, true));
  if (x.mode === "draft") return { map: { title: plain(m.title ?? "", 240), area: plain(m.area ?? "", 240), ...g, pins: g.pins.map((p, i) => pinOf(m.pins[i], p)), assumptions } };
  const before = x.map!.pins;
  const seen = new Set<number>();
  const pins = g.pins.map((p, i) => {
    const { originalIndex: n, where } = m.pins[i];
    check(typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= before.length && (!n || !seen.has(n)), "The answer mixed up the numbers of the points. Nothing was changed. Try again.");
    seen.add(n);
    const old = before[n - 1];
    const stays = !!old && old.x === p.x && old.y === p.y;
    // A point that stays keeps its own words for the place, unless the rep dictated new ones.
    return { ...p, originalIndex: n, where: stays && !dictated(x.text, String(where ?? "")) ? "" : plain(where, 240, true) };
  });
  return { map: { ...g, pins, assumptions } };
}

// ───────────────────────── The conversation ─────────────────────────

const MOVED = "This proposal changed after you opened the map, so the map wasn’t saved. Your drawing is still here.";
const CLOSED = "This proposal can’t be changed any more, so the map wasn’t saved. Your drawing is still here. Choose another proposal for it.";
const NOT_SAVED = "The map couldn’t be saved. Your drawing is still here. Try again.";
const STOPPED = "Stopped before it was finished. Nothing was changed.";
const NOT_ASKED = "The request didn’t work. Your drawing is as it was. Try again.";
/** The words of this app's own errors are for the rep. Anything else says nothing about its inside. */
const inWords = (e: unknown, otherwise: string) => (e instanceof MapProblem || e instanceof MapConflict || (e instanceof Error && "fault" in e) ? e.message : otherwise);

const occupied = new WeakSet<HTMLElement>();

/** Puts the editor into the container. Resolves with a function that takes it out again and may be called more than once. */
export async function openMapEditor({ container, src, proposalId, mapId, aiName = "", listProposals, save, generate, ready: isReady, moved, close }: EditorHost): Promise<() => void> {
  const { origin } = window.location;
  const target = new URL(src, window.location.href);
  target.searchParams.set("ps", "1");
  check(["https:", "http:"].includes(target.protocol) && target.origin === origin && !target.username && !target.password, "The map editor has to come from this app’s own address.");
  check(!occupied.has(container), "A map is already open here.");
  occupied.add(container);
  let proposals: Listed[];
  try {
    proposals = await listed(listProposals, proposalId);
    const open = proposals.find((p) => p.id === proposalId);
    check(proposalId == null || open, "No map can be added to or changed in this proposal any more.");
    check(mapId == null || open?.maps.some((m) => m.id === mapId), "This map is no longer in the proposal.");
  } catch (e) {
    occupied.delete(container);
    throw e;
  }

  const frame = document.createElement("iframe");
  frame.title = "Map editor";
  frame.referrerPolicy = "no-referrer";
  // Kept dark from the first moment, so nothing flashes while it loads.
  frame.style.cssText = "display:block;width:100%;height:100%;border:0;background:#090c11";
  frame.src = target.href;
  let gone = false;
  let ready = false;
  let saved = false;
  let busy = false;
  let asking: { id: string; stop: AbortController } | null = null;
  const requests = new Set<string>();

  const cleanup = () => {
    if (gone) return;
    gone = true;
    // An answer nobody waits for any more isn't paid for longer than it has to be.
    asking?.stop.abort();
    window.removeEventListener("message", receive);
    frame.remove();
    occupied.delete(container);
  };
  const send = (message: Loose) => void (gone || frame.contentWindow?.postMessage(message, origin));

  const attach = async (msg: Loose) => {
    const p = proposals.find((x) => x.id === msg.proposalId);
    check(p && p.revision === msg.expectedRevision, MOVED);
    const map = whole(msg.map);
    const now = (await listed(listProposals, p.id)).find((x) => x.id === p.id);
    check(!gone, MOVED);
    check(now, CLOSED);
    if (now.revision !== p.revision) moved?.();
    check(now.revision === p.revision, MOVED);
    if (proposalId === p.id && mapId != null) check(map.id === mapId && now.maps.some((m) => m.id === mapId), MOVED);
    // Into another proposal it goes as a copy with a number of its own, and the original stays where it is.
    else if ([now, ...proposals].some((x) => x.maps.some((m) => m.id === map.id))) map.id = uid();
    const done = await save({ proposalId: p.id, expectedRevision: p.revision, map });
    check(done !== false && !(object(done) && done.ok === false), MOVED);
    saved = true;
  };

  async function receive(e: MessageEvent) {
    if (gone || e.origin !== origin || !e.source || e.source !== frame.contentWindow || !object(e.data)) return;
    const msg = e.data;
    if (msg.kind === "ps:ready") {
      if (saved || busy) return;
      ready = true;
      send({ kind: "ps:init", proposals, proposalId, mapId, ai: !!generate, aiName: generate ? aiName : "" });
      return isReady?.();
    }
    if (!ready) return;
    if (msg.kind === "ps:close") {
      cleanup();
      return close?.();
    }
    const id = msg.requestId;
    if (msg.kind === "ps:stop") {
      if (asking && asking.id === id) asking.stop.abort();
      return;
    }
    const saving = msg.kind === "ps:attach";
    if ((!saving && msg.kind !== "ps:generate") || !validId(id) || requests.has(id)) return;
    requests.add(id);
    const reply: Loose = { kind: saving ? "ps:saved" : "ps:result", requestId: id };
    if (saved || busy) return send({ ...reply, error: saved ? "This map is saved already. Open it again to change it." : "One moment, the last request is still running." });
    busy = true;
    try {
      if (saving) await attach(msg);
      else {
        check(generate, "No AI is connected. You can draw by hand or with exact commands.");
        const input = request(msg.input);
        const stop = new AbortController();
        asking = { id, stop };
        const said = await generate(input, stop.signal);
        check(!stop.signal.aborted, STOPPED);
        reply.result = answer(said, input);
      }
    } catch (error) {
      reply.error = inWords(error, saving ? NOT_SAVED : NOT_ASKED);
    } finally {
      busy = false;
      asking = null;
    }
    send(reply);
  }
  window.addEventListener("message", receive);
  try {
    container.appendChild(frame);
  } catch (e) {
    cleanup();
    throw e;
  }
  return cleanup;
}
