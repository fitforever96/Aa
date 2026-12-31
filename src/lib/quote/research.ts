/**
 * Words from Pest Intelligence on their way into a proposal. They are marked in the message itself, so
 * the rep sees the mark, the AI reads it, and the app never takes them for something the rep saw,
 * sold or agreed. Whatever they say about the customer counts as looked up and has to be checked.
 */
const QUOTED = /[^.!?\n]*\bresearch suggestion\b[^“"\n]{0,160}["“]([^”"]{3,6000})["”]/gi;

/** The message for the chat. Quotation marks inside become single ones, so the mark ends where it should. */
export const asSuggestion = (words: string, to: "proposal" | "new") => `${to === "new" ? "Create a proposal for this customer. This is a research suggestion to confirm on site" : "Add this to the proposal as a research suggestion, not as something seen on site"}: “${words.trim().replace(/[“”"]/g, "'")}”`;

/** What was marked as research in a message. */
export const researchIn = (text: string): string => [...text.matchAll(QUOTED)].map((m) => m[1]).join("\n");
/** The same message without the marked words. The request around them stays. */
export const withoutResearch = (text: string): string => text.replace(QUOTED, (all, words: string) => all.slice(0, all.lastIndexOf(words) - 1));
