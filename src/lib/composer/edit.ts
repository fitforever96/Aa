"use client";

import type { ChatTurn, EquipmentItem, ID, Proposal, Story, StoryBlock } from "../types";
import { activeAssumptionVersion, db, getSettings, saveProposal, snapshotVersion } from "../db";
import { nowISO, uid } from "../ids";
import { brandsIn, ownNames } from "../quote/brands";
import { addTerm, writeTerms } from "../quote/ledger";
import { mentionedAmounts, sentenceConflict, quoteFacts } from "../quote/match";
import { autoProgramName, autoTitle } from "../quote/naming";
import { composeStory } from "../story/compose";
import { upgradeStory } from "../story/ai";
import { storyOf } from "../story/resolve";
import { coreCheck, diff } from "./changes";
import { settleText } from "./local";
import { dealNow, dropOutdated } from "../quote/outdated";

/** The proposal changed on another screen, so an edit made from an older copy was not applied. */
export class NewerQuote extends Error {
  constructor() {
    super("This proposal changed in the meantime, so nothing was applied. Check the current version and try again.");
    this.name = "NewerQuote";
  }
}

export interface EditOptions {
  /** What the history says happened. */
  say: string;
  /** Shown as the rep's side of the exchange, when there is one. */
  request?: string;
  /** `updatedAt` of the copy the edit was made from. */
  stamp?: string;
}
export interface EditResult {
  proposal: Proposal;
  turn: ChatTurn;
}

export async function save(base: Proposal, p: Proposal, turn: ChatTurn, opts: EditOptions): Promise<EditResult> {
  turn.changes = diff(base, p);
  turn.beforeVersionId = (await snapshotVersion(base, `Before: ${opts.say.slice(0, 80)}`)).id;
  turn.core = coreCheck(p);
  p.chat = [...(base.chat ?? []), ...(opts.request ? [{ id: uid("turn"), role: "user" as const, text: opts.request, at: nowISO() }] : []), turn];
  return { proposal: await saveProposal(p), turn };
}

export async function current(id: ID, stamp?: string): Promise<Proposal> {
  const p = await db().proposals.get(id);
  if (!p) throw new Error("The proposal is no longer on this device.");
  if (stamp && p.updatedAt !== stamp) throw new NewerQuote();
  return p;
}

export const reply = (text: string, guards: string[] = []): ChatTurn => ({ id: uid("turn"), role: "assistant", text, at: nowISO(), mode: "manual", guards });

/**
 * Change the quote outside the conversation: a correction, an answer to a question, an agreed
 * revision. The text follows the same way it does in a chat turn, a version is kept, and Undo works.
 */
export async function editQuote(id: ID, change: (p: Proposal, catalog: EquipmentItem[]) => void, opts: EditOptions): Promise<EditResult> {
  const { before, after, removed } = await previewQuote(id, change, opts.stamp);
  return save(before, after, reply(opts.say, removed), opts);
}

/** The same steps as editQuote without saving anything, to show what a change would do. */
export async function previewQuote(id: ID, change: (p: Proposal, catalog: EquipmentItem[]) => void, stamp?: string): Promise<{ before: Proposal; after: Proposal; removed: string[] }> {
  const base = await current(id, stamp);
  const settings = await getSettings();
  const [version, catalog, capabilities] = await Promise.all([activeAssumptionVersion(), db().equipment.toArray(), db().capabilities.toArray()]);
  const p = structuredClone(base);
  const was = dealNow(p);
  change(p, catalog);
  writeTerms(p, catalog);
  dropOutdated(was, p);
  for (const pr of p.programs) {
    const was = base.programs.find((x) => x.id === pr.id);
    if (was && was.name === autoProgramName(base, was)) pr.name = autoProgramName(p, pr);
  }
  if (base.title === autoTitle(base)) p.title = autoTitle(p);
  const removed = settleText(base, p, { settings, version, catalog, capabilities }, "keep", mentionedAmounts(p));
  return { before: base, after: p, removed };
}

const enabled = (p: Proposal) => p.document.sections.filter((s) => s.enabled);
/** The story as it prints, with an id on every block. Old drafts are brought up to date first. */
export const editableStory = (p: Proposal): Story => upgradeStory(p.story ?? composeStory(p, enabled(p)), p, enabled(p));

