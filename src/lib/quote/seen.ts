import type { QuoteTerm } from "../types";

/** The rep saw it, as opposed to: somebody told the rep. "I saw daylight under the door" says so by itself. */
export const wasSeen = (t: Pick<QuoteTerm, "basis" | "source">) => t.basis === "observed" || /\b(?:I|we)\s+(?:\w+\s+)?(?:found|saw|observed|noted|noticed|counted|measured)\b/i.test(t.source);
