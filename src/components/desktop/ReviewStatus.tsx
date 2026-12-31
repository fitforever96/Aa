"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, CircleDashed, FileWarning, ShieldCheck, Wrench, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { approveName } from "@/lib/composer/edit";
import { coreCheck } from "@/lib/composer/changes";
import { correct, correctionFor } from "@/lib/composer/correct";
import { confirmAgreement, leaveAgreementOut } from "@/lib/composer/papers";
import type { Blocker, Readiness } from "@/lib/desktop/readiness";
import { stepFor, type QCCheck, type QCGroup } from "@/lib/qc";
import type { Finding, FixKind, MatchReport } from "@/lib/quote/match";
import type { Proposal } from "@/lib/types";
import { FactFold } from "./Fold";

/** The one place that says whether the proposal can go out. The buttons that send it point here. */
export const STATUS_ID = "psx-review-status";
const OPEN: Record<number, string> = { 0: "Open Customer", 1: "Open Services", 2: "Open Conditions", 3: "Open Equipment", 5: "Open Pricing", 6: "Open Document" };
const GROUP: Record<QCGroup, string> = { financial: "Prices", operational: "Scope and schedule", legal: "Promises and claims", document: "Document", visual: "Finished pages" };
const OTHER: Partial<Record<FixKind, string>> = { expand: "See what that would cost", approve: "It’s approved for this sale", checked: "I checked it, it’s right" };

type Commit = (run: () => Promise<Proposal>) => Promise<Proposal>;
interface Props {
  p: Proposal;
  ready: Readiness;
  report: MatchReport | null;
  /** The quality checks without the comparison, which has its own list. */
  checks: QCCheck[];
  commit: Commit;
  onGo: (step: number) => void;
  onModel: (f: Finding) => void;
  onRetry: () => void;
  /** Where the open question is asked. In the editor that is the Pricing step. */
  onAnswer?: () => void;
  /** An answer is being written, so nothing is changed underneath it. */
  held?: boolean;
}

export function ReviewStatus({ p, ready, report, checks, commit, onGo, onModel, onRetry, onAnswer, held }: Props) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const line = useRef<HTMLDivElement>(null);
  const { state } = ready;

  const settle = async (b: Blocker, how: FixKind | "fix") => {
    const f = b.finding;
    if (how === "fix" && f?.fixes[0] === "answer") return onAnswer ? onAnswer() : onGo(5);
    if (!f || (how === "fix" && f.fixes[0] === "manual")) return onGo(b.step);
    if (how === "expand") return onModel(f);
    setBusy(b.id);
    try {
      await commit(async () => (how === "approve" ? await approveName(p.id, f.sentence!) : how === "checked" ? await confirmAgreement(p.id) : f.where === "agreement" ? await leaveAgreementOut(p.id) : await correct(p, f)).proposal);
      toast(how === "approve" ? "Noted. The program name can be used in this proposal." : how === "checked" ? "Noted. The agreement goes out as it is." : f.where === "agreement" ? "The PDF goes out without the agreement." : "Fixed. The new version is being checked.", "ok");
      // What was fixed is gone from the list, so the keyboard continues at the status.
      line.current?.focus({ preventScroll: true });
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn’t be fixed here. Edit it by hand.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div ref={line} id={STATUS_ID} role="status" tabIndex={-1} className="psx-status" data-state={state}>
        <span className="psx-square" aria-hidden>
          {state === "checking" ? <Spinner size={18} /> : state === "ready" ? <ShieldCheck size={19} strokeWidth={1.8} /> : state === "failed" ? <FileWarning size={19} strokeWidth={1.8} /> : <AlertTriangle size={18} strokeWidth={1.8} />}
        </span>
        <div className="min-w-0">
          <p className="psx-title">{ready.title}</p>
          <p className="psx-dim mt-1 text-[13px]">{ready.note}</p>
        </div>
      </div>
      {state === "failed" && (
        <button type="button" className="btn-secondary mt-4" onClick={onRetry}>
          Try again
        </button>
      )}
      {ready.blockers.length > 0 && (
        <ol className="psx-blockers" aria-label="To fix">
          {ready.blockers.map((b) => (
            <BlockerRow key={b.id} p={p} b={b} busy={held ? "held" : busy} here={!!onAnswer} onSettle={settle} onGo={onGo} />
          ))}
        </ol>
      )}
      {ready.advice.length > 0 && (
        <ul className="mt-5 grid gap-3 border-t border-[var(--psx-edge)] pt-4" aria-label="Worth settling first">
          {ready.advice.map((c) => (
            <Line key={c.id} mark="warn" title={c.label} detail={c.detail}>
              <button type="button" className="psx-link mt-1" onClick={() => onGo(stepFor(c))}>
                {OPEN[stepFor(c)]}
              </button>
            </Line>
          ))}
        </ul>
      )}
      {state === "ready" && ready.notes.length > 0 && (
        <ul className="mt-5 grid gap-3 border-t border-[var(--psx-edge)] pt-4" aria-label="Worth reading">
          {ready.notes.slice(0, 3).map((n) => (
            <Line key={n.id} mark="warn" title={n.title} detail={n.text}>
              <button type="button" className="psx-link mt-1" onClick={() => onGo(n.step)}>
                {OPEN[n.step]}
              </button>
            </Line>
          ))}
          {ready.notes.length > 3 && <li className="psx-dim text-[12.5px]">{ready.notes.length - 3} more in “What was checked”</li>}
        </ul>
      )}
      <Checked p={p} report={report} checks={checks} onGo={onGo} />
    </>
  );
}

