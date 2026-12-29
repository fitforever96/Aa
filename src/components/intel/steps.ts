import type { Working } from "@/components/chat/Reply";

/** `search` is what is being looked for, "" before the first search, and null once the answer is being written. */
export interface Step {
  startedAt: number;
  search: string | null;
}

/** The progress card, in the words of a search. */
export const searching = (ai: string, s: Step, first: string, last: string): Pick<Working, "steps" | "step" | "startedAt"> => ({
  startedAt: s.startedAt,
  step: s.search === null ? "write" : s.search ? "lookup" : "read",
  steps: [
    { key: "read", label: first },
    { key: "lookup", label: s.search ? `Searching: ${s.search}` : "Searching the web" },
    { key: "write", label: `${ai} ${last}` },
  ],
});
