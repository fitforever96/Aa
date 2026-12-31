"use client";

import { useState } from "react";
import clsx from "clsx";
import { ChevronUp, Lock, TrendingUp } from "lucide-react";
import { formatHours, formatMinutes, formatMoney, laborCents } from "@/lib/engine/money";
import { COMPONENT_LABELS, type Component } from "@/lib/engine/estimator";
import { Row } from "@/components/ui";
import { Collapse, Rolling } from "@/components/motion";
import { firstService, stepsText, type ProgramPricingResult } from "@/lib/engine/pricing";
import type { ServiceProgram } from "@/lib/types";
import { eachService } from "@/lib/desktop/scope";
import { areasText, doorsOf, planOf, timesText } from "@/lib/engine/labor";
import { OPEN_WORDS } from "./LaborCard";

/** What the customer pays for this program, in the unit it was quoted in. A monthly price is never shown as a price per visit. */
export function priceOf(r: ProgramPricingResult, program: ServiceProgram, phase: "service" | "first") {
  const own = phase === "service" ? program.pricing.recurringOverride : program.pricing.initialOverride;
  const point = phase === "service" ? r.recurring! : r.initial;
  const monthly = phase === "service" && own?.basis === "month";
  const cents = monthly ? own.cents : point.finalCents;
  return { cents: cents ?? 0, monthly, own: !!own, locked: point.locked, words: own?.included ? "Included" : point.steps ? stepsText(point.steps) : cents == null ? OPEN_WORDS[point.needs ?? "price"] : own && cents === 0 ? "No charge" : null };
}

/**
 * The price as it was entered: the time or the doors, one service, and what the first one costs. The same
 * figures as on the card. A price the rep set on an older quote reads the same way, without the estimate.
 */
function PlannedPanel({ r, program: pr }: { r: ProgramPricingResult; program: ServiceProgram }) {
  const plan = planOf(pr);
  const once = pr.chargeType === "one_time";
  const f = firstService(r, pr);
  const price = priceOf(r, pr, once ? "first" : "service");
  const doors = doorsOf(pr);
  const byDoor = r.plan?.mode === "doors";
  const areas = plan?.areas.list ?? [];
  const equipment = f ? f.equipment : r.equipment.totalCents + r.charges.filter((c) => c.kind === "equipment").reduce((n, c) => n + c.cents, 0);
  const steps = (once ? null : r.recurring?.steps) ?? null;
  return (
    <div className="space-y-1" data-testid="live-estimate">
      <div className="eyebrow mb-1">{pr.name}</div>
      {plan && byDoor ? (
        <>
          <Row label="Doors serviced this service" value={doors ? doors.map((n) => n.toLocaleString("en-US")).join(", ") : "Open"} />
          <Row label="Price per door" value={formatMoney(plan.doorCents)} />
          {areas.length > 0 && <Row label="Common areas" value={plan.areas.free ? (plan.areas.free === "included" ? "Included" : "No charge") : r.plan?.minutes == null ? "Time open" : formatMinutes(r.plan!.minutes)} sub={areasText(areas)} />}
        </>
      ) : (
        plan?.minutes != null && <Row label={once ? "Time for the job" : "Time per service"} value={formatMinutes(plan.minutes)} />
      )}
      {(byDoor ? areas.length > 0 && !plan?.areas.free : r.plan?.mode === "hourly" && (plan?.minutes != null || !price.own)) && <Row label="Hourly sell rate" value={formatMoney(r.rateCentsPerHour)} />}
      <Row
        strong
        label={
          <span className="flex items-center gap-1">
            {price.locked && <Lock size={12} className="text-ok" />} {once ? "Price for the job" : price.monthly ? "Price per month" : "Price per service"}
          </span>
        }
        value={steps ? "" : (price.words ?? <span className="font-display text-[20px] font-bold">{formatMoney(price.cents)}</span>)}
        sub={price.own ? "Your price" : undefined}
      />
      {steps?.map((x, i) => <Row key={i} label={`Service ${i + 1}, ${x.doors.toLocaleString("en-US")} doors`} value={formatMoney(x.cents)} />)}
      {f && (price.cents > 0 || !!price.words && price.own || !!steps || f.initial != null || f.equipment > 0 || f.other > 0) && (
        <div className="!mt-2 border-t hairline pt-2">
          <Row label="Initial service" value={f.initial == null ? OPEN_WORDS[r.initial.needs ?? "initial"] : f.regular ? "No charge" : formatMoney(f.initial)} sub={r.initial.basis === "times" ? `${timesText(pr.pricing.initialTimes!.times)} the regular price` : r.initial.basis === "estimate" && f.initial ? "From the earlier estimate" : undefined} />
          <Row label="One-time equipment" value={formatMoney(f.equipment)} sub={r.equipment.unpriced.length ? `${r.equipment.unpriced.length} without a price yet` : undefined} />
          {f.other > 0 && <Row label="Other one-time charges" value={formatMoney(f.other)} />}
          <Row strong label="First service total" value={f.total == null ? "Open" : formatMoney(f.total)} />
          <Row label="Ongoing price per service" value={steps ? "As above" : f.ongoing == null ? (price.monthly ? `${formatMoney(price.cents)} a month` : "Open") : formatMoney(f.ongoing)} />
        </div>
      )}
      {once && equipment > 0 && (
        <>
          <Row label="One-time equipment" value={formatMoney(equipment)} />
          <Row strong label="Total, once" value={r.initial.finalCents == null ? "Open" : formatMoney(r.initial.finalCents + equipment)} />
        </>
      )}
    </div>
  );
}

