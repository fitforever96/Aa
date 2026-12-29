"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { withBase } from "../base";

/** The compatibility build: the standard one needs JavaScript features that older iPhones don't have. */
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
export function loadPdfjs() {
  if (!pdfjsPromise)
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = withBase(`/pdf.worker.${m.version}.min.mjs`);
      return m;
    });
  return pdfjsPromise;
}

/**
 * Opens a PDF, uses it and closes it again. An open file keeps a worker and all its pages in memory,
 * and an iPhone ends the whole app once that runs out.
 */
export async function withPdf<T>(data: Uint8Array, use: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  const task = (await loadPdfjs()).getDocument({ data });
  try {
    return await use(await task.promise);
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

/** A page as a picture. The canvas gives its memory back at once: iPhones limit what all of them may hold. */
export async function pageImage(page: PDFPageProxy, scale: number, type: "image/jpeg" | "image/png" = "image/jpeg"): Promise<string> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  try {
    await page.render({ canvas, viewport }).promise;
    return canvas.toDataURL(type, 0.85);
  } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}
