import type { z } from "zod";
import type { FactsT } from "@/lib/ai/tasks/compose";
import type { Body as DesignBody, DesignWireT } from "@/lib/ai/tasks/design";
import type { BlockOutT, StoryOutput } from "@/lib/ai/tasks/story";

/** Stand-ins for Claude's three answers, in the exact shape the API is asked for. Not a live test. */

type Program = FactsT["programs"][number];
type Device = FactsT["devices"][number];
type Price = FactsT["prices"][number];
type Term = FactsT["terms"][number];

export const facts = (over: Partial<FactsT> = {}): FactsT => ({ reply: "Built the proposal.", details: [], facility: "unchanged", findings: [], programs: [], devices: [], prices: [], terms: [], removed: [], title: "", length: "keep", guarantee: "keep", wording: "all", assumptions: [], questions: [], ...over });
/** A revision that changes no facts and asks for no new text. */
export const nothing = (reply: string, over: Partial<FactsT> = {}): FactsT => facts({ reply, wording: "none", ...over });
export const program = (over: Partial<Program>): Program => ({ id: "p0", name: "Exterior Rodent Program", services: ["rodent"], frequency: "monthly", visits: 0, months: [], apartmentsPerVisit: 0, technicians: 0, quote: "", ...over });
export const stations = (over: Partial<Device>): Device => ({ id: "", program: "p0", kind: "exterior_bait_station", name: "Exterior bait station", location: "exterior", status: "not_stated", quantity: 0, perVisit: 0, quote: "", perVisitQuote: "", ...over });
export const price = (kind: Price["kind"], amount: number, quote: string, over: Partial<Price> = {}): Price => ({ id: "", program: "p0", kind, amount, label: "", quote, ...over });
export const term = (kind: Term["kind"], quote: string, over: Partial<Term> = {}): Term => ({ kind, value: 0, text: "", quote, ...over });
export const detail = (field: FactsT["details"][number]["field"], value: string, quote = value) => ({ field, value, quote });

