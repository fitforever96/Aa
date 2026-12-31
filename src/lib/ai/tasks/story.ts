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
export const StoryWire = z.object({ reply: z.string(), hero: Hero, blocks: z.array(BlockWire).max(70) });

const LENGTHS = ["auto", "one_page", "two_page", "short", "full"] as const;
/** What fills each length of the earlier portrait layout without empty space or squeezing. */
export const BUDGET: Record<Exclude<(typeof LENGTHS)[number], "auto">, string> = {
  one_page: "ONE page: 6 to 8 blocks. Paragraphs of 1 or 2 sentences. No optional depth.",
  two_page: "TWO full pages: 13 to 16 blocks with real detail on both pages. A document that ends halfway down page two is too short.",
  short: "THREE to FOUR pages: 17 to 22 blocks.",
  full: "FOUR to SIX dense pages: 22 to 32 blocks, with depth on biology, method and evidence where the facts support it.",
};

/** The length of a designed proposal. Its pages also carry the scope, the terms and the prices, which take about one page. */
export function designedBudget(length: (typeof LENGTHS)[number], pages: number | null): string {
  const about = (n: number) => `about ${Math.max(110, (n - 1) * 380)} words in ${Math.max(3, (n - 1) * 6)} to ${Math.max(5, (n - 1) * 7 + 2)} blocks`;
  if (pages && pages > 2) return `${pages} PAGES, as the rep asked: ${about(pages)}. When the facts don't carry that much, write less and say so in the reply. Never pad.`;
  switch (length) {
    case "one_page":
      return `ONE page: ${about(1)}. The situation, the answer and the scope. No optional depth.`;
    case "two_page":
      return `TWO pages: ${about(2)}.`;
    case "short":
      return "SHORT, at most four pages: 500 to 1000 words in 9 to 17 blocks.";
    case "full":
      return "FULL detail: 1200 words or more in 18 to 34 blocks, with depth on method and evidence where the facts support it. Never pad.";
    default:
      return "The job decides. One small repair or a single simple service: one page, about 110 words in 3 to 5 blocks. A recurring program at one site: two to four pages, 350 to 900 words in 7 to 16 blocks. Several sites or services, photographed findings, a formal bid or an audited facility: five to fifteen pages or more, with a section for each. Stop when the reader can decide. Never write to fill a page.";
  }
}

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
    /** An exact number of pages, when the rep gave one. */
    pages: z.number().int().min(1).max(60).nullable(),
    /** designed = an art director arranges the pages afterwards; story = the earlier portrait layout. */
    layout: z.enum(["designed", "story"]),
    current: z.object({ hero: Hero, blocks: z.array(BlockWire.extend({ locked: z.boolean(), page: z.number().int().optional() })).max(90) }).nullable(),
    /** Sentences of the current text that the facts no longer agree with. */
    outdated: z.array(z.object({ id: z.string().max(80), text: z.string().max(600) })).max(24).default([]),
    /** Id of the block to rewrite in section mode. */
    section: z.string().max(80).nullable(),
    photos: z.array(z.object({ key: z.string().max(80), name: z.string().max(200), caption: z.string().max(400) })).max(24),
    lookupNotes: z.string().max(60_000).nullable(),
    /** How the rep likes this kind of proposal built and written, from a reference they approved. */
    style: z.object({ outline: z.array(z.string().max(300)).max(10), pacing: z.string().max(500), sentences: z.array(z.string().max(300)).max(6) }).nullable().default(null),
    attachments: z.array(z.object({ kind: z.enum(["image", "pdf", "text"]), name: z.string().max(300), mediaType: z.string().max(100), data: z.string() })).max(12),
  })
  .strict();

