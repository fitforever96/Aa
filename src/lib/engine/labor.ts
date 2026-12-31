import type { Cents, CommonAreas, LaborPlan, PriceMode, Proposal, ServiceProgram } from "../types";
import { formatMinutes, formatMoney, laborCents, roundCents } from "./money";
import { frequencyLabel } from "./frequency";
import { visitsPerCalendarMonth } from "./coverage";

/**
 * What the rep decides about the work, and what it comes to. One place for every sum: the Labor card,
 * the chat, the quick estimate, Pricing, the sidebar, a negotiation and the internal sheet all use it.
 *
 * Minutes are added up first and each hourly part is rounded once, to the cent. A typed hour is one
 * billable hour however many people come. Devices, square footage and people never add time or money.
 */

/** Until the rep saves a rate of their own. */
export const STARTING_RATE: Cents = 21_000;
export const DOOR = { usual: 2_000, min: 1_600, max: 2_500 } as const;
export const TIMES = { usual: 2, quick: [2, 3, 4], min: 2 } as const;
export const QUICK_MINUTES = [30, 60, 90, 120] as const;
export const AREAS = ["Lobby", "Laundry", "Trash rooms", "Corridors", "Mechanical rooms"] as const;

export const newPlan = (): LaborPlan => ({ minutes: null, doorCents: DOOR.usual, areas: { list: [], by: "total", minutes: null } });

/** The plan that sets the price. One that was only entered on an older quote doesn't, until it is taken. */
export const planOf = (pr: Pick<ServiceProgram, "labor">): LaborPlan | null => (pr.labor && !pr.labor.offered ? pr.labor : null);

/** Apartment buildings are priced by the door. Care facilities keep the usual way unless the rep picks doors. */
export const unitBased = (p: Pick<Proposal, "property" | "kind">) => p.property.model === "multifamily" || p.kind === "multifamily_rotation";
/** Nursing homes, senior living: units with a rotation as well, so doors are offered there. */
export const hasUnits = (p: Pick<Proposal, "property" | "kind">, pr: Pick<ServiceProgram, "apartmentsPerVisit">) => unitBased(p) || p.property.model === "healthcare" || !!p.property.apartmentCount || pr.apartmentsPerVisit != null;

/**
 * How this service is priced: as the rep chose, or as the account and what was entered suggest. An amount of
 * the rep's own stands next to the time or the doors and never replaces them, or a rotation would lose its
 * doors with one discount. Only where neither was entered is it a fixed price.
 */
export function modeOf(p: Pick<Proposal, "property" | "kind">, pr: ServiceProgram): PriceMode {
  const plan = pr.labor;
  if (plan?.mode) return plan.mode;
  if (plan?.minutes != null) return "hourly";
  const units = unitBased(p) && pr.chargeType === "recurring";
  if (units && doorsOf(pr)) return "doors";
  const own = pr.chargeType === "one_time" ? pr.pricing.initialOverride : pr.pricing.recurringOverride;
  if (own && !own.assumed) return "fixed";
  return units ? "doors" : "hourly";
}

// ───────────────────────── What was entered, checked ─────────────────────────

const plainMoney = (c: Cents) => formatMoney(c);
/** Why a price per door can't be used, or null. An amount outside the range is refused and never changed to fit. */
export const doorFault = (c: Cents | null): string | null => (c == null ? "Enter a price per door." : c < DOOR.min || c > DOOR.max ? `A price per door is between ${plainMoney(DOOR.min)} and ${plainMoney(DOOR.max)}. ${plainMoney(c)} isn’t used.` : null);
export const doorsFault = (n: number | null, units?: number | null): string | null => (n == null ? null : !Number.isInteger(n) || n < 0 ? `Only whole numbers count. ${n} isn’t used.` : units != null && n > units ? `There are ${units.toLocaleString("en-US")} units on site, so ${n.toLocaleString("en-US")} isn’t used.` : null);
export const minutesFault = (n: number | null): string | null => (n == null ? null : !Number.isFinite(n) || n < 0 ? "Time can’t be less than zero." : null);
export const timesFault = (n: number | null): string | null => (n == null || !Number.isFinite(n) ? "Enter a number, for example 2.5." : n < TIMES.min - 1e-9 ? `The initial service is at least ${TIMES.min}× the regular price. ${timesText(n)} isn’t used.` : null);
/** "2×", "2.5×", "1.99×" */
export const timesText = (n: number) => `${Number(n.toFixed(2))}×`;

// ───────────────────────── Common areas ─────────────────────────

/** Minutes of the areas together, 0 when there is nothing to charge, null while a time is missing. */
export function areaMinutes(a: CommonAreas): number | null {
  if (!a.list.length || a.free) return 0;
  if (a.by === "total") return a.minutes;
  const each = a.list.map((x) => a.each?.[x] ?? null);
  return each.some((x) => x == null) ? null : (each as number[]).reduce((n, x) => n + x, 0);
}
/** "lobby, laundry and trash rooms" */
export const areasText = (list: string[]) => {
  const t = list.map((x) => (/^[A-Z]{2}/.test(x) ? x : x.replace(/^./, (c) => c.toLowerCase())));
  return t.length < 2 ? (t[0] ?? "") : `${t.slice(0, -1).join(", ")} and ${t.at(-1)}`;
};

// ───────────────────────── Doors ─────────────────────────

