import type { Proposal, ServiceCategory, ServiceProgram } from "../types";
import { SERVICE_LABELS } from "../engine/assumptions";
import { scopeOf } from "../writer/scope";
import { list } from "../writer/text";
import { termsOf } from "./ledger";

/** What the work is about, in one word. A custom service is known by its own name. */
const SUBJECT: Partial<Record<ServiceCategory, string>> = {
  general_pest: "Pest", exterior_pest: "Perimeter Pest", seasonal: "Seasonal Pest",
  rodent: "Rodent", exterior_baiting: "Rodent", interior_trapping: "Rodent", sewer_baiting: "Rodent", burrow: "Rodent",
  german_cockroach: "Cockroach", american_cockroach: "Cockroach", bed_bug: "Bed Bug", canine_bed_bug: "Bed Bug", bed_bug_heat: "Bed Bug",
  mosquito: "Mosquito", fly: "Fly", drain: "Drain", ant: "Ant", bird: "Bird", wildlife: "Wildlife", stinging_insect: "Stinging Insect", flea: "Flea",
};

/** Too general to tell one kind of site from another. */
const GENERAL = new Set(["commercial", "service", "building", "site", "facility", "property", "location", "area", "business", "and", "the", "for", "with"]);
const LOOSE = "(?:for|and|of|at|in|the|a|an|&|\\+|/|,|-|–|·)";

/**
 * A name once the rep corrected the kind of site: "Weekly Interior Restaurant Service" becomes "Weekly Interior
 * Service" when the restaurant turns out to be a warehouse. Empty when too little is left to say what the work is.
 */
export function forNewSite(name: string, was: string, now: string): string {
  const one = (w: string) => w.toLowerCase().replace(/['’]s$/, "").replace(/[^a-z-]/g, "").replace(/s$/, "");
  const words = (s: string) => s.split(/[\s/,&]+/).map(one).filter((w) => w.length > 2);
  const [before, after] = [words(was), words(now)];
  const old = before.filter((w) => !GENERAL.has(w) && !after.includes(w));
  const kept: string[] = [];
  let run: string[] = [];
  const close = () => {
    if (!run.some((t) => old.includes(one(t)))) kept.push(...run);
    run = [];
  };
  for (const t of name.trim().split(/\s+/)) {
    if (before.includes(one(t))) run.push(t);
    else {
      close();
      kept.push(t);
    }
  }
  close();
  const text = kept.join(" ");
  if (text === name.trim().replace(/\s+/g, " ")) return name;
  const rest = text.replace(new RegExp(`^(?:${LOOSE}\\s+)+|(?:\\s+${LOOSE})+$|[\\s,·–-]+$`, "gi"), "").trim();
  return rest.split(" ").length > 1 ? rest.replace(/^./, (c) => c.toUpperCase()) : "";
}

/** The document title when nobody chose one: the services that are sold, so a corrected job renames it. */
export function autoTitle(p: Proposal): string {
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const subjects = [...new Set(p.programs.flatMap((pr) => pr.services.map((s) => SUBJECT[s] ?? "")))];
  if (subjects.includes("") && p.programs.length === 1 && p.programs[0].name.trim()) return p.programs[0].name.trim();
  const named = subjects.filter(Boolean);
  const work = named.length && named.length <= 3 && !subjects.includes("") ? list(named) : "Commercial Pest";
  const routes = scopes.flatMap((s) => s.routes);
  if (scopes.length && scopes.every((s) => s.install)) return `${work} ${routes.every((r) => r.key === "station") ? "Station" : "Device"} Installation`;
  if (scopes.length && scopes.every((s) => s.once)) return `One-Time ${work} Service`;
  const outside = !work.includes("Perimeter") && termsOf(p).some((t) => t.kind === "interior") && !routes.some((r) => r.location === "interior");
  return `${outside ? "Exterior " : ""}${work} Management Program`;
}

/** A program's name when nobody chose one. */
export function autoProgramName(p: Proposal, pr: ServiceProgram): string {
  const s = scopeOf(p, pr);
  if (s.install) return `${s.routes.every((r) => r.key === "station") ? "Station" : "Device"} installation`;
  if (pr.services.length === 1) return SERVICE_LABELS[pr.services[0]];
  return s.once ? "One-time service" : "Pest management program";
}
