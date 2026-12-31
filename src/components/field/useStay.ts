"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { holdBack } from "./hold";

/**
 * Asks before the rep leaves this page while something on it isn't saved. It covers the app's own links, Back and
 * Forward, and closing or reloading the window. Moving inside the page is never held up.
 */
export function useStay(on: boolean) {
  const [go, setGo] = useState<(() => void) | null>(null);
  const agreed = useRef(false);
  const here = useRef<{ state: unknown; href: string } | null>(null);
  // Back has already changed the address when it is noticed, so this one is kept to return to.
  useEffect(() => {
    here.current = { state: window.history.state, href: window.location.href };
  });

  useEffect(() => {
    if (!on) return setGo(null);
    const { pathname } = window.location;
    const link = (e: MouseEvent) => {
      if (agreed.current || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname === pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setGo(() => () => a.click());
    };
    const back = (e: PopStateEvent) => {
      if (agreed.current || window.location.pathname === pathname || !here.current) return;
      // The app's router doesn't hear of it, so the page stays as it is.
      e.stopImmediatePropagation();
      window.history.pushState(here.current.state, "", here.current.href);
      setGo(() => () => window.history.back());
    };
    const close = (e: BeforeUnloadEvent) => {
      if (!agreed.current) e.preventDefault();
    };
    document.addEventListener("click", link, true);
    const release = holdBack(back);
    window.addEventListener("beforeunload", close);
    return () => {
      document.removeEventListener("click", link, true);
      release();
      window.removeEventListener("beforeunload", close);
    };
  }, [on]);

  return {
    asking: !!go,
    /** Asks first when there is something to lose, and goes at once when there isn't. */
    ask: useCallback((next: () => void) => (on ? setGo(() => next) : next()), [on]),
    stay: useCallback(() => setGo(null), []),
    leave: useCallback(() => {
      agreed.current = true;
      setTimeout(() => (agreed.current = false), 1500);
      setGo(null);
      go?.();
    }, [go]),
  };
}
