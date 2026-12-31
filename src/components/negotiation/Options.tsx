"use client";

import { useState } from "react";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { Card, MoneyField, NumberField, SectionTitle, Segmented, Select } from "@/components/ui";
import { Collapse, Rolling } from "@/components/motion";
import { PATH_TITLE, type Comparison, type Mode, type Path, type PathId, type Plan } from "@/lib/negotiation/options";
import { hrs, hrsChange, pct, ptsChange, usd, usdChange } from "@/lib/profit/format";
import { UNIT_LABEL } from "@/lib/quote/charges";
import { pathOf } from "./useNegotiation";
import { eachService } from "@/lib/desktop/scope";

const tone = (n: number | null | undefined, up = true) => (!n ? "text-ink3" : n > 0 === up ? "text-ok" : "text-warn");

/** One of the three answers: what the customer gets, what it earns, and why it deserves a look. */
function PathCard({ x, on, onPick }: { x: Path; on: boolean; onPick: () => void }) {
  const [open, setOpen] = useState(false);
  const s = x.profit.sums.combined;
  const d = x.change;
  const base = x.id === "keep";
  const rows = [
    { label: "Revenue", value: s.revenue == null ? "—" : <Rolling value={s.revenue} format={(c) => usd(c)} />, change: usdChange(d.revenue), cls: tone(d.revenue) },
    { label: "Labor", value: hrs(s.hours), change: hrsChange(d.hours), cls: "text-ink3" },
    { label: "Est. profit", value: s.profit == null ? "—" : <Rolling value={s.profit} format={(c) => usd(c)} />, change: usdChange(d.profit), cls: tone(d.profit) },
    { label: "Margin", value: pct(s.margin), change: ptsChange(d.margin), cls: tone(d.margin) },
  ];
  return (
    <div className={clsx("card flex min-w-0 cursor-pointer flex-col p-4 transition-colors", on ? "!border-red/60 bg-red/[0.05]" : "hover:border-white/20")} onClick={onPick} data-testid={`path-${x.id}`}>
      <button type="button" role="radio" aria-checked={on} className="flex w-full items-start gap-2.5 text-left" onClick={onPick}>
        <span aria-hidden className={clsx("mt-[3px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2", on ? "border-red" : "border-white/25")}>
          {on && <span className="h-2 w-2 rounded-full bg-red" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-snug">{PATH_TITLE[x.id]}</span>
          {x.prices.map((c) => (
            <span key={c.id} className={clsx("num mt-1 block leading-tight", x.prices.length === 1 ? "font-display text-[20px] font-bold" : "text-[13px]", c.changed ? "text-ink" : x.prices.length > 1 ? "text-ink3" : "text-ink")}>
              {c.label && <span className="text-ink3">{c.label} </span>}
              {c.text}
            </span>
          ))}
          {x.scope.map((t) => (
            <span key={t} className="mt-1 block text-[13px] leading-snug text-ink2">
              {t}
            </span>
          ))}
        </span>
      </button>
      <dl className="mt-3 space-y-1.5 border-t hairline pt-3 text-[13px]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline gap-2">
            <dt className="flex-1 text-ink3">{r.label}</dt>
            <dd className="num font-semibold">{r.value}</dd>
            {!base && <dd className={clsx("num w-[76px] shrink-0 text-right text-[12px]", r.cls)}>{r.change === "No change" ? "Same" : r.change}</dd>}
          </div>
        ))}
      </dl>
      {x.own && (
        <p className="mt-2 text-[12px] leading-snug text-ink3">
          Over its own {x.own.period}: {usd(x.own.sums.combined.revenue)} revenue{x.own.sums.combined.profit != null && `, ${usd(x.own.sums.combined.profit)} profit`}.
        </p>
      )}
      <p className="mt-3 text-[13px] leading-snug text-ink2">{x.why}</p>
      {x.assumptions.length > 0 && (
        <div className="mt-auto pt-2" onClick={(e) => e.stopPropagation()}>
          <button className="-mb-1 flex min-h-[36px] items-center gap-1 text-[12.5px] font-medium text-ink3 hover:text-ink" aria-expanded={open} onClick={() => setOpen(!open)}>
            Assumptions <ChevronDown size={14} className={clsx("transition-transform", open && "rotate-180")} />
          </button>
          <Collapse open={open}>
            <ul className="space-y-1.5 pb-1 pt-1 text-[12.5px] leading-snug text-ink3">
              {x.assumptions.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </Collapse>
        </div>
      )}
    </div>
  );
}

