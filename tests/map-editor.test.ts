// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const read = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "map-editor-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const build = (...form: string[]) => {
  const to = path.join(dir, form.length ? "alone" : "app");
  execFileSync(process.execPath, ["maps/build.mjs", ...form, to]);
  return Object.fromEntries(fs.readdirSync(to).map((f) => [f, fs.readFileSync(path.join(to, f), "utf8")]));
};

describe("the map editor inside the app", () => {
  const app = build(), page = app["index.html"], all = Object.values(app).join("\n");

  it("has no example drawings, no sample proposals and no store of its own", () => {
    expect(all).not.toMatch(/Mariner Works|Velaire|Northline|Meridian Works|ps3d|PSMapFiles/);
    expect(build("--standalone")["index.html"]).toMatch(/Mariner Works/);
  });
  it("brings everything along and talks to nobody but the app", () => {
    expect(page).toContain("default-src 'none'");
    expect(page).not.toMatch(/connect-src|<link|<script[^>]+src=|<img[^>]+src="?http|@import/);
  });
  it("shows a way back to the app when it is opened by itself", () => {
    expect(page).toMatch(/<section id="alone" hidden>.*<a href="\.\.\/">Open Proposal Studio<\/a>/);
  });
  it("names the licenses of what it was made with", () => {
    for (const words of ["Lucide Icons", "SIL OPEN FONT LICENSE", "Apache License", "pdf-lib"]) expect(page).toContain(words);
  });
  it("is stored for use without internet, file by file", () => {
    const sw = read("public/sw.js");
    for (const f of Object.keys(app)) expect(sw).toContain(`"/map-editor/${f}"`);
    expect(read("scripts/build-pages.sh")).toMatch(/maps\/build\.mjs[^]*next build/);
    expect(read("scripts/stamp-sw.cjs")).toContain("out/map-editor");
    expect(JSON.parse(read("package.json")).scripts).toMatchObject({ predev: expect.stringMatching(/^node maps\/build\.mjs\b/), prebuild: "node maps/build.mjs" });
  });
});
