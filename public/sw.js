/* Orkin Proposal Studio service worker — offline app shell. API routes are never cached. */
// scripts/stamp-sw.cjs fills in the release and its files after the static build.
const BUILD = "dev";
const FILES = [];
// Field Intelligence: its page and the dated records are stored with the app, its outlines and map pictures when it is first opened.
const FIELD = [];
const FIELD_LATER = [];
const VERSION = `ops-${BUILD}`;
// Works at the domain root or under a sub-path (e.g. GitHub Pages /Aa/).
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const SHELL = ["/", "/new", "/compose", "/intel", "/residential", "/proposal", "/estimates", "/maps", "/field", "/library", "/import", "/knowledge", "/settings", "/manifest.webmanifest", "/pdf.worker.6.2.108.min.mjs", "/sounds/intro-reveal-strings.mp3"].map((p) => BASE + p);
// The map editor: one page, and two parts it fetches when they are needed. maps/build.mjs writes them.
const EDITOR = ["/map-editor/index.html", "/map-editor/pdf.js", "/map-editor/plan.js"].map((p) => BASE + p);
const NO_EDITOR = '<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;display:grid;place-items:center;height:100vh;background:#0a0a0c;color:#f5f5f7;font:16px/1.5 sans-serif"><p style="max-width:320px;padding:24px;text-align:center">The map editor isn\'t on this device yet. Connect to the internet once, then open the map again.</p>';
// Behind this empty page the app itself says that the workspace isn't on the device yet.
const NO_FIELD = '<!doctype html><meta name="color-scheme" content="dark"><title>Field Intelligence</title><body style="background:#0b0b0d">';
// The stars behind Pest Intelligence on a computer. Stored when they are first used, so a phone never loads them. A new picture needs a new name.
const SKY = "/stellar/starlight.png";
/** A file with its content in its name never changes, so a stored one is right for every release. */
const FIXED = /[.-][0-9a-f]{8,}\.\w+$/;
const FONTS = ["roboto-condensed-latin-400-normal.woff", "roboto-condensed-latin-500-normal.woff", "roboto-condensed-latin-700-normal.woff", "roboto-condensed-latin-800-normal.woff", "lato-latin-400-normal.woff", "lato-latin-400-italic.woff", "lato-latin-700-normal.woff", "lato-latin-900-normal.woff"].map((f) => `${BASE}/fonts/${f}`);

self.addEventListener("install", (e) => {
  const field = FIELD.map((f) => BASE + f);
  const fresh = [...SHELL, ...EDITOR, ...FONTS, ...field.filter((f) => !FIXED.test(f))].map((u) => new Request(u, { cache: "reload" }));
  const fixed = [...FILES.map((f) => BASE + f), ...field.filter((f) => FIXED.test(f))];
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => Promise.all([...[...fresh, ...fixed].map((u) => c.add(u).catch(() => null)), ...[...FIELD_LATER, SKY].map((f) => keep(c, BASE + f))]))
      // Beside a version in use this one waits until the page says that nothing is going on (src/lib/shell/version.ts).
      .then(() => (self.registration.active ? undefined : self.skipWaiting())),
  );
});

