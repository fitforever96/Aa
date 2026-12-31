import type { ID, Proposal, ServiceCategory, ServiceProgram } from "../types";
import { frequencyLabel } from "../engine/frequency";
import { termsForProgram, termsOf } from "../quote/ledger";
import { routesOf, type Route } from "../quote/understood";
import { storyOf } from "../story/resolve";
import { onDesktop } from "../desktop/scope";
import { asSentence, capital, distinct } from "../writer/text";
import { doorsLine, saleExclusions, scopeOf } from "../writer/scope";
import { areasText, doorRound, doorsOf, planOf } from "../engine/labor";
import { doorNoun } from "../quote/labor";
import { drawnOf, tally } from "../maps/check";
import { mapsOf } from "../maps/read";
import type { MapPin, PlacementMap } from "../maps/types";
import { scopeState, taskLine, tasksOf, type TaskPlan } from "./tasks";

/**
 * What the branch needs to start the job, taken from the accepted quote and the document the
 * customer read. It has no prices, costs or negotiation notes. Whatever the quote doesn't say is an
 * open question; a station number, a location, a contact or a date is never filled in by the app.
 */
export interface KickoffList {
  key: "sold" | "existing" | "purchase" | "install" | "recurring" | "rotation" | "first" | "start" | "maps" | "access" | "reporting" | "customer" | "exclusions";
  title: string;
  items: string[];
  /** A checklist, in order. */
  steps?: boolean;
}
export interface KickoffService {
  id: ID;
  name: string;
  timing: string;
  lists: KickoffList[];
}
export interface KickoffSite {
  id: ID;
  name: string;
  address: string;
  services: KickoffService[];
  lists: KickoffList[];
}
export interface OpenQuestion {
  id: string;
  text: string;
  answer: string;
  /** Added by the rep. */
  own?: boolean;
}
export interface Kickoff {
  customer: string;
  /** "Harbor Point Logistics, Detroit, MI" */
  where: string;
  work: string;
  version: number;
  sites: KickoffSite[];
  people: { role: string; who: string }[];
  questions: OpenQuestion[];
  /** The work as one action for each place and route. Only the desktop has it. */
  plan?: TaskPlan;
}

const num = (n: number) => n.toLocaleString("en-US");
const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
/** Services that run on devices, so a missing count matters to the branch. */
const DEVICE_WORK: ServiceCategory[] = ["rodent", "exterior_baiting", "interior_trapping", "fly"];
const nameList = (r: Route) => `${num(r.total)} ${r.noun}`;
const known = (r: Route) => r.lines.every((e) => e.status);

