import type { EquipmentItem, HistoricalPrice, ServiceCategory, Settings, VerifiedCapability } from "./types";
import { CONFIRMED_DEVICE_IDS } from "./engine/catalogIds";

const SEED_DATE = "2026-10-28";

/** Equipment catalog. No sales price is pre-approved: prices are set by the rep. */
export const SEED_EQUIPMENT: EquipmentItem[] = [
  {
    id: CONFIRMED_DEVICE_IDS.tinCat,
    name: "Tin Cat interior rodent trap",
    category: "Rodent — interior",
    description: "Low-profile multiple-catch mouse trap for interior monitoring and capture.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 3,
    installSource: "estimate",
    serviceMinutes: 1,
    serviceSource: "confirmed",
    defaultLocation: "interior",
    pests: ["House mouse"],
    defaultUsage: "Interior wall lines, entry doors, utility penetrations, docks and break areas.",
    notes: "Service time 1 min/device, a confirmed standard. Customer-specific historical prices live in the Historical library and are never applied automatically.",
    effectiveDate: SEED_DATE,
    approvalStatus: "approved_active",
    priceHistory: [],
  },
  {
    id: CONFIRMED_DEVICE_IDS.baitStation,
    name: "Exterior rodent bait station",
    category: "Rodent — exterior",
    description: "Tamper-resistant exterior rodent station for perimeter monitoring and baiting.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 5,
    installSource: "estimate",
    serviceMinutes: 2,
    serviceSource: "confirmed",
    defaultLocation: "exterior",
    pests: ["Norway rat", "Roof rat", "House mouse"],
    defaultUsage: "Exterior perimeter at regular intervals, both sides of doors, docks and dumpster areas.",
    notes: "Service time 2 min/station, a confirmed standard. Customer-specific historical prices live in the Historical library and are never applied automatically.",
    effectiveDate: SEED_DATE,
    approvalStatus: "approved_active",
    priceHistory: [],
  },
  {
    id: "eq_snap_trap_station",
    name: "Snap trap in protective station",
    category: "Rodent — interior",
    description: "Snap trap housed in a tamper-resistant station.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 2,
    installSource: "estimate",
    serviceMinutes: 1.5,
    serviceSource: "estimate",
    defaultLocation: "interior",
    pests: ["House mouse", "Norway rat"],
    defaultUsage: "Targeted capture where activity is confirmed.",
    notes: "Service time is an app-generated estimate. Not an approved standard.",
    effectiveDate: SEED_DATE,
    approvalStatus: "draft",
    priceHistory: [],
  },
  {
    id: "eq_glue_board",
    name: "Glue board / insect monitor",
    category: "Monitoring",
    description: "Monitoring board for crawling-insect and light rodent activity.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 0.5,
    installSource: "estimate",
    serviceMinutes: 0.5,
    serviceSource: "estimate",
    defaultLocation: "interior",
    pests: ["Cockroaches", "Spiders", "House mouse"],
    defaultUsage: "Kitchens, utility rooms, under sinks, storage.",
    notes: "Service time is an app-generated estimate.",
    effectiveDate: SEED_DATE,
    approvalStatus: "draft",
    priceHistory: [],
  },
  {
    id: "eq_fly_light",
    name: "Insect light trap (fly light)",
    category: "Fly management",
    description: "Glue-board insect light trap for flying-insect capture and monitoring.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 15,
    installSource: "estimate",
    serviceMinutes: 4,
    serviceSource: "estimate",
    defaultLocation: "interior",
    pests: ["House fly", "Small flies"],
    defaultUsage: "Back-of-house entries, receiving, dish and waste areas; away from food exposure.",
    notes: "Service and install times are app-generated estimates.",
    effectiveDate: SEED_DATE,
    approvalStatus: "draft",
    priceHistory: [],
  },
  {
    id: "eq_pheromone_monitor",
    name: "Pheromone monitor (stored product)",
    category: "Monitoring",
    description: "Species-specific pheromone monitor for stored-product insects.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 1,
    installSource: "estimate",
    serviceMinutes: 1,
    serviceSource: "estimate",
    defaultLocation: "interior",
    pests: ["Stored-product insects"],
    defaultUsage: "Warehouses, food storage, ingredient rooms.",
    notes: "Times are app-generated estimates.",
    effectiveDate: SEED_DATE,
    approvalStatus: "draft",
    priceHistory: [],
  },
  {
    id: "eq_rat_station_large",
    name: "Large exterior rat bait station",
    category: "Rodent — exterior",
    description: "Larger-capacity exterior station for rat programs.",
    unitPriceCents: null,
    purchaseCostCents: null,
    installMinutes: 6,
    installSource: "estimate",
    serviceMinutes: 2.5,
    serviceSource: "estimate",
    defaultLocation: "exterior",
    pests: ["Norway rat", "Roof rat"],
    defaultUsage: "Rat-pressure perimeters and dumpster enclosures.",
    notes: "Times are app-generated estimates; differs from the confirmed 2-minute standard station.",
    effectiveDate: SEED_DATE,
    approvalStatus: "draft",
    priceHistory: [],
  },
];

