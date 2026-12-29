"use client";

import { useEffect, useRef } from "react";
import type { EngineState } from "@/lib/client";
import type { PendingTurn } from "@/lib/composer/pending";

/** Keeps the screen on while Claude writes: iPhone drops the connection when the screen locks. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    let lock: Sentinel | null = null;
    let done = false;
    const take = () =>
      nav.wakeLock
        ?.request("screen")
        .then((l) => (done ? void l.release() : (lock = l)))
        .catch(() => {});
    void take();
    // The lock is released when the page is hidden; take it again on return.
    const onVis = () => document.visibilityState === "visible" && void take();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

/** The connection came back: a request it dropped goes out again by itself, once. */
export function useResend(failed: PendingTurn | null, busy: boolean, link: EngineState["link"], send: (t: PendingTurn) => void) {
  const again = useRef(send);
  again.current = send;
  const resent = useRef<string | null>(null);
  useEffect(() => {
    const dropped = !!failed?.fault && !failed.local && ["network", "offline"].includes(failed.fault.kind) && Date.now() - new Date(failed.at).getTime() < 15 * 60_000;
    if (!dropped || busy || link !== "up" || resent.current === failed.turnId) return;
    const t = setTimeout(() => {
      resent.current = failed.turnId;
      again.current(failed);
    }, 1200);
    return () => clearTimeout(t);
  }, [failed, busy, link]);
}
