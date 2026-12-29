import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { DesignedDocument } from "@/lib/pdf/DesignedDocument";
import { analyzePdf, type PdfjsLike } from "@/lib/pdf/qa";
import { design, materialOf, planAsLaid, type Designed } from "@/lib/design";
import { lookOf } from "@/lib/design/ask";
import { contrast, legible, palette } from "@/lib/design/color";
import { weakText } from "@/lib/design/draw";
import { designFonts } from "@/lib/design/fonts";
import type { Fonts } from "@/lib/design/type";
import { tighten } from "@/lib/design/ask";
import { inOrder, orderAsked, orderProblems } from "@/lib/design/order";
import { adoptPlan, planProblems } from "@/lib/design/plan";
import { localNew, localRevision, settleText } from "@/lib/composer/local";
import { blockers, matchReport } from "@/lib/quote/match";
import { noteDisplay } from "@/lib/quote/display";
import { storyOf } from "@/lib/story/resolve";
import { writeTerms } from "@/lib/quote/ledger";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import type { Asset, DesignPlan, DocLength, Proposal } from "@/lib/types";
import { A, B, C, D } from "./claude";
import { settings, version } from "./helpers";

const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES };
const quote = (text: string, length: DocLength = "auto", ...said: string[]): Proposal => {
  const p = localNew(text, [], { length }, deps).proposal;
  p.document.options.length = length;
  delete p.document.options.pages;
  for (const s of said) noteDisplay(p, s);
  writeTerms(p, SEED_EQUIPMENT);
  return p;
};
let fonts: Fonts;
beforeAll(async () => {
  fonts = await designFonts();
});

const words = (d: Designed, page: number) => d.laid.pages[page].ops.flatMap((o) => (o.t === "text" ? [o.text] : [])).join(" ");
const placed = (plan: DesignPlan) => plan.pages.flatMap((g) => g.bands.flatMap((b) => b.flatMap((c) => c.ids)));
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const photo = (id: string): Asset => ({ id, proposalId: "p", kind: "photo", name: `${id}.png`, mime: "image/png", dataUrl: PIXEL, caption: "Receiving door", createdAt: "2026-12-29T00:00:00.000Z" });

/** Nothing may leave the page, cover something else, be hard to read, or be lost. */
function sound(d: Designed, name: string) {
  d.laid.pages.forEach((g, i) => {
    const where = `${name}, page ${i + 1}`;
    const lines = g.ops.flatMap((o) => (o.t === "text" ? [{ ...o, wide: fonts.width(o.text, { face: o.face, weight: o.weight as 400, size: o.size, track: o.track / o.size }) }] : []));
    for (const l of lines) {
      const x = l.align === "right" ? l.x + l.w - l.wide : l.align === "center" ? l.x + (l.w - l.wide) / 2 : l.x;
      expect(x, `${where}: ${l.text}`).toBeGreaterThan(8);
      expect(x + l.wide, `${where}: ${l.text}`).toBeLessThan(g.w - 8);
      expect(l.y, `${where}: ${l.text}`).toBeLessThan(g.h - 8);
      expect(l.size, `${where}: ${l.text}`).toBeGreaterThanOrEqual(6.5);
    }
    expect(weakText(g.ops), where).toEqual([]);
    for (const o of g.ops) if (o.t === "rect") expect(o.x + o.w <= g.w + 0.5 && o.y + o.h <= g.h + 0.5 && o.x >= -0.5 && o.y >= -0.5, `${where}: a shape leaves the page`).toBe(true);
  });
  const shown = new Set(d.laid.pages.flatMap((g) => g.ids));
  const lost = d.units.filter((u) => u.must && !shown.has(u.id)).map((u) => u.id);
  expect(lost, name).toEqual([]);
}
async function file(d: Designed) {
  const bytes = new Uint8Array(await renderToBuffer(<DesignedDocument pages={d.laid.pages} fonts={fonts} title="Test" author="Orkin" />));
  return { bytes, qa: await analyzePdf(bytes, pdfjs as unknown as PdfjsLike, { weak: [] }) };
}

const DEALS: [string, string][] = [["rotating service", A], ["one-time installation", B], ["three services and equipment", C], ["one line of notes", D]];

