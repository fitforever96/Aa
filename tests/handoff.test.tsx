import "fake-indexeddb/auto";
import React from "react";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { approvalState, changeStatus, duplicateProposal } from "@/lib/actions";
import { composeTurn } from "@/lib/composer/run";
import { editableStory } from "@/lib/composer/edit";
import { db, ensureSeeded, restoreVersion, saveProposal, setDB, StudioDB } from "@/lib/db";
import { applyPath } from "@/lib/negotiation/apply";
import { emailKey, kickoffEmail } from "@/lib/ops/email";
import { kickoffOf, openQuestions, type KickoffList } from "@/lib/ops/kickoff";
import { kickoffModel } from "@/lib/ops/print";
import { baseOf, cancelSale, confirmSale, emptyHandoff, handoffState, releasedChanges, releaseHandoff, workChanges } from "@/lib/ops/store";
import { KickoffDocument } from "@/lib/pdf/KickoffDocument";
import { registerPdfFonts } from "@/lib/pdf/ProposalDocument";
import { chargesOf } from "@/lib/quote/charges";
import { commercialKey, documentKey } from "@/lib/quote/key";
import { routesOf } from "@/lib/quote/understood";
import { buildStoryModel } from "@/lib/story/resolve";
import type { Proposal } from "@/lib/types";
import { A, B, C } from "./claude";
import { onDesktop } from "@/lib/desktop/scope";

