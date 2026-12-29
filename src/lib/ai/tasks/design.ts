import { z } from "zod";
import { callJSON, type AICtx } from "../engine";
import { EARLIER_JOBS } from "../prompts";

/**
 * Step three of a proposal: the finished pieces → what stands where, and how it looks.
 *
 * Claude arranges; the app measures. It gets the pieces by id with a short summary and their size on
 * a page. It never sees an amount, a cost or an internal note, and it writes no text except a short
 * label for each page.
 */

export const TONES = ["plain", "panel", "inverse", "accent"] as const;
export const DesignWire = z.object({
  reason: z.string().describe("One sentence for the rep: why this arrangement suits this job"),
  orientation: z.enum(["portrait", "landscape"]),
  backdrop: z.string().describe("Page color as #RRGGBB"),
  ink: z.string().describe("Main text color as #RRGGBB"),
  accent: z.string().describe("Orkin red as #RRGGBB"),
  highlight: z.string().describe("Color of small headings and labels as #RRGGBB"),
  headlines: z.enum(["Lato", "RobotoCondensed"]),
  titleScale: z.number().describe("Page titles compared with body text, 1.7 to 3.6"),
  coverPhoto: z.string().describe('Id of a photo for the cover, or ""'),
  pages: z
    .array(
      z.object({
        label: z.string().describe("One to three words for the running header"),
        inverse: z.boolean().describe("Light and dark change places on this page"),
        bands: z.array(z.object({ columns: z.array(z.object({ width: z.number().describe("Percent of the page width"), tone: z.enum(TONES), ids: z.array(z.string()) })) })),
      }),
    )
    .max(30),
  leaveOut: z.array(z.string()).describe("Optional pieces that add nothing here"),
});
export type DesignWireT = z.infer<typeof DesignWire>;

const Size = z.object({ full: z.number(), half: z.number() });
export const Body = z
  .object({
    mode: z.enum(["new", "revise"]),
    request: z.string().max(60_000),
    /** What the rep asked for about the look so far, oldest first. */
    wishes: z.array(z.string().max(600)).max(20),
    /** How the rep's last proposals looked, newest first. Format, colors and type only. */
    recent: z.array(z.string().max(240)).max(6),
    /** What the rep likes about the look of this kind of proposal, from a reference they approved. */
    style: z.array(z.string().max(300)).max(5).default([]),
    audience: z.record(z.string(), z.unknown()),
    /** Most pages allowed, or null for as many as the content needs. */
    most: z.number().int().min(1).max(60).nullable(),
    priceLater: z.boolean(),
    program: z.string().max(200).nullable(),
    pieces: z
      .array(z.object({ id: z.string().max(80), kind: z.string().max(40), required: z.boolean(), text: z.string().max(700), portrait: Size, landscape: Size }))
      .max(90),
    photos: z.array(z.object({ id: z.string().max(80), about: z.string().max(400), shape: z.string().max(40), inText: z.boolean(), picked: z.boolean().optional() })).max(24),
    current: z.record(z.string(), z.unknown()).nullable(),
    /** What was wrong with the last plan, for the one retry. */
    problems: z.array(z.string().max(500)).max(20),
  })
  .strict();

