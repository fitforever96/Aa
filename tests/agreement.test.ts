import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { appendAgreement, looksLikeAgreement, pickAgreement, readAgreement } from "@/lib/agreement";
import { agreementConflicts, blockers, matchReport } from "@/lib/quote/match";
import { commercialKey, documentKey } from "@/lib/quote/key";
import type { PreparedAttachment } from "@/lib/composer/run";
import { deviceProgram, proposalWith } from "./helpers";
import { inUnits } from "@/lib/desktop/scope";

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

async function agreementPdf(lines: string[], field = false) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [i, text] of lines.entries()) {
    const page = doc.addPage([612, 792]);
    page.drawText(text, { x: 50, y: 700, size: 12, font });
    if (field && i === 0) {
      const box = doc.getForm().createTextField("customer.signature");
      box.setText("");
      box.addToPage(page, { x: 50, y: 100, width: 200, height: 24 });
    }
  }
  return doc.save();
}
const file = (name: string, bytes: Uint8Array, text?: string): PreparedAttachment => ({ kind: "pdf", name, mediaType: "application/pdf", data: b64(bytes), text });
const textOf = async (bytes: Uint8Array) => {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  return Promise.all(Array.from({ length: doc.numPages }, async (_, i) => (await (await doc.getPage(i + 1)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join("")));
};

describe("which file is the agreement", () => {
  const pdf = (name: string, text = "") => ({ kind: "pdf" as const, name, mediaType: "application/pdf", data: "", text });
  it("goes by the name, the first page, or the only PDF when the rep asks for it", () => {
    expect(looksLikeAgreement(pdf("Commercial_Services_Agreement.pdf"))).toBe(true);
    expect(looksLikeAgreement(pdf("scan0042.pdf", "ORKIN COMMERCIAL SERVICES AGREEMENT between"))).toBe(true);
    expect(looksLikeAgreement(pdf("site map.pdf", "Building A"))).toBe(false);
    expect(pickAgreement([pdf("site map.pdf")], false)).toEqual({});
    expect(pickAgreement([pdf("scan.pdf")], true).file?.name).toBe("scan.pdf");
    expect(pickAgreement([pdf("site map.pdf"), pdf("Agreement.pdf")], true).file?.name).toBe("Agreement.pdf");
    expect(pickAgreement([pdf("one.pdf"), pdf("two.pdf")], true).between).toEqual(["one.pdf", "two.pdf"]);
  });
});

describe("the agreement behind the proposal", () => {
  it("every page and every field to fill in arrives as it was", async () => {
    const proposal = await agreementPdf(["Proposal page one", "Proposal page two"]);
    const agreement = await agreementPdf(["Agreement page one", "Agreement page two", "Agreement page three"], true);
    const out = await appendAgreement(proposal, agreement);
    expect(await textOf(out)).toEqual(["Proposal page one", "Proposal page two", "Agreement page one", "Agreement page two", "Agreement page three"]);
    const doc = await PDFDocument.load(out);
    expect(doc.getForm().getFields().map((f) => f.getName())).toEqual(["customer.signature"]);
    // The box is on its page, and it is the same box the form knows about.
    const widget = doc.getForm().getTextField("customer.signature").acroField.getWidgets()[0];
    const refs = doc.getPage(2).node.Annots()!.asArray().map((r) => doc.context.lookup(r));
    expect(refs).toContain(widget.dict);
  });

  it("a protected or damaged file is refused with words that help", async () => {
    await expect(readAgreement(file("broken.pdf", new TextEncoder().encode("%PDF-1.7 nothing")), "p")).rejects.toThrow(/couldn’t be read as a PDF/);
  });
});

describe("the agreement and the quote", () => {
  const job = async (text: string) => {
    const p = proposalWith(deviceProgram(0, 60, { kind: "monthly" }));
    Object.assign(p.programs[0].equipment[0], { status: "existing", billable: false });
    p.programs[0].pricing.recurringOverride = { cents: 38500, locked: true, lockedAt: null, note: "" };
    const { agreement } = await readAgreement(file("Agreement.pdf", await agreementPdf([text]), text), p.id);
    p.agreement = agreement;
    p.document.options.show = { agreement: true };
    return p;
  };
  const held = (p: Awaited<ReturnType<typeof job>>) => blockers(matchReport(p)).filter((f) => f.where === "agreement").map((f) => f.title);

  it("another price in the agreement holds the PDF until somebody has looked", async () => {
    const p = await job("Customer agrees to pay $410.00 per visit for the services listed.");
    expect(agreementConflicts(p)).toEqual([inUnits("The agreement says $410 per visit, and the proposal says $385 per visit.")]);
    expect(held(p)).toEqual(["The agreement has another price"]);
    p.agreement = { ...p.agreement!, checked: commercialKey(p) };
    expect(held(p)).toEqual([]);
    // A later price change asks again.
    p.programs[0].pricing.recurringOverride!.cents = 39000;
    expect(held(p)).toEqual(["The agreement has another price"]);
  });

  it("the same price, and amounts in the fine print, are no conflict", async () => {
    expect(held(await job("Customer agrees to pay $385.00 per visit. A returned payment costs $35.00. Liability is limited to $1,000,000."))).toEqual([]);
  });

  it("a different agreement makes the finished PDF out of date, and only while it is printed", async () => {
    const p = await job("Customer agrees to pay $385.00 per visit.");
    const was = documentKey(p);
    p.agreement = { ...p.agreement!, assetId: "ast_other" };
    expect(documentKey(p)).not.toBe(was);
    p.document.options.show = {};
    const hidden = documentKey(p);
    p.agreement = { ...p.agreement!, assetId: "ast_third" };
    expect(documentKey(p)).toBe(hidden);
  });
});
