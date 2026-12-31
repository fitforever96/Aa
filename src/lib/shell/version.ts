import { withBase } from "../base";

/**
 * A new version of the app is stored beside the one in use, by a second service worker, and then the two change places.
 * In that moment some browsers leave a request waiting for good: a page that is just being opened, or a worker that is
 * just being started. So they change places only when the rep does nothing, or when they tapped Update and wait for it.
 */
const CALM_MS = 2_500;
const LONGEST_MS = 20_000;
const TAKE_OVER = { type: "take-over" };

const stored = (next: ServiceWorker | null | undefined, then: () => void) => {
  if (!next) return;
  if (next.state === "installed") then();
  else if (next.state === "installing") next.addEventListener("statechange", () => next.state === "installed" && then(), { once: true });
};

/** Stores this version for use without internet, and lets it take over in a calm moment. */
export async function keepVersion(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register(withBase("/sw.js"), { scope: withBase("/") });
  let touched = Date.now();
  for (const n of ["pointerdown", "keydown", "wheel", "touchmove"]) window.addEventListener(n, () => void (touched = Date.now()), { capture: true, passive: true });
  const whenCalm = (next: ServiceWorker) => {
    const t = setInterval(() => {
      if (next.state !== "installed") return clearInterval(t);
      if (document.readyState !== "complete" || Date.now() - touched < CALM_MS) return;
      next.postMessage(TAKE_OVER);
      clearInterval(t);
    }, 250);
  };
  const watch = (next: ServiceWorker | null) => stored(next, () => whenCalm(next!));
  watch(reg.waiting);
  watch(reg.installing);
  reg.addEventListener("updatefound", () => watch(reg.installing));

  // Hand already-loaded scripts, styles and fonts to the worker so the app opens offline.
  const ready = await navigator.serviceWorker.ready;
  ready.active?.postMessage({ type: "cache-urls", urls: [window.location.href, ...performance.getEntriesByType("resource").map((e) => e.name)] });
}

/** After a tap on Update: the new version is stored completely, takes over, and only then the page opens again. Nobody waits longer than twenty seconds. */
export async function openNewVersion(): Promise<void> {
  const change = (async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
    const next = reg?.installing ?? reg?.waiting;
    if (!next) return;
    const there = new Promise<void>((done) => next.addEventListener("statechange", () => /^(?:activated|redundant)$/.test(next.state) && done()));
    stored(next, () => next.postMessage(TAKE_OVER));
    if (!/^(?:activated|redundant)$/.test(next.state)) await there;
  })().catch(() => undefined);
  await Promise.race([change, new Promise((done) => setTimeout(done, LONGEST_MS))]);
  location.reload();
}