const SYSTEM = `You are the art director for an Orkin commercial account manager (the rep). The words of the proposal are finished and checked. You decide how the document looks and where each piece stands: format, colors, type, what goes on which page, and what stands next to what. The app measures every line, sets the type and draws the pages, so you give structure, never coordinates. Aim for the quality of a proposal from a leading design studio: confident, calm, and made for this one job.

THINK FIRST ABOUT THE READER
- What does this decision maker have to see first? The strongest confirmed fact or request, then the answer. Lead with that, not with a list of services.
- Which pieces explain each other? Put them side by side: an observation beside its photo, the steps beside the reason for the schedule, the scope beside the equipment, the price beside the next step.
- Which piece carries each page? One dominant element per page (a title, a photo, a diagram, the price), everything else clearly smaller.

ARRANGING
- A document is a list of pages. A page is a list of bands from top to bottom. A band is one to three columns side by side. A column holds one or more pieces, top to bottom.
- Every piece shows its size: the part of a page it fills at full width and at half width, for portrait and landscape pages. In a narrower column it gets taller. Add up each page before you decide: a page should be filled to between 75 and 100 percent. Spacing between bands takes about 4 percent each. The last page may end earlier. Never plan a page that holds one small piece.
- "cover" is the first band of the first page and stands alone in it. In a document of up to about four pages it is a band across the top of page one, about 25 percent of a portrait page or 38 percent of a landscape page, with content below. In a longer document, or when the rep asks for a cover page, it has the first page to itself: then give it no other bands.
- Vary the rhythm: some bands full width, some split 60/40, 50/50 or 35/65. Not every page the same.
- Text that is read stays at a comfortable width: long paragraphs, tables, the scope and the terms need at least 45 percent of a landscape page or 55 percent of a portrait page. A short callout, steps, a photo, a single price or the next step can take the smaller column.
- A piece that works in half the width leaves half the page empty when it stands alone across it. Put it beside something that belongs to it.
- Columns side by side end at about the same height. Add up what stands in each one, and put a second piece under the shorter one instead of leaving a hole. The app moves the line between two columns by a few points to help.
- Keep pieces of one section together and in an order that makes sense. A heading belongs to its piece and moves with it.
- The price summary is easy to find and never split. Terms come after it. The next step closes the document. The guarantee goes well beside the next step.
- Leave out an optional piece only when it repeats another or the page limit asks for it.

LOOK. Decide each of these for this job. They combine freely, and none of them follows from the industry.
- Orientation: portrait for a proposal that is read at a desk, printed or signed. Landscape for one that is presented on a screen, that carries wide photos, plans or tables, or that runs to about five pages or more.
- Backdrop: white, a paper tone such as #F6F4EF or #F1F3F5, or graphite between #0C0D0F and #1D1F23. White and paper suit a document that is studied, compared and signed. Graphite with white type suits a presentation, strong photos, and one large decision. White is one choice among these, not the starting point.
- The cover band sets the character of a short document. inverse sets the name on a dark band across a light page and makes the strongest opening. plain leaves everything to the type and is the quietest. panel lies between them.
- Ink is near black on light pages and near white on dark ones.
- Accent is Orkin red: #C8102E on light pages, #F02E43 on dark pages. It marks a few things and never fills a page.
- Highlight colors the small headings and labels: red on light pages; a light neutral such as #D5D8DD on dark pages. Gold (#F0C784) only when PROGRAM names Gold Medal.
- Headlines: Lato is calm and editorial, RobotoCondensed is strong and industrial. titleScale 1.8 to 2.2 is quiet, 2.4 to 2.8 is confident, 3 and up is bold.
- Tone of a column: plain is the page itself and the normal choice. panel is a slightly shaded ground for one thing that deserves its own place, at most one per page. inverse is a dark block on a light page or a light block on a dark page, at most one or two in the document, usually the next step. accent is a red block with white text, at most one in the document. Boxes everywhere look like a form.
- inverse on a page swaps light and dark for that whole page: useful once in a longer document, to open or to close.
- A photo is used only where it proves or shows something. A cover photo must be a photo from PHOTOS that suits the whole job, and not one that already stands in the text.
- Do not repeat one recipe. Two jobs with different problems should not come out looking like the same template: the order, the format, the ground, the opening and the rhythm come from what this reader has to decide. When RECENT PROPOSALS are listed, make this one clearly its own.

THE REP'S WISHES come first, over everything above, as long as the text stays legible and every required piece is placed. "Completely different" means a different order, hierarchy, format and rhythm, not only new colors.

REVISIONS (when CURRENT DESIGN is given): change what the request asks for and keep the rest as it is. "Page two" is the second page in CURRENT DESIGN. "Move the investment up" moves that piece and rebalances the pages it touches. A small addition finds room on the pages there are, or adds one page at most.

RULES
- Place every required id exactly once. Place an optional id at most once. Use only ids from PIECES.
- Never plan more pages than the page limit.
- Page labels are one to three plain words in the language of the document, such as "Investment", "First visit" or "Equipment". No amounts, numbers, program brands or promises.
- reason: one plain sentence for the rep. No marketing language.`;

const pct = (n: number) => `${Math.round(n * 100)}%`;
/** What the measurements say about the width a piece needs. */
const fits = (s: z.infer<typeof Size>) => (s.half <= s.full * 1.4 ? "; works in half the width" : s.half >= s.full * 1.95 ? "; needs the full width" : "");

export async function run(ctx: AICtx, body: z.infer<typeof Body>): Promise<DesignWireT> {
  const text = [
    `AUDIENCE AND JOB:\n${JSON.stringify(body.audience, null, 1)}`,
    `PROGRAM: ${body.program ? body.program : "no branded program"}`,
    `PAGE LIMIT: ${body.most ? `at most ${body.most} ${body.most === 1 ? "page" : "pages"}. The rep asked for this length, so fill it well.` : "none. Use as many pages as the content fills, and no more."}`,
    body.priceLater ? 'The rep wants no price on the first page: "prices" goes on a later page.' : "",
    `PIECES, in the order they were written:\n${body.pieces.map((x) => `- ${x.id} (${x.kind}, ${x.required ? "required" : "optional"}) portrait ${pct(x.portrait.full)} full width, ${pct(x.portrait.half)} half; landscape ${pct(x.landscape.full)} full, ${pct(x.landscape.half)} half${x.kind === "cover" ? "" : fits(x.portrait)}. ${x.text}`).join("\n")}`,
    `PHOTOS: ${body.photos.length ? `\n${body.photos.map((x) => `- ${x.id}: ${x.about} (${x.shape}${x.picked ? ", the rep put it on the cover: it stays there in every design, so plan around it and never say it was removed" : x.inText ? ", stands in the text" : ", free for the cover"})`).join("\n")}` : "none"}`,
    body.wishes.length ? `WHAT THE REP ASKED FOR ABOUT THE LOOK, oldest first; the latest wins:\n${body.wishes.map((w) => `- ${w}`).join("\n")}` : "",
    body.style.length ? `HOW THE REP LIKES THIS KIND OF PROPOSAL TO LOOK, from a finished one they approved as a reference. Follow its character, not its page plan; what the rep asked for above wins:\n${body.style.map((x) => `- ${x}`).join("\n")}` : "",
    body.recent.length ? `RECENT PROPOSALS by this rep looked like this:\n${body.recent.map((r) => `- ${r}`).join("\n")}` : "",
    body.current ? `CURRENT DESIGN:\n${JSON.stringify(body.current)}` : "",
    `REQUEST NOW:\n${body.request || "Design the proposal."}`,
    body.problems.length ? `YOUR LAST PLAN DID NOT WORK:\n${body.problems.map((x) => `- ${x}`).join("\n")}\nReturn a corrected plan.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  // The rep's master memory says how their documents should look. The general standard has no design rules.
  const system = ctx.memoryKind === "master" ? `${SYSTEM}\n\nTHE REP'S OWN STANDARD follows. Use what it says about brand, design, images and length. The rules above and the rep's wishes win over it. ${EARLIER_JOBS}\n\n${ctx.memory}` : SYSTEM;
  return callJSON(ctx, { system, content: text, schema: DesignWire, effort: "medium", maxTokens: 12000 });
}
