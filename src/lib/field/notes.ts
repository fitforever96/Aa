import { activeAssumptionVersion, db, getSettings, saveProposal, type StudioDB } from "../db";
import { newProposal } from "../factories";
import { mayHold, revisionOf } from "../maps/store";
import { STARTER_TEMPLATES, applyTemplate } from "../templates";
import type { ID, Proposal, ProposalStatus } from "../types";
import { FieldProblem, type FieldNote } from "./host";
import { addressOf, appended, compareAddress, holds, noteBlock } from "./noteText";

/**
 * The rep's own observations on their way into a proposal. They go to its internal notes, which no customer page and
 * no AI request reads. Nothing else in the proposal changes, and nothing at all in one that somebody already relies on.
 */

/** The notes weren't saved: the proposal changed or was closed in the meantime. The text stays in the dialog. */
export class NotesConflict extends FieldProblem {}

/** An open proposal as the dialog lists it. */
export interface NoteTarget {
  id: ID;
  name: string;
  /** Where it is, or its title while it has no address. */
  place: string;
  updated: string;
  /** Changes with every save, so notes never go into a proposal the rep hasn't seen like this. */
  revision: string;
  address: "same" | "other" | "none";
}

const nameOf = (p: Proposal) => p.customer.name || p.property.name || p.title || "Untitled proposal";
function placeOf(p: Proposal): string {
  const a = p.property.address;
  const other = p.property.name && p.property.name !== nameOf(p) ? p.property.name : "";
  return [other, a.line1, a.city].filter(Boolean).join(", ") || p.title;
}

const WHY: Partial<Record<ProposalStatus, string>> = { awaiting_approval: "is waiting for approval", approved: "is approved", sent: "was sent", active: "is an active account", archived: "is archived" };
/** Why a proposal takes no notes, and what to do instead. Null while it is open. */
const whyClosed = (p: Proposal): string | null =>
  p.sold ? `${nameOf(p)} is sold, and what was sold stays as it is. Start a new proposal for this site, or make a copy to change under Proposals.` : mayHold(p) ? null : `${nameOf(p)} ${WHY[p.status] ?? "is closed"}. Set it back to Draft in its Review step to add notes, or start a new proposal for this site.`;

/** Every open proposal, the ones at this address first and then the last one changed. `closed` says why one at this address isn't offered. */
export async function noteTargets(site: string, d: StudioDB = db()): Promise<{ open: NoteTarget[]; closed: string[] }> {
  const all = (await d.proposals.orderBy("updatedAt").reverse().toArray()).map((p) => ({ p, address: compareAddress(site, p.property.address), why: whyClosed(p) }));
  const open = all.filter((x) => !x.why).map(({ p, address }): NoteTarget => ({ id: p.id, name: nameOf(p), place: placeOf(p), updated: p.updatedAt, revision: revisionOf(p), address }));
  return { open: [...open.filter((x) => x.address === "same"), ...open.filter((x) => x.address !== "same")], closed: all.flatMap((x) => (x.why && x.address === "same" && x.p.status !== "archived" ? [x.why] : [])) };
}

const GONE = "This proposal is no longer on this device. Choose another one for your notes.";
const CHANGED = "This proposal changed in another window, so nothing was added yet. Look at it again below, then add your notes.";
/** Always later than the last save, also when two come in the same moment or the clock was set back. */
const later = (was: string) => new Date(Math.max(Date.now(), (Date.parse(was) || 0) + 1)).toISOString();

/** Adds the notes at the end of the internal notes. It reads and writes in one step, so nothing can come in between. */
export function addNotes(x: { to: Pick<NoteTarget, "id" | "revision">; note: FieldNote; at?: Date }, d: StudioDB = db()): Promise<Proposal> {
  return d.transaction("rw", d.proposals, async () => {
    const p = await d.proposals.get(x.to.id);
    if (!p) throw new NotesConflict(GONE);
    const closed = whyClosed(p);
    if (closed) throw new NotesConflict(closed);
    // A second tap, or the same notes once more: they are there, and once is enough.
    const had = p.internalNotes ?? "";
    if (holds(had, x.note)) return p;
    if (revisionOf(p) !== x.to.revision) throw new NotesConflict(CHANGED);
    const next: Proposal = { ...p, internalNotes: appended(had, noteBlock(x.note, x.at ?? new Date())), updatedAt: later(p.updatedAt) };
    await d.proposals.put(next);
    return next;
  });
}

/** A new draft like any other, with the business name, the address and these notes. Everything else is for the rep to fill in. */
export async function startWithNotes(note: FieldNote, at: Date = new Date(), d: StudioDB = db()): Promise<Proposal> {
  const p = newProposal(await getSettings(d), await activeAssumptionVersion(d));
  applyTemplate(p, STARTER_TEMPLATES.find((t) => t.key === "blank")!, []);
  p.customer.name = p.property.name = note.site.replace(/\s+/g, " ").trim();
  p.property.address = addressOf(note.address);
  p.internalNotes = noteBlock(note, at);
  return saveProposal(p, d);
}
