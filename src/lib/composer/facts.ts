import type { Address, BillUnit, DeviceStatus, DisplayTopic, EquipmentAllocation, EquipmentItem, FrequencySpec, ID, LineItem, Proposal, QuoteTerm, ServiceCategory, ServiceProgram, SpecialtyItem, TermOrigin, TermState } from "../types";
import { WORK_KINDS, type CurrentFacts, type FactsT } from "../ai/tasks/compose";
import type { BuildDeps } from "../quick/brief";
import { detectServices, normalizeNumberWords } from "../commands/parse";
import { SERVICE_LABELS } from "../engine/assumptions";
import { durationsIn } from "../engine/duration";
import { coverDoors, hasUnits, planOf } from "../engine/labor";
import { devicesPerVisit, setCoverage, visitsPerCalendarMonth } from "../engine/coverage";
import { frequencyLabel } from "../engine/frequency";
import { formatMoney } from "../engine/money";
import { allocationFromCatalog, kindForModel, newProgram, newProposal, suggestZones } from "../factories";
import { nowISO, uid } from "../ids";
import { chargesOf } from "../quote/charges";
import { brandsAllowed, brandsAsked, ownNames, unaskedName } from "../quote/brands";
import { addOption, assumeNoSetup, addTerm, applyDirections, coverageOfFact, deviceNoun, deviceTag, dropTerms, equipmentLineFor, feeFor, INCLUDED, isGeneralEquipment, isOneTimeJob, itemKey, priceEach, sameItem, noteNames, removeProgram, termsOf, withoutPrice, workOf, writeTerms } from "../quote/ledger";
import { autoProgramName, autoTitle } from "../quote/naming";
import { addDisplay, displayAsked, totalTopics } from "../quote/display";
import { deviceIn, deviceKeyOf, deviceLine, fits, isKnown, plainName, type DeviceKey } from "../quote/devices";
import { names, placesMoved, withPlaces } from "../quote/moved";
import { researchIn } from "../quote/research";
import { applyChoice, applyWork, entered, ownPrice } from "../quote/labor";
import { areasIn, type WorkBody } from "../quote/work";
import { onDesktop, perService } from "../desktop/scope";
import { factsOf, readFacts, splitEvidence, splitSentences, type Fact, type FactOf } from "../quote/read";
import { STARTER_TEMPLATES, applyTemplate } from "../templates";
import { setLength } from "./length";
import { wasSeen } from "../quote/seen";
import { dealNow, dropOutdated } from "../quote/outdated";

/** Time, doors, common areas and the multiple share the list of prices, with kinds of their own. */
type WorkFact = FactsT["prices"][number] & { kind: (typeof WORK_KINDS)[number] };
type PriceFact = FactsT["prices"][number] & { kind: Exclude<FactsT["prices"][number]["kind"], WorkFact["kind"]> };
const isWork = (x: FactsT["prices"][number]): x is WorkFact => (WORK_KINDS as readonly string[]).includes(x.kind);

/**
 * Claude lists the facts of a sale; this module decides which of them count.
 *
 * Every listed fact points at the rep's words. The app finds those words, reads the number, unit
 * and schedule in them itself, and uses its own reading when the two differ. What can't be found
 * keeps its current value. What Claude left out is filled in from the app's own reading. All sums
 * are done here in whole cents.
 */

export interface Said {
  request: string;
  /** What the rep wrote earlier in this conversation. */
  earlier: string[];
  /** Readable text of files attached to this request. */
  files: { name: string; text: string }[];
  lookup: string | null;
  /** A photo or scan is attached that only Claude can read. */
  unreadable: boolean;
  /** The pictures of the proposal, including the ones attached to this request, in the order of their numbers. */
  pictures?: ID[];
}

export interface FactsResult {
  proposal: Proposal;
  /** What was not used, and why. */
  dropped: string[];
  assumptions: string[];
  questions: string[];
  /** Spots to circle in a picture. Somebody has to look where they are. */
  marks: { assetId: ID; words: string; source: string }[];
}

// ───────────────────────── Proposal → facts ─────────────────────────

const KIND_OF: Partial<Record<DeviceKey, FactsT["devices"][number]["kind"]>> = { station: "exterior_bait_station", tin_cat: "tin_cat", fly_light: "insect_light_trap", insect_monitor: "insect_monitor" };
export const TAG_OF: Partial<Record<FactsT["devices"][number]["kind"], DeviceKey>> = { exterior_bait_station: "station", tin_cat: "tin_cat", insect_light_trap: "fly_light", insect_monitor: "insect_monitor" };

type ScheduleFact = Pick<FactsT["programs"][number], "frequency" | "visits" | "months">;

function scheduleFact(f: FrequencySpec): ScheduleFact {
  if (f.kind === "seasonal") return { frequency: f.seasonalBase ?? "monthly", visits: 0, months: [...(f.seasonalMonths ?? [])] };
  if (f.kind !== "custom") return { frequency: f.kind, visits: 0, months: [] };
  if (f.customPerMonth) return { frequency: "visits_per_month", visits: f.customPerMonth, months: [] };
  return { frequency: "visits_per_year", visits: f.customVisitsPerYear ?? Math.round(365 / (f.customIntervalDays || 30)), months: [] };
}

export function scheduleFrom(x: ScheduleFact): FrequencySpec | null {
  const n = x.visits;
  let base: FrequencySpec;
  if (x.frequency === "visits_per_month") {
    if (!n) return null;
    base = n === 1 ? { kind: "monthly" } : n === 2 ? { kind: "twice_monthly" } : { kind: "custom", customPerMonth: n, customVisitsPerYear: n * 12, customLabel: `${n} visits per month` };
  } else if (x.frequency === "visits_per_year") {
    if (!n) return null;
    const named: Record<number, FrequencySpec["kind"]> = { 1: "annual", 2: "semiannual", 4: "quarterly", 6: "bimonthly", 12: "monthly", 26: "biweekly", 52: "weekly" };
    base = named[n] ? { kind: named[n] } : { kind: "custom", customVisitsPerYear: n, customLabel: `${n} visits per year` };
  } else base = { kind: x.frequency };
  const months = [...new Set(x.months)].sort((a, b) => a - b);
  if (months.length && months.length < 12 && base.kind !== "one_time") return { kind: "seasonal", seasonalMonths: months, seasonalBase: base.kind === "weekly" || base.kind === "biweekly" || base.kind === "twice_monthly" ? base.kind : "monthly" };
  return base;
}

export const sameSchedule = (a: FrequencySpec, b: FrequencySpec) => JSON.stringify(scheduleFact(a)) === JSON.stringify(scheduleFact(b));

interface Slot {
  id: string;
  program: ServiceProgram;
  kind: FactsT["prices"][number]["kind"];
  cents: number;
  label: string;
  line?: LineItem;
  /** Devices with a price for each piece. */
  piece?: EquipmentAllocation;
  /** Work the customer may add or leave. */
  option?: SpecialtyItem;
}

/** Every price that somebody set, with the handle Claude knows it by. */
function slotsOf(p: Proposal): Slot[] {
  const out: Slot[] = [];
  const charges = chargesOf(p);
  p.programs.forEach((pr, i) => {
    const { initialOverride: first, recurringOverride: each } = pr.pricing;
    const once = pr.chargeType === "one_time";
    if (first && !first.assumed) out.push({ id: `p${i}_initial`, program: pr, kind: once ? "whole_job" : "first_service", cents: first.cents, label: "" });
    if (each && !once && !each.assumed) out.push({ id: `p${i}_recurring`, program: pr, kind: charges.find((c) => c.key === `p${i}_recurring`)?.unit === "month" ? "per_month" : "per_visit", cents: each.cents, label: "" });
    for (const c of charges.filter((x) => x.programId === pr.id && x.phase === "equipment" && !x.lineId)) {
      const piece = "part" in c.ref ? pr.equipment.find((e) => e.id === (c.ref as { allocationId?: ID }).allocationId) : undefined;
      out.push(piece ? { id: c.key, program: pr, kind: "equipment_each", cents: piece.unitPriceCents ?? 0, label: c.label.replace(/^[\d,]+\s+/, "").replace(/^./, (x) => x.toUpperCase()), piece } : { id: c.key, program: pr, kind: "equipment_once", cents: c.cents, label: "Equipment" });
    }
    pr.pricing.additionalInitial.forEach((line, j) => out.push({ id: `p${i}_add_initial_${j}`, program: pr, kind: line.kind === "equipment" ? "equipment_once" : "extra_once", cents: line.amountCents, label: line.label, line }));
    if (!once) pr.pricing.additionalRecurring.forEach((line, j) => out.push({ id: `p${i}_add_recurring_${j}`, program: pr, kind: line.basis === "month" ? "extra_per_month" : "extra_per_visit", cents: line.amountCents, label: line.label, line }));
  });
  if (p.programs.length) p.specialtyItems.filter((s) => s.approved && s.name.trim()).forEach((option, j) => out.push({ id: `option_${j}`, program: p.programs[0], kind: "option", cents: option.priceCents ?? 0, label: option.name, option }));
  return out;
}

type TermFact = FactsT["terms"][number]["kind"];
/** Directions about showing things, the way Claude lists them. */
const SHOWS: Partial<Record<TermFact, { show: DisplayTopic; on: boolean }>> = { no_totals: { show: "total", on: false }, show_totals: { show: "total", on: true }, price_after_page_one: { show: "price_first", on: false }, no_prices: { show: "prices", on: false }, no_photos: { show: "photos", on: false }, agreement_last: { show: "agreement", on: true }, look: { show: "look", on: true }, picture_out: { show: "picture", on: false }, picture_use: { show: "picture", on: true }, picture_cover: { show: "cover_picture", on: true }, picture_mark: { show: "picture_mark", on: true } };
const PICTURE_TERMS: TermFact[] = ["picture_out", "picture_use", "picture_cover", "picture_mark"];
const TERM_KIND: Partial<Record<QuoteTerm["kind"], TermFact>> = { interior: "no_interior", recurring_service: "no_recurring_service", monthly_charge: "no_monthly_charge", new_equipment: "no_new_equipment", site_size: "no_site_size" };

export const findingsOf = (p: Proposal): string[] => {
  const told = termsOf(p).filter((t) => t.kind === "concern" && t.text).map((t) => t.text!);
  if (told.length) return told;
  return Object.values(p.property.conditions).filter((v): v is string => typeof v === "string" && !!v.trim());
};

export const activityStated = (p: Proposal) => p.property.activityStated ?? p.property.activityLevel !== "low";

