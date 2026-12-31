import type { ID, Proposal, QuoteTerm, ServiceProgram } from "../types";
import { countWord, rotationText, visitsPerCalendarMonth } from "../engine/coverage";
import { frequencyLabel, termMonthsOf } from "../engine/frequency";
import { SERVICE_LABELS } from "../engine/assumptions";
import { areasText, doorsOf, planOf } from "../engine/labor";
import { doorCoverage, doorNoun } from "../quote/labor";
import { suppliedIn, termsForProgram, termsOf } from "../quote/ledger";
import { routesOf, type Route } from "../quote/understood";
import { asSentence, list, lower } from "./text";

/**
 * The sentences that carry the deal itself: how many devices, how many at each visit, what is
 * recorded, what is not charged, what is left out and what happens next. Every layout, both
 * engines and the negotiation replies take them from here, so they always say what the quote says.
 */
export interface ScopeLine {
  role: "devices" | "coverage" | "install" | "apartments" | "areas" | "record" | "instruction";
  text: string;
}
export interface ProgramScope {
  programId: ID;
  /** The whole job happens once. */
  once: boolean;
  /** A one-time job that puts devices in. */
  install: boolean;
  /** "Twice monthly for 12 months", "One-time installation". */
  timing: string;
  routes: Route[];
  lines: ScopeLine[];
}

const num = (n: number) => n.toLocaleString("en-US");
const statusKnown = (r: Route) => r.lines.every((e) => e.status);
/** "stations" on their own once the full name has been used. */
const shortNoun = (r: Route) => (r.key === "station" ? "stations" : r.short);

export const statedTerm = (p: Proposal, pr?: ServiceProgram): number | null => {
  const own = pr && termsOf(p).find((t) => t.kind === "term" && t.programId === pr.id);
  const all = termsOf(p).find((t) => t.kind === "term" && t.programId == null);
  return own || all ? (pr ? termMonthsOf(pr, p.document.options.contractMonths) : p.document.options.contractMonths) : null;
};

export function timingOf(p: Proposal, pr: ServiceProgram): string {
  if (pr.chargeType === "one_time") return routesOf(pr).some((r) => statusKnown(r) && (r.added || r.replaced)) ? "One-time installation" : "One-time service";
  const months = statedTerm(p, pr);
  return `${frequencyLabel(pr.frequency)}${months ? ` for ${months} months` : ""}`;
}

/** "Two visits a month", "Weekly service": the schedule in running text. */
export function cadencePhrase(pr: ServiceProgram): string {
  const n = visitsPerCalendarMonth(pr.frequency);
  if (n && n > 1 && pr.frequency.kind !== "seasonal") return `${lower(countWord(n)).replace(/^./, (c) => c.toUpperCase())} visits a month`;
  if (pr.frequency.kind === "biweekly") return "Visits every two weeks";
  if (pr.frequency.kind === "semiannual") return "Two visits a year";
  if (pr.frequency.kind === "seasonal") return "Service during the active season";
  return `${frequencyLabel(pr.frequency)} service`;
}

/** The apartments of each visit, exactly as they are billed, in the words that state a rotation of devices. */
export function doorsLine(p: Proposal, pr: ServiceProgram): string {
  const doors = doorsOf(pr);
  if (!doors) return "";
  const total = p.property.apartmentCount;
  const noun = (n: number) => doorNoun(p, n);
  if (pr.chargeType === "one_time") return `Service ${total === doors[0] ? `all ${num(doors[0])}` : num(doors[0])} ${noun(doors[0])}${total && total > doors[0] ? ` of the ${num(total)} on site` : ""}.`;
  const c = doorCoverage(p, pr);
  const each = visitsPerCalendarMonth(pr.frequency);
  if (doors.length > 1 && !(c && each === doors.length)) {
    const list = `${doors.slice(0, -1).map(num).join(", ")} and ${num(doors.at(-1)!)}`;
    return `We will service ${list}${total ? ` of the ${num(total)}` : ""} ${noun(2)} in turn, one group at each visit${c ? `, so every one is reached ${c.coverage.cycle}` : ""}.`;
  }
  if (!c || !total) return `We will service ${num(doors[0])} ${noun(doors[0])} at each visit, in a set rotation.`;
  return rotationText(pr, c.as, noun(2)).replace(/\binspect\b/, "service").replace("through the site", "through the property");
}

