"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Lock, Plus, RotateCcw, Unlock, X } from "lucide-react";
import { DurationField } from "@/components/DurationField";
import { Rolling } from "@/components/motion";
import { useToast } from "@/components/shell/Toast";
import { Badge, Card, MoneyField, NumberField, Segmented, TextField } from "@/components/ui";
import { publishAssumptions } from "@/lib/db";
import { cloneAssumptions } from "@/lib/engine/assumptions";
import { areaMinutes, AREAS, DOOR, doorFault, doorRound, doorsOf, hourly, modeOf, QUICK_MINUTES, setDoors, TIMES, timesCents, timesFault, timesText } from "@/lib/engine/labor";
import { formatMinutes, formatMoney } from "@/lib/engine/money";
import { firstService, regularPrice, resolveRate, type PricePoint, type ProgramPricingResult } from "@/lib/engine/pricing";
import { nowISO } from "@/lib/ids";
import { compared, doorNoun, ensurePlan, entered, keepPrice, MODE_LABEL, setRate, setTimes, takeCalculated, workedOut } from "@/lib/quote/labor";
import { correct } from "@/lib/quote/understood";
import type { AssumptionVersion, Cents, CommonAreas, LaborPlan, PriceMode, Proposal, ServiceProgram } from "@/lib/types";
import type { StepProps } from "./types";

type Change = (fn: (p: Proposal, pr: ServiceProgram) => void) => void;
interface Props {
  p: Proposal;
  pr: ServiceProgram;
  r: ProgramPricingResult;
  change: Change;
  /** The standards that new proposals start with now. */
  active?: AssumptionVersion;
}

export const OPEN_WORDS: Record<NonNullable<PricePoint["needs"]>, string> = { time: "Enter service time", doors: "Enter doors serviced", areas: "Enter common area time", price: "Enter a price", regular: "After the regular price", base: "Choose what it is based on", initial: "Not decided" };
const once = (pr: ServiceProgram) => pr.chargeType === "one_time";
const today = () => new Date().toISOString().slice(0, 10);

/** What the customer pays for one service, or the words for why there is no price yet. */
function BigPrice({ cents, words, label, sub, badge }: { cents: Cents | null; words?: string | null; label: ReactNode; sub?: ReactNode; badge?: ReactNode }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">{label}</span>
        {badge}
      </div>
      <div className={clsx("mt-1 font-display font-bold", cents == null || words ? "text-[26px] leading-[42px] text-ink2" : "num text-[42px] leading-none")} data-testid="price-per-service">
        {words ?? (cents == null ? null : <Rolling value={cents} format={(c) => formatMoney(c)} />)}
      </div>
      {sub && <p className="mt-1.5 text-[13px] leading-snug text-ink3">{sub}</p>}
    </div>
  );
}

