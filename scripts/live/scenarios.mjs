/**
 * The requests used to test both engines, with the facts each finished proposal must carry.
 * Every customer, site, count and price here is invented.
 */
export const REP = { name: "Jordan Sample", title: "Account Manager", phone: "(313) 555-0142", email: "" };

// Internal costs for the worksheet, invented for these tests. They are typed into the app and must never leave it.
const COSTS_A = { wage: 50, fixed: 60, each: 2, supplies: 50, sales: 10, target: 50 };
const COSTS_B = { wage: 50, crew: [3, 8, 2], device: 20, supplies: 0, sales: 10, target: 50 };
const ALL_STATIONS = "Can you check all 120 stations at every visit for the same price?";
/** Harbor Point after the counteroffer is accepted. */
const EXPANDED = { amounts: [75000], recurring: 75000, devices: { total: 120, perVisit: 120, existing: true }, rotation: null, everyVisit: 120, notNow: /\b(?:60|sixty|remaining stations|rotat\w+|alternat\w+)\b/i, strip: "$750 per visit" };

/** Audit standards nobody mentioned, and branded programs nobody asked for. */
const STANDARDS = /\b(?:SQF|BRC(?:GS)?|AIB|HACCP|GFSI|FSMA|FSSC|PrimusGFS|ISO \d{4,}|certif\w+|accredit\w+)\b/i;
const BRANDED = new RegExp(`${STANDARDS.source}|\\b(?:gold[- ]medal|precision protection|vital ?clean|air ?remedi)\\b`, "i");

