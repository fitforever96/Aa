// The app around the workspace: its menu and home page, Back and reload, no connection, the update from today's release, and the backup.
import { readFileSync } from "node:fs";
import { LOT } from "./sources.mjs";
import { field, flat, inside, LIVE, made, ON, OUT, quiet, seed, serve, setClock, sleep, stored, until, visit } from "./stage.mjs";

export const engines = ["chromium", "webkit"];
const TOOLS = [["Opportunity Radar", "radar"], ["Site Intelligence", "site"], ["Reports & bids", "field"]];
const view = (page) => new URL(page.url()).searchParams.get("view");
const shown = (w) => w.f.evaluate(() => document.documentElement.dataset.view);

export default async function run(t, { engine, profile, profileAt }) {
  // ── The menu of a computer
  let v = await visit(profile);
  t.watch(v.page);
  await v.page.goto(`${v.base}/`);
  const menu = v.page.getByRole("navigation", { name: "Field Intelligence" });
  await menu.waitFor();
  await t.ok("The menu of a computer has the three tools under their own heading", (await menu.getByRole("link").allInnerTexts()).map(flat).join("|") === TOOLS.map(([n]) => n).join("|"), (await menu.innerText()).replace(/\s+/g, " "));
  await t.ok("The home page loads nothing of the workspace and no agency file", !v.src.asked.length && !(await v.page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /\/intelligence\/|\/field-data\//.test(n)).join(" "))), v.src.asked.map((a) => a.name).join(" "));
  let w;
  for (const [name, key] of TOOLS) {
    await menu.getByRole("link", { name }).click();
    w = await inside(v.page, key);
    await t.reads(`"${name}" opens that tool, and the menu marks it`, async () => `${view(v.page)} ${await shown(w)} ${flat(await menu.locator("[aria-current=page]").innerText())}`, `${key} ${key} ${name}`);
  }
  await t.ok("Going from one to the next keeps the one workspace open", (await v.page.locator("iframe[src*='intelligence/']").count()) === 1);
  // Inside the workspace the app's menu follows.
  await w.tab("radar");
  await t.reads("A tab of the workspace moves the app's menu and address along", async () => `${view(v.page)} ${flat(await menu.locator("[aria-current=page]").innerText())}`, "radar Opportunity Radar");
  await w.$("#filter").fill("8101 Greenfield");
  await w.$("#detail [data-a=brief]").click();
  await w.see("#overview h2");
  await t.reads("An open brief stands in the app's address", async () => new URL(v.page.url()).searchParams.get("address"), /8101 Greenfield/);
  await v.page.goBack();
  await t.reads("Back leads to the Radar again", async () => `${view(v.page)} ${await shown(w)}`, "radar radar");
  await t.ok("with what was typed and chosen", (await w.$("#filter").inputValue()) === "8101 Greenfield" && /C\.F\. Burger/.test(await w.text("#detail")), await w.$("#filter").inputValue());
  await v.page.goForward();
  await t.reads("Forward opens the brief again", async () => `${view(v.page)} ${await w.text("#overview h2")}`, /site C\.F\. Burger Creamery/);
  await v.page.reload();
  w = await inside(v.page, "site");
  await t.reads("A reload comes back to the same brief", () => w.text("#overview h2"), /C\.F\. Burger Creamery/, 15_000);
  await v.page.goto(`${v.base}/field?view=nonsense`);
  w = await inside(v.page, "radar");
  await t.ok("An address nobody knows opens the Radar", (await shown(w)) === "radar");
  await v.page.goto(`${v.base}/field?view=site&address=${encodeURIComponent(`${LOT.address}, Detroit, MI`)}`);
  w = await inside(v.page, "site");
  await t.reads("A link with an address looks that address up, free of charge", () => w.text("#overview h2"), /300 EXAMPLE AVE/i, 15_000);
  await t.ok("Nothing was asked of an AI", !v.src.paid().length);

  // ── Something to keep: a lead, a contract, notes. Then a backup, and another device.
  await seed(v.page, v.base, made());
  w = await field(v, "radar");
  const lead = await w.$("#leads .lead").nth(1).getAttribute("data-id"), name = await w.text(`#leads [data-id="${lead}"] b`);
  await w.$(`#leads [data-a=pin][data-v="${lead}"]`).click();
  await until(() => stored(v.page, "meta", "field:saved"), (x) => x?.value?.leads?.length === 1);
  await w.tab("field");
  await w.$(".fdTabs [data-n=bids]").click();
  await w.$(".fdBidSwitch [data-n=renewals]").click();
  await w.see("#fdList .fdItem", 15_000);
  await w.$("#fdRight [data-fd=watch]").click();
  await until(() => stored(v.page, "meta", "field:watch"), (x) => x?.value?.items?.length === 1);
  await v.page.goto(`${v.base}/settings`);
  await v.page.getByText("Research a site when I open its brief").first().waitFor();
  const said = flat(await v.page.locator("main").innerText());
  await t.ok("Settings name every copy with its day, and what is asked live", /Federal bids Copy of Dec 31, 2026/.test(said) && /Nursing homes and hospitals Copy of Dec 1, 2026/.test(said) && /Asked live/.test(said), said.slice(said.indexOf("Research a site"), said.indexOf("Research a site") + 900));
  await t.ok("Paid research is off until the rep turns it on", !(await v.page.getByRole("switch", { name: /Research a site when I open its brief/ }).isChecked().catch(() => false)));
  const [file] = await Promise.all([v.page.waitForEvent("download"), v.page.getByRole("button", { name: "Save a backup" }).click()]), path = `${OUT}/i-backup.json`;
  await file.saveAs(path);
  const raw = readFileSync(path, "utf8");
  await t.ok("The backup has the saved lead and the watched contract", raw.includes(lead) && raw.includes("6009001"), raw.length);
  await t.ok("No errors on these pages", !v.faults().length, v.faults().join(" | "));
  await v.end();

  v = await visit(profile);
  t.watch(v.page);
  await v.page.goto(`${v.base}/settings`);
  await v.page.getByLabel("Backup file").setInputFiles(path);
  await v.page.getByRole("dialog").getByRole("button").filter({ hasText: /add|merge|keep|combine/i }).first().click();
  await until(() => stored(v.page, "meta", "field:saved"), (x) => x?.value?.leads?.length === 1);
  w = await field(v, "radar");
  await w.$("#tabs [data-v=saved]").click();
  await t.reads("On another device the saved lead is back", () => w.text("#leads"), new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await w.tab("field");
  await w.$(".fdTabs [data-n=watch]").click();
  await t.reads("and so is the watched contract", () => w.text("#fdList"), /City of Detroit/);
  await v.end();

  // ── The home page of a phone and a tablet
  for (const size of ["iphone", "ipad"]) {
    v = await visit(profile, { size });
    t.watch(v.page);
    await v.page.goto(`${v.base}/`);
    const card = v.page.getByRole("region", { name: "Field Intelligence" });
    await card.waitFor();
    await t.ok(`The home page has one card with the three tools (${size})`, (await card.getByRole("link").allInnerTexts()).map(flat).join("|") === TOOLS.map(([n]) => n).join("|"));
    for (const [name, key] of TOOLS) {
      await v.page.goto(`${v.base}/`);
      await card.getByRole("link", { name }).tap();
      w = await inside(v.page, key);
      await t.ok(`"${name}" opens from there (${size})`, view(v.page) === key && (await shown(w)) === key);
    }
    await t.ok(`No errors (${size})`, !v.faults().length, v.faults().join(" | "));
    await v.end();
  }

  // Playwright drives Safari's engine without service workers, so what depends on one is looked at in Chromium only.
  if (engine === "webkit") return console.log("  Not looked at in Safari's engine: no connection, and the update from today's release.");

  // ── No connection, after nothing but one visit to the home page
  const net = await serve(ON), o = await visit((m) => profileAt(net, m), { worker: true, real: true });
  t.watch(o.page);
  await o.page.goto(`${o.base}/`);
  await o.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
  const kept = () => o.page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  const need = ["/Aa/field", "/Aa/intelligence/index.html"];
  await until(kept, (l) => need.every((n) => l?.includes(n)) && l.some((x) => /intelligence\/records\./.test(x)), 30_000);
  await net.down();
  o.src.cut(true);
  await o.ctx.setOffline(true);
  w = await field(o, "radar").catch(() => null);
  await t.ok("Without a connection the Radar opens, although only the home page was ever visited", !!w && (await w.$("#leads .lead").count()) > 100, w ? await w.text("#cnt") : (await o.page.locator("body").innerText()).slice(0, 200));
  if (w) {
    await t.ok("It says from what day its records are", /Records captured Dec 31, 2026/.test(await w.text("#scope")), await w.text("#scope"));
    await w.$("[data-a=scan]").first().click();
    await t.reads("A scan without a connection fails as such and changes nothing", () => w.text("#scan"), /(?:No source answered|found no open source).*Your list is unchanged/, 20_000);
    const blocked = await o.page.evaluate(() => [...document.querySelectorAll("iframe")].flatMap((f) => [...f.contentDocument.querySelectorAll("#bar button")].filter((b) => { const r = b.getBoundingClientRect(), at = f.getBoundingClientRect(); return r.width && document.elementFromPoint(at.x + r.x + r.width / 2, at.y + r.y + r.height / 2) !== f; }).map((b) => b.getAttribute("aria-label") || b.textContent)));
    await t.ok("The app's word about the missing connection leaves every tab of the workspace free", !blocked.length, `covered: ${blocked.join(", ")}`);
    // The app's menu gets there in any case.
    await o.page.getByRole("navigation", { name: "Field Intelligence" }).getByRole("link", { name: "Reports & bids" }).click();
    w = await inside(o.page, "field");
    await t.reads("Reports & bids shows the dated records", async () => `${await w.text(".fdLeadLine")} ${await w.text(".fdListHead")}`, /Dated records, Dec 31, 2026/, 20_000);
    await w.$(".fdTabs [data-n=food]").click();
    if (await w.$("[data-fd=edit]").isVisible().catch(() => false)) await w.$("[data-fd=edit]").click();
    await w.$("#fdForm [type=submit]").click();
    await t.reads("A search says that the device is offline", () => w.text("#fdNotice"), /offline|isn.t answering/i, 20_000);
  }
  await o.ctx.setOffline(false);
  o.src.cut(false);
  await net.up();
  // Opened once with a connection, the outlines come along as well.
  w = await field(o, "site");
  await until(kept, (l) => l?.some((x) => /intelligence\/parcels\./.test(x)), 30_000);
  await net.down();
  o.src.cut(true);
  await o.ctx.setOffline(true);
  w = await field(o, "site");
  await w.$("#address").fill("8101 Greenfield, Detroit, MI");
  await w.$("#addressForm button[type=submit]").click();
  await t.reads("After one visit with a connection a known site opens without one", () => w.text("#overview"), /C\.F\. Burger Creamery/, 15_000);
  await t.ok("with its outline drawn", (await w.$("#stage svg, #stage canvas").count()) > 0);
  await t.ok("No errors without a connection", !o.faults().length, o.faults().join(" | "));
  await o.end();
  await net.down().catch(() => {});

  // ── From the release that is out now, with a window of it still open
  if (!LIVE) return console.log("  Not looked at: the update from the release that is out now. It needs its files in --live=FOLDER.");
  const live = await serve(LIVE), c = await visit((m) => profileAt(live, m), { worker: true, real: true }), old = c.page;
  t.watch(old);
  await seed(old, c.base, made());
  await old.goto(`${c.base}/`);
  await old.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
  await sleep(1500);
  const before = JSON.stringify(await stored(old, "proposals"));
  live.use(ON);
  const fresh = await c.more();
  await fresh.goto(`${c.base}/`);
  await sleep(2500);
  // The old window goes on working with its own code.
  await old.getByRole("link", { name: "Library" }).first().click();
  await t.reads("The window that was open goes on working after the release", async () => flat(await old.locator("body").innerText()), /Birch Street Diner|Library/, 15_000);
  await fresh.goto(`${c.base}/field?view=radar`);
  t.watch(fresh);
  const nw = await inside(fresh, "radar").catch(() => null);
  await t.ok("Somebody with today's app has Field Intelligence after one visit", !!nw && (await nw.$("#leads .lead").count()) > 100, (await fresh.locator("body").innerText()).slice(0, 200));
  await old.reload();
  await t.reads("and the old window has it after a reload", async () => (await old.getByRole("navigation", { name: "Field Intelligence" }).count()) > 0, true, 20_000);
  await quiet(fresh, c.base);
  await t.ok("Every proposal is stored as it was", JSON.stringify(await stored(fresh, "proposals")) === before);
  await t.ok("No errors after the update", !c.faults().length, c.faults().join(" | "));
  await c.end();
  await live.down();
  void setClock;
}
