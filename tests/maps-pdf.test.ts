import { beforeAll, describe, expect, it, vi } from "vitest";
// The app makes and reads its files as it does in a browser. Fonts and the PDF worker come from the public folder.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_BASE_PATH = `${process.cwd()}/public`;
  (globalThis as { window?: unknown }).window = { location: { origin: "" } };
});
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts, type PDFPage } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import "../maps/src/scene.js";
import { readAgreement } from "@/lib/agreement";
import { localNew } from "@/lib/composer/local";
import { readinessOf } from "@/lib/desktop/readiness";
import { PRINTED } from "@/lib/maps/check";
import { fieldPdf, mapPicture, withMaps } from "@/lib/maps/pdf";
import type { PlacementMap } from "@/lib/maps/types";
import { mapLine } from "@/lib/ops/kickoff";
import { kickoffModel } from "@/lib/ops/print";
import { generateCustomerPdf, inspectPdf, type FileFacts } from "@/lib/pdf/client";
import { designFonts } from "@/lib/design/fonts";
import { KickoffDocument } from "@/lib/pdf/KickoffDocument";
import { analyzePdf, type PdfjsLike } from "@/lib/pdf/qa";
import { exportConflicts, refuseConflicts, runQC, stepFor, type PdfQAResult } from "@/lib/qc";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import type { Asset, EquipmentAllocation, Proposal } from "@/lib/types";
import { A } from "./claude";
import { deviceProgram, proposalWith, settings, station, tinCat, version } from "./helpers";
import { allocationFromCatalog } from "@/lib/factories";
import { blank, dense, drawIntoNothing, narrow, perimeter, pin, receiving, scene, shape } from "./maps";

beforeAll(drawIntoNothing);

const quote = (maps?: PlacementMap[]): Proposal => ({ ...localNew(A, [], { length: "auto" }, { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES }).proposal, ...(maps ? { placementMaps: maps } : {}) });
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
async function plain(lines: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const line of lines) doc.addPage([612, 792]).drawText(line, { x: 50, y: 700, size: 12, font });
  return doc.save();
}
const file = async (lines: string[], facts: FileFacts = {}) => Object.assign(new Blob([(await plain(lines)) as BlobPart], { type: "application/pdf" }), facts);
/** The words of each page. */
async function pagesOf(b: Blob): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: await bytesOf(b), verbosity: 0 }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.flatMap((x) => ("str" in x && x.str.trim() ? [x.str.trim()] : [])).join(" "));
  return out;
}
/** Everything a page draws, as it stands in the file. */
function drawing(page: PDFPage): string {
  const c = page.node.Contents();
  const all = c instanceof PDFArray ? c.asArray().map((r) => page.doc.context.lookup(r)) : [c];
  return all.map((s) => new TextDecoder("latin1").decode(decodePDFRawStream(s as PDFRawStream).decode())).join("\n");
}
/** Where the links of a page stand and where they lead. */
const links = (page: PDFPage) => (page.node.Annots()?.asArray() ?? []).map((r) => page.doc.context.lookup(r, PDFDict)).map((a) => [a.get(PDFName.of("Rect"))?.toString(), String(a.get(PDFName.of("Dest")) ?? page.doc.context.lookup(a.get(PDFName.of("A"))))]);
const secret = (over: Partial<PlacementMap> = {}): PlacementMap => receiving({ assumptions: ["SECRET assumption about the dock"], source: "SECRET source", pins: receiving().pins.map((x, i) => ({ ...x, note: `SECRET note ${i + 1}`, group: i % 2 ? "A" : "B" })), ...over });

