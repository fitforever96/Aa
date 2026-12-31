"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, RotateCcw, X } from "lucide-react";
import { Badge, Callout, Card, SectionTitle, Sheet, Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { Answer, askKey, askOf } from "@/components/profit/Answer";
import { useSheet } from "@/components/profit/useSheet";
import { postponeRefresh, startRefresh, useRefresh, type Refresh } from "@/lib/composer/refresh";
import type { Costs } from "@/lib/engine/profit";
import { PATH_TITLE } from "@/lib/negotiation/options";
import { newTalk } from "@/lib/negotiation/store";
import type { Proposal } from "@/lib/types";
import { keep, useHost } from "@/components/desktop/keep";
import { DeskNegotiation } from "@/components/desktop/Negotiate";
import { LostCoverage } from "@/components/desktop/LostCoverage";
import { Offers } from "@/components/desktop/Offers";
import { lostCoverage } from "@/lib/desktop/coverage";
import { eachService, onDesktop } from "@/lib/desktop/scope";
import { CounterControls, PathCards } from "./Options";
import { RefreshLine } from "./RefreshLine";
import { ReplyPanel } from "./ReplyPanel";
import { RequestForm } from "./RequestForm";
import { ReviewChange } from "./ReviewChange";
import { WhatChanged } from "./WhatChanged";
import { pathOf, typedMove, useNegotiation, type Negotiation, type Start } from "./useNegotiation";

interface Props {
  proposal: Proposal;
  start?: Start;
  onClose: () => void;
  /** The proposal as it is now stored, after a change was applied or undone here. */
  onStored?: (p: Proposal) => void;
  onWorksheet?: () => void;
  /** Save what is still being typed on the screen behind this one. */
  onBeforeStore?: () => Promise<void>;
  /** A page of its own in the desktop look, instead of a panel over the screen. */
  desk?: boolean;
  /** Where closing that page leads. */
  back?: string;
}

/**
 * Negotiation Assistant. A request is read, compared three ways and answered before anything in the
 * proposal changes. The analysis stays here; only the reply is for the customer.
 */
export function NegotiationSheet({ proposal, start, onClose, onStored, onWorksheet, onBeforeStore, desk, back = "Back" }: Props) {
  const toast = useToast();
  const sheet = useSheet(proposal);
  const n = useNegotiation(proposal, sheet, start, onStored, desk);
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const deskNow = useRef(desk);
  deskNow.current = desk;
  const hosts = [useHost(), useHost(), useHost(), useHost(), useHost()];
  const t = n.talk;
  const view = !t ? "loading" : n.done ? "done" : n.preview ? "review" : !t.reading || editing ? "ask" : "compare";
  useEffect(() => {
    if (deskNow.current) window.scrollTo({ top: 0 });
    else top.current?.scrollIntoView({ block: "start" });
    setSure(false);
  }, [view]);
  // A new reading always opens on the comparison.
  useEffect(() => setEditing(false), [n.readings]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied. Nothing was sent and nothing changed.", "ok");
    } catch {
      toast("Couldn’t copy. Select the text and copy it by hand.", "warn");
    }
  };
  // The deal is new, so Claude goes over the wording again. It goes on when this sheet is closed.
  const refresh = () => void startRefresh(proposal.id, { before: onBeforeStore, onStored });
  const again = () => {
    n.update((x) => Object.assign(x, newTalk()));
    setEditing(false);
  };

  const ready = !!t && (t.way === "discount" ? !!typedMove(proposal, t.off) : !!t.message.trim() && !n.leak && !n.engine.blocked);
  const x = n.comparison && pathOf(n.comparison, n.chosen);
  const apply = async () => {
    if (!(await n.apply())) return;
    toast("Applied. The proposal is updated.", "ok");
    if (proposal.document.options.layout === "classic") return;
    if (n.engine.ready) refresh();
    else postponeRefresh(proposal.id);
  };
  const notice = n.notice && (
    <div role="alert" className="mb-4">
      <Callout tone="warn">{n.notice}</Callout>
    </div>
  );
  // The parts with fields. They keep what is typed when the window gets wider or narrower.
  const live = view === "compare" && !n.stale,
    c = n.comparison;
  // On a computer an answer that covers less than the quote is confirmed before anybody can offer it.
  const lost = onDesktop() && x && n.chosen !== "keep" ? lostCoverage(proposal, x.proposal) : null;
  const [knows, setKnows] = useState<string | null>(null);
  const unsure = !!lost && knows !== lost;
  const loss = lost && view !== "done" && <LostCoverage text={lost} known={!unsure} onKnown={view === "review" ? undefined : (on) => setKnows(on ? lost : null)} />;
  const [form, keptForm] = keep(hosts[0], view === "ask" && <RequestForm p={proposal} n={n} bare={desk} />);
  const [question, keptQuestion] = keep(hosts[1], live && n.question && <QuestionCard key={n.question.text} n={n} text={n.question.text} />);
  const [needed, keptNeeded] = keep(hosts[2], live && c?.missing[0] && <Needed p={proposal} n={n} sheet={sheet} />);
  const [shape, keptShape] = keep(hosts[3], live && c && (n.chosen === "counter" || !c.counter) && <CounterControls c={c} plan={t!.plan} onPlan={(v) => n.update((x) => Object.assign(x.plan, v))} />);
  const [reply, keptReply] = keep(
    hosts[4],
    live && c && (
      <ReplyPanel
        n={n}
        desk={
          desk && (
            <div className="psx-row psx-wrap mt-4">
              <button type="button" className={n.chosen === "keep" ? "btn-primary" : "btn-secondary"} disabled={!n.reply?.text || n.writing || unsure} onClick={() => void copy(n.reply!.text)}>
                <Copy size={16} aria-hidden /> {n.reply?.problems.length ? "Copy anyway" : "Copy reply"}
              </button>
              {n.chosen !== "keep" && (
                <button type="button" className={n.chosen === "counter" || !c.counter ? "btn-primary" : "btn-secondary"} disabled={n.saving || unsure} onClick={() => void n.review()}>
                  {n.saving && <Spinner size={16} />} Review change
                </button>
              )}
            </div>
          )
        }
      />
    ),
  );
  const parts = {
    form,
    question,
    needed,
    shape,
    reply: loss ? (
      <div className="space-y-4">
        {loss}
        {reply}
      </div>
    ) : (
      reply
    ),
  };
  const kept = (
    <>
      {keptForm}
      {keptQuestion}
      {keptNeeded}
      {keptShape}
      {keptReply}
    </>
  );
  if (desk)
    return (
      <>
        <DeskNegotiation
          p={proposal}
          n={n}
          sheet={sheet}
          view={view}
          ready={ready}
          sure={sure}
          onSure={setSure}
          parts={parts}
          editing={editing}
          onEditing={setEditing}
          onCopy={(text) => void copy(text)}
          onApply={() => void apply()}
          onAgain={again}
          onWorksheet={onWorksheet}
          onClose={onClose}
          back={back}
          notice={notice}
          stale={n.stale && <Stale n={n} onAgain={again} />}
          done={view === "done" && <Done p={proposal} n={n} onAgain={again} onRefresh={refresh} />}
          loss={loss}
        />
        {kept}
      </>
    );
  const footer =
    view === "ask" ? (
      <div className="flex gap-2">
        {editing && (
          <button className="btn-secondary" onClick={() => setEditing(false)}>
            Back
          </button>
        )}
        <button className="btn-primary flex-1 !px-3" disabled={!ready || n.reading} onClick={() => void n.read()}>
          {n.reading ? <Spinner size={16} /> : null} {n.reading ? "Reading" : "Compare the options"}
        </button>
      </div>
    ) : view === "compare" && n.comparison && x ? (
      <div className="flex gap-2">
        <button className={`${n.chosen === "keep" ? "btn-primary" : "btn-secondary"} flex-1 !px-3`} disabled={!n.reply?.text || n.writing || unsure} onClick={() => void copy(n.reply!.text)}>
          <Copy size={16} /> {n.reply?.problems.length ? "Copy anyway" : "Copy reply"}
        </button>
        {n.chosen !== "keep" && (
          <button className="btn-primary flex-1 !px-3" disabled={n.saving || unsure} onClick={() => void n.review()}>
            {n.saving && <Spinner size={16} />} Review change
          </button>
        )}
      </div>
    ) : view === "review" ? (
      <div className="flex gap-2">
        <button className="btn-secondary flex-1 !px-3" disabled={n.saving} onClick={n.leaveReview}>
          Cancel
        </button>
        <button className="btn-primary flex-1 !px-3" disabled={!sure || n.saving} onClick={() => void apply()}>
          {n.saving && <Spinner size={16} />} Apply revision
        </button>
      </div>
    ) : view === "done" ? (
      <div className="flex gap-2">
        {t!.applied!.reply && (
          <button className="btn-secondary flex-1 !px-3" onClick={() => void copy(t!.applied!.reply)}>
            <Copy size={16} /> Copy reply
          </button>
        )}
        <button className="btn-primary flex-1 !px-3" onClick={onClose}>
          Done
        </button>
      </div>
    ) : undefined;

  return (
    <>
      <Sheet
        open
        side
        wide
        tall
        onClose={onClose}
        footer={footer}
        title={
          view === "review" ? (
            <button className="-ml-2 flex min-h-[40px] items-center gap-2 rounded-full px-2 hover:bg-surface2" onClick={n.leaveReview}>
              <ArrowLeft size={18} /> Review change
            </button>
          ) : (
            <span className="flex items-center gap-2.5">
              Negotiation Assistant <Badge className="max-[359px]:hidden">Internal</Badge>
            </span>
          )
        }
      >
        <div ref={top} className="scroll-mt-4" />
        {notice}
        {view === "loading" && (
          <div className="flex min-h-[200px] items-center justify-center">
            <Spinner size={20} />
          </div>
        )}
        {form}
        {view === "compare" && <Compare p={proposal} n={n} sheet={sheet} parts={parts} onEdit={() => setEditing(true)} onAgain={again} onWorksheet={onWorksheet} />}
        {view === "review" && n.preview && x && <ReviewChange v={n.preview} x={x} keep={n.comparison!.keep} sure={sure} onSure={setSure} linked={n.linked} keepFirst={n.keepFirst} onKeepFirst={n.setKeepFirst} />}
        {view === "done" && <Done p={proposal} n={n} onAgain={again} onRefresh={refresh} />}
      </Sheet>
      {kept}
    </>
  );
}

