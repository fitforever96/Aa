import type { Proposal } from "../types";
import { frequencyLabel } from "../engine/frequency";
import { CONFIRMED_DEVICE_IDS } from "../engine/catalogIds";

/** Shared copy for the classic sections and the portrait card. No figures from planning defaults. */
export function stationScope(p: Proposal) {
  if (p.programs.length !== 1) return null;
  const pr = p.programs[0];
  const q = pr.requested;
  if (!q?.stationCount || !q.exteriorOnly || pr.equipment.length !== 1 ||
      pr.equipment[0].catalogItemId !== CONFIRMED_DEVICE_IDS.baitStation ||
      pr.services.some(s => s !== "rodent" && s !== "exterior_baiting")) return null;
  const device = pr.equipment[0];
  const total = device.quantity;
  const count = Math.round(total * device.servicedFraction);
  const once = pr.chargeType === "one_time";
  const install = once && q.installOnly && !q.existing;
  const split = pr.frequency.kind === "twice_monthly" && count * 2 === total;
  const site = p.property.name || p.customer.name || "the property";
  const timing = frequencyLabel(pr.frequency) + (!once && q.months ? ` for ${q.months} months` : "");
  const summary = install
    ? `Orkin will install ${total} exterior bait stations at ${site}.`
    : `The program covers ${total} ${q.existing ? "existing " : ""}exterior bait stations at ${site}.`;
  const coverage = install ? `Install ${total} stations at agreed exterior locations.` :
    `Inspect ${count} of ${total} exterior bait stations ${once ? "during this service" : "per visit"}.`;
  const reason = install ? "Confirm locations and access with the site contact before installation."
    : split ? `Alternate the two groups so all ${total} stations are checked once per month.`
    : "Check accessible stations for activity and damage.";
  const record = install ? "Record final placement and identify any inaccessible locations." : "Document activity and access issues after each visit.";
  const billing = install && q.equipmentIncluded ? "The project price includes all equipment and installation labor."
    : !once && q.noSetup && (q.existing || q.equipmentIncluded) ? "No separate setup or equipment charge applies." : "";
  return { once, install, summary, coverage, reason, record, billing, timing, split,
    bullets: [coverage, reason, record, billing].filter(Boolean),
    next: install ? "Confirm site access and a date for installation." : "Confirm site access and the service schedule with the branch." };
}
