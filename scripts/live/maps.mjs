/**
 * Placement maps, drawn through the editor the way a rep does it: from a description, changed in words, with more
 * devices in words, and from a picture. Four requests in all. The site, its sizes and its notes are invented, and
 * the picture is the editor's own example suite, rendered without a word on it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { flat, rail, until } from "./desk.mjs";
import { readPdf } from "./pdf.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const one = (t) => t.replace(/\s+/g, " ").trim();
const editor = (page) => page.frameLocator('iframe[title="Map editor"]');
const part = (page, css) => editor(page).locator(`${css}:visible`).first();
/** Presses one of the editor's own buttons. */
const act = (page, name, value) => part(page, `[data-a="${name}"]${value == null ? "" : `[data-v="${value}"]`}`).click();
const card = (page) => page.getByTestId("maps");
const mapsIn = async (h, page, memo) => (await h.table(page, "proposals")).find((p) => p.id === memo.job.id)?.placementMaps ?? [];
const opened = async (page) => {
  await page.getByRole("dialog", { name: "Placement map" }).waitFor({ timeout: 15_000 });
  await part(page, "#view").waitFor({ timeout: 20_000 });
  await sleep(900);
};
/** What the editor says right now, in its question or in a short notice. */
const said = async (page) => (await editor(page).locator("#err:visible, #toast:visible").first().innerText({ timeout: 300 }).catch(() => "")).trim();
/**
 * Sends a request and waits for what the AI makes of it: `result` is what the editor shows then, or null when the
 * drawing itself is the answer. Returns what went wrong, in the app's words, or an empty text.
 */
async function ask(page, button, result, ms) {
  // A short notice from the step before would look like an answer.
  await editor(page).locator("#toast").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  await act(page, button);
  const seen = (css) => editor(page).locator(css).first().isVisible().catch(() => false);
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    if (await seen(".working")) continue;
    if (result ? await seen(result) : !(await seen("dialog#modal[open]"))) return "";
    const words = await said(page);
    if (words) return words;
  }
  return "no answer in time";
}
/** Done, into the open proposal or the one that is picked. Returns what stood in the way, in the app's words, or an empty text. */
async function attach(page, to) {
  const happens = (wait) => wait.then(() => true, () => false);
  await act(page, "done");
  if (!(await happens(part(page, "#destination").waitFor({ timeout: 8000 })))) return (await said(page)) || "Done didn't open.";
  if (to) await editor(page).locator(`input[name="destination"][value="${to}"]`).check();
  await act(page, "attach");
  return (await happens(page.getByRole("dialog", { name: "Placement map" }).waitFor({ state: "detached", timeout: 20_000 }))) ? "" : (await said(page)) || "The map wasn't saved.";
}

// ───────────────────────── Reading a drawing ─────────────────────────

/** The outline of a shape on the plan, with its turn. */
const box = (o) => {
  const t = (o.angle * Math.PI) / 180, [c, s] = [Math.abs(Math.cos(t)), Math.abs(Math.sin(t))];
  const [x, y] = [(o.w * c + o.d * s) / 2, (o.w * s + o.d * c) / 2];
  return { left: o.x - x, right: o.x + x, top: o.y - y, bottom: o.y + y };
};
const of = (m, ...kinds) => m.objects.filter((o) => kinds.includes(o.kind));
const outside = (m) => m.objects.filter((o) => { const b = box(o); return b.left < -0.1 || b.top < -0.1 || b.right > m.width + 0.1 || b.bottom > m.depth + 0.1; });
/** Doors in an outer wall that runs left to right. */
const level = (o) => Math.abs(Math.sin((o.angle * Math.PI) / 180)) < 0.2;
const north = (m) => of(m, "door").filter((o) => level(o) && box(o).top < 2);
const south = (m) => of(m, "door").filter((o) => level(o) && box(o).bottom > m.depth - 2);
/** Rows of racks, whichever way they run and however many racks make up a row. Shelves count where no rack is drawn. */
const rows = (all) => {
  const racks = all.some((o) => o.kind === "rack") ? all.filter((o) => o.kind === "rack") : all.filter((o) => o.kind === "shelf");
  const lines = (k) => racks.map((o) => o[k]).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 3).length;
  return { racks: racks.length, rows: [lines("x"), lines("y")], three: racks.length >= 3 && [lines("x"), lines("y")].includes(3) };
};
/** The office, whatever it is called exactly. */
const office = (m) => m.objects.filter((o) => /office/i.test(o.label) && !["door", "wall", "window"].includes(o.kind)).sort((a, b) => b.w * b.d - a.w * a.d)[0];
/** The building on a site: what its walls, rooms and doors reach, or the block it is drawn as. */
const building = (m) => {
  const all = of(m, "wall", "door", "window", "room", "building").map(box);
  return { left: Math.min(...all.map((b) => b.left)), top: Math.min(...all.map((b) => b.top)), right: Math.max(...all.map((b) => b.right)), bottom: Math.max(...all.map((b) => b.bottom)) };
};
const middle = (all, k) => all.reduce((sum, o) => sum + o[k], 0) / all.length;
const list = (m) => m.pins.map((p, i) => `${i + 1} ${p.type} at ${p.x}, ${p.y} (${p.where})`).join("; ");
/** Every shape with its place and size. The order they are drawn in says nothing. */
const shapes = (m) => m.objects.map(({ kind, label, x, y, w, d, angle }) => JSON.stringify([kind, label, x, y, w, d, angle])).sort().join();

