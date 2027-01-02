"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Sparkles } from "lucide-react";
import { withBase } from "@/lib/base";
import { BUILD_ID } from "@/lib/build";
import type { Flight, FocusProps } from "./StellarPanel";
import "./stellar.css";

// Load the existing research session on demand. It keeps the same provider,
// data store, message composer, retries, stop control and source links.
const prepareSession = () => import("./Intel").then((m) => m.IntelSession);
const Session = dynamic(prepareSession, { ssr: false });
type Sky = {
  resize(w: number, h: number, d: number): void;
  load(): Promise<void>;
  px: number;
  py: number;
  draw(t: number, dt: number, energy: number): void;
};
type Words = {
  start(q: string, a: { title: string; keywords: string[] }): void;
  paint(t: number): void;
  clear(): void;
  resize(w: number, h: number, d: number, f: number): void;
};
type Pass = {
  go(open: boolean, done: () => void, instant: boolean): void;
  running: boolean;
  finish(): void;
  dispose(): void;
};
type Runtime = Window & {
  StarField: new (c: HTMLCanvasElement, p: HTMLImageElement) => Sky;
  WordSequence: new (c: HTMLCanvasElement) => Words;
  DustPass: new (root: HTMLElement, sky: Sky, layer: HTMLElement, update: (u: number, opacity: number) => void) => Pass;
};
let scripts: Promise<void> | undefined;
const load = () =>
  (scripts ??= Promise.all(
    ["sky", "travel"].map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          // With the release in the address, a stored file always belongs to this code.
          script.src = withBase("/stellar/" + name + ".js?v=" + BUILD_ID);
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Motion assets unavailable"));
          document.head.appendChild(script);
        }),
    ),
  ).then(
    () => undefined,
    (e) => {
      // Tried again with the next click, for example once the connection is back.
      scripts = undefined;
      throw e;
    },
  ));
