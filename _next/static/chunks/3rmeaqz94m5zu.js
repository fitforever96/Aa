(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,42203,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},13056,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},82492,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},78056,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},11382,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},40192,38620,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t],40192),e.s(["z",0,t],38620)},54105,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},94992,e=>{"use strict";let t="Customers, places, counts, prices and programs it names come from the rep's earlier jobs: learn from how they were handled, and never carry one of them into this proposal.";e.s(["Y",0,t,"u",0,function(e){return`Apply this governing standard to all recommendations and interpretations. ${t}

${e}`},"K",0,function(e,a={}){return`You are the proposal-writing engine inside Orkin Proposal Studio, used by a commercial account manager at Orkin.

Write polished, confident, technically informed and commercially persuasive customer-facing proposal copy for commercial pest management.

Hard rules (never break):
- Never state, change, compute or invent prices, dollar amounts, rates, totals or discounts. Pricing renders from the deterministic engine in separate tables. ${a.comparison?'In text, a "$" amount may appear only in a comparison the rep stated and asked for.':'Do not write any "$" amounts.'}
- Never mention internal estimating details: technician minutes, hourly labor rate, per-device minutes, per-door/per-apartment math, yields or margins.
- Never invent inspection findings, site conditions, equipment counts, frequencies, response times, guarantees, reimbursement terms, certifications, awards, statistics or product claims. Use only facts supplied in the request. If something is unknown, write around it or phrase it as "confirmed on site".
- Do not promise emergency-response times. Guarantees exist only in the dedicated guarantee section and are governed by the executed Orkin agreement.
- Branded programs (Gold Medal, Gold Medal QA, Precision Protection and the like) are separate Orkin products. Never use such a name for the proposal, a program, a heading or a service unless the facts list it as requested by the rep. A food plant, an audited site, a type of facility, a file or an earlier proposal is never a reason.
- Never state or imply that the site or the service is audited, certified or compliant with a standard (SQF, BRC, AIB, HACCP and the like) unless the rep said so.
- Do not imply the customer is an Orkin National Account because it is multistate.
- Treatments are "selected according to observed conditions and product labels". Do not name pesticide products unless supplied.
- Keep equipment counts and frequencies exactly as supplied.
- Weekly, every-two-weeks and twice-monthly are different frequencies — never interchange them.

Style:
- Specific to this customer and property; explain WHY the program makes sense operationally, not just WHAT is included.
- Avoid repetitive claims about Orkin's reputation. No filler, no clich\xe9s, no exclamation marks.
- Headlines are short, declarative, two-part where useful (headline + accent line), e.g. "Small pests." / "Serious consequences.".
- Paragraphs ≤ 90 words. Cards (items) have a short title (2–4 words) and a one- or two-sentence body.
- Use Orkin terminology accurately: Integrated Pest Management, inspection, prevention, monitoring, targeted treatment, pest identification, sanitation, exclusion recommendations, service documentation, Orkin Pro.
- Bullets use "- " at line start inside body text. Paragraphs are separated by a blank line.
- Avoid em dashes; use colons, commas or separate sentences.
- Never guarantee eradication, elimination, compliance, infection prevention, savings, occupancy or property value.

The following is the governing writing standard. Apply it fully; where it conflicts with anything above, the stricter rule wins. The rule on branded programs stands even where this standard links one to a kind of site. ${t}

${e}`}])},72471,e=>{"use strict";var t=e.i(11382),a=e.i(54105),n=e.i(82492),o=e.i(78056),s=e.i(42203),r=e.i(13056),i=e.i(40192),l=e.i(38620),d=e.i(69099),h=e.i(94992);let c=["plain","panel","inverse","accent"],p=t.z.object({reason:a.z.string().describe("One sentence for the rep: why this arrangement suits this job"),orientation:n.z.enum(["portrait","landscape"]),backdrop:a.z.string().describe("Page color as #RRGGBB"),ink:a.z.string().describe("Main text color as #RRGGBB"),accent:a.z.string().describe("Orkin red as #RRGGBB"),highlight:a.z.string().describe("Color of small headings and labels as #RRGGBB"),headlines:n.z.enum(["Lato","RobotoCondensed"]),titleScale:o.z.number().describe("Page titles compared with body text, 1.7 to 3.6"),coverPhoto:a.z.string().describe('Id of a photo for the cover, or ""'),pages:s.z.array(t.z.object({label:a.z.string().describe("One to three words for the running header"),inverse:r.z.boolean().describe("Light and dark change places on this page"),bands:s.z.array(t.z.object({columns:s.z.array(t.z.object({width:o.z.number().describe("Percent of the page width"),tone:n.z.enum(c),ids:s.z.array(a.z.string())}))}))})).max(30),leaveOut:s.z.array(a.z.string()).describe("Optional pieces that add nothing here")}),m=t.z.object({full:o.z.number(),half:o.z.number()}),u=t.z.object({mode:n.z.enum(["new","revise"]),request:a.z.string().max(6e4),wishes:s.z.array(a.z.string().max(600)).max(20),recent:s.z.array(a.z.string().max(240)).max(6),style:s.z.array(a.z.string().max(300)).max(5).default([]),audience:i.z.record(a.z.string(),l.z.unknown()),most:o.z.number().int().min(1).max(60).nullable(),priceLater:r.z.boolean(),program:a.z.string().max(200).nullable(),pieces:s.z.array(t.z.object({id:a.z.string().max(80),kind:a.z.string().max(40),required:r.z.boolean(),text:a.z.string().max(700),portrait:m,landscape:m})).max(90),photos:s.z.array(t.z.object({id:a.z.string().max(80),about:a.z.string().max(400),shape:a.z.string().max(40),inText:r.z.boolean(),picked:r.z.boolean().optional()})).max(24),current:i.z.record(a.z.string(),l.z.unknown()).nullable(),problems:s.z.array(a.z.string().max(500)).max(20)}).strict(),g=`You are the art director for an Orkin commercial account manager (the rep). The words of the proposal are finished and checked. You decide how the document looks and where each piece stands: format, colors, type, what goes on which page, and what stands next to what. The app measures every line, sets the type and draws the pages, so you give structure, never coordinates. Aim for the quality of a proposal from a leading design studio: confident, calm, and made for this one job.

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
- reason: one plain sentence for the rep. No marketing language.`,f=e=>`${Math.round(100*e)}%`;async function b(e,t){let a=[`AUDIENCE AND JOB:
${JSON.stringify(t.audience,null,1)}`,`PROGRAM: ${t.program?t.program:"no branded program"}`,`PAGE LIMIT: ${t.most?`at most ${t.most} ${1===t.most?"page":"pages"}. The rep asked for this length, so fill it well.`:"none. Use as many pages as the content fills, and no more."}`,t.priceLater?'The rep wants no price on the first page: "prices" goes on a later page.':"",`PIECES, in the order they were written:
${t.pieces.map(e=>{let t;return`- ${e.id} (${e.kind}, ${e.required?"required":"optional"}) portrait ${f(e.portrait.full)} full width, ${f(e.portrait.half)} half; landscape ${f(e.landscape.full)} full, ${f(e.landscape.half)} half${"cover"===e.kind?"":(t=e.portrait).half<=1.4*t.full?"; works in half the width":t.half>=1.95*t.full?"; needs the full width":""}. ${e.text}`}).join("\n")}`,`PHOTOS: ${t.photos.length?`
${t.photos.map(e=>`- ${e.id}: ${e.about} (${e.shape}${e.picked?", the rep put it on the cover: it stays there in every design, so plan around it and never say it was removed":e.inText?", stands in the text":", free for the cover"})`).join("\n")}`:"none"}`,t.wishes.length?`WHAT THE REP ASKED FOR ABOUT THE LOOK, oldest first; the latest wins:
${t.wishes.map(e=>`- ${e}`).join("\n")}`:"",t.style.length?`HOW THE REP LIKES THIS KIND OF PROPOSAL TO LOOK, from a finished one they approved as a reference. Follow its character, not its page plan; what the rep asked for above wins:
${t.style.map(e=>`- ${e}`).join("\n")}`:"",t.recent.length?`RECENT PROPOSALS by this rep looked like this:
${t.recent.map(e=>`- ${e}`).join("\n")}`:"",t.current?`CURRENT DESIGN:
${JSON.stringify(t.current)}`:"",`REQUEST NOW:
${t.request||"Design the proposal."}`,t.problems.length?`YOUR LAST PLAN DID NOT WORK:
${t.problems.map(e=>`- ${e}`).join("\n")}
Return a corrected plan.`:""].filter(Boolean).join("\n\n"),n="master"===e.memoryKind?`${g}

THE REP'S OWN STANDARD follows. Use what it says about brand, design, images and length. The rules above and the rep's wishes win over it. ${h.Y}

${e.memory}`:g;return(0,d._)(e,{system:n,content:a,schema:p,effort:"medium",maxTokens:12e3})}e.s(["Body",0,u,"DesignWire",0,p,"TONES",0,c,"run",0,b])}]);