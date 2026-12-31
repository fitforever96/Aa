import { countWord, visitsPerCalendarMonth } from "../engine/coverage";
import { visitsPerYear } from "../engine/frequency";
import { routesOf, type Route } from "../quote/understood";
import type { ID, Proposal, ServiceProgram } from "../types";

/** How far one route gets: at each service, and until every device was checked once. */
export interface Reach {
  programId: ID;
  key: string;
  each: number;
  total: number;
  /** "40 of 80 at each service". */
  service: string;
  /** "All 80 checked once per month", or how many can be checked at most. */
  full: string;
  /** Services until every device was checked once, and how many months that takes. */
  services: number;
  months: number;
}
const num = (n: number) => n.toLocaleString("en-US");
const devices = (r: Route) => r.short;

export function reachOf(pr: Pick<ServiceProgram, "id" | "frequency" | "equipment">, r: Route): Reach {
  const c = r.coverage,
    each = Math.round(c.perVisit),
    perMonth = visitsPerCalendarMonth(pr.frequency),
    months = c.visitsToCover / Math.max(1e-9, visitsPerYear(pr.frequency) / 12);
  const service = c.rotates ? `${num(each)} of ${num(r.total)} at each service` : `All ${num(r.total)} at each service`;
  const most = perMonth ? Math.min(r.total, each * perMonth) : null;
  const full = !c.rotates ? `Every ${devices(r).replace(/s$/, "")} checked each time` : most != null && most < r.total ? `At most ${num(most)} of ${num(r.total)} checked each month` : `All ${num(r.total)} checked ${c.cycle}`;
  return { programId: pr.id, key: r.key, each, total: r.total, service, full, services: c.visitsToCover, months };
}
/** Every route of the recurring services. One-time work has no coverage to keep. */
export const reachesOf = (p: Proposal): Reach[] => p.programs.filter((pr) => pr.chargeType !== "one_time").flatMap((pr) => routesOf(pr).map((r) => reachOf(pr, r)));

/** The first route that is reached less often than before, as it would be. */
export function fewer(before: Proposal, after: Proposal): Reach | null {
  const now = reachesOf(after);
  for (const was of reachesOf(before)) {
    const then = now.find((r) => r.programId === was.programId && r.key === was.key);
    if (then && then.months > was.months + 0.05) return then;
  }
  return null;
}

/** What the customer would lose: the devices that can no longer be checked in the time the quote promises. */
export function lostCoverage(before: Proposal, after: Proposal): string | null {
  const then = fewer(before, after),
    was = then && reachesOf(before).find((r) => r.programId === then.programId && r.key === then.key);
  if (then && was) {
    const pr = after.programs.find((x) => x.id === then.programId)!;
    const perMonth = visitsPerCalendarMonth(pr.frequency);
    const short = devices(routesOf(pr).find((r) => r.key === then.key)!);
    const promised = was.months <= 0.55 ? "more than once a month" : "every month";
    if (perMonth && then.each * perMonth < then.total && was.months <= 1.05)
      return `Monthly coverage is lost. ${num(then.each)} ${short} at ${perMonth === 1 ? "one service" : `${countWord(perMonth)} services`} a month is ${num(then.each * perMonth)} of ${num(then.total)}, so ${num(then.total - then.each * perMonth)} ${short} are not checked that month. Your quote covers all ${num(was.total)} ${promised}.`;
    return `Less coverage than you quoted. Checking all ${num(then.total)} ${short} would take ${countWord(then.services)} services instead of ${countWord(was.services)}.`;
  }
  return null;
}
