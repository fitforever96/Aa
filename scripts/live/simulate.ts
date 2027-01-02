/**
 * Prepared replies for checking the test runner itself without spending anything.
 * A run that uses this file is always labeled SIMULATED and can never count as a live test.
 *
 *   npx tsx scripts/live/run.mjs --engine=simulated
 */
import { readFileSync } from "node:fs";
import type { z } from "zod";
import type { FactsT } from "../../src/lib/ai/tasks/compose";
import type { LookWireT } from "../../src/lib/ai/tasks/look";
import type { BriefDraft, ScanDraft } from "../../src/lib/field/evidence";
import type { DraftWire, PlaceWire, ReviseWire } from "../../src/lib/ai/tasks/map";
import type { NegotiationReadT } from "../../src/lib/ai/tasks/negotiate";
import type { RepliesT } from "../../src/lib/ai/tasks/reply";
import { blockToWire, type BlockWireT, type StoryOutput } from "../../src/lib/ai/tasks/story";
import { searched, type Finding, type Search } from "../../tests/field-answers";
import { PAST_READ, PAST_STYLE, industry } from "../../tests/industries";
import { detail, facts, factsA, factsB, factsC, factsD, id, nothing, pagesFor, program, paragraph, price, stations, term, words, wordsA, wordsB, wordsC } from "../../tests/claude";

/** The part of a browser page this file uses, so the app does not depend on the test browser. */
interface Route {
  request(): { method(): string; headers(): Record<string, string>; postData(): string | null };
  fulfill(r: { status: number; headers: Record<string, string>; body?: string }): Promise<void>;
}
interface Page {
  route(url: string, handler: (route: Route) => Promise<void>): Promise<unknown>;
}

const GOOD = [["sk", "ant", "api03", "simulated"].join("-"), ["sk", "proj", "simulated"].join("-")];
let n = 0;

const after = (text: string, head: string) => text.split(head).pop() ?? "";
const customer = (text: string) => ["Birch Street", "The Oaks", "Meridian Fold", "Northline", "Alder Creek", "Harbor Point", "Lakeside", "Cedar Falls", "Northfield", "Maple Row", "Birch Hollow", "Brightwater"].find((c) => text.includes(c)) ?? "";

const factsE = facts({
  details: [detail("customer", "Maple Row Foods"), detail("city", "Toledo"), detail("state", "OH"), detail("property_type", "Food production plant", "a food production plant")],
  facility: "large_industrial",
  findings: ["Mice were reported near receiving."],
  programs: [program({ name: "Gold Medal QA Rodent Program", frequency: "weekly", quote: "Weekly service" })],
  devices: [
    stations({ status: "existing", quantity: 24, quote: "24 exterior bait stations", perVisit: 24, perVisitQuote: "all checked at every visit" }),
    stations({ kind: "insect_monitor", name: "Interior glue board", location: "interior", status: "existing", quantity: 18, quote: "18 interior glue boards", perVisit: 18, perVisitQuote: "all checked at every visit" }),
  ],
  prices: [price("per_visit", 310, "$310 per visit"), price("first_service", 0, "no setup fee")],
  terms: [term("agreement_months", "for 12 months", { value: 12 })],
  title: "Gold Medal QA Program for Food Production",
  length: "two_page",
});

const factsR = facts({
  details: [detail("customer", "Alder Creek Distribution"), detail("city", "Toledo"), detail("state", "OH"), detail("property_type", "Distribution warehouse", "a distribution warehouse")],
  facility: "warehouse",
  findings: ["I saw daylight under the door at Dock 4.", "They reported two damaged cartons after overnight deliveries."],
  programs: [program({ name: "Exterior Rodent Monitoring", frequency: "twice_monthly", quote: "twice a month" })],
  devices: [stations({ status: "existing", quantity: 80, perVisit: 40, quote: "the 80 existing exterior bait stations", perVisitQuote: "40 at the first visit and the other 40 at the second" })],
  prices: [price("per_visit", 600, "$600 per visit"), price("first_service", 0, "no setup fee")],
  terms: [term("agreement_months", "12 months", { value: 12 })],
  title: "Exterior Rodent Monitoring",
});
const wordsR = words([
  paragraph("We saw daylight under the door at Dock 4, and your team reported two damaged cartons after overnight deliveries. The cause is not confirmed. Twice a month we check the 80 exterior bait stations already on site, 40 at each visit, so every one is covered once per month."),
  { kind: "callout", id: "", priority: 1, title: "Why Dock 4 comes first", text: "One damaged carton can hold up a full pallet. Two visits a month show soon whether the opening under the door has anything to do with it.", emphasis: "What we find is written down after each visit." },
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior station service", bullets: ["Open each scheduled station, record activity and replace bait where needed."] }] },
  { kind: "steps", id: "", priority: 2, title: "What happens at each visit", items: [{ title: "Dock 4", body: "We look at the door and the stations on both sides of it." }, { title: "The route", body: "The group of stations due at that visit is opened and read." }, { title: "The record", body: "Findings are written down before we leave." }] },
], { hero: { eyebrow: "DISTRIBUTION", subtitle: "Exterior Rodent Monitoring", tagline: "Inspect | Record | Compare" } });

/** The two accounts of conversation S. */
const factsS = facts({
  details: [detail("customer", "Meridian Fold Demo Warehouse"), detail("city", "Toledo"), detail("state", "Ohio"), detail("property_type", "Distribution warehouse", "a distribution warehouse")],
  facility: "warehouse",
  findings: ["I saw daylight under the door at Dock 4."],
  programs: [program({ name: "Exterior Rodent Monitoring", frequency: "twice_monthly", quote: "twice per month" })],
  devices: [stations({ status: "existing", quantity: 80, perVisit: 40, quote: "80 existing exterior stations", perVisitQuote: "Inspect 40 per service on alternating routes A and B" })],
  prices: [price("per_visit", 600, "$600 per service"), price("first_service", 0, "No initial charge")],
  title: "Exterior Rodent Monitoring",
});
const wordsS = (each: number) =>
  words([
    paragraph(`We saw daylight under the door at Dock 4. Twice a month we inspect ${each} of the 80 exterior stations already on site, on two routes that take turns${each === 40 ? ", so every station is checked monthly" : ". A station comes up again after four services"}. Dock 4 is checked at both services.`),
    { kind: "callout", id: "", priority: 1, title: "Why Dock 4 is checked both times", text: "A gap under a dock door is wide enough for a mouse. Looking at it at both services shows whether anything has changed since the last one.", emphasis: "Each finding is written down at the service it is made." },
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior station service", bullets: ["Open each scheduled station, record activity and replace bait where needed."] }] },
    { kind: "steps", id: "", priority: 2, title: "What happens at each service", items: [{ title: "Dock 4", body: "We look at the door and the stations on both sides of it." }, { title: "The route", body: "The route that is due is opened and read." }, { title: "The record", body: "Findings are written down before we leave." }] },
  ], { hero: { eyebrow: "DISTRIBUTION", subtitle: "Exterior Rodent Monitoring", tagline: "Inspect | Record | Compare" } });
const factsT = facts({
  details: [detail("customer", "Northline Demo Packaging"), detail("city", "Findlay"), detail("state", "Ohio"), detail("property_type", "Carton plant", "a carton plant")],
  facility: "large_industrial",
  programs: [
    program({ name: "Interior Rodent Service", services: ["interior_trapping"], frequency: "weekly", quote: "weekly at $140 per service" }),
    program({ id: "p1", name: "Exterior Rodent Service", services: ["exterior_baiting"], frequency: "monthly", quote: "all checked once a month" }),
  ],
  devices: [
    stations({ kind: "tin_cat", name: "Interior trap", location: "interior", status: "existing", quantity: 12, perVisit: 12, quote: "12 existing interior traps", perVisitQuote: "all checked at every service" }),
    stations({ program: "p1", status: "existing", quantity: 30, perVisit: 30, quote: "30 existing exterior bait stations", perVisitQuote: "all checked once a month" }),
  ],
  prices: [price("per_visit", 140, "$140 per service"), price("per_visit", 230, "$230 per service", { program: "p1" }), price("extra_once", 450, "seal the gap at the west dock door for $450", { label: "Seal the gap at the west dock door" }), price("first_service", 0, "No setup fee")],
  title: "Interior and Exterior Rodent Service",
});
const wordsT = words([
  paragraph("The 12 interior traps are checked every week, and the 30 exterior bait stations once a month. The gap at the west dock door is sealed first, once, so the traps inside show what still gets in."),
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Interior service", bullets: ["Open, read and reset each interior trap."] }, { program: "p1", title: "Exterior service", bullets: ["Open each exterior station, record activity and replace bait where needed."] }] },
], { hero: { eyebrow: "CARTON PRODUCTION", subtitle: "Interior and Exterior Rodent Service", tagline: "Seal | Inspect | Record" } });

