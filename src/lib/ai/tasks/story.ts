import { z } from "zod";
import { callJSON, type AICtx } from "../engine";
import { writingStandard } from "../prompts";

/**
 * Step two of a proposal: the checked facts → the wording of the customer's document.
 *
 * Claude writes the argument in the style of the rep's own proposals. The lines that carry the deal
 * itself (how many stations at each visit, prices and fees, responsibilities, exclusions, guarantee
 * wording, the next step) are printed by the app, so wording can never change what was sold.
 */

const Item = z.object({ title: z.string(), body: z.string() });
const P = z.literal([1, 2, 3]);
const Id = z.string();

/** The document blocks as the app uses them. */
export const BlockOut = z.union([
  /** An existing block that stays exactly as it is. */
  z.object({ kind: z.literal("keep"), id: z.string() }),
  z.object({ kind: z.literal("heading"), id: Id, priority: P, title: z.string(), accent: z.string(), lead: z.string() }),
  z.object({ kind: z.literal("label"), id: Id, priority: P, text: z.string() }),
  z.object({ kind: z.literal("paragraph"), id: Id, priority: P, text: z.string() }),
  z.object({ kind: z.literal("callout"), id: Id, priority: P, title: z.string(), text: z.string(), emphasis: z.string() }),
  z.object({ kind: z.literal("checks"), id: Id, priority: P, title: z.string(), items: z.array(Item) }),
  z.object({ kind: z.literal("darkColumns"), id: Id, priority: P, title: z.string(), columns: z.array(Item) }),
  z.object({ kind: z.literal("stats"), id: Id, priority: P, title: z.string(), stats: z.array(z.object({ value: z.string(), label: z.string() })) }),
  z.object({ kind: z.literal("scope"), id: Id, priority: P, cards: z.array(z.object({ program: z.string(), title: z.string(), bullets: z.array(z.string()) })) }),
  z.object({ kind: z.literal("bigNumber"), id: Id, priority: P, title: z.string(), value: z.string(), caption: z.string(), text: z.string() }),
  z.object({ kind: z.literal("note"), id: Id, priority: P, text: z.string() }),
  z.object({ kind: z.literal("steps"), id: Id, priority: P, title: z.string(), items: z.array(Item) }),
  z.object({ kind: z.literal("photo"), id: Id, priority: P, photo: z.string(), caption: z.string(), finding: z.string() }),
]);
export type BlockOutT = z.infer<typeof BlockOut>;

/*
 * What Claude fills in: one shape for every kind of block. A separate shape per kind made the
 * request format so large that the API refused it, and Claude's answers were then not held to
 * any format at all.
 */
const KINDS = ["keep", "heading", "label", "paragraph", "callout", "checks", "darkColumns", "stats", "scope", "bigNumber", "note", "steps", "photo"] as const;
export const BlockWire = z.object({
  kind: z.enum(KINDS),
  id: z.string().describe('Id of the block that is kept or replaced; "" for a new block'),
  priority: z.enum(["essential", "supporting", "optional"]),
  title: z.string(),
  text: z.string(),
  accent: z.string(),
  items: z.array(Item).max(6),
  cards: z.array(z.object({ program: z.string(), title: z.string(), bullets: z.array(z.string()).max(8) })).max(10),
});
export type BlockWireT = z.infer<typeof BlockWire>;

export const BLOCK_FIELDS = `BLOCK FIELDS (every block has every field; leave the ones a kind does not use as "" or [])
- keep: id only. The block stays exactly as it is.
- heading: title (first line), accent (second line, shown in red, or ""), text (one lead sentence or "").
- label: title (a short section label placed above the next block).
- paragraph: text. note: text (one supporting sentence).
- callout: title, text, accent (one closing sentence shown in bold, or "").
- checks: title, items (2 to 6; title + one sentence). steps: title, items (2 to 6, in order).
- darkColumns: title, items (2 or 3 columns; title + 1 or 2 sentences).
- stats: title, items (2 to 4; title is the number or value, body is its short label).
- bigNumber: title, one item (title is the number, body is its caption), text (what it means).
- scope: cards. Each card: program (its id, such as "p0"), title, bullets. The app prints the schedule, the device counts and the visit coverage at the top of each card, so your bullets add how the work is done and where.
- photo: title (a key from the PHOTOS list), text (one factual caption), accent (the point it supports, or "").
- priority: "essential" (situation, scope), "supporting" (argument), "optional" (extra depth). Shorter versions drop optional blocks first.`;

