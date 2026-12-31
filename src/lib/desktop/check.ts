"use client";

import Dexie from "dexie";
import { useSyncExternalStore } from "react";
import { AIS, connectionOf, madeBy, picked, type AIName } from "../ai/who";
import { BUILD_ID } from "../build";
import type { TrialLine, TrialReport, TrialStep } from "../composer/trial";
import { StudioDB } from "../db";
import { uid } from "../ids";
import type { Settings } from "../types";

/**
 * The live check. Its made-up customer lives in a database of its own, which is deleted when the check
 * ends, so it is never among the proposals, in a list, a search, a count or another tab. Every result
 * belongs to one AI, model, build and connection. When one of them changes, it is no longer shown.
 */
export interface Binding {
  ai: AIName;
  model: string;
  build: string;
  connection: number;
}
export const bindingOf = (s: Settings | undefined): Binding => {
  const ai = picked(s);
  return { ai: ai.id, model: ai.model, build: BUILD_ID, connection: connectionOf(s, ai.id) };
};
export const bindingKey = (b: Binding) => [b.ai, b.model, b.build, b.connection].join("|");

export interface CheckRun {
  id: string;
  binding: Binding;
  startedAt: string;
  step: TrialStep | null;
  lines: TrialLine[];
  report: TrialReport | null;
  /** It ended before every step was done. */
  stopped: boolean;
  /** Who really answered, by the name of the model in the answers. */
  answeredBy: string | null;
}

const PREFIX = "orkin-proposal-check-";
const LIST = "check:stores";
/** A check takes about a minute. What is older was cut off and is cleared away. */
const OLD_MS = 15 * 60_000;

const results = new Map<string, CheckRun>();
let running: { id: string; stop: AbortController } | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

type Kept = { name: string; at: number }[];
const kept = (): Kept => {
  try {
    return JSON.parse(localStorage.getItem(LIST) ?? "[]") as Kept;
  } catch {
    return [];
  }
};
const keep = (list: Kept) => {
  try {
    if (list.length) localStorage.setItem(LIST, JSON.stringify(list));
    else localStorage.removeItem(LIST);
  } catch {}
};
async function openStore(): Promise<StudioDB> {
  const name = `${PREFIX}${uid("run")}`;
  keep([...kept(), { name, at: Date.now() }]);
  return new StudioDB(name);
}
async function dropStore(name: string, d?: StudioDB) {
  d?.close();
  await Dexie.delete(name).catch(() => {});
  keep(kept().filter((x) => x.name !== name));
}
/** Clears what a check left behind that was cut off, for example by closing the app. One that is running elsewhere stays. */
export async function clearOldChecks(): Promise<void> {
  for (const x of kept()) if (Date.now() - x.at > OLD_MS) await dropStore(x.name);
}

/** The result for exactly this AI, model, build and connection, or none. */
export const peek = (b: Binding): CheckRun | null => results.get(bindingKey(b)) ?? null;
export const useCheck = (b: Binding): CheckRun | null =>
  useSyncExternalStore(
    subscribe,
    () => peek(b),
    () => null,
  );
export const stopCheck = () => running?.stop.abort();

/** Something the result depends on has changed: a check that is under way is stopped, and only what still fits stays. */
export function settleChecks(now: Binding) {
  const key = bindingKey(now);
  const mine = running && [...results.values()].find((r) => r.id === running!.id);
  if (mine && bindingKey(mine.binding) !== key) running!.stop.abort();
  let gone = false;
  // The other AI keeps its own result. An earlier key, model or build of the same AI doesn't.
  for (const [k, r] of results) if (k !== key && (r.binding.ai === now.ai || r.binding.build !== now.build)) gone = results.delete(k) || gone;
  if (gone) tell();
}

/** Runs one check for the AI that is picked now. A newer check replaces it, and its late answers are ignored. */
export async function startCheck(binding: Binding): Promise<CheckRun | null> {
  running?.stop.abort();
  const id = uid("check"),
    stop = new AbortController(),
    key = bindingKey(binding);
  running = { id, stop };
  const set = (change: Partial<CheckRun>) => {
    const r = results.get(key);
    // A result is only written by the run it belongs to.
    if (r?.id !== id) return;
    results.set(key, { ...r, ...change });
    tell();
  };
  results.set(key, { id, binding, startedAt: new Date().toISOString(), step: "write", lines: [], report: null, stopped: false, answeredBy: null });
  tell();
  await clearOldChecks();
  const store = await openStore();
  try {
    const { runTrial } = await import("../composer/trial");
    const report = await runTrial({ store, ai: binding.ai, signal: stop.signal, onStep: (step) => set({ step }), onLine: (l) => set({ lines: [...(results.get(key)?.lines ?? []), l] }) });
    set(stop.signal.aborted ? { step: null, stopped: true } : { step: null, report, answeredBy: report.model ? AIS[madeBy(report.model).id].name : null });
  } catch (e) {
    set({ step: null, stopped: true });
    if (!stop.signal.aborted) throw e;
  } finally {
    if (running?.id === id) running = null;
    await dropStore(store.name, store);
  }
  const r = results.get(key);
  return r?.id === id ? r : null;
}
