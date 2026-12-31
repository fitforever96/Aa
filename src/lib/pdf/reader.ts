"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { withBase } from "../base";

/** The compatibility build: the standard one needs JavaScript features that older iPhones don't have. */
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
export function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then(async (m) => {
      m.GlobalWorkerOptions.workerSrc = await inMemory(withBase(`/pdf.worker.${m.version}.min.mjs`));
      return m;
    });
    // A part that didn't arrive isn't kept, so the next try loads it again.
    pdfjsPromise.catch(() => (pdfjsPromise = null));
  }
  return pdfjsPromise;
}

/**
 * The reader works beside the page, in a worker. In the seconds in which a browser takes over a new version of the app it can
 * hold back the file such a worker starts from, for good and without an error, and then no PDF gets finished. The page itself
 * still gets every file. So the page fetches it, and the worker starts from memory.
 */
async function inMemory(url: string): Promise<string> {
  try {
    if (!(await startsFromMemory())) return url;
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 20_000);
    const r = await fetch(url, { signal: stop.signal }).finally(() => clearTimeout(late));
    return r.ok ? URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: "text/javascript" })) : url;
  } catch {
    return url;
  }
}

/** A browser that somebody manages may forbid it. A tiny worker shows it in a moment, and then the file starts from its address as before. */
const startsFromMemory = () =>
  new Promise<boolean>((done) => {
    const url = URL.createObjectURL(new Blob(["postMessage(1)"], { type: "text/javascript" }));
    let worker: Worker | undefined;
    const end = (works: boolean) => {
      clearTimeout(late);
      worker?.terminate();
      URL.revokeObjectURL(url);
      done(works);
    };
    const late = setTimeout(() => end(false), 3_000);
    try {
      worker = new Worker(url, { type: "module" });
      worker.onmessage = () => end(true);
      worker.onerror = () => end(false);
    } catch {
      end(false);
    }
  });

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

/** The words of a page, run by run. */
export const textOf = async (page: PDFPageProxy): Promise<string> => (await page.getTextContent()).items.flatMap((x) => ("str" in x && x.str.trim() ? [x.str.trim()] : [])).join(" ");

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

/** What a finished document looks like, measured on this device: how many pages, their format and their ground. */
export async function lookOfPdf(doc: PDFDocumentProxy): Promise<string> {
  const size = (await doc.getPage(1)).getViewport({ scale: 1 });
  const dark: boolean[] = [];
  for (const n of [...new Set([1, Math.ceil(doc.numPages / 2), doc.numPages])]) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 120 / size.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    try {
      await page.render({ canvas, viewport }).promise;
      const d = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let light = 0;
      for (let i = 0; i < d.length; i += 4) light += d[i] + d[i + 1] + d[i + 2];
      dark.push(light / (d.length / 4) / 3 < 110);
    } finally {
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  }
  const ground = dark.every(Boolean) ? "dark pages" : dark.some(Boolean) ? "light pages with a dark opening or closing page" : "light pages";
  return `${doc.numPages} ${doc.numPages === 1 ? "page" : "pages"}, ${size.width > size.height ? "landscape" : "portrait"}, ${ground}`;
}
