"use client";

import { perService } from "@/lib/desktop/scope";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, publishAssumptions } from "@/lib/db";
import { Badge, Callout, Card, More, MoneyField, NumberField, ProvenanceBadge, SectionTitle, TextField, Toggle } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { cloneAssumptions, DEFAULT_ASSUMPTIONS } from "@/lib/engine/assumptions";
import type { EstimatingAssumptions, PropertyModel } from "@/lib/types";
import { formatMoney } from "@/lib/engine/money";

/** Advanced Assumptions panel — edits create a new effective-dated version; existing proposals keep their snapshot. */
export function AssumptionsTab() {
  const toast = useToast();
  const settings = useLiveQuery(() => db().settings.get("settings"), []);
  const versions = useLiveQuery(() => db().assumptionVersions.orderBy("createdAt").reverse().toArray(), []);
  const active = versions?.find((v) => v.id === settings?.activeAssumptionsVersionId);
  const [a, setA] = useState<EstimatingAssumptions | null>(null);
  const [note, setNote] = useState("");
  const [effective, setEffective] = useState(new Date().toISOString().slice(0, 10));
  useEffect(() => {
    if (active && !a) setA(cloneAssumptions(active.assumptions));
  }, [active, a]);
  if (!a || !active) return null;
  const dirty = JSON.stringify(a) !== JSON.stringify(active.assumptions);
  const ownRate = (x: EstimatingAssumptions, c: number) => { x.laborRateCentsPerHour = c; delete x.sampleRate; };
  const set = (fn: (x: EstimatingAssumptions) => void) => setA((cur) => { const n = cloneAssumptions(cur!); fn(n); return n; });
  const confirmedChanged = a.laborRateCentsPerHour !== active.assumptions.laborRateCentsPerHour || a.tinCatServiceMinutes !== active.assumptions.tinCatServiceMinutes || a.baitStationServiceMinutes !== active.assumptions.baitStationServiceMinutes;

  const publish = async () => {
    if (confirmedChanged && !confirm("You are changing your labor rate or a time per device. New proposals will use it. Proposals you already made keep their numbers. Save it?")) return;
    await publishAssumptions(a, note || "Updated assumptions", effective);
    setNote("");
    toast("Saved. New proposals use these numbers.");
  };

  const model = (k: PropertyModel, f: keyof EstimatingAssumptions["models"][PropertyModel], v: number) => set((x) => void ((x.models[k] as unknown as Record<string, number>)[f as string] = v));

  return (
    <div className="space-y-4">
      <p className="text-[13.5px] leading-snug text-ink2">New proposals are calculated with these. Proposals you already made keep the numbers they were made with.</p>
      <SectionTitle>Your numbers</SectionTitle>
      {a.sampleRate && <Callout tone="warn">This device is using a sample hourly rate. Enter your own and save it before you rely on a calculated price.</Callout>}
      <Card className="grid gap-3 sm:grid-cols-3">
        <MoneyField label={<span className="flex items-center gap-1.5">Labor rate per hour {a.sampleRate ? <Badge tone="warn">Sample</Badge> : <ProvenanceBadge p="confirmed" />}</span>} cents={a.laborRateCentsPerHour} onChange={(c) => set((x) => ownRate(x, c ?? 0))} hint={`${formatMoney(Math.round(a.laborRateCentsPerHour / 60))} per technician-minute · estimating rate, not wage`} />
        <NumberField label={<span className="flex items-center gap-1.5">Minutes per Tin Cat <ProvenanceBadge p="confirmed" /></span>} value={a.tinCatServiceMinutes} decimal onChange={(v) => set((x) => void (x.tinCatServiceMinutes = v ?? 0))} />
        <NumberField label={<span className="flex items-center gap-1.5">Minutes per exterior station <ProvenanceBadge p="confirmed" /></span>} value={a.baitStationServiceMinutes} decimal onChange={(v) => set((x) => void (x.baitStationServiceMinutes = v ?? 0))} />
      </Card>

      <More label="Walking, paperwork and access" note="The app’s own estimates. Change them only after timing a few jobs.">
        <div className="space-y-3">
      <Card className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField label="Minutes per floor change" value={a.perFloorTransitionMinutes} decimal onChange={(v) => set((x) => void (x.perFloorTransitionMinutes = v ?? 0))} />
        <NumberField label="Minutes per zone change" value={a.zoneTransitionMinutes} decimal onChange={(v) => set((x) => void (x.zoneTransitionMinutes = v ?? 0))} />
        <NumberField label="Check-in, minutes per person" value={a.restrictedAccessCheckInMinutes} decimal onChange={(v) => set((x) => void (x.restrictedAccessCheckInMinutes = v ?? 0))} />
        <NumberField label="Coordination per extra person" value={a.coordinationMinutesPerExtraTech} decimal onChange={(v) => set((x) => void (x.coordinationMinutesPerExtraTech = v ?? 0))} />
        <NumberField label="Paperwork per device, minutes" value={a.documentationPerDeviceMinutes} decimal step={0.01} onChange={(v) => set((x) => void (x.documentationPerDeviceMinutes = v ?? 0))} />
        <NumberField label="Paperwork per apartment, minutes" value={a.documentationPerApartmentMinutes} decimal onChange={(v) => set((x) => void (x.documentationPerApartmentMinutes = v ?? 0))} />
        <NumberField label="Initial inspection ×" value={a.initialInspectionMultiplier} decimal step={0.05} onChange={(v) => set((x) => void (x.initialInspectionMultiplier = v ?? 1))} />
        <NumberField label="Initial documentation ×" value={a.initialDocumentationMultiplier} decimal step={0.05} onChange={(v) => set((x) => void (x.initialDocumentationMultiplier = v ?? 1))} />
        <NumberField label="Mapping per device, minutes" value={a.deviceMappingMinutesPerDevice} decimal step={0.05} onChange={(v) => set((x) => void (x.deviceMappingMinutesPerDevice = v ?? 0))} />
        <NumberField label="Difficult placement, minutes" value={a.complexPlacementMinutesPerDevice} decimal step={0.05} onChange={(v) => set((x) => void (x.complexPlacementMinutesPerDevice = v ?? 0))} />
        <NumberField label="Walking per extra person" value={a.walkingOverlapPerExtraTech} decimal step={0.05} onChange={(v) => set((x) => void (x.walkingOverlapPerExtraTech = v ?? 0))} />
        <NumberField label="Large campus walking ×" value={a.largeCampusWalkingMultiplier} decimal step={0.05} onChange={(v) => set((x) => void (x.largeCampusWalkingMultiplier = v ?? 1))} />
      </Card>
      <Card className="grid grid-cols-3 gap-3">
        {(["easy", "moderate", "restricted"] as const).map((k) => (
          <NumberField key={k} label={`Access: ${k} ×`} value={a.accessMultipliers[k]} decimal step={0.05} onChange={(v) => set((x) => void (x.accessMultipliers[k] = v ?? 1))} />
        ))}
        {(["none", "low", "moderate", "high", "severe"] as const).map((k) => (
          <NumberField key={k} label={`Activity: ${k} ×`} value={a.activityMultipliers[k]} decimal step={0.05} onChange={(v) => set((x) => void (x.activityMultipliers[k] = v ?? 1))} />
        ))}
      </Card>
      <Card className="grid grid-cols-3 gap-3">
        <div className="col-span-3 text-[13px] text-ink3">How much of each task several people can do at the same time. It changes how long the visit takes, not the billed hours.</div>
        {(Object.keys(a.parallelFractions) as (keyof EstimatingAssumptions["parallelFractions"])[]).map((k) => (
          <NumberField key={k} label={`${k} %`} value={Math.round(a.parallelFractions[k] * 100)} max={100} onChange={(v) => set((x) => void (x.parallelFractions[k] = (v ?? 0) / 100))} />
        ))}
      </Card>
      <Card>
        <Toggle checked={a.minimumCharge.enabled} onChange={(v) => set((x) => void (x.minimumCharge.enabled = v))} label="Optional minimum charge" description="Only used when you switch it on for a service on the Pricing step." />
        {a.minimumCharge.enabled && <MoneyField label={`Minimum ${perService()}`} cents={a.minimumCharge.cents} onChange={(c) => set((x) => void (x.minimumCharge.cents = c ?? 0))} />}
      </Card>

        </div>
      </More>

      <More label="Kinds of buildings" note="How much is inspected, and how fast, for each kind of site">
      <div className="space-y-2.5">
        {(Object.keys(a.models) as PropertyModel[]).map((k) => {
          const m = a.models[k];
          return (
            <Card key={k} className="space-y-2">
              <div className="text-[14px] font-semibold">{m.label} <span className="font-normal text-ink3">· {m.description}</span></div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <NumberField label="Inside inspected, %" value={Math.round(m.interiorCoverage * 100)} max={100} onChange={(v) => model(k, "interiorCoverage", (v ?? 0) / 100)} />
                <NumberField label="Outside inspected, %" value={Math.round(m.exteriorCoverage * 100)} max={100} onChange={(v) => model(k, "exteriorCoverage", (v ?? 0) / 100)} />
                <NumberField label="Route spacing, ft" value={m.routeSpacingFt} onChange={(v) => model(k, "routeSpacingFt", v ?? 1)} />
                <NumberField label="Walking, ft per minute" value={m.walkingSpeedFtPerMin} onChange={(v) => model(k, "walkingSpeedFtPerMin", v ?? 1)} />
                <NumberField label="Inspecting, sq ft per minute" value={m.generalInspectionSqFtPerMin} onChange={(v) => model(k, "generalInspectionSqFtPerMin", v ?? 1)} />
                <NumberField label="Setup, minutes per person" value={m.setupMinutesPerTech} decimal onChange={(v) => model(k, "setupMinutesPerTech", v ?? 0)} />
                <NumberField label="Paperwork, minutes" value={m.documentationBaseMinutes} decimal onChange={(v) => model(k, "documentationBaseMinutes", v ?? 0)} />
                <NumberField label="Minutes between buildings" value={m.perBuildingTransitionMinutes} decimal onChange={(v) => model(k, "perBuildingTransitionMinutes", v ?? 0)} />
                {k === "multifamily" && <NumberField label="Minutes per apartment" value={m.perApartmentMinutes} decimal onChange={(v) => model(k, "perApartmentMinutes", v ?? 0)} />}
                {k === "multifamily" && <NumberField label="Minutes between apartments" value={m.perApartmentTransitionMinutes} decimal onChange={(v) => model(k, "perApartmentTransitionMinutes", v ?? 0)} />}
              </div>
              {a.calibration[k] && <div className="text-[12px] text-info">Adjusted ×{a.calibration[k]!.factor.toFixed(3)} — {a.calibration[k]!.basis} <button className="ml-2 text-red" onClick={() => set((x) => void delete x.calibration[k])}>Remove</button></div>}
            </Card>
          );
        })}
      </div>
      </More>

      <Card className={dirty ? "sticky bottom-24 z-10 space-y-3 border-red/40 shadow-2xl lg:bottom-4" : "space-y-3"}>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <TextField label="What changed (optional)" value={note} onChange={setNote} placeholder="e.g. Raised warehouse inspection rate after field timing" />
          <TextField label="Valid from" type="date" value={effective} onChange={setEffective} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!dirty} onClick={publish}>Save for new proposals</button>
          <button className="btn-ghost" disabled={!dirty} onClick={() => setA(cloneAssumptions(active.assumptions))}>Undo</button>
          <button className="btn-ghost" onClick={() => confirm("Go back to the original numbers? Your labor rate stays, and nothing changes until you save.") && setA({ ...cloneAssumptions(DEFAULT_ASSUMPTIONS), laborRateCentsPerHour: a.laborRateCentsPerHour, sampleRate: a.sampleRate })}>Original numbers</button>
        </div>
      </Card>

      <More label="Earlier numbers" note={versions?.length === 1 ? "One set so far" : `${versions?.length ?? 0} sets`}>
      <div className="divide-hair -mx-4">
        {versions?.map((v) => (
          <div key={v.id} className="px-4 py-2.5 text-[13px]">
            <div className="font-medium">{v.note} {v.id === active.id && <span className="text-ok">· in use</span>}</div>
            <div className="text-ink3">From {v.effectiveDate} · {formatMoney(v.assumptions.laborRateCentsPerHour)}/hr · Tin Cat {v.assumptions.tinCatServiceMinutes} min · station {v.assumptions.baitStationServiceMinutes} min</div>
          </div>
        ))}
      </div>
      </More>
    </div>
  );
}
