// What only the rep and the technician may see, and a quote that no drawing ever touches.
import { readFileSync } from "node:fs";
import { flat, made, OUT, put, quiet, seed, stored } from "./stage.mjs";
import { editor, openMap, until } from "./map.mjs";
import { connect } from "./ai.mjs";
import { download, inside, pictures } from "./paper.mjs";

/** In a map: words the customer reads, and words that must never get there. */
const NOTES = ["PRIVATE-NOTE the key hangs behind meter 4417", "PRIVATE-NOTE owner pays late", "PRIVATE-NOTE dog in the yard"];
const HIDDEN = [...NOTES, "PRIVATE-ASSUMED the back wall is brick", "PRIVATE-SOURCE"];
const o = (id, kind, label, x, y, w, d, angle = 0) => ({ id, kind, label, x, y, w, d, angle });
const pin = (i, type, where, x, y) => ({ id: `p${i}`, type, where, note: NOTES[i % 3], group: i % 2 ? "B" : "A", x, y });
const MAP = {
  version: 1, id: "map-hall", title: "Birch Street Diner", area: "Kitchen", width: 60, depth: 40, angle: -16, pitch: 52, demo: false, verified: true, scope: "Monitors stand where food is kept.", source: HIDDEN[4], assumptions: [HIDDEN[3]], savedAt: "2026-12-30T18:00:00.000Z",
  objects: [o("w1", "wall", "", 30, 0.4, 59, 0.5), o("w2", "wall", "", 30, 39.6, 59, 0.5), o("w3", "wall", "", 0.4, 20, 38, 0.5, 90), o("w4", "wall", "", 59.6, 20, 38, 0.5, 90), o("c1", "counter", "Prep line", 30, 14, 14, 3)],
  pins: [pin(0, "Monitor", "Left of the cooler", 6, 4), pin(1, "Monitor", "Right of the cooler", 18, 4), pin(2, "Monitor", "Under the sink", 30, 5), pin(3, "Bait station", "At the back door", 12, 36), pin(4, "Bait station", "At the gate", 40, 36)],
};
/** The same drawing as somebody would make it who has nothing to hide. */
const OPEN = { ...MAP, assumptions: [], source: "Manual", pins: MAP.pins.map((p) => ({ ...p, note: "", group: "" })) };

/** The whole record without its maps and without when it was saved. */
const deal = (p) => JSON.stringify(p, (k, v) => (["placementMaps", "updatedAt"].includes(k) ? undefined : v));

