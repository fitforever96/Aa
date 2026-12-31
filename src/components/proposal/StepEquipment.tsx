"use client";

import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { History, Lock, Plus, Trash2, Unlock } from "lucide-react";
import clsx from "clsx";
import { Badge, Callout, Card, MoneyField, More, NumberField, ProvenanceBadge, SectionTitle, Segmented, Sheet, Toggle } from "@/components/ui";
import { db } from "@/lib/db";
import { allocationFromCatalog, treatmentFromPreset, zoneFromPreset } from "@/lib/factories";
import { TREATMENT_PRESETS, ZONE_PRESETS } from "@/lib/engine/assumptions";
import { coverageOf, deviceStatus, devicesPerVisit, setPerVisit, setQuantity, visitsPerCalendarMonth } from "@/lib/engine/coverage";
import { deviceServiceMinutes } from "@/lib/engine/estimator";
import { coverDoors } from "@/lib/engine/labor";
import { formatMoney, fmtNum } from "@/lib/engine/money";
import { planRotation } from "@/lib/engine/rotation";
import { DEVICE_STATUS } from "@/lib/quote/understood";
import type { EquipmentAllocation } from "@/lib/types";
import { MapsCard } from "@/components/maps/MapsCard";
import { ProgramTabs } from "./ProgramTabs";
import { prog, type StepProps } from "./types";

const PRICE_FROM: Record<EquipmentAllocation["priceSource"], string> = { not_set: "No price yet", manual: "Your price", catalog_approved: "Catalog price", historical_reference: "Past price", customer_override: "For this customer" };

