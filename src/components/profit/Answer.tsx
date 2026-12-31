"use client";

import { useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field, MoneyField, NumberField, Segmented, TextField, Toggle } from "@/components/ui";
import { DurationField } from "@/components/DurationField";
import { visitHours, type Commission, type CostLine, type Costs, type Job, type Missing, type OtherCost, type Per, type Profit } from "@/lib/engine/profit";
import { fmtNum, formatMinutes } from "@/lib/engine/money";
import { uid } from "@/lib/ids";
import { deviceNoun } from "@/lib/quote/ledger";

/** What can be answered or changed on the worksheet. */
export type Ask = { field: "wage" | "sales" | "production" | "other" } | { field: "supplies" | "visits" | "months" | "time" | "once"; jobId: string } | { field: "equipment" | "work"; jobId: string; refId: string };
export const askKey = (a: Ask) => [a.field, "refId" in a ? a.refId : "jobId" in a ? a.jobId : ""].filter(Boolean).join(":");

/** The form for an open question. Null when it has to be settled in the quote itself. */
export function askOf(m: Missing): Ask | null {
  switch (m.field) {
    case "quote":
    case "price":
      return null;
    case "equipment":
    case "work":
      return { field: m.field, jobId: m.jobId!, refId: m.refId! };
    case "first":
      return { field: "once", jobId: m.jobId! };
    case "supplies":
    case "visits":
    case "months":
    case "time":
      return { field: m.field, jobId: m.jobId! };
    default:
      return { field: m.field };
  }
}

/** The form behind a cost line, when there is something to change. */
export function askFor(l: CostLine): Ask | null {
  const [kind, id] = l.id.split(":");
  if (kind === "labor") return { field: "time", jobId: id };
  if (kind === "once" || kind === "supplies") return { field: kind, jobId: id };
  if (kind === "work") return { field: "work", jobId: l.jobId!, refId: id };
  if (kind === "equipment") return l.formula.includes("nothing to buy") ? null : { field: "equipment", jobId: l.jobId!, refId: id };
  return kind === "sales" || kind === "production" || kind === "other" ? { field: kind } : null;
}

interface Props {
  ask: Ask;
  costs: Costs;
  profit: Profit;
  onSave: (change: (c: Costs) => void) => void;
  onCancel?: () => void;
}

/** A figure entered here is the rep's own from now on. */
const mine = (c: Costs, ...ids: string[]) => {
  if (c.usual) c.usual = c.usual.filter((x) => !ids.includes(x));
};