/** The current proposal the way Claude lists facts. Applying it to the same proposal changes nothing. */
export function toFacts(p: Proposal): CurrentFacts {
  const a = p.property;
  const details: FactsT["details"] = [];
  const add = (field: FactsT["details"][number]["field"], value: string | number | null | undefined) => value != null && value !== "" && details.push({ field, value: String(value), quote: "" });
  add("customer", p.customer.name);
  add("contact_name", p.customer.contactName);
  add("contact_title", p.customer.contactTitle);
  add("site_name", a.name);
  add("street", a.address.line1);
  add("city", a.address.city);
  add("state", a.address.state);
  add("zip", a.address.zip);
  add("property_type", a.propertyType);
  add("audience", p.reader?.audience);
  add("square_feet", a.squareFeet);
  if (a.buildingCount > 1) add("buildings", a.buildingCount);
  if (a.floorCount > 1) add("floors", a.floorCount);
  add("apartments", a.apartmentCount);
  if (activityStated(p)) add("activity_level", a.activityLevel);

  const terms: FactsT["terms"] = [];
  const say = (kind: FactsT["terms"][number]["kind"], value = 0, text = "") => terms.push({ kind, value, text, quote: "" });
  for (const t of termsOf(p)) {
    const plain = TERM_KIND[t.kind];
    if (plain) say(plain);
    else if (t.kind === "term" && t.programId == null) say("agreement_months", t.count);
    else if (t.kind === "installation" && t.state !== "confirmed") say(t.state === "included" ? "installation_included" : "no_installation");
    else if (t.kind === "equipment_fee" && t.state === "included") say("equipment_included");
    else if (t.kind === "record") say("reporting", 0, t.text);
    else if (t.kind === "instruction") say(t.topic === "access" || t.topic === "timing" ? t.topic : "promise", 0, t.text);
    else if (t.kind === "display" && !t.assetId) {
      const topic = t.show?.startsWith("total") ? "total" : t.show;
      const kind = (Object.keys(SHOWS) as TermFact[]).find((k) => SHOWS[k]!.show === topic && SHOWS[k]!.on === (t.state !== "excluded"));
      if (kind) say(kind, 0, t.show === "look" ? t.text : t.show?.startsWith("total_") ? t.show.slice(6).replace("_", "-") : "");
    }
  }
  const prices: FactsT["prices"] = slotsOf(p).map((s) => ({ id: s.id, program: `p${p.programs.indexOf(s.program)}`, kind: s.kind, amount: s.cents / 100, label: s.label, quote: "" }));
  if (termsOf(p).some((t) => t.kind === "equipment_fee" && t.state !== "included")) prices.push({ id: "p0_equipment", program: "p0", kind: "equipment_once", amount: 0, label: "", quote: "" });
  if (termsOf(p).some((t) => t.kind === "extra_fees")) prices.push({ id: "p0_extras", program: "p0", kind: "extra_once", amount: 0, label: "", quote: "" });

  // What the rep decided about the work. The hourly rate and the price per door are private and stay on this device.
  p.programs.forEach((pr, i) => {
    const plan = planOf(pr);
    if (!plan) return;
    const line = (kind: WorkFact["kind"], amount = 0, label = ""): WorkFact => ({ id: `p${i}_${kind}`, program: `p${i}`, kind, amount, label, quote: "" });
    const { list, free, by, minutes } = plan.areas;
    if (plan.minutes != null) prices.push(line("minutes_per_service", plan.minutes));
    if (plan.doors) prices.push(line("apartments_by_turn", 0, plan.doors.join(", ")));
    if (list.length) prices.push(line("common_areas", 0, list.join(", ")));
    if (list.length && free) prices.push(line(free === "included" ? "common_areas_in_price" : "common_areas_free"));
    else if (list.length && by === "total" && minutes != null) prices.push(line("common_area_minutes", minutes));
    if (pr.pricing.initialTimes && !pr.pricing.initialOverride && pr.chargeType === "recurring") prices.push(line("initial_multiple", pr.pricing.initialTimes.times));
  });

  return {
    details,
    facility: a.model,
    findings: findingsOf(p),
    programs: p.programs.map((pr, i) => ({ id: `p${i}`, name: pr.name, services: [...pr.services], ...scheduleFact(pr.frequency), apartmentsPerVisit: pr.apartmentsPerVisit ?? 0, technicians: pr.technicians, quote: "" })),
    devices: deviceLines(p).map(({ id, program, e }) => {
      const tag = deviceTag(e);
      const per = Math.round(devicesPerVisit(e));
      return { id, program: `p${p.programs.indexOf(program)}`, kind: KIND_OF[tag as DeviceKey] ?? "other", name: e.name, location: e.location, status: e.status ?? "not_stated", quantity: e.quantity, perVisit: per < e.quantity ? per : 0, quote: "", perVisitQuote: "" };
    }),
    prices,
    terms,
    title: p.title,
    length: p.document.options.length ?? "full",
    guarantee: p.document.sections.some((s) => s.type === "triple_guarantee" && s.enabled) ? "include" : "exclude",
  };
}

const deviceLines = (p: Proposal) => p.programs.flatMap((program) => program.equipment.filter((e) => e.quantity > 0).map((e) => ({ program, e }))).map((x, j) => ({ id: `d${j}`, ...x }));

// ───────────────────────── Where was it said ─────────────────────────

/**
 * now = a direction in this request. asked = a question in it, usually the customer's.
 * evidence = correspondence that was pasted in. The rest is what they suggest.
 */
export type Origin = "now" | "asked" | "wording" | "evidence" | "earlier" | "file" | "lookup";
interface Line {
  text: string;
  origin: Origin;
}
export interface Found {
  origin: Origin;
  lines: Line[];
  text: string;
}

const POLITE = /^\s*(?:hey|hi|ok(?:ay)?|please|and|also|now|then|so)?[\s,]*(?:can|could|would|will) (?:you|we) (?:please |also |just |maybe )*(?:change|make|add|remove|switch|update|re-?write|include|set|build|create|shorten|lower|raise|drop|delete|put|use|write|revise|correct|adjust|apply|take|move|turn|fix|generate|reduce|increase|give|draft|show|prepare|say|mention|leave|exclude|cut|split|combine|quote|charge|price|bill|go)\b/i;
export const SAME_PRICE = /\b(?:same|current|existing) (?:price|rate|cost|amount)\b|\bfor (?:free|nothing)\b|\bno (?:extra|additional) (?:charge|cost)\b|\bwithout (?:raising|changing|increasing) the price\b|\bat no (?:extra |additional )?(?:charge|cost)\b/i;
const QUESTION = /\?["”'’)\]]*\s*$|^\s*(?:what if|what would|what does|what's|how much|how many|how long|why|could they|can they|would they|is it|are they|should (?:we|i)|do we|does it|compare|calculate|show me)\b/i;
/** Someone reports what the customer would like. */
const WANTS = /\b(?:customer|client|prospect|owner|manager|contact|they|he|she)(?:\s+(?:just|also|now|then|already|has|have|is|are|still))*\s+(?:wants?|wanted|asked|asks|asking|would like|wondered|wondering|requested|requests|requesting|hoping|looking|pushing back|came back)\b/i;
/** The rep says it is settled. */
const DECIDED = /\b(?:go ahead|agreed|approved?|accepted|let'?s|we(?:'?ll| will| can do| are doing|'?re doing)|i(?:'?ll| will| said yes| told (?:them|him|her) yes)|do (?:it|that)|update the (?:quote|proposal|price))\b/i;
const EDIT = /\b(?:change|make (?:it|that|this|the)|switch|set|update|lower|raise|reduce|increase|charge|should be|correct(?:ion|ed)?|actually|instead|go (?:to|with)|move to|add|remove|drop|take (?:out|off)|delete|cancel|only|now)\b/i;
const WORDING = /\b(?:re-?writ\w*|re-?word\w*|re-?phras\w*|explain\w*|mention\w*|justif\w*|describ\w*|emphasi[sz]\w*|highlight\w*|compare|shorter|longer|tone|wording|paragraph|sentence|headline|sound|polish|tighten|simplif\w*|clarif\w*|persuasive|formal|friendl\w*)\b/i;

/**
 * Is the sentence only about the text? "Make interior service $370 per visit and keep the explanation
 * shorter" is both: the part that states something of its own still counts.
 */
const onlyWording = (s: string) => WORDING.test(s) && !EDIT.test(s) && !s.split(/,(?!\d{3})|;|\b(?:and|but|with)\b/i).some((part) => !WORDING.test(part) && read(part).length > 0);

/**
 * Does this sentence ask for something nobody has agreed to? "Can you make it monthly" is a direction
 * to the app; "Can you check all of them for the same price?" is not. In a first request, "the
 * customer wants monthly service" describes the sale; once there is a quote it asks to change it.
 */
export function isAsk(sentence: string, revision = true): boolean {
  if (POLITE.test(sentence) && !SAME_PRICE.test(sentence)) return false;
  if (QUESTION.test(sentence)) return true;
  const wants = revision && !DECIDED.test(sentence) ? sentence.match(WANTS) : null;
  // "Lower it to $450, they asked for a discount" is the rep's decision.
  return !!wants && !EDIT.test(sentence.slice(0, wants.index)) && !/\$\s?\d/.test(sentence.slice(0, wants.index));
}

