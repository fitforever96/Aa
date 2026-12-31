// Keyboard only: from an open proposal to a map in an earlier draft, without one pointer event.
import { made, seed, stored } from "./stage.mjs";
import { editor, focused, same, tabTo, until } from "./map.mjs";

export const engines = ["chromium", "webkit"];

/** An irregular outline: eight corners, two walls at an angle. */
const OUTLINE = [[1, 1], [60, 1], [89, 14], [89, 34], [58, 34], [58, 54], [22, 54], [1, 40]];
const ROW = [8, 18, 28, 38, 48];

/** Whether the walls of a map run along these corners, one after the other. */
function follows(walls, corners) {
  return walls.length === corners.length && walls.every((w, i) => {
    const a = corners[i], b = corners[(i + 1) % corners.length], t = (w.angle * Math.PI) / 180, [dx, dy] = [(Math.cos(t) * w.w) / 2, (Math.sin(t) * w.w) / 2];
    return [[w.x - dx, a[0]], [w.y - dy, a[1]], [w.x + dx, b[0]], [w.y + dy, b[1]]].every(([is, want]) => same(is, want, 0.05));
  });
}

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

  // ── Into the editor
  const steps = await tabTo(page, /^Create map$/);
  await t.ok("Tab reaches Create map in the proposal", steps > 0, await focused(page));
  await key.press("Enter");
  const e = editor(page);
  await e.ready();
  await t.reads("The editor asks what to draw, and the description has the focus", () => focused(page), /describe|site|map/i);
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
  await t.ok("The row has five devices of a kind that isn’t in the list", d.pins.length === 5 && d.pins.every((p) => p.name === "Pheromone trap"), JSON.stringify(d.pins));
  await t.ok("They stand in a row with even gaps", d.pins.every((p, i) => same(p.x, ROW[i]) && same(p.y, 6)), JSON.stringify(d.pins));

  /** Type changes, preview, apply: three times the keyboard. */
  const change = async (lines, look) => {
    await key.press("e");
    await e.f.locator("#directions").waitFor();
    await key.type(lines);
    await key.press(`${mod}+Enter`);
    await e.f.locator("#afterEdit").waitFor();
    if (look) await look();
    await key.press(`${mod}+Enter`);
    await e.dialog.waitFor({ state: "hidden" });
    return e.drawing({ keys: true });
  };

  // ── Move the whole row, name one of them
  d = await change("move devices 1 to 5 down 2 ft", () => t.reads("The preview says how many points move", () => e.text(), /5 moved/)).catch(() => null);
  if (!d) {
    await t.ok("The whole row moves with one typed line", false, await e.said());
    await e.f.locator("#directions").fill("");
    await key.type(ROW.map((_, i) => `move device ${i + 1} down 2 ft`).join("; "));
    await key.press(`${mod}+Enter`);
    await e.f.locator("#afterEdit").waitFor();
    await key.press(`${mod}+Enter`);
    await e.dialog.waitFor({ state: "hidden" });
    d = await e.drawing({ keys: true });
  } else await t.ok("The whole row moves with one typed line", true);
  await t.ok("The row is two feet further down and still even", d.pins.length === 5 && d.pins.every((p, i) => same(p.x, ROW[i]) && same(p.y, 8)), JSON.stringify(d.pins));
  await change("label device 3 Beside the packing line");
  await t.reads("The label stands in the list", () => e.text(), /Beside the packing line/);

  // ── Undo, redo
  await key.press(`${mod}+z`);
  await t.reads("Undo takes the label away", () => e.text(), (x) => !/Beside the packing line/.test(x));
  await key.press(`${mod}+z`);
  d = await e.drawing({ keys: true });
  await t.ok("Undo again puts the whole row back in one step", d.pins.every((p) => same(p.y, 6)), JSON.stringify(d.pins));
  await key.press(`${mod}+Shift+z`);
  await key.press(`${mod}+Shift+z`);
  await t.reads("Redo brings both back", () => e.text(), /Beside the packing line/);

  // ── A change in plain words
  d = await change("add room Packing office at 74,24 size 18x10");
  await t.ok("A room is added by its name and size", d.shapes.length === 9 && d.shapes[8].name === "Packing office", JSON.stringify(d.shapes.at(-1)));
  d = await change("Place two monitors beside the packing office");
  const near = d.pins.slice(5);
  await t.ok("Two monitors stand beside the office that was named", near.length === 2 && near.every((p) => p.name === "Monitor" && Math.abs(p.x - 74) < 18 && Math.abs(p.y - 24) < 14), JSON.stringify(near));

  // ── One device with the arrow keys
  const at = await tabTo(page, /pheromone trap/i);
  await key.press("Enter");
  await key.press("Shift+ArrowRight");
  await key.press("Shift+ArrowRight");
  await key.press("ArrowDown");
  await key.press("Escape");
  d = await e.drawing({ keys: true });
  await t.ok("A device picked in the list moves with the arrow keys", at > 0 && d.pins.some((p, i) => i < 5 && same(p.x, ROW[i] + 2) && same(p.y, 8.1)), JSON.stringify(d.pins));
  await key.press(`${mod}+z`);
  await key.press(`${mod}+z`);
  await key.press(`${mod}+z`);

  // ── Look at it from all sides
  await key.press("3");
  await t.reads("3 shows the site at an angle", () => e.f.locator("#cam3").getAttribute("class"), /on/);
  await key.press("2");
  await t.reads("2 shows the plan", () => e.f.locator("#cam2").getAttribute("class"), /on/);

  // ── Done, into an earlier draft
  await key.press("d");
  await e.f.locator("#destination").waitFor();
  await t.reads("The open proposal is offered first", () => e.f.locator("#destination option:checked").textContent(), /Birch Street Diner/);
  await t.ok("Tab reaches the list of proposals", (await tabTo(page, /attach to proposal|destination/i, { most: 12 })) > 0, await focused(page));
  await key.type("Current");
  await key.press("ArrowDown");
  await key.press("ArrowDown");
  await t.reads("The arrow keys pick an earlier draft, and the text names it", () => e.f.locator("#destnote").textContent(), /Northline Demo Packaging/);
  await t.ok("Tab reaches the button that attaches the map", (await tabTo(page, /^Attach map$/, { most: 12 })) > 0, await focused(page));
  await key.press("Enter");
  await e.gone();
  await t.reads("The app shows the proposal that got the map", () => new URL(page.url()).searchParams.get("id"), "depot");
  const saved = await until(() => stored(page, "proposals", "depot"), (p) => p?.placementMaps?.length), map = saved?.placementMaps?.[0];
  await t.ok("The earlier draft has the map", saved?.placementMaps?.length === 1, JSON.stringify(saved?.placementMaps?.map((m) => m.id)));
  await t.ok("The draft it was started from has none", !(await stored(page, "proposals", "diner")).placementMaps?.length);
  if (map) {
    await t.ok("The stored outline is the one that was typed", follows(map.objects.filter((o) => o.kind === "wall"), OUTLINE), JSON.stringify(map.objects.map((o) => [o.kind, o.x, o.y, o.w, o.angle])));
    await t.ok("The stored row is the one that was typed", map.pins.slice(0, 5).every((p, i) => p.type === "Pheromone trap" && same(p.x, ROW[i]) && same(p.y, 8)), JSON.stringify(map.pins));
    await t.ok("The label belongs to the third device", map.pins.filter((p) => p.where === "Beside the packing line").length === 1 && map.pins[2].where === "Beside the packing line", JSON.stringify(map.pins.map((p) => p.where)));
  }
  const old = before.find((p) => p.id === "depot");
  await t.ok("Nothing else in that proposal changed", ["programs", "terms", "quote", "document", "customer", "status", "specialtyItems"].every((k) => JSON.stringify(saved?.[k]) === JSON.stringify(k === "quote" ? saved?.quote : old[k])) && saved?.quote?.version === old.quote.version, saved?.quote?.version);

  // ── Open it again and leave, still without a pointer
  await t.reads("The map stands in the card of the proposal", () => page.getByTestId("maps").innerText(), /7 points/);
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
