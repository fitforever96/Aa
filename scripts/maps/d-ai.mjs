// The AI, with answers this script makes up: a drawing, more devices, a change, and everything that can go wrong with them.
import { flat, made, put, quiet, seed, sleep, stored } from "./stage.mjs";
import { editor, openMap, same, until } from "./map.mjs";
import { asked, connect, HOST, pretend } from "./ai.mjs";

const o = (kind, label, x, y, w, d, angle = 0) => ({ kind, label, x, y, w, d, angle });
const at = (type, where, x, y, more = {}) => ({ type, where, x, y, group: "", ...more });
/** A parts room with two doors in the north wall, as a good answer would have it. */
const ROOM = {
  title: "Parts room", area: "Main floor", width: 60, depth: 40,
  objects: [o("wall", "", 7.5, 0.3, 15, 0.4), o("door", "Door 1", 20, 0.3, 10, 0.4), o("wall", "", 30, 0.3, 10, 0.4), o("door", "Door 2", 40, 0.3, 10, 0.4), o("wall", "", 52.5, 0.3, 15, 0.4), o("wall", "", 0.3, 20, 39.8, 0.4, 90), o("wall", "", 59.7, 20, 39.8, 0.4, 90), o("wall", "", 30, 39.7, 60, 0.4)],
  pins: [at("Monitor", "Left of door 1", 13.5, 1.5), at("Monitor", "Right of door 1", 26.5, 1.5), at("Monitor", "Left of door 2", 33.5, 1.5), at("Monitor", "Right of door 2", 46.5, 1.5)],
  assumptions: ["The depth of the room was not given."],
};
const WORDS = "A 60 by 40 ft parts room. Two receiving doors on the north wall. One monitor on each side of each door.";