describe("the customer's file", () => {
  it("without maps, with all of them left out, or with the feature off, it is the very same file", async () => {
    const own = await file(["Proposal page"], { plans: 1 });
    expect(await withMaps(own, quote())).toBe(own);
    expect(await withMaps(own, quote([]))).toBe(own);
    expect(await withMaps(own, quote([receiving({ leftOut: true })]))).toBe(own);
    vi.stubEnv("NEXT_PUBLIC_PLACEMENT_MAPS", "off");
    expect(await withMaps(own, quote([receiving()]))).toBe(own);
    vi.unstubAllEnvs();
  });

  it("made by the app, a proposal without a printed map comes out byte for byte the same", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T08:00:00Z") });
    const p = quote();
    const [before, after] = [await generateCustomerPdf(p, []), await generateCustomerPdf({ ...p, placementMaps: [receiving({ leftOut: true })] }, [])];
    vi.useRealTimers();
    expect(Buffer.from(await bytesOf(after)).equals(Buffer.from(await bytesOf(before)))).toBe(true);
    expect([after.own, after.maps]).toEqual([undefined, undefined]);
  });

  it("has its own pages unchanged, then each map once, then the agreement", async () => {
    const agreement = await plain(["Agreement page one", "Agreement page two"]);
    const p = quote([receiving(), perimeter({ verified: true })]);
    const own = await generateCustomerPdf({ ...p, placementMaps: [] }, []);
    const { asset, agreement: a } = await readAgreement({ name: "Agreement.pdf", data: Buffer.from(agreement).toString("base64") }, p.id);
    p.agreement = a;
    p.document.options.show = { ...p.document.options.show, agreement: true };
    const made = await generateCustomerPdf(p, [asset as Asset]);
    const pages = await pagesOf(made);
    const n = (await pagesOf(own)).length;
    expect(pages.slice(0, n)).toEqual(await pagesOf(own));
    expect(pages.slice(n, -2).map((t) => /MAP \d\d \/ \w+/.exec(t)![0])).toEqual(["MAP 01 / OVERVIEW", "MAP 01 / VIEWS", "MAP 02 / OVERVIEW", "MAP 02 / VIEWS"]);
    expect(pages.slice(-2)).toEqual(["Agreement page one", "Agreement page two"]);
    // The file still says what is in it, and the checks go on reading the proposal's own pages.
    expect([made.maps, made.fit?.pages, made.plans, (await pagesOf(made.own!)).length]).toEqual([4, n, 0, n]);
    const [was, is] = [await PDFDocument.load(await bytesOf(own)), await PDFDocument.load(await bytesOf(made))];
    for (let i = 0; i < n; i++) {
      expect(drawing(is.getPage(i)), `page ${i + 1}`).toBe(drawing(was.getPage(i)));
      expect(is.getPage(i).getSize()).toEqual(was.getPage(i).getSize());
      expect(links(is.getPage(i))).toEqual(links(was.getPage(i)));
    }
    expect(links(is.getPage(0)).join()).toContain("investment");
    expect(is.getTitle()).toBe(was.getTitle());
  });

  it("starts from the proposal's own pages every time, and an unchanged map isn't drawn again", async () => {
    const draws = vi.spyOn(scene(), "render");
    Object.assign(draws, { canvas: scene().render.canvas });
    const own = await file(["Proposal page"]);
    const size = own.size;
    const p = quote([receiving({ area: "Drawn once", width: 73 })]);
    const first = await withMaps(own, p);
    const seen = draws.mock.calls.length;
    const again = await withMaps(own, p);
    expect([seen, draws.mock.calls.length]).toEqual([3, 3]);
    expect([(await pagesOf(first)).length, (await pagesOf(again)).length, own.size]).toEqual([3, 3, size]);
    // A point that moved is a new picture.
    await withMaps(own, { ...p, placementMaps: [{ ...p.placementMaps![0], pins: p.placementMaps![0].pins.map((x) => ({ ...x, x: x.x / 2 })) }] });
    expect(draws.mock.calls.length).toBe(6);
    // Neither the renderer nor the file ever gets a private word, and the app's own PDF library is the only one.
    expect(JSON.stringify(draws.mock.calls)).not.toMatch(/dock approach|"note"|"group"|assumptions/);
    expect((globalThis as { PDFLib?: unknown }).PDFLib).toBeUndefined();
    draws.mockRestore();
  });

  it("shows no note, group, assumption or source, and the technician's copy shows the notes and groups", async () => {
    const p = quote([secret(), secret({ id: "second", area: "Left out", leftOut: true })]);
    const customer = await withMaps(await file(["Proposal page"]), p);
    const doc = await PDFDocument.load(await bytesOf(customer));
    const all = (await pagesOf(customer)).join("\n");
    expect(all).toMatch(/01 Multi-catch trap Receiving door, left side/);
    expect(all).not.toMatch(/SECRET|Group [AB]|INTERNAL|FIELD|OPERATIONS|Left out/);
    // Nor anywhere else in the file, such as text nobody sees.
    expect(doc.getPages().map(drawing).join("\n")).not.toContain(Buffer.from("SECRET").toString("hex").toUpperCase());
    expect(doc.getPages().map(drawing).join("\n")).toContain(Buffer.from("Receiving door").toString("hex").toUpperCase());

    const field = await pagesOf(await fieldPdf(p));
    for (const t of field) expect(t).toMatch(/OPERATIONS \/ INTERNAL ONLY/);
    const text = field.join("\n");
    for (let i = 1; i <= 6; i++) expect(text).toContain(`SECRET note ${i}`);
    expect(text).toMatch(/From top left, 4\.4 ft right, 38\.1 ft down \/ Group B \/ SECRET note 1/);
    expect(text).toMatch(/Group A: 3 points\. Group B: 3 points\./);
    // On every page, so that nobody installs anything from a map nobody has bought yet.
    for (const t of field) expect(t).toContain("OPERATIONS / INTERNAL ONLY / PREVIEW, NOT SOLD");
    const sold = await pagesOf(await fieldPdf({ ...p, sold: { version: 2, key: "", at: "", versionId: "v" } }));
    for (const t of sold) expect(t).toContain("OPERATIONS / INTERNAL ONLY / SOLD, VERSION 2");
    // Every map, also one the customer doesn't get. What was only assumed stays with the rep.
    expect(field.filter((t) => t.includes("Left out") && t.includes("OVERVIEW"))).toHaveLength(1);
    expect(text).not.toMatch(/SECRET assumption|SECRET source/);
  });

  it("the branch's printed sheet names the maps, and the customer's file never does", async () => {
    await designFonts();
    const maps = [secret(), perimeter({ leftOut: true })];
    const print = async (p: Proposal) => pagesOf(new Blob([new Uint8Array(await renderToBuffer(createElement(KickoffDocument, { m: kickoffModel(p, "preview", null) }) as never)) as BlobPart]));
    const text = (await print(quote(maps))).join(" ").replace(/\s+/g, " ");
    expect(text).toMatch(/PLACEMENT MAPS/);
    expect(text).toContain(mapLine(maps[0]));
    expect(text).toContain(mapLine(maps[1]));
    expect(text).not.toContain("SECRET");
    expect((await print(quote())).join(" ")).not.toMatch(/map/i);
    expect((await pagesOf(await withMaps(await file(["Proposal page"]), quote(maps)))).join(" ")).not.toMatch(/technician|INTERNAL/i);
  });

  it("says that an unconfirmed map is a conceptual layout, on every page of it", async () => {
    const pages = (await pagesOf(await withMaps(await file(["Proposal page"]), quote([receiving(), perimeter({ verified: true })])))).slice(1);
    expect(pages[0]).toContain("Conceptual layout. Sizes and final device positions are confirmed on site.");
    for (const t of pages.slice(0, 2)) expect(t).toContain("CONCEPTUAL LAYOUT / TO BE CONFIRMED ON SITE / NOT TO SCALE");
    for (const t of pages.slice(2)) {
      expect(t).toContain("REVIEWED / NOT TO SCALE");
      expect(t).not.toMatch(/conceptual/i);
    }
  });
});