/** The notes name no schedule, so its quote stays empty. Both real AIs assume monthly here, and "once a month" then changes nothing. */
const factsU = facts({
  details: [detail("customer", "Brightwater Demo Storage"), detail("city", "Akron"), detail("state", "Ohio"), detail("property_type", "Self storage site", "a self storage site")],
  facility: "warehouse",
  programs: [program({ name: "Exterior Rodent Monitoring", services: ["rodent", "exterior_baiting"], frequency: "monthly", quote: "" })],
  devices: [stations({ status: "existing", quantity: 36, perVisit: 36, quote: "36 existing exterior stations", perVisitQuote: "all of them are inspected at every service" })],
  prices: [price("per_visit", 310, "$310 per service"), price("first_service", 0, "No initial charge")],
  title: "Exterior Rodent Monitoring",
});
const wordsU = words([
  paragraph("The 36 exterior stations around the storage units are opened and read at every service, so a change along one side of the site shows."),
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior station service", bullets: ["Open each station, record activity and replace bait where needed."] }] },
], { hero: { eyebrow: "SELF STORAGE", subtitle: "Exterior Rodent Monitoring", tagline: "Inspect | Record | Compare" } });

/** The rep says how long it takes. The minutes are wrong here on purpose: the app reads them in the rep's own words. */
const factsV = facts({
  details: [detail("customer", "Birch Street Diner"), detail("city", "Ann Arbor"), detail("state", "Michigan"), detail("property_type", "Restaurant", "a restaurant")],
  facility: "restaurant",
  programs: [program({ name: "Exterior Rodent Service", services: ["rodent", "exterior_baiting"], frequency: "monthly", technicians: 2, quote: "Monthly exterior rodent service" })],
  devices: [stations({ status: "existing", quantity: 12, perVisit: 12, quote: "12 exterior bait stations are already there", perVisitQuote: "all of them are checked at every service" })],
  prices: [price("minutes_per_service", 60, "It takes an hour and a half each service"), price("hourly_rate", 240, "$240 an hour"), price("equipment_once", 300, "Equipment is $300, billed once and separately", { label: "Equipment" })],
  title: "Exterior Rodent Service",
});
const wordsV = words([
  paragraph("A restaurant has food, warmth and doors that open late, and rodents notice all three. Every month we open the 12 exterior bait stations already in place, record what each one shows and tell you when something changes."),
  { kind: "callout", id: "", priority: 1, title: "Why monthly service fits", text: "The stations are read at the same points every time, so activity along one side of the building stands out.", emphasis: "Each finding is written down at the service it is made." },
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior rodent service", bullets: ["Record activity at each station and replace bait where needed.", "Note gaps, food waste and standing water near the building."] }] },
  { kind: "steps", id: "", priority: 2, title: "What happens at each service", items: [{ title: "The back door", body: "We start where deliveries come in." }, { title: "The stations", body: "Each one is opened, read and serviced." }, { title: "The record", body: "Findings are written down before we leave." }] },
], { hero: { eyebrow: "RESTAURANT", subtitle: "Exterior Rodent Service", tagline: "Inspect | Record | Compare" } });

/** Apartments take turns, and three common areas share one time. */
const factsW = facts({
  details: [detail("customer", "The Oaks Apartments"), detail("city", "Lansing"), detail("state", "Michigan"), detail("property_type", "Apartment community", "a 120-unit apartment community"), detail("apartments", "120", "120-unit apartment community"), detail("audience", "Property manager", "for the property manager")],
  facility: "multifamily",
  programs: [program({ name: "Apartment Pest Service", services: ["general_pest"], frequency: "monthly", apartmentsPerVisit: 30, quote: "30 units at each service" })],
  prices: [price("price_per_door", 20, "$20 per door"), price("common_areas", 0, "Include the lobby, laundry and trash rooms", { label: "lobby, laundry, trash rooms" }), price("common_area_minutes", 10, "10 minutes combined")],
  title: "Apartment Pest Service",
});
const wordsW = words([
  paragraph("Residents notice pests before anyone else does, and one untreated apartment can affect the ones around it. Thirty apartments are serviced every month in a set order, so every home in the community is reached every four months."),
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Apartment pest service", bullets: ["Inspect kitchens and bathrooms, where most activity starts.", "Record what was found in each apartment for your office."] }] },
  { kind: "steps", id: "", priority: 2, title: "What happens at each service", items: [{ title: "The shared rooms", body: "The lobby, the laundry and the trash rooms come first." }, { title: "The apartments", body: "The group whose turn it is gets inspected and treated where needed." }, { title: "The record", body: "Your office gets a note on every apartment that needs attention." }] },
], { hero: { eyebrow: "APARTMENT COMMUNITY", subtitle: "Apartment Pest Service", tagline: "Inspect | Treat | Record" } });

const factsF = facts({
  details: [detail("customer", "Birch Hollow Distribution"), detail("city", "Flint"), detail("state", "MI"), detail("property_type", "Bakery distribution center", "a bakery distribution center")],
  facility: "warehouse",
  findings: ["Drivers reported mice at dock door 2."],
  programs: [program({ name: "Rodent Service", frequency: "twice_monthly", quote: "Twice a month" })],
  devices: [
    stations({ status: "existing", quantity: 36, quote: "36 exterior bait stations", perVisit: 36, perVisitQuote: "all checked at every visit" }),
    stations({ kind: "tin_cat", name: "Interior trap", location: "interior", status: "existing", quantity: 8, quote: "8 interior traps", perVisit: 8, perVisitQuote: "all checked at every visit" }),
  ],
  prices: [price("per_visit", 285, "$285 per visit"), price("first_service", 0, "no setup fee")],
  terms: [term("agreement_months", "for 12 months", { value: 12 })],
  title: "Rodent Service",
});

/** What the four attached test pictures show, in the order they are attached. */
function lookFor(text: string): LookWireT {
  const keys = [...text.matchAll(/^Picture (\S+):$/gm)].map((m) => m[1]);
  const find = !/^FIND: nothing in particular\.$/m.test(text);
  const shows = [["problem", "An open door at the loading dock with a mesh gate behind it."], ["food", "Loaves of bread on wooden racks."], ["site", "Dock doors along the outside wall of the warehouse."], ["plan", "A floor plan with four dock doors and eight numbered points."]] as const;
  return { pictures: keys.map((key, i) => ({ key, subject: (shows[i] ?? shows[0])[0], sure: true, about: (shows[i] ?? shows[0])[1], focusX: 40, focusY: 55, spot: find, spotX: find ? 36 : 0, spotY: find ? 74 : 0, spotSize: find ? 20 : 0 })) };
}

