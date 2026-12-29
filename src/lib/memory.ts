"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { withBase } from "./base";

export const MASTER_MEMORY_ID = "doc_master_memory";
const LATER = "memory:later";

/**
 * loaded: it is on this device, and Claude gets it with every request that reads notes or writes.
 * locked: it is here, encrypted, and waits for the passcode.
 * none: this copy of the app came without private data.
 */
export type MemoryState = "loaded" | "locked" | "none";

let pack: Promise<boolean> | null = null;
const packHere = () =>
  (pack ??= fetch(withBase("/private-pack.enc.json"), { method: "HEAD", cache: "no-store" }).then(
    (r) => r.ok,
    () => ((pack = null), false),
  ));

export function useMasterMemory(): { state: MemoryState | undefined; words: number; later: boolean; ask: (later: boolean) => Promise<unknown> } {
  const words = useLiveQuery(async () => (await db().knowledge.get(MASTER_MEMORY_ID))?.text?.trim().split(/\s+/).filter(Boolean).length ?? 0, []);
  const later = useLiveQuery(async () => !!(await db().meta.get(LATER)), []);
  const [here, setHere] = useState<boolean>();
  useEffect(() => {
    if (words === 0) void packHere().then(setHere);
  }, [words]);
  return {
    state: words === undefined || later === undefined ? undefined : words ? "loaded" : here === undefined ? undefined : here ? "locked" : "none",
    words: words ?? 0,
    later: !!later,
    ask: (off) => (off ? db().meta.put({ key: LATER, value: true }) : db().meta.delete(LATER)),
  };
}
