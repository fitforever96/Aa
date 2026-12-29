"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, ensureSeeded } from "./db";
import type { Settings } from "./types";
import { STATIC_BUILD, withBase } from "./base";
import { AI_META_HEADER, fault, type AIMeta, type Fault, type FaultKind } from "./ai/meta";
import { keyFor, maySend, picked, type AIName, type AIService } from "./ai/who";

export function useSettings(): Settings | undefined {
  return useLiveQuery(() => db().settings.get("settings"), []);
}

/** The AI the rep picked. */
export const useAI = (): AIService => picked(useSettings());

export interface AIStatus {
  configured: boolean;
  model: string | null;
  passcodeRequired: boolean;
  research: boolean;
  reachable: boolean;
  mode: "server" | "direct" | "none";
}

let serverStatus: AIStatus | null = null;
export function useAIStatus(): AIStatus | null {
  const settings = useSettings();
  const [srv, setSrv] = useState<AIStatus | null>(serverStatus);
  useEffect(() => {
    if (serverStatus) return;
    if (STATIC_BUILD) {
      serverStatus = { configured: false, model: null, passcodeRequired: false, research: false, reachable: true, mode: "none" };
      setSrv(serverStatus);
      return;
    }
    fetch(withBase("/api/ai/status"))
      .then((r) => r.json())
      .then((j) => {
        serverStatus = { ...j, reachable: true, mode: j.configured ? "server" : "none" };
        setSrv(serverStatus);
      })
      .catch(() => setSrv({ configured: false, model: null, passcodeRequired: false, research: false, reachable: false, mode: "none" }));
  }, []);
  const ai = picked(settings);
  if (srv?.configured && ai.id === "claude") return srv;
  if (keyFor(settings, ai.id)) return { configured: true, model: ai.model, passcodeRequired: false, research: true, reachable: true, mode: "direct" };
  return srv?.configured ? { ...srv, configured: false, model: null, mode: "none" } : srv;
}

/** Which engine a request would go to, and why the chosen AI can't take it when it can't. */
export interface EngineState {
  /** Settings and the connection are known. */
  known: boolean;
  /** The AI the rep picked. */
  ai: AIService;
  /** It can answer now. */
  ready: boolean;
  /** Only this AI may write. Nothing is written in its place. */
  required: boolean;
  blocked: Extract<FaultKind, "offline" | "key" | "consent"> | null;
  model: string | null;
  /** What the last check or request showed. */
  link: Link["state"];
  /** Why it is down. */
  problem: Fault | null;
}

export function useEngine(): EngineState {
  const settings = useSettings();
  const ai = useAIStatus();
  const online = useOnline();
  const configured = !!ai?.configured;
  const use = picked(settings);
  const consent = maySend(settings, use.id);
  const seen = useSyncExternalStore(watchLink, () => link, () => NO_LINK);
  // What was seen of the other AI says nothing about this one.
  const now = seen.ai === use.id ? seen : NO_LINK;
  const blocked = !configured ? "key" : !consent ? "consent" : !online ? "offline" : null;
  return { known: !!settings && !!ai && (!keyFor(settings, use.id) || configured), ai: use, ready: !blocked, required: settings?.ai.requireClaude ?? true, blocked, model: ai?.model ?? null, link: blocked ? "unknown" : now.state, problem: blocked ? null : now.fault };
}

// ───────────────────────── Staying connected ─────────────────────────

/** The connection as last seen. Kept in memory only, so it is checked again each time the app opens. */
export interface Link {
  ai: AIName;
  state: "unknown" | "checking" | "up" | "down";
  at: number;
  fault: Fault | null;
}
const NO_LINK: Link = { ai: "claude", state: "unknown", at: 0, fault: null };
let link = NO_LINK;
const watchers = new Set<() => void>();
const watchLink = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
function setLink(ai: AIName, state: Link["state"], fault: Fault | null = null) {
  link = { ai, state, at: Date.now(), fault };
  watchers.forEach((f) => f());
}