/** Step one: the facts of a request. */
function factsFor(text: string): FactsT {
  const now = after(text, "REQUEST NOW:\n");
  const who = customer(text);
  const job = who ? null : industry(text);
  if (job) return /CURRENT PROPOSAL: none/.test(text) ? job.facts : (job.edits.find((e) => e.say.test(now))?.facts(text) ?? nothing("Rewrote the wording.", { wording: "some" }));
  if (/CURRENT PROPOSAL: none/.test(text)) {
    if (who === "Birch Street") return factsV;
    if (who === "The Oaks") return factsW;
    if (who === "Meridian Fold") return factsS;
    if (who === "Northline") return factsT;
    if (who === "Brightwater") return factsU;
    if (who === "Alder Creek") return factsR;
    if (who === "Lakeside") return factsB;
    if (who === "Cedar Falls") return { ...factsC, programs: factsC.programs.map((p) => ({ ...p, quote: p.id === "p2" ? "Drain treatment monthly" : p.quote })), prices: [price("per_visit", 325, "at $325 per visit"), price("per_month", 310, "at $310 per month", { program: "p1" }), price("per_month", 525, "at $525 per month", { program: "p2" }), price("equipment_once", 4850, "Equipment is $4,850, billed once and separately", { label: "Equipment" }), price("extra_once", 0, "No other initial charge")], terms: [term("agreement_months", "11 month agreement", { value: 11 })] };
    if (who === "Northfield") return { ...factsD, devices: [stations({ status: "existing", quantity: 84, perVisit: 28, quote: "84 outside bait stations that are already there", perVisitQuote: "28 each visit" })] };
    // Claude naming a branded program on its own is exactly what the app must catch.
    if (who === "Maple Row") return factsE;
    if (who === "Birch Hollow") return factsF;
    return factsA;
  }
  if (/make this a gold medal qa/i.test(now)) return nothing("It is now a Gold Medal QA proposal.", { title: "Gold Medal QA Rodent Program", wording: "some" });
  if (/take gold medal off/i.test(now)) return nothing("It is the standard program again.", { title: "Rodent Management Program", wording: "some" });
  if (/put the floor plan in/i.test(now)) return nothing("The floor plan is in, the third picture is on the cover and the gap is circled.", { terms: [term("picture_use", "Put the floor plan in as well", { value: 4 }), term("picture_cover", "use the third picture on the cover", { value: 3 }), term("picture_mark", "circle the gap under the mesh gate in picture 1", { value: 1, text: "the gap under the mesh gate" })] });
  if (/leave picture 1 out/i.test(now)) return nothing("Picture 1 is out and the pages have a new look.", { terms: [term("picture_out", "Leave picture 1 out", { value: 1 }), term("look", "make it completely different: white background, editorial, more white space", { text: "completely different: white background, editorial, more white space" })] });
  if (/^no photos/i.test(now.trim())) return nothing("No photos. The floor plan stays, because you asked for it.", { terms: [term("no_photos", "No photos")] });
  const idOf = (kind: string) => new RegExp(`"id": "([^"]+)",\\s*"program": "p0",\\s*"kind": "${kind}"`).exec(text)?.[1] ?? "";
  const amount = /change the price to \$([\d,.]+) per visit/i.exec(now);
  if (amount) return nothing("Changed the price.", { prices: [price("per_visit", Number(amount[1].replace(/,/g, "")), `$${amount[1]} per visit`, { id: idOf("per_visit") })] });
  if (/^service is once a month/i.test(now.trim())) return nothing("It is monthly service, as you say.");
  if (/2 hours per service/i.test(now)) return nothing("It is two hours per service now.", { prices: [price("minutes_per_service", 120, "2 hours per service", { id: idOf("minutes_per_service") })] });
  if (/40 units at each service/i.test(now)) return nothing("It is 40 units at each service now.", { programs: [program({ name: "Apartment Pest Service", services: ["general_pest"], frequency: "monthly", apartmentsPerVisit: 40, quote: "40 units at each service" })], wording: "some" });
  if (/3 times the regular price/i.test(now)) return nothing("The initial service is three times the regular price now.", { prices: [price("initial_multiple", 3, "3 times the regular price", { id: idOf("initial_multiple") })] });
  if (/two pages/i.test(now)) return nothing("Made it two pages.", { length: "two_page", wording: "all" });
  if (/customer (?:just )?(?:wrote|replied|asked)/i.test(now)) return nothing("They want every station checked at every visit for the same price. Nothing was changed.");
  if (/^correction/i.test(now.trim())) return nothing("Nothing had to change: it was already one job at $12,000.");
  return nothing("Rewrote the wording.", { wording: "some" });
}

