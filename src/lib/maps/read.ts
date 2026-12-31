import type { Proposal } from "../types";
import { mapsOn } from "./on";
import type { PlacementMap } from "./types";

/** The maps of a proposal. None while the feature is switched off; they stay in storage. */
export const mapsOf = (p: Proposal): PlacementMap[] => (mapsOn() ? (p.placementMaps ?? []) : []);

/** The ones the customer gets. */
export const printedMaps = (p: Proposal): PlacementMap[] => mapsOf(p).filter((m) => !m.leftOut);

/** What the customer may see of a map. Notes, groups, assumptions and where the drawing came from are not in it. */
export const publicMap = (m: PlacementMap) => ({
  title: m.title,
  area: m.area,
  width: m.width,
  depth: m.depth,
  angle: m.angle,
  pitch: m.pitch,
  demo: m.demo,
  verified: m.verified,
  scope: m.scope,
  objects: m.objects.map(({ kind, label, x, y, w, d, angle }) => ({ kind, label, x, y, w, d, angle })),
  pins: m.pins.map(({ type, where, x, y }) => ({ type, where, x, y })),
});