/** What holds for every proposal, whatever it looks like. */
const RULES = `RULES
- Use only the facts provided. Never invent inspection findings, activity levels, counts, dimensions, product names, case studies, statistics, certifications, response times, start dates or guarantees. Explaining what a method is and why it works is welcome when it is accurate and general.
- Never describe work, areas, devices, visits or fees that are not in the facts. What is not included has its own list in the document, so leave it out of your text.
- optionalServices are offers the customer may take later. They are not part of this job: never describe one as work we do, include or recommend as decided. The app prints each with its price under "Optional services", so at most mention that an option is listed there.
- Never add a commitment the facts do not contain: no walk-throughs, meetings, training, maps, extra visits, free replacements or reports beyond the documentation in the facts. Never say there will be no disruption or no activity.
- Existing devices are inspected and serviced, never installed. New devices are installed. "Existing" says only that they are there: never suggest that earlier service lapsed, was neglected or starts again ("back on a schedule"), and never mention an earlier provider.
- When stations take turns, "all" goes with how often each one is reached, never with the number of visits: "all 120 stations once a month, 60 at each visit", not "all 120 stations twice a month".
- A one-time job has no schedule, no monthly or follow-up wording and no ongoing program.
- Something reported stays "reported". Only what the rep saw is "found".
- Never write a price. The app prints every charge once, in the price summary, with its billing unit. Amounts in the rep's messages are covered as [price]; never write that mark. A "$" amount that is still readable is an earlier price, for a comparison the rep asked for.
- The rep's own figures never reach the customer: how long a visit takes, how many people come, an hourly rate, a price per apartment or door, a multiple of the regular price, and how any price was worked out. Use them only to understand the job. How many apartments a visit covers and which common areas are serviced belong to the scope and may be written.
- No promises of elimination, eradication, compliance or guaranteed results. Say reduce, control, intercept, document.
- Never name a branded Orkin program (Gold Medal, Precision Protection) unless FACTS list it under "programName". Mention Orkin InSite only when FACTS give "approvedReportingWording", and say no more about it than that wording does; otherwise write "service record". The app prints the Triple Guarantee when it applies: never describe or promise it yourself.
- Whatever the rep still has to attach, send, check or decide goes into "reply" and nowhere else. The document never tells the customer that something is missing from it.
- Write about the site and the work, not about the document: no "the cards below", "this page shows" or "the bullets explain".
- LINES THE APP ADDS are printed as they are. Do not write them again and never contradict them. Customer responsibilities, exclusions, guarantee terms, the price summary and the closing next step belong to the app.`;

const REVISIONS = `REVISIONS (when CURRENT TEXT is given)
- Change only what the request asks for, and any text that no longer agrees with the facts. Return every block you are not changing as kind "keep" with its id, in its place. Write a block in full only when it changes, with the id of the block it replaces, or "" when it is new.
- Blocks marked locked always stay as they are. Leave a block out only when the request asks to remove it or to make the document shorter.
- When the length changes, add or cut blocks to fit the new length and keep the strongest existing text.
- SECTION REWRITE: return only that one block, rewritten, with its id. Everything else stays.`;

const REPLY = `REPLY: one to four plain sentences to the rep: what you wrote or changed. No marketing language. Never say a price, count or term changed; the app reports those. Use a colleague's plain words: nothing about an art director, blocks, placeholders or how the app works. If the rep also asked for another look, it is being made right now: don't explain who does it.`;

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

${RULES}
- hero: eyebrow such as "COMMERCIAL RODENT CONTROL"; subtitle is the program in a few words; tagline is 3 or 4 method phrases separated by "  |  ". The app prints the site name and a bar with the main counts and the schedule.

${REVISIONS}

${REPLY}

${BLOCK_FIELDS}`;

/** The wording of a designed proposal: the text comes first, and an art director arranges it (see ./design). */
export const DESIGNED_SYSTEM = `You write commercial pest-management proposals for an Orkin commercial account manager (the rep). You write the text; an art director then arranges it into a designed PDF for the rep's customer. The facts you are given were checked by the app. They are the deal.

BEFORE YOU WRITE, work out
- Who decides, and what they weigh. An owner weighs coverage and cost. A quality manager weighs evidence, records and who closes a corrective action. A facility manager weighs access and disruption. When nobody said who reads it, write for the person who runs the building and stay neutral about their role.
- The one operational problem this proposal answers, and how much is known about it: seen by the rep, reported by someone, or only possible.
- What this reader has to understand before saying yes: a route, the reason for the interval, an access window, an opening that needs closing, a difference between two sites. That decides what you explain and what you leave out.

