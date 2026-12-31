import { perService } from "../desktop/scope";
import type { Address, AssumptionVersion, DocLength, EquipmentItem, FrequencySpec, PropertyModel, Proposal, ServiceCategory, ServiceProgram, Settings, VerifiedCapability } from "../types";
import { detectServices, normalizeNumberWords, parseIntake } from "../commands/parse";
import { dollarsToCents, formatMoney } from "../engine/money";
import { frequencyLabel } from "../engine/frequency";
import { SERVICE_LABELS } from "../engine/assumptions";
import { CONFIRMED_DEVICE_IDS } from "../engine/catalogIds";
import { allocationFromCatalog, kindForModel, newProgram, newProposal, suggestZones } from "../factories";
import { STARTER_TEMPLATES, applyTemplate } from "../templates";
import { applyDirections, assumeNoSetup, servicesAsked, termsOf } from "../quote/ledger";
import { applyWorkText } from "../quote/labor";
import { planOf } from "../engine/labor";
import { autoProgramName, autoTitle } from "../quote/naming";
import { factsOf, readFacts, splitEvidence, type PriceRole } from "../quote/read";
import { generateDocument } from "../writer/generate";
import { scopeOf } from "../writer/scope";
import { nowISO } from "../ids";
import { priceProposal } from "../engine/pricing";

/**
 * The offline engine's reading of a request: a few words or a full field note become a draft.
 * What was said is written to the quote as accepted terms. What was not said is left open, or
 * filled in as a labeled planning estimate when the request gives nothing to go on.
 */

export type Basis = "stated" | "estimate";

export interface QuickPlan {
  brief: string;
  customerName: string | null;
  address: Address | null;
  propertyType: string;
  propertyTypeBasis: Basis;
  model: PropertyModel;
  squareFeet: number | null;
  squareFeetBasis: Basis | null;
  buildings: number;
  floors: number;
  apartments: number | null;
  /** Stated apartments per visit (multifamily rotation); otherwise planned from the unit count. */
  apartmentsPerVisit: number | null;
  services: ServiceCategory[];
  pestsBasis: Basis;
  activityAreas: string[];
  activityLevel: "low" | "moderate" | "high" | "severe";
  activityBasis: Basis;
  frequency: FrequencySpec;
  frequencyBasis: Basis;
  frequencyReason: string;
  tinCats: number;
  exteriorStations: number;
  equipmentBasis: Basis;
  equipmentReason: string;
  priceCents: number | null;
  priceBasis: "per_visit" | "per_month" | "one_time" | null;
  assumptions: string[];
  fieldVerification: string[];
}

const STREET = "st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ct|court|way|pkwy|parkway|hwy|highway|pl|place|cir|circle|ter|terrace|trl|trail|pike|sq|square|mile";

export function parseAddress(text: string): Address | null {
  const re = new RegExp(`\\b(\\d{1,6}\\s+(?:[NSEW]\\.?\\s+)?[A-Za-z0-9.'-]+(?:\\s+[A-Za-z0-9.'-]+){0,4}?\\s+(?:${STREET})\\b\\.?)(?:\\s*(?:,|\\s)\\s*(?:(?:suite|ste|unit|#)\\s*[\\w-]+)\\s*)?(?:,?\\s*([A-Za-z][A-Za-z .'-]{1,30}?))?(?:,?\\s*\\b(MI|Michigan|[A-Z]{2})\\b)?(?:,?\\s*(\\d{5}))?(?=[,.;]|\\s|$)`, "i");
  const m = text.match(re);
  if (!m) return null;
  // The pattern is case-insensitive, so a two-letter state must be written in capitals ("in" is not Indiana).
  const state = m[3] && (/^michigan$/i.test(m[3]) || m[3] === m[3].toUpperCase()) ? (/^michigan$/i.test(m[3]) ? "MI" : m[3]) : "";
  let city = (m[2] ?? "").trim();
  // A city must be followed by a state or ZIP; otherwise it is probably the start of the pest description.
  if (!state && !m[4]) city = "";
  return { line1: m[1].replace(/\s+/g, " ").trim(), city, state, zip: m[4] ?? "" };
}

