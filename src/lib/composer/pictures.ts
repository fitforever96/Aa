import type { AIMeta } from "../ai/meta";
import type { LookWireT } from "../ai/tasks/look";
import type { Asset, ID, PictureMark, PictureSeen, Proposal, Settings, Story, StoryBlock } from "../types";
import { aiCall } from "../client";
import { db, getSettings, saveProposal } from "../db";
import { imageFileToDataUrl } from "../images";
import { nowISO, uid } from "../ids";
import { captionOf, isPlan, mayPrint, picturesIn, status } from "../pictures";
import { addDisplay, writeDisplay } from "../quote/display";
import { dropTerms } from "../quote/ledger";
import { blockTexts } from "../quote/match";
import { editableStory } from "./edit";

/** Looking at pictures with Claude, and what the rep decides about them by hand. */

const part = (n: number) => Math.min(1, Math.max(0, n / 100));

export interface Looked {
  seen: Map<ID, PictureSeen>;
  /** The spots that were asked for, or that somebody drew on the picture. */
  spots: Map<ID, PictureMark>;
  calls: AIMeta[];
}

/** Ask Claude what these pictures show and, when asked, where something is in them. */
export async function lookAt(list: Asset[], find: string, settings: Settings, signal?: AbortSignal): Promise<Looked> {
  const some = list.slice(-12);
  const r = await aiCall<LookWireT>("/api/ai/look", { pictures: some.map((a, i) => ({ key: String(i + 1), mediaType: /^data:([^;,]+)/.exec(a.dataUrl)?.[1] ?? a.mime, data: a.dataUrl.slice(a.dataUrl.indexOf(",") + 1) })), find: find.slice(0, 400) }, settings, signal);
  const seen = new Map<ID, PictureSeen>();
  const spots = new Map<ID, PictureMark>();
  for (const x of r.data.pictures) {
    const a = some[Number(x.key) - 1];
    if (!a) continue;
    const spot = x.spot && x.spotSize > 0 ? { x: part(x.spotX), y: part(x.spotY), r: Math.min(0.45, Math.max(0.05, (x.spotSize / 200) * 1.25)) } : null;
    if (spot) spots.set(a.id, spot);
    seen.set(a.id, { subject: x.subject, about: x.about.trim().slice(0, 300), sure: x.sure, focus: [part(x.focusX), part(x.focusY)], ...(spot && !find ? { drawn: spot } : {}), by: "claude", at: nowISO() });
  }
  return { seen, spots, calls: r.meta ? [r.meta] : [] };
}

/** One line for each picture, so "the third one" means the same to the rep and to Claude. */
export function pictureLines(p: Proposal | null, list: Asset[], fresh: Set<ID>): string[] {
  return list.map((a) => {
    if (fresh.has(a.id)) return `attached to this message as "${a.name}"`;
    const no = p ? status(p, a) : null;
    return `${isPlan(a) ? "floor plan or map. " : ""}${captionOf(a) || `"${a.name}"`}${no ? ` (not in the document: ${no})` : ""}`.slice(0, 400);
  });
}

/** Photo blocks of pictures that may not be printed go, with their captions. */
export function withoutPictures(story: Story | null | undefined, p: Proposal, assets: Asset[]): Story | null {
  if (!story) return story ?? null;
  const may = new Set(assets.filter((a) => mayPrint(p, a)).map((a) => a.id));
  const blocks = story.blocks.filter((b) => b.kind !== "photo" || may.has(b.assetId));
  return blocks.length === story.blocks.length ? story : { ...story, blocks };
}

/** Puts a picture after the passage that talks about the same thing, or after the opening one. */
export function withPhoto(story: Story, photo: Extract<StoryBlock, { kind: "photo" }>): Story {
  const wordsOf = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
  const about = wordsOf(`${photo.finding} ${photo.caption}`);
  const rest = story.blocks.filter((b) => b.kind !== "photo" || b.assetId !== photo.assetId);
  const prose = rest.map((b, i) => ({ i, n: ["paragraph", "callout", "checks", "steps"].includes(b.kind) && !b.role ? [...wordsOf(blockTexts(b).join(" "))].filter((w) => about.has(w)).length : -1 }));
  const best = prose.sort((a, b) => b.n - a.n || a.i - b.i)[0];
  const at = best && best.n >= 0 ? best.i + 1 : Math.min(1, rest.length);
  return { ...story, updatedAt: nowISO(), blocks: [...rest.slice(0, at), photo, ...rest.slice(at)] };
}

// ───────────────────────── By hand ─────────────────────────

