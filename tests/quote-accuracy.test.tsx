import "fake-indexeddb/auto";
import React from "react";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { registerPdfFonts } from "@/lib/pdf/ProposalDocument";
import { StoryDocument } from "@/lib/pdf/StoryDocument";
import { buildStoryModel } from "@/lib/story/resolve";
import { fitStory } from "@/lib/story/fit";
import { analyzePdf, type PdfjsLike } from "@/lib/pdf/qa";
import { StudioDB, setDB, ensureSeeded } from "@/lib/db";
import { composeTurn } from "@/lib/composer/run";
import { priceProposal } from "@/lib/engine/pricing";
import { parseFrequency, normalizeNumberWords } from "@/lib/commands/parse";
import { runQC } from "@/lib/qc";
import type { Proposal } from "@/lib/types";

const recurring = "Create a two page rodent management proposal for Harbor Point Logistics, a warehouse in Detroit, MI. This is an illustrative example. Rodent activity reported near the loading docks. Service 120 existing exterior bait stations, no new equipment. Two visits per month for 12 months. Inspect 60 stations on the first visit and the other 60 on the second visit so all 120 are covered once per month. Charge $500 per visit. No initial charge. No equipment charge. No interior service. Document activity and access issues after each visit.";
const install = "Create a one-page proposal for Lakeside Demo Warehouse in Detroit, MI. One-time rodent station installation only. Install 120 exterior bait stations. Quote a flat total of $12,000 for the entire job, including all equipment and installation labor. No recurring service. No monthly charge. No interior devices. No additional fees.";
const correction = "Correction. This is a one time job only. Total price $12,000 including installation. Remove the initial setup charge and all recurring service. Remove the interior traps. Keep the 120 exterior stations. Do not include square footage.";
const db = new StudioDB("quote-test-" + Math.random());
beforeAll(async () => {
  setDB(db);
  await ensureSeeded(db);
  registerPdfFonts(path.resolve("public"));
});

async function turn(request: string, proposalId: string | null = null) {
  const { proposal } = await composeTurn({ request, proposalId, useAI: false, length: "full", attachments: [], onStep: () => {} });
  return (await db.proposals.get(proposal.id))!;
}

/** The two "Matches your instructions" checks that need no PDF. */
const termChecks = (p: Proposal) => Object.fromEntries(runQC(p).filter((c) => c.id.startsWith("terms_") && c.status !== "not_run").map((c) => [c.id, c.status]));