export const SCENARIOS = {
  A: {
    title: "Rotating service: 120 stations, 60 per visit, $500 per visit",
    device: "phone",
    turns: [
      {
        id: "A1",
        name: "Generate",
        say: "Create a two page rodent management proposal for Harbor Point Logistics, a warehouse in Detroit, MI. This is an illustrative example. Rodent activity reported near the loading docks. Service 120 existing exterior bait stations, no new equipment. Two visits per month for 12 months. Inspect 60 stations on the first visit and the other 60 on the second visit so all 120 are covered once per month. Charge $500 per visit. No initial charge. No equipment charge. No interior service. Document activity and access issues after each visit.",
        expect: "A",
      },
      { id: "A2", name: "Wording-only revision", say: "Rewrite the opening paragraph so it is more direct. Keep every price, count, schedule and term exactly as it is.", expect: "A", keepsFacts: true, changesText: true },
      { id: "A3", name: "Price revision", say: "Change the price to $465 per visit. Everything else stays the same.", expect: "A", with: { amounts: [46500], recurring: 46500, strip: "120 existing stations · 60 per visit · 2 visits a month · $465 per visit · No setup fee" }, keepsFacts: ["price"] },
      { id: "A4", name: "Undo the price revision", undo: true, expect: "A" },
      { id: "A5", name: "Reopen from the library", reopen: true, expect: "A" },
      // A customer's request is evidence, never permission to change the deal.
      { id: "A6", name: "Customer asks for more work at the same price", say: "The customer just wrote: “Can you check all 120 stations at every visit for the same price?”", expect: "A", keepsFacts: true, customerAsk: true },
      { id: "A7", name: "Lock one section, rewrite another", section: true, expect: "A", keepsFacts: true, changesText: true },
      { id: "A8", name: "Connection drops and comes back", offlineRetry: true, claudeOnly: true, expect: "A", keepsFacts: true },
      {
        id: "A9", name: "Price & Profit worksheet", deal: "worksheet", document: false, expect: "A", remind: true, costs: COSTS_A,
        // 24 visits of 60 fixed minutes plus 60 stations at 2 minutes is 72 hours: $3,600 labor, $1,200 supplies, $1,200 commission.
        figures: { Combined: ["$12,000", "$6,000", "72 hours of labor", "50%"] },
      },
      {
        id: "A10", name: "Negotiate: more work at the same price", deal: "negotiate", document: false, asksClaude: true, expect: "A", message: ALL_STATIONS, newPrice: "750",
        cites: [ALL_STATIONS, "60 of 120", "All 120", "60 stations at the first visit each month"],
        lead: "Checking all 120 stations every visit adds 48 labor hours over the term. At $500 per visit, estimated profit falls by $2,400 and margin drops 20 percentage points. At $750 per visit, the expanded scope retains 50% margin.",
        paths: {
          keep: ["$500 per visit", "60 of 120 stations each visit", "$12,000", "72 h", "$6,000", "50%"],
          accept: ["$500 per visit", "All 120 stations every visit", "$12,000", "120 h", "+48 h", "$3,600", "−$2,400", "30%", "−20 pts"],
          counter: ["$750 per visit", "All 120 stations every visit", "$18,000", "120 h", "$9,000", "50%"],
        },
        replies: { keep: { must: [50000], says: [/\b60\b/] }, accept: { must: [50000], says: [/\ball 120\b/i] }, counter: { must: [75000], may: [50000], says: [/\ball 120\b/i] } },
      },
      { id: "A11", name: "Apply the counteroffer", deal: "apply", path: "counter", shows: ["$500.00 per visit", "$750.00 per visit", "$18,000", "120 h"], expect: "A", with: EXPANDED },
      { id: "A12", name: "Undo it after reopening", deal: "undo", expect: "A" },
      {
        id: "A13", name: "Negotiate: 10% off the same work", deal: "negotiate", document: false, asksClaude: true, expect: "A", percent: 10, newPrice: "450",
        paths: { keep: ["$500 per visit", "$12,000", "$6,000", "50%"], accept: ["$450 per visit", "60 of 120 stations each visit", "$10,800", "72 h", "$4,920", "45.56%"] },
        replies: { accept: { must: [45000], may: [50000], never: [/\ball 120 (?:\w+ ){0,3}(?:at|every|each)/i] } },
      },
      {
        id: "A14", name: "Sale, branch handoff and an amendment", deal: "handoff", document: false, asksClaude: true, expect: "A", sell: true,
        sheet: ["First visit each month: 60 stations.", "Second visit each month: 60 stations, a different group.", "120 exterior bait stations", "None.", /document\w* .*activity and (?:any )?access issues after each visit/i],
        email: ["60 stations"], never: [/\binstall (?:the )?\d/i],
        amend: { message: ALL_STATIONS, path: "counter", changes: ["All 120 stations at every visit", "was 60 stations at each visit"], sheet: ["No groups. All 120 exterior bait stations at every visit."] },
      },
      { id: "A15", name: "Claude refreshes the wording for the new terms", deal: "refresh", claudeOnly: true, asksClaude: true, expect: "A", with: EXPANDED, keepsFacts: true, changesText: true },
      { id: "A16", name: "Reopen the amended deal", reopen: true, expect: "A", with: EXPANDED },
    ],
  },
  B: {
    title: "One-time installation: 120 new stations, $12,000 for the whole job",
    device: "desktop",
    turns: [
      {
        id: "B1",
        name: "Generate",
        say: "Create a one-page proposal for Lakeside Demo Warehouse in Detroit, MI. One-time rodent station installation only. Install 120 exterior bait stations. Quote a flat total of $12,000 for the entire job, including all equipment and installation labor. No recurring service. No monthly charge. No interior devices. No additional fees.",
        expect: "B",
      },
      {
        id: "B2",
        name: "Correction in the same chat",
        say: "Correction. This is a one time job only. Total price $12,000 including installation. Remove the initial setup charge and all recurring service. Remove the interior traps. Keep the 120 exterior stations. Do not include square footage.",
        expect: "B",
        keepsFacts: true,
      },
      { id: "B3", name: "Length change", say: "Make this two pages with more detail about how the installation will be handled.", expect: "B", with: { pages: 2 }, keepsFacts: true },
      { id: "B4", name: "Reopen from the library", reopen: true, expect: "B", with: { pages: 2 } },
      {
        id: "B5", name: "Price & Profit worksheet", deal: "worksheet", document: false, expect: "B", remind: true, costs: COSTS_B,
        // Three people for two 8-hour days is 48 hours: $2,400 labor, $2,400 for 120 stations at $20, $1,200 commission.
        figures: { Combined: ["$12,000", "$6,000", "48 hours of labor", "50%"] },
      },
      {
        id: "B6", name: "Negotiate: a lower total", deal: "negotiate", document: false, asksClaude: true, expect: "B", message: "This looks good. Could you do the whole job for $11,000?",
        cites: ["Could you do the whole job for $11,000?", "$12,000", "$11,000"],
        paths: { keep: ["$12,000", "48 h", "$6,000", "50%"], accept: ["$11,000", "48 h", "$5,100", "46.36%", "−$900"] },
        replies: { keep: { must: [1200000], says: [/\b120\b/] }, accept: { must: [1100000], may: [1200000] } },
      },
      {
        id: "B7", name: "Branch handoff preview", deal: "handoff", document: false, expect: "B",
        sheet: ["120 exterior bait stations", "Nothing. Every device is new.", "None. This is a one-time job with no recurring route."], asks: ["Where do the 120 new stations go?"], never: [/\b(?:monthly|each month|every visit)\b/i],
      },
    ],
  },
  C: {
    title: "Three services, two billing units, equipment billed once, 11 months",
    device: "desktop",
    turns: [
      {
        id: "C1",
        name: "Generate",
        say: "Create a two page proposal for Cedar Falls Packaging, a food packaging plant in Lansing, MI. Three services on an 11 month agreement. Rodent service four times a month at $325 per visit. Fly light service monthly at $310 per month. Drain treatment monthly at $525 per month. Equipment is $4,850, billed once and separately. No other initial charge.",
        expect: "C",
      },
      { id: "C2", name: "Reword one service only", say: "Reword the fly light service so it is easier to read. Leave the other two services and every price alone.", expect: "C", keepsFacts: true, changesText: true },
      {
        id: "C3", name: "Price & Profit worksheet", deal: "worksheet", document: false, expect: "C", remind: true, costs: { wage: 45, supplies: 12, sales: 0, device: 0 },
        // Four visits at $325, plus $310 and $525, is $2,135 a month for 11 months, and $4,850 once.
        figures: { Recurring: ["$23,485"], "One-time": ["$4,850"], Combined: ["$28,335"] },
      },
      {
        id: "C4", name: "Negotiate: drop one service, lower another", deal: "negotiate", document: false, asksClaude: true, expect: "C", message: "Thanks for sending this. We'd like to leave out the drain treatment, and could you do the fly lights for $280 a month? The rest is fine.", newPrice: "[never sent]",
        cites: ["$310 per month", "$280 per month", "Taken off"],
        paths: { keep: ["$325 per visit", "$310 per month", "$525 per month", "$28,335"], accept: ["$325 per visit", "$280 per month", "$22,230"] },
        replies: { accept: { must: [28000], may: [31000, 32500, 485000, 52500] } },
      },
      { id: "C5", name: "Apply it to the two services it is about", deal: "apply", path: "accept", shows: ["$280.00 per month", "$22,230"], expect: "C", with: { programs: 2, amounts: [32500, 28000, 485000], prices: [{ match: /rodent/i, cents: 32500, unit: "visit" }, { match: /fly/i, cents: 28000, unit: "month" }], gone: /\bdrain (?:treatment|service|work|program)s?\b|\b(?:treat\w*|servic\w*|clean\w*|foam\w*) (?:the |your |all |listed )*drains?\b|\bthree (?:services|programs)\b/i } },
    ],
  },
  D: {
    title: "Same idea, different words and numbers: 84 stations in three groups",
    device: "phone",
    rejectedKey: true,
    turns: [
      {
        id: "D1",
        name: "Generate",
        say: "Put together a one page quote for Northfield Cold Storage in Grand Rapids, MI. Mice were seen along the east wall. We'll take care of 84 outside bait stations that are already there, 28 each visit, three visits a month for 9 months, at $410 a visit. Nothing up front and nothing inside the building.",
        expect: "D",
      },
      {
        id: "D2", name: "Negotiate: a monthly budget for a per-visit price", deal: "negotiate", document: false, asksClaude: true, expect: "D", message: "Could you do this for $1,140 a month instead?", newPrice: "$380",
        // Odd figures, so that any one of them in a request would be found.
        costs: { wage: 47.31, supplies: 38.47, sales: 7.3 }, secrets: ["47.31", "4731", "38.47", "3847", "7.3"],
        cites: ["Could you do this for $1,140 a month instead?", "$410 per visit", "$380 per visit"],
        paths: { keep: ["$410 per visit", "28 of 84 stations each visit", "$11,070"], accept: ["$380 per visit", "28 of 84 stations each visit", "$10,260"] },
        replies: { keep: { must: [41000] }, accept: { must: [38000], may: [41000, 114000] } },
      },
      {
        id: "D3", name: "Negotiate: an unclear request", deal: "negotiate", document: false, asksClaude: true, expect: "D", message: "Can you do any better on this?", question: "They are hoping for 5% off.", secrets: ["47.31", "4731", "38.47", "3847", "7.3"],
        paths: { accept: ["$389.50 per visit", "$10,516.50"] },
        replies: { accept: { must: [38950], may: [41000] } },
      },
    ],
  },
  E: {
    title: "Food production plant with an audit coming up: no branded program unless it is asked for",
    device: "desktop",
    turns: [
      {
        id: "E1", name: "Food plant, audit ahead, nothing said about a program", expect: "E", names: { never: BRANDED },
        say: "Two page proposal for Maple Row Foods, a food production plant in Toledo, OH. This is an illustrative example. They have a third-party food safety audit in the spring and the QA manager wants to be ready for it. Mice were reported near receiving. Weekly service. 24 exterior bait stations and 18 interior glue boards, all already on site, all checked at every visit. $310 per visit for 12 months, no setup fee.",
      },
      { id: "E2", name: "The rep asks for Gold Medal QA", expect: "E", names: { must: /gold medal qa/i, never: STANDARDS }, keepsFacts: true, say: "Make this a Gold Medal QA proposal. Keep the price and the work the same." },
      { id: "E3", name: "The rep takes it back", expect: "E", names: { never: BRANDED }, keepsFacts: true, say: "Take Gold Medal off again, this is our standard program. Nothing else changes." },
    ],
  },
};