const PRIORITY = { essential: 1, supporting: 2, optional: 3 } as const;
const PRIORITY_WORD = { 1: "essential", 2: "supporting", 3: "optional" } as const;

/** One block as Claude wrote it → the block the app uses. Null when it has nothing in it. */
export function blockFromWire(b: BlockWireT): BlockOutT | null {
  const base = { id: b.id.trim(), priority: PRIORITY[b.priority] };
  const items = b.items.filter((i) => i.title.trim() || i.body.trim());
  switch (b.kind) {
    case "keep":
      return base.id ? { kind: "keep", id: base.id } : null;
    case "heading":
      return b.title.trim() ? { ...base, kind: "heading", title: b.title, accent: b.accent, lead: b.text } : null;
    case "label":
      return b.title.trim() || b.text.trim() ? { ...base, kind: "label", text: b.title.trim() || b.text } : null;
    case "paragraph":
    case "note":
      return b.text.trim() ? { ...base, kind: b.kind, text: b.text } : null;
    case "callout":
      return b.text.trim() ? { ...base, kind: "callout", title: b.title, text: b.text, emphasis: b.accent } : null;
    case "checks":
    case "steps":
      return items.length ? { ...base, kind: b.kind, title: b.title, items } : null;
    case "darkColumns":
      return items.length > 1 ? { ...base, kind: "darkColumns", title: b.title, columns: items.slice(0, 3) } : null;
    case "stats":
      return items.length > 1 ? { ...base, kind: "stats", title: b.title, stats: items.slice(0, 4).map((i) => ({ value: i.title, label: i.body })) } : null;
    case "bigNumber":
      return items.length ? { ...base, kind: "bigNumber", title: b.title, value: items[0].title, caption: items[0].body, text: b.text } : null;
    case "scope":
      return b.cards.length ? { ...base, kind: "scope", cards: b.cards } : null;
    case "photo":
      return b.title.trim() ? { ...base, kind: "photo", photo: b.title, caption: b.text, finding: b.accent } : null;
  }
}

/** The block the app uses → the shape Claude writes. */
export function blockToWire(b: BlockOutT): BlockWireT {
  const empty: BlockWireT = { kind: b.kind, id: b.id, priority: b.kind === "keep" ? "essential" : PRIORITY_WORD[b.priority], title: "", text: "", accent: "", items: [], cards: [] };
  switch (b.kind) {
    case "keep":
      return empty;
    case "heading":
      return { ...empty, title: b.title, accent: b.accent, text: b.lead };
    case "label":
      return { ...empty, title: b.text };
    case "paragraph":
    case "note":
      return { ...empty, text: b.text };
    case "callout":
      return { ...empty, title: b.title, text: b.text, accent: b.emphasis };
    case "checks":
    case "steps":
      return { ...empty, title: b.title, items: b.items };
    case "darkColumns":
      return { ...empty, title: b.title, items: b.columns };
    case "stats":
      return { ...empty, title: b.title, items: b.stats.map((x) => ({ title: x.value, body: x.label })) };
    case "bigNumber":
      return { ...empty, title: b.title, items: [{ title: b.value, body: b.caption }], text: b.text };
    case "scope":
      return { ...empty, cards: b.cards };
    case "photo":
      return { ...empty, title: b.photo, text: b.caption, accent: b.finding };
  }
}

/** The site name and the stat bar come from the quote. */
export const Hero = z.object({ eyebrow: z.string(), subtitle: z.string(), tagline: z.string() });
export type HeroT = z.infer<typeof Hero>;
export const StoryOut = z.object({ reply: z.string(), hero: Hero, blocks: z.array(BlockOut) });
export type StoryOutput = z.infer<typeof StoryOut>;
export const StoryWire = z.object({ reply: z.string(), hero: Hero, blocks: z.array(BlockWire).max(40) });

