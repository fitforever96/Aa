import type { ID, Proposal } from "../types";
import { readAgreement } from "../agreement";
import { db } from "../db";
import { nowISO, uid } from "../ids";
import { commercialKey } from "../quote/key";
import { addTerm, dropTerms } from "../quote/ledger";
import { writeDisplay } from "../quote/display";
import { editQuote, type EditResult } from "./edit";
import { prepareAttachment } from "./run";

/** What the buttons next to the document do with a supplied agreement. The file itself is never changed. */

export async function attachAgreement(id: ID, file: File): Promise<EditResult> {
  const f = await prepareAttachment(file);
  if (f.kind !== "pdf") throw new Error("Attach the agreement as a PDF, so it stays exactly as it was approved.");
  const { asset, agreement } = await readAgreement(f, id);
  const r = await editQuote(id, (p) => void (p.agreement = agreement), { say: `Added “${agreement.name}”. It goes last, unchanged.` });
  await db().assets.add(asset);
  return r;
}

export const leaveAgreementOut = (id: ID): Promise<EditResult> =>
  editQuote(
    id,
    (p) => {
      dropTerms(p, (t) => t.kind === "display" && t.show === "agreement");
      writeDisplay(p);
    },
    { say: "Left the agreement out of the PDF." },
  );

export const showAgreement = (id: ID): Promise<EditResult> =>
  editQuote(
    id,
    (p) => {
      addTerm(p, { kind: "display", show: "agreement", programId: null, state: "confirmed", origin: "editor", source: "Added by you." });
      writeDisplay(p);
    },
    { say: "The agreement goes last." },
  );

/** The rep compared it with the quote. A later change of the deal asks again. */
export const confirmAgreement = (id: ID): Promise<EditResult> => editQuote(id, (p: Proposal) => void (p.agreement && (p.agreement = { ...p.agreement, checked: commercialKey(p) })), { say: "Checked the agreement against the quote." });
