// What the parts of the acceptance run share: the built app under /Aa/, a browser, made-up proposals and a list of checks.
import http from "node:http";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const playwright = createRequire(import.meta.url)("playwright");
export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const { devices } = playwright;
export const arg = (name, fallback = "") => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
/** The build with maps, the build with the switch off, and where pictures and files go. */
export const ON = resolve(arg("on", "out"));
export const OFF = arg("off") ? resolve(arg("off")) : "";
/** The release that is out there now, to update from it. */
export const LIVE = arg("live") ? resolve(arg("live")) : "";
/** The number of a build is the only thing that always differs between two of them, so it reads the same here. */
export const sameNumber = (root) => {
  const { build } = JSON.parse(readFileSync(join(root, "build.json"), "utf8"));
  return (text) => text.replaceAll(build, "same".padEnd(build.length, "0"));
};
export const OUT = resolve(arg("out", "map-report"));
mkdirSync(OUT, { recursive: true });
/** --loud also names what passes, with the time. */
const LOUD = process.argv.includes("--loud");

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const flat = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// ─────────────────────────── The built app ───────────────────────────

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".txt": "text/plain", ".woff": "font/woff", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };
/**
 * Serves one build under /Aa/ like GitHub Pages does. `edit` changes the text of a file on its way out.
 * down() takes the whole server away, which is what no connection looks like to a page and to its worker.
 * use() puts another build at the same address, which is what a release looks like.
 */
export async function serve(first, edit = (text) => text) {
  const built = (at) => {
    if (!existsSync(join(at, "build.json"))) throw new Error(`There is no build in ${at}. Make one with scripts/build-pages.sh.`);
    return at;
  };
  let root = built(first);
  const asked = [], lines = new Set();
  const answer = (q, r) => {
    const at = decodeURIComponent(new URL(q.url, "http://x").pathname);
    asked.push(at);
    if (!at.startsWith("/Aa")) return r.writeHead(404).end();
    let f = join(root, at.slice(3) || "/");
    if (f.endsWith("/")) f += "index.html";
    if (!existsSync(f) || statSync(f).isDirectory()) f += ".html";
    if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404, { "content-type": "text/html" }).end(readFileSync(join(root, "404.html")));
    const body = readFileSync(f), text = /\.(?:js|html|txt|json|css)$/.test(f);
    r.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }).end(text ? edit(body.toString("utf8")) : body);
  };
  let server, port = 0;
  const up = () =>
    new Promise((ok) => {
      server = http.createServer(answer).listen(port, "127.0.0.1", () => ((port = server.address().port), ok()));
      server.on("connection", (s) => (lines.add(s), s.on("close", () => lines.delete(s))));
    });
  const down = () => new Promise((ok) => (server.close(ok), lines.forEach((s) => s.destroy())));
  await up();
  return { base: `http://localhost:${port}/Aa`, asked, up, down, use: (at) => (root = built(at)) };
}

// ─────────────────────────── Browsers ───────────────────────────

const bare = ({ defaultBrowserType: _, ...d }) => d;
export const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  notebook: { viewport: { width: 1366, height: 768 } },
  "touch laptop": { viewport: { width: 1366, height: 768 }, hasTouch: true },
  iphone: bare(devices["iPhone 14"]),
  "iphone sideways": bare(devices["iPhone 14 landscape"]),
  ipad: bare(devices["iPad Pro 11"]),
  "ipad sideways": bare(devices["iPad Pro 11 landscape"]),
};
/** Safari's engine: its program is in WEBKIT when it isn't where Playwright looks. */
export const launch = (engine) => (engine === "webkit" ? playwright.webkit.launch({ executablePath: process.env.WEBKIT || undefined }) : playwright.chromium.launch());

/**
 * A fresh profile. Nothing leaves this machine: whatever isn't for the app itself goes to `outside`, which answers
 * like the AI does or doesn't answer at all, and is written down either way.
 */
export async function profile(browser, site, { size = "desktop", worker = false, calm = true, outside } = {}) {
  const ctx = await browser.newContext({ ...SIZES[size], acceptDownloads: true, locale: "en-US", timezoneId: "America/Detroit", colorScheme: "dark", reducedMotion: calm ? "reduce" : "no-preference", serviceWorkers: worker ? "allow" : "block" });
  ctx.setDefaultTimeout(12_000);
  const errors = [], sent = [];
  await ctx.addInitScript(() => {
    try {
      sessionStorage.setItem("ops-intro-seen", "1");
    } catch {
      /* a frame without storage */
    }
  });
  const { host } = new URL(site.base);
  await ctx.route(
    // What a page starts from its own memory has no host. It goes nowhere.
    (u) => u.host !== host && !/^(?:blob|data):$/.test(u.protocol),
    async (route) => {
      const q = route.request();
      if (q.method() === "POST") sent.push({ url: q.url(), body: q.postData() ?? "" });
      await (outside ?? ((r) => r.abort()))(route, q);
    },
  );
  const page = async () => {
    const p = await ctx.newPage();
    // Safari's engine calls it an access error when a page that was fetched ahead is cut off by going somewhere else.
    p.on("pageerror", (e) => !(/due to access control checks/.test(e.message) && e.message.includes(`${host}/Aa/`)) && errors.push(e.message));
    p.on("dialog", (d) => void d.accept().catch(() => {}));
    return p;
  };
  return { ctx, page, errors, sent, base: site.base };
}

// ─────────────────────────── What is stored ───────────────────────────

