"use client";

import type { ReactNode } from "react";
import { ArrowLeft, Check, LockKeyhole, Square as Box } from "lucide-react";
import { openQuestions, type Kickoff } from "@/lib/ops/kickoff";
import { routesOf } from "@/lib/quote/understood";
import type { Proposal } from "@/lib/types";
import { artOf, Drawing, Head, nameOf, Section } from "./Frame";

const num = (n: number) => n.toLocaleString("en-US");
const two = (n: number) => String(n).padStart(2, "0");
/** "First visit each month: 60 stations." has its own headline. */
const split = (s: string) => /^([^:.]{3,60}):\s+(.+)$/.exec(s);

/** Operations handoff: what the first visit needs, how the stations rotate, and the sheet the branch gets. */
export function DeskHandoff({
  p,
  k,
  title,
  failed,
  decision,
  footer,
  where,
  waits,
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
  questions: ReactNode;
  tabs: ReactNode;
  sheet: ReactNode;
  past: ReactNode;
  wrong: ReactNode;
  onBack: () => void;
}) {
  const art = artOf(p);
  const open = openQuestions(k).length;
  const scope = `${nameOf(p)} / Version ${k.version}, ${p.sold ? "sold scope" : "quoted scope"}`;
  return (
    <div role="region" aria-label="Operations handoff" data-testid="desk-panel">
      <Head title={title ?? "Operations handoff"} detail={scope}>
        <span className="psx-tag">
          <LockKeyhole aria-hidden /> Internal only
        </span>
      </Head>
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
            <section className="psx-box overflow-hidden" aria-label="First visit">
              {art && (
                <div className="psx-inset">
                  <Drawing src={art} />
                </div>
              )}
              <div className="psx-pad">
                <div className="psx-kicker">First visit</div>
                {k.sites.map((s) => (
                  <div key={s.id} className="mt-3 first-of-type:mt-3">
                    <h2 className="psx-title">{s.name}</h2>
                    <p className="psx-sub !mt-1">{s.address || "No address in the quote"}</p>
                    <ul className="psx-list">
                      {s.lists
                        .find((l) => l.key === "first")
                        ?.items.map((x) => (
                          <li key={x}>
                            <Box size={14} className="mt-1 shrink-0 text-ink3" aria-hidden />
                            {x}
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
                <hr className="psx-line" />
                <div className="psx-spread mb-4">
                  <h3 className="psx-small">Confirm before scheduling</h3>
                  {open ? (
                    <span className="psx-tag" data-tone="warn">
                      {open} open {open === 1 ? "question" : "questions"}
                    </span>
                  ) : (
                    <span className="psx-tag" data-tone="ok">
                      <Check aria-hidden /> Every question is answered
                    </span>
                  )}
                </div>
                {questions}
              </div>
            </section>
            <div className="psx-stack">
              <Rotation p={p} k={k} />
              {where}
              {waits}
              {footer}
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

/** The recurring work, service by service. Groups and coverage are the quote's own; nothing is planned here. */
function Rotation({ p, k }: { p: Proposal; k: Kickoff }) {
  const services = k.sites.flatMap((s) => s.services);
  const routes = p.programs.flatMap((pr) => routesOf(pr));
  const monthly = routes.length > 0 && routes.every((r) => !r.coverage.rotates || r.coverage.cycle === "once per month") && routes.some((r) => r.coverage.rotates);
  const reports = k.sites.flatMap((s) => s.lists.find((l) => l.key === "reporting")?.items ?? []);
  return (
    <section className="psx-box psx-pad" aria-label="Recurring work">
      <h2 className="psx-title">{monthly ? "Monthly rotation" : routes.some((r) => r.coverage.rotates) ? "Rotation" : "Recurring work"}</h2>
      {services.map((x) => {
        const pr = p.programs.find((q) => q.id === x.id);
        const own = pr ? routesOf(pr) : [];
        const turns = (x.lists.find((l) => l.key === "rotation")?.items ?? []).filter((t) => split(t));
        const tasks = x.lists.find((l) => l.key === "recurring")?.items ?? [];
        return (
          <div key={x.id} className="mt-4">
            {services.length > 1 && <h3 className="psx-small">{x.name}</h3>}
            <ol className="psx-list">
              {(turns.length ? turns : tasks).map((t, i) => {
                const s = split(t);
                return (
                  <li key={t}>
                    <span className="psx-no num" aria-hidden>{two(i + 1)}</span>
                    <span>
                      {s ? (
                        <>
                          <b className="block">{s[1]}</b>
                          <span className="psx-dim">{s[2].replace(/^./, (c) => c.toUpperCase())}</span>
                        </>
                      ) : (
                        t
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            {own.map((r) => (
              <div key={r.key} className="psx-spread mt-[19px] border-t border-[color:var(--psx-edge)] pt-[17px]">
                <b>{r.coverage.rotates ? `Covered ${r.coverage.cycle}` : "Checked at every visit"}</b>
                <span className="psx-tag" data-tone="ok">
                  <Check aria-hidden /> {r.coverage.rotates ? `${num(r.total)} of ${num(r.total)} ${r.short}` : `All ${num(r.total)} ${r.short}`}
                </span>
              </div>
            ))}
          </div>
        );
      })}
      {reports.length > 0 && (
        <>
          <hr className="psx-line" />
          <h3 className="psx-small">Reporting</h3>
          {reports.map((t) => (
            <p key={t} className="psx-sub">
              {t}
            </p>
          ))}
        </>
      )}
    </section>
  );
}
