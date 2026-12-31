"use client";

import { perService } from "@/lib/desktop/scope";
import { Collapse, Rolling } from "@/components/motion";
import { useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, ChevronDown, Lock, Plus, Scale, Trash2, TrendingUp, Unlock } from "lucide-react";
import clsx from "clsx";
import { Badge, Callout, Card, MoneyField, More, NumberField, Row, SectionTitle, TextField, Toggle } from "@/components/ui";
import { formatMinutes, formatMoney, laborCents } from "@/lib/engine/money";
import { explainPricing, relevantHistorical } from "@/lib/engine/explain";
import { db } from "@/lib/db";
import { newCharge, openQuestion } from "@/lib/quote/understood";
import { nowISO } from "@/lib/ids";
import type { PricePoint } from "@/lib/engine/pricing";
import { baseRate, setRate, workedOut } from "@/lib/quote/labor";
import { planOf } from "@/lib/engine/labor";
import type { PriceOverride } from "@/lib/types";
import { ProgramTabs } from "./ProgramTabs";
import { InitialService, OPEN_WORDS, PriceChoice } from "./LaborCard";
import { prog, type StepProps } from "./types";

/** "Equipment", "New equipment": counted with the equipment, once and never as part of a multiple. */
const EQUIPMENT = /\bequipment\b/i;
const RATE_FROM = { proposal_override: "Set for this proposal.", customer_override: "This customer has its own rate.", default: "Your usual rate." };

