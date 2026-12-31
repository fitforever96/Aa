"use client";

import dynamic from "next/dynamic";
import { PREVIEW } from "@/lib/preview";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { haptic } from "@/lib/motion";
import { playUi, prepareUiSounds, type UiSound } from "@/lib/chime";
import { BookOpen, Calculator, FolderOpen, Home, Plus, Radar, Settings as Cog, WifiOff } from "lucide-react";
import { ToastProvider } from "./Toast";
import { useKeepConnected, useOnline, useSeeded, useSettings, useAI } from "@/lib/client";
import { Wordmark } from "../ui";
import { withBase } from "@/lib/base";
import { Intro } from "./Intro";
import { ResidentialIcon } from "../residential/ResidentialIcon";
import { BUILD_ID } from "@/lib/build";
import "../field/hold";
import { Rail } from "../desktop/Rail";
import { nameOf } from "../desktop/Frame";
import { useDesktopLook } from "../desktop/useDesktopLook";
import type { DesktopSurface } from "../desktop/eligibility";
import { useFolded, useFrameState } from "@/lib/desktop/view";
import { useWorkspace } from "@/lib/desktop/workspace";
import { openQuestion } from "@/lib/quote/understood";
import { Spinner } from "@/components/ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: Home },
  { href: "/estimates", label: "Estimates", icon: Calculator },
  { href: "/compose", label: "New", icon: Plus, primary: true },
  // The phone's bar is full; there it opens from the home screen.
  { href: "/intel", label: "Pest Intelligence", icon: Radar, wide: true },
  { href: "/residential", label: "Residential", icon: ResidentialIcon, wide: true },
  { href: "/library", label: "Library", icon: FolderOpen },
  { href: "/knowledge", label: "Knowledge", icon: BookOpen },
];

/** How deep a screen sits: going deeper slides in from the right, going back from the left. */
function depth(path: string) {
  if (path === "/") return 0;
  if (path.startsWith("/proposal")) return 2;
  return 1;
}

function active(path: string, href: string) {
  if (href === "/") return path === "/";
  if (href === "/library") return path.startsWith("/library") || path.startsWith("/proposal") || path.startsWith("/import");
  return path.startsWith(href);
}

/** Commercial pages without a desktop frame of their own. Residential isn't one of them. */
const PAGES = /^\/(?:compose|library|knowledge|settings|import|new|quick|field|maps)(?:\/|$)/;

