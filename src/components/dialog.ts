"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** Open dialogs, top one last. Only the top one answers to the keyboard. */
const stack: symbol[] = [];

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * What every dialog needs: Escape closes it, Tab stays inside, the page behind doesn't scroll, and
 * focus returns to the control that opened it. Focus lands on the panel itself, so opening a dialog
 * on iPhone doesn't bring up the keyboard.
 */
export function useDialog(open: boolean, onClose: () => void, ref: RefObject<HTMLElement | null>) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const me = Symbol("dialog");
    stack.push(me);
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (stack.at(-1) !== me) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
      if (e.key !== "Tab" || !root) return;
      const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
      const at = document.activeElement;
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (!all.length) return e.preventDefault();
      if (at === edge || at === root || !root.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? all.at(-1)! : all[0]).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      stack.splice(stack.indexOf(me), 1);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = scroll;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, ref]);
}

/** How far the on-screen keyboard covers the bottom of the page (iOS doesn't resize the page for it). */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => {
      // Pinch zoom also shrinks the visual viewport; that is not a keyboard.
      const v = vv.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setInset(v > 60 ? v : 0);
    };
    vv.addEventListener("resize", on);
    vv.addEventListener("scroll", on);
    on();
    return () => {
      vv.removeEventListener("resize", on);
      vv.removeEventListener("scroll", on);
    };
  }, []);
  return inset;
}
