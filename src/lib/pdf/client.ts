"use client";

import type { Asset, HistoricalPrice, Proposal } from "../types";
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
}

/** The file the customer gets: the proposal, and the supplied agreement behind it when the rep asked for that. */
export async function generateCustomerPdf(p: Proposal, assets: Asset[]): Promise<Blob & FileFacts> {
  const own = await proposalPdf(p, assets.filter((a) => a.kind !== "agreement"));
  const wanted = agreementGoesLast(p);
  const file = wanted && assets.find((a) => a.id === wanted.assetId);
  if (!file) return own;
  const bytes = await appendAgreement(new Uint8Array(await own.arrayBuffer()), pdfBytes(file));
  return Object.assign(new Blob([bytes as BlobPart], { type: "application/pdf" }), { fit: own.fit, plans: own.plans, weak: own.weak, own });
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
    const drawn = new Set(assets.filter((a) => a.kind === "floor_plan").map((a) => a.dataUrl));
    const plans = laid.pages.flatMap((g) => g.ops).filter((o) => o.t === "image" && drawn.has(o.src)).length;
    const weak = laid.pages.flatMap((g, i) => weakText(g.ops).map((o) => `p${i + 1}: “${o.t === "text" ? o.text.slice(0, 40) : ""}”`));
    return Object.assign(new Blob([bytes as BlobPart], { type: "application/pdf" }), { fit, plans, weak });
  }
  if ((p.document.options.layout ?? "story") === "story") {
    const [{ StoryDocument }, { buildStoryModel }] = await Promise.all([import("./StoryDocument"), import("../story/resolve")]);
    const none = !!p.document.options.show?.noPhotos;
    const photos = new Map(assets.filter((x) => (x.kind === "photo" && !none) || x.kind === "floor_plan").map((x) => [x.id, x.dataUrl]));
    const sm = buildStoryModel(p, none ? null : (assets.find((x) => x.id === p.document.coverImageAssetId)?.dataUrl ?? null), photos);
    const drawn = new Set(assets.filter((x) => x.kind === "floor_plan").map((x) => x.id));
    const plans = (p.story?.blocks ?? []).filter((b) => b.kind === "photo" && drawn.has(b.assetId)).length;
    const { fitStory } = await import("../story/fit");
    const fit = await fitStory(sm, async (plan, squeeze) => {
      const el = React.createElement(StoryDocument, { m: sm, plan, squeeze });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return new Uint8Array(await (await r.pdf(el as any).toBlob()).arrayBuffer());
    });
    return Object.assign(new Blob([fit.bytes as BlobPart], { type: "application/pdf" }), { fit, plans });
  }
  const m = buildPdfModel(p, assets);
  const fit = await renderToFit(m.length, async (level, variant) => {
    const el = React.createElement(doc.ProposalDocument, { m, level, variant });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new Uint8Array(await (await r.pdf(el as any).toBlob()).arrayBuffer());
  });
  return Object.assign(new Blob([fit.bytes as BlobPart], { type: "application/pdf" }), { fit, plans: assets.filter((a) => a.kind === "floor_plan").length });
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
