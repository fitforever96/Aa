import { formatMinutes, formatMoney } from "../engine/money";
import { areaMinutes, areasText, coverDoors, doorFault, doorsOf, hasUnits, hourly, modeOf, newPlan, planOf, planPrice, setDoors, timesFault, timesText, unitBased, STARTING_RATE, type PlanPrice } from "../engine/labor";
import { priceProgram, resolveRate, type ProgramPricingResult } from "../engine/pricing";
import { coverageOf, type Coverage } from "../engine/coverage";
import type { Cents, EquipmentAllocation, LaborPlan, PriceMode, Proposal, ServiceProgram } from "../types";
import { addTerm, dropTerms, programNamed, termsOf } from "./ledger";
import { readFacts, splitEvidence, splitSentences } from "./read";
import type { WorkBody } from "./work";
import { nowISO } from "../ids";

/**
 * Everything that changes the price of a service through the time, the doors or a multiple. The Labor
 * card, Pricing, the chat and a negotiation call the same functions, so one entry has one meaning.
 */

const priceKey = (pr: Pick<ServiceProgram, "chargeType">) => (pr.chargeType === "one_time" ? ("initialOverride" as const) : ("recurringOverride" as const));
export const ownPrice = (pr: ServiceProgram) => pr.pricing[priceKey(pr)];

/** Quotes from before had their price another way. What is entered there waits until the rep takes it. */
export function ensurePlan(p: Proposal, pr: ServiceProgram, usual?: Cents): LaborPlan {
  if (pr.labor) return pr.labor;
  const own = resolveRate(p);
  pr.labor = { ...newPlan(), offered: true, rateCents: own.source === "default" && p.assumptions.sampleRate && usual ? usual : own.cents };
  return pr.labor;
}

/**
 * What an hour sells for when nobody chose a rate for this proposal: the customer's own rate, or the
 * default the proposal was made with. Made before there was one, it starts at the rep's default of today.
 */
export const baseRate = (p: Proposal, usual?: Cents): Cents => p.customer.laborRateOverrideCents ?? (p.assumptions.sampleRate ? (usual ?? STARTING_RATE) : p.assumptions.laborRateCentsPerHour);
/** The amount to keep on the proposal so that this rate counts. Null when it counts anyway. */
const asOverride = (p: Proposal, cents: Cents): Cents | null => (cents === (p.customer.laborRateOverrideCents ?? (p.assumptions.sampleRate ? STARTING_RATE : p.assumptions.laborRateCentsPerHour)) ? null : cents);

/** The hourly sell rate for this proposal. Beside services with an older price it counts for this service alone, so theirs doesn't move. */
export function setRate(p: Proposal, pr: ServiceProgram, cents: Cents | null, usual?: Cents): void {
  const plan = ensurePlan(p, pr, usual);
  const to = cents ?? baseRate(p, usual);
  if (p.programs.every((x) => x.labor && !x.labor.offered && x.labor.rateCents == null)) p.laborRateOverrideCents = asOverride(p, to);
  else plan.rateCents = to;
}
export const rateOf = (p: Proposal, pr: ServiceProgram) => resolveRate(p, pr);

/** What the entries come to, also while they wait beside an older price. */
export const entered = (p: Proposal, pr: ServiceProgram): PlanPrice => planPrice(p, pr, resolveRate(p, pr).cents);