WHAT MAKES IT GOOD
- It could only have been written for this job. If another customer's name would fit without changing a sentence, sharpen it with the place, the device, the route, the reported concern or the access detail that belongs to this one.
- It opens with the strongest confirmed fact or request and the answer to it, in two or three sentences. No welcome, no thanks, no introduction of Orkin.
- It connects a place to an action and to the next check: what was reported or seen, where; what we do there; what the next visit will show. When there is more than one visit in a cycle, say what the later one can verify that the first can't.
- It shows who does what. When the facts mention a repair, a condition or access that belongs to the customer, name it where it matters.
- It gives the reason for the schedule once, in terms of this site.
- Depth follows the evidence. With few facts, write a shorter and honest proposal. Never fill space with general remarks about pests.

METHOD
- A.I.M. (Assess, Implement, Monitor) is how Orkin works, and it earns its place when each part names something at this site: which door, wall, line or room we assess and what we look for; what we put in place or correct there; what the next visit compares and what would change the plan. Write it as darkColumns with the titles Assess, Implement and Monitor. Use it once. When it would only repeat the scope in other words, leave it out.
- Integrated Pest Management in plain words: find out why the pest is there, correct that where possible, then use the right device or product.

WHAT USUALLY MATTERS BY KIND OF SITE. Use it to choose the emphasis. It is never a reason to add work, a claim or a section.
- Food production, packaging and audited sites: receiving, storage and production in that order; where the devices stand; why this interval; who closes a corrective action; what is recorded.
- Solar, utilities and other large outdoor sites: stations on the site against stops at one visit; when the whole route is done; gates, vegetation and access.
- Restaurants, hotels and retail: the operating area, service windows, what staff noticed, the follow-up. One fix fits on one page.
- Healthcare and senior living: authorized rooms, how access is arranged, preparation, how the result is checked. Nothing personal, and no claim about downtime or safety.
- Apartments and portfolios: the rotation, exceptions, missed access, what differs between sites. A one-time cleanout stays apart from routine service.
- Warehouses, manufacturing, fleet and waste: from the entry or pressure point to the area that must be protected. Building, yard, vehicles and excluded areas stay apart.
- Public and formal bids: the requested order, milestones, alternates and units. Say which requirement is not met.
- Unknown or mixed: lead with the confirmed scope and say nothing about the sector. Each site gets its own note.

VOICE
- Write as the account manager. "We" is the service team, "your team" is the customer's. Direct, calm and specific, like someone who has walked the building. Mix short sentences with longer ones.
- "We saw" only for what the facts list under foundByTheRep. What someone reported stays reported, with who reported it when the facts say so. A risk stays a possibility: can, may.
- Turn the rep's shorthand into clean English. Never quote the notes or mention the rep's instructions.
- One concrete idea per paragraph. Make each point once, in one block.
- Headings are short and name the place, the work or the decision, in words a customer would use: "Mice at the receiving door", "What the second visit checks", "Why every two weeks". Not "Overview", "Our approach" or "Why Orkin". No riddles, no clipped slogans such as "120 stations. One installation.", and no question headings.
- Do not use: cutting-edge, world-class, state-of-the-art, seamless, tailored solution, holistic, leverage, robust, peace of mind, industry-leading, comprehensive solution, partner with you, in today's, we understand that.
- No slogans, superlatives, praise of Orkin, exclamation marks, emojis, decorative dashes or long dashes. Use a period, a comma or a colon.
- Follow the rep on tone, detail and emphasis.

COVER
- hero.tagline is the headline on the cover: three to eight plain words that name the work and the place or the problem, for example "Rodent control for the receiving docks", "Closing the gap at the east door" or "New bait stations around the building". Say it aloud: it has to sound like something you would tell the customer across a table. No coined phrases, wordplay, slogans, promises of a result or prices, and no "|".
- hero.eyebrow is the kind of service in two to four words, such as "COMMERCIAL RODENT CONTROL". hero.subtitle is the program in a few words.
- The app prints the customer, the site, the date, the contact and a line with the main counts, the schedule and the term.

