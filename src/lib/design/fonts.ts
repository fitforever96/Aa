import { withBase } from "../base";
import { Fonts, type FontData } from "./type";

const FACES = [["Lato", 400], ["Lato", 700], ["Lato", 900], ["RobotoCondensed", 700], ["RobotoCondensed", 800]] as const;
let ready: Promise<Fonts> | null = null;

/** The same font files the PDF is made with, for measuring. Loaded once. */
export function designFonts(): Promise<Fonts> {
  ready ??= (async () => {
    const [{ Font }, { registerPdfFonts }] = await Promise.all([import("@react-pdf/renderer"), import("../pdf/ProposalDocument")]);
    registerPdfFonts(typeof window === "undefined" || !window.location?.origin.startsWith("http") ? `${process.cwd()}/public` : window.location.origin + withBase(""));
    await Promise.all(FACES.map(([fontFamily, fontWeight]) => Font.load({ fontFamily, fontWeight })));
    return new Fonts((fontFamily, fontWeight) => (Font.getFont({ fontFamily, fontWeight }) as unknown as { data: FontData }).data);
  })().catch((e) => {
    ready = null; // offline before the fonts were saved: try again next time
    void import("../pdf/ProposalDocument").then((m) => m.forgetPdfFonts(), () => undefined);
    throw e;
  });
  return ready;
}
