"use client";

import type { ID } from "../types";
import { fault, type Fault } from "../ai/meta";
import { db } from "../db";
import { nowISO, uid } from "../ids";
import { pendingKey } from "../private";
import { proposalWithTurn, type PreparedAttachment, type Resume } from "./run";

/**
 * A request that has been sent but is not in the proposal yet. It is kept on the device until it
 * succeeds or is dismissed, so a failure, a reload or iPhone closing the app never loses the
 * words or the files. Never part of a backup.
 */
export interface PendingTurn {
  turnId: ID;
  proposalId: ID | null;
  request: string;
  attachments: PreparedAttachment[];
  /** Work that is already done and paid for; a retry continues from here. */
  resume: Resume | null;
  /** Null while it is running. */
  fault: Fault | null;
  /** The offline engine was chosen for this request. */
  local: boolean;
  at: string;
  secs: number;
}

export const newPending = (proposalId: ID | null, request: string, attachments: PreparedAttachment[], local: boolean): PendingTurn => ({ turnId: uid("turn"), proposalId, request, attachments, resume: null, fault: null, local, at: nowISO(), secs: 0 });

export const keepPending = (t: PendingTurn) => db().meta.put({ key: pendingKey(t.proposalId), value: t }).catch(() => undefined);
export const dropPending = (proposalId: ID | null) => db().meta.delete(pendingKey(proposalId)).catch(() => undefined);

/** A request left over from before a reload. `done` names the proposal it turned out to have finished in. */
export async function findPending(proposalId: ID | null): Promise<{ turn: PendingTurn; done: ID | null } | null> {
  const turn = (await db().meta.get(pendingKey(proposalId)))?.value as PendingTurn | undefined;
  if (!turn) return null;
  const done = await proposalWithTurn(turn.turnId);
  if (done) {
    await dropPending(proposalId);
    return { turn, done: done.id };
  }
  return { turn: { ...turn, fault: turn.fault ?? { ...fault("cancelled"), message: "The app closed before this request finished.", action: "Nothing was changed. Retry to run it again." } }, done: null };
}
