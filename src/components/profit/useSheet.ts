"use client";

import { useCallback, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { DEFAULT_RULE, profitOf, reviewOf } from "@/lib/engine/profit";
import { loadSheet, profitSettings, reviewState, startCosts, updateSheet, type Sheet } from "@/lib/profit/sheet";
import type { Proposal } from "@/lib/types";

/** The private worksheet of a proposal, calculated from the quote as it is on screen right now. */
export function useSheet(p: Proposal) {
  const saved = useLiveQuery(async () => (await loadSheet(p.id)) ?? null, [p.id]);
  const settings = useLiveQuery(() => profitSettings(), []);
  const items = useLiveQuery(() => db().equipment.toArray(), []);
  const [failed, setFailed] = useState(false);
  const ready = saved !== undefined && !!settings && !!items;
  const costs = useMemo(() => (ready ? (saved?.costs ?? startCosts(p, settings.usual)) : {}), [ready, saved, settings, p]);
  const profit = useMemo(() => profitOf(p, costs, items ?? []), [p, costs, items]);
  const rule = settings?.rule ?? DEFAULT_RULE;
  const change = useCallback(
    async (fn: (s: Sheet) => void) => {
      try {
        await updateSheet(p, fn, items ?? []);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    },
    [p, items],
  );
  return { ready, sheet: saved ?? null, costs, profit, items: items ?? [], rule, usual: settings?.usual ?? null, reminder: useMemo(() => reviewOf(profit, rule), [profit, rule]), review: reviewState(saved, p), change, failed };
}
export type SheetState = ReturnType<typeof useSheet>;