/** Things only the account or Settings can fix; checking again changes nothing. */
export const NEEDS_SETUP = new Set<FaultKind>(["key", "consent", "auth", "billing", "model"]);
const LOST = new Set<FaultKind>([...NEEDS_SETUP, "network", "overloaded", "rate"]);

/** Does the saved key still work? Free: nothing is written, and nothing about a customer is sent. */
async function checkLink(settings: Settings) {
  const ai = picked(settings).id;
  if (link.ai !== ai) setLink(ai, "checking");
  else if (link.state !== "up") setLink(ai, "checking", link.fault);
  let down: Fault | null = null;
  try {
    if (onServer(ai)) {
      const r = await fetch(withBase("/api/ai/status"), { cache: "no-store" });
      if (!r.ok) throw new AIError(fault("network", "", null, ai));
    } else await (await import("./ai/direct")).ping(ai, keyFor(settings, ai));
  } catch (e) {
    down = (e as { fault?: Fault }).fault ?? fault("network", "", null, ai);
  }
  // The rep may have picked the other AI while this was on its way.
  if (link.ai !== ai) return;
  // Only a real answer proves there is credit again.
  if (!down && link.fault?.kind === "billing") down = link.fault;
  setLink(ai, down ? "down" : "up", down);
}

/** A company server speaks to Claude only. */
const onServer = (ai: AIName) => !!serverStatus?.configured && ai === "claude";

/** Keeps the connection known for as long as the app is open. Mounted once, around every screen. */
export function useKeepConnected() {
  const settings = useSettings();
  const ai = useAIStatus();
  const online = useOnline();
  const latest = useRef(settings);
  latest.current = settings;
  const use = picked(settings).id;
  const on = !!ai?.configured && maySend(settings, use) && online;
  const key = keyFor(settings, use);
  useEffect(() => {
    if (!on) return setLink(use, "unknown");
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait = 10_000;
    const check = async () => {
      clearTimeout(timer);
      if (stopped || document.visibilityState !== "visible" || !latest.current) return;
      await checkLink(latest.current);
      if (stopped) return;
      if (link.state === "up") {
        wait = 10_000;
        timer = setTimeout(check, 10 * 60_000);
      } else if (!NEEDS_SETUP.has(link.fault?.kind ?? "network")) {
        timer = setTimeout(check, wait);
        wait = Math.min(wait * 2, 2 * 60_000);
      }
    };
    void check();
    // iPhone pauses connections in the background, so look again on the way back.
    const back = () => document.visibilityState === "visible" && (link.state !== "up" || Date.now() - link.at > 60_000) && void check();
    // A request that failed says the connection is down before the next check is due.
    const seen = () => link.state === "down" && !NEEDS_SETUP.has(link.fault?.kind ?? "network") && Date.now() - link.at < 50 && (clearTimeout(timer), (timer = setTimeout(check, wait)));
    document.addEventListener("visibilitychange", back);
    watchers.add(seen);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      watchers.delete(seen);
    };
  }, [on, use, key]);
}

export class AIError extends Error {
  constructor(public fault: Fault) {
    super(`${fault.message} ${fault.action}`.trim());
  }
}

/** The last real answer and the last failure of each AI, for the connection status in Settings. */
export interface AILast {
  ok?: AIMeta;
  failed?: { at: string; kind: FaultKind; message: string; requestId: string | null };
}
export const AI_LAST_KEY = "ai:last";
const lastKey = (ai: AIName) => (ai === "claude" ? AI_LAST_KEY : `${AI_LAST_KEY}:${ai}`);

export async function rememberAI(ai: AIName, patch: AILast) {
  const t = db().meta;
  const old = ((await t.get(lastKey(ai)))?.value ?? {}) as AILast;
  await t.put({ key: lastKey(ai), value: { ...old, ...patch } }).catch(() => undefined);
  // It just answered, so there is nothing left to put right.
  if (patch.ok && link.ai === ai) setLink(ai, "up");
}