/** Two prices for one service: the rep's own and the calculated one. Only a tap changes anything. */
export function PriceChoice({ p, pr, r, change }: Omit<Props, "active">) {
  const c = compared(p, pr, r);
  if (!c) return null;
  const more = c.difference > 0;
  const per = c.per === "month" ? " per month" : "";
  return (
    <div className={clsx("rounded-xl border px-3.5 py-3", c.kept ? "hairline" : "border-warn/40 bg-warn/[0.07]")} data-testid="price-choice">
      <p className="text-[13.5px] leading-snug">
        <span className="text-ink2">{workedOut(p, pr).replace(/^./, (x) => x.toUpperCase())} comes to </span>
        <b className="num">{formatMoney(c.calculated)}</b>
        <span className="text-ink2">
          , {formatMoney(Math.abs(c.difference))} {more ? "more" : "less"} than {pr.labor?.offered && !pr.pricing.recurringOverride && !once(pr) ? "the earlier estimate" : `your price${per}`}.
        </span>
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {c.kept ? <span className="text-[13px] text-ink3">You kept {formatMoney(c.own)}{per}.</span> : (
          <button type="button" className="btn-secondary btn-sm" onClick={() => change(keepPrice)}>
            Keep {pr.labor?.offered && !pr.pricing.recurringOverride && !once(pr) ? "this price" : "my price"}
          </button>
        )}
        <button type="button" className="btn-secondary btn-sm" onClick={() => change(takeCalculated)}>
          Use calculated price ({more ? "+" : "−"}
          {formatMoney(Math.abs(c.difference))})
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── The rate ─────────────────────────

function Rate({ p, pr, change, active }: Omit<Props, "r">) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const plan = pr.labor;
  const usual = active?.assumptions.laborRateCentsPerHour;
  const rate = plan || !usual ? resolveRate(p, pr) : { cents: p.assumptions.sampleRate ? usual : resolveRate(p).cents, source: "default" as const };
  const own = rate.source === "proposal_override";
  const base = p.customer.laborRateOverrideCents ?? p.assumptions.laborRateCentsPerHour;
  const changed = own && rate.cents !== base;
  const set = (cents: Cents | null) => change((d, x) => setRate(d, x, cents, usual));
  const remember = async () => {
    if (!active) return;
    setSaving(true);
    try {
      const { sampleRate: _s, ...next } = cloneAssumptions(active.assumptions);
      void _s;
      const v = await publishAssumptions({ ...next, laborRateCentsPerHour: rate.cents }, `Hourly sell rate ${formatMoney(rate.cents)}`, today());
      // This proposal has the rate already. From now on it is simply its default.
      change((d, x) => {
        if (x.labor?.rateCents != null) return;
        d.assumptions = { ...d.assumptions, laborRateCentsPerHour: rate.cents };
        delete d.assumptions.sampleRate;
        d.laborRateOverrideCents = null;
        if (d.assumptionsVersionId === active.id) d.assumptionsVersionId = v.id;
      });
      toast(`New proposals start at ${formatMoney(rate.cents)} an hour. The ones you have keep theirs.`, "ok");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <MoneyField
        label={
          <span className="flex items-center gap-1.5">
            Hourly sell rate {changed && <Badge tone="warn">This proposal only</Badge>}
          </span>
        }
        cents={rate.cents}
        onChange={(c) => set(c === base && !pr.labor?.offered ? null : c)}
      />
      <div className="mt-1 flex min-h-[20px] flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-snug text-ink3">
        {changed ? (
          <>
            <button type="button" className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-ink2 hover:text-ink" onClick={() => set(null)}>
              <RotateCcw size={12} aria-hidden /> Reset to {formatMoney(base)}
            </button>
            {active && rate.cents !== usual && (
              <button type="button" className="inline-flex min-h-[32px] items-center font-semibold text-ink2 hover:text-ink" disabled={saving} onClick={() => void remember()}>
                Save as my default
              </button>
            )}
          </>
        ) : (
          <span>{rate.source === "customer_override" ? "This customer’s own rate." : own ? "For this service." : "Your default. A change here is for this proposal only."}</span>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── By the hour ─────────────────────────

export function QuickTimes({ value, options, onPick }: { value: number | null; options: readonly number[]; onPick: (minutes: number) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Quick times">
      {options.map((m) => (
        <button key={m} type="button" aria-pressed={value === m} className={clsx("chip", value === m && "chip-on")} onClick={() => onPick(m)}>
          {m === 90 ? "90 min" : formatMinutes(m).replace(/^1 hr$/, "1 hour").replace(/^2 hr$/, "2 hours")}
        </button>
      ))}
    </div>
  );
}

function Hourly({ p, pr, change, active }: Omit<Props, "r">) {
  const minutes = pr.labor?.minutes ?? null;
  const usual = active?.assumptions.laborRateCentsPerHour;
  const set = (v: number | null) => change((d, x) => void (ensurePlan(d, x, usual).minutes = v));
  return (
    <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
      <div className="space-y-2.5">
        <DurationField large label={once(pr) ? "Time for the job" : "Time per service"} name={once(pr) ? "Time for the job" : "Time per service"} minutes={minutes} onChange={set} />
        <QuickTimes value={minutes} options={QUICK_MINUTES} onPick={set} />
      </div>
      <Rate p={p} pr={pr} change={change} active={active} />
      <p className="text-[12.5px] leading-snug text-ink3 sm:col-span-2">All billable time together, however many people come. Devices, square footage and travel add nothing.</p>
    </div>
  );
}

// ───────────────────────── By the door ─────────────────────────

/** A price per door outside the range stays visible with the reason. It is never used and never changed to fit. */
function DoorPrice({ cents, onChange }: { cents: Cents; onChange: (c: Cents) => void }) {
  const [typed, setTyped] = useState<Cents | null>(cents);
  const fault = doorFault(typed);
  useEffect(() => setTyped(cents), [cents]);
  return (
    <div>
      <MoneyField
        label="Price per door"
        cents={typed}
        onChange={(c) => {
          setTyped(c);
          if (!doorFault(c)) onChange(c!);
        }}
      />
      {fault ? (
        <p role="alert" className="mt-1 text-[12.5px] leading-snug text-red">
          {fault} The price still uses {formatMoney(cents)}.
        </p>
      ) : (
        <p className="mt-1 text-[12px] text-ink3">
          {formatMoney(DOOR.min)} to {formatMoney(DOOR.max)}
        </p>
      )}
    </div>
  );
}

function Areas({ plan, rate, onChange }: { plan: LaborPlan; rate: Cents; onChange: (fn: (a: CommonAreas) => CommonAreas) => void }) {
  const [other, setOther] = useState("");
  const a = plan.areas;
  const all = [...AREAS.filter((x) => !a.list.includes(x)), ...a.list];
  const names = [...new Set([...AREAS, ...all])];
  const toggle = (x: string) => onChange((v) => ({ ...v, list: v.list.includes(x) ? v.list.filter((y) => y !== x) : [...v.list, x] }));
  const add = () => {
    const name = other.trim().replace(/^./, (c) => c.toUpperCase());
    if (name) onChange((v) => ({ ...v, list: [...new Set([...v.list, name])] }));
    setOther("");
  };
  const minutes = areaMinutes(a);
  const how = a.free ?? a.by;
  return (
    <div className="space-y-3">
      <div>
        <span className="field-label">Common areas in this service</span>
        <div className="flex flex-wrap gap-2">
          {names.map((x) => {
            const on = a.list.includes(x);
            return (
              <button key={x} type="button" aria-pressed={on} className={clsx("chip", on && "chip-on")} onClick={() => toggle(x)}>
                {x}
                {on && !(AREAS as readonly string[]).includes(x) && <X size={13} aria-hidden className="ml-1 inline" />}
              </button>
            );
          })}
        </div>
        <form
          className="mt-2 flex max-w-[320px] items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <TextField label={<span className="sr-only">Another area</span>} value={other} onChange={setOther} placeholder="Another area" className="flex-1" />
          <button type="submit" className="btn-secondary btn-sm mb-1" disabled={!other.trim()}>
            <Plus size={14} aria-hidden /> Add
          </button>
        </form>
      </div>
      {a.list.length > 0 && (
        <>
          <Segmented
            size="sm"
            className="max-w-[520px]"
            value={how}
            onChange={(v) => onChange((x) => (v === "total" || v === "each" ? { ...x, by: v, free: undefined } : { ...x, free: v }))}
            options={[
              { value: "total", label: "One time for all" },
              { value: "each", label: "Each area" },
              { value: "included", label: "Included" },
              { value: "no_charge", label: "No charge" },
            ]}
          />
          {how === "total" && (
            <div className="space-y-2.5 sm:max-w-[360px]">
              <DurationField label="Common area time, all together" name="Common area time" minutes={a.minutes} onChange={(m) => onChange((x) => ({ ...x, minutes: m }))} hint={minutes ? `${formatMinutes(minutes)} at ${formatMoney(rate)} an hour is ${formatMoney(hourly(minutes, rate).cents)}` : "Enter the time, or choose Included or No charge."} />
              <QuickTimes value={a.minutes} options={[10, 15, 30]} onPick={(m) => onChange((x) => ({ ...x, minutes: m }))} />
            </div>
          )}
          {how === "each" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {a.list.map((x) => (
                <DurationField key={x} label={x} name={x} minutes={a.each?.[x] ?? null} onChange={(m) => onChange((v) => ({ ...v, each: { ...v.each, [x]: m } }))} />
              ))}
              <p className="text-[12.5px] text-ink3 sm:col-span-2">{minutes == null ? "Every area you selected needs a time." : `${formatMinutes(minutes)} together, ${formatMoney(hourly(minutes, rate).cents)}`}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Doors({ p, pr, change, active }: Omit<Props, "r">) {
  const usual = active?.assumptions.laborRateCentsPerHour;
  const plan = pr.labor ?? null;
  const rate = resolveRate(p, pr).cents;
  const doors = doorsOf(pr);
  const uneven = (plan?.doors?.length ?? 0) > 1;
  const [turns, setTurns] = useState(uneven);
  const [list, setList] = useState(uneven ? plan!.doors!.join(", ") : "");
  const total = p.property.apartmentCount;
  const round = doorRound(pr, total);
  const noun = doorNoun(p);
  const tooMany = total != null && !!doors?.some((n) => n > total);
  const set = (fn: (x: LaborPlan, d: Proposal, y: ServiceProgram) => void) => change((d, x) => fn(ensurePlan(d, x, usual), d, x));
  const type = (v: string) => {
    setList(v);
    const n = (v.match(/\d+/g) ?? []).map(Number);
    if (n.length) set((_, __, x) => setDoors(x, n));
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <NumberField label="Total units" value={total} allowNull onChange={(v) => change((d) => void (d.property.apartmentCount = v == null ? null : Math.round(v)))} />
        {turns ? (
          <TextField label="Doors at each service, in order" value={list} onChange={type} placeholder="40, 40, 25" inputMode="text" className="col-span-2 sm:col-span-1" />
        ) : (
          <NumberField label="Doors serviced this service" value={pr.apartmentsPerVisit} allowNull onChange={(v) => set((_, __, x) => setDoors(x, v == null ? null : [Math.round(v)]))} />
        )}
        <DoorPrice cents={plan?.doorCents ?? DOOR.usual} onChange={(c) => set((x) => void (x.doorCents = c))} />
      </div>
      <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12.5px] leading-snug text-ink3">
        <span>
          {tooMany ? <span className="text-red">That is more than the {total!.toLocaleString("en-US")} units on site.</span> : round ? (round.services > 1 ? `The price covers the doors that are serviced. All ${total!.toLocaleString("en-US")} ${noun} are reached ${round.text}.` : `All ${total!.toLocaleString("en-US")} ${noun} at every service.`) : "The price covers only the doors that are serviced."}
        </span>
        {!once(pr) && (
          <button
            type="button"
            className="min-h-[32px] font-semibold text-ink2 hover:text-ink"
            onClick={() => {
              if (turns) set((_, __, x) => setDoors(x, doors?.length ? [doors[0]] : null));
              else setList(doors?.length ? `${doors[0]}` : "");
              setTurns(!turns);
            }}
          >
            {turns ? "The same number every time" : "Different numbers at each service"}
          </button>
        )}
      </div>
      <Areas plan={plan ?? { minutes: null, doorCents: DOOR.usual, areas: { list: [], by: "total", minutes: null } }} rate={rate} onChange={(fn) => set((x) => void (x.areas = fn(x.areas)))} />
      {plan?.areas.list.length && !plan.areas.free ? (
        <div className="sm:max-w-[260px]">
          <Rate p={p} pr={pr} change={change} active={active} />
        </div>
      ) : null}
      <p className="text-[12.5px] leading-snug text-ink3">The work in the {noun} is part of the price per door. Only the common area time is added.</p>
    </div>
  );
}

// ───────────────────────── The card ─────────────────────────

/** The rep decides how long it takes or how many doors it covers, and the price is there at once. */
export function LaborCard({ p, pr, r, change, active }: Props) {
  const mode: PriceMode = pr.labor?.mode ?? (pr.labor ? modeOf(p, pr) : "fixed");
  const usual = active?.assumptions.laborRateCentsPerHour;
  const older = !pr.labor || !!pr.labor.offered;
  const point = once(pr) ? r.initial : r.recurring!;
  const own = once(pr) ? pr.pricing.initialOverride : pr.pricing.recurringOverride;
  const monthly = own?.basis === "month";
  const calc = pr.labor ? entered(p, pr) : null;
  const choose = (m: PriceMode) => change((d, x) => void (ensurePlan(d, x, usual).mode = m));
  const setOwn = (cents: Cents | null) => change((_, x) => void (x.pricing[once(x) ? "initialOverride" : "recurringOverride"] = cents == null ? null : { cents, locked: true, lockedAt: nowISO(), note: "Set by you.", ...(monthly ? { basis: "month" as const } : {}) }));
  const lock = () => change((_, x) => {
    const o = x.pricing[once(x) ? "initialOverride" : "recurringOverride"];
    if (o) Object.assign(o, { locked: !o.locked, lockedAt: o.locked ? null : nowISO() });
  });
  const cents = monthly ? own.cents : point.finalCents;
  const words = own?.included ? "Included" : cents == null ? OPEN_WORDS[point.needs ?? "price"] : own && cents === 0 ? "No charge" : null;
  const label = once(pr) ? "Price for the job" : monthly ? "Price per month" : "Price per service";
  const steps = point.steps;
  return (
    <Card hud className="space-y-4">
      <div>
        <Segmented
          value={mode}
          onChange={choose}
          options={(["hourly", "doors", "fixed"] as const).map((m) => ({
            value: m,
            label:
              m === "doors" ? (
                <>
                  <span className="sm:hidden">Per door</span>
                  <span className="hidden sm:inline">{MODE_LABEL.doors}</span>
                </>
              ) : (
                MODE_LABEL[m]
              ),
          }))}
        />
        {!pr.labor?.mode && !older && <p className="mt-1.5 text-[12px] text-ink3">Suggested for this account. Your choice stays with this service.</p>}
        {older && <p className="mt-1.5 text-[12.5px] leading-snug text-ink3">This quote already has its price. What you enter here is shown next to it and changes nothing until you take it.</p>}
      </div>

      {mode === "hourly" && <Hourly p={p} pr={pr} change={change} active={active} />}
      {mode === "doors" && <Doors p={p} pr={pr} change={change} active={active} />}
      {mode === "fixed" && (
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,260px)_auto]">
          <MoneyField label={label} cents={own?.included ? null : (own?.cents ?? null)} placeholder={own?.included ? "Included" : "0.00"} onChange={setOwn} />
          {own && !own.included && (
            <button type="button" className={clsx("btn justify-self-start", own.locked ? "btn-secondary" : "bg-ok/15 text-ok hover:bg-ok/25")} onClick={lock}>
              {own.locked ? <Unlock size={16} aria-hidden /> : <Lock size={16} aria-hidden />} {own.locked ? "Unlock" : "Lock"}
            </button>
          )}
        </div>
      )}

      <div className="border-t hairline pt-4" aria-live="polite">
        <BigPrice
          label={label}
          cents={cents}
          words={words}
          badge={own?.locked ? <Badge tone="ok"><Lock size={11} aria-hidden /> Your price</Badge> : own && !own.included ? <Badge tone="warn">Your price</Badge> : undefined}
          sub={
            steps ? undefined : own ? (own.included ? "Part of another price." : monthly && point.finalCents != null ? `About ${formatMoney(point.finalCents)} for one service.` : undefined) : cents == null ? (mode === "fixed" ? "Type your price above." : undefined) : older ? "From the earlier estimate." : workedOut(p, pr)
          }
        />
        {steps && (
          <ul className="mt-2 divide-hair text-[14px]" data-testid="price-steps">
            {steps.map((x, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="text-ink2">
                  Service {i + 1} of {steps.length}, {x.doors.toLocaleString("en-US")} doors
                </span>
                <b className="num">{formatMoney(x.cents)}</b>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 empty:hidden">
          <PriceChoice p={p} pr={pr} r={r} change={change} />
        </div>
        {older && pr.labor && mode !== "fixed" && calc?.cents == null && calc?.needs && <p className="mt-2 text-[13px] text-ink3">{OPEN_WORDS[calc.needs]} to see what it would come to.</p>}
        {!older && own && !own.included && calc?.cents == null && mode !== "fixed" && calc?.needs && <p className="mt-2 text-[13px] text-ink3">Your price stays. {OPEN_WORDS[calc.needs]} to compare.</p>}
      </div>
    </Card>
  );
}

// ───────────────────────── The initial service ─────────────────────────

const Figure = ({ label, value, strong, sub }: { label: string; value: ReactNode; strong?: boolean; sub?: string }) => (
  <div className="min-w-0">
    <div className="text-[12.5px] leading-snug text-ink3">{label}</div>
    <div className={clsx("num mt-0.5 font-display font-bold leading-tight", strong ? "text-[22px]" : "text-[18px]")}>{value}</div>
    {sub && <div className="mt-0.5 text-[12px] leading-snug text-ink3">{sub}</div>}
  </div>
);

/** Initial service, one-time equipment, the first service together, and every service after it. */
export function FirstFigures({ pr, r }: { pr: ServiceProgram; r: ProgramPricingResult }) {
  const f = firstService(r, pr);
  if (!f) {
    // A one-time job is billed once, with its equipment.
    const equipment = r.equipment.totalCents + r.charges.filter((c) => c.kind === "equipment").reduce((n, c) => n + c.cents, 0);
    const other = r.charges.filter((c) => c.kind !== "equipment").reduce((n, c) => n + c.cents, 0);
    if (!equipment && !other) return null;
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-4" data-testid="first-figures">
        <Figure label="Price for the job" value={r.initial.finalCents == null ? OPEN_WORDS[r.initial.needs ?? "price"] : formatMoney(r.initial.finalCents)} />
        {equipment > 0 && <Figure label="One-time equipment" value={formatMoney(equipment)} />}
        {other > 0 && <Figure label="Other one-time charges" value={formatMoney(other)} />}
        <Figure strong label="Total, once" value={r.initial.finalCents == null ? "Open" : formatMoney(r.initial.finalCents + equipment + other)} />
      </div>
    );
  }
  const own = pr.pricing.initialOverride;
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-4" data-testid="first-figures">
      <Figure label="Initial service" value={f.initial == null ? OPEN_WORDS[r.initial.needs ?? "initial"] : f.regular ? "No charge" : formatMoney(f.initial)} sub={r.initial.basis === "times" ? `${timesText(pr.pricing.initialTimes!.times)} the regular price` : r.initial.basis === "estimate" ? "From the earlier estimate" : own?.assumed ? "Nobody mentioned one" : undefined} />
      <Figure label="One-time equipment" value={formatMoney(f.equipment)} />
      {f.other > 0 && <Figure label="Other one-time charges" value={formatMoney(f.other)} />}
      <Figure strong label="First service total" value={f.total == null ? "Open" : formatMoney(f.total)} />
      <Figure label="Ongoing price per service" value={r.recurring?.steps ? r.recurring.steps.map((x) => formatMoney(x.cents)).join(", ") : f.ongoing == null ? (pr.pricing.recurringOverride?.basis === "month" ? `${formatMoney(pr.pricing.recurringOverride.cents)} a month` : "Open") : formatMoney(f.ongoing)} />
    </div>
  );
}

type Other = "amount" | "zero" | "included" | "waived";

/** The first service in one tap: a multiple of the regular price, an amount, or none. */
export function InitialService({ p, pr, r, change }: Omit<Props, "active">) {
  const rule = pr.pricing.initialTimes ?? null;
  const own = pr.pricing.initialOverride;
  const base = regularPrice(pr, r.recurring) ?? rule?.baseCents ?? null;
  const settled = r.recurring?.confirmed ?? false;
  const active = r.initial.basis === "times" || r.initial.needs === "base" || r.initial.needs === "regular" ? (rule?.times ?? null) : null;
  const quick = active != null && (TIMES.quick as readonly number[]).includes(active);
  const [custom, setCustom] = useState(active != null && !quick);
  const [typed, setTyped] = useState<number | null>(active != null && !quick ? active : TIMES.usual);
  const [amount, setAmount] = useState(false);
  const fault = custom ? timesFault(typed) : null;
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active != null && (TIMES.quick as readonly number[]).includes(active) && !custom) setTyped(active);
  }, [active, custom]);
  const clear = regularPrice(pr, r.recurring) == null && !!r.recurring && (r.recurring.finalCents != null || !!r.recurring.steps);
  const pick = (times: number) => change((d, x) => void setTimes(d, x, times));
  const set = (cents: Cents, state?: "zero" | "waived" | "included") => change((d, x) => correct(d, { programId: x.id }, { edit: "setup", cents, ...(state ? { state } : {}) }));
  const fee = (p.terms ?? []).find((t) => t.kind === "initial_fee" && (t.programId === pr.id || t.programId == null));
  const other: Other | null = !own ? (amount ? "amount" : null) : own.cents > 0 ? "amount" : amount ? "amount" : own.assumed ? null : fee?.state === "waived" ? "waived" : fee?.state === "included" ? "included" : "zero";
  if (once(pr)) return null;
  const button = (key: string, on: boolean, top: string, bottom: string, press: () => void) => (
    <button key={key} type="button" aria-pressed={on} disabled={!settled && rule?.baseCents == null} onClick={press} className={clsx("min-h-[60px] rounded-xl border px-2 py-2 text-center transition disabled:opacity-50", on ? "border-red bg-red/10" : "hairline bg-surface2 hover:bg-surface3")}>
      <span className="block font-display text-[19px] font-bold leading-tight">{top}</span>
      <span className="num block text-[13px] text-ink2">{bottom}</span>
    </button>
  );
  return (
    <Card className="space-y-4">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[15.5px] font-semibold">Initial service</h3>
          {r.initial.finalCents ? <span className="num text-[15px] font-semibold">{formatMoney(r.initial.finalCents)}</span> : null}
        </div>
        <p className="mt-0.5 text-[12.5px] leading-snug text-ink3">The whole price of the first service, common areas included. Equipment comes on top, once.</p>
      </div>

      {clear && (
        <div className="space-y-2.5 rounded-xl border hairline bg-surface2/50 p-3.5">
          <p className="text-[13.5px] leading-snug text-ink2">{r.recurring?.steps ? "The services of this rotation have different prices." : "The monthly price is for several services."} Say what one regular service costs, and the multiple is worked out from it. Or enter the initial price itself.</p>
          <div className="flex flex-wrap items-end gap-2.5">
            <MoneyField label="One regular service" cents={rule?.baseCents ?? null} onChange={(c) => change((d, x) => void setTimes(d, x, rule?.times ?? TIMES.usual, c))} className="w-[170px]" />
            {r.recurring?.steps?.map((x, i) => (
              <button key={i} type="button" className="btn-secondary btn-sm mb-1" onClick={() => change((d, y) => void setTimes(d, y, rule?.times ?? TIMES.usual, x.cents))}>
                Service {i + 1}, {formatMoney(x.cents)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Initial service as a multiple of the regular price">
        {TIMES.quick.map((n) => button(String(n), active === n && !custom && !other, `${n}×`, base == null ? "—" : formatMoney(timesCents(n, base)), () => {
          setCustom(false);
          setAmount(false);
          pick(n);
        }))}
        {button("custom", custom && !other, "Custom", custom && !fault && base != null && typed != null ? formatMoney(timesCents(typed, base)) : "from 2×", () => {
          setCustom(true);
          setAmount(false);
          setTyped(active ?? TIMES.usual);
          if (active == null) pick(TIMES.usual);
          setTimeout(() => field.current?.querySelector("input")?.focus(), 0);
        })}
      </div>
      {custom && !other && (
        <div ref={field} className="max-w-[260px]">
          <NumberField
            label="Times the regular price"
            decimal
            allowNull
            step={0.25}
            value={typed}
            suffix="×"
            onChange={(v) => {
              setTyped(v);
              if (!timesFault(v)) pick(v!);
            }}
          />
          {fault && (
            <p role="alert" className="mt-1 text-[12.5px] leading-snug text-red">
              {fault} {active != null && !timesFault(active) ? `It stays at ${timesText(active)}.` : ""}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Other ways to price the initial service">
        {([["amount", "My own amount"], ["zero", "No charge"], ["included", "Included"], ["waived", "Waived"]] as [Other, string][]).map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={other === key}
            className={clsx("chip", other === key && "chip-on")}
            onClick={() => {
              setCustom(false);
              setAmount(key === "amount");
              if (key !== "amount") set(0, key);
            }}
          >
            {text}
          </button>
        ))}
      </div>
      {other === "amount" && <MoneyField label="Price of the initial service" cents={own && own.cents > 0 ? own.cents : null} onChange={(c) => c != null && c > 0 && set(c)} className="max-w-[260px]" />}
      {own?.assumed && !own.cents && !amount && <p className="text-[12.5px] leading-snug text-ink3">Nobody mentioned an initial charge, so none is in the proposal.</p>}
      {!settled && base == null && !clear && <p className="text-[12.5px] leading-snug text-ink3">The amounts are here as soon as the regular price is.</p>}

      <div className="border-t hairline pt-4">
        <FirstFigures pr={pr} r={r} />
      </div>
    </Card>
  );
}

/** The labor and pricing of one service, as the Labor step shows them. */
export function LaborEntry({ props, idx, active }: { props: StepProps; idx: number; active?: AssumptionVersion }) {
  const { proposal: p, pricing } = props;
  const pr = p.programs[idx];
  const r = pricing[idx];
  const change: Change = (fn) => props.update((d) => fn(d, d.programs[idx]));
  return (
    <div className="space-y-4">
      <LaborCard key={pr.id} p={p} pr={pr} r={r} change={change} active={active} />
      {once(pr) ? r.equipment.totalCents > 0 || r.charges.length > 0 ? <Card><FirstFigures pr={pr} r={r} /></Card> : null : <InitialService key={`first-${pr.id}`} p={p} pr={pr} r={r} change={change} />}
    </div>
  );
}
