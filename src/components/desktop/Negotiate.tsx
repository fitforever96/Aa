"use client";

import type { ReactNode } from "react";
import { ArrowLeft, Calculator, ChartColumn, ChartNoAxesCombined, Check, Copy, LockKeyhole, RotateCcw, TrendingDown } from "lucide-react";
import type { Parts } from "@/components/negotiation/NegotiationSheet";
import { Page, Segmented, Spinner } from "@/components/ui";
import type { SheetState } from "@/components/profit/useSheet";
import { PathCards } from "@/components/negotiation/Options";
import { ReviewChange } from "@/components/negotiation/ReviewChange";
import { WhatChanged } from "@/components/negotiation/WhatChanged";
import { pathOf, type Negotiation } from "@/components/negotiation/useNegotiation";
import { frequencyLabel } from "@/lib/engine/frequency";
import { describe, routeOf } from "@/lib/negotiation/moves";
import type { Comparison, Path } from "@/lib/negotiation/options";
import { hrsChange, usd, usdChange } from "@/lib/profit/format";
import { UNIT_LABEL } from "@/lib/quote/charges";
import type { Proposal } from "@/lib/types";
import { Fact, Legend, MarginBar, StationGrid, toneOf } from "./Figures";
import { Head, nameOf, Section } from "./Frame";

const cap = (s: string) => s.replace(/^./, (x) => x.toUpperCase());
const YEAR = (period: string) => /^12 months$/.test(period);

/** The one route a request changes, as it is and as it would be. Null when it is about something else. */
function routeIn(p: Proposal, c: Comparison, x: Path) {
  const moves = c.accept.moves.filter((m) => m.kind === "coverage" || m.kind === "count" || m.kind === "add");
  const m = moves[0];
  if (moves.length !== 1 || !m || !("device" in m)) return null;
  const [was, asked, now] = [p, c.accept.proposal, x.proposal].map((q) => routeOf(q, m.programId, m.device));
  if (!asked || !now) return null;
  const pr = x.proposal.programs.find((q) => q.id === m.programId);
  return { was, asked, now, short: asked.short, timing: pr ? frequencyLabel(pr.frequency) : "" };
}