const flat = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9$%]+/g, " ").trim()} `;

export class Sources {
  private groups: { lines: Line[]; joined: string; starts: number[] }[] = [];
  readonly now: Line[];
  /** Every sentence of this message, also what the customer wants and what is only about wording. */
  readonly direct: Line[];
  readonly evidence: Line[];
  readonly all: Line[];

  constructor(
    readonly said: Said,
    revision: boolean,
  ) {
    const split = splitEvidence(said.request);
    const line = (origin: Origin) => (text: string): Line => ({ text, origin });
    const direct = splitSentences(split.directions).map((text): Line => ({ text, origin: isAsk(text, revision) ? "asked" : revision && onlyWording(text) ? "wording" : "now" }));
    this.direct = direct;
    this.now = direct.filter((l) => l.origin === "now");
    this.evidence = [...splitSentences(split.evidence).map(line("evidence")), ...said.earlier.flatMap((m) => splitSentences(splitEvidence(m).evidence)).map(line("evidence"))];
    const groups = [direct, this.evidence, ...said.earlier.map((m, i) => splitSentences(splitEvidence(m).directions).map((text): Line => ({ text, origin: isAsk(text, i > 0) ? "evidence" : "earlier" }))).reverse(), ...said.files.map((f) => splitSentences(f.text).map(line("file"))), splitSentences([said.lookup, onDesktop() ? researchIn(said.request) : ""].filter(Boolean).join("\n")).map(line("lookup"))];
    this.all = groups.flat();
    for (const lines of groups) {
      if (!lines.length) continue;
      let joined = " ";
      const starts: number[] = [];
      for (const l of lines) {
        starts.push(joined.length - 1);
        joined += flat(l.text).slice(1);
      }
      this.groups.push({ lines, joined, starts });
    }
  }

  /** Find the exact words. Case, punctuation and line breaks don't matter; the words and numbers do. */
  locate(quote: string): Found | null {
    const parts = quote.split(/\s*(?:\.\.\.|…)\s*/).map(flat).filter((x) => x.trim());
    if (!parts.length) return null;
    for (const g of this.groups) {
      const hits: Line[] = [];
      let from = 0;
      const every = parts.every((q) => {
        let at = g.joined.indexOf(q, from);
        if (at < 0) at = g.joined.indexOf(q);
        if (at < 0) return false;
        const end = at + q.length - 1;
        g.lines.forEach((l, i) => {
          const a = g.starts[i];
          const b = g.starts[i + 1] ?? g.joined.length - 1;
          if (a < end && b > at && !hits.includes(l)) hits.push(l);
        });
        from = end;
        return true;
      });
      if (!every || !hits.length) continue;
      return { origin: hits.find((l) => l.origin === "now")?.origin ?? hits[0].origin, lines: hits, text: hits.map((l) => l.text).join(" ") };
    }
    return null;
  }

  /** Is this name, number or address anywhere in what was said or attached? */
  has(value: string): Origin | null {
    const v = flat(value);
    if (!v.trim()) return null;
    for (const g of this.groups) {
      const at = g.joined.indexOf(v);
      if (at < 0) continue;
      const i = g.starts.findLastIndex((s) => s <= at);
      return g.lines[Math.max(0, i)].origin;
    }
    return null;
  }

  hasNumber(n: number, near?: RegExp): Origin | null {
    return this.all.find((l) => numbersIn(l.text).includes(n) && (!near || near.test(l.text)))?.origin ?? null;
  }
}

export function numbersIn(text: string): number[] {
  const t = normalizeNumberWords(text).toLowerCase();
  return [...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/g)].map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1));
}

const memo = new Map<string, Fact[]>();
function read(text: string): Fact[] {
  const key = onDesktop() ? `\n${text}` : text;
  let f = memo.get(key);
  if (!f) {
    if (memo.size > 500) memo.clear();
    memo.set(key, (f = readFacts(text)));
  }
  return f;
}
const readAll = (lines: Line[]) => lines.flatMap((l) => read(l.text));

/** The customer's words when a message carries a request to change the deal, for the Negotiation Assistant. */
export function customerAsk(request: string): string | null {
  const s = new Sources({ request, earlier: [], files: [], lookup: null, unreadable: false }, true);
  const lines = s.all.filter((l) => l.origin === "asked" || l.origin === "evidence");
  const change = (l: Line) => read(l.text).some((f) => !["record", "concern"].includes(f.kind)) || SAME_PRICE.test(l.text) || /\b(?:discount|cheaper|lower (?:the |your )?(?:price|rate|cost)|better (?:price|rate|deal)|price match|sharpen|budget|come down|include|add|more (?:visits|stations|coverage)|fewer|less)\b/i.test(l.text);
  // "How much is that a year?" asks for a figure, not for a change.
  const about = lines.filter((l) => change(l) && !/^\s*(?:how (?:much|many|long)|what (?:is|was|are|does)|what's|why)\b/i.test(l.text));
  return about.length ? about.map((l) => l.text).join(" ") : null;
}

// ───────────────────────── Facts → proposal ─────────────────────────

const PRICE: Record<PriceFact["kind"], { phase: NonNullable<QuoteTerm["phase"]>; unit: BillUnit }> = {
  per_visit: { phase: "recurring", unit: "visit" },
  per_month: { phase: "recurring", unit: "month" },
  first_service: { phase: "initial", unit: "once" },
  whole_job: { phase: "initial", unit: "project" },
  equipment_once: { phase: "equipment", unit: "once" },
  equipment_each: { phase: "equipment", unit: "once" },
  extra_once: { phase: "charge", unit: "once" },
  extra_per_visit: { phase: "charge", unit: "visit" },
  extra_per_month: { phase: "charge", unit: "month" },
  option: { phase: "charge", unit: "once" },
};
const WHY_NOT: Partial<Record<FactOf<"price">["role"], string>> = { was: "is an earlier price that was replaced", ask: "is what the customer asked for or offered", discount: "is an amount taken off, not a price", labor: "is an hourly rate", door: "is the price of one door" };
const TIME_WORD = /\b(?:day|daily|week|month|quarter|year|annual|season|once|twice|times?|visits?|service)\w*\b/i;
/** Words that make an amount an extra charge even when something else is included. */
const SEPARATELY = /\b(?:separate(?:ly)?|additional(?:ly)?|extra|on top|plus|in addition|besides)\b/i;
const NEGATIVE = /\b(?:no|not|none|never|without|remove|drop|delete|exclude|excluding|skip|omit|only|cancel|eliminate|take (?:out|off)|leave (?:out|off)|don'?t|do not|waive\w*|outside)\b/i;
const usd = (cents: number) => formatMoney(cents).replace(/\.00$/, "");
const from = (origin: Origin): TermOrigin => (origin === "file" ? "attachment" : "request");

export function applyFacts(f: FactsT, base: Proposal | null, deps: BuildDeps, said: Said): FactsResult {
  const src = new Sources(said, !!base);
  const p: Proposal = base ? structuredClone(base) : newProposal(deps.settings, deps.version);
  if (!base) {
    applyTemplate(p, STARTER_TEMPLATES[0], deps.catalog);
    p.templateUsed = "proposal_engine";
    p.document.options.length = deps.length ?? "auto";
    p.document.options.layout = "designed";
    p.terms = [];
  }
  const dropped: { text: string; cents?: number }[] = [];
  const marks: FactsResult["marks"] = [];
  const assumptions: string[] = [];
  const questions: string[] = [];
  const note = (text: string, cents?: number) => !dropped.some((d) => d.text === text) && dropped.push({ text, cents });
  const shown = base ? toFacts(base) : null;

  // A file can change the quote only when the rep points at it.
  const pointsAtFile = said.files.length > 0 && (/\b(?:attach\w*|file|pdf|photo|picture|sheet|document|notes?|these|this|here|below|above)\b/i.test(said.request) || said.request.trim().length < 12);
  /** May words from here set this value? */
  const allows = (origin: Origin, known: boolean): boolean => {
    if (origin === "now") return true;
    if (origin === "file") return !known || pointsAtFile || !base;
    if (origin === "earlier" || origin === "lookup") return !known;
    return false;
  };
  const refused = (origin: Origin, what: string) => {
    if (origin === "asked" || origin === "evidence") note(`The customer asked for ${what}. The quote is unchanged. Open Negotiate to compare your options.`);
  };

  // ── Who and where ──
  const set = (field: FactsT["details"][number]["field"]): { value: string; origin: Origin } | null => {
    const d = f.details.find((x) => x.field === field && x.value.trim());
    if (!d) return null;
    const value = d.value.trim();
    if (shown?.details.some((x) => x.field === field && x.value === value)) return null;
    const number = /^[\d,]+$/.test(value) ? Number(value.replace(/,/g, "")) : null;
    const origin = number != null && field !== "zip" ? (src.hasNumber(number) ?? null) : (src.has(value) ?? src.locate(d.quote)?.origin ?? null);
    if (!origin && !said.unreadable) return null;
    return { value, origin: origin ?? "file" };
  };
  const online: string[] = [];
  const known = (v: unknown) => v !== "" && v != null;
  const put = (field: FactsT["details"][number]["field"], current: unknown, write: (v: string) => void) => {
    const v = set(field);
    // Names and places may come from a customer's email; they are not terms of the sale.
    if (!v || !(allows(v.origin, known(current)) || (!known(current) && v.origin !== "wording"))) return;
    write(v.value);
    if (v.origin === "lookup") online.push(v.value);
  };
  put("customer", p.customer.name, (v) => (p.customer.name = v));
  put("contact_name", p.customer.contactName, (v) => (p.customer.contactName = v));
  put("contact_title", p.customer.contactTitle, (v) => (p.customer.contactTitle = v));
  put("site_name", p.property.name, (v) => (p.property.name = v));
  if (!p.property.name && p.customer.name) p.property.name = p.customer.name;
  if (!p.customer.name && p.property.name) p.customer.name = p.property.name;
  // Branded programs count only when the rep names them. Drafts from before that was kept go by the whole conversation.
  for (const t of [...(base && !base.terms ? said.earlier : []), said.request]) noteNames(p, t);
  const named = brandsAsked(said.request, ownNames(p)).some((b) => b.on);
  const address: [FactsT["details"][number]["field"], keyof Address][] = [["street", "line1"], ["city", "city"], ["state", "state"], ["zip", "zip"]];
  for (const [field, key] of address) put(field, p.property.address[key], (v) => (p.property.address = { ...p.property.address, [key]: field === "state" && /^michigan$/i.test(v) ? "MI" : v }));
  {
    const d = f.details.find((x) => x.field === "property_type" && x.value.trim());
    const words = d ? flat(d.value).trim().split(" ").filter((w) => w.length > 3) : [];
    const names = (l: Line) => words.some((w) => flat(l.text).includes(w));
    const now = src.now.find(names);
    // In the rep's words, or worked out from them while nothing is on file yet. It never adds work or a claim.
    if (d && d.value.length <= 60 && (now || !p.property.propertyType)) {
      p.property.propertyType = d.value.trim();
      p.reader = { ...p.reader, siteSource: (now ?? src.all.find((l) => l.origin !== "lookup" && names(l)))?.text ?? "" };
    }
  }
  {
    const d = f.details.find((x) => x.field === "audience" && x.value.trim());
    const at = d && (src.locate(d.quote) ?? src.all.find((l) => flat(l.text).includes(flat(d.value))));
    if (d && at && d.value.length <= 80 && at.origin !== "lookup") p.reader = { ...p.reader, audience: d.value.trim(), audienceSource: at.text };
  }
  if (!termsOf(p).some((t) => t.kind === "site_size")) put("square_feet", p.property.squareFeet, (v) => (p.property.squareFeet = Number(v.replace(/\D/g, "")) || null));
  put("buildings", p.property.buildingCount > 1 ? p.property.buildingCount : null, (v) => (p.property.buildingCount = Math.max(1, Number(v) || 1)));
  put("floors", p.property.floorCount > 1 ? p.property.floorCount : null, (v) => (p.property.floorCount = Math.max(1, Number(v) || 1)));
  put("apartments", p.property.apartmentCount, (v) => (p.property.apartmentCount = Number(v.replace(/\D/g, "")) || null));
  {
    const d = f.details.find((x) => x.field === "activity_level");
    const level = d?.value.trim().toLowerCase();
    const at = d && src.locate(d.quote);
    if (at && at.origin !== "wording" && level && ["none", "low", "moderate", "high", "severe"].includes(level) && /\b(?:no |low|light|minor|little|some|moderate|high|heavy|heavily|severe|bad|infest\w*|active|activity|everywhere|constant\w*|several|many|lots?|overrun|increas\w*)\b/i.test(at.text)) {
      p.property.activityLevel = level as Proposal["property"]["activityLevel"];
      p.property.activityStated = true;
    }
  }
  if (online.length) assumptions.push(`Found online, so check it: ${online.join(", ")}.`);
  if (f.facility !== "unchanged" && f.facility !== p.property.model && (!base || f.details.some((x) => x.field === "property_type"))) p.property.model = f.facility;
  if (!base) p.kind = kindForModel(p.property.model);

  // ── Programs and schedules ──
  const programs = new Map<string, ServiceProgram>();
  const wanted = detectServices([...src.now, ...src.evidence].map((l) => l.text).join(" "));
  const stated = f.programs.some((x) => src.locate(x.quote));
  if (base) p.programs.forEach((pr, i) => programs.set(`p${i}`, pr));
  else p.programs = [];

  const claimed = new Map<string, number>();
  for (const x of f.programs) for (const l of src.locate(x.quote)?.lines ?? []) claimed.set(l.text, (claimed.get(l.text) ?? 0) + 1);

  // "Every station is checked monthly" gives the schedule only when no sentence states one. It never changes a schedule.
  const given = !!base || src.all.some((l) => l.origin !== "lookup" && factsOf(read(l.text), "cadence").some((c) => !c.implied));
  const schedulesOf = (list: Fact[]) => distinctSchedules(factsOf(list, "cadence").filter((c) => !(c.implied && given)));

  f.programs.forEach((x, i) => {
    const at = src.locate(x.quote);
    const listed = scheduleFrom(x);
    let pr = programs.get(x.id);
    const isNew = !pr;
    if (!pr) {
      const asked = x.services.some((s) => wanted.includes(s));
      if (base ? !(at && allows(at.origin, false) && at.origin !== "earlier") && !(asked && src.now.some((l) => detectServices(l.text).some((s) => x.services.includes(s)))) : stated && !at && !asked && f.programs.length > 1) {
        note(`${x.name || SERVICE_LABELS[x.services[0]]} wasn't in your message, so I left it out.`);
        return;
      }
      pr = newProgram([...new Set(x.services)], listed ?? { kind: "monthly" }, deps.settings.defaults.technicians);
      pr.name = givenName(p, x.name, said) || (x.services.length === 1 ? SERVICE_LABELS[x.services[0]] : "Pest Management Program");
      p.programs.push(pr);
      programs.set(x.id || `p${i}`, pr);
    }
    const was = shown?.programs.find((o) => o.id === x.id);

    // The schedule: the app reads the quoted words itself.
    const differs = !was || !listed || !sameSchedule(listed, pr.frequency);
    if (differs) {
      let own = schedulesOf(read(x.quote));
      const line = at ? schedulesOf(readAll(at.lines)) : [];
      // The sentence that was quoted only says how often every device is reached.
      const reach = !!at && given && factsOf(readAll(at.lines), "cadence").some((c) => c.implied);
      // One service and one schedule in the message belong together, whichever sentence was quoted.
      const all = reach && f.programs.length === 1 ? schedulesOf(readAll(src.now)) : [];
      if (!own.length && all.length === 1) own = all;
      let frequency = own.length === 1 ? own[0] : line.length === 1 && at!.lines.every((l) => (claimed.get(l.text) ?? 0) < 2) ? line[0] : listed;
      // "Monthly" in one sentence, "April through October" in another.
      if (frequency && frequency.kind !== "seasonal" && listed?.kind === "seasonal" && src.all.some((l) => l.origin !== "lookup" && factsOf(read(l.text), "cadence").some((c) => c.frequency.kind === "seasonal"))) frequency = listed;
      if (frequency && at && allows(at.origin, !!was) && (own.length === 1 || line.length === 1 || (TIME_WORD.test(at.text) && !reach))) {
        addTerm(p, { kind: "cadence", programId: pr.id, state: "confirmed", origin: from(at.origin), source: at.text, frequency });
        pr.frequency = { ...frequency };
        if (frequency.kind !== "one_time" && pr.chargeType === "one_time") {
          pr.chargeType = "recurring";
          pr.billing = { ...pr.billing, method: "per_visit" };
        }
      } else if (isNew && frequency) {
        pr.frequency = { ...frequency };
        const once = frequency.kind === "one_time";
        pr.chargeType = once ? "one_time" : "recurring";
        pr.billing = { ...pr.billing, method: once ? "one_time" : "per_visit" };
      } else if (frequency && at && !reach) refused(at.origin, frequencyLabel(frequency).toLowerCase());
      else if (was && x.quote && !at) note(`I couldn't find a new schedule for ${pr.name} in your message, so it stays ${frequencyLabel(pr.frequency).toLowerCase()}.`);
    }

    // Name and services follow the work, not the wording.
    const services = [...new Set(x.services)];
    const otherWork = !isNew && was && services.join() !== was.services.join();
    if (otherWork && at && allows(at.origin, true)) pr.services = services;
    const flipped = !!was && (was.frequency === "one_time") !== (pr.frequency.kind === "one_time");
    if (!isNew && givenName(p, x.name, said) && (flipped || (otherWork && at) || src.now.some((l) => /\b(?:re-?name|name (?:it|the|this)|call (?:it|the|this)|title)\b/i.test(l.text)))) pr.name = givenName(p, x.name, said);
    if (x.apartmentsPerVisit && x.apartmentsPerVisit !== (pr.apartmentsPerVisit ?? 0)) {
      const o = src.hasNumber(x.apartmentsPerVisit, /\b(?:apartments?|units?|apts?|doors?|homes?|suites?)\b/i);
      if (o && allows(o, !!pr.apartmentsPerVisit)) coverDoors(pr, [x.apartmentsPerVisit]);
    }
    if (x.technicians && x.technicians !== pr.technicians) {
      const o = src.hasNumber(x.technicians, /\b(?:tech\w*|people|person|crew|pros?)\b/i);
      if (o && allows(o, true)) pr.technicians = x.technicians;
    }
  });
  if (!p.programs.length) {
    const services: ServiceCategory[] = wanted.length ? wanted : ["general_pest"];
    const pr = newProgram(services, { kind: "monthly" }, deps.settings.defaults.technicians);
    pr.name = services.length === 1 ? SERVICE_LABELS[services[0]] : "Pest Management Program";
    p.programs.push(pr);
    programs.set("p0", pr);
  }
  const only = p.programs.length === 1 ? p.programs[0] : null;
  const programOf = (id: string) => programs.get(id) ?? only;

  // ── What the rep ruled out or added ──
  const covered = new Set<string>(); // sentences whose terms Claude already listed, by kind
  /** The one service a sentence is about, when the rep said both together. */
  const serviceOf = (at: Found): ID | null => {
    if (p.programs.length < 2) return null;
    const hits = new Set(f.programs.filter((x) => src.locate(x.quote)?.lines.some((l) => at.lines.includes(l))).map((x) => programOf(x.id)?.id));
    return hits.size === 1 ? ([...hits][0] ?? null) : null;
  };
  const addPromise = (t: Omit<Parameters<typeof addTerm>[1], "text">, text: string, source: string) => {
    const said = promise(text, source, src);
    if (said) addTerm(p, { ...t, text: said });
  };
  const cover = (kind: QuoteTerm["kind"], lines: Line[]) => lines.forEach((l) => covered.add(`${kind}|${l.text}`));
  for (const t of f.terms) {
    if (shown?.terms.some((o) => o.kind === t.kind && o.value === t.value && o.text === t.text)) continue;
    const at = src.locate(t.quote);
    const shows = SHOWS[t.kind];
    if (shows && PICTURE_TERMS.includes(t.kind)) {
      const assetId = said.pictures?.[t.value - 1];
      if (!at || !["now", "wording"].includes(at.origin)) continue;
      if (!assetId) dropped.push({ text: `I couldn’t tell which picture you mean in “${clip(at.text)}”. Open Pictures under the document to pick it.` });
      else if (t.kind === "picture_mark") marks.push({ assetId, words: t.text, source: at.text });
      else addDisplay(p, { show: shows.show, on: shows.on, source: at.text, assetId, name: `Picture ${t.value}` });
      continue;
    }
    if (shows) {
      // The app reads these sentences itself; Claude adds the ones it would miss.
      const same = (x: DisplayTopic) => x === shows.show || (shows.show === "total" && x.startsWith("total_"));
      if (at && ["now", "wording"].includes(at.origin) && !displayAsked(at.text).some((x) => same(x.show))) for (const show of shows.show === "total" ? totalTopics(t.text) : [shows.show]) addDisplay(p, { show, on: shows.on, source: at.text });
      continue;
    }
    const have = termsOf(p).some((o) => TERM_KIND[o.kind] === t.kind);
    if (!at || at.origin === "wording") continue;
    if (!allows(at.origin, have)) {
      refused(at.origin, t.kind === "agreement_months" ? `a ${t.value}-month agreement` : t.text ? `this: “${clip(t.text)}”` : `this: “${clip(at.text)}”`);
      continue;
    }
    const whole = { programId: null, origin: from(at.origin), source: at.text };
    const mine = { ...whole, programId: (only ?? p.programs[0]).id };
    const no = NEGATIVE.test(at.text) || factsOf(readAll(at.lines), "exclude").length > 0;
    const joined = (what: RegExp) => /\binclud|\ball[- ]in\b|\ball[- ]inclusive\b|\bcovers?\b|\bpart of\b|\bbuilt in\b/i.test(at.text) && what.test(at.text);
    switch (t.kind) {
      case "agreement_months": {
        const months = factsOf(readAll(at.lines), "term")[0]?.months ?? (numbersIn(at.text).includes(t.value) || (t.value % 12 === 0 && /\byear/i.test(at.text)) ? t.value : 0);
        if (months) addTerm(p, { ...whole, kind: "term", state: "confirmed", count: months });
        cover("term", at.lines);
        break;
      }
      case "no_interior":
        if (no || /\bexterior(?: stations?)? only\b|\boutside only\b/i.test(at.text)) addTerm(p, { ...whole, kind: "interior", state: "excluded" });
        break;
      case "no_recurring_service":
        if (no || /\bone[- ]time\b|\bsingle\b|\bonce\b/i.test(at.text)) addTerm(p, { ...mine, kind: "recurring_service", state: "excluded" });
        break;
      case "no_monthly_charge":
        if (no) addTerm(p, { ...whole, kind: "monthly_charge", state: "excluded" });
        break;
      case "no_new_equipment":
        if (no) addTerm(p, { ...mine, kind: "new_equipment", state: "excluded" });
        break;
      case "no_installation":
        if (no) addTerm(p, { ...mine, kind: "installation", state: "excluded" });
        break;
      case "no_site_size":
        if (no) addTerm(p, { ...whole, kind: "site_size", state: "excluded" });
        break;
      case "equipment_included":
        if (joined(/\b(?:equipment|devices?|stations?|traps?|materials?|everything|all)\b/i)) addTerm(p, { ...mine, kind: "equipment_fee", state: "included", cents: 0 });
        break;
      case "installation_included":
        if (joined(/\binstall|\bset ?up|\blabor|\beverything\b/i)) addTerm(p, { ...mine, kind: "installation", state: "included" });
        break;
      case "reporting":
        addPromise({ ...whole, programId: serviceOf(at), kind: "record", state: "confirmed" }, t.text, at.text);
        cover("record", at.lines);
        break;
      case "access":
      case "timing":
      case "promise":
        // Something about money or devices is a term of its own, not a loose promise.
        if (t.text.trim() && !/\$/.test(t.text)) addPromise({ ...whole, programId: serviceOf(at), kind: "instruction", state: "confirmed", topic: t.kind }, t.text, at.text);
        cover("record", at.lines);
    }
  }

  // ── Devices ──
  const lines = deviceLines(base ? p : { ...p, programs: [] });
  const statedDevices = src.all.some((l) => l.origin === "now" && read(l.text).some((x) => x.kind === "devices" || (x.kind === "coverage" && (x.count || x.of)))) || f.devices.some((d) => src.locate(d.quote));
  const suggested: string[] = [];
  /** Equipment with a price has a count the rep knows. A guess would promise the customer something else. */
  const priced = f.prices.some((x) => x.amount > 0 && (x.kind === "equipment_once" || x.kind === "equipment_each"));
  // "4 fly lights, plus three new ones" may come back as 3 and 1. With words of its own each part stays; if a part
  // has none, the count the rep gave is the one that goes into the job.
  const onJob = (d: FactsT["devices"][number]) => lines.some((l) => l.id === d.id);
  const partsOf = (d: FactsT["devices"][number]) => (onJob(d) ? [] : f.devices.filter((x) => x.quantity > 0 && x.program === d.program && !onJob(x) && tagFor(x) === tagFor(d)));
  const spoken = (d: FactsT["devices"][number]) => numbersIn(src.locate(d.quote)?.text ?? "").includes(d.quantity);
  const devices = f.devices.flatMap((d) => {
    const parts = partsOf(d);
    if (parts.length < 2 || parts.every(spoken)) return [d];
    const total = parts.reduce((n, x) => n + x.quantity, 0);
    if (!sentenceWith(src, "devices", (x) => fits(x.device, tagFor(d)) && x.count === total)) return [d];
    const turn = parts.find((x) => x.perVisit);
    return d === parts[0] ? [{ ...d, quantity: total, status: "not_stated" as const, quote: "", perVisit: turn ? parts.reduce((n, x) => n + (x.perVisit || x.quantity), 0) : 0, perVisitQuote: turn?.perVisitQuote ?? "" }] : [];
  });
  for (const d of devices) {
    const old = lines.find((l) => l.id === d.id);
    const was = shown?.devices.find((o) => o.id === d.id);
    const pr = programOf(d.program) ?? old?.program ?? p.programs[0];
    const tag = old ? deviceTag(old.e) : tagFor(d);
    const name = deviceNoun(tag, d.quantity);
    if (d.quantity <= 0) continue;
    if (was && was.quantity === d.quantity && was.perVisit === d.perVisit && (was.status === d.status || d.status === "not_stated")) continue;

    const at = src.locate(d.quote) ?? sentenceWith(src, "devices", (x) => fits(x.device, tag) && x.count === d.quantity);
    const own = at ? factsOf(readAll(at.lines), "devices").filter((x) => fits(x.device, tag)) : [];
    // "Replace 10 of the 120" needs both numbers at once; the app's own reading settles it below.
    if (own.length > 1 && own.some((x) => x.status === "replacement")) continue;
    // "4 fly lights, 3 new and 1 existing": each part keeps its own number instead of the total.
    const part = partsOf(d).length > 1 && spoken(d);
    const match = own.find((x) => x.count === d.quantity) ?? (own.length === 1 && !part ? own[0] : undefined);
    const inWords = at && (match || numbersIn(at.text).includes(d.quantity));
    const countChanged = !was || was.quantity !== d.quantity;

    if (countChanged || was!.status !== d.status) {
      if (at && !allows(at.origin, !!was)) {
        refused(at.origin, `${d.quantity.toLocaleString()} ${name}`);
        continue;
      }
      if (inWords) {
        const count = match?.count ?? d.quantity;
        const status = match?.status ?? (d.status === "not_stated" ? undefined : (d.status as DeviceStatus));
        const line = old?.e ?? ensureLine(p, pr, tag, d, count, deps.catalog);
        addTerm(p, { kind: "devices", programId: (old?.program ?? pr).id, state: "confirmed", origin: from(at!.origin), source: at!.text, device: tag, count, status, ...(line && !isKnown(tag) ? { refId: line.id } : {}) });
        cover("devices", at!.lines);
      } else if (!was && said.unreadable && !at) {
        const line = ensureLine(p, pr, tag, d, d.quantity, deps.catalog);
        if (line && d.status !== "not_stated") line.status = d.status;
        assumptions.push(`${d.quantity.toLocaleString()} ${name} read from your attachment. Check the count.`);
      } else if (!was && !base && !statedDevices && !priced && !termsOf(p).some((t) => t.kind === "new_equipment" || (t.kind === "interior" && d.location === "interior"))) {
        // A vague request: a labeled suggestion the rep can change with one tap.
        ensureLine(p, pr, tag, d, d.quantity, deps.catalog);
        suggested.push(`${d.quantity.toLocaleString()} ${name}`);
        continue;
      } else {
        if (priced && !was && !d.quote && !statedDevices) note("You gave a price for the equipment but not how many devices it covers, so the proposal names no count. Tell me how many and I’ll add them.");
        else if (d.quote || base) note(was ? `I couldn't find “${d.quantity.toLocaleString()} ${name}” in your message, so the count is still ${was.quantity.toLocaleString()}.` : `${d.quantity.toLocaleString()} ${name}: not in your message, so I left them out.`);
        if (!was) continue;
      }
    }

    // How many at each visit is its own fact with its own words.
    if ((was?.perVisit ?? 0) !== d.perVisit) {
      const per = src.locate(d.perVisitQuote) ?? (d.perVisit ? sentenceWith(src, "coverage", (x) => x.count === d.perVisit || !!x.groups?.includes(d.perVisit)) : null);
      const reading = per ? factsOf(readAll(per.lines), "coverage").find((x) => !x.device || fits(x.device, tag)) : undefined;
      if (per && !allows(per.origin, !!was)) refused(per.origin, d.perVisit ? `${d.perVisit.toLocaleString()} at each visit` : `all ${d.quantity.toLocaleString()} ${name} at every visit`);
      else if (per && (reading || numbersIn(per.text).includes(d.perVisit))) {
        addTerm(p, { kind: "coverage", programId: (old?.program ?? pr).id, state: "confirmed", origin: from(per.origin), source: per.text, device: tag, ...(reading ? coverageOfFact(reading) : d.perVisit >= d.quantity ? { share: 1 } : { count: d.perVisit }) });
        cover("coverage", per.lines);
      } else if (d.perVisit) note(`${d.perVisit.toLocaleString()} at each visit wasn't in your message, so I didn't set a rotation.`);
    }
  }
  if (suggested.length) assumptions.push(`Suggested devices, not stated by you: ${suggested.join(" and ")}. Confirm them after the site walk.`);

  // ── Prices: every amount is tied to the words that carry it ──
  const before = new Set(termsOf(base ?? { terms: [] }).map((t) => `${t.id}|${t.at}`));
  /** This message says the equipment is part of another price. */
  const equipmentInside = () => termsOf(p).some((t) => t.kind === "equipment_fee" && t.state === "included" && !before.has(`${t.id}|${t.at}`));
  const used = new Map<FactOf<"price">, { program: ServiceProgram; phase: string }>();
  const slots = base ? slotsOf(p) : [];
  const onQuote = new Set((base?.programs ?? []).flatMap((z) => z.equipment.map(deviceTag)));
  /** Lines this message has already given an amount, and the labels it used. */
  const taken = new Set<string>();
  const listed: { program: ServiceProgram; phase: string; label: string }[] = [];
  /** Amounts for one piece: the sum is on the quote, not the amount itself. */
  const byPiece = new Set<number>();
  for (const x of f.prices.filter((y): y is PriceFact => !isWork(y))) {
    const cents = Math.round(x.amount * 100);
    const slot = slots.find((s) => s.id === x.id);
    let pr = programOf(x.program) ?? slot?.program;
    if (slot && slot.cents === cents && (slot.kind === x.kind || (slot.piece && x.kind === "equipment_once")) && (!pr || slot.program === pr)) continue;
    if (!slot && shown?.prices.some((o) => o.id === x.id && o.amount === x.amount && o.kind === x.kind)) continue;
    const at = src.locate(x.quote);
    // Work the customer may add or leave has its own list. Nothing about it reaches the scope or a total.
    if (x.kind === "option") {
      const found = src.all.flatMap((l) => (["lookup", "wording", "asked", "evidence"].includes(l.origin) ? [] : factsOf(read(l.text), "price").map((fact) => ({ fact, l })))).filter((c) => c.fact.cents === cents).sort((a, b) => Number(b.l === at?.lines[0]) - Number(a.l === at?.lines[0]))[0];
      const named = at && !["asked", "evidence"].includes(at.origin);
      if (cents && !found) note(`${usd(cents)} for “${clip(x.label)}” was not in your messages, so I didn't use it.`, cents);
      else if (cents || named || slot?.option) {
        if (found) used.set(found.fact, { program: p.programs[0], phase: "charge" });
        const free = !cents && !!at && /\$\s?0\b|\bfree\b|\bno charge\b|\bcomplimentary\b/i.test(at.text);
        addOption(p, { id: slot?.option?.id, name: cleanName(x.label) || slot?.label || "Optional work", cents: cents || free ? cents : slot?.option && !named ? slot.option.priceCents : null, unit: found?.fact.unit });
      }
      continue;
    }
    if (slot?.option) {
      // The customer takes it: now it is part of the deal.
      const yes = at?.origin === "now" ? at : takesOption(slot.option, p.specialtyItems.length, src);
      if (!yes) continue;
      const target = pr ?? p.programs[0];
      const { option } = slot;
      p.specialtyItems = p.specialtyItems.filter((s) => s !== option);
      const basis = /month/.test(option.basis) ? "month" : /visit/.test(option.basis) ? "visit" : "once";
      const work = option.name.replace(/^(?:optional|(?:add )?alternate(?: (?:no\.? ?)?\w)?)\s*:?\s*/i, "").replace(/^./, (c) => c.toUpperCase());
      // Another amount counts only when it stands in this message. "At no charge" takes the price off.
      const fact = src.now.flatMap((l) => factsOf(read(l.text), "price")).find((y) => cents > 0 && y.cents === cents);
      if (fact) used.set(fact, { program: target, phase: "charge" });
      const free = !fact && !cents && /\bfree\b|\bno (?:extra |additional )?(?:cost|charge)\b|\bsame price\b|\bwaiv\w*|\bon (?:us|the house)\b/i.test(yes.text);
      // The work belongs to the scope from now on, whoever writes the text.
      addTerm(p, { kind: "instruction", topic: "option", state: "confirmed", origin: "request", source: yes.text, text: `${work}.`, programId: target.id });
      if (free) continue;
      if (option.priceCents != null || cents) addTerm(p, { kind: "price", state: "confirmed", origin: "request", source: yes.text, cents: fact ? cents : (option.priceCents ?? cents), phase: "charge", unit: isOneTimeJob(p, target) ? "once" : basis, text: work, programId: target.id });
      continue;
    }
    const { phase, unit } = PRICE[x.kind];
    const subject = pr && p.programs.length > 1 ? ` for ${pr.name}` : "";

    if (cents === 0) {
      if (!at || at.origin === "wording") continue;
      const fee = phase === "initial" && x.kind === "first_service" ? "initial" : phase === "equipment" ? "equipment" : phase === "charge" ? "extra" : null;
      if (!allows(at.origin, true) && !(at.origin === "earlier" && !slot)) {
        refused(at.origin, fee === "initial" ? "no initial charge" : fee === "equipment" ? "no equipment charge" : `$0${subject}`);
        continue;
      }
      const reading = fee ? factsOf(readAll(at.lines), "fee").find((y) => y.fee === fee) : undefined;
      const state: TermState = (reading?.state as TermState) ?? (/\bwaiv/i.test(at.text) ? "waived" : /\binclud/i.test(at.text) ? "included" : "zero");
      const say = { origin: from(at.origin), source: at.text, cents: 0 };
      const target = pr ?? p.programs[0];
      // The AI files it under one service. The rep's words decide whether it is only about that one.
      if (fee === "initial") addTerm(p, { ...say, kind: "initial_fee", state, programId: feeFor(p, at.text) });
      else if (fee === "equipment") addTerm(p, { ...say, kind: "equipment_fee", state, programId: target.id });
      else if (fee === "extra") addTerm(p, { ...say, kind: "extra_fees", state: "zero", programId: null });
      else if ((phase === "recurring" || x.kind === "whole_job") && INCLUDED.test(at.text) && pr && p.programs.length > 1) addTerm(p, { ...say, kind: "price", state: "included", phase: isOneTimeJob(p, pr) ? "initial" : "recurring", unit, programId: pr.id });
      else if (x.kind === "per_month" && NEGATIVE.test(at.text)) addTerm(p, { ...say, kind: "monthly_charge", state: "excluded", programId: null });
      else if (/\$\s?0(?:\.00)?\b|\bfree\b|\bno charge\b|\bcomplimentary\b/i.test(at.text)) addTerm(p, { ...say, kind: "price", state: "confirmed", phase, unit, programId: target.id });
      continue;
    }

    // Look in the quoted words first, then anywhere the rep gave the same amount.
    const inLines = (list: Line[]) => list.flatMap((l) => factsOf(read(l.text), "price").map((fact) => ({ fact, line: l }))).filter((c) => c.fact.cents === cents);
    const near = at ? inLines(at.lines) : [];
    const spots = near.length ? near : inLines(src.all.filter((l) => l.origin !== "lookup" && l.origin !== "wording"));
    const rank: Origin[] = ["now", "file", "earlier", "asked", "evidence"];
    const free = spots.filter((c) => {
      const u = used.get(c.fact);
      return !u || (u.program !== pr && u.phase === phase);
    });
    const pick = (free.length ? free : []).filter((c) => !WHY_NOT[c.fact.role]).sort((a, b) => rank.indexOf(a.line.origin) - rank.indexOf(b.line.origin))[0];
    if (!pick) {
      if (spots.length && !free.length) continue; // the same words were already used for another price
      // An hour or a door has its own place, and the price that follows from it is worked out there.
      if (spots.some((c) => c.fact.role === "door" || (c.fact.role === "labor" && factsOf(read(c.line.text), "rate").length))) continue;
      const why = spots[0] && WHY_NOT[spots[0].fact.role];
      if (why) note(`${usd(cents)} ${why}, so it isn't on the quote.`, cents);
      else if (said.unreadable && !spots.length && pr) {
        const target = phase === "initial" ? "initialOverride" : phase === "recurring" ? "recurringOverride" : null;
        if (target && !pr.pricing[target]) pr.pricing[target] = { cents, locked: false, lockedAt: null, note: "Read from your attachment. Confirm it.", assumed: true, ...(unit === "month" ? { basis: "month" as const } : {}) };
        assumptions.push(`${usd(cents)}${subject} was read from your attachment. Confirm it before the proposal goes out.`);
      } else note(`${usd(cents)}${subject} was not in your messages, so I didn't use it.`, cents);
      continue;
    }
    const { fact, line } = pick;
    if (!allows(line.origin, !!slot || (phase === "recurring" && !!pr?.pricing.recurringOverride && !pr.pricing.recurringOverride.assumed))) {
      if (line.origin === "asked" || line.origin === "evidence") refused(line.origin, `${usd(cents)}${subject}`);
      continue;
    }
    used.set(fact, { program: pr ?? p.programs[0], phase });
    const say = { origin: from(line.origin), source: line.text, cents };
    // One equipment fee for several services: it is billed once for the whole proposal.
    if (!pr && (phase === "equipment" || fact.role === "equipment")) pr = p.programs.find((z) => z.equipment.length) ?? p.programs[0];
    if (!pr) {
      addTerm(p, { ...say, kind: "price", state: "unknown", phase: "charge", text: x.label || fact.subject || "Price", programId: null });
      questions.push(`Which service is ${usd(cents)} for?`);
      continue;
    }
    const once = isOneTimeJob(p, pr);
    const unsure = (question: string, u: BillUnit) => {
      addTerm(p, { ...say, kind: "price", state: "unknown", phase: "recurring", unit: u, programId: pr.id });
      questions.push(question);
    };
    // "$12,000 including equipment": the included item is not a second price, also when its cost was mentioned.
    if ((phase === "equipment" || fact.role === "equipment") && !SEPARATELY.test(line.text) && !fact.adds && (fact.role === "equipment" ? equipmentInside() : fact.includes || termsOf(p).some((t) => t.kind === "equipment_fee" && t.state === "included"))) continue;
    if (fact.role === "initial" && phase === "recurring") addTerm(p, { ...say, kind: "price", state: "confirmed", phase: once ? "charge" : "initial", unit: "once", text: once ? "Initial service" : undefined, programId: pr.id });
    else if (phase === "recurring" || x.kind === "whole_job") {
      // The unit in the rep's sentence beats the one Claude chose.
      const said = fact.unit === "visit" || fact.unit === "month" ? fact.unit : null;
      if (once) {
        if (said === "month" || (x.kind === "per_month" && !fact.unit)) unsure(`This is a one-time job, but ${usd(cents)} was given per month. Is it the total for the job?`, "month");
        else addTerm(p, { ...say, kind: "price", state: "confirmed", phase: "initial", unit: "project", programId: pr.id });
      } else if (!said && phase === "recurring" && (fact.either || (!fact.unit && !pr.pricing.recurringOverride && !termsOf(p).some((t) => t.kind === "price" && t.phase === "recurring" && t.programId === pr!.id) && (visitsPerCalendarMonth(pr.frequency) ?? 1) > 1))) {
        // Two visits a month and one amount: half or double the price, depending on what was meant.
        addTerm(p, { ...say, kind: "price", state: "unknown", phase: "recurring", programId: pr.id });
        questions.push(`Is ${usd(cents)}${subject} ${perService()}, or for the full month?`);
      } else if (said || (phase === "recurring" && fact.unit !== "term" && fact.unit !== "project")) addTerm(p, { ...say, kind: "price", state: "confirmed", phase: "recurring", unit: said ?? unit, programId: pr.id });
      else unsure(`Is ${usd(cents)} the total for the whole agreement? This is a recurring service, so it needs a price ${perService()} or per month.`, "project");
    } else if (x.kind === "first_service") addTerm(p, { ...say, kind: "price", state: "confirmed", phase: once ? (termsOf(p).some((t) => t.kind === "price" && t.phase === "initial" && t.programId === pr.id) ? "charge" : "initial") : "initial", unit: once ? "project" : "once", text: once ? "Initial service" : undefined, programId: pr.id });
    else {
      const equipment = phase === "equipment" || fact.role === "equipment";
      if (equipment && (fact.unit === "each" || (x.kind === "equipment_each" && fact.pieces?.count !== 1 && fact.pieces?.link !== "for" && !slot?.line))) {
        byPiece.add(cents);
        priceEach(p, pr, { say, label: cleanName(x.label), fact, piece: slot?.piece, line: slot?.line }, questions);
        continue;
      }
      const words = fact.subject ? fact.subject.replace(/^./, (c) => c.toUpperCase()) : "";
      let label = cleanName(x.label) || (equipment ? (words && !isGeneralEquipment(words) ? words : slot?.label || "Equipment") : slot?.label || words || "Additional work");
      // "add one fly light for $290" is a second item, even when the first one was named as its place.
      const second = !!slot?.line && equipment && !!fact.adds && !sameItem(slot.line.label, label);
      const own = slot?.line && !second && !taken.has(slot.line.id) ? slot.line : equipment ? equipmentLineFor(pr, label, !!fact.adds, onQuote, taken) : undefined;
      if (own) {
        taken.add(own.id);
        if (isGeneralEquipment(label) && !isGeneralEquipment(own.label)) label = own.label;
        else if (own.label !== label && cleanName(x.label)) own.label = label;
      } else if (listed.some((l) => l.program === pr && l.phase === phase && itemKey(l.label) === itemKey(label))) label = words && itemKey(words) !== itemKey(label) ? words : `Additional ${label.replace(/^./, (c) => c.toLowerCase())}`;
      else if (equipment && isGeneralEquipment(label) && fact.adds && pr.pricing.additionalInitial.some((l) => l.kind === "equipment")) label = "Additional equipment";
      listed.push({ program: pr, phase, label });
      const each = equipment ? "once" : fact.unit === "visit" || fact.unit === "month" ? fact.unit : unit;
      addTerm(p, { ...say, kind: "price", state: "confirmed", phase: equipment ? "equipment" : "charge", unit: once ? "once" : each, text: label, refId: own?.id, programId: pr.id });
    }
  }

  // ── Taken out ──
  for (const r of f.removed) {
    const at = src.locate(r.quote);
    if (!base || !((at && at.origin === "now") || (!at && src.now.some((l) => /\b(?:remove|drop|delete|take (?:out|off)|cancel|cut|no|without|skip|only)\b/i.test(l.text))))) continue;
    const quote = at?.text ?? src.now.find((l) => NEGATIVE.test(l.text))!.text;
    const device = lines.find((l) => l.id === r.id);
    const price = slots.find((s) => s.id === r.id);
    const program = /^p\d+$/.test(r.id) ? programs.get(r.id) : undefined;
    if (device) {
      device.program.equipment = device.program.equipment.filter((e) => e !== device.e);
      dropTerms(p, (t) => (t.kind === "devices" || t.kind === "coverage" || (t.kind === "price" && t.text === "each")) && t.programId === device.program.id && t.device === deviceTag(device.e));
    } else if (program) {
      if (p.programs.length < 2) questions.push(`${program.name} is the only service on this proposal. What should replace it?`);
      else {
        removeProgram(p, program.id, { origin: "request", source: quote });
      }
    } else if (price?.line) {
      const { pricing } = price.program;
      pricing.additionalInitial = pricing.additionalInitial.filter((l) => l !== price.line);
      pricing.additionalRecurring = pricing.additionalRecurring.filter((l) => l !== price.line);
      dropTerms(p, (t) => t.refId === price.line!.id || workOf(price.line!.label)(t));
    } else if (price?.option) p.specialtyItems = p.specialtyItems.filter((s) => s !== price.option);
    else if (price?.piece) {
      const { piece, program: owner } = price;
      dropTerms(p, (t) => t.kind === "price" && t.text === "each" && t.programId === owner.id && t.device === deviceTag(piece));
      Object.assign(piece, { billable: false, unitPriceCents: null, priceSource: "not_set" });
    } else if (price?.kind === "first_service") addTerm(p, { kind: "initial_fee", programId: price.program.id, state: "zero", origin: "request", source: quote, cents: 0 });
  }

  // ── What Claude left out, from the app's own reading ──
  const has = (kind: QuoteTerm["kind"], pr: ServiceProgram | null, test: (t: QuoteTerm) => boolean = () => true) => termsOf(p).some((t) => t.kind === kind && (t.programId == null || !pr || t.programId === pr.id) && test(t));
  const fresh = (kind: QuoteTerm["kind"], pr: ServiceProgram | null, test: (t: QuoteTerm) => boolean = () => true) => has(kind, pr, (t) => !before.has(`${t.id}|${t.at}`) && test(t));
  const byText = new Map(src.all.map((l) => [l.text, l.origin]));
  const filled = applyDirections(p, said.request, deps.catalog, {
    accept: (x, pr) => {
      if (byText.get(x.quote) !== "now" || covered.has(`${x.kind}|${x.quote}`)) return false;
      const change = !base || EDIT.test(x.quote);
      switch (x.kind) {
        case "cadence":
          return change && !fresh("cadence", pr) && (!base || (!!pr && !x.implied));
        case "devices":
          return change && !fresh("devices", null, (t) => t.device === x.device);
        case "coverage":
          return change && !fresh("coverage", null, (t) => !t.device || !x.device || t.device === x.device);
        case "cover_all":
          return change && !has("cover_all", null);
        case "price": {
          // A clearly billed amount fills a price Claude missed. Anything less clear becomes a question below.
          if (chargesOf(p).some((c) => c.cents === x.cents) || termsOf(p).some((t) => t.kind === "price" && t.cents === x.cents) || used.has(x) || byPiece.has(x.cents)) return false;
          if (x.role === "option") return change && !p.specialtyItems.some((s) => s.priceCents === x.cents);
          if (x.unit === "each") return x.role === "equipment" && !!deviceIn(x.pieces?.what ?? x.label);
          if (x.role === "initial") return !fresh("price", pr, (t) => t.phase === "initial");
          if (x.role === "equipment") return !fresh("price", pr, (t) => t.phase === "equipment") && (SEPARATELY.test(x.quote) || !equipmentInside());
          return change && !!x.unit && x.unit !== "hour" && x.unit !== "term" && (x.role === "recurring" || x.role === "project") && !!(pr ?? only) && !fresh("price", pr ?? only);
        }
        case "fee":
          return !fresh(x.fee === "initial" ? "initial_fee" : x.fee === "equipment" ? "equipment_fee" : "extra_fees", null, (t) => t.source === x.quote);
        case "exclude":
        case "installation":
        case "term":
        case "record":
        case "concern":
        case "adjust":
          return true;
        // The time, the doors and the multiple are taken over below, together with what Claude listed.
        default:
          return false;
      }
    },
  });
  questions.push(...filled.questions);

  // ── The work itself: time, doors, common areas, the multiple for the initial service ──
  applyWorkFacts(p, f, shown, { src, allows, refused, note, programOf, usual: deps.version.assumptions.laborRateCentsPerHour });
  applyChoice(p, said.request);

  // ── What was reported or found ──
  addFindings(p, f.findings, base, src);
  addWork(p, src);

  // ── Amounts the rep gave that ended up nowhere ──
  const placed = () => new Set([...chargesOf(p).map((c) => c.cents), ...termsOf(p).filter((t) => t.kind === "price").map((t) => t.cents ?? 0), ...p.programs.flatMap((pr) => [...pr.pricing.additionalInitial, ...pr.pricing.additionalRecurring].map((l) => l.amountCents))]);
  for (const l of src.now)
    for (const x of factsOf(read(l.text), "price")) {
      if (!x.cents || WHY_NOT[x.role] || x.unit === "hour" || byPiece.has(x.cents) || placed().has(x.cents)) continue;
      if (factsOf(read(l.text), "adjust").some((a) => a.cents === x.cents)) continue;
      if (x.role === "equipment" && !SEPARATELY.test(l.text) && equipmentInside()) {
        assumptions.push(`The ${usd(x.cents)} equipment cost is part of the price that includes equipment, as you said, so it is not billed separately.`);
        continue;
      }
      addTerm(p, { kind: "price", state: "unknown", origin: "request", source: l.text, cents: x.cents, unit: x.unit === "visit" || x.unit === "month" || x.unit === "project" || x.unit === "once" ? x.unit : undefined, phase: x.role === "recurring" || x.role === "open" || x.role === "project" ? "recurring" : "charge", text: x.subject || undefined, programId: only?.id ?? null });
      questions.push(only ? `What is ${usd(x.cents)} for? I found it in “${clip(l.text)}”.` : `Which service is ${usd(x.cents)} for?`);
    }
  if (base && onDesktop()) confirmSchedules(p, src);
  writeTerms(p, deps.catalog);
  // A line about the work that this change made untrue goes, and the reply says so.
  if (base) for (const text of dropOutdated(dealNow(base), p)) dropped.push({ text: `Left out “${text}” It no longer matches the quote.` });

  // ── Charges nobody mentioned stay out of the document until someone confirms them ──
  assumeNoSetup(p, base);
  p.programs.forEach((pr) => {
    if (!base || !base.programs.some((x) => x.id === pr.id)) pr.zones = termsOf(p).some((t) => t.kind === "interior") ? pr.zones : pr.zones.length ? pr.zones : suggestZones(p.property, pr.services);
  });
  if (!base) for (const pr of p.programs) if (!termsOf(p).some((t) => t.programId === pr.id && (t.kind === "cadence" || t.kind === "recurring_service"))) assumptions.push(`No schedule was given${p.programs.length > 1 ? ` for ${pr.name}` : ""}. I used ${frequencyLabel(pr.frequency).toLowerCase()} service.`);

  // ── Document choices ──
  const title = givenName(p, f.title, said);
  if (title && (!base || named || src.now.some((l) => /\b(?:title|name|call|re-?name)\b/i.test(l.text)))) p.title = title;
  else if (!base) p.title = p.programs.length === 1 && p.programs[0].name !== autoProgramName(p, p.programs[0]) ? p.programs[0].name : autoTitle(p);
  // The app's own reading of the length wins (see the turn). Claude's counts only when the rep spoke of it.
  if (f.length !== "keep" && /\bpages?\b|\bpager\b|\bsheets?\b|\bsides?\b|\bshort\w*\b|\blong\w*\b|\bbrief\b|\bdetailed\b|\bfull\b|\bcomprehensive\b|\bcondense\w*\b|\blength\b/i.test(said.request)) setLength(p, { length: f.length });

  const approved = placed();
  const money = (t: string) => [...t.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)].every((m) => approved.has(Math.round(Number(m[1].replace(/,/g, "")) * 100)));
  p.updatedAt = nowISO();
  return {
    proposal: p,
    marks,
    dropped: [...new Set(dropped.filter((d) => d.cents == null || !approved.has(d.cents)).map((d) => d.text))],
    assumptions: distinctText([...assumptions, ...f.assumptions.filter(money)]).slice(0, 8),
    questions: distinctText([...questions, ...f.questions]).slice(0, 3),
  };
}

