"use client";

import clsx from "clsx";
import { AlertTriangle, Check } from "lucide-react";
import type { ReactNode } from "react";
import { margin, points } from "@/lib/desktop/margin";
import type { Reach } from "@/lib/desktop/coverage";
import type { Difference, Sums } from "@/lib/engine/profit";
import { hrs, hrsChange, usd, usdChange } from "@/lib/profit/format";

export interface Column {
  id: string;
  title: ReactNode;
  /** One line under the title: whose offer this is. */
  hint?: string;
  price: string;
  sums: Sums;
  /** Against the quote. Null for the quote itself. */
  change: Difference | null;
  reach: Reach[];
  lost?: string | null;
  /** There is nothing to compare here, and this is why. */
  none?: string;
}
const tone = (n: number | null | undefined) => (!n || Math.round(n * 100) === 0 ? "text-ink3" : n > 0 ? "text-ok" : "text-warn");
const Change = ({ n, children }: { n: number | null | undefined; children: ReactNode }) => <span className={clsx("num mt-0.5 block text-[13px] font-medium", tone(n))}>{children}</span>;

/**
 * Offers next to each other. Every row is one question, in the order they matter: what happens to the
 * margin, then to the money, the labor, and what the customer gets for it.
 */
export function ScenarioTable({ label, columns, chosen, onChoose, change: byChange }: { label: string; columns: Column[]; chosen?: string; onChoose?: (id: string) => void; /** The change is what is being decided, so it leads and the figure itself comes second. */ change?: boolean }) {
  const covers = columns.some((c) => c.reach.length);
  const rows = 5 + (covers ? 1 : 0);
  const row = (name: string, cell: (c: Column) => ReactNode, big?: boolean) => (
    <tr className="border-t hairline align-top">
      <th scope="row" className={clsx("w-[112px] py-3 pr-3 text-left text-[13px] font-normal text-ink2", big && "pt-4")}>
        {name}
      </th>
      {columns.map((c) =>
        c.none ? (
          big && (
            <td key={c.id} rowSpan={rows} className="border-l hairline px-4 py-3.5 text-[13.5px] leading-snug text-ink2">
              {c.none}
            </td>
          )
        ) : (
          <td key={c.id} className={clsx("min-w-0 border-l hairline px-4 py-3", big && "pt-3.5", chosen === c.id && "bg-[rgb(var(--red)/0.07)]")}>
            {cell(c)}
          </td>
        ),
      )}
    </tr>
  );
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full table-fixed border-collapse text-[14px]" data-testid="scenarios">
        <colgroup>
          <col style={{ width: 112 }} />
          {columns.map((c) => (
            <col key={c.id} />
          ))}
        </colgroup>
        <thead>
          <tr className="align-top">
            <td />
            {columns.map((c) => (
              <th key={c.id} scope="col" className={clsx("border-l hairline px-4 pb-3 pt-3 text-left", chosen === c.id && "bg-[rgb(var(--red)/0.07)]")}>
                {onChoose && !c.none ? (
                  <button type="button" aria-pressed={chosen === c.id} className="flex w-full items-start gap-2 text-left" onClick={() => onChoose(c.id)}>
                    <span className={clsx("mt-[3px] flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full border", chosen === c.id ? "border-red bg-red text-white" : "border-white/30")} aria-hidden>
                      {chosen === c.id && <Check size={11} strokeWidth={3.4} />}
                    </span>
                    <span className="min-w-0">
                      <b className="block text-[14.5px] leading-snug">{c.title}</b>
                      {c.hint && <span className="mt-0.5 block text-[12.5px] font-normal leading-snug text-ink3">{c.hint}</span>}
                    </span>
                  </button>
                ) : (
                  <>
                    <b className="block text-[14.5px] leading-snug">{c.title}</b>
                    {c.hint && <span className="mt-0.5 block text-[12.5px] font-normal leading-snug text-ink3">{c.hint}</span>}
                  </>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row(
            "Profit margin",
            (c) =>
              byChange && c.change && c.sums.margin != null ? (
                <>
                  <b className={clsx("num block text-[25px] leading-none tracking-[-0.04em]", tone(c.change.margin) === "text-ink3" ? "text-ink" : tone(c.change.margin))}>{points(c.change.margin)}</b>
                  <span className={clsx("num mt-1.5 block text-[13px]", c.sums.margin < 0 ? "text-red" : "text-ink2")}>
                    {margin(c.sums.margin)} margin{c.sums.margin < 0 && ", a loss"}
                  </span>
                </>
              ) : (
                <>
                  <b className={clsx("num block text-[27px] leading-none tracking-[-0.04em]", c.sums.margin != null && c.sums.margin < 0 ? "text-red" : c.sums.margin == null && "text-ink3")}>{c.sums.margin == null && c.sums.profit != null ? "Not defined" : margin(c.sums.margin)}</b>
                  <Change n={c.change?.margin}>{c.change ? (c.sums.margin == null && c.sums.profit != null ? "No revenue" : points(c.change.margin)) : "Baseline"}</Change>
                </>
              ),
            true,
          )}
          {row("Profit", (c) =>
            byChange && c.change && c.sums.profit != null ? (
              <>
                <b className={clsx("num", tone(c.change.profit) === "text-ink3" ? "text-ink" : tone(c.change.profit))}>{usdChange(c.change.profit)}</b>
                <span className={clsx("num mt-0.5 block text-[13px]", c.sums.profit < 0 ? "text-red" : "text-ink2")}>
                  {usd(c.sums.profit)} {c.sums.profit < 0 ? "loss" : "profit"}
                </span>
              </>
            ) : (
              <>
                <b className={clsx("num", c.sums.profit != null && c.sums.profit < 0 && "text-red")}>{usd(c.sums.profit)}</b>
                {c.sums.profit != null && c.sums.profit < 0 && <span className="text-[12.5px] text-red"> loss</span>}
                {c.change && <Change n={c.change.profit}>{usdChange(c.change.profit)}</Change>}
              </>
            ),
          )}
          {row("Labor", (c) => (
            <>
              <b className="num">{hrs(c.sums.hours)}</b>
              {/* More hours are work, not a gain. */}
              {c.change && <Change n={c.change.hours == null ? null : -c.change.hours}>{hrsChange(c.change.hours)}</Change>}
            </>
          ))}
          {covers &&
            row("Coverage", (c) =>
              c.reach.length ? (
                <>
                  {c.reach.slice(0, 2).map((r) => (
                    <span key={r.programId + r.key} className="block leading-snug">
                      <b>{r.service}</b>
                      <span className={clsx("mb-1 mt-0.5 block text-[12.5px]", c.lost ? "font-semibold text-warn" : "text-ink2")}>{r.full}</span>
                    </span>
                  ))}
                  {c.reach.length > 2 && <span className="text-[12.5px] text-ink3">and {c.reach.length - 2} more</span>}
                  {c.lost && (
                    <span role="note" className="mt-1.5 flex gap-1.5 text-[12.5px] leading-snug text-warn">
                      <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden /> {c.lost}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-ink3">One-time work</span>
              ),
            )}
          {row("Price", (c) => (
            <b className="num leading-snug">{c.price}</b>
          ))}
          {row("Revenue", (c) => (
            <>
              <b className="num">{usd(c.sums.revenue)}</b>
              {c.change && !!c.change.revenue && <Change n={c.change.revenue}>{usdChange(c.change.revenue)}</Change>}
            </>
          ))}
        </tbody>
      </table>
    </div>
  );
}