/** Doors at each service, in the order of the rotation. One number when they are all the same. Null = not entered. */
export function doorsOf(pr: Pick<ServiceProgram, "apartmentsPerVisit" | "labor">): number[] | null {
  const own = pr.labor?.doors;
  if (own?.length && (pr.labor!.offered || own.some((n) => n !== own[0]))) return own;
  return pr.apartmentsPerVisit == null ? null : [pr.apartmentsPerVisit];
}
/** Keep the doors of a rotation, or the one number when every service has the same. */
export function setDoors(pr: ServiceProgram, doors: number[] | null): void {
  const list = (doors ?? []).filter((n) => Number.isInteger(n) && n >= 0);
  // Beside an older price they only belong to the comparison. Its own scope and estimate stay until the new price is taken.
  if (pr.labor?.offered) {
    if (list.length) pr.labor.doors = list;
    else delete pr.labor.doors;
    return;
  }
  pr.apartmentsPerVisit = list.length ? list[0] : null;
  if (!pr.labor) return;
  if (list.length > 1 && list.some((n) => n !== list[0])) pr.labor.doors = list;
  else delete pr.labor.doors;
}
/**
 * The doors the job covers from now on: from the Equipment step, or because the rep said so. On an
 * older quote that is a change of the job itself, and what was entered beside its price goes along.
 */
export function coverDoors(pr: ServiceProgram, doors: number[] | null): void {
  setDoors(pr, doors);
  if (pr.labor?.offered) pr.apartmentsPerVisit = pr.labor.doors?.[0] ?? null;
}
/** How long the rotation takes to reach every door, when that can be said. */
export function doorRound(pr: Pick<ServiceProgram, "apartmentsPerVisit" | "labor" | "frequency" | "chargeType">, units: number | null): { services: number; text: string } | null {
  const doors = doorsOf(pr);
  if (!doors || !units || pr.chargeType === "one_time") return null;
  const round = doors.reduce((a, b) => a + b, 0);
  if (!round) return null;
  let services = Math.floor(units / round) * doors.length;
  for (let left = units % round, i = 0; left > 0; i++, services++) left -= doors[i % doors.length];
  const perMonth = visitsPerCalendarMonth(pr.frequency);
  const months = perMonth && services % perMonth === 0 ? services / perMonth : null;
  const text = services <= 1 ? "at every service" : months ? (months === 1 ? "once a month" : `every ${months} months`) : `over ${services} services`;
  return { services, text };
}

// ───────────────────────── What it comes to ─────────────────────────

export type Need = "time" | "doors" | "areas" | "price";
export interface Part {
  label: string;
  cents: Cents;
  formula: string;
}
export interface PlanPrice {
  mode: PriceMode;
  /** What was entered comes to this. Null while something is missing, and when there is nothing to work out. */
  cents: Cents | null;
  parts: Part[];
  /** The first thing that is still needed. */
  needs: Need | null;
  /** The amount of each service, when the doors of the rotation differ. */
  steps: { doors: number; cents: Cents }[] | null;
  /** Billable minutes that are charged by the hour. */
  minutes: number | null;
}

export const hourly = (minutes: number, rate: Cents): Part => {
  const cents = laborCents(minutes, rate);
  return { label: "Time", cents, formula: `${formatMinutes(minutes)} at ${formatMoney(rate)} an hour = ${formatMoney(cents)}` };
};

/** The price that follows from the rep's own entries. Nothing else goes into it. */
export function planPrice(p: Pick<Proposal, "property" | "kind">, pr: ServiceProgram, rate: Cents): PlanPrice {
  const plan = pr.labor ?? newPlan();
  const mode = modeOf(p, pr);
  const none = { mode, cents: null, parts: [], steps: null, minutes: plan.minutes };
  if (mode !== "doors") {
    // With a fixed price the time is only there to compare. No minutes at all is no time yet, never a price of $0.
    if (!plan.minutes) return { ...none, needs: mode === "fixed" ? "price" : "time" };
    const part = hourly(plan.minutes, rate);
    return { ...none, cents: part.cents, parts: [part], needs: null };
  }
  const doors = doorsOf(pr);
  const minutes = areaMinutes(plan.areas);
  if (!doors?.some((n) => n > 0)) return { ...none, minutes, needs: "doors" };
  // Areas that cost nothing are included or free of charge, and the rep says which.
  if (minutes == null || (!minutes && plan.areas.list.length && !plan.areas.free)) return { ...none, minutes, needs: "areas" };
  const areas: Part[] = plan.areas.list.length && !plan.areas.free ? [{ ...hourly(minutes, rate), label: "Common areas" }] : [];
  const extra = areas.reduce((n, x) => n + x.cents, 0);
  const at = (n: number): Part => ({ label: "Doors", cents: n * plan.doorCents, formula: `${n.toLocaleString("en-US")} ${n === 1 ? "door" : "doors"} × ${formatMoney(plan.doorCents)} = ${formatMoney(n * plan.doorCents)}` });
  const steps = doors.length > 1 ? doors.map((n) => ({ doors: n, cents: at(n).cents + extra })) : null;
  return { mode, cents: at(doors[0]).cents + extra, parts: [at(doors[0]), ...areas], needs: null, steps, minutes };
}

// ───────────────────────── The initial service ─────────────────────────

/** The whole price of the initial service. Always worked out from one regular service, never from itself. */
export const timesCents = (times: number, base: Cents): Cents => roundCents(times * base);

/** "every service", "first service each month": which service of an unequal rotation an amount is for. */
export function stepName(pr: Pick<ServiceProgram, "frequency">, i: number, of: number): string {
  const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
  return visitsPerCalendarMonth(pr.frequency) === of && i < ORDINAL.length ? `${ORDINAL[i]} service each month` : `Service ${i + 1} of ${of}, ${frequencyLabel(pr.frequency).toLowerCase()}`;
}