function service(p: Proposal, pr: ServiceProgram): KickoffService {
  const s = scopeOf(p, pr);
  const card = storyOf(p).blocks.flatMap((b) => (b.kind === "scope" ? b.cards : [])).find((c) => c.programId === pr.id);
  const lines = s.lines.filter((l) => l.role !== "record").map((l) => l.text);
  const routes = s.routes;
  const at = (r: Route) => `agreed ${r.location} locations`;
  const lists: KickoffList[] = [];
  const add = (key: KickoffList["key"], title: string, items: string[]) => items.length && lists.push({ key, title, items });

  // What the customer read, word for word, including promises written into the scope.
  add("sold", soldTitle(p), distinct([...lines, ...(card?.extra ?? []), ...(lines.length || card?.extra?.length ? [] : [asSentence(s.timing)])], 0.8));
  if (routes.length) {
    const fresh = routes.filter((r) => r.added || r.replaced);
    const unclear = routes.filter((r) => !known(r));
    add("existing", "Already on site", routes.some((r) => r.existing) ? routes.filter((r) => r.existing).map((r) => `${num(r.existing)} ${r.noun}`) : unclear.length ? [] : ["Nothing. Every device is new."]);
    add("purchase", "New purchases", fresh.length ? fresh.flatMap((r) => [...(r.added ? [`${num(r.added)} ${r.noun}`] : []), ...(r.replaced ? [`${num(r.replaced)} replacement ${r.noun}`] : [])]) : unclear.length ? [`Not settled. The quote doesn’t say whether the ${unclear.map((r) => r.short).join(" and ")} are already on site.`] : ["None."]);
    add("install", "Installation", fresh.length ? fresh.flatMap((r) => [...(r.added ? [`Install ${num(r.added)} ${r.noun} at the ${at(r)}.`] : []), ...(r.replaced ? [`Replace ${num(r.replaced)} ${r.noun} at the ${at(r)}.`] : [])]) : unclear.length ? [] : ["None."]);
  }
  add("recurring", "Recurring tasks", s.once ? ["None. This is a one-time job with no recurring route."] : [`${s.timing}.`, ...routes.map((r) => (r.coverage.rotates ? `Inspect and service the stations in that visit’s group.`.replace("stations", r.short) : `Inspect and service all ${nameList(r)}.`)), ...(planOf(pr) && pr.apartmentsPerVisit ? [doorsLine(p, pr)] : pr.apartmentsPerVisit ? [`Up to ${num(pr.apartmentsPerVisit)} apartments at each visit.`] : []), ...commonAreas(pr)]);
  if (!s.once && routes.length) add("rotation", "Rotation", routes.flatMap((r) => (r.coverage.rotates ? [...groupsText(r), `All ${num(r.total)} ${r.short} are covered ${r.coverage.cycle}.`] : [routes.length > 1 ? `${capital(r.short)} have no groups. All ${num(r.total)} at every visit.` : `No groups. All ${nameList(r)} at every visit.`])));
  if (!s.once && planOf(pr) && pr.apartmentsPerVisit && !lists.some((l) => l.key === "rotation")) add("rotation", "Rotation", doorTurns(p, pr));
  return { id: pr.id, name: card?.title || pr.name, timing: s.timing, lists };
}

/** "The lobby, laundry and trash rooms at every visit." */
const commonAreas = (pr: ServiceProgram) => {
  const list = planOf(pr)?.areas.list ?? [];
  return list.length ? [`The ${areasText(list)}${pr.chargeType === "one_time" ? "" : " at every visit"}.`] : [];
};
/** The apartments of each visit in turn, and when every one was reached. */
function doorTurns(p: Proposal, pr: ServiceProgram): string[] {
  const doors = doorsOf(pr) ?? [];
  const round = doorRound(pr, p.property.apartmentCount);
  const each = doors.length > 1 ? doors.map((n, i) => `${i < ORDINAL.length ? `${ORDINAL[i]} visit` : `Visit ${i + 1}`}: ${num(n)} ${doorNoun(p, n)}${i ? ", a different group" : ""}.`) : [`${num(doors[0])} ${doorNoun(p, doors[0])} at each visit${round && round.services > 1 ? ", a different group each time" : ""}.`];
  return [...each, ...(round && round.services > 1 ? [`All ${num(p.property.apartmentCount!)} are reached ${round.text}.`] : [])];
}

/** On a computer the sheet says how far the branch may rely on the scope. */
const soldTitle = (p: Proposal) => (p.sold ? "Sold scope" : !onDesktop() ? "Quoted scope" : scopeState(p).tag);

/** Device work sold without a device count. */
const uncounted = (p: Proposal, pr: ServiceProgram) => !scopeOf(p, pr).routes.length && pr.services.some((s) => DEVICE_WORK.includes(s));

/** "First visit each month: 60 stations" */
function groupsText(r: Route): string[] {
  const { groups, cycle } = r.coverage;
  const monthly = /per month/.test(cycle) && groups.length <= ORDINAL.length;
  if (groups.length > ORDINAL.length) return [`${num(Math.round(r.coverage.perVisit))} ${r.short} at each visit, in ${num(groups.length)} groups.`];
  return groups.map((n, i) => `${ORDINAL[i]} visit${monthly ? " each month" : ""}: ${num(n)} ${r.short}${i ? ", a different group" : ""}.`);
}

