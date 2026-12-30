"use client";

import { useSyncExternalStore } from "react";
import { Stop, type StopKind } from "./claude.ts";
import { openDocuments } from "./documents.ts";
import { bareNew, isFresh, Residential, type Kind, type Reply } from "./engine.ts";
import { change, getAccess, getJob, newJob, residentialDb, turn, type Job } from "./store.ts";

/**
 * Runs one request at a time, outside the screen: it goes on while the rep looks at another tab. The request is
 * saved before it is sent, and a reply before it is shown, so nothing is lost when the app is closed in between.
 */
export interface Working {
  jobId: string;
  turnId: string;
  startedAt: number;
  phase: "asking" | "writing" | "repairing";
}
export interface Problem {
  jobId: string;
  turnId: string;
  kind: StopKind;
  message: string;
}
export interface DeskState {
  working: Working | null;
  problem: Problem | null;
}

let state: DeskState = { working: null, problem: null };
let engine: Residential | null = null;
const listeners = new Set<() => void>();
const set = (next: Partial<DeskState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const idle: DeskState = { working: null, problem: null };
export const useDesk = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => state,
    () => idle,
  );
export const deskState = () => state;

/** Saves the request and sends it. Resolves with the job it belongs to: "NEW" starts one of its own. */
export async function send(current: Job | null, text: string, target: Kind | "auto", extra: Partial<Job> = {}): Promise<string> {
  if (state.working) throw new Stop("input", "Claude is still working on another request.");
  const alone = bareNew(text);
  if (alone && !current?.state.intake) throw new Stop("input", "What are the verified findings and requested services for the new job?");
  let job = current;
  if (!job || (isFresh(text) && job.turns.length)) job = newJob(alone ? current!.state.intake! : text, { ...extra, state: alone ? { intake: current!.state.intake } : {} });
  const asked = turn({ role: "user", text, target });
  // From here on nothing else can be sent, also while the request is still being saved.
  const started: Working = { jobId: job.id, turnId: asked.id, startedAt: Date.now(), phase: "asking" };
  set({ working: started, problem: null });
  try {
    await residentialDb().jobs.put({ ...job, turns: [...job.turns, asked], updatedAt: asked.at });
  } catch (e) {
    set({ working: null });
    throw e;
  }
  void run(started);
  return job.id;
}

/** Answers the last request of a job. */
export async function answer(jobId: string): Promise<void> {
  if (state.working) return;
  const started: Working = { jobId, turnId: "", startedAt: Date.now(), phase: "asking" };
  set({ working: started, problem: null });
  await run(started);
}

async function run(started: Working): Promise<void> {
  const { jobId } = started;
  const job = await getJob(jobId).catch(() => undefined);
  const asked = job?.turns.at(-1);
  if (!job || asked?.role !== "user") return set({ working: null });
  if (!started.turnId) set({ working: (started = { ...started, turnId: asked.id }) });
  try {
    const [pair, access] = [await openDocuments(), await getAccess()];
    if (!pair) throw new Stop("input", "Unlock both documents first. Nothing was sent.");
    if (!access) throw new Stop("key", "Connect Claude for Residential first. Nothing was sent.");
    if (navigator.onLine === false) throw new Stop("network", "You’re offline. Residential answers only with live Claude, so nothing was sent.");
    const e = (engine = new Residential());
    e.open(job.state);
    const writing = (phase: Working["phase"]) => () => state.working?.phase !== phase && set({ working: { ...started, phase } });
    let r: Reply = await e.send(asked.text, asked.target ?? "auto", pair, access, writing("writing"));
    let repaired: string[] | undefined;
    if (r.checked.errors.length) {
      repaired = r.checked.errors;
      writing("repairing")();
      r = await e.repair(pair, access);
    }
    const held = r.checked.errors.length ? r.checked.errors : undefined;
    const reply = turn({ role: "assistant", text: r.raw, kind: r.actual, question: r.question || undefined, model: r.model, warnings: r.checked.warnings, held, repaired: held ? undefined : repaired });
    await change(jobId, (j) => {
      if (j.turns.at(-1)?.id !== asked.id) return;
      j.turns.push(reply);
      if (!held) j.state = e.save();
    });
    set({ working: null });
  } catch (e) {
    const stop = e instanceof Stop ? e : new Stop("incomplete", e instanceof Error ? e.message : "The request failed.");
    set({ working: null, problem: { jobId, turnId: asked.id, kind: stop.kind, message: stop.message } });
  } finally {
    engine = null;
  }
}

export const stopNow = () => engine?.stop();

/** Sends the last request again, without the reply that was held. */
export async function again(jobId: string): Promise<void> {
  if (state.working) return;
  await change(jobId, (j) => void (j.turns.at(-1)?.held && j.turns.pop()));
  await answer(jobId);
}

/** Takes the last request out of the job, with a reply that was held, and gives its words back. An empty job goes too. */
export async function takeBack(jobId: string): Promise<{ text: string; target: Kind | "auto"; empty: boolean } | null> {
  let back: { text: string; target: Kind | "auto"; empty: boolean } | null = null;
  await change(jobId, (j) => {
    if (j.turns.at(-1)?.held) j.turns.pop();
    if (j.turns.at(-1)?.role !== "user") return;
    const t = j.turns.pop()!;
    back = { text: t.text, target: t.target ?? "auto", empty: !j.turns.length };
  });
  set({ problem: null });
  if ((back as { empty: boolean } | null)?.empty) await residentialDb().jobs.delete(jobId);
  return back;
}