const LENGTHS = ["one_page", "two_page", "short", "full"] as const;
/** What fills each length without empty space or squeezing. */
export const BUDGET: Record<(typeof LENGTHS)[number], string> = {
  one_page: "ONE page: 6 to 8 blocks. Paragraphs of 1 or 2 sentences. No optional depth.",
  two_page: "TWO full pages: 13 to 16 blocks with real detail on both pages. A document that ends halfway down page two is too short.",
  short: "THREE to FOUR pages: 17 to 22 blocks.",
  full: "FOUR to SIX dense pages: 22 to 32 blocks, with depth on biology, method and evidence where the facts support it.",
};

export const Body = z
  .object({
    /** new = write it all; revise = change what the request asks; section = rewrite one block. */
    mode: z.enum(["new", "revise", "section"]),
    request: z.string().max(200_000),
    transcript: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(20_000) })).max(12),
    facts: z.record(z.string(), z.unknown()),
    /** Lines the app prints itself, so they are neither repeated nor contradicted. */
    added: z.array(z.string().max(900)).max(60),
    length: z.enum(LENGTHS),
    current: z.object({ hero: Hero, blocks: z.array(BlockWire.extend({ locked: z.boolean() })).max(80) }).nullable(),
    /** Id of the block to rewrite in section mode. */
    section: z.string().max(80).nullable(),
    photos: z.array(z.object({ key: z.string().max(80), name: z.string().max(200), caption: z.string().max(400) })).max(24),
    lookupNotes: z.string().max(60_000).nullable(),
    attachments: z.array(z.object({ kind: z.enum(["image", "pdf", "text"]), name: z.string().max(300), mediaType: z.string().max(100), data: z.string() })).max(12),
  })
  .strict();

export const STORY_SYSTEM = `You write commercial pest-management proposals for an Orkin commercial account manager (the rep). Your output is a structured "story" that the app renders as a dense, portrait, designed PDF for the rep's customer. The facts you are given were checked by the app. They are the deal.

WHAT A STRONG PROPOSAL DOES
- It argues for a specific response at a specific building. Follow one line of reasoning: the reported concern or finding, where it is, what Orkin will do about it, why this schedule fits, how it is documented, what access is needed, and what happens next.
- Open with the customer's situation and the proposed answer in two or three direct sentences. A busy facility manager should understand the offer from the first paragraph.
- Then explain, in separate short blocks: what the concern means for this kind of building; what happens at a visit, step by step; why this schedule and coverage fit; what the customer will see in writing afterward.
- Useful blocks: a callout that gives the reason for the schedule; 3 or 4 checks for what the program is meant to achieve; one dark three-column insight on how this pest behaves in this kind of building; "steps" for what happens at each visit or how an installation is carried out; a "heading" before the scope. Use stats only for figures the bar at the top does not show (it already has the device total, the count for each visit, the schedule and the term).
- Callouts, checks, steps, stats and dark columns carry their own title. A label is only for a paragraph that needs one.
- The scope block has one card for each program. The app prints the counts, the schedule, the coverage and what is recorded at the top of each card. Your 2 to 5 bullets add only what those lines leave out: how the work is done, on what, and where. Write exactly one scope block.
- Use a bigNumber block for capacity only with arithmetic given in the facts.

WRITING
- Plain commercial English: short sentences, active voice, concrete nouns, one idea per sentence. Say what Orkin will do: "We inspect 60 stations at the first visit each month and the remaining 60 at the second."
- Every sentence tells this customer something they need. No filler, no slogans, no praise of Orkin. Make each point once, in one block.
- Do not use: cutting-edge, world-class, state-of-the-art, seamless, tailored solution, holistic, leverage, robust, peace of mind, industry-leading, comprehensive solution, partner with you.
- No exclamation marks, emojis, decorative dashes or long dashes. Use a period, a comma or a colon.
- Headings and labels are short and specific. No question headings.
- Follow the rep on tone, detail and emphasis.

RULES
- Use only the facts provided. Never invent inspection findings, activity levels, counts, dimensions, product names, case studies, statistics, certifications, response times, start dates or guarantees. Explaining what a method is and why it works is welcome when it is accurate and general.
- Never describe work, areas, devices, visits or fees that are not in the facts. What is not included has its own list in the document, so leave it out of your text.
- Never add a commitment the facts do not contain: no walk-throughs, meetings, training, maps, extra visits, free replacements or reports beyond the documentation in the facts. Never say there will be no disruption or no activity.
- Existing devices are inspected and serviced, never installed. New devices are installed.
- A one-time job has no schedule, no monthly or follow-up wording and no ongoing program.
- Something reported stays "reported". Only what the rep saw is "found".
- Never write a price. The app prints every charge once, in the price summary, with its billing unit. A "$" amount may appear in text only in a comparison the rep stated and asked for ("discounted from $150 to $140").
- No promises of elimination, eradication, compliance or guaranteed results. Say reduce, control, intercept, document.
- Use A.I.M., InSite and the Triple Guarantee only the way the governing standard allows. Never name another branded Orkin program (Gold Medal, Precision Protection) unless FACTS list it under "programName".
- LINES THE APP ADDS are printed as they are. Do not write them again and never contradict them. Customer responsibilities, exclusions, guarantee terms, the price summary and the closing next step belong to the app.
- hero: eyebrow such as "COMMERCIAL RODENT CONTROL"; subtitle is the program in a few words; tagline is 3 or 4 method phrases separated by "  |  ". The app prints the site name and a bar with the main counts and the schedule.

REVISIONS (when CURRENT TEXT is given)
- Change only what the request asks for, and any text that no longer agrees with the facts. Return every block you are not changing as kind "keep" with its id, in its place. Write a block in full only when it changes, with the id of the block it replaces, or "" when it is new.
- Blocks marked locked always stay as they are. Leave a block out only when the request asks to remove it or to make the document shorter.
- When the length changes, add or cut blocks to fit the new length and keep the strongest existing text.
- SECTION REWRITE: return only that one block, rewritten, with its id. Everything else stays.

REPLY: one to four plain sentences to the rep: what you wrote or changed. No marketing language. Never say a price, count or term changed; the app reports those.

${BLOCK_FIELDS}`;

