"use client";

import { useState } from "react";
import clsx from "clsx";
import { ChevronUp, Lock, TrendingUp } from "lucide-react";
import { formatHours, formatMinutes, formatMoney, laborCents } from "@/lib/engine/money";
import { COMPONENT_LABELS, type Component } from "@/lib/engine/estimator";
import { Row } from "@/components/ui";
import { Collapse, Rolling } from "@/components/motion";
import type { ProgramPricingResult } from "@/lib/engine/pricing";
import type { ServiceProgram } from "@/lib/types";
import { eachService, onDesktop, perService } from "@/lib/desktop/scope";

/** What the customer pays for this program, in the unit it was quoted in. A monthly price is never shown as a price per visit. */
export function priceOf(r: ProgramPricingResult, program: ServiceProgram, phase: "service" | "first") {
  const own = phase === "service" ? program.pricing.recurringOverride : program.pricing.initialOverride;
  const point = phase === "service" ? r.recurring! : r.initial;
  const monthly = phase === "service" && own?.basis === "month";
  const cents = monthly ? own.cents : point.finalCents;
  return { cents, monthly, own: !!own, locked: point.locked, words: own?.included ? "Included" : own && cents === 0 ? "No charge" : null };
}

/** Live estimate dashboard: always visible while editing scope (bottom bar on phone, side panel on desktop). */
export function LiveEstimatePanel({ r, program }: { r: ProgramPricingResult; program: ServiceProgram }) {
  const e = r.estimate;
  const rec = e.recurring;
  const comps = (Object.keys(rec.byComponent) as Component[]).filter((c) => rec.byComponent[c] > 0);
  const tin = program.equipment.filter((x) => /tin cat/i.test(x.name)).reduce((s, x) => s + x.quantity, 0);
  const st = program.equipment.filter((x) => x.location === "exterior").reduce((s, x) => s + x.quantity, 0);
  const service = r.recurring ? priceOf(r, program, "service") : null;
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
      {r.recurring && !service?.own && <Row strong label={eachService("Suggested, each visit")} value={formatMoney(r.recurring.calculatedCents)} sub={`${formatMoney(laborCents(rec.technicianMinutes, r.rateCentsPerHour))} of it is labor`} />}
      {service?.own && (
        <Row
          strong
          label={
            <span className="flex items-center gap-1">
              {service.locked && <Lock size={12} className="text-ok" />} Your price, each {service.monthly ? "month" : onDesktop() ? "service" : "visit"}
            </span>
          }
          value={service.words ?? formatMoney(service.cents)}
          sub={service.words ? undefined : `Suggested: ${formatMoney(r.recurring!.calculatedCents)} ${onDesktop() ? perService() : "a visit"}`}
        />
      )}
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
                  {price.own ? "Your price" : "Suggested"}
                  {r.recurring ? (price.monthly ? " / month" : " / visit") : ""}
                </div>
                <div className="num font-display text-[22px] font-bold leading-tight">{price.words ?? <Rolling value={price.cents} format={(c) => formatMoney(c)} />}</div>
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
