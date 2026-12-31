// What the parts of the acceptance run share: the app with Field Intelligence open in it, on a fixed day, with made-up sources.
import { sleep } from "../../maps/stage.mjs";
import { sources, TODAY } from "./sources.mjs";

export * from "../../maps/stage.mjs";
export { FAILS, sources, TODAY } from "./sources.mjs";

/** Noon in Detroit. The clock goes on from there, so nothing that waits is held up. */
const NOON = `${TODAY}T17:00:00.000Z`;
/**
 * Sets the clock of every page and frame of a profile. A later call counts from the next page on.
 * `still` stops it, so that two files made one after the other carry the same time.
 */
export const setClock = (ctx, at = NOON, still = false) =>
  ctx.addInitScript(([to, still]) => {
    const Real = globalThis.__RealDate ?? Date, by = to - Real.now(), now = () => (still ? to : Real.now() + by);
    globalThis.__RealDate = Real;
    globalThis.Date = class extends Real {
      constructor(...a) {
        a.length ? super(...a) : super(now());
      }
      static now() {
        return now();
      }
    };
  }, [Date.parse(at), still]);

/**
 * A fresh profile with the sources in place. `src` is what was asked and what is answered.
 * `real: true` leaves the app's own copies as they are in the build.
 */
export async function visit(profile, { answers, notices, made, real = false, at, ...more } = {}) {
  const src = sources({ answers, notices, made }), s = await profile({ outside: src.outside, ...more });
  await setClock(s.ctx, at);
  if (!real) await s.ctx.route((u) => u.pathname.includes("/field-data/"), src.file);
  const page = await s.page();
  // The browser is told to have no service worker, and says so in a frame that couldn't have one anyway: the Census's.
  const faults = () => s.errors.filter((e) => !/service ?worker.*sandboxed/i.test(e));
  return { ...s, page, more: s.page, src, faults, end: () => s.ctx.close() };
}

/** Opens one of the three tools and waits until it can be used. */
export async function field(v, view = "radar", address = "") {
  await v.page.goto(`${v.base}/field?view=${view}${address ? `&address=${encodeURIComponent(address)}` : ""}`);
  return inside(v.page, view);
}
/** The workspace in its frame. */
export async function inside(page, view) {
  const el = await page.waitForSelector("iframe[src*='intelligence/']", { state: "attached", timeout: 30_000 }), f = await el.contentFrame();
  await f.waitForSelector({ radar: "#leads .lead", site: "#addressForm", field: ".fd .fdTabs" }[view] ?? "#bar .nav button", { timeout: 30_000 });
  const w = {
    f,
    $: (q) => f.locator(q),
    /** The text of a part of the page, in one line. */
    text: async (q = "body") => ((await f.locator(q).first().innerText({ timeout: 4000 }).catch(() => "")) ?? "").replace(/\s+/g, " ").trim(),
    see: (q, ms = 8000) => f.locator(q).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false),
    gone: (q, ms = 8000) => f.locator(q).first().waitFor({ state: "hidden", timeout: ms }).then(() => true, () => false),
    tab: async (to) => {
      await f.locator(`.nav [data-v=${to}]`).click();
      // On a phone the desk may come back with one record open. Its tabs are there then, and hidden.
      await f.waitForSelector({ radar: "#leads .lead", site: "#addressForm", field: ".fd .fdTabs" }[to], { state: "attached" });
    },
  };
  return w;
}
/** Reads until it fits, or gives the last answer. */
export async function until(read, good = Boolean, ms = 10_000) {
  let last;
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (good((last = await Promise.resolve(read()).catch(() => undefined)))) return last;
  return last;
}
/** Waits until nothing on the page moves any more, then takes the whole page. */
export async function still(page) {
  await page.evaluate(async () => (await document.fonts.ready, await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))));
  let last = "";
  for (let n = 0; n < 24; n++, await sleep(150)) {
    const now = await page.evaluate(() => `${document.documentElement.scrollHeight} ${document.images.length} ${document.body.innerText.length} ${document.querySelectorAll("svg.animate-spin, .doc-skeleton").length}`);
    if (now === last && / 0$/.test(now)) break;
    last = now;
  }
  const look = () => page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" });
  let shot = await look();
  for (let n = 0; n < 20; n++) {
    await sleep(120);
    const now = await look();
    if (now.equals(shot)) break;
    shot = now;
  }
  return shot;
}
