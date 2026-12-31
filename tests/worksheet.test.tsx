import "fake-indexeddb/auto";
import React from "react";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { registerPdfFonts } from "@/lib/pdf/ProposalDocument";
import { WorksheetDocument } from "@/lib/pdf/WorksheetDocument";
import { db, ensureSeeded, exportBackup, importBackup, saveProposal, setDB, StudioDB } from "@/lib/db";
import { deleteProposal } from "@/lib/actions";
import { composeTurn } from "@/lib/composer/run";
import { editQuote } from "@/lib/composer/edit";
import { DEFAULT_RULE, profitOf, withPrice, type Costs } from "@/lib/engine/profit";
import { chargesOf } from "@/lib/quote/charges";
import { commercialKey, documentKey } from "@/lib/quote/key";
import { confirmPrice } from "@/lib/quote/understood";
import { loadSheet, profitSettings, recordReview, reviewState, startCosts, updateProfitSettings, updateSheet, usualFrom } from "@/lib/profit/sheet";
import { worksheetModel } from "@/lib/profit/print";
import type { Proposal } from "@/lib/types";
import { A, B, C } from "./claude";

beforeAll(() => registerPdfFonts(path.resolve("public")));
beforeEach(async () => {
  const d = new StudioDB(`sheet-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
const quote = async (request: string): Promise<Proposal> => (await composeTurn({ request, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const fill = (p: Proposal) => (c: Costs) => {
  const pr = p.programs[0];
  Object.assign(c, { wage: 5000, visit: { [pr.id]: { people: 1, fixed: 60, each: { [pr.equipment[0].id]: 2 } } }, supplies: { [pr.id]: { cents: 5000, per: "visit" } }, sales: { kind: "rate", pct: 10, on: "service" }, production: { kind: "none" }, other: [], target: 50 });
};

describe("the private worksheet", () => {
  it("saves answers for one proposal and keeps them after reopening", async () => {
    const p = await quote(A);
    await updateSheet(p, (s) => fill(p)(s.costs));
    const s = (await loadSheet(p.id))!;
    expect(profitOf((await db().proposals.get(p.id))!, s.costs).sums.combined).toMatchObject({ profit: 600000, margin: 50 });
    expect(s.log).toHaveLength(1);
    expect(s.log[0]).toMatchObject({ version: p.quote!.version, revenue: 1200000, profit: 600000 });
  });

  it("two answers given at the same moment are both kept", async () => {
    const p = await quote(A);
    await Promise.all([updateSheet(p, (s) => void (s.costs.wage = 4100)), updateSheet(p, (s) => void (s.costs.sales = { kind: "none" })), updateSheet(p, (s) => void (s.costs.other = []))]);
    expect((await loadSheet(p.id))!.costs).toMatchObject({ wage: 4100, sales: { kind: "none" }, other: [] });
  });

  it("never changes the price, the wording or the quote version", async () => {
    const p = await quote(A);
    const before = JSON.stringify(await db().proposals.get(p.id));
    await updateSheet(p, (s) => fill(p)(s.costs));
    await updateSheet(p, (s) => void (s.costs.wage = 9900));
    expect(JSON.stringify(await db().proposals.get(p.id))).toBe(before);
    expect([commercialKey(p), documentKey(p)]).toEqual([commercialKey((await db().proposals.get(p.id))!), documentKey((await db().proposals.get(p.id))!)]);
  });

  it("stays out of backups and proposals, and is deleted with the proposal", async () => {
    const p = await quote(A);
    await updateSheet(p, (s) => {
      fill(p)(s.costs);
      s.costs.other = [{ id: "x", label: "PRIVATE_COST_SENTINEL", cents: 123457, per: "once" }];
    });
    await updateProfitSettings((s) => void (s.usual = { wage: 4242, other: [{ id: "x", label: "PRIVATE_COST_SENTINEL", cents: 1, per: "once" }] }));
    const out = JSON.stringify(await exportBackup());
    expect(out).not.toContain("PRIVATE_COST_SENTINEL");
    expect(out).not.toContain("profit:");
    expect(JSON.stringify(await db().proposals.toArray()) + JSON.stringify(await db().versions.toArray())).not.toContain("PRIVATE_COST_SENTINEL");
    // Replacing everything from a backup must not leave costs behind for proposals that are gone.
    await importBackup(JSON.parse(out), "replace");
    expect(await loadSheet(p.id)).toBeNull();
    await updateSheet(p, (s) => fill(p)(s.costs));
    await deleteProposal(p.id);
    expect(await loadSheet(p.id)).toBeNull();
  });

  it("usual costs fill in the next worksheet, marked as such, and only the new one", async () => {
    const p = await quote(A);
    await updateSheet(p, (s) => fill(p)(s.costs));
    await updateProfitSettings((x) => void (x.usual = usualFrom(p, { wage: 5000, supplies: { [p.programs[0].id]: { cents: 5000, per: "visit" } }, sales: { kind: "rate", pct: 10, on: "service" }, production: { kind: "none" }, other: [], target: 50 })));
    const next = await quote(C);
    const costs = startCosts(next, (await profitSettings()).usual);
    // How long a service takes belongs to this job, so it is never filled in from another one.
    expect(profitOf(next, costs).missing.map((m) => m.field)).toEqual(["time", "time", "time"]);
    for (const x of next.programs) x.labor!.minutes = 60;
    expect(profitOf(next, costs).missing).toEqual([]);
    expect(costs.usual).toEqual(expect.arrayContaining(["wage", "sales", "production", "other", "target", ...next.programs.map((x) => `supplies:${x.id}`)]));
    expect(costs.visit).toBeUndefined();
    expect(profitOf(next, costs).costs.filter((l) => l.group === "supplies").every((l) => l.by === "usual")).toBe(true);
  });
});

describe("a recorded review", () => {
  it("belongs to one version of the quote and one set of costs", async () => {
    const p = await quote(A);
    await updateSheet(p, (s) => fill(p)(s.costs));
    const s = await updateSheet(p, (x) => recordReview(x, p, profitOf(p, x.costs), { role: "branch", name: "Pat Sample", decision: "ok", note: "" }));
    expect(s.reviews[0]).toMatchObject({ verified: false, version: p.quote!.version, figures: { profit: 600000 } });
    expect(reviewState(s, p).state).toBe("current");
    // Another target margin is not another cost.
    expect(reviewState(await updateSheet(p, (x) => void (x.costs.target = 40)), p).state).toBe("current");
    // A new price supersedes it, and going back to the reviewed quote makes it current again.
    const cheaper = withPrice(p, chargesOf(p)[0].id, 45000);
    expect(reviewState(s, cheaper)).toMatchObject({ state: "outdated", why: "The quote changed after this review." });
    expect(reviewState(s, p).state).toBe("current");
    expect(reviewState(await updateSheet(p, (x) => void (x.costs.wage = 5100)), p)).toMatchObject({ state: "outdated", why: "The costs changed after this review." });
  });

  it("keeps one row of figures for each version of the quote", async () => {
    const p = await quote(A);
    await updateSheet(p, (s) => fill(p)(s.costs));
    const { proposal: next } = await editQuote(p.id, confirmPrice(p.programs[0].id, "recurring", 45000), { say: "Changed the price." });
    const s = await updateSheet(next, () => undefined);
    expect(s.log.map((v) => [v.version, v.revenue, v.profit])).toEqual([
      [p.quote!.version, 1200000, 600000],
      [next.quote!.version, 1080000, 492000],
    ]);
  });
});

describe("the printed worksheet", () => {
  const print = async (p: Proposal, costs: Costs) => {
    const bytes = new Uint8Array(await renderToBuffer(<WorksheetDocument m={worksheetModel(p, costs, [], DEFAULT_RULE, await loadSheet(p.id), new Date("2026-12-29T12:00:00"))} />));
    const doc = await pdfjs.getDocument({ data: bytes }).promise;
    let text = "";
    for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
    return { pages: doc.numPages, text: text.replace(/\s+/g, " ") };
  };
  it("shows figures, sources, assumptions, versions and the review, marked internal on each page", async () => {
    const p = await quote(A);
    await updateSheet(p, (s) => fill(p)(s.costs));
    const s = await updateSheet(p, (x) => recordReview(x, p, profitOf(p, x.costs), { role: "region_sales", name: "Pat Sample", decision: "changes", note: "Confirm the labor cost." }));
    const { pages, text } = await print(p, s.costs);
    expect(text.match(/INTERNAL\. DO NOT SEND TO THE CUSTOMER\./g)).toHaveLength(pages);
    for (const x of ["Harbor Point Logistics", "$12,000", "$6,000", "50%", "24 visits × $500", "72 hours × $50", "Review suggested", "Working rule, not confirmed by Finance", "Pat Sample, Region Sales Manager", "Confirm the labor cost.", "not a verified approval", "24 visits over 12 months", "120 exterior bait stations, already on site", "10% of $12,000 service revenue"]) expect(text, x).toContain(x);
  }, 60_000);
  it("says what is missing instead of showing a profit", async () => {
    const p = await quote(B);
    const { text } = await print(p, {});
    expect(text).toContain("Profit and margin are held back");
    expect(text).toContain("What does one hour of labor cost you?");
  }, 60_000);
});