describe("pages made for one job", () => {
  it.each(DEALS)("%s: every piece once, inside the page and legible, at every length", (name, text) => {
    for (const length of ["auto", "one_page", "two_page", "short", "full"] as const) {
      const p = quote(text, length);
      const d = design(p, [], fonts);
      sound(d, `${name} ${length}`);
      const ids = placed(d.plan);
      expect(new Set(ids).size, name).toBe(ids.length);
      const most = { auto: 99, one_page: 1, two_page: 2, short: 4, full: 7 }[length];
      if (!d.laid.over) expect(d.laid.pages.length, `${name} ${length}`).toBeLessThanOrEqual(most);
      // The deal itself is never what goes to save space.
      expect(d.laid.dropped.filter((id) => d.units.find((u) => u.id === id)?.must), `${name} ${length}`).toEqual([]);
    }
  });

  it.each(DEALS)("%s: the finished PDF says everything that was agreed and passes the file checks", async (_name, text) => {
    const p = quote(text);
    const { qa } = await file(design(p, [], fonts));
    for (const c of qa.checks.filter((x) => ["vis_clip", "vis_overlap", "vis_blank", "vis_font", "vis_footer", "vis_margins", "vis_heading"].includes(x.id))) expect(c.status, `${c.label}: ${c.detail}`).toBe("pass");
    expect(matchReport(p, { pdfText: qa.text, pages: qa.pages.map((g) => g.text ?? ""), pictures: qa.pictures }).findings.filter((f) => f.severity === "fail" && f.where === "document")).toEqual([]);
  });

  it("the same proposal gives the same pages, and a new price changes only the figures", () => {
    const p = quote(A);
    const one = design(p, [], fonts);
    p.design = { plan: one.plan, source: "ai", reason: "", at: "2026-12-29T00:00:00.000Z" };
    const before = design(p, [], fonts);
    expect(design(p, [], fonts).laid).toEqual(before.laid);
    const { proposal: q } = localRevision(p, "Change the price to $465 per visit", deps);
    const after = design(q, [], fonts);
    const all = (d: Designed) => d.laid.pages.flatMap((g) => g.ops.map((o) => JSON.stringify(o)));
    const [a, b] = [all(before), all(after)];
    expect(b).toHaveLength(a.length);
    const changed = a.flatMap((o, i) => (o === b[i] ? [] : [[JSON.parse(o).text, JSON.parse(b[i]).text]]));
    expect(changed.length).toBeGreaterThan(0);
    for (const [was, now] of changed) expect([was, now].join()).toMatch(/\$?500.*465/);
  });

  it("no price on page one, whatever the plan says", () => {
    const p = quote(A, "two_page", "No price on page one.");
    const d = design(p, [], fonts);
    expect(d.laid.pages.length).toBeGreaterThan(1);
    expect(words(d, 0)).not.toMatch(/\$\d/);
    expect(d.laid.pages.slice(1).map((_, i) => words(d, i + 1)).join(" ")).toMatch(/\$500/);
    // One page can't keep the price off page one, so there are two.
    const one = design(quote(A, "one_page", "No price on page one."), [], fonts);
    expect(one.laid.pages).toHaveLength(2);
    expect(words(one, 0)).not.toMatch(/\$\d/);
  });

  it("no photos means no photos, on the cover as well", () => {
    const p = quote(A);
    const assets = [photo("ph1"), photo("ph2")];
    p.story = storyOf(p);
    p.story.blocks.splice(1, 0, { id: "bp", kind: "photo", priority: 2, assetId: "ph1", caption: "Receiving door", finding: "" });
    p.document.coverImageAssetId = "ph2";
    const pictures = (x: Proposal) => design(x, assets, fonts).laid.pages.flatMap((g) => g.ops.filter((o) => o.t === "image")).length;
    expect(pictures(p)).toBe(2);
    noteDisplay(p, "No photos.");
    writeTerms(p, SEED_EQUIPMENT);
    expect(pictures(p)).toBe(0);
  });
});