export default async function run(t, { profile }) {
  const s = await profile(), page = await s.page();
  t.watch(page);
  await seed(page, s.base);
  const get = (id) => stored(page, "proposals", id);
  const give = async (id, maps) => {
    await quiet(page, s.base);
    const p = await get(id);
    await put(page, "proposals", [{ ...p, placementMaps: maps, updatedAt: new Date(Date.parse(p.updatedAt) + 1).toISOString() }]);
  };
  const at = (id, step) => page.goto(`${s.base}/proposal?id=${id}&step=${step}`);
  const paper = async (id, name) => (await at(id, 7), download(page, `e-${name}`));

  // ── The customer's file
  const plain = await paper("diner", "without");
  await give("diner", [MAP]);
  const secret = await paper("diner", "with-notes");
  await give("diner", [OPEN]);
  const open = await paper("diner", "without-notes");
  await t.ok("The customer's file has the map", secret.maps.length > 0 && secret.text.join(" ").includes("Left of the cooler"), secret.maps.length);
  const all = inside(secret.bytes), said = `${secret.text.join(" ")} ${all} ${JSON.stringify(secret.meta)}`;
  for (const [what, words] of [["note for the technician", NOTES], ["assumption", [HIDDEN[3]]], ["word about where the drawing came from", [HIDDEN[4]]]]) await t.ok(`No ${what} is in it, not even where no reader shows it`, !words.some((w) => said.includes(w)) && !/PRIVATE-/.test(said), words.find((w) => said.includes(w)));
  await t.ok("No group is named in it", !/\bgroup [ab]\b|technician|field index|internal only/i.test(secret.maps.map((p) => p.text).join(" ")));
  const [one, two] = [secret, open].map((p) => pictures(p.file, { dpi: 90 }));
  await t.ok("It looks exactly like the same map without notes and groups, so nothing private shows", one.length === two.length && one.every((x, i) => x.equals(two[i])), one.map((x, i) => (two[i] && x.equals(two[i]) ? "same" : "different")));
  await t.ok("and says the same", JSON.stringify(secret.text) === JSON.stringify(open.text));
  await t.ok("The name and the author of the file are the ones it had without maps", secret.called === plain.called && ["Title", "Author", "Creator", "Producer"].every((k) => secret.meta[k] === plain.meta[k]), JSON.stringify([plain.meta, secret.meta]));

  // ── A price in the words of a map
  const told = (where) => [{ ...OPEN, pins: OPEN.pins.map((p, i) => (i ? p : { ...p, where })) }];
  const ready = async () => {
    await at("diner", 7);
    const b = page.getByRole("button", { name: "Download PDF" }).first();
    await b.waitFor();
    await until(async () => (await b.isEnabled({ timeout: 3000 })) || /on the map|prices and your own costs/i.test(await page.locator("body").innerText()), Boolean, 40_000);
    await page.waitForTimeout(400);
    return b.isEnabled({ timeout: 3000 });
  };
  await give("diner", told("By the sink, $45 each"));
  await t.ok("A price written on a map holds the customer's file back", !(await ready()));
  await t.reads("and the review says which words", async () => flat(await page.locator("body").innerText()), /\$45/);
  await give("diner", told("One per door, on the left margin of the dock"));
  await t.ok("Ordinary words for a place don't", await ready());

  // ── The technician's file
  await give("diner", [MAP]);
  await at("diner", 7);
  await page.getByRole("button", { name: "Prepare handoff" }).click();
  const field = await download(page, "e-technician", { button: "Get the technician’s map" }), words = field.text.join(" ");
  await t.ok("The technician's file has every note", NOTES.every((n) => words.includes(n)), words.slice(0, 500));
  await t.ok("The search that found nothing in the customer's file finds them here", /PRIVATE-NOTE/.test(inside(field.bytes)));
  await t.ok("with the groups and where each point stands", /Group A/i.test(words) && /Group B/i.test(words) && /6 ft right, 4 ft down/.test(words), words.slice(0, 500));
  await t.ok("Every page of it says that it is internal", field.text.every((x) => /INTERNAL ONLY/i.test(x)) && /internal/i.test(field.called), field.called);
  await t.ok("It says that nothing is sold yet", field.text.every((x) => /NOT SOLD/i.test(x)));

  // ── The quote, before and after drawing in the app
  const figures = async (id) => {
    const out = [];
    for (const step of [4, 5]) {
      await at(id, step);
      await page.locator("main").first().getByText(/price per service/i).first().waitFor();
      await page.waitForTimeout(700);
      out.push(flat(await page.locator("main").first().innerText()));
    }
    return out;
  };
  const before = deal(await get("depot")), shown = await figures("depot"), sheet = await paper("depot", "quote-before");
  let e = await openMap(page, s.base, "depot");
  await e.sketch("Blank 200 by 100 ft\noutline 1,1 199,1 199,99 1,99\nrow of 17 bait stations from 10,5 to 190,5\nrow of 9 multi-catch traps from 10,95 to 190,95");
  await e.attach();
  await e.gone();
  await until(() => get("depot"), (p) => p.placementMaps?.length === 1);
  await t.ok("After drawing 26 devices the whole quote is the same: every amount, count, term and key", deal(await get("depot")) === before);
  await page.getByRole("button", { name: "Edit map" }).first().click();
  await e.ready();
  await e.type("remove device 3\nadd bait station at 50,50\nadd fly light at 60,50\nmove device 1 to 12,12");
  await e.attach();
  await e.gone();
  await until(() => get("depot"), (p) => p.placementMaps?.[0].pins.length === 27);
  await t.ok("After moving, adding and removing devices it still is", deal(await get("depot")) === before);
  const after = await figures("depot");
  await t.ok("Labor and Pricing show the same figures", JSON.stringify(after) === JSON.stringify(shown), after.find((x, i) => x !== shown[i])?.slice(0, 300));
  const now = await paper("depot", "quote-after");
  await t.ok("The proposal's own pages say the same", JSON.stringify(now.text.slice(0, sheet.own)) === JSON.stringify(sheet.text));
  await t.reads("The different number of devices is pointed out, and nothing is changed for it", async () => flat(await page.locator("main").first().innerText()), /17 (?:exterior |bait |rodent )*(?:bait )?stations[^.]*quote has 40|quote has 40/i, 3000);

  // ── What was sold keeps its maps
  await at("diner", 7);
  await page.getByRole("button", { name: "Prepare handoff" }).click();
  await until(() => page.getByRole("button", { name: "Record sale" }).first().isEnabled({ timeout: 3000 }), Boolean, 60_000);
  await page.getByRole("button", { name: "Record sale" }).first().click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Record sale" }).last().click();
  await until(() => get("diner"), (p) => !!p.sold);
  const done = await download(page, "e-technician-sold", { button: "Get the technician’s map" });
  await t.ok("After the sale the technician's file says which version was sold", done.text.every((x) => /SOLD, VERSION 1/i.test(x)), done.text[0].slice(0, 200));
  await t.ok("and has the notes still", NOTES.every((n) => done.text.join(" ").includes(n)));

  // ── A backup, and back again
  await quiet(page, s.base);
  await connect(page);
  await page.goto(`${s.base}/settings`);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save a backup" }).click()]);
  const path = `${OUT}/e-backup.json`;
  await file.saveAs(path);
  const raw = readFileSync(path, "utf8"), had = await get("depot"), kept = await get("diner");
  await t.ok("A backup has the maps, and no key", JSON.parse(raw).data.proposals.find((p) => p.id === "depot").placementMaps[0].pins.length === 27 && !raw.includes("sk-ant"));
  await quiet(page, s.base);
  await put(page, "proposals", [{ ...had, placementMaps: [] }, { ...kept, placementMaps: [] }]);
  await page.goto(`${s.base}/settings`);
  await page.getByLabel("Backup file").setInputFiles(path);
  await page.getByRole("dialog").getByRole("button").filter({ hasText: /add|merge|keep|combine/i }).first().click();
  await until(() => get("depot"), (p) => p.placementMaps?.length === 1);
  await t.ok("Restored, every map is back as it was", JSON.stringify((await get("depot")).placementMaps) === JSON.stringify(had.placementMaps) && JSON.stringify((await get("diner")).placementMaps) === JSON.stringify(kept.placementMaps));

  await t.ok("No errors on the page", !s.errors.length, s.errors.join(" | "));
  await s.ctx.close();
}
