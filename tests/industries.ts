import type { FactsT } from "../src/lib/ai/tasks/compose";
import type { z } from "zod";
import type { Out as ExtractOut } from "../src/lib/ai/tasks/extract";
import type { BlockWireT, StoryOutput } from "../src/lib/ai/tasks/story";
import { detail, facts, nothing, paragraph, price, program, stations, term, words } from "./claude";

/**
 * Prepared answers for the conversations G to M in scripts/live/scenarios.mjs, so the test runner and
 * the app can be rehearsed without a call to Claude. Everything in here is made up.
 */
export interface Industry {
  is: RegExp;
  facts: FactsT;
  words: StoryOutput;
  edits: { say: RegExp; facts: (sent: string) => FactsT; words?: (blocks: BlockWireT[]) => BlockWireT[] }[];
}

const card = (programId: string, title: string, ...bullets: string[]) => ({ program: programId, title, bullets });
const scope = (...cards: ReturnType<typeof card>[]) => ({ kind: "scope" as const, id: "", priority: 1 as const, cards });
const swap = (from: RegExp, to: string) => (blocks: BlockWireT[]) => JSON.parse(JSON.stringify(blocks).replace(new RegExp(from.source, "gi"), to)) as BlockWireT[];
const idOf = (sent: string, kind: string, programId = "p0") => new RegExp(`"id": "([^"]+)",\\s*"program": "${programId}",\\s*"kind": "${kind}"`).exec(sent)?.[1] ?? "";
const adds = (text: string) => (blocks: BlockWireT[]) => blocks.map((b, i) => (i === blocks.findIndex((x) => x.kind === "paragraph") ? { ...b, text: `${b.text} ${text}` } : b));