const h = (p: Omit<HistoricalPrice, "id" | "tags" | "metrics" | "priceHighCents" | "effectiveDate" | "version"> & Partial<HistoricalPrice>, id: string): HistoricalPrice => ({
  id,
  tags: [],
  metrics: {},
  priceHighCents: null,
  effectiveDate: null,
  version: "",
  ...p,
});

/**
 * Historical proposal pricing and precedents are customer-confidential and are NOT
 * shipped in the public source. They are loaded from Anthony's private data pack
 * (Settings › Restore › Merge). The `h()` helper documents the record shape.
 */
export const SEED_HISTORICAL: HistoricalPrice[] = [];
void h;

/** Service terms the writer may use. Each entry stays "needs verification" until the user checks it against current published wording. */
export const SEED_CAPABILITIES: VerifiedCapability[] = [
  {
    id: "cap_triple_guarantee",
    name: "Orkin Commercial Triple Guarantee",
    kind: "guarantee",
    customerFacingText: [
      "Response: When you call between scheduled visits, we respond. The response commitment for your account is stated in the service agreement.",
      "Reimbursement: If a regulatory agency fines your business solely because of a pest infestation, the agreement states when Orkin reimburses the fine.",
      "360° satisfaction: The agreement states what Orkin provides if you are not satisfied when service starts, at any time after that, or if you decide to change providers.",
      "Eligibility, limits and remedies are those in the signed Orkin service agreement.",
    ].join("\n"),
    internalNotes:
      "One part per line, as “Name: wording”. Based on Orkin’s published page, without its hours and day counts, because only the signed agreement can promise those. Check the current page before you mark this verified. Do not add response times, refunds, fine coverage or results that the agreement does not state.",
    sourceUrl: "https://www.orkin.com/commercial/about/orkin-guarantee",
    status: "needs_verification",
    lastVerified: null,
  },
  {
    id: "cap_aim",
    name: "Orkin A.I.M.® (Assess. Implement. Monitor.)",
    kind: "methodology",
    customerFacingText:
      "Orkin’s A.I.M.® Integrated Pest Management process combines three ongoing activities: Assess, Implement and Monitor. The objective is effective control with thoughtful prevention, appropriate treatments and documented follow-through.",
    internalNotes: "Check against current published wording.",
    sourceUrl: "https://www.orkin.com/commercial",
    status: "needs_verification",
    lastVerified: null,
  },
  {
    id: "cap_insite",
    name: "Orkin InSite® reporting",
    kind: "reporting",
    customerFacingText:
      "Orkin InSite® is an online dashboard for your pest management program. It brings together service documentation, current activity and trends over time. Availability for this account, its locations and its users is confirmed with the branch.",
    internalNotes: "Orkin describes InSite as part of Gold Medal QA and enterprise programs. It is named in a proposal only when you ask for it. Do not promise alerts or multi-site features without branch confirmation.",
    sourceUrl: "https://www.orkin.com/commercial/about/insite",
    status: "needs_verification",
    lastVerified: null,
  },
  {
    id: "cap_training",
    name: "Orkin Pro training",
    kind: "credential",
    customerFacingText: "New Orkin Pros receive structured first-year training and field instruction.",
    internalNotes: "Check current figures before quoting any number.",
    sourceUrl: "https://www.orkin.com/commercial",
    status: "needs_verification",
    lastVerified: null,
  },
  {
    id: "cap_mpp",
    name: "Orkin Multifamily Precision Protection®",
    kind: "terminology",
    customerFacingText: "Orkin Multifamily Precision Protection® brings industry-specific Integrated Pest Management to a property-by-property plan.",
    internalNotes: "Use only when this sale is that program. A multifamily site alone doesn’t make it one.",
    sourceUrl: "https://www.orkin.com/commercial",
    status: "needs_verification",
    lastVerified: null,
  },
];

/** The library's wording before it named the parts of the guarantee. Replaced only where nobody has edited or verified it. */
export const EARLIER_CAPABILITY_TEXT: Record<string, string> = {
  cap_triple_guarantee:
    "Orkin commercial guarantee protections may be available to eligible customers. All response commitments, reimbursement provisions, remedies, exclusions and eligibility requirements are governed exclusively by the executed Orkin service agreement.",
  cap_insite:
    "Orkin’s online reporting options, including Orkin InSite®, help customers review completed service, field observations and trends from their digital workspace. Platform eligibility, locations, user permissions and reporting configuration are confirmed with the servicing branch.",
};

/** Work that needs its own agreement, unless it is what is being sold: by its service, or by its name. */
const SPECIALTY: [string, ServiceCategory[], RegExp][] = [
  ["bed bugs", ["bed_bug", "bed_bug_heat", "canine_bed_bug"], /\bbed ?bugs?\b/i],
  ["intensive cockroach cleanouts", ["german_cockroach"], /\b(?:cockroach|roach)\b/i],
  ["exclusion work", [], /\b(?:exclusion|seal\w*|door sweeps?|proofing|entry points?)\b/i],
  ["wildlife", ["wildlife"], /\b(?:wildlife|raccoons?|squirrels?|bats?)\b/i],
  ["termites", [], /\btermites?\b/i],
];
export function specialtyLine(sold: { services: ServiceCategory[]; name: string }[] = []): string {
  const rest = SPECIALTY.filter(([, keys, named]) => !sold.some((s) => s.services.some((k) => keys.includes(k)) || named.test(s.name))).map(([name]) => name);
  const all = [...rest, "other specialty work"];
  const text = `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
  return `${text[0].toUpperCase()}${text.slice(1)} require separate written authorization.`;
}
export const DEFAULT_EXCLUSIONS = [
  specialtyLine(),
  "Structural repairs, sanitation corrections and building maintenance remain the customer’s responsibility.",
  "Areas that can’t be accessed during a visit can’t be inspected or treated; service may be rescheduled.",
];
/** The same points as they were worded before. Replaced only where nobody has edited them. */
export const EARLIER_EXCLUSIONS = [
  "Bed bugs, intensive cockroach cleanouts, exclusion work, wildlife services and other specialty treatments are not included in the recurring service charge and require separate written authorization.",
  "Structural repairs, sanitation corrections and building maintenance recommended by Orkin remain the responsibility of the customer.",
  "Termites and other wood-destroying organisms are excluded unless covered by a separate agreement.",
  "Areas that are inaccessible at the time of service cannot be inspected or treated; service may be rescheduled where access is required.",
];

export function defaultSettings(assumptionsVersionId: string): Settings {
  return {
    id: "settings",
    profile: {
      // Asked on the first start: every proposal carries the name of whoever sends it.
      name: "",
      title: "",
      phone: "",
      email: "",
      company: "Orkin Commercial Services",
      branch: "",
      coAuthors: [],
    },
    theme: "dark",
    currency: "USD",
    defaults: { coverStyle: "executive_charcoal", billingMethod: "per_visit", technicians: 1, pageOrientation: "landscape" },
    activeAssumptionsVersionId: assumptionsVersionId,
    defaultExclusions: DEFAULT_EXCLUSIONS,
    guarantee: { includeByDefault: false },
    ai: { consent: false, accessToken: "", researchEnabled: true },
    recentTemplates: [],
    updatedAt: new Date().toISOString(),
  };
}
