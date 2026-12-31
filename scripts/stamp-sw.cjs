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
// Field Intelligence: a phone stores its page, its fonts and the dated records with the app. The property outlines and the pictures
// of the map come when somebody opens it, and stay. All but the page have their content in their name.
const size = (f) => fs.statSync("out" + f).size, field = [];
(function walk(dir) {
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir, { withFileTypes: true })) f.isDirectory() ? walk(path.posix.join(dir, f.name)) : field.push(path.posix.join(dir, f.name).slice("out".length));
})("out/intelligence");
const early = field.filter((f) => f.endsWith("/index.html") || (path.posix.dirname(f) === "/intelligence" && size(f) < 300 * 1024)), later = field.filter((f) => !early.includes(f));
const loose = field.filter((f) => !f.endsWith("/index.html") && !/[.-][0-9a-f]{8,}\.\w+$/.test(f)), weight = early.reduce((n, f) => n + size(f), 0);
if (loose.length) throw new Error(`These files would keep their old content after an update, because it isn't in their name: ${loose}`);
if (weight > 1.5 * 1024 * 1024) throw new Error(`Field Intelligence would store ${Math.round(weight / 1024)} KB on every phone with every update: ${early}`);
for (const [from, to] of [
  ['const BUILD = "dev";', `const BUILD = ${JSON.stringify(process.env.NEXT_PUBLIC_BUILD_ID)};`],
  ["const FILES = [];", `const FILES = ${JSON.stringify(files.sort())};`],
  ["const FIELD = [];", `const FIELD = ${JSON.stringify(early.sort())};`],
  ["const FIELD_LATER = [];", `const FIELD_LATER = ${JSON.stringify(later.sort())};`],
]) {
  if (!sw.includes(from)) throw new Error(`public/sw.js no longer contains: ${from}`);
  sw = sw.replace(from, () => to);
}
fs.writeFileSync("out/sw.js", sw);
console.log(`${files.length} files listed for offline use${field.length ? `. Field Intelligence: ${early.length} with ${Math.round(weight / 1024)} KB now, ${later.length} when it is opened` : ""}`);