const MONEY_IN = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\b/g;
/** What Claude listed, once the rep's own words were found and read. Null = the words don't say it. */
function workBody(x: WorkFact, text: string, own: Fact[], areas: string[]): WorkBody | null {
  const t = normalizeNumberWords(text).toLowerCase();
  const mine = <K extends WorkBody["kind"]>(kind: K, test: (f: Extract<WorkBody, { kind: K }>) => boolean = () => true) => (factsOf(own, kind) as unknown as Extract<WorkBody, { kind: K }>[]).filter(test);
  const amount = () => [...t.matchAll(MONEY_IN)].some((m) => Math.round(Number((m[1] ?? m[2]).replace(/,/g, "")) * 100) === Math.round(x.amount * 100));
  const time = (of: "service" | "first" | "areas"): WorkBody | null => {
    // The app reads the time in the words itself. Claude only says what it is for.
    const said = mine("time", (f) => f.of === of);
    if (said.length === 1) return said[0];
    return durationsIn(t).some((d) => d.minutes === x.amount && !d.range) ? { kind: "time", minutes: x.amount, of } : null;
  };
  switch (x.kind) {
    case "minutes_per_service":
      return time("service");
    case "minutes_first_service":
      return time("first");
    case "common_area_minutes":
      return time("areas");
    case "hourly_rate":
      return mine("rate").length === 1 ? mine("rate")[0] : amount() && !/\b(?:costs?|pays?|wages?|loaded|burden)\b/.test(t) ? { kind: "rate", cents: Math.round(x.amount * 100) } : null;
    case "price_per_door":
      return mine("door").length === 1 ? mine("door")[0] : amount() ? { kind: "door", cents: Math.round(x.amount * 100) } : null;
    case "apartments_by_turn": {
      const list = (x.label.match(/\d+/g) ?? []).map(Number);
      const said = mine("doors", (f) => f.groups.length > 1);
      return said.length === 1 ? said[0] : list.length > 1 && list.every((n) => numbersIn(t).includes(n)) ? { kind: "doors", groups: list } : null;
    }
    case "common_areas": {
      // Words that take an area out or start over are read here. The list Claude gives says what is in now.
      const mineAreas = mine("areas", (f) => f.state === "selected");
      if (mineAreas.length === 1 && (mineAreas[0].how === "drop" || mineAreas[0].how === "only")) return mineAreas[0];
      const words = x.label.split(/,|\band\b/).map((w) => w.trim()).filter(Boolean);
      // The names people use have one spelling here. Anything else keeps the rep's own word.
      const list = words.flatMap((w) => (areasIn(w).length ? areasIn(w) : flat(t).includes(flat(w).trimEnd()) && !/^(?:the )?common areas?$/i.test(w) ? [w.replace(/^the\s+/i, "").replace(/^./, (c) => c.toUpperCase())] : []));
      const known = [...new Set(list)].filter((a) => areas.includes(a) || areasIn(t).includes(a) || flat(t).includes(flat(a).trimEnd()));
      return known.length ? { kind: "areas", list: known, state: "selected", how: "add" } : /\bcommon\b|\bshared\b/.test(t) ? { kind: "areas", list: ["Common areas"], state: "selected" } : null;
    }
    case "common_areas_in_price":
    case "common_areas_free":
    case "no_common_areas":
      return /\bcommon\b|\bshared\b|\bareas?\b/.test(t) || areasIn(t).length ? { kind: "areas", list: areasIn(t).length ? areasIn(t) : ["Common areas"], state: x.kind === "no_common_areas" ? "excluded" : x.kind === "common_areas_free" ? "no_charge" : "included" } : null;
    case "initial_multiple":
      return mine("times").length === 1 ? mine("times")[0] : numbersIn(t).includes(x.amount) || (x.amount === 2 && /\b(?:double|twice)\b/.test(t)) || (x.amount === 3 && /\btriple\b/.test(t)) || (x.amount === 4 && /\bquadruple\b/.test(t)) ? { kind: "times", times: x.amount } : null;
  }
}
const WORK_NAME: Record<WorkBody["kind"], string> = { time: "a time per service", rate: "an hourly rate", door: "a price per door", doors: "the apartments at each service", areas: "the common areas", times: "the multiple for the initial service" };
/** Two facts that settle the same thing. */
const sameWork = (a: WorkBody, b: WorkBody) => a.kind === b.kind && (a.kind !== "time" || a.of === (b as Extract<WorkBody, { kind: "time" }>).of);
const WORK_ORDER: WorkBody["kind"][] = ["door", "doors", "areas", "time", "rate", "times"];

