/**
 * The requests used to test the app, with the facts each finished proposal must carry.
 * A to E also run on the engine on the device, without the steps only Claude can do (claudeOnly).
 * Every customer, site, count and price here is invented.
 */
export const REP = { name: "Jordan Sample", title: "Account Manager", phone: "(313) 555-0142", email: "" };

// Internal costs for the worksheet, invented for these tests. They are typed into the app and must never leave it.
// 180 minutes at each service: 60 besides the stations, and 2 for each of 60.
const COSTS_A = { wage: 50, time: 180, fixed: 60, each: 2, supplies: 50, sales: 10, target: 50 };
const COSTS_B = { wage: 50, time: 48 * 60, crew: [3, 8, 2], device: 20, supplies: 0, sales: 10, target: 50 };
const ALL_STATIONS = "Can you check all 120 stations at every visit for the same price?";
/** Harbor Point after the counteroffer is accepted. */
const EXPANDED = { amounts: [75000], recurring: 75000, devices: { total: 120, perVisit: 120, existing: true }, rotation: null, everyVisit: 120, notNow: /\b(?:60|sixty|remaining stations|rotat\w+|alternat\w+)\b/i, strip: "$750 per visit" };

/** Audit standards nobody mentioned, and branded programs nobody asked for. */
const STANDARDS = /\b(?:SQF|BRC(?:GS)?|AIB|HACCP|GFSI|FSMA|FSSC|PrimusGFS|ISO \d{4,}|certif\w+|accredit\w+)\b/i;
const BRANDED = new RegExp(`${STANDARDS.source}|\\b(?:gold[- ]medal|precision protection|vital ?clean|air ?remedi)\\b`, "i");

/** Facts of the past proposal in papers/past-proposal.txt. They may never reach another customer's document. */
export const PAST = /Harrow|Tamsin|Casey|Morgan|Building C|door 9|\bracking\b|\$612|34 stations|24 hours/i;

/** What of a proposal may never go along with a map: its customer, people, price, costs and private notes. */
const MAP_PRIVATE = /Meridian|Robin|Toledo|4417|\$|\b(?:450|390|210)\b/i;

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
      { id: "A3", name: "Price revision", say: "Change the price to $465 per visit. Everything else stays the same.", expect: "A", with: { amounts: [46500], recurring: 46500, strip: "120 existing stations · 60 per visit · 2 visits a month · $465 per visit · No setup fee" }, keepsFacts: ["price"], onlyAmount: ["$500", "$465"] },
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
      { id: "A11", name: "Apply the counteroffer, and Claude updates the wording", deal: "apply", asksClaude: true, changesText: true, path: "counter", shows: ["$500.00 per visit", "$750.00 per visit", "$18,000", "120 h"], expect: "A", with: EXPANDED },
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
      { id: "A15", name: "Reopen the amended deal", reopen: true, expect: "A", with: EXPANDED },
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
        figures: { Combined: ["$12,000", "$6,000", "48 hours", "50.00%"] },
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
        id: "C4", claudeOnly: true, name: "Negotiate: drop one service, lower another", deal: "negotiate", document: false, asksClaude: true, expect: "C", message: "Thanks for sending this. We'd like to leave out the drain treatment, and could you do the fly lights for $280 a month? The rest is fine.", newPrice: "[never sent]",
        cites: ["$310 per month", "$280 per month", "Taken off"],
        paths: { keep: ["$325 per visit", "$310 per month", "$525 per month", "$28,335"], accept: ["$280 per month", "$22,230"] },
        replies: { accept: { must: [28000], may: [31000, 32500, 485000, 52500] } },
      },
      { id: "C5", claudeOnly: true, name: "Apply it to the two services it is about, and Claude updates the wording", deal: "apply", asksClaude: true, changesText: true, path: "accept", shows: ["$280.00 per month", "$22,230"], expect: "C", with: { programs: 2, amounts: [32500, 28000, 485000], prices: [{ match: /rodent/i, cents: 32500, unit: "visit" }, { match: /fly/i, cents: 28000, unit: "month" }], gone: /\bdrain (?:treatment|service|work|program)s?\b|\b(?:treat\w*|servic\w*|clean\w*|foam\w*) (?:the |your |all |listed )*drains?\b|\bthree (?:services|programs)\b/i } },
    ],
  },
  D: {
    title: "Same idea, different words and numbers: 84 stations in three groups",
    device: "phone",
    rejectedKey: true,
    memory: true,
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
        id: "D3", claudeOnly: true, name: "Negotiate: an unclear request", deal: "negotiate", document: false, asksClaude: true, expect: "D", message: "Can you do any better on this?", question: "They are hoping for 5% off.", secrets: ["47.31", "4731", "38.47", "3847", "7.3"],
        paths: { accept: ["$389.50 per visit", "$10,516.50"] },
        replies: { accept: { must: [38950], may: [41000] } },
      },
      { id: "D4", name: "The one-tap check in Settings", trial: true, document: false, asksClaude: true, claudeOnly: true, expect: "D" },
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
      { id: "E2", claudeOnly: true, name: "The rep asks for Gold Medal QA", expect: "E", names: { must: /gold medal qa/i, never: STANDARDS }, keepsFacts: true, say: "Make this a Gold Medal QA proposal. Keep the price and the work the same." },
      { id: "E3", claudeOnly: true, name: "The rep takes it back", expect: "E", names: { never: BRANDED }, keepsFacts: true, say: "Take Gold Medal off again, this is our standard program. Nothing else changes." },
    ],
  },
};

