/**
 * Records that never leave this device: internal costs and reviews, negotiation drafts, and requests
 * that didn't finish. They live in the `meta` table, which is not part of a backup, a customer file
 * or a request to Claude. Deleting a proposal, or replacing everything from a backup, removes them.
 */
const PER_PROPOSAL = ["profit:v2:", "negotiation:v1:", "compose:pending:", "compose:refresh:"] as const;

/** The Price & Profit worksheet of a proposal, or of the quick estimate. */
export const sheetKey = (id: string) => `${PER_PROPOSAL[0]}${id}`;
/** An unfinished comparison of a customer's request. */
export const negotiationKey = (id: string) => `${PER_PROPOSAL[1]}${id}`;
/** A chat request that didn't finish. */
export const pendingKey = (id: string | null) => `${PER_PROPOSAL[2]}${id ?? "new"}`;
/** Claude still has to go over the wording of this proposal. */
export const refreshKey = (id: string) => `${PER_PROPOSAL[3]}${id}`;
/** Usual costs and the review rule for this device. */
export const PROFIT_SETTINGS = "profit:settings";

export const PRIVATE_PREFIXES: readonly string[] = PER_PROPOSAL;

const RESEARCH = ["talk:", "talkfiles:"] as const;
/** A research conversation, and the files of one of its questions. Unlike the records above they are part of a backup. */
export const talkKey = (id: string) => `${RESEARCH[0]}${id}`;
export const talkFilesKey = (turnId: string) => `${RESEARCH[1]}${turnId}`;
export const RESEARCH_PREFIXES: readonly string[] = RESEARCH;
/** Files added to a research question that wasn't sent yet, for one browser tab. */
export const UNSENT_PREFIX = "intel:unsent:";
export const unsentKey = (tab: string, place: string) => `${UNSENT_PREFIX}${tab}:${place}`;
export const privateKeys = (id: string) => PER_PROPOSAL.map((p) => p + id);