describe("every page holds", () => {
  const long = blank({ id: "long", title: "Birch Street Diner and Catering Company of the Upper Peninsula", area: "Dining room, back bar, prep kitchen and the covered terrace behind the building", width: 70, depth: 45, scope: `We place monitors where insects would first be seen. ${"The dining room is serviced before opening, the kitchen after closing. ".repeat(12)}`, objects: [shape({ kind: "bar", x: 40, y: 12, w: 12, d: 3 })], pins: [pin({ type: "Insect monitor", x: 10, y: 10, where: "Under the host stand, against the wall that faces the entrance, behind the menu rack and to the left of the umbrella stand where the floor meets the baseboard", note: "Private. ".repeat(60) }), pin({ type: "Multi-catch trap with a clear window and a lock", x: 40, y: 12, where: "Back bar" }), pin({ type: "Insect light", x: 41, y: 13, where: "X".repeat(180) }), pin({ type: "Floor drain", x: 60, y: 40 })] });
  const many = Array.from({ length: 30 }, (_, i) => pin({ type: i % 3 ? "Bait station" : "Insect monitor", x: 4 + (i % 6) * 9, y: 4 + Math.floor(i / 6) * 7, where: i % 4 ? `Column ${i + 1}` : "Beside the roll-up door on the north side, between the ice machine and the hand sink", note: i % 5 ? "" : "Ask for the key at the office, then use the side entrance.", group: i % 2 ? "A" : "B" }));
  const cases: Record<string, PlacementMap[]> = {
    "a small map": [receiving()],
    "two maps": [receiving({ demo: true }), perimeter({ demo: true })],
    "the most a map can hold": [dense()],
    "a long narrow site": [narrow()],
    "a tall narrow site": [blank({ width: 20, depth: 700, area: "Fence line", pins: Array.from({ length: 21 }, (_, i) => pin({ x: 4 + (i % 2) * 9, y: 10 + i * 33, where: `Post ${i + 1}` })) })],
    "a long site with too many points for one strip": [blank({ width: 2000, depth: 20, area: "Rail siding", pins: Array.from({ length: 400 }, (_, i) => pin({ id: `r${i}`, x: 3 + i * 4.98, y: 3 + (i % 3) * 6 })) })],
    "points in the same spot, and long texts": [long],
    "thirty points, some with long texts": [blank({ area: "Kitchen", pins: many })],
    "a layout without points": [blank({ objects: receiving().objects.slice(0, 1) })],
  };
  const sound = async (b: Blob, name: string) => {
    const qa = await analyzePdf(await bytesOf(b), pdfjs as unknown as PdfjsLike);
    for (const id of ["vis_clip", "vis_overlap", "vis_font"]) expect(qa.checks.find((c) => c.id === id), `${name}: ${id}`).toMatchObject({ status: "pass" });
    const pages = await pagesOf(b);
    pages.forEach((t, i) => expect(t, `${name}, page ${i + 1}`).toContain(`APPENDIX ${String(i + 1).padStart(2, "0")}`));
    // "See appendix 11" names the page the list really starts on.
    for (const [, n] of pages.join("\n").matchAll(/SEE APPENDIX (\d+)/g)) expect(pages[Number(n) - 1], name).toMatch(/(?:PLACEMENT|FIELD) INDEX/);
    return pages;
  };
  /** Only the map pages: the empty page in front is taken off. */
  const alone = async (maps: PlacementMap[]) => {
    const doc = await PDFDocument.load(await bytesOf(await withMaps(await file(["Front"]), quote(maps))));
    doc.removePage(0);
    return new Blob([(await doc.save()) as BlobPart]);
  };
  for (const [name, maps] of Object.entries(cases))
    it(`${name}: nothing is cut, nothing overlaps, every number has its line`, async () => {
      for (const [b, index] of [[await alone(maps), /PLACEMENT INDEX|\/ VIEWS/], [await fieldPdf(quote(maps)), /FIELD INDEX/]] as const) {
        const pages = await sound(b, name);
        maps.forEach((m, k) => {
          const list = pages.filter((t) => t.includes(`MAP 0${k + 1} / `) && index.test(t)).join(" ");
          m.pins.forEach((x, i) => expect(list, `${name}: point ${i + 1}`).toMatch(new RegExp(`(?:^| )${String(i + 1).padStart(2, "0")} ${x.type.split(" ")[0]}`)));
        });
      }
    }, 60_000);

  it("a dense map stays a document and not a book", async () => {
    const pages = await pagesOf(await alone([dense()]));
    expect(pages.length).toBeLessThanOrEqual(22);
    expect(pages.filter((t) => t.includes("PLACEMENT INDEX"))).toHaveLength(12);
  });

  it("other scripts stay readable and searchable", async () => {
    const m = blank({ title: "東京レストラン", area: "Café Zoë", scope: "Détail: façade • 待合室", pins: [pin({ type: "モニター", where: "受付の左側" })] });
    const doc = await PDFDocument.load(await bytesOf(await alone([m])));
    const hex = (s: string) => `FEFF${Buffer.from(s, "utf16le").swap16().toString("hex")}`.toUpperCase();
    expect(doc.getPages().map(drawing).join("\n").toUpperCase()).toContain(hex("受付の左側"));
  });

  it("a card gets a picture", async () => {
    expect(await mapPicture(receiving(), 360, 240)).toMatch(/^data:image\/jpeg;base64,/);
  });
});