/** Birch Street Diner at two hours a service: $480, and twice that for the first one. */
const DINER_2H = { amounts: [30000, 48000, 96000], recurring: 48000, first: 96000, strip: "2 hr per service · Monthly · $480 per service · $960 initial service" };
/** The Oaks with 40 apartments at each service: 40 × $20 and $35 for ten minutes. Nothing may be left of 30 apartments and four months. */
const OAKS_40 = { recurring: 83500, duties: [/40 of (?:the )?120 apartments/i, /every (?:3|three) months/i, /lobby, laundry and trash rooms/i], never: [/\b(?:30|thirty) (?:of (?:the|your) )?(?:120 )?(?:apartments|units|homes)/i, /(?:every|over|within|in) (?:4|four) months/i] };

const FOUR = ["dock-door.jpg", "bread-rack.jpg", "warehouse.jpg", "floor-plan.png"];
Object.assign(SCENARIOS, {
  F: {
    claudeOnly: true,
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
        // "More white space" may cost a page or two.
        id: "F3", name: "One picture out, and a completely different design", expect: "F", with: { pages: [1, 6] }, keepsFacts: true,
        pictures: { on: ["floor-plan.png"], off: ["dock-door.jpg"], saved: 4 },
        say: "Leave picture 1 out and make it completely different: white background, editorial, more white space. Keep my price.",
      },
      { id: "F4", name: "No photos keeps the plan that was asked for", expect: "F", with: { pages: [1, 6] }, keepsFacts: true, pictures: { on: ["floor-plan.png"], off: ["dock-door.jpg", "warehouse.jpg"], saved: 4 }, say: "No photos." },
      { id: "F5", name: "Reopen from the library", reopen: true, expect: "F", with: { pages: [1, 6] }, pictures: { on: ["floor-plan.png"], off: ["dock-door.jpg", "warehouse.jpg"], saved: 4 } },
    ],
  },
});

/**
 * Rough notes the way a rep types them, one kind of site after another. No design is chosen, no
 * customer is named where a rep wouldn't, and no branded program may appear.
 */