/** The dashboard can't be used while the flight is being prepared. On a stalled connection the assistant opens without one. */
const inTime = (work: Promise<void>) => Promise.race([work, new Promise<void>((_, no) => setTimeout(() => no(new Error("Motion assets are late")), 3000))]);
const sessionKey = withBase("/stellar/active-chat");
type Phase = "home" | "opening" | "desk" | "closing";
const hash = "#pest-intelligence";
const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** This component is mounted by the existing desktop gate on Commercial Home only. */
export function StellarEntry() {
  const [phase, setPhase] = useState<Phase>("home");
  const [paused, setPaused] = useState(false);
  const [route, setRoute] = useState<{ id: string | null; proposal: string | null }>({ id: null, proposal: null });
  // Keep only the opaque conversation ID here. Messages stay in the app's existing store.
  // Prefer this tab's selection, then resume the last chat after the browser is reopened.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(sessionKey) ?? localStorage.getItem(sessionKey);
      const id = saved ?? JSON.parse(sessionStorage.getItem("ps-stellar-session") || "null")?.id;
      if (typeof id === "string" && /^talk_[a-z0-9-]+$/i.test(id)) setRoute({ id, proposal: null });
    } catch {}
  }, []);
  const changeChat: FocusProps["onRoute"] = (id, proposal) => {
    setRoute({ id, proposal });
    try { sessionStorage.setItem(sessionKey, id ?? ""); } catch {}
    try { localStorage.setItem(sessionKey, id ?? ""); } catch {}
  };
  const [ready, readyToUse] = useState(false);
  const [forming, setForming] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    night = useRef<HTMLDivElement>(null),
    art = useRef<HTMLImageElement>(null);
  const stars = useRef<HTMLCanvasElement>(null),
    ink = useRef<HTMLCanvasElement>(null);
  const last = useRef<HTMLElement | null>(null);
  const scene = useRef<{ travel: Pass; sky: Sky; words: Words } | null>(null);
  const sequence = useRef<{ q: string; caption: string; time: number } | null>(null);
  const phaseNow = useRef(phase),
    stop = useRef(paused);
  const active = phase !== "home";
  const commit = (p: Phase) => {
    phaseNow.current = p;
    setPhase(p);
  };
  const togglePause = (v: boolean) => {
    stop.current = v;
    setPaused(v);
    if (v) {
      scene.current?.words.clear();
      sequence.current = null;
      setForming(false);
    }
  };
  const flight = useCallback<Flight>((q, reply) => {
    const s = scene.current;
    if (!s || phaseNow.current !== "desk" || stop.current || quiet()) return;
    if (!q) {
      s.words.clear();
      sequence.current = null;
      setForming(false);
      return;
    }
    const sentence =
      reply
        ?.replace(/[*_#]/g, "")
        .trim()
        .replace(/^(?:\d{1,2}[.)]|[-•])\s+/, "")
        .split(/(?<=[.?!])\s|\n/)[0] || "";
    const caption = sentence.length > 95 ? sentence.slice(0, 95).replace(/\s+\S*$/, "") + "…" : sentence;
    const original = sequence.current;
    const text = Array.from(q.trim()).slice(0, 108).join("");
    if (caption && original?.q !== text) return;
    // A returning caption is always derived from the real saved answer.
    s.words.start(text, { title: caption, keywords: [] });
    sequence.current = { q: text, caption, time: caption ? Math.min(2.4, original?.time ?? 0) : 0 };
    setForming(true);
  }, []);
  const back = useCallback(() => {
    if (phaseNow.current === "closing" || phaseNow.current === "home") return;
    if (location.hash === hash && history.state?.stellar) history.back();
    else {
      if (location.hash === hash) history.replaceState(null, "", location.pathname + location.search);
      commit("closing");
    }
  }, []);
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const pref = () => {
      togglePause(reduced.matches);
      if (reduced.matches) scene.current?.travel.finish();
    };
    pref();
    reduced.addEventListener("change", pref);
    const prewarm = window.setTimeout(() => {
      void prepareSession().catch(() => {});
      void load().catch(() => {});
      const img = new Image();
      img.src = withBase("/stellar/starlight.png");
    }, 400);
    const go = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.shiftKey || e.altKey || e.ctrlKey || phaseNow.current !== "home")
        return;
      const a =
        e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('.psx-shell[data-psx-desktop="dashboard"] a[href]') : null;
      if (!a || a.target || a.origin !== location.origin || a.pathname.replace(/\/$/, "") !== withBase("/intel") || a.search || a.hash)
        return;
      e.preventDefault();
      e.stopPropagation();
      last.current = a;
      history.pushState({ stellar: true }, "", location.pathname + location.search + hash);
      commit("opening");
    };
    const pop = () => {
      if (location.hash === hash && (phaseNow.current === "home" || phaseNow.current === "closing")) commit("opening");
      else if (location.hash !== hash && phaseNow.current !== "home") commit("closing");
    };
    document.addEventListener("click", go, true);
    window.addEventListener("popstate", pop);
    pop();
    return () => {
      clearTimeout(prewarm);
      document.removeEventListener("click", go, true);
      window.removeEventListener("popstate", pop);
      reduced.removeEventListener("change", pref);
    };
  }, []);
  useLayoutEffect(() => {
    if (!active) return;
    const shell = document.querySelector<HTMLElement>('.psx-shell[data-psx-desktop="dashboard"]');
    if (!shell || !root.current) {
      commit("home");
      return;
    }
    const old = document.documentElement.style.overflow,
      inert = shell.inert;
    // Where a scrollbar takes room, its strip belongs to the sky too. The dashboard underneath keeps its width, so nothing in it moves.
    const room = document.documentElement.style.paddingRight;
    const bar = innerWidth - document.documentElement.clientWidth;
    if (bar > 0) document.documentElement.style.paddingRight = bar + "px";
    document.documentElement.style.overflow = "hidden";
    shell.inert = true;
    root.current.focus({ preventScroll: true });
    let live = true,
      raf = 0,
      prev = 0,
      time = 0;
    const kb = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        back();
      }
      if (e.code === "Space" && scene.current?.travel.running) {
        e.preventDefault();
        scene.current.travel.finish();
      }
    };
    const resize = () => {
      if (!root.current || !scene.current) return;
      const { sky, words } = scene.current,
        w = root.current.clientWidth,
        h = root.current.clientHeight;
      sky.resize(w, h, devicePixelRatio);
      words.resize(w, h, devicePixelRatio, Math.min(26, Math.max(19, w * 0.018)));
      sky.draw(time, 0, 0);
    };
    const tick = (now: number) => {
      if (!live || !scene.current) return;
      raf = requestAnimationFrame(tick);
      const delta = prev ? Math.max(0, (now - prev) / 1000) : 0;
      const dt = Math.min(.07, delta);
      prev = now;
      if (phaseNow.current !== "desk" || stop.current || document.hidden || root.current?.querySelector("dialog[open]")) return;
      const { sky, words } = scene.current;
      time += dt;
      const a = sequence.current;
      if (a) {
        const before = a.time;
        a.time += delta * (a.caption ? 1.85 : 1.14);
        if (!a.caption && a.time >= 2.42) {
          // While the provider works, leave just the moving background.
          if (before < 2.42) words.clear();
        } else if (a.caption && a.time >= 4.6) {
          words.clear();
          sequence.current = null;
          setForming(false);
        } else words.paint(a.time);
      }
      sky.draw(time, dt, a?.caption ? 1 : a ? 0.48 : 0);
    };
    const init = async () => {
      await inTime(load());
      if (!live) return;
      const api = window as unknown as Runtime;
      const sky = new api.StarField(stars.current!, art.current!);
      const words = new api.WordSequence(ink.current!);
      const travel = new api.DustPass(shell, sky, root.current!, (progress, opacity) => {
        // Hold black through the React commit that replaces the last WebGL frame.
        if (root.current) root.current.style.backgroundColor = progress === 1 ? "#000" : "transparent";
        if (night.current) night.current.style.opacity = String(opacity);
      });
      scene.current = { travel, sky, words };
      resize();
      await Promise.race([sky.load().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 650))]);
      if (!live) return;
      raf = requestAnimationFrame(tick);
      readyToUse(true);
    };
    void init().catch(() => {
      if (live) {
        scene.current?.travel.dispose();
        scene.current = null;
        readyToUse(true);
      }
    });
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", kb);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", kb);
      scene.current?.travel.dispose();
      scene.current = null;
      sequence.current = null;
      shell.inert = inert;
      document.documentElement.style.overflow = old;
      document.documentElement.style.paddingRight = room;
      if (last.current?.isConnected) last.current.focus({ preventScroll: true });
    };
  }, [active, back]);
  useLayoutEffect(() => {
    if (!ready || phase === "home" || phase === "desk") return;
    const opening = phase === "opening";
    const finish = () => {
      if (opening) {
        commit("desk");
      } else {
        commit("home");
        readyToUse(false);
        setForming(false);
      }
    };
    if (!scene.current) {
      finish();
      return;
    }
    if (!opening && !scene.current.travel.running && night.current?.style.opacity !== "1") {
      finish();
      return;
    }
    scene.current.words.clear();
    sequence.current = null;
    scene.current.travel.go(opening, finish, stop.current);
  }, [phase, ready]);
  const focus: FocusProps = {
    home: back,
    onRoute: changeChat,
    paused,
    toggle: () => togglePause(!paused),
    pulse: flight,
    forming,
    skip: () => flight(""),
  };
  return (
    <>
      <span className="stellar-launch">
        <a href={withBase("/intel")}>
          <Sparkles size={16} />
          Pest Intelligence
        </a>
      </span>
      {active &&
        createPortal(
          <div
            className="stellar-layer"
            data-phase={phase}
            role="dialog"
            aria-modal="true"
            aria-label="Pest Intelligence"
            ref={root}
            tabIndex={-1}
            onPointerMove={(e) => {
              if (scene.current) {
                scene.current.sky.px = 1 - (2 * e.clientX) / innerWidth;
                scene.current.sky.py = 1 - (2 * e.clientY) / innerHeight;
              }
            }}
          >
            <div className="stellar-night" aria-hidden ref={night}>
              <img src={withBase("/stellar/starlight.png")} ref={art} alt="" onError={(e) => void (e.currentTarget.style.visibility = "hidden")} />
              <canvas ref={stars} />
            </div>
            <canvas className="stellar-ink" aria-hidden ref={ink} />
            {phase === "desk" ? (
              <Session params={{ get: (k) => (k === "id" ? route.id : k === "proposal" ? route.proposal : null) }} focus={focus} />
            ) : (
              <span className="sr-only" role="status">
                {phase === "opening" ? "Opening Pest Intelligence" : "Returning to dashboard"}
              </span>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