/** Lock or unlock one block. Locked wording is never rewritten by either engine. */
export async function lockBlock(id: ID, blockId: ID, locked: boolean): Promise<Proposal> {
  const p = structuredClone(await current(id));
  p.story = editableStory(p);
  const b = p.story.blocks.find((x) => x.id === blockId);
  if (b) b.locked = locked || undefined;
  return saveProposal(p);
}

/** Words typed by hand. They are kept as typed; anything that disagrees with the quote is returned so it can be shown. */
/** A section the page design left out, with nothing printed of it. */
export const isLeftOut = (p: Proposal, id: ID | undefined): boolean => !!id && p.document.options.layout === "designed" && !!p.design?.plan.leftOut.includes(id);
/** A section the rep works on belongs on the pages, even when the design had left it out. */
export function bringBack(p: Proposal, id: ID): void {
  if (p.design && isLeftOut(p, id)) p.design = { ...p.design, plan: { ...p.design.plan, leftOut: p.design.plan.leftOut.filter((x) => x !== id) } };
}

export async function writeBlock(id: ID, block: StoryBlock, title: string): Promise<EditResult & { conflicts: string[] }> {
  const base = await current(id);
  const p = structuredClone(base);
  if (block.id) bringBack(p, block.id);
  const story = editableStory(p);
  p.story = { ...story, updatedAt: nowISO(), blocks: story.blocks.map((b) => (b.id === block.id ? block : b)) };
  const q = quoteFacts(p, mentionedAmounts(p));
  const conflicts = [...new Set(blockText(block).map((s) => sentenceConflict(q, s)?.consequence).filter((x): x is string => !!x))];
  return { ...(await save(base, p, reply(`Edited “${title}”.`), { say: `Edited ${title}` })), conflicts };
}

/** Take one sentence out of the document, or put the app's own wording in its place. */
export async function dropSentence(id: ID, sentence: string): Promise<EditResult> {
  const base = await current(id);
  const p = structuredClone(base);
  // In a title, a service name or the opening there is no sentence to take out: they are named again from the quote.
  const { hero } = storyOf(p);
  if ([p.title, ...p.programs.map((pr) => pr.name), hero.eyebrow, hero.title, hero.subtitle, hero.tagline].includes(sentence)) return editQuote(id, () => {}, { say: "Named the proposal after the services it sells." });
  const cut = (t: string) => t.replace(sentence, "").replace(/\s{2,}/g, " ").replace(/\s+([.,;])/g, "$1").trim();
  const story = editableStory(p);
  p.story = { ...story, updatedAt: nowISO(), blocks: story.blocks.flatMap((b): StoryBlock[] => (JSON.stringify(b).includes(JSON.stringify(sentence).slice(1, -1)) ? emptied(mapBlock(b, cut)) : [b])) };
  p.document.sections = p.document.sections.map((s) => ({ ...s, body: s.locked ? s.body : cut(s.body), callout: s.locked ? s.callout : cut(s.callout), items: s.locked ? s.items : s.items.map((i) => ({ ...i, body: cut(i.body) })).filter((i) => i.title || i.body) }));
  return save(base, p, reply("Took out a sentence that didn’t match the quote.", [`Removed “${sentence}”`]), { say: "Correct wording" });
}

/** The rep confirms that this sale is the branded program a sentence names. */
export const approveName = (id: ID, sentence: string): Promise<EditResult> =>
  editQuote(id, (p) => brandsIn(sentence, ownNames(p)).forEach((b) => addTerm(p, { kind: "program_name", programId: null, state: "confirmed", origin: "editor", source: "Confirmed by you.", text: b.name })), { say: "Confirmed the program name for this sale." });

// ───────────────────────── Text fields of a block ─────────────────────────

export interface BlockField {
  key: string;
  label: string;
  value: string;
  long: boolean;
}

