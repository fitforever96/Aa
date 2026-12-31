import type { Sums } from "../engine/profit";
import { usd } from "../profit/format";

/** Two decimals everywhere, so 41.5 and 50.39 can be compared at a glance. Rounded for the eye only. */
export const margin = (n: number | null | undefined) => (n == null ? "—" : `${n < 0 && Math.round(n * 100) !== 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`);
/** A change in margin is counted in points, not in percent. */
export function points(n: number | null | undefined): string {
  if (n == null) return "—";
  const r = Math.round(n * 100) / 100;
  return r === 0 ? "No change" : `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(2)} points`;
}
/** Where the figures belong: "over 12 months", "on this job". */
export const over = (period: string) => (/^one-time/i.test(period) ? "on this job" : `over ${period.replace(/^./, (c) => c.toLowerCase())}`);

export interface MarginView {
  state: "open" | "undefined" | "loss" | "even" | "gain";
  /** The largest figure on the page. */
  text: string;
  profit: string;
  /** What the profit figure is: "estimated profit over 12 months". */
  what: string;
  note: string;
}
/** Margin is profit divided by revenue for the same period. What isn't known stays open and is never shown as zero. */
export function marginView(f: Pick<Sums, "revenue" | "known" | "expenses" | "profit" | "margin">, period: string, left: number): MarginView {
  const when = over(period);
  if (f.profit == null) return { state: "open", text: "—", profit: "", what: "Profit isn’t known yet", note: `${left} ${left === 1 ? "answer" : "answers"} to go${f.known > 0 ? `, ${usd(f.known)} of costs so far` : ""}. Nothing is counted as zero until you say so.` };
  if (f.margin == null) return { state: "undefined", text: "Not defined", profit: usd(f.profit), what: f.profit < 0 ? `a loss ${when}` : `profit ${when}`, note: "There is no revenue in this period, so there is nothing to measure a margin against." };
  if (f.profit < 0) return { state: "loss", text: margin(f.margin), profit: usd(f.profit), what: `an estimated loss ${when}`, note: "At this price the work costs more than it brings in." };
  return { state: f.profit === 0 ? "even" : "gain", text: margin(f.margin), profit: usd(f.profit), what: `estimated profit ${when}`, note: "" };
}
