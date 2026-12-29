/**
 * The requests used to test both engines, with the facts each finished proposal must carry.
 * Every customer, site, count and price here is invented.
 */
export const REP = { name: "Jordan Sample", title: "Account Manager", phone: "(313) 555-0142", email: "" };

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
    ],
  },
};

const NONE = { interior: false, squareFeet: false, setup: false };

/** What must be true of the saved job and the finished PDF. Amounts are in cents. */
export const EXPECT = {
  A: { pages: 2, customer: "Harbor Point Logistics", amounts: [50000], recurring: 50000, unit: "visit", frequency: "twice_monthly", months: 12, devices: { total: 120, perVisit: 60, existing: true }, rotation: [60, 120], strip: "120 existing stations · 60 per visit · 2 visits a month · $500 per visit · No setup fee", concern: /dock/i, duties: [/document/i, /access/i], ...NONE, once: false },
  B: { pages: 1, customer: "Lakeside Demo Warehouse", amounts: [1200000], project: 1200000, frequency: "one_time", devices: { total: 120, existing: false }, duties: [/install/i, /equipment/i, /labor/i], ...NONE, once: true },
  C: { pages: 2, customer: "Cedar Falls Packaging", amounts: [32500, 31000, 52500, 485000], programs: 3, months: 11, prices: [{ match: /rodent/i, cents: 32500, unit: "visit" }, { match: /fly/i, cents: 31000, unit: "month" }, { match: /drain/i, cents: 52500, unit: "month" }], equipmentOnce: 485000, squareFeet: false, setup: false, once: false },
  D: { pages: 1, customer: "Northfield Cold Storage", amounts: [41000], recurring: 41000, unit: "visit", frequency: "custom", perMonth: 3, months: 9, devices: { total: 84, perVisit: 28, existing: true }, rotation: [28, 84], strip: "84 existing stations · 28 per visit · 3 visits a month · $410 per visit · No setup fee", concern: /east wall/i, duties: [], ...NONE, once: false },
};
