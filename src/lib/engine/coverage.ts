import type { DeviceStatus, EquipmentAllocation, FrequencySpec, ServiceProgram } from "../types";

/**
 * Devices on site, devices inspected at each visit, the rotation groups and the time it takes to
 * reach every device are four different facts. They are derived here, in one place, so the
 * estimate, the customer document, the worksheet and the checks can never disagree.
 */

/** Devices inspected at each visit (an average when the groups are uneven). */
export function devicesPerVisit(e: Pick<EquipmentAllocation, "quantity" | "servicedFraction" | "perVisit" | "groups">): number {
  if (e.quantity <= 0) return 0;
  if (e.groups?.length) return e.groups.reduce((a, b) => a + b, 0) / e.groups.length;
  if (e.perVisit != null) return Math.min(Math.max(0, e.perVisit), e.quantity);
  return e.quantity * (e.servicedFraction ?? 1);
}

/** Older proposals carry no status; installation minutes were the only signal. */
export function deviceStatus(e: Pick<EquipmentAllocation, "status" | "installMinutesEach">): DeviceStatus {
  return e.status ?? (e.installMinutesEach > 0 ? "new" : "existing");
}

/** Devices bought for this job. Existing devices are never purchased. */
export const purchasedQuantity = (e: EquipmentAllocation) => (deviceStatus(e) === "existing" ? 0 : e.quantity + (e.reserveQuantity || 0));

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * Set how many devices each visit covers; keeps the older fraction field in step. Groups add up to
 * the devices on site. Only when the rep wants some of them checked twice may they add up to more.
 */
export function setCoverage(e: EquipmentAllocation, perVisit: number | null, groups?: number[], overlap = false): void {
  delete e.groups;
  if (groups && groups.length > 1 && groups.every((g) => g > 0 && g < e.quantity) && (overlap ? sum(groups) > e.quantity : sum(groups) === e.quantity)) {
    const equal = !overlap && groups.every((g) => g === groups[0]);
    if (!equal) e.groups = [...groups];
    e.perVisit = equal ? groups[0] : null;
    e.servicedFraction = overlap ? sum(groups) / groups.length / e.quantity : 1 / groups.length;
    return;
  }
  if (perVisit == null || perVisit >= e.quantity || perVisit <= 0) {
    e.perVisit = null;
    e.servicedFraction = 1;
    return;
  }
  e.perVisit = perVisit;
  e.servicedFraction = e.quantity > 0 ? perVisit / e.quantity : 1;
}

/**
 * Cover this many at each visit. When the month's last visit takes a smaller rest (60, then the
 * remaining 40), both sizes are kept, so the time on site matches the promise.
 */
export function setPerVisit(e: EquipmentAllocation, each: number, perMonth: number | null): void {
  const visits = each > 0 ? Math.ceil(e.quantity / each) : 1;
  const rest = e.quantity - each * (visits - 1);
  if (perMonth && visits > 1 && visits === perMonth && rest !== each) setCoverage(e, null, [...Array<number>(visits - 1).fill(each), rest]);
  else setCoverage(e, each);
}

/** Change how many devices are on site and keep a stated per-visit count (never silently more than the total). */
export function setQuantity(e: EquipmentAllocation, quantity: number): void {
  const groups = e.groups;
  e.quantity = quantity;
  if (groups) {
    setCoverage(e, null, groups, sum(groups) > quantity);
    if (!e.groups) setCoverage(e, groups[0]);
  } else if (e.perVisit != null) setCoverage(e, e.perVisit);
}

/** Visits in each calendar month, when the schedule is set by the month. Null for weekly, biweekly and other date-based schedules. */
export function visitsPerCalendarMonth(f: FrequencySpec): number | null {
  if (f.kind === "monthly") return 1;
  if (f.kind === "twice_monthly") return 2;
  if (f.kind === "custom") {
    if (f.customPerMonth) return f.customPerMonth;
    if (f.customVisitsPerYear && f.customVisitsPerYear % 12 === 0) return f.customVisitsPerYear / 12;
  }
  if (f.kind === "seasonal") return f.seasonalBase === "twice_monthly" ? 2 : !f.seasonalBase || f.seasonalBase === "monthly" ? 1 : null;
  return null;
}