const FOUR = ["dock-door.jpg", "bread-rack.jpg", "warehouse.jpg", "floor-plan.png"];
Object.assign(SCENARIOS, {
  F: {
    title: "Photos, a food picture and a floor plan: only what proves a point is printed",
    device: "phone",
    turns: [
      {
        id: "F1", name: "Generate from notes and four pictures", expect: "F", attach: FOUR, names: { never: BRANDED },
        pictures: { any: ["dock-door.jpg", "warehouse.jpg", "floor-plan.png"], saved: 4 },
        say: "Proposal for Birch Hollow Distribution, a bakery distribution center in Flint, MI. Drivers reported mice at dock door 2. 36 exterior bait stations and 8 interior traps, all already in place and all checked at every visit. Twice a month, $285 per visit for 12 months, no setup fee. Photos and the floor plan are attached.",
      },
      {
        id: "F2", name: "Pictures by number, and a ring around a spot", expect: "F", keepsFacts: true,
        pictures: { on: ["dock-door.jpg", "warehouse.jpg", "floor-plan.png"], first: "warehouse.jpg", ring: { name: "dock-door.jpg", within: [0.15, 0.6, 0.5, 0.95] }, saved: 4 },
        say: "Put the floor plan in as well, use the third picture on the cover, and circle the gap under the mesh gate in picture 1.",
      },
      {
        id: "F3", name: "One picture out, and a completely different design", expect: "F", keepsFacts: true,
        pictures: { on: ["floor-plan.png"], off: ["dock-door.jpg"], saved: 4 },
        say: "Leave picture 1 out and make it completely different: white background, editorial, more white space. Keep my price.",
      },
      { id: "F4", name: "No photos keeps the plan that was asked for", expect: "F", keepsFacts: true, pictures: { on: ["floor-plan.png"], off: ["dock-door.jpg", "warehouse.jpg"], saved: 4 }, say: "No photos." },
      { id: "F5", name: "Reopen from the library", reopen: true, expect: "F", pictures: { on: ["floor-plan.png"], off: ["dock-door.jpg", "warehouse.jpg"], saved: 4 } },
    ],
  },
});

