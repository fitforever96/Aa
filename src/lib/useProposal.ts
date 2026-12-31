"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { liveQuery } from "dexie";
import { db, saveProposal, withMapsOf } from "./db";
import { mapsOn } from "./maps/on";
import { adoptEdits } from "./quote/ledger";
import type { Proposal, QuoteStamp } from "./types";
import { priceProposal, type ProgramPricingResult } from "./engine/pricing";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Loads a proposal and keeps an in-memory working copy that is auto-saved to
 * IndexedDB (debounced) — drafts survive refreshes, app switches and offline use.
 */
export function useProposal(id: string | null) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [missing, setMissing] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const pending = useRef<Proposal | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The version number of the last save, so two quick saves never share one.
  const stamp = useRef<QuoteStamp | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    db()
      .proposals.get(id)
      .then((p) => {
        if (cancelled) return;
        if (p) {
          stamp.current = p.quote;
          setProposal(p);
        } else setMissing(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // A map may be drawn in another window while this screen holds its copy. Nothing here changes a map, so the stored
  // ones are taken over as they come. Otherwise the next edit on this screen would put them back to what they were.
  useEffect(() => {
    if (!id || !mapsOn()) return;
    const watch = liveQuery(() => db().proposals.get(id)).subscribe((stored) => {
      if (pending.current?.id === stored?.id && pending.current) pending.current = withMapsOf(pending.current, stored);
      setProposal((cur) => (cur && cur.id === stored?.id ? withMapsOf(cur, stored) : cur));
    }, () => undefined);
    return () => watch.unsubscribe();
  }, [id]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    try {
      const saved = await saveProposal({ ...p, quote: stamp.current ?? p.quote });
      stamp.current = saved.quote;
      setProposal((cur) => (cur ? { ...cur, quote: saved.quote, updatedAt: saved.updatedAt } : cur));
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, []);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const update = useCallback(
    (fn: (draft: Proposal) => void | Proposal) => {
      setProposal((prev) => {
        if (!prev) return prev;
        const draft = structuredClone(prev);
        const res = fn(draft);
        const next = res ?? draft;
        // A change made by hand becomes the current direction for every check.
        adoptEdits(prev, next);
        pending.current = next;
        setSaveState("saving");
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, 350);
        return next;
      });
    },
    [flush],
  );

  const replace = useCallback(
    (next: Proposal) => {
      stamp.current = next.quote;
      setProposal(next);
      pending.current = next;
      setSaveState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 50);
    },
    [flush],
  );

  /** Show what another part of the app has already saved, such as an applied change or an undo. */
  const adopt = useCallback((next: Proposal) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    stamp.current = next.quote;
    setProposal(next);
    setSaveState("saved");
  }, []);

  const pricing: ProgramPricingResult[] = useMemo(() => (proposal ? priceProposal(proposal) : []), [proposal]);

  return { proposal, missing, update, replace, adopt, flush, saveState, pricing };
}
