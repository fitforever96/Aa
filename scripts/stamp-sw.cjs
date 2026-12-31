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
// Field Intelligence: a phone stores its page and what is small with the app. The large files come when somebody opens it, and stay.
const SMALL = 300 * 1024, PAGE = 1.5 * 1024 * 1024;
const field = [];
(function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.posix.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else field.push({ file: p.slice("out".length), size: fs.statSync(p).size });
  }
})("out/intelligence");
const small = ({ file, size }) => size <= (file.endsWith("/index.html") ? PAGE : SMALL);
const names = (list) => JSON.stringify(list.map((f) => f.file).sort());
// Only a large file with its content in its name can go along from one release to the next.
const early = field.filter(small), large = field.filter((f) => !small(f) && /[.-][0-9a-f]{8,}\.\w+$/.test(f.file));
if (early.reduce((n, f) => n + f.size, 0) > 2 * PAGE) throw new Error(`Field Intelligence would store too much on a phone with every update: ${names(early)}`);
for (const [from, to] of [
  ['const BUILD = "dev";', `const BUILD = ${JSON.stringify(process.env.NEXT_PUBLIC_BUILD_ID)};`],
  ["const FILES = [];", `const FILES = ${JSON.stringify(files.sort())};`],
  ["const FIELD = [];", `const FIELD = ${names(early)};`],
  ["const FIELD_LARGE = [];", `const FIELD_LARGE = ${names(large)};`],
]) {
  if (!sw.includes(from)) throw new Error(`public/sw.js no longer contains: ${from}`);
  sw = sw.replace(from, () => to);
}
fs.writeFileSync("out/sw.js", sw);
console.log(`${files.length} files listed for offline use${field.length ? `, and ${early.length} of ${field.length} of Field Intelligence` : ""}`);