/** Choices about pictures are made in their own list, where each one can be taken back. They don't add to the conversation. */
async function quietly(id: ID, change: (p: Proposal) => void): Promise<Proposal> {
  const base = await db().proposals.get(id);
  if (!base) throw new Error("The proposal is no longer on this device.");
  const p = structuredClone(base);
  change(p);
  writeDisplay(p);
  return saveProposal(p);
}
const listOf = (id: ID) => db().assets.where("proposalId").equals(id).toArray();
const without = (p: Proposal, assetId: ID) => {
  if (p.document.coverImageAssetId === assetId) p.document.coverImageAssetId = null;
  if (p.story) p.story = { ...p.story, blocks: p.story.blocks.filter((b) => b.kind !== "photo" || b.assetId !== assetId) };
};

/** Look at every picture of a proposal nobody has looked at yet. */
export async function lookAtNew(id: ID): Promise<number> {
  const fresh = picturesIn(await listOf(id)).filter((a) => !a.seen);
  if (!fresh.length) return 0;
  const { seen } = await lookAt(fresh, "", await getSettings());
  for (const [key, s] of seen) await db().assets.update(key, { seen: s });
  return seen.size;
}

/** Keeps a picture with the proposal, once. */
export async function addPicture(id: ID, file: File, kind: "photo" | "floor_plan" | "cover" = "photo"): Promise<Asset> {
  const dataUrl = await imageFileToDataUrl(file);
  const same = (await listOf(id)).find((a) => a.dataUrl === dataUrl);
  if (same) return same;
  const asset: Asset = { id: uid("ast"), proposalId: id, kind, name: file.name.slice(0, 120), mime: "image/jpeg", dataUrl, caption: "", createdAt: nowISO() };
  await db().assets.add(asset);
  return asset;
}

/** What the rep decides about one picture. It holds for every later version, whoever writes it. */
export function choosePicture(id: ID, assetId: ID, name: string, choice: "out" | "cover" | "auto"): Promise<Proposal> {
  return quietly(id, (p) => {
    if (choice === "auto") dropTerms(p, (t) => t.kind === "display" && t.assetId === assetId && t.show !== "picture_mark");
    else addDisplay(p, { show: choice === "cover" ? "cover_picture" : "picture", on: choice === "cover", source: "Chosen by you.", assetId, name }, "editor");
    if (choice === "out") without(p, assetId);
  });
}

/** Puts a picture in the text, next to the finding it proves when one is named. It stays there until the rep moves it. */
export function placePicture(id: ID, asset: Asset, name: string, finding = ""): Promise<Proposal> {
  return quietly(id, (p) => {
    addDisplay(p, { show: "picture", on: true, source: "Placed by you.", assetId: asset.id, name }, "editor");
    p.story = withPhoto(editableStory(p), { kind: "photo", id: uid("blk"), priority: 1, assetId: asset.id, caption: captionOf(asset), finding: finding.trim(), locked: true });
  });
}

/** A ring around the spot that matters. The picture itself is never changed. */
export function markPicture(id: ID, assetId: ID, name: string, mark: PictureMark | null): Promise<Proposal> {
  return quietly(id, (p) => {
    if (mark) addDisplay(p, { show: "picture_mark", on: true, source: "Marked by you.", assetId, name, mark }, "editor");
    else dropTerms(p, (t) => t.kind === "display" && t.show === "picture_mark" && t.assetId === assetId);
  });
}

/** The rep knows better what a picture shows. A new caption also goes where the picture already stands. */
export async function describePicture(id: ID, asset: Asset, change: { caption?: string; subject?: PictureSeen["subject"] }): Promise<Proposal> {
  const seen: PictureSeen | undefined = change.subject && { about: "", ...asset.seen, subject: change.subject, sure: true, by: "rep", at: nowISO() };
  const caption = change.caption?.trim();
  await db().assets.update(asset.id, { ...(caption != null ? { caption } : {}), ...(seen ? { seen } : {}) });
  return quietly(id, (p) => {
    if (caption && p.story) p.story = { ...p.story, blocks: p.story.blocks.map((b) => (b.kind === "photo" && b.assetId === asset.id ? { ...b, caption } : b)) };
  });
}

/** Takes the file off this device, and out of every place that names it. */
export async function deletePicture(id: ID, assetId: ID): Promise<Proposal> {
  const p = await quietly(id, (x) => {
    dropTerms(x, (t) => t.kind === "display" && t.assetId === assetId);
    without(x, assetId);
  });
  await db().assets.delete(assetId);
  return p;
}