/** One entry of the side navigation. */
const sideLink = (n: (typeof NAV)[number], path: string) => (
  <Link key={n.href} href={n.href} className={clsx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition", active(path, n.href) ? "bg-surface2 text-ink" : "text-ink2 hover:bg-surface2/60 hover:text-ink")}>
    <n.icon size={18} className={active(path, n.href) ? "text-red" : ""} /> {n.label}
  </Link>
);

const PreviewNote = PREVIEW ? dynamic(() => import("./PreviewNote"), { ssr: false }) : null;
const NotInPreview = PREVIEW ? dynamic(() => import("./PreviewNote").then((m) => m.NotInPreview), { ssr: false }) : null;

export function AppShell({ children }: { children: ReactNode }) {
  const AI = useAI().name;
  const path = usePathname() || "/";
  const { ready, error } = useSeeded();
  const settings = useSettings();
  const online = useOnline();
  useKeepConnected();
  const [entered, setEntered] = useState(false);
  const prevPath = useRef(path);
  const poppedBack = useRef(false);
  const [dir, setDir] = useState<"forward" | "back" | "same">("same");
  // Seven Commercial screens have their own desktop frame, and the other Commercial pages share its navigation. Residential keeps this one.
  const frame = useFrameState();
  const folded = useFolded();
  const lastSurface = useRef<DesktopSurface | null>(null);
  // While a proposal opens, the frame stays the way it was until the proposal says what it shows.
  const surface = path === "/" ? "dashboard" : path === "/intel" ? "research" : path === "/estimates" ? "estimates" : path !== "/proposal" ? (PAGES.test(path) ? "pages" : null) : frame?.at === undefined ? (lastSurface.current ?? "pages") : (frame.at ?? "pages");
  lastSurface.current = surface;
  const wide = useDesktopLook(surface);
  const desk = wide && surface !== "pages" ? surface : null;
  const current = useWorkspace(wide);
  const rail = wide && surface && (
    <Rail
      at={surface}
      path={path}
      frame={frame}
      current={current ? { id: current.id, name: nameOf(current), negotiable: !openQuestion(current)?.blocking } : null}
      residential={sideLink(
        NAV.find((n) => n.href === "/residential")!,
        path,
      )}
      name={settings?.profile.name ?? ""}
      title={settings?.profile.title ?? ""}
    />
  );

  useEffect(() => {
    const onPop = () => (poppedBack.current = true);
    // A short vibration on primary actions where the device supports it (Android).
    const onDown = (e: PointerEvent) => (e.target as HTMLElement | null)?.closest?.(".btn-primary") && haptic();
    // High-tech interface clicks: one listener classifies every tap.
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest || el.closest("input, textarea, select, [data-silent]")) return;
      let kind: UiSound | null = null;
      if (el.closest('nav[aria-label="Primary"] a, aside nav a')) kind = "nav";
      else if (el.closest(".btn-primary")) kind = "confirm";
      else if (el.closest('[role="tab"], [role="radio"], [role="switch"], .chip')) kind = "toggle";
      else if (el.closest("button, a, .card")) kind = "tick";
      if (kind) playUi(kind);
    };
    const idle = setTimeout(() => void prepareUiSounds(), 1500);
    window.addEventListener("popstate", onPop);
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("click", onClick, { capture: true, passive: true });
    return () => {
      clearTimeout(idle);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (prevPath.current === path) return;
    const a = depth(prevPath.current);
    const b = depth(path);
    setDir(poppedBack.current || b < a ? "back" : b > a ? "forward" : "same");
    poppedBack.current = false;
    prevPath.current = path;
  }, [path]);
  const onIntroExit = useCallback(() => setEntered(true), []);

  // Dark mode only: clear the light-theme preference older versions may have stored.
  useEffect(() => {
    try {
      localStorage.removeItem("ops-theme");
    } catch {}
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production" && !PREVIEW) {
      navigator.serviceWorker
        .register(withBase("/sw.js"), { scope: withBase("/") })
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          // Hand already-loaded scripts, styles and fonts to the worker so the app opens offline.
          const urls = [window.location.href, ...performance.getEntriesByType("resource").map((e) => e.name)];
          reg.active?.postMessage({ type: "cache-urls", urls });
        })
        .catch(() => {});
    }
  }, []);

  return (
    <ToastProvider>
      <Intro ready={ready} error={error} onExit={onIntroExit} />
      {PreviewNote ? <PreviewNote /> : <UpdateBanner />}
      {/* Faint HUD grid behind every screen. */}
      <div className="hud-backdrop pointer-events-none fixed inset-0 -z-10" aria-hidden />
      <div className={clsx(desk ? "psx-shell" : "lg:pl-[232px]", desk && folded && "psx-folded", entered && "app-enter")} {...(desk ? { "data-psx-desktop": desk } : {})}>
        {desk ? (
          rail
        ) : rail ? (
          <div data-psx-desktop="pages">{rail}</div>
        ) : (
          <aside className="pt-safe fixed inset-y-0 left-0 z-40 hidden w-[232px] flex-col border-r hairline bg-surface/60 px-3 pb-4 backdrop-blur-xl lg:flex">
            <div className="px-3 pb-6 pt-6">
              <Wordmark size={28} />
              <div className="mt-1 text-[11px] font-semibold uppercase tracking-[0.28em] text-ink3">Proposal Studio</div>
            </div>
            <Link href="/compose" className="btn-primary mb-4 w-full">
              <Plus size={18} /> New Proposal
            </Link>
            <nav className="flex flex-col gap-0.5">
              {NAV.filter((n) => !n.primary).map((n) => sideLink(n, path))}
              <Link href="/settings" className={clsx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition", path.startsWith("/settings") ? "bg-surface2 text-ink" : "text-ink2 hover:bg-surface2/60 hover:text-ink")}>
                <Cog size={18} className={path.startsWith("/settings") ? "text-red" : ""} /> Settings
              </Link>
            </nav>
            <div className="mt-auto px-3 text-[12px] leading-snug text-ink3">
              {settings?.profile.name}
              <br />
              {settings?.profile.title}
            </div>
          </aside>
        )}
        {!online && (
          <div className={clsx("pt-safe fixed inset-x-0 top-0 z-[70] flex justify-center", !path.startsWith("/residential") && "field-offline pointer-events-none")}>
            <div className="mt-1 flex items-center gap-1.5 rounded-full bg-surface3 px-3 py-1 text-[12px] font-medium text-warn shadow-lg ring-1 ring-warn/40">
              <WifiOff size={13} /> No internet. {AI} reconnects on its own.
            </div>
          </div>
        )}
        {ready ? (
          <div key={path} className={clsx(dir === "forward" ? "page-forward" : dir === "back" ? "page-back" : "page-enter", desk && "psx-body")}>
            {NotInPreview && path.startsWith("/residential") ? <NotInPreview /> : children}
          </div>
        ) : null}
      </div>
      {/* Conversations have their own dock at the bottom, like a messaging app. */}
      <nav className={clsx("pb-safe fixed inset-x-0 bottom-0 z-40 border-t hairline bg-bg/85 backdrop-blur-xl lg:hidden", /^\/(compose|intel|residential)/.test(path) && "hidden")} aria-label="Primary">
        <div className="mx-auto flex max-w-xl items-stretch justify-around px-2 pt-1.5">
          {NAV.filter((n) => !n.wide).map((n) =>
            n.primary ? (
              <Link key={n.href} href={n.href} className="-mt-0.5 flex flex-col items-center px-2" aria-label="New proposal">
                <span className="cta-sheen flex h-11 w-11 items-center justify-center rounded-2xl bg-red text-white shadow-lg shadow-red/30 transition active:scale-90">
                  <Plus size={24} strokeWidth={2.4} />
                </span>
              </Link>
            ) : (
              <Link key={n.href} href={n.href} className={clsx("relative flex min-w-[58px] flex-col items-center gap-0.5 px-1 py-1 text-[10.5px] font-medium", active(path, n.href) ? "text-ink" : "text-ink3")}>
                {active(path, n.href) && <span key={path} className="hud-tab-line absolute -top-1.5 h-[2px] w-6 rounded-full bg-red" />}
                <n.icon key={active(path, n.href) ? "on" : "off"} size={22} className={active(path, n.href) ? "tab-pop text-red" : "transition-colors"} strokeWidth={active(path, n.href) ? 2.2 : 1.8} />
                {n.label}
              </Link>
            ),
          )}
        </div>
      </nav>
    </ToastProvider>
  );
}