/** The difference to show when the rep's own price and the calculated one are not the same. */
export interface Compared {
  own: Cents;
  calculated: Cents;
  difference: Cents;
  /** The rep has seen this one and kept their price. For a monthly price every amount here is per month. */
  kept: boolean;
  per: "service" | "month" | "job";
}
export function compared(p: Proposal, pr: ServiceProgram, r: ProgramPricingResult = priceProgram(p, pr)): Compared | null {
  if (!pr.labor) return null;
  const point = pr.chargeType === "one_time" ? r.initial : r.recurring;
  const own = ownPrice(pr);
  if (!point || own?.included || own?.assumed || point.steps) return null;
  const calculated = pr.labor.offered ? entered(p, pr).cents : point.calculatedCents;
  const now = point.finalCents;
  // Without a price of their own there is nothing to compare, apart from an older quote.
  if (calculated == null || now == null || (!own && !pr.labor.offered) || now === calculated) return null;
  const kept = pr.labor.kept === calculated;
  if (own?.basis === "month") {
    // Two services at $210 stand against $600 a month as $420.
    const month = Math.round((calculated * r.visitsPerYear) / 12);
    return month === own.cents ? null : { own: own.cents, calculated: month, difference: month - own.cents, kept, per: "month" };
  }
  return { own: now, calculated, difference: calculated - now, kept, per: pr.chargeType === "one_time" ? "job" : "service" };
}

export function keepPrice(p: Proposal, pr: ServiceProgram): void {
  if (!pr.labor || !compared(p, pr)) return;
  const r = priceProgram(p, pr);
  pr.labor.kept = (pr.labor.offered ? entered(p, pr).cents : (pr.chargeType === "one_time" ? r.initial : r.recurring)?.calculatedCents) ?? undefined;
}

/**
 * The entries set the price from now on. On an older quote everything else stays as it was: an
 * initial service that was only suggested keeps its amount until the rep chooses another one.
 */
export function takeCalculated(p: Proposal, pr: ServiceProgram): void {
  if (!pr.labor || entered(p, pr).cents == null) return;
  const was = priceProgram(p, pr);
  const { pricing } = pr;
  if (pr.labor.offered && pr.chargeType === "recurring" && !pricing.initialOverride && !pricing.initialTimes && was.initial.finalCents != null) pricing.initialOverride = { cents: was.initial.finalCents, locked: false, lockedAt: null, note: "As it was before." };
  const key = priceKey(pr);
  if (pr.chargeType === "recurring" && pricing.recurringOverride?.basis === "month") pr.billing = { ...pr.billing, method: "per_visit", fixedMonthlyApproved: false };
  pricing[key] = null;
  const phase = key === "initialOverride" ? "initial" : "recurring";
  const doors = pr.labor.offered ? doorsOf(pr) : null;
  dropTerms(p, (t) => t.kind === "price" && t.phase === phase && (t.programId === pr.id || (t.programId == null && p.programs.length === 1)));
  delete pr.labor.offered;
  delete pr.labor.kept;
  // The doors that were only compared until now are the scope from here on.
  if (doors && modeOf(p, pr) === "doors") setDoors(pr, doors);
  // "Fixed" was the way it was priced until now.
  if (modeOf(p, pr) === "fixed") pr.labor.mode = "hourly";
  // One rate for the whole proposal again, where Pricing shows it, unless that would move another service.
  const rate = pr.labor.rateCents;
  if (rate != null && p.programs.every((x) => planOf(x) && resolveRate(p, x).cents === rate)) {
    for (const x of p.programs) delete x.labor!.rateCents;
    p.laborRateOverrideCents = asOverride(p, rate);
  }
}

/** The initial service as a multiple of one regular service. It takes the place of an amount, and of "no initial charge". */
export function setTimes(p: Proposal, pr: ServiceProgram, times: number, base?: Cents | null): string | null {
  const wrong = timesFault(times);
  if (wrong) return wrong;
  if (pr.chargeType === "one_time") return "This is a one-time job, so there is no initial service to price.";
  clearFirst(p, pr);
  const kept = base === undefined ? pr.pricing.initialTimes?.baseCents : base;
  pr.pricing.initialTimes = { times, by: "you", ...(kept != null ? { baseCents: kept } : {}) };
  return null;
}
/** Take back what was agreed for the initial service of this one service. */
function clearFirst(p: Proposal, pr: ServiceProgram): void {
  // "No setup fee" for the whole proposal still holds for the other services.
  const all = termsOf(p).find((t) => t.kind === "initial_fee" && t.programId == null);
  if (all && p.programs.length > 1) for (const x of p.programs) if (x !== pr && x.chargeType === "recurring") addTerm(p, { kind: "initial_fee", state: all.state, origin: all.origin, source: all.source, cents: 0, programId: x.id });
  dropTerms(p, (t) => (t.kind === "initial_fee" && (t.programId === pr.id || t.programId == null)) || (t.kind === "price" && t.phase === "initial" && t.unit !== "project" && (t.programId === pr.id || (t.programId == null && p.programs.length === 1))));
  pr.pricing.initialOverride = null;
}

