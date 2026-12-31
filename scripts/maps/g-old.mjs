// A proposal without maps is what it was, everything works without a connection, and the switch hides the whole feature.
import { readFileSync, writeFileSync } from "node:fs";
import { apart, flat, LIVE, made, OFF, ON, OUT, put, sameNumber, seed, serve, sleep, stored } from "./stage.mjs";
import { openMap, until } from "./map.mjs";
import { download } from "./paper.mjs";

const NOW = new Date("2026-12-30T20:30:00.000Z");
/** What the feature adds to a screen. Taken away, the rest has to be the same picture. */
const ADDED = '[data-testid="maps"], a[href$="/maps"] { display: none !important }';
const STEPS = ["Customer", "Services", "Scope", "Equipment", "Labor", "Pricing", "Document", "Review"];
const SCREENS = [["Home", ""], ["New", "new"], ["Conversation", "compose"], ["Pest Intelligence", "intel"], ["Library", "library"], ["Knowledge", "knowledge"], ["Estimates", "estimates"], ["Import", "import"], ["Settings", "settings"], ...STEPS.map((s, i) => [s, `proposal?id=diner&step=${i}`])];
const MAP = { version: 1, id: "m1", title: "Birch Street Diner", area: "Kitchen", width: 40, depth: 30, angle: -16, pitch: 52, demo: false, verified: true, scope: "", source: "Manual", assumptions: [], objects: [{ id: "w", kind: "wall", label: "", x: 20, y: 1, w: 30, d: 0.4, angle: 0 }], pins: [{ id: "p", type: "Monitor", where: "Under the sink", note: "", group: "", x: 10, y: 5 }] };

/** Waits until nothing on the page moves any more, then takes the whole page. */
async function still(page) {
  await page.evaluate(async () => (await document.fonts.ready, await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))));
  // The row of steps was scrolled to the current one when the page opened, on one of the two before its font was there.
  await page.evaluate(() => void document.querySelector(".step-on")?.scrollIntoView({ inline: "center", block: "nearest" }));
  let last = "";
  for (let n = 0; n < 24; n++, await sleep(180)) {
    const now = await page.evaluate(() => `${document.documentElement.scrollHeight} ${document.images.length} ${document.body.innerText.length} ${document.querySelectorAll("svg.animate-spin, .doc-skeleton").length}`);
    if (now === last && / 0$/.test(now)) break;
    last = now;
  }
  // A row that is still gliding into place changes nothing of the above, only the picture.
  const look = () => page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" });
  let shot = await look();
  for (let n = 0; n < 20; n++) {
    await sleep(150);
    const now = await look();
    if (now.equals(shot)) break;
    shot = now;
  }
  return shot;
}