let n = 0;
export const id = () => `new-${++n}`;
export const paragraph = (text: string, over: Partial<BlockOutT> = {}): BlockOutT => ({ kind: "paragraph", id: "", priority: 1, text, ...over }) as BlockOutT;
export const words = (blocks: BlockOutT[], over: Partial<StoryOutput> = {}): StoryOutput => ({ reply: "Wrote the proposal.", hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Exterior Rodent Program", tagline: "Inspect | Rotate | Document" }, blocks, ...over });

export const A = "Create a two page rodent management proposal for Harbor Point Logistics, a warehouse in Detroit, MI. This is an illustrative example. Rodent activity reported near the loading docks. Service 120 existing exterior bait stations, no new equipment. Two visits per month for 12 months. Inspect 60 stations on the first visit and the other 60 on the second visit so all 120 are covered once per month. Charge $500 per visit. No initial charge. No equipment charge. No interior service. Document activity and access issues after each visit.";
export const factsA = facts({
  details: [detail("customer", "Harbor Point Logistics"), detail("city", "Detroit"), detail("state", "MI"), detail("property_type", "Warehouse", "a warehouse")],
  facility: "warehouse",
  findings: ["Rodent activity was reported near the loading docks."],
  programs: [program({ frequency: "twice_monthly", quote: "Two visits per month" })],
  devices: [stations({ status: "existing", quantity: 120, perVisit: 60, quote: "Service 120 existing exterior bait stations", perVisitQuote: "Inspect 60 stations on the first visit and the other 60 on the second visit" })],
  prices: [price("per_visit", 500, "Charge $500 per visit"), price("first_service", 0, "No initial charge"), price("equipment_once", 0, "No equipment charge")],
  terms: [term("agreement_months", "for 12 months", { value: 12 }), term("no_interior", "No interior service"), term("no_new_equipment", "no new equipment"), term("reporting", "Document activity and access issues after each visit", { text: "We will document activity and access issues after each visit." })],
  title: "Exterior Rodent Management Program",
  length: "two_page",
});
export const wordsA = words([
  { kind: "label", id: "", priority: 1, text: "Assessment summary" },
  paragraph("Rodent activity was reported near the loading docks at Harbor Point Logistics. Orkin will keep the 120 existing exterior bait stations in service with two visits per month, inspecting 60 stations at each visit so every station is covered once per month."),
  { kind: "callout", id: "", priority: 1, title: "Why two visits a month", text: "Loading docks open and close all day, so activity near them can change between monthly services. Two visits put a technician on the exterior route twice as often without adding stations.", emphasis: "A record from each visit shows whether dock activity is rising or falling." },
  { kind: "checks", id: "", priority: 2, title: "What this program is built to do", items: [{ title: "Watch the docks", body: "Station findings near the loading docks are recorded separately so the trend is visible." }, { title: "Keep stations working", body: "Damaged, blocked or missing stations are identified on the route and reported." }] },
  { kind: "darkColumns", id: "", priority: 2, title: "How rodents use a warehouse exterior", columns: [{ title: "Cover", body: "Rodents travel along walls and stored material rather than open ground." }, { title: "Food", body: "Spilled product and refuse near docks hold activity in one place." }] },
  { kind: "heading", id: "", priority: 1, title: "Scope of service", accent: "", lead: "" },
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Exterior station service", bullets: ["Open each scheduled station, check bait take and record evidence of activity.", "Replace bait according to the product label and secure the station."] }] },
  { kind: "steps", id: "", priority: 2, title: "What happens at each visit", items: [{ title: "Inspect", body: "The technician follows the group of stations due at that visit." }, { title: "Service", body: "Bait is replaced where needed and damaged stations are noted." }, { title: "Record", body: "Activity and access issues are written up before leaving the site." }] },
]);

export const B = "Create a one-page proposal for Lakeside Demo Warehouse in Detroit, MI. One-time rodent station installation only. Install 120 exterior bait stations. Quote a flat total of $12,000 for the entire job, including all equipment and installation labor. No recurring service. No monthly charge. No interior devices. No additional fees.";
export const B2 = "Correction. This is a one time job only. Total price $12,000 including installation. Remove the initial setup charge and all recurring service. Remove the interior traps. Keep the 120 exterior stations. Do not include square footage.";
export const factsB = facts({
  details: [detail("customer", "Lakeside Demo Warehouse"), detail("city", "Detroit"), detail("state", "MI")],
  facility: "warehouse",
  programs: [program({ name: "Exterior Station Installation", frequency: "one_time", quote: "One-time rodent station installation only" })],
  devices: [stations({ status: "new", quantity: 120, quote: "Install 120 exterior bait stations" })],
  prices: [price("whole_job", 12000, "Quote a flat total of $12,000 for the entire job, including all equipment and installation labor"), price("extra_once", 0, "No additional fees")],
  terms: [term("no_recurring_service", "No recurring service"), term("no_monthly_charge", "No monthly charge"), term("no_interior", "No interior devices"), term("equipment_included", "including all equipment and installation labor"), term("installation_included", "including all equipment and installation labor")],
  length: "one_page",
});
export const wordsB = words([
  paragraph("Orkin will install 120 exterior bait stations at Lakeside Demo Warehouse in one project. The stations give the building a complete exterior line of defense at fixed, recorded locations."),
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Station installation", bullets: ["Place and secure each station along the exterior perimeter.", "Record the location of every station for your files."] }] },
  { kind: "steps", id: "", priority: 2, title: "How the installation is carried out", items: [{ title: "Walk the site", body: "Placement is agreed with your site contact before work starts." }, { title: "Install", body: "Stations are secured and labeled." }, { title: "Hand over", body: "Your team receives a record of every location." }] },
], { hero: { eyebrow: "COMMERCIAL RODENT CONTROL", subtitle: "Exterior Station Installation", tagline: "Place | Secure | Record" } });

export const C = "Two page proposal for Cedar Falls Packaging, a food packaging plant in Lansing, MI. Rodent service four times a month at $325 per visit. Fly light service monthly at $310 per month. Drain service monthly at $525 per month. Equipment is billed separately once at $4,850. The term is 11 full months. No initial charge.";
export const factsC = facts({
  details: [detail("customer", "Cedar Falls Packaging"), detail("city", "Lansing"), detail("state", "MI"), detail("property_type", "Food packaging plant", "a food packaging plant")],
  facility: "large_industrial",
  programs: [
    program({ id: "p0", name: "Rodent Service", frequency: "visits_per_month", visits: 4, quote: "Rodent service four times a month" }),
    program({ id: "p1", name: "Fly Light Service", services: ["fly"], frequency: "monthly", quote: "Fly light service monthly" }),
    program({ id: "p2", name: "Drain Service", services: ["drain"], frequency: "monthly", quote: "Drain service monthly" }),
  ],
  prices: [price("per_visit", 325, "Rodent service four times a month at $325 per visit"), price("per_month", 310, "Fly light service monthly at $310 per month", { program: "p1" }), price("per_month", 525, "Drain service monthly at $525 per month", { program: "p2" }), price("equipment_once", 4850, "Equipment is billed separately once at $4,850", { label: "Equipment" }), price("first_service", 0, "No initial charge")],
  terms: [term("agreement_months", "The term is 11 full months", { value: 11 })],
  length: "two_page",
});
export const wordsC = words([
  paragraph("Cedar Falls Packaging needs three services that work on different schedules. Orkin will service the rodent program four times a month and the fly lights and drains once a month."),
  { kind: "scope", id: "", priority: 1, cards: [{ program: "p0", title: "Rodent service", bullets: ["Check the scheduled areas for rodent activity and record findings."] }, { program: "p1", title: "Fly light service", bullets: ["Clean the lights and review the captures."] }, { program: "p2", title: "Drain service", bullets: ["Treat the listed drains and note any standing water."] }] },
], { hero: { eyebrow: "COMMERCIAL PEST CONTROL", subtitle: "Pest Management Program", tagline: "Inspect | Service | Record" } });

export const D = "Mice were seen along the east wall at Northfield Cold Storage in Grand Rapids. Quote them for the 84 outside bait stations that are already there, 28 each visit, three visits a month for 9 months, at $410 a visit. Nothing up front and nothing inside the building. One page.";
export const factsD = facts({
  details: [detail("customer", "Northfield Cold Storage"), detail("city", "Grand Rapids")],
  facility: "warehouse",
  findings: ["Mice were seen along the east wall."],
  programs: [program({ frequency: "visits_per_month", visits: 3, quote: "three visits a month" })],
  devices: [stations({ status: "existing", quantity: 84, perVisit: 28, quote: "the 84 outside bait stations that are already there", perVisitQuote: "28 each visit" })],
  prices: [price("per_visit", 410, "$410 a visit"), price("first_service", 0, "Nothing up front")],
  terms: [term("agreement_months", "for 9 months", { value: 9 }), term("no_interior", "nothing inside the building")],
  length: "one_page",
});

// ───────────────────────── Prepared pages ─────────────────────────

type Piece = Pick<z.infer<typeof DesignBody>["pieces"][number], "id" | "kind" | "required" | "portrait" | "landscape">;
/** Pieces that read well in half a page. */
const HALF = ["callout", "checks", "steps", "stats", "photo", "next", "guarantee", "bigNumber", "note"];

/** A usable page design for whatever pieces the app sends: in their order, two halves side by side where that fits. */
export function pagesFor(pieces: Piece[], over: Partial<DesignWireT> = {}, limits: { most?: number | null; priceLater?: boolean } = {}): DesignWireT {
  const orientation = over.orientation ?? "portrait";
  const size = (x: Piece, w: "full" | "half") => x[orientation][w];
  type Band = DesignWireT["pages"][number]["bands"][number];
  const col = (width: number, ids: string[], tone: "plain" | "panel" = "plain") => ({ width, tone, ids });
  const bands: { band: Band; size: number; price: boolean }[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const [a, b] = [pieces[i], pieces[i + 1]];
    const price = a.kind === "prices" || a.kind === "options" || a.kind === "schedules";
    if (a.kind !== "cover" && b && HALF.includes(a.kind) && HALF.includes(b.kind)) {
      bands.push({ band: { columns: [col(50, [a.id]), col(50, [b.id])] }, size: Math.max(size(a, "half"), size(b, "half")) + 0.04, price: false });
      i++;
    } else bands.push({ band: { columns: [col(100, [a.id])] }, size: size(a, "full") + 0.04, price });
  }
  let total = bands.reduce((n, x) => n + x.size, 0);
  // Like Claude, it leaves out what repeats something else when the page limit is tight.
  const spare = bands.filter((x) => x.band.columns.every((c) => c.ids.every((id) => !pieces.find((q) => q.id === id)!.required))).sort((x, y) => x.size - y.size);
  const leaveOut: string[] = [];
  while (limits.most && total > limits.most * 0.98 && spare.length) {
    const x = spare.shift()!;
    total -= x.size;
    bands.splice(bands.indexOf(x), 1);
    leaveOut.push(...x.band.columns.flatMap((c) => c.ids));
  }
  const each = limits.most ? Math.max(1, total / limits.most) : 0.98;
  const pages: DesignWireT["pages"] = [{ label: "Overview", inverse: false, bands: [] }];
  let used = 0;
  for (const x of bands) {
    const full = used + x.size > each && pages.at(-1)!.bands.length > 0 && !(limits.most && pages.length >= limits.most);
    if (full || (x.price && limits.priceLater && pages.length === 1)) {
      pages.push({ label: x.price ? "Investment" : "Details", inverse: false, bands: [] });
      used = 0;
    }
    pages.at(-1)!.bands.push(x.band);
    used += x.size;
  }
  return { reason: "The concern comes first, then the plan that answers it, then the price.", orientation, backdrop: "#FFFFFF", ink: "#17181A", accent: "#C8102E", highlight: "#C8102E", headlines: "Lato", titleScale: 2.2, coverPhoto: "", pages, leaveOut, ...over };
}