const wordsE = words(
  [
    paragraph("Mice were reported near receiving at Maple Row Foods. Every week we will check the 24 exterior bait stations and the 18 interior glue boards already on site, so a change near receiving is seen within days."),
    { kind: "callout", id: "", priority: 1, title: "Why receiving comes first", text: "Pallets arrive at receiving from other buildings, and the doors there open many times a day. It is the likeliest place for a mouse to come in and the first place each visit looks.", emphasis: "The records are in order well before the audit in the spring." },
    { kind: "checks", id: "", priority: 2, title: "What this program is built to do", items: [{ title: "Watch receiving", body: "Findings near receiving are recorded on their own, so your team can see whether they rise or fall." }, { title: "Keep devices working", body: "Damaged, blocked or missing devices are noted at the visit they are found." }, { title: "Show the history", body: "Each visit adds to the record of what was checked and what was found." }] },
    { kind: "darkColumns", id: "", priority: 2, title: "How mice use a production building", columns: [{ title: "Edges", body: "Mice travel along walls and behind stored pallets rather than across open floor." }, { title: "Small gaps", body: "A gap the width of a pencil under a dock door is enough for a mouse to enter." }] },
    { kind: "heading", id: "", priority: 1, title: "Scope of service", accent: "", lead: "" },
    { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Weekly rodent service", bullets: ["Open each exterior station, check bait take and replace bait where needed.", "Read and replace the interior glue boards and note where anything was caught."] }] },
    { kind: "steps", id: "", priority: 2, title: "What happens at each visit", items: [{ title: "Start at receiving", body: "The technician begins where activity was reported." }, { title: "Check every device", body: "Exterior stations and interior boards are opened, read and serviced." }, { title: "Write it down", body: "Findings and access issues are recorded before the technician leaves." }] },
    paragraph("Weekly visits keep the time between a mouse coming in and someone noticing it short. If the records near receiving stay quiet, the program can stay as it is. If they do not, the next step is agreed with your QA manager from what the devices show."),
  ],
  { hero: { eyebrow: "GOLD MEDAL QA", subtitle: "Weekly Rodent Program", tagline: "Check | Record | Compare" } },
);

const wordsF = (text: string) => {
  const photo = (key: string | undefined, caption: string, finding: string) => (key ? [{ kind: "photo" as const, id: "", priority: 1 as const, photo: key, caption, finding }] : []);
  const [door, wall] = [...text.matchAll(/^- (\S+): Picture \d+/gm)].map((m) => m[1]);
  return words(
    [
      paragraph("Drivers reported mice at dock door 2. Twice a month we check the 36 exterior bait stations and the 8 interior traps, and dock door 2 is the first stop at each visit."),
      ...photo(door, "The door at the loading dock stands open beside a mesh gate.", "Dock door 2 comes first"),
      { kind: "callout", id: "", priority: 1, title: "Why twice a month", text: "Trailers back up to the doors every day, so what was quiet two weeks ago can change. Two visits a month show whether the reports at door 2 are rising or falling.", emphasis: "The same devices are read the same way each time." },
      { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Rodent service", bullets: ["Open each exterior station, record activity and replace bait where needed.", "Check and reset the interior traps."] }] },
      ...photo(wall, "Dock doors along the outside wall.", ""),
      { kind: "steps", id: "", priority: 2, title: "What happens at each visit", items: [{ title: "Dock door 2", body: "We check the opening and the devices on both sides of it." }, { title: "The route", body: "Every station and trap is opened and read." }, { title: "The record", body: "Findings are written down before we leave the site." }] },
    ],
    { hero: { eyebrow: "BAKERY DISTRIBUTION", subtitle: "Rodent Service", tagline: "Inspect | Service | Record" } },
  );
};

/** Step two: the wording, or a revision of the text it was given. */
function storyFor(text: string): { reply: string; hero: StoryOutput["hero"]; blocks: BlockWireT[] } {
  const now = after(text, "REQUEST NOW:\n");
  const wire = (s: StoryOutput) => ({ reply: s.reply, hero: s.hero, blocks: s.blocks.map(blockToWire) });
  const given = /CURRENT TEXT:\n([\s\S]*?)\n\n(?:NO LONGER TRUE|CONVERSATION SO FAR|LENGTH)\b/.exec(text)?.[1];
  const job = customer(text) ? null : industry(text);
  if (job) {
    if (!given) return wire(job.words);
    const old = JSON.parse(given) as { hero: StoryOutput["hero"]; blocks: (BlockWireT & { locked: boolean })[] };
    const edit = job.edits.find((e) => e.say.test(now))?.words;
    if (edit) return { reply: "Changed the wording.", hero: edit([old.hero] as never)[0] as never, blocks: edit(old.blocks.map(({ locked: _, ...b }) => b)) };
  }
  if (!given) {
    const who = customer(text);
    if (who === "Birch Street") return wire(wordsV);
    if (who === "The Oaks") return wire(wordsW);
    if (who === "Meridian Fold") return wire(wordsS(/\b20 of\b|\b20 (?:stations|exterior)/.test(text) ? 20 : 40));
    if (who === "Northline") return wire(wordsT);
    if (who === "Brightwater") return wire(wordsU);
    if (who === "Alder Creek") return wire(wordsR);
    if (who === "Lakeside") return wire(wordsB);
    if (who === "Cedar Falls") return wire(wordsC);
    if (who === "Maple Row") return wire(wordsE);
    if (who === "Birch Hollow") return wire(wordsF(text));
    if (who === "Northfield") return wire(words([paragraph("Mice were seen along the east wall. Orkin will keep the 84 existing exterior stations in service and inspect 28 of them at each visit."), { kind: "scope", id: id(), priority: 1, cards: [{ program: "p0", title: "Exterior station service", bullets: ["Check bait take and record activity.", "Replace bait as the label allows."] }] }]));
    // Word for word what real Claude wrote on December 31, 2026. The app has to put it right before it is printed.
    const claude = "Rodent activity has been reported near the loading docks at your Detroit warehouse. We will service all 120 existing exterior bait stations twice a month. The building perimeter, including the dock area, gets checked on a steady rhythm, and every station is inspected once a month.";
    return wire({ ...wordsA, blocks: wordsA.blocks.map((b) => (b.kind === "paragraph" ? { ...b, text: claude } : b)) });
  }
  const current = JSON.parse(given) as { hero: StoryOutput["hero"]; blocks: (BlockWireT & { locked: boolean })[] };
  // Another rotation has to change every sentence about it.
  if (/40 units at each service/i.test(now)) return { reply: "The text follows the new rotation.", hero: current.hero, blocks: current.blocks.map((b) => (/thirty|four months/i.test(b.text) ? (({ locked: _, ...rest }) => ({ ...rest, text: b.text.replace(/thirty/gi, "Forty").replace(/four months/gi, "three months") }))(b) : { ...blockToWire({ kind: "keep", id: b.id }) })) };
  const section = /SECTION REWRITE: rewrite only the block with id "([^"]+)"/.exec(text)?.[1];
  const target = current.blocks.find((b) => (section ? b.id === section : /fly light/i.test(now) ? b.kind === "scope" : /closing/i.test(now) ? b.kind === "steps" || b.kind === "checks" : b.kind === "paragraph") && !b.locked);
  const again = (b: BlockWireT): BlockWireT => {
    const { locked: _, ...rest } = b as BlockWireT & { locked?: boolean };
    if (b.kind === "scope") return { ...rest, cards: b.cards.map((c) => (/fly/i.test(c.title) ? { ...c, bullets: ["We clean each fly light and tell you what it caught."] } : c)) };
    if (b.items.length) return { ...rest, items: b.items.map((i, k) => (k ? i : { ...i, body: `${i.body.replace(/\.$/, "")}, in order.` })) };
    // The opening keeps its sentence about the rotation, as real Claude does, so a locked one can go out of date.
    const dictated = /\badd one sentence: (.+)$/i.exec(now.trim())?.[1].replace(/^./, (c) => c.toUpperCase());
    return { ...rest, text: `${b.text.trim()} ${section ? "The plan below covers it." : (dictated ?? "This plan answers it directly.")}` };
  };
  const extra = /two pages/i.test(now) ? [{ kind: "checks" as const, id: "", priority: "supporting" as const, title: "What you receive", text: "", accent: "", cards: [], items: [{ title: "A numbered line", body: "Every station is labeled so later findings point to one place." }, { title: "A location record", body: "The record lists each station and where it stands." }] }] : [];
  if (section) return { reply: "Rewrote that section.", hero: current.hero, blocks: target ? [again(target)] : [] };
  return { reply: "Rewrote the wording you asked about.", hero: current.hero, blocks: [...current.blocks.map((b) => (b === target ? again(b) : { ...blockToWire({ kind: "keep", id: b.id }) })), ...extra] };
}

/** A customer's request, read the way the app expects it. */
function readingFor(text: string): NegotiationReadT {
  const said = /(?:MESSAGE FROM THE CUSTOMER|THE REP DESCRIBES THE REQUEST):\n"""\n([\s\S]*?)\n"""/.exec(text)?.[1] ?? "";
  const blank = { program: "p0", currentTerm: "", device: "none", deviceStatus: "not_stated", everyDeviceEachVisit: false, devicesPerVisit: 0, deviceTotal: 0, devicesAdded: 0, devicesRemoved: 0, schedule: "none", visits: 0, months: 0, amount: 0, amountPer: "not_stated", percent: 0, waived: "none", work: "" } as const;
  const changes: NegotiationReadT["changes"] = [];
  const all = /[^.?!]*\ball (?:the |our )?(\d+)?[^.?!]*\b(?:(?:every|each) (?:visit|time)|both times)[^.?!]*/i.exec(said);
  if (all) changes.push({ ...blank, kind: "coverage", words: all[0].trim(), device: "exterior_bait_station", everyDeviceEachVisit: true });
  const off = /[^.?!]*?(\d+)\s?% (?:off|less|discount)[^.?!]*/i.exec(said);
  if (off) changes.push({ ...blank, program: "", kind: "discount", words: off[0].trim(), percent: Number(off[1]) });
  const add = /[^.?!]*\badd (\d+)[^.?!]*stations[^.?!]*/i.exec(said);
  if (add) changes.push({ ...blank, kind: "device_count", words: add[0].trim(), device: "exterior_bait_station", devicesAdded: Number(add[1]) });
  const often = /[^.?!]*\btwice a month\b[^.?!]*/i.exec(said);
  if (often) changes.push({ ...blank, kind: "visit_frequency", words: often[0].trim(), schedule: "twice_monthly" });
  const vague = !changes.length && /budget is \$(\d+)/i.exec(said);
  if (vague) changes.push({ ...blank, kind: "price", words: vague[0], amount: Number(vague[1]) });
  if (/leave out the drain treatment/i.test(said)) changes.push({ ...blank, program: "p2", kind: "remove_work", words: "We'd like to leave out the drain treatment" }, { ...blank, program: "p1", kind: "price", words: "could you do the fly lights for $280 a month", amount: 280, amountPer: "month" });
  const whole = /could you do (?:the whole job|this) for \$([\d,]+)( a month)?/i.exec(said);
  if (whole) changes.push({ ...blank, kind: "price", words: whole[0], amount: Number(whole[1].replace(/,/g, "")), amountPer: whole[2] ? "month" : "total" });
  const per = /could you do \$([\d,]+) per (?:service|visit)/i.exec(said);
  if (per) changes.push({ ...blank, kind: "price", words: per[0], amount: Number(per[1].replace(/,/g, "")), amountPer: "visit" });
  return { ask: said.slice(0, 200), changes, samePrice: /same (?:price|\$)|no extra/i.test(said), question: changes.length ? "" : "How much of a discount is the customer asking for?" };
}
/** A reply for each option, using only the terms it was given. */
function repliesFor(text: string): RepliesT {
  const shorter = /THE REP WANTS THE WORDING CHANGED: .*short/i.test(text);
  const options = [...text.matchAll(/OPTION (keep|accept|counter):\n((?:- .*\n?)+)/g)].map((m) => ({ path: m[1] as RepliesT["replies"][number]["path"], terms: m[2].split("\n").map((t) => t.replace(/^- /, "")) }));
  const now = /CURRENT TERMS:\n((?:- .*\n?)+)/.exec(text)?.[1] ?? "";
  const price = /\$[\d,.]+ (?:per (?:visit|service|month)|(?:in total )?for the (?:project|whole job|job))/.exec(now)?.[0] ?? /\$[\d,.]*\d/.exec(now)?.[0] ?? "the current price";
  const work = (t: string[]) => (t.find((x) => /\b(?:inspect|install)/i.test(x) && /\.$/.test(x) && !/\$/.test(x)) ?? "The service stays as described.").replace(/^[^.:]*: /, "");
  return {
    replies: options.map((o) => {
      const mine = o.terms.some((t) => t.includes("[PRICE]")) ? "[PRICE]" : price;
      if (o.path === "keep") return { path: o.path, text: `Your current price is ${price}. ${work(o.terms)}${shorter ? "" : " We can continue on these terms if that works for your team."}` };
      if (o.path === "accept") return { path: o.path, text: `Yes, we can do that for ${mine}. ${work(o.terms)}${shorter ? "" : " Everything else in the proposal stays the same."}` };
      return { path: o.path, text: `We can do that for ${mine}. ${work(o.terms)} If you prefer the current arrangement, we can continue as we do today for ${price}. Which works better for your team?` };
    }),
  };
}

