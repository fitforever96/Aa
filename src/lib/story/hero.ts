import type { Proposal, ServiceCategory, Story } from "../types";
import { MONITORS, TRAPS } from "../quote/devices";
import { SERVICE_LABELS } from "../engine/assumptions";
import { frequencyLabel } from "../engine/frequency";
import { termsOf } from "../quote/ledger";
import { isDeviceJob, RODENT_SERVICES } from "../writer/plan";
import { rotationCheck } from "../writer/rationale";
import { scopeOf, statedTerm } from "../writer/scope";

export function pestNoun(svc: ServiceCategory[]): string {
  if (svc.length && svc.every((s) => RODENT_SERVICES.includes(s))) return "rodent";
  if (svc.some((s) => s === "general_pest" || s === "exterior_pest")) return "pest";
  if (svc.some((s) => RODENT_SERVICES.includes(s))) return svc.length > 2 ? "pest" : "rodent";
  if (svc.includes("german_cockroach") || svc.includes("american_cockroach")) return "cockroach";
  if (svc.some((s) => s.startsWith("bed_bug") || s === "canine_bed_bug")) return "bed bug";
  if (svc.includes("fly") || svc.includes("drain")) return "fly";
  if (svc.includes("ant")) return "ant";
  return "pest";
}

const ACTIVITY_WORD: Record<string, string> = { none: "NONE", low: "LOW", moderate: "MODERATE", high: "HIGH", severe: "SEVERE" };
const num = (n: number) => n.toLocaleString("en-US");
/** The rep asked to leave the size out. */
const sizeHidden = (p: Proposal) => termsOf(p).some((t) => t.kind === "site_size");

/** The stat bar: only figures that are on the quote or were given. */
export function heroStats(p: Proposal): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const routes = scopes.flatMap((s) => s.routes);
  if (p.property.apartmentCount) out.push({ value: num(p.property.apartmentCount), label: "Apartments" });
  if (isDeviceJob(p)) {
    for (const r of routes.slice(0, 2)) out.push({ value: num(r.total), label: r.key === "station" ? "Exterior stations" : r.short.replace(/^\w/, (c) => c.toUpperCase()) });
    const turn = routes.length === 1 ? routes[0].coverage : null;
    if (turn?.rotates) out.push({ value: num(Math.round(turn.perVisit)), label: "Inspected each visit" });
  } else {
    if (p.property.squareFeet && !sizeHidden(p) && !p.property.apartmentCount) out.push({ value: num(p.property.squareFeet), label: "Square feet" });
    const devices = routes.reduce((n, r) => n + r.total, 0);
    if (devices) out.push({ value: num(devices), label: "Control devices" });
    if (p.programs.length > 1) out.push({ value: String(p.programs.length), label: "Services" });
  }
  if (p.property.floorCount > 1) out.push({ value: String(p.property.floorCount), label: "Stories" });
  else if (p.property.buildingCount > 1) out.push({ value: String(p.property.buildingCount), label: "Buildings" });
  if (p.property.activityStated && !isDeviceJob(p)) out.push({ value: ACTIVITY_WORD[p.property.activityLevel] ?? "REPORTED", label: "Reported activity" });
  const once = scopes.every((s) => s.once);
  if (once) out.push({ value: "ONE TIME", label: scopes.some((s) => s.install) ? "Installation project" : "Service project" });
  else if (p.programs.length === 1) out.push({ value: frequencyLabel(p.programs[0].frequency).toUpperCase(), label: "Service schedule" });
  const months = !once && (p.programs.length === 1 ? statedTerm(p, p.programs[0]) : statedTerm(p));
  if (months) out.push({ value: String(months), label: "Months" });
  return out.slice(0, 4);
}

/** Stands in the earlier layouts where nobody named the customer or the site. */
export const NO_SITE = "Your property";

export function heroFor(p: Proposal): Story["hero"] {
  const svc = [...new Set(p.programs.flatMap((x) => x.services))];
  const pest = pestNoun(svc);
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const routes = scopes.flatMap((s) => s.routes);
  const methods: string[] = [];
  if (routes.some((r) => r.key === "station")) methods.push("Exterior bait stations");
  if (routes.some((r) => TRAPS.includes(r.key))) methods.push("Interior trapping");
  else if (routes.some((r) => MONITORS.includes(r.key) || r.key === "indoor_device")) methods.push("Interior monitoring");
  if (p.programs.some((pr) => rotationCheck(p.property, pr))) methods.push("Apartment rotation");
  if (routes.some((r) => r.coverage.rotates)) methods.push("Planned rotation");
  svc.filter((s) => !RODENT_SERVICES.includes(s)).slice(0, 3).forEach((s) => methods.push(SERVICE_LABELS[s]));
  if (!methods.length) svc.slice(0, 2).forEach((s) => methods.push(SERVICE_LABELS[s]));
  methods.push(scopes.length && scopes.every((s) => s.install) ? "Placement record" : "Documented service");
  return {
    eyebrow: `Commercial ${pest} control`.toUpperCase(),
    title: p.property.name || p.customer.name || NO_SITE,
    subtitle: p.title.replace(/^\w/, (c) => c.toUpperCase()),
    tagline: [...new Set(methods)].slice(0, 4).join("  |  "),
    stats: heroStats(p),
  };
}