describe("the checks of the maps", () => {
  const checks = (p: Proposal, qa: PdfQAResult | null = null) => runQC(p, qa).filter((c) => c.id.startsWith("map_"));
  const of = (p: Proposal, id: string, qa: PdfQAResult | null = null) => checks(p, qa).find((c) => c.id === id);
  /** A finished file whose map pages say this. */
  const finished = (maps: string[]): PdfQAResult => ({ ranAt: "", pageCount: 1, checks: [], pages: [], maps });

  it("read the finished map pages, and leave the checks of the proposal as they are", async () => {
    const p = quote([secret(), perimeter()]);
    const qa = await inspectPdf(await generateCustomerPdf(p, []));
    const bare = { ...p, placementMaps: undefined };
    const without = await inspectPdf(await generateCustomerPdf(bare, []));
    expect([qa.maps?.length, qa.pageCount, qa.text, without.maps]).toEqual([4, without.pageCount, without.text, undefined]);
    expect(qa.checks).toEqual(without.checks);
    expect(checks(p, qa).map((c) => [c.id, c.status])).toEqual([["map_count", "warn"], ["map_pages", "pass"], ["map_points", "pass"], ["map_private", "pass"]]);
    expect(of(p, "map_points", qa)!.detail).toBe("12 numbered points, each with its kind and its place.");
    expect(runQC(p, qa).filter((c) => !c.id.startsWith("map_"))).toEqual(runQC(bare, without));
    expect(checks(bare, without)).toEqual([]);
    expect(checks({ ...p, placementMaps: p.placementMaps!.map((m) => ({ ...m, leftOut: true })) }, without)).toEqual([]);
    expect(exportConflicts(runQC(p, qa))).toEqual([]);
  }, 60_000);

  it("a private note, an assumption or a group in the customer's pages stops the file", async () => {
    const p = quote([secret({ pins: receiving().pins.map((x, i) => ({ ...x, note: i ? "" : "Alarm code 4711", group: "A" as const })), assumptions: ["The north door was measured by eye."] })]);
    const good = (await inspectPdf(await generateCustomerPdf(p, []))).maps!;
    expect(of(p, "map_private", finished(good))!.status).toBe("pass");
    for (const [leak, says] of [["Alarm code 4711", /private note from the map “Receiving suite”.*“Alarm code 4711”/], ["the north door was measured by eye", /“The north door was measured by eye\.”/], ["Group A", /groups or instructions for the technician/]] as const) {
      const qa = finished([`${good[0]} ${leak}`, good[1]]);
      const bad = of(p, "map_private", qa)!;
      expect([bad.status, bad.detail], leak).toEqual(["fail", expect.stringMatching(says)]);
      const blocking = exportConflicts(runQC(p, qa));
      expect(blocking.map((c) => c.id)).toEqual(["map_private"]);
      const ready = readinessOf({ current: true, error: null, report: null, checks: runQC(p, qa), blocking });
      expect([ready.state, ready.blockers[0].place, ready.blockers[0].step]).toEqual(["blocked", "On the map", 3]);
    }
    // The technician's own copy in the wrong place.
    expect(of(p, "map_private", finished(await pagesOf(await fieldPdf(p))))!.status).toBe("fail");
  }, 60_000);

  it("a note that says what the customer may read anyway stops nothing", async () => {
    const notes = ["Receiving door", "Confirmed on site", "Location marked on plan", "Placement index", "6 points", "Dock"];
    const p = quote([receiving({ scope: "The dock is checked first.", pins: receiving().pins.map((x, i) => ({ ...x, note: notes[i] })) })]);
    expect(of(p, "map_private", await inspectPdf(await generateCustomerPdf(p, [])))).toMatchObject({ status: "pass" });
  }, 60_000);

  it("know every word the pages print by themselves", async () => {
    const words = (t: string) => t.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
    const maps = [receiving({ demo: true }), perimeter({ verified: true }), narrow(), dense(), blank({ area: "", scope: "", pins: [pin({ type: "" }), pin({ x: 2 })] }), blank({ scope: "Zebra ".repeat(200) })];
    const known = new Set(words([PRINTED, "Harbor Point Logistics", "Bait station. Insect monitor. Insect light. Multi-catch trap. Aisle. Bay. Door. Left side. Right side. Zebra.", ...maps.flatMap((m) => [m.title, m.area, m.scope, ...m.pins.flatMap((x) => [x.type, x.where])])].join(" ")));
    const seen = words((await pagesOf(await withMaps(await file(["Zebra"]), quote(maps)))).join(" "));
    expect([...new Set(seen.filter((w) => !known.has(w)))]).toEqual([]);
  }, 60_000);

  it("a map that is missing or there twice, and a point without its line, are advice", async () => {
    const p = quote([receiving(), perimeter()]);
    const good = (await inspectPdf(await generateCustomerPdf(p, []))).maps!;
    expect(of(p, "map_pages", finished(good))!.detail).toBe("All 2 maps are in it, each one once.");
    expect(of(p, "map_pages", finished(good.slice(0, 2)))).toMatchObject({ status: "warn", detail: "“Building perimeter” isn’t in the finished PDF. Open the map and save it again." });
    expect(of(p, "map_pages", finished([...good, good[0]]))).toMatchObject({ status: "warn", detail: expect.stringMatching(/“Receiving suite” is in the finished PDF 2 times/) });
    const lost = finished(good.map((t) => t.replace("03 Multi-catch", "Multi-catch").replace(/05 Bait station \S+ \S+/, "")));
    expect(of(p, "map_points", lost)).toMatchObject({ status: "warn", detail: "Point 3 of “Receiving suite” isn’t in its list. Check its text on the map. Point 5 of “Building perimeter” isn’t in its list. Check its text on the map." });
    expect(exportConflicts(runQC(p, lost))).toEqual([]);
    expect(stepFor(of(p, "map_points", lost)!)).toBe(3);
  }, 60_000);

  it("a price or your own costs on a map stop it, already before the PDF is made", () => {
    const at = (over: Partial<PlacementMap>) => quote([receiving(over)]);
    const where = (text: string) => ({ pins: receiving().pins.map((x, i) => (i ? x : { ...x, where: text })) });
    for (const [over, found] of [[where("Receiving door, $45 each"), "$45"], [{ scope: "Planned at the labor rate of the branch." }, "labor rate"], [where("Dock 2, target margin 45%"), "target margin"], [{ objects: [shape({ label: "2 min per station" })] }, "2 min per station"], [{ area: "Dock, 300 dollars" }, "300 dollars"]] as [Partial<PlacementMap>, string][]) {
      const c = of(at(over), "map_private")!;
      expect([c.status, c.detail], found).toEqual(["fail", expect.stringContaining(`says “${found}”`)]);
      expect(() => refuseConflicts(at(over)), found).toThrow(/Settle this first/);
    }
    expect(() => refuseConflicts(at({}))).not.toThrow();
    // Places, and nothing about money or time.
    for (const over of [where("Two per door, inside"), where("Along the south margin of the lot"), { scope: "One monitor per door. The commissioned freezer is left out. Station 5, 20 ft from the gate." }]) {
      expect(of(at(over), "map_private")!.status).toBe("pass");
      expect(() => refuseConflicts(at(over))).not.toThrow();
    }
    // It isn't printed, so it holds nothing back.
    expect(() => refuseConflicts(at({ ...where("Receiving door, $45 each"), leftOut: true }))).not.toThrow();
  });

  it("an example drawing in a proposal is pointed out", () => {
    expect(of(quote([receiving()]), "map_example")).toBeUndefined();
    expect(of(quote([receiving({ demo: true }), perimeter({ demo: true })]), "map_example")).toMatchObject({ status: "warn", detail: "“Receiving suite” and “Building perimeter” are made-up examples, and their pages say so. Draw the customer’s own site before this goes out." });
    expect(exportConflicts(runQC(quote([receiving({ demo: true })])))).toEqual([]);
  });

  it("read what a map says about the work like the rest of the document", () => {
    const p = quote([receiving({ scope: "We will eradicate all mice. We respond within 2 hours." })]);
    const c = runQC(p);
    expect(c.find((x) => x.id === "lg_response")).toMatchObject({ status: "fail", detail: expect.stringContaining("Placement map, Receiving suite") });
    expect(c.find((x) => x.id === "lg_overpromise")!.status).toBe("fail");
    // The name of a place is no claim.
    expect(runQC(quote([receiving({ pins: [pin({ where: "Beside the green door of the licensed area" })] })])).filter((x) => ["lg_label", "lg_cert"].includes(x.id)).map((x) => x.status)).toEqual(["pass", "pass"]);
  });

  describe("devices drawn and devices quoted", () => {
    const equipment = (name: string, quantity: number, location: "interior" | "exterior" = "interior", over: Partial<EquipmentAllocation> = {}): EquipmentAllocation => ({ ...allocationFromCatalog(tinCat, quantity), catalogItemId: null, name, location, ...over });
    const job = (lines: EquipmentAllocation[], drawn: Record<string, number>, ...more: EquipmentAllocation[][]) => {
      const p = proposalWith({ ...deviceProgram(0, 0), equipment: lines });
      p.programs.push(...more.map((x, i) => ({ ...deviceProgram(0, 0), id: `more-${i}`, equipment: x })));
      p.placementMaps = [blank({ pins: Object.entries(drawn).flatMap(([type, n]) => Array.from({ length: n }, (_, i) => pin({ id: `${type}${i}`, type, x: 1 + i })) ) })];
      const c = of(p, "map_count");
      return c && [c.status, c.detail];
    };
    const stations = (n: number) => allocationFromCatalog(station, n);

    it("a different number is pointed out in plain words", () => {
      expect(job([stations(14)], { "Bait station": 12 })).toEqual(["warn", "The map shows 12 exterior bait stations and the quote has 14. Check which is right."]);
      expect(job([stations(14)], { "Bait station": 1 })).toEqual(["warn", "The map shows 1 exterior bait station and the quote has 14. Check which is right."]);
      expect(job([stations(14), allocationFromCatalog(tinCat, 6)], { "Bait station": 14, "Multi-catch trap": 5 })).toEqual(["warn", "The map shows 5 interior Tin Cat traps and the quote has 6. Check which is right."]);
      expect(job([equipment("Fly light", 3)], { "Insect light": 4 })).toEqual(["warn", "The map shows 4 fly lights and the quote has 3. Check which is right."]);
      expect(job([equipment("Bed bug monitors", 6)], { "Bed bug monitor": 5 })).toEqual(["warn", "The map shows 5 bed bug monitors and the quote has 6. Check which is right."]);
    });
    it("the same number, the spare ones, and the devices of one service are right", () => {
      expect(job([stations(14)], { "Bait station": 14, "Inspection point": 3, "Floor drain": 2 })).toEqual(["pass", "The same number on both: 14 exterior bait stations."]);
      expect(job([{ ...stations(14), reserveQuantity: 2 }], { "Bait station": 16 })![0]).toBe("pass");
      expect(job([stations(14)], { "Bait station": 6 }, [stations(6)])![0]).toBe("pass");
      expect(job([stations(14)], { "Bait station": 20 }, [stations(6)])![0]).toBe("pass");
      expect(job([stations(14)], { "Bait station": 19 }, [stations(6)])).toEqual(["warn", "The map shows 19 exterior bait stations and the quote has 20. Check which is right."]);
    });
    it("a general word counts only when it can mean one thing", () => {
      expect(job([equipment("Insect monitor", 8)], { Monitor: 7 })).toEqual(["warn", "The map shows 7 insect monitors and the quote has 8. Check which is right."]);
      expect(job([equipment("Insect monitor", 8), equipment("Glue board", 4)], { Monitor: 7 })).toBeUndefined();
      expect(job([equipment("Insect monitor", 8), equipment("Glue board", 4)], { Monitor: 8, "Glue board": 3 })).toEqual(["warn", "The map shows 3 interior glue boards and the quote has 4. Check which is right."]);
      expect(job([stations(14)], { Device: 5, "Inspection point": 2 })).toBeUndefined();
      expect(job([], { "Bait station": 5 })).toBeUndefined();
    });
    it("a known device the quote has nothing for is pointed out", () => {
      expect(job([stations(6)], { "Bait station": 6, "Multi-catch trap": 3 })).toEqual(["warn", "The map shows 3 interior Tin Cat traps and the quote has none. Check which is right."]);
      // Snap traps may be what the quote calls Tin Cats, and an own device may be anything.
      expect(job([allocationFromCatalog(tinCat, 6)], { "Snap trap": 6 })).toBeUndefined();
      expect(job([equipment("Pheromone lure", 6)], { "Snap trap": 6 })).toBeUndefined();
    });
    it("several maps are counted together, and nothing on either side changes", () => {
      const p = proposalWith({ ...deviceProgram(0, 0), equipment: [stations(14)] });
      p.placementMaps = [perimeter(), perimeter({ id: "two" })];
      const was = structuredClone(p);
      expect(of(p, "map_count")).toMatchObject({ status: "warn", detail: "The maps show 12 exterior bait stations and the quote has 14. Check which is right." });
      expect(p).toEqual(was);
      expect(exportConflicts(runQC(p)).filter((c) => c.id.startsWith("map"))).toEqual([]);
    });
  });
});
