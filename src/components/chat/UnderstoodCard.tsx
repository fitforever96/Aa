"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { ChevronDown, PencilLine, X } from "lucide-react";
import { Badge, Card, MoneyField, NumberField, Segmented, Spinner, TextField } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { useToast } from "@/components/shell/Toast";
import { DurationField } from "@/components/DurationField";
import { FrequencyEditor } from "@/components/proposal/FrequencyEditor";
import { editQuote } from "@/lib/composer/edit";
import { TIMES } from "@/lib/engine/labor";
import { formatMoney } from "@/lib/engine/money";
import { timesOption } from "@/lib/quote/labor";
import { correct, DEVICE_STATUS, openQuestion, STATE_LABEL, stripFrame, understood, understoodStrip, type Correction, type Understood } from "@/lib/quote/understood";
import type { DeviceStatus, Proposal, TermOrigin } from "@/lib/types";

const ORIGIN: Record<TermOrigin, string> = { request: "Your words", attachment: "From your file", engine: "Worked out by the app", editor: "Set by hand", negotiation: "Agreed change", default: "Standard setting" };
const TONE = { confirmed: "ok", zero: "ok", waived: "ok", included: "ok", excluded: "neutral", estimated: "warn", unknown: "warn" } as const;

/** What the quote is built on, above the preview: one line to check at a glance, every fact with its source below. */
export function UnderstoodCard({ proposal, busy, onAnswer, onSay }: { proposal: Proposal; busy: boolean; onAnswer: (question: string) => void; /** Tells Claude, so the wording follows. Without it a correction only changes the facts. */ onSay?: (text: string) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const groups = useMemo(() => understood(proposal), [proposal]);
  // Only one question stands open: while Claude waits for an answer, one that can wait does.
  const asked = !!proposal.chat?.at(-1)?.questions?.length;
  const question = useMemo(() => [openQuestion(proposal)].find((q) => q && (q.blocking || !asked)) ?? null, [proposal, asked]);
  const services = groups.filter((g) => g.programId);
  const frame = useMemo(() => stripFrame(groups), [groups]);
  const site = frame.filter((i) => i.kind === "site");
  const shown = frame.filter((i) => i.kind !== "site");
  const one = services.length === 1;

  const run = async (say: string, change: Parameters<typeof editQuote>[1]) => {
    setSaving(true);
    try {
      const r = await editQuote(proposal.id, change, { say, stamp: proposal.updatedAt });
      setEditing(null);
      const first = r.turn.changes?.[0];
      toast(first ?? "Confirmed.", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save that change.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-5" aria-label="What I understood">
      <div className="hud-section mb-2.5">What I understood</div>
      <Card hud pad={false} className="overflow-hidden">
        <button className="flex w-full items-start gap-3 px-4 py-3.5 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="min-w-0 flex-1 space-y-1.5">
            {!one && site.length > 0 && <Strip items={site} />}
            {services.map((g) => (
              // The strip is worked out per service, so each line stands on its own.
              <span key={g.programId} className="block">
                {!one && <span className="hud-mono mb-0.5 block text-[10px] uppercase text-ink3">{g.name}</span>}
                <Strip items={[...(one ? site : []), ...understoodStrip([g, ...groups.filter((x) => !x.programId && one)]), ...(one ? shown : [])]} />
              </span>
            ))}
            {!one && shown.length > 0 && <Strip items={shown} />}
          </span>
          <ChevronDown size={17} className={clsx("mt-1 shrink-0 text-ink3 transition-transform duration-300", open && "rotate-180")} />
        </button>

        {question && (
          <div className="border-t hairline bg-warn/[0.06] px-4 py-3" role="group" aria-label="Question">
            <p className="text-[14px] font-semibold leading-snug">{question.text}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {question.options.map((o) => (
                <button key={o.label} className="btn-secondary !py-2.5 text-[13.5px]" disabled={busy || saving} onClick={() => void run(`${question.text} ${o.label}.`, o.apply)}>
                  {o.label}
                </button>
              ))}
              <button className="btn-ghost !py-2.5 text-[13.5px]" disabled={busy} onClick={() => onAnswer(question.text)}>
                {question.options.length ? "Something else" : "Answer in chat"}
              </button>
            </div>
            {!question.blocking && question.id.startsWith("compare:") && <p className="mt-1.5 text-[12px] text-ink3">Your price stays until you choose another one.</p>}
            {!question.blocking && !question.id.startsWith("compare:") && <p className="mt-1.5 text-[12px] text-ink3">The proposal is fine either way. This is for your worksheet and the branch.</p>}
          </div>
        )}

        <Collapse open={open}>
          <div className="border-t hairline">
            {groups.map((g) => (
              <div key={g.programId ?? "all"} className="border-b hairline last:border-b-0">
                <div className="hud-mono px-4 pt-3 text-[10px] uppercase text-ink3">{g.name}</div>
                <ul>
                  {g.items.map((i) => (
                    <li key={i.id} className="px-4 py-2.5">
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-[14.5px] font-semibold">{i.label}</span>
                            <Badge tone={TONE[i.state]}>{STATE_LABEL[i.state]}</Badge>
                          </div>
                          {i.detail && <p className="mt-0.5 text-[12.5px] leading-snug text-ink3">{i.detail}</p>}
                          {i.source && (
                            <p className="mt-1 border-l-2 border-red/50 pl-2 text-[12.5px] leading-snug text-ink2">
                              <span className="text-ink3">{i.origin ? ORIGIN[i.origin] : "Source"}: </span>“{i.source}”
                            </p>
                          )}
                        </div>
                        {i.edit === "drop" && (
                          <button className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink3 hover:bg-surface2 hover:text-ink" disabled={busy || saving} aria-label={`Remove: ${i.label}`} onClick={() => void run(`Removed: ${i.label}.`, (p) => correct(p, i, { edit: "drop" }))}>
                            <X size={16} />
                          </button>
                        )}
                        {i.edit !== "none" && i.edit !== "drop" && (
                          <button className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink3 hover:bg-surface2 hover:text-ink" disabled={busy || saving} aria-expanded={editing === i.id} aria-label={`Correct: ${i.label}`} onClick={() => setEditing(editing === i.id ? null : i.id)}>
                            <PencilLine size={16} />
                          </button>
                        )}
                      </div>
                      {editing === i.id && (
                        <Corrector
                          item={i}
                          saving={saving}
                          onCancel={() => setEditing(null)}
                          onSave={(changes) => {
                            const said = changes.find((c) => c.edit === "site" || c.edit === "audience");
                            // The text was written for the kind of site and the reader, so Claude hears about it.
                            if (said && "text" in said && onSay) {
                              setEditing(null);
                              return onSay(said.edit === "site" ? `Kind of site: ${said.text.trim()}. Keep the deal as it is.` : `Write it for ${said.text.trim()}. Keep the deal as it is.`);
                            }
                            void run(`Corrected: ${i.label}.`, (p) => {
                              for (const c of changes) correct(p, i, c);
                            });
                          }}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="px-4 py-3 text-[12px] leading-snug text-ink3">Every screen, the PDF and the worksheet use these facts. Amounts are only ever yours or worked out by the app.</p>
          </div>
        </Collapse>
      </Card>
    </section>
  );
}

/** Facts on one line, worked-out ones in amber. */
function Strip({ items }: { items: Understood[] }) {
  return (
    <span className="block text-[15px] font-medium leading-relaxed" data-testid="understood-strip">
      {items.map((i, n) => (
        <span key={i.id}>
          {n > 0 && <span className="text-red"> · </span>}
          <span className={clsx(i.label.length < 30 && "whitespace-nowrap", (i.state === "estimated" || i.state === "unknown") && "text-warn")}>
            {i.label}
            {i.state === "estimated" && <span className="sr-only"> (estimated)</span>}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Change one fact where it is shown. */
function Corrector({ item, saving, onSave, onCancel }: { item: Understood; saving: boolean; onSave: (c: Correction[]) => void; onCancel: () => void }) {
  const [n, setN] = useState<number | null>(item.value ?? null);
  const [status, setStatus] = useState<DeviceStatus | null>(item.status ?? null);
  const [unit, setUnit] = useState(item.unit ?? "visit");
  const [frequency, setFrequency] = useState(item.frequency ?? { kind: "monthly" as const });
  const [text, setText] = useState(item.text ?? "");
  const [zero, setZero] = useState<"zero" | "waived" | "included">(item.state === "waived" || item.state === "included" ? item.state : "zero");
  const changes: Correction[] = [];
  if (item.edit === "count") {
    if (n != null && n !== item.value) changes.push({ edit: "count", value: n });
    if (status && status !== item.status) changes.push({ edit: "status", status });
  } else if (item.edit === "perVisit" && n) changes.push({ edit: "perVisit", value: n });
  else if (item.edit === "months" && n) changes.push({ edit: "months", value: n });
  else if (item.edit === "cadence") changes.push({ edit: "cadence", frequency });
  else if (item.edit === "money" && n != null) changes.push({ edit: "money", cents: n, ...(item.unit ? { unit } : {}) });
  else if ((item.edit === "site" || item.edit === "audience") && text.trim() && text.trim() !== item.text) changes.push({ edit: item.edit, text });
  else if (item.edit === "setup" && n != null) changes.push({ edit: "setup", cents: n, ...(n === 0 ? { state: zero } : {}) });
  else if (item.edit === "time" && n != null && n !== item.value) changes.push({ edit: "time", minutes: n });
  else if (item.edit === "doors" && n != null && n !== item.value) changes.push({ edit: "doors", value: n });
  return (
    <div className="mt-2.5 space-y-3 rounded-xl border hairline bg-surface2/60 p-3">
      {item.edit === "count" && (
        <>
          <NumberField label="How many on the site" value={n} allowNull onChange={setN} />
          <div>
            <span className="field-label">Already there, or part of this job?</span>
            <Segmented value={status ?? ("" as DeviceStatus)} onChange={setStatus} options={DEVICE_STATUS} />
          </div>
        </>
      )}
      {item.edit === "perVisit" && <NumberField label="How many at each service" value={n} allowNull onChange={setN} hint="Enter the full count when every device is inspected each time." />}
      {item.edit === "months" && <NumberField label="Length of the agreement" value={n} allowNull suffix="months" onChange={setN} />}
      {item.edit === "site" && <TextField label="What kind of site is it?" value={text} onChange={setText} placeholder="Distribution warehouse" hint="Decides what the text puts first. Services and prices stay." />}
      {item.edit === "audience" && <TextField label="Who reads it and decides?" value={text} onChange={setText} placeholder="ownership, the plant manager" hint="Guides the wording and isn’t printed." />}
      {item.edit === "cadence" && <FrequencyEditor value={frequency} onChange={setFrequency} />}
      {item.edit === "time" && <DurationField label="Billable time, everyone together" minutes={n} onChange={setN} />}
      {item.edit === "doors" && <NumberField label="Doors serviced at each service" value={n} allowNull onChange={setN} />}
      {item.edit === "setup" && item.base != null && (
        <div>
          <span className="field-label">Times the regular price</span>
          <div className="flex flex-wrap gap-2">
            {TIMES.quick.map((x) => (
              <button key={x} type="button" className="chip" disabled={saving} onClick={() => onSave([{ edit: "times", times: x }])}>
                {timesOption(x, item.base!)}
              </button>
            ))}
          </div>
        </div>
      )}
      {(item.edit === "money" || item.edit === "setup") && <MoneyField label={item.edit === "setup" ? "Initial charge" : "Price"} cents={n} onChange={setN} hint={item.edit === "setup" ? "0 means there is none." : undefined} />}
      {item.edit === "money" && item.unit && (
        <Segmented
          value={unit}
          onChange={setUnit}
          options={[
            { value: "visit", label: "Per service" },
            { value: "month", label: "Per month" },
          ]}
        />
      )}
      {item.edit === "setup" && n === 0 && (
        <Segmented
          value={zero}
          onChange={setZero}
          options={[
            { value: "zero", label: "None" },
            { value: "waived", label: "Waived" },
            { value: "included", label: "Included" },
          ]}
        />
      )}
      <div className="flex gap-2">
        <button className="btn-primary !py-2.5 text-[13.5px]" disabled={saving || !changes.length} onClick={() => onSave(changes)}>
          {saving && <Spinner size={14} />} Save{(item.edit === "money" || item.edit === "setup") && n != null && n !== item.value ? ` ${formatMoney(n)}` : ""}
        </button>
        <button className="btn-ghost !py-2.5 text-[13.5px]" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
