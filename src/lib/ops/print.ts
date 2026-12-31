import type { Proposal } from "../types";
import { kickoffOf, openQuestions, settledQuestions, settledText, type Kickoff } from "./kickoff";
import type { HandoffState } from "./store";
import type { PlacementMap } from "../maps/types";

/** Everything on the printed kickoff sheet, as text. */
export interface KickoffModel {
  kickoff: Kickoff;
  /** "Preview, not sold", "Sold", "Amendment". */
  stamp: string;
  headline: string;
  detail: string;
  warn: boolean;
  changes: string[];
  since: number | null;
  open: string[];
  settled: string[];
  preparedBy: string;
  date: string;
}

const day = (iso: string | Date) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export function kickoffModel(p: Proposal, state: HandoffState, base: { version: number; changes: string[] } | null, now = new Date(), maps?: PlacementMap[]): KickoffModel {
  const k = kickoffOf(p, maps);
  const amendment = !!p.sold && k.version !== p.sold.version;
  const sold = p.sold ? `Version ${p.sold.version} was sold on ${day(p.sold.at)}.` : "";
  const say = {
    preview: ["Preview, not sold", "Preview. The customer has not accepted this yet.", "Do not schedule, order or install anything from this sheet."],
    sold: ["Sold, not released", `Sold: version ${k.version}, not released yet.`, "Wait for the released sheet before you schedule the work."],
    amended: ["Amendment, not released", `Amendment: version ${k.version}, not released yet.`, `${sold} Keep working from the last sheet until this one is released.`],
    released: [amendment ? "Amendment, released" : "Sold, released", amendment ? `Amendment: version ${k.version} replaces the earlier sheet.` : `Sold: version ${k.version}.`, `${sold}${p.handoff?.released ? ` Released to the branch on ${day(p.handoff.released.at)}.` : ""}`],
  }[state];
  return {
    kickoff: k,
    stamp: say[0],
    headline: say[1],
    detail: say[2],
    warn: state !== "released",
    changes: base?.changes ?? [],
    since: base?.version ?? null,
    open: openQuestions(k).map((q) => q.text),
    settled: settledQuestions(k).map(settledText),
    preparedBy: p.document.preparedBy.map((x) => x.name).filter(Boolean).join(", "),
    date: day(now),
  };
}

/** The printable kickoff sheet. Made on this device; nothing is sent anywhere. */
export async function kickoffPdf(m: KickoffModel): Promise<Blob> {
  const [React, r, { KickoffDocument }, { registerPdfFonts }, { withBase }] = await Promise.all([import("react"), import("@react-pdf/renderer"), import("../pdf/KickoffDocument"), import("../pdf/ProposalDocument"), import("../base")]);
  registerPdfFonts(window.location.origin + withBase(""));
  const print = async (dense: boolean) => {
    let pages = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const blob = await r.pdf(React.createElement(KickoffDocument, { m, dense, onPages: (n: number) => void (pages = n) }) as any).toBlob();
    return { blob, pages };
  };
  const normal = await print(false);
  if (normal.pages <= m.kickoff.sites.length) return normal.blob;
  // A few lines on a page of their own help nobody: set it slightly smaller when that saves the page.
  const dense = await print(true);
  return dense.pages < normal.pages ? dense.blob : normal.blob;
}