/** A map with something private in every place that has room for it. */
const SECRET = {
  version: 1, id: "map-secret", title: "Meridian Works", area: "Receiving", width: 50, depth: 30, angle: -16, pitch: 52, demo: false, verified: true, scope: "PRIVATE-SCOPE of the work.", source: "PRIVATE-SOURCE", assumptions: ["PRIVATE-ASSUMED: the wall is brick."],
  objects: [{ id: "o1", ...o("door", "Dock door", 25, 0.3, 10, 0.4) }, { id: "o2", ...o("desk", "Desk", 40, 20, 6, 3) }],
  pins: [
    { id: "p1", type: "Monitor", where: "PRIVATE-WHERE left of the dock", note: "PRIVATE-NOTE key under the mat 4417", group: "A", x: 18, y: 2 },
    { id: "p2", type: "Monitor", where: "PRIVATE-WHERE right of the dock", note: "PRIVATE-NOTE dog in the yard", group: "B", x: 32, y: 2 },
    { id: "p3", type: "Bait station", where: "PRIVATE-WHERE at the gate", note: "PRIVATE-NOTE gate code 9920", group: "A", x: 4, y: 26 },
  ],
};
/** What must never be in a request: what is private on the map, the proposal, the rep and the memory. */
const PRIVATE = /PRIVATE-\w+[^"\\]*|4417|9920|\$171|\$265|\$530|\$185|\$370|2650{2}|1850{2}|Meridian Works|Birch Street|Riley Chen|Casey Morgan|Jordan Sample|jordan@example\.com|555-0142|45402|43604|Dayton|Toledo/;

export default async function run(t, { profile }) {
  let reply = () => ({ map: ROOM });
  const s = await profile({ outside: pretend((x) => reply(x)) }), page = await s.page(), stopped = [];
  t.watch(page);
  page.on("requestfailed", (r) => r.method() === "POST" && stopped.push(r.failure()?.errorText ?? "failed"));
  const rows = made();
  rows.find((p) => p.id === "works").placementMaps = [structuredClone(SECRET)];
  await seed(page, s.base, rows, { knowledge: [{ id: "doc_master_memory", name: "Memory", text: "PRIVATE-MEMORY of the rep.", uploadedAt: new Date().toISOString() }] });
  const maps = async (id) => (await stored(page, "proposals", id)).placementMaps ?? [];
  const calls = () => s.sent.length, last = () => asked(s.sent.at(-1)?.body);
  /** What a question of the editor says went wrong, and what it says in passing at the edge. */
  const error = (e) => e.f.locator("dialog[open] [role=alert]:visible").first().innerText({ timeout: 8000 }).then(flat).catch(() => "");
  const passing = (e) => e.f.locator("#toast:visible, #note:visible").first().innerText({ timeout: 800 }).then(flat).catch(() => "");
  const set = async (how) => (await quiet(page, s.base), connect(page, how));
  const tab = (e, v) => e.act("tab", v).click();
  const edit = async () => {
    await page.goto(`${s.base}/proposal?id=works&step=3`);
    await page.getByRole("button", { name: "Edit map" }).first().click();
    const e = editor(page);
    await e.ready();
    // What an earlier case left unfinished isn't wanted here.
    if (await e.act("forget").isVisible().catch(() => false)) await e.act("forget").click();
    return e;
  };

  await t.ok("The search for private words finds them where they are kept", PRIVATE.test(JSON.stringify(rows[1])) && PRIVATE.test("the dog, gate code 9920") && !PRIVATE.test(JSON.stringify(ROOM)));

  // ── Without a key, and without permission
  for (const [name, how] of [["No key", { key: false, consent: false }], ["No permission", { key: true, consent: false }]]) {
    await set(how);
    let e = await openMap(page, s.base, "diner");
    if (await e.act("forget").isVisible().catch(() => false)) await e.act("forget").click();
    await t.ok(`${name}: no button promises an AI, and it says where to connect one`, !/(?:draw|place) with|ask claude/i.test(await e.text()) && /settings/i.test(await e.text()), (await e.text()).slice(0, 400));
    await e.f.locator("#brief").fill("A 60 x 40 ft clinic, entrance on the left, front desk and two monitors along the back wall");
    await e.act("draftLocal").click();
    await e.dialog.waitFor({ state: "hidden" });
    await tab(e, "output");
    await t.ok(`${name}: a quick sketch is called one, and names no AI`, /quick sketch/i.test(await e.text()) && !/claude|openai/i.test(await e.text()), (await e.text()).slice(-300));
    await e.act("exit").click();
    await e.act("leaveLost").click();
    await e.gone();
  }
  await t.ok("Neither sent anything", calls() === 0, calls());

  // ── A drawing from words
  await set({});
  let e = await openMap(page, s.base, "diner");
  await e.f.locator("#brief").fill(WORDS);
  await e.act("draftAI").click();
  await e.dialog.waitFor({ state: "hidden" });
  let d = await e.drawing();
  await t.ok("The drawing is the one from the answer", String(d.size) === "60,40" && d.shapes.length === 8 && d.pins.length === 4 && same(d.pins[0].x, 13.5), JSON.stringify(d));
  await tab(e, "output");
  await t.reads("It says who drew it, that it is a draft, and what to check", e.text, (x) => /Claude · text/.test(x) && /The depth of the room was not given/.test(x) && /Draft/i.test(x));
  await t.ok("One request went to the chosen AI", calls() === 1 && s.sent[0].url.includes(HOST.claude), s.sent.map((x) => x.url).join(" "));
  await t.ok("It has the words of the rep, no picture and no plan", last().words.includes("Two receiving doors") && !last().images.length && !/existingPlan":\{/.test(last().words), last().words);
  await t.ok("Nothing private is in it", !PRIVATE.test(last().raw), PRIVATE.exec(last().raw)?.[0]);
  await t.ok("It is not in the proposal before the rep attaches it", !(await maps("diner")).length);
  await e.attach();
  await e.gone();
  let [map] = await until(() => maps("diner"), (m) => m.length === 1);
  await t.ok("Attached it is still an estimate from the AI", map.source === "Claude · text" && map.verified === false && map.assumptions.some((x) => /depth of the room/.test(x)), `${map.source} ${map.verified}`);

  // ── More devices
  e = await edit();
  const before = JSON.stringify(await e.drawing());
  reply = () => ({ pins: [at("Monitor", "Left of the desk", 35, 20), at("Monitor", "Right of the desk", 45, 20)] });
  await e.f.locator("#command").fill("Add two monitors, one on each side of the desk");
  await e.act("locate").click();
  await e.f.locator("#proposed").waitFor();
  await t.ok("New devices are shown before they are added", /2 new devices/.test(await e.title()), await e.title());
  await t.ok("The request has the bare drawing", /"Dock door"/.test(last().words) && /existingPlan/.test(last().words), last().words);
  await t.ok("and nothing private: no note, place, group, assumption, name or price", !PRIVATE.test(last().raw) && !/"group":"[AB]"/.test(last().words), PRIVATE.exec(last().raw)?.[0] ?? last().words);
  await e.act("acceptPins").click();
  await e.dialog.waitFor({ state: "hidden" });
  d = await e.drawing();
  await t.ok("Added, they come after the others", d.pins.length === 5 && same(d.pins[3].x, 35) && same(d.pins[4].x, 45), JSON.stringify(d.pins));
  await e.act("undo").click();
  await t.ok("Undo takes them off again", JSON.stringify(await e.drawing()) === before);

  // ── A change in the rep's own words
  const ask = async (words) => {
    await e.act("textEdit").click();
    const free = e.act("editMode", "ai");
    if (await free.count()) await free.click();
    await e.f.locator("#directions").fill(words);
    await e.act("previewEdit").click();
  };
  const plan = (pins, more = {}) => ({ map: { width: 50, depth: 30, objects: SECRET.objects.map(({ id: _, ...x }) => x), pins, assumptions: [], ...more } });
  reply = () => plan([at("Monitor", "Beside the desk", 36, 20, { originalIndex: 1 }), at("Bait station", "", 4, 26, { originalIndex: 3 }), at("Insect light", "Above the desk", 44, 16, { originalIndex: 0 })]);
  await ask("Move monitor 1 beside the desk, remove monitor 2 and add an insect light above the desk");
  await e.f.locator("#afterEdit").waitFor();
  await t.reads("The change is shown with what is added, moved and removed", e.text, (x) => /1 device added/.test(x) && /1 device moved/.test(x) && /1 device removed/.test(x));
  await t.ok("Nothing private is in this request either", !PRIVATE.test(last().raw) && !/"group":"[AB]"/.test(last().words), PRIVATE.exec(last().raw)?.[0] ?? last().words);
  await e.act("applyEdit").click();
  await e.dialog.waitFor({ state: "hidden" });
  await e.attach();
  await e.gone();
  [map] = await until(() => maps("works"), (m) => m[0]?.source !== "PRIVATE-SOURCE");
  const [one, two, three] = map.pins;
  await t.ok("The moved device keeps its note, its group and its number", map.pins.length === 3 && one.id === "p1" && one.note === SECRET.pins[0].note && one.group === "A" && one.where === "Beside the desk", JSON.stringify(one));
  await t.ok("The one that stayed keeps its words", two.id === "p3" && two.where === SECRET.pins[2].where && two.note === SECRET.pins[2].note && two.group === "A", JSON.stringify(two));
  await t.ok("The new one has no note, and the removed one took its own along", three.type === "Insect light" && three.note === "" && !JSON.stringify(map).includes("dog in the yard"), JSON.stringify(three));

  // ── Answers that can't be used
  e = await edit();
  const same3 = JSON.stringify(await e.drawing()), moved = (x) => at("Monitor", "Near the wall", x, 20, { originalIndex: 1 }), stands = [at("Monitor", "", 36, 20, { originalIndex: 1 }), at("Bait station", "", 4, 26, { originalIndex: 2 }), at("Insect light", "", 44, 16, { originalIndex: 3 })];
  const useless = [
    ["no plan at all", "I moved the desk for you.", "Move the desk to the left"],
    ["half an answer", '{"map":{"width":50,"depth":30,"objects":[{"kind":"door"', "Move the desk to the left"],
    ["a device outside the site", plan([moved(71), stands[1], stands[2]]), "Move monitor 1 to the right"],
    ["a device with somebody else's number", plan([stands[0], { ...stands[1], originalIndex: 1 }, stands[2]]), "Move monitor 1 to the right"],
    ["a device lost without a word", plan([stands[0], stands[2]]), "Move the desk to the left"],
  ];
  for (const [name, answer, words] of useless) {
    reply = () => answer;
    await ask(words);
    const said = await error(e);
    await t.ok(`An answer with ${name} is refused in plain words`, said.length > 20 && !(await e.f.locator("#afterEdit").isVisible()) && !/json|schema|undefined|zod|invalid_/i.test(said), said || (await e.text()).slice(0, 200));
    await t.ok("and the words are still there to try again", (await e.f.locator("#directions").inputValue().catch(() => "")) === words);
    await page.keyboard.press("Escape");
    await e.dialog.waitFor({ state: "hidden" });
  }
  await t.ok("After five of them the map is as it was", JSON.stringify(await e.drawing()) === same3);
  reply = () => ({ pins: [at("Monitor", "One", 10, 10), at("Monitor", "Two", 12, 10), at("Monitor", "Three", 14, 10)] });
  await e.f.locator("#command").fill("Add two monitors along the back wall");
  await e.act("locate").click();
  await t.reads("Three devices instead of the two that were asked for are refused", async () => `${await passing(e)} ${await e.said()}`, /asked for 2.*placed 3/i);
  await page.keyboard.press("Escape");
  for (const [name, refusal, says] of [["A key that isn’t accepted", { status: 401, type: "authentication_error" }, /key/i], ["No credit", { status: 400, type: "Your credit balance is too low" }, /credit|billing/i]]) {
    reply = () => refusal;
    await ask("Move the desk to the left");
    const said = await error(e);
    await t.ok(`${name} is named, and nothing is drawn instead`, says.test(said) && !(await e.f.locator("#afterEdit").isVisible()), said);
    await page.keyboard.press("Escape");
    await e.dialog.waitFor({ state: "hidden" });
  }

  // ── Slow, and called off
  let answered = 0;
  reply = async () => (await sleep(3500), answered++, plan([moved(20), stands[1], stands[2]]));
  const lost = stopped.length;
  await ask("Move monitor 1 to the left");
  await t.reads("While it works the editor says so and counts the time", e.text, (x) => /Claude is working on the change/.test(x) && /0:0[1-3]/.test(x));
  await e.act("stop").click();
  await t.reads("Stop is confirmed at once", () => passing(e), /stopped/i, 2000);
  await until(async () => stopped.length, (n) => n > lost, 3000);
  await t.ok("The request is really called off", stopped.length > lost, stopped.join(", "));
  await page.keyboard.press("Escape");
  await until(async () => answered, (n) => n > 0, 5000);
  await sleep(300);
  await t.ok("The answer that still comes changes nothing", JSON.stringify(await e.drawing()) === same3);
  reply = () => plan([moved(20), stands[1], stands[2]]);
  await ask("Move monitor 1 to the left");
  await e.f.locator("#afterEdit").waitFor();
  await t.ok("The next request works right away", true);
  await page.keyboard.press("Escape");
  await e.act("exit").click();
  if (await e.act("leaveLost").isVisible().catch(() => false)) await e.act("leaveLost").click();
  await e.gone();

  // ── A drawing that fails is not replaced by a sketch
  const had = JSON.stringify(await maps("diner"));
  reply = () => "Sorry, I can only describe it.";
  e = await openMap(page, s.base, "diner");
  await e.f.locator("#brief").fill(WORDS);
  await e.act("draftAI").click();
  const said = await error(e);
  await t.ok("A drawing that fails says so and keeps the words", said.length > 20 && (await e.f.locator("#brief").inputValue()) === WORDS, said);
  await page.keyboard.press("Escape");
  await e.dialog.waitFor({ state: "hidden" });
  d = await e.drawing();
  await t.ok("No sketch from this device takes its place", !d.shapes.length && !d.pins.length, JSON.stringify(d));
  let out = 0;
  reply = async () => (out++, await sleep(2500), { map: ROOM });
  const gone = stopped.length;
  await e.act("new").click();
  await e.f.locator("#brief").fill(WORDS);
  await e.act("draftAI").click();
  await e.act("stop").waitFor();
  // A fast machine leaves before the request is on its way. Then there is nothing to call off.
  await until(async () => out, (n) => n > 0, 8000);
  await page.goBack();
  await until(async () => stopped.length, (n) => n > gone, 4000);
  await t.ok("Leaving in the middle calls the request off and saves nothing", stopped.length > gone && JSON.stringify(await maps("diner")) === had, stopped.length - gone);

  // ── A photo, without where and when it was taken
  const photo = await page.evaluate(() => {
    const c = document.createElement("canvas");
    [c.width, c.height] = [900, 600];
    const g = c.getContext("2d");
    g.fillStyle = "#8899aa";
    g.fillRect(0, 0, 900, 600);
    g.fillStyle = "#334455";
    g.fillRect(200, 150, 300, 260);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  const jpeg = Buffer.from(photo, "base64"), exif = Buffer.from("Exif\0\0PRIVATE-GPS 41.6639 N, 83.5552 W"), size = Buffer.from([0xff, 0xe1, 0, exif.length + 2]);
  reply = () => ({ map: ROOM });
  e = await openMap(page, s.base, "diner");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), e.act("photo").click()]);
  await chooser.setFiles({ name: "room.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([jpeg.subarray(0, 2), size, exif, jpeg.subarray(2)]) });
  await e.f.locator("#thumbs img").waitFor();
  await e.f.locator("#brief").fill("Draw this room.");
  await e.act("draftAI").click();
  await e.dialog.waitFor({ state: "hidden" });
  const sent = Buffer.from(last().images[0] ?? "", "base64");
  await t.ok("A photo goes along as a picture", last().images.length === 1 && sent[0] === 0xff && sent.length > 1000, last().images.length);
  await t.ok("without the place it was taken at", !sent.includes("PRIVATE-GPS") && !sent.includes("Exif"));
  await tab(e, "output");
  await t.reads("It says that it was drawn from a photo", e.text, /Claude · photo/);
  await e.act("exit").click();
  await e.act("leaveLost").click();
  await e.gone();

  // ── The other AI
  await set({ use: "openai" });
  const first = calls();
  e = await openMap(page, s.base, "diner");
  await t.reads("The editor names the AI the rep picked", e.text, (x) => /Draw with OpenAI/.test(x) && !/Claude/.test(x));
  await e.f.locator("#brief").fill(WORDS);
  await e.act("draftAI").click();
  await e.dialog.waitFor({ state: "hidden" });
  await tab(e, "output");
  await t.reads("and says that it drew", e.text, /OpenAI · text/);
  await t.ok("Only that AI was asked, once", s.sent.slice(first).length === 1 && s.sent.at(-1).url.includes(HOST.openai), s.sent.slice(first).map((x) => x.url).join(" "));
  await t.ok("with nothing private", !PRIVATE.test(last().raw), PRIVATE.exec(last().raw)?.[0]);
  await e.act("exit").click();
  await e.act("leaveLost").click();
  await e.gone();

  await t.ok("No errors on the page", !s.errors.length, s.errors.join(" | "));
  await s.ctx.close();

  // ── An answer that never comes
  const w = await profile({ outside: pretend(() => new Promise(() => {})) }), p = await w.page();
  t.watch(p);
  await seed(p, w.base);
  await connect(p);
  await p.clock.install();
  e = await openMap(p, w.base, "diner");
  await e.f.locator("#brief").fill(WORDS);
  await e.act("draftAI").click();
  await e.act("stop").waitFor();
  await p.clock.fastForward(151_000);
  await t.reads("An answer that never comes ends by itself, in plain words", () => e.f.locator("[role=alert]:visible").first().innerText().then(flat), /too long|took|didn’t|did not|time/i, 10_000);
  await t.ok("and the words are kept", (await e.f.locator("#brief").inputValue().catch(() => "")) === WORDS);
  await w.ctx.close();
}
