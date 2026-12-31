import type { Proposal } from "../types";
import type { FileFacts } from "../pdf/client";
import { mapsOf, printedMaps, publicMap } from "./read";
import type { PlacementMap } from "./types";

/**
 * The pages with the maps, made by the renderer and the page maker that came with the editor (maps/src).
 * They load only when there is a map to draw, and use the PDF library the app already has.
 */
type Render = ((map: unknown, view: "hero" | "plan" | "reverse", width: number, height: number) => HTMLCanvasElement) & { detail: unknown };
interface Editor {
  MapScene: { render: Render };
  MapPDF: { create(x: { lib: unknown; maps: unknown[]; base?: Uint8Array; field: boolean; render: Render; proposalTitle: string; brand?: string; stamp?: string; pictures: Map<string, string> }): Promise<Uint8Array & { mapPages: number }> };
}
const onWindow = () => globalThis as unknown as Editor;
async function editor() {
  const [lib] = await Promise.all([import("pdf-lib"), import("../../../maps/src/scene.js"), import("../../../maps/src/pdf.js")]);
  return { lib, MapScene: onWindow().MapScene, MapPDF: onWindow().MapPDF };
}

/** The document is made again after every change, and its maps have rarely changed with it. So their pictures are kept for a while. */
const pictures = new Map<string, string>();
const MOST = 60;
const tidyUp = () => {
  for (const key of pictures.keys()) if (pictures.size > MOST) pictures.delete(key);
};

const nameOf = (p: Proposal) => p.customer.name || p.property.name || p.title;

/** The proposal with its placement maps behind its own pages. The same file, untouched, when it has none. */
export async function withMaps(own: Blob & FileFacts, p: Proposal): Promise<Blob & FileFacts> {
  const maps = printedMaps(p);
  if (!maps.length) return own;
  const { lib, MapPDF, MapScene } = await editor();
  const bytes = await MapPDF.create({ lib, maps: maps.map(publicMap), base: new Uint8Array(await own.arrayBuffer()), field: false, render: MapScene.render, proposalTitle: nameOf(p), brand: "Orkin Commercial", pictures });
  tidyUp();
  return Object.assign(new Blob([bytes as BlobPart], { type: "application/pdf" }), { fit: own.fit, plans: own.plans, weak: own.weak, used: own.used, own, maps: bytes.mapPages });
}

/** For the technician: every map with groups and notes, and on every page whether it was sold. Never part of what the customer gets. */
export async function fieldPdf(p: Proposal): Promise<Blob> {
  const { lib, MapPDF, MapScene } = await editor();
  const bytes = await MapPDF.create({ lib, maps: mapsOf(p), field: true, render: MapScene.render, proposalTitle: nameOf(p), stamp: p.sold ? `SOLD, VERSION ${p.sold.version}` : "PREVIEW, NOT SOLD", pictures });
  tidyUp();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

/** A small picture of the map for lists and cards, as a data URL. The size is in pixels of the picture, so a sharp screen needs twice its own. */
export async function mapPicture(m: PlacementMap, width: number, height: number): Promise<string> {
  await import("../../../maps/src/scene.js");
  const canvas = onWindow().MapScene.render(publicMap(m), "hero", Math.round(width), Math.round(height));
  const url = canvas.toDataURL("image/jpeg", 0.85);
  // iPhones limit what all canvases may hold together, so it gives its memory back at once.
  canvas.width = canvas.height = 0;
  return url;
}