/** The parts of a negotiation that have fields. */
export type Parts = Record<"form" | "question" | "needed" | "shape" | "reply", ReactNode>;

function Compare({ p, n, sheet, parts, onEdit, onAgain, onWorksheet }: { parts: Parts; p: Proposal; n: Negotiation; sheet: ReturnType<typeof useSheet>; onEdit: () => void; onAgain: () => void; onWorksheet?: () => void }) {
  const t = n.talk!;
  const r = t.reading!;
  const c = n.comparison;
  if (n.stale) return <Stale n={n} onAgain={onAgain} />;
  return (
    <div className="space-y-4">
      <WhatChanged p={p} r={r} by={t.by} asked={t.way === "discount" ? "" : t.asked} fromCustomer={t.source === "customer"} c={c} onEdit={onEdit} onRemove={(id) => n.update((x) => void (x.reading!.moves = x.reading!.moves.filter((m) => m.id !== id)))} />
      {parts.question}
      {c && (
        <>
          <Card hud>
            <div className="hud-eyebrow mb-1.5">The decision</div>
            <p className="text-[16px] font-semibold leading-snug" aria-live="polite" data-testid="lead">
              {eachService(c.lead.join(" "))}
            </p>
            <p className="mt-2 text-[12.5px] leading-snug text-ink3">
              Every option covers the same {/one-time/i.test(c.period) ? "job" : c.period}. Profit and hours are estimates from your worksheet
              {onWorksheet ? (
                <>
                  .{" "}
                  <button className="font-medium text-red" onClick={onWorksheet}>
                    Open the worksheet
                  </button>
                </>
              ) : (
                "."
              )}
            </p>
          </Card>
          {parts.needed}
          {onDesktop() ? (
            <Card>
              <Offers p={p} c={c} chosen={n.chosen} onChoose={n.choose} />
            </Card>
          ) : (
            <PathCards c={c} chosen={n.chosen} onChoose={n.choose} />
          )}
          {parts.shape}
          {parts.reply}
        </>
      )}
      {!c && !n.question && !sheet.ready && <Spinner />}
    </div>
  );
}

