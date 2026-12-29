import { db, type StudioDB } from "../db";
import { nowISO } from "../ids";
import { negotiationKey } from "../private";
import type { Cents, ID } from "../types";
import type { Reading } from "./moves";
import { NO_PLAN, type PathId, type Plan } from "./options";
import type { Asker } from "./read";

/**
 * The comparison a rep is working on for one proposal. It stays on this device, apart from the
 * proposal, so closing the screen, a reload or an undo never loses it. See `lib/private.ts`.
 */
export type Way = "message" | "discount" | "change";
export interface SavedReply {
  /** Claude's wording keeps [PRICE], so a new price needs no new reply. Empty when it couldn't be used. */
  text: string;
  /** `app` is the standard reply, made fresh from the quote each time it is shown. */
  by: "claude" | "app" | "you";
  /** Fingerprint of the terms it was written for. */
  for: string;
  /** The model that wrote it. */
  model?: string;
  why?: string;
}
export interface Talk {
  v: 1;
  updatedAt: string;
  way: Way;
  /** What is in the box. */
  message: string;
  off: { by: "pct" | "price"; pct: number | null; cents: Cents | null; chargeId: string | null };
  /** The text the reading belongs to, and the quote it was read against. */
  asked: string;
  source: Asker;
  key: string;
  reading: Reading | null;
  /** Who read it: a model name, or "" when the rep entered the change. */
  by: string;
  plan: Plan;
  /** Null until the rep picks one. */
  chosen: PathId | null;
  replies: Partial<Record<PathId, SavedReply>>;
  applied: { path: PathId; key: string; version: number; beforeVersionId: ID; at: string; reply: string; removed: string[] } | null;
}

export const newTalk = (): Talk => ({ v: 1, updatedAt: nowISO(), way: "message", message: "", off: { by: "pct", pct: null, cents: null, chargeId: null }, asked: "", source: "customer", key: "", reading: null, by: "", plan: NO_PLAN, chosen: null, replies: {}, applied: null });

export async function loadTalk(id: ID, d: StudioDB = db()): Promise<Talk | null> {
  const t = (await d.meta.get(negotiationKey(id)))?.value as Talk | undefined;
  return t?.v === 1 ? { ...newTalk(), ...t, plan: { ...NO_PLAN, ...t.plan } } : null;
}
export const saveTalk = (id: ID, t: Talk, d: StudioDB = db()) => d.meta.put({ key: negotiationKey(id), value: { ...t, updatedAt: nowISO() } });
export const dropTalk = (id: ID, d: StudioDB = db()) => d.meta.delete(negotiationKey(id));