const STORE = "orkin-proposal-studio";
/** One step in the storage of the page, closed again whatever happens. An open connection would keep the app waiting. */
const inStore = (page, how) =>
  page.evaluate(
    ([name, { table, id, rows, gone }]) =>
      new Promise((ok, no) => {
        const r = indexedDB.open(name);
        r.onerror = () => no(r.error);
        r.onsuccess = () => {
          const d = r.result, end = (f) => (v) => (d.close(), f(v));
          try {
            const t = d.transaction(table, rows || gone ? "readwrite" : "readonly"), s = t.objectStore(table);
            t.onerror = () => end(no)(t.error);
            if (gone) s.delete(gone);
            rows?.forEach((x) => s.put(x));
            if (rows || gone) return void (t.oncomplete = () => end(ok)(null));
            const q = id ? s.get(id) : s.getAll();
            q.onsuccess = () => end(ok)(q.result ?? null);
          } catch (e) {
            end(no)(e);
          }
        };
      }),
    [STORE, how],
  );
/** All records of a table, or the one with this id. Works on any page of the app, also on one without its code. */
export const stored = (page, table, id) => inStore(page, { table, id });
export const put = (page, table, rows) => inStore(page, { table, rows });
export const remove = (page, table, id) => inStore(page, { table, gone: id });
/** A page of the app's own address without any of its code: nothing on it answers a change of the storage. */
export const quiet = (page, base) => page.goto(`${base}/build.json`);

let ready;
/** The proposals of made.ts, made once for a run. */
export const made = () => structuredClone((ready ??= JSON.parse(execFileSync(process.execPath, [createRequire(import.meta.url).resolve("tsx/cli"), "scripts/maps/made.ts"], { cwd: ROOT, maxBuffer: 64e6 }).toString())));
/** Starts the app once, so its storage exists, and puts these proposals in it. */
export async function seed(page, base, rows = made(), more = {}) {
  await page.goto(`${base}/`);
  await page.waitForFunction(() => document.querySelector("nav, aside"));
  // Only once the app has made it. Whoever opens it first makes it, and an empty one would stop the app.
  await page.waitForFunction(async (name) => (await indexedDB.databases()).some((d) => d.name === name && d.version > 1), STORE, { timeout: 30_000 });
  for (const end = Date.now() + 15_000; Date.now() < end && !(await stored(page, "settings").catch(() => [])).length; ) await sleep(100);
  await quiet(page, base);
  await put(page, "proposals", rows);
  for (const [table, list] of Object.entries(more)) await put(page, table, list);
}

/**
 * How far two pictures of the same screen are apart. The browser paints soft edges in pieces, and now and then a few of their
 * points come out one shade of 255 different. Nobody sees that, so up to two shades count as the same.
 */
export async function apart(page, one, two) {
  if (one.equals(two)) return "";
  const r = await page.evaluate(
    async (list) => {
      const [a, b] = await Promise.all(list.map(async (x) => createImageBitmap(await (await fetch(`data:image/png;base64,${x}`)).blob())));
      if (a.width !== b.width || a.height !== b.height) return `${a.width} × ${a.height} and ${b.width} × ${b.height}`;
      const [p, q] = [a, b].map((x) => { const c = new OffscreenCanvas(x.width, x.height).getContext("2d"); c.drawImage(x, 0, 0); return c.getImageData(0, 0, x.width, x.height).data; });
      let n = 0, most = 0;
      for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) (n++, (most = Math.max(most, Math.abs(p[i] - q[i]))));
      return most > 2 ? `${n} values differ, by up to ${most} of 255` : "";
    },
    [one, two].map((x) => x.toString("base64")),
  );
  return r;
}

// ─────────────────────────── Checks ───────────────────────────

/** A list of checks. What fails is printed at once, with a picture of what was on the screen. */
export function checks(part, where) {
  const list = [], began = Date.now();
  let look = null;
  const t = {
    part,
    where,
    list,
    /** The page a picture is taken of. */
    watch: (page) => (look = page),
    async ok(name, good, detail = "") {
      list.push({ part, where, name, good: !!good, ...(good ? {} : { detail: flat(detail).slice(0, 500) }) });
      if (LOUD) console.log(`  ${((Date.now() - began) / 1000).toFixed(1)} s ${good ? "✓" : "…"} ${name}`);
      if (good) return true;
      const n = list.filter((x) => !x.good).length;
      console.log(`  ✗ ${name}${detail !== "" ? ` | ${flat(detail).slice(0, 400)}` : ""}`);
      await look?.screenshot({ path: join(OUT, `${part}-${where.replace(/\W+/g, "-")}-${n}.png`) }).catch(() => {});
      return false;
    },
    /** Waits until something reads as expected. */
    async reads(name, read, want, ms = 6000) {
      let last = "";
      const fits = (v) => (typeof want === "function" ? want(v) : want instanceof RegExp ? want.test(v) : v === want);
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
        last = await Promise.resolve(read()).catch((e) => `(${e.message.split("\n")[0]})`);
        if (fits(last)) return t.ok(name, true);
      }
      return t.ok(name, false, `expected ${want instanceof Function ? "something else" : want}, got: ${typeof last === "string" ? last : JSON.stringify(last)}`);
    },
    picture: (name, page = look) => page.screenshot({ path: join(OUT, `${part}-${where.replace(/\W+/g, "-")}-${name}.png`) }).catch(() => {}),
  };
  return t;
}