/** The comparison belongs to an earlier version of the quote. */
function Stale({ n, onAgain }: { n: Negotiation; onAgain: () => void }) {
  const t = n.talk!;
  return (
    <div className="space-y-4">
      <Callout tone="warn" title="The quote changed after this was compared">
        <p>The options were worked out for an earlier version, so they are no longer shown. The request is kept.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button className="btn-secondary !py-2.5 text-[13.5px]" disabled={n.reading} onClick={() => void n.read()}>
            {n.reading ? <Spinner size={14} /> : <RotateCcw size={14} />} Compare again
          </button>
          <button className="btn-ghost !py-2.5 text-[13.5px]" onClick={onAgain}>
            New request
          </button>
        </div>
      </Callout>
      {t.asked && <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink2">“{t.asked}”</p>}
    </div>
  );
}

/** The next cost that has to be known before the options can be compared. */
function Needed({ p, n, sheet }: { p: Proposal; n: Negotiation; sheet: ReturnType<typeof useSheet> }) {
  const c = n.comparison!;
  const missing = c.missing[0];
  const ask = askOf(missing);
  // Time for work that is only being considered belongs to that change until it is applied.
  const save = (fn: (c: Costs) => void) => {
    if (ask?.field === "work" && n.talk!.reading!.moves.some((m) => m.id === ask.refId)) {
      const tmp: Costs = {};
      fn(tmp);
      return n.update((x) => void (x.reading!.moves = x.reading!.moves.map((m) => (m.kind === "work" && m.id === ask.refId ? { ...m, minutes: tmp.work?.[m.id] ?? null } : m))));
    }
    void sheet.change((s) => fn(s.costs));
  };
  return (
    <Card hud>
      <div key={missing.id} className="msg-in" data-testid="profit-question">
        <div className="hud-eyebrow mb-1.5">
          Needed first · {c.missing.length} {c.missing.length === 1 ? "answer" : "answers"} to go
        </div>
        <h3 className="text-[16px] font-semibold leading-snug">{missing.question}</h3>
        <p className="mb-3 mt-1 text-[13px] leading-snug text-ink3">{missing.hint}</p>
        {ask ? (
          <Answer key={askKey(ask)} ask={ask} costs={sheet.costs} profit={c.accept.profit} onSave={save} />
        ) : (
          <Link className="btn-primary" href={`/proposal?id=${p.id}&step=5`}>
            Open Pricing
          </Link>
        )}
      </div>
    </Card>
  );
}

/** One focused question when the request can be read two ways. Nothing is compared until it is settled. */
function QuestionCard({ n, text }: { n: Negotiation; text: string }) {
  const [answer, setAnswer] = useState("");
  const r = n.talk!.reading!;
  const options = r.question!.options;
  const send = () => void n.read({ text: `${n.talk!.asked}\n\nAnswer to “${text}”: ${answer.trim()}` });
  return (
    <Card hud>
      <div className="hud-eyebrow mb-1.5">One question first</div>
      <h3 className="text-[16px] font-semibold leading-snug">{text}</h3>
      {options.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((o) => (
            <button
              key={o.label}
              className="btn-secondary"
              onClick={() =>
                n.update((x) => {
                  x.reading!.moves.push(...o.moves);
                  x.reading!.question = null;
                })
              }
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input className="input flex-1" aria-label="Your answer" value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => e.key === "Enter" && answer.trim() && send()} />
          <button className="btn-primary" disabled={!answer.trim() || n.reading || !!n.engine.blocked} onClick={send}>
            {n.reading && <Spinner size={15} />} Answer
          </button>
        </div>
      )}
      {n.problem && <p className="mt-2 text-[13px] leading-snug text-warn">{`${n.problem.message} ${n.problem.action}`}</p>}
      {r.moves.length > 0 && (
        <button className="mt-2 flex min-h-[40px] items-center gap-1.5 text-[13px] font-medium text-ink3 hover:text-ink" onClick={() => n.update((x) => void (x.reading!.question = null))}>
          <X size={14} /> Leave this point out
        </button>
      )}
    </Card>
  );
}

const DONE: Refresh = { state: "done", step: null, fault: null, startedAt: 0 };

function Done({ p, n, onAgain, onRefresh }: { p: Proposal; n: Negotiation; onAgain: () => void; onRefresh: () => void }) {
  const toast = useToast();
  const a = n.talk!.applied!;
  const running = useRefresh(p.id);
  // Opened again later: Claude's turn after the change says that the wording was brought up to date.
  const refreshed = running ?? ((p.chat ?? []).some((t) => t.mode === "ai" && t.at > a.at) ? DONE : null);
  return (
    <div className="space-y-4">
      <Card hud>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ok/15 text-ok">
            <Check size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[16px] font-semibold leading-snug">{PATH_TITLE[a.path] === PATH_TITLE.counter ? "The counteroffer is in the proposal" : "The change is in the proposal"}</p>
            <p className="mt-1 text-[13.5px] leading-snug text-ink2">
              This is version {p.quote?.version ?? a.version}. The version before it is kept in the history.
              {a.removed.length ? " Some sentences no longer fit the deal and were taken out." : ""}
            </p>
          </div>
        </div>
        {p.document.options.layout !== "classic" && (
          <div className="mt-3.5 border-t hairline pt-3.5">
            <RefreshLine r={refreshed} engine={n.engine} onRun={onRefresh} />
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className="btn-ghost !py-2.5 text-[13.5px]"
            onClick={async () => {
              try {
                await n.undo();
                toast("Undone. The proposal is back to how it was.", "ok");
              } catch (e) {
                toast(e instanceof Error ? e.message : "Couldn’t undo", "error");
              }
            }}
          >
            <RotateCcw size={14} /> Undo
          </button>
          <button className="btn-ghost !py-2.5 text-[13.5px]" onClick={onAgain}>
            New request
          </button>
        </div>
      </Card>
      {a.removed.length > 0 && (
        <Card>
          <SectionTitle>Taken out of the document</SectionTitle>
          <ul className="space-y-1.5 text-[13px] leading-snug text-ink2">
            {a.removed.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Card>
      )}
      {a.reply && (
        <Card>
          <SectionTitle>Reply to the customer</SectionTitle>
          <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed">{a.reply}</p>
        </Card>
      )}
    </div>
  );
}