/** One price: what the customer pays, a field to change it, and behind one tap how the app got there. */
function PricePanel({ title, none, point, override, onOverride, rate, from, choice, onWork }: { title: string; none: string; point: PricePoint; override: PriceOverride | null; onOverride: (o: PriceOverride | null) => void; rate: number; /** Worked out from what the rep entered: "1 hr 30 min at $240.00 an hour". Absent on an older quote. */ from?: string; choice?: ReactNode; /** Opens the step where the time or the doors are entered. */ onWork?: { label: string; go: () => void } }) {
  const [open, setOpen] = useState(false);
  const locked = !!override?.locked;
  const monthly = override?.basis === "month";
  // A monthly price stays a monthly price: it is shown, typed and kept that way.
  const cents = monthly ? override.cents : point.finalCents;
  const planned = from != null;
  const words = override?.included ? "Included" : cents == null ? OPEN_WORDS[point.needs ?? "price"] : cents === 0 ? none : null;
  return (
    <Card className={clsx("space-y-3", locked && "border-ok/30")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{title}</div>
          <div className={clsx("mt-1 font-display font-bold", words ? "text-[26px] leading-[34px]" : "num text-[34px] leading-none")}>{words ?? <Rolling value={cents!} format={(c) => formatMoney(c)} />}</div>
          <div className="mt-1 text-[12.5px] text-ink3">
            {override?.included ? "Part of another price" : override ? "Your price" : planned ? (cents == null ? "Type your price here, or enter it in the Labor step." : `From ${from}`) : "Suggested from the time on site"}
            {monthly && !words && `, about ${formatMoney(point.finalCents)} a service`}
          </div>
        </div>
        {locked ? (
          <Badge tone="ok">
            <Lock size={11} /> Locked
          </Badge>
        ) : override ? (
          <Badge tone="warn">Yours</Badge>
        ) : planned ? null : (
          <Badge>Suggested</Badge>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <MoneyField
          label={monthly ? "Your price a month" : "Your price"}
          cents={override?.included ? null : (override?.cents ?? null)}
          placeholder={override?.included ? "Included" : point.finalCents == null ? "0.00" : (point.finalCents / 100).toFixed(2)}
          onChange={(c) => onOverride(c == null ? null : { cents: c, locked: false, lockedAt: null, note: override?.note ?? "", ...(monthly ? { basis: "month" as const } : {}) })}
        />
        {override && (
          <button className={clsx("btn mb-px", locked ? "btn-secondary" : "bg-ok/15 text-ok hover:bg-ok/25")} onClick={() => onOverride({ ...override, locked: !locked, lockedAt: !locked ? nowISO() : null })}>
            {locked ? <Unlock size={16} /> : <Lock size={16} />} {locked ? "Unlock" : "Lock"}
          </button>
        )}
      </div>
      {choice}
      {planned && onWork && (
        <button type="button" className="btn-ghost btn-sm -ml-2" onClick={onWork.go}>
          {onWork.label}
        </button>
      )}
      <div className={clsx("-mb-1", (planned || point.calculatedCents == null) && "hidden")}>
        <button className="flex min-h-[40px] w-full items-center justify-between gap-3 text-left text-[13.5px] font-medium text-ink2" aria-expanded={open} onClick={() => setOpen(!open)}>
          {override ? "The earlier estimate" : `How the app gets to ${formatMoney(point.calculatedCents)}`}
          <ChevronDown size={16} className={clsx("chev shrink-0 text-ink3", open && "chev-open")} />
        </button>
        <Collapse open={open}>
          <div className="space-y-3 pb-1 pt-1">
            <div className="space-y-1.5 rounded-xl bg-surface2 p-3">
              {point.components.map((c, i) => (
                <div key={i}>
                  <div className="flex justify-between text-[13px]">
                    <span>{c.label}</span>
                    <span className="num">{formatMoney(c.cents)}</span>
                  </div>
                  <div className="num font-mono text-[11.5px] text-ink3">{c.formula}</div>
                </div>
              ))}
              <div className="flex justify-between border-t hairline pt-1.5 text-[13px] font-semibold">
                <span>Suggested</span>
                <span className="num">{formatMoney(point.calculatedCents)}</span>
              </div>
            </div>
            <div className="divide-hair rounded-xl border hairline px-3">
              {point.overrideCents != null && !override?.included && (
                <>
                  <Row label={monthly ? `Your price, ${perService()}` : "Your price"} value={formatMoney(point.overrideCents)} />
                  <Row label="Difference" value={<span className={point.differenceCents! < 0 ? "text-warn" : "text-ok"}>{`${point.differenceCents! >= 0 ? "+" : ""}${formatMoney(point.differenceCents)}`}</span>} />
                </>
              )}
              <Row
                label="What an hour of work brings in"
                value={point.effectiveHourlyYieldCents != null ? <span className={point.belowTarget ? "text-warn" : ""}>{formatMoney(point.effectiveHourlyYieldCents)}/hr</span> : "None"}
                sub={`Your rate is ${formatMoney(rate)}/hr. ${(point.technicianMinutes / 60).toFixed(2)} technician hours.`}
              />
            </div>
            {locked && <p className="text-[12.5px] text-ink3">A locked price never changes when the scope, the wording or a setting changes. This estimate is only there to look up.</p>}
          </div>
        </Collapse>
      </div>
    </Card>
  );
}

export function StepPricing(props: StepProps) {
  const { proposal: p, update, pricing, programIdx } = props;
  const pr = prog(p, programIdx);
  const idx = p.programs.indexOf(pr);
  const r = pricing[idx];
  /** The rep's rate of today. A proposal from before they saved one started at another. */
  const usual = useLiveQuery(async () => {
    const s = await db().settings.get("settings");
    return s ? (await db().assumptionVersions.get(s.activeAssumptionsVersionId))?.assumptions.laborRateCentsPerHour : undefined;
  }, []);
  const early = !!r.plan && r.rateSource === "default" && usual != null && baseRate(p, usual) !== r.rateCentsPerHour;
  const alone = !!r.plan && (pr.labor?.rateCents != null || p.programs.some((x) => !planOf(x)));
  const set = (fn: (x: typeof pr) => void) => update((d) => fn(d.programs[idx]));
  const historical = useLiveQuery(() => db().historical.toArray(), []);
  const [whatIf, setWhatIf] = useState<number | null>(null);
  const hist = historical ? relevantHistorical(historical, p, pr) : [];
  const explanation = explainPricing(p, pr, r);
  const change = (fn: (d: typeof p, x: typeof pr) => void) => update((d) => fn(d, d.programs[idx]));
  const planned = r.plan ? { from: workedOut(p, pr), onWork: { label: `${(r.recurring ?? r.initial).calculatedCents == null ? "Enter" : "Change"} the ${r.plan.mode === "doors" ? "doors" : "time"}`, go: () => props.goStep(4) }, choice: <PriceChoice p={p} pr={pr} r={r} change={change} /> } : pr.labor ? { choice: <PriceChoice p={p} pr={pr} r={r} change={change} /> } : {};
  const extra = [...pr.pricing.additionalInitial.map((l, k) => ({ l, k, kind: "additionalInitial" as const })), ...pr.pricing.additionalRecurring.map((l, k) => ({ l, k, kind: "additionalRecurring" as const }))];

  return (
    <div className="space-y-5">
      <ProgramTabs {...props} allowAdd={false} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={() => props.goStep(8)}>
          <TrendingUp size={16} /> Check profitability
        </button>
        {!openQuestion(p)?.blocking && (
          <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={() => props.negotiate()}>
            <Scale size={16} /> Negotiate
          </button>
        )}
      </div>
      {r.advisories.map((a, i) => (
        <Callout key={i} tone="warn" title={<span className="flex items-center gap-1.5"><AlertTriangle size={14} /> Worth a look</span>}>
          {a}
        </Callout>
      ))}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {r.recurring?.steps && !pr.pricing.recurringOverride?.included ? (
          <Card className="space-y-2">
            <div className="eyebrow">Price {perService()}</div>
            {r.recurring.steps.map((x, i) => (
              <Row key={i} strong label={`Service ${i + 1} of ${r.recurring!.steps!.length}`} sub={`${x.doors.toLocaleString("en-US")} doors`} value={formatMoney(x.cents)} />
            ))}
            <p className="text-[12.5px] leading-snug text-ink3">From {workedOut(p, pr)}.</p>
            <button type="button" className="btn-ghost btn-sm -ml-2" onClick={() => props.goStep(4)}>
              Change the doors
            </button>
          </Card>
        ) : r.recurring && <PricePanel title={`Price ${pr.pricing.recurringOverride?.basis === "month" ? "per month" : perService()}`} none="No charge" point={r.recurring} override={pr.pricing.recurringOverride} onOverride={(o) => set((x) => void (x.pricing.recurringOverride = o))} rate={r.rateCentsPerHour} {...planned} />}
        {r.recurring && (r.plan || r.initial.basis === "times") ? (
          <InitialService key={pr.id} p={p} pr={pr} r={r} change={change} narrow />
        ) : (
          <PricePanel title={r.recurring ? "Initial service" : "Price for the job"} none={r.recurring ? "No initial charge" : "No charge"} point={r.initial} override={pr.pricing.initialOverride} onOverride={(o) => set((x) => void (x.pricing.initialOverride = o))} rate={r.rateCentsPerHour} {...(r.recurring ? {} : planned)} />
        )}
      </div>
      <p className="!mt-3 text-[12.5px] leading-snug text-ink3">The customer sees only the prices. The way there, the hours and your rate stay with you.</p>

      {r.billing?.method === "fixed_monthly" && r.billing.fixedMonthlyCents != null && pr.pricing.recurringOverride?.basis !== "month" && (
        <Card>
          <Row strong label="The customer pays each month" value={formatMoney(r.billing.fixedMonthlyCents)} sub={r.billing.formula} />
        </Card>
      )}

      {r.equipment.lines.length > 0 && (
        <div>
          <SectionTitle action={<button className="btn-ghost btn-sm" onClick={() => props.goStep(3)}>Change</button>}>Equipment</SectionTitle>
          <Card pad={false} className="divide-hair overflow-hidden">
            {r.equipment.lines.map((l) => (
              <div key={l.allocationId} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
                <div className="min-w-0">
                  <div className="font-medium">{l.name}</div>
                  <div className="num text-[12.5px] text-ink3">
                    {l.quantity} × {l.unitPriceCents != null ? formatMoney(l.unitPriceCents) : <span className="text-red">no price yet</span>}
                  </div>
                </div>
                <div className="num font-semibold">{l.totalCents != null ? formatMoney(l.totalCents) : "Open"}</div>
              </div>
            ))}
            {r.equipment.lines.length > 1 && (
              <div className="flex justify-between px-4 py-3 text-[14px] font-semibold">
                <span>Together</span>
                <span className="num">{formatMoney(r.equipment.totalCents)}</span>
              </div>
            )}
          </Card>
        </div>
      )}

      <div>
        <SectionTitle
          action={
            <div className="flex gap-1.5">
              <button className="btn-ghost btn-sm" onClick={() => set((x) => void x.pricing.additionalInitial.push(newCharge("", 0)))}>
                <Plus size={14} /> One time
              </button>
              {pr.chargeType === "recurring" && (
                <button className="btn-ghost btn-sm" onClick={() => set((x) => void x.pricing.additionalRecurring.push({ ...newCharge("", 0), basis: pr.pricing.recurringOverride?.basis === "month" ? "month" : "visit" }))}>
                  <Plus size={14} /> Repeating
                </button>
              )}
            </div>
          }
        >
          Other charges
        </SectionTitle>
        {!extra.length && <p className="text-[13px] leading-snug text-ink3">Nothing else is charged. Add a repair, a setup fee or an extra service here and it gets its own line.</p>}
        {extra.map(({ l, k, kind }) => {
          const every = kind === "additionalInitial" ? "One time" : l.basis === "month" ? "Each month" : perService().replace("per", "Each");
          return (
            <Card key={l.id} className="mb-2 space-y-3">
              <div className="grid grid-cols-[1fr_120px_auto] items-end gap-2">
                <TextField label={every} value={l.label} placeholder="Door sweeps, dock 4" onChange={(v) => set((x) => void Object.assign(x.pricing[kind][k], { label: v, ...(!l.kind || l.kind === "other" || l.kind === "equipment" ? { kind: EQUIPMENT.test(v) ? ("equipment" as const) : ("other" as const) } : {}) }))} />
                <MoneyField label="Amount" cents={l.amountCents || null} onChange={(c) => set((x) => void (x.pricing[kind][k].amountCents = c ?? 0))} />
                <button className="btn-ghost btn-sm mb-1" onClick={() => set((x) => void x.pricing[kind].splice(k, 1))} aria-label={`Remove ${l.label || "this charge"}`}>
                  <Trash2 size={15} />
                </button>
              </div>
              <Toggle checked={l.approved} onChange={(v) => set((x) => void (x.pricing[kind][k].approved = v))} label={<span className="text-[13px]">Part of this proposal</span>} description={l.approved && l.amountCents > 0 && !l.label.trim() ? "Give it a name, so the customer knows what it is." : undefined} />
            </Card>
          );
        })}
      </div>

      <More label="Rate, markup and discount" note={[`${formatMoney(r.rateCentsPerHour)}/hr`, pr.pricing.markupPct ? `${pr.pricing.markupPct}% markup` : "", pr.pricing.discountPct ? `${pr.pricing.discountPct}% discount` : "", pr.pricing.applyMinimumCharge && p.assumptions.minimumCharge.enabled ? "minimum charge on" : ""].filter(Boolean).join(", ")}>
        <div className="space-y-1">
          {/* Beside a service with an older price, the rate counts for this service alone. */}
          <MoneyField label={alone ? "Hourly sell rate for this service" : r.plan ? "Hourly sell rate for this proposal" : "Labor rate for this proposal"} hint={`${early ? `This proposal started at this rate. Your usual rate is ${formatMoney(usual!)} now.` : RATE_FROM[r.rateSource]} Leave blank to use your usual rate. A change in Settings never changes this proposal.`} cents={early ? r.rateCentsPerHour : alone ? (pr.labor!.rateCents ?? null) : p.laborRateOverrideCents} onChange={(c) => update((d) => {
            const x = d.programs.find((y) => y.id === pr.id)!;
            if (r.plan && c == null) return setRate(d, x, null, usual);
            if (alone) x.labor!.rateCents = c ?? undefined;
            else d.laborRateOverrideCents = c;
          })} placeholder={((r.plan ? r.rateCentsPerHour : p.assumptions.laborRateCentsPerHour) / 100).toFixed(2)} />
          <div className="grid grid-cols-2 gap-3 pt-2">
            <NumberField label="Markup" suffix="%" value={pr.pricing.markupPct} allowNull decimal onChange={(v) => set((x) => void (x.pricing.markupPct = v))} />
            <NumberField label="Discount" suffix="%" value={pr.pricing.discountPct} allowNull decimal max={100} onChange={(v) => set((x) => void (x.pricing.discountPct = v))} />
          </div>
          <p className="pt-1 text-[12.5px] leading-snug text-ink3">These change the {r.plan ? "calculated" : "suggested"} price only. A price you typed stays as it is.</p>
          <div className="divide-hair pt-2">
            <Toggle checked={pr.pricing.applyMinimumCharge} disabled={!p.assumptions.minimumCharge.enabled} onChange={(v) => set((x) => void (x.pricing.applyMinimumCharge = v))} label="Use your minimum charge" description={p.assumptions.minimumCharge.enabled ? `At least ${formatMoney(p.assumptions.minimumCharge.cents)}` : "You have not set a minimum. You can under Knowledge, Assumptions."} />
            <Toggle checked={pr.pricing.billExternalTravel} disabled={!pr.externalTravelMinutesOneWay} onChange={(v) => set((x) => void (x.pricing.billExternalTravel = v))} label="Charge for the drive to the site" description={pr.externalTravelMinutesOneWay ? "Off unless you turn it on." : "Enter the drive time in the Labor step first."} />
          </div>
        </div>
      </More>

      <More label="Totals over the contract" note={p.document.options.showContractTotals ? `Shown for ${p.document.options.contractMonths} months` : "Not shown to the customer"}>
        <div className="space-y-2">
          <Toggle checked={p.document.options.showContractTotals} onChange={(v) => update((d) => void (d.document.options.showContractTotals = v))} label="Show the total over the contract" description="Off unless you turn it on, for example because a bid asks for it." />
          {p.document.options.showContractTotals && (
            <>
              <NumberField label="Contract months" value={p.document.options.contractMonths} min={1} max={120} onChange={(v) => update((d) => void (d.document.options.contractMonths = v ?? 12))} />
              {r.contractTotal && <Row strong label="Total for the service" value={formatMoney(r.contractTotal.cents)} sub={r.contractTotal.formula} />}
            </>
          )}
        </div>
      </More>

      <More label="Why this price" note="In plain words, with a rate to try out">
        <div className="space-y-2 text-[14px] leading-relaxed text-ink2">
          {explanation.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
          <div className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-surface2 p-3">
            <MoneyField className="w-36" label="Try another rate" cents={whatIf} onChange={setWhatIf} placeholder={(r.rateCentsPerHour / 100).toFixed(2)} />
            {whatIf != null && (
              <div className="num pb-2.5 text-[14px]">
                {r.plan ? (
                  <>
                    {r.plan.minutes == null ? "Enter a time first" : `${formatMoney(laborCents(r.plan.minutes, whatIf))} for ${formatMinutes(r.plan.minutes)}`} <span className="text-ink3">(nothing is saved)</span>
                  </>
                ) : (
                  <>
                    {r.recurring && `Each visit ${formatMoney(laborCents(r.estimate.recurring.technicianMinutes, whatIf))}, first visit `}
                    {formatMoney(laborCents(r.estimate.initial.technicianMinutes, whatIf))} <span className="text-ink3">(labor only, nothing is saved)</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </More>

      {hist.length > 0 && (
        <More label="Past prices to compare" note={`${hist.length} similar ${hist.length === 1 ? "job" : "jobs"}`}>
          <div className="divide-hair -my-3">
            {hist.map((h) => (
              <div key={h.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium">
                      {h.customer}, {h.program}
                    </div>
                    <div className="mt-0.5 text-[12.5px] leading-snug text-ink3">{h.description}</div>
                  </div>
                  <div className="num shrink-0 text-right text-[14px] font-semibold">
                    {formatMoney(h.priceCents)}
                    {h.priceHighCents ? ` to ${formatMoney(h.priceHighCents)}` : ""}
                    <div className="text-[12px] font-normal text-ink3">{h.basis}</div>
                  </div>
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <Badge tone={h.status === "approved_standard" ? "ok" : h.status === "unverified_extracted" ? "warn" : "neutral"}>{h.status.replace(/_/g, " ")}</Badge>
                  <Badge>{h.frequency}</Badge>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[12.5px] text-ink3">For comparison only. No past price is used unless you type it in.</p>
        </More>
      )}
    </div>
  );
}