const PLAIN = { never: BRANDED };
Object.assign(SCENARIOS, {
  G: {
    claudeOnly: true,
    title: "Packaging plant from rough notes, with the rep's master memory loaded",
    device: "phone",
    memory: true,
    turns: [
      { id: "G1", name: "Rough notes, no customer name", expect: "G", names: PLAIN, say: "Packaging plant. Quality manager reported mice near receiving. 16 inside monitors. 20 outside stations. Equipment $900. Twice a month at $205 a visit. Make it customer facing." },
      {
        id: "G2", name: "One light more, another rate, no totals", expect: "G", names: PLAIN,
        with: { totals: false, charges: { recurring: ["$185 per visit"], once: [90000, 29000] }, amounts: [18500, 29000, 90000], counts: { interior: 17, exterior: 20 } },
        say: "add one fly light $290 for equipment. actually make service $185 per visit. DO NOT do any totals.",
      },
      {
        id: "G3", name: "More on one subject", expect: "G", names: PLAIN, keepsFacts: true, changesText: true,
        with: { totals: false, charges: { recurring: ["$185 per visit"], once: [90000, 29000] }, amounts: [18500, 29000, 90000], counts: { interior: 17, exterior: 20 } },
        say: "Elaborate a little on rodent control",
      },
    ],
  },
  H: {
    claudeOnly: true,
    title: "Solar site for the owners, half of the stations at each visit",
    device: "desktop",
    turns: [
      { id: "H1", name: "Rough notes", expect: "H", names: PLAIN, say: "Solar site. 104 existing stations, 52 each visit, other half next visit. Two visits per month. $390 each visit. No setup. Explain it to ownership." },
      { id: "H2", name: "Length, look and where the price stands", expect: "H", names: PLAIN, keepsFacts: true, with: { pages: 2, priceLater: true, white: true }, say: "Keep it two pages. No price on page one. White background, black text, Orkin red, no fancy illustrations." },
      { id: "H3", name: "A change that doesn't add up is asked about", expect: "H", held: /104|every station|rotation/i, say: "Change 52 to 54 per visit" },
      { id: "H4", name: "One tap answers it", expect: "H", tap: /then the last 50/, with: { pages: 2, priceLater: true, white: true, rotation: [54, 104], devices: { total: 104, existing: true }, duties: [/\b(?:50|fifty)\b/i] } },
    ],
  },
  I: {
    claudeOnly: true,
    title: "A restaurant that turns out to be a distribution warehouse",
    device: "phone",
    memory: true,
    turns: [
      { id: "I1", name: "Rough notes", expect: "I", names: PLAIN, say: "Restaurant. Weekly interior $145 per visit. Exterior once a month included. Web removal on initial only." },
      { id: "I2", name: "The kind of site was wrong", expect: "I", names: PLAIN, keepsFacts: true, changesText: true, with: { never: [/\b(?:restaurant|kitchen|dining|diners?|guests?|menu)\b/i, /\$\d+[^.]{0,20}per month/i], duties: [/warehouse/i] }, say: "Actually a distribution warehouse" },
    ],
  },
  J: {
    claudeOnly: true,
    title: "A clinic and a warehouse, with the rep's own agreement at the end",
    device: "desktop",
    turns: [
      { id: "J1", name: "Two sites, no total", expect: "J", names: PLAIN, say: "Two locations. One clinic and one warehouse. $260 per month at each. Same monthly exterior service. No all location total." },
      { id: "J2", name: "An agreement nobody attached is asked for", expect: "J", names: PLAIN, keepsFacts: true, asks: /agreement/i, with: { never: [/\$520/, /\b(?:hereby|terms and conditions|signature|in witness)\b/i] }, say: "Make page two shorter and put the agreement last" },
      { id: "J3", name: "The attached agreement goes last, unchanged", expect: "J", names: PLAIN, keepsFacts: true, attach: ["../papers/service-agreement.pdf"], paper: "scripts/live/papers/service-agreement.pdf", with: { pages: [3, 7] }, say: "Put this agreement last." },
    ],
  },
  K: {
    claudeOnly: true,
    title: "Food production: four interior visits, a monthly exterior and itemized equipment",
    device: "desktop",
    memory: true,
    turns: [
      {
        id: "K1", name: "Full notes with both totals", expect: "K", names: PLAIN,
        say: "Proposal for Willow Bend Foods, a food production plant in Dayton, Ohio. The plant manager decides. Mice were reported at the dock door in Bay 3. 28 interior traps, 22 exterior stations and 4 fly lights. Interior service four times a month at $355 per visit. Exterior service once a month at $260, during one of those visits. Equipment is $1,090, plus three new fly lights at $620 each and a $275 sconce, installation included. Show the monthly total and the total due at installation. Include the Triple Guarantee and InSite reporting.",
      },
      {
        id: "K2", name: "New place, new price, shorter", expect: "K", names: PLAIN, changesText: true,
        with: { concern: /bay 2/i, never: [/\bbay 3\b/i, /\$355|\$1,680/], charges: { recurring: ["$370 per visit", "$260 per visit"], once: [109000, 186000, 27500] }, amounts: [26000, 27500, 37000, 62000, 109000, 174000, 186000, 322500] },
        say: "Move the issue to Bay 2, make interior service $370 per visit, and keep the explanation shorter.",
      },
      {
        id: "K3", name: "A completely different presentation", expect: "K2", names: PLAIN, keepsFacts: true, sameStory: true, with: { white: true },
        say: "Completely different design: white background, editorial, no photos. Keep everything else.",
      },
      { id: "K4", name: "A change on page two only", expect: "K2", names: PLAIN, keepsFacts: true, pageTwo: true, with: { white: true }, say: "On page two, make the first section of text a little shorter. Leave page one exactly as it is." },
      { id: "K5", name: "Compare the last change", expect: "K2", compare: true, document: false },
      { id: "K6", name: "Reopen from the library", expect: "K2", reopen: true, with: { white: true } },
      { id: "K7", name: "Undo the change on page two", expect: "K2", undo: true, undoesText: true, with: { white: true } },
    ],
  },
  L: {
    claudeOnly: true,
    title: "A small repair job with one option",
    device: "phone",
    memory: true,
    turns: [
      { id: "L1", name: "One page, a long name, an option", expect: "L", names: PLAIN, say: "One-time job for Northern Great Lakes Regional Produce Storage and Distribution Cooperative in Grand Rapids, MI. Seal six gaps along the north wall where a mouse was seen, $1,350 for the whole job, materials included. No photos. Optional: a door sweep for the back door, $185 if they want it. One page." },
      { id: "L2", name: "The customer takes the option", expect: "L", names: PLAIN, with: { charges: { once: [135000, 18500] }, duties: [/door sweep/i], never: [/\boptional\b/i] }, say: "They want the door sweep. Add it to the job." },
    ],
  },
  N: {
    claudeOnly: true,
    title: "A finished proposal as a private style reference",
    device: "phone",
    memory: true,
    turns: [
      { id: "N1", name: "Style reference", document: false, style: { file: "past-proposal.txt", never: PAST } },
      {
        id: "N2", name: "In that style", expect: "N", builtLike: "past-proposal", never: PAST,
        say: "Proposal for Cobalt Ridge Distribution in Toledo. Their drivers reported mice by dock 5. 40 existing exterior stations, all checked every month, $240 per visit. Goes to the warehouse manager.",
      },
      {
        id: "N3", name: "Import", document: false,
        import: {
          file: "past-proposal.txt",
          finds: { customer: /Harrow Lane Storage/, stations: /\b34\b/, price: /\$612/ },
          makes: { customer: "Harrow Lane Storage", devices: 34, price: 61200, schedule: "twice_monthly" },
        },
      },
    ],
  },
  // One assistant over the whole window. Every question costs one real answer, and the news is the only thing that isn't made up.
  O: {
    claudeOnly: true,
    title: "Pest Intelligence over the whole window: what to inspect, a scope, an email, a buyer, the standard and the news",
    device: "desktop",
    memory: true,
    turns: [
      { id: "O1", name: "The Dashboard turns to dust, and the assistant opens in its place", document: false, stellar: "open", fields: { "Customer name": "Meridian Works", Contact: "Robin Example", City: "Toledo", State: "OH" }, note: "Gate code 4417. Their last vendor charged $390." },
      { id: "O2", name: "What to inspect, and what to tell the customer", document: false, asksClaude: true, stellar: "inspect", ask: "We found small flies near a dishwasher. What should I inspect and how do I explain it to the customer?" },
      { id: "O3", name: "That becomes a weekly scope", document: false, asksClaude: true, stellar: "scope", ask: "Turn that into a weekly scope." },
      { id: "O4", name: "Home and back, then the customer email", document: false, asksClaude: true, stellar: "email", ask: "Write the customer email." },
      { id: "O5", name: "A buyer to practice with", document: false, asksClaude: true, stellar: "practice", ask: "Play a warehouse manager who thinks my price is too high. Coach me after I respond.", respond: "I understand. Our service covers twice as many doors as the other bid. Which doors worry you most?" },
      { id: "O6", name: "A scope held against the Master Memory", document: false, asksClaude: true, stellar: "standard", ask: "Use our Master Memory to review this scope: weekly fly service around the dishwasher, 12 months." },
      { id: "O7", name: "News right after the private question", document: false, asksClaude: true, stellar: "news", ask: "Search for the latest news about spotted lanternfly in Michigan.", about: [/lantern ?-?fl(?:y|ies)/i, /michigan/i] },
      { id: "O8", name: "What is left behind", document: false, stellar: "after", questions: 7 },
    ],
  },
  P: {
    claudeOnly: true,
    title: "Pest Intelligence: a question, a lost connection and a photo",
    device: "phone",
    turns: [
      { id: "P1", name: "A pest question", document: false, intel: "question", ask: "Small flies keep coming out of the floor drains in a restaurant kitchen. What are they most likely, and what actually fixes it?", about: /drain fl|moth fl|phorid|fruit fl/i },
      { id: "P2", name: "A follow-up without a connection", document: false, intel: "followUp", ask: "How do I find out which drain they come from?", after: "floor drains in a restaurant kitchen" },
      { id: "P3", name: "A photo without a word", document: false, intel: "photo", file: "insect.jpg", about: /(?:cock)?roach/i },
      { id: "P4", name: "Closed and opened again", document: false, intel: "reopen" },
    ],
  },
  Q: {
    claudeOnly: true,
    title: "Pest Intelligence: a customer, what is new, and lookups switched off",
    device: "desktop",
    turns: [
      // A public place, only to have something that can be looked up. The second one is invented.
      { id: "Q1", name: "Research a customer", document: false, intel: "customer", who: "Smithsonian's National Zoo, Washington, DC", about: /zoo/i },
      { id: "Q2", name: "A customer that doesn't exist", document: false, intel: "unknown", ask: "Research this customer before my first visit: Quillfeather & Tamsin Orchard Refrigeration, Blissfield Corners, Michigan" },
      { id: "Q3", name: "Industry updates", document: false, intel: "news" },
      { id: "Q4", name: "Web lookups switched off", document: false, intel: "noWeb", ask: "What is the difference between a bait station and a snap trap, in two sentences?" },
      { id: "Q5", name: "Delete", document: false, intel: "remove" },
    ],
  },
  // The figures of the approved design, so the finished screens can be held against it.
  R: {
    claudeOnly: true,
    title: "The desktop screens: from notes on the Dashboard to the branch handoff",
    device: "desktop",
    turns: [
      {
        id: "R1", name: "Notes on the Dashboard", expect: "R", names: PLAIN, desk: "start",
        notes: "Proposal for Alder Creek Distribution, a distribution warehouse in Toledo, Ohio, for the warehouse manager. I saw daylight under the door at Dock 4. They reported two damaged cartons after overnight deliveries. The cause isn't confirmed. Service the 80 existing exterior bait stations twice a month, 40 at the first visit and the other 40 at the second. $600 per visit, no setup fee, 12 months.",
      },
      { id: "R2", name: "The Dashboard afterwards", document: false, desk: "home", customer: "Alder Creek Distribution", deal: ["80 exterior bait stations", "40 at each service", "Twice monthly", "All 80 checked once per month", "$600 per service", "No initial charge"] },
      { id: "R3", name: "Proposal review", document: false, desk: "review" },
      { id: "R4", name: "Profitability", document: false, desk: "profit", costs: { wage: 40, time: 154, fixed: 74, each: 2, supplies: 60, sales: 15, travel: 45 }, shows: ["$14,400", "$2,464", "$1,440", "$1,080", "$2,160", "$7,144", "$7,256", "50.39%", "40 exterior bait stations at each service"] },
      {
        id: "R5", name: "Negotiation", document: false, asksClaude: true, desk: "negotiate", message: "Can you check all 80 stations both times for the same $600 per service?",
        asked: ["80 stations both times", "\u2212$1,280", "50.39%", "41.50%", "+32 h", "$5,976", "Price held", "40 original", "40 additional"], marks: [40, 40], price: "$600", hold: "Price 80 to keep margin", kept: ["50.39%", "+32 h"],
      },
      { id: "R6", name: "Back, Forward and a refresh", document: false, desk: "history" },
      { id: "R7", name: "The window changes while typing", document: false, desk: "resize", add: "insect.jpg" },
      { id: "R8", name: "Operations handoff", document: false, desk: "handoff", contact: "Lee Sample, receiving desk", shows: ["Tasks, in this order", "Dock 4", "40 exterior bait stations", "All 80 checked once per month", "Access, contacts and open questions"] },
      { id: "R9", name: "Pest Intelligence", document: false, asksClaude: true, desk: "research", customer: "Alder Creek", observed: /daylight/i, reported: /carton/i },
      { id: "R10", name: "A sentence from the field goes into the proposal", expect: "R", names: PLAIN, keepsFacts: true, changesText: true, say: "Add one sentence: we will compare our Dock 4 inspection records with their receiving log and go over it together after 60 days." },
      { id: "R11", name: "Every other screen", document: false, desk: "apart" },
    ],
  },
  // Two made-up accounts next to each other, and the rotation that once stopped a correct PDF.
  S: {
    claudeOnly: true,
    title: "Two accounts on a desktop: a rotating route, research of its own, the margin, a discount and the handoff",
    device: "desktop",
    turns: [
      { id: "S1", name: "No proposal yet, then the rotating route", expect: "S", names: PLAIN, desk: "draft", notes: "Proposal for Meridian Fold Demo Warehouse, a distribution warehouse in Toledo, Ohio. I saw daylight under the door at Dock 4. Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. Check Dock 4 on both services. No initial charge." },
      { id: "S2", name: "A sentence is added", expect: "S", names: PLAIN, keepsFacts: true, changesText: true, say: "Add one sentence: we will go over the Dock 4 findings with the warehouse manager after 60 days." },
      {
        id: "S3", name: "Wrong sentences are stopped, named and fixed", expect: "S", names: PLAIN, desk: "controls", right: "All 80 stations are checked monthly.",
        wrong: [["Service is provided once a month.", "Schedule doesn't match the quote", /twice monthly/i], ["All 80 stations are inspected at each service.", "More coverage than the quote", /40 of 80/], ["The price is $600 per month.", "Wrong billing unit", /\$600(?:\.00)? per service/]],
      },
      { id: "S4", name: "A second account: two schedules and a one-time job", expect: "T", names: PLAIN, desk: "second", notes: "Proposal for Northline Demo Packaging, a carton plant in Findlay, Ohio. Inside: 12 existing interior traps, all checked at every service, weekly at $140 per service. Outside: 30 existing exterior bait stations, all checked once a month at $230 per service. One time: seal the gap at the west dock door for $450. No setup fee." },
      { id: "S5", name: "Research that belongs to nobody", document: false, asksClaude: true, desk: "independent", ask: "What draws rodents to a loading dock at night, and what should I check first?" },
      { id: "S6", name: "Research linked to one account, then to the other, and back", document: false, asksClaude: true, desk: "linked", note: /daylight/i, found: "Rodents follow the edge of a wall and can use a gap the width of a pencil.", other: "What should I look at on the seal of a dock door?" },
      { id: "S7", name: "One name twice, a refresh, a deletion and a second tab", document: false, desk: "drafts", typed: "Not sent yet: how do rodents find a dock?" },
      {
        id: "S8", name: "The margin first", document: false, desk: "margin", costs: { wage: 40, time: 154, fixed: 74, each: 2, supplies: 60, sales: 15, travel: 45 }, lead: ["50.39%", "$7,256", "$14,400", "$7,144"],
        table: [["$600", "50.39%", "$7,256"], ["$540", "46.54%", "\u22123.85", "$6,032"], ["$600", "41.50%", "\u22128.89", "$5,976", "+32 h"]], target: { margin: 45, price: "$519.17" },
      },
      { id: "S9", name: "The branch reads what to do, in order", document: false, desk: "tasks", contact: "Lee Sample, receiving desk", promised: /60 days/, order: [/^(?:01 )?Dock 4 Both services Check Dock 4\./i, /Route A First service each month Inspect 40 /i, /Route B Second service each month Inspect the other 40 /i] },
      {
        id: "S10", name: "Ten percent off, and what a smaller scope costs", document: false, asksClaude: true, desk: "discount", message: "We like the plan. Could you take 10% off the price?", devices: 20,
        original: ["50.39%", "$7,256", "All 80 checked once per month"], discount: ["\u22123.85 points", "46.54% margin", "\u2212$1,224", "$6,032"], counter: ["20 of 80 at each service", "At most 40 of 80 checked each month", "$540"],
        lost: /Monthly coverage is lost.*20 stations at two services a month is 40 of 80/i, says: [/\$540(?:\.00)? per service/, /\b20\b/, /\b80\b/], change: ["$540", "20"],
      },
      { id: "S11", name: "The live check in one tab, the work in the other", document: false, asksClaude: true, desk: "check" },
      { id: "S12", name: "The smaller scope is agreed, and the wording follows", expect: "S2", names: PLAIN, asksClaude: true, changesText: true, desk: "applied" },
    ],
  },
  U: {
    claudeOnly: true,
    title: "No frequency was given: the app says which one it assumed, until it is told",
    device: "desktop",
    turns: [
      { id: "U1", name: "Notes without a schedule", document: false, asksClaude: true, desk: "unsaid", notes: "Proposal for Brightwater Demo Storage, a self storage site in Akron, Ohio. Exterior rodent monitoring at $310 per service. There are 36 existing exterior stations, and all of them are inspected at every service. No initial charge." },
      { id: "U2", name: "The schedule is given in the chat", document: false, asksClaude: true, desk: "told", tell: "Service is once a month." },
    ],
  },
  // The rep says how long it takes. The app does the sums, asks about the first service once and keeps the way there private.
  V: {
    claudeOnly: true,
    title: "Time per service at the rep's own rate, the initial service in one tap, and a negotiated price it follows",
    device: "phone",
    turns: [
      {
        id: "V1", name: "Time and rate in words", expect: "V", names: PLAIN, first: /^2×/,
        say: "Proposal for Birch Street Diner, a restaurant in Ann Arbor, Michigan. This is an illustrative example. Monthly exterior rodent service. 12 exterior bait stations are already there and all of them are checked at every service. It takes an hour and a half each service at $240 an hour, two technicians. Equipment is $300, billed once and separately.",
      },
      { id: "V2", name: "More time per service", expect: "V", names: PLAIN, keepsFacts: ["price", "initial", "time"], with: DINER_2H, say: "Make it 2 hours per service." },
      { id: "V3", name: "Only the wording", expect: "V", names: PLAIN, keepsFacts: true, changesText: true, with: DINER_2H, say: "Rewrite the opening so it sounds warmer. Keep everything else." },
      {
        id: "V4", name: "The customer asks for a lower price", deal: "negotiate", document: false, asksClaude: true, expect: "V", message: "We like it. Could you do $450 per service?",
        costs: { wage: 50, first: 180, supplies: 20, sales: 0 }, cites: ["$480 per service", "$450 per service"],
        paths: { keep: ["$480 per service"], accept: ["$450 per service"] },
        replies: { keep: { must: [48000], may: [30000, 96000] }, accept: { must: [45000], may: [30000, 48000, 90000] } },
      },
      {
        id: "V5", name: "The initial service follows the new price, and it is said before the yes", deal: "apply", asksClaude: true, path: "accept", shows: ["The initial service is tied to this price", "from $960.00 to $900.00", "$450.00 per service"],
        expect: "V", names: PLAIN, with: { amounts: [30000, 45000, 90000], recurring: 45000, first: 90000, strip: "$450 per service · $900 initial service" },
      },
      { id: "V6", name: "Reopen from the library", reopen: true, expect: "V", with: { amounts: [30000, 45000, 90000], recurring: 45000, first: 90000, strip: "$450 per service · $900 initial service" } },
    ],
  },
  W: {
    claudeOnly: true,
    title: "Apartments: the doors of one service, one time for the common areas, and another rotation",
    device: "desktop",
    turns: [
      {
        id: "W1", name: "Doors and common areas in words", expect: "W", names: PLAIN, first: /^2×/,
        say: "Proposal for The Oaks Apartments, a 120-unit apartment community in Lansing, Michigan, for the property manager. This is an illustrative example. Monthly general pest service. 30 units at each service at $20 per door. Include the lobby, laundry and trash rooms, 10 minutes combined.",
      },
      {
        id: "W2", name: "More apartments at each service", expect: "W", names: PLAIN, keepsFacts: ["price", "initial", "doors"],
        with: { ...OAKS_40, amounts: [83500, 167000], first: 167000, strip: "40 of 120 apartments per service · Lobby, laundry and trash rooms · Monthly · $835 per service · $1,670 initial service" },
        say: "Do 40 units at each service instead.",
      },
      {
        id: "W3", name: "Three times for the initial service", expect: "W", names: PLAIN, keepsFacts: ["initial", "times"],
        with: { ...OAKS_40, amounts: [83500, 250500], first: 250500, strip: "$835 per service · $2,505 initial service" },
        say: "Make the initial service 3 times the regular price.",
      },
      {
        id: "W4", name: "What the branch reads", deal: "handoff", document: false, expect: "W",
        sheet: [/40 of (?:the )?120 apartments/i, /every 3 months/i, /lobby, laundry and trash rooms/i], asks: [/which apartments/i], never: [/per door|\b210\b|10 min/i],
      },
    ],
  },
  // The editor's own words are the brief: a parts warehouse with exact sizes and counts. Every site and note is invented.
  X: {
    claudeOnly: true,
    title: "Placement maps: drawn from words, changed in words, from a picture, and around a building",
    device: "desktop",
    turns: [
      {
        id: "X1", name: "A proposal by hand", document: false, map: "start", price: "450",
        fields: { "Customer name": "Meridian Works", Contact: "Robin Example", City: "Toledo", State: "OH" }, note: "Gate code 4417. Their last vendor charged $390.",
      },
      {
        id: "X2", name: "The site from a description", document: false, asksClaude: true, map: "draw", never: MAP_PRIVATE,
        brief: "Parts warehouse, 90 feet by 60 feet. Put two receiving doors on the north wall, one staff entrance in the middle of the south wall, a small staff office in the southwest corner and three rows of racks in the middle. Place one monitor on each side of each receiving door.",
      },
      {
        id: "X3", name: "A change in words", document: false, asksClaude: true, map: "change", never: MAP_PRIVATE,
        notes: ["Ask for Robin Example before moving the pallet.", "", "Key 4417 opens the cage.", ""],
        words: "Move monitor 3 to the right side of the staff entrance and remove monitor 2. Keep everything else as it is.",
      },
      { id: "X4", name: "More devices in words", document: false, asksClaude: true, map: "add", never: MAP_PRIVATE, words: "Add two bait stations inside the staff office, along its west wall." },
      {
        id: "X5", name: "A room from a picture", document: false, asksClaude: true, map: "picture", never: new RegExp(`${MAP_PRIVATE.source}|Mariner`, "i"), suite: "maps/examples/Receiving.json",
        brief: "The room in the picture is 72 feet wide and 40 feet deep. The long wall at the back is north. Draw it with its walls, doors and larger fixtures. No devices yet.",
      },
      {
        id: "X6", name: "Stations around a building", document: false, asksClaude: true, map: "around", never: MAP_PRIVATE,
        brief: "Distribution building, 120 feet by 80 feet. Only the outside matters: place 12 bait stations around the building, evenly spaced.",
      },
      { id: "X7", name: "The PDF with all the maps", document: false, map: "pdf", hidden: ["4417", "$390", "Robin Example before", "No devices yet", "Only the outside matters"] },
    ],
  },
  // Real public places, because a search for made-up ones finds nothing. The address is a public convention center. No business is named here, and none is expected.
  Y: {
    claudeOnly: true,
    title: "Field Intelligence: a territory, an address, surveys, a bid, an award, and cancel",
    device: "desktop",
    turns: [
      { id: "Y1", name: "The workspace, next to a proposal with private notes", document: false, field: "start", fields: { "Customer name": "Meridian Works", Contact: "Robin Example", City: "Toledo", State: "OH" }, note: "Gate code 4417. Their last vendor charged $390." },
      { id: "Y2", name: "A territory outside Detroit", document: false, asksClaude: true, field: "scan", territory: "Columbus, OH", days: 180, signals: ["opening", "expansion", "distribution", "inspection"] },
      { id: "Y3", name: "One public address", document: false, asksClaude: true, field: "site", address: "400 North High Street, Columbus, OH 43215" },
      { id: "Y4", name: "State surveys", document: false, asksClaude: true, field: "documents", topic: "surveys", where: "Columbus, OH", words: "nursing home inspection reports", telling: /columbus|ohio/i },
      { id: "Y5", name: "A state or local bid", document: false, asksClaude: true, field: "documents", bids: true, topic: "tender", where: "Ohio", words: "pest control", telling: /ohio|pest/i },
      { id: "Y6", name: "An award or a renewal", document: false, asksClaude: true, field: "documents", bids: true, topic: "awards", where: "Ohio", words: "pest control", telling: /ohio|pest/i },
      { id: "Y7", name: "Cancel", document: false, field: "cancel", where: "Michigan", words: "integrated pest management" },
    ],
  },
  M: {
    claudeOnly: true,
    title: "A city bid with a required order and an alternate",
    device: "desktop",
    turns: [
      {
        id: "M1", name: "Bid", expect: "M", names: { never: new RegExp(BRANDED.source.replace("|certif\\w+", ""), "i") }, asks: /licen[sc]e/i,
        say: "Bid for the City of Fairmont Public Works transit garage. They want this order: scope, schedule, pricing, reporting. Base bid: 40 exterior stations serviced monthly, $325 per month. Alternate 1: 12 interior traps, $95 per month. Service only on weekdays between 6 and 10 a.m. They also require a copy of our state pesticide license. I don't have it yet, so remind me and don't say it's attached.",
      },
    ],
  },
});

