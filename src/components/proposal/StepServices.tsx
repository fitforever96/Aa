"use client";

import { perService } from "@/lib/desktop/scope";
import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { Trash2, Plus, History } from "lucide-react";
import { useState } from "react";
import { Badge, Callout, Card, MoneyField, More, NumberField, SectionTitle, Segmented, Sheet, TextField, Toggle } from "@/components/ui";
import { SERVICE_LABELS } from "@/lib/engine/assumptions";
import { db } from "@/lib/db";
import { uid } from "@/lib/ids";
import { formatMoney } from "@/lib/engine/money";
import type { ServiceCategory, SpecialtyItem } from "@/lib/types";
import { FrequencyEditor } from "./FrequencyEditor";
import { ProgramTabs } from "./ProgramTabs";
import { RfpMatrix } from "./RfpMatrix";
import { prog, type StepProps } from "./types";

/** The everyday services come first; the others are one tap further. */
const USUAL: ServiceCategory[] = ["general_pest", "rodent", "german_cockroach", "bed_bug", "exterior_pest", "fly", "ant", "mosquito", "stinging_insect"];
const CATS = [...USUAL, ...(Object.keys(SERVICE_LABELS) as ServiceCategory[]).filter((c) => !USUAL.includes(c))];

export function StepServices(props: StepProps) {
  const { proposal: p, update, programIdx, setProgramIdx } = props;
  const pr = prog(p, programIdx);
  const i = p.programs.indexOf(pr);
  const set = (fn: (x: typeof pr) => void) => update((d) => fn(d.programs[i]));
  const [histOpen, setHistOpen] = useState(false);
  const [all, setAll] = useState(false);
  const historical = useLiveQuery(() => db().historical.where("category").equals("Specialty").toArray(), []);

  const addSpecialty = (s?: Partial<SpecialtyItem>) =>
    update((d) => void d.specialtyItems.push({ id: uid("spc"), name: "", description: "", priceCents: null, priceHighCents: null, basis: "per unit", qualifier: "", source: "manual", approved: false, ...s }));

  return (
    <div className="space-y-5">
      <ProgramTabs {...props} />
      <div>
        <SectionTitle>What you treat</SectionTitle>
        <Card>
          <TextField label="Program name" value={pr.name} onChange={(v) => set((x) => void (x.name = v))} className="mb-3" />
          <div className="flex flex-wrap gap-2">
            {CATS.filter((c, i) => all || i < USUAL.length || pr.services.includes(c)).map((c) => {
              const on = pr.services.includes(c);
              return (
                <button key={c} type="button" className={clsx("chip", on && "chip-on")} onClick={() => set((x) => void (x.services = on ? x.services.filter((s) => s !== c) : [...x.services, c]))}>
                  {SERVICE_LABELS[c]}
                </button>
              );
            })}
            {!all && (
              <button type="button" className="chip border-dashed" onClick={() => setAll(true)}>
                More services
              </button>
            )}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle>How often</SectionTitle>
        <Card className="space-y-4">
          <Segmented
            value={pr.chargeType}
            onChange={(v) => set((x) => { x.chargeType = v; if (v === "one_time") { x.frequency = { kind: "one_time" }; x.billing.method = "one_time"; } else if (x.frequency.kind === "one_time") { x.frequency = { kind: "monthly" }; x.billing.method = "per_visit"; } })}
            options={[{ value: "recurring", label: "Recurring program" }, { value: "one_time", label: "One-time job" }]}
          />
          <FrequencyEditor value={pr.frequency} onChange={(f) => set((x) => { x.frequency = f; x.chargeType = f.kind === "one_time" ? "one_time" : "recurring"; })} />
        </Card>
      </div>

      {pr.chargeType === "recurring" && (
        <div>
          <SectionTitle>How it is billed</SectionTitle>
          <Card className="space-y-3">
            <Segmented value={pr.billing.method === "fixed_monthly" ? "fixed_monthly" : "per_visit"} onChange={(v) => set((x) => void (x.billing.method = v))} options={[{ value: "per_visit", label: perService().replace("p", "P") }, { value: "fixed_monthly", label: "Per month" }]} />
            {pr.billing.method === "fixed_monthly" && (
              <Toggle checked={pr.billing.fixedMonthlyApproved} onChange={(v) => set((x) => void (x.billing.fixedMonthlyApproved = v))} label="Show one monthly price" description={`The price ${perService()}, times the visits in a year, divided by 12. Until you turn this on, the proposal shows the price ${perService()}.`} />
            )}
          </Card>
        </div>
      )}

      <More label="Technicians and billing note" note={[`${pr.technicians} ${pr.technicians === 1 ? "technician" : "technicians"}`, pr.billing.terms].filter(Boolean).join(" · ")}>
        <div className="space-y-3">
          <NumberField label="Technicians on each visit" value={pr.technicians} min={1} max={20} stepper onChange={(v) => set((x) => void (x.technicians = v ?? 1))} hint="The estimate counts the hours of all technicians together." />
          {pr.chargeType === "recurring" && <TextField label="Billing note for the customer (optional)" value={pr.billing.terms} onChange={(v) => set((x) => void (x.billing.terms = v))} placeholder="e.g. Billed per completed scheduled visit." />}
        </div>
      </More>

      <div>
        <SectionTitle action={<div className="flex gap-1.5"><button className="btn-ghost btn-sm" onClick={() => setHistOpen(true)}><History size={14} /> Past prices</button><button className="btn-secondary btn-sm" onClick={() => addSpecialty()}><Plus size={14} /> Add</button></div>}>Optional services</SectionTitle>
        {p.specialtyItems.length === 0 ? (
          <Card className="text-[13px] text-ink3">None. Add a service the customer can order separately at its own price, such as a cleanout or nest removal.</Card>
        ) : (
          <div className="space-y-2.5">
            {p.specialtyItems.map((s, k) => (
              <Card key={s.id} className="space-y-3">
                <div className="flex items-start gap-2">
                  <TextField label="Service" value={s.name} onChange={(v) => update((d) => void (d.specialtyItems[k].name = v))} className="flex-1" />
                  <button className="btn-ghost btn-sm mt-6" onClick={() => update((d) => void d.specialtyItems.splice(k, 1))} aria-label="Remove">
                    <Trash2 size={15} />
                  </button>
                </div>
                <TextField label="Description" value={s.description} onChange={(v) => update((d) => void (d.specialtyItems[k].description = v))} />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MoneyField label="Price" cents={s.priceCents} onChange={(v) => update((d) => void ((d.specialtyItems[k].priceCents = v), (d.specialtyItems[k].approved = false)))} />
                  <MoneyField label="Range high (opt.)" cents={s.priceHighCents} onChange={(v) => update((d) => void (d.specialtyItems[k].priceHighCents = v))} placeholder="—" />
                  <TextField label="Basis" value={s.basis} onChange={(v) => update((d) => void (d.specialtyItems[k].basis = v))} />
                  <TextField label="Qualifier" value={s.qualifier} onChange={(v) => update((d) => void (d.specialtyItems[k].qualifier = v))} placeholder="avg." />
                </div>
                <div className="flex items-center justify-between">
                  {s.source === "historical_reference" ? <Badge tone="warn">From historical reference</Badge> : <Badge>{s.source.replace("_", " ")}</Badge>}
                  <Toggle checked={s.approved} onChange={(v) => update((d) => void (d.specialtyItems[k].approved = v))} label={<span className="text-[13px]">Price approved</span>} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
      {(p.kind === "government" || p.kind === "rfp") && <RfpMatrix {...props} />}
      <Sheet open={histOpen} onClose={() => setHistOpen(false)} title="Past prices">
        <Callout tone="warn" className="mb-3">These were prices for other customers. Adding one makes a line that you review and approve first.</Callout>
        <div className="divide-hair">
          {(historical ?? []).map((h) => (
            <button key={h.id} className="flex w-full items-start justify-between gap-3 py-3 text-left" onClick={() => { addSpecialty({ name: h.program.replace(/^Specialty — /, ""), description: h.description, priceCents: h.priceCents, priceHighCents: h.priceHighCents, basis: h.basis.replace(/^avg\. /, ""), qualifier: /avg/.test(h.basis) ? "avg." : "", source: "historical_reference" }); setHistOpen(false); }}>
              <div>
                <div className="text-[14px] font-medium">{h.program}</div>
                <div className="text-[12px] text-ink3">{h.customer} · {h.status.replace("_", " ")}</div>
              </div>
              <div className="num text-[14px] font-semibold">{formatMoney(h.priceCents)}{h.priceHighCents ? `–${formatMoney(h.priceHighCents)}` : ""}</div>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