export function DeskNegotiation({
  p,
  n,
  sheet,
  view,
  ready,
  sure,
  onSure,
  editing,
  onEditing,
  onCopy,
  onApply,
  onAgain,
  onWorksheet,
  onClose,
  back,
  notice,
  parts,
  stale,
  done,
}: {
  p: Proposal;
  n: Negotiation;
  sheet: SheetState;
  view: "loading" | "ask" | "compare" | "review" | "done";
  ready: boolean;
  sure: boolean;
  onSure: (on: boolean) => void;
  editing: boolean;
  onEditing: (on: boolean) => void;
  onCopy: (text: string) => void;
  onApply: () => void;
  onAgain: () => void;
  onWorksheet?: () => void;
  onClose: () => void;
  back: string;
  notice: ReactNode;
  parts: Parts;
  stale: ReactNode;
  done: ReactNode;
}) {
  const c = n.comparison;
  const x = c && pathOf(c, n.chosen);
  const worksheet = onWorksheet && (
    <button type="button" className="btn-secondary w-full" onClick={onWorksheet}>
      <ChartColumn size={16} aria-hidden /> See profitability assumptions
    </button>
  );
  const today = sheet.profit.sums.combined;
  const now = (
    <section className="psx-box psx-pad" aria-label="As quoted today">
      <div className="psx-kicker">As quoted today</div>
      <div className="psx-major mt-5" data-tone={today.profit == null ? "none" : today.profit < 0 ? "loss" : "neutral"}>
        {usd(today.profit)}
      </div>
      <p className="psx-sub !mt-1">{today.profit == null ? `${sheet.profit.missing.length} ${sheet.profit.missing.length === 1 ? "answer" : "answers"} to go on the worksheet` : `Estimated profit over ${sheet.profit.period}`}</p>
      <hr className="psx-line" />
      <MarginBar label="Profit margin" value={today.margin} tone="good" />
      <p className="psx-dim mt-5 text-[12.5px]">Original quote stays unchanged.</p>
    </section>
  );

  return (
    <Page className="psx-main">
      <div role="region" aria-label="Negotiation Assistant" data-testid="desk-panel">
        <Head title={view === "review" ? "Review change" : "Negotiation Assistant"} detail={`${nameOf(p)} / ${p.programs.length > 1 ? `${p.programs[0].name} and ${p.programs.length - 1} more` : p.programs[0]?.name}`}>
          <span className="psx-tag">
            <LockKeyhole aria-hidden /> Internal only
          </span>
          {view === "review" ? (
            <button type="button" className="btn-secondary btn-sm" onClick={n.leaveReview}>
              <ArrowLeft size={15} aria-hidden /> Back to the options
            </button>
          ) : (
            <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
              <ArrowLeft size={15} aria-hidden /> {back}
            </button>
          )}
        </Head>
        {notice}
        {view === "loading" && (
          <div className="flex min-h-[300px] items-center justify-center">
            <Spinner size={20} />
          </div>
        )}

        {view === "ask" && (
          <div className="psx-columns">
            <div className="psx-stack">
              {parts.form}
              <div className="psx-row">
                <button type="button" className="btn-primary" disabled={!ready || n.reading} onClick={() => void n.read()}>
                  {n.reading && <Spinner size={16} />} {n.reading ? "Reading" : "Compare the options"}
                </button>
                {editing && (
                  <button type="button" className="btn-secondary" onClick={() => onEditing(false)}>
                    Back
                  </button>
                )}
              </div>
              <p className="psx-dim text-[13px]">See what each answer costs before you give one. Nothing here changes the proposal until you apply it.</p>
            </div>
            <div className="psx-stack">
              {sheet.ready && now}
              {worksheet}
            </div>
          </div>
        )}

        {view === "compare" &&
          (stale ? (
            <div className="psx-columns">
              <div>{stale}</div>
              <div className="psx-stack">
                {sheet.ready && now}
                {worksheet}
              </div>
            </div>
          ) : (
            <>
              <div className="psx-columns">
                <div className="psx-stack">
                  <Request p={p} n={n} c={c} x={x} />
                  {parts.question}
                  {parts.reply}
                  <WhatChanged p={p} r={n.talk!.reading!} by={n.talk!.by} asked="" fromCustomer={n.talk!.source === "customer"} c={c} onEdit={() => onEditing(true)} onRemove={(id) => n.update((t) => void (t.reading!.moves = t.reading!.moves.filter((m) => m.id !== id)))} />
                </div>
                <div className="psx-stack">
                  {parts.needed}
                  {c && x ? <Impact p={p} n={n} c={c} x={x} /> : sheet.ready ? now : <Spinner />}
                  {worksheet}
                </div>
              </div>
              {c && (
                <Section title="Your three options" className="mt-1">
                  <p className="mb-4 max-w-[900px] text-[15px] leading-relaxed" aria-live="polite" data-testid="lead">
                    {c.lead.join(" ")}
                  </p>
                  <PathCards c={c} chosen={n.chosen} onChoose={n.choose} />
                  {parts.shape && <div className="mt-4">{parts.shape}</div>}
                  <p className="psx-dim mt-3 text-[12.5px]">Every option covers the same {/one-time/i.test(c.period) ? "job" : c.period}. Profit and hours are estimates from your worksheet.</p>
                </Section>
              )}
            </>
          ))}

        {view === "review" && n.preview && x && (
          <div className="psx-columns">
            <ReviewChange v={n.preview} x={x} keep={c!.keep} sure={sure} onSure={onSure} />
            <section className="psx-box psx-pad sticky top-[86px]" aria-label="Apply">
              <div className="psx-kicker">Nothing is saved yet</div>
              <p className="psx-sub !mt-3">The version before the change stays in the history, so you can go back to it.</p>
              <button type="button" className="btn-primary mt-5 w-full" disabled={!sure || n.saving} onClick={onApply}>
                {n.saving && <Spinner size={16} />} Apply revision
              </button>
              <button type="button" className="btn-secondary mt-2.5 w-full" disabled={n.saving} onClick={n.leaveReview}>
                Cancel
              </button>
            </section>
          </div>
        )}

        {view === "done" && (
          <div className="psx-columns">
            <div>{done}</div>
            <section className="psx-box psx-pad" aria-label="Next">
              <div className="psx-kicker">Next</div>
              <button type="button" className="btn-primary mt-5 w-full" onClick={onClose}>
                Done
              </button>
              {n.talk!.applied!.reply && (
                <button type="button" className="btn-secondary mt-2.5 w-full" onClick={() => onCopy(n.talk!.applied!.reply)}>
                  <Copy size={16} aria-hidden /> Copy reply
                </button>
              )}
              <button type="button" className="btn-secondary mt-2.5 w-full" onClick={onAgain}>
                New request
              </button>
            </section>
          </div>
        )}
      </div>
    </Page>
  );
}