const NONE = { interior: false, squareFeet: false, setup: false };

/** What must be true of the saved job and the finished PDF. Amounts are in cents. */
export const EXPECT = {
  A: { pages: 2, customer: "Harbor Point Logistics", amounts: [50000], recurring: 50000, unit: "visit", frequency: "twice_monthly", months: 12, devices: { total: 120, perVisit: 60, existing: true }, rotation: [60, 120], strip: "120 existing stations · 60 per visit · 2 visits a month · $500 per visit · No setup fee", concern: /dock/i, duties: [/document/i, /access/i], ...NONE, once: false },
  B: { pages: 1, customer: "Lakeside Demo Warehouse", amounts: [1200000], project: 1200000, frequency: "one_time", devices: { total: 120, existing: false }, duties: [/install/i, /equipment/i, /labor/i], ...NONE, once: true },
  C: { pages: 2, customer: "Cedar Falls Packaging", amounts: [32500, 31000, 52500, 485000], programs: 3, months: 11, prices: [{ match: /rodent/i, cents: 32500, unit: "visit" }, { match: /fly/i, cents: 31000, unit: "month" }, { match: /drain/i, cents: 52500, unit: "month" }], equipmentOnce: 485000, squareFeet: false, setup: false, once: false },
  E: { pages: 2, customer: "Maple Row Foods", amounts: [31000], recurring: 31000, unit: "visit", frequency: "weekly", months: 12, anyPrograms: true, squareFeet: false, setup: false, concern: /receiving/i, once: false },
  F: { pages: [1, 4], customer: "Birch Hollow Distribution", amounts: [28500], recurring: 28500, unit: "visit", frequency: "twice_monthly", months: 12, squareFeet: false, setup: false, concern: /dock door 2|door 2/i, strip: "$285 per visit", once: false },
  D: { pages: 1, customer: "Northfield Cold Storage", amounts: [41000], recurring: 41000, unit: "visit", frequency: "custom", perMonth: 3, months: 9, devices: { total: 84, perVisit: 28, existing: true }, rotation: [28, 84], strip: "84 existing stations · 28 per visit · 3 visits a month · $410 per visit · No setup fee", concern: /east wall/i, duties: [], ...NONE, once: false },
};