/** Step three: a sensible page for every piece, inside the limits the rep asked for. */
function designFor(text: string) {
  const size = (full: string, half: string) => ({ full: Number(full) / 100, half: Number(half) / 100 });
  const pieces = [...text.matchAll(/^- (\S+) \((\S+), (required|optional)\) portrait ([\d.]+)% full width, ([\d.]+)% half; landscape ([\d.]+)% full, ([\d.]+)% half/gm)].map((m) => ({ id: m[1], kind: m[2], required: m[3] === "required", portrait: size(m[4], m[5]), landscape: size(m[6], m[7]) }));
  return pagesFor(pieces, {}, { most: Number(/PAGE LIMIT: at most (\d+)/.exec(text)?.[1]) || null, priceLater: /no price on the first page/.test(text) });
}

/** A drawing, a changed one or more devices, for the parts warehouse and the suite in the picture. */
function mapFor(text: string, more: boolean): z.infer<typeof DraftWire> | z.infer<typeof ReviseWire> | z.infer<typeof PlaceWire> {
  type Drawing = z.infer<typeof ReviseWire>["map"];
  const x = JSON.parse(text.slice(text.indexOf("{"))) as { description: string; existingPlan?: Drawing };
  const wall = (x: number, y: number, w: number, angle = 0): Drawing["objects"][number] => ({ kind: "wall", label: "", x, y, w, d: 0.4, angle });
  const door = (label: string, x: number, y: number, w: number, angle = 0) => ({ ...wall(x, y, w, angle), kind: "door" as const, label });
  if (more) return { pins: [47.5, 54].map((y, i) => ({ type: "Bait station", where: `Staff office, west wall, ${i ? "south" : "north"} end`, x: 1.6, y, group: "" as const })) };
  if (x.existingPlan) {
    const { pins, ...plan } = x.existingPlan;
    return { map: { ...plan, assumptions: [], pins: pins.filter((p) => p.originalIndex !== 2).map((p) => ({ ...p, group: "", ...(p.originalIndex === 3 ? { x: 48.5, y: 58, where: "Staff entrance, right side" } : { where: "" }) })) } };
  }
  if (/picture/.test(x.description)) {
    const suite = JSON.parse(readFileSync("maps/examples/Receiving.json", "utf8")) as Drawing;
    return { map: { title: "Receiving suite", area: "Main floor", width: 72, depth: 40, objects: suite.objects.map(({ kind, label, x, y, w, d, angle }) => ({ kind, label, x, y, w, d, angle })), pins: [], assumptions: ["The front wall is hidden in part."] } };
  }
  if (/around the building/.test(x.description)) {
    const at = (where: string, x: number, y: number) => ({ type: "Bait station", where, x, y, group: "" as const });
    const along = [["left", 32], ["middle", 72], ["right", 112]] as const, down = [["back", 22], ["middle", 52], ["front", 82]] as const;
    const stations = [...along.flatMap(([w, x]) => [at(`North side, ${w}`, x, 8), at(`South side, ${w}`, x, 96)]), ...down.flatMap(([w, y]) => [at(`West side, ${w}`, 8, y), at(`East side, ${w}`, 136, y)])];
    return { map: { title: "Distribution building", area: "Exterior", width: 144, depth: 104, objects: [{ kind: "building", label: "Distribution building", x: 72, y: 52, w: 120, d: 80, angle: 0 }], pins: stations, assumptions: ["Check where doors and docks are."] } };
  }
  const pins = [18.5, 31.5, 58.5, 71.5].map((x, i) => ({ type: "Monitor", where: `Receiving door ${i < 2 ? 1 : 2}, ${i % 2 ? "right" : "left"} side`, x, y: 1.8, group: "" as const }));
  const racks = [20, 30, 40].map((y, i) => ({ ...wall(48, y, 50), kind: "rack" as const, label: `Rack row ${i + 1}`, d: 4 }));
  const shell = [wall(10, 0.3, 20), door("Receiving door 1", 25, 0.3, 10), wall(45, 0.3, 30), door("Receiving door 2", 65, 0.3, 10), wall(79.9, 0.3, 19.8), wall(0.3, 30, 59.4, 90), wall(89.7, 30, 59.4, 90), wall(21.6, 59.7, 42.8), door("Staff entrance", 45, 59.7, 4), wall(68.4, 59.7, 42.8)];
  const office = [{ ...wall(9, 52, 17), kind: "room" as const, label: "Staff office", d: 15 }, wall(17.6, 50, 11, 90), door("Office door", 17.6, 57.4, 3.6, 90), wall(9, 44.4, 17.4)];
  return { map: { title: "Parts warehouse", area: "Main floor", width: 90, depth: 60, objects: [...shell, ...office, ...racks], pins, assumptions: ["Check how wide the receiving doors are."] } };
}

// ───────────────────────── Field Intelligence ─────────────────────────