describe("a page plan is repaired before it is used", () => {
  const p = () => quote(C);
  const limits = { most: null, priceLater: false };
  const plan = (units: string[][], over: Partial<DesignPlan> = {}): DesignPlan => ({ orientation: "portrait", backdrop: "#FFFFFF", ink: "#17181A", accent: "#C8102E", highlight: "#C8102E", face: "Lato", titleScale: 2.2, coverPhoto: "", pages: units.map((ids, i) => ({ label: `Page ${i}`, inverse: false, bands: ids.map((id) => [{ width: 100, tone: "plain" as const, ids: [id] }]) })), leftOut: [], ...over });

  it("puts back what is missing, drops what is unknown or repeated, and says so in plain words", () => {
    const { units } = materialOf(p(), []);
    const must = units.filter((u) => u.must).map((u) => u.id);
    const raw = plan([["cover", "nonsense", must[1]], [must[1], "prices"]]);
    const said = planProblems(raw, units, limits).join(" ");
    expect(said).toContain("nonsense");
    expect(said).toContain("placed more than once");
    expect(said).toContain("not placed");
    const ids = placed(adoptPlan(raw, units, limits));
    expect(ids).not.toContain("nonsense");
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of must) expect(ids).toContain(id);
  });

  it("an empty plan still gives a complete document", () => {
    const x = p();
    const d = design(x, [], fonts, plan([]));
    sound(d, "empty plan");
  });

  it("colors stay on brand and readable, whatever was asked", () => {
    const { units } = materialOf(p(), []);
    const loud = adoptPlan(plan([["cover"]], { backdrop: "#FF00AA", ink: "#FF66CC", accent: "#00FF00", highlight: "#FFFF00" }), units, limits);
    expect(loud.backdrop).toBe("#FFFFFF");
    expect(loud.accent).toBe("#C8102E");
    expect(contrast(loud.ink, loud.backdrop)).toBeGreaterThanOrEqual(7);
    for (const bg of ["#FFFFFF", "#0D0E10", "#F4F1EA", "#1D2B3A"]) {
      const c = palette(bg, bg, "#C8102E", "#FFFF00");
      expect(contrast(c.text, bg)).toBeGreaterThanOrEqual(6);
      expect(contrast(c.dim, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.label, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(legible("#777777", bg, 4.5), bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("dark, light, wide and tall plans all come out sound", () => {
    const x = p();
    const { units } = materialOf(x, []);
    const ids = units.map((u) => u.id).filter((id) => id !== "cover");
    const chunk = (n: number) => ids.reduce<string[][]>((out, id, i) => (i % n ? out[out.length - 1].push(id) : out.push([id]), out), []);
    for (const orientation of ["portrait", "landscape"] as const)
      for (const [backdrop, ink] of [["#FFFFFF", "#17181A"], ["#0B0C0E", "#FAF9F6"], ["#F4F1EA", "#201C18"]]) {
        const d = design(x, [], fonts, plan([["cover"], ...chunk(3)], { orientation, backdrop, ink, face: orientation === "portrait" ? "Lato" : "RobotoCondensed", titleScale: orientation === "portrait" ? 1.8 : 3.4 }));
        sound(d, `${orientation} ${backdrop}`);
      }
  });

  it("very long names and words stay inside their column", () => {
    const x = p();
    x.customer.name = "The Consolidated International Refrigerated Warehousing and Transportation Cooperative of the Upper Midwest";
    x.property.name = x.customer.name;
    x.document.preparedBy = [{ name: "Jordan Sample", title: "Senior Account Manager", phone: "(313) 555-0142", email: "jordan.sample.with.a.very.long.address.that.has.to.fit.its.column@example.com" }];
    for (const orientation of ["portrait", "landscape"] as const) sound(design(x, [], fonts, plan([["cover"]], { orientation })), `long name ${orientation}`);
  });

  it("pages as the rep sees them can be sent back to Claude", () => {
    const x = p();
    const d = design(x, [], fonts);
    const seen = planAsLaid(d);
    expect(new Set(placed(seen))).toEqual(new Set(placed(d.plan).filter((id) => d.laid.pages.some((g) => g.ids.includes(id)))));
    expect(seen.pages.length).toBe(d.laid.pages.length);
  });
});

describe("columns that belong together end together", () => {
  const withPlan = (p: Proposal, width: number) => {
    const { units } = materialOf(p, [], undefined);
    const of = (k: string) => units.filter((u) => u.kind === k).map((u) => u.id);
    const rest = units.filter((u) => !["cover", "scope", "terms", "prices", "next"].includes(u.kind)).map((u) => u.id);
    const col = (ids: string[], w = 100) => ({ width: w, tone: "plain" as const, ids });
    const plan: DesignPlan = {
      orientation: "portrait", backdrop: "#FFFFFF", ink: "#15171A", accent: "#C8102E", highlight: "", face: "Lato", titleScale: 1, coverPhoto: "", leftOut: [],
      pages: [{ label: "", inverse: false, bands: [[col(of("cover"))], [col(of("scope"))], ...rest.map((id) => [col([id])])] }, { label: "", inverse: false, bands: [[col(of("terms"), width), col([...of("prices"), ...of("next")], 100 - width)]] }],
    };
    return design(p, [], fonts, plan);
  };
  it("moves the line between two columns when that closes a gap, and never squeezes the lists", () => {
    for (const width of [30, 50, 70]) {
      const d = withPlan(quote(A), width);
      sound(d, `terms at ${width}`);
      // The plan says what stands next to what; the page shows where the line between them ended up.
      const last = d.laid.pages.at(-1)!;
      const amount = last.ops.find((o) => o.t === "text" && o.text === "$500");
      expect(amount?.t === "text" && amount.x, `terms at ${width}`).toBeGreaterThan(last.w * 0.5);
    }
  });
  it("a column that ends far above its neighbor is reported, so Claude can fill it", () => {
    const p = quote(C, "full");
    const { units } = materialOf(p, [], undefined);
    const scope = units.find((u) => u.kind === "scope")!.id;
    const next = units.find((u) => u.kind === "next")!.id;
    const d = design(p, [], fonts, { ...planAsLaid(design(p, [], fonts)), pages: [{ label: "", inverse: false, bands: [[{ width: 100, tone: "plain", ids: units.filter((u) => u.kind === "cover").map((u) => u.id) }], [{ width: 60, tone: "plain", ids: [scope] }, { width: 40, tone: "plain", ids: [next] }]] }] });
    const holes = d.laid.pages.flatMap((g) => g.holes);
    expect(holes.some((h) => h.ids.includes(next) && h.beside.includes(scope) && h.gap > 0.1)).toBe(true);
  });
});

describe("the look of earlier proposals", () => {
  it("is described without a word about the customer, the job or the price", () => {
    for (const [, text] of DEALS) {
      const p = quote(text);
      const s = lookOf(planAsLaid(design(p, [], fonts)));
      expect(s).toMatch(/^(portrait|landscape), \d+ pages?, backdrop #[0-9A-F]{6}, /i);
      for (const w of [p.customer.name, p.property.name, p.title, ...p.programs.map((x) => x.name)].filter(Boolean)) expect(s).not.toContain(w);
      expect(s).not.toMatch(/\$|station|rodent/i);
    }
  });
});

describe("the guarantee", () => {
  it("prints its three parts without hours or refunds, in every layout, once", async () => {
    const base = quote(A);
    const p = structuredClone(base);
    settleText(base, p, deps, "include");
    const d = design(p, [], fonts);
    sound(d, "guarantee");
    const text = d.laid.pages.map((_, i) => words(d, i)).join(" ");
    for (const w of ["Response", "Reimbursement", "360° satisfaction", "signed Orkin service agreement"]) expect(text).toContain(w);
    expect(text.match(/Triple Guarantee/g)).toHaveLength(1);
    expect(text).not.toMatch(/\b(?:24|2|two|twenty-four)[ -]?hours?\b|refund|money back|60 days/i);
    expect(blockers(matchReport(p))).toEqual([]);
    const { qa } = await file(d);
    expect(qa.pages.flatMap((g) => g.issues)).toEqual([]);
  });
});

describe("the order a bid asks for", () => {
  it("is read from ordinary sentences, and nothing else is mistaken for one", () => {
    expect(orderAsked(["They want this order: scope, schedule, pricing, reporting."])).toEqual(["scope", "schedule", "pricing", "reporting"]);
    expect(orderAsked(["Pricing, scope, then exclusions, in that order please."])).toEqual(["pricing", "scope", "exclusions"]);
    expect(orderAsked(["In order to keep the price, change the scope and the schedule."])).toEqual([]);
    expect(orderAsked(["They will send a work order. Scope, schedule and pricing are the same."])).toEqual([]);
  });

  it("is checked on the page plan and put right without moving anything else", () => {
    const x = materialOf(quote(A), []);
    const [scope, prices] = ["scope", "prices"].map((k) => x.units.find((u) => u.kind === k)!.id);
    const rest = x.units.filter((u) => u.kind !== "cover" && ![scope, prices].includes(u.id)).map((u) => u.id);
    const band = (id: string) => [{ width: 100, tone: "plain" as const, ids: [id] }];
    const plan: DesignPlan = { orientation: "portrait", backdrop: "#FFFFFF", ink: "#17181A", accent: "#C8102E", highlight: "#C8102E", face: "Lato", titleScale: 1, coverPhoto: "", leftOut: [], pages: [{ label: "", inverse: false, bands: [band("cover"), band(prices)] }, { label: "", inverse: false, bands: [...rest.map(band), band(scope)] }] };
    expect(orderProblems(plan, x.units, ["scope", "pricing"])[0]).toContain("must come before");
    const fixed = inOrder(plan, x.units, ["scope", "pricing"]);
    expect(orderProblems(fixed, x.units, ["scope", "pricing"])).toEqual([]);
    expect(placed(fixed)).toEqual(["cover", scope, ...rest, prices]);
  });
});

describe("pages that would stay half empty", () => {
  it("take what follows them, and a cover of its own stays alone", () => {
    const x = materialOf(quote(C), []);
    const ids = x.units.filter((u) => u.kind !== "cover").map((u) => u.id);
    const band = (id: string) => [{ width: 100, tone: "plain" as const, ids: [id] }];
    const page = (...list: string[]) => ({ label: "", inverse: false, bands: list.map(band) });
    const base: Omit<DesignPlan, "pages"> = { orientation: "portrait", backdrop: "#FFFFFF", ink: "#17181A", accent: "#C8102E", highlight: "#C8102E", face: "Lato", titleScale: 1, coverPhoto: "", leftOut: [] };
    const loose = { ...base, pages: [page("cover", ids[0]), page(...ids.slice(1))] };
    const tight = tighten(loose, x, fonts);
    expect(tight.pages[0].bands.length).toBeGreaterThan(2);
    expect(placed(tight)).toEqual(placed(loose));
    const own = tighten({ ...base, pages: [page("cover"), page(ids[0]), page(...ids.slice(1))] }, x, fonts);
    expect(own.pages[0].bands).toHaveLength(1);
  });
});

describe("small words on a page", () => {
  const band = (id: string) => [{ width: 100, tone: "plain" as const, ids: [id] }];
  const base: Omit<DesignPlan, "pages"> = { orientation: "portrait", backdrop: "#FFFFFF", ink: "#17181A", accent: "#C8102E", highlight: "#C8102E", face: "Lato", titleScale: 1, coverPhoto: "", leftOut: [] };
  const page = (...list: string[]) => ({ label: "", inverse: false, bands: list.map(band) });

  it("a page is named after the short heading at its top", () => {
    const p = quote(C);
    p.story = storyOf(p);
    p.story.blocks.push({ id: "rep", kind: "heading", priority: 1, title: "Reporting", accent: "", lead: "" }, { id: "rep2", kind: "paragraph", priority: 1, text: "The report follows each visit." });
    const x = materialOf(p, []);
    const u = x.units.find((k) => k.title?.text === "Reporting")!;
    const rest = x.units.filter((k) => k.kind !== "cover" && k.id !== u.id).map((k) => k.id);
    const d = design(p, [], fonts, { ...base, pages: [page("cover"), page(u.id), page(...rest)] });
    const at = d.laid.pages.findIndex((g) => g.ids[0] === u.id);
    expect(d.laid.pages[at].label).toBe("Reporting");
  });

  it("no line of the cover says the site twice", () => {
    const p = quote(A);
    p.property.name = "Transit garage";
    p.story = storyOf(p);
    Object.assign(p.story.hero, { tagline: "Fewer mice at the pumps", subtitle: "Rodent service for the transit garage" });
    const ids = materialOf(p, []).units.map((k) => k.id);
    for (const pages of [[page("cover"), page(...ids.filter((k) => k !== "cover"))], [page(...ids)]]) {
      const lines = design(p, [], fonts, { ...base, pages }).laid.pages[0].ops.flatMap((o) => (o.t === "text" ? [o.text] : []));
      expect(lines.some((t) => /transit garage/i.test(t))).toBe(true);
      expect(lines.filter((t) => /transit garage.*transit garage/i.test(t))).toEqual([]);
    }
  });
});
