"use client";

import { lookOfPdf, pageImage, withPdf } from "../pdf/reader";

export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
export const IMPORT_ACCEPT = ".pdf,.docx,.txt,.md,.json,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,application/json";

export type ReadResult = { kind: "pdf" | "docx" | "text" | "json"; text: string; pages?: number; look?: string; bytes: Uint8Array };

export async function readImportFile(file: File): Promise<ReadResult> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("File is larger than 25 MB.");
  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder().decode(bytes.slice(0, 5));
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    if (head !== "%PDF-") throw new Error("This file is not a valid PDF.");
    return withPdf(bytes.slice(), async (doc) => {
      let text = "";
      for (let i = 1; i <= doc.numPages; i++) {
        const tc = await (await doc.getPage(i)).getTextContent();
        let lastY: number | null = null;
        for (const it of tc.items as { str: string; transform: number[] }[]) {
          if (lastY !== null && Math.abs(it.transform[5] - lastY) > 4) text += "\n";
          text += it.str + " ";
          lastY = it.transform[5];
        }
        text += "\n\n";
      }
      const look = await lookOfPdf(doc).catch(() => undefined);
      return { kind: "pdf", text, pages: doc.numPages, look, bytes };
    });
  }
  if (name.endsWith(".docx")) {
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("This file is not a valid .docx document.");
    const mammoth = await import("mammoth");
    const r = await mammoth.extractRawText({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
    return { kind: "docx", text: r.value, bytes };
  }
  if (name.endsWith(".json")) return { kind: "json", text: new TextDecoder().decode(bytes), bytes };
  if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) return { kind: "text", text: new TextDecoder().decode(bytes), bytes };
  throw new Error("Unsupported file type. Use PDF, DOCX, TXT or a Proposal Studio JSON export. (Older .doc files: save as .docx first.)");
}

/** Render PDF pages to PNG (base64, no prefix) for AI OCR of scanned documents. */
export async function pdfPagesToPng(bytes: Uint8Array, maxPages = 6): Promise<string[]> {
  return withPdf(bytes.slice(), async (doc) => {
    const out: string[] = [];
    for (let i = 1; i <= Math.min(maxPages, doc.numPages); i++) out.push((await pageImage(await doc.getPage(i), 1.6, "image/png")).split(",")[1]);
    return out;
  });
}
