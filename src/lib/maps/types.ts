import type { ID, ISODate } from "../types";

/**
 * A placement map as the editor saves it (maps/src/data.js, version 1), kept inside its proposal.
 * Distances are feet from the upper left corner of the plan. x and y are always a centre.
 * It is a drawing: nothing in it ever changes a price, a count, a schedule or a promise of the quote.
 */
export interface MapObject {
  id: ID;
  kind: string;
  label: string;
  x: number;
  y: number;
  w: number;
  d: number;
  angle: number;
}

export interface MapPin {
  id: ID;
  type: string;
  /** Where it stands, in words the customer reads. */
  where: string;
  /** For the technician. Never in a customer document and never sent to an AI. */
  note: string;
  group: "" | "A" | "B";
  x: number;
  y: number;
}

export interface PlacementMap {
  version: 1;
  id: ID;
  title: string;
  area: string;
  width: number;
  depth: number;
  angle: number;
  pitch: number;
  demo: boolean;
  /** The rep confirmed sizes and positions. Until then the pages say it is a conceptual layout. */
  verified: boolean;
  scope: string;
  source: string;
  assumptions: string[];
  objects: MapObject[];
  pins: MapPin[];
  /** Kept by the app, not by the editor: when it was last saved, and whether the rep leaves it out of the customer PDF. */
  savedAt?: ISODate;
  leftOut?: boolean;
}

/** What the editor asks for when the rep describes a site, adds devices or changes the plan by words. Private notes are never in it. */
export interface MapRequest {
  mode: "draft" | "place" | "revise";
  text: string;
  /** JPEG data URLs, at most four, for a draft or for devices. */
  images: string[];
  map?: { width: number; depth: number; objects: Omit<MapObject, "id">[]; pins: Pick<MapPin, "type" | "x" | "y" | "group">[] };
}

type DrawnPin = Pick<MapPin, "type" | "x" | "y" | "where" | "group">;
export type MapAnswer =
  | { map: Pick<PlacementMap, "title" | "area" | "width" | "depth" | "assumptions"> & { objects: Omit<MapObject, "id">[]; pins: DrawnPin[] } }
  | { map: Pick<PlacementMap, "width" | "depth" | "assumptions"> & { objects: Omit<MapObject, "id">[]; pins: (DrawnPin & { originalIndex: number })[] } }
  | { pins: DrawnPin[] };
