import type { Proposal, SectionItem, ServiceCategory, ServiceProgram } from "../types";
import { TRAPS } from "../quote/devices";
import { countWord } from "../engine/coverage";
import { termsOf } from "../quote/ledger";
import { SERVICE_COPY } from "./library";
import { accessLine, concernsOf, concernSentence, cadencePhrase, offerFor, scopeOf, type ProgramScope } from "./scope";
import { frequencyRationale } from "./rationale";
import { asSentence, distinct, lower } from "./text";

/**
 * The explanation around the deal: what happens at a visit, why the schedule fits, what the
 * program is for and what the customer looks after. Accurate, general statements about the method
 * plus the facts of this quote. Used by both layouts of the offline engine.
 */

export const RODENT_SERVICES: ServiceCategory[] = ["rodent", "exterior_baiting", "interior_trapping", "sewer_baiting", "burrow"];
const DEVICE_SERVICES: ServiceCategory[] = ["rodent", "exterior_baiting", "interior_trapping"];

/** Every program is about servicing or installing devices, and nothing else. */
export function isDeviceJob(p: Proposal): boolean {
  return p.programs.length > 0 && p.programs.every((pr) => pr.equipment.some((e) => e.quantity > 0) && pr.services.every((s) => DEVICE_SERVICES.includes(s)));
}
/** Exterior bait stations only. */
export function isStationJob(p: Proposal): boolean {
  return isDeviceJob(p) && p.programs.every((pr) => scopeOf(p, pr).routes.every((r) => r.key === "station"));
}

const records = (p: Proposal) => termsOf(p).filter((t) => t.kind === "record" && t.text).map((t) => asSentence(t.text!));

/** What the technician does, in order. Null when the section text already covers it. */
export function stepsFor(p: Proposal): { title: string; items: SectionItem[] } | null {
  if (!isDeviceJob(p)) return null;
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const keys = new Set(scopes.flatMap((s) => s.routes.map((r) => r.key)));
  const stations = keys.has("station");
  const traps = [...keys].some((k) => TRAPS.includes(k));
  const other = [...keys].some((k) => k !== "station" && !TRAPS.includes(k));
  const thing = keys.size === 1 && stations ? "station" : keys.size === 1 && traps ? "trap" : "device";
  const record = records(p).join(" ");
  if (scopes.every((s) => s.install)) {
    const where = scopes[0].routes[0]?.location ?? "exterior";
    return {
      title: "How the installation is carried out",
      items: [
        { title: "Confirm locations", body: `Agree on each ${thing} location and on access with your site contact before work begins.` },
        { title: "Install", body: `Place and secure each ${thing} at its agreed ${where} location.` },
        { title: "Check", body: `Confirm each ${thing} is stable, closed and clear of traffic before the crew leaves.` },
        { title: "Record", body: record || "Record final placement and identify any inaccessible locations." },
      ],
    };
  }
  const inspect = stations && traps ? "Open each station and trap on the visit list and check for feeding, captures and damage." : stations ? "Open each station on the visit list and check it for feeding, damage and signs of rodent activity." : traps ? "Check each trap on the visit list for captures, damage and signs of rodent activity." : "Check each device on the visit list for activity and damage.";
  const service = stations && traps ? "Clean the devices, replace bait as the product label directs, remove captures and reset the traps." : stations ? "Clean the station, replace bait as the product label directs and close it securely." : traps ? "Remove captures, clean the trap and set it again." : "Clean or replace the device as needed and return it to its place.";
  return {
    title: scopes.every((s) => s.once) ? "How the work is carried out" : "What happens at each visit",
    items: [
      { title: "Inspect", body: inspect + (other && (stations || traps) ? " Other devices are checked the same way." : "") },
      { title: "Service", body: service },
      { title: "Look for causes", body: "Note nearby conditions that draw rodents, such as spilled product, clutter, standing water or gaps at doors." },
      { title: "Record", body: record || `Record the ${thing}s serviced, the activity found and anything that needs attention.` },
    ],
  };
}

const LED = /^(?:(?:twice|four times)[ -])?(?:weekly|biweekly|monthly|quarterly|seasonal|annual)\s+(?=\S)/i;
/** "Why three visits a month"; next to other services "Why Fly Light Service is monthly", without saying the schedule twice. */
function whyTitle(p: Proposal, pr: ServiceProgram, timing: string): string {
  const phrase = lower(cadencePhrase(pr));
  if (p.programs.length < 2) return `Why ${phrase}`;
  const name = pr.name.replace(LED, "");
  return /visits/.test(phrase) ? `Why ${name} has ${phrase}` : `Why ${name} is ${lower(timing.replace(/ for \d+ months$/, ""))}`;
}

