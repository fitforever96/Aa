"use client";

import clsx from "clsx";
import type { ReactNode } from "react";
import { marginView, type MarginView } from "@/lib/desktop/margin";
import type { Sums } from "@/lib/engine/profit";
import { hrs, usd } from "@/lib/profit/format";

const TONE: Record<MarginView["state"], string> = { open: "text-ink3", undefined: "text-ink2", loss: "text-red", even: "text-ink", gain: "text-ink" };

/**
 * What a job leaves, in one order everywhere: the margin first, then the profit with its period, then
 * what it is made of. It stands on Profitability, on Estimates and over the chat.
 */
export function MarginFirst({ sums: f, period, left, part, beside, narrow }: { sums: Sums; period: string; /** Cost questions that are still open. */ left: number; /** "One-time work" when only a part is shown. */ part?: string; beside?: ReactNode; /** One below the other, for a narrow place. */ narrow?: boolean }) {
  const v = marginView(f, period, left);
  return (
    <div aria-live="polite" data-testid="profit-figures" className={clsx("grid items-end gap-x-10 gap-y-5", !narrow && "min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]")}>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink2">Estimated profit margin{part && <span className="font-normal text-ink3"> · {part}</span>}</p>
        <p className={clsx("num mt-1.5 text-[52px] font-bold leading-none tracking-[-0.045em]", TONE[v.state])} data-testid="margin" data-state={v.state}>
          {v.text}
        </p>
        <p className="mt-3 text-[20px] leading-tight tracking-[-0.02em]">
          {v.profit && <b className={clsx("num", v.state === "loss" && "text-red")}>{v.profit}</b>} <span className="text-ink2">{v.what}</span>
        </p>
        {v.note && <p className="mt-2 max-w-[520px] text-[13px] leading-snug text-ink2">{v.note}</p>}
      </div>
      <div className="min-w-0">
        <dl className={clsx("grid grid-cols-3 gap-4 border-t hairline pt-4", !narrow && "min-[900px]:border-t-0 min-[900px]:pt-0")}>
          <Part label="Revenue" value={usd(f.revenue)} />
          <Part label="Estimated costs" value={f.expenses != null ? usd(f.expenses) : f.known > 0 ? usd(f.known) : "—"} note={f.expenses == null && f.known > 0 ? "so far" : undefined} />
          <Part label="Labor" value={f.hours == null ? "—" : hrs(f.hours).replace(" h", f.hours === 1 ? " hour" : " hours")} />
        </dl>
        {beside}
      </div>
    </div>
  );
}
const Part = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="min-w-0">
    <dt className="text-[12.5px] text-ink2">{label}</dt>
    <dd className="num mt-0.5 break-words text-[18px] font-bold leading-tight tracking-[-0.03em]">
      {value} {note && <span className="text-[12px] font-normal text-ink3">{note}</span>}
    </dd>
  </div>
);