function applyWorkFacts(p: Proposal, f: FactsT, shown: CurrentFacts | null, by: { src: Sources; allows: (o: Origin, known: boolean) => boolean; refused: (o: Origin, what: string) => void; note: (text: string) => void; programOf: (id: string) => ServiceProgram | null; usual: number }) {
  const { src } = by;
  const found: { pr: ServiceProgram; body: WorkBody; source: string }[] = [];
  const put = (pr: ServiceProgram | null | undefined, body: WorkBody, source: string) => {
    // One rate for the whole proposal needs no service to be named with it.
    const target = pr ?? (body.kind === "rate" ? p.programs[0] : null);
    if (target && !found.some((x) => x.pr === target && sameWork(x.body, body))) found.push({ pr: target, body, source });
  };
  for (const x of f.prices.filter(isWork)) {
    if (shown?.prices.some((o) => o.program === x.program && o.kind === x.kind && o.amount === x.amount && o.label === x.label)) continue;
    const at = src.locate(x.quote);
    if (!at || at.origin === "wording") continue;
    const pr = by.programOf(x.program);
    const body = workBody(x, at.text, readAll(at.lines), planOf(pr ?? p.programs[0])?.areas.list ?? []);
    if (!body) by.note(`I couldn't find ${WORK_NAME[x.kind === "hourly_rate" ? "rate" : x.kind === "price_per_door" ? "door" : x.kind === "initial_multiple" ? "times" : x.kind === "apartments_by_turn" ? "doors" : /minutes/.test(x.kind) ? "time" : "areas"]} in “${clip(at.text)}”, so nothing was changed for it.`);
    else if (by.allows(at.origin, !!planOf(pr ?? p.programs[0])?.said?.[body.kind === "times" ? "time" : body.kind])) put(pr, body, at.text);
    else by.refused(at.origin, body.kind === "times" ? `an initial service at ${body.times}×` : WORK_NAME[body.kind]);
  }
  // What Claude left out, from the app's own reading of this message.
  for (const l of src.now)
    for (const x of read(l.text)) {
      if (!(WORK_ORDER as string[]).includes(x.kind)) continue;
      const { quote: _q, index: _i, ...body } = x as Fact & WorkBody;
      void _q;
      void _i;
      const named = p.programs.filter((pr) => detectServices(l.text).some((s) => pr.services.includes(s)));
      const pr = p.programs.length === 1 ? p.programs[0] : named.length === 1 ? named[0] : null;
      // The apartments Claude read out of the message are the ones that count.
      if (x.kind === "doors" && f.programs.some((y) => y.apartmentsPerVisit > 0 && (by.programOf(y.id) ?? p.programs[0]) === (pr ?? p.programs[0]) && pr?.apartmentsPerVisit === y.apartmentsPerVisit)) continue;
      put(pr, body as WorkBody, l.text);
    }
  // Two numbers for one building: apartments at each service belong to the program that has them.
  const before = new Map(p.programs.map((pr) => [pr, pr.labor ? entered(p, pr).cents : null]));
  for (const x of found.sort((a, b) => WORK_ORDER.indexOf(a.body.kind) - WORK_ORDER.indexOf(b.body.kind))) {
    if ((x.body.kind === "doors" || x.body.kind === "areas") && !hasUnits(p, x.pr)) continue;
    const wrong = applyWork(p, x.pr, x.body, x.source, by.usual);
    if (wrong) by.note(wrong);
  }
  // A price given together with the time is the rep's decision. The two are only compared when one of them changes later.
  for (const pr of p.programs) {
    const own = ownPrice(pr);
    const now = pr.labor ? entered(p, pr).cents : null;
    if (own && now != null && now !== before.get(pr) && src.now.some((l) => factsOf(read(l.text), "price").some((x) => x.cents === own.cents))) pr.labor!.kept = now;
  }
}