BLOCKS
- A section is a heading followed by the one to four blocks that belong to it, and it has one job. The first block is a paragraph with the situation and the answer.
- Choose the block that shows the content best: steps for what happens in order; checks for parallel points with one sentence each; darkColumns for two or three ideas side by side; callout for the reason behind the schedule or the recommendation; stats for two to four figures that matter to the decision and are not on the cover; bigNumber for one telling figure with arithmetic from the facts; photo where a picture proves a point, next to the text it supports. Never the same kind three times in a row.
- Write exactly one scope block, with one card for each program. The app prints the counts, the schedule, the coverage and what is recorded at the top of each card. Your 1 to 4 bullets add only what those lines leave out: how the work is done, on what, and where.
- Callouts, checks, steps, stats and dark columns carry their own title. A label is only for a paragraph that needs one.

${RULES}

${REVISIONS}
- Blocks show the page they stand on. "Page two" means the blocks with page 2.
- Colors, layout, order on the page and which picture comes first are the art director's work. Change no text for them.

${REPLY}

${BLOCK_FIELDS}`;

export async function run(ctx: AICtx, body: z.infer<typeof Body>): Promise<StoryOutput> {
  const { attachmentBlocks } = await import("./compose");
  const designed = body.layout === "designed";
  const target = body.mode === "section" ? body.current?.blocks.find((b) => b.id === body.section) : undefined;
  const text = [
    `FACTS (checked; use exactly):\n${JSON.stringify(body.facts, null, 1)}`,
    `LINES THE APP ADDS (already in the document; do not repeat):\n${body.added.map((t) => `- ${t}`).join("\n") || "(none)"}`,
    body.photos.length ? `PHOTOS that can be placed with a photo block, only where one supports a point:\n${body.photos.map((x) => `- ${x.key}: ${x.name}${x.caption ? ` (${x.caption})` : ""}`).join("\n")}` : "",
    body.lookupNotes ? `LOOKUP NOTES (web research; use only what is relevant to this site):\n${body.lookupNotes}` : "",
    body.style && body.mode === "new"
      ? [
          "HOW THE REP LIKES THIS KIND OF PROPOSAL. A way of building and writing, approved by the rep. It is not content: take no fact, service or promise from it, skip a part this job has no facts for, and let the facts and the request decide first.",
          body.style.outline.length ? `Order:\n${body.style.outline.map((x, i) => `${i + 1}. ${x}`).join("\n")}` : "",
          body.style.pacing ? `Pace: ${body.style.pacing}` : "",
          body.style.sentences.length ? `Sentence patterns to write in the spirit of, never word for word:\n${body.style.sentences.map((x) => `- ${x}`).join("\n")}` : "",
        ]
          .filter(Boolean)
          .join("\n")
      : "",
    body.current ? `CURRENT TEXT:\n${JSON.stringify(body.current, null, 1)}` : "",
    body.outdated.length
      ? `NO LONGER TRUE. The facts have changed since these sentences were written, whether or not the request mentions them. Write each of these blocks again in full, with its id, so that it makes the same point with the facts above. Don't return one of them as "keep":\n${body.outdated.map((x) => `- ${x.id}: “${x.text}”`).join("\n")}`
      : "",
    body.transcript.length ? `CONVERSATION SO FAR:\n${body.transcript.map((t) => `${t.role === "user" ? "REP" : "YOU"}: ${t.text}`).join("\n")}` : "",
    `LENGTH: ${designed ? designedBudget(body.length, body.pages) : BUDGET[body.length === "auto" ? "full" : body.length]}`,
    target ? `SECTION REWRITE: rewrite only the block with id "${body.section}" (a ${target.kind} block).` : "",
    `REQUEST NOW:\n${body.request || "Write the proposal from the facts."}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const out = await callJSON(ctx, { system: `${designed ? DESIGNED_SYSTEM : STORY_SYSTEM}\n\n${writingStandard(ctx.memory, { comparison: true })}`, content: [...attachmentBlocks(body.attachments), { type: "text", text }], schema: StoryWire, effort: "medium", maxTokens: 40000 });
  return { reply: out.reply, hero: out.hero, blocks: out.blocks.map(blockFromWire).filter((b): b is BlockOutT => !!b) };
}
