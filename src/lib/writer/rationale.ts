import type { PropertyInfo, ServiceProgram } from "../types";
import { frequencyLabel, visitsPerYear } from "../engine/frequency";
import { cadencePhrase } from "./scope";
import { plannedVisitsPerMonth } from "../engine/rotation";
import { deviceTag } from "../quote/ledger";
import { doorRound, doorsOf, planOf } from "../engine/labor";

/**
 * Site-specific frequency rationale and validated rotation arithmetic
 * (master memory §10, §11, §36). Never invents findings; it explains the
 * operational reason for the approved frequency from the data entered.
 */

export interface RotationCheck {
  units: number;
  aptsPerVisit: number;
  visitsPerMonth: number;
  monthlyCapacity: number;
  cycleMonths: number; // months to reach every apartment once
  /** The same in words: "about 4 months", and for a round of less than a month "about 3 weeks". */
  time: string;
}

export function rotationCheck(property: PropertyInfo, program: ServiceProgram): RotationCheck | null {
  const units = property.apartmentCount ?? 0;
  const apv = program.apartmentsPerVisit ?? 0;
  // Visits of different size have their own line in the scope.
  if (!units || !apv || program.chargeType !== "recurring" || (doorsOf(program)?.length ?? 1) > 1) return null;
  const vpm = plannedVisitsPerMonth(program.frequency);
  const cap = apv * vpm;
  const cycleMonths = Math.ceil(units / cap);
  const time = shortRound(program, units) ?? `about ${cycleMonths} month${cycleMonths === 1 ? "" : "s"}`;
  return { units, aptsPerVisit: apv, visitsPerMonth: vpm, monthlyCapacity: cap, cycleMonths, time };
}

/** A weekly route of 40 out of 120 is through in three weeks, and not in "about 1 month". Older quotes keep their words. */
function shortRound(program: ServiceProgram, units: number): string | null {
  const services = planOf(program) ? (doorRound(program, units)?.services ?? 0) : 0;
  const n = (x: number, word: string) => `${x} ${word}${x === 1 ? "" : "s"}`;
  if (!services) return null;
  if (program.frequency.kind === "five_day_weekly" && services <= 5) return n(services, "service day");
  const weeks = Math.ceil(((services * 52) / visitsPerYear(program.frequency)) - 1e-6);
  return weeks < 4 ? `about ${n(weeks, "week")}` : null;
}

export function rotationSentence(r: RotationCheck): string {
  return `With ${r.aptsPerVisit} apartments scheduled per visit, the program provides capacity for approximately ${r.monthlyCapacity.toLocaleString()} apartments per month, reaching each of the ${r.units.toLocaleString()} apartment homes in ${r.time}. Completion depends on resident access and scheduling; apartments that cannot be entered are rescheduled within the rotation.`;
}

export function frequencyRationale(property: PropertyInfo, program: ServiceProgram): string {
  const f = program.frequency.kind;
  const s = new Set(program.services);
  const rodent = s.has("rodent") || s.has("exterior_baiting") || s.has("interior_trapping");
  const devices = program.equipment.reduce((a, e) => a + e.quantity, 0);
  const active = property.activityLevel === "moderate" || property.activityLevel === "high" || property.activityLevel === "severe";
  const units = property.apartmentCount ?? 0;
  const apv = program.apartmentsPerVisit ?? 0;
  const label = frequencyLabel(program.frequency);

  if (f === "one_time") return "This is a one-time service; any follow-up is defined in the treatment plan and quoted separately where applicable.";
  if (f === "five_day_weekly")
    return `Service five days per week provides the capacity to work through affected areas in a concentrated period${apv ? `, with ${apv} apartments scheduled per service day (about ${apv * 5} per week)` : ""}, while monitoring confirms progress before the program transitions to routine service.`;
  if (property.model === "multifamily" && (f === "weekly" || f === "twice_monthly" || f === "biweekly")) {
    const size = units ? `${units.toLocaleString()} apartment homes` : "the community";
    if (f === "weekly") return `For ${size}, a weekly visit gives the scheduled apartment rotation, common areas and resident-reported activity a consistent technician presence and leaves room for follow-up without disrupting the rotation.`;
    if (f === "twice_monthly") return `For ${size}, two scheduled visits per month provide a practical rotation and follow-up cadence while keeping common-area coverage consistent.`;
    return `Visits approximately every two weeks keep the apartment rotation moving and allow treated units to be reviewed between cycles.`;
  }
  if (rodent && (f === "weekly" || f === "twice_monthly")) {
    const dev = devices ? `the ${devices.toLocaleString()} devices` : "the monitoring equipment";
    return `${active ? `${label} service reflects the reported rodent activity. It keeps ${dev} under frequent inspection` : `${label} service keeps ${dev} under regular inspection`} so captures are removed, activity is tracked device by device and placements are adjusted as results are evaluated. Frequency is reviewed against findings rather than reduced after the first improvement.`;
  }
  if (s.has("german_cockroach") && (f === "biweekly" || f === "weekly")) return `Follow-up ${f === "weekly" ? "each week" : "approximately every two weeks"} allows baits to be inspected and replenished, monitoring to confirm progress and untreated harborage to be addressed before activity rebounds.`;
  if (f === "seasonal") return "Service is concentrated in the months when the target pests are active, so visits align with seasonal pest pressure rather than a fixed calendar.";
  if (f === "quarterly") return "Quarterly visits provide a structured, documented review of the property at regular intervals, appropriate where pest pressure is low and steady.";
  const phrase = cadencePhrase(program);
  const many = /visits/i.test(phrase);
  const lights = program.equipment.some((e) => e.quantity > 0 && deviceTag(e) === "fly_light");
  if (s.has("drain") && (f === "custom" || f === "biweekly" || f === "weekly")) return `${phrase} ${many ? "bring" : "brings"} us back to the drains before a new generation of small flies has developed.`;
  if (s.has("drain")) return `${phrase} ${many ? "keep" : "keeps"} organic film from building up in the drains, which is where small flies breed.`;
  if (s.has("fly") && lights) return `${phrase} ${many ? "keep" : "keeps"} ${rodent ? "the traps and fly lights" : "the fly lights"} clean and working, and the catch from one visit can be compared with the next.`;
  if (rodent) return `${phrase} ${many ? "show" : "shows"} a change in rodent activity early, while it is still in one place.`;
  return `${phrase} ${many ? "keep" : "keeps"} the program on a steady rhythm, so what is found at one visit can be compared with the next.`;
}
