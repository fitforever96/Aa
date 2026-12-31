// Keyboard only: from an open proposal to a map in an earlier draft, without one pointer event.
import { made, seed, stored } from "./stage.mjs";
import { editor, focused, same, tabTo, until } from "./map.mjs";

export const engines = ["chromium", "webkit"];

/** An irregular outline: eight corners, two walls at an angle. */
const OUTLINE = [[1, 1], [60, 1], [89, 14], [89, 34], [58, 34], [58, 54], [22, 54], [1, 40]];
const ROW = [8, 18, 28, 38, 48];
/** The one that is drawn with the arrow keys. */
const DRAWN = [[5, 5], [45, 5], [45, 20], [30, 20], [30, 35], [5, 35]];

/** Whether the walls of a map run along these corners, one after the other. */
function follows(walls, corners) {
  return walls.length === corners.length && walls.every((w, i) => {
    const a = corners[i], b = corners[(i + 1) % corners.length], t = (w.angle * Math.PI) / 180, [dx, dy] = [(Math.cos(t) * w.w) / 2, (Math.sin(t) * w.w) / 2];
    return [[w.x - dx, a[0]], [w.y - dy, a[1]], [w.x + dx, b[0]], [w.y + dy, b[1]]].every(([is, want]) => same(is, want, 0.05));
  });
}
const list = (x) => JSON.stringify(x);

