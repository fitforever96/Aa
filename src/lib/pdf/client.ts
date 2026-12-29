"use client";

import type { Asset, HistoricalPrice, ID, Proposal } from "../types";
import { isPicture, isPlan, markOn, mayPrint } from "../pictures";
import type { PdfQAResult } from "../qc";
import { buildPdfModel } from "./model";
import { buildInternalModel } from "./internalModel";
import { withBase } from "../base";
import { agreementGoesLast, appendAgreement, pdfBytes } from "../agreement";
import { renderToFit, type Fitted } from "./fit";

/** Client-side PDF generation (works offline). Heavy libraries load on demand. */

async function renderer() {
  const [r, doc] = await Promise.all([import("@react-pdf/renderer"), import("./ProposalDocument")]);
  doc.registerPdfFonts(window.location.origin + withBase(""));
  return { r, doc };
}

/** What is known about a file that can't be read back from its bytes. */
export interface FileFacts {
  fit?: Fitted;
  /** Floor plans and maps in the file. Every other picture in it is a photo. */
  plans?: number;
  /** Lines of text with too little contrast. Only the designed layout measures them. */
  weak?: string[];
  /** The proposal without the agreement behind it. The checks read this part. */
  own?: Blob;
  /** Pictures that were printed, with their page where it is known. */
  used?: { id: ID; page: number | null }[];
}

/** The file the customer gets: the proposal, and the supplied agreement behind it when the rep asked for that. */
export async function generateCustomerPdf(p: Proposal, assets: Asset[]): Promise<Blob & FileFacts> {
  const own = await proposalPdf(p, await ringed(p, assets.filter(isPicture)));
  const wanted = agreementGoesLast(p);
  const file = wanted && assets.find((a) => a.id === wanted.assetId);
  if (!file) return own;
  const bytes = await appendAgreement(new Uint8Array(await own.arrayBuffer()), pdfBytes(file));
  return Object.assign(new Blob([bytes as BlobPart], { type: "application/pdf" }), { fit: own.fit, plans: own.plans, weak: own.weak, used: own.used, own });
}

/** The pictures as they are printed: with a ring where the rep wants one. The originals stay as they were. */
async function ringed(p: Proposal, assets: Asset[]): Promise<Asset[]> {
  const { withRing } = await import("../images");
  return Promise.all(assets.map(async (a) => ((m) => (m ? withRing(a.dataUrl, m).then((dataUrl) => ({ ...a, dataUrl }), () => a) : a))(markOn(p, a.id))));
}

