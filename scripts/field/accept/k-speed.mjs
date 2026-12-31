// How fast it is on a slow phone, and that nobody pays for it on another page.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ON, OUT, sleep, visit } from "./stage.mjs";

const PAGES = [["Home", ""], ["New", "new"], ["Conversation", "compose"], ["Pest Intelligence", "intel"], ["Residential", "residential"], ["Library", "library"], ["Knowledge", "knowledge"], ["Estimates", "estimates"], ["Placement maps", "maps"], ["Settings", "settings"]];
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

export default async function run(t, { profile }) {
  // ── Other pages
  let v = await visit(profile);
  t.watch(v.page);
  const extra = [];
  for (const [name, path] of PAGES) {
    const got = [], note = (q) => got.push(new URL(q.url()).pathname);
    v.page.on("request", note);
    await v.page.goto(`${v.base}/${path}`);
    await v.page.waitForLoadState("networkidle").catch(() => {});
    await sleep(300);
    v.page.off("request", note);
    // Settings show the days of the copies, so they read the list of them, two kilobytes.
    const ours = got.filter((x) => /\/intelligence\//.test(x) || (/\/field-data\//.test(x) && !(name === "Settings" && x.endsWith("index.json"))));
    if (ours.length || v.src.asked.length) extra.push(`${name}: ${ours.join(" ")} ${v.src.asked.map((a) => a.name).join(" ")}`);
  }
  await t.ok("No other page loads the workspace, its records or a source", !extra.length, extra.join(" | "));
  const page = readFileSync(join(ON, "intelligence/index.html")).length;
  await t.ok("The workspace itself is one page of less than 700 KB before it is packed for the way", page < 700_000, `${Math.round(page / 1024)} KB`);
  await v.end();

  // ── A phone whose processor is four times slower
  const runs = [];
  for (let n = 0; n < 3; n++) {
    v = await visit(profile, { size: "iphone", calm: false });
    t.watch(v.page);
    await v.page.goto(`${v.base}/`);
    const cdp = await v.ctx.newCDPSession(v.page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const from = Date.now();
    await v.page.goto(`${v.base}/field?view=radar`, { waitUntil: "commit" });
    const f = await (await v.page.waitForSelector("iframe[src*='intelligence/']", { state: "attached", timeout: 30_000 })).contentFrame();
    await f.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length, null, { timeout: 30_000 });
    const paint = Date.now() - from;
    const used = await f.waitForFunction(() => document.querySelectorAll("#leads .lead").length > 5 && document.querySelectorAll("#map .psGeoPin").length > 3 && performance.now(), null, { timeout: 30_000 });
    const usable = Date.now() - from, own = await f.evaluate(() => Math.round(performance.getEntriesByName("first-contentful-paint")[0].startTime)), ready = Math.round(await used.jsonValue());
    await sleep(1500);
    // A finger moves the map for a second and a half, and every picture is timed.
    const pane = await f.locator("#map").boundingBox(), x = pane.x + pane.width * 0.45, y = pane.y + pane.height * 0.25;
    await f.evaluate(() => { globalThis.times = []; let last = performance.now(); const tick = (now) => { times.push(now - last); last = now; globalThis.going !== false && requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    for (let i = 1; i <= 90; i++) (await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + Math.sin(i / 9) * 70, y: y + Math.cos(i / 11) * 24, id: 1 }] }), await sleep(8));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const times = await f.evaluate(() => ((globalThis.going = false), times.slice(2)));
    runs.push({ paint, usable, own, ready, frame: +middle(times).toFixed(1), smooth: Math.round((100 * times.filter((x) => x < 25).length) / times.length), pictures: times.length });
    await v.end();
  }
  writeFileSync(`${OUT}/k-speed.json`, JSON.stringify(runs, null, 1));
  console.log(`  A phone four times slower: ${runs.map((r) => `after the tap ${r.paint} ms to the first picture and ${r.usable} ms to list and map, of that the workspace itself ${r.own} and ${r.ready} ms, ${r.frame} ms a picture, ${r.smooth}% in time`).join(" | ")}`);
  // The way to the page is the app's own start. What the workspace adds to it is judged here.
  await t.ok("The workspace shows its first picture within two and a half seconds of its start", middle(runs.map((r) => r.own)) < 2500, runs.map((r) => r.own).join());
  await t.ok("and its list and map can be used within four", middle(runs.map((r) => r.ready)) < 4000, runs.map((r) => r.ready).join());
  await t.ok("The map moves with 60 pictures a second, half of them no later than that", middle(runs.map((r) => r.frame)) <= 17.5, runs.map((r) => r.frame).join());
  await t.ok("and at least eight of ten pictures come in time", middle(runs.map((r) => r.smooth)) >= 80, runs.map((r) => r.smooth).join());
}