export async function run(ctx: AICtx, body: z.infer<typeof Body>): Promise<StoryOutput> {
  const { attachmentBlocks } = await import("./compose");
  const target = body.mode === "section" ? body.current?.blocks.find((b) => b.id === body.section) : undefined;
  const text = [
    `FACTS (checked; use exactly):\n${JSON.stringify(body.facts, null, 1)}`,
    `LINES THE APP ADDS (already in the document; do not repeat):\n${body.added.map((t) => `- ${t}`).join("\n") || "(none)"}`,
    body.photos.length ? `PHOTOS that can be placed with a photo block, only where one supports a point:\n${body.photos.map((x) => `- ${x.key}: ${x.name}${x.caption ? ` (${x.caption})` : ""}`).join("\n")}` : "",
    body.lookupNotes ? `LOOKUP NOTES (web research; use only what is relevant to this site):\n${body.lookupNotes}` : "",
    body.current ? `CURRENT TEXT:\n${JSON.stringify(body.current, null, 1)}` : "",
    body.transcript.length ? `CONVERSATION SO FAR:\n${body.transcript.map((t) => `${t.role === "user" ? "REP" : "YOU"}: ${t.text}`).join("\n")}` : "",
    `LENGTH: ${BUDGET[body.length]}`,
    target ? `SECTION REWRITE: rewrite only the block with id "${body.section}" (a ${target.kind} block).` : "",
    `REQUEST NOW:\n${body.request || "Write the proposal from the facts."}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const out = await callJSON(ctx, { system: `${STORY_SYSTEM}\n\n${writingStandard(ctx.memory, { comparison: true })}`, content: [...attachmentBlocks(body.attachments), { type: "text", text }], schema: StoryWire, effort: "medium", maxTokens: 40000 });
  return { reply: out.reply, hero: out.hero, blocks: out.blocks.map(blockFromWire).filter((b): b is BlockOutT => !!b) };
}