/** The words the rep typed went out, and nothing of the proposal, its price, its people or a private note. */
function apart(s, from, turn, h, words) {
  // A picture is a long row of letters in which any word can turn up by chance.
  const calls = s.calls.slice(from), raw = calls.map((c) => c.raw ?? "").join("\n").replace(/[A-Za-z0-9+/=]{400,}/g, "");
  return [
    h.pass("one_call", "One request for one question", calls.length === 1, `${calls.length} requests`),
    h.pass("asked", "The rep's words went out", raw.includes(JSON.stringify(words).slice(1, -1).slice(0, 60)), calls[0]?.sent?.slice(0, 160)),
    h.pass("private", "No customer, price, note or other word of the proposal went out", !!raw && !turn.never.test(raw), raw.match(turn.never)?.[0] ?? ""),
  ];
}

export const MAPS = {
  /** A plain proposal by hand, with a price, a contact and a note for the rep, and its PDF before there is a map. */
  async start(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    await page.getByRole("button", { name: "Step by step" }).click();
    await page.waitForURL(/proposal\?id=/, { timeout: 20_000 });
    for (const [label, value] of Object.entries(turn.fields)) await page.getByLabel(label, { exact: true }).fill(value);
    await sleep(700);
    const id = new URL(page.url()).searchParams.get("id");
    await h.go(s, `proposal?id=${id}&step=5`);
    await page.getByLabel("Your price").fill(turn.price);
    await page.getByRole("button", { name: /^2×/ }).first().click();
    await sleep(700);
    await h.go(s, `proposal?id=${id}&step=7`);
    await page.getByRole("button", { name: /^Notes for yourself/ }).click();
    await page.getByLabel("Never in the customer PDF").fill(turn.note);
    await sleep(700);
    memo.job = (await h.table(page, "proposals")).find((p) => p.id === id);
    const save = page.getByRole("button", { name: "Download PDF" });
    await until(async () => String(await save.isEnabled()), (x) => x === "true", 60_000);
    out.push(h.pass("ready", "The proposal can go out", await save.isEnabled(), await flat(page.getByRole("region", { name: "Quality review" }))));
    memo.own = await pdfOf(s, `${name}-before`, h);
    out.push(h.pass("empty", "The proposal says what a map is for, and offers to create one", /Draw the site/.test(await flat(card(page))) && (await card(page).getByRole("button", { name: "Create map" }).count()) === 1));
    return out;
  },

  /** The AI draws the site from the rep's words. What it drew is measured against them. */
  async draw(s, name, memo, turn, h) {
    const { page } = s, out = [], from = s.calls.length, before = JSON.stringify(memo.job.quote);
    await h.go(s, `proposal?id=${memo.job.id}&step=3`);
    await card(page).getByRole("button", { name: "Create map" }).click();
    await opened(page);
    await part(page, "#brief").fill(turn.brief);
    await h.shot(s, `${name}-brief`, false);
    const wrong = await ask(page, "draftAI", null, h.WAIT);
    if (wrong) return [h.pass("drawn", `${h.ai} drew the site`, false, wrong)];
    await sleep(1200);
    await h.shot(s, `${name}-3d`, false);
    await act(page, "plan");
    await sleep(700);
    await h.shot(s, `${name}-plan`, false);
    const held = await attach(page);
    await Promise.allSettled(s.pending);
    const [m] = await mapsIn(h, page, memo);
    out.push(h.pass("drawn", `${h.ai} drew the site, and Done put it into the open proposal`, !held && !!m, held || (await flat(card(page)))));
    if (!m) return out;
    out.push(h.pass("size", "It is 90 by 60 feet, as the rep said", m.width === 90 && m.depth === 60, `${m.width} × ${m.depth}`));
    out.push(h.pass("doors", "Two receiving doors in the north wall and one entrance in the south wall", north(m).length === 2 && south(m).length === 1, of(m, "door").map((o) => `${o.label || "door"} at ${o.x}, ${o.y}`).join("; ")));
    const r = rows(m.objects.filter((x) => x.y > m.depth * 0.12 && x.y < m.depth * 0.88));
    out.push(h.pass("racks", "Three rows of racks in the middle", r.three, JSON.stringify(r)));
    const o = office(m);
    out.push(h.pass("office", "The office is in the southwest corner", !!o && o.x < 45 && o.y > 30, o ? `${o.label} at ${o.x}, ${o.y}` : "no room called office"));
    const sides = north(m).map((d) => { const b = box(d), by = m.pins.filter((p) => p.y < 9); return [by.filter((p) => p.x <= b.left + 0.5 && p.x > b.left - 9).length, by.filter((p) => p.x >= b.right - 0.5 && p.x < b.right + 9).length]; });
    out.push(h.pass("points", "Four monitors: one on each side of each receiving door", m.pins.length === 4 && m.pins.every((p) => /monitor/i.test(p.type)) && sides.length === 2 && sides.flat().every((n) => n >= 1), `${JSON.stringify(sides)} ${list(m)}`));
    out.push(h.pass("inside", "Every shape lies inside the plan", !outside(m).length, outside(m).map((x) => `${x.kind} ${x.label} at ${x.x}, ${x.y}`).join("; ")));
    out.push(h.pass("draft", "It is a draft until the rep has checked it", m.verified === false && m.assumptions.length > 0, m.assumptions.join(" / ")));
    out.push(...apart(s, from, turn, h, turn.brief));
    const now = (await h.table(page, "proposals")).find((p) => p.id === memo.job.id);
    out.push(h.pass("quote", "The quote didn't move", JSON.stringify(now.quote) === before));
    await h.shot(s, `${name}-card`, false);
    return out;
  },

  /** Moves one device and takes one away in words. Everything else stays, and so do the technician's notes. */
  async change(s, name, memo, turn, h) {
    const { page } = s, out = [], from = s.calls.length;
    await h.go(s, `proposal?id=${memo.job.id}&step=3`);
    await card(page).getByRole("button", { name: "Edit map" }).click();
    await opened(page);
    for (const [i, note] of turn.notes.entries()) {
      if (!note) continue;
      await act(page, "pickPin", i);
      await part(page, "#note").fill(note);
      await act(page, "editSave");
      await part(page, '[data-a="clear"]').click({ timeout: 2000 }).catch(() => {});
    }
    const [was] = await mapsIn(h, page, memo);
    await act(page, "textEdit");
    await part(page, "#directions").fill(turn.words);
    const wrong = await ask(page, "previewEdit", "#afterEdit", h.WAIT);
    if (wrong) return [h.pass("changed", `${h.ai} changed the plan`, false, wrong)];
    await sleep(500);
    await h.shot(s, `${name}-preview`, false);
    out.push(h.pass("preview", "The rep sees first what moves and what goes", /\b1 (?:\w+ )?moved/.test(one(await part(page, "#modal").innerText())) && /\b1 (?:\w+ )?removed/.test(one(await part(page, "#modal").innerText())), one(await part(page, "#modal").innerText()).slice(0, 300)));
    await act(page, "applyEdit");
    await sleep(400);
    const held = await attach(page);
    await Promise.allSettled(s.pending);
    const [m, more] = await mapsIn(h, page, memo);
    out.push(h.pass("same_map", "Done keeps it as the same map", !held && !more && m.id === was.id, held));
    const at = (i) => m.pins.find((p) => p.id === was.pins[i].id);
    out.push(h.pass("gone", "Monitor 2 is gone, and only that one", m.pins.length === 3 && !at(1) && !!at(0) && !!at(2) && !!at(3), list(m)));
    const door = south(m)[0], third = at(2);
    out.push(h.pass("moved", "Monitor 3 stands on the right side of the staff entrance", !!door && !!third && third.x >= box(door).right - 0.5 && third.x < box(door).right + 10 && third.y > m.depth - 10 && !!third.where, third && door ? `entrance at ${door.x}, monitor at ${third.x}, ${third.y} (${third.where})` : ""));
    out.push(h.pass("still", "The other two didn't move and kept their words", [0, 3].every((i) => at(i) && at(i).x === was.pins[i].x && at(i).y === was.pins[i].y && at(i).where === was.pins[i].where)));
    out.push(h.pass("shapes", "No wall, door or rack changed", shapes(m) === shapes(was) && m.width === was.width && m.depth === was.depth));
    out.push(h.pass("notes", "The technician's notes stayed with their devices", at(0)?.note === turn.notes[0] && at(2)?.note === turn.notes[2], JSON.stringify(m.pins.map((p) => p.note))));
    out.push(...apart(s, from, turn, h, turn.words));
    return out;
  },

  /** More devices in words, onto a plan that doesn't change. */
  async add(s, name, memo, turn, h) {
    const { page } = s, out = [], from = s.calls.length, [was] = await mapsIn(h, page, memo);
    await h.go(s, `proposal?id=${memo.job.id}&step=3`);
    await card(page).getByRole("button", { name: "Edit map" }).click();
    await opened(page);
    await part(page, "#command").fill(turn.words);
    const wrong = await ask(page, "locate", '[data-a="acceptPins"]', h.WAIT);
    if (wrong) return [h.pass("added", `${h.ai} placed the devices`, false, wrong)];
    await sleep(400);
    await h.shot(s, `${name}-check`, false);
    await act(page, "acceptPins");
    await sleep(400);
    const held = await attach(page);
    await Promise.allSettled(s.pending);
    const [m] = await mapsIn(h, page, memo), o = office(m), b = o && box(o), fresh = m.pins.slice(was.pins.length);
    out.push(h.pass("added", "Two bait stations more, after the devices that were there", !held && m.pins.length === was.pins.length + 2 && fresh.every((p) => /bait station/i.test(p.type)), held || list(m)));
    out.push(h.pass("where", "They stand in the office, along its west wall, each on a spot of its own", !!b && fresh.length === 2 && fresh.every((p) => p.x > b.left - 1 && p.x < b.left + 6 && p.y > b.top - 1 && p.y < b.bottom + 1 && !!p.where) && Math.hypot(fresh[0].x - fresh[1].x, fresh[0].y - fresh[1].y) > 1, `${o ? JSON.stringify(b) : "no office"} ${fresh.map((p) => `${p.x}, ${p.y}`).join("; ")}`));
    out.push(h.pass("kept", "Everything that was there is as it was", JSON.stringify(m.pins.slice(0, was.pins.length)) === JSON.stringify(was.pins) && shapes(m) === shapes(was)));
    out.push(...apart(s, from, turn, h, turn.words));
    return out;
  },

  /** A picture of a room instead of a photo: a new map from the page of all maps, into the proposal the rep picks. */
  async picture(s, name, memo, turn, h) {
    const { page } = s, out = [], from = s.calls.length;
    const real = JSON.parse(readFileSync(turn.suite, "utf8")), file = join(h.OUT, `${name}-photo.jpg`);
    const studio = await s.ctx.newPage();
    await studio.addScriptTag({ path: "maps/src/scene.js" });
    const url = await studio.evaluate((m) => window.MapScene.render({ ...m, pins: [], objects: m.objects.map((o) => ({ ...o, label: "" })) }, "hero", 1600, 1000).toDataURL("image/jpeg", 0.9), real);
    await studio.close();
    writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
    await h.go(s, "");
    await rail(page, "Placement maps").click();
    await page.waitForURL(/\/maps/);
    await page.getByRole("button", { name: "New map" }).click();
    await opened(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 15_000 }), act(page, "photo")]);
    await chooser.setFiles(file);
    await part(page, ".thumb").waitFor({ timeout: 15_000 });
    await part(page, "#brief").fill(turn.brief);
    const wrong = await ask(page, "draftAI", null, h.WAIT);
    if (wrong) return [h.pass("seen", `${h.ai} drew the room from the picture`, false, wrong)];
    await sleep(1200);
    await h.shot(s, `${name}-3d`, false);
    await act(page, "plan");
    await sleep(700);
    await h.shot(s, `${name}-plan`, false);
    const held = await attach(page, memo.job.id);
    await page.waitForURL(new RegExp(`id=${memo.job.id}`), { timeout: 20_000 }).catch(() => {});
    await Promise.allSettled(s.pending);
    const all = await mapsIn(h, page, memo), m = all.at(-1);
    out.push(h.pass("seen", `${h.ai} drew the room from the picture, and it is the second map of the proposal that was picked`, !held && all.length === 2 && page.url().includes(memo.job.id), held || all.map((x) => x.area).join(", ")));
    if (all.length !== 2) return out;
    out.push(h.pass("size", "It has the size the rep gave", m.width === real.width && m.depth === real.depth, `${m.width} × ${m.depth}`));
    // What an AI calls a fixture can differ from one time to the next. That it is there, and where, can't.
    const left = m.objects.filter((o) => o.x < m.width * 0.65), r = rows(left), racks = left.filter((o) => ["rack", "shelf"].includes(o.kind));
    const [desks, tables, kitchen, doors] = [of(m, "desk"), of(m, "table", "round"), of(m, "sink", "counter", "fridge"), of(m, "door")];
    const seen = JSON.stringify(Object.fromEntries([...new Set(m.objects.map((o) => o.kind))].map((k) => [k, of(m, k).length])));
    out.push(h.pass("fixtures", "Three rows of racks, the desks, the table and the kitchen of the picture are on it", r.three && desks.length >= 1 && tables.length >= 1 && kitchen.length >= 1, `${JSON.stringify(r)} ${seen}`));
    out.push(h.pass("doors", "Its doors are on it, all in the long wall at the front", doors.length >= 2 && south(m).length >= 2, doors.map((o) => `${o.x}, ${o.y}`).join("; ")));
    out.push(h.pass("layout", "Things stand where they stand in the room: racks on the left, desks on the right, the kitchen behind them", !!(racks.length && desks.length && kitchen.length) && middle(racks, "x") < Math.min(...desks.map((o) => o.x)) && middle(kitchen, "y") < middle(desks, "y") && middle(kitchen, "x") > m.width / 2, [["racks", racks], ["desks", desks], ["kitchen", kitchen]].map(([k, all]) => (all.length ? `${k} ${middle(all, "x").toFixed(1)}, ${middle(all, "y").toFixed(1)}` : `no ${k}`)).join("; ")));
    out.push(h.pass("no_points", "No device was made up", !m.pins.length, list(m)));
    out.push(h.pass("inside", "Every shape lies inside the plan", !outside(m).length, outside(m).map((x) => `${x.kind} ${x.label} at ${x.x}, ${x.y}`).join("; ")));
    out.push(h.pass("careful", "It says that a picture is no measurement", /photo/i.test(m.assumptions[0] ?? ""), m.assumptions.join(" / ")));
    out.push(...apart(s, from, turn, h, turn.brief));
    await h.shot(s, `${name}-card`, false);
    return out;
  },

  /** Devices that stand outside. The plan needs ground around the building then, and the building keeps its real size. */
  async around(s, name, memo, turn, h) {
    const { page } = s, out = [], from = s.calls.length, before = (await mapsIn(h, page, memo)).length;
    await h.go(s, `proposal?id=${memo.job.id}&step=3`);
    await card(page).getByRole("button", { name: "Add another map" }).click();
    await opened(page);
    await part(page, "#brief").fill(turn.brief);
    const wrong = await ask(page, "draftAI", null, h.WAIT);
    if (wrong) return [h.pass("drawn", `${h.ai} drew the building`, false, wrong)];
    await sleep(1200);
    await h.shot(s, `${name}-3d`, false);
    await act(page, "plan");
    await sleep(700);
    await h.shot(s, `${name}-plan`, false);
    const held = await attach(page);
    await Promise.allSettled(s.pending);
    const all = await mapsIn(h, page, memo), m = all.at(-1);
    out.push(h.pass("drawn", `${h.ai} drew the building, and it is one more map of the proposal`, !held && all.length === before + 1, held || all.map((x) => x.area).join(", ")));
    if (all.length !== before + 1) return out;
    const b = building(m), near = 0.6;
    out.push(h.pass("size", "The building is 120 by 80 feet, as the rep said", Math.abs(b.right - b.left - 120) <= 1 && Math.abs(b.bottom - b.top - 80) <= 1, `${(b.right - b.left).toFixed(1)} × ${(b.bottom - b.top).toFixed(1)} on a plan of ${m.width} × ${m.depth}`));
    const sides = [m.pins.filter((p) => p.y < b.top + near), m.pins.filter((p) => p.x > b.right - near), m.pins.filter((p) => p.y > b.bottom - near), m.pins.filter((p) => p.x < b.left + near)];
    out.push(h.pass("points", "Twelve bait stations, each of them outside the walls", m.pins.length === 12 && m.pins.every((p) => /bait station/i.test(p.type)) && new Set(sides.flat()).size === 12, list(m)));
    out.push(h.pass("around", "They stand on all four sides, well apart from each other", sides.every((x) => x.length > 0) && m.pins.every((p, i) => m.pins.every((q, k) => k <= i || Math.hypot(p.x - q.x, p.y - q.y) >= 10)), sides.map((x) => x.length).join(", ")));
    out.push(h.pass("inside", "Every shape lies inside the plan", !outside(m).length, outside(m).map((x) => `${x.kind} ${x.label} at ${x.x}, ${x.y}`).join("; ")));
    out.push(...apart(s, from, turn, h, turn.brief));
    return out;
  },

  /** The finished PDF: the proposal's own pages as before, then the maps, without anything private. */
  async pdf(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, `proposal?id=${memo.job.id}&step=7`);
    const save = page.getByRole("button", { name: "Download PDF" });
    await until(async () => String(await save.isEnabled()), (x) => x === "true", 90_000);
    out.push(h.pass("ready", "The proposal with its maps can go out", await save.isEnabled(), await flat(page.getByRole("region", { name: "Quality review" }))));
    await page.evaluate(() => scrollTo(0, 0));
    await h.shot(s, `${name}-review`, false);
    const [maps, pdf] = [await mapsIn(h, page, memo), await pdfOf(s, name, h)], own = memo.own.pages.length;
    const behind = pdf.pages.slice(own), text = one(behind.map((p) => p.text).join(" "));
    out.push(h.pass("own", "The proposal's own pages are word for word what they were", memo.own.pages.every((p, i) => one(p.text) === one(pdf.pages[i].text)), `${own} pages`));
    out.push(h.pass("pages", "Every map has its pages behind them", behind.length >= maps.length, `${behind.length} pages for ${maps.length} maps`));
    const places = maps.flatMap((m) => m.pins.map((p) => p.where)).filter((w) => w && !text.toLowerCase().includes(one(w).toLowerCase()));
    out.push(h.pass("listed", "Every device is listed with its place", !places.length, `missing: ${places.join(", ") || "none"}`));
    const hidden = [...turn.hidden, ...maps.flatMap((m) => [...m.pins.map((p) => p.note), ...m.assumptions])].filter(Boolean), leaked = hidden.filter((x) => one(pdf.text).includes(one(x)));
    out.push(h.pass("private", "No note, assumption or word of the rep to the AI is in it", !leaked.length, leaked.join(" / ")));
    out.push(h.pass("whole", "Nothing is cut off", pdf.pages.every((p) => !p.clipped), pdf.pages.map((p, i) => (p.clipped ? `page ${i + 1}` : "")).filter(Boolean).join(", ")));
    return out;
  },
};

/** Downloads the customer's PDF, keeps it with a picture of each page, and reads it. */
async function pdfOf(s, name, h) {
  const { page } = s;
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByRole("button", { name: "Download PDF" }).click()]);
  const file = join(h.OUT, `${name}.pdf`);
  await d.saveAs(file);
  h.picture(file, name);
  return readPdf(file);
}
