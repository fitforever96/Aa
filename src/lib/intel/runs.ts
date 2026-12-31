"use client";

import { useSyncExternalStore } from "react";
import { fault, type Fault } from "../ai/meta";
import { AIError, type EngineState } from "../client";
import type { ID } from "../types";
import { answerLast, type Talk } from "./talks";

/**
 * Questions that are being answered, one per conversation. They belong to the conversation and not to
 * the page: leaving it doesn't lose the answer, and another conversation never shows or stops it.
 */
export interface Run {
  turnId: ID;
  startedAt: number;
  search: string;
}
export interface Problem {
  turnId: ID;
  fault: Fault;
  at: string;
  secs: number;
}
interface Live {
  run?: Run;
  problem?: Problem;
  /** Answers after this moment animate in. */
  since?: number;
}
const NONE: Live = {};
const live = new Map<ID, Live>();
const stops = new Map<ID, AbortController>();
const listeners = new Set<() => void>();
const set = (id: ID, v: Live) => {
  live.set(id, v);
  listeners.forEach((f) => f());
};

export const useRun = (id: ID | null): Live =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    () => (id ? (live.get(id) ?? NONE) : NONE),
    () => NONE,
  );
export const stopRun = (id: ID) => stops.get(id)?.abort();
/** The answer is on screen, so the progress card can go. */
export const shownRun = (id: ID) => live.get(id)?.run && set(id, { since: live.get(id)!.since });

/** Asks the last question of a conversation. "stopped" when the rep did that on purpose. */
export async function answer(t: Talk, engine: EngineState): Promise<"answered" | "gone" | "failed" | "stopped"> {
  const turnId = t.turns.at(-1)!.id,
    startedAt = Date.now(),
    at = new Date().toISOString();
  const failed = (f: Fault) => {
    set(t.id, { since: startedAt - 1000, problem: { turnId, fault: f, at, secs: Math.round((Date.now() - startedAt) / 1000) } });
    return "failed" as const;
  };
  if (engine.blocked) return failed(fault(engine.blocked, "", null, engine.ai.id));
  stopRun(t.id);
  const c = new AbortController();
  stops.set(t.id, c);
  set(t.id, { since: startedAt - 1000, run: { turnId, startedAt, search: "" } });
  const mine = () => stops.get(t.id) === c;
  try {
    const saved = await answerLast(t.id, c.signal, (search) => mine() && live.get(t.id)?.run && set(t.id, { ...live.get(t.id)!, run: { ...live.get(t.id)!.run!, search: search ?? "" } }));
    if (!saved) set(t.id, { since: startedAt - 1000 });
    return saved ? "answered" : "gone";
  } catch (e) {
    if (c.signal.aborted) {
      if (mine()) set(t.id, {});
      return "stopped";
    }
    return failed(e instanceof AIError ? e.fault : { ...fault("other"), message: e instanceof Error ? e.message : fault("other").message });
  } finally {
    if (mine()) stops.delete(t.id);
  }
}