/** The first amount that can be the price. `other` are amounts the reader knows to be for something else. */
export function parsePrice(text: string, other: number[] = []): { cents: number; basis: QuickPlan["priceBasis"] } | null {
  const t = normalizeNumberWords(text);
  const m = [...t.matchAll(/\$\s*([\d,]+(?:\.\d{1,2})?)\s*(?:(?:\/|per|a|an|each)\s*(visit|service|month|mo\b|time))?/gi), ...t.matchAll(/\b([\d,]+(?:\.\d{1,2})?)\s*(?:dollars|bucks)\s*(?:(?:\/|per|a|an|each)\s*(visit|service|month|mo\b|time))?/gi)].find((x) => !other.includes(dollarsToCents(x[1]) ?? -1));
  if (!m) return null;
  const cents = dollarsToCents(m[1]);
  if (cents == null || cents <= 0) return null;
  const unit = (m[2] ?? "").toLowerCase();
  const basis = /month|mo/.test(unit) ? "per_month" : !unit && (parseIntake(text).frequency?.kind === "one_time" || /\bflat (?:total|price)\b|\bentire job\b/i.test(t)) ? "one_time" : "per_visit";
  return { cents, basis };
}

const STATES = "AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY";
const STATE_NAMES: Record<string, string> = { Michigan: "MI", Ohio: "OH", Indiana: "IN", Illinois: "IL", Wisconsin: "WI" };

