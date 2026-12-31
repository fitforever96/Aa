"use client";

import type { ReactNode } from "react";
import { ArrowLeft, Check, LockKeyhole, Square as Box } from "lucide-react";
import { reachesOf } from "@/lib/desktop/coverage";
import { openQuestions, type Kickoff } from "@/lib/ops/kickoff";
import { scopeState, tasksOf } from "@/lib/ops/tasks";
import type { Proposal } from "@/lib/types";
import { artOf, Drawing, Head, nameOf, Section } from "./Frame";

const two = (n: number) => String(n).padStart(2, "0");
const same = (a: string, b: string) => a.replace(/\W/g, "").toLowerCase() === b.replace(/\W/g, "").toLowerCase();

/** Operations handoff: the work in order, what was really promised, what nobody has said yet, and the sheet the branch gets. */
export function DeskHandoff({
  p,
  k,
  title,
  failed,
  decision,
  footer,
  where,
  waits,
  map,
  questions,
  tabs,
  sheet,
  past,
  wrong,
  onBack,
}: {
  p: Proposal;
  k: Kickoff;
  /** The decision that is open: a sale, a release or taking a sale back. */ title: string | null;
  failed: ReactNode;
  decision: ReactNode;
  footer: ReactNode;
  where: ReactNode;
  waits: ReactNode;
  /** The technician's map as its own file, when the proposal has a map. */ map: ReactNode;
  questions: ReactNode;
  tabs: ReactNode;
  sheet: ReactNode;
  past: ReactNode;
  wrong: ReactNode;
  onBack: () => void;
}) {
  const art = artOf(p);
  const open = openQuestions(k).length;
  const plan = k.plan ?? tasksOf(p);
  const scope = scopeState(p);
  const covered = reachesOf(p).filter((r) => r.each < r.total);
  return (
    <div role="region" aria-label="Operations handoff" data-testid="desk-panel">
      <Head title={title ?? "Operations handoff"} detail={`${nameOf(p)} / Version ${k.version}`}>
        <span className="psx-tag" data-tone={scope.tone}>
          {scope.tag}
        </span>
        <span className="psx-tag">
          <LockKeyhole aria-hidden /> Internal only
        </span>
      </Head>
      <p role="note" className="psx-scope" data-tone={scope.tone} aria-label="How far this scope is settled">
        <b>{scope.tag}.</b> {scope.text}
      </p>
      {failed}
      {decision ? (
        <div className="psx-columns">
          <section className="psx-box psx-pad" aria-label={title ?? undefined}>
            {decision}
            <div className="mt-6 border-t hairline pt-5">{footer}</div>
          </section>
          <div className="psx-stack">
            {where}
            {waits}
          </div>
        </div>
      ) : (
        <>
          <div className="psx-columns">
            <div className="psx-stack">
              <section className="psx-box overflow-hidden" aria-label="Tasks for the branch">
                <div className="psx-site">
                  <div className="min-w-0">
                    <div className="psx-kicker">Tasks, in this order</div>
                    <h2 className="psx-title mt-3">{k.sites[0].name}</h2>
                    <p className="psx-sub !mt-1">{k.sites[0].address || "No address in the quote"}</p>
                  </div>
                  {art && (
                    <div className="psx-site-art" aria-hidden>
                      <Drawing src={art} />
                    </div>
                  )}
                </div>
                <ol className="psx-tasks">
                  {plan.tasks.map((t, i) => (
                    <li key={t.id}>
                      <span className="psx-no num" aria-hidden>
                        {two(i + 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                          <b className="text-[15.5px]">{t.title}</b>
                          <span className="psx-dim text-[13px]">{t.when}</span>
                        </div>
                        <p className="mt-0.5">{t.action}</p>
                        {t.known.map((x) => (
                          <p key={x.text} className="psx-dim mt-1 text-[13px]">
                            <span className="text-ink2">{x.seen ? "Seen on the inspection:" : "Reported:"}</span> {x.text}
                          </p>
                        ))}
                      </div>
                    </li>
                  ))}
                </ol>
                {covered.length > 0 && (
                  <p className="border-t border-[color:var(--psx-edge)] px-[var(--psx-pad)] py-3.5 text-[13px]">
                    <Check size={14} className="mr-2 inline text-ok" aria-hidden />
                    {covered.map((r) => r.full).join(". ")}.
                  </p>
                )}
              </section>
              {plan.start.length > 0 && (
                <section className="psx-box psx-pad" aria-label="Once, before the route starts">
                  <h2 className="psx-small">Once, before the route starts</h2>
                  <ul className="psx-list !mt-3.5 !gap-2.5">
                    {plan.start.map((t) => (
                      <li key={t.id}>
                        <Box size={14} className="mt-1 shrink-0 text-ink3" aria-hidden />
                        {t.action}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {k.sites.length > 1 && (
                <p className="psx-dim px-1 text-[13px]">
                  {k.sites.length - 1} more {k.sites.length === 2 ? "property is" : "properties are"} listed under “What the branch gets”.
                </p>
              )}
            </div>
            <div className="psx-stack">
              {where}
              {waits}
              {footer}
              {map}
              <section className="psx-box psx-pad" aria-label="Confirmed reports and promises">
                <h2 className="psx-small">Confirmed reports and promises</h2>
                {plan.commitments.length ? (
                  <ul className="mt-3 grid gap-3">
                    {plan.commitments.map((c) => (
                      <li key={c.text} className="text-[14px] leading-relaxed">
                        {c.text}
                        {c.source && !same(c.source, c.text) && <span className="psx-dim mt-0.5 block text-[12.5px]">Your words: “{c.source}”</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="psx-sub">Nobody promised a particular report. The branch adds none on its own.</p>
                )}
              </section>
              <section className="psx-box psx-pad" aria-label="Open questions">
                <div className="psx-spread mb-1.5">
                  <h2 className="psx-small">Access, contacts and open questions</h2>
                  {open ? (
                    <span className="psx-tag" data-tone="warn">
                      {open} open
                    </span>
                  ) : (
                    <span className="psx-tag" data-tone="ok">
                      <Check aria-hidden /> All answered
                    </span>
                  )}
                </div>
                <p className="psx-dim mb-4 text-[13px]">The quote doesn’t say. What you enter goes on the sheet, and what stays empty goes to the branch as a question.</p>
                {questions}
              </section>
              <button type="button" className="btn-secondary w-full" onClick={onBack}>
                <ArrowLeft size={16} aria-hidden /> Back to proposal
              </button>
              {past}
              {wrong}
            </div>
          </div>
          <Section title="What the branch gets" tools={<div className="w-[280px]">{tabs}</div>}>
            {sheet}
          </Section>
        </>
      )}
    </div>
  );
}