// The files of the release before this one stay: a window that is still open from it needs them until the rep taps Update.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => keys.filter((k) => k.startsWith("ops-") && k !== VERSION))
      .then((old) => Promise.all(old.slice(0, -1).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** What was loaded once goes along to the new release, so it isn't loaded again. */
const keep = (c, key) => caches.match(key).then((old) => old && c.put(key, old)).catch(() => null);

/** What this release stored comes first, then what the last one left. */
const find = (req) => caches.open(VERSION).then((c) => c.match(req)).then((hit) => hit || caches.match(req));
/** The copy is made before the page reads the answer. Afterwards it can't be copied any more. */
const store = (key, res) => {
  if (!res.ok) return res;
  const copy = res.clone();
  void caches.open(VERSION).then((c) => c.put(key, copy)).catch(() => null);
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith(BASE + "/api/")) return;
  const rel = url.pathname.slice(BASE.length);

  // These carry their version in the name, so a stored one is always right, also one from the last release.
  if (rel.startsWith("/_next/static/") || rel.startsWith("/pdf.worker.")) {
    e.respondWith(find(req).then((hit) => (hit ? hit : fetch(req).then((res) => store(req, res)))));
    return;
  }

  // The motion scripts carry their release in the address.
  if (rel.startsWith("/stellar/")) {
    e.respondWith(find(req).then((hit) => hit || fetch(req).then((res) => store(req, res))));
    return;
  }

  // Fonts, icons, sounds: what this release stored, then the network.
  if (rel.startsWith("/fonts/") || rel.startsWith("/icons/") || rel.startsWith("/sounds/")) {
    e.respondWith(
      caches
        .open(VERSION)
        .then((c) => c.match(req))
        .then((hit) => hit || fetch(req).then((res) => store(req, res)).catch(() => caches.match(req).then((old) => old || Response.error()))),
    );
    return;
  }

  // The map editor belongs to its release: what was stored with it, then the network, then what the last release left.
  // Never a page of the app instead, which would open inside the editor's frame.
  if (rel.startsWith("/map-editor/")) {
    const page = !rel.endsWith(".js");
    const key = BASE + (page ? "/map-editor/index.html" : rel);
    e.respondWith(
      caches
        .open(VERSION)
        .then((c) => c.match(key))
        .then((hit) => hit || fetch(key, { cache: "no-cache" }).then((res) => store(key, res)).catch(() => caches.match(key).then((old) => old || (page ? new Response(NO_EDITOR, { headers: { "Content-Type": "text/html" } }) : Response.error())))),
    );
    return;
  }

  // Field Intelligence, the same way. What it loads when somebody opens it is kept from then on.
  if (rel.startsWith("/intelligence/")) {
    const page = /\/(?:index\.html)?$/.test(rel);
    const key = BASE + (page ? "/intelligence/index.html" : rel);
    const load = () => fetch(key, { cache: "no-cache" }).then((res) => store(key, res));
    const last = () => caches.match(key);
    e.respondWith(
      caches
        .open(VERSION)
        .then((c) => c.match(key))
        .then((hit) => hit || (FIXED.test(rel) ? last().then((old) => (old ? store(key, old) : load())) : load().catch(() => last().then((old) => old || Promise.reject()))))
        .catch(() => (page ? new Response(NO_FIELD, { headers: { "Content-Type": "text/html" } }) : Response.error())),
    );
    return;
  }

  // Dated copies of agency files: the newest one there is, and without internet the last one that was read.
  if (rel.startsWith("/field-data/")) {
    e.respondWith(FIXED.test(rel) ? find(req).then((hit) => hit || fetch(req).then((res) => store(req, res))) : fetch(req).then((res) => store(req, res)).catch(() => find(req).then((hit) => hit || Response.error())));
    return;
  }

  // Pages: network-first, fall back to cached page (query strings ignored so /proposal?id=… works offline).
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => store(url.pathname, res)).catch(() => find(url.pathname).then((hit) => hit || find(BASE + "/"))));
    return;
  }

  // Other same-origin GETs (RSC payloads etc.): network, then cache.
  e.respondWith(
    fetch(req)
      .then((res) => (rel.startsWith("/_next/") ? store(req, res) : res))
      .catch(() => find(req).then((hit) => hit || Response.error())),
  );
});

// The page sends the same-origin assets it already loaded (before this worker controlled it) so they work offline.
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "take-over") return void self.skipWaiting();
  if (!e.data || e.data.type !== "cache-urls" || !Array.isArray(e.data.urls)) return;
  const urls = e.data.urls.filter((u) => {
    try {
      const x = new URL(u);
      // Field Intelligence has its own rule above. Asked for here, its page would be stored a second time under another name.
      return x.origin === self.location.origin && !["/api/", "/intelligence/", "/field-data/"].some((p) => x.pathname.startsWith(BASE + p));
    } catch {
      return false;
    }
  });
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(urls.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => null)))));
});
