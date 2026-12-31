"use client";

import { useSyncExternalStore } from "react";

export const DESKTOP_MEDIA = "(min-width: 1200px) and (hover: hover) and (pointer: fine)";

/** "pages" are the other Commercial pages. They keep their own layout and only get the same navigation. */
const surfaces = ["dashboard", "research", "estimates", "review", "profit", "negotiate", "handoff", "pages"] as const;
export type DesktopSurface = (typeof surfaces)[number];
const allowed: ReadonlySet<string> = new Set(surfaces);

export type DesktopGate = Readonly<{
  enabled: boolean;
  /** Supply the host's verified device class. Width and a mouse alone cannot identify a desktop. */
  device: "desktop" | "tablet" | "phone" | "unknown";
  /** Explicitly map the active host view. Pass null for overlays, Residential and unresolved views. */
  surface: DesktopSurface | null | undefined;
}>;

export function isDesktopEligible(gate: DesktopGate, mediaMatches: boolean): boolean {
  return gate?.enabled === true && gate.device === "desktop" && mediaMatches === true && typeof gate.surface === "string" && allowed.has(gate.surface);
}

function media(): MediaQueryList | undefined {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  return window.matchMedia(DESKTOP_MEDIA);
}

const off = () => false;
const noop = () => {};
const skip = () => noop;
const snapshot = () => media()?.matches === true;

function subscribe(notify: () => void): () => void {
  const query = media();
  if (!query) return noop;
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** Apply the returned flag to a commercial-only wrapper. Keep form and draft state mounted. */
export function useDesktopEligibility(gate: DesktopGate): boolean {
  const candidate = isDesktopEligible(gate, true);
  const matches = useSyncExternalStore(candidate ? subscribe : skip, candidate ? snapshot : off, off);
  return candidate && matches;
}