function firstVisit(p: Proposal, contact: string): KickoffList {
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const once = scopes.every((s) => s.once);
  const items: string[] = [`Meet ${contact || "the site contact"} and confirm access to every service area.`];
  for (const t of termsOf(p)) if (t.kind === "concern" && t.text) items.push(`Check the ${t.basis === "observed" ? "inspection finding" : "reported concern"}: ${asSentence(t.text)}`);
  for (const r of scopes.flatMap((s) => s.routes)) {
    if (r.existing) items.push(`Find the ${num(r.existing)} existing ${r.noun} and confirm the count.`);
    if (r.added) items.push(`Install the ${num(r.added)} ${r.noun} and record where each one stands.`);
    if (r.replaced) items.push(`Replace ${num(r.replaced)} ${r.noun} and record where each one stands.`);
    if (!known(r)) items.push(`Confirm whether the ${nameList(r)} are already on site.`);
    if (r.coverage.rotates && !once) items.push(`Decide which ${r.short} are in each group and mark it on the site record.`);
  }
  for (const pr of p.programs) if (uncounted(p, pr)) items.push(`Count the devices for ${pr.name} and add them to the site record. The quote gives no number.`);
  for (const t of termsOf(p)) if (t.kind === "record" && t.text) items.push(`Report as promised: ${asSentence(t.text)}`);
  if (once) items.push("Close the job. No return visit is included.");
  return { key: "first", title: once ? "Job checklist" : "First visit checklist", items: distinct(items, 0.9), steps: true };
}

/** "Receiving suite, 6 points. Multi-catch trap: 3 (2 in group A, 1 in group B)." The names are the ones on the technician's map. */
export function mapLine(m: PlacementMap): string {
  const split = (pins: MapPin[]) => {
    const by = [...tally(pins.map((x) => (x.group ? `group ${x.group}` : "no group")))].sort(([a], [b]) => Number(a === "no group") - Number(b === "no group") || a.localeCompare(b));
    return !m.pins.some((x) => x.group) ? "" : by.length === 1 ? ` (${by[0][0]})` : ` (${by.map(([g, n]) => `${num(n)} in ${g}`).join(", ")})`;
  };
  const kinds = [...tally(m.pins.map((x) => x.type))].map(([type, n]) => `${type}: ${num(n)}${split(m.pins.filter((x) => x.type === type))}.`);
  const head = m.pins.length ? `${m.area}, ${num(m.pins.length)} ${m.pins.length === 1 ? "point" : "points"}.` : `${m.area}, the layout only.`;
  return [head, ...kinds, m.verified ? "" : "Sizes and positions still have to be checked on site.", m.leftOut ? "Not in the customer’s proposal." : ""].filter(Boolean).join(" ");
}
const mapList = (maps: PlacementMap[]): KickoffList[] => (maps.length ? [{ key: "maps", title: "Placement maps", items: [...maps.map(mapLine), "The technician’s map is a separate internal PDF with the position, group and note of every point."] }] : []);