/** The initial service is a multiple of the regular price, so it moves with it. */
export const followsRegular = (pr: ServiceProgram) => pr.chargeType === "recurring" && !pr.pricing.initialOverride && !!pr.pricing.initialTimes && pr.pricing.initialTimes.baseCents == null;

/** Agree on another amount for one service of an unequal rotation. The others stay as they are. */
export function setStep(p: Proposal, pr: ServiceProgram, index: number, cents: Cents, note: string): void {
  const now = priceProgram(p, pr).recurring?.steps?.map((x) => x.cents);
  if (!now || now[index] == null) return;
  now[index] = cents;
  pr.pricing.recurringOverride = { cents: now[0], locked: true, lockedAt: nowISO(), note, steps: now };
}

// ───────────────────────── From sentences ─────────────────────────

/** Put what was said about the work on a service. Returns why it wasn't used, or null. */
export function applyWork(p: Proposal, pr: ServiceProgram, f: WorkBody, source: string, usual?: Cents): string | null {
  const plan = ensurePlan(p, pr, usual);
  const said = (k: keyof NonNullable<LaborPlan["said"]>) => (plan.said = { ...plan.said, [k]: source });
  const once = pr.chargeType === "one_time";
  switch (f.kind) {
    case "time": {
      // Only where units are priced do the common areas have a time of their own.
      if (f.of === "areas" && hasUnits(p, pr)) {
        const was = f.more ? areaMinutes(plan.areas) : null;
        plan.areas = { list: plan.areas.list.length ? plan.areas.list : ["Common areas"], by: "total", minutes: was != null ? Math.max(0, was + f.more! * f.minutes) : f.minutes };
        said("areas");
      } else if (f.of === "first" && !once) plan.firstMinutes = f.more ? Math.max(0, (plan.firstMinutes ?? plan.minutes ?? 0) + f.more * f.minutes) : f.minutes;
      else {
        if (f.more && plan.minutes == null) return `There is no time per service yet, so ${formatMinutes(f.minutes)} can’t be ${f.more > 0 ? "added to" : "taken off"} it.`;
        plan.minutes = Math.max(0, f.more ? plan.minutes! + f.more * f.minutes : f.minutes);
        said("time");
      }
      return null;
    }
    case "rate":
      setRate(p, pr, f.cents, usual);
      said("rate");
      return null;
    case "door": {
      const wrong = doorFault(f.cents);
      if (wrong) return wrong;
      plan.doorCents = f.cents;
      plan.mode ??= "doors";
      said("door");
      return null;
    }
    case "doors": {
      if (f.of && !p.property.apartmentCount) p.property.apartmentCount = f.of;
      const total = p.property.apartmentCount;
      if (total && f.groups.some((n) => n > total)) return `${Math.max(...f.groups).toLocaleString("en-US")} apartments at one service is more than the ${total.toLocaleString("en-US")} on site, so it wasn’t used.`;
      coverDoors(pr, f.groups);
      said("doors");
      return null;
    }
    case "areas": {
      if (f.state === "excluded") {
        plan.areas = { list: [], by: "total", minutes: null };
        said("areas");
        return null;
      }
      const named = f.list.filter((x) => x !== "Common areas");
      const now = plan.areas.list.filter((x) => x !== "Common areas");
      // What is in the job stays in it. Only words such as "only" and "leave out" take an area away.
      const list = f.how === "drop" ? now.filter((x) => !named.includes(x)) : f.how === "only" ? named : [...now, ...named.filter((x) => !now.includes(x))];
      if (f.how === "drop" && !now.some((x) => named.includes(x))) return null;
      const more = now.length > 0 && list.length > now.length;
      plan.areas = list.length || f.how !== "drop" ? { ...plan.areas, list: list.length ? list : ["Common areas"], ...(f.state === "selected" ? (f.how ? {} : { free: undefined }) : { free: f.state }) } : { list: [], by: "total", minutes: null };
      said("areas");
      // The time was given for fewer areas. It stays, and the rep hears it.
      return more && !plan.areas.free && plan.areas.by === "total" && plan.areas.minutes ? `The common areas are now the ${areasText(list)}, still ${formatMinutes(plan.areas.minutes)} for all of them. Tell me if it takes longer.` : null;
    }
    case "times":
      return setTimes(p, pr, f.times);
  }
}