const isoDay = (shift: number) => new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);
interface FieldQuery { territory?: string; address?: string; website?: string; topic?: string; where?: string; query?: string }
/** A few made-up businesses in whatever place is asked for, each with a page that says it. */
function townOf(q: FieldQuery) {
  const place = (q.territory ?? q.where ?? "").split(",").map((p) => p.trim()), state = place.at(-1)!, city = place.length > 1 ? place[0] : "Fairmont";
  const news = "https://news.example.org", plant = `1200 Birch Hall Road, ${city}, ${state}`;
  const lead = (over: Partial<ScanDraft["opportunities"][number]> & { words: string; url: string; title: string }) => over;
  return {
    city,
    state,
    leads: [
      lead({ category: "expansion", name: "Birch Hall Foods", address: plant, date: isoDay(-20), event: "Birch Hall Foods opened a second line.", scale: "large", fit: "sensitive", url: `${news}/birch-hall-foods`, title: "Birch Hall Foods grows", words: `On ${isoDay(-20)}, Birch Hall Foods opened a second line at ${plant}.` }),
      lead({ category: "distribution", name: "Meridian Fold Cold Storage", address: "", date: isoDay(-45), event: "Meridian Fold Cold Storage announced a distribution center of 240,000 square feet.", scale: "large", fit: "sensitive", url: `${news}/cold-storage`, title: "A new cold store", words: `Meridian Fold Cold Storage announced a distribution center of 240,000 square feet in ${city}, ${state} on ${isoDay(-45)}.` }),
      lead({ category: "inspection", name: "Birch Street Diner", address: `14 Birch Street, ${city}, ${state}`, date: isoDay(-9), event: "The county recorded grease behind equipment, corrected at the visit.", scale: "single", fit: "direct", url: "https://health.example.gov/reports/birch-street-diner", title: "Inspection report: Birch Street Diner", words: `Birch Street Diner, 14 Birch Street, ${city}, ${state}. Inspected ${isoDay(-9)}: grease behind equipment, corrected at the visit.` }),
      // Its day isn't on the page, so it must not reach the rep.
      lead({ category: "opening", name: "Juniper Valley Market", address: "", date: isoDay(-3), event: "Juniper Valley Market opened.", scale: "single", fit: "sensitive", url: `${news}/market`, title: "A market opens", words: `Juniper Valley Market opened in ${city}, ${state} this month.` }),
    ],
  };
}
/** One address: what the wide search finds, what the business's own website adds, and both sorted. */
function siteOf(address: string): { wide: Search; own: Search; draft: (refs: (words: string) => number[]) => BriefDraft } {
  const home = "https://birchhallcenter.example.com", name = "Birch Hall Center";
  const page = (path: string, title: string, words: string, said = words): Finding => ({ url: `${home}${path}`, title, said, words });
  return {
    // As in the real runs: the number and the size stand only on pages of others, and the last line names the own website.
    wide: {
      queries: [`${address} business`, `${address} inspection`],
      findings: [
        { url: "https://visitors.example.org/birch-hall-center", title: name, said: `${name} is at ${address}, phone (614) 555-0142.`, words: `${address} · (614) 555-0142 · Open all year` },
        { url: "https://encyclopedia.example.org/birch-hall-center", title: name, said: `${name} has 1.8 million square feet.`, words: "runs the 1.8-million-square-foot facility" },
        { url: "https://health.example.gov/reports/birch-hall-center", title: `Inspection reports: ${name}`, said: `${name}, ${address}: food debris in the main kitchen on ${isoDay(-200)} and on ${isoDay(-60)}, corrected.`, words: `${name}, ${address}. Food debris, main kitchen: ${isoDay(-200)}, ${isoDay(-60)}. Corrected.` },
        page("/services", `Services - ${name}`, "Our operations team is there for every event.", `Jamie Placeholder is Director of Operations at ${name}.`),
      ],
      last: `Own website: ${name} | birchhallcenter.example.com\nNot found: a contract for pest control.`,
    },
    // As a real center writes it: the name only in the title, a bare size, and the manager only in a headline.
    own: {
      queries: [`${name} contact`, `${name} general manager`],
      findings: [
        page("/contact", `Contact - ${name}`, `${address} (614) 555-0142`, `The office phone of ${name} is (614) 555-0142.`),
        page("/about", `About - ${name}`, "1.8 million square feet", `${name} covers 1.8 million square feet.`),
        page("/dana-sample-new-general-manager", `${name} Appoints Dana Sample as New General Manager`, `${name} announced the appointment today.`, `Dana Sample is General Manager of ${name}.`),
      ],
    },
    draft: (refs) => ({
      name,
      others: [],
      identityRefs: refs(`is at ${address}`),
      fields: [
        { key: "operations", status: "documented", text: "A convention center with kitchens.", refs: refs("main kitchen") },
        { key: "building", status: "documented", text: "The center covers 1.8 million square feet.", refs: refs("covers 1.8 million") },
        { key: "history", status: "documented", text: `Food debris in the main kitchen was recorded on two dates, ${isoDay(-200)} and ${isoDay(-60)}, and corrected.`, refs: refs("main kitchen") },
        // The evidence doesn't say this. It has to stay a question.
        { key: "docks", status: "documented", text: "There are 14 loading docks.", refs: refs(`is at ${address}`) },
      ],
      strategy: [{ title: "Start in the main kitchen", detail: "Ask how the floor and the drains are checked after an event." }, { title: "Walk the loading area", detail: "With permission, look at how waste leaves the building." }],
      contacts: [{ kind: "phone", scope: "site", value: "(614) 555-0142", refs: refs(`is at ${address}`) }],
      decisionMakers: [{ name: "Dana Sample", role: "General Manager", scope: "organization", refs: refs("Dana Sample") }, { name: "Jamie Placeholder", role: "Director of Operations", scope: "organization", refs: refs("Jamie Placeholder") }],
      areas: [{ sqft: 1_800_000, kind: "building", refs: refs("has 1.8 million") }],
      suggestedRoles: ["Facilities manager", "Food safety manager"],
    }),
  };
}
/** The answer to a search. One address can have a second one, on the business's own website. */
function fieldSearch(q: FieldQuery): Search {
  if (q.address) return siteOf(q.address)[q.website ? "own" : "wide"];
  const { city, state, leads } = townOf(q);
  if (q.territory) return { queries: [`${q.territory} new restaurants and plants ${isoDay(0).slice(0, 4)}`, `${q.territory} health inspections`], findings: leads.map((l) => ({ url: l.url, title: l.title, said: l.words, words: l.words })) };
  const what = q.topic === "tender" ? `Request for proposals 27-014, pest control services, ${city}, ${state}. Responses are due ${isoDay(30)}.` : q.topic === "awards" ? `Award of contract 26-118, pest control services, ${city}, ${state}. Term ends ${isoDay(170)}, with one extension.` : `Survey of Birch Hall Care, ${city}, ${state}: refuse area and floor drains, ${isoDay(-80)}. Corrected ${isoDay(-60)}.`;
  const page = (url: string, title: string, words: string): Finding => ({ url, title, said: words, words });
  return { queries: [`${q.query} ${q.where}`], findings: [page("https://purchasing.example.gov/documents/1", "Official document", what), page("https://www.example.org/news/2", "A page about it", `More about ${q.query} in ${city}, ${state}.`), page("https://www.example.org/elsewhere", "Another place", "Pest control in Nevada.")] };
}
/** The last request: the evidence, sorted the way the app expects it. */
function fieldSort(text: string): ScanDraft | BriefDraft {
  const { request, evidence } = JSON.parse(text) as { request: FieldQuery & { categories?: string[] }; evidence: { id: number; claim: string }[] };
  if (request.address) return siteOf(request.address).draft((words) => evidence.filter((e) => e.claim.includes(words)).map((e) => e.id));
  const { city, leads } = townOf(request);
  return {
    opportunities: leads
      .filter((l) => request.categories?.includes(l.category!))
      .map(({ words, url: _, title: __, ...l }) => ({ city, deadline: "", reason: "More deliveries may change how the site is cleaned.", opener: "Who plans the cleaning of the new area?", role: "Facilities manager", refs: evidence.filter((e) => e.claim.includes(words)).map((e) => e.id), ...l }) as ScanDraft["opportunities"][number]),
  };
}

export const answerFor = (format: Record<string, unknown> | undefined, text: string) => {
  const has = (k: string) => !!format && k in (format.properties as object);
  if (has("opportunities") || has("identityRefs")) return fieldSort(text);
  if (has("map") || has("pins")) return mapFor(text, has("pins"));
  if (has("pictures")) return lookFor(text);
  if (has("sentences")) return PAST_STYLE;
  if (has("serviceScope")) return PAST_READ;
  if (has("samePrice")) return readingFor(text);
  if (has("replies")) return repliesFor(text);
  if (has("prices")) return factsFor(text);
  if (has("blocks")) return storyFor(text);
  if (has("orientation")) return designFor(text);
  return null;
};

type Page_ = { url: string; title: string };
interface Found { query: string; pages: Page_[]; cites: Page_[]; text: string }
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

