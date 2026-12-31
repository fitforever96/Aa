"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, ChevronRight, FilePlus2, Percent, RotateCcw } from "lucide-react";
import clsx from "clsx";
import { Badge, Callout, Card, MoneyField, Segmented, Select, Sheet, Spinner, Toggle } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { db } from "@/lib/db";
import { FREQUENCY_LABELS } from "@/lib/engine/frequency";
import { pct, usd } from "@/lib/profit/format";
import { mapCosts, proposalFromQuick, quickProposal, useCosts, type CostRow, type Quick } from "@/lib/profit/quick";
import { loadSheet, profitSettings, startCosts } from "@/lib/profit/sheet";
import type { AssumptionVersion, EquipmentItem, Proposal, Settings } from "@/lib/types";
import { MarginFirst } from "@/components/desktop/MarginFirst";
import { DurationField } from "@/components/DurationField";
import { Rolling } from "@/components/motion";
import { QuickTimes } from "@/components/proposal/LaborCard";
import { onDesktop } from "@/lib/desktop/scope";
import { hourly, QUICK_MINUTES } from "@/lib/engine/labor";
import { formatMinutes, formatMoney } from "@/lib/engine/money";
import { ProfitSheet } from "./ProfitSheet";
import { useSheet } from "./useSheet";

const EVERY = (["weekly", "biweekly", "twice_monthly", "monthly", "quarterly"] as const).map((value) => ({ value, label: FREQUENCY_LABELS[value] }));
const nameOf = (p: Proposal) => p.customer.name || p.property.name || p.title;

/** Price & Profit without a proposal: the time per service at the hourly sell rate, or a price of your own, and a schedule. */
export function QuickProfit({ q, onChange, settings, version, catalog }: { q: Quick; onChange: (q: Quick) => void; settings: Settings; version: AssumptionVersion; catalog: EquipmentItem[] }) {
  const estimate = useMemo(() => quickProposal(q, settings, version, catalog), [q, settings, version, catalog]);
  const { ready, profit } = useSheet(estimate);
  const [open, setOpen] = useState<"sheet" | "use" | null>(null);
  const f = profit.sums.combined;
  const computer = onDesktop();
  const usual = version.assumptions.laborRateCentsPerHour;
  const rate = q.rateCents ?? usual;
  const calculated = q.minutes == null ? null : hourly(q.minutes, rate).cents;
  const price = q.cents ?? calculated;
  const time = (minutes: number | null) => onChange({ ...q, minutes });
  return (
    <Card hud className="space-y-4">
      {computer && ready && price != null && (
        <div className="border-b hairline pb-5" data-testid="quick-profit">
          <MarginFirst sums={f} period={profit.period} left={profit.missing.length} narrow />
        </div>
      )}
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <div className="space-y-2.5">
          <DurationField large label="Time per service" name="Time per service" minutes={q.minutes ?? null} onChange={time} />
          <QuickTimes value={q.minutes ?? null} options={QUICK_MINUTES} onPick={time} />
        </div>
        <div>
          <MoneyField label={<span className="flex items-center gap-1.5">Hourly sell rate {q.rateCents != null && q.rateCents !== usual && <Badge tone="warn">This estimate only</Badge>}</span>} cents={rate} onChange={(c) => onChange({ ...q, rateCents: c == null || c === usual ? null : c })} />
          {q.rateCents != null && q.rateCents !== usual ? (
            <button type="button" className="mt-1 inline-flex min-h-[32px] items-center gap-1 text-[12px] font-semibold text-ink2 hover:text-ink" onClick={() => onChange({ ...q, rateCents: null })}>
              <RotateCcw size={12} aria-hidden /> Reset to {formatMoney(usual)}
            </button>
          ) : (
            <p className="mt-1 text-[12px] text-ink3">Your default</p>
          )}
        </div>
      </div>
      <div className="border-t hairline pt-3.5">
        <span className="eyebrow">{q.cents != null && q.unit === "month" ? "Price per month" : "Price per service"}</span>
        <div className={clsx("mt-1 font-display font-bold", price == null ? "text-[24px] leading-[36px] text-ink2" : "num text-[36px] leading-none")} data-testid="quick-price">
          {price == null ? "Enter service time" : <Rolling value={price} format={(c) => formatMoney(c)} />}
        </div>
        <p className="mt-1.5 text-[13px] leading-snug text-ink3">{q.cents != null ? `Your price.${calculated != null && calculated !== q.cents && q.unit === "visit" ? ` ${formatMinutes(q.minutes!)} at ${formatMoney(rate)} an hour comes to ${formatMoney(calculated)}.` : ""}` : calculated == null ? "Or type your own price below." : `${formatMinutes(q.minutes!)} at ${formatMoney(rate)} an hour`}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyField label="Your own price, if you have one" cents={q.cents} placeholder={calculated == null ? "0.00" : (calculated / 100).toFixed(2)} onChange={(cents) => onChange({ ...q, cents, ...(cents == null ? { unit: "visit" as const } : {}) })} />
        <Select label="How often" value={q.every as (typeof EVERY)[number]["value"]} onChange={(every) => onChange({ ...q, every })} options={EVERY} />
      </div>
      {q.cents != null && (
        <Segmented
          value={q.unit}
          onChange={(unit) => onChange({ ...q, unit })}
          options={[
            { value: "visit", label: "Per service" },
            { value: "month", label: "Per month" },
          ]}
        />
      )}
      {q.tin + q.stations > 0 && <Toggle label="The devices are already in place" description="Turn this off when you have to buy them." checked={q.existing} onChange={(existing) => onChange({ ...q, existing })} />}
      {!computer && ready && f.profit != null && (
        <div className="flex items-center justify-between gap-3 rounded-xl border hairline px-3.5 py-3" data-testid="quick-profit">
          <span className="text-[13.5px] text-ink2">Estimated profit, {profit.period.toLowerCase()}</span>
          <span className={clsx("num text-[17px] font-bold", f.profit < 0 && "text-red")}>
            {usd(f.profit)} <span className="text-[13px] font-medium text-ink3">{pct(f.margin)}</span>
          </span>
        </div>
      )}
      <div className="grid gap-2.5 sm:flex">
        <button className="btn-primary" onClick={() => setOpen("sheet")}>
          <Percent size={17} /> Check profitability
        </button>
        <button className="btn-secondary" onClick={() => setOpen("use")}>
          Use it in a proposal
        </button>
      </div>
      {open === "sheet" && <ProfitSheet proposal={estimate} onClose={() => setOpen(null)} onQuote={() => setOpen(null)} onUse={() => setOpen("use")} />}
      {open === "use" && <UseSheet q={q} from={estimate} catalog={catalog} onClose={() => setOpen(null)} />}
    </Card>
  );
}