export function scopeOf(p: Proposal, pr: ServiceProgram): ProgramScope {
  const once = pr.chargeType === "one_time";
  const routes = routesOf(pr);
  const lines: ScopeLine[] = [];
  const where = (r: Route, n: number) => (n === 1 ? `an agreed ${r.location} location` : `agreed ${r.location} locations`);
  for (const r of routes) {
    const known = statusKnown(r);
    const added = known ? r.added + r.replaced : 0;
    const name = (n: number, word: string) => `${num(n)} ${word ? `${word} ` : ""}${r.noun}`;
    if (r.replaced && known) lines.push({ role: "install", text: `Replace ${name(r.replaced, "")} at ${where(r, r.replaced)}.` });
    if (r.added && known) lines.push({ role: "install", text: `Install ${name(r.added, once ? "" : "new")} at ${where(r, r.added)}.` });
    if (once) {
      if (!added) lines.push({ role: "devices", text: `Inspect and service ${name(r.total, known && r.existing ? "existing" : "")}.` });
      continue;
    }
    const word = known && r.existing === r.total ? "existing" : "";
    if (r.coverage.rotates) {
      lines.push({ role: "devices", text: `Service ${name(r.total, word)}, with every one covered ${r.coverage.cycle}.` });
      lines.push({ role: "coverage", text: rotationText(pr, { ...r.lines[0], quantity: r.total, groups: r.lines.length === 1 ? r.lines[0].groups : undefined, perVisit: r.lines[0].groups ? null : Math.round(r.coverage.perVisit), servicedFraction: r.coverage.perVisit / r.total }, shortNoun(r)) });
    } else lines.push({ role: "coverage", text: `Inspect and service ${r.total === 1 ? `the ${word ? `${word} ` : ""}${r.noun}` : `all ${name(r.total, word)}`} at every visit.` });
  }
  const plan = planOf(pr);
  if (plan && pr.apartmentsPerVisit) lines.push({ role: "apartments", text: doorsLine(p, pr) });
  else if (pr.apartmentsPerVisit) lines.push({ role: "apartments", text: `Service up to ${num(pr.apartmentsPerVisit)} apartments at each visit in a set rotation.` });
  if (plan?.areas.list.length) lines.push({ role: "areas", text: `Service the ${areasText(plan.areas.list)}${once ? "" : " at every visit"}.` });
  const own = (t: QuoteTerm) => t.programId === pr.id || (t.programId == null && p.programs[0] === pr);
  for (const t of termsOf(p)) if (t.kind === "record" && t.text && own(t)) lines.push({ role: "record", text: asSentence(t.text) });
  for (const t of termsOf(p)) if (t.kind === "instruction" && t.text && own(t)) lines.push({ role: "instruction", text: asSentence(t.text) });
  return { programId: pr.id, once, install: once && routes.some((r) => statusKnown(r) && (r.added || r.replaced)), timing: timingOf(p, pr), routes, lines };
}

/** What is not charged, or is already part of the price. Only what was said; nothing is implied. */
export function feesNote(p: Proposal): string {
  const out: string[] = [];
  const terms = p.programs.flatMap((pr) => termsForProgram(p, pr));
  const get = (k: QuoteTerm["kind"]) => terms.find((t) => t.kind === k);
  const once = p.programs.every((pr) => pr.chargeType === "one_time");
  const equipment = get("equipment_fee");
  const install = get("installation");
  const priced = p.programs.length === 1 && once ? "project price" : "service price";
  const supplied = equipment ? suppliedIn(equipment) : "Equipment";
  if (equipment?.state === "included" && install?.state === "included") out.push(`The ${priced} includes all ${lower(supplied)} and installation labor.`.replace(/ and materials and /, ", materials and "));
  else {
    if (equipment?.state === "included") out.push(`${supplied} ${supplied === "Equipment" ? "is" : "are"} included in the ${priced}.`);
    if (install?.state === "included") out.push(`Installation labor is included in the ${priced}.`);
  }
  const setup = once ? undefined : get("initial_fee");
  const zeroEquipment = equipment && equipment.state !== "included";
  if (setup?.state === "included") out.push("Initial service is included in the service price.");
  if (setup && setup.state !== "included" && zeroEquipment) out.push(setup.state === "waived" ? "The initial charge is waived and there is no equipment charge." : "There is no initial charge and no equipment charge.");
  else if (setup && setup.state !== "included") out.push(setup.state === "waived" ? "The initial charge is waived." : "There is no initial charge.");
  else if (zeroEquipment) out.push("There is no equipment charge.");
  if (get("extra_fees")) out.push("There are no additional fees.");
  return out.join(" ");
}

/** The quoted length of service, when the rep gave one: "Service is quoted for 11 months." */
export function termNote(p: Proposal): string {
  const quoted = p.programs.filter((pr) => pr.chargeType !== "one_time").map((pr) => ({ name: pr.name, months: statedTerm(p, pr) }));
  if (!quoted.some((q) => q.months)) return "";
  if (new Set(quoted.map((q) => q.months)).size === 1) return `Service is quoted for ${quoted[0].months} months.`;
  return `${quoted.filter((q) => q.months).map((q) => `${q.name} is quoted for ${q.months} months`).join("; ")}.`;
}

