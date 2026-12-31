"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { MoneyField, NumberField, Segmented, Select } from "@/components/ui";
import { difference, profitOf, targetPrice, whatIf, type Costs, type Profit, type WhatIf as Scenario } from "@/lib/engine/profit";
import { UNIT_LABEL } from "@/lib/quote/charges";
import { hrs, hrsChange, pct, ptsChange, usd, usdChange } from "@/lib/profit/format";
import type { EquipmentItem, Proposal } from "@/lib/types";
import type { Sheet } from "@/lib/profit/sheet";
import { eachService } from "@/lib/desktop/scope";

/** Try a discount, a price, more work or a target margin. Works on copies: the quote and the worksheet stay as they are. */
export function WhatIf({ proposal, costs, profit, items, onChange }: { proposal: Proposal; costs: Costs; profit: Profit; items: EquipmentItem[]; onChange: (fn: (s: Sheet) => void) => void }) {
  const lines = profit.revenue.filter((l) => l.adjustable && l.units);
  const [picked, setPicked] = useState<string | null>(null);
  const line = lines.find((l) => l.id === picked) ?? lines[0];
  const [cents, setCents] = useState<number | null>(null);
  const [off, setOff] = useState<number | null>(null);
  const [work, setWork] = useState<"quoted" | "all" | "more">("quoted");
  const [minutes, setMinutes] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const target = costs.target ?? null;
  const rotating = profit.jobs.flatMap((j) => (j.recurring ? j.devices.filter((d) => d.perVisit < d.total).map((d) => ({ ...d })) : []));
  const once = profit.jobs.every((j) => !j.recurring);

  const scenario: Scenario = { ...(line && cents != null ? { chargeId: line.id, cents } : {}), allDevices: work === "all", extraMinutes: work === "more" ? (minutes ?? 0) : 0 };
  const changed = (line && cents != null && cents !== line.unitCents) || work === "all" || (work === "more" && !!minutes);
  const key = JSON.stringify(scenario);
  const next = useMemo(() => {
    const s = whatIf(proposal, costs, scenario);
    return { ...s, profit: profitOf(s.proposal, s.costs, items) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal, costs, items, key]);

  if (!line) return <p className="text-[13.5px] text-ink3">There is no price to change yet.</p>;
  const now = profit.sums.combined;
  const then = next.profit.sums.combined;
  const d = difference(now, then);
  const price = cents ?? line.unitCents;
  const reset = () => {
    setCents(null);
    setOff(null);
    setWork("quoted");
    setMinutes(null);
    setNote("");
  };
  const solve = () => {
    if (target == null) return;
    const s = whatIf(proposal, costs, { ...scenario, chargeId: undefined, cents: undefined });
    const t = targetPrice(s.proposal, s.costs, target, line.id, items);
    if (t.ok) {
      setCents(t.cents);
      setOff(null);
      setNote(`${usd(t.cents)} ${UNIT_LABEL[line.unit]} is the lowest price that keeps ${pct(target)}.`);
    } else setNote(t.reason);
  };

  const rows: [string, string, string, string][] = [
    [`Price ${UNIT_LABEL[line.unit]}`, usd(line.unitCents), usd(price), usdChange(price - line.unitCents)],
    ["Labor", hrs(now.hours), hrs(then.hours), hrsChange(d.hours)],
    ["Revenue", usd(now.revenue), usd(then.revenue), usdChange(d.revenue)],
    ["Profit", usd(now.profit), usd(then.profit), usdChange(d.profit)],
    ["Margin", pct(now.margin), pct(then.margin), ptsChange(d.margin)],
  ];

  return (
    <div>
      {lines.length > 1 && <Select label="Price to change" value={line.id} onChange={(v) => (setPicked(v), setCents(null), setOff(null), setNote(""))} options={lines.map((l) => ({ value: l.id, label: `${l.program && l.program !== l.label ? `${l.program}: ` : ""}${l.label}` }))} className="mb-3" />}
      <div className="grid grid-cols-2 gap-3">
        <MoneyField
          label={`Price ${UNIT_LABEL[line.unit]}`}
          cents={price}
          onChange={(c) => {
            setCents(c);
            setOff(null);
            setNote("");
          }}
        />
        <NumberField
          label="Or a discount"
          value={off}
          allowNull
          decimal
          max={100}
          suffix="%"
          onChange={(v) => {
            setOff(v);
            setCents(v == null ? null : line.unitCents - Math.round((line.unitCents * v) / 100));
            setNote("");
          }}
        />
      </div>
      <div className="mt-3">
        <span className="field-label">Work</span>
        <Segmented
          size="sm"
          value={work}
          onChange={(v) => (setWork(v), setNote(""))}
          options={[{ value: "quoted", label: "As quoted" }, ...(rotating.length ? [{ value: "all" as const, label: rotating.length === 1 ? eachService(`All ${rotating[0].total} each visit`) : "Every device" }] : []), { value: "more", label: "More time" }]}
        />
        {work === "more" && <NumberField label={once ? "Extra person-minutes on the job" : eachService("Extra person-minutes at each visit")} value={minutes} onChange={setMinutes} allowNull max={10000} suffix="min" className="mt-3" />}
      </div>
      <div className="mt-3 flex items-end gap-2">
        <NumberField label="Target margin" value={target} allowNull decimal max={95} suffix="%" onChange={(v) => onChange((s) => (v == null ? delete s.costs.target : (s.costs.target = v)))} className="w-[130px]" />
        <button className="btn-secondary mb-px flex-1" disabled={target == null || now.profit == null} onClick={solve}>
          Find the price
        </button>
      </div>
      {note && (
        <p role="status" className="mt-2 text-[13px] leading-snug text-ink2">
          {note}
        </p>
      )}
      <table className="mt-4 w-full text-[13.5px]" aria-live="polite">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-ink3">
            <th className="pb-1.5 font-semibold" scope="col">
              <span className="sr-only">Figure</span>
            </th>
            <th className="pb-1.5 text-right font-semibold" scope="col">
              Quoted
            </th>
            <th className="pb-1.5 text-right font-semibold" scope="col">
              What if
            </th>
            <th className="pb-1.5 text-right font-semibold" scope="col">
              Change
            </th>
          </tr>
        </thead>
        <tbody className="divide-hair">
          {rows.map(([label, a, b, c]) => (
            <tr key={label}>
              <th scope="row" className="py-1.5 pr-2 text-left font-normal text-ink2">
                {label}
              </th>
              <td className="num py-1.5 text-right text-ink3">{a}</td>
              <td className="num py-1.5 pl-2 text-right font-semibold">{b}</td>
              <td className="num py-1.5 pl-2 text-right text-ink2">{c}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2.5 flex items-center justify-between gap-3">
        <p className="text-[12px] leading-snug text-ink3">Only a comparison. The saved quote and costs stay as they are.</p>
        <button className="btn-ghost btn-sm shrink-0" disabled={!changed} onClick={reset}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
    </div>
  );
}