const G: Industry = {
  is: /packaging plant/i,
  facts: facts({
    details: [detail("property_type", "Packaging plant"), detail("audience", "Quality manager", "Quality manager reported mice near receiving")],
    facility: "large_industrial",
    findings: ["Mice were reported near receiving."],
    programs: [program({ name: "Rodent Management Program", frequency: "twice_monthly", quote: "Twice a month" })],
    devices: [stations({ kind: "other", name: "Inside monitor", location: "interior", quantity: 16, quote: "16 inside monitors" }), stations({ quantity: 20, quote: "20 outside stations" })],
    prices: [price("per_visit", 205, "Twice a month at $205 a visit"), price("equipment_once", 900, "Equipment $900", { label: "Equipment" })],
    title: "Gold Medal Rodent Program",
  }),
  words: words([
    paragraph("Your quality manager reported mice near receiving. The first visit starts there: the interior monitors closest to receiving are read before the rest of the route, and the exterior stations follow."),
    { kind: "steps", id: "", priority: 2, title: "What each visit covers", items: [{ title: "Receiving first", body: "The monitors nearest receiving are read before anything else, so a change there is seen at once." }, { title: "Then the exterior", body: "Every exterior station is opened, checked and secured." }, { title: "Then the visit log", body: "You get a visit log after each visit with what was checked, what was found and what the site still has to fix." }] },
    scope(card("p0", "Rodent service", "Read every interior monitor and record captures by location.", "Open and check each exterior station and replace bait where it was taken.")),
    { kind: "callout", id: "", priority: 2, title: "Why twice a month", text: "Pallets arrive at receiving every day. Two visits a month show whether the reports there are rising or falling before a small problem settles in.", emphasis: "" },
  ], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Interior and exterior rodent service", tagline: "Rodent control that starts at receiving" } }),
  edits: [
    { say: /add one fly light/i, facts: (t) => facts({ reply: "Added the fly light and changed the rate.", wording: "some", devices: [stations({ kind: "insect_light_trap", name: "Fly light", location: "interior", status: "new", quantity: 1, quote: "add one fly light" })], prices: [price("equipment_once", 290, "one fly light $290 for equipment", { label: "Fly light" }), price("per_visit", 185, "make service $185 per visit", { id: idOf(t, "per_visit") })], terms: [term("no_totals", "DO NOT do any totals")] }), words: adds("The new fly light is read at every visit too.") },
    { say: /elaborate/i, facts: () => nothing("I added detail on rodent control.", { wording: "some" }), words: (b) => [...b, { ...(b.find((x) => x.kind === "callout") as BlockWireT), id: "", title: "How mice use receiving", text: "Mice follow walls and stacked pallets rather than open floor. That is why the monitors stand along the edges, and why pallets stored a hand's width from the wall make every check more useful." }] },
  ],
};

const H: Industry = {
  is: /solar site/i,
  facts: facts({
    details: [detail("property_type", "Solar site"), detail("audience", "Ownership", "Explain it to ownership")],
    facility: "exterior_only",
    programs: [program({ frequency: "twice_monthly", quote: "Two visits per month" })],
    devices: [stations({ status: "existing", quantity: 104, perVisit: 52, quote: "104 existing stations", perVisitQuote: "52 each visit, other half next visit" })],
    prices: [price("per_visit", 390, "$390 each visit"), price("first_service", 0, "No setup")],
  }),
  words: words([
    paragraph("The 104 stations already on site are checked in two halves: 52 at the first visit each month and the other 52 at the second. Every station is seen once a month, and nobody walks the whole array twice."),
    { kind: "callout", id: "", priority: 2, title: "What ownership gets", text: "One record that shows when each station was last checked and what was found there. It tells you where activity rises before it reaches cables or enclosures.", emphasis: "" },
    { kind: "steps", id: "", priority: 2, title: "How a month runs", items: [{ title: "First visit", body: "The first group is opened, read and secured, starting at the rows where bait was last taken." }, { title: "Second visit", body: "The other group gets the same check, so the month ends with a complete picture." }, { title: "After each visit", body: "Findings are written up by station, with anything the site has to clear, such as tall grass around a station." }] },
    scope(card("p0", "Station service", "Open each station that is due, record activity and replace bait where it was taken.", "Secure each station and report any that are damaged or blocked.")),
  ], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Exterior station service", tagline: "Rodent control across the solar site" } }),
  edits: [
    { say: /two pages/i, facts: () => nothing("Two pages, with the price on page two.", { length: "two_page", wording: "some", terms: [term("price_after_page_one", "No price on page one"), term("look", "White background, black text, Orkin red, no fancy illustrations", { text: "White background, black text, Orkin red, no fancy illustrations" })] }) },
    { say: /change 52 to 54/i, facts: () => nothing("Changed it to 54 per visit.", { devices: [stations({ id: "d0", status: "existing", quantity: 104, perVisit: 54, quote: "", perVisitQuote: "Change 52 to 54 per visit" })] }) },
  ],
};

const I: Industry = {
  is: /\b(?:restaurant|distribution warehouse)\b/i,
  facts: facts({
    details: [detail("property_type", "Restaurant")],
    facility: "restaurant",
    programs: [program({ id: "p0", name: "Interior Pest Service", services: ["general_pest"], frequency: "weekly", quote: "Weekly interior" }), program({ id: "p1", name: "Exterior Service", services: ["general_pest"], frequency: "monthly", quote: "Exterior once a month included" })],
    prices: [price("per_visit", 145, "Weekly interior $145 per visit"), price("per_visit", 0, "Exterior once a month included", { program: "p1" })],
    terms: [term("promise", "Web removal on initial only", { text: "Web removal is part of the first visit only." })],
  }),
  words: words([
    paragraph("We service the inside of the restaurant every week and the outside once a month. The first visit also takes down the webs around doors and lights."),
    { kind: "callout", id: "", priority: 2, title: "Why the inside comes weekly", text: "Deliveries, drains and warm equipment give insects a new chance every day in a restaurant kitchen. A weekly check finds a problem while it is still in one spot.", emphasis: "" },
    scope(card("p0", "Interior service", "Inspect the kitchen, the bar and the storage areas and treat where activity is found.", "Take down webs at the first visit."), card("p1", "Exterior service", "Inspect doors, the waste area and the building perimeter.")),
    { kind: "steps", id: "", priority: 2, title: "What you see from us", items: [{ title: "A set day", body: "The interior visit comes on the same weekday, outside your busy hours." }, { title: "A visit log", body: "The visit log says what was checked, what was found and what the site still has to fix." }] },
  ], { hero: { eyebrow: "COMMERCIAL PEST CONTROL", subtitle: "Interior and exterior pest service", tagline: "Pest control for the restaurant" } }),
  edits: [{ say: /distribution warehouse/i, facts: () => nothing("It is written for a distribution warehouse now.", { details: [detail("property_type", "Distribution warehouse", "a distribution warehouse")], facility: "warehouse", wording: "all" }), words: (b) => swap(/the kitchen, the bar/, "the docks, the offices")(swap(/in a restaurant kitchen/, "in a busy warehouse")(swap(/the restaurant/, "the warehouse")(b))) }],
};

const J: Industry = {
  is: /\bclinic\b/i,
  facts: facts({
    details: [detail("property_type", "Clinic and warehouse")],
    facility: "campus",
    programs: [program({ id: "p0", name: "Clinic Exterior Service", services: ["exterior_pest"], frequency: "monthly", quote: "Same monthly exterior service" }), program({ id: "p1", name: "Warehouse Exterior Service", services: ["exterior_pest"], frequency: "monthly", quote: "Same monthly exterior service" })],
    prices: [price("per_month", 260, "$260 per month at each", { program: "p0" }), price("per_month", 260, "$260 per month at each", { program: "p1" })],
    terms: [term("no_totals", "No all location total")],
  }),
  words: words([
    paragraph("Both buildings get the same exterior service once a month. The clinic is visited before patients arrive, and the warehouse while the dock doors are open and can be checked from both sides."),
    scope(card("p0", "Clinic", "Inspect entrances, windows and the building perimeter.", "Treat exterior areas where activity is found."), card("p1", "Warehouse", "Inspect dock doors and the building perimeter.", "Treat exterior areas where activity is found.")),
    { kind: "checks", id: "", priority: 2, title: "What differs between the two", items: [{ title: "At the clinic", body: "The visit is agreed with the front desk, and entrances stay usable the whole time." }, { title: "At the warehouse", body: "Dock seals and door gaps are looked at first, because that is where the building meets the outside." }] },
    { kind: "callout", id: "", priority: 2, title: "One contact, two records", text: "Each location gets its own report after the visit, so a finding at one never hides in the notes of the other.", emphasis: "" },
  ], { hero: { eyebrow: "COMMERCIAL PEST CONTROL", subtitle: "Exterior service for two locations", tagline: "Exterior pest control for the clinic and the warehouse" } }),
  edits: [
    { say: /make page two shorter/i, facts: () => nothing("Shortened page two.", { wording: "some", terms: [term("agreement_last", "put the agreement last")] }), words: swap(/ so a finding at one never hides in the notes of the other/, "") },
    { say: /put this agreement last/i, facts: () => nothing("Done.", { terms: [term("agreement_last", "Put this agreement last")] }) },
  ],
};

const K: Industry = {
  is: /willow bend/i,
  facts: facts({
    details: [detail("customer", "Willow Bend Foods"), detail("city", "Dayton"), detail("state", "OH", "Ohio"), detail("property_type", "Food production plant", "a food production plant"), detail("audience", "Plant manager", "The plant manager decides")],
    facility: "large_industrial",
    findings: ["Mice were reported at the dock door in Bay 3."],
    programs: [program({ id: "p0", name: "Interior Service", frequency: "visits_per_month", visits: 4, quote: "Interior service four times a month" }), program({ id: "p1", name: "Exterior Service", services: ["exterior_baiting"], frequency: "monthly", quote: "Exterior service once a month" })],
    devices: [stations({ program: "p0", kind: "tin_cat", name: "Interior traps", location: "interior", quantity: 28, quote: "28 interior traps" }), stations({ program: "p1", quantity: 22, quote: "22 exterior stations" }), stations({ program: "p0", kind: "insect_light_trap", name: "Fly light", location: "interior", quantity: 4, quote: "4 fly lights" })],
    prices: [price("per_visit", 355, "Interior service four times a month at $355 per visit"), price("per_visit", 260, "Exterior service once a month at $260", { program: "p1" }), price("equipment_once", 1090, "Equipment is $1,090", { label: "Equipment", program: "p0" }), price("equipment_each", 620, "three new fly lights at $620 each", { label: "Fly lights", program: "p0" }), price("equipment_once", 275, "a $275 sconce", { label: "Decorative sconce", program: "p0" })],
    terms: [term("installation_included", "installation included"), term("timing", "during one of those visits", { text: "Exterior service is done during one of the four monthly interior visits." }), term("show_totals", "Show the monthly total", { text: "monthly" }), term("show_totals", "the total due at installation", { text: "one-time" }), term("reporting", "InSite reporting", { text: "Findings are recorded in Orkin InSite." })],
    guarantee: "include",
  }),
  words: words([
    paragraph("Mice were reported at the dock door in Bay 3. The first visit starts at that door: we check the gap under it, the traps on both sides and the pallets stored next to it, and write down what we find."),
    { kind: "callout", id: "", priority: 1, title: "Why four visits a month", text: "Product and packaging come through Bay 3 every day. With a check every week, a trap that catches something is read within days, not at the end of the month.", emphasis: "" },
    scope(card("p0", "Interior service", "Check every interior trap and record captures by location.", "Clean and read each fly light."), card("p1", "Exterior service", "Open and check each exterior station during one of the interior visits.")),
    { kind: "steps", id: "", priority: 2, title: "How the first month runs", items: [{ title: "Installation", body: "Traps, stations and fly lights are placed and numbered, starting at the dock." }, { title: "First readings", body: "The devices around the dock door are read first at every visit." }, { title: "A look at the pattern", body: "After four weeks the readings in Orkin InSite® show whether activity stays at the door or has moved further in." }] },
    { kind: "checks", id: "", priority: 2, title: "What helps the program work", items: [{ title: "Close the gap", body: "A door sweep or seal at the reported door keeps the next mouse out." }, { title: "Leave a line of sight", body: "Pallets a hand's width from the wall let the technician reach every trap." }] },
  ], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Interior and exterior rodent service", tagline: "Rodent control that starts at the dock" } }),
  edits: [
    { say: /move the issue to bay 2/i, facts: (t) => nothing("Moved it to Bay 2, changed the interior price and shortened the explanation.", { findings: ["Mice were reported at the dock door in Bay 2."], prices: [price("per_visit", 370, "make interior service $370 per visit", { id: idOf(t, "per_visit") })], wording: "some" }), words: (b) => swap(/ and the pallets stored next to it, and write down what we find/, "")(swap(/bay 3/, "Bay 2")(b)) },
    { say: /completely different design/i, facts: () => nothing("A new, white design without photos.", { terms: [term("look", "Completely different design: white background, editorial", { text: "completely different: white background, editorial" }), term("no_photos", "no photos")] }) },
    { say: /on page two/i, facts: () => nothing("Shortened the first section on page two.", { wording: "some" }), words: (b) => b.map((x) => (x.kind === "checks" && /helps/.test(x.title) ? { ...x, items: x.items.map((i, k) => (k ? i : { ...i, body: "A door sweep keeps the next mouse out." })) } : x)) },
  ],
};

const L: Industry = {
  is: /northern great lakes/i,
  facts: facts({
    details: [detail("customer", "Northern Great Lakes Regional Produce Storage and Distribution Cooperative"), detail("city", "Grand Rapids"), detail("state", "MI"), detail("property_type", "Produce warehouse", "Produce Storage and Distribution")],
    facility: "warehouse",
    findings: ["A mouse was reported seen along the north wall.", "Six gaps along the north wall need sealing."],
    programs: [program({ name: "Gap Sealing at the North Wall", services: ["rodent"], frequency: "one_time", quote: "One-time job" })],
    prices: [price("whole_job", 1350, "$1,350 for the whole job"), price("option", 185, "$185 if they want it", { label: "Door sweep for the back door" })],
    terms: [term("no_recurring_service", "One-time job"), term("equipment_included", "materials included", { text: "Materials are included in the job price." }), term("no_photos", "No photos")],
    title: "Gap Sealing at the North Wall",
    length: "one_page",
  }),
  words: words([
    paragraph("A mouse was seen along the north wall. We will close the six gaps there in one job, so that wall no longer offers a way in."),
    scope(card("p0", "Sealing the north wall", "Close all six gaps along the north wall.", "Check each repair before we leave.")),
    { kind: "steps", id: "", priority: 2, title: "How the job runs", items: [{ title: "Find", body: "We confirm the six gaps with your contact and look at the wall between them." }, { title: "Seal", body: "Each gap is closed with material a mouse cannot chew through." }, { title: "Check", body: "We go over every repair and tell you what we saw along the wall." }] },
  ], { hero: { eyebrow: "COMMERCIAL PEST CONTROL", subtitle: "One-time gap sealing", tagline: "Closing the gap at the north wall" } }),
  edits: [{ say: /they want the door sweep/i, facts: () => nothing("The door sweep is part of the job now.", { prices: [price("extra_once", 185, "a door sweep for the back door, $185", { id: "option_0", label: "Door sweep for the back door" })], wording: "some" }), words: (b) => b.map((x) => (x.kind === "scope" ? { ...x, cards: x.cards.map((c) => ({ ...c, bullets: [...c.bullets, "Fit a door sweep at the back door."] })) } : x)) }],
};

const M: Industry = {
  is: /city of fairmont/i,
  facts: facts({
    details: [detail("customer", "City of Fairmont Public Works"), detail("site_name", "Transit garage", "transit garage"), detail("property_type", "municipal transit garage", "transit garage")],
    facility: "government",
    programs: [program({ frequency: "monthly", quote: "serviced monthly" })],
    devices: [stations({ quantity: 40, quote: "40 exterior stations" })],
    prices: [price("per_month", 325, "$325 per month"), price("option", 95, "$95 per month", { label: "Alternate 1: 12 interior traps, per month" })],
    terms: [term("timing", "Service only on weekdays between 6 and 10 a.m.", { text: "Service takes place on weekdays between 6 and 10 a.m." })],
    questions: ["The city requires a copy of the state pesticide license, and it isn't attached yet. Can you add it before this goes out?"],
  }),
  words: words([
    paragraph("This bid covers rodent service at the transit garage in the order the city asked for: scope, schedule, pricing and reporting."),
    { kind: "heading", id: "", priority: 1, title: "Scope of work", accent: "", lead: "" },
    scope(card("p0", "Base bid", "Open and check each of the 40 exterior stations.", "Replace bait where it was taken and secure the station.")),
    { kind: "heading", id: "", priority: 1, title: "Service schedule", accent: "", lead: "" },
    paragraph("Service takes place once a month, on a weekday between 6 and 10 a.m., before most buses return to the garage."),
    { kind: "heading", id: "", priority: 1, title: "Reporting", accent: "", lead: "" },
    paragraph("After each visit the city receives a written report with the stations that were checked, what was found and any station that could not be reached."),
  ], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Exterior station service", tagline: "Rodent service for the transit garage" } }),
  edits: [],
};

/** The job that is written in the style of an approved past proposal. */
const N: Industry = {
  is: /cobalt ridge/i,
  facts: facts({
    details: [detail("customer", "Cobalt Ridge Distribution"), detail("city", "Toledo"), detail("property_type", "Distribution center", "Distribution"), detail("audience", "Warehouse manager", "the warehouse manager")],
    facility: "warehouse",
    programs: [program({ name: "Exterior Rodent Service", frequency: "monthly", quote: "all checked every month" })],
    devices: [stations({ status: "existing", quantity: 40, quote: "40 existing exterior stations" })],
    findings: ["Drivers reported mice by dock 5."],
    prices: [price("per_visit", 240, "$240 per visit")],
  }),
  words: words([
    paragraph("Drivers reported mice by dock 5. We start there each month and follow the wall, so the first thing we read is the station closest to that report."),
    scope(card("p0", "Exterior service", "Start at the station closest to dock 5.", "Replace bait where it was taken.")),
    { kind: "callout", id: "", priority: 2, title: "Why once a month", text: "A monthly check shows whether feeding near dock 5 is rising or falling before it reaches the building.", emphasis: "" },
  ], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Exterior station service", tagline: "Rodent control along the docks" } }),
  edits: [],
};

/** What a past proposal teaches. Two lines carry a fact and a promise on purpose: the app has to take them out. */
export const PAST_STYLE = {
  industry: "Warehouse, distribution center",
  job: "Rodent control, exterior stations",
  outline: ["Opens with the reported problem and where it was seen", "Explains the route from the first stop onward", "Says what the first month will show", "Names what the customer takes care of", "Gives the contact, Casey Morgan", "Ends with the price and one next step"],
  pacing: "Short sections that get to the point in two sentences. The price comes near the end.",
  sentences: ["[Who] reported [what] near [place].", "By [visit] we know whether [activity] is falling.", "We return within 24 hours at no charge."],
  look: ["Short headings that name a place or a decision"],
};

const sure = <T>(value: T, evidence: string) => ({ value, confidence: "high" as const, evidence });
/** What Claude reads in papers/past-proposal.txt. */
export const PAST_READ: z.infer<typeof ExtractOut> = {
  customer: sure("Harrow Lane Storage", "Prepared for Harrow Lane Storage"),
  propertyName: sure("Building C", "88 Tamsin Court, Building C"),
  address: sure("88 Tamsin Court", "88 Tamsin Court"),
  contact: sure("Casey Morgan", "Casey Morgan is our contact"),
  serviceScope: ["Inspect 34 stations around Building C at every visit"],
  frequencies: [{ program: "Rodent service", frequency: "Twice a month", evidence: "34 stations, twice a month" }],
  equipment: [{ name: "Exterior rodent station", quantity: 34, unitPrice: null, evidence: "We inspect 34 stations", confidence: "high" }],
  charges: [{ label: "Rodent service", kind: "recurring", amount: "$612", basis: "per visit", evidence: "$612 per visit", confidence: "high" }],
  contractDuration: { value: null, confidence: "low", evidence: "" },
  exclusions: [],
  guarantees: ["Return within 24 hours at no charge"],
  customerResponsibilities: ["Repair the seal at door 9"],
  notes: [],
};

/** Which conversation a request belongs to. K before G: a plant that packs food is not the packaging plant. */
/** The made-up job of the one-tap check in Settings. */
const TRIAL: Industry = {
  is: /maple court/i,
  facts: facts({
    details: [detail("customer", "Maple Court Storage"), detail("city", "Lansing"), detail("state", "MI", "Michigan"), detail("property_type", "Warehouse", "a warehouse")],
    facility: "warehouse",
    programs: [program({ name: "Exterior Rodent Service", frequency: "monthly", quote: "Check them once a month" })],
    devices: [stations({ status: "existing", quantity: 24, quote: "24 existing exterior rodent stations" })],
    prices: [price("per_visit", 180, "at $180 per visit"), price("first_service", 0, "No initial charge")],
  }),
  words: words([
    paragraph("Maple Court Storage keeps goods for other companies, so the outside of the building is the first line. Once a month we open and check the 24 stations along it and write down what we find."),
    scope(card("p0", "Exterior service", "Open and check each station.", "Replace bait where it was taken.")),
    { kind: "callout", id: "", priority: 2, title: "Why once a month", text: "A monthly check shows a change along the outside wall before it reaches the units.", emphasis: "" },
  ], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Exterior station service", tagline: "Rodent control around the storage building" } }),
  edits: [{ say: /make it \$195/i, facts: (t) => facts({ reply: "Changed the price and shortened the opening.", wording: "some", prices: [price("per_visit", 195, "Make it $195 per visit", { id: idOf(t, "per_visit") })] }), words: swap(/Maple Court Storage keeps goods for other companies, so the outside of the building is the first line\. /, "") }],
};

export const industry = (sent: string) => [TRIAL, N, K, L, M, H, J, I, G].find((x) => x.is.test(sent)) ?? null;
