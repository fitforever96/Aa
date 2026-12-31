import { perService } from "../desktop/scope";
import type { Cents } from "../types";
import type { Source } from "../engine/profit";
import { fmtNum, formatMoney } from "../engine/money";

/** How the worksheet, its printout and the Negotiation Assistant write numbers. */
export const usd = (c: Cents | null | undefined): string => (c == null ? "—" : c < 0 ? `−${usd(-c)}` : formatMoney(c, { showCents: c % 100 !== 0 }));
const short = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return fmtNum(r, Number.isInteger(r) ? 0 : Number.isInteger(r * 10) ? 1 : 2);
};
export const pct = (n: number | null | undefined) => (n == null ? "—" : `${n < 0 ? "−" : ""}${short(Math.abs(n))}%`);
export const hrs = (n: number | null | undefined) => (n == null ? "—" : `${short(n)} h`);
const signed = (n: number, text: string) => (n === 0 ? "No change" : `${n > 0 ? "+" : "−"}${text}`);
export const usdChange = (c: Cents | null) => (c == null ? "—" : signed(c, usd(Math.abs(c))));
export const hrsChange = (n: number | null) => (n == null ? "—" : signed(Math.round(n * 100) / 100, hrs(Math.abs(n))));
export const ptsChange = (n: number | null) => {
  if (n == null) return "—";
  const r = Math.round(n * 100) / 100;
  return signed(r, `${short(Math.abs(r))} ${Math.abs(r) === 1 ? "pt" : "pts"}`);
};
export const SOURCE: Record<Source, string> = { you: "Your figure", usual: "Usual cost", estimate: "App estimate", catalog: "Equipment list", quote: "From the quote" };
export const PER_LABEL = {
  get visit() {
    return perService();
  },
  month: "per month",
  once: "once",
};