/** Which proposal, then exactly which figure goes where. Nothing is written before the rep confirms. */
function UseSheet({ q, from, catalog, onClose }: { q: Quick; from: Proposal; catalog: EquipmentItem[]; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const proposals = useLiveQuery(() => db().proposals.orderBy("updatedAt").reverse().limit(12).toArray(), []);
  const [to, setTo] = useState<Proposal | null>(null);
  const [rows, setRows] = useState<CostRow[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const pick = async (p: Proposal) => {
    const [mine, theirs, s] = await Promise.all([loadSheet(from.id), loadSheet(p.id), profitSettings()]);
    const list = mapCosts(from, mine?.costs ?? startCosts(from, s.usual), p, theirs?.costs ?? startCosts(p, s.usual));
    setRows(list);
    // An answer the proposal already has stays unless the rep ticks it.
    setOff(new Set(list.filter((r) => r.now != null).map((r) => r.id)));
    setTo(p);
  };
  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      router.push(`/proposal?id=${await work()}&step=8`);
    } catch {
      toast("That didn’t save. Nothing changed. Try again.", "error");
      setBusy(false);
    }
  };
  const chosen = rows.filter((r) => !off.has(r.id));
  return (
    <Sheet
      open
      onClose={onClose}
      title={to ? `Into ${nameOf(to)}` : "Use it in a proposal"}
      footer={
        to ? (
          <div className="flex gap-2.5">
            <button className="btn-secondary flex-1" onClick={() => setTo(null)}>
              Back
            </button>
            <button className="btn-primary flex-1" disabled={!chosen.length || busy} onClick={() => run(async () => (await useCosts(to, chosen, catalog), toast(`${chosen.length} ${chosen.length === 1 ? "figure" : "figures"} added`, "ok"), to.id))}>
              {busy ? <Spinner /> : chosen.length === 1 ? "Use 1 figure" : `Use ${chosen.length} figures`}
            </button>
          </div>
        ) : undefined
      }
    >
      {!to ? (
        <div className="space-y-3">
          <button className="card press flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left" disabled={busy} onClick={() => run(async () => (await proposalFromQuick(q, from, catalog)).id)}>
            {busy ? <Spinner /> : <FilePlus2 size={20} className="shrink-0 text-red" />}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">New proposal</span>
              <span className="block text-[12.5px] text-ink3">With the time, the price, the schedule{q.tin + q.stations > 0 ? ", the devices" : ""} and your costs</span>
            </span>
            <ChevronRight size={17} className="text-ink3" />
          </button>
          {!!proposals?.length && (
            <>
              <p className="pt-1 text-[13px] text-ink3">Or put your costs in one you already have. You see every figure first.</p>
              <Card pad={false} className="divide-hair overflow-hidden">
                {proposals.map((p) => (
                  <button key={p.id} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-surface2/50" onClick={() => void pick(p)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-semibold">{nameOf(p)}</span>
                      <span className="block truncate text-[12.5px] text-ink3">{p.programs.map((x) => x.name).join(", ") || "No service yet"}</span>
                    </span>
                    <ChevronRight size={17} className="text-ink3" />
                  </button>
                ))}
              </Card>
            </>
          )}
        </div>
      ) : rows.length ? (
        <div className="space-y-3">
          <p className="text-[13.5px] leading-snug text-ink3">Only costs move. The proposal keeps its own devices, price and schedule.</p>
          <Card pad={false} className="divide-hair overflow-hidden">
            {rows.map((r) => {
              const on = !off.has(r.id);
              return (
                <button
                  key={r.id}
                  role="checkbox"
                  aria-checked={on}
                  aria-label={`${r.label}: ${r.value}`}
                  className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left"
                  onClick={() =>
                    setOff((o) => {
                      const n = new Set(o);
                      if (!n.delete(r.id)) n.add(r.id);
                      return n;
                    })
                  }
                >
                  <span className={clsx("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", on ? "border-red bg-red text-white" : "hairline")}>{on && <Check size={14} strokeWidth={3} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] text-ink">{r.label}</span>
                    <span className="block text-[12.5px] text-ink3">
                      {r.where}
                      {r.now != null && <span className="text-warn"> · now {r.now}</span>}
                    </span>
                  </span>
                  <span className="num max-w-[45%] shrink-0 text-right text-[14px] font-semibold">{r.value}</span>
                </button>
              );
            })}
          </Card>
        </div>
      ) : (
        <Callout title="Nothing to bring over">{nameOf(to)} already has these figures, or you haven’t answered the cost questions yet. Tap Back, close this and open Check profitability.</Callout>
      )}
    </Sheet>
  );
}
