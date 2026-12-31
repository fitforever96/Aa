// The last step of a preview build (scripts/build-pages.sh): every page starts with apart.js, the made-up proposals come along,
// and the app's service worker stays out. A page without a place for apart.js stops the build.
import { cpSync, globSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const START = /<meta charset="?utf-8"?\s*\/?>/i;
const apart = `<script>${readFileSync("scripts/preview/apart.js", "utf8").replace(/^\/\*[^]*?\*\/\s*/, "").trim()}</script>`;
const pages = globSync("out/**/*.html");
for (const page of pages) {
  const html = readFileSync(page, "utf8");
  const first = html.search(START);
  if (first < 0 || html.slice(0, first).includes("<script")) throw new Error(`${page} runs something before the preview's own names are set`);
  writeFileSync(page, html.replace(START, (charset) => charset + apart));
}
cpSync("scripts/preview/examples.json", "out/preview-examples.json");
rmSync("out/sw.js");
console.log(`Preview: ${pages.length} pages with names of their own`);