function Buttons({ ready, onSave, onNone, none = "None", onCancel, extra }: { ready: boolean; onSave: () => void; onNone?: () => void; none?: string; onCancel?: () => void; extra?: ReactNode }) {
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-2">
      <button className="btn-primary min-w-[96px]" disabled={!ready} onClick={onSave}>
        Save
      </button>
      {onNone && (
        <button className="btn-secondary" onClick={onNone}>
          {none}
        </button>
      )}
      {extra}
      {onCancel && (
        <button className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

/** One question, one set of fields. Blank stays unknown; None is an answer. */
export function Answer({ ask, costs, profit, onSave, onCancel }: Props) {
  const job = "jobId" in ask ? profit.jobs.find((j) => j.id === ask.jobId) : undefined;
  if (ask.field === "wage") return <Wage {...{ costs, onSave, onCancel }} />;
  if (ask.field === "sales" || ask.field === "production") return <CommissionForm who={ask.field} {...{ costs, onSave, onCancel }} />;
  if (ask.field === "other") return <Others {...{ costs, profit, onSave, onCancel }} />;
  if (!job) return null;
  if (ask.field === "supplies") return <Supplies {...{ job, costs, profit, onSave, onCancel }} />;
  if (ask.field === "equipment") return <Equipment refId={ask.refId} {...{ job, costs, onSave, onCancel }} />;
  if (ask.field === "work") return <WorkForm refId={ask.refId} {...{ job, costs, onSave, onCancel }} />;
  if (job.planned && (ask.field === "time" ? job.time.minutes == null : ask.field === "once" && !job.once)) return <TotalTimeForm first={ask.field === "once"} {...{ job, onSave, onCancel }} />;
  if (ask.field === "time") return <VisitTimeForm {...{ job, costs, onSave, onCancel }} />;
  if (ask.field === "once") return <CrewForm {...{ job, costs, onSave, onCancel }} />;
  return <CountForm field={ask.field as "visits" | "months"} {...{ job, costs, onSave, onCancel }} />;
}

type Form = Pick<Props, "costs" | "onSave" | "onCancel">;

function WorkForm({ job, refId, costs, onSave, onCancel }: Form & { job: Job; refId: string }) {
  const [minutes, setMinutes] = useState<number | null>(costs.work?.[refId] ?? null);
  return (
    <>
      <NumberField label={job.recurring ? "Minutes added to each visit" : "Minutes added to the job"} value={minutes} onChange={setMinutes} allowNull min={0} suffix="min" className="max-w-[220px]" />
      <Buttons ready={minutes != null} onSave={() => onSave((c) => void (c.work = { ...c.work, [refId]: minutes! }))} onCancel={onCancel} />
    </>
  );
}

function Wage({ costs, onSave, onCancel }: Form) {
  const [cents, setCents] = useState<number | null>(costs.wage ?? null);
  return (
    <>
      <MoneyField label="Labor cost per person, per hour" cents={cents} onChange={setCents} className="max-w-[220px]" />
      <Buttons
        ready={cents != null}
        onCancel={onCancel}
        onSave={() =>
          onSave((c) => {
            c.wage = cents!;
            mine(c, "wage");
          })
        }
      />
    </>
  );
}

function Supplies({ job, costs, profit, onSave, onCancel }: Form & { job: Job; profit: Profit }) {
  const now = costs.supplies?.[job.id];
  const others = profit.jobs.filter((j) => j.id !== job.id && !costs.supplies?.[j.id]);
  const [cents, setCents] = useState<number | null>(now?.cents ?? null);
  const [per, setPer] = useState<Per>(now?.per ?? (job.recurring ? "visit" : "once"));
  const [all, setAll] = useState(others.length > 0);
  const save = (value: number) =>
    onSave((c) => {
      const ids = [job.id, ...(all ? others.map((j) => j.id) : [])];
      c.supplies = { ...c.supplies, ...Object.fromEntries(ids.map((id) => [id, { cents: value, per }])) };
      mine(c, ...ids.map((id) => `supplies:${id}`));
    });
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <MoneyField label="Supplies and materials" cents={cents} onChange={setCents} className="w-[160px]" />
        {job.recurring && <Segmented size="sm" value={per} onChange={setPer} options={[{ value: "visit", label: "Each visit" }, { value: "month", label: "Each month" }, { value: "once", label: "Once" }]} className="mb-1 min-w-[230px]" />}
      </div>
      {others.length > 0 && <Toggle checked={all} onChange={setAll} label={<span className="text-[14px]">Use this for every service</span>} />}
      <Buttons ready={cents != null} onCancel={onCancel} onSave={() => save(cents!)} onNone={() => save(0)} />
    </>
  );
}

function Equipment({ refId, job, costs, onSave, onCancel }: Form & { refId: string; job: Job }) {
  const d = job.devices.find((x) => x.id === refId);
  const [cents, setCents] = useState<number | null>(costs.equipment?.[refId] ?? null);
  const save = (value: number) =>
    onSave((c) => {
      c.equipment = { ...c.equipment, [refId]: value };
    });
  return (
    <>
      <MoneyField label={`Cost of one ${d ? deviceNoun(d.tag, 1) : "device"}`} cents={cents} onChange={setCents} hint={d ? `${fmtNum(d.buy)} to buy` : undefined} className="max-w-[260px]" />
      <Buttons ready={cents != null} onCancel={onCancel} onSave={() => save(cents!)} onNone={() => save(0)} none="No cost" />
    </>
  );
}

function CommissionForm({ who, costs, onSave, onCancel }: Form & { who: "sales" | "production" }) {
  const now = costs[who];
  const [kind, setKind] = useState<"service" | "all" | "flat">(now?.kind === "flat" ? "flat" : now?.kind === "rate" ? now.on : "service");
  const [pct, setPct] = useState<number | null>(now?.kind === "rate" ? now.pct : null);
  const [cents, setCents] = useState<number | null>(now?.kind === "flat" ? now.cents : null);
  const save = (value: Commission) =>
    onSave((c) => {
      c[who] = value;
      mine(c, who);
    });
  return (
    <>
      <Segmented size="sm" value={kind} onChange={setKind} options={[{ value: "service", label: "% of service" }, { value: "all", label: "% of total" }, { value: "flat", label: "Dollars" }]} className="max-w-[360px]" />
      <div className="mt-3 max-w-[200px]">
        {kind === "flat" ? <MoneyField label="Amount for this deal" cents={cents} onChange={setCents} /> : <NumberField label="Rate" value={pct} onChange={setPct} allowNull decimal max={100} suffix="%" />}
      </div>
      <Buttons ready={kind === "flat" ? cents != null : pct != null} onCancel={onCancel} onNone={() => save({ kind: "none" })} onSave={() => save(kind === "flat" ? { kind: "flat", cents: cents! } : { kind: "rate", pct: pct!, on: kind })} />
    </>
  );
}

const PRESETS = ["Travel", "Reporting", "Miscellaneous"];
function Others({ costs, profit, onSave, onCancel }: Form & { profit: Profit }) {
  const recurring = profit.jobs.some((j) => j.recurring);
  const [rows, setRows] = useState<(Omit<OtherCost, "cents"> & { cents: number | null })[]>(() => (costs.other?.length ? costs.other.map((o) => ({ ...o })) : [{ id: uid("oth"), label: "Travel", cents: null, per: recurring ? "visit" : "once" }]));
  const set = (i: number, v: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...v } : r)));
  const filled = rows.filter((r) => r.cents != null);
  const save = (list: OtherCost[]) =>
    onSave((c) => {
      c.other = list;
      mine(c, "other");
    });
  return (
    <>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={r.id} className="flex flex-wrap items-end gap-2">
            <TextField label="What for" value={r.label} onChange={(label) => set(i, { label })} className="min-w-[130px] flex-1" />
            <MoneyField label="Amount" cents={r.cents} onChange={(cents) => set(i, { cents })} className="w-[120px]" />
            {recurring && <Segmented size="sm" value={r.per} onChange={(per) => set(i, { per })} options={[{ value: "visit", label: "Visit" }, { value: "month", label: "Month" }, { value: "once", label: "Once" }]} className="mb-1 min-w-[180px]" />}
            {rows.length > 1 && (
              <button className="btn-ghost btn-sm mb-1.5" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove ${r.label || "this cost"}`}>
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button className="btn-ghost btn-sm mt-2" onClick={() => setRows([...rows, { id: uid("oth"), label: PRESETS.find((x) => !rows.some((r) => r.label === x)) ?? "", cents: null, per: "once" }])}>
        <Plus size={14} /> Another cost
      </button>
      <Buttons ready={filled.length > 0 && filled.every((r) => r.label.trim())} onCancel={onCancel} onNone={() => save([])} onSave={() => save(filled.map((r) => ({ ...r, label: r.label.trim(), cents: r.cents! })))} />
    </>
  );
}

/** One time for everyone together. The planning estimate is offered, and never filled in. */
function TotalTimeForm({ job, first, onSave, onCancel }: Pick<Form, "onSave" | "onCancel"> & { job: Job; first: boolean }) {
  const [minutes, setMinutes] = useState<number | null>(null);
  const regular = first && job.recurring ? job.time.minutes : null;
  const guess = first && job.recurring ? 0 : (job.planned?.estimate ?? 0);
  const save = (value: number) =>
    onSave((c) => {
      if (first) c.once = { ...c.once, [job.id]: { people: 1, hours: value / 60, days: 1 } };
      else c.visit = { ...c.visit, [job.id]: visitHours(job, value / 60) };
    });
  return (
    <>
      <DurationField label={first ? (job.recurring ? "Time for the first service" : "Time for the job") : "Time for one service"} name={first ? "Time for the first service" : "Time for one service"} minutes={minutes} onChange={setMinutes} className="max-w-[260px]" />
      <Buttons
        ready={minutes != null}
        onSave={() => save(minutes!)}
        onCancel={onCancel}
        extra={
          regular != null ? (
            <button className="btn-secondary" onClick={() => save(regular)}>
              Same as a regular service, {formatMinutes(regular)}
            </button>
          ) : guess > 0 ? (
            <button className="btn-secondary" onClick={() => save(guess)}>
              Use the planning estimate, {formatMinutes(guess)}
            </button>
          ) : undefined
        }
      />
    </>
  );
}

function VisitTimeForm({ job, costs, onSave, onCancel }: Form & { job: Job }) {
  const own = costs.visit?.[job.id];
  const devices = job.devices.filter((d) => d.total > 0);
  const [people, setPeople] = useState<number | null>(job.time.people);
  const [fixed, setFixed] = useState<number | null>(job.time.fixed);
  const [each, setEach] = useState<Record<string, number>>(job.time.each);
  const [hours, setHours] = useState<number | null>(null);
  const [byTotal, setByTotal] = useState(false);
  const minutes = people != null && fixed != null ? people * fixed + devices.reduce((a, d) => a + d.perVisit * (each[d.id] ?? 0), 0) : null;
  return (
    <>
      <Segmented size="sm" value={byTotal ? "total" : "parts"} onChange={(v) => setByTotal(v === "total")} options={[{ value: "parts", label: "Minutes" }, { value: "total", label: "Total hours" }]} className="mb-3 max-w-[260px]" />
      {byTotal ? (
        <NumberField label="Person-hours for one visit" value={hours} onChange={setHours} allowNull decimal suffix="h" hint={devices.length ? "Minutes per device are kept, so more devices still take more time." : undefined} className="max-w-[260px]" />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:max-w-[420px]">
          <NumberField label="People" value={people} onChange={(v) => setPeople(v && Math.max(1, Math.round(v)))} allowNull min={1} max={20} />
          <NumberField label={devices.length ? "Minutes besides devices" : "Minutes each"} value={fixed} onChange={setFixed} allowNull decimal suffix="min" />
          {devices.map((d) => (
            <NumberField key={d.id} label={`Minutes per ${deviceNoun(d.tag, 1)}`} value={each[d.id] ?? 0} onChange={(v) => setEach({ ...each, [d.id]: v ?? 0 })} decimal suffix="min" hint={`${fmtNum(d.perVisit, Number.isInteger(d.perVisit) ? 0 : 1)} at each visit`} className="col-span-2 sm:col-span-1" />
          ))}
        </div>
      )}
      {!byTotal && minutes != null && <p className="mt-2 text-[12.5px] text-ink3">{fmtNum(minutes / 60, 2)} person-hours for one visit</p>}
      <Buttons
        ready={byTotal ? hours != null : people != null && fixed != null}
        onCancel={onCancel}
        onSave={() =>
          onSave((c) => {
            c.visit = { ...c.visit, [job.id]: byTotal ? visitHours(job, hours!) : { people: people!, fixed: fixed!, each } };
          })
        }
        extra={
          own && (
            <button
              className="btn-secondary"
              onClick={() =>
                onSave((c) => {
                  delete c.visit?.[job.id];
                })
              }
            >
              {job.planned ? "Use the time from the Labor step" : "Use the app’s estimate"}
            </button>
          )
        }
      />
    </>
  );
}

function CrewForm({ job, costs, onSave, onCancel }: Form & { job: Job }) {
  const now = job.once;
  const [people, setPeople] = useState<number | null>(now?.people ?? null);
  const [hours, setHours] = useState<number | null>(now?.hours ?? null);
  const [days, setDays] = useState<number | null>(now?.days ?? 1);
  const total = people && hours != null && days ? people * hours * days : null;
  return (
    <>
      <div className="grid grid-cols-3 gap-3 sm:max-w-[420px]">
        <NumberField label="People" value={people} onChange={(v) => setPeople(v && Math.max(1, Math.round(v)))} allowNull min={1} max={50} />
        <NumberField label="Hours a day" value={hours} onChange={setHours} allowNull decimal max={24} />
        <NumberField label="Days" value={days} onChange={(v) => setDays(v && Math.max(1, Math.round(v)))} allowNull min={1} max={365} />
      </div>
      {total != null && <p className="mt-2 text-[12.5px] text-ink3">{fmtNum(total, Number.isInteger(total) ? 0 : 2)} person-hours in total</p>}
      <Buttons
        ready={!!people && hours != null && !!days}
        onCancel={onCancel}
        onSave={() =>
          onSave((c) => {
            c.once = { ...c.once, [job.id]: { people: people!, hours: hours!, days: days! } };
          })
        }
        extra={
          costs.once?.[job.id] && (
            <button
              className="btn-secondary"
              onClick={() =>
                onSave((c) => {
                  delete c.once?.[job.id];
                })
              }
            >
              {job.planned ? "Use the time from the Labor step" : "Use the app’s estimate"}
            </button>
          )
        }
      />
    </>
  );
}

function CountForm({ field, job, costs, onSave, onCancel }: Form & { field: "visits" | "months"; job: Job }) {
  const own = costs[field]?.[job.id];
  const [n, setN] = useState<number | null>(own ?? (field === "visits" ? job.visits : job.billed));
  return (
    <>
      <Field label={field === "visits" ? "Visits in the term" : "Months billed"} hint={field === "visits" ? job.visitsNote : undefined} className="max-w-[260px]">
        <NumberField value={n} onChange={(v) => setN(v && Math.round(v))} allowNull max={5000} />
      </Field>
      <Buttons
        ready={!!n}
        onCancel={onCancel}
        onSave={() =>
          onSave((c) => {
            c[field] = { ...c[field], [job.id]: n! };
          })
        }
        extra={
          own != null && (
            <button
              className="btn-secondary"
              onClick={() =>
                onSave((c) => {
                  delete c[field]?.[job.id];
                })
              }
            >
              Use the quote’s count
            </button>
          )
        }
      />
    </>
  );
}
