import type { ID } from "../types";

/** Where unsent words belong: an open conversation, or a new question for one account or for none. */
export const placeOf = (talk: ID | null, proposal: ID | null): string => (talk ? `talk:${talk}` : `new:${proposal ?? ""}`);

interface View {
  /** The open conversation, once it has at least one question. */
  talk: { proposalId?: ID } | null;
  /** The proposal a new question is linked to. */
  link: ID | null;
  /** The account the unsent words were typed for. */
  from: ID | null;
}

/**
 * What linking to a proposal does. A conversation belongs to one account at most: for another one a new
 * conversation starts, and neither messages nor unsent words or files of the first go along.
 */
export function linking({ talk, link, from }: View, to: ID): { talk: "same" | "new"; unsent: "along" | "stays" } {
  if (talk) return !talk.proposalId || talk.proposalId === to ? { talk: "same", unsent: "along" } : { talk: "new", unsent: "stays" };
  const typed = link ?? from;
  return { talk: "new", unsent: !typed || typed === to ? "along" : "stays" };
}
/** Taking the link off. A conversation that was about an account keeps its link; the rep goes on with a question of its own. */
export const unlinking = ({ talk }: Pick<View, "talk">): { unsent: "along" | "stays" } => ({ unsent: talk ? "stays" : "along" });
