"use client";

import type { Asset, ChatTurn, DocLength, ID, PictureSeen, Proposal, Settings, TurnSource } from "../types";
import type { FactsT } from "../ai/tasks/compose";
import type { StoryOutput } from "../ai/tasks/story";
import { fault, type AIMeta, type Fault } from "../ai/meta";
import { activeAssumptionVersion, db, getSettings, saveProposal, snapshotVersion, type StudioDB } from "../db";
import { aiCall, AIError } from "../client";
import { imageFileToDataUrl } from "../images";
import { readImportFile } from "../import/files";
import { openQuestion } from "../quote/understood";
import { displayAsked, wishesOf } from "../quote/display";
import { AgreementError, pickAgreement, readAgreement } from "../agreement";
import { agreementConflicts } from "../quote/match";
import { acceptedLines, comparableAmounts } from "../quote/match";
import { addedLines, finalizeAIStory, photosOf, storyFacts, upgradeStory } from "../story/ai";
import { composeStory } from "../story/compose";
import { storyBody } from "../story/request";
import { blockPages, design, isDesigned } from "../design";
import { designFonts } from "../design/fonts";
import { generateDocument } from "../writer/generate";
import { parseAddress, type BuildDeps } from "../quick/brief";
import { nowISO, uid } from "../ids";
import { applyFacts, customerAsk, numbersIn, toFacts, type Said } from "./facts";
import { compareQuotes, coreCheck, diff } from "./changes";
import { bringBack } from "./edit";
import { lengthAsked, sameLength, setLength } from "./length";
import { localNew, localRevision, settleText } from "./local";
import { arrangePages, looksOf, pagesNamed, withPages } from "./pages";
import { lookAt, pictureLines, withoutPictures, withPhoto, type Looked } from "./pictures";
import { addDisplay, writeDisplay } from "../quote/display";
import { captionOf, isPlan, markOn, mayChoose, mayPrint, picturesIn, whyNot } from "../pictures";
import { styleReference } from "../style";
import { onDesktop } from "../desktop/scope";

export type ComposeStep = "read" | "lookup" | "compose" | "apply" | "write" | "design" | "check";

export interface PreparedAttachment {
  kind: "image" | "pdf" | "text";
  name: string;
  mediaType: string;
  /** Base64 for images and PDFs; plain text for text documents. */
  data: string;
  /** Text read on this device from a PDF, so the facts Claude takes from it can be checked. */
  text?: string;
  /** Data URL for images (shown in the chat and saved as a site photo). */
  preview?: string;
}

