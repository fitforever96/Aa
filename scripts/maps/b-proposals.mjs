// Two proposals: open from a draft, attach, edit in place, a second map, a copy for another draft, and the PDF twice.
import { seed, stored } from "./stage.mjs";
import { editor, openMap, same, until } from "./map.mjs";
import { download, listed, pictures } from "./paper.mjs";

export const engines = ["chromium", "webkit"];

const KITCHEN = `Blank 60 by 40 ft
outline 1,1 59,1 59,39 1,39
add door Back door at 12,39 size 4x0.4
add counter Prep line at 30,14 size 14x3
row of 4 monitors from 6,4 to 42,4
add bait station at 16,36
add bait station at 8,36`;
const HALL = `Blank 44 by 30 ft
outline 1,1 43,1 43,20 26,20 26,29 1,29
row of 3 insect lights from 6,5 to 36,5`;

export default async function run(t, { profile }) {
  const s = await profile(), page = await s.page(), at = `${s.base}/proposal?id=diner&step=7`;
  t.watch(page);
  await seed(page, s.base);
  const maps = async (id) => (await stored(page, "proposals", id)).placementMaps ?? [];
  const after = (id, fits) => until(() => maps(id), fits);
  /** Names the area under Map details. */
  const area = async (e, name, scope) => {
    await e.act("details").click();
    await e.f.locator("#ar").fill(name);
    if (scope) await e.f.locator("#scope").fill(scope);
    await e.act("saveDetails").click();
    await e.dialog.waitFor({ state: "hidden" });
  };

  await page.goto(at);
  const plain = await download(page, `b-${t.where}-without`);
  await t.ok("Without a map the PDF has the proposal's own pages only", plain.maps.length === 0 && plain.own > 0, plain.text.length);

  // ── From the open draft, into it
  let e = await openMap(page, s.base, "diner", { step: 7 });
  await e.sketch(KITCHEN);
  await area(e, "Kitchen", "Monitors along the back wall and stations at the back door.");
  await e.type("label device 1 Left of the walk-in cooler\nlabel device 5 Right of the back door");
  await e.act("done").click();
  await t.reads("Done offers the open proposal and says that a map is added", e.note, /Adds a new map to Birch Street Diner/);
  await e.act("attach").click();
  await e.gone();
  let list = await after("diner", (m) => m.length === 1);
  await t.ok("The proposal has the map", list.length === 1 && list[0].area === "Kitchen" && list[0].pins.length === 6, JSON.stringify(list.map((m) => [m.area, m.pins.length])));
  const first = list[0];
  await t.reads("The proposal shows it at once", () => page.getByTestId("maps").innerText(), /Kitchen[^]*6 points/);

  // ── Open it again, change it in place
  await page.reload();
  await page.getByRole("button", { name: "Edit map" }).first().click();
  e = editor(page);
  await e.ready();
  let d = await e.drawing();
  await t.ok("Opened again it is the same drawing", d.pins.length === 6 && d.pins.every((p, i) => same(p.x, first.pins[i].x) && same(p.y, first.pins[i].y)) && d.shapes.length === first.objects.length, JSON.stringify(d.pins));
  await e.type("move device 2 down 3 ft");
  await e.act("done").click();
  await t.reads("Done says that the map is updated", e.note, /Replaces the map you opened/);
  await e.act("attach").click();
  await e.gone();
  list = await after("diner", (m) => same(m[0]?.pins[1].y ?? 0, first.pins[1].y + 3));
  await t.ok("It is changed in place: still one map, the same one", list.length === 1 && list[0].id === first.id && same(list[0].pins[1].y, 7), JSON.stringify(list.map((m) => [m.id, m.pins[1].y])));
  await t.ok("Every other point stayed", list[0].pins.every((p, i) => i === 1 || (p.x === first.pins[i].x && p.y === first.pins[i].y && p.id === first.pins[i].id && p.where === first.pins[i].where)));

  // ── A second map
  await page.getByRole("button", { name: "Add another map" }).click();
  e = editor(page);
  await e.ready();
  await e.sketch(HALL);
  await area(e, "Dining room");
  await e.attach();
  await e.gone();
  list = await after("diner", (m) => m.length === 2);
  await t.ok("A second map stands behind the first", String(list.map((m) => m.area)) === "Kitchen,Dining room", list.map((m) => m.area));
  const both = JSON.stringify(list);

  // ── A copy for another draft
  await page.getByRole("button", { name: "Edit map" }).first().click();
  await e.ready();
  await e.act("done").click();
  await e.choose("Meridian Works");
  await t.reads("For another draft it says that a copy is added there", e.note, /Adds a copy of this map to Meridian Works.*The map you opened stays as it was/);
  await e.act("attach").click();
  await e.gone();
  const copy = await after("works", (m) => m.length === 1);
  await t.ok("The other draft has a map of its own", copy.length === 1 && copy[0].id !== first.id && copy[0].pins.length === 6, JSON.stringify(copy.map((m) => m.id)));
  await t.reads("The app shows the draft that got it", () => new URL(page.url()).searchParams.get("id"), "works");
  await t.ok("The first proposal is untouched", JSON.stringify(await maps("diner")) === both);
  await page.getByRole("button", { name: "Edit map" }).first().click();
  await e.ready();
  await e.type("remove device 1");
  await e.attach();
  await e.gone();
  await after("works", (m) => m[0]?.pins.length === 5);
  await t.ok("A change of the copy leaves the original alone", (await maps("works"))[0].pins.length === 5 && JSON.stringify(await maps("diner")) === both);

  // ── The PDF, twice
  await page.goto(at);
  const one = await download(page, `b-${t.where}-first`), two = await download(page, `b-${t.where}-second`);
  const types = { 1: ["Monitor", "Bait station"], 2: ["Insect light"] };
  for (const [name, pdf] of [["first", one], ["second", two]]) {
    await t.ok(`The ${name} file has the proposal's own pages in front`, pdf.own === plain.own && pdf.maps[0]?.page === plain.own + 1, `${pdf.own} own pages, ${plain.own} without maps`);
    await t.ok(`In the ${name} file each map starts once, in their order`, String(pdf.maps.filter((p) => p.kind === "OVERVIEW").map((p) => p.map)) === "1,2" && pdf.maps.every((p, i) => !i || p.map >= pdf.maps[i - 1].map), pdf.maps.map((p) => `${p.map} ${p.kind}`).join(", "));
    await t.ok(`The pages behind the ${name} file count on without a gap`, pdf.maps.every((p, i) => p.nth === i + 1), pdf.maps.map((p) => p.nth));
    for (const [n, want] of [[1, 6], [2, 3]]) {
      const got = listed(pdf, n, types[n]), once = [...new Set(got)];
      await t.ok(`Map ${n} of the ${name} file lists 1 to ${want} without a gap`, String(once) === String(Array.from({ length: want }, (_, i) => i + 1)), got);
    }
  }
  await t.ok("Both downloads have the same pages", JSON.stringify(one.text) === JSON.stringify(two.text), `${one.text.length} and ${two.text.length} pages`);
  const [mine, now] = [plain, two].map((p) => pictures(p.file, { to: plain.own }));
  await t.ok("The proposal's own pages look exactly as before", mine.length === plain.own && mine.every((x, i) => x.equals(now[i])), mine.map((x, i) => (x.equals(now[i]) ? "same" : "different")));
  await t.ok("and say exactly the same", plain.text.every((x, i) => x === two.text[i]));
  const said = two.maps.map((p) => p.text).join(" ");
  await t.ok("The text of the map pages can be selected", ["Birch Street Diner", "Kitchen", "Dining room", "Left of the walk-in cooler", "Right of the back door", "Monitors along the back wall and stations at the back door."].every((x) => said.includes(x)), said.slice(0, 400));
  await t.ok("Nothing on them is empty or cut off", !/undefined|NaN|null|Untitled/.test(said) && two.clipped === plain.clipped, `${two.clipped} pieces of text over the edge`);
  await t.ok("Making the file changed no map", JSON.stringify(await maps("diner")) === both);

  // ── Leave one out, put it back
  await page.getByRole("button", { name: "Leave out of the PDF" }).first().click();
  await page.getByRole("button", { name: "Put in the PDF" }).waitFor();
  const less = await download(page, `b-${t.where}-one-left-out`);
  await t.ok("A map that is left out isn't in the PDF, and the other one is number 1", !less.maps.some((p) => p.text.includes("Kitchen")) && String([...new Set(less.maps.map((p) => p.map))]) === "1" && less.own === plain.own, less.maps.map((p) => `${p.map} ${p.kind}`));
  await page.getByRole("button", { name: "Put in the PDF" }).click();
  await page.getByRole("button", { name: "Put in the PDF" }).waitFor({ state: "detached" });
  const again = await download(page, `b-${t.where}-back`);
  await t.ok("Put back it stands where it stood", JSON.stringify(again.text) === JSON.stringify(two.text), again.maps.map((p) => `${p.map} ${p.kind}`));

  await t.ok("No errors on the page", !s.errors.length, s.errors.join(" | "));
  await s.ctx.close();
}