export default async function run(t, { profile, engine }) {
  const s = await profile(), page = await s.page(), key = page.keyboard, mod = engine === "webkit" ? "Meta" : "Control";
  t.watch(page);
  // Counted in every window and frame, before any code of the app runs.
  await s.ctx.addInitScript(() => {
    for (const k of ["pointerdown", "mousedown", "touchstart", "wheel", "click"]) addEventListener(k, (e) => (k !== "click" || e.detail > 0) && (window.top.pointers = [...(window.top.pointers ?? []), k]), true);
  });
  await seed(page, s.base);
  const before = made();
  await page.goto(`${s.base}/proposal?id=diner&step=3`);
  await page.getByText("Placement maps", { exact: true }).last().waitFor();
  const e = editor(page), press = async (k, n = 1) => { for (; n > 0; n--) await key.press(k); };

  // ── Into the editor, a site in typed lines
  await t.ok("Tab reaches Create map in the proposal", (await tabTo(page, /^Create map$/)) > 0, await focused(page));
  await key.press("Enter");
  await e.ready();
  await t.reads("The description of the site has the focus", () => focused(page), /describe the site/i);
  await key.type("Blank 90 by 55 ft");
  await key.press("Enter");
  await key.type(`outline ${OUTLINE.map((p) => p.join(",")).join(" ")}`);
  await key.press("Enter");
  await key.type("row of 5 pheromone traps from 8,6 to 48,6");
  await key.press(`${mod}+Enter`);
  await e.dialog.waitFor({ state: "hidden" });
  let d = await e.drawing({ keys: true });
  await t.ok("The site has the size that was typed", String(d.size) === "90,55", d.size);
  await t.ok("The outline has a wall for each of its eight sides", d.shapes.length === 8, d.shapes.length);
  await t.ok("The row has five devices of a kind that isn’t in the list", d.pins.length === 5 && d.pins.every((p) => p.name === "Pheromone trap"), list(d.pins));
  await t.ok("They stand in a row with even gaps", d.pins.every((p, i) => same(p.x, ROW[i]) && same(p.y, 6)), list(d.pins));

  /** Type changes, look, make the change: three times the keyboard. Nothing when the words aren't understood. */
  const change = async (lines, look) => {
    await key.press("e");
    await e.f.locator("#directions").waitFor();
    await key.type(lines);
    await key.press(`${mod}+Enter`);
    await e.f.locator("#afterEdit").waitFor({ timeout: 4000 }).catch(() => {});
    if (!(await e.f.locator("#afterEdit").isVisible())) {
      const said = await e.said();
      await e.f.locator("#directions").fill("");
      await key.press("Escape");
      return { said };
    }
    if (look) await look();
    await key.press(`${mod}+Enter`);
    await e.dialog.waitFor({ state: "hidden" });
    return e.drawing({ keys: true });
  };

  // ── Move the whole row, name one of them
  const moved = await change("move devices 1 to 5 down 2 ft", () => t.reads("The change is shown first, with how many move", () => e.text(), /5 devices? moved/i));
  await t.ok("The whole row moves with one typed line", !moved.said, moved.said);
  d = moved.said ? await change(ROW.map((_, i) => `move device ${i + 1} down 2 ft`).join("; ")) : moved;
  await t.ok("The row is two feet further down and still even", d.pins?.length === 5 && d.pins.every((p, i) => same(p.x, ROW[i]) && same(p.y, 8)), list(d));
  await change("label device 3 Beside the packing line");
  await t.reads("The label stands in the list", () => e.text(), /Beside the packing line/);

  // ── Undo, redo
  await key.press(`${mod}+z`);
  await t.reads("Undo takes the label away", () => e.text(), (x) => !/Beside the packing line/.test(x));
  await key.press(`${mod}+z`);
  d = await e.drawing({ keys: true });
  await t.ok("Undo again puts the whole row back in one step", d.pins.every((p) => same(p.y, 6)), list(d.pins));
  await press(`${mod}+Shift+z`, 2);
  await t.reads("Redo brings both back", () => e.text(), /Beside the packing line/);

  // ── A change in plain words
  d = await change("add room Packing office at 74,24 size 18x10");
  await t.ok("A room is added by its name and size", d.shapes?.length === 9 && d.shapes[8].name === "Packing office", list(d));
  d = await change("Place two monitors beside the packing office");
  const near = d.pins?.slice(5) ?? [];
  await t.ok("Two monitors stand beside the office that was named", near.length === 2 && near.every((p) => p.name === "Monitor" && Math.abs(p.x - 74) < 18 && Math.abs(p.y - 24) < 14), list(d));

  // ── One device, picked and moved with the keys
  await key.press("PageDown");
  await press("Shift+ArrowRight", 2);
  await key.press("ArrowDown");
  await t.reads("A picked device moves with the arrow keys, a foot or a tenth of it", () => e.f.locator("#status").innerText(), /10, 8\.1 ft/);
  await key.press(`${mod}+z`);
  await key.press("Escape");
  await key.press("2");
  await t.reads("After Escape 2 shows the plan", () => e.f.locator("#cam2").getAttribute("aria-pressed"), "true", 2500);
  await key.press("3");
  await t.reads("and 3 shows the site at an angle", () => e.f.locator("#cam3").getAttribute("aria-pressed"), "true", 2500);
  await press("Escape", 2);
  await key.press("2");
  d = await e.drawing({ keys: true });
  await t.ok("One undo takes that whole walk back", same(d.pins[0].x, 8) && same(d.pins[0].y, 8), list(d.pins[0]));

  // ── Done, into an earlier draft
  await key.press("d");
  await e.f.locator("#destination").waitFor();
  await t.reads("The open proposal is chosen at first", e.chosen, /Birch Street Diner.*Current/);
  await press("ArrowDown", 2);
  await t.reads("The arrow keys choose an earlier draft", e.chosen, /Northline Demo Packaging/);
  await t.reads("The text says what will happen, with its name", e.note, /Adds a new map to Northline Demo Packaging/);
  await t.ok("Tab reaches the button that attaches the map", (await tabTo(page, /^Attach/, { most: 12 })) > 0, await focused(page));
  await key.press("Enter");
  await e.gone();
  await t.reads("The app shows the proposal that got the map", () => new URL(page.url()).searchParams.get("id"), "depot");
  let saved = await until(() => stored(page, "proposals", "depot"), (p) => p?.placementMaps?.length), map = saved?.placementMaps?.[0];
  await t.ok("The earlier draft has the map", saved?.placementMaps?.length === 1, list(saved?.placementMaps?.map((m) => m.id)));
  await t.ok("The draft it was started from has none", !(await stored(page, "proposals", "diner")).placementMaps?.length);
  await t.ok("The stored outline is the one that was typed", follows(map.objects.filter((o) => o.kind === "wall"), OUTLINE), list(map.objects.map((o) => [o.kind, o.x, o.y, o.w, o.angle])));
  await t.ok("The stored row is the one that was typed", map.pins.slice(0, 5).every((p, i) => p.type === "Pheromone trap" && same(p.x, ROW[i]) && same(p.y, 8)), list(map.pins));
  await t.ok("The label belongs to the third device", map.pins.filter((p) => p.where === "Beside the packing line").length === 1 && map.pins[2].where === "Beside the packing line", list(map.pins.map((p) => p.where)));
  const old = before.find((p) => p.id === "depot"), parts = ["programs", "terms", "document", "customer", "property", "status", "specialtyItems", "internalNotes"];
  await t.ok("Nothing else in that proposal changed", parts.every((k) => list(saved[k])?.replace(/"lockedAt":"[^"]*"/g, "") === list(old[k])?.replace(/"lockedAt":"[^"]*"/g, "")) && saved.quote.version === old.quote.version && saved.quote.key === old.quote.key, parts.filter((k) => list(saved[k]) !== list(old[k])));

  // ── A second map, drawn with the cross and the arrow keys
  await t.reads("The map stands in the card of the proposal", () => page.getByTestId("maps").innerText(), /7 points/);
  await t.ok("Tab reaches Add another map", (await tabTo(page, /^Add another map$/)) > 0, await focused(page));
  await key.press("Enter");
  await e.ready();
  await t.ok("Tab reaches Blank site", (await tabTo(page, /^Blank site/, { most: 20 })) > 0, await focused(page));
  await key.press("Enter");
  await e.f.locator("#newWidth").waitFor();
  await key.press(`${mod}+Enter`);
  await e.dialog.waitFor({ state: "hidden" });
  await key.press("w");
  let [x, y] = [30, 20];
  const go = async ([to, down]) => {
    await press(to < x ? "Shift+ArrowLeft" : "Shift+ArrowRight", Math.abs(to - x) / 5);
    await press(down < y ? "Shift+ArrowUp" : "Shift+ArrowDown", Math.abs(down - y) / 5);
    [x, y] = [to, down];
    await key.press("Enter");
  };
  for (const corner of DRAWN) await go(corner);
  await key.press("c");
  await key.press("r");
  await t.ok("Tab reaches the kind of device for the row", (await tabTo(page, /^What it is$/, { most: 30 })) > 0, await focused(page));
  await key.press(`${mod}+a`);
  await key.type("Pheromone trap");
  await key.press("Enter");
  [x, y] = [30, 20];
  await go([10, 10]);
  await go([40, 10]);
  await key.press("Escape");
  await key.press("Escape");
  d = await e.drawing({ keys: true });
  await t.ok("The arrow keys draw an outline and a row", d.shapes.length === 6 && d.pins.length === 4 && d.pins.every((p, i) => p.name === "Pheromone trap" && same(p.x, 10 + 10 * i) && same(p.y, 10)), list(d));
  await key.press("PageDown");
  await key.press("Enter");
  await t.reads("Return opens the words for its place", () => focused(page), /customer|place|location/i);
  await key.type("Left of the dock");
  await key.press(`${mod}+Enter`);
  const quick = await e.f.locator("#panel").getByText("Left of the dock").count(), typed = await e.f.locator("#where").inputValue({ timeout: 500 }).catch(() => "");
  await t.ok(`${mod} and Return keep the words, like everywhere else in the editor`, /Changed/.test(await e.said()) || quick > 0, `still in the field: ${typed}`);
  if ((await tabTo(page, /^(?:Apply|Save|Keep)/, { most: 12 })) > 0) await key.press("Enter");
  await press("Escape", 2);
  await key.press("d");
  await e.f.locator("#destination").waitFor();
  await key.press(`${mod}+Enter`);
  await e.gone();
  saved = await until(() => stored(page, "proposals", "depot"), (p) => p?.placementMaps?.length === 2);
  map = saved.placementMaps[1];
  await t.ok("It is the second map of the same proposal", saved.placementMaps.length === 2 && follows(map?.objects ?? [], DRAWN), list(map?.objects?.map((o) => [o.x, o.y, o.w, o.angle])));
  await t.ok("with the words for the first device", map?.pins[0].where === "Left of the dock", list(map?.pins.map((p) => p.where)));

  // ── Open one again and leave, still without a pointer
  await t.ok("Tab reaches Edit map", (await tabTo(page, /^Edit map$/)) > 0, await focused(page));
  await key.press("Enter");
  await e.ready();
  d = await e.drawing({ keys: true });
  await t.ok("It opens with everything on it", d.pins.length === 7 && d.shapes.length === 9, `${d.pins.length} points, ${d.shapes.length} shapes`);
  await t.ok("The keyboard reaches Close", (await tabTo(page, /^Close/, { most: 60, key: "Shift+Tab" })) > 0, await focused(page));
  await key.press("Enter");
  await e.gone();
  await t.reads("Afterwards the focus is on the button that opened it", () => focused(page), /^Edit map$/);

  await t.ok("Not one pointer event", !(await page.evaluate(() => window.pointers)), await page.evaluate(() => (window.pointers ?? []).join(", ")));
  await t.ok("No errors on the page", !s.errors.length, s.errors.join(" | "));
  await s.ctx.close();
}
