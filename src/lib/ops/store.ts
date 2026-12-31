"use client";

import { approvalState } from "../actions";
import { compareQuotes } from "../composer/changes";
import { db, saveProposal, snapshotVersion } from "../db";
import { nowISO } from "../ids";
import { commercialKey } from "../quote/key";
import { refuseConflicts } from "../qc";
import { mapsOf } from "../maps/read";
import type { PlacementMap } from "../maps/types";
import type { HandoffRecord, ID, Proposal } from "../types";

/**
 * Not sold yet; sold and ready to release; released; or changed since the last release.
 * Nothing here sends, dispatches or creates a work order.
 */
export type HandoffState = "preview" | "sold" | "released" | "amended";

export function handoffState(p: Proposal): HandoffState {
  if (!p.sold) return "preview";
  const key = commercialKey(p);
  if (p.handoff?.released?.key === key) return "released";
  return !p.handoff?.released && p.sold.key === key ? "sold" : "amended";
}

export const emptyHandoff = (): HandoffRecord => ({ released: null, answers: {}, extra: [], email: null, history: [] });

/** The deal the branch already has: the last release, or what was sold. */
export async function baseOf(p: Proposal): Promise<{ version: number; released: boolean; proposal: Proposal } | null> {
  const at = p.handoff?.released ?? p.sold;
  const v = at && (await db().versions.get(at.versionId));
  return v ? { version: at.version, released: !!p.handoff?.released, proposal: v.snapshot } : null;
}

/** The maps for the branch: the ones of what was sold, whatever happened to the proposal afterwards. Before a sale, the ones it has now. */
export async function mapsForBranch(p: Proposal): Promise<PlacementMap[]> {
  const sold = p.sold && (await db().versions.get(p.sold.versionId));
  return mapsOf(sold ? sold.snapshot : p);
}

/** What changed for the branch: the work, never the money. */
export function workChanges(before: Proposal, after: Proposal): { work: string[]; price: boolean } {
  const all = compareQuotes(before, after);
  return {
    work: all.filter((c) => ["site", "scope", "schedule"].includes(c.group) || c.label === "Not included").map((c) => (!c.before ? `${c.label}: ${c.after} (new)` : !c.after ? `${c.label}: no longer included (was ${c.before.replace(/\.$/, "")})` : `${c.label}: ${c.after.replace(/\.$/, "")} (was ${c.before.replace(/\.$/, "")})`)),
    price: all.some((c) => c.group === "price" || c.label === "Fees"),
  };
}

/** What the current release changed for the branch. Null for a first release. */
export function releasedChanges(p: Proposal): { version: number; changes: string[] } | null {
  const now = p.handoff?.released && p.handoff.history.at(-1);
  return now?.changes.length ? { version: now.since ?? p.sold?.version ?? now.version, changes: now.changes } : null;
}

const load = async (id: ID) => {
  const p = await db().proposals.get(id);
  if (!p) throw new Error("The proposal is no longer on this device.");
  return p;
};
const version = (p: Proposal) => p.quote?.version ?? 1;

/** The customer accepted this version. A copy is kept, and later changes are amendments to it. */
export async function confirmSale(id: ID): Promise<Proposal> {
  const p = await load(id);
  if (p.sold) return p;
  refuseConflicts(p);
  const v = await snapshotVersion(p, `Sold: version ${version(p)}`);
  return saveProposal({ ...p, status: "active", sold: { version: version(p), key: commercialKey(p), at: nowISO(), versionId: v.id } });
}

/** A sale recorded by mistake. The saved copy stays in the history. */
export async function cancelSale(id: ID): Promise<Proposal> {
  const p = await load(id);
  if (!p.sold) return p;
  await snapshotVersion(p, `Sale record of version ${p.sold.version} removed`);
  return saveProposal({ ...p, status: approvalState(p) === "current" ? "approved" : "draft", sold: null, handoff: p.handoff ? { ...p.handoff, released: null } : null });
}

/** Mark the brief as final for the current version, with the changes since the last one. */
export async function releaseHandoff(id: ID): Promise<Proposal> {
  const p = await load(id);
  if (!p.sold) throw new Error("Confirm the sale before you release the handoff.");
  refuseConflicts(p);
  const h = p.handoff ?? emptyHandoff();
  const base = await baseOf(p);
  const v = await snapshotVersion(p, `Handoff released: version ${version(p)}`);
  const at = nowISO();
  const { work, price } = base ? workChanges(base.proposal, p) : { work: [], price: false };
  const changes = [...work, ...(price && !work.length ? ["Commercial terms only. The work is the same."] : [])];
  return saveProposal({ ...p, handoff: { ...h, released: { version: version(p), key: commercialKey(p), at, versionId: v.id }, history: [...h.history, { version: version(p), at, changes, since: base?.version }] } });
}
