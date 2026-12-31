"use client";

import { useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ChevronDown, Lock, Pencil, Scale } from "lucide-react";
import { Callout, Card, Segmented, SectionTitle, Spinner } from "@/components/ui";
import { Collapse, Rolling } from "@/components/motion";
import { useToast } from "@/components/shell/Toast";
import type { Group, Sums, View } from "@/lib/engine/profit";
import { SOURCE, hrs, pct, usd } from "@/lib/profit/format";
import { updateProfitSettings, usualFrom } from "@/lib/profit/sheet";
import type { Proposal } from "@/lib/types";
import { Answer, askFor, askKey, askOf, type Ask } from "./Answer";
import { ReviewPanel } from "./ReviewPanel";
import { WhatIf } from "./WhatIf";
import { keep, useHost } from "@/components/desktop/keep";
import { MarginFirst } from "@/components/desktop/MarginFirst";
import { DeskProfit } from "@/components/desktop/Profit";
import { Scenarios } from "@/components/desktop/Scenarios";
import { inServices, onDesktop } from "@/lib/desktop/scope";
import { useSheet } from "./useSheet";
import { useAI } from "@/lib/client";

const VIEW: Record<View, string> = { combined: "Combined", initial: "One-time", recurring: "Recurring" };
const GROUP: Record<Group, string> = { labor: "Labor", equipment: "Equipment", supplies: "Supplies", commission: "Commissions", other: "Other costs" };

function Figure({ label, cents, text, sub, tone }: { label: string; cents?: number | null; text?: string; sub?: string; tone?: string }) {
  return (
    <div className="card min-w-0 p-3.5 sm:p-4">
      <div className="eyebrow !text-[10.5px] !tracking-[0.04em] sm:!text-[11px] sm:!tracking-[0.08em]">{label}</div>
      <div className={clsx("num mt-1.5 truncate font-display text-[22px] font-bold leading-tight tracking-tight sm:text-[26px]", tone)}>{text ?? (cents == null ? "—" : <Rolling value={cents} format={(c) => usd(c)} />)}</div>
      {sub && <div className={clsx("mt-1 text-[12px]", tone ?? "text-ink3")}>{sub}</div>}
    </div>
  );
}