export default async function run(t, { profileAt }) {
  if (!OFF) throw new Error("This part needs --off=FOLDER, a build made with NEXT_PUBLIC_PLACEMENT_MAPS=off.");
  const rows = made();

  // ── Files and screens of proposals without maps, with the feature and without it
  const [on, off] = [await serve(ON, sameNumber(ON)), await serve(OFF, sameNumber(OFF))];
  for (const size of ["desktop", "iphone"]) {
    const two = [];
    for (const site of [on, off]) {
      const s = await profileAt(site, { size }), page = await s.page();
      await page.clock.setFixedTime(NOW);
      await seed(page, s.base, rows);
      two.push({ s, page, on: site === on });
    }
    const [a, b] = two, where = size === "desktop" ? "a computer" : "an iPhone";
    t.watch(a.page);
    if (size === "desktop")
      for (const { id, document: d } of rows) {
        const files = [];
        for (const x of two) {
          await x.page.goto(`${x.s.base}/proposal?id=${id}&step=7`);
          files.push(await download(x.page, `g-${id}-${x.on ? "on" : "off"}`));
        }
        await t.ok(`The PDF of ${id} (${d.options.layout}) is the same file, byte for byte`, files[0].bytes.equals(files[1].bytes) && files[0].called === files[1].called, `${files[0].bytes.length} and ${files[1].bytes.length} bytes`);
        await t.ok(`and nothing about maps is written into ${id}`, !("placementMaps" in (await stored(a.page, "proposals", id))));
      }
    const other = [];
    for (const [name, path] of SCREENS.filter(([n]) => size === "desktop" || ["Home", "Equipment", "Pricing", "Review", "Library"].includes(n))) {
      for (const x of two) {
        await x.page.goto(`${x.s.base}/${path}`);
        if (x.on) await x.page.addStyleTag({ content: ADDED });
        if (name === "Review") await until(() => x.page.getByRole("button", { name: "Download PDF" }).first().isEnabled({ timeout: 3000 }), Boolean, 60_000);
      }
      // One of the two may be a moment behind, so what differs is looked at again after a while.
      let shots = [], far = "?";
      for (let n = 0; n < 4 && far; n++) {
        if (n) await sleep(700 * n);
        shots = [await still(a.page), await still(b.page)];
        far = await apart(b.page, ...shots);
      }
      if (!far) continue;
      other.push(`${name} (${far})`);
      shots.forEach((x, i) => writeFileSync(`${OUT}/g-${size}-${name}-${i ? "off" : "on"}.png`, x));
    }
    await t.ok(`Every screen on ${where} looks the same apart from the ways to the maps`, !other.length, other.join(", "));
    await t.ok(`No errors on these pages (${size})`, !a.s.errors.length && !b.s.errors.length, [...a.s.errors, ...b.s.errors].join(" | "));
    if (size === "desktop") {
      // A map that came and went leaves nothing behind.
      await a.page.goto(`${a.s.base}/build.json`);
      await put(a.page, "proposals", [{ ...rows[0], placementMaps: [MAP] }]);
      await a.page.goto(`${a.s.base}/proposal?id=diner&step=7`);
      await a.page.getByRole("button", { name: /^Remove the map/ }).click();
      await until(() => stored(a.page, "proposals", "diner"), (p) => !p.placementMaps?.length);
      await a.page.reload();
      const clean = await download(a.page, "g-diner-removed"), first = readFileSync(`${OUT}/g-diner-off.pdf`);
      await t.ok("After a map was removed the PDF is the first file again, byte for byte", clean.bytes.equals(first), `${clean.bytes.length} and ${first.length} bytes`);
    }
    for (const x of two) await x.s.ctx.close();
  }
  await on.down();
  await off.down();

  // ── The switch is off
  const site = await serve(OFF), s = await profileAt(site, {}), page = await s.page();
  t.watch(page);
  await seed(page, s.base, rows.map((p) => (p.id === "diner" ? { ...p, placementMaps: [MAP] } : p)));
  const ways = [];
  for (const [name, path] of SCREENS) {
    await page.goto(`${s.base}/${path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
    const seen = await page.evaluate(() => [/placement maps?|create map|edit map|new map/i.exec(document.body.innerText)?.[0], document.querySelector('a[href$="/maps"], [data-testid="maps"]') && "a way to it"].filter(Boolean).join(", "));
    if (seen) ways.push(`${name}: ${seen}`);
  }
  await t.ok("Switched off, no screen shows a way to the maps", !ways.length, ways.join(" | "));
  await page.goto(`${s.base}/maps`);
  await t.reads("An old link to the maps says that they are switched off", async () => flat(await page.locator("body").innerText()), /switched off/i);
  await page.goto(`${s.base}/proposal?id=diner&step=3&map=new`);
  await sleep(1500);
  await t.ok("An old link into the editor opens nothing", !(await page.locator("iframe").count()));
  await page.goto(`${s.base}/proposal?id=diner&step=7`);
  const bare = await download(page, "g-switched-off");
  await t.ok("The PDF of a proposal with a map has no map pages", !bare.maps.length && !bare.text.join(" ").includes("Under the sink"), bare.maps.length);
  await page.goto(`${s.base}/proposal?id=diner&step=0`);
  await page.getByLabel("Contact", { exact: true }).fill("Morgan Casey");
  await page.getByLabel("Contact", { exact: true }).blur();
  const kept = await until(() => stored(page, "proposals", "diner"), (p) => p.customer.contactName === "Morgan Casey");
  await t.ok("A change made meanwhile keeps the saved map", JSON.stringify(kept.placementMaps) === JSON.stringify([MAP]));
  site.use(ON);
  await page.goto(`${s.base}/proposal?id=diner&step=7`);
  const back = await download(page, "g-switched-on-again");
  await t.ok("Switched on again the map is back, in the PDF as well", back.maps.some((p) => p.text.includes("Under the sink")), back.maps.length);
  await s.ctx.close();
  await site.down();

  // ── No connection, after nothing but one visit
  const net = await serve(ON), w = await profileAt(net, { worker: true }), o = await w.page();
  t.watch(o);
  await seed(o, w.base, rows);
  await o.goto(`${w.base}/`);
  await o.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
  const parts = ["index.html", "pdf.js", "plan.js"].map((f) => `/Aa/map-editor/${f}`);
  const inStore = () => o.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  const all = (await until(inStore, (l) => [...parts, "/Aa/maps"].every((f) => l.includes(f)), 30_000)) ?? [];
  await t.ok("One visit stores the editor and all its parts", parts.every((f) => all.includes(f)), all.filter((x) => /map/.test(x)).join(", "));
  await net.down();
  await w.ctx.setOffline(true);
  const e = await openMap(o, w.base, "works", { step: 7 });
  await e.sketch("Blank 60 by 40 ft\noutline 1,1 59,1 59,39 1,39\nrow of 3 monitors from 5,3 to 40,3");
  await e.act("tab", "output").click();
  await e.act("pdf").click();
  await e.act("download").waitFor({ timeout: 20_000 });
  await t.ok("Without a connection the editor makes a PDF of the map alone", true);
  await o.keyboard.press("Escape");
  await e.attach();
  await e.gone();
  // The editor goes a moment before its address does. Nobody reloads within that moment.
  await o.waitForFunction(() => !/[?&]map=/.test(location.search), null, { timeout: 10_000 });
  await o.reload();
  await t.reads("After a reload without a connection the map is there", () => o.getByTestId("maps").innerText(), /3 points/, 15_000);
  const alone = await download(o, "g-offline");
  await t.ok("and the customer's PDF has it", alone.maps.length > 0 && alone.own > 0, alone.maps.length);
  // A page of that PDF as a plan to trace: the editor's reader for PDFs has to be stored as well.
  await o.getByRole("button", { name: "Add another map" }).click();
  await e.ready();
  const [chooser] = await Promise.all([o.waitForEvent("filechooser"), e.act("traceNew").click()]);
  await chooser.setFiles(alone.file);
  await e.act("readPage").click();
  await e.dialog.waitFor({ state: "hidden" });
  await t.ok("Without a connection a page of a PDF can be traced", (await e.act("closewall").count()) > 0, await e.said());
  await e.act("exit").click();
  if (await e.act("leaveLost").isVisible().catch(() => false)) await e.act("leaveLost").click();
  await e.gone();
  await o.goto(`${w.base}/maps`);
  await t.reads("The page with all maps opens without a connection too", async () => flat(await o.locator("body").innerText()), /Meridian Works/);
  await t.ok("No errors without a connection", !w.errors.length, w.errors.join(" | "));
  await w.ctx.close();

  // ── From the release that is out now
  if (!LIVE) return console.log("  Not looked at: the update from the release that is out now. It needs its files in --live=FOLDER.");
  const live = await serve(LIVE), c = await profileAt(live, { worker: true }), p = await c.page();
  t.watch(p);
  await seed(p, c.base, rows);
  await p.goto(`${c.base}/proposal?id=diner&step=7`);
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
  const old = await download(p, "g-live");
  live.use(ON);
  await p.reload();
  await p.goto(`${c.base}/proposal?id=diner&step=7`);
  await t.reads("Somebody with the app of today gets the maps after a reload", () => p.getByTestId("maps").innerText(), /Create map/, 20_000);
  const now = await download(p, "g-live-updated");
  await t.ok("Their proposal still makes the same pages", JSON.stringify(now.text) === JSON.stringify(old.text), `page ${now.text.findIndex((x, i) => x !== old.text[i]) + 1}`);
  await t.ok("and its services and prices are stored as they were", JSON.stringify((await stored(p, "proposals", "diner")).programs) === JSON.stringify(rows[0].programs));
  const m = await openMap(p, c.base, "diner", { step: 7 });
  await m.sketch("Blank 60 by 40 ft\noutline 1,1 59,1 59,39 1,39\nadd monitor at 5,5");
  await m.attach();
  await m.gone();
  await t.ok("The first map after the update is saved", (await until(() => stored(p, "proposals", "diner"), (x) => x.placementMaps?.length === 1)).placementMaps?.length === 1);
  await t.ok("No errors after the update", !c.errors.length, c.errors.join(" | "));
  await c.ctx.close();
  await live.down();
}