/**
 * "Service is once a month" after the app had assumed just that. Nothing changes, so the AI may not even
 * mention it, but from here on the schedule is given and no guess any more.
 */
function confirmSchedules(p: Proposal, src: Sources) {
  for (const pr of p.programs) {
    if (termsOf(p).some((t) => t.programId === pr.id && (t.kind === "cadence" || t.kind === "recurring_service") && t.state !== "excluded")) continue;
    const line = src.now.find((l) => (p.programs.length === 1 || detectServices(l.text).some((s) => pr.services.includes(s))) && factsOf(read(l.text), "cadence").some((c) => !c.implied && sameSchedule(c.frequency, pr.frequency)));
    if (line) addTerm(p, { kind: "cadence", programId: pr.id, state: "confirmed", origin: from(line.origin), source: line.text, frequency: { ...pr.frequency } });
  }
}

// ───────────────────────── Pieces ─────────────────────────

const clip = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** A name Claude suggests, unless it claims a branded program or a standard nobody mentioned. */
const givenName = (p: Proposal, s: string, said: Said): string => {
  const name = cleanName(s);
  return unaskedName(name, { brands: brandsAllowed(p), own: ownNames(p), asked: [said.request, ...said.earlier, ...said.files.map((x) => x.text)].join("\n") }) ? "" : name;
};
const cleanName = (s: string) => withoutPrice(s.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ")).replace(/[.;:,\s]+$/, "").trim().slice(0, 90);

const distinctSchedules = (list: FactOf<"cadence">[]) => list.map((x) => x.frequency).filter((x, i, all) => all.findIndex((y) => sameSchedule(x, y)) === i);

const sentenceWith = <K extends Fact["kind"]>(src: Sources, kind: K, test: (x: FactOf<K>) => boolean): Found | null => {
  const l = src.all.find((x) => x.origin === "now" && factsOf(read(x.text), kind).some(test));
  return l ? { origin: l.origin, lines: [l], text: l.text } : null;
};

/** Claude's sentence when it stays with the rep's words; otherwise the rep's own. */
function promise(text: string, source: string, src: Sources): string {
  const t = text.trim().replace(/\s+/g, " ");
  // An amount in the same sentence belongs to the price list, which prints it once.
  const own = factsOf(read(source), "record")[0]?.text ?? source.replace(AMOUNT, "").replace(/\s+([,.;])/g, "$1").trim();
  const plain = /\$/.test(own) ? "" : own;
  if (!t) return plain;
  // "One of the four monthly visits" may use a number from any sentence, but no new one.
  const extra = numbersIn(t).filter((n) => n !== 1 && !numbersIn(source).includes(n) && !src.hasNumber(n));
  if (extra.length || /\b(?:24[- ]hour|same[- ]day|within \d+|immediately|guarantee\w*)\b/i.test(t)) return plain;
  return /[.!]$/.test(t) ? t : `${t}.`;
}

const TAKES = /\b(?:add|includ\w*|put|takes?|taking|accept\w*|approv\w*|go(?:ing)? (?:ahead )?with|wants?|yes|sold|order\w*|part of the (?:job|deal|work))\b/i;
const UNDECIDED = /\b(?:know|ask\w*|wonder\w*|maybe|think\w*|consider\w*|later|decid\w*|not (?:yet|now|sure))\b|\?/i;
/** A customer who wants it cheaper or for free is negotiating. The rep may give it away. */
const HAGGLES = /\bfree\b|\bno (?:extra |additional )?(?:cost|charge)\b|\bsame price\b|\bthrow\w* in\b|\binstead\b|\bcheaper\b|\bless\b|\bdiscount\b/i;
/** The words that take an option into the job. Claude may quote the older message its price came from. */
function takesOption(o: SpecialtyItem, options: number, src: Sources): { text: string } | null {
  const w = content(o.name).filter((x) => !/^(?:option|alternat|servic|add)/.test(x));
  const named = (l: Line) => w.length > 0 && content(l.text).filter((x) => w.includes(x)).length >= Math.min(2, w.length);
  const said = src.direct.filter((l) => l.origin !== "wording" && TAKES.test(l.text) && !UNDECIDED.test(l.text) && (l.origin === "now" || !HAGGLES.test(l.text)));
  const line = said.find(named) ?? said.find((l) => l.origin === "now" && (/\b(?:both|all|options|alternates|add-ons)\b/i.test(l.text) || (options === 1 && /\b(?:it|that|this|option|alternate|add-on)\b/i.test(l.text)) || (src.direct.some(named) && /\b(?:it|that|this)\b/i.test(l.text))));
  return line ? { text: line.text } : null;
}

/** "at $260 per visit", in a sentence that also promises something. */
const AMOUNT = /,?\s*(?:(?:at|for|is|costs?)\s+)?\$\s?\d[\d,.]*(?:\s*(?:per|an?|each|every|\/)\s*(?:visit|month|service|one))?/gi;

/** What to call a device that Claude lists. The rep's own word decides, then the name Claude gave it. */
function tagFor(d: FactsT["devices"][number]): string {
  const kind = d.kind !== "other" && !(d.kind === "exterior_bait_station" && d.location === "interior") ? TAG_OF[d.kind]! : null;
  const said = factsOf(readFacts(d.quote), "devices").filter((x) => x.count === d.quantity);
  const word = said.length === 1 ? said[0].device : said.find((x) => x.device === kind)?.device;
  if (word && !(kind && word !== kind && !fits(word, kind) && kind !== "insect_monitor")) return word;
  if (kind && kind !== "insect_monitor") return kind;
  return deviceKeyOf({ catalogItemId: null, name: d.name, location: d.location }) ?? kind ?? plainName(d.name);
}

function ensureLine(p: Proposal, pr: ServiceProgram, tag: string, d: FactsT["devices"][number], count: number, catalog: EquipmentItem[]): EquipmentAllocation | null {
  const have = pr.equipment.find((e) => deviceTag(e) === tag);
  if (have) return have;
  const lower = d.name.toLowerCase();
  const item = isKnown(tag) ? undefined : catalog.find((c) => lower && (lower.includes(c.name.toLowerCase().split(" (")[0]) || c.name.toLowerCase().includes(lower)));
  const line: EquipmentAllocation = deviceLine(tag, count, catalog) ?? {
    ...(item ? allocationFromCatalog(item, count) : { id: uid("eqa"), category: "Other", quantity: count, reserveQuantity: 0, serviceMinutesEach: 1, serviceTimeSource: "estimate", installMinutesEach: 2, installTimeSource: "estimate", servicedFraction: 1, billable: false, unitPriceCents: null, priceSource: "not_set" }),
    catalogItemId: null,
    name: d.name || "Device",
    location: d.location,
  };
  if (line.unitPriceCents == null) line.billable = false;
  setCoverage(line, null);
  pr.equipment.push(line);
  void p;
  return line;
}

const STOP = new Set("the and for with that this from were was are has have been near reported found activity some there their which into over about".split(" "));
const content = (s: string) => [...new Set(flat(s).trim().split(" ").filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(?:ing|ed|es|s)$/, "")))];