export function StepEquipment(props: StepProps) {
  const { proposal: p, update, programIdx } = props;
  const pr = prog(p, programIdx);
  const idx = p.programs.indexOf(pr);
  const set = (fn: (x: typeof pr) => void) => update((d) => fn(d.programs[idx]));
  const catalog = useLiveQuery(() => db().equipment.toArray(), []);
  const historicalEquip = useLiveQuery(() => db().historical.where("category").equals("Equipment").toArray(), []);
  const [sheet, setSheet] = useState<null | "equipment" | "zone" | "treatment">(null);
  const [priceFor, setPriceFor] = useState<number | null>(null);
  const [rot, setRot] = useState({ units: p.property.apartmentCount ?? 0, cycle: 12 });
  const plan = rot.units > 0 ? planRotation(rot.units, rot.cycle, pr.frequency) : null;
  const once = pr.frequency.kind === "one_time";
  // While a new count is typed the field passes through small numbers. The rotation is always worked out from where the typing began.
  const typing = useRef<Pick<EquipmentAllocation, "quantity" | "perVisit" | "groups" | "servicedFraction"> | null>(null);
  const sortedTreatments = [...TREATMENT_PRESETS].sort((a, b) => Number(b.services.some((s) => pr.services.includes(s))) - Number(a.services.some((s) => pr.services.includes(s))));

  return (
    <div className="space-y-5">
      <ProgramTabs {...props} />

      {(p.property.model === "multifamily" || p.kind === "multifamily_rotation") && (
        <div>
          <SectionTitle>Apartment rotation</SectionTitle>
          <Card className="space-y-3">
            <NumberField label="Apartments at each service" value={pr.apartmentsPerVisit} allowNull stepper onChange={(v) => set((x) => coverDoors(x, v == null ? null : [Math.round(v)]))} hint="With a price per door, this is what one service is priced by." />
            <div className="rounded-xl bg-surface2 p-3">
              <div className="mb-2 text-[13px] font-semibold">Rotation planner</div>
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Units in community" value={rot.units} onChange={(v) => setRot((r) => ({ ...r, units: v ?? 0 }))} />
                <NumberField label="Cycle (months)" value={rot.cycle} min={1} max={24} onChange={(v) => setRot((r) => ({ ...r, cycle: v ?? 12 }))} />
              </div>
              {plan && (
                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <div className="text-[12.5px] text-ink2">
                    <span className="num">{plan.formula}</span>
                  </div>
                  <button className="btn-secondary btn-sm shrink-0" onClick={() => set((x) => coverDoors(x, [plan.aptsPerVisit]))}>
                    Use {plan.aptsPerVisit}
                  </button>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      <div>
        <SectionTitle action={<button className="btn-secondary btn-sm" onClick={() => setSheet("equipment")}><Plus size={14} /> Equipment</button>}>Equipment</SectionTitle>
        {pr.equipment.length === 0 && <Card className="text-[13px] text-ink3">No equipment yet. Add stations, traps, fly lights or monitors from your catalog.</Card>}
        <div className="space-y-2.5">
          {pr.equipment.map((e, k) => {
            const minutes = deviceServiceMinutes(e, p.assumptions);
            const confirmed = e.serviceTimeSource === "confirmed";
            const change = (fn: (x: typeof e) => void) => set((x) => fn(x.equipment[k]));
            const status = deviceStatus(e);
            const c = coverageOf(pr, e);
            const each = Math.round(devicesPerVisit(e));
            const time = minutes * devicesPerVisit(e);
            return (
              <Card key={e.id} className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold leading-tight">{e.name}</div>
                    <div className="mt-1 text-[12.5px] text-ink3">
                      {once ? "One-time job" : c.rotates ? `All ${c.total.toLocaleString()} are reached ${c.cycle}` : e.quantity ? "Every one at every visit" : "Enter how many"}
                      {time > 0 && ` · about ${fmtNum(time, time < 10 ? 1 : 0)} min ${once ? "of service" : "at each visit"}`}
                    </div>
                  </div>
                  <button className="btn-ghost btn-sm" onClick={() => set((x) => void x.equipment.splice(k, 1))} aria-label={`Remove ${e.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div
                    onFocusCapture={() => (typing.current = { quantity: e.quantity, perVisit: e.perVisit, groups: e.groups && [...e.groups], servicedFraction: e.servicedFraction })}
                    onBlurCapture={() => (typing.current = null)}
                  >
                    <NumberField
                      label="How many"
                      value={e.quantity}
                      stepper
                      onChange={(v) =>
                        change((x) => {
                          if (typing.current) {
                            Object.assign(x, structuredClone(typing.current));
                            if (!x.groups) delete x.groups;
                          }
                          setQuantity(x, v ?? 0);
                        })
                      }
                    />
                  </div>
                  {!once && <NumberField label="Checked at each visit" value={each} max={e.quantity || undefined} onChange={(v) => change((x) => setPerVisit(x, v ?? x.quantity, visitsPerCalendarMonth(pr.frequency)))} />}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Segmented
                    size="sm"
                    value={status}
                    onChange={(v) =>
                      change((x) => {
                        x.status = v;
                        // What is already there is not sold again.
                        if (v === "existing") x.billable = false;
                      })
                    }
                    options={DEVICE_STATUS}
                  />
                  <Segmented size="sm" value={e.location} onChange={(v) => change((x) => void (x.location = v))} options={[{ value: "interior", label: "Inside" }, { value: "exterior", label: "Outside" }]} />
                </div>
                {(status !== "existing" || e.billable) && (
                  <div className="space-y-3">
                    <Toggle checked={e.billable} onChange={(v) => change((x) => void (x.billable = v))} label="Charge for these devices" description="Listed with its own price." />
                    {e.billable && (
                      <div className="flex flex-wrap items-end gap-3">
                        <MoneyField label="Price each" className="w-36" cents={e.unitPriceCents} onChange={(v) => change((x) => void ((x.unitPriceCents = v), (x.priceSource = v == null ? "not_set" : "manual")))} placeholder="Not set" />
                        <div className="pb-2.5">
                          <Badge tone={e.priceSource === "not_set" ? "red" : e.priceSource === "historical_reference" ? "warn" : e.priceSource === "catalog_approved" ? "ok" : "info"}>{PRICE_FROM[e.priceSource]}</Badge>
                        </div>
                        <button className="btn-ghost btn-sm mb-1.5" onClick={() => setPriceFor(k)}>
                          <History size={14} /> Price options
                        </button>
                        {e.unitPriceCents != null && <div className="num mb-2.5 ml-auto text-[14px] font-semibold">{formatMoney(e.unitPriceCents * (e.quantity + e.reserveQuantity))}</div>}
                      </div>
                    )}
                  </div>
                )}
                <More inner label="Time and spares" note={[`${fmtNum(minutes, minutes % 1 ? 2 : 0)} min to service one`, status !== "existing" && `${fmtNum(e.installMinutesEach, e.installMinutesEach % 1 ? 1 : 0)} min to install one`, e.reserveQuantity > 0 && `${e.reserveQuantity} spare`].filter(Boolean).join(" · ")}>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div>
                      <span className="field-label flex items-center gap-1">Minutes to service one {confirmed ? <Lock size={11} /> : null}</span>
                      {confirmed ? (
                        <div className="flex items-center gap-2">
                          <div className="input num flex-1 !bg-surface3/60">{minutes}</div>
                          <button className="btn-ghost btn-sm" title="Use another time for this proposal" aria-label="Use another time for this proposal" onClick={() => { if (confirm("Use another time for this proposal only? Your confirmed standard stays as it is.")) change((x) => void ((x.serviceTimeSource = "user"), (x.serviceMinutesEach = minutes))); }}>
                            <Unlock size={14} />
                          </button>
                        </div>
                      ) : (
                        <NumberField name="Minutes to service one" value={e.serviceMinutesEach} step={0.25} decimal onChange={(v) => change((x) => void ((x.serviceMinutesEach = v ?? 0), (x.serviceTimeSource = "user")))} />
                      )}
                      <span className="mt-1 block"><ProvenanceBadge p={e.serviceTimeSource} /></span>
                    </div>
                    <div>
                      <NumberField label="Minutes to install one" value={e.installMinutesEach} step={0.5} decimal onChange={(v) => change((x) => void ((x.installMinutesEach = v ?? 0), (x.installTimeSource = "user")))} />
                      <span className="mt-1 block"><ProvenanceBadge p={e.installTimeSource} /></span>
                    </div>
                    <NumberField label="Spares" value={e.reserveQuantity} hint="Sold with the others, not checked at each visit" onChange={(v) => change((x) => void (x.reserveQuantity = v ?? 0))} />
                  </div>
                </More>
              </Card>
            );
          })}
        </div>
      </div>

      <MapsCard key={p.id} p={p} commit={props.commit} step={3} />

      <More label="Inspection areas" note={pr.zones.length ? pr.zones.map((z) => z.label).join(", ") : "None yet. They add time to the estimate."}>
        <div className="divide-hair -my-2">
          {pr.zones.map((z, k) => (
            <div key={z.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 py-3.5">
              <div className="min-w-0 flex-1 basis-[180px]">
                <div className="text-[14px] font-medium leading-snug">{z.label}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink3">
                  <ProvenanceBadge p={z.source} /> {z.interior ? "Inside" : "Outside"}
                </div>
              </div>
              <button className="btn-ghost btn-sm sm:order-last" onClick={() => set((x) => void x.zones.splice(k, 1))} aria-label={`Remove ${z.label}`}>
                <Trash2 size={15} />
              </button>
              <div className="grid w-full grid-cols-2 gap-3 sm:w-[252px]">
                <NumberField name={`Size of ${z.label}`} value={z.quantity} suffix={z.unit === "sqft" ? "sq ft" : z.unit === "linear_ft" ? "ft" : "areas"} onChange={(v) => set((x) => void (x.zones[k].quantity = v ?? 0))} />
                <NumberField name={`Pace for ${z.label}`} value={z.zoneType === "general_area" && z.source === "estimate" ? Math.round(p.assumptions.models[p.property.model].generalInspectionSqFtPerMin) : z.unit === "each" ? z.minutesPerUnit : Math.round(1 / z.minutesPerUnit)} suffix={z.unit === "each" ? "min ea" : "per min"} decimal onChange={(v) => set((x) => void ((x.zones[k].minutesPerUnit = z.unit === "each" ? v ?? 0 : 1 / Math.max(1, v ?? 1)), (x.zones[k].source = "user")))} />
              </div>
            </div>
          ))}
        </div>
        <button className="btn-secondary btn-sm mt-4" onClick={() => setSheet("zone")}><Plus size={14} /> Area</button>
      </More>

      <More label="Treatments" note={pr.treatments.length ? pr.treatments.map((t) => t.label).join(", ") : "None yet. They add time to the estimate."}>
        <div className="divide-hair -my-2">
          {pr.treatments.map((t, k) => (
            <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 py-3.5">
              <div className="min-w-0 flex-1 basis-[180px]">
                <div className="text-[14px] font-medium leading-snug">{t.label}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink3">
                  <ProvenanceBadge p={t.source} /> per {t.unit}
                </div>
              </div>
              <button className="btn-ghost btn-sm sm:order-last" onClick={() => set((x) => void x.treatments.splice(k, 1))} aria-label={`Remove ${t.label}`}>
                <Trash2 size={15} />
              </button>
              <div className="grid w-full grid-cols-2 gap-3 sm:w-[400px] sm:grid-cols-[110px_110px_1fr]">
                <NumberField name={`Number of ${t.label}`} value={t.quantity} suffix="qty" decimal onChange={(v) => set((x) => void (x.treatments[k].quantity = v ?? 0))} />
                <NumberField name={`Minutes for each ${t.label}`} value={t.minutesPerUnit} suffix="min" decimal onChange={(v) => set((x) => void ((x.treatments[k].minutesPerUnit = v ?? 0), (x.treatments[k].source = "user")))} />
                <Segmented size="sm" className="col-span-2 sm:col-span-1" value={t.phase} onChange={(v) => set((x) => void (x.treatments[k].phase = v))} options={[{ value: "initial", label: "First" }, { value: "recurring", label: "Regular" }, { value: "both", label: "Both" }]} />
              </div>
            </div>
          ))}
        </div>
        <button className="btn-secondary btn-sm mt-4" onClick={() => setSheet("treatment")}><Plus size={14} /> Treatment</button>
      </More>
      {(pr.zones.length > 0 || pr.treatments.length > 0) && <p className="text-[12.5px] leading-snug text-ink3">Times marked Estimate are planning figures from the app. Change one and it counts as measured for this proposal.</p>}

      <Sheet open={sheet === "equipment"} onClose={() => setSheet(null)} title="Add equipment">
        <div className="divide-hair">
          {(catalog ?? []).filter((c) => c.approvalStatus !== "archived").map((c) => (
            <button key={c.id} className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => { set((x) => void x.equipment.push(allocationFromCatalog(c, 0))); setSheet(null); }}>
              <div className="min-w-0">
                <div className="text-[14px] font-medium">{c.name}</div>
                <div className="text-[12px] text-ink3">{c.category} · {c.serviceMinutes} min service ({c.serviceSource})</div>
              </div>
              <div className="num shrink-0 text-[13px] text-ink2">{c.unitPriceCents != null && c.approvalStatus === "approved_active" ? formatMoney(c.unitPriceCents) : "No price"}</div>
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={sheet === "zone"} onClose={() => setSheet(null)} title="Add inspection area">
        <div className="divide-hair">
          {ZONE_PRESETS.map((z) => (
            <button key={z.key} className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => { set((x) => void x.zones.push(zoneFromPreset(z, z.key === "general_area" && p.property.squareFeet ? Math.round(p.property.squareFeet * (p.property.interiorCoverage ?? p.assumptions.models[p.property.model].interiorCoverage)) : z.unit === "each" ? 1 : 0))); setSheet(null); }}>
              <div>
                <div className="text-[14px] font-medium">{z.label}</div>
                {z.hint && <div className="text-[12px] text-ink3">{z.hint}</div>}
              </div>
              <span className="num text-[12px] text-ink3">{z.unit === "each" ? `${z.minutesPerUnit} min` : `${Math.round(1 / z.minutesPerUnit)}/min`}</span>
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={sheet === "treatment"} onClose={() => setSheet(null)} title="Add treatment activity">
        <div className="divide-hair">
          {sortedTreatments.map((t) => (
            <button key={t.key} className={clsx("flex w-full items-center justify-between gap-3 py-3 text-left", !t.services.some((s) => pr.services.includes(s)) && "opacity-60")} onClick={() => { set((x) => void x.treatments.push(treatmentFromPreset(t, 1))); setSheet(null); }}>
              <div>
                <div className="text-[14px] font-medium">{t.label}</div>
                <div className="text-[12px] text-ink3">per {t.unit} · {t.phase}</div>
              </div>
              <span className="num text-[12px] text-ink3">{t.minutesPerUnit} min</span>
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={priceFor != null} onClose={() => setPriceFor(null)} title="Equipment price options">
        {priceFor != null && pr.equipment[priceFor] && (() => {
          const e = pr.equipment[priceFor];
          const cat = catalog?.find((c) => c.id === e.catalogItemId);
          const hist = (historicalEquip ?? []).filter((h) => (e.location === "interior" ? /tin cat/i.test(h.program) : /exterior/i.test(h.program)));
          return (
            <div className="space-y-3">
              {cat?.unitPriceCents != null && cat.approvalStatus === "approved_active" ? (
                <button className="card flex w-full items-center justify-between p-3.5 text-left" onClick={() => { set((x) => void ((x.equipment[priceFor].unitPriceCents = cat.unitPriceCents), (x.equipment[priceFor].priceSource = "catalog_approved"))); setPriceFor(null); }}>
                  <span><b>Approved catalog price</b><br /><span className="text-[12px] text-ink3">Effective {cat.effectiveDate}</span></span>
                  <span className="num font-semibold">{formatMoney(cat.unitPriceCents)}</span>
                </button>
              ) : (
                <Callout tone="warn">No approved active catalog price for this item. Set one in Knowledge & Pricing › Equipment, or enter a customer-specific price.</Callout>
              )}
              {hist.map((h) => (
                <button key={h.id} className="card flex w-full items-center justify-between p-3.5 text-left" onClick={() => { set((x) => void ((x.equipment[priceFor].unitPriceCents = h.priceCents), (x.equipment[priceFor].priceSource = "historical_reference"))); setPriceFor(null); }}>
                  <span><b>{h.customer}</b><br /><span className="text-[12px] text-warn">Customer-specific historical price — use only by choice</span></span>
                  <span className="num font-semibold">{formatMoney(h.priceCents)}</span>
                </button>
              ))}
              <MoneyField label="Customer-specific override" cents={e.unitPriceCents} onChange={(v) => set((x) => void ((x.equipment[priceFor].unitPriceCents = v), (x.equipment[priceFor].priceSource = v == null ? "not_set" : "customer_override")))} />
            </div>
          );
        })()}
      </Sheet>
    </div>
  );
}