const long = (back: number) => new Date(Date.now() - back * 86_400_000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
/**
 * The conversation of scenario O in two ways of writing, one for each AI, so that its checks can't lean on one wording.
 * All of it is made up, the news too. An empty list of pages is an answer without a search.
 */
const TALK: { asks: RegExp; query: string; pages?: string[]; says: [claude: string, openai: string] }[] = [
  {
    asks: /^We found small flies near a dishwasher\./,
    query: "small flies breeding near commercial dishwasher inspection",
    says: [
      `Most likely the flies breed in a wet film close by, so start where water and food residue meet. Killing the adults alone won't stop them.

**What to inspect**
- The nearest floor drain: lift the cover and look for slime on the sides. Tape a clear cup over it overnight to see what comes out.
- Under and behind the dishwasher: slow leaks, standing water and food debris.
- The drain hose, the door gasket, and cracked grout or loose tile that stays damp.
- Mop heads, floor mats and trash near the machine.

**What you can tell the customer**
“We found small flies near your dishwasher. They breed where moisture and food residue collect, so we're checking the drain and the floor under the machine first. Once we know the source, I'll show you what needs to be cleaned or repaired.”

Keep a few flies for an exact identification, because drain flies and fruit flies point to different sources.

**PROPOSAL NOTE:** Small flies were found near a dishwasher. The breeding source is not confirmed yet.`,
      `Look for the breeding source within a few feet of the dishwasher, not for the flies themselves ([example.edu](https://www.example.edu/pests/drain-flies)).

1. **Floor and sink drains:** organic buildup inside the pipe, and a sticky card over each one overnight.
2. **Beneath the machine:** leaks, pooled water and trapped food.
3. **Floor edges:** open joints and gaps that hold moisture.
4. **Nearby:** recycling bins, mop buckets and anything that stays wet.

To explain it, keep it simple: "Small flies are a sign that something damp is feeding them nearby. Today I'm tracing where that is, so the fix deals with the cause and not only with the flies you can see. I'll walk you through what I find before I suggest anything."

Have you seen them at any other drain?`,
    ],
  },
  {
    asks: /^Turn that into a weekly scope\./,
    query: "small fly service scope commercial kitchen",
    pages: [],
    says: [
      `**Weekly small fly service, dishwasher area**

Small flies were reported near the dishwasher. The source has not been confirmed. Each week Orkin will:

- Inspect the dishwasher, the floor drains beside it and the floor beneath it for moisture and organic buildup.
- Treat breeding sites that are confirmed, as the product label allows.
- Check the monitors in this area and record what they show.
- Leave a written record of findings and of conditions that need attention.

**The customer's part:** Keep the drains and the floor under the machine clean and dry, and repair leaks.

**Not included:** Plumbing repairs and deep cleaning of equipment.

**To settle before this goes out:** Which drains and rooms belong to the area? How many monitors should be in place, and who gets the written record?`,
      `Scope of service: small flies around the dishwasher

Orkin will service the dishwasher area every week to address the small flies reported there. At each visit, the technician will inspect the nearby drains, damp floor surfaces and the space behind the machine, treat active breeding sites where the label permits, and note the level of fly activity so that changes from visit to visit are visible.

Your team keeps the area free of food debris and standing water and gives us access to the space behind the machine. Repairs to plumbing and flooring are outside this service.

Questions for you, not for the customer: Is drain treatment included, or inspection and monitoring only? Is there an end date?`,
    ],
  },
  {
    asks: /^Write the customer email\./,
    query: "customer email small fly service",
    pages: [],
    says: [
      `Subject: Weekly small fly service for your dishwasher area

Hi [Customer name],

We found small flies near your dishwasher. They usually come from moisture and food residue close by, so our plan starts with finding that source.

We recommend weekly service in this area. At each visit we will:

- inspect the drains, the floor and the space behind the machine
- treat the breeding sites we confirm
- leave you a short record of what we found

It helps if your team keeps the floor under the machine dry and tells us about leaks right away.

Would a short walk-through this week work for you?

Best regards,
[Your name]`,
      `**Subject:** Small flies near the dishwasher

Hello [Name],

During our inspection we noticed small flies around the dishwasher, and I'd like to get ahead of it with a visit every week. Our technician will check the drains, the floor beneath the machine and any damp spots, treat the places where the flies breed, and write down what changes from one visit to the next.

Before we start, could you tell me which drains are in use and when we can reach the space behind the machine?

Thanks,
[Your name]
Orkin`,
    ],
  },
  {
    asks: /^Play a warehouse manager who thinks my price is too high\./,
    query: "pest control price objection",
    pages: [],
    says: [
      `**Warehouse manager:** “I've read your proposal, and it's a good deal higher than the other bid on my desk. To me pest control is pest control. Why should I pay more for the same thing?”

Your turn. Answer the way you would in the meeting, and I'll tell you what worked and what to tighten.`,
      `"Honestly, your number is well above what the other company quoted us. My budget is tight this year, and I don't see what I'd get for the difference. What am I missing?"`,
    ],
  },
  {
    asks: /^I understand\. Our service covers twice as many doors/,
    query: "coaching a price objection",
    pages: [],
    says: [
      `**What worked:** You acknowledged the concern and moved from price to coverage. “Twice as many doors” gives the manager something to compare.

**What you missed:** You asked which doors are the worry, but not what a problem at one of them would cost. That is where the value is.

**A tighter version:** “I understand. Before we compare price, can we compare coverage? We service twice as many doors. Which ones give you the most trouble, and what happens when something gets in there?”

**Warehouse manager:** “The two by the dumpster, mostly. But how do I know I'm not paying for doors that never have a problem?”

Your turn.`,
      `Good move: you stayed calm and shifted the talk from price to the number of doors, and you ended with a question that keeps the buyer talking. One thing was missing: you didn't ask what the other bid leaves out. Try this instead: "That's fair. Our bid covers twice as many doors. Which of those would you be comfortable leaving unchecked?"

Back to the exercise.

"The dock doors are open all day, so I do worry about those. Still, the other company says it looks at them too. What do you do there that they don't?"`,
    ],
  },
  {
    asks: /^Use our Master Memory to review this scope:/,
    query: "",
    pages: [],
    says: [
      `The scope is clear, but it leaves out most of what your standard asks of recurring service.

- **Start with the worry (section 1).** Lead with the flies at the dishwasher, then describe the route. Say what happens at the first visit and what would change the plan.
- **Visit log (sections 2 and 3).** Add that the customer gets a visit log after each visit, with where you checked, what you found and what the site still has to fix.
- **Your words (section 2).** Use route, monitors and findings.
- **Length (section 4).** This is a small job, so keep it short.

Wording you could use: “Every week for 12 months we start at the dishwasher and then check the route around it for flies. After each visit you get a visit log with our findings.”

Still to confirm: which drains belong to the area. The standard says nothing about the length of an agreement.`,
      `It needs three changes before it matches your standard. First, open with the fly problem at the dishwasher and only then describe the weekly route. Second, promise the visit log by that name after every visit, with what was checked, what was found and what the site has to repair. Third, end with a single decision for the customer, such as a start date.

The 12-month term and the weekly schedule are clear. Not stated yet: what happens at the first visit.`,
    ],
  },
  {
    asks: /^Search for the latest news about spotted lanternfly in Michigan\./,
    query: "spotted lanternfly Michigan news",
    pages: ["lanternfly-map", "lanternfly-egg-masses", "lanternfly-vineyards"],
    says: [
      `The newest report is from ${long(16)}: the state added one county to its map of spotted lanternfly in Michigan, and asks people to report every sighting.

- **${long(16)}:** One more county is on the map, next to an area that was already known.
- **${long(41)}:** Crews scraped egg masses from railroad cars and stored pallets.

For a customer with outdoor storage, check pallets, trailers and trees near the dock for gray egg masses before spring.`,
      `Spotted lanternfly is still spreading slowly in Michigan ([example.org](https://www.example.org/news/lanternfly-map)). On ${long(16)} the state confirmed it in one more county, and on ${long(41)} growers were told to inspect vineyards for egg masses. Nothing I found says that it harms buildings or people. It matters for customers who move pallets, nursery stock or vehicles out of those counties, because the egg masses travel on them.`,
    ],
  },
];

/** Prepared research: what was searched for, the pages it found, and an answer that rests on some of them. */
function researchFor(system: string, said: string, photo: boolean, web: boolean, openai: boolean): Found {
  const pages = ["drain-flies", "floor-drains", "monitoring", "labels", "rules", "unused"].map((k, i) => ({ url: `https://www.example.${i % 2 ? "org" : "edu"}/pests/${k}`, title: `A page about ${k.replace("-", " ")}` }));
  const out = (query: string, text: string, cites: number) => ({ query, text, pages: web ? pages : [], cites: web ? pages.slice(0, cites) : [] });
  if (/Industry Updates/.test(system) && !/You are Pest Intelligence/.test(system)) {
    const item = (title: string, date: string, url: string) => ({ title, date, url, summary: "The agency proposed new limits on where one product may be used. Comments are open until spring.", why: "Tell customers with exterior stations that nothing changes for them yet." });
    const items = [item("Older, still recent", day(20), pages[0].url), item("The newest one", day(3), `${pages[4].url}/`), item("Not from the search", day(4), "https://invented.example/none"), item("Without a day", "this week", pages[1].url), item("Too old", day(300), pages[2].url)];
    return out("pest management news", `Here is what I found.\n\n\`\`\`json\n${JSON.stringify({ items })}\n\`\`\``, 1);
  }
  const talk = TALK.find((t) => t.asks.test(said));
  if (talk) {
    const own = (talk.pages ?? pages.slice(0, 3).map((p) => p.url)).map((k) => ({ url: /^https:/.test(k) ? k : `https://www.example.org/news/${k}`, title: `A page about ${k.split("/").at(-1)!.replaceAll("-", " ")}` }));
    return { query: talk.query, text: talk.says[openai ? 1 : 0], pages: web ? own : [], cites: web ? own.slice(0, 2) : [] };
  }
  if (photo) return out("brown-banded cockroach identification", "**Most likely a brown-banded cockroach** (*Supella longipalpa*), and I'm fairly sure. You can see it by:\n\n- two pale bands across the wings\n- no dark stripes behind the head\n\nIt could be confused with a German cockroach, which has two dark stripes there. Check warm, dry spots on site: motors, cabinets and wall frames, and put monitors up high.", 2);
  if (/Quillfeather/.test(said)) return out("Quillfeather Tamsin Orchard Refrigeration", "I couldn't find a company with that name in Michigan. There is no website, listing or news about it, so I can't tell you what they do. Check the spelling, or give me the address or the parent company, and I'll look again.", 0);
  if (/Zoo/.test(said)) return out("Smithsonian National Zoo facilities", "**A public zoo with animal houses, food service and a lot of visitors.** For the first visit three things matter:\n\n1. Animal feed is stored and prepared on site.\n2. Treatments have to be safe around animals and visitors.\n3. Buildings are old and open.\n\nAsk who approves products, where feed is kept, and when keepers see rodents. ([example.edu](https://www.example.edu/pests/drain-flies))\n\n**PROPOSAL NOTE:** Smithsonian's National Zoo in Washington, DC is a public zoo that stores and prepares animal feed on site.", 3);
  return out("small flies floor drains restaurant", `**Most likely drain flies.** They breed in the film inside a drain, so killing the adults alone doesn't fix it ([example.edu](https://www.example.edu/pests/drain-flies)).\n\n- Tape a cup over each drain overnight to see which one they come from.\n- Brush the inside of the pipe, then use a drain gel made for this.\n\nThe customer should see fewer flies once the film is gone.${web ? "" : " This wasn't looked up."}`, 2);
}
const searchCall = (f: Found) => ({ type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: f.query, sources: f.pages.map((p) => ({ type: "url", url: p.url })) } });
const searchBlocks = (f: Found, ev: (type: string, data: object) => string) =>
  ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Let me look that up." } }) + ev("content_block_stop", { index: 0 }) +
  ev("content_block_start", { index: 1, content_block: { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: {} } }) + ev("content_block_delta", { index: 1, delta: { type: "input_json_delta", partial_json: JSON.stringify({ query: f.query }) } }) + ev("content_block_stop", { index: 1 }) +
  ev("content_block_start", { index: 2, content_block: { type: "web_search_tool_result", tool_use_id: "srvtoolu_1", content: f.pages.map((p) => ({ type: "web_search_result", url: p.url, title: p.title, encrypted_content: "x", page_age: null })) } }) + ev("content_block_stop", { index: 2 });