/**
 * "Move the issue to Bay 2": Claude returns the finding that is already on the quote, with the word or
 * number the rep just gave. It takes the place of the old one.
 */
function correctedFinding(text: string, terms: QuoteTerm[], list: string[], src: Sources): { t: QuoteTerm; line: Line } | undefined {
  const words = (s: string) => flat(normalizeNumberWords(s)).trim().split(" ").filter((w) => w && !STOP.has(w));
  const told = src.direct.filter((l) => l.origin !== "asked");
  const w = content(text);
  return terms
    .filter((t) => t.text && !list.includes(t.text))
    .map((t) => {
      const was = words(t.text!);
      const fresh = words(text).filter((x) => !was.includes(x));
      const line = told.find((l) => fresh.some((x) => words(l.text).includes(x)));
      const known = told.flatMap((l) => words(l.text.replace(/\b(?:first|second|third|fourth|fifth|sixth)\b/gi, (x) => `${x} ${["first", "second", "third", "fourth", "fifth", "sixth"].indexOf(x.toLowerCase()) + 1}`)));
      const shared = content(t.text!).filter((x) => w.includes(x)).length;
      const fits = !!line && fresh.every((x) => known.includes(x) || !/\d/.test(x)) && fresh.filter((x) => !known.includes(x)).length <= 1 && shared >= 0.5 * Math.min(w.length, content(t.text!).length) && shared > 0;
      return { t, line: line!, shared, fits };
    })
    .filter((x) => x.fits)
    .sort((a, b) => b.shared - a.shared)[0];
}