/** Live estimate dashboard: always visible while editing scope (bottom bar on phone, side panel on desktop). */
export function LiveEstimatePanel({ r, program }: { r: ProgramPricingResult; program: ServiceProgram }) {
  const own = program.chargeType === "one_time" ? program.pricing.initialOverride : program.pricing.recurringOverride;
  if (r.plan || (own && !own.assumed)) return <PlannedPanel r={r} program={program} />;
  return <EstimatePanel r={r} program={program} />;
}

/** An older quote whose price is still the estimate of the time on site. */
function EstimatePanel({ r, program }: { r: ProgramPricingResult; program: ServiceProgram }) {
  const e = r.estimate;
  const rec = e.recurring;
  const comps = (Object.keys(rec.byComponent) as Component[]).filter((c) => rec.byComponent[c] > 0);
  const tin = program.equipment.filter((x) => /tin cat/i.test(x.name)).reduce((s, x) => s + x.quantity, 0);
  const st = program.equipment.filter((x) => x.location === "exterior").reduce((s, x) => s + x.quantity, 0);
  const first = priceOf(r, program, "first");
  return (
    <div className="space-y-1">
      <div className="eyebrow mb-1">{program.name}</div>
      {tin > 0 && <Row label="Interior rodent devices" value={`${tin} Tin Cats`} />}
      {st > 0 && <Row label="Exterior rodent stations" value={`${st} stations`} />}
      <Row label="Checking the devices" value={formatMinutes(e.deviceServicing.minutes)} sub="Confirmed standards" />
      {comps.filter((c) => c !== "devices").map((c) => (
        <Row key={c} label={COMPONENT_LABELS[c]} value={formatMinutes(rec.byComponent[c])} sub="Estimated" />
      ))}
      <Row strong label={r.recurring ? eachService("Work at each visit") : "Work for this job"} value={formatHours(r.recurring ? rec.technicianMinutes : e.initial.technicianMinutes)} sub={`${formatMinutes(r.recurring ? rec.elapsedMinutes : e.initial.elapsedMinutes)} on site with ${e.technicians} ${e.technicians === 1 ? "technician" : "technicians"}`} />
      <Row label="Labor rate" value={`${formatMoney(r.rateCentsPerHour)}/hr`} />
      {r.recurring && <Row strong label={eachService("Suggested, each visit")} value={formatMoney(r.recurring.calculatedCents)} sub={`${formatMoney(laborCents(rec.technicianMinutes, r.rateCentsPerHour))} of it is labor`} />}
      <Row label={r.recurring ? "First visit" : "This job"} value={first.words ?? formatMoney(first.cents)} sub={first.own ? "Your price" : "Suggested"} />
      {r.equipment.lines.length > 0 && <Row label="Equipment" value={formatMoney(r.equipment.totalCents)} sub={r.equipment.unpriced.length ? `${r.equipment.unpriced.length} without a price yet` : "On its own line"} />}
    </div>
  );
}

export function LiveEstimateBar({ r, program, onProfit }: { r: ProgramPricingResult; program: ServiceProgram; /** Opens Profitability. The bar itself shows no private figures while it is closed. */ onProfit: () => void }) {
  const [open, setOpen] = useState(false);
  const price = priceOf(r, program, r.recurring ? "service" : "first");
  return (
    <div className="fixed inset-x-0 z-30 lg:hidden" style={{ bottom: "calc(env(safe-area-inset-bottom) + 58px)" }}>
      <div className="mx-auto max-w-xl px-3">
        <div className={clsx("overflow-hidden rounded-2xl border hairline-strong bg-surface2/95 shadow-2xl backdrop-blur-xl transition-all")}>
          <Collapse open={open}>
            <div className="max-h-[52dvh] overflow-y-auto border-b hairline px-4 py-3">
              <LiveEstimatePanel r={r} program={program} />
            </div>
          </Collapse>
          <div className="flex items-center gap-2 pr-3">
            <button className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-4 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
              <div className="min-w-0 flex-1">
                <div className="hud-eyebrow">
                  {price.own ? "Your price" : r.plan ? "Price" : "Suggested"}
                  {r.recurring ? (price.monthly ? " / month" : " / service") : ""}
                </div>
                <div className={clsx("num font-display font-bold leading-tight", r.plan && price.words ? "text-[17px]" : "text-[22px]")}>{price.words ?? <Rolling value={price.cents} format={(c) => formatMoney(c)} />}</div>
              </div>
              <ChevronUp size={18} className={clsx("chev shrink-0 text-ink3", !open && "chev-open")} />
            </button>
            <button className="btn-secondary btn-sm shrink-0" onClick={onProfit}>
              <TrendingUp size={15} /> Check profit
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
