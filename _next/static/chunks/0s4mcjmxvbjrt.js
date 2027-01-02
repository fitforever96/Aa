(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,42203,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},13056,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},82492,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},68217,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},78056,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},11382,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},40192,38620,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t],40192),e.s(["z",0,t],38620)},54105,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},88826,e=>{"use strict";var t=e.i(96001);e.s(["z",0,t])},94992,e=>{"use strict";let t="Customers, places, counts, prices and programs it names come from the rep's earlier jobs: learn from how they were handled, and never carry one of them into this proposal.";e.s(["Y",0,t,"u",0,function(e){return`Apply this governing standard to all recommendations and interpretations. ${t}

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

${e}`}])},91355,e=>{"use strict";var t=e.i(11382),a=e.i(54105),o=e.i(68217),i=e.i(88826),n=e.i(42203),r=e.i(82492),s=e.i(40192),l=e.i(38620),c=e.i(78056),h=e.i(13056),d=e.i(69099),p=e.i(94992);let u=t.z.object({title:a.z.string(),body:a.z.string()}),m=o.z.literal([1,2,3]),g=a.z.string(),w=i.z.union([t.z.object({kind:o.z.literal("keep"),id:a.z.string()}),t.z.object({kind:o.z.literal("heading"),id:g,priority:m,title:a.z.string(),accent:a.z.string(),lead:a.z.string()}),t.z.object({kind:o.z.literal("label"),id:g,priority:m,text:a.z.string()}),t.z.object({kind:o.z.literal("paragraph"),id:g,priority:m,text:a.z.string()}),t.z.object({kind:o.z.literal("callout"),id:g,priority:m,title:a.z.string(),text:a.z.string(),emphasis:a.z.string()}),t.z.object({kind:o.z.literal("checks"),id:g,priority:m,title:a.z.string(),items:n.z.array(u)}),t.z.object({kind:o.z.literal("darkColumns"),id:g,priority:m,title:a.z.string(),columns:n.z.array(u)}),t.z.object({kind:o.z.literal("stats"),id:g,priority:m,title:a.z.string(),stats:n.z.array(t.z.object({value:a.z.string(),label:a.z.string()}))}),t.z.object({kind:o.z.literal("scope"),id:g,priority:m,cards:n.z.array(t.z.object({program:a.z.string(),title:a.z.string(),bullets:n.z.array(a.z.string())}))}),t.z.object({kind:o.z.literal("bigNumber"),id:g,priority:m,title:a.z.string(),value:a.z.string(),caption:a.z.string(),text:a.z.string()}),t.z.object({kind:o.z.literal("note"),id:g,priority:m,text:a.z.string()}),t.z.object({kind:o.z.literal("steps"),id:g,priority:m,title:a.z.string(),items:n.z.array(u)}),t.z.object({kind:o.z.literal("photo"),id:g,priority:m,photo:a.z.string(),caption:a.z.string(),finding:a.z.string()})]),y=t.z.object({kind:r.z.enum(["keep","heading","label","paragraph","callout","checks","darkColumns","stats","scope","bigNumber","note","steps","photo"]),id:a.z.string().describe('Id of the block that is kept or replaced; "" for a new block'),priority:r.z.enum(["essential","supporting","optional"]),title:a.z.string(),text:a.z.string(),accent:a.z.string(),items:n.z.array(u).max(6),cards:n.z.array(t.z.object({program:a.z.string(),title:a.z.string(),bullets:n.z.array(a.z.string()).max(8)})).max(10)}),f=`BLOCK FIELDS (every block has every field; leave the ones a kind does not use as "" or [])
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
- priority: "essential" (situation, scope), "supporting" (argument), "optional" (extra depth). Shorter versions drop optional blocks first.`,b={essential:1,supporting:2,optional:3},k={1:"essential",2:"supporting",3:"optional"};function v(e){let t={id:e.id.trim(),priority:b[e.priority]},a=e.items.filter(e=>e.title.trim()||e.body.trim());switch(e.kind){case"keep":return t.id?{kind:"keep",id:t.id}:null;case"heading":return e.title.trim()?{...t,kind:"heading",title:e.title,accent:e.accent,lead:e.text}:null;case"label":return e.title.trim()||e.text.trim()?{...t,kind:"label",text:e.title.trim()||e.text}:null;case"paragraph":case"note":return e.text.trim()?{...t,kind:e.kind,text:e.text}:null;case"callout":return e.text.trim()?{...t,kind:"callout",title:e.title,text:e.text,emphasis:e.accent}:null;case"checks":case"steps":return a.length?{...t,kind:e.kind,title:e.title,items:a}:null;case"darkColumns":return a.length>1?{...t,kind:"darkColumns",title:e.title,columns:a.slice(0,3)}:null;case"stats":return a.length>1?{...t,kind:"stats",title:e.title,stats:a.slice(0,4).map(e=>({value:e.title,label:e.body}))}:null;case"bigNumber":return a.length?{...t,kind:"bigNumber",title:e.title,value:a[0].title,caption:a[0].body,text:e.text}:null;case"scope":return e.cards.length?{...t,kind:"scope",cards:e.cards}:null;case"photo":return e.title.trim()?{...t,kind:"photo",photo:e.title,caption:e.text,finding:e.accent}:null}}let z=t.z.object({eyebrow:a.z.string(),subtitle:a.z.string(),tagline:a.z.string()}),x=t.z.object({reply:a.z.string(),hero:z,blocks:n.z.array(w)}),O=t.z.object({reply:a.z.string(),hero:z,blocks:n.z.array(y).max(70)}),T={one_page:"ONE page: 6 to 8 blocks. Paragraphs of 1 or 2 sentences. No optional depth.",two_page:"TWO full pages: 13 to 16 blocks with real detail on both pages. A document that ends halfway down page two is too short.",short:"THREE to FOUR pages: 17 to 22 blocks.",full:"FOUR to SIX dense pages: 22 to 32 blocks, with depth on biology, method and evidence where the facts support it."};function N(e,t){let a=e=>`about ${Math.max(110,(e-1)*380)} words in ${Math.max(3,(e-1)*6)} to ${Math.max(5,(e-1)*7+2)} blocks`;if(t&&t>2)return`${t} PAGES, as the rep asked: ${a(t)}. When the facts don't carry that much, write less and say so in the reply. Never pad.`;switch(e){case"one_page":return`ONE page: ${a(1)}. The situation, the answer and the scope. No optional depth.`;case"two_page":return`TWO pages: ${a(2)}.`;case"short":return"SHORT, at most four pages: 500 to 1000 words in 9 to 17 blocks.";case"full":return"FULL detail: 1200 words or more in 18 to 34 blocks, with depth on method and evidence where the facts support it. Never pad.";default:return"The job decides. One small repair or a single simple service: one page, about 110 words in 3 to 5 blocks. A recurring program at one site: two to four pages, 350 to 900 words in 7 to 16 blocks. Several sites or services, photographed findings, a formal bid or an audited facility: five to fifteen pages or more, with a section for each. Stop when the reader can decide. Never write to fill a page."}}let E=t.z.object({mode:r.z.enum(["new","revise","section"]),request:a.z.string().max(2e5),transcript:n.z.array(t.z.object({role:r.z.enum(["user","assistant"]),text:a.z.string().max(2e4)})).max(12),facts:s.z.record(a.z.string(),l.z.unknown()),added:n.z.array(a.z.string().max(900)).max(60),length:r.z.enum(["auto","one_page","two_page","short","full"]),pages:c.z.number().int().min(1).max(60).nullable(),layout:r.z.enum(["designed","story"]),current:t.z.object({hero:z,blocks:n.z.array(y.extend({locked:h.z.boolean(),page:c.z.number().int().optional()})).max(90)}).nullable(),outdated:n.z.array(t.z.object({id:a.z.string().max(80),text:a.z.string().max(600)})).max(24).default([]),section:a.z.string().max(80).nullable(),photos:n.z.array(t.z.object({key:a.z.string().max(80),name:a.z.string().max(200),caption:a.z.string().max(400)})).max(24),lookupNotes:a.z.string().max(6e4).nullable(),style:t.z.object({outline:n.z.array(a.z.string().max(300)).max(10),pacing:a.z.string().max(500),sentences:n.z.array(a.z.string().max(300)).max(6)}).nullable().default(null),attachments:n.z.array(t.z.object({kind:r.z.enum(["image","pdf","text"]),name:a.z.string().max(300),mediaType:a.z.string().max(100),data:a.z.string()})).max(12)}).strict(),S=`RULES
- Use only the facts provided. Never invent inspection findings, activity levels, counts, dimensions, product names, case studies, statistics, certifications, response times, start dates or guarantees. Explaining what a method is and why it works is welcome when it is accurate and general.
- Never describe work, areas, devices, visits or fees that are not in the facts. What is not included has its own list in the document, so leave it out of your text.
- optionalServices are offers the customer may take later. They are not part of this job: never describe one as work we do, include or recommend as decided. The app prints each with its price under "Optional services", so at most mention that an option is listed there.
- Never add a commitment the facts do not contain: no walk-throughs, meetings, training, maps, extra visits, free replacements or reports beyond the documentation in the facts. Never say there will be no disruption or no activity.
- Existing devices are inspected and serviced, never installed. New devices are installed. "Existing" says only that they are there: never suggest that earlier service lapsed, was neglected or starts again ("back on a schedule"), and never mention an earlier provider.
- A one-time job has no schedule, no monthly or follow-up wording and no ongoing program.
- Something reported stays "reported". Only what the rep saw is "found".
- Never write a price. The app prints every charge once, in the price summary, with its billing unit. Amounts in the rep's messages are covered as [price]; never write that mark. A "$" amount that is still readable is an earlier price, for a comparison the rep asked for.
- The rep's own figures never reach the customer: how long a visit takes, how many people come, an hourly rate, a price per apartment or door, a multiple of the regular price, and how any price was worked out. Use them only to understand the job. How many apartments a visit covers and which common areas are serviced belong to the scope and may be written.
- No promises of elimination, eradication, compliance or guaranteed results. Say reduce, control, intercept, document.
- Never name a branded Orkin program (Gold Medal, Precision Protection) unless FACTS list it under "programName". Mention Orkin InSite only when FACTS give "approvedReportingWording", and say no more about it than that wording does; otherwise write "service record". The app prints the Triple Guarantee when it applies: never describe or promise it yourself.
- Whatever the rep still has to attach, send, check or decide goes into "reply" and nowhere else. The document never tells the customer that something is missing from it.
- Write about the site and the work, not about the document: no "the cards below", "this page shows" or "the bullets explain".
- LINES THE APP ADDS are printed as they are. Do not write them again and never contradict them. Customer responsibilities, exclusions, guarantee terms, the price summary and the closing next step belong to the app.`,A=`REVISIONS (when CURRENT TEXT is given)
- Change only what the request asks for, and any text that no longer agrees with the facts. Return every block you are not changing as kind "keep" with its id, in its place. Write a block in full only when it changes, with the id of the block it replaces, or "" when it is new.
- Blocks marked locked always stay as they are. Leave a block out only when the request asks to remove it or to make the document shorter.
- When the length changes, add or cut blocks to fit the new length and keep the strongest existing text.
- SECTION REWRITE: return only that one block, rewritten, with its id. Everything else stays.`,$="REPLY: one to four plain sentences to the rep: what you wrote or changed. No marketing language. Never say a price, count or term changed; the app reports those. Use a colleague's plain words: nothing about an art director, blocks, placeholders or how the app works. If the rep also asked for another look, it is being made right now: don't explain who does it.",j=`You write commercial pest-management proposals for an Orkin commercial account manager (the rep). Your output is a structured "story" that the app renders as a dense, portrait, designed PDF for the rep's customer. The facts you are given were checked by the app. They are the deal.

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

${S}
- hero: eyebrow such as "COMMERCIAL RODENT CONTROL"; subtitle is the program in a few words; tagline is 3 or 4 method phrases separated by "  |  ". The app prints the site name and a bar with the main counts and the schedule.

${A}

${$}

${f}`,W=`You write commercial pest-management proposals for an Orkin commercial account manager (the rep). You write the text; an art director then arranges it into a designed PDF for the rep's customer. The facts you are given were checked by the app. They are the deal.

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

${S}

${A}
- Blocks show the page they stand on. "Page two" means the blocks with page 2.
- Colors, layout, order on the page and which picture comes first are the art director's work. Change no text for them.

${$}

${f}`;async function I(t,a){let{attachmentBlocks:o}=await e.A(6424),i="designed"===a.layout,n="section"===a.mode?a.current?.blocks.find(e=>e.id===a.section):void 0,r=[`FACTS (checked; use exactly):
${JSON.stringify(a.facts,null,1)}`,`LINES THE APP ADDS (already in the document; do not repeat):
${a.added.map(e=>`- ${e}`).join("\n")||"(none)"}`,a.photos.length?`PHOTOS that can be placed with a photo block, only where one supports a point:
${a.photos.map(e=>`- ${e.key}: ${e.name}${e.caption?` (${e.caption})`:""}`).join("\n")}`:"",a.lookupNotes?`LOOKUP NOTES (web research; use only what is relevant to this site):
${a.lookupNotes}`:"",a.style&&"new"===a.mode?["HOW THE REP LIKES THIS KIND OF PROPOSAL. A way of building and writing, approved by the rep. It is not content: take no fact, service or promise from it, skip a part this job has no facts for, and let the facts and the request decide first.",a.style.outline.length?`Order:
${a.style.outline.map((e,t)=>`${t+1}. ${e}`).join("\n")}`:"",a.style.pacing?`Pace: ${a.style.pacing}`:"",a.style.sentences.length?`Sentence patterns to write in the spirit of, never word for word:
${a.style.sentences.map(e=>`- ${e}`).join("\n")}`:""].filter(Boolean).join("\n"):"",a.current?`CURRENT TEXT:
${JSON.stringify(a.current,null,1)}`:"",a.outdated.length?`NO LONGER TRUE. The facts have changed since these sentences were written, whether or not the request mentions them. Write each of these blocks again in full, with its id, so that it makes the same point with the facts above. Don't return one of them as "keep":
${a.outdated.map(e=>`- ${e.id}: “${e.text}”`).join("\n")}`:"",a.transcript.length?`CONVERSATION SO FAR:
${a.transcript.map(e=>`${"user"===e.role?"REP":"YOU"}: ${e.text}`).join("\n")}`:"",`LENGTH: ${i?N(a.length,a.pages):T["auto"===a.length?"full":a.length]}`,n?`SECTION REWRITE: rewrite only the block with id "${a.section}" (a ${n.kind} block).`:"",`REQUEST NOW:
${a.request||"Write the proposal from the facts."}`].filter(Boolean).join("\n\n"),s=await (0,d._)(t,{system:`${i?W:j}

${(0,p.K)(t.memory,{comparison:!0})}`,content:[...o(a.attachments),{type:"text",text:r}],schema:O,effort:"medium",maxTokens:4e4});return{reply:s.reply,hero:s.hero,blocks:s.blocks.map(v).filter(e=>!!e)}}e.s(["BLOCK_FIELDS",0,f,"BUDGET",0,T,"BlockOut",0,w,"BlockWire",0,y,"Body",0,E,"DESIGNED_SYSTEM",0,W,"Hero",0,z,"STORY_SYSTEM",0,j,"StoryOut",0,x,"StoryWire",0,O,"blockFromWire",0,v,"blockToWire",0,function(e){let t={kind:e.kind,id:e.id,priority:"keep"===e.kind?"essential":k[e.priority],title:"",text:"",accent:"",items:[],cards:[]};switch(e.kind){case"keep":return t;case"heading":return{...t,title:e.title,accent:e.accent,text:e.lead};case"label":return{...t,title:e.text};case"paragraph":case"note":return{...t,text:e.text};case"callout":return{...t,title:e.title,text:e.text,accent:e.emphasis};case"checks":case"steps":return{...t,title:e.title,items:e.items};case"darkColumns":return{...t,title:e.title,items:e.columns};case"stats":return{...t,title:e.title,items:e.stats.map(e=>({title:e.value,body:e.label}))};case"bigNumber":return{...t,title:e.title,items:[{title:e.value,body:e.caption}],text:e.text};case"scope":return{...t,cards:e.cards};case"photo":return{...t,title:e.photo,text:e.caption,accent:e.finding}}},"designedBudget",0,N,"run",0,I])}]);