import type { Proposal, QuoteTerms, ServiceProgram } from "../types";
import type { ProgramPricingResult } from "../engine/pricing";
import { CONFIRMED_DEVICE_IDS } from "../engine/catalogIds";
import { formatMoney } from "../engine/money";
import { frequencyLabel } from "../engine/frequency";
import { nowISO } from "../ids";
import { excludesInterior, normalizeNumberWords, parseIntake } from "./parse";

const stations = (pr: ServiceProgram) => pr.equipment.filter(e => e.catalogItemId === CONFIRMED_DEVICE_IDS.baitStation || (e.location === "exterior" && /station/i.test(e.name)));

/** Keep the source quantities independent of any estimated layout or charge. */
export function readTerms(text: string): QuoteTerms {
  const t = normalizeNumberWords(text).toLowerCase();
  const intake = parseIntake(text);
  const q: QuoteTerms = {};
  if (intake.frequency) q.cadence = intake.frequency.kind;
  const term = t.match(/\b(?:for\s+|term\s+(?:of\s+)?)(\d+)[ -]months?\b|\b(\d+)[ -]months?\s+(?:term|contract|agreement)\b/);
  if (term) q.months = Number(term[1] || term[2]);
  if (excludesInterior(t)) q.exteriorOnly = true;
  if (/\b(?:no new equipment|existing (?:exterior |outdoor )?(?:bait )?stations?|existing equipment)\b/.test(t)) q.existing = true;
  if (/\b(?:no|without|waive|remove|drop|zero|0)\s+(?:the\s+|any\s+)?(?:initial|set[ -]?up|start[ -]?up)\b/.test(t)) q.noSetup = true;
  if (/\b(?:no (?:additional fees?|equipment (?:fees?|charges?))|(?:includes?|including) (?:all )?(?:equipment|installation)|equipment (?:is )?included|all[ -]inclusive)\b/.test(t)) q.equipmentIncluded = true;
  if (/\b(?:installation only|install only|including installation)\b/.test(t)) q.installOnly = true;
  if (/\b(?:do not include|remove|omit|no|without) (?:the )?(?:square footage|sq\.? ft)\b/.test(t)) q.omitSize = true;
  const rotation = t.match(/\b(\d[\d,]*)\s+(?:of (?:the )?(\d[\d,]*)\s+)?(?:(?:existing|exterior|bait)\s+)*stations?\s+(?:(?:on|during)\s+(?:the\s+)?(?:first|1st|each)|per|each|a|every)\s+(?:visit|service)\b/);
  if (rotation) q.perVisit = Number(rotation[1].replace(/,/g, ""));
  const total = t.match(/\b(\d[\d,]*)\s+(?:(?:existing|exterior|outdoor|new|total)\s+)+(?:bait\s+)?stations?\b/);
  const count = rotation?.[2] ?? total?.[1];
  if (count) q.stationCount = Number(count.replace(/,/g, ""));
  else if (intake.exteriorStations != null && (!rotation || intake.exteriorStations !== q.perVisit)) q.stationCount = intake.exteriorStations;
  return q;
}

/** Apply only the newly supplied fields, so unrelated chat edits leave the quote alone. */
export function applyTerms(p: Proposal, q: QuoteTerms) {
  const pr = p.programs[0];
  if (!pr || !Object.keys(q).length) return;
  const terms = { ...pr.requested, ...q };
  pr.requested = terms;
  if (q.months) p.document.options.contractMonths = q.months;
  if (q.omitSize) p.property.squareFeet = null;
  if (q.exteriorOnly) {
    pr.equipment = pr.equipment.filter(e => e.location !== "interior");
    pr.zones = pr.zones.filter(z => !z.interior);
    pr.apartmentsPerVisit = null;
    pr.services = pr.services.filter(s => s !== "interior_trapping");
  }
  if (q.existing || q.equipmentIncluded) {
    for (const e of pr.equipment) {
      e.billable = false;
      if (q.existing) {
        e.installMinutesEach = 0;
        e.installTimeSource = "user";
      }
    }
  }
  const devices = stations(pr);
  if (devices.length === 1) {
    const device = devices[0];
    if (q.stationCount != null) device.quantity = q.stationCount;
    if ((q.stationCount != null || q.perVisit != null) && terms.perVisit && terms.perVisit <= device.quantity)
      device.servicedFraction = terms.perVisit / device.quantity;
  }
  if (pr.chargeType === "one_time") {
    if (q.cadence === "one_time") pr.pricing.recurringOverride = null;
    if (terms.installOnly && devices.length && terms.exteriorOnly && p.programs.length === 1) {
      pr.name = "Exterior station installation";
      if (p.templateUsed === "quick_build" && /management program|recurring service/i.test(p.title)) p.title = pr.name;
    }
  } else if (q.noSetup) {
    pr.pricing.initialOverride = { cents: 0, locked: true, lockedAt: nowISO(), note: "No initial charge requested." };
  }
}

export function termsIssues(p: Proposal, pr: ServiceProgram, r: ProgramPricingResult): string[] {
  const q = pr.requested;
  if (!q) return [];
  const issues: string[] = [];
  const once = pr.chargeType === "one_time";
  if (q.cadence && q.cadence !== pr.frequency.kind) issues.push(`Requested ${frequencyLabel({ kind: q.cadence })}, found ${frequencyLabel(pr.frequency)}.`);
  if (once !== (pr.frequency.kind === "one_time") || once !== (pr.billing.method === "one_time")) issues.push("Align billing and service frequency.");
  if (q.months && q.months !== p.document.options.contractMonths) issues.push(`Expected a ${q.months} month term.`);
  if (q.exteriorOnly && (pr.equipment.some(e => e.location === "interior" && e.quantity) || pr.zones.some(z => z.interior && z.quantity) || pr.apartmentsPerVisit)) issues.push("Remove the excluded interior scope.");
  if (q.noSetup && !once && r.initial.finalCents) issues.push(`Remove the ${formatMoney(r.initial.finalCents)} initial charge.`);
  if ((q.equipmentIncluded || q.existing) && r.equipment.lines.length) issues.push("Remove the separate equipment charge.");
  if (q.existing && pr.equipment.some(e => e.installMinutesEach && e.quantity)) issues.push("Existing devices include installation labor.");
  if (q.omitSize && p.property.squareFeet != null) issues.push("Remove the square footage.");
  const devices = stations(pr);
  const total = devices.reduce((s,e) => s + e.quantity, 0);
  const active = devices.reduce((s,e) => s + e.quantity * e.servicedFraction, 0);
  if (q.stationCount != null && q.stationCount !== total) issues.push(`Expected ${q.stationCount} stations in total, found ${total}.`);
  if (q.perVisit != null && (q.perVisit <= 0 || q.perVisit > total || Math.abs(active - q.perVisit) > 0.0001)) issues.push(`Check coverage of ${q.perVisit} stations per visit against ${total} on site.`);
  if (q.price) {
    const { basis, cents } = q.price;
    const actual = basis === "one_time" ? (once ? r.initial.finalCents : null) :
      basis === "per_month" ? (r.billing?.fixedMonthlyCents ?? (pr.frequency.kind === "monthly" ? r.recurring?.finalCents : null)) :
      r.billing?.perVisitCents;
    if (actual !== cents) issues.push(`Expected ${formatMoney(cents)} ${basis.replace("_"," ")}. Check price and billing unit.`);
  }
  return issues;
}