async function render(p: Proposal, limit: number) {
  const m = buildStoryModel(p);
  const fit = await fitStory(m, async (plan, squeeze) => new Uint8Array(await renderToBuffer(<StoryDocument m={m} plan={plan} squeeze={squeeze} />)));
  expect(fit.pages).toBeLessThanOrEqual(limit);
  const qa = await analyzePdf(fit.bytes, pdfjs as unknown as PdfjsLike);
  for (const c of qa.checks.filter(c => ["vis_clip","vis_overlap","vis_font","vis_blank"].includes(c.id))) expect(c.status, c.detail).toBe("pass");
  expect(runQC(p, qa).filter(c => c.id === "terms_pdf" && c.status === "fail")).toEqual([]);
  const doc = await pdfjs.getDocument({ data: fit.bytes.slice() }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
  return text.replace(/\s+/g, " ");
}

describe("Commercial quotes from chat through customer PDF", () => {
  it("keeps coverage, cadence, exclusions and job total distinct", async () => {
    const p = await turn(recurring);
    expect(p.document.options.length).toBe("two_page");
    const pr = p.programs[0];
    expect(pr.equipment).toHaveLength(1);
    expect(pr.equipment[0]).toMatchObject({ quantity: 120, perVisit: 60, servicedFraction: .5, billable: false, status: "existing" });
    expect(pr.zones.some(z => z.interior)).toBe(false);
    expect(p.property.squareFeet).toBeNull();
    const r = priceProposal(p)[0];
    expect(r.estimate.recurring.byComponent.devices).toBe(120);
    expect(r.visitsPerYear).toBe(24);
    expect(r.recurring?.finalCents).toBe(50000);
    expect(r.initial.finalCents).toBe(0);
    expect(r.equipment.totalCents).toBe(0);
    // Stations that are already there take no installation time.
    expect(r.estimate.initial.byComponent.install ?? 0).toBe(0);
    expect(termChecks(p)).toEqual({ terms_job: "pass", terms_text: "pass" });
    const text = await render(p, 2);
    expect(text).toMatch(/inspect 60 stations at the first visit each month and the remaining 60 at the second visit/i);
    expect(text).toMatch(/once per month/i);
    expect(text).toMatch(/twice monthly/i);
    expect(text).toMatch(/access issues/i);
    expect(text.match(/\$[\d,]+/g)).toEqual(["$500"]);
    expect(text).toMatch(/no initial (?:service )?charge/i);
    expect(text).toMatch(/12 months/i);
    // Interior service may only appear as something that is not included.
    for (const line of text.split(/(?<=[.!?])\s+/)) if (/interior/i.test(line)) expect(line).toMatch(/not included|no interior|exclud/i);
    expect(text).not.toMatch(/tin cat|100,000|square feet|margin|technician.hours|per device|worksheet/i);
    pr.equipment[0].quantity = 60;
    expect(termChecks(p).terms_job).toBe("fail");
  }, 90000);
  it("quotes one inclusive project and preserves it after a chat correction and reload", async () => {
    const original = await turn(install);
    const p = await turn(correction, original.id);
    for (const draft of [original, p]) {
      const r = priceProposal(draft)[0];
      expect(draft.document.options.length).toBe("one_page");
      expect(draft.programs[0].billing.method).toBe("one_time");
      expect(draft.programs[0].equipment).toHaveLength(1);
      expect(draft.programs[0].equipment[0].quantity).toBe(120);
      expect(r.recurring).toBeNull();
      expect(r.initial.finalCents).toBe(1200000);
      expect(r.initial.locked).toBe(true);
      expect(r.equipment.totalCents).toBe(0);
      expect(r.estimate.initial.byComponent.install).toBeGreaterThan(0);
      expect(termChecks(draft)).toEqual({ terms_job: "pass", terms_text: "pass" });
    }
    const text = await render(p, 1);
    expect(text.match(/\$[\d,]+/g)).toEqual(["$12,000"]);
    expect(text).toMatch(/install 120/i);
    expect(text).toMatch(/equipment and installation labor/i);
    const said = text.split(/(?<=[.!?])\s+/).filter((x) => !/not included|\bno (?:recurring|monthly|interior|additional)|exclud/i.test(x)).join(" ");
    expect(said).not.toMatch(/tin cat|interior|recurring|monthly|per visit/i);
    expect(text).not.toMatch(/tin cat|100,000|square feet|setup|reported activity|margin/i);
  }, 90000);
  it("repairs an earlier saved monthly draft in place", async () => {
    const old = await turn("Create a proposal for Lakeside Warehouse, 100,000 square feet, 120 exterior stations, 26 Tin Cats, monthly, $12000 per visit.");
    const p = await turn(correction, old.id);
    const r = priceProposal(p)[0];
    expect(r.recurring).toBeNull();
    expect(r.initial.finalCents).toBe(1200000);
    expect(p.property.squareFeet).toBeNull();
    expect(p.programs[0].equipment).toHaveLength(1);
    expect(p.programs[0].pricing.recurringOverride).toBeNull();
    expect(p.programs[0].billing.method).toBe("one_time");
  });
  it("distinguishes exclusions and setup fees from schedules", () => {
    expect(normalizeNumberWords("a two page proposal")).toBe("a 2 page proposal");
    expect(parseFrequency("two visits per month")).toEqual({kind:"twice_monthly"});
    expect(parseFrequency("no monthly charge")).toBeNull();
    expect(parseFrequency("every two weeks")).toEqual({kind:"biweekly"});
    expect(parseFrequency("one-time setup plus monthly service")).toEqual({kind:"monthly"});
  });
});
