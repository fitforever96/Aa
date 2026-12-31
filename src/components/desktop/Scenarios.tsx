"use client";

import { useMemo, useRef, useState, type RefObject } from "react";
import { RotateCcw, Target } from "lucide-react";
import { MoneyField, NumberField, Segmented, Select } from "@/components/ui";
import { margin } from "@/lib/desktop/margin";
import { allTitle, rotates, scenario, standard } from "@/lib/desktop/scenarios";
import { targetPrice, whatIf, type Costs, type Profit, type WhatIf } from "@/lib/engine/profit";
import { usd } from "@/lib/profit/format";
import type { Sheet } from "@/lib/profit/sheet";
import { UNIT_LABEL } from "@/lib/quote/charges";
import type { EquipmentItem, Proposal } from "@/lib/types";
import { ScenarioTable, type Column } from "./ScenarioTable";

const TEN = 10;

/** The quote next to a discount, to all devices at each service, and to whatever the rep wants to try. Copies only: nothing is saved but the target. */
export function Scenarios({ proposal, costs, profit, items, onChange, targetRef }: { proposal: Proposal; costs: Costs; profit: Profit; items: EquipmentItem[]; onChange: (fn: (s: Sheet) => void) => void; targetRef?: RefObject<HTMLDivElement | null> }) {
  const lines = profit.revenue.filter((l) => l.adjustable && l.units);
  const [picked, setPicked] = useState<string | null>(null);
  const line = lines.find((l) => l.id === picked) ?? lines[0];
  const [off, setOff] = useState<number | null>(TEN);
  const [cents, setCents] = useState<number | null>(null);
  const [work, setWork] = useState<"quoted" | "all" | "more">("quoted");
  const [minutes, setMinutes] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const target = costs.target ?? null;
  const once = profit.jobs.every((j) => !j.recurring);
  const own: WhatIf | null = (line && cents != null && cents !== line.unitCents) || work === "all" || (work === "more" && !!minutes) ? { ...(line && cents != null ? { chargeId: line.id, cents } : {}), allDevices: work === "all", extraMinutes: work === "more" ? (minutes ?? 0) : 0 } : null;
  const key = JSON.stringify([own, off]);
  const columns = useMemo<Column[]>(() => {
    const list = standard(proposal, costs, items, off ?? 0);
    if (own) list.push(scenario("own", "Your own", proposal, costs, items, own, list[0].profit));
    return list.map((s) => ({ id: s.id, title: s.title, hint: s.id === "own" ? "What you set below" : undefined, price: s.price, sums: s.profit.sums.combined, change: s.change, reach: s.reach, lost: s.lost }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal, costs, items, key]);
  const box = useRef<HTMLDivElement>(null);
  if (!line) return <p className="text-[13.5px] text-ink2">There is no price to compare yet.</p>;

  const open = profit.sums.combined.profit == null;
  const reset = () => {
    setOff(TEN);
    setCents(null);
    setWork("quoted");
    setMinutes(null);
    setNote(null);
  };
  const solve = () => {
    if (target == null) return;
    const s = whatIf(proposal, costs, { ...own, chargeId: undefined, cents: undefined });
    const t = targetPrice(s.proposal, s.costs, target, line.id, items);
    if (!t.ok) return setNote({ text: t.reason, ok: false });
    setCents(t.cents);
    setNote({ text: `${usd(t.cents)} ${UNIT_LABEL[line.unit]} is the lowest price that keeps a margin of ${margin(target)}${work === "all" ? ` with ${allTitle(proposal).toLowerCase()}` : work === "more" && minutes ? " with the extra time" : ""}. It is in the comparison as “Your own”.`, ok: true });
  };
  return (
    <div ref={box}>
      <ScenarioTable label="Compare scenarios" columns={columns} />
      <div className="mt-5 grid gap-x-8 gap-y-5 border-t hairline pt-5 min-[900px]:grid-cols-[1.35fr_1fr]">
        <fieldset className="min-w-0">
          <legend className="mb-3 text-[14px] font-bold">Try your own</legend>
          {lines.length > 1 && <Select label="Price to change" value={line.id} onChange={(v) => (setPicked(v), setCents(null), setNote(null))} options={lines.map((l) => ({ value: l.id, label: `${l.program && l.program !== l.label ? `${l.program}: ` : ""}${l.label}` }))} className="mb-3" />}
          <div className="grid grid-cols-2 gap-3">
            <MoneyField label={`Price ${UNIT_LABEL[line.unit]}`} cents={cents ?? line.unitCents} onChange={(c) => (setCents(c), setNote(null))} />
            <NumberField label="Discount to compare" value={off} allowNull decimal max={100} suffix="%" onChange={setOff} />
          </div>
          <div className="mt-3">
            <span className="field-label">Work</span>
            <Segmented size="sm" value={work} onChange={(v) => (setWork(v), setNote(null))} options={[{ value: "quoted", label: "As quoted" }, ...(rotates(proposal) ? [{ value: "all" as const, label: allTitle(proposal) }] : []), { value: "more", label: "More time" }]} />
            {work === "more" && <NumberField label={once ? "Extra person-minutes on the job" : "Extra person-minutes at each service"} value={minutes} onChange={setMinutes} allowNull max={10000} suffix="min" className="mt-3" />}
          </div>
        </fieldset>
        <div ref={targetRef} className="min-w-0">
          <h3 className="mb-3 text-[14px] font-bold">Find price for target margin</h3>
          <div className="flex items-end gap-2">
            <NumberField label="Target margin" value={target} allowNull decimal max={95} suffix="%" onChange={(v) => (onChange((s) => (v == null ? delete s.costs.target : (s.costs.target = v))), setNote(null))} className="w-[130px]" />
            <button type="button" className="btn-secondary mb-px flex-1" disabled={target == null || open} onClick={solve}>
              <Target size={16} aria-hidden /> Find the price
            </button>
          </div>
          {note && (
            <p role="status" className={`mt-3 text-[13px] leading-snug ${note.ok ? "text-ink" : "text-warn"}`}>
              {note.text}
            </p>
          )}
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <p className="text-[12.5px] leading-snug text-ink3">Only a comparison. The quote, its prices and your costs stay as they are.</p>
        <button type="button" className="btn-ghost btn-sm shrink-0" disabled={!own && off === TEN && !note} onClick={reset}>
          <RotateCcw size={14} aria-hidden /> Reset
        </button>
      </div>
    </div>
  );
}
