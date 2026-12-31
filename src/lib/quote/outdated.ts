import type { Proposal, QuoteTerm } from "../types";
import { onDesktop } from "../desktop/scope";
import { dropTerms } from "./ledger";
import { quoteFacts, sentenceConflict, type Conflict, type QuoteFacts } from "./match";

/** What a change to the deal can make untrue in a sentence about the work. */
const OLD: ReadonlySet<Conflict["kind"]> = new Set(["coverage", "schedule", "count", "turns", "recurring", "unit", "price"]);
const line = (t: QuoteTerm) => (t.kind === "instruction" || t.kind === "record") && t.state !== "excluded" && !!t.text?.trim();

/** The deal as it is before a change. Nothing where the old behaviour stays. */
export const dealNow = (p: Proposal): QuoteFacts | null => (onDesktop() && p.terms?.some(line) ? quoteFacts(structuredClone({ ...p, chat: [], story: undefined })) : null);

/**
 * "We will inspect 40 stations at each service" was right for the old scope. When a change makes such a
 * line untrue, it leaves the job: the quote states the new scope itself, and nobody promised the old one
 * any more. A line that was wrong before stays, so the comparison still points at it. Returns the lines.
 */
export function dropOutdated(was: QuoteFacts | null, p: Proposal): string[] {
  if (!was) return [];
  const now = quoteFacts(p),
    out: string[] = [];
  dropTerms(p, (t) => {
    if (!line(t) || t.origin === "negotiation") return false;
    const c = sentenceConflict(now, t.text!);
    if (!c || !OLD.has(c.kind) || sentenceConflict(was, t.text!)) return false;
    out.push(t.text!);
    return true;
  });
  return out;
}