function Section({ title, value, open, onToggle, children }: { title: string; value?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Card pad={false} className="overflow-hidden">
      <button className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left" aria-expanded={open} onClick={onToggle}>
        <span className="flex-1 text-[15px] font-semibold">{title}</span>
        {value != null && <span className="num text-[14px] text-ink2">{value}</span>}
        <ChevronDown size={18} className={clsx("text-ink3 transition-transform", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="border-t hairline px-4 py-4">{children}</div>
      </Collapse>
    </Card>
  );
}

/**
 * Price & Profit. The quote fills it in, and the rep answers only what the quote can't know. Used on
 * the Profitability step, over the chat, and for a quick estimate.
 */
export function Worksheet({ proposal, onQuote, onNegotiate, onUse, desk }: { proposal: Proposal; onQuote?: () => void; onNegotiate?: () => void; onUse?: () => void; /** The page of the desktop look, with its way back to the review. */ desk?: { onReview: () => void } }) {
  const AI = useAI().name;
  const s = useSheet(proposal);
  const toast = useToast();
  const [view, setView] = useState<View>("combined");
  const [open, setOpen] = useState<"costs" | "whatif" | "review" | null>(null);
  // On a computer the margin comes first, with the comparison in full view. Phones and tablets have the figures they had.
  const computer = onDesktop();
  const target = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const { profit, costs } = s;
  const hosts = [useHost(), useHost(), useHost(), useHost()];
  if (!s.ready)
    return (
      <div className="flex min-h-[200px] items-center justify-center">
        <Spinner size={20} />
      </div>
    );

  const shown = profit.views.includes(view) ? view : "combined";
  const f: Sums = profit.sums[shown];
  const left = profit.missing.length;
  const next = profit.missing[0];
  const ask = next && askOf(next);
  const waiting = left ? `${left} ${left === 1 ? "answer" : "answers"} to go` : undefined;
  const save = (change: Parameters<typeof s.change>[0]) => void s.change(change);
  // The question at the top and the line that is being changed each have one form.
  const answer = (a: Ask) => (
    <Answer
      key={askKey(a)}
      ask={a}
      costs={costs}
      profit={profit}
      onSave={(fn) => {
        save((sheet) => fn(sheet.costs));
        setEditing(null);
      }}
      onCancel={editing ? () => setEditing(null) : undefined}
    />
  );
  const lines = profit.costs.filter((l) => shown === "combined" || l.phase === shown);
  const revenue = profit.revenue.filter((l) => shown === "combined" || l.phase === shown);
  const several = profit.jobs.length > 1;

  // The same questions, lines and fields in both looks.
  const views = profit.views.length > 1 && <Segmented size="sm" value={shown} onChange={setView} options={profit.views.map((v) => ({ value: v, label: VIEW[v] }))} className={desk ? "w-[330px] shrink-0" : "w-full sm:w-[320px]"} />;
  const failed = s.failed && <Callout tone="red">This device couldn’t save your last change. Free up some storage and enter it again.</Callout>;
  const [question, keptQuestion] = keep(
    hosts[0],
    next && (
      <div key={next.id} className="msg-in" data-testid="profit-question">
        <div className="hud-eyebrow mb-1.5">{ask ? `Next · ${waiting}` : "First"}</div>
        <h3 className="text-[17px] font-semibold leading-snug">{next.question}</h3>
        <p className="mb-3 mt-1 text-[13.5px] leading-snug text-ink3">{next.hint}</p>
        {ask ? (
          answer(ask)
        ) : onQuote ? (
          <button className="btn-primary" onClick={onQuote}>
            {onUse ? "Enter a price" : "Open the quote"}
          </button>
        ) : null}
      </div>
    ),
  );
  const assumed = profit.open.length > 0 && (
    <Callout tone="warn" title="Still an assumption">
      {profit.open.map((x) => (
        <p key={x}>{x}</p>
      ))}
    </Callout>
  );
  const countOf = (l: (typeof revenue)[number]): Ask | null => {
    const job = profit.jobs.find((j) => j.id === l.jobId);
    return job?.recurring && l.unit !== "once" ? { field: l.unit === "month" ? "months" : "visits", jobId: job.id } : null;
  };
  const rev = revenue.find((l) => editing === `rev:${l.id}`),
    cost = lines.find((l) => editing === l.id);
  const changing = editing === "wage" ? ({ field: "wage" } as const) : rev ? countOf(rev) : cost ? askFor(cost) : null;
  const [form, keptForm] = keep(hosts[1], changing && answer(changing));
  const revenueLines = (
    <>
      {revenue.map((l) => {
        const a = countOf(l);
        return (
          <Line
            desk={!!desk}
            key={l.id}
            label={`${several && l.program && l.program !== l.label ? `${l.program}: ` : ""}${l.label}`}
            formula={l.unit === "visit" || l.unit === "month" ? `${l.units ?? "?"} ${l.unit === "visit" ? "visits" : "months"} × ${usd(l.unitCents)}` : "One time"}
            value={usd(l.cents)}
            source={l.confirmed ? undefined : "Suggested price"}
            editing={!!a && editing === `rev:${l.id}`}
            onEdit={a ? () => setEditing(editing === `rev:${l.id}` ? null : `rev:${l.id}`) : undefined}
            form={a && editing === `rev:${l.id}` ? form : null}
          />
        );
      })}
      {profit.options.map((o) => (
        <Line desk={!!desk} key={o.label} label={o.label} formula="Optional, not counted until the customer chooses it" value={usd(o.cents)} />
      ))}
    </>
  );
  const costLines = (g: Group) => {
    const mine = lines.filter((l) => l.group === g);
    if (!mine.length && g !== "labor") return null;
    return (
      <>
        {g === "labor" && <Line desk={!!desk} label="Cost per person, per hour" formula="Pay, taxes and benefits" value={usd(costs.wage)} source={costs.usual?.includes("wage") ? SOURCE.usual : undefined} editing={editing === "wage"} onEdit={() => setEditing(editing === "wage" ? null : "wage")} form={editing === "wage" ? form : null} />}
        {mine.map((l) => {
          const a = askFor(l);
          const on = editing === l.id;
          return <Line desk={!!desk} key={l.id} label={l.label} formula={l.formula} value={usd(l.cents)} source={l.cents == null ? "Not answered" : l.by === "you" ? undefined : SOURCE[l.by]} editing={on} onEdit={a ? () => setEditing(on ? null : l.id) : undefined} form={a && on ? form : null} />;
        })}
      </>
    );
  };
  const usual = (
    <div className={clsx("flex flex-wrap items-center gap-2", !desk && "mt-5 border-t hairline pt-4")}>
      <button
        className="btn-secondary btn-sm"
        onClick={async () => {
          await updateProfitSettings((x) => void (x.usual = usualFrom(proposal, costs)));
          toast("Saved. New worksheets start with these.", "ok");
        }}
      >
        Remember these as my usual costs
      </button>
      {s.usual && (
        <button
          className="btn-ghost btn-sm"
          onClick={async () => {
            await updateProfitSettings((x) => void (x.usual = null));
            toast("Usual costs cleared");
          }}
        >
          Clear usual costs
        </button>
      )}
      <p className="w-full text-[12px] leading-snug text-ink3">Hourly cost, supplies, commissions, other costs and target. Hours and equipment always come from the job.</p>
    </div>
  );
  const [trying, keptTrying] = keep(
    hosts[2],
    computer ? (
      <Scenarios proposal={proposal} costs={costs} profit={profit} items={s.items} onChange={save} targetRef={target} />
    ) : (
      <Section title="What if" value={open === "whatif" ? undefined : "Price, work or target"} open={open === "whatif"} onToggle={() => setOpen(open === "whatif" ? null : "whatif")}>
        <WhatIf proposal={proposal} costs={costs} profit={profit} items={s.items} onChange={save} />
      </Section>
    ),
  );
  const [review, keptReview] = keep(
    hosts[3],
    <Card>
      <SectionTitle>Manager review</SectionTitle>
      <ReviewPanel proposal={proposal} sheet={s} />
    </Card>,
  );
  const apart = <>These figures stay on this device. They are never added to a customer document, a backup or a request to {AI}. If you delete the app or clear its data, they are gone.</>;

  const kept = (
    <>
      {keptQuestion}
      {keptForm}
      {keptTrying}
      {keptReview}
    </>
  );

  return (
    <>
      {desk ? (
        <DeskProfit
          p={proposal}
          profit={profit}
          sums={f}
          shown={shown}
          views={views}
          failed={failed}
          question={question && <Card>{question}</Card>}
          assumed={assumed}
          revenue={revenueLines}
          costs={(Object.keys(GROUP) as Group[]).map((g) => ({ key: g, lines: costLines(g) })).filter((g) => g.lines)}
          usual={usual}
          scenarios={trying}
          target={target}
          review={review}
          apart={apart}
          onNegotiate={onNegotiate}
          onReview={desk.onReview}
        />
      ) : (
        <div className="space-y-4" data-testid="worksheet">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="flex items-center gap-1.5 text-[13px] text-ink3">
              <Lock size={13} /> Internal · {profit.period} · {onUse ? "" : `version ${proposal.quote?.version ?? 1} · `}saved on this device only
            </p>
            {views}
          </div>
          {failed}

          {computer ? (
            <>
              <Card>
                <MarginFirst sums={f} period={profit.period} left={left} part={shown === "combined" ? "" : VIEW[shown]} />
                <div className="mt-4 border-t hairline pt-3 text-[13px] text-ink2">
                  Markup on cost <b className="num text-ink">{pct(f.markup)}</b>
                </div>
              </Card>
              {profit.sums.combined.profit != null && (
                <Card>
                  <h3 className="mb-3 text-[16px] font-bold">Compare scenarios</h3>
                  {trying}
                </Card>
              )}
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-live="polite" data-testid="profit-figures">
              <Figure label="Revenue" cents={f.revenue} />
              <Figure label="Estimated expenses" cents={f.expenses} sub={f.expenses == null && f.known > 0 ? `${usd(f.known)} so far` : undefined} />
              <Figure label="Estimated profit" cents={f.profit} sub={f.profit == null ? waiting : f.profit < 0 ? "A loss" : hrs(f.hours) === "—" ? undefined : `${hrs(f.hours)} of labor`.replace(" h ", " hours ")} tone={f.profit != null && f.profit < 0 ? "text-red" : undefined} />
              <Figure label="Margin" text={pct(f.margin)} sub={f.margin == null ? (f.profit != null ? "No revenue" : waiting) : `${pct(f.markup)} markup on cost`} />
            </div>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
            <div className="min-w-0 space-y-4">
              <Card hud>
                {question ? (
                  question
                ) : (
                  <div>
                    <div className="hud-eyebrow mb-1.5">Ready</div>
                    <h3 className="text-[17px] font-semibold leading-snug">{f.profit != null && f.profit < 0 ? "At this price the work costs more than it brings in." : `${usd(profit.sums.combined.profit)} estimated profit, ${pct(profit.sums.combined.margin)} margin.`}</h3>
                    <p className="mt-1 text-[13.5px] leading-snug text-ink3">{onUse ? "Take these figures into a proposal, so you don’t enter them twice." : "If the customer asks for a lower price or more work, compare your options before you answer."}</p>
                    {onUse && (
                      <button className="btn-primary mt-3.5" onClick={onUse}>
                        Use it in a proposal
                      </button>
                    )}
                    {onNegotiate && (
                      <button className="btn-primary mt-3.5" onClick={onNegotiate}>
                        <Scale size={17} /> Negotiation Assistant
                      </button>
                    )}
                  </div>
                )}
              </Card>
              {assumed}

              <Section title="Cost details" value={f.expenses != null ? usd(f.expenses) : `${usd(f.known)} so far`} open={open === "costs"} onToggle={() => setOpen(open === "costs" ? null : "costs")}>
                <SectionTitle>Revenue</SectionTitle>
                <div className="divide-hair">{revenueLines}</div>
                {(Object.keys(GROUP) as Group[]).map((g) => {
                  const inside = costLines(g);
                  return (
                    inside && (
                      <div key={g}>
                        <SectionTitle action={<span className="num text-[13px] text-ink2">{usd(f.groups[g])}</span>}>{GROUP[g]}</SectionTitle>
                        <div className="divide-hair">{inside}</div>
                      </div>
                    )
                  );
                })}
                {usual}
              </Section>
            </div>

            <div className="min-w-0 space-y-4">
              {!computer && trying}
              {review}
              <p className="px-1 text-[12px] leading-relaxed text-ink3">{apart}</p>
            </div>
          </div>
        </div>
      )}
      {kept}
    </>
  );
}

function Line({ label, formula, value, source, editing, onEdit, form, desk }: { desk?: boolean; label: string; formula: string; value: string; source?: string; editing?: boolean; onEdit?: () => void; form?: ReactNode }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] text-ink">{label}</span>
        {(formula || source) && (
          <span className="mt-0.5 block text-[12px] leading-snug text-ink3">
            {inServices(formula)}
            {source && (
              <span className={clsx("whitespace-nowrap", source === "Not answered" || source === "Suggested price" ? "text-warn" : "text-ink3")}>
                {formula ? " · " : ""}
                {source}
              </span>
            )}
          </span>
        )}
      </span>
      <span className="num shrink-0 text-[14.5px]">{value}</span>
      {onEdit ? <Pencil size={14} className="shrink-0 text-ink3" /> : <span className="w-[14px] shrink-0" />}
    </>
  );
  if (desk) {
    const row = (
      <>
        <span className="min-w-0 flex-1">
          <span className="psx-dim">{label}</span>
          {formula && <span className="psx-formula"> {inServices(formula)}</span>}
          {source && <span className={clsx("ml-1.5 whitespace-nowrap text-[12px]", source === "Not answered" || source === "Suggested price" ? "text-warn" : "text-ink3")}>{source}</span>}
        </span>
        {onEdit && <Pencil size={13} className="psx-pencil" aria-hidden />}
        <b className="num shrink-0">{value}</b>
      </>
    );
    return (
      <div className="psx-entry">
        {onEdit ? (
          <button type="button" onClick={onEdit} aria-expanded={!!editing} aria-label={`Change ${label}`}>
            {row}
          </button>
        ) : (
          <div>{row}</div>
        )}
        {form && <div className="mb-4 rounded-[10px] border hairline bg-[#1c1c21] p-4">{form}</div>}
      </div>
    );
  }
  return (
    <div>
      {onEdit ? (
        <button className="flex min-h-[48px] w-full items-center gap-3 py-2.5 text-left" onClick={onEdit} aria-expanded={!!editing} aria-label={`Change ${label}`}>
          {body}
        </button>
      ) : (
        <div className="flex min-h-[48px] items-center gap-3 py-2.5">{body}</div>
      )}
      {form && <div className="mb-3 rounded-xl border hairline bg-surface2/50 p-3.5">{form}</div>}
    </div>
  );
}
