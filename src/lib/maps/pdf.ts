import type { Proposal } from "../types";
import type { FileFacts } from "../pdf/client";
import type { PlacementMap } from "./types";

const later = (): never => {
  throw new Error("Not built yet.");
};
/** The proposal with its placement maps behind its own pages. The same file, untouched, when it has none. */
export async function withMaps(_own: Blob & FileFacts, _p: Proposal): Promise<Blob & FileFacts> {
  return later();
}
/** For the technician: every map with groups and notes. Never part of what the customer gets. */
export async function fieldPdf(_p: Proposal): Promise<Blob> {
  return later();
}
/** A small picture of the map for lists and cards, as a data URL. */
export async function mapPicture(_m: PlacementMap, _width: number, _height: number): Promise<string> {
  return later();
}