export async function simulate(page: Page, api: string) {
  const openai = api.includes("openai");
  await page.route(`${api}**`, async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*", [openai ? "x-request-id" : "request-id"]: `req_simulated_${++n}` };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const sent = req.headers();
    // OpenAI refuses a key without the header that would let a page read the answer; only its model check has it.
    if ((sent["x-api-key"] ?? sent.authorization?.replace(/^Bearer /, "") ?? "") !== GOOD[openai ? 1 : 0]) return route.fulfill({ status: 401, headers: { ...(openai && req.method() === "POST" ? {} : cors), "content-type": "application/json" }, body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
    if (req.method() === "GET") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ type: "model", id: "simulated", display_name: "Simulated", created_at: "2026-01-01T00:00:00Z" }) });
    const body = JSON.parse(req.postData() ?? "{}");
    const last = body.messages?.at(-1)?.content ?? (typeof body.input === "string" ? body.input : body.input?.at(-1)?.content) ?? "";
    const said: string = typeof last === "string" ? last : last.filter((b: { type: string }) => /^(input_)?text$/.test(b.type)).map((b: { text: string }) => b.text).join("\n");
    const schema = (body.output_config ?? body.text)?.format?.schema;
    const answer = answerFor(schema, said);
    const system = JSON.stringify(body.system ?? body.instructions ?? "");
    if (body.tools && /commercial pest prevention/.test(system)) {
      const q = JSON.parse(said) as FieldQuery;
      // The search that is going to be stopped takes long enough for that.
      await new Promise((r) => setTimeout(r, /integrated pest management/.test(said) ? 15_000 : 1500));
      const made = searched[openai ? "openai" : "claude"](fieldSearch(q));
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: (await made.text()).replaceAll('"req_', '"req_simulated_') }).catch(() => undefined);
    }
    const found = /Pest Intelligence|Industry Updates/.test(system) ? researchFor(system, said, JSON.stringify(last).includes("image"), !!body.tools?.length, openai) : null;
    const text = found?.text ?? (schema ? JSON.stringify(answer ?? {}) : body.tools ? "No lookup in a simulated run." : "ready");
    const message = { id: `msg_simulated_${n}`, type: "message", role: "assistant", model: `${body.model} (simulated)`, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } };
    if (!body.stream) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ ...message, content: [{ type: "text", text }], stop_reason: "end_turn" }) });
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    // A question that is going to be stopped, and one whose progress is looked at, need time for that.
    await new Promise((r) => setTimeout(r, /^Tell me more about this/.test(said) ? 6000 : /^Small flies|^We found small flies/.test(said) ? 2500 : 400));
    if (openai) {
      const response = { id: `resp_simulated_${n}`, object: "response", model: `${body.model} (simulated)`, status: "completed", error: null, incomplete_details: null, output: [...(found?.pages.length ? [searchCall(found)] : []), { type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: (found?.cites ?? []).map((p) => ({ type: "url_citation", start_index: 0, end_index: 1, url: `${p.url}?utm_source=openai`, title: p.title })) }] }], usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1200 } };
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: ev("response.created", { response: { ...response, status: "in_progress", output: [] } }) + (found?.pages.length ? ev("response.output_item.done", { output_index: 0, item: searchCall(found) }) : "") + ev("response.content_part.added", { part: { type: "output_text", text: "", annotations: [] } }) + ev("response.output_text.delta", { delta: text }) + ev("response.completed", { response }) });
    }
    return route.fulfill({
      status: 200,
      headers: { ...cors, "content-type": "text/event-stream" },
      body: ev("message_start", { message }) + (found?.pages.length ? searchBlocks(found, ev) : "") + ev("content_block_start", { index: found?.pages.length ? 3 : 0, content_block: { type: "text", text: "", citations: [] } }) + ev("content_block_delta", { index: found?.pages.length ? 3 : 0, delta: { type: "text_delta", text } }) + (found?.cites ?? []).map((p) => ev("content_block_delta", { index: found?.pages.length ? 3 : 0, delta: { type: "citations_delta", citation: { type: "web_search_result_location", url: p.url, title: p.title, encrypted_index: "x", cited_text: "" } } })).join("") + ev("content_block_stop", { index: found?.pages.length ? 3 : 0 }) + ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 500 } }) + ev("message_stop", {}),
    });
  });
}