function BlockerRow({ p, b, busy, here, onSettle, onGo }: { p: Proposal; b: Blocker; busy: string | null; /** The question is asked on this page. */ here: boolean; onSettle: (b: Blocker, how: FixKind | "fix") => Promise<void> | void; onGo: (step: number) => void }) {
  const f = b.finding;
  const put = f ? correctionFor(p, f) : null;
  const first = f?.fixes[0] ?? "manual";
  const does = put ? (
    <>
      Changes it to <q>{put}</q>
    </>
  ) : first === "answer" ? (
    here ? "Shows the question, right above the document." : "Opens Pricing, where you confirm or change it."
  ) : first === "manual" ? (
    `${OPEN[b.step] ?? "Opens the document"} to change it.`.replace("Open ", "Opens ")
  ) : f?.where === "agreement" ? (
    "Sends the proposal without that agreement."
  ) : f?.sentence ? (
    "Takes these words out. The rest stays as it is."
  ) : first === "wording" ? (
    "Adds it to the scope of service."
  ) : (
    "Makes the document again from the quote."
  );
  const others = (f?.fixes ?? []).filter((k) => OTHER[k]);
  return (
    <li aria-label={b.title}>
      <p className="psx-small">{b.title}</p>
      <dl className="mt-2.5 grid gap-2.5 text-[13.5px] leading-snug">
        <div>
          <dt className="psx-dim text-[12px]">{b.place}</dt>
          <dd className="text-warn">{b.text}</dd>
        </div>
        {b.expected && (
          <div>
            <dt className="psx-dim text-[12px]">Should say</dt>
            <dd className="text-ok">{b.expected}</dd>
          </div>
        )}
        {b.source && (
          <div>
            <dt className="psx-dim text-[12px]">You asked for</dt>
            <dd>“{b.source}”</dd>
          </div>
        )}
      </dl>
      <p className="psx-dim mt-2.5 text-[13px] leading-snug">
        {b.why}
        {b.locked && " You locked this section, so no change touched it."}
      </p>
      <div className="mt-3.5 flex items-center gap-3">
        <button type="button" className="btn-primary shrink-0" disabled={!!busy} onClick={() => void onSettle(b, "fix")} aria-describedby={`${b.id}-does`}>
          {busy === b.id ? <Spinner size={14} /> : <Wrench size={15} />} Fix
        </button>
        <span id={`${b.id}-does`} className="min-w-0 text-[12.5px] leading-snug text-ink2">
          {does}
        </span>
      </div>
      {(others.length > 0 || first !== "manual") && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {others.map((k) => (
            <button key={k} type="button" className="psx-link" disabled={!!busy} onClick={() => void onSettle(b, k)}>
              {OTHER[k]}
            </button>
          ))}
          {first !== "answer" && f?.where !== "agreement" && (
            <button type="button" className="psx-link" onClick={() => onGo(b.step)}>
              Edit it myself
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Line({ mark, title, detail, children }: { mark: "ok" | "warn" | "bad" | "open"; title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  const Icon = mark === "ok" ? Check : mark === "warn" ? AlertTriangle : mark === "bad" ? X : CircleDashed;
  return (
    <li className="flex gap-2.5 text-[13px] leading-snug">
      <Icon size={14} className={`mt-0.5 shrink-0 ${mark === "ok" ? "text-ok" : mark === "warn" ? "text-warn" : mark === "bad" ? "text-red" : "text-ink3"}`} aria-label={mark === "ok" ? "Right" : mark === "warn" ? "Look at this" : mark === "bad" ? "To fix" : "Not checked yet"} />
      <div className="min-w-0">
        <span className="text-ink">{title}</span>
        {detail && <span className="block text-ink3">{detail}</span>}
        {children}
      </div>
    </li>
  );
}

/** Everything that was looked at, with its counts. It explains the status and never replaces it. */
function Checked({ p, report, checks, onGo }: Pick<Props, "p" | "report" | "checks" | "onGo">) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => void (!open && setAll(false)), [open]);
  const core = coreCheck(p);
  const asked = report?.requirements ?? [];
  const bad = (r: (typeof asked)[number]) => r.job === "conflict" || r.document === "conflict" || r.document === "missing";
  const other = (report?.findings ?? []).filter((f) => f.severity === "fail" && f.where === "document" && f.sentence).length;
  const run = checks.filter((c) => c.status !== "not_run");
  const notes = run.filter((c) => c.status !== "pass");
  const looks = (report?.findings ?? []).filter((f) => f.severity === "warn");
  const Part = ({ name, n, of, children }: { name: string; n: number; of: number; children: ReactNode }) => (
    <section aria-label={name}>
      <h3 className="flex items-baseline justify-between gap-3 border-t border-[var(--psx-edge)] py-3 text-[13px]">
        <b>{name}</b>
        <span className={`num ${n < of ? "text-warn" : "text-ink2"}`}>
          {n} of {of}
        </span>
      </h3>
      <ul className="grid gap-2 pb-4">{children}</ul>
    </section>
  );
  return (
    <div className="psx-facts psx-checked">
      <FactFold label="What was checked" value="" open={open} onToggle={() => setOpen(!open)}>
        <Part name="Parts every proposal needs" n={core.filter((c) => c.ok).length} of={core.length}>
          {core.map((c) => (
            <Line key={c.item} mark={c.ok ? "ok" : "warn"} title={c.item} detail={c.note} />
          ))}
        </Part>
        <Part name="Your instructions" n={asked.filter((r) => !bad(r)).length} of={asked.length}>
          {asked.length ? asked.map((r) => <Line key={r.id} mark={bad(r) ? "bad" : r.document === "not_checked" ? "open" : "ok"} title={r.label} detail={r.source && `“${r.source}”`} />) : <Line mark="open" title="No written instructions are on file for this proposal." />}
          {other > 0 && <Line mark="bad" title={`${other} ${other === 1 ? "sentence says" : "sentences say"} something else than the quote`} detail="Listed above with a Fix." />}
        </Part>
        {looks.length > 0 && (
          <Part name="Worth a look" n={0} of={looks.length}>
            {looks.map((f) => (
              <Line key={f.id} mark="warn" title={f.title} detail={`${f.found} ${f.consequence}`} />
            ))}
          </Part>
        )}
        <Part name="Prices, promises and pages" n={run.filter((c) => c.status === "pass").length} of={run.length}>
          {notes.map((c) => (
            <Line key={c.id} mark={c.status === "fail" ? "bad" : "warn"} title={c.label} detail={c.detail}>
              <button type="button" className="psx-link mt-0.5" onClick={() => onGo(stepFor(c))}>
                {OPEN[stepFor(c)]}
              </button>
            </Line>
          ))}
          {!all ? (
            <li>
              <button type="button" className="psx-link" onClick={() => setAll(true)}>
                Show the {run.length - notes.length} that passed
              </button>
            </li>
          ) : (
            (Object.keys(GROUP) as QCGroup[]).map((g) => {
              const items = run.filter((c) => c.group === g && c.status === "pass");
              return (
                items.length > 0 && (
                  <li key={g}>
                    <div className="psx-dim mb-2 mt-2 text-[12px]">{GROUP[g]}</div>
                    <ul className="grid gap-2">
                      {items.map((c) => (
                        <Line key={c.id} mark="ok" title={c.label} detail={c.detail} />
                      ))}
                    </ul>
                  </li>
                )
              );
            })
          )}
        </Part>
      </FactFold>
    </div>
  );
}
