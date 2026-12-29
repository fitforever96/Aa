import { z } from "zod";
import { research, type AICtx } from "../engine";

/** Web lookup for the proposal engine: what is at the site, plus authoritative pest guidance. */
export const Body = z.object({ request: z.string().min(1).max(20_000) });

const LOOKUP = `You help an Orkin commercial account manager (the rep) prepare a commercial pest-management proposal from a short note.
You have at most three web searches. Use them to:
1. Identify what is at the address: the business or property name, what kind of facility it is, approximate building size (sq ft), number of buildings, floors or apartment count. Prefer public records, the business's own site, listings and maps data.
2. If a search is left, look up practical, authoritative guidance (orkin.com, EPA, university extension) on the pest issue for this kind of facility.
Stop as soon as you have that. If the first search finds nothing at the address, say so and stop; don't try other spellings.
Report what you found in short lines with the URL for each fact. If you can't find something, say so plainly. Never guess a business name or size and present it as found. Do not look up or report personal contact details.`;

export async function run(ctx: AICtx, body: z.infer<typeof Body>) {
  const out = await research(ctx, LOOKUP, `Rep's request: """${body.request}"""`, [], { open: true, maxUses: 3, effort: "low" });
  return { notes: out.text, sources: out.sources, searches: out.searches };
}