/** Work this customer is not buying, ahead of the standard exclusions. */
export function saleExclusions(p: Proposal): string[] {
  const has = (k: QuoteTerm["kind"]) => termsOf(p).some((t) => t.kind === k);
  const once = p.programs.every((pr) => pr.chargeType === "one_time");
  const routes = p.programs.flatMap(routesOf);
  const stations = routes.length > 0 && routes.every((r) => r.key === "station");
  const out: string[] = [];
  if (has("interior")) out.push("Interior service and interior devices are not included.");
  if (once && routes.some((r) => statusKnown(r) && (r.added || r.replaced))) out.push(`${stations ? "Station" : "Device"} inspections and service after the installation are not included.`);
  if (has("new_equipment")) out.push(`New or replacement ${stations ? "stations" : "devices"} are not included.`);
  return out;
}

/** What the customer always provides. A job that is done once has no "each visit". */
export const accessLine = (p: Proposal): string =>
  p.programs.length > 0 && p.programs.every((pr) => pr.chargeType === "one_time") ? "Provide access to the work areas and a point of contact on the day of the work." : "Provide access to scheduled service areas and a point of contact for each visit.";

const COMMON = "main|north|south|east|west|central|upper|lower|front|rear|new|old|first|second|transit|public|corporate|regional|city|downtown|distribution|storage|cold|warehouse|clinic|plant|office|restaurant|garage|school|hotel|store|building|facility|site|kitchen|yard";
/** The site in running text. "Transit garage" describes a place, so it gets its article; "Willow Bend Foods" is a name. */
export function siteInText(p: Proposal): string {
  const name = (p.property.name || p.customer.name).trim();
  if (!/^[A-Z][a-z]+(?: [a-z]+)+$/.test(name) && !new RegExp(`^(?:${COMMON})$`, "i").test(name)) return name;
  return `the ${new RegExp(`^(?:${COMMON})\\b`, "i").test(name) ? lower(name) : name}`;
}

/** One thing to do next. */
export function nextStepFor(p: Proposal): string {
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const site = siteInText(p);
  if (scopes.every((s) => s.once)) return `Next step: approve the proposal and confirm site access so the branch can schedule the ${scopes.some((s) => s.install) ? "installation" : "work"}.`;
  const groups = Math.max(1, ...scopes.flatMap((s) => s.routes.map((r) => r.coverage.groups.length)));
  const access = groups > 1 ? ` and access to ${groups === 2 ? "both" : "all"} ${scopes.flatMap((s) => s.routes).every((r) => r.key === "station") ? "station" : "device"} groups` : "";
  return `Next step: approve the proposal and confirm a site contact${site ? ` for ${site}` : ""}${access} so the branch can schedule the first visit.`;
}

/** What was reported or found, as the rep gave it. */
export const concernsOf = (p: Proposal): string[] => termsOf(p).filter((t) => t.kind === "concern" && t.text).map((t) => t.text!);

/** "Rodent activity reported near the docks" → "Rodent activity was reported near the docks." */
export const concernSentence = (text: string) => asSentence(text.replace(/^((?:[\w-]+ ){0,4}(?:activity|sightings?|droppings|captures|signs|burrows?)) (reported|noted|seen|found|observed)\b/i, (_m, what: string, verb: string) => `${what} ${/s$/i.test(what) && !/signs of/i.test(what) ? "were" : "was"} ${verb}`));

/** The offer in one sentence for each program. */
export function offerFor(p: Proposal): string {
  const site = siteInText(p) || "the property";
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  if (p.programs.length > 1) return `Orkin will provide ${countWord(p.programs.length)} services at ${site}: ${list(p.programs.map((pr, i) => `${pr.name} (${lower(scopes[i].timing)})`))}.`;
  const [pr, s] = [p.programs[0], scopes[0]];
  if (!s) return "";
  const parts = s.routes.map((r) => {
    const known = statusKnown(r);
    return s.install ? `${num(r.added || r.replaced)} ${r.noun}` : `${num(r.total)} ${known && r.existing === r.total ? "existing " : ""}${r.noun}`;
  });
  if (!parts.length) {
    const what = list(pr.services.slice(0, 3).map((x) => lower(SERVICE_LABELS[x])));
    return `Orkin will provide ${what} at ${site}${s.once ? " as a one-time service" : `, ${lower(s.timing)}`}.`;
  }
  if (s.once) return `Orkin will ${s.install ? "install" : "service"} ${list(parts)} at ${site}.`;
  const route = s.routes[0];
  return `Orkin will service ${list(parts)} at ${site}, ${lower(s.timing)}${s.routes.length === 1 && route.coverage.rotates ? `, with every one covered ${route.coverage.cycle}` : ""}.`;
}