/** The proposal at its chosen length; shorter lengths are condensed until they fit. */
async function proposalPdf(p: Proposal, assets: Asset[]): Promise<Blob & FileFacts> {
  const { r, doc } = await renderer();
  const React = await import("react");
  if (p.document.options.layout === "designed") {
    const [{ DesignedDocument }, { design, leftOutNames, limitsOf }, { designFonts }, { weakText }] = await Promise.all([import("./DesignedDocument"), import("../design"), import("../design/fonts"), import("../design/draw")]);
    const fonts = await designFonts();
    const made = design(p, assets, fonts);
    const { laid, m } = made;
    const el = React.createElement(DesignedDocument, { pages: laid.pages, fonts, title: p.title, author: m.preparedBy.map((x) => x.name).join(", ") || "Orkin Commercial Services" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bytes = new Uint8Array(await (await r.pdf(el as any).toBlob()).arrayBuffer());
    const fit: Fitted = { bytes, level: 0, variant: 0, pages: laid.pages.length, target: limitsOf(p).most, fits: !laid.over, leftOut: leftOutNames(made) };
    const bySrc = new Map(assets.map((a) => [a.dataUrl, a]));
    const used = laid.pages.flatMap((g, i) => g.ops.flatMap((o) => (o.t === "image" && bySrc.has(o.src) ? [{ id: bySrc.get(o.src)!.id, page: i + 1 }] : [])));
    const plans = used.filter((x) => isPlan(assets.find((a) => a.id === x.id)!)).length;
    const weak = laid.pages.flatMap((g, i) => weakText(g.ops).map((o) => `p${i + 1}: “${o.t === "text" ? o.text.slice(0, 40) : ""}”`));
    return Object.assign(new Blob([bytes as BlobPart], { type: "application/pdf" }), { fit, plans, weak, used });
  }
  if ((p.document.options.layout ?? "story") === "story") {
    const [{ StoryDocument }, { buildStoryModel }] = await Promise.all([import("./StoryDocument"), import("../story/resolve")]);
    const printed = assets.filter((x) => mayPrint(p, x));
    const cover = [p.document.options.show?.pictures?.cover, p.document.coverImageAssetId].map((id) => printed.find((x) => x.id === id)).find(Boolean);
    const sm = buildStoryModel(p, cover?.dataUrl ?? null, new Map(printed.filter((x) => x.kind !== "cover").map((x) => [x.id, x.dataUrl])), { plans: printed.filter(isPlan).map((x) => x.id) });
    const used = sm.blocks.flatMap((b) => (b.kind === "photo" ? [{ id: b.assetId, page: null }] : []));
    const plans = used.filter((x) => sm.whole(x.id)).length;
    const { fitStory } = await import("../story/fit");
    const fit = await fitStory(sm, async (plan, squeeze) => {
      const el = React.createElement(StoryDocument, { m: sm, plan, squeeze });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return new Uint8Array(await (await r.pdf(el as any).toBlob()).arrayBuffer());
    });
    return Object.assign(new Blob([fit.bytes as BlobPart], { type: "application/pdf" }), { fit, plans, used });
  }
  const m = buildPdfModel(p, assets);
  const fit = await renderToFit(m.length, async (level, variant) => {
    const el = React.createElement(doc.ProposalDocument, { m, level, variant });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new Uint8Array(await (await r.pdf(el as any).toBlob()).arrayBuffer());
  });
  return Object.assign(new Blob([fit.bytes as BlobPart], { type: "application/pdf" }), { fit, plans: m.floorPlans.length, used: assets.filter((a) => [...m.photos, ...m.floorPlans].some((x) => x.src === a.dataUrl)).map((a) => ({ id: a.id, page: null })) });
}

export async function generateInternalPdf(p: Proposal, historical: HistoricalPrice[]): Promise<Blob> {
  const { r } = await renderer();
  const React = await import("react");
  const { InternalEstimateDocument } = await import("./InternalDocument");
  const el = React.createElement(InternalEstimateDocument, { m: buildInternalModel(p, historical) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return r.pdf(el as any).toBlob();
}

/** The compatibility build: the standard one needs JavaScript features that older iPhones don't have. */
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
export function loadPdfjs() {
  if (!pdfjsPromise)
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = withBase("/pdf.worker.min.mjs");
      return m;
    });
  return pdfjsPromise;
}

export async function inspectPdf(blob: Blob & FileFacts): Promise<PdfQAResult> {
  const pdfjs = await loadPdfjs();
  const { analyzePdf } = await import("./qa");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return analyzePdf(new Uint8Array(await (blob.own ?? blob).arrayBuffer()), pdfjs as any, { plans: blob.plans, weak: blob.weak });
}

/** Render pages to images for an in-app preview (iOS Safari can't reliably show multi-page PDFs inline). */
export async function renderPreviews(blob: Blob, width = 900): Promise<string[]> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = (width / base.width) * Math.min(2, window.devicePixelRatio || 1);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    await page.render({ canvas, viewport: vp }).promise;
    out.push(canvas.toDataURL("image/jpeg", 0.85));
  }
  return out;
}

/**
 * Replace (or prepend) the cover of an existing PDF while keeping every other page
 * byte-for-byte as rendered by the original document.
 */
export async function replaceCover(original: Uint8Array, p: Proposal, assets: Asset[], mode: "replace" | "prepend"): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(original, { ignoreEncryption: false });
  const first = src.getPage(0);
  const { width, height } = first.getSize();
  const { r, doc } = await renderer();
  const React = await import("react");
  const el = React.createElement(doc.CoverOnlyDocument, { m: buildPdfModel(p, assets), W: width, H: height });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const coverBlob = await r.pdf(el as any).toBlob();
  const cover = await PDFDocument.load(new Uint8Array(await coverBlob.arrayBuffer()));
  const out = await PDFDocument.create();
  const [c] = await out.copyPages(cover, [0]);
  out.addPage(c);
  const keep = src.getPageIndices().slice(mode === "replace" ? 1 : 0);
  for (const pg of await out.copyPages(src, keep)) out.addPage(pg);
  out.setTitle(p.title);
  out.setCreator("Orkin Proposal Studio");
  const bytes = await out.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