/** "in Grand Rapids, MI" when no street was given. */
export function parsePlace(text: string): Address | null {
  const m = text.match(new RegExp(`\\b(?:in|at|near)\\s+([A-Z][A-Za-z.'’-]*(?:\\s+[A-Z][A-Za-z.'’-]*){0,3}),?\\s+(${STATES}|${Object.keys(STATE_NAMES).join("|")})\\b`));
  if (m) return { line1: "", city: m[1].trim(), state: STATE_NAMES[m[2]] ?? m[2], zip: "" };
  // "for Northfield Cold Storage in Grand Rapids." A city without a state stays without one.
  const c = text.match(/\b(?:for|at)\s+(?:the\s+)?[A-Z][\w&.'’-]*(?:\s+[\w&.'’-]+){0,6}?\s+in\s+([A-Z][a-z.'’-]+(?:\s+[A-Z][a-z.'’-]+){0,2})(?=\s*(?:[.,;!\n]|$)|\s+(?:with|for|at|and|where)\b)/);
  return c && !/^(?:Building|Suite|Unit|Zone|Area|Phase|Section|January|February|March|April|May|June|July|August|September|October|November|December|Q\d)\b/.test(c[1]) ? { line1: "", city: c[1].replace(/[.'’-]+$/, "").trim(), state: "", zip: "" } : null;
}

const NOT_A_NAME = /^(?:new|the|a|an|this|that|my|our|one|two|full|short|please|create|build|make|write|rodents?|mice|rats?|pests?|roach(?:es)?|cockroach(?:es)?|bed bugs?|flies|ants|weekly|monthly|quarterly|orkin)$/i;

/** The customer or site as it was named. Nothing is looked up or guessed. */
export function parseCustomerName(text: string, address: Address | null): string | null {
  const word = "[A-Z][\\w&'’.-]*";
  const name = `(?:the\\s+)?(${word}(?:\\s+(?:${word}|\\d{1,4}|&|of|the|and))*)`;
  const clean = (s: string) => {
    const t = s.replace(/\s+(?:of|the|and|&)$/i, "").replace(/\.$/, "").trim();
    return t && t.length <= 60 && !NOT_A_NAME.test(t) && !(detectServices(t).length && t.split(/\s+/).length < 3 && !/\b(?:foods?|inc|llc|co|company|group)\b/i.test(t)) ? t : null;
  };
  for (const re of [new RegExp(`\\b(?:customer|client|account|site|facility|property|business)(?:\\s+name)?\\s*(?:is|:)\\s*${name}`), new RegExp(`\\b(?:[Pp]roposal|[Qq]uote|[Pp]rogram|[Bb]id|[Ee]stimate|[Aa]greement|[Pp]lan|[Ss]ervice)\\b[^.\\n]{0,40}?\\b(?:for|at)\\s+${name}`), new RegExp(`\\b(?:for|at)\\s+(${word}\\s+${word}(?:\\s+(?:${word}|&|of|and))*)`)]) {
    const m = text.match(re);
    const found = m && clean(m[1]);
    if (found) return found;
  }
  const lead = address?.line1 ? text.slice(0, text.indexOf(address.line1.split(" ")[0])) : (text.match(/^([^,.:;\n–—]{3,60})(?=\s*[,:–—]|\s+-\s)/)?.[1] ?? "");
  const before = lead.replace(/\b(at|located at|address|for|on)\s*$/i, "").replace(/[,:\-–]\s*$/, "").trim();
  if (!before || before.length > 60) return null;
  const words = before.split(/\s+/);
  const caps = words.filter((w) => /^[A-Z0-9&'.]/.test(w)).length;
  return caps >= Math.ceil(words.length * 0.6) ? clean(before) : null;
}

/** Typical footprint when nothing is known about size (planning estimate only). */
const TYPICAL_SQFT: Record<PropertyModel, number | null> = {
  small_office: 4000,
  medium_commercial: 15000,
  large_industrial: 150000,
  multifamily: null,
  restaurant: 4000,
  warehouse: 100000,
  healthcare: 40000,
  government: 20000,
  campus: 100000,
  exterior_only: 10000,
  specialty: 5000,
};

const TYPE_LABEL: Record<PropertyModel, string> = {
  small_office: "Office",
  medium_commercial: "Commercial facility",
  large_industrial: "Industrial facility",
  multifamily: "Apartment community",
  restaurant: "Restaurant",
  warehouse: "Warehouse / distribution center",
  healthcare: "Healthcare facility",
  government: "Government facility",
  campus: "Campus",
  exterior_only: "Commercial property (exterior)",
  specialty: "Commercial facility",
};

export const isRodentProgram = (s: ServiceCategory[]) => s.some((x) => x === "rodent" || x === "exterior_baiting" || x === "interior_trapping");

/** Rules-of-thumb device layout. Labeled as an estimate; Anthony adjusts after the site walk. */
export function estimateDevices(model: PropertyModel, squareFeet: number | null, buildings: number, floors: number): { tinCats: number; exteriorStations: number; reason: string } {
  const sq = squareFeet ?? TYPICAL_SQFT[model] ?? 0;
  if (model === "multifamily")
    return {
      tinCats: Math.max(12, 3 * Math.max(1, floors) * Math.max(1, buildings)),
      exteriorStations: Math.max(8, (floors >= 6 ? 12 : 8) * Math.max(1, buildings)),
      reason: "Interior devices in common areas, utility rooms and trash rooms on each floor, plus a perimeter station layout per building; adjust after the site walk.",
    };
  const b = Math.max(1, buildings);
  const footprint = sq / b / Math.max(1, floors);
  const perimeter = 4 * Math.sqrt(footprint);
  const evenUp = (n: number) => n + (n % 2);
  const stations = model === "exterior_only" || model === "restaurant" ? Math.max(4, evenUp(Math.ceil(perimeter / 60))) : Math.max(4, evenUp(Math.ceil(perimeter / 75))) * b;
  let tin: number;
  if (model === "exterior_only") tin = 0;
  else if (model === "warehouse" || model === "large_industrial" || model === "campus") tin = Math.ceil(perimeter / 50) * b * Math.max(1, floors);
  else if (model === "restaurant") tin = Math.min(16, Math.max(6, Math.ceil(sq / 500)));
  else tin = Math.max(6, Math.ceil(sq / 1500));
  tin = Math.min(400, tin);
  const stationsCapped = Math.min(300, stations);
  const spacing = model === "restaurant" || model === "exterior_only" ? 60 : 75;
  return {
    tinCats: tin,
    exteriorStations: stationsCapped,
    reason: `Planning layout for about ${Math.round(sq).toLocaleString()} sq ft: exterior stations about every ${spacing} ft of perimeter${tin ? ", Tin Cats along interior walls, entries and activity areas" : ""}. Confirm on the site walk.`,
  };
}

export function defaultFrequency(model: PropertyModel, services: ServiceCategory[], activity: QuickPlan["activityLevel"]): { frequency: FrequencySpec; reason: string } {
  if (services.includes("bed_bug") || services.includes("bed_bug_heat") || services.includes("canine_bed_bug")) return { frequency: { kind: "one_time" }, reason: "Bed bug work is quoted as a treatment project." };
  if (services.includes("german_cockroach") && (activity === "high" || activity === "severe")) return { frequency: { kind: "biweekly" }, reason: "Active cockroach pressure needs follow-up every two weeks until activity is down." };
  if (isRodentProgram(services) && (activity === "high" || activity === "severe")) return { frequency: { kind: "weekly" }, reason: "Active rodent pressure needs weekly device checks until captures fall." };
  if (model === "restaurant" || model === "healthcare") return { frequency: { kind: "twice_monthly" }, reason: "Food-handling and sensitive environments are typically serviced twice monthly." };
  if ((model === "warehouse" || model === "large_industrial") && isRodentProgram(services)) return { frequency: { kind: "twice_monthly" }, reason: "Large dock-heavy facilities need device checks more often than monthly." };
  return { frequency: { kind: "monthly" }, reason: "Monthly service fits routine commercial prevention with this level of activity." };
}

const OTHER_AMOUNTS: PriceRole[] = ["labor", "door", "equipment", "was", "ask", "discount", "option"];

/** Offline reading of a request: deterministic, works with no connection or key. */
export function parseBrief(brief: string): QuickPlan {
  const text = brief.trim();
  const { directions } = splitEvidence(text);
  const facts = readFacts(directions);
  const intake = parseIntake(directions || text);
  const street = parseAddress(text);
  const place = parsePlace(text);
  const address = street ? { ...street, city: street.city || place?.city || "", state: street.state || place?.state || "" } : place;
  // An hour, a door, equipment, an earlier price or what the customer has in mind is never the price of the service.
  const price = parsePrice(directions || text, factsOf(facts, "price").filter((f) => OTHER_AMOUNTS.includes(f.role)).map((f) => f.cents));
  const customerName = parseCustomerName(text, street);
  const model: PropertyModel = intake.model ?? "medium_commercial";
  const once = factsOf(facts, "cadence").at(-1)?.frequency.kind === "one_time" || factsOf(facts, "exclude").some((f) => f.what === "recurring") || price?.basis === "one_time";
  const read = factsOf(facts, "cadence")[0]?.frequency;
  const frequencyStated = read ?? intake.frequency ?? (once ? ({ kind: "one_time" } as const) : null);
  const noInterior = factsOf(facts, "exclude").some((f) => f.what === "interior");
  const devicesStated = facts.some((f) => f.kind === "devices" || f.kind === "coverage");
  // Naming the devices names the work: "120 bait stations" is rodent service.
  const services: ServiceCategory[] = intake.services.length ? [...intake.services] : devicesStated ? ["rodent"] : ["general_pest"];
  if (!devicesStated && (model === "restaurant" || model === "healthcare" || model === "multifamily") && !services.includes("general_pest") && !servicesAsked(text).length) services.push("general_pest");
  const activity = intake.activityLevel ?? (intake.services.length ? "moderate" : "low");
  const squareFeet = intake.squareFeet ?? TYPICAL_SQFT[model];
  const buildings = intake.buildings ?? 1;
  const floors = intake.floors ?? 1;
  const freq = frequencyStated ? { frequency: frequencyStated, reason: "As you stated." } : defaultFrequency(model, services, activity);
  const several = servicesAsked(text).length > 0;
  const guess = isRodentProgram(services) && !devicesStated && !several && !once ? estimateDevices(noInterior ? "exterior_only" : model, squareFeet, buildings, floors) : { tinCats: 0, exteriorStations: 0, reason: "" };
  const count = (d: string) => factsOf(facts, "devices").filter((f) => f.device === d).reduce((n, f) => n + f.count, 0);
  const tinCats = devicesStated ? count("tin_cat") : guess.tinCats;
  const stations = devicesStated ? count("station") : guess.exteriorStations;
  const estimated = !devicesStated && !!(tinCats || stations);
  const type = intake.propertyType ?? text.match(/,\s+(?:a|an)\s+([a-z][a-z\s-]{2,40}?)(?=\s+in\b|\s+with\b|[.,]|$)/)?.[1] ?? null;
  const assumptions: string[] = [];
  if (!read && frequencyStated?.kind === "seasonal") assumptions.push(`Seasonal service, but no months were given; set to ${frequencyLabel(frequencyStated).toLowerCase()}. Confirm the months.`);
  if (!frequencyStated) assumptions.push(`Frequency not stated; set to ${frequencyLabel(freq.frequency).toLowerCase()}. ${freq.reason}`);
  if (estimated) assumptions.push(`Device counts estimated: ${[tinCats ? `${tinCats} Tin Cats` : "", stations ? `${stations} exterior bait stations` : ""].filter(Boolean).join(" and ")}. ${guess.reason}`);
  if (!intake.services.length && !devicesStated) assumptions.push("No specific pest named; set up as general pest prevention.");
  return {
    brief: text,
    customerName,
    address,
    propertyType: type ? type.replace(/^\w/, (c) => c.toUpperCase()) : TYPE_LABEL[model],
    propertyTypeBasis: intake.model || type ? "stated" : "estimate",
    model,
    squareFeet,
    squareFeetBasis: intake.squareFeet ? "stated" : squareFeet ? "estimate" : null,
    buildings,
    floors,
    apartments: intake.apartments,
    apartmentsPerVisit: intake.apartmentsPerVisit,
    services,
    pestsBasis: intake.services.length || devicesStated ? "stated" : "estimate",
    activityAreas: intake.activityAreas,
    activityLevel: activity === "severe" || activity === "high" || activity === "moderate" ? activity : "low",
    activityBasis: /\b(?:low|light|moderate|high|heavy|severe)\s+(?:\w+\s+)?activity\b|infestation/i.test(directions) ? "stated" : "estimate",
    frequency: freq.frequency,
    frequencyBasis: frequencyStated ? "stated" : "estimate",
    frequencyReason: freq.reason,
    tinCats,
    exteriorStations: stations,
    equipmentBasis: devicesStated ? "stated" : "estimate",
    equipmentReason: devicesStated ? "As you stated." : guess.reason,
    priceCents: price?.cents ?? null,
    priceBasis: price?.basis ?? null,
    assumptions,
    fieldVerification: estimated ? ["Walk the site and confirm device counts and placement."] : [],
  };
}

export interface BuildDeps {
  settings: Settings;
  version: AssumptionVersion;
  catalog: EquipmentItem[];
  capabilities: VerifiedCapability[];
  /** The length picked for this proposal. Without one, the job decides. */
  length?: DocLength;
}

export interface QuickBuild {
  proposal: Proposal;
  plan: QuickPlan;
  /** Anything that could mean two things, as one question each. */
  questions: string[];
  priceNote: string | null;
}

/** A complete draft from a reading. Pure: nothing is saved. */
export function buildQuickProposal(plan: QuickPlan, deps: BuildDeps): QuickBuild {
  const p = newProposal(deps.settings, deps.version);
  applyTemplate(p, STARTER_TEMPLATES[0], deps.catalog);
  p.templateUsed = "quick_build";
  p.kind = kindForModel(plan.model);
  if (plan.customerName) {
    p.customer.name = plan.customerName;
    p.property.name = plan.customerName;
  }
  if (plan.address) p.property.address = { ...plan.address };
  p.property.model = plan.model;
  p.property.propertyType = plan.propertyType;
  p.property.squareFeet = plan.squareFeetBasis === "stated" ? plan.squareFeet : null;
  p.property.buildingCount = plan.buildings;
  p.property.floorCount = plan.floors;
  p.property.apartmentCount = plan.apartments;
  p.property.activityLevel = plan.activityLevel;
  p.property.activityStated = plan.activityBasis === "stated";

  const asks = servicesAsked(plan.brief);
  if (asks.length) p.programs = asks.map((a) => ({ ...newProgram(a.services, plan.frequency, 1), name: a.name || a.services.map((x) => SERVICE_LABELS[x]).join(" and ") }));
  else {
    const prog = p.programs[0];
    prog.services = [...new Set(plan.services)];
    prog.frequency = plan.frequency;
    prog.chargeType = plan.frequency.kind === "one_time" ? "one_time" : "recurring";
    prog.billing.method = plan.frequency.kind === "one_time" ? "one_time" : "per_visit";
    // How many apartments one service covers sets the price, so it is asked for and never worked out from the building.
    if (plan.apartmentsPerVisit) prog.apartmentsPerVisit = plan.apartmentsPerVisit;
    else if (!planOf(prog) && plan.model === "multifamily" && plan.apartments) prog.apartmentsPerVisit = Math.max(1, Math.min(plan.apartments, Math.ceil(plan.apartments / 12)));
    if (plan.equipmentBasis === "estimate")
      for (const [id, qty] of [[CONFIRMED_DEVICE_IDS.tinCat, plan.tinCats], [CONFIRMED_DEVICE_IDS.baitStation, plan.exteriorStations]] as const) {
        const item = qty > 0 && deps.catalog.find((c) => c.id === id);
        if (!item) continue;
        const a = allocationFromCatalog(item, qty);
        // With no approved device price, devices are shown as part of the service rather than as an unpriced charge.
        if (a.unitPriceCents == null) a.billable = false;
        prog.equipment.push(a);
      }
  }

  const read = applyDirections(p, plan.brief, deps.catalog);
  const wrong = applyWorkText(p, plan.brief, deps.version.assumptions.laborRateCentsPerHour);
  // A price the reader could not tie to a sentence still belongs to a single service, exactly as given.
  const only = p.programs.length === 1 ? p.programs[0] : null;
  if (only && plan.priceCents != null && !only.pricing.recurringOverride && !only.pricing.initialOverride && !read.questions.length && !termsOf(p).some((t) => t.kind === "price")) {
    const cents = { cents: plan.priceCents, locked: true, lockedAt: nowISO(), note: "Price as you stated it." };
    if (only.chargeType === "one_time") only.pricing.initialOverride = cents;
    else only.pricing.recurringOverride = plan.priceBasis === "per_month" ? { ...cents, basis: "month" } : cents;
  }
  assumeNoSetup(p);
  for (const pr of p.programs) {
    if (!asks.length) pr.name = autoProgramName(p, pr);
    pr.zones = suggestZones(p.property, pr.services);
  }
  p.title = autoTitle(p);
  const areas = plan.activityAreas.filter((a) => !termsOf(p).some((t) => t.kind === "concern" && t.text?.toLowerCase().includes(a)));
  if (areas.length && !termsOf(p).some((t) => t.kind === "concern")) p.property.conditions["activity_areas"] = `Reported activity: ${areas.join(", ")}.`;

  const results = priceProposal(p);
  const priced = p.programs.every((pr, i) => (pr.chargeType === "one_time" ? results[i].initial : results[i].recurring)?.finalCents != null);
  const priceNote = priced || read.questions.length ? null : p.programs.every((pr) => planOf(pr)) ? "No price yet: tell me how long one service takes, or your price." : "No price stated: the proposal shows the calculated price at your labor rate. Tell me your price and I'll lock it.";
  const assumptions = [...(asks.length ? plan.assumptions.filter((a) => !a.startsWith("Frequency")) : plan.assumptions), ...wrong];
  p.recommendation = { confirmed: confirmedFacts(plan), assumptions, recommended: [], fieldVerification: plan.fieldVerification, generatedBy: "rules", createdAt: nowISO() };
  p.internalNotes = ["Built with the offline engine. Check anything marked as an estimate before sending.", priceNote].filter(Boolean).join("\n");
  p.wizardStep = 7;
  p.document.sections = generateDocument(p, { settings: deps.settings, capabilities: deps.capabilities, includeGuarantee: deps.settings.guarantee.includeByDefault, includeReporting: false });
  return { proposal: p, priceNote, questions: read.questions, plan: { ...plan, assumptions } };
}

function confirmedFacts(plan: QuickPlan): string[] {
  const out: string[] = [];
  if (plan.address?.line1) out.push(`Address: ${[plan.address.line1, plan.address.city, plan.address.state, plan.address.zip].filter(Boolean).join(", ")}`);
  if (plan.customerName) out.push(`Customer: ${plan.customerName}`);
  if (plan.pestsBasis === "stated") out.push(`Issue: ${plan.services.map((s) => SERVICE_LABELS[s]).join(", ")}`);
  if (plan.priceCents != null) out.push(`Price: ${formatMoney(plan.priceCents)}${plan.priceBasis === "per_month" ? " per month" : plan.priceBasis === "one_time" ? " one time" : ` ${perService()}`}`);
  return out;
}
