"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { deviceClass } from "@/lib/desktop/device";
import { DESKTOP_REFRESH } from "@/lib/desktop/flag";

type Host = HTMLDivElement & { typing?: HTMLElement | null };

/**
 * A window can be made wider or narrower while something is being typed. On a computer, a part with
 * fields is made once and only moved between the two looks, so its text, the cursor and a request
 * that is under way all stay. On every other device this is null, and the part stands where it always did.
 */
export function useHost(): Host | null {
  const [host] = useState<Host | null>(() => {
    if (!DESKTOP_REFRESH || typeof document === "undefined" || deviceClass() !== "desktop") return null;
    const el: Host = document.createElement("div");
    el.addEventListener("focusin", (e) => (el.typing = e.target as HTMLElement));
    // Leaving the field on purpose. When the part is moved, it isn't in the page at this moment.
    el.addEventListener("focusout", () => setTimeout(() => el.isConnected && !el.contains(document.activeElement) && (el.typing = null), 50));
    return el;
  });
  return host;
}

/** The place to show the part, and the part itself, which has to be rendered at the same spot in both looks. */
export function keep(host: Host | null, part: ReactNode): [shown: ReactNode, kept: ReactNode] {
  if (!host) return [part, null];
  return [part ? <Slot host={host} /> : null, createPortal(part, host)];
}

/** What a field is called, to find it again when the other look has made it anew. */
const called = (e: Element) => e.getAttribute("aria-label") ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.id;

function Slot({ host }: { host: Host }) {
  const here = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const was = host.typing;
    here.current!.appendChild(host);
    if (!was || (document.activeElement && document.activeElement !== document.body)) return;
    const field = was.isConnected ? was : [...host.querySelectorAll<HTMLElement>(was.tagName)].find((e) => called(e) && called(e) === called(was));
    field?.focus({ preventScroll: true });
    // A field that was made anew starts at the front. Number fields have no cursor to set.
    if (field && field !== was && "setSelectionRange" in field && (was as HTMLInputElement).selectionStart != null)
      try {
        (field as HTMLInputElement).setSelectionRange((was as HTMLInputElement).selectionStart, (was as HTMLInputElement).selectionEnd);
      } catch {}
  }, [host]);
  return <div ref={here} className="min-w-0" />;
}
