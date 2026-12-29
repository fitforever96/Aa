import type { Proposal } from "../types";

/** Something people ask for next. It is an ordinary message: a tap sends it, or starts a sentence for the rep to finish. */
export interface Suggestion {
  label: string;
  say: string;
  /** The rep still has to fill something in, so it goes into the box instead of being sent. */
  open?: boolean;
}

/** Three or four that make sense for this proposal as it is now. */
export function suggestions(p: Proposal, pages: number): Suggestion[] {
  const guaranteed = p.document.sections.some((s) => s.type === "triple_guarantee" && s.enabled);
  const priced = !p.document.options.show?.noPrices;
  const list: (Suggestion | false)[] = [
    !guaranteed && { label: "Add the Triple Guarantee", say: "Add the Orkin Triple Guarantee." },
    pages > 1 && { label: "Make it one page", say: "Make it one page." },
    { label: "Go into more detail", say: "Go into a little more detail about why this program fits this site." },
    { label: "Try a different look", say: "Give it a completely different look. Keep the words and the prices." },
    priced && { label: "Change the price", say: "Change the price to $", open: true },
  ];
  return list.filter((x): x is Suggestion => !!x);
}
