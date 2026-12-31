import { stepFor, type QCCheck } from "../qc";
import type { Finding, MatchReport } from "../quote/match";

/** One point that keeps the PDF from going out, with everything needed to settle it. */
export interface Blocker {
  id: string;
  title: string;
  /** Where the words stand: "In the document". */
  place: string;
  /** The words, or what is missing. */
  text: string;
  /** What the quote says. */
  expected: string;
  why: string;
  /** The rep's own words behind it. */
  source: string;
  locked: boolean;
  finding: Finding | null;
  /** The step where it can be settled by hand. */
  step: number;
}
export interface Readiness {
  state: "checking" | "failed" | "blocked" | "ready";
  title: string;
  note: string;
  blockers: Blocker[];
  /** Advice that doesn't hold the file back, but is asked about before it goes out. */
  advice: QCCheck[];
  /** What may be worth reading. It holds nothing back. */
  notes: { id: string; title: string; text: string; step: number }[];
}

const PLACE: Record<Finding["where"], string> = { job: "On the job", estimate: "In the estimate", document: "In the document", agreement: "In the agreement" };
const STEP: Record<Finding["where"], number> = { job: 3, estimate: 5, document: 6, agreement: 6 };
/** A blocking check that says the same as a finding of the comparison. */
const SAME: Record<string, string[]> = { doc_internal_leak: ["leak"], fin_text_prices: ["price", "total"] };
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/**
 * The one answer to "can this go out?". Every button, line and list of the review follows it, so a
 * count can never look complete while sending is blocked. It belongs to the version on screen: a change
 * makes it "checking" until the new PDF has been read.
 */
export function readinessOf(doc: { current: boolean; error: string | null; report: MatchReport | null; checks: QCCheck[]; blocking: QCCheck[]; pages?: number }): Readiness {
  const findings = doc.report?.findings ?? [];
  const stop = findings.filter((f) => f.severity === "fail");
  const blockers: Blocker[] = stop.map((f) => ({ id: f.id, title: f.title, place: PLACE[f.where], text: f.found, expected: f.expected ?? "", why: f.consequence, source: f.source, locked: !!f.locked, finding: f, step: STEP[f.where] }));
  for (const c of doc.blocking)
    if (!c.id.startsWith("terms_") && !stop.some((f) => SAME[c.id]?.includes(f.kind ?? "")))
      blockers.push({ id: c.id, title: c.label, place: c.id === "map_private" ? "On the map" : "In the document", text: c.detail, expected: c.id === "doc_internal_leak" ? "Nothing about your costs, margins or labor time." : c.id === "map_private" ? "Only what the customer may read." : "Only prices that are on the quote.", why: "The customer copy can’t go out with this in it.", source: "", locked: false, finding: null, step: stepFor(c) });
  const advice = doc.checks.filter((c) => c.status === "fail" && !doc.blocking.includes(c) && !c.id.startsWith("terms_"));
  const notes = [
    ...findings.filter((f) => f.severity !== "fail").map((f) => ({ id: f.id, title: f.title, text: [f.sentence ? `“${f.sentence}”` : f.found, f.consequence].filter(Boolean).join(" "), step: STEP[f.where] })),
    ...doc.checks.filter((c) => c.status === "warn" && !c.id.startsWith("terms_")).map((c) => ({ id: c.id, title: c.label, text: c.detail, step: stepFor(c) })),
  ];
  const look = notes.length;
  const base = { blockers, advice, notes };
  if (!doc.current && doc.error) return { ...base, state: "failed", title: "The PDF couldn’t be made", note: doc.error };
  if (!doc.current) return { ...base, state: "checking", title: "Checking the finished PDF", note: blockers.length ? "This was already found in the text:" : "Sending opens as soon as it has been read." };
  if (blockers.length) return { ...base, state: "blocked", title: `${count(blockers.length, "thing")} to fix before this can go out`, note: "You can read the draft. Sending and downloading open once this is settled." };
  const pages = doc.pages ? `${count(doc.pages, "page")}, read and compared with your quote.` : "The finished PDF was read and compared with your quote.";
  return { ...base, state: "ready", title: "Ready to send", note: advice.length ? `${pages} ${count(advice.length, "point")} below ${advice.length === 1 ? "is" : "are"} worth settling first.` : look ? `${pages} ${count(look, "note")} below may be worth reading. ${look === 1 ? "It doesn’t" : "They don’t"} hold it back.` : pages };
}