/** The words of a block as separate fields, for editing by hand. */
export function blockFields(b: StoryBlock): BlockField[] {
  const f = (key: string, label: string, value: string | undefined, long = false): BlockField => ({ key, label, value: value ?? "", long });
  switch (b.kind) {
    case "heading":
      return [f("title", "Heading", b.title), f("accent", "Second line", b.accent), f("lead", "Lead sentence", b.lead, true)];
    case "label":
      return [f("text", "Label", b.text)];
    case "paragraph":
    case "note":
      return [f("text", "Text", b.text, true)];
    case "callout":
      return [f("title", "Title", b.title), f("text", "Text", b.text, true), f("emphasis", "Closing sentence", b.emphasis, true)];
    case "checks":
    case "steps":
      return [f("title", "Title", b.title), ...b.items.flatMap((x, i) => [f(`items.${i}.title`, `Point ${i + 1}`, x.title), f(`items.${i}.body`, "Text", x.body, true)])];
    case "darkColumns":
      return [f("title", "Title", b.title), ...b.columns.flatMap((x, i) => [f(`columns.${i}.title`, `Column ${i + 1}`, x.title), f(`columns.${i}.body`, "Text", x.body, true)])];
    case "stats":
      return [f("title", "Title", b.title), ...b.stats.flatMap((x, i) => [f(`stats.${i}.value`, `Figure ${i + 1}`, x.value), f(`stats.${i}.label`, "Label", x.label)])];
    case "bigNumber":
      return [f("title", "Title", b.title), f("value", "Number", b.value), f("caption", "Caption", b.caption), f("text", "Text", b.text, true)];
    case "scope":
      return b.cards.flatMap((c, i) => [f(`cards.${i}.title`, `Service ${i + 1}`, c.title), f(`cards.${i}.extra`, "How the work is done, one point per line", (c.extra ?? []).join("\n"), true)]);
    case "photo":
      return [f("caption", "Caption", b.caption, true), f("finding", "Finding it shows", b.finding, true)];
    default:
      return [];
  }
}

export function withField(b: StoryBlock, key: string, value: string): StoryBlock {
  const next = structuredClone(b) as unknown as Record<string, unknown>;
  const path = key.split(".");
  let at = next;
  for (const k of path.slice(0, -1)) at = at[k] as Record<string, unknown>;
  at[path.at(-1)!] = path.at(-1) === "extra" ? value.split("\n").map((x) => x.replace(/^\s*[-•]\s*/, "").trim()).filter(Boolean) : value;
  return next as unknown as StoryBlock;
}

const blockText = (b: StoryBlock) => blockFields(b).flatMap((f) => f.value.split(/(?<=[.!?])\s+|\n/)).filter(Boolean);
export const mapBlock = (b: StoryBlock, fn: (t: string) => string) => blockFields(b).reduce((x, f) => withField(x, f.key, f.value.split("\n").map(fn).filter(Boolean).join("\n")), b);
/** A block with nothing left to say is taken out. */
export const emptied = (b: StoryBlock): StoryBlock[] => {
  if (b.kind === "checks" || b.kind === "steps") {
    const items = b.items.filter((i) => i.title && i.body);
    return items.length > 1 ? [{ ...b, items }] : [];
  }
  if (b.kind === "darkColumns") {
    const columns = b.columns.filter((i) => i.title && i.body);
    return columns.length > 1 ? [{ ...b, columns }] : [];
  }
  if (b.kind === "callout") return b.text || b.emphasis ? [{ ...b, text: b.text || b.emphasis, emphasis: b.text ? b.emphasis : "" }] : [];
  if (b.kind === "paragraph" || b.kind === "note" || b.kind === "label") return b.text ? [b] : [];
  return [b];
};

const KIND: Partial<Record<StoryBlock["kind"], string>> = { heading: "Heading", label: "Label", paragraph: "Paragraph", note: "Note", callout: "Highlight", checks: "Checklist", steps: "Steps", darkColumns: "Insight", stats: "At a glance", bigNumber: "Key number", scope: "Scope of service", photo: "Photo" };

/** A name for a block in lists: its own title, or its first words. */
export function blockTitle(b: StoryBlock): string {
  const own = "title" in b ? b.title : "";
  if (own) return own;
  const first = blockFields(b).find((f) => f.value)?.value ?? "";
  return b.kind === "scope" ? KIND.scope! : first.split(/\s+/).slice(0, 7).join(" ") + (first.split(/\s+/).length > 7 ? "…" : "") || (KIND[b.kind] ?? "Section");
}
export const blockKind = (b: StoryBlock) => KIND[b.kind] ?? "Section";