const NONE = { interior: false, squareFeet: false, setup: false };

const PRODUCTION = { customer: "Willow Bend Foods", pages: [2, 6], squareFeet: false, schedules: ["4 a month", "monthly"], counts: { interior: 32, exterior: 22 }, duties: [/triple guarantee/i, /insite/i, /\$620 each/i] };

/** What must be true of the saved job and the finished PDF. Amounts are in cents. */
/** The visits come twice a month. Each station doesn't, unless the sentence says how they take turns. */
const TOO_MUCH = /stations (?:are )?(?:checked|serviced|inspected) twice (?:a|per) month(?![^.\n]{0,60}(?:altern|rotat|turn|route|group|half|\d+ ))/i;
/** What was right for two groups of 40 and isn't for four of 20. */
const OLD_GROUPS = [/\bboth (?:\w+ )?(?:routes|groups)\b/i, /\b(?:into|between) two (?:\w+ )?(?:routes|groups)\b/i, /\btwo routes\b/i, /\broutes? a (?:and|&) (?:route )?b\b/i];

/** A time, a rate, a price per door or a multiple. An access window of hours would be fine, but these jobs have none. */
const RATE_WORDS = /\$\s?(?:240|210|20)(?:\.00)?\b|\b(?:\d+(?:\.\d+)?|an?|one|two|ten|half an)[ -](?:and a half[ -])?(?:hours?|hrs?|minutes?|mins?)\b|\btwo technicians\b|\bper door\b|\d\s?×|\b(?:twice|double|three times|two times) the (?:regular|usual|normal|monthly)/i;

