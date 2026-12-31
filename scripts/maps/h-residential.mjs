// Residential: none of the map's code loads there, and every screen is the picture it was.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTACT, papers, WOOD } from "../live/residential-papers.mjs";
import { apart, OFF, ON, OUT, ROOT, sameNumber, serve, sleep } from "./stage.mjs";

const NOW = new Date("2026-12-30T20:30:00.000Z");
/** Words that only the map's own code has: the editor's dialog and frame, its pages in the PDF, the AI's task. And the store, which other pages share. */
const OF_MAPS = /ps:attach|map-editor\/index\.html|PLACEMENT PLAN|You draw editable floor plans/, STORE = /so nothing was saved to it/;

// The app takes nothing but two private originals. As in scripts/live/residential.mjs the browser gets the fingerprints of two made-up ones.
const real = [...readFileSync(join(ROOT, "src/lib/residential/sources.ts"), "utf8").matchAll(/"([0-9a-f]{64})"/g)].map((m) => m[1]);
const ours = [papers.master.file, papers.master.text, papers.builder.file, papers.builder.text];
const edited = (root) => {
  const number = sameNumber(root);
  return (text) => real.reduce((all, h, i) => all.replaceAll(h, ours[i]), number(text));
};

/** One made-up job with a quote, a change and a work order. */
function job() {
  const at = (i) => new Date(Date.parse("2026-12-30T18:00:00Z") + i * 60_000).toISOString();
  const doc = (...l) => ["```", ...l, "```"].join("\n");
  const quote = (...more) => doc("Weathered wood was seen at the rear porch. The repair protects the porch.", "", "♦️ Wood Repair - WR - $3,200", ...WOOD, ...more);
  const said = [
    ["Ohio home. Weathered wood at the rear porch. Approved customer price $3,200.", quote(), "proposal"],
    ["Add a new crawlspace access door.", quote("• Install one crawlspace access door"), "proposal"],
    ["BMS COMMENTS", doc("Weathered wood was seen at the rear porch.", "", "Wood repair for $3,200.", "", CONTACT), "bms"],
  ];
  return {
    id: "job-1", title: "Ohio home. Weathered wood at the rear porch.", createdAt: at(0), updatedAt: at(6),
    state: { priceLocked: false, history: said.flatMap(([ask, answer]) => [{ role: "user", content: ask }, { role: "assistant", content: answer }]), lastProposal: said[1][1], lastKind: "bms", intake: said[0][0] },
    turns: said.flatMap(([ask, answer, kind], i) => [{ id: `u${i}`, role: "user", text: ask, at: at(2 * i), target: "auto" }, { id: `a${i}`, role: "assistant", text: answer, at: at(2 * i + 1), kind, model: "simulated", warnings: [] }]),
  };
}
const fill = (page) =>
  page.evaluate(
    async ({ job, files }) => {
      const d = await new Promise((ok, no) => { const r = indexedDB.open("orkin-residential"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      const put = (name, rows) => new Promise((ok, no) => { const t = d.transaction(name, "readwrite"); rows.forEach((x) => t.objectStore(name).put(x)); t.oncomplete = ok; t.onerror = () => no(t.error); });
      await put("jobs", [job]);
      await put("kv", [{ key: "access", value: { key: ["sk", "ant", "sample"].join("-"), model: "simulated", checkedAt: "2026-12-30T18:00:00Z" } }, { key: "documents", value: files.map((f) => ({ name: f.name, bytes: Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)).buffer })) }]);
      d.close();
    },
    { job: job(), files: [papers.master, papers.builder].map((x) => ({ name: x.name, data: x.bytes.toString("base64") })) },
  );
const picture = async (page) => {
  await page.evaluate(() => document.fonts.ready);
  let last = null;
  for (let n = 0; n < 20; n++, await sleep(200)) {
    const now = await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" });
    if (last?.equals(now)) return now;
    last = now;
  }
  return last;
};

export default async function run(t, { profileAt }) {
  if (!OFF) throw new Error("This part needs --off=FOLDER, a build made with NEXT_PUBLIC_PLACEMENT_MAPS=off.");
  const at = join(ON, "_next/static/chunks"), code = readdirSync(at, { recursive: true }).filter((f) => f.endsWith(".js"));
  const having = (words) => code.filter((f) => words.test(readFileSync(join(at, f), "utf8"))).map((f) => f.split("/").at(-1)), mine = having(OF_MAPS), store = having(STORE);
  await t.ok("The map's code is in parts of its own, and the words to find it by are still right", mine.length > 0 && mine.length < code.length && store.length > 0, `${mine.length} with the editor, ${store.length} with the store, of ${code.length}`);
  const own = [...readFileSync(join(ON, "residential.html"), "utf8").matchAll(/_next\/static\/chunks\/([\w.~-]+\.js)/g)].map((m) => m[1]);
  await t.ok("The page's own scripts have none of it, not even the store", own.length > 5 && !own.some((f) => mine.includes(f) || store.includes(f)), own.filter((f) => mine.includes(f) || store.includes(f)));
  const [on, off] = [await serve(ON, edited(ON)), await serve(OFF, edited(OFF))];
  for (const size of ["desktop", "iphone", "ipad"]) {
    const two = [];
    for (const site of [on, off]) {
      const s = await profileAt(site, { size, outside: (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, json: { id: "simulated", type: "model", display_name: "Simulated" } }) }), page = await s.page();
      await page.clock.setFixedTime(NOW);
      two.push({ s, page, site });
    }
    const [a, b] = two, got = [];
    t.watch(a.page);
    /** The same steps on both, and the two pictures next to each other. */
    const same = async (name, go) => {
      // Now and then a browser draws one line of text a pixel lower. A real difference is still there the third time.
      let shots = [], far;
      for (let n = 0; n < 3 && (!n || far); n++) {
        shots = [];
        for (const x of two) (await go(x), shots.push(await picture(x.page)));
        far = await apart(b.page, ...shots);
      }
      if (far) shots.forEach((x, i) => writeFileSync(`${OUT}/h-${size}-${name.replace(/\W+/g, "-")}-${i ? "off" : "on"}.png`, x));
      await t.ok(`${name} (${size}) is the same picture as without the maps`, !far, far);
    };
    a.page.on("response", (r) => got.push(new URL(r.url()).pathname));
    await same("The start", async ({ page, s }) => (await page.goto(`${s.base}/residential`), page.waitForLoadState("networkidle").catch(() => {})));
    for (const { page } of two) await fill(page);
    await same("A job with its answers", async ({ page }) => (await page.reload(), page.getByText(/Weathered wood/).first().waitFor({ timeout: 20_000 })));
    await a.page.waitForTimeout(400);
    const maps = got.filter((x) => x.includes("map-editor") || mine.some((f) => x.endsWith(f)));
    await t.ok(`Neither the editor nor its pages nor the AI's task is fetched there (${size})`, !maps.length, maps.join(", "));
    // The app fetches the other pages ahead while somebody reads this one, and some of them share the store.
    const ahead = [...new Set(got.filter((x) => store.some((f) => x.endsWith(f))))];
    if (ahead.length) console.log(`  ${size}: ${ahead.length} files that were fetched ahead for other pages have the maps' store in them`);
    await t.ok(`Nothing on the page speaks of maps (${size})`, !(await a.page.evaluate(() => /placement map/i.test(document.body.innerText) || !!document.querySelector('a[href*="/maps"]'))));
    await t.ok(`No errors there (${size})`, !a.s.errors.length && !b.s.errors.length, [...a.s.errors, ...b.s.errors].join(" | "));
    for (const x of two) await x.s.ctx.close();
  }
  await on.down();
  await off.down();
}
