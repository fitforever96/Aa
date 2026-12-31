// Opportunity Radar: the list, the map and the card say the same, whatever chose it. Search, filters, saved, export, reports, and scans that go wrong.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FAILS, field, inside, ON, sleep, until, visit } from "./stage.mjs";

export const engines = ["chromium", "webkit"];
const built = (name) => JSON.parse(readFileSync(join(ON, "intelligence", readdirSync(join(ON, "intelligence")).find((f) => f.startsWith(`${name}.`))), "utf8"));

export default async function run(t, { engine, profile }) {
  const touch = engine === "webkit", v = await visit(profile, { size: touch ? "iphone" : "desktop" });
  t.watch(v.page);
  let w = await field(v, "radar");
  const press = (q) => (touch ? w.$(q).first().tap() : w.$(q).first().click());
  const state = () =>
    w.f.evaluate(() => {
      const on = document.querySelector("#leads .lead.on"), pin = [...document.querySelectorAll("#map .psGeoPin[aria-pressed=true]")];
      return { row: on?.querySelector(".rowBtn > div > b")?.textContent ?? "", marked: document.querySelectorAll("#leads .lead.on").length, card: document.querySelector("#detail h2")?.textContent ?? "", pin: pin.map((p) => p.getAttribute("aria-label")).join(" | "), pins: pin.length };
    });
  const agree = async (how, name = "") => {
    const s = await until(state, (x) => x.row && x.row === x.card && (!name || x.card === name) && x.pin.includes(x.card), 5000);
    return t.ok(`${how}: the list, the card and the map show the same one`, s.marked === 1 && s.row === s.card && s.pins === 1 && s.pin.includes(s.card) && (!name || s.card === name), JSON.stringify({ ...s, name }));
  };

  // ── Chosen in the list, on the map, with the keyboard
  await agree("When it opens");
  const all = Number(await w.text("#cnt")), leads = built("records").filter((l) => l.date >= "2026-10-03").length;
  await t.ok("The captured list is there with its day, and nothing was asked", all > 100 && /captured dec 31, 2026/i.test(await w.text(".head")) && v.src.asked.every((a) => a.name === "tile"), `${all} of ${leads}: ${await w.text(".head")}`);
  const nth = await w.f.$$eval("#leads .lead", (l) => l.slice(0, 6).map((x) => x.querySelector(".rowBtn > div > b").textContent));
  await w.$("#leads .lead .rowBtn").nth(3)[touch ? "tap" : "click"]();
  await agree("Chosen in the list", nth[3]);
  // One that stands alone on the map: a tap on its symbol.
  const alone = async () => w.f.evaluate(() => {
    const pane = document.querySelector("#map").getBoundingClientRect(), low = document.querySelector("#feed").getBoundingClientRect();
    for (const p of document.querySelectorAll("#map .psGeoPin[aria-pressed=false]")) {
      const r = p.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (!r.width || x < pane.x + 30 || x > pane.right - 80 || y < pane.y + 80 || y > pane.bottom - 60 || document.elementFromPoint(x, y) !== p || /\d+ (?:locations|opportunities|places|at|here)|^\d+/i.test(p.getAttribute("aria-label"))) continue;
      if (low.width < 500 || y < low.y - 10) return { x, y, says: p.getAttribute("aria-label") };
    }
    return null;
  });
  const spot = await until(alone, Boolean, 4000), at = await v.page.locator("iframe[src*='intelligence/']").boundingBox();
  if (spot) {
    await (touch ? v.page.touchscreen.tap(at.x + spot.x, at.y + spot.y) : v.page.mouse.click(at.x + spot.x, at.y + spot.y));
    await until(async () => spot.says.includes((await state()).card), Boolean, 4000);
    await agree(`Chosen on the map with ${touch ? "a finger" : "the mouse"} (${spot.says.slice(0, 40)})`);
  } else await t.ok("A symbol on the map can be chosen", false, "none stands alone");
  if (!touch) {
    await w.$("#leads .lead .rowBtn").first().focus();
    await v.page.keyboard.press("ArrowDown");
    await v.page.keyboard.press("ArrowDown");
    await agree("With the arrow keys in the list", nth[2]);
    await t.ok("The keyboard stays in the list", await w.f.evaluate(() => document.activeElement.classList.contains("rowBtn")));
    await w.$("#map .psGeo").focus();
    const before = await w.f.evaluate(() => JSON.stringify(FieldWorkspace.radar.camera()));
    await v.page.keyboard.press("ArrowLeft");
    await v.page.keyboard.press("+");
    await sleep(700);
    await t.ok("Arrows and plus move the map from the keyboard", (await w.f.evaluate(() => JSON.stringify(FieldWorkspace.radar.camera()))) !== before);
    await v.page.keyboard.press("Home");
    await v.page.keyboard.press("Tab");
    const named = await w.f.evaluate(() => document.activeElement.getAttribute("aria-label") ?? "");
    await t.ok("Every symbol can be reached and says its name", named.length > 3, named);
  }

  // ── Search, filters, saved
  const count = async () => Number(await w.text("#cnt")), rows = () => w.f.$$eval("#leads .lead", (l) => l.map((x) => ({ id: x.dataset.id, name: x.querySelector(".rowBtn > div > b").textContent, what: x.querySelector(".mtype")?.textContent, score: Number(x.querySelector(".ring b")?.textContent) })));
  await w.$("#filter").fill("8101 Greenfield");
  await t.reads("An address in the search leaves the one", async () => `${await count()} ${(await rows()).map((r) => r.name)}`, "1 C.F. Burger Creamery");
  await agree("and it is chosen everywhere", "C.F. Burger Creamery");
  await w.$("#filter").fill("48228");
  const zip = await until(rows, (r) => r.length > 1), records = built("records");
  await t.ok("A ZIP finds what is in that ZIP and nothing else", zip.length > 0 && zip.every((r) => /48228/.test(records.find((l) => l.id === r.id)?.address ?? "48228")), zip.map((r) => r.name).join(", "));
  await w.$("#filter").fill("zzzz nobody");
  await t.reads("Words nobody has give no row and a way on", () => w.text("#leads"), /Nothing here with these words/);
  await w.$("#filter").fill("");
  await t.reads("Emptied, everything is back", count, all);
  await press("#tabs [data-v=priority]");
  const high = await rows();
  await t.ok("High priority are exactly those with 85 and more", high.length > 0 && high.every((r) => r.score >= 85), JSON.stringify(high.slice(0, 4)));
  const sums = [];
  // On a phone the number stands in the row, and the card has no button for it.
  for (const r of touch ? [] : high.slice(0, 2)) {
    await press(`#leads [data-id="${r.id}"] .rowBtn`);
    await until(async () => (await state()).card === r.name, Boolean, 4000);
    await press("#detail [data-a=score]");
    const parts = [...(await w.text("#modal")).matchAll(/(Timing|Potential value|Service fit) (\d+) of 100 · counts (\d+)%/g)].map((m) => [Number(m[2]), Number(m[3])]);
    sums.push([r.score, Math.round(parts.reduce((n, [x, share]) => n + (x * share) / 100, 0)), parts.length]);
    await press("#modal [data-a=close]");
  }
  if (!touch) await t.ok("How ranking works gives the three parts, and they add up to the number", sums.every(([a, b, n]) => a === b && n === 3), JSON.stringify(sums));
  await press("#tabs [data-v=all]");
  await press("[data-a=filters]");
  await w.$("#kind").selectOption("inspection");
  await w.$("#sort").selectOption("date");
  await press("#filters [type=submit]");
  const kind = await until(rows, (r) => r.length < all);
  await t.ok("A type filters the list", kind.length > 0 && kind.every((r) => r.what === "Health inspections"), JSON.stringify(kind.slice(0, 3)));
  await t.ok("What is filtered stands there with a cross", /Health inspections/.test(await w.text("#chips")) && /Newest first/.test(await w.text("#chips")), await w.text("#chips"));
  const [csv] = await Promise.all([v.page.waitForEvent("download"), press("[data-a=csv]")]), text = readFileSync(await csv.path(), "utf8").replace(/^\uFEFF/, ""), lines = text.split("\r\n").filter(Boolean);
  await t.ok("The export has the filtered rows, no more and no less", lines.length === kind.length + 1, `${lines.length - 1} of ${kind.length}`);
  await t.ok("with source, date, area and its basis in columns", /^"Rank","Opportunity"/.test(lines[0]) && ["Record date", "Floor or tenant sq ft", "Area basis", "Sources"].every((c) => lines[0].includes(c)) && lines.slice(1).every((l) => l.includes("https://")), lines[0]);
  await t.ok("Its name carries the day of the records", /2026-12-31\.csv$/.test(csv.suggestedFilename()), csv.suggestedFilename());
  for (const k of ["category", "lens"]) if (await w.$(`#chips [data-v=${k}]`).count()) await press(`#chips [data-v=${k}]`);
  await t.reads("The crosses take the filters away", count, all);
  const saved = (await rows())[1];
  await press(`#leads [data-a=pin][data-v="${saved.id}"]`);
  await press("#tabs [data-v=saved]");
  await t.reads("A pinned one is under Saved", async () => (await rows()).map((r) => r.name).join(), saved.name);
  await v.page.reload();
  w = await inside(v.page, "radar");
  await press("#tabs [data-v=saved]");
  await t.reads("and still there after a reload", async () => (await rows()).map((r) => r.name).join(), saved.name);
  await press(`#leads [data-a=pin][data-v="${saved.id}"]`);
  await t.reads("Taken out, the list says how to save", () => w.text("#leads"), /Nothing saved yet/);

  // ── Reports: the same places as on the desk, the same one chosen
  await press("#tabs [data-v=reports]");
  await until(() => w.$("#leads .lead.place").count());
  await t.ok("Reports of the captured day are said to be from that day", /Dec 31, 2026/.test(await w.text(".head")), await w.text(".head"));
  await press("#chips [data-v=repeatSanitation]");
  await t.reads("Repeated sanitation shows 15 of them here too", count, 15);
  const place = (await rows())[2];
  await press(`#leads [data-id="${place.id}"] .rowBtn`);
  await t.reads("The card shows that place", async () => (await state()).card, place.name);
  await press("#detail [data-a=placeDesk]");
  await w.see("#fdRight h2");
  const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  await t.reads("Agency history opens the very same place on the desk", async () => plain(await w.text("#fdRight h2")), plain(place.name));
  await press("#fdRight [data-fd=brief]");
  await w.see("#overview h2");
  await t.ok("Open site brief from there shows it again", plain(await w.text("#overview h2")) === plain(place.name), await w.text("#overview h2"));
  await w.tab("radar");
  // By now the desk may have found more in the city, so there can be more than the 15 of the captured day.
  await t.reads("Back on the Radar it is still chosen, with its filter", async () => `${(await state()).card} ${(await count()) >= 15} ${await w.$("#chips [data-v=repeatSanitation]").getAttribute("aria-pressed")}`, `${place.name} true true`);
  // What the desk has found today is on the map as well.
  await w.tab("field");
  // Whoever came to the desk with one place in mind keeps the dated list until they ask for the new one.
  if (await w.$(".fdBack").isVisible().catch(() => false)) await press(".fdBack");
  await until(async () => /Detroit as of/.test(await w.text("#fdFrom")) || (await w.$("[data-fd=live]").count()), Boolean, 15_000);
  if (await w.$("[data-fd=live]").count()) await press("[data-fd=live]");
  await until(() => w.text("#fdFrom"), (x) => /Detroit as of/.test(x), 8000);
  await w.tab("radar");
  await press("#tabs [data-v=reports]");
  if (await w.$("#chips [data-v=all]").count()) await press("#chips [data-v=all]");
  const here = await until(rows, (r) => r?.some((x) => /birch street diner/i.test(x.name)), 5000);
  await t.ok("The Reports of the Radar are the results of the desk, not another list", here.some((r) => /birch street diner/i.test(r.name)), `${here.length} places, the first: ${here.slice(0, 3).map((r) => r.name).join(", ")}`);

  // ── A scan
  await press("#tabs [data-v=all]");
  const scan = async () => ((await w.$("[data-a=hideScan]").count()) && (await press("[data-a=hideScan]")), press(".head [data-a=scan]"));
  let go;
  v.src.set("sales", () => new Promise((r) => (go = () => r({ features: [] }))));
  await scan();
  await t.reads("A scan says how each source is doing", () => w.text("#scan"), /Scanning Detroit, MI.*Building permits 2.*Property sales Checking/, 12_000);
  await press("#scan [data-a=stopScan]");
  await t.ok("Cancelled, the list is the one of Dec 31 again", (await count()) === all && /captured dec 31/i.test(await w.text(".head")), `${await count()} ${await w.text(".head")}`);
  go?.();
  await sleep(400);
  await t.ok("and a late answer changes nothing", (await count()) === all);
  for (const n of ["permits", "food-1"]) v.src.set(n);
  v.src.set("sales", FAILS);
  await scan();
  await t.reads("One source fails: the others count, and what it said before stays with its own day", () => w.text("#scan"), /Property sales did not answer\..*from Dec 31, 2026 stay in the list/, 15_000);
  await t.ok("The new records are there with the time of the scan", /Scanned Dec 31, \d+:\d\d PM/.test(await w.text(".head")) && (await rows()).some((r) => /1200 QUARRY RD/i.test(r.name)), await w.text(".head"));
  await t.ok("and the sales of before are still in the list", (await rows()).some((r) => r.what === "Property sales"));
  // A federal bid comes from the dated copy, whatever the scan's own time is.
  await w.$("#filter").fill("Pest Control Services");
  await until(async () => (await rows()).some((r) => r.what === "Public bids"), Boolean, 4000);
  await press("#leads .lead .rowBtn");
  await press("#detail .ia [data-a=record]");
  const bid = `${await w.text("#detail")} ${await w.text("#modal")}`;
  await press("#modal [data-a=close]");
  await t.ok("A federal bid says that it is from a copy and of what day", /copy[^.]{0,30}Dec 31, 2026/i.test(bid), bid.slice(0, 500));
  await w.$("#filter").fill("");
  await sleep(300);
  const mark = await w.text("#scan");
  await t.ok("New ones are counted since the day before", /\d+ new/.test(mark) && /since Dec 31/.test(mark), mark);
  // After a scan the reports are still those of the captured day or of the desk. The screen has to say of which day.
  v.src.set("sales");
  await v.page.reload();
  w = await inside(v.page, "radar");
  await t.ok("The last scan is there after a reload, with its time", /Scanned Dec 31/.test(await w.text(".head")), await w.text(".head"));
  await press("#tabs [data-v=reports]");
  await until(() => w.$("#leads .lead.place").count());
  const where = `${await w.text(".head")} ${await w.text("#chips")} ${await w.text("#detail")} ${await w.text("#foot")}`;
  await t.ok("Reports from the captured day aren't shown under the time of a scan", !/Scanned/.test(where) || /captured Dec 31, 2026|records of Dec 31, 2026|CMS copy/i.test(where), where);

  // ── Another place: nothing of Detroit stands under its name
  await press("#tabs [data-v=all]");
  await press(".head [data-a=settings]");
  await w.$("#area").fill("Toledo, OH");
  await press("#setup button[value=free]");
  await t.reads("Elsewhere the free scan has federal bids only", async () => `${await w.text(".head")} ${(await rows()).map((r) => `${r.name} (${r.what})`).join()}`, /Toledo, OH.*Pest Control Services, Toledo \(Public bids\)/, 15_000);
  await press("#tabs [data-v=reports]");
  await sleep(300);
  await t.ok("and no report of Detroit is listed under Toledo", (await w.$("#leads .lead.place").count()) === 0, `${await w.$("#leads .lead.place").count()} places under ${await w.text(".head")}`);
  await t.ok("No AI was asked in all of this", !v.src.paid().length);
  await t.ok("No errors on the page", !v.faults().length, v.faults().join(" | "));
  await v.end();

  // ── Every source fails, and every source is empty. The federal copy is missing here too.
  const v2 = await visit(profile, { size: touch ? "iphone" : "desktop", answers: Object.fromEntries(["permits", "food-1", "sales"].map((n) => [n, FAILS])) });
  t.watch(v2.page);
  await v2.ctx.route((u) => u.pathname.includes("/field-data/"), (r) => r.fulfill({ status: 404, body: "" }));
  w = await field(v2, "radar");
  await press(".head [data-a=scan]");
  await t.reads("When every source fails, the scan says so and the list is unchanged", () => w.text("#scan"), /(No source answered|found no open source).*Your list is unchanged/, 15_000);
  await t.ok("with its own day", (await count()) === all && /captured dec 31/i.test(await w.text(".head")), await w.text(".head"));
  for (const n of ["permits", "food-1", "sales"]) v2.src.set(n, () => ({ features: [] }));
  await press("#scan [data-a=scan]");
  await t.reads("A scan that finds nothing says that, and makes nothing up", () => w.text("#scan"), /Nothing listed in the last 90 days/, 15_000);
  await t.ok("No errors then either", !v2.faults().length, v2.faults().join(" | "));
  await v2.end();
}