/** Read a picked file into something the engine can see. Images are downscaled; DOCX/TXT become text. */
export async function prepareAttachment(file: File): Promise<PreparedAttachment> {
  const name = file.name || "attachment";
  if (file.type.startsWith("image/") || /\.(jpe?g|png|heic|webp)$/i.test(name)) {
    const url = await imageFileToDataUrl(file, 1600);
    const [head, data] = url.split(",");
    return { kind: "image", name, mediaType: head.match(/data:(.*?);/)?.[1] ?? "image/jpeg", data, preview: url };
  }
  if (file.type === "application/pdf" || /\.pdf$/i.test(name)) {
    if (file.size > 24 * 1024 * 1024) throw new Error("PDFs over 24 MB can't be sent. Split it or attach the key pages.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const read = await readImportFile(file).catch(() => null);
    return { kind: "pdf", name, mediaType: "application/pdf", data: btoa(bin), text: read?.text.trim().slice(0, 60_000) || undefined };
  }
  const r = await readImportFile(file);
  return { kind: "text", name, mediaType: "text/plain", data: r.text.slice(0, 60_000) };
}

/** Look something up online only when a street address was given for a new proposal, or when asked. */
export function wantsLookup(request: string, isNew: boolean): boolean {
  if (/\b(?:look (?:it |them |this |the (?:site|property|address|company) )?up|research|search (?:for|online|the web)|find out|google)\b/i.test(request)) return true;
  return isNew && !!parseAddress(request)?.line1;
}

/** What a failed turn already has, so a retry continues instead of paying for the same work again. */
export interface Resume {
  turnId: ID;
  /** Version of the proposal this was worked out from. */
  stamp: string | null;
  proposal: Proposal;
  facts: Pick<FactsT, "reply" | "wording">;
  assumptions: string[];
  dropped: string[];
  questions: string[];
  lookup: string | null;
  calls: AIMeta[];
  /** What the pictures show, so a retry doesn't look at them again. */
  seen?: [ID, PictureSeen][];
  /** The reply that goes with the finished text, when only the page design is still missing. */
  written?: string;
}

/** A turn that did not finish. The saved proposal is untouched. */
export class TurnError extends Error {
  constructor(
    readonly fault: Fault,
    readonly resume: Resume | null = null,
  ) {
    super(fault.message);
    this.name = "TurnError";
  }
}

export interface TurnRequest {
  proposalId: string | null;
  request: string;
  attachments: PreparedAttachment[];
  useAI: boolean;
  length: DocLength;
  /** The same id on a retry, so a request is never applied twice. */
  turnId?: ID;
  resume?: Resume | null;
  signal?: AbortSignal;
  onStep?: (s: ComposeStep) => void;
  /** Where the proposal is kept. Only the desktop's live check has a place of its own, apart from the real ones. */
  store?: StudioDB;
}
export interface TurnResult {
  proposal: Proposal;
  turn: ChatTurn;
}

const SUPERSEDED = (): Fault => ({ kind: "cancelled", message: "This proposal changed while the answer was being worked out, so that answer was not used.", action: "Your changes are safe. Retry to run the request on the current version.", requestId: null });

async function loadDeps(settings: Settings, length: DocLength): Promise<BuildDeps> {
  const [version, catalog, capabilities] = await Promise.all([activeAssumptionVersion(), db().equipment.toArray(), db().capabilities.toArray()]);
  return { settings, version, catalog, capabilities, length };
}

const sourceOf = (calls: AIMeta[]): TurnSource | undefined => {
  const last = calls.at(-1);
  return last && { provider: last.provider, model: last.model, requestIds: calls.map((c) => c.requestId).filter((x): x is string => !!x), at: last.at, ms: calls.reduce((n, c) => n + c.ms, 0), memory: last.memory };
};

/** The proposal a request already became, for example when the app was closed just as it finished. */
export const proposalWithTurn = (turnId: ID, d: StudioDB = db()) => d.proposals.filter((p) => !!p.chat?.some((t) => t.id === turnId)).first();

/** Save a finished turn. Refuses when the proposal moved on in the meantime. */
async function commit(base: Proposal | null, proposal: Proposal, turns: ChatTurn[], reason: string, d: StudioDB = db()): Promise<Proposal> {
  const reply = turns[turns.length - 1];
  if (base) {
    const now = await d.proposals.get(base.id);
    if (!now || now.updatedAt !== base.updatedAt) throw new TurnError(SUPERSEDED());
    reply.beforeVersionId = (await snapshotVersion(base, `Before: ${reason.slice(0, 80)}`, "", d)).id;
  }
  reply.core = coreCheck(proposal);
  proposal.chat = [...(base?.chat ?? []), ...turns];
  if (!base) proposal.wizardStep = 7;
  return saveProposal(proposal, d);
}

/**
 * One conversation turn. With Claude: an optional lookup, then one request that lists the facts and,
 * when text has to change, one that writes it. The app checks both, does the sums and saves once at
 * the end. Without Claude: the offline engine. Neither ever stands in for the other.
 */
export async function composeTurn(opts: TurnRequest): Promise<TurnResult> {
  const { request, attachments, useAI, signal } = opts;
  const step = opts.onStep ?? (() => {});
  const d = opts.store ?? db();
  const turnId = opts.turnId ?? uid("turn");
  step("read");
  const settings = await getSettings();
  const base = (opts.proposalId ? await d.proposals.get(opts.proposalId) : opts.turnId ? await proposalWithTurn(opts.turnId, d) : null) ?? null;
  const history = base?.chat ?? [];
  // The same request arriving twice (a double tap, a retry after it did go through) is answered once.
  const done = history.findIndex((t) => t.id === turnId);
  if (base && done >= 0 && history[done + 1]) return { proposal: base, turn: history[done + 1] };

  const deps = await loadDeps(settings, opts.length);
  const userTurn: ChatTurn = { id: turnId, role: "user", text: request, at: nowISO(), attachments: attachments.map((a) => ({ name: a.name, kind: a.kind })) };
  const reply: ChatTurn = { id: uid("turn"), role: "assistant", text: "", at: nowISO(), ask: customerAsk(request) ?? undefined };
  // Pictures attached in chat are kept with the proposal, each one once. The same turn gives them the same id, so a retry finds them again.
  const mine = base ? await d.assets.where("proposalId").equals(base.id).toArray() : [];
  const at = Date.now();
  const photos = attachments
    .filter((a, i, all) => a.kind === "image" && a.preview && all.findIndex((x) => x.preview === a.preview) === i && !mine.some((x) => x.dataUrl === a.preview))
    .map((a, i): Asset => ({ id: `ast_${turnId}_${i}`, proposalId: base?.id ?? "", kind: "photo", name: a.name, mime: a.mediaType, dataUrl: a.preview!, caption: "", createdAt: new Date(at + i).toISOString() }));

  let proposal: Proposal;
  if (useAI) {
    const r = await claudeTurn({ base, request, attachments, deps, settings, turnId, resume: opts.resume ?? null, signal, step, saved: mine, photos });
    proposal = r.proposal;
    Object.assign(reply, { text: r.reply, assumptions: r.assumptions, guards: r.dropped, questions: r.questions, mode: "ai", source: r.source } satisfies Partial<ChatTurn>);
  } else {
    step("compose");
    const files = attachments.map((a) => (a.kind === "text" ? a.data : (a.text ?? ""))).filter(Boolean);
    const r = base ? localRevision(base, [request, ...files].join("\n\n"), deps) : localNew(request, files, { length: opts.length }, deps);
    proposal = r.proposal;
    Object.assign(reply, { text: r.reply, assumptions: r.assumptions, guards: r.notes, questions: r.questions, mode: "offline", source: { provider: "local", at: nowISO() } } satisfies Partial<ChatTurn>);
  }

  step("check");
  if (signal?.aborted) throw new TurnError(fault("cancelled"));
  const papers = await takeAgreement(proposal, attachments, request);
  if (papers.say) reply.text = [reply.text, papers.say].filter(Boolean).join(" ");
  reply.at = nowISO();
  if (base) reply.changes = diff(base, proposal);
  // One question at a time. A price or schedule that needs an answer comes first; what the app would only like to know waits for Claude's.
  reply.questions = openQuestion(proposal)?.blocking ? [] : (reply.questions ?? []).slice(0, 1);
  const saved = await commit(base, proposal, [userTurn, reply], request, d);
  for (const a of [...photos, ...(papers.asset ? [papers.asset] : [])]) await d.assets.add({ ...a, proposalId: saved.id });
  for (const a of mine) if (a.seen) await d.assets.update(a.id, { seen: a.seen });
  return { proposal: saved, turn: reply };
}

/**
 * An agreement that came with the message is kept with the proposal, unchanged. When one is asked
 * for and none is there, the rep is told; the app never writes one.
 */
async function takeAgreement(p: Proposal, files: PreparedAttachment[], request: string): Promise<{ asset: Asset | null; say: string }> {
  const wanted = !!p.document.options.show?.agreement;
  const now = displayAsked(request).some((d) => d.show === "agreement" && d.on);
  const { file, between } = pickAgreement(files, now || (wanted && !p.agreement));
  let asset: Asset | null = null;
  if (file) {
    try {
      const r = await readAgreement(file, p.id);
      p.agreement = r.agreement;
      asset = r.asset;
    } catch (e) {
      if (!(e instanceof AgreementError)) throw e;
      return { asset: null, say: wanted ? e.message : "" };
    }
  }
  if (!wanted || (!now && !file)) return { asset, say: "" };
  if (between) return { asset, say: `I can’t tell which of these is the agreement: ${between.join(" or ")}. Attach that one on its own and I’ll put it last.` };
  const a = p.agreement;
  if (!a) return { asset, say: "No agreement is attached to this proposal yet. Add the approved PDF and I’ll put it last, exactly as it is. I don’t write one." };
  const clash = agreementConflicts(p)[0];
  return { asset, say: `“${a.name}” goes last, unchanged (${a.pages} ${a.pages === 1 ? "page" : "pages"}).${clash ? ` ${clash} Which one is right?` : a.readable ? "" : " It’s a scan, so I couldn’t compare its prices with the quote."}` };
}

interface ClaudeTurn {
  base: Proposal | null;
  request: string;
  attachments: PreparedAttachment[];
  deps: BuildDeps;
  settings: Settings;
  turnId: ID;
  resume: Resume | null;
  signal?: AbortSignal;
  step: (s: ComposeStep) => void;
  /** Pictures the proposal already has, and the ones that came with this message. */
  saved: Asset[];
  photos: Asset[];
}

const failed = (e: unknown, resume: Resume | null = null): TurnError => (e instanceof TurnError ? e : new TurnError(e instanceof AIError ? e.fault : fault("other", e instanceof Error ? e.message : ""), resume));
const plainFiles = (attachments: PreparedAttachment[]) => attachments.map(({ kind, name, mediaType, data }) => ({ kind, name, mediaType, data }));
const deal = (p: Proposal) => JSON.stringify(storyFacts(p, p.document.sections));

async function claudeTurn(t: ClaudeTurn) {
  const { base, request, attachments, deps, settings, signal, step } = t;
  const history = base?.chat ?? [];
  const stamp = base?.updatedAt ?? null;
  const said: Said = {
    request,
    earlier: history.filter((x) => x.role === "user").map((x) => x.text),
    files: attachments.map((a) => ({ name: a.name, text: a.kind === "text" ? a.data : (a.text ?? "") })).filter((f) => f.text),
    lookup: null,
    unreadable: attachments.some((a) => a.kind === "image" || (a.kind === "pdf" && !a.text)),
  };
  const words = [request, ...said.earlier, ...said.files.map((f) => f.text)];

  // "The third picture" is the third one of the proposal, counting the ones in this message.
  const pictures = picturesIn([...t.saved, ...t.photos]);
  const learn = (seen: Iterable<[ID, PictureSeen]>) => {
    for (const [id, s] of seen) Object.assign(pictures.find((a) => a.id === id) ?? {}, { seen: s });
  };

  let work = t.resume?.turnId === t.turnId && t.resume.stamp === stamp ? t.resume : null;
  if (work) learn(work.seen ?? []);
  else {
    const calls: AIMeta[] = [];
    // New pictures are looked at while the request is being read.
    const unseen = pictures.filter((a) => !a.seen);
    const looking: Promise<Looked | null> = unseen.length ? lookAt(unseen, "", settings, signal).catch(() => null) : Promise.resolve(null);
    let lookup: string | null = null;
    if (settings.ai.researchEnabled && wantsLookup(request, !base)) {
      step("lookup");
      try {
        const r = await aiCall<{ notes: string; sources: { url: string; title: string }[] }>("/api/ai/lookup", { request }, settings, signal);
        lookup = [r.data.notes, r.data.sources.length ? `Sources retrieved:\n${r.data.sources.map((s) => `- ${s.title}: ${s.url}`).join("\n")}` : ""].filter(Boolean).join("\n\n").slice(0, 40_000) || null;
        if (r.meta) calls.push(r.meta);
      } catch (e) {
        // Research helps but is never required. A stop or a dead connection still ends the turn.
        if (e instanceof AIError && ["cancelled", "offline", "auth", "billing", "key", "consent"].includes(e.fault.kind)) throw failed(e);
      }
    }
    step("compose");
    let facts: FactsT;
    try {
      const r = await aiCall<FactsT>("/api/ai/compose", { request, transcript: history.slice(-40).map((x) => ({ role: x.role, text: x.text.slice(0, 20_000) })), current: base ? toFacts(base) : null, accepted: base ? acceptedLines(base).slice(0, 80).map((x) => x.slice(0, 700)) : [], lookupNotes: lookup, attachments: plainFiles(attachments), pictures: pictureLines(base, pictures, new Set(t.photos.map((a) => a.id))).slice(0, 60) }, settings, signal);
      facts = r.data;
      if (r.meta) calls.push(r.meta);
    } catch (e) {
      throw failed(e);
    }
    step("apply");
    const applied = applyFacts(facts, base, deps, { ...said, lookup, pictures: pictures.map((a) => a.id) });
    const p = applied.proposal;
    const looked = await looking;
    if (looked) {
      learn(looked.seen);
      calls.push(...looked.calls);
    } else if (unseen.length) applied.dropped.push(`${unseen.length === 1 ? "The new picture" : "The new pictures"} couldn’t be looked at, so ${unseen.length === 1 ? "it isn’t" : "they aren’t"} in the document yet. I look again with your next message.`);
    for (const m of applied.marks) {
      const a = pictures.find((x) => x.id === m.assetId)!;
      const name = `Picture ${pictures.indexOf(a) + 1}`;
      const own = /\b(?:marked|circled|drew|drawn|arrow|highlighted)\b/i.test(`${m.words} ${m.source}`) ? a.seen?.drawn : undefined;
      const r = own ? null : await lookAt([a], m.words || m.source, settings, signal).catch(() => null);
      if (r) calls.push(...r.calls);
      const mark = own ?? r?.spots.get(a.id);
      if (mark) addDisplay(p, { show: "picture_mark", on: true, source: m.source, assetId: a.id, name, mark });
      else applied.dropped.push(`I couldn’t find the exact spot in ${name.toLowerCase()}. Open Pictures under the document and tap it.`);
    }
    if (applied.marks.length) writeDisplay(p);
    // A picture that may not be printed isn't used silently, and isn't refused silently either.
    const before = new Set((base?.terms ?? []).map((x) => x.id));
    for (const x of p.terms ?? []) {
      const a = x.kind === "display" && x.state !== "excluded" && !before.has(x.id) && ["picture", "cover_picture"].includes(x.show ?? "") ? pictures.find((q) => q.id === x.assetId) : undefined;
      const no = a && whyNot(p, a);
      if (a && no && a.seen) applied.dropped.push(`Picture ${pictures.indexOf(a) + 1} ${no}, so it stays out. Choose another one, or correct what it shows under Pictures.`);
      else if (a && x.show === "cover_picture" && isPlan(a)) applied.dropped.push(`Picture ${pictures.indexOf(a) + 1} is a plan, so it goes in the document but not on the cover.`);
    }
    setLength(p, lengthAsked(request, !!base));
    const guarantee = facts.guarantee;
    if (base) applied.dropped.push(...settleText(base, p, deps, guarantee, comparableAmounts(p, words)));
    else p.document.sections = generateDocument(p, { settings: deps.settings, capabilities: deps.capabilities, includeGuarantee: guarantee === "include" || (guarantee === "keep" && deps.settings.guarantee.includeByDefault), includeReporting: false });
    work = { turnId: t.turnId, stamp, proposal: p, facts: { reply: facts.reply, wording: facts.wording }, assumptions: applied.assumptions, dropped: applied.dropped, questions: applied.questions, lookup, calls, seen: pictures.flatMap((a) => (a.seen ? [[a.id, a.seen] as [ID, PictureSeen]] : [])) };
  }

  const p = structuredClone(work.proposal);
  const lengthChanged = !!base && !sameLength(base, p);
  const dealChanged = !!base && compareQuotes(base, p).some((c) => c.group !== "format");
  const write = work.written == null && (!base || work.facts.wording !== "none" || lengthChanged || deal(base) !== deal(p));
  const calls = [...work.calls];
  let built = "";
  let text = work.written ?? work.facts.reply;
  const dropped = [...work.dropped];
  if (write) {
    step("write");
    const sections = p.document.sections.filter((s) => s.enabled);
    // A story from the offline engine is shown to Claude as the starting point of a revision.
    const prev = base ? upgradeStory(p.story ?? composeStory(p, sections), p, sections) : null;
    // The writer sees the text as it was, with what the change made untrue marked in it. In what counts from here on, those sentences are already out.
    const shown = base?.story ? upgradeStory(structuredClone(base.story), p, sections) : prev;
    const chosen = new Set(p.document.options.show?.pictures?.use ?? []);
    const photos = pictures.flatMap((a, i) => (mayChoose(p, a) ? [{ key: a.id, name: `Picture ${i + 1}${isPlan(a) ? ", a floor plan or map" : ""}${chosen.has(a.id) ? ", the rep wants it in the document" : ""}${markOn(p, a.id) ? ", with a ring around the spot that matters" : ""}`, caption: captionOf(a).slice(0, 400) }] : [])).slice(-24);
    // "Page two" is the second page the rep is looking at.
    const pages = base && isDesigned(base) ? blockPages(design(base, t.saved, await designFonts())) : undefined;
    const named = pages && !dealChanged && !lengthChanged ? pagesNamed(request, Math.max(1, ...pages.values())) : null;
    const only = pages && named ? { ids: new Set([...pages].filter(([, n]) => named.has(n)).map(([id]) => id)), cover: named.has(1) } : undefined;
    try {
      const like = prev ? null : await styleReference(p, request);
      if (like) built = ` Built like your style reference “${like.name.replace(/\.\w{2,4}$/, "")}”, without anything about that customer.`;
      const body = storyBody(p, sections, { mode: prev ? "revise" : "new", request, chat: history, prev: shown, photos, lookup: work.lookup, attachments: plainFiles(attachments), pages, library: deps.capabilities, style: like?.style });
      const r = await aiCall<StoryOutput>("/api/ai/story", body, settings, signal);
      if (r.meta) calls.push(r.meta);
      const known = [request, ...said.earlier, ...said.files.map((f) => f.text), work.lookup ?? "", JSON.stringify(body.facts), ...addedLines(p, sections)];
      const f = finalizeAIStory(r.data, p, sections, { mode: prev ? "revise" : "new", request, prev, lengthChanged, only, mentioned: comparableAmounts(p, words), numbers: said.unreadable ? undefined : new Set(known.flatMap(numbersIn)), photos: new Set(photos.map((x) => x.key)) });
      p.story = withoutPictures(f.story, p, pictures);
      dropped.push(...f.removed);
      text = dealChanged ? work.facts.reply : r.data.reply;
    } catch (e) {
      throw failed(e, work);
    }
  }
  p.story = withoutPictures(p.story, p, pictures) ?? p.story;
  // A picture the rep asked for, or had a spot circled in just now, is in the document, also when the text left it out.
  const wanted = p.document.options.show?.pictures;
  const known = new Set((base?.terms ?? []).map((x) => x.id));
  const ringed = new Set((p.terms ?? []).flatMap((x) => (x.show === "picture_mark" && x.state !== "excluded" && !known.has(x.id) ? [x.assetId] : [])));
  for (const a of pictures) {
    const asked = wanted?.cover === a.id ? isPlan(a) : wanted?.use?.includes(a.id) || ringed.has(a.id);
    if (asked && p.story && mayPrint(p, a) && !p.story.blocks.some((b) => b.kind === "photo" && b.assetId === a.id)) p.story = withPhoto(p.story, { kind: "photo", id: uid("blk"), priority: 1, assetId: a.id, caption: captionOf(a), finding: "" });
  }
  // The pages: arranged by Claude for this job, and again when the rep asks for another look.
  try {
    const arranged = await arrangePages({ base, p, assets: pictures, request, settings, signal, onStart: () => step("design") });
    if (arranged) {
      calls.push(...arranged.calls);
      if (arranged.note) text = `${text.trim()} ${arranged.note}`;
      else if (arranged.reason && wishesOf(p).length && (!base || looksOf(base) !== looksOf(p))) text = write || dealChanged ? `${text.trim()} ${arranged.reason}` : arranged.reason;
    }
  } catch (e) {
    throw failed(e, { ...work, proposal: p, dropped, calls, written: text });
  }
  // Only when the job decided how long it is. A length the rep asked for is repeated as it was asked.
  if (onDesktop() && write && isDesigned(p) && (p.document.options.length ?? "auto") === "auto") text = withPages(text, design(p, [...t.saved, ...t.photos], await designFonts()).laid.pages.length);
  return { proposal: p, reply: `${text.trim() || "Done."}${built}`, assumptions: work.assumptions, dropped: [...new Set(dropped)], questions: work.questions, source: sourceOf(calls) };
}

/** What Claude is asked when the deal changed outside the conversation. No terms in it, so none can be misread. */
export const REFRESH = "Rewrite the wording so it fits the current scope and schedule. Keep every term and price as it is.";

/** Bring the wording up to date after the deal changed. The deal itself is settled, so no facts are read again. */
export async function refreshWording(opts: { proposalId: ID; signal?: AbortSignal; before?: () => Promise<void>; onStep?: (s: ComposeStep) => void }): Promise<TurnResult> {
  const { signal } = opts;
  const settings = await getSettings();
  const base = await db().proposals.get(opts.proposalId);
  if (!base) throw new TurnError(fault("other", "The proposal is no longer on this device."));
  const deps = await loadDeps(settings, base.document.options.length ?? "auto");
  const saved = await db().assets.where("proposalId").equals(base.id).toArray();
  const turnId = uid("turn");
  const settled: Resume = { turnId, stamp: base.updatedAt, proposal: structuredClone(base), facts: { reply: "", wording: "some" }, assumptions: [], dropped: [], questions: [], lookup: null, calls: [] };
  const r = await claudeTurn({ base, request: REFRESH, attachments: [], deps, settings, turnId, resume: settled, signal, step: opts.onStep ?? (() => {}), saved, photos: [] });
  opts.onStep?.("check");
  await opts.before?.();
  if (signal?.aborted) throw new TurnError(fault("cancelled"));
  const turn: ChatTurn = { id: uid("turn"), role: "assistant", text: r.reply, at: nowISO(), changes: diff(base, r.proposal), guards: r.dropped, mode: "ai", source: r.source };
  return { proposal: await commit(base, r.proposal, [turn], "Wording updated for the new terms"), turn };
}

// ───────────────────────── One block at a time ─────────────────────────

/** Rewrite one block of wording with Claude. The deal, the other blocks and their order stay as they are. */
export async function rewriteBlock(opts: { proposalId: ID; blockId: ID; title: string; instruction: string; signal?: AbortSignal }): Promise<TurnResult> {
  const settings = await getSettings();
  const base = await db().proposals.get(opts.proposalId);
  if (!base) throw new TurnError(fault("other", "The proposal is no longer on this device."));
  const p = structuredClone(base);
  const sections = p.document.sections.filter((s) => s.enabled);
  const prev = upgradeStory(p.story ?? composeStory(p, sections), p, sections);
  const target = prev.blocks.find((b) => b.id === opts.blockId);
  if (!target) throw new TurnError(fault("other", "That section is no longer in the document."));
  if (target.locked) throw new TurnError({ ...fault("request"), message: "That section is locked.", action: "Unlock it first, then rewrite it." });
  const history = base.chat ?? [];
  const said = [opts.instruction, ...history.filter((x) => x.role === "user").map((x) => x.text)];
  const body = storyBody(p, sections, { mode: "section", request: opts.instruction || "Rewrite this section so it is clearer and more specific to this customer.", chat: history.slice(-6), prev, section: opts.blockId, library: await db().capabilities.toArray() });
  let r: { data: StoryOutput; meta: AIMeta | null };
  try {
    r = await aiCall<StoryOutput>("/api/ai/story", body, settings, opts.signal);
  } catch (e) {
    throw failed(e);
  }
  if (opts.signal?.aborted) throw new TurnError(fault("cancelled"));
  const f = finalizeAIStory(r.data, p, sections, { mode: "section", request: opts.instruction, prev, section: opts.blockId, photos: photosOf(prev), mentioned: comparableAmounts(p, said), numbers: new Set([...said, JSON.stringify(body.facts), ...addedLines(p, sections)].flatMap(numbersIn)) });
  if (JSON.stringify(f.story.blocks) === JSON.stringify(prev.blocks)) throw new TurnError({ ...fault("invalid"), message: f.removed.length ? "The new wording didn't fit the quote, so the section was left as it was." : "This section was kept as it was.", action: f.removed[0] ?? "Say what you want changed, then try again." });
  p.story = f.story;
  bringBack(p, opts.blockId);
  const calls = r.meta ? [r.meta] : [];
  // The pages stay as they are unless they no longer hold the text. The new wording is good either way.
  const assets = await db().assets.where("proposalId").equals(base.id).toArray();
  const arranged = await arrangePages({ base, p, assets, request: "", settings, signal: opts.signal }).catch(() => null);
  if (opts.signal?.aborted) throw new TurnError(fault("cancelled"));
  calls.push(...(arranged?.calls ?? []));
  const turn: ChatTurn = { id: uid("turn"), role: "assistant", text: r.data.reply.trim() || "Section rewritten.", at: nowISO(), changes: diff(base, p), guards: f.removed, mode: "ai", source: sourceOf(calls) };
  const user: ChatTurn = { id: uid("turn"), role: "user", text: `Rewrite “${opts.title}”${opts.instruction ? `: ${opts.instruction}` : "."}`, at: nowISO() };
  return { proposal: await commit(base, p, [user, turn], `Rewrite ${opts.title}`), turn };
}
