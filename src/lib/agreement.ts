import type { Agreement, Asset, ID, Proposal } from "./types";
import type { PreparedAttachment } from "./composer/run";
import { nowISO, uid } from "./ids";
import { readFacts, splitSentences, type FactOf } from "./quote/read";

/**
 * A supplied agreement is a document of its own. The app keeps the file as it is, puts it behind the
 * proposal when that is asked for, and compares its prices with the quote. It never writes one.
 */

const NAMED = /\b(?:agreement|contract|msa|terms (?:and|&) conditions)\b/i;
const words = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ");

export const looksLikeAgreement = (f: Pick<PreparedAttachment, "kind" | "name" | "text">): boolean => f.kind === "pdf" && (NAMED.test(words(f.name)) || /\b(?:service|pest (?:management|control)|commercial) (?:services? )?(?:agreement|contract)\b/i.test((f.text ?? "").slice(0, 600)));

/** The agreement among the files of one message, or the names to choose from when it can't be told. */
export function pickAgreement(files: PreparedAttachment[], asked: boolean): { file?: PreparedAttachment; between?: string[] } {
  const pdfs = files.filter((f) => f.kind === "pdf");
  const named = pdfs.filter(looksLikeAgreement);
  if (named.length === 1) return { file: named[0] };
  if (asked && pdfs.length === 1) return { file: pdfs[0] };
  return asked && pdfs.length > 1 ? { between: (named.length ? named : pdfs).map((f) => f.name) } : {};
}

const bytesOf = (base64: string) => {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
export const pdfBytes = (a: Pick<Asset, "dataUrl">) => bytesOf(a.dataUrl.slice(a.dataUrl.indexOf(",") + 1));

/** Prices the agreement states with a unit. Fees and limits in the fine print are not offers. */
function pricesIn(text: string): Agreement["prices"] {
  const out: Agreement["prices"] = [];
  for (const source of splitSentences(text.replace(/[ \t]+/g, " ")))
    for (const f of readFacts(source).filter((x): x is FactOf<"price"> => x.kind === "price")) {
      const unit = f.unit === "visit" || f.unit === "month" ? f.unit : f.role === "initial" ? "initial" : null;
      if (f.cents > 0 && unit && !out.some((x) => x.cents === f.cents && x.unit === unit)) out.push({ cents: f.cents, unit, source: source.trim().slice(0, 160) });
    }
  return out.slice(0, 12);
}

export class AgreementError extends Error {}

/** Check that the file can be added as it is, and note what has to agree with the quote. */
export async function readAgreement(f: Pick<PreparedAttachment, "name" | "data" | "text">, proposalId: ID): Promise<{ asset: Asset; agreement: Agreement }> {
  const { PDFDocument } = await import("pdf-lib");
  let pages = 0;
  try {
    pages = (await PDFDocument.load(bytesOf(f.data))).getPageCount();
  } catch (e) {
    throw new AgreementError(/encrypt/i.test(e instanceof Error ? e.message : "") ? `“${f.name}” is protected, so it can’t be added to another file. Attach an unprotected copy.` : `“${f.name}” couldn’t be read as a PDF. Attach it again or use another copy.`);
  }
  const asset: Asset = { id: uid("ast"), proposalId, kind: "agreement", name: f.name, mime: "application/pdf", dataUrl: `data:application/pdf;base64,${f.data}`, caption: "", createdAt: nowISO() };
  const text = f.text?.trim() ?? "";
  return { asset, agreement: { assetId: asset.id, name: f.name, pages, readable: text.length > 40, prices: pricesIn(text) } };
}

/** The agreement goes behind the proposal in the file the customer gets. */
export const agreementGoesLast = (p: Proposal): Agreement | null => (p.document.options.show?.agreement ? (p.agreement ?? null) : null);

/** The proposal with every page of the agreement behind it, unchanged, including fields that can be filled in. */
export async function appendAgreement(proposal: Uint8Array, agreement: Uint8Array): Promise<Uint8Array> {
  const { PDFDocument, PDFName, PDFObjectCopier, PDFPage } = await import("pdf-lib");
  const out = await PDFDocument.load(proposal, { updateMetadata: false });
  const src = await PDFDocument.load(agreement, { updateMetadata: false });
  // One copier for the pages and the form, so the fields stay tied to their boxes on the page.
  const copier = PDFObjectCopier.for(src.context, out.context);
  for (const page of src.getPages()) {
    const node = copier.copy(page.node);
    out.addPage(PDFPage.of(node, out.context.register(node), out));
  }
  const form = src.catalog.get(PDFName.of("AcroForm"));
  if (form) out.catalog.set(PDFName.of("AcroForm"), copier.copy(form));
  return out.save({ useObjectStreams: false, updateFieldAppearances: false });
}