beforeAll(() => registerPdfFonts(path.resolve("public")));
beforeEach(async () => {
  const d = new StudioDB(`ops-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
const quote = async (request: string): Promise<Proposal> => (await composeTurn({ request, proposalId: null, useAI: false, length: "two_page", attachments: [] })).proposal;
const stored = async (id: string) => (await db().proposals.get(id))!;
const list = (p: Proposal, key: KickoffList["key"]) => {
  const s = kickoffOf(p).sites[0];
  return [...s.services.flatMap((x) => x.lists), ...s.lists].filter((l) => l.key === key).flatMap((l) => l.items);
};
const asked = (p: Proposal) => openQuestions(kickoffOf(p)).map((q) => q.text).join("\n");
const mail = (p: Proposal) => kickoffEmail(p, kickoffOf(p), handoffState(p));
const expand = async (p: Proposal, cents?: number) => {
  const moves = [{ id: "m1", programId: p.programs[0].id, words: "", kind: "coverage" as const, device: routesOf(p.programs[0])[0].key, perVisit: null }];
  const price = cents ? [{ id: "m2", programId: p.programs[0].id, words: "", kind: "price" as const, chargeId: chargesOf(p)[0].id, cents }] : [];
  return (await applyPath(p, [...moves, ...price], (await stored(p.id)).updatedAt)).proposal;
};
const PRIVATE = /\$|\bmargins?\b|commission|\bprofit|discount|negotiat|concession|target price/i;

describe("the kickoff sheet", () => {
  it("keeps the rotation: two groups of 60 and nothing to buy", async () => {
    const p = await quote(A);
    expect(list(p, "rotation")).toEqual(["First visit each month: 60 stations.", "Second visit each month: 60 stations, a different group.", "All 120 stations are covered once per month."]);
    expect(list(p, "existing")).toEqual(["120 exterior bait stations"]);
    expect(list(p, "purchase")).toEqual(["None."]);
    expect(list(p, "install")).toEqual(["None."]);
    expect(list(p, "recurring")[0]).toBe("Twice monthly for 12 months.");
    // On the desktop the same work is one task per line: what is done, what is found once, and what was promised.
    const lists = onDesktop() ? (["first", "start", "reporting"] as const) : (["first"] as const);
    expect(lists.flatMap((k) => list(p, k)).join(" ")).toMatch(/loading docks.*120 existing exterior bait stations.*Document activity and access issues/is);
    expect(asked(p)).toMatch(/Which stations are in each group\?/);
  });

  it("covers all 120 at each visit once the expanded scope is agreed", async () => {
    const p = await expand(await quote(A), 75000);
    expect(list(p, "rotation")).toEqual(["No groups. All 120 exterior bait stations at every visit."]);
    expect(list(p, "purchase")).toEqual(["None."]);
    expect(asked(p)).not.toMatch(/group/);
    expect(JSON.stringify(kickoffOf(p))).not.toMatch(/\b60\b/);
  });

  it("an installation needs 120 new stations and has no recurring route", async () => {
    const p = await quote(B);
    expect(list(p, "purchase")).toEqual(["120 exterior bait stations"]);
    expect(list(p, "existing")).toEqual(["Nothing. Every device is new."]);
    expect(list(p, "install")).toEqual(["Install 120 exterior bait stations at the agreed exterior locations."]);
    expect(list(p, "recurring")).toEqual(["None. This is a one-time job with no recurring route."]);
    expect(list(p, "rotation")).toEqual([]);
    expect(list(p, "first").at(-1)).toBe(onDesktop() ? "Installation, on the job: Install the 120 exterior bait stations and record where each one stands." : "Close the job. No return visit is included.");
    expect(JSON.stringify(kickoffOf(p))).not.toMatch(/each month|every visit|first visit/i);
  });

  it("asks for what the quote leaves out instead of filling it in", async () => {
    const p = await quote(C);
    const q = asked(p);
    expect(q).toMatch(/Which equipment did the customer buy\?/);
    expect(q).toMatch(/How many devices are part of Rodent Service\?/);
    expect(q).toMatch(/How many devices are part of Fly Light Service\?/);
    expect(q).toMatch(/Who is the site contact/);
    expect(q).toMatch(/No date was promised/);
    // Counts are not made up, and nothing says there is no equipment.
    expect(list(p, "purchase")).toEqual([]);
    expect(kickoffOf(p).sites[0].services).toHaveLength(3);
    expect(mail(p).body).not.toMatch(/station (no|number|#)|\b\d{1,2}:\d{2}\b|\b(mon|tues|wednes|thurs|fri)day\b/i);
  });

  it("puts an answer where it belongs and drops the question", async () => {
    const p = await quote(A);
    p.handoff = { ...emptyHandoff(), answers: { contact: "Riley Chen, facilities, (313) 555-0100", access: "Gate 4, weekdays before 3 PM", branch: "Sam Ortiz" }, extra: [{ id: "x1", text: "Is the yard lit at night?" }] };
    const k = kickoffOf(p);
    expect(k.people.map((x) => x.who).join(" | ")).toMatch(/Riley Chen.*Sam Ortiz/);
    expect(list(p, "access")).toEqual(["Gate 4, weekdays before 3 PM."]);
    expect(asked(p)).not.toMatch(/site contact|technician get in|at the branch/);
    expect(asked(p)).toMatch(/Is the yard lit at night\?/);
  });

  it("gives every listed property its own site", async () => {
    const p = await quote(A);
    p.portfolioSchedules = [{ id: "s", code: "A1", title: "Market properties", subtitle: "", frequency: { kind: "weekly" } as never, rateLabel: "Rate / visit", rows: [{ id: "r1", name: "Elm Court", address: "12 Elm Rd", metro: "Troy, MI", units: 40, rotationPerMonth: null, aptsPerVisit: 10, rateCents: 9900, notes: "" }, { id: "r2", name: "Oak Court", address: "9 Oak Rd", metro: "Novi, MI", units: 24, rotationPerMonth: null, aptsPerVisit: null, rateCents: 8800, notes: "" }] } as never];
    const k = kickoffOf(p);
    expect(k.sites.map((s) => s.name)).toEqual(["Harbor Point Logistics, all properties", "Elm Court", "Oak Court"]);
    expect(k.sites[1].lists[0].items).toContain("Up to 10 apartments at each visit.");
    // The ids are random and may hold any digits.
    expect(JSON.stringify(k).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "")).not.toMatch(/9900|99\.00|8800/);
  });

  it("has no price, margin, commission or negotiation detail on the sheet or in the email", async () => {
    for (const r of [A, B, C]) {
      let p = await quote(r);
      p.internalNotes = "PRIVATE_NOTE floor $441";
      p = await saveProposal(p);
      if (r === A) p = await expand(p, 75000);
      expect(JSON.stringify(kickoffOf(p))).not.toMatch(PRIVATE);
      expect(Object.values(mail(p)).join("\n")).not.toMatch(PRIVATE);
      expect(JSON.stringify([kickoffOf(p), mail(p)])).not.toContain("PRIVATE_NOTE");
    }
  });
});

describe("sale, release and amendment", () => {
  it("binds the handoff to the version that was sold", async () => {
    const q = await quote(A);
    expect(handoffState(q)).toBe("preview");
    expect(mail(q).subject).toMatch(/^Preview, not sold/);
    const p = await confirmSale(q.id);
    expect(p.status).toBe("active");
    expect(p.sold).toMatchObject({ version: 1, key: commercialKey(q) });
    expect(commercialKey((await db().versions.get(p.sold!.versionId))!.snapshot)).toBe(p.sold!.key);
    expect(handoffState(p)).toBe("sold");
    const r = await releaseHandoff(p.id);
    expect(handoffState(r)).toBe("released");
    expect(r.handoff!.history).toEqual([{ version: 1, at: r.handoff!.released!.at, changes: [], since: 1 }]);
    expect(releasedChanges(r)).toBeNull();
    // Recording the same sale again changes nothing.
    expect((await confirmSale(p.id)).sold).toEqual(p.sold);
  });

  it("compares an amendment with what the branch has, before and after a new release", async () => {
    let p = await confirmSale((await quote(A)).id);
    const sold = p.sold;
    p = await releaseHandoff(p.id);
    p = await expand(p, 75000);
    expect(handoffState(p)).toBe("amended");
    expect(p.sold).toEqual(sold);
    const base = (await baseOf(p))!;
    expect(base).toMatchObject({ version: 1, released: true });
    const { work, price } = workChanges(base.proposal, p);
    expect(work).toHaveLength(1);
    expect(work[0]).toMatch(/All 120 stations at every visit \(was 60 stations at each visit/);
    expect(work.join()).not.toMatch(PRIVATE);
    expect(price).toBe(true);
    p = await releaseHandoff(p.id);
    expect(handoffState(p)).toBe("released");
    expect(p.handoff!.released!.version).toBe(2);
    // The released sheet and email still say what is different from the sheet the branch had.
    const changed = releasedChanges(p)!;
    expect(changed.version).toBe(1);
    expect(changed.changes.join(" ")).toMatch(/120/);
    expect(kickoffModel(p, "released", changed)).toMatchObject({ since: 1, changes: changed.changes });
    expect(p.handoff!.history.at(-1)).toMatchObject({ version: 2, changes: work });
    expect(mail(p).body).toMatch(/version 2 of the agreement, an amendment to version 1/);
  });

  it("says when only the commercial terms changed, without the figure", async () => {
    let p = await releaseHandoff((await confirmSale((await quote(A)).id)).id);
    p = (await applyPath(p, [{ id: "d", programId: null, words: "", kind: "discount", pct: 10 }], (await stored(p.id)).updatedAt)).proposal;
    const c = workChanges((await baseOf(p))!.proposal, p);
    expect(c).toEqual({ work: [], price: true });
    p = await releaseHandoff(p.id);
    expect(p.handoff!.history.at(-1)!.changes).toEqual(["Commercial terms only. The work is the same."]);
  });

  it("keeps the sale and the released sheet when an older version is restored", async () => {
    let p = await releaseHandoff((await confirmSale((await quote(A)).id)).id);
    const { sold, handoff } = p;
    p = await expand(p);
    const back = await restoreVersion(sold!.versionId);
    expect([back.sold, back.handoff, back.status]).toEqual([sold, handoff, "active"]);
    expect(handoffState(back)).toBe("released");
  });

  it("a sale recorded by mistake can be taken back, and a copy starts without one", async () => {
    let p = await releaseHandoff((await confirmSale((await quote(A)).id)).id);
    const copy = await duplicateProposal(p.id);
    expect([copy.sold, copy.handoff, copy.status]).toEqual([null, null, "draft"]);
    p = await cancelSale(p.id);
    expect([p.sold, p.status, handoffState(p)]).toEqual([null, "draft", "preview"]);
  });

  it("a release needs a sale", async () => {
    const p = await quote(A);
    await expect(releaseHandoff(p.id)).rejects.toThrow(/Confirm the sale/);
  });

  it("an email edited for an earlier state is recognized", async () => {
    let p = await quote(A);
    const key = emailKey(p);
    p = await saveProposal({ ...p, handoff: { ...emptyHandoff(), email: { subject: "s", body: "b", key } } });
    expect(emailKey(p)).toBe(key);
    expect(emailKey(await confirmSale(p.id))).not.toBe(key);
    expect(emailKey({ ...p, handoff: { ...p.handoff!, answers: { branch: "Sam" } } })).not.toBe(key);
  });
});

describe("a deal that contradicts itself goes nowhere", () => {
  const broken = async () => {
    const p = await quote(A);
    p.story = editableStory(p);
    p.story.blocks.push({ kind: "paragraph", id: "bad", text: "We will inspect all 120 stations at every visit.", locked: true } as never);
    return saveProposal(p);
  };
  it("can't be approved, marked ready, sent, sold or released", async () => {
    const p = await broken();
    for (const s of ["awaiting_approval", "approved", "sent"] as const) await expect(changeStatus(p.id, s)).rejects.toThrow(/Settle this first/);
    await expect(confirmSale(p.id)).rejects.toThrow(/Settle this first/);
    const after = await stored(p.id);
    expect([after.status, after.sold ?? null, after.approvedSnapshot ?? null]).toEqual(["draft", null, null]);
    expect(await db().versions.where("proposalId").equals(p.id).count()).toBe(0);
    // A draft can still be worked on.
    expect((await changeStatus(p.id, "in_review")).status).toBe("in_review");
  });

  it("an approval covers one version only", async () => {
    const p = await changeStatus((await quote(A)).id, "approved");
    expect(approvalState(p)).toBe("current");
    const next = await expand(p, 75000);
    expect(approvalState(next)).toBe("superseded");
    const again = await changeStatus(next.id, "approved");
    expect(approvalState(again)).toBe("current");
    expect(again.approvedSnapshot!.version).toBe(2);
  });
});

describe("what leaves the app", () => {
  it("nothing from the handoff reaches the customer document or makes its PDF stale", async () => {
    const p = await quote(A);
    const key = documentKey(p);
    p.handoff = { ...emptyHandoff(), answers: { branch: "OPS_SENTINEL" }, extra: [{ id: "x", text: "OPS_SENTINEL?" }], email: { subject: "OPS_SENTINEL", body: "OPS_SENTINEL", key: "k" } };
    expect(documentKey(p)).toBe(key);
    expect(JSON.stringify(buildStoryModel(p))).not.toContain("OPS_SENTINEL");
  });

  it("prints an internal sheet that says where the deal stands on every page", async () => {
    const pdf = async (p: Proposal) => {
      const base = await baseOf(p);
      const state = handoffState(p);
      const bytes = new Uint8Array(await renderToBuffer(<KickoffDocument m={kickoffModel(p, state, state === "amended" && base ? { version: base.version, changes: workChanges(base.proposal, p).work } : null)} /> as never));
      const doc = await pdfjs.getDocument({ data: bytes }).promise;
      const pages: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) pages.push((await (await doc.getPage(i)).getTextContent()).items.map((t) => ("str" in t ? t.str : "")).join(" ").replace(/\s+/g, " "));
      const meta = JSON.stringify((await doc.getMetadata()).info);
      return { pages, all: pages.join("\n"), meta };
    };
    let p = await quote(A);
    const preview = await pdf(p);
    for (const t of preview.pages) expect(t).toMatch(/INTERNAL\. FOR THE BRANCH ONLY\. PREVIEW, NOT SOLD/);
    expect(preview.all).toMatch(/Do not schedule, order or install anything/);
    p = await releaseHandoff((await confirmSale(p.id)).id);
    expect((await pdf(p)).pages[0]).toMatch(/SOLD, RELEASED/);
    p = await expand(p, 75000);
    const amended = await pdf(p);
    expect(amended.all).toMatch(/AMENDMENT, NOT RELEASED/);
    expect(amended.all).toMatch(/WHAT CHANGED SINCE VERSION 1/);
    for (const x of [preview, amended]) expect(x.all + x.meta).not.toMatch(PRIVATE);
  });
});
