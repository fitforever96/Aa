import type { StoryBlock } from "../types";

/**
 * How titles and content belong together. A label names the block right after it; a heading opens
 * everything up to the next heading. Leaving content out takes its title along, and a title always
 * prints on the same page as what it introduces.
 */

const isTitle = (b: StoryBlock | undefined) => b?.kind === "heading" || b?.kind === "label";
/** Terms, prices and the next step carry their own titles. */
const CLOSING = new Set(["options", "schedules", "guarantee", "terms", "prices", "next", "sources"]);
const isClosing = (b: StoryBlock | undefined) => !!b?.role && CLOSING.has(b.role);

/** The blocks without the ones that are left out, and without any title that has nothing left under it. */
export function withoutBlocks(blocks: StoryBlock[], leaveOut: (b: StoryBlock, i: number) => boolean = () => false): StoryBlock[] {
  const keep = blocks.map((b, i) => !leaveOut(b, i));
  blocks.forEach((b, i) => {
    if (b.kind === "label" && !b.locked && (!blocks[i + 1] || isTitle(blocks[i + 1]) || isClosing(blocks[i + 1]) || !keep[i + 1])) keep[i] = false;
  });
  blocks.forEach((b, i) => {
    if (b.kind !== "heading" || b.lead.trim() || b.locked) return;
    const own: number[] = [];
    let j = i + 1;
    for (; j < blocks.length && blocks[j].kind !== "heading" && !isClosing(blocks[j]); j++) if (blocks[j].kind !== "label") own.push(j);
    // A heading written directly above the terms introduces them.
    if (own.length ? !own.some((n) => keep[n]) : !isClosing(blocks[j])) keep[i] = false;
  });
  return blocks.filter((_, i) => keep[i]);
}

/** What prints as one piece: each content block with the titles above it. Every block is in exactly one piece. */
export function printGroups(blocks: StoryBlock[]): StoryBlock[][] {
  const out: StoryBlock[][] = [];
  let open: StoryBlock[] = [];
  for (const b of blocks) {
    open.push(b);
    if (isTitle(b)) continue;
    out.push(open);
    open = [];
  }
  return open.length ? [...out, open] : out;
}