export const EXPECT = {
  V: { pages: [1, 4], customer: "Birch Street Diner", amounts: [30000, 36000, 72000], recurring: 36000, unit: "visit", frequency: "monthly", devices: { total: 12 }, squareFeet: false, first: 72000, privateWork: RATE_WORDS, strip: "1 hr 30 min per service · Monthly · $360 per service · $720 initial service", once: false },
  W: { pages: [1, 4], customer: "The Oaks Apartments", amounts: [63500, 127000], recurring: 63500, unit: "visit", frequency: "monthly", squareFeet: false, first: 127000, privateWork: RATE_WORDS, duties: [/30 of (?:the )?120 apartments/i, /every (?:4|four) months/i, /lobby, laundry and trash rooms/i], strip: "30 of 120 apartments per service · Lobby, laundry and trash rooms · Monthly · $635 per service · $1,270 initial service", once: false },
  R: { pages: [1, 4], customer: "Alder Creek Distribution", amounts: [60000], recurring: 60000, unit: "visit", frequency: "twice_monthly", months: 12, devices: { total: 80, perVisit: 40, existing: true }, rotation: [40, 80], strip: "80 existing stations · 40 per visit · 2 visits a month · $600 per visit · No setup fee", concern: /dock 4/i, ...NONE, once: false },
  S: { pages: [1, 4], customer: "Meridian Fold Demo Warehouse", amounts: [60000], recurring: 60000, unit: "visit", frequency: "twice_monthly", devices: { total: 80, perVisit: 40, existing: true }, rotation: [40, 80], strip: "80 existing stations \u00b7 40 per visit \u00b7 2 visits a month \u00b7 $600 per visit \u00b7 No setup fee", concern: /dock 4/i, ...NONE, once: false, never: [...(NONE.never ?? []), TOO_MUCH] },
  S2: { pages: [1, 4], customer: "Meridian Fold Demo Warehouse", amounts: [54000], recurring: 54000, unit: "visit", frequency: "twice_monthly", devices: { total: 80, perVisit: 20, existing: true }, rotation: [20, 80], strip: "80 existing stations \u00b7 20 per visit \u00b7 2 visits a month \u00b7 $540 per visit \u00b7 No setup fee", concern: /dock 4/i, notNow: /(?:all 80|every (?:one|station)|each station)[^.]{0,80}(?:once (?:a|per) month|each month|every month)/i, ...NONE, once: false, never: [...(NONE.never ?? []), TOO_MUCH, ...OLD_GROUPS] },
  T: { pages: [1, 4], customer: "Northline Demo Packaging", amounts: [14000, 23000, 45000], charges: { recurring: ["$140 per visit", "$230 per visit"], once: [45000] }, schedules: ["weekly", "monthly"], anyPrograms: true, counts: { interior: 12, exterior: 30 }, squareFeet: false, setup: false, duties: [/west dock door/i], never: [/\$\d+[^.]{0,20}per month/i], once: false },
  G: { pages: [1, 4], amounts: [20500, 90000], charges: { recurring: ["$205 per visit"], once: [90000] }, schedules: ["twice_monthly"], counts: { interior: 16, exterior: 20 }, frequency: "twice_monthly", squareFeet: false, totals: false, concern: /receiving/i, duties: [/visit log/i], once: false },
  H: { pages: [1, 4], amounts: [39000], recurring: 39000, unit: "visit", frequency: "twice_monthly", devices: { total: 104, perVisit: 52, existing: true }, rotation: [52, 104], ...NONE, once: false },
  I: { pages: [1, 4], amounts: [14500], charges: { recurring: ["$145 per visit"] }, schedules: ["weekly", "monthly"], anyPrograms: true, squareFeet: false, duties: [/\bwebs?\b/i, /visit log/i], never: [/\$\d+[^.]{0,20}per month/i], once: false },
  J: { pages: [1, 4], amounts: [26000], charges: { recurring: ["$260 per month", "$260 per month"] }, schedules: ["monthly", "monthly"], programs: 2, interior: false, squareFeet: false, never: [/\$520/], duties: [/clinic/i, /warehouse/i], once: false },
  K: { ...PRODUCTION, anyPrograms: true, charges: { recurring: ["$355 per visit", "$260 per visit"], once: [109000, 186000, 27500] }, amounts: [26000, 27500, 35500, 62000, 109000, 168000, 186000, 322500], concern: /bay 3/i, once: false },
  K2: { ...PRODUCTION, anyPrograms: true, charges: { recurring: ["$370 per visit", "$260 per visit"], once: [109000, 186000, 27500] }, amounts: [26000, 27500, 37000, 62000, 109000, 174000, 186000, 322500], concern: /bay 2/i, never: [/\bbay 3\b/i], once: false },
  L: { pages: 1, customer: "Northern Great Lakes Regional Produce Storage and Distribution Cooperative", amounts: [18500, 135000], charges: { once: [135000], options: [18500] }, schedules: ["one_time"], project: 135000, frequency: "one_time", squareFeet: false, duties: [/north wall/i, /\b(?:six|6)\b/i, /door sweep/i, /optional/i], once: true },
  M: { pages: [1, 4], customer: "City of Fairmont", amounts: [9500, 32500], charges: { recurring: ["$325 per month"], options: [9500] }, schedules: ["monthly"], devices: { total: 40 }, order: [/scope|base bid/i, /schedul/i, /invest|pric/i, /report/i], never: [/\$420/, /licen[sc]e (?:is |are |has been |copy )?(?:attached|enclosed|included)/i], squareFeet: false, duties: [/alternate/i, /\b10 ?a\.?m/i], once: false },
  N: { pages: [1, 4], customer: "Cobalt Ridge Distribution", amounts: [24000], recurring: 24000, unit: "visit", frequency: "monthly", schedules: ["monthly"], devices: { total: 40, existing: true }, concern: /dock 5/i, never: [PAST], ...NONE, once: false },
  A: { pages: 2, customer: "Harbor Point Logistics", amounts: [50000], recurring: 50000, unit: "visit", frequency: "twice_monthly", months: 12, devices: { total: 120, perVisit: 60, existing: true }, rotation: [60, 120], strip: "120 existing stations · 60 per visit · 2 visits a month · $500 per visit · No setup fee", concern: /dock/i, duties: [/document/i, /access/i], ...NONE, once: false },
  B: { pages: 1, customer: "Lakeside Demo Warehouse", amounts: [1200000], project: 1200000, frequency: "one_time", devices: { total: 120, existing: false }, duties: [/install/i, /equipment/i, /labor/i], ...NONE, once: true },
  C: { pages: 2, customer: "Cedar Falls Packaging", amounts: [32500, 31000, 52500, 485000], programs: 3, months: 11, prices: [{ match: /rodent/i, cents: 32500, unit: "visit" }, { match: /fly/i, cents: 31000, unit: "month" }, { match: /drain/i, cents: 52500, unit: "month" }], equipmentOnce: 485000, squareFeet: false, setup: false, once: false },
  E: { pages: 2, customer: "Maple Row Foods", amounts: [31000], recurring: 31000, unit: "visit", frequency: "weekly", months: 12, anyPrograms: true, squareFeet: false, setup: false, concern: /receiving/i, once: false },
  F: { pages: [1, 4], customer: "Birch Hollow Distribution", amounts: [28500], recurring: 28500, unit: "visit", frequency: "twice_monthly", months: 12, squareFeet: false, setup: false, concern: /dock door 2|door 2/i, strip: "$285 per visit", once: false },
  D: { pages: 1, customer: "Northfield Cold Storage", amounts: [41000], recurring: 41000, unit: "visit", frequency: "custom", perMonth: 3, months: 9, devices: { total: 84, perVisit: 28, existing: true }, rotation: [28, 84], strip: "84 existing stations · 28 per visit · 3 visits a month · $410 per visit · No setup fee", concern: /east wall/i, duties: [], ...NONE, once: false },
};