export function useAILast(): AILast | undefined {
  const ai = useAI().id;
  return useLiveQuery(async () => ((await db().meta.get(lastKey(ai)))?.value ?? {}) as AILast, [ai]);
}

/**
 * Calls an AI task and says who answered. Uses the company server when one is configured;
 * otherwise calls the chosen AI from this device with the user's own key. Enforces explicit consent.
 * It never falls back to local writing or to the other AI: a failure is a failure.
 */
export async function aiCall<T>(path: string, body: unknown, settings: Settings | undefined, signal?: AbortSignal, onStep?: (search: string | null) => void): Promise<{ data: T; meta: AIMeta | null }> {
  const ai = picked(settings).id;
  if (!settings || !maySend(settings, ai)) throw new AIError(fault("consent", "", null, ai));
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new AIError(fault("offline"));
  try {
    const { data, calls } = onServer(ai) ? await viaServer<T>(path, body, settings, signal) : await viaDevice<T>(path, body, settings, signal, onStep);
    const meta = calls.at(-1) ?? null;
    if (meta) await rememberAI(ai, { ok: meta });
    else if (link.ai === ai) setLink(ai, "up");
    return { data, meta };
  } catch (e) {
    const f = (e as { fault?: Fault }).fault ?? fault(e instanceof TypeError ? "network" : e instanceof DOMException && e.name === "AbortError" ? "cancelled" : "other", "", null, ai);
    if (f.kind !== "cancelled") await rememberAI(ai, { failed: { at: new Date().toISOString(), kind: f.kind, message: f.message, requestId: f.requestId } });
    if (LOST.has(f.kind) && link.ai === ai) setLink(ai, "down", f);
    throw new AIError(f);
  }
}

export async function aiFetch<T>(path: string, body: unknown, settings: Settings | undefined): Promise<T> {
  return (await aiCall<T>(path, body, settings)).data;
}

async function viaDevice<T>(path: string, body: unknown, settings: Settings, signal?: AbortSignal, onStep?: (search: string | null) => void) {
  const ai = picked(settings).id;
  if (!keyFor(settings, ai)) throw new AIError(fault("key", "", null, ai));
  const { runDirect } = await import("./ai/direct");
  return runDirect<T>(path, body, settings, signal, onStep);
}

async function viaServer<T>(path: string, body: unknown, settings: Settings, signal?: AbortSignal): Promise<{ data: T; calls: AIMeta[] }> {
  const res = await fetch(withBase(path), {
    method: "POST",
    headers: { "content-type": "application/json", ...(settings.ai.accessToken ? { "x-studio-token": settings.ai.accessToken } : {}) },
    body: JSON.stringify(body),
    signal,
  });
  const j = await res.json().catch(() => null);
  if (!res.ok || j == null) throw new AIError(j?.fault ?? { ...fault("other"), message: j?.error ?? `The server answered with an error (${res.status}).` });
  let calls: AIMeta[] = [];
  try {
    calls = JSON.parse(res.headers.get(AI_META_HEADER) ?? "[]");
  } catch {
    /* an older server does not name its model */
  }
  return { data: j as T, calls };
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function useSeeded() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ensureSeeded()
      .then(() => setReady(true))
      .catch((e) => setError(e instanceof Error ? e.message : "Storage unavailable"));
  }, []);
  return { ready, error };
}

export function relTime(iso: string) {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} hr ago`;
  if (d < 86400 * 7) return `${Math.floor(d / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** iOS share sheet (Save to Files, Mail, AirDrop…) with download fallback. */
export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  downloadBlob(blob, filename);
  return "downloaded";
}

export function safeFileName(s: string) {
  return (s || "Proposal").replace(/[^\w\s.-]+/g, "").trim().replace(/\s+/g, "_").slice(0, 80) || "Proposal";
}
