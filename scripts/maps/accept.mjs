/**
 * Acceptance run of the placement maps, in the built app and in real browsers, by somebody who didn't build them.
 * Everything in it is made up, and no AI is asked: what looks like an answer comes from this script.
 *
 *   bash scripts/build-pages.sh
 *   node scripts/maps/accept.mjs --part=a,b            these parts only. Without it: all of them.
 *
 * Options: --on=out         the build with maps
 *          --off=FOLDER     the same made with NEXT_PUBLIC_PLACEMENT_MAPS=off. Parts g and h need it.
 *          --live=FOLDER    the files of the release that is out now, to update from it in part g
 *          --engine=webkit  only this browser. Safari's engine is looked for in WEBKIT, then where Playwright keeps it.
 *          --only=iphone    only this device, in part f
 *          --out=map-report where pictures of failures, PDFs and results.json go
 *          --loud           names every check with its time
 *
 * It needs Playwright (npm install --no-save playwright) and pdftoppm (poppler-utils), and ends with 1 when a check fails.
 *
 * Parts: a keyboard only, b two proposals and the PDF, c trouble, d the AI, e privacy and the quote, f devices,
 *        g old proposals, offline and the switch, h Residential.
 */
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { arg, checks, launch, ON, OUT, profile, serve } from "./stage.mjs";

const files = readdirSync(new URL(".", import.meta.url)).filter((f) => /^[a-z]-.*\.mjs$/.test(f)).sort();
const wanted = arg("part").split(",").filter(Boolean), only = arg("engine");
const all = [], began = Date.now();
for (const file of files.filter((f) => !wanted.length || wanted.includes(f[0]))) {
  const part = await import(`./${file}`);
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