/** Tells you when a newer version has been published, so fixes reach the phone without guesswork. */
/** Stores the new version completely and only then opens it, so that nothing changes under a page in use. Nobody waits longer than twenty seconds. */
async function takeOver() {
  const enough = new Promise<void>((done) => setTimeout(done, 20_000));
  const stored = (async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
    const next = reg?.installing ?? reg?.waiting;
    if (next && next.state !== "activated") await new Promise<void>((done) => next.addEventListener("statechange", () => /^(?:activated|redundant)$/.test(next.state) && done()));
  })().catch(() => undefined);
  await Promise.race([stored, enough]);
  location.reload();
}

function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (BUILD_ID === "dev") return;
    const check = () =>
      fetch(withBase("/build.json"), { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { build?: string } | null) => j?.build && j.build !== BUILD_ID && setReady(true))
        .catch(() => {});
    void check();
    const onVis = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(check, 10 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(t);
    };
  }, []);
  if (!ready) return null;
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center px-4">
      <div className="hud-toast pointer-events-auto relative mt-2 flex items-center gap-3 overflow-hidden rounded-xl border border-white/10 bg-surface/95 py-2 pl-4 pr-2 shadow-2xl backdrop-blur-xl before:bg-ok">
        <span className="text-[13px] font-medium" aria-live="polite">{busy ? "Getting the new version" : "A new version is ready"}</span>
        <button
          className="btn-primary btn-sm"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void takeOver();
          }}
        >
          {busy ? <Spinner size={14} /> : "Update"}
        </button>
      </div>
    </div>
  );
}