export interface Coverage {
  total: number;
  perVisit: number;
  /** Group sizes in visit order (one group = every device at every visit). */
  groups: number[];
  /** Visits needed to reach every device once. */
  visitsToCover: number;
  /** "at every visit", "once per month", "every 3 months", "over 3 weekly visits". */
  cycle: string;
  rotates: boolean;
  /** Devices that are checked a second time before the round starts again. */
  twice: number;
}

const CADENCE_WORD: Partial<Record<FrequencySpec["kind"], string>> = { weekly: "weekly ", biweekly: "every-two-week ", quarterly: "quarterly ", bimonthly: "every-other-month ", semiannual: "semiannual ", annual: "annual " };

export function coverageOf(pr: Pick<ServiceProgram, "frequency">, e: EquipmentAllocation): Coverage {
  const total = e.quantity;
  const perVisit = devicesPerVisit(e);
  const rotates = total > 0 && perVisit > 0 && perVisit < total;
  if (!rotates) return { total, perVisit: total, groups: total ? [total] : [], visitsToCover: 1, cycle: "at every visit", rotates: false, twice: 0 };
  const groups = e.groups?.length ? e.groups : [];
  if (!groups.length) {
    const size = Math.max(1, Math.round(perVisit));
    for (let left = total; left > 0; left -= size) groups.push(Math.min(size, left));
  }
  const n = groups.length;
  const perMonth = visitsPerCalendarMonth(pr.frequency);
  let cycle = `over ${n} ${CADENCE_WORD[pr.frequency.kind] ?? ""}visits`;
  if (perMonth) {
    if (n === perMonth) cycle = "once per month";
    else if (n % perMonth === 0) cycle = `every ${n / perMonth} months`;
    else if (perMonth % n === 0) cycle = perMonth / n === 2 ? "twice per month" : `${perMonth / n} times per month`;
  }
  return { total, perVisit, groups, visitsToCover: n, cycle, rotates: true, twice: Math.max(0, sum(groups) - total) };
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth"];

/**
 * The one sentence that states the rotation. Used by every layout, by Correct wording and by the
 * negotiation replies, so the promise is always written the same way.
 */
export function rotationText(pr: Pick<ServiceProgram, "frequency">, e: EquipmentAllocation, noun = "stations"): string {
  const c = coverageOf(pr, e);
  const perMonth = visitsPerCalendarMonth(pr.frequency);
  if (!c.rotates) return pr.frequency.kind === "one_time" ? `We will service all ${c.total.toLocaleString()} ${noun} during this visit.` : `We will inspect all ${c.total.toLocaleString()} ${noun} at every visit.`;
  if (c.twice) return `We will inspect ${c.groups[0].toLocaleString()} ${noun} at each of the ${countWord(c.groups.length)} visits every month. All ${c.total.toLocaleString()} are reached once a month, and ${c.twice.toLocaleString()} of them twice.`;
  const g = c.groups.map((n) => n.toLocaleString());
  if (perMonth === 2 && g.length === 2) return `We will inspect ${g[0]} ${noun} at the first visit each month and the remaining ${g[1]} at the second visit.`;
  if (perMonth && perMonth === g.length && g.length <= ORDINAL.length) {
    const parts = g.map((n, i) => (i === 0 ? `${n} ${noun} at the first visit each month` : i === g.length - 1 ? `the remaining ${n} at the ${ORDINAL[i]} visit` : `${n} at the ${ORDINAL[i]}`));
    return `We will inspect ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}.`;
  }
  return `We will inspect ${Math.round(c.perVisit).toLocaleString()} of the ${c.total.toLocaleString()} ${noun} at each visit, rotating through the site so every one is reached ${c.cycle}.`;
}
