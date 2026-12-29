"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { fault, type Fault } from "../ai/meta";
import { db } from "../db";
import { refreshKey } from "../private";
import type { ID, Proposal } from "../types";
import { refreshWording, TurnError, type ComposeStep } from "./run";

/**
 * When the deal changes outside the conversation, Claude brings the wording up to date by itself. The
 * work belongs to the proposal and not to a screen, so closing a sheet or changing screens doesn't end it.
 */
export interface Refresh {
  state: "running" | "done" | "failed";
  step: ComposeStep | null;
  fault: Fault | null;
  startedAt: number;
}
interface Hooks {
  /** Save what is still being typed on this screen before the new wording is stored. */
  before?: () => Promise<void>;
  /** The proposal as it is now stored. */
  onStored?: (p: Proposal) => void;
}
const jobs = new Map<ID, { shown: Refresh; stop: AbortController; hooks: Hooks }>();
const watchers = new Set<() => void>();
const show = (id: ID, change: Partial<Refresh>, stop: AbortController) => {
  const job = jobs.get(id);
  if (job?.stop !== stop) return;
  job.shown = { ...job.shown, ...change };
  watchers.forEach((f) => f());
};

/** Remembered on the device, so it is finished later when iPhone closes the app halfway. */
const open = (id: ID) => db().meta.put({ key: refreshKey(id), value: true }).catch(() => undefined);
const close = (id: ID) => db().meta.delete(refreshKey(id)).catch(() => undefined);

export async function startRefresh(id: ID, hooks: Hooks = jobs.get(id)?.hooks ?? {}): Promise<void> {
  if (jobs.get(id)?.shown.state === "running") return;
  const stop = new AbortController();
  jobs.set(id, { stop, hooks, shown: { state: "running", step: "write", fault: null, startedAt: Date.now() } });
  watchers.forEach((f) => f());
  await open(id);
  for (let times = 1; ; times++) {
    try {
      const r = await refreshWording({ proposalId: id, signal: stop.signal, before: hooks.before, onStep: (step) => show(id, { step }, stop) });
      if (stop.signal.aborted) return;
      void close(id);
      hooks.onStored?.(r.proposal);
      return show(id, { state: "done", step: null }, stop);
    } catch (e) {
      if (stop.signal.aborted) return;
      const f = e instanceof TurnError ? e.fault : { ...fault("other"), message: e instanceof Error ? e.message : fault("other").message };
      // The proposal was changed in the meantime: once more, for the deal as it is now.
      if (f.kind === "cancelled" && times < 3) continue;
      return show(id, { state: "failed", step: null, fault: f }, stop);
    }
  }
}

export function stopRefresh(id: ID): void {
  jobs.get(id)?.stop.abort();
  void close(id);
  if (jobs.delete(id)) watchers.forEach((f) => f());
}

/** Claude can't be reached now: the wording is brought up to date as soon as it can. */
export function postponeRefresh(id: ID): void {
  jobs.get(id)?.stop.abort();
  jobs.delete(id);
  watchers.forEach((f) => f());
  void open(id);
}

const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
export const useRefresh = (id: ID | undefined): Refresh | null =>
  useSyncExternalStore(
    watch,
    () => (id && jobs.get(id)?.shown) || null,
    () => null,
  );

/** Finish what was cut off when the app closed. Runs once for each proposal that is opened. */
export function useUnfinishedRefresh(id: ID | undefined, ready: boolean, hooks: Hooks = {}): void {
  const latest = useRef(hooks);
  latest.current = hooks;
  useEffect(() => {
    if (!id || !ready || jobs.has(id)) return;
    let gone = false;
    void db()
      .meta.get(refreshKey(id))
      .then((x) => {
        if (x && !gone && !jobs.has(id)) void startRefresh(id, { before: () => latest.current.before?.() ?? Promise.resolve(), onStored: (p) => latest.current.onStored?.(p) });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [id, ready]);
}
