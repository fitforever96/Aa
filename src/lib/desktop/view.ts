"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { DesktopSurface } from "@/components/desktop/eligibility";

/** The Commercial proposal the left navigation leads to. */
export interface ActiveProposal {
  id: string;
  name: string;
  /** The quote is settled enough to compare a customer's request with it. */
  negotiable: boolean;
}
/** What the open Commercial screen tells its frame. */
export interface FrameState {
  /** Undefined while it isn't known yet, so the frame stays as it is. */
  at: DesktopSurface | null | undefined;
  active: ActiveProposal | null;
  /** Moves inside the open proposal, so what is on screen is saved first. Null when the screen shows no proposal. */
  go: ((to: DesktopSurface) => void) | null;
}

let frame: FrameState | null = null;
let folded = false;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const tell = () => listeners.forEach((f) => f());

/** Called by the three Commercial pages before the browser paints, so the frame changes in the same picture. */
export function useFrame(at: DesktopSurface | null | undefined, active: ActiveProposal | null, go?: (to: DesktopSurface) => void) {
  const latest = useRef(go);
  latest.current = go;
  const { id = "", name = "", negotiable = false } = active ?? {};
  const inside = !!go;
  useLayoutEffect(() => {
    frame = { at, active: id ? { id, name, negotiable } : null, go: inside ? (to) => latest.current?.(to) : null };
    tell();
    return () => {
      frame = null;
      tell();
    };
  }, [at, id, name, negotiable, inside]);
}
export const useFrameState = () =>
  useSyncExternalStore(
    subscribe,
    () => frame,
    () => null,
  );

/** The left navigation can be folded away. Not remembered: the next start shows it again. */
export const useFolded = () =>
  useSyncExternalStore(
    subscribe,
    () => folded,
    () => false,
  );
export const toggleFolded = () => {
  folded = !folded;
  tell();
};
