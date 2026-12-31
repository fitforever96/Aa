// What must not change: the app with the switch off is today's app, and Residential is what it was, picture for picture and request for request.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTACT, papers, WOOD } from "../../live/residential-papers.mjs";
import { apart, LIVE, made, OFF, ON, OUT, ROOT, sameNumber, seed, serve, setClock, sleep, still, stored } from "./stage.mjs";
import { download } from "../../maps/paper.mjs";

const NOW = "2026-12-31T20:30:00.000Z";
const STEPS = ["Customer", "Services", "Scope", "Equipment", "Labor", "Pricing", "Document", "Review"];
const SCREENS = [["Home", ""], ["New", "new"], ["Conversation", "compose"], ["Pest Intelligence", "intel"], ["Library", "library"], ["Knowledge", "knowledge"], ["Estimates", "estimates"], ["Placement maps", "maps"], ["Import", "import"], ["Settings", "settings"], ...STEPS.map((s, i) => [s, `proposal?id=diner&step=${i}`])];
/** Words only the feature has. */
const OURS = /field intelligence|opportunity radar|site intelligence|reports (?:&|&amp;) bids/i;

// Residential takes nothing but two private originals. The browser gets the fingerprints of two made-up ones, in both builds.
const real = [...readFileSync(join(ROOT, "src/lib/residential/sources.ts"), "utf8").matchAll(/"([0-9a-f]{64})"/g)].map((m) => m[1]);
const ours = [papers.master.file, papers.master.text, papers.builder.file, papers.builder.text];
const edited = (root) => {
  const number = sameNumber(root);
  return (text) => real.reduce((all, h, i) => all.replaceAll(h, ours[i]), number(text));
};
function job() {
  const at = (i) => new Date(Date.parse("2026-12-30T18:00:00Z") + i * 60_000).toISOString(), doc = (...l) => ["```", ...l, "```"].join("\n");
  const said = [["Ohio home. Weathered wood at the rear porch. Approved customer price $3,200.", doc("Weathered wood was seen at the rear porch. The repair protects the porch.", "", "♦️ Wood Repair - WR - $3,200", ...WOOD), "proposal"], ["BMS COMMENTS", doc("Weathered wood was seen at the rear porch.", "", "Wood repair for $3,200.", "", CONTACT), "bms"]];
  return {
    id: "job-1", title: "Ohio home. Weathered wood at the rear porch.", createdAt: at(0), updatedAt: at(6),
    state: { priceLocked: false, history: said.flatMap(([ask, answer]) => [{ role: "user", content: ask }, { role: "assistant", content: answer }]), lastProposal: said[0][1], lastKind: "bms", intake: said[0][0] },
    turns: said.flatMap(([ask, answer, kind], i) => [{ id: `u${i}`, role: "user", text: ask, at: at(2 * i), target: "auto" }, { id: `a${i}`, role: "assistant", text: answer, at: at(2 * i + 1), kind, model: "simulated", warnings: [] }]),
  };
}
const fill = (page) =>
  page.evaluate(async ({ job, files }) => {
    const d = await new Promise((ok, no) => { const r = indexedDB.open("orkin-residential"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const put = (name, rows) => new Promise((ok, no) => { const t = d.transaction(name, "readwrite"); rows.forEach((x) => t.objectStore(name).put(x)); t.oncomplete = ok; t.onerror = () => no(t.error); });
    await put("jobs", [job]);
    await put("kv", [{ key: "access", value: { key: ["sk", "ant", "sample"].join("-"), model: "simulated", checkedAt: "2026-12-30T18:00:00Z" } }, { key: "documents", value: files.map((f) => ({ name: f.name, bytes: Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)).buffer })) }]);
    d.close();
  }, { job: job(), files: [papers.master, papers.builder].map((x) => ({ name: x.name, data: x.bytes.toString("base64") })) });

/** The release that is out there carries the rep's own encrypted memory with it. A build from the code alone doesn't, so neither has it here. */
const noPack = (ctx) => ctx.route((u) => u.pathname.endsWith("/private-pack.enc.json"), (r) => r.fulfill({ status: 404, body: "" }));

export default async function run(t, { profileAt }) {
  if (!OFF || !LIVE) throw new Error("This part needs --off=FOLDER, a build with the feature switched off, and --live=FOLDER, the files of the release that is out now.");
  const rows = made();

  // ── The switch is off: every screen of today's release, one next to the other
  const [today, off] = [await serve(LIVE, edited(LIVE)), await serve(OFF, edited(OFF))];
  for (const size of ["desktop", "iphone"]) {
    const two = [];
    for (const site of [today, off]) {
      const s = await profileAt(site, { size });
      await setClock(s.ctx, NOW, true);
      await noPack(s.ctx);
      const page = await s.page();
      await seed(page, s.base, rows);
      two.push({ s, page });
    }
    const [a, b] = two, other = [], ways = [];
    t.watch(b.page);
    for (const [name, path] of SCREENS.filter(([n]) => size === "desktop" || ["Home", "Pest Intelligence", "Placement maps", "Pricing", "Review", "Settings"].includes(n))) {
      await Promise.all(two.map((x) => x.page.goto(`${x.s.base}/${path}`)));
      if (name === "Review") for (const x of two) await x.page.getByRole("button", { name: "Download PDF" }).first().waitFor().catch(() => {});
      let shots = [], far = "?";
      for (let n = 0; n < 4 && far; n++) {
        if (n) await sleep(600 * n);
        shots = await Promise.all(two.map((x) => still(x.page)));
        far = await apart(b.page, ...shots);
      }
      const words = OURS.exec(await b.page.evaluate(() => document.body.innerText))?.[0];
      if (words || (await b.page.locator('a[href*="/field"]').count())) ways.push(`${name}: ${words ?? "a link"}`);
      if (!far) continue;
      other.push(`${name} (${far})`);
      shots.forEach((x, i) => writeFileSync(`${OUT}/j-${size}-${name}-${i ? "off" : "today"}.png`, x));
    }
    await t.ok(`Switched off, every screen is today's app, picture for picture (${size})`, !other.length, other.join(", "));
    await t.ok(`and none of them shows a way to Field Intelligence (${size})`, !ways.length, ways.join(" | "));
    if (size === "desktop") {
      const files = [];
      for (const x of two) (await x.page.goto(`${x.s.base}/proposal?id=works&step=7`), files.push(await download(x.page, `j-works-${files.length}`)));
      await t.ok("The customer's PDF is the same file, byte for byte", files[0].bytes.equals(files[1].bytes), `${files[0].bytes.length} and ${files[1].bytes.length} bytes`);
      await b.page.goto(`${b.s.base}/field?view=site`);
      await t.reads("An old link says that the feature is switched off", () => b.page.locator("body").innerText(), /Field Intelligence is switched off/);
      await t.ok("It loads no workspace and no agency file", !off.asked.some((x) => /\/(?:intelligence|field-data)\//.test(x)), off.asked.filter((x) => /intelligence|field-data/.test(x)).join(" "));
      await t.ok("The database has the version it has today", (await a.page.evaluate(async () => (await indexedDB.databases()).map((d) => `${d.name} ${d.version}`).sort().join())) === (await b.page.evaluate(async () => (await indexedDB.databases()).map((d) => `${d.name} ${d.version}`).sort().join())));
    }
    await t.ok(`No errors on these pages (${size})`, !a.s.errors.length && !b.s.errors.length, [...a.s.errors, ...b.s.errors].join(" | "));
    for (const x of two) await x.s.ctx.close();
  }
  await off.down();

  // ── Residential in the new build with the feature on, next to today's
  const on = await serve(ON, edited(ON));
  const at = join(ON, "_next/static/chunks"), code = readdirSync(at, { recursive: true }).filter((f) => f.endsWith(".js"));
  const mine = code.filter((f) => /field:saved|intelligence\/index\.html|You research one commercial site|fieldsetup/.test(readFileSync(join(at, f), "utf8"))).map((f) => f.split("/").at(-1));
  const own = [...readFileSync(join(ON, "residential.html"), "utf8").matchAll(/_next\/static\/chunks\/([\w.~-]+\.js)/g)].map((m) => m[1]);
  await t.ok("Residential's page asks for none of the feature's code", own.length > 5 && mine.length > 0 && !own.some((f) => mine.includes(f)), own.filter((f) => mine.includes(f)).join(" ") || `${own.length} files, ${mine.length} of the feature`);
  for (const size of ["desktop", "iphone", "ipad"]) {
    const two = [];
    for (const site of [today, on]) {
      const out = [], s = await profileAt(site, { size, outside: (r, q) => (out.push(`${q.method()} ${q.url()} ${q.postData() ?? ""}`), r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, json: { id: "simulated", type: "model", display_name: "Simulated" } })) });
      await setClock(s.ctx, NOW, true);
      await noPack(s.ctx);
      const page = await s.page(), got = [];
      page.on("request", (q) => { const u = new URL(q.url()); if (u.pathname.startsWith("/Aa")) got.push(`${q.method()} ${u.pathname.replace(/chunks\/.*\.(js|css)$/, "chunk.$1").replace(/static\/[\w-]+\/_/, "static/ID/_").replace(/-[0-9a-f]{8,}|\.[0-9a-f]{8,}/g, "")}`); });
      two.push({ s, page, out, got });
    }
    const [a, b] = two;
    t.watch(b.page);
    const same = async (name, go) => {
      const shots = await Promise.all(two.map(async (x) => (await go(x), still(x.page))));
      let far = await apart(b.page, ...shots);
      // The edges of one line of text come out differently now and then, also between two runs of one build. Only what stays different counts.
      for (let n = 0; n < 4 && far; n++) {
        if (n) for (const x of two) (await x.page.setViewportSize({ ...x.page.viewportSize(), width: x.page.viewportSize().width - 1 }), await x.page.setViewportSize({ ...x.page.viewportSize(), width: x.page.viewportSize().width + 1 }));
        await sleep(700);
        far = await apart(b.page, ...(await Promise.all(two.map((x) => still(x.page)))));
      }
      if (far) shots.forEach((x, i) => writeFileSync(`${OUT}/j-res-${size}-${name.replace(/\W+/g, "-")}-${i ? "new" : "today"}.png`, x));
      await t.ok(`Residential, ${name} (${size}): the same picture as today`, !far, far);
    };
    await same("the start", async ({ page, s }) => (await page.goto(`${s.base}/residential`), page.waitForLoadState("networkidle").catch(() => {})));
    for (const { page } of two) await fill(page);
    await same("a job with its answers", async ({ page }) => (await page.reload(), page.getByText(/Weathered wood/).first().waitFor({ timeout: 20_000 })));
    await sleep(500);
    const list = (x) => x.got.filter((r) => !/chunk\.(js|css)$/.test(r)).sort();
    const [la, lb] = [list(a), list(b)], more = lb.filter((r) => !la.includes(r)), less = la.filter((r) => !lb.includes(r));
    await t.ok(`Residential asks the app for the same things as today (${size})`, !more.length && !less.length, `more: ${more.join(", ")} less: ${less.join(", ")}`);
    await t.ok(`and the outside for the same (${size})`, JSON.stringify(a.out) === JSON.stringify(b.out), `${a.out.length} and ${b.out.length}`);
    await t.ok(`Nothing on Residential speaks of the feature (${size})`, !OURS.test(await b.page.evaluate(() => document.body.innerText)) && !(await b.page.locator('a[href*="/field"]').count()));
    await t.ok(`No errors there (${size})`, !a.s.errors.length && !b.s.errors.length, [...a.s.errors, ...b.s.errors].join(" | "));
    for (const x of two) await x.s.ctx.close();
  }
  await on.down();
  await today.down();
  void stored;
}
