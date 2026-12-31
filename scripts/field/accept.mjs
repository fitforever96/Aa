/**
 * Acceptance run of Field Intelligence, in the built app and in real browsers, by somebody who didn't build it.
 * Every business in it is made up, apart from the public records that came with the owner's kit, and no AI is asked:
 * what looks like an agency or an AI answers from this script. Only part l asks the real public sources.
 *
 *   bash scripts/build-pages.sh
 *   node scripts/field/accept.mjs --part=b,c            these parts only. Without it: all but l.
 *
 * Options: --on=out          the build with Field Intelligence
 *          --off=FOLDER      the same made with NEXT_PUBLIC_FIELD_INTELLIGENCE=off. Part j needs it.
 *          --live=FOLDER     the files of the release that is out now: part j compares with it, part i updates from it
 *          --engine=webkit   only this browser. Safari's engine is looked for in WEBKIT, then where Playwright keeps it.
 *          --only=iphone     only this device, in parts g and h
 *          --out=field-report where pictures of failures and results.json go
 *          --loud            names every check with its time
 *
 * Parts: a Radar, b site, c reports, d bids and renewals, e paid research, f notes into a proposal, g guide,
 *        h devices, i the app around it, j what must stay the same, k speed, l live.
 */
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

if (!process.argv.some((a) => a.startsWith("--out="))) process.argv.push("--out=field-report");
const { arg, checks, launch, ON, OUT, profile, serve } = await import("./accept/stage.mjs");

const files = readdirSync(new URL("./accept/", import.meta.url)).filter((f) => /^[a-z]-.*\.mjs$/.test(f)).sort();
const wanted = arg("part").split(",").filter(Boolean), only = arg("engine");
const all = [], began = Date.now();
for (const file of files.filter((f) => (wanted.length ? wanted.includes(f[0]) : f[0] !== "l"))) {
  const part = await import(`./accept/${file}`);
  for (const engine of (part.engines ?? ["chromium"]).filter((e) => !only || e === only)) {
    const from = Date.now(), t = checks(file[0], engine), site = await serve(ON), browser = await launch(engine);
    try {
      await part.default(t, { engine, browser, site, profile: (more) => profile(browser, site, more), profileAt: (at, more) => profile(browser, at, more) });
    } catch (e) {
      await t.ok("The part ran to its end", false, e.message.split("\n").slice(0, 4).join(" "));
    }
    await browser.close().catch(() => {});
    await site.down();
    all.push(...t.list);
    console.log(`${file.slice(0, -4)} (${engine}): ${t.list.filter((x) => x.good).length} of ${t.list.length} passed in ${Math.round((Date.now() - from) / 1000)} s`);
  }
}
writeFileSync(join(OUT, "results.json"), JSON.stringify(all, null, 1));
const bad = all.filter((x) => !x.good).length;
console.log(`${all.length - bad} of ${all.length} passed in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(bad ? 1 : 0);
