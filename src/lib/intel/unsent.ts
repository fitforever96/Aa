"use client";

import { useSyncExternalStore } from "react";
import type { PreparedAttachment } from "../composer/run";
import { db } from "../db";
import { uid } from "../ids";
import { unsentKey, UNSENT_PREFIX } from "../private";
import type { ID } from "../types";

/**
 * What was typed or added but not sent. Every conversation has its own, and so has a new question for
 * each account, so nothing typed for one customer can go out with another one's question. It belongs to
 * this tab, survives going back and a reload, and is not part of a backup.
 */
export interface Unsent {
  text: string;
  files: PreparedAttachment[];
  /** The account it was typed for, also after the link was taken off. */
  from: ID | null;
}
const NONE: Unsent = { text: "", files: [], from: null };
const WORDS = "intel:unsent",
  TAB = "intel:tab";
/** Files of a tab that was closed are cleared away after this time. */
const KEEP_MS = 3 * 24 * 3600_000;
const MOST = 6;

let all: Map<string, Unsent> | null = null;
const listeners = new Set<() => void>();
const session = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {}
  },
};
const tab = () => {
  let t = session.get(TAB);
  if (!t) session.set(TAB, (t = uid("tab")));
  return t;
};
const tell = () => listeners.forEach((f) => f());

/** The words are there at once; the files follow from the device's storage. */
function start(): Map<string, Unsent> {
  if (all) return all;
  const map = (all = new Map<string, Unsent>());
  if (typeof window === "undefined") return map;
  try {
    for (const [place, u] of Object.entries(JSON.parse(session.get(WORDS) ?? "{}") as Record<string, { text: string; from: ID | null }>)) map.set(place, { ...u, files: [] });
  } catch {}
  void (async () => {
    const mine = unsentKey(tab(), "");
    const rows = await db().meta.where("key").startsWith(UNSENT_PREFIX).toArray();
    const old = rows.filter((r) => !r.key.startsWith(mine) && Date.now() - ((r.value as { at?: number }).at ?? 0) > KEEP_MS).map((r) => r.key);
    if (old.length) await db().meta.bulkDelete(old);
    for (const r of rows) {
      const place = r.key.slice(mine.length);
      const files = (r.value as { files?: PreparedAttachment[] }).files ?? [];
      if (!r.key.startsWith(mine) || map.get(place)?.files.length || !files.length) continue;
      map.set(place, { ...(map.get(place) ?? NONE), files });
    }
    tell();
  })().catch(() => {});
  return map;
}

async function keepFiles(place: string, files: PreparedAttachment[]) {
  const key = unsentKey(tab(), place);
  if (files.length) await db().meta.put({ key, value: { at: Date.now(), files } });
  else await db().meta.delete(key);
}

function put(place: string, next: Unsent) {
  const map = start(),
    was = map.get(place) ?? NONE;
  if (next.text || next.files.length) map.set(place, next);
  else map.delete(place);
  session.set(WORDS, JSON.stringify(Object.fromEntries([...map].filter(([, u]) => u.text || u.from).map(([k, u]) => [k, { text: u.text, from: u.from }]))));
  if (next.files !== was.files) void keepFiles(place, next.files).catch(() => {});
  tell();
}

export const unsentAt = (place: string): Unsent => start().get(place) ?? NONE;
export const changeUnsent = (place: string, change: (u: Unsent) => Partial<Unsent>) => put(place, { ...unsentAt(place), ...change(unsentAt(place)) });
export const clearUnsent = (place: string) => put(place, NONE);
/** Takes unsent words and files along to another place. What already waits there comes first. */
export function moveUnsent(from: string, to: string, account?: ID | null) {
  const a = unsentAt(from),
    b = unsentAt(to);
  if (from === to || (!a.text && !a.files.length)) return;
  put(to, { text: [b.text, a.text].filter((t) => t.trim()).join("\n\n"), files: [...b.files, ...a.files].slice(0, MOST), from: account !== undefined ? account : a.from });
  put(from, NONE);
}

export const useUnsent = (place: string): Unsent =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    () => unsentAt(place),
    () => NONE,
  );
