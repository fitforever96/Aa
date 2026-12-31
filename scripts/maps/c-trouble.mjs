// Trouble while somebody draws: another window, a sale, a deletion, no room, a reload, a closed window, no connection.
// Two things have to hold every time: the drawing is still there, and it never lands in a proposal it wasn't meant for.
import { flat, put, quiet, remove, seed, stored } from "./stage.mjs";
import { editor, openMap, same, until } from "./map.mjs";

/** A small site of its own for every case, so a drawing in the wrong place is recognised at once. */
const site = (n) => `Blank ${40 + n} by 30 ft
outline 1,1 ${39 + n},1 ${39 + n},29 1,29
row of ${n + 2} monitors from 4,4 to 30,4`;
const count = (d) => d.pins.length;

export default async function run(t, { profile, site: server }) {
  const s = await profile(), a = await s.page(), b = await s.page();
  t.watch(a);
  await seed(a, s.base);
  await quiet(b, s.base);
  const get = (id) => stored(b, "proposals", id), maps = async (id) => (await get(id))?.placementMaps ?? [];
  const mapped = (id, n) => until(() => maps(id), (m) => m.length === n);
  /** What the editor says when a map can't be saved, once it says it. */
  const refused = async (e) => flat(await e.f.locator("dialog[open] [role=alert]:visible").first().innerText({ timeout: 12_000 }).catch(() => ""));
  /** The proposals it may go to instead, then into this one. */
  const instead = async (e, name) => {
    await e.choose(name);
    await e.act("attach").click();
    await e.gone();
  };
  const closeDone = async (e) => {
    await e.page.keyboard.press("Escape");
    await e.dialog.waitFor({ state: "hidden" });
  };

  // ── The proposal was changed in another window
  let e = await openMap(a, s.base, "diner");
  await e.sketch(site(1));
  await b.goto(`${s.base}/proposal?id=diner&step=0`);
  await b.getByLabel("Contact", { exact: true }).fill("Morgan Casey");
  await b.getByLabel("Contact", { exact: true }).blur();
  await until(() => get("diner"), (p) => p.customer.contactName === "Morgan Casey");
  await e.attach();
  let said = await refused(e);
  await t.ok("Changed elsewhere: the map isn’t saved, and it says why", /changed/i.test(said) && !(await maps("diner")).length, said);
  await t.ok("Changed elsewhere: it says that the drawing is safe", /drawing is (?:still|kept)/i.test(said), said);
  await closeDone(e);
  await t.ok("Changed elsewhere: the drawing is still open", count(await e.drawing()) === 3);
  await a.getByRole("button", { name: "Open again" }).click();
  await e.f.locator("dialog[open]").waitFor();
  said = await e.resume();
  await t.ok("Opened again it offers the drawing by its name", /Birch Street Diner/.test(said) && /3 devices/.test(said), said || (await e.text()).slice(0, 200));
  await t.ok("and it is the same one", count(await e.drawing()) === 3);
  await e.attach();
  await e.gone();
  await mapped("diner", 1);
  await t.ok("Now it is saved, next to the change from the other window", (await maps("diner")).length === 1 && (await get("diner")).customer.contactName === "Morgan Casey", (await get("diner")).customer.contactName);
  await b.reload();
  await b.getByLabel("Contact", { exact: true }).fill("Casey Morgan");
  await b.getByLabel("Contact", { exact: true }).blur();
  await until(() => get("diner"), (p) => p.customer.contactName === "Casey Morgan");
  await t.ok("A later change in the other window keeps the map", (await maps("diner")).length === 1);

  // ── The proposal was deleted
  await quiet(b, s.base);
  e = await openMap(a, s.base, "story");
  await e.sketch(site(2));
  await remove(b, "proposals", "story");
  await e.attach();
  said = await refused(e);
  await t.ok("Deleted: the map isn’t saved, and it says why", /no longer|can’t be changed|changed after/i.test(said) && !(await get("story")), said);
  await t.ok("Deleted: nobody got the drawing instead", (await maps("diner")).length === 1 && !(await maps("works")).length && !(await maps("depot")).length && !(await maps("classic")).length);
  await instead(e, "Cedar Falls Packaging");
  await t.ok("Deleted: the drawing goes to the proposal the rep chose", (await mapped("classic", 1))[0]?.pins.length === 4 && !(await get("story")), JSON.stringify((await maps("classic")).map((m) => m.pins.length)));

  // ── The proposal was sold
  e = await openMap(a, s.base, "depot");
  await e.sketch(site(3));
  const p = await get("depot"), at = new Date().toISOString();
  await put(b, "versions", [{ id: "ver_sold", proposalId: "depot", versionNumber: 1, label: "v1", reason: "Sold: version 1", createdAt: at, snapshot: p }]);
  await put(b, "proposals", [{ ...p, status: "active", sold: { version: 1, key: p.quote.key, at, versionId: "ver_sold" }, updatedAt: at }]);
  const sold = JSON.stringify(await get("depot"));
  await e.attach();
  said = await refused(e);
  await t.ok("Sold: the map isn’t saved, and it says why", /can’t be changed|sold|changed after/i.test(said), said);
  await t.ok("Sold: what was sold is untouched", JSON.stringify(await get("depot")) === sold);
  await closeDone(e);
  await t.ok("Sold: the drawing is still open", count(await e.drawing()) === 5);
  await e.act("done").click();
  await instead(e, "Meridian Works");
  await t.ok("Sold: the drawing goes to the proposal the rep chose", (await mapped("works", 1))[0]?.pins.length === 5);
  await a.goto(`${s.base}/proposal?id=depot&step=3`);
  await t.reads("A sold proposal offers no new map and says what to do", () => a.getByTestId("maps").innerText(), (x) => !/Create map|Edit map/.test(x) && /sold/i.test(x) && /copy/i.test(x));

  // ── No room to save
  e = await openMap(a, s.base, "classic");
  await e.sketch(site(4));
  await a.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    window.room = () => (IDBObjectStore.prototype.put = real);
    IDBObjectStore.prototype.put = function () {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    };
  });
  const full = JSON.stringify(await get("classic"));
  await e.attach();
  said = await refused(e);
  await t.ok("No room: it says that the map wasn’t saved, without technical words", /couldn’t be saved|wasn’t saved|no room|storage/i.test(said) && !/quota|exception|indexeddb/i.test(said), said);
  await t.ok("No room: the proposal is as it was", JSON.stringify(await get("classic")) === full);
  await a.evaluate(() => window.room());
  await e.act("attach").click();
  await e.gone();
  await t.ok("With room again the same button saves it", (await mapped("classic", 2))[1]?.pins.length === 6, (await maps("classic")).length);

  // ── Reloaded in the middle
  e = await openMap(a, s.base, "works");
  await e.sketch(site(5));
  await e.type("label device 2 Under the time clock");
  const drawn = JSON.stringify(await e.drawing());
  await a.reload();
  e = editor(a);
  await e.ready();
  said = await e.resume();
  await t.ok("Reloaded: the drawing is offered and is complete", /7 devices/.test(said) && JSON.stringify(await e.drawing()) === drawn && /Under the time clock/.test(await e.text()), said || (await e.text()).slice(0, 200));
  await t.ok("Reloaded: nothing was saved by itself", (await maps("works")).length === 1);

  // ── The window was closed
  await a.close();
  const c = await s.page();
  t.watch(c);
  e = await openMap(c, s.base, "diner");
  await t.ok("Closed: another proposal doesn’t get the drawing", !/7 devices|7 points/.test(await e.text()) && !(await e.act("goOn").isVisible()), (await e.text()).slice(0, 200));
  await c.keyboard.press("Escape");
  await e.act("exit").click();
  await e.gone();
  e = await openMap(c, s.base, "works");
  said = await e.resume();
  await t.ok("Closed: its own proposal offers it again", /7 devices/.test(said) && JSON.stringify(await e.drawing()) === drawn, said || (await e.text()).slice(0, 200));

  // ── Back in the browser
  await c.goBack();
  await e.gone().catch(() => {});
  await t.reads("Back closes the editor and stays in the proposal", async () => `${new URL(c.url()).searchParams.get("id")} ${await c.locator('iframe[title="Map editor"]').count()}`, "works 0");
  e = await openMap(c, s.base, "works");
  await t.ok("Back: the drawing is offered again", /7 devices/.test(await e.resume()));
  await e.attach();
  await e.gone();
  await t.ok("At last it is attached, once", (await mapped("works", 2)).filter((m) => m.pins.length === 7).length === 1, (await maps("works")).length);
  e = await openMap(c, s.base, "works");
  await t.ok("An attached drawing isn’t offered any more", !(await e.resume(1500)));
  await c.keyboard.press("Escape");
  await e.act("exit").click();
  await e.gone();

  // ── A map of the proposal is changed, and the window reloaded
  const kept = JSON.stringify(await maps("works"));
  await c.getByRole("button", { name: "Edit map" }).first().click();
  await e.ready();
  await e.type("move device 1 down 5 ft");
  await c.reload();
  await e.ready();
  said = await e.resume();
  let d = await e.drawing();
  await t.ok("An unfinished change of a saved map comes back after a reload", same(d.pins[0].y, 9) && JSON.stringify(await maps("works")) === kept, said || JSON.stringify(d.pins[0]));
  await e.act("exit").click();
  await e.act("leaveLost").click();
  await e.gone();
  await t.ok("Discarded it leaves the saved map alone", JSON.stringify(await maps("works")) === kept);

  // ── Two windows draw for the same proposal
  e = await openMap(c, s.base, "diner");
  await e.sketch(site(6));
  const other = await openMap(b, s.base, "diner");
  await other.resume(2500);
  if ((await other.text()).includes("New map") && (await other.f.locator("#brief").isVisible().catch(() => false))) await other.sketch(site(7));
  else await other.type("add bait station at 20,20");
  const mine = count(await e.drawing());
  await other.attach();
  await other.gone();
  await mapped("diner", 2);
  await e.attach();
  said = await refused(e);
  await t.ok("Two windows: the second one is told instead of overwriting", /changed/i.test(said) && (await maps("diner")).length === 2, said);
  await closeDone(e);
  await c.reload();
  await e.ready();
  await e.resume();
  await t.ok("Two windows: the second drawing is still there after a reload", count(await e.drawing().catch(() => ({ pins: [] }))) === mine, `${mine} devices before`);
  await e.attach();
  await e.gone();
  await t.ok("Two windows: in the end both maps are in the proposal", (await mapped("diner", 3)).length === 3, (await maps("diner")).length);
  // The other window finishes its own drawing while this one is only looked at.
  e = await openMap(c, s.base, "classic");
  await e.sketch(site(9));
  await c.waitForTimeout(600);
  await quiet(b, s.base);
  const third = await openMap(b, s.base, "classic");
  await third.act("forget").click();
  await third.sketch(site(4));
  await third.attach();
  await third.gone();
  await c.reload();
  await e.ready();
  said = await e.resume();
  await t.ok("Two windows: what the other one attached or discarded doesn’t take this drawing along", /11 devices/.test(said), said || (await e.text()).slice(0, 160));
  await s.ctx.close();

  // ── The connection is lost in the middle
  const w = await profile({ worker: true }), o = await w.page();
  t.watch(o);
  await seed(o, w.base);
  await o.goto(`${w.base}/proposal?id=diner&step=3`);
  await o.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
  e = await openMap(o, w.base, "diner");
  await e.sketch(site(8));
  await server.down();
  await w.ctx.setOffline(true);
  await e.type("add bait station at 20,20");
  await t.ok("No connection: drawing goes on", count(await e.drawing()) === 11);
  await e.attach();
  await e.gone();
  await t.ok("No connection: the map is saved", (await until(() => stored(o, "proposals", "diner"), (x) => x.placementMaps?.length)).placementMaps?.[0].pins.length === 11);
  await t.reads("No connection: the proposal shows it", () => o.getByTestId("maps").innerText(), /11 points/);
  await server.up();
  await w.ctx.setOffline(false);
  await t.ok("No errors on the pages", ![...s.errors, ...w.errors].length, [...s.errors, ...w.errors].join(" | "));
  await w.ctx.close();
}
