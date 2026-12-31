"use client";

import { activeAssumptionVersion, db, getSettings, saveProposal, snapshotVersion, updateSettings } from "./db";
import { newProposal } from "./factories";
import { STARTER_TEMPLATES, applyIntake, applyTemplate } from "./templates";
import { privateKeys } from "./private";
import { refuseConflicts } from "./qc";
import { commercialKey } from "./quote/key";
import { ownMaps } from "./maps/store";
import type { IntakeExtraction } from "./commands/parse";
import type { Proposal, ProposalStatus, Settings } from "./types";
import { customerPriceMap } from "./engine/pricing";
import { nowISO, uid } from "./ids";

export async function createProposal(opts: { template?: string; intake?: IntakeExtraction; title?: string } = {}): Promise<Proposal> {
  const settings = await getSettings();
  const version = await activeAssumptionVersion();
  const catalog = await db().equipment.toArray();
  const p = newProposal(settings, version);
  const t = STARTER_TEMPLATES.find((x) => x.key === (opts.template ?? "blank")) ?? STARTER_TEMPLATES[0];
  applyTemplate(p, t, catalog);
  if (opts.intake) applyIntake(p, opts.intake, catalog);
  if (opts.title) p.title = opts.title;
  await saveProposal(p);
  if (opts.template && opts.template !== "blank") {
    const key = opts.template;
    await updateSettings((s) => void (s.recentTemplates = [key, ...s.recentTemplates.filter((k) => k !== key)].slice(0, 4)));
  }
  return p;
}

export async function duplicateProposal(id: string): Promise<Proposal> {
  const src = await db().proposals.get(id);
  if (!src) throw new Error("Proposal not found");
  const copy: Proposal = { ...ownMaps(structuredClone(src)), id: uid("pro"), title: `${src.title} (copy)`, status: "draft", approvedSnapshot: null, quote: undefined, sold: null, handoff: null, agreement: null, createdAt: nowISO(), updatedAt: nowISO() };
  return saveProposal(copy);
}

export async function deleteProposal(id: string) {
  await db().transaction("rw", [db().proposals, db().versions, db().assets, db().meta], async () => {
    await db().meta.bulkDelete(privateKeys(id));
    await db().proposals.delete(id);
    await db().versions.where("proposalId").equals(id).delete();
    await db().assets.where("proposalId").equals(id).delete();
  });
}

/**
 * An approval belongs to one version of the deal. When scope, schedule, price or terms change
 * afterwards it is superseded: kept on record, but no longer an approval of what is on screen.
 */
export type ApprovalState = "none" | "current" | "superseded";
export function approvalState(p: Proposal): ApprovalState {
  if (!p.approvedSnapshot) return "none";
  return p.approvedSnapshot.key && p.approvedSnapshot.key !== commercialKey(p) ? "superseded" : "current";
}

/** Status transitions. Approval records the version and prices that were approved, and QC checks against them. */
export function withStatus(p: Proposal, status: ProposalStatus): Proposal {
  const next = { ...p, status };
  if (status === "approved" && approvalState(p) !== "current") next.approvedSnapshot = { approvedAt: nowISO(), version: p.quote?.version ?? 1, key: commercialKey(p), prices: customerPriceMap(p) };
  if (status === "draft" || status === "in_review") next.approvedSnapshot = null;
  return next;
}

/** Someone relies on these, so a deal that contradicts itself never gets there. */
const RELIED_ON: ProposalStatus[] = ["awaiting_approval", "approved", "sent"];
export async function changeStatus(id: string, status: ProposalStatus): Promise<Proposal> {
  const p = await db().proposals.get(id);
  if (!p) throw new Error("Proposal not found");
  if (RELIED_ON.includes(status)) refuseConflicts(p);
  const next = await saveProposal(withStatus(p, status));
  await snapshotVersion(next, `Status: ${STATUS_LABEL[status]}`);
  return next;
}

export const STATUS_LABEL: Record<ProposalStatus, string> = {
  draft: "Draft",
  in_review: "In review",
  awaiting_approval: "Awaiting approval",
  approved: "Approved",
  sent: "Sent",
  active: "Active account",
  archived: "Archived",
};
export const STATUS_TONE: Record<ProposalStatus, "neutral" | "red" | "ok" | "warn" | "info"> = {
  draft: "neutral",
  in_review: "info",
  awaiting_approval: "warn",
  approved: "ok",
  sent: "ok",
  active: "red",
  archived: "neutral",
};

/**
 * The rep's own details. Proposals started before they were known carry no name yet, and get them now;
 * a proposal that names somebody stays as it is.
 */
export async function saveProfile(mine: Partial<Pick<Settings["profile"], "name" | "title" | "phone" | "email">> = {}): Promise<void> {
  await updateSettings((s) => void Object.assign(s.profile, mine));
  const { name, title, phone, email } = (await getSettings()).profile;
  if (!name.trim()) return;
  for (const p of await db().proposals.toArray())
    if (!p.document.preparedBy.some((x) => x.name.trim())) await saveProposal({ ...p, document: { ...p.document, preparedBy: [{ name, title, phone, email }] } });
}