export function PathCards({ c, chosen, onChoose }: { c: Comparison; chosen: PathId; onChoose: (id: PathId) => void }) {
  const list = (["keep", "accept", "counter"] as const).map((id) => pathOf(c, id));
  return (
    <div role="radiogroup" aria-label="Your options" className="grid gap-3 lg:grid-cols-3">
      {list.map((x, i) =>
        x ? (
          <PathCard key={x.id} x={x} on={chosen === x.id} onPick={() => onChoose(x.id)} />
        ) : (
          <div key={i} className="card flex flex-col border-dashed p-4" data-testid="path-none">
            <p className="text-[15px] font-semibold">{PATH_TITLE.counter}</p>
            <p className="mt-1.5 text-[13px] leading-snug text-ink2">{c.counterReason}</p>
          </div>
        ),
      )}
    </div>
  );
}

const MODE: Record<Mode, string> = { margin: "Hold a margin", price: "My price", work: "Less work" };

/** How the counteroffer is worked out: a margin to hold, the rep's own price, or less work at their price. */
export function CounterControls({ c, plan, onPlan }: { c: Comparison; plan: Plan; onPlan: (change: Partial<Plan>) => void }) {
  const mode = plan.mode ?? c.counter?.mode ?? "margin";
  const price = c.counter?.prices.find((x) => x.id === c.chargeId) ?? c.keep.prices.find((x) => x.id === c.chargeId);
  const several = c.choices.length > 1 && mode !== "work";
  const pick = (m: Mode) => onPlan({ mode: m, ...(m === "price" && !c.wide && plan.cents == null ? { cents: price?.cents ?? null } : {}) });
  const now = c.counter?.moves.find((m) => m.id === "counter-work");
  const devices = plan.devices ?? (now?.kind === "coverage" ? now.perVisit : now?.kind === "count" ? now.count : null) ?? c.swap?.now ?? null;
  return (
    <Card>
      <SectionTitle>Shape the counteroffer</SectionTitle>
      <Segmented size="sm" value={mode} onChange={pick} options={c.modes.map((m) => ({ value: m, label: m === "price" && c.wide ? "My discount" : MODE[m] }))} className="max-w-[420px]" />
      <div className="mt-3.5 flex flex-wrap items-start gap-3">
        {mode === "margin" && <NumberField key="margin" label="Margin to hold" value={plan.target ?? c.target} onChange={(v) => onPlan({ mode: "margin", target: v })} allowNull decimal max={95} suffix="%" className="w-[150px]" />}
        {mode === "price" && (c.wide ? <NumberField key="off" label="Off every price" value={plan.pct} onChange={(v) => onPlan({ mode: "price", pct: v })} allowNull decimal max={100} suffix="%" className="w-[150px]" /> : <MoneyField key={`price:${c.chargeId}`} label={price ? `Price ${UNIT_LABEL[price.unit]}` : "Price"} cents={plan.cents} onChange={(v) => onPlan({ mode: "price", cents: v })} className="w-[170px]" />)}
        {mode === "work" && c.swap && <NumberField key="work" label={c.swap.once ? `${cap(c.swap.short)} to install` : eachService(`${cap(c.swap.short)} at each visit`)} value={devices} onChange={(v) => onPlan({ mode: "work", devices: v && Math.round(v) })} allowNull stepper min={1} max={c.swap.total} className="w-[190px]" />}
        {several && <Select label="Price that changes" value={c.wide ? "" : (c.chargeId ?? "")} onChange={(v) => onPlan({ chargeId: v || null, cents: null, pct: null })} options={[...(c.everyPrice ? [{ value: "", label: "Every price" }] : []), ...c.choices.map((x) => ({ value: x.id, label: x.label }))]} className="min-w-[180px] flex-1 sm:max-w-[280px]" />}
      </div>
      <p className="mt-2 text-[12.5px] leading-snug text-ink3">
        {mode === "margin" ? (c.targetIsToday && plan.target == null ? "Starts at today’s margin, because no target is set on the worksheet." : "The app finds the lowest price that holds it.") : mode === "price" ? "See what your own number leaves." : `${c.swap?.once ? "A smaller job" : eachService("Fewer at each visit")} at the price the customer asked for. They have to agree to it.`}
      </p>
      {!c.counter && <p className="mt-2 text-[13px] leading-snug text-warn">{c.counterReason}</p>}
    </Card>
  );
}
const cap = (s: string) => s.replace(/^./, (x) => x.toUpperCase());
