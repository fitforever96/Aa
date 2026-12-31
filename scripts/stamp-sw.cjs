// Writes the release and the list of its files into out/sw.js, so a phone stores the whole app at once.
const fs = require("fs"), path = require("path");
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.posix.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(?:js|css|icc)$/.test(p)) files.push(p.slice("out".length));
  }
})("out/_next/static");
let sw = fs.readFileSync("out/sw.js", "utf8");
// The map editor's files have no version in their name, so the worker names them itself. One that is missing there would only open online.
const built = fs.readdirSync("out/map-editor").map((f) => `/map-editor/${f}`), stored = [...new Set(sw.match(/\/map-editor\/[\w-]+\.\w+/g))];
if (String(built.sort()) !== String(stored.sort())) throw new Error(`public/sw.js stores ${stored} and the build made ${built}`);
for (const [from, to] of [
  ['const BUILD = "dev";', `const BUILD = ${JSON.stringify(process.env.NEXT_PUBLIC_BUILD_ID)};`],
  ["const FILES = [];", `const FILES = ${JSON.stringify(files.sort())};`],
]) {
  if (!sw.includes(from)) throw new Error(`public/sw.js no longer contains: ${from}`);
  sw = sw.replace(from, () => to);
}
fs.writeFileSync("out/sw.js", sw);
console.log(`${files.length} files listed for offline use`);