/** What the branch still has to ask, in the order it matters. `drawn`: the rep's map already says it. */
function questionsFor(p: Proposal, maps: PlacementMap[]): { id: string; text: string; drawn?: boolean }[] {
  const out: { id: string; text: string; drawn?: boolean }[] = [];
  const ask = (id: string, text: string, drawn?: boolean) => out.push({ id, text, ...(drawn ? { drawn } : {}) });
  const several = p.programs.length > 1;
  const scopes = p.programs.map((pr) => scopeOf(p, pr));
  const once = scopes.every((s) => s.once);
  const c = p.customer;
  if (!c.contactName) ask("contact", "Who is the site contact, and how do we reach them?");
  else if (!c.phone && !c.email) ask("reach", `What is the best phone number or email for ${c.contactName}?`);
  ask("branch", "Who at the branch takes this on?");
  if (!p.property.address.line1 && !p.portfolioSchedules.some((s) => s.rows.length)) ask("address", "What is the street address?");
  if (!termsOf(p).some((t) => t.kind === "instruction" && (t.topic === "access" || t.topic === "timing"))) ask("access", "How does the technician get in, and during which hours?");
  ask("date", `When can the ${scopes.some((s) => s.install) ? "installation" : once ? "work" : "first visit"} be scheduled? No date was promised.`);
  p.programs.forEach((pr, i) => {
    const on = several ? ` for ${pr.name}` : "";
    for (const r of scopes[i].routes) {
      if (!known(r)) ask(`status:${pr.id}:${r.key}`, `Are the ${nameList(r)}${on} already on site, or do we bring them?`);
      if (r.added || r.replaced) ask(`place:${pr.id}:${r.key}`, `Where do the ${num(r.added + r.replaced)} new ${r.short}${on} go? The quote says agreed ${r.location} locations only.`, drawnOf(maps, r.key).points >= r.added + r.replaced);
      if (r.coverage.rotates && !scopes[i].once) ask(`groups:${pr.id}:${r.key}`, `Which ${r.short}${on} are in each group? The quote gives the count only.`, drawnOf(maps, r.key).grouped >= r.total);
    }
    if (planOf(pr) && !scopes[i].once && (doorRound(pr, p.property.apartmentCount)?.services ?? (pr.apartmentsPerVisit ? 2 : 1)) > 1) ask(`doors:${pr.id}`, `Which ${doorNoun(p)}${on} come first in the rotation? The quote gives the count only.`);
    if (uncounted(p, pr)) ask(`count:${pr.id}`, `How many devices are part of ${pr.name}? The quote gives no count.`);
    const billed = termsForProgram(p, pr).some((t) => t.kind === "price" && t.phase === "equipment" && t.state === "confirmed");
    if (billed && !scopes[i].routes.some((r) => r.added || r.replaced)) ask("equipment", "Which equipment did the customer buy? The quote has an equipment charge and no device list.");
  });
  return out.filter((q, i) => out.findIndex((x) => x.id === q.id) === i);
}

