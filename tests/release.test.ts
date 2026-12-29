import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { deviceProgram, proposalWith } from "./helpers";
import { allocationFromCatalog, newProgram } from "@/lib/factories";
import { SEED_EQUIPMENT } from "@/lib/seed";
import { responsibilitiesFor } from "@/lib/writer/plan";
import { pdfError } from "@/lib/useCustomerPdf";
import { frequencyRationale } from "@/lib/writer/rationale";
import { nextStepFor, scopeOf, siteInText } from "@/lib/writer/scope";

const read = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("the files a release needs to work without internet", () => {
  it("the PDF reader's worker has the version of the installed library in its name, everywhere", () => {
    const version = JSON.parse(read("node_modules/pdfjs-dist/package.json")).version as string;
    expect(fs.existsSync(new URL(`../public/pdf.worker.${version}.min.mjs`, import.meta.url))).toBe(true);
    expect(read("public/sw.js")).toContain(`/pdf.worker.${version}.min.mjs`);
    expect(read("src/lib/pdf/reader.ts")).toContain("pdf.worker.${");
  });
  it("the build writes its name and its files into the service worker", () => {
    const sw = read("public/sw.js"), stamp = read("scripts/stamp-sw.cjs");
    expect(sw).toContain('const BUILD = "dev";');
    expect(sw).toContain("const FILES = [];");
    expect(stamp).toContain('const BUILD = "dev";');
    expect(stamp).toContain("const FILES = [];");
    expect(read("scripts/build-pages.sh")).toContain("stamp-sw.cjs");
  });
});

describe("a PDF that can't be made", () => {
  it.each(["Failed to load chunk /Aa/_next/static/chunks/219.js from module 1", "The I/O read operation failed.", "Load failed", "Failed to fetch"])("%s: says it in plain words and tries again", (said) => {
    expect(pdfError(new Error(said))).toEqual({ text: "The connection dropped while the PDF was being made. Your proposal is saved.", again: true });
  });
  it("anything else keeps its reason and waits for a tap", () => {
    expect(pdfError(new Error("Not enough room on the page"))).toEqual({ text: "The PDF couldn’t be made: Not enough room on the page", again: false });
  });
});

describe("small wording the app writes itself", () => {
  const light = (n: number) => {
    const pr = newProgram(["fly"], { kind: "custom", customVisitsPerYear: 48 }, 1);
    pr.equipment.push({ ...allocationFromCatalog(SEED_EQUIPMENT.find((e) => e.id === "eq_fly_light")!, n), location: "interior" });
    return proposalWith(pr);
  };
  it("one light is not all 1 of them", () => {
    const one = light(1), four = light(4);
    expect(scopeOf(one, one.programs[0]).lines.map((l) => l.text)).toEqual(["Inspect and service the fly light at every visit."]);
    expect(scopeOf(four, four.programs[0]).lines.map((l) => l.text)).toEqual(["Inspect and service all 4 fly lights at every visit."]);
  });
  it("fly lights have their own reason, and drains are only named when there are any", () => {
    const p = light(4);
    expect(frequencyRationale(p.property, p.programs[0])).toBe("Four visits a month keep the fly lights clean and working, and the catch from one visit can be compared with the next.");
    expect(responsibilitiesFor(p).join(" ")).not.toMatch(/drain/i);
    const drains = proposalWith(newProgram(["drain"], { kind: "biweekly" }, 1));
    expect(frequencyRationale(drains.property, drains.programs[0])).toMatch(/drains/);
  });
  it("asks for access and a clear work area for a one-time job, and nothing about devices", () => {
    const pr = newProgram(["rodent"], { kind: "one_time" }, 1);
    pr.chargeType = "one_time";
    expect(responsibilitiesFor(proposalWith(pr))).toEqual(["Provide access to the work areas and a point of contact on the day of the work.", "Keep the work areas clear on the day of service."]);
  });
  it("names the duties around devices once when several services share them", () => {
    const p = proposalWith(deviceProgram(28, 0));
    p.programs.push({ ...deviceProgram(0, 22), services: ["exterior_baiting"] }, light(4).programs[0]);
    const list = responsibilitiesFor(p);
    expect(list.filter((x) => /\b(?:move|remove)\b/.test(x))).toHaveLength(1);
    expect(list.length).toBeLessThan(8);
  });
  it.each([
    ["Transit garage", "the transit garage"],
    ["Detroit warehouse", "the Detroit warehouse"],
    ["Warehouse", "the warehouse"],
    ["Willow Bend Foods", "Willow Bend Foods"],
    ["Lakeside Demo Warehouse", "Lakeside Demo Warehouse"],
  ])("%s", (name, said) => {
    const p = proposalWith(deviceProgram(0, 20));
    p.property.name = name;
    expect(siteInText(p)).toBe(said);
    expect(nextStepFor(p)).toContain(`for ${said} `);
  });
});
