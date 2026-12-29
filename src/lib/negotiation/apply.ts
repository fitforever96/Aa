"use client";

import { approvalState } from "../actions";
import { editQuote, previewQuote, type EditResult } from "../composer/edit";
import { db } from "../db";
import { fmtNum } from "../engine/money";
import { loadSheet, reviewState, updateSheet, type Sheet } from "../profit/sheet";
import { matchReport, type Finding } from "../quote/match";
import type { Proposal } from "../types";
import { applyMoves, costsWith, describe, type Move } from "./moves";

/** What the history says. Customer terms only: Claude can read this line in later requests. */
export function sayApplied(p: Proposal, moves: Move[]): string {
  const parts = moves.map((m) => {
    const t = describe(p, m);
    return `${t.label}: ${t.from ? `${t.from} to ` : ""}${t.to.replace(/\.$/, "")}`;
  });
  return `${p.sold ? "Applied the amendment" : "Applied the agreed change"}. ${parts.join(". ")}.`;
}

/** What Claude is asked when the deal changed and the wording should follow. No terms in it, so none can be misread. */
export const REFRESH = "Rewrite the wording so it fits the current scope and schedule. Keep every term and price as it is.";

export interface Impact {
  title: string;
  text: string;
  tone: "info" | "warn";
}
export interface Preview {
  before: Proposal;
  after: Proposal;
  /** Sentences that no longer fit and come out of the document. */
  removed: string[];
  impact: Impact[];
  /** Contradictions that would still be in the document, such as a locked section with the old terms. */
  open: Finding[];
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const count = (n: number, one: string, many: string) => `${fmtNum(n)} ${n === 1 ? one : many}`;

/** Everything the change would touch, without saving it. */
export async function previewPath(p: Proposal, moves: Move[]): Promise<Preview> {
  const { before, after, removed } = await previewQuote(p.id, (x, catalog) => applyMoves(x, moves, catalog));
  const was = new Set(matchReport(before).findings.map((f) => f.title + (f.sentence ?? f.found)));
  const open = matchReport(after).findings.filter((f) => f.severity === "fail" && f.sentence && !was.has(f.title + f.sentence));
  return { before, after, removed, impact: impactOf(before, removed, await loadSheet(p.id)), open };
}

export function impactOf(p: Proposal, removed: string[], sheet: Sheet | null): Impact[] {
  const v = p.quote?.version ?? 1;
  const out: Impact[] = [];
  if (p.sold) out.push({ tone: "warn", title: "Amendment to a sold deal", text: `Version ${p.sold.version} was sold on ${day(p.sold.at)} and stays on record. This becomes version ${v + 1}, an amendment to it.` });
  out.push({ tone: "info", title: "Customer proposal", text: `Version ${v} becomes version ${v + 1}. Scope, price and terms are rewritten from the new deal, and a new PDF is made and checked.${removed.length ? ` ${count(removed.length, "sentence", "sentences")} that no longer ${removed.length === 1 ? "fits comes" : "fit come"} out.` : ""}` });
  if (approvalState(p) === "current") out.push({ tone: "warn", title: "Approval", text: `The approval of ${day(p.approvedSnapshot!.approvedAt)} covers version ${p.approvedSnapshot!.version ?? v} only. It is marked superseded, and the new version needs its own.` });
  if (p.status === "sent" && !p.sold) out.push({ tone: "warn", title: "Already sent", text: `The customer has version ${v}. Send them the new one after you apply this.` });
  const review = reviewState(sheet, p);
  if (review.state === "current" || review.state === "changes") out.push({ tone: "warn", title: "Manager review", text: `The review by ${review.last!.name || "your manager"} was for version ${review.last!.version}. It becomes outdated.` });
  if (p.handoff?.released) out.push({ tone: "warn", title: "Operations handoff", text: `The handoff released for version ${p.handoff.released.version} no longer matches. Compare the changes in Review before you release a new one.` });
  return out;
}

/** Apply the chosen option as a new version. Fails with NewerQuote when the proposal changed since `stamp`. */
export async function applyPath(p: Proposal, moves: Move[], stamp: string): Promise<EditResult> {
  const r = await editQuote(p.id, (x, catalog) => applyMoves(x, moves, catalog), { say: sayApplied(p, moves), stamp });
  const work = costsWith({}, moves).work;
  // The worksheet follows: time for agreed extra work, and the figures of the new version.
  if (work || (await loadSheet(p.id))) await updateSheet(r.proposal, (s) => void (s.costs = costsWith(s.costs, moves)), await db().equipment.toArray());
  return r;
}