/** `maps` are the ones of what was sold. Without them, the ones in the proposal now. */
export function kickoffOf(p: Proposal, maps: PlacementMap[] = mapsOf(p)): Kickoff {
  const answers = p.handoff?.answers ?? {};
  const said = (id: string) => (answers[id] ?? "").trim();
  const c = p.customer;
  const site = p.property.name || c.name || p.title;
  const contact = c.contactName ? [c.contactName, c.contactTitle, c.phone, c.email, said("reach")].filter(Boolean).join(", ") : said("contact");
  const lists = storyOf(p).blocks.find((b) => b.kind === "twoLists");
  const own = (topic: "access" | "timing" | "promise") => termsOf(p).filter((t) => t.kind === "instruction" && t.topic === topic && t.text).map((t) => asSentence(t.text!));
  const access = [...own("access"), ...own("timing"), ...(said("access") ? [asSentence(said("access"))] : [])];
  // An option that was offered and not taken is not sold.
  const offered = p.specialtyItems.filter((x) => x.approved && x.name.trim()).map((o) => `Not ordered: ${o.name.replace(/^optional\s*:?\s*/i, "").replace(/^./, (x) => x.toUpperCase())}. It was offered as an option.`);
  const records = termsOf(p).filter((t) => t.kind === "record" && t.text).map((t) => asSentence(t.text!));
  const plan = onDesktop() ? tasksOf(p) : undefined;
  const shared: KickoffList[] = [
    ...(plan
      ? [
          { key: "first" as const, title: "Tasks, in this order", items: plan.tasks.map(taskLine), steps: true },
          { key: "start" as const, title: "Once, before the route starts", items: plan.start.map((t) => t.action), steps: true },
        ]
      : [firstVisit(p, c.contactName)]),
    ...mapList(maps),
    { key: "access", title: "Access", items: access.length ? access : ["Not in the quote. See the open questions."] },
    { key: "reporting", title: plan ? "Confirmed reports and promises" : "Reporting", items: plan ? (plan.commitments.length ? plan.commitments.map((x) => x.text) : ["Nobody promised a particular report."]) : records.length ? records : ["The quote promises no particular report."] },
    { key: "customer", title: "What the customer takes care of", items: lists?.kind === "twoLists" ? lists.left.items : [] },
    { key: "exclusions", title: "Not included", items: [...(lists?.kind === "twoLists" ? distinct([...saleExclusions(p), ...lists.right.items], 0.85) : saleExclusions(p)), ...offered] },
  ];
  const services = p.programs.map((pr) => service(p, pr));
  const a = p.property.address;
  const town = [a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const street = a.line1 || said("address");
  const address = [street, town && !street.includes(a.city || town) && town].filter(Boolean).join(", ");
  const rows = p.portfolioSchedules.flatMap((s) => s.rows.map((r) => ({ s, r })));
  // Every listed property is its own site. The shared scope stays with the first page.
  const others: KickoffSite[] = rows.map(({ s, r }) => ({
    id: r.id,
    name: r.name || r.address,
    address: [r.address, r.metro].filter((x, i, a) => x && a.indexOf(x) === i && x !== r.name).join(", "),
    services: [],
    lists: [
      { key: "sold" as const, title: soldTitle(p), items: [asSentence([s.title, frequencyLabel(s.frequency)].filter((x, i, a) => x && !a.slice(0, i).some((y) => y.toLowerCase().includes(x.toLowerCase()))).join(", ")), ...(r.units ? [`${num(r.units)} units.`] : []), ...(r.aptsPerVisit ? [`Up to ${num(r.aptsPerVisit)} apartments at each visit.`] : []), ...(r.notes.trim() ? [asSentence(r.notes)] : [])] },
    ],
  }));
  // What the map shows is no question any more. An answer the rep typed before stays on the sheet.
  const questions = questionsFor(p, maps).filter((q) => !q.drawn || said(q.id)).map(({ id, text }) => ({ id, text, answer: said(id) }));
  const extra = (p.handoff?.extra ?? []).map((q) => ({ ...q, answer: said(q.id), own: true }));
  const people = [
    ...p.document.preparedBy.filter((x) => x.name).map((x) => ({ role: "Account manager", who: [x.name, x.title, x.phone, x.email].filter(Boolean).join(", ") })),
    ...(contact ? [{ role: "Site contact", who: contact }] : []),
    ...(said("branch") ? [{ role: "Branch", who: said("branch") }] : []),
  ];
  return {
    customer: c.name || site,
    where: [site, [p.property.address.city, p.property.address.state].filter(Boolean).join(", ")].filter(Boolean).join(", "),
    work: services.map((s) => s.name).join(", "),
    version: p.quote?.version ?? 1,
    sites: [{ id: p.property.id, name: others.length ? `${site}, all properties` : site, address, services, lists: shared.filter((l) => l.items.length) }, ...others],
    people,
    questions: [...questions, ...extra],
    ...(plan ? { plan } : {}),
  };
}

/** Answers that already stand somewhere else on the sheet are not repeated as settled questions. */
const PLACED = new Set(["contact", "reach", "branch", "address", "access"]);
export const openQuestions = (k: Kickoff) => k.questions.filter((q) => !q.answer);
export const settledQuestions = (k: Kickoff) => k.questions.filter((q) => q.answer && !PLACED.has(q.id));
/** "Which stations are in each group? North side first." */
export const settledText = (q: OpenQuestion) => `${q.text.split("?")[0]}${q.text.includes("?") ? "?" : ":"} ${asSentence(q.answer)}`;
