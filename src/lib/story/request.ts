import type { ChatTurn, ID, Proposal, ProposalSection, Story, StyleNotes, VerifiedCapability } from "../types";
import type { z } from "zod";
import type { Body } from "../ai/tasks/story";
import { chargesOf } from "../quote/charges";
import { comparableAmounts, derivedTotals } from "../quote/match";
import { insiteAsked } from "../quote/brands";
import { addedLines, currentText, outdatedIn, storyFacts } from "./ai";

export type StoryBody = z.infer<typeof Body>;

const AMOUNT = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:dollars|bucks)\b/gi;

/**
 * The writer never needs a price: the app prints every charge itself. Amounts in the rep's messages
 * are covered, except an earlier price the rep wants to compare with.
 */
export function coverAmounts(p: Proposal, texts: string[]): (text: string) => string {
  const own = new Set([...chargesOf(p).map((c) => c.cents), ...derivedTotals(p)]);
  const keep = new Set([...comparableAmounts(p, texts)].filter((c) => !own.has(c)));
  return (text) => text.replace(AMOUNT, (m, a, b) => (keep.has(Math.round(Number((a ?? b).replace(/,/g, "")) * 100)) ? m : "[price]"));
}

/** What the writer is given for this proposal. */
export function storyBody(p: Proposal, sections: ProposalSection[], o: { mode: StoryBody["mode"]; request: string; chat: ChatTurn[]; prev: Story | null; section?: ID | null; photos?: StoryBody["photos"]; lookup?: string | null; attachments?: StoryBody["attachments"]; /** Page of each block in the document the rep is looking at. */ pages?: Map<ID, number>; /** Approved wording about Orkin programs. */ library?: VerifiedCapability[]; style?: StyleNotes | null }): StoryBody {
  const said = [...o.chat.filter((t) => t.role === "user").map((t) => t.text), o.request];
  const cover = coverAmounts(p, said);
  const current = o.prev && currentText(p, o.prev);
  const options = p.document.options;
  const insite = insiteAsked(said.join("\n")) ? o.library?.find((c) => c.id === "cap_insite")?.customerFacingText : undefined;
  return {
    mode: o.mode,
    request: cover(o.request),
    transcript: o.chat.slice(-12).map((t) => ({ role: t.role, text: cover(t.text).slice(0, 20_000) })),
    facts: { ...storyFacts(p, sections), ...(insite ? { approvedReportingWording: insite } : {}) },
    added: addedLines(p, sections).slice(0, 60).map((x) => x.slice(0, 900)),
    length: options.length ?? (options.layout === "designed" ? "auto" : "two_page"),
    pages: options.pages ?? null,
    layout: options.layout === "designed" ? "designed" : "story",
    current: current && { ...current, blocks: current.blocks.map((b) => (o.pages?.has(b.id) ? { ...b, page: o.pages.get(b.id) } : b)) },
    outdated: o.prev && o.mode === "revise" ? outdatedIn(o.prev, p).slice(0, 24).map((x) => ({ id: x.id, text: cover(x.text).slice(0, 600) })) : [],
    section: o.section ?? null,
    photos: o.photos ?? [],
    lookupNotes: o.lookup ?? null,
    attachments: o.attachments ?? [],
    style: o.style ? { outline: o.style.outline, pacing: o.style.pacing, sentences: o.style.sentences } : null,
  };
}