/** What was asked, in the customer's own words, with the switch between today and the request. */
function Request({ p, n, c, x }: { p: Proposal; n: Negotiation; c: Comparison | null; x: Path | null | undefined }) {
  const t = n.talk!;
  const moves = t.reading!.moves;
  const quoted = t.way !== "discount" && t.asked;
  // A long message shows the sentences that matter. All of it is one tap away under Edit request.
  const cited = [...new Set(moves.map((m) => m.words).filter(Boolean))].join(" … ");
  const words = t.asked.length > 220 && cited ? cited : t.asked;
  const r = c && x ? routeIn(p, c, x) : null;
  const only = moves.length === 1 ? describe(p, moves[0]) : null;
  const say = (q: NonNullable<typeof r>["was"]) => (q ? `${q.coverage.perVisit.toLocaleString("en-US")} · ${q.coverage.rotates ? "Rotating" : `All ${q.short}`}` : "None today");
  const [a, b] = r ? [say(r.was), say(r.asked)] : [only?.from || "As quoted", only?.to || "As requested"];
  // A counteroffer with the same work belongs to what they asked for. One with less work is neither.
  const on = n.chosen === "keep" ? "keep" : n.chosen === "accept" || c?.counter?.mode !== "work" ? "accept" : "";
  const [was, then, total] = r ? [r.was?.coverage.perVisit ?? 0, r.now.coverage.perVisit, Math.max(r.was?.total ?? 0, r.now.total, r.asked.total)] : [0, 0, 0];
  const num = (v: number) => v.toLocaleString("en-US");
  return (
    <section className="psx-box psx-pad" aria-label="The request">
      <div className="psx-kicker">{t.source === "customer" ? "Customer request" : "Your request"}</div>
      <h2 className="psx-question">{quoted ? `“${words}”` : words}</h2>
      {c && x && (
        <>
          <hr className="psx-line" />
          <div className="psx-spread">
            <b>{r ? `${cap(r.short)} at each visit` : (only?.label ?? "Terms")}</b>
            <span className="psx-dim text-[13px]">{r ? r.timing : `Over ${c.period}`}</span>
          </div>
          <div role="group" aria-label="Compare" className="mt-3">
            <Segmented
              value={on}
              onChange={(v) => v && n.choose(v)}
              options={[
                { value: "keep", label: a },
                { value: "accept", label: b },
              ]}
            />
          </div>
          {r && total > 0 && (
            <>
              <StationGrid was={was} then={then} total={total} />
              <div className="psx-spread mt-3">
                <Legend tone="same">
                  {num(Math.min(was, then))} {then < was ? "kept" : "original"}
                </Legend>
                {then > was ? <Legend tone="extra">{num(then - was)} additional</Legend> : then < was ? <Legend tone="removed">{num(was - then)} fewer</Legend> : total > was ? <Legend tone="idle">{num(total - was)} at other visits</Legend> : <span />}
              </div>
            </>
          )}
          <hr className="psx-line" />
          {x.prices.length === 1 ? (
            <div className="psx-spread">
              <div>
                <span className="psx-dim text-[13px]">{cap(`price ${UNIT_LABEL[x.prices[0].unit]}`)}</span>
                <div className="psx-num">{usd(x.prices[0].cents)}</div>
              </div>
              <PriceTag was={c.keep.prices.find((q) => q.id === x.prices[0].id)?.cents} now={x.prices[0].cents} />
            </div>
          ) : (
            <dl>
              {x.prices.map((q) => (
                <Fact key={q.id} label={q.label}>
                  <span className={q.changed ? "text-red" : undefined}>{q.text}</span>
                </Fact>
              ))}
            </dl>
          )}
        </>
      )}
    </section>
  );
}