const WORK: string[] = ["door", "doors", "areas", "time", "rate", "times"] satisfies WorkBody["kind"][];
/** The same for a whole message, read on this device alone. Pasted correspondence is left out. */
export function applyWorkText(p: Proposal, text: string, usual?: Cents): string[] {
  const out: string[] = [];
  const said = readFacts(splitEvidence(text).directions).filter((f) => WORK.includes(f.kind));
  for (const f of [...said].sort((a, b) => WORK.indexOf(a.kind) - WORK.indexOf(b.kind))) {
    const { quote, index: _i, ...body } = f;
    void _i;
    const pr = p.programs.length === 1 ? p.programs[0] : (programNamed(p, quote) ?? (f.kind === "rate" ? p.programs[0] : null));
    if (!pr || ((f.kind === "doors" || f.kind === "areas") && !hasUnits(p, pr))) continue;
    const wrong = applyWork(p, pr, body as WorkBody, quote, usual);
    if (wrong) out.push(wrong);
  }
  applyChoice(p, text);
  return out;
}

// ───────────────────────── In words, for the rep ─────────────────────────

const num = (n: number) => n.toLocaleString("en-US");
/** Apartments in an apartment building, units everywhere else. */
export const doorNoun = (p: Pick<Proposal, "property" | "kind">, n = 2) => (unitBased(p) ? (n === 1 ? "apartment" : "apartments") : n === 1 ? "unit" : "units");
/** The rotation of the apartments in the terms devices have. Null while the units on site are unknown, or when the numbers don't add up to them. */
export function doorCoverage(p: Proposal, pr: ServiceProgram): { coverage: Coverage; as: EquipmentAllocation } | null {
  const total = p.property.apartmentCount;
  const doors = planOf(pr) ? doorsOf(pr) : null;
  if (!doors || !total || (doors.length > 1 && doors.reduce((a, b) => a + b, 0) !== total)) return null;
  const as = { quantity: total, servicedFraction: 1, ...(doors.length > 1 ? { groups: doors } : { perVisit: Math.min(doors[0], total) }) } as unknown as EquipmentAllocation;
  return { coverage: coverageOf(pr, as), as };
}
/** "30 of 120 apartments", "40, then 25 of 105 apartments" */
export function doorsText(p: Proposal, pr: ServiceProgram): string {
  const doors = doorsOf(pr);
  if (!doors) return "";
  const total = p.property.apartmentCount;
  return `${doors.map(num).join(", then ")}${total ? ` of ${num(total)}` : ""} ${doorNoun(p, doors.length > 1 ? 2 : doors[0])}`;
}
/** "10 min for the lobby, laundry and trash rooms", "Common areas included" */
export function areasNote(plan: LaborPlan): string {
  const { list, free } = plan.areas;
  if (!list.length) return "";
  const what = areasText(list);
  if (free) return `${what.replace(/^./, (c) => c.toUpperCase())} ${free === "included" ? "included in the price" : "at no charge"}`;
  const m = areaMinutes(plan.areas);
  return m == null ? `${what.replace(/^./, (c) => c.toUpperCase())}, time open` : `${formatMinutes(m)} for the ${what}`;
}
/** What the rep switched on in Pricing: "with 10% discount and the drive". */
function switchedOn(p: Proposal, pr: ServiceProgram): string {
  const { markupPct, discountPct, applyMinimumCharge, billExternalTravel } = pr.pricing;
  const list = [markupPct && `${markupPct}% markup`, discountPct && `${discountPct}% discount`, applyMinimumCharge && p.assumptions.minimumCharge.enabled && "your minimum charge", billExternalTravel && pr.externalTravelMinutesOneWay && "the drive to the site"].filter(Boolean);
  return list.length ? `, with ${list.length < 2 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`}` : "";
}
/** How a price comes about: "1 hr 30 min at $240.00 an hour". Internal. */
export function workedOut(p: Proposal, pr: ServiceProgram): string {
  const text = worked(p, pr);
  return text && `${text}${pr.labor?.offered ? "" : switchedOn(p, pr)}`;
}
function worked(p: Proposal, pr: ServiceProgram): string {
  const plan = pr.labor;
  if (!plan) return "";
  const rate = resolveRate(p, pr).cents;
  const mode = modeOf(p, pr);
  if (mode === "doors") {
    const doors = doorsOf(pr);
    const m = areaMinutes(plan.areas);
    return [doors && `${doors.map(num).join(", then ")} ${doors.length === 1 && doors[0] === 1 ? "door" : "doors"} at ${formatMoney(plan.doorCents)}`, plan.areas.list.length && !plan.areas.free && m != null && `${formatMinutes(m)} at ${formatMoney(rate)} an hour`].filter(Boolean).join(" plus ");
  }
  return plan.minutes == null ? "" : `${formatMinutes(plan.minutes)} at ${formatMoney(rate)} an hour`;
}
export const MODE_LABEL: Record<PriceMode, string> = { hourly: "Hourly", doors: "Per door + common areas", fixed: "Fixed price" };

/** "2× · $1,270.00", for a button. */
export const timesOption = (times: number, base: Cents) => `${timesText(times)} · ${formatMoney(Math.round(times * base))}`;
export const minutesOption = (minutes: number, rate: Cents) => `${formatMinutes(minutes)} · ${formatMoney(hourly(minutes, rate).cents)}`;

const POLITE = "(?:(?:ok(?:ay)?|yes|sure|fine|great|good|please|then|and|just|let['’]?s|go ahead(?: and)?|i(?:['’]?d like to| want to|['’]?ll))[\\s,.!]*)*";
const AFTERWARDS = "(?:[\\s,]+(?:instead|please|then|now|as (?:it is|is)|for (?:it|this|that|now)(?: (?:one|service|job))?))*";
const TAKE = new RegExp(`^\\s*${POLITE}use (?:the |your |that |this )?(?:calculated|worked[- ]out|new) (?:price|amount|figure)${AFTERWARDS}\\s*[.!]*\\s*$`, "i");
const KEEP = new RegExp(`^\\s*${POLITE}(?:keep|leave) (?:my|our|the (?:current|old|agreed|existing)) (?:price|amount)${AFTERWARDS}\\s*[.!]*\\s*$`, "i");
/**
 * "Keep my price", "use the calculated price": the two answers to a comparison, typed instead of tapped.
 * Only when a sentence says nothing else. "Use the new price of $500" is a price, and "don't use it" is no.
 */
export function applyChoice(p: Proposal, text: string): string[] {
  const lines = splitSentences(text);
  const use = lines.some((x) => TAKE.test(x)) && !/\$|\b(?:don['’]?t|do not|not|never|keep)\b/i.test(text);
  if (!use && !lines.some((x) => KEEP.test(x))) return [];
  const out: string[] = [];
  for (const pr of p.programs) {
    const c = compared(p, pr);
    if (!c) continue;
    if (use) takeCalculated(p, pr);
    else keepPrice(p, pr);
    out.push(pr.name);
  }
  return out;
}
