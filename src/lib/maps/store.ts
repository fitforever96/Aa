import type { ID, Proposal } from "../types";
import type { StudioDB } from "../db";
import type { PlacementMap } from "./types";

/** A proposal a map can go into, as the editor's list shows it. */
export interface MapDraft {
  id: ID;
  title: string;
  updated: string;
  /** Changes with every save, so a map never lands on a proposal that has moved on. */
  revision: string;
  maps: PlacementMap[];
}

/** The proposal changed or was closed since the editor opened. The drawing stays where it is. */
export class MapConflict extends Error {}

const later = (): never => {
  throw new Error("Not built yet.");
};
export const mapsOf = (_p: Proposal): PlacementMap[] => later();
export const revisionOf = (_p: Proposal): string => later();
/** Whether a map may still be added to or changed in this proposal. */
export const mayHold = (_p: Proposal): boolean => later();
export async function mapDrafts(_d?: StudioDB): Promise<MapDraft[]> {
  return later();
}
export async function saveMap(_x: { proposalId: ID; expectedRevision: string; map: PlacementMap }, _d?: StudioDB): Promise<Proposal> {
  return later();
}
export async function removeMap(_x: { proposalId: ID; expectedRevision: string; mapId: ID }, _d?: StudioDB): Promise<Proposal> {
  return later();
}
export async function leaveOut(_x: { proposalId: ID; expectedRevision: string; mapId: ID; out: boolean }, _d?: StudioDB): Promise<Proposal> {
  return later();
}
