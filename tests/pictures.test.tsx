import "fake-indexeddb/auto";
import { deflateSync, crc32 } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import type { FactsT } from "@/lib/ai/tasks/compose";
import type { LookWireT } from "@/lib/ai/tasks/look";
import type { DesignWireT } from "@/lib/ai/tasks/design";
import type { StoryOutput } from "@/lib/ai/tasks/story";
import { fault, type AIMeta } from "@/lib/ai/meta";
import { db, ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { design, materialOf } from "@/lib/design";
import { designFonts } from "@/lib/design/fonts";
import { adoptPlan } from "@/lib/design/plan";
import { aim } from "@/lib/design/image";
import { DesignedDocument } from "@/lib/pdf/DesignedDocument";
import { buildPdfModel } from "@/lib/pdf/model";
import { mayChoose, mayPrint, picturesIn, status, whyNot } from "@/lib/pictures";
import { chargesOf } from "@/lib/quote/charges";
import { matchReport } from "@/lib/quote/match";
import { understood, stripFrame } from "@/lib/quote/understood";
import type { Asset, PictureSubject, Proposal } from "@/lib/types";
import { detail, facts, nothing, pagesFor, paragraph, price, program, stations, term, words } from "./claude";

/** What Claude would answer: the pictures are looked at in a call of their own. */
type Answer = FactsT | StoryOutput | DesignWireT | Error;
const calls: { path: string; body: Record<string, unknown> }[] = [];
const queue: Answer[] = [];
let looks: (LookWireT["pictures"][number] | Error)[][] = [];

vi.mock("@/lib/client", async (original) => {
  const real = (await original()) as typeof import("@/lib/client");
  return {
    ...real,
    aiCall: async (path: string, body: Record<string, unknown>) => {
      calls.push({ path, body });
      const looked = path === "/api/ai/look" ? looks.shift() : null;
      const data = looked ? (looked[0] instanceof Error ? looked[0] : { pictures: looked }) : path === "/api/ai/design" ? pagesFor(body.pieces as Parameters<typeof pagesFor>[0], {}, body as { most: number | null; priceLater: boolean }) : queue.shift();
      if (!data) throw new Error(`Nothing prepared for ${path}`);
      if (data instanceof Error) throw data;
      const meta: AIMeta = { provider: "direct", model: "test-model", requestId: `req_${calls.length}`, at: "2026-12-29T00:00:00.000Z", ms: 5, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, cachedTokens: 0, memory: "generic" };
      return { data, meta };
    },
  };
});

import { AIError } from "@/lib/client";
import { composeTurn, type PreparedAttachment } from "@/lib/composer/run";
import { choosePicture, deletePicture, describePicture, markPicture, placePicture } from "@/lib/composer/pictures";

beforeEach(async () => {
  calls.length = 0;
  queue.length = 0;
  looks = [];
  const d = new StudioDB(`pictures-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});

/** A real picture file, so the size can be read and the PDF can hold it. Every shade is another file. */
function png(w: number, h: number, shade: number): string {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + body.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 4 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, shade)])));
  return `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]).toString("base64")}`;
}
const file = (name: string, url: string): PreparedAttachment => ({ kind: "image", name, mediaType: "image/png", data: url.split(",")[1], preview: url });
const DOCK = png(64, 48, 90);
const FOOD = png(60, 40, 150);
const PLAN = png(90, 60, 230);

const sees = (key: number, subject: PictureSubject, about: string, over: Partial<LookWireT["pictures"][number]> = {}): LookWireT["pictures"][number] => ({ key: String(key), subject, sure: true, about, focusX: 50, focusY: 50, spot: false, spotX: 0, spotY: 0, spotSize: 0, ...over });

const REQUEST = "Harbor Point Logistics, a warehouse in Detroit, MI. Mice reported at dock 4. 80 existing exterior stations, all checked at every visit. Monthly at $260 per visit for 12 months. No setup fee. Pictures attached.";
const warehouse = facts({
  details: [detail("customer", "Harbor Point Logistics"), detail("property_type", "Warehouse", "a warehouse"), detail("city", "Detroit"), detail("state", "MI")],
  facility: "warehouse",
  findings: ["Mice were reported at dock 4."],
  programs: [program({ name: "Exterior Rodent Service", frequency: "monthly", quote: "Monthly" })],
  devices: [stations({ status: "existing", quantity: 80, perVisit: 80, quote: "80 existing exterior stations", perVisitQuote: "all checked at every visit" })],
  prices: [price("per_visit", 260, "$260 per visit"), price("first_service", 0, "No setup fee")],
  terms: [term("agreement_months", "for 12 months", { value: 12 })],
  title: "Exterior Rodent Service",
});
const open = (key: string) =>
  words([
    paragraph("Mice were reported at dock 4. We check all 80 exterior stations every month and compare what each one shows with the visit before."),
    { kind: "photo", id: "", priority: 1, photo: key, caption: "Daylight shows under the door at dock 4.", finding: "Start at dock 4" },
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior rodent service", bullets: ["Open each station, record activity and replace bait where needed."] }] },
  ]);

const say = async (p: Proposal | null, request: string, attachments: PreparedAttachment[], ...answers: Answer[]) => {
  queue.push(...answers);
  const r = await composeTurn({ proposalId: p?.id ?? null, request, attachments, useAI: true, length: "auto", turnId: calls.length ? undefined : "turn_1" });
  expect(queue, `answers nobody asked for after: ${request}`).toEqual([]);
  return r;
};
const assetsOf = async (p: Proposal): Promise<Asset[]> => picturesIn(await db().assets.where("proposalId").equals(p.id).toArray());
const asked = (path: string) => calls.filter((c) => c.path === `/api/ai/${path}`);

/** The pictures inside the finished file, by their size. */
async function printed(p: Proposal): Promise<string[]> {
  const d = design(p, await assetsOf(p), await designFonts());
  const doc = await PDFDocument.load(await renderToBuffer(<DesignedDocument pages={d.laid.pages} fonts={await designFonts()} title={p.title} author="Orkin" />));
  return doc.context
    .enumerateIndirectObjects()
    .flatMap(([, o]) => (o instanceof PDFRawStream && (o.dict as PDFDict).get(PDFName.of("Subtype")) === PDFName.of("Image") ? [["Width", "Height"].map((k) => (o.dict.get(PDFName.of(k)) as PDFNumber).asNumber()).join("x")] : []))
    .sort();
}
/** A proposal with a dock photo, a food picture and a floor plan. */
async function three() {
  looks = [[sees(1, "problem", "Daylight is visible under the door at dock 4.", { focusX: 30, focusY: 80 }), sees(2, "food", "A tray of sandwiches."), sees(3, "plan", "A floor plan of the warehouse with numbered docks.")]];
  return say(null, REQUEST, [file("dock.jpg", DOCK), file("lunch.jpg", FOOD), file("plan.png", PLAN)], warehouse, open("ast_turn_1_0"));
}

describe("which pictures may be printed", () => {
  const p = { document: { options: {} }, programs: [], terms: [] } as unknown as Proposal;
  const pic = (subject: PictureSubject | null, over: Partial<Asset> = {}): Asset => ({ id: "a", proposalId: "p", kind: "photo", name: "a.jpg", mime: "image/jpeg", dataUrl: DOCK, caption: "", createdAt: "2026-12-29T00:00:00.000Z", ...(subject ? { seen: { subject, about: "What is visible.", sure: true, by: "claude", at: "" } } : {}), ...over });
  const showing = (show: Proposal["document"]["options"]["show"]): Proposal => ({ ...p, document: { ...p.document, options: { ...p.document.options, show } } });

  it.each(["food", "product", "stock"] as const)("never %s, also when somebody asks for it", (s) => {
    expect(mayPrint(p, pic(s))).toBe(false);
    expect(mayPrint(showing({ pictures: { use: ["a"], cover: "a" } }), pic(s))).toBe(false);
  });
  it("Claude chooses only clear pictures of the job", () => {
    for (const s of ["site", "problem", "equipment", "service", "plan"] as const) expect(mayChoose(p, pic(s)), s).toBe(true);
    for (const s of ["people", "document", "other"] as const) expect(mayChoose(p, pic(s)), s).toBe(false);
    expect(mayChoose(p, pic(null))).toBe(false);
    const dark = pic("site");
    dark.seen!.sure = false;
    expect(mayChoose(p, dark)).toBe(false);
    expect(status(p, dark)).toBe("isn’t clear enough");
    // The rep can still choose any of these.
    expect(mayChoose(showing({ pictures: { use: ["a"] } }), dark)).toBe(true);
  });
  it("no photos keeps a plan, and a picture left out stays out", () => {
    expect(whyNot(showing({ noPhotos: true }), pic("site"))).toBe("you asked for no photos");
    expect(mayPrint(showing({ noPhotos: true }), pic("plan"))).toBe(true);
    expect(mayPrint(showing({ pictures: { out: ["a"] } }), pic("site"))).toBe(false);
  });
  it("a crop keeps what matters in view", () => {
    // A wide picture in a tall box: only the sideways position can move.
    expect(aim(2, 100, 100, [0.5, 0.5])).toEqual({ fx: 0.5, fy: 0.5 });
    expect(aim(2, 100, 100, [0, 0.5]).fx).toBe(0);
    expect(aim(2, 100, 100, [1, 0.5]).fx).toBe(1);
    expect(aim(2, 100, 100, [0.4, 0.5]).fx).toBeCloseTo(0.3);
    expect(aim(0.5, 100, 100, [0.5, 0.2]).fy).toBe(0);
  });
});

describe("pictures in a conversation", () => {
  it("uses the one that proves the point, and never the food", async () => {
    const { proposal: p } = await three();
    // Looked at while the request is read, and only the usable ones are offered for the text and the cover.
    expect(asked("look")).toHaveLength(1);
    const offered = asked("story")[0].body.photos as { key: string; name: string; caption: string }[];
    expect(offered.map((x) => x.key)).toEqual(["ast_turn_1_0", "ast_turn_1_2"]);
    expect(offered[0].caption).toBe("Daylight is visible under the door at dock 4.");
    expect(offered[1].name).toContain("floor plan");
    expect((asked("design")[0].body.photos as { id: string }[]).map((x) => x.id)).toEqual(["ast_turn_1_0"]);
    expect((await assetsOf(p)).map((a) => [a.id, a.seen?.subject])).toEqual([["ast_turn_1_0", "problem"], ["ast_turn_1_1", "food"], ["ast_turn_1_2", "plan"]]);
    expect(await printed(p)).toEqual(["64x48"]);
    expect(matchReport(p).findings.filter((f) => f.severity === "fail")).toEqual([]);
  });

  it("the third one first, the second one out: by number, kept in every later version", async () => {
    const { proposal: p } = await three();
    const { proposal: q, turn } = await say(p, "Put the floor plan in too. And use picture 2 on the cover.", [], nothing("The plan is in.", { terms: [term("picture_use", "Put the floor plan in too", { value: 3 }), term("picture_cover", "use picture 2 on the cover", { value: 2 })] }));
    expect(asked("compose").at(-1)!.body.pictures).toEqual(["Daylight is visible under the door at dock 4.", "A tray of sandwiches. (not in the document: shows food)", "floor plan or map. A floor plan of the warehouse with numbered docks."]);
    expect(turn.guards?.join(" ")).toContain("Picture 2 shows food, so it stays out.");
    expect(await printed(q)).toEqual(["64x48", "90x60"]);
    expect(chargesOf(q)).toEqual(chargesOf(p));

    const { proposal: r } = await say(q, "Take the dock photo out again.", [], nothing("It is out.", { terms: [term("picture_out", "Take the dock photo out again", { value: 1 })] }));
    expect(await printed(r)).toEqual(["90x60"]);
    // A rewrite that brings it back is not followed.
    const { proposal: s } = await say(r, "Rewrite the opening.", [], nothing("Rewrote it.", { wording: "some" }), open("ast_turn_1_0"));
    expect(JSON.stringify(s.story)).not.toContain("ast_turn_1_0");
    expect(await printed(s)).toEqual(["90x60"]);
    expect(understood(s).flatMap((g) => g.items).map((i) => i.label)).toContain("Picture 1 left out");
    expect(stripFrame(understood(s)).map((i) => i.label).join()).not.toContain("Picture");
    // The original stays with the proposal.
    expect(await assetsOf(s)).toHaveLength(3);
  });

  it("a picture the rep asked for stays, also when a new design would leave it out", async () => {
    const { proposal: p } = await three();
    const { proposal: q } = await say(p, "Put the floor plan in too.", [], nothing("The plan is in.", { terms: [term("picture_use", "Put the floor plan in too", { value: 3 })] }));
    const { units, limits } = materialOf(q, await assetsOf(q));
    const plan = units.find((u) => u.blocks.some((b) => b.kind === "photo" && b.assetId === "ast_turn_1_2"))!;
    expect(plan.must).toBe(true);
    const dropped = { ...q.design!.plan, pages: q.design!.plan.pages.map((g) => ({ ...g, bands: g.bands.map((b) => b.map((c) => ({ ...c, ids: c.ids.filter((id) => id !== plan.id) })).filter((c) => c.ids.length)).filter((b) => b.length) })), leftOut: [plan.id] };
    const kept = adoptPlan(dropped, units, limits);
    expect(kept.leftOut).not.toContain(plan.id);
    expect(await printed({ ...q, design: { ...q.design!, plan: kept } })).toEqual(["64x48", "90x60"]);
  });

  it("circles the spot the rep marked, or finds the one that is named", async () => {
    looks = [[sees(1, "problem", "Daylight is visible under the door at dock 4.", { spot: true, spotX: 40, spotY: 80, spotSize: 20 })]];
    const { proposal: p } = await say(null, `${REQUEST} Circle the gap I marked.`, [file("dock.jpg", DOCK)], { ...warehouse, terms: [...warehouse.terms, term("picture_mark", "Circle the gap I marked", { value: 1, text: "the gap I marked" })] }, open("ast_turn_1_0"));
    expect(p.document.options.show?.pictures?.marks?.ast_turn_1_0).toMatchObject({ x: 0.4, y: 0.8 });
    expect(asked("look")).toHaveLength(1);

    looks = [[sees(1, "problem", "", { spot: true, spotX: 70, spotY: 60, spotSize: 10 })]];
    const { proposal: q } = await say(p, "Circle the door handle instead.", [], nothing("Circled it.", { terms: [term("picture_mark", "Circle the door handle instead", { value: 1, text: "the door handle" })] }));
    expect(asked("look").at(-1)!.body.find).toBe("the door handle");
    expect(q.document.options.show?.pictures?.marks?.ast_turn_1_0).toMatchObject({ x: 0.7, y: 0.6 });
    // Not found: nothing is circled by guessing.
    looks = [[sees(1, "problem", "")]];
    const { proposal: r, turn } = await say(q, "Circle the mouse.", [], nothing("Looking for it.", { terms: [term("picture_mark", "Circle the mouse", { value: 1, text: "the mouse" })] }));
    expect(turn.guards?.join(" ")).toContain("couldn’t find the exact spot in picture 1");
    expect(r.document.options.show?.pictures?.marks?.ast_turn_1_0).toMatchObject({ x: 0.7, y: 0.6 });
  });

  it("a picture with a spot to circle comes into the document, and stays out when the rep says so", async () => {
    looks = [[sees(1, "problem", "Daylight is visible under the door at dock 4.")]];
    const { proposal: p } = await say(null, REQUEST, [file("dock.jpg", DOCK)], warehouse, open(""));
    expect(await printed(p)).toEqual([]);
    looks = [[sees(1, "problem", "", { spot: true, spotX: 40, spotY: 80, spotSize: 20 })]];
    const { proposal: q } = await say(p, "Circle the gap in picture 1.", [], nothing("Circled it.", { terms: [term("picture_mark", "Circle the gap in picture 1", { value: 1, text: "the gap" })] }));
    expect(q.story!.blocks.filter((b) => b.kind === "photo")).toHaveLength(1);
    expect(await printed(q)).toEqual(["64x48"]);
    const r = await choosePicture(q.id, "ast_turn_1_0", "Picture 1", "out");
    expect(await printed(r)).toEqual([]);
  });

  it("an old draft with a product on the cover: get rid of the food pics", async () => {
    looks = [[sees(1, "site", "The dock side of the building.")]];
    const { proposal: old } = await say(null, REQUEST, [file("dock.jpg", DOCK)], warehouse, open("ast_turn_1_0"));
    // As older versions left it: a cover nobody has looked at.
    await db().assets.add({ id: "ast_cover", proposalId: old.id, kind: "cover", name: "cover.jpg", mime: "image/png", dataUrl: FOOD, caption: "", createdAt: "2026-01-01T00:00:00.000Z" });
    await db().proposals.put({ ...old, document: { ...old.document, coverImageAssetId: "ast_cover" } });
    const before = (await db().proposals.get(old.id))!;
    expect(materialOf(before, await assetsOf(before)).m.coverImage).toBe(FOOD);
    expect(await printed(before)).toEqual(["60x40", "64x48"]);

    looks = [[sees(1, "product", "Boxes of finished snacks.")]];
    const { proposal: p } = await say(before, "get rid of the food pics", [], nothing("The product picture is out."));
    expect(await printed(p)).toEqual(["64x48"]);
    const list = await assetsOf(p);
    // All three layouts follow the same rule.
    expect(materialOf(p, list).m.coverImage).toBeNull();
    expect(buildPdfModel(p, list).cover.image).toBeNull();
    // Another design doesn't bring it back, and changes no price.
    const { proposal: q } = await say(p, "Completely different design please.", [], nothing("A new look.", { terms: [term("look", "Completely different design please", { text: "Completely different design please" })] }));
    expect(await printed(q)).toEqual(["64x48"]);
    expect(chargesOf(q)).toEqual(chargesOf(old));
    const { proposal: r } = await say(q, "No photos.", [], nothing("No photos.", { terms: [term("no_photos", "No photos")] }));
    expect(await printed(r)).toEqual([]);
  });

  it("when Claude can’t look at them, they wait and the rep is told", async () => {
    looks = [[new AIError(fault("overloaded")) as never]];
    const { proposal: p, turn } = await say(null, REQUEST, [file("dock.jpg", DOCK)], warehouse, words([paragraph("Mice were reported at dock 4. We check all 80 exterior stations every month.")]));
    expect(turn.guards?.join(" ")).toContain("couldn’t be looked at");
    expect(await printed(p)).toEqual([]);
    expect(await assetsOf(p)).toHaveLength(1);
    // The next message looks again.
    looks = [[sees(1, "site", "The dock side of the building.")]];
    const { proposal: q } = await say(p, "Use the photo.", [], nothing("It is in.", { terms: [term("picture_use", "Use the photo", { value: 1 })] }));
    expect(await printed(q)).toEqual(["64x48"]);
  });
});

describe("pictures by hand", () => {
  it("out, back in, on the cover, next to a finding, renamed and deleted", async () => {
    const { proposal: p } = await three();
    const [dock, food, plan] = await assetsOf(p);
    let q = await choosePicture(p.id, dock.id, "Picture 1", "out");
    expect(await printed(q)).toEqual([]);
    q = await choosePicture(p.id, dock.id, "Picture 1", "cover");
    expect(materialOf(q, await assetsOf(q)).m.coverImage).toBe(DOCK);
    expect(q.document.options.show?.pictures).toEqual({ cover: dock.id });
    q = await placePicture(p.id, plan, "Picture 3", "Mice were reported at dock 4.");
    const block = q.story!.blocks.find((b) => b.kind === "photo" && b.assetId === plan.id);
    expect(block).toMatchObject({ finding: "Mice were reported at dock 4.", caption: "A floor plan of the warehouse with numbered docks.", locked: true });
    // It follows the passage about dock 4.
    expect(JSON.stringify(q.story!.blocks[q.story!.blocks.indexOf(block!) - 1])).toContain("dock 4");
    expect(await printed(q)).toEqual(["64x48", "90x60"]);
    q = await describePicture(p.id, (await assetsOf(q))[2], { caption: "Docks 1 to 8, seen from above." });
    expect(JSON.stringify(q.story)).toContain("Docks 1 to 8, seen from above.");
    // Food stays out until the rep says it isn't food.
    q = await choosePicture(p.id, food.id, "Picture 2", "cover");
    expect(await printed(q)).toEqual(["64x48", "90x60"].filter((x) => x === "90x60"));
    q = await describePicture(p.id, food, { subject: "site" });
    expect(await printed(q)).toEqual(["60x40", "90x60"]);
    q = await markPicture(p.id, food.id, "Picture 2", { x: 0.2, y: 0.3, r: 0.1 });
    expect(q.document.options.show?.pictures?.marks).toEqual({ [food.id]: { x: 0.2, y: 0.3, r: 0.1 } });
    q = await deletePicture(p.id, food.id);
    expect(q.document.options.show?.pictures).toEqual({ use: [plan.id] });
    expect(await assetsOf(q)).toHaveLength(2);
    expect(chargesOf(q)).toEqual(chargesOf(p));
  });
});
