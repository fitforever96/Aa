"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db";
import type { ID, Proposal } from "../types";

/**
 * The proposal the rep is working on. Opening one selects it, in this tab only. Research, a live check
 * and whatever happens in another tab never change it. A new tab starts with the one opened last.
 */
const KEY = "workspace:proposal";
const listeners = new Set<() => void>();
let here: ID | null | undefined;
const read = (s: () => Storage): ID | null => {
  try {
    return s().getItem(KEY);
  } catch {
    return null;
  }
};
const write = (s: () => Storage, id: ID) => {
  try {
    s().setItem(KEY, id);
  } catch {}
};
const mine = () => (here === undefined ? (here = typeof window === "undefined" ? null : read(() => sessionStorage)) : here);
const choose = (id: ID) => {
  if (mine() === id) return;
  here = id;
  write(() => sessionStorage, id);
  listeners.forEach((f) => f());
};
/** The rep opened this proposal. */
export function openedProposal(id: ID) {
  write(() => localStorage, id);
  choose(id);
}

/** The selected proposal: undefined while it is looked up, null when there is none on this device. */
export function useWorkspace(on: boolean): Proposal | null | undefined {
  const id = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    mine,
    () => null,
  );
  const found = useLiveQuery(async () => {
    if (!on) return undefined;
    const own = id ? await db().proposals.get(id) : undefined;
    if (own && own.status !== "archived") return { for: id, p: own };
    const rest = (await db().proposals.orderBy("updatedAt").reverse().toArray()).filter((p) => p.status !== "archived");
    const last = read(() => localStorage);
    return { for: id, p: rest.find((p) => p.id === last) ?? rest[0] ?? null };
  }, [on, id]);
  const p = found?.p;
  // What this tab shows first stays selected here, whatever is edited elsewhere in the meantime.
  useEffect(() => {
    if (p && found?.for === id && p.id !== id) choose(p.id);
  }, [p, found, id]);
  return p;
}