const VERBS = "seal|close|screen|caulk|patch|plug|block|cover|install|fit|replace|repair|clean|clear|treat|spray|fog|flush|inspect|remove|dust|foam|steam|heat|power[- ]?wash";
/** "Seal six gaps along the north wall": the work of a job, with its count and its place. */
const WORK = new RegExp(String.raw`\b((?:${VERBS})\w*(?: (?:up|off|out))?\s+(?:(?:the|all|about|approximately)\s+)*(?:\d[\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+[a-z][^,.;:$()]*?)(?=\s*(?:$|[,.;:()$]|\b(?:where|because|since|after|when|while|so|for|at) |\band (?:then )?(?:${VERBS})))`, "i");
/** A job without devices says how much is done only in words. The scope repeats that count, whoever writes the text. */
function addWork(p: Proposal, src: Sources) {
  for (const pr of p.programs) {
    if (!isOneTimeJob(p, pr) || pr.equipment.some((e) => e.quantity > 0)) continue;
    for (const l of src.now) {
      const plain = l.text.match(WORK)?.[1];
      const n = plain ? numbersIn(plain) : [];
      if (!plain || !n.length || termsOf(p).some((t) => (t.kind === "instruction" || t.kind === "record") && n.every((x) => numbersIn(t.text ?? "").includes(x)))) continue;
      addTerm(p, { kind: "instruction", topic: "work", state: "confirmed", origin: "request", source: l.text, text: `${plain.trim().replace(/^./, (c) => c.toUpperCase())}.`, programId: p.programs.length > 1 ? pr.id : null });
      break;
    }
  }
}

function addFindings(p: Proposal, findings: string[], base: Proposal | null, src: Sources) {
  const old = base ? findingsOf(base) : [];
  const taken = () => termsOf(p).filter((t) => t.kind === "concern");
  for (const raw of findings) {
    const text = raw.trim().replace(/\s+/g, " ");
    if (!text || old.includes(text)) continue;
    const was = base ? correctedFinding(text, taken(), findings, src) : undefined;
    if (was) {
      const { t: term, line } = was;
      const seen = /\b(?:found|observed|inspection)\b/i.test(text) && term.basis !== "observed";
      const moves = placesMoved(term.text!, text);
      const now = seen ? withPlaces(term.text!, moves) : /[.!]$/.test(text) ? text : `${text}.`;
      const moved = [...(term.moved ?? []).map((m) => ({ ...m, to: moves.find((x) => x.from === m.to)?.to ?? m.to })), ...moves].filter((m) => !names(now, m.from));
      Object.assign(term, { text: now, source: line.text, origin: from(line.origin), at: nowISO(), ...(moved.length ? { moved } : {}) });
      continue;
    }
    // The sentence it came from: the one that shares most of its words.
    const w = content(text);
    const best = src.all
      .filter((l) => l.origin !== "lookup" && l.origin !== "wording" && !(base && l.origin === "earlier"))
      .map((l) => ({ l, n: content(l.text).filter((x) => w.includes(x)).length }))
      .sort((a, b) => b.n - a.n)[0];
    if (!best || best.n < Math.min(2, w.length) || best.n / Math.max(1, w.length) < 0.4) continue;
    const reading = factsOf(read(best.l.text), "concern")[0];
    // "I saw daylight under the door" names no pest, so only the rep's own words tell who saw it.
    const observed = reading ? reading.basis === "observed" : onDesktop() && wasSeen({ source: best.l.text });
    const says = /\b(?:found|observed|inspection)\b/i.test(text);
    const extra = numbersIn(text).some((n) => !numbersIn(best.l.text).includes(n));
    // Reported stays reported: Claude's sentence is used only when it agrees with who saw it.
    const own = reading ? (says && !observed) || extra : says && !/\b(?:i|we)\b.*\b(?:found|saw|observed|noted)\b/i.test(best.l.text);
    const wording = own ? (reading?.text ?? `${best.l.text.replace(/[.;!]*$/, "")}.`) : /[.!]$/.test(text) ? text : `${text}.`;
    const same = taken().filter((t) => t.source === best.l.text);
    if (same.length) {
      const first = same.find((t) => !t.text || t.text === reading?.text);
      if (first) first.text = wording;
      // One sentence can hold two findings: a mouse was seen, and there are six gaps.
      if (first || same.some((t) => t.text === wording || content(t.text!).filter((x) => w.includes(x)).length > w.length * 0.6)) continue;
    }
    addTerm(p, { kind: "concern", programId: null, state: "confirmed", origin: from(best.l.origin), source: best.l.text, text: wording, basis: observed ? "observed" : "reported" });
  }
  // A finding is taken off only when the rep says so.
  if (base && findings.length && src.now.some((l) => /\b(?:remove|delete|drop|take out|no longer|not true|wrong|correction)\b/i.test(l.text))) dropTerms(p, (t) => t.kind === "concern" && !!t.text && old.includes(t.text) && !findings.includes(t.text));
}

function distinctText(list: string[]): string[] {
  const out: { t: string; w: string[] }[] = [];
  for (const t of list.map((x) => x.trim()).filter(Boolean)) {
    const w = content(t);
    if (out.some((o) => o.w.filter((x) => w.includes(x)).length / Math.max(1, Math.min(o.w.length, w.length)) >= 0.75)) continue;
    out.push({ t, w });
  }
  return out.map((o) => o.t);
}