/** Why this schedule and coverage fit. Null for a one-time job: the steps already explain it. */
export function reasonFor(p: Proposal, pr: ServiceProgram): { title: string; text: string; emphasis: string } | null {
  const s = scopeOf(p, pr);
  if (s.once) return null;
  const title = whyTitle(p, pr, s.timing);
  const deviceOnly = pr.services.every((x) => DEVICE_SERVICES.includes(x)) && s.routes.length > 0;
  if (!deviceOnly) {
    const text = frequencyRationale(p.property, pr);
    const at = text.lastIndexOf(". ", text.length - 3);
    return at > 0 ? { title, text: text.slice(0, at + 1), emphasis: text.slice(at + 2) } : { title, text, emphasis: "" };
  }
  const phrase = cadencePhrase(pr);
  const [verb, shows] = /visits/i.test(phrase) ? ["keep", "show"] : ["keeps", "shows"];
  const names = s.routes.length === 1 ? s.routes[0].short : "devices";
  const parts = [`${phrase} ${verb} the ${names} in working order and ${shows} a change in rodent activity early.`];
  for (const r of s.routes) {
    const n = r.coverage.groups.length;
    if (r.coverage.rotates && n <= 6) parts.push(`Dividing the ${r.total.toLocaleString("en-US")} ${r.short} into ${countWord(n)} groups keeps each visit thorough, and every one is still inspected ${r.coverage.cycle}.`);
    else if (r.coverage.rotates) parts.push(`Working through the ${r.total.toLocaleString("en-US")} ${r.short} in groups keeps each visit thorough, and every one is still inspected ${r.coverage.cycle}.`);
    else if (s.routes.length === 1) parts.push(`Every one of the ${r.total.toLocaleString("en-US")} ${r.short} is inspected each time, so the record has no gaps.`);
  }
  return { title, text: parts.join(" "), emphasis: concernsOf(p).length ? "The record from each visit shows whether the reported activity is rising, falling or moving." : "The record from each visit shows whether activity is rising, falling or moving." };
}

/** What the program is meant to achieve. Only for device programs; other services use their own objectives. */
export function goalsFor(p: Proposal): SectionItem[] {
  if (!isDeviceJob(p) || p.programs.some((pr) => pr.chargeType === "one_time")) return [];
  const thing = isStationJob(p) ? "station" : "device";
  const out: SectionItem[] = [
    { title: "See activity early", body: `${thing === "station" ? "Station" : "Device"} checks show where rodents are feeding and moving around the building.` },
    { title: `Keep every ${thing} working`, body: `Damaged, blocked or missing ${thing}s are found on the route and reported.` },
  ];
  if (concernsOf(p).length) out.push({ title: "Follow the reported activity", body: "Each visit adds to the record for the reported area, so you can see whether conditions are improving." });
  out.push({ title: "Decide from records", body: "Written findings give your team a clear basis for repairs, housekeeping and any change to the service." });
  return out;
}

/** Where rodent pressure on the outside of a building comes from. General and accurate for any site. */
export const EXTERIOR_PRESSURE: SectionItem[] = [
  { title: "Doors + docks", body: "Open doors, worn seals and gaps give rodents a way into a building." },
  { title: "Walls + edges", body: "Rodents travel along walls and foundations, so stations work best where those routes run." },
  { title: "Food + cover", body: "Waste areas, spilled product, stored pallets and overgrown plants give rodents food and shelter close to the building." },
];

/** The opening: what was reported and what Orkin will do about it. */
export function summaryFor(p: Proposal): string {
  const concerns = concernsOf(p);
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const install = scopes.length > 0 && scopes.every((s) => s.install);
  const close = install && isStationJob(p) ? "The stations give rodents a secured feeding point along the routes they use to reach a building, and give your team fixed points to check." : "";
  return [...concerns.map(concernSentence), offerFor(p), close].filter(Boolean).join(" ");
}

/** A duty that prepares a one-time job. The others are about ongoing service. */
const PREPARES = /\b(?:preparation|checklist|notices|electrical|heat-sensitive|escort|odors)\b/i;
const ABOUT_DEVICES = /\b(?:devices?|stations?|traps?)\b/i;
const ABOUT_DRAINS = /\bdrains?\b/i;

/** What the customer looks after. Only what this job needs. */
export function responsibilitiesFor(p: Proposal): string[] {
  const station = isStationJob(p);
  const once = p.programs.every((pr) => pr.chargeType === "one_time");
  if (!isDeviceJob(p)) {
    const devices = p.programs.some((pr) => pr.equipment.some((e) => e.quantity > 0));
    const services = [...new Set(p.programs.flatMap((pr) => pr.services))];
    const drains = services.some((x) => x === "drain" || x === "american_cockroach") || ABOUT_DRAINS.test(termsOf(p).map((t) => `${t.source} ${t.text ?? ""}`).join(" "));
    const own = services.flatMap((x) => SERVICE_COPY[x].responsibilities).filter((r) => (once ? PREPARES.test(r) : !ABOUT_DEVICES.test(r) && (drains || !ABOUT_DRAINS.test(r))));
    const out = [accessLine(p), ...own];
    if (devices && !once) out.push("Keep the devices clear, and do not move or remove them.", "Report new activity or damaged devices between visits.");
    else if (once) out.push("Keep the work areas clear on the day of service.");
    return distinct(out, 0.8).slice(0, 8);
  }
  const things = station ? "stations" : "devices";
  const out = [station ? "Provide safe access to the agreed exterior locations." : "Provide safe access to every device location.", "Name a site contact and point out any restricted areas."];
  if (once) out.push(`Keep the work areas clear on the day of service.`);
  else out.push(`Keep the ${things} clear, and do not move or remove them.`, `Report new activity or damaged ${things} between visits.`);
  return distinct(out, 0.8);
}

/** The rotation as numbers, one column for each group. */
export function rotationStats(s: ProgramScope): { value: string; label: string }[] | null {
  const r = s.routes.find((x) => x.coverage.rotates);
  if (!r) return null;
  const groups = r.coverage.groups;
  const every = { value: r.total.toLocaleString("en-US"), label: `${r.short} covered ${r.coverage.cycle}` };
  const monthly = r.coverage.cycle === "once per month";
  const nth = ["First", "Second", "Third", "Fourth"];
  if (monthly && groups.length <= 3) return [...groups.map((n, i) => ({ value: n.toLocaleString("en-US"), label: `${nth[i]} visit each month` })), every];
  return [{ value: Math.round(r.coverage.perVisit).toLocaleString("en-US"), label: `${r.short} at each visit` }, { value: String(groups.length), label: "Rotation groups" }, every];
}