function PriceTag({ was, now }: { was: number | undefined; now: number }) {
  if (was == null || was === now)
    return (
      <span className="psx-tag">
        <LockKeyhole aria-hidden /> Price held
      </span>
    );
  return now > was ? (
    <span className="psx-tag" data-tone="ok">
      <Check aria-hidden /> Repriced
    </span>
  ) : (
    <span className="psx-tag" data-tone="warn">
      <TrendingDown aria-hidden /> Lower price
    </span>
  );
}

/** What the chosen answer does to the profit, next to the quote as it is. */
function Impact({ n, c, x }: { p: Proposal; n: Negotiation; c: Comparison; x: Path }) {
  const [base, sums, d] = [c.keep.profit.sums.combined, x.profit.sums.combined, x.change];
  const tone = toneOf(d.profit);
  const asked = c.accept.moves.find((m) => m.kind === "coverage" && m.perVisit == null);
  const all = asked && "device" in asked ? routeOf(c.accept.proposal, asked.programId, asked.device)?.total : undefined;
  const back = c.accept.prices.length === 1 ? `Return to ${c.accept.prices[0].text}` : "Return to the request";
  return (
    <section className="psx-box psx-pad" aria-label="Estimated impact">
      <div className="psx-spread">
        <div className="psx-kicker">{YEAR(c.period) ? "Estimated annual impact" : "Estimated impact"}</div>
        <ChartNoAxesCombined size={18} strokeWidth={1.8} aria-hidden />
      </div>
      <div role="status" aria-atomic="true">
        <div className="psx-major mt-5" data-tone={d.profit == null ? "none" : tone}>
          {d.profit == null ? "—" : d.profit === 0 ? usd(0) : usdChange(d.profit)}
        </div>
        <p className="psx-sub !mt-1">{d.profit == null ? "Answer what is missing first" : /one-time/i.test(c.period) ? "Change in profit on this job" : `Change in profit over ${c.period}`}</p>
      </div>
      <hr className="psx-line" />
      <h3 className="psx-small mb-5">Profit margin</h3>
      <div className="grid gap-5">
        <MarginBar label="Original plan" value={base.margin} tone="neutral" />
        <MarginBar label="Scenario" value={sums.margin} tone={tone === "neutral" ? "good" : tone} />
      </div>
      <hr className="psx-line" />
      <div className="grid grid-cols-2 gap-4">
        <div>
          <span className="psx-dim text-[13px]">{(d.hours ?? 0) < 0 ? "Less labor" : "Extra labor"}</span>
          <div className="psx-num">{d.hours === 0 ? "0 h" : hrsChange(d.hours)}</div>
        </div>
        <div>
          <span className="psx-dim text-[13px]">{YEAR(c.period) ? "Annual profit" : "Profit"}</span>
          <div className="psx-num">{usd(sums.profit)}</div>
        </div>
      </div>
      {c.counter && (
        <button type="button" className={`${n.chosen === "counter" ? "btn-secondary" : "btn-primary"} mt-5 w-full`} onClick={() => n.choose(n.chosen === "counter" ? "accept" : "counter")}>
          {n.chosen === "counter" ? <RotateCcw size={16} aria-hidden /> : <Calculator size={16} aria-hidden />} {n.chosen === "counter" ? back : c.counter.mode === "margin" ? `Price ${all ?? "it"} to keep margin` : c.counter.mode === "price" ? "Compare my price" : "Compare less work"}
        </button>
      )}
      <p className="psx-dim mt-3 text-[12.5px]">Original quote stays unchanged.</p>
    </section>
  );
}
