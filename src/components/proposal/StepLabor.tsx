"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ChevronDown, Gauge, Plus, Trash2, Users } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { Badge, Callout, Card, More, NumberField, ProvenanceBadge, Row, Segmented, Stat } from "@/components/ui";
import { COMPONENT_LABELS, type Component, type PhaseEstimate } from "@/lib/engine/estimator";
import { formatHours, formatMinutes, formatMoney, laborCents } from "@/lib/engine/money";
import { db } from "@/lib/db";
import { uid } from "@/lib/ids";
import { cloneAssumptions } from "@/lib/engine/assumptions";
import { planOf } from "@/lib/engine/labor";
import { LaborEntry } from "./LaborCard";
import { ProgramTabs } from "./ProgramTabs";
import { prog, type StepProps } from "./types";

const ORDER: Component[] = ["devices", "install", "walking", "inspection", "treatment", "setup", "documentation"];

/** Without a rate it is only a plan of the time: no amount that could be read as a price. */
function PhaseBreakdown({ phase, rate, title }: { phase: PhaseEstimate; rate: number | null; title: string }) {
  const [open, setOpen] = useState<Component | null>(null);
  const max = Math.max(1, ...ORDER.map((c) => phase.byComponent[c]));
  return (
    <Card pad={false} className="overflow-hidden">
      <div className="flex items-center justify-between border-b hairline px-4 py-3">
        <div className="text-[15px] font-semibold">{title}</div>
        <div className="num text-right">
          <div className="text-[15px] font-semibold">{formatMinutes(phase.technicianMinutes)}</div>
          <div className="text-[11.5px] text-ink3">{formatHours(phase.technicianMinutes)} technician · {formatMinutes(phase.elapsedMinutes)} elapsed</div>
        </div>
      </div>
      <div className="divide-hair">
        {ORDER.filter((c) => phase.byComponent[c] > 0).map((c) => {
          const lines = phase.lines.filter((l) => l.component === c);
          const isOpen = open === c;
          return (
            <div key={c}>
              <button className="w-full px-4 py-3 text-left" onClick={() => setOpen(isOpen ? null : c)} aria-expanded={isOpen}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[14px] font-medium">
                    <ChevronDown size={15} className={clsx("text-ink3 transition", isOpen && "rotate-180")} />
                    {COMPONENT_LABELS[c]}
                  </div>
                  <div className="num text-[14px]">
                    {formatMinutes(phase.byComponent[c])} {rate != null && <span className="text-ink3">· {formatMoney(laborCents(phase.byComponent[c], rate))}</span>}
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface3">
                  <div className={clsx("h-full rounded-full", c === "devices" ? "bg-ok" : c === "install" ? "bg-info" : "bg-red/80")} style={{ width: `${(phase.byComponent[c] / max) * 100}%` }} />
                </div>
              </button>
              {isOpen && (
                <div className="animate-rise space-y-2 bg-surface2/50 px-4 pb-3 pt-1">
                  {lines.map((l) => (
                    <div key={l.key} className="rounded-lg border hairline bg-surface px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium">{l.label}</span>
                        <span className="flex items-center gap-1.5">
                          <ProvenanceBadge p={l.provenance} />
                          <span className="num text-[13px]">{formatMinutes(l.minutes)}</span>
                        </span>
                      </div>
                      <div className="num mt-1 font-mono text-[11.5px] leading-snug text-ink3">{l.formula}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function StepLabor(props: StepProps) {
  const { proposal: p, update, pricing, programIdx } = props;
  const pr = prog(p, programIdx);
  const idx = p.programs.indexOf(pr);
  const r = pricing[idx];
  const e = r.estimate;
  const [phase, setPhase] = useState<"recurring" | "initial">(pr.chargeType === "recurring" ? "recurring" : "initial");
  const activeVersion = useLiveQuery(async () => {
    const s = await db().settings.get("settings");
    return s ? db().assumptionVersions.get(s.activeAssumptionsVersionId) : undefined;
  }, []);
  const outdated = activeVersion && activeVersion.id !== p.assumptionsVersionId;
  const frozen = ["approved", "sent", "active"].includes(p.status);
  const [actual, setActual] = useState<{ minutes: number | null; phase: "initial" | "recurring"; techs: number; notes: string }>({ minutes: null, phase: "recurring", techs: pr.technicians, notes: "" });

  const conf = e.confidence;
  const people = `${e.technicians} ${e.technicians === 1 ? "technician" : "technicians"}`;
  const ph = phase === "recurring" ? e.recurring : e.initial;

  const planned = !!planOf(pr);
  const details = (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {pr.chargeType === "recurring" && <Stat accent label="Each visit" value={formatHours(e.recurring.technicianMinutes)} sub={`${formatMinutes(e.recurring.elapsedMinutes)} on site with ${people}`} />}
        <Stat accent={pr.chargeType !== "recurring"} label={pr.chargeType === "recurring" ? "First visit" : "This job"} value={formatHours(e.initial.technicianMinutes)} sub={`${formatMinutes(e.initial.elapsedMinutes)} on site with ${people}`} />
        <Stat label="Checking the devices" value={formatMinutes(e.deviceServicing.minutes)} sub={planned ? undefined : `${formatMoney(laborCents(e.deviceServicing.minutes, r.rateCentsPerHour))} at ${formatMoney(r.rateCentsPerHour)}/hr`} />
        {!planned && <div className={clsx("card p-4", conf.level === "high" ? "border-ok/30" : conf.level === "medium" ? "border-warn/30" : "border-red/40")}>
          <div className="eyebrow flex items-center gap-1.5"><Gauge size={13} /> How sure this is</div>
          <div className={clsx("mt-1.5 font-display text-[28px] font-bold uppercase leading-none", conf.level === "high" ? "text-ok" : conf.level === "medium" ? "text-warn" : "text-red")}>{conf.level}</div>
          <div className="mt-1.5 text-[12px] text-ink3">{Math.round(conf.confirmedShare * 100)}% confirmed or measured</div>
        </div>}
      </div>

      {!planned && conf.missing.length > 0 && (
        <Callout tone="warn" title="Would make this estimate better">
          <ul className="space-y-0.5">
            {conf.missing.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Callout>
      )}

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          {pr.chargeType === "recurring" ? <Segmented className="min-w-[220px] flex-1 sm:max-w-xs" value={phase} onChange={setPhase} options={[{ value: "recurring", label: "Each visit" }, { value: "initial", label: "First visit" }]} /> : <span />}
          <div className="flex items-center gap-2.5 text-[13px] text-ink2">
            <Users size={16} aria-hidden /> Technicians
            <NumberField name="Technicians" className="w-[132px]" value={pr.technicians} min={1} max={20} stepper onChange={(v) => update((d) => void (d.programs[idx].technicians = v ?? 1))} />
          </div>
        </div>
        <PhaseBreakdown phase={ph} rate={planned ? null : r.rateCentsPerHour} title={phase === "recurring" ? "Each visit" : pr.chargeType === "recurring" ? "First visit" : "This job"} />
      </div>

      <More inner={planned} label="What this is based on" note={planned ? undefined : conf.reasons.concat(e.notes)[0]}>
        <div className="space-y-2 text-[13px] leading-relaxed text-ink2">
          {conf.reasons.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
          {e.notes.map((x, i) => (
            <p key={`n${i}`} className="text-ink3">{x}</p>
          ))}
          <p className="text-ink3">
            {planned ? "This is a plan of the work and never part of the price." : "The price is worked out from the hours of all technicians together."} Time on site is shorter with several technicians only where they can work side by side (device servicing {Math.round(p.assumptions.parallelFractions.devices * 100)}%, inspection {Math.round(p.assumptions.parallelFractions.inspection * 100)}%, walking {Math.round(p.assumptions.parallelFractions.walking * 100)}%, documentation {Math.round(p.assumptions.parallelFractions.documentation * 100)}%).
          </p>
        </div>
      </More>

      <More inner={planned} label="Drive time to the site" note={pr.externalTravelMinutesOneWay ? `${formatMinutes(pr.externalTravelMinutesOneWay)} one way, ${pr.pricing.billExternalTravel ? "billed" : "not billed"}` : "Not entered"}>
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <NumberField label="Minutes, one way" value={pr.externalTravelMinutesOneWay} allowNull onChange={(v) => update((d) => void (d.programs[idx].externalTravelMinutesOneWay = v))} hint="Kept apart from the walking on site." />
          <div className="text-[13px] text-ink2">
            {e.externalTravel ? <>Round trip {formatMinutes(e.externalTravel.roundTripMinutes)} · {formatMinutes(e.externalTravel.technicianMinutes)} technician time. {pr.pricing.billExternalTravel ? <Badge tone="warn">Billed</Badge> : <Badge>Not billed</Badge>}</> : "Not included."}
          </div>
        </div>
      </More>

      <More inner={planned} key={outdated ? "newer" : "same"} start={!!outdated} label={planned ? "Time standards" : "Labor and time"} note={`${planned ? "" : `${formatMoney(r.rateCentsPerHour)}/hr, `}${p.assumptions.tinCatServiceMinutes} min a trap, ${p.assumptions.baitStationServiceMinutes} min a station`}>
        <div className="space-y-2 text-[13px]">
          {!planned && <Row label="Labor rate in this estimate" value={`${formatMoney(r.rateCentsPerHour)}/hr`} sub={r.rateSource === "default" ? "Snapshot of your default rate when this estimate was created" : r.rateSource === "customer_override" ? "Customer-specific override" : "Proposal-specific override"} />}
          <Row label="Tin Cat service time" value={`${p.assumptions.tinCatServiceMinutes} min`} sub="Confirmed standard" />
          <Row label="Exterior bait station service time" value={`${p.assumptions.baitStationServiceMinutes} min`} sub="Confirmed standard" />
          {outdated && (
            <Callout tone="warn" title="Newer standards available">
              Your default assumptions changed after this estimate was built. {frozen ? "This proposal is approved, so it keeps its original snapshot." : planned ? "They only change this plan. Your price and your hourly rate stay." : "Apply them only if you want this draft repriced."}
              {!frozen && (
                <button className="btn-secondary btn-sm mt-2" onClick={() => update((d) => {
                  const { laborRateCentsPerHour, sampleRate } = d.assumptions;
                  d.assumptions = cloneAssumptions(activeVersion!.assumptions);
                  d.assumptionsVersionId = activeVersion!.id;
                  // The rate of a proposal belongs to its price and only changes on the card above.
                  if (planned) Object.assign(d.assumptions, { laborRateCentsPerHour, sampleRate });
                })}>
                  Apply current standards to this draft
                </button>
              )}
            </Callout>
          )}
          <Link href="/knowledge?tab=assumptions" className="btn-ghost btn-sm">
            Change the standards for every new estimate
          </Link>
        </div>
      </More>
    </div>
  );

  return (
    <div className="space-y-5">
      <ProgramTabs {...props} allowAdd={false} />
      <LaborEntry props={props} idx={idx} active={activeVersion} />
      <More label={planned ? "Planning details" : "The earlier estimate"} note={planned ? "Devices, walking and paperwork as the app would plan them. They never change the price." : `${formatHours(pr.chargeType === "recurring" ? e.recurring.technicianMinutes : e.initial.technicianMinutes)}, worked out from devices and square footage`}>
        {details}
      </More>

      <More label="Record the actual time" note={pr.actuals.length ? `${pr.actuals.length} recorded` : "For an account that is already running"}>
        <div className="space-y-3">
          <p className="text-[13px] text-ink3">Once this account is running, record how long a visit really took. The app compares it with the estimate and suggests better standards. Your confirmed times never change without your approval.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <NumberField label="Technician minutes" value={actual.minutes} allowNull onChange={(v) => setActual((a) => ({ ...a, minutes: v }))} />
            <NumberField label="Technicians" value={actual.techs} min={1} onChange={(v) => setActual((a) => ({ ...a, techs: v ?? 1 }))} />
            <div className="col-span-2">
              <span className="field-label">Which visit</span>
              <Segmented value={actual.phase} onChange={(v) => setActual((a) => ({ ...a, phase: v }))} options={[{ value: "recurring", label: "Regular" }, { value: "initial", label: "First" }]} />
            </div>
          </div>
          <input className="input" placeholder="Notes (optional)" value={actual.notes} onChange={(ev) => setActual((a) => ({ ...a, notes: ev.target.value }))} />
          <button
            className="btn-secondary"
            disabled={!actual.minutes}
            onClick={() => {
              update((d) =>
                void d.programs[idx].actuals.push({ id: uid("act"), date: new Date().toISOString(), phase: actual.phase, actualTechnicianMinutes: actual.minutes!, technicians: actual.techs, estimatedTechnicianMinutes: actual.phase === "recurring" ? e.recurring.technicianMinutes : e.initial.technicianMinutes, notes: actual.notes }),
              );
              setActual((a) => ({ ...a, minutes: null, notes: "" }));
            }}
          >
            <Plus size={16} /> Save this time
          </button>
          {pr.actuals.length > 0 && (
            <div className="divide-hair">
              {pr.actuals.map((a, k) => (
                <div key={a.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span>{new Date(a.date).toLocaleDateString()} · {a.phase === "recurring" ? "regular visit" : "first visit"}</span>
                  <span className="num">
                    est {formatMinutes(a.estimatedTechnicianMinutes)} → actual {formatMinutes(a.actualTechnicianMinutes)}{" "}
                    <span className={a.actualTechnicianMinutes > a.estimatedTechnicianMinutes ? "text-warn" : "text-ok"}>({a.actualTechnicianMinutes >= a.estimatedTechnicianMinutes ? "+" : ""}{Math.round(((a.actualTechnicianMinutes - a.estimatedTechnicianMinutes) / Math.max(1, a.estimatedTechnicianMinutes)) * 100)}%)</span>
                  </span>
                  <button className="btn-ghost btn-sm" onClick={() => update((d) => void d.programs[idx].actuals.splice(k, 1))} aria-label="Remove">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </More>
    </div>
  );
}
