"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, CircleDashed } from "lucide-react";
import { Card, Spinner } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { FactFold } from "@/components/desktop/Fold";
import { useToast } from "@/components/shell/Toast";
import { approveName, dropSentence, editQuote } from "@/lib/composer/edit";
import { confirmAgreement, leaveAgreementOut } from "@/lib/composer/papers";
import { FIX_LABEL, type Finding, type FixKind, type MatchReport } from "@/lib/quote/match";
import type { Proposal } from "@/lib/types";

/** The step where a problem can be settled by hand. */
const STEP: Record<Finding["where"], number> = { job: 3, estimate: 5, document: 6, agreement: 6 };
const PLACE: Record<Finding["where"], string> = { job: "The job: ", estimate: "The estimate: ", document: "The document: ", agreement: "" };

/**
 * Matches your instructions: what was asked, compared with the job, the estimate and the words of
 * the finished PDF. Separate from the completeness check. Nothing is narrowed without a decision.
 */
export function MatchCard({
  proposal,
  report,
  checking,
  busy,
  commit,
  onAnswer,
  onModel,
  line,
}: {
  /** One line of the desktop's quality review instead of a card of its own. */ line?: boolean;
  proposal: Proposal;
  report: MatchReport;
  checking: boolean;
  busy?: boolean;
  /** Saves the screen's own edits first and shows the result there. */ commit?: (run: () => Promise<Proposal>) => Promise<Proposal>;
  onAnswer: () => void;
  onModel: (f: Finding) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [fixing, setFixing] = useState<string | null>(null);
  const stop = report.findings.filter((f) => f.severity === "fail");
  const look = report.findings.filter((f) => f.severity === "warn");
  const n = report.requirements.length;
  const tone = checking ? "wait" : stop.length ? "stop" : look.length ? "look" : "ok";
  const head = checking ? "Checking the finished PDF" : stop.length ? `${stop.length} ${stop.length === 1 ? "thing" : "things"} to settle before this goes out` : look.length ? `${look.length} ${look.length === 1 ? "thing" : "things"} worth a look` : n ? `All ${n} instructions are in the document` : "Nothing in the document contradicts the quote";

  const fix = async (f: Finding, kind: FixKind) => {
    setFixing(f.id);
    try {
      const run = async () =>
        (kind === "wording" && f.sentence
          ? await dropSentence(proposal.id, f.sentence)
          : kind === "approve" && f.sentence
            ? await approveName(proposal.id, f.sentence)
            : kind === "checked"
              ? await confirmAgreement(proposal.id)
              : kind === "drop_agreement"
                ? await leaveAgreementOut(proposal.id)
                : await editQuote(proposal.id, () => {}, { say: "Brought the document up to date with the quote.", stamp: commit ? undefined : proposal.updatedAt })
        ).proposal;
      await (commit ? commit(run) : run());
      toast(kind === "wording" ? "Wording corrected. The PDF is being checked again." : kind === "approve" ? "Noted. The program name can be used in this proposal." : kind === "checked" ? "Noted. The agreement goes out as it is." : kind === "drop_agreement" ? "The PDF goes out without the agreement." : "The document is being checked again.", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn't be corrected here.", "error");
    } finally {
      setFixing(null);
    }
  };

  const button = (f: Finding, kind: FixKind, first: boolean) => {
    const cls = `${first ? "btn-secondary" : "btn-ghost"} !py-2.5 text-[13.5px]`;
    if (kind === "manual")
      return (
        <Link key={kind} className={cls} href={`/proposal?id=${proposal.id}&step=${STEP[f.where]}`}>
          {FIX_LABEL[kind]}
        </Link>
      );
    return (
      <button key={kind} className={cls} disabled={busy || !!fixing} onClick={() => (kind === "answer" ? onAnswer() : kind === "expand" ? onModel(f) : void fix(f, kind))}>
        {fixing === f.id && <Spinner size={14} />} {FIX_LABEL[kind]}
      </button>
    );
  };

  const findings = report.findings.length > 0 && (
    <ul className="border-t hairline">
      {(open ? report.findings : (stop.length ? stop : look).slice(0, 2)).map((f) => (
        <li key={f.id} className="border-b hairline px-4 py-3.5 last:border-b-0">
          <div className="flex items-start gap-2">
            <span className={clsx("hud-mono mt-[3px] shrink-0 rounded border px-1 text-[9px] uppercase leading-[14px]", f.severity === "fail" ? "border-warn/50 text-warn" : "border-info/40 text-info")}>{f.severity === "fail" ? "Fix" : "Look"}</span>
            <p className="text-[14px] font-semibold leading-snug">{f.title}</p>
          </div>
          <dl className="mt-2 space-y-1 text-[13px] leading-snug">
            {f.source && (
              <div>
                <dt className="inline text-ink3">{f.where === "agreement" ? "In the agreement: " : "Your words: "}</dt>
                <dd className="inline text-ink">“{f.source}”</dd>
              </div>
            )}
            <div>
              <dt className="inline text-ink3">{PLACE[f.where]}</dt>
              <dd className="inline text-ink">{f.found}</dd>
            </div>
            <div>
              <dt className="sr-only">Consequence</dt>
              <dd className="text-ink2">{f.consequence}</dd>
            </div>
            {f.locked && (
              <div>
                <dt className="sr-only">Why it wasn’t updated</dt>
                <dd className="text-ink3">You locked this section, so the change left it alone.</dd>
              </div>
            )}
          </dl>
          <div className="mt-2.5 flex flex-wrap gap-2">{f.fixes.map((k, i) => button(f, k, i === 0))}</div>
        </li>
      ))}
      {!open && report.findings.length > (stop.length ? stop : look).slice(0, 2).length && (
        <li>
          <button className="w-full px-4 py-3 text-left text-[13px] font-medium text-red" onClick={() => setOpen(true)}>
            Show all {report.findings.length}
          </button>
        </li>
      )}
    </ul>
  );
  const details = (
    <div className="border-t hairline px-4 py-3">
      {n ? (
        <ul className="space-y-2">
          {report.requirements.map((r) => {
            const bad = r.job === "conflict" || r.document === "conflict" || r.document === "missing";
            const pending = !bad && r.document === "not_checked";
            return (
              <li key={r.id} className="flex gap-2.5 text-[13px] leading-snug">
                {bad ? <AlertTriangle size={14} className="mt-px shrink-0 text-warn" /> : pending ? <CircleDashed size={14} className="mt-px shrink-0 text-ink3" /> : <Check size={14} className="mt-px shrink-0 text-ok" />}
                <span className="min-w-0">
                  <span className="text-ink">{r.label}</span>
                  <span className="sr-only">{bad ? ": needs attention" : pending ? ": checked once the PDF is ready" : ": in the document"}</span>
                  {r.source && <span className="block text-ink3">“{r.source}”</span>}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[13px] text-ink2">No written instructions are on file for this proposal, so only contradictions inside the document are checked.</p>
      )}
      <p className="mt-3 text-[12px] leading-snug text-ink3">{report.checkedPdf ? "Compared with the job, the estimate and the text of the finished PDF, including headings, tables and exclusions." : "The finished PDF is compared as soon as it is ready."}</p>
    </div>
  );
  if (line) {
    const met = report.requirements.filter((r) => !(r.job === "conflict" || r.document === "conflict" || r.document === "missing")).length;
    return (
      <FactFold label="Instructions matched" value={checking ? <Spinner size={14} /> : n ? `${met} / ${n}` : "None on file"} tone={tone === "stop" || tone === "look" ? "warn" : undefined} note={tone === "ok" ? undefined : head} open={open} onToggle={() => setOpen(!open)} shown={findings}>
        {details}
      </FactFold>
    );
  }

  return (
    <Card hud pad={false} className={clsx("overflow-hidden", tone === "stop" && "border-warn/40")}>
      <button className="flex w-full items-center gap-3 px-4 py-3.5 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={clsx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", tone === "ok" ? "bg-ok/15 text-ok" : tone === "wait" ? "bg-white/5 text-ink3" : "bg-warn/15 text-warn")}>{tone === "wait" ? <Spinner size={14} /> : tone === "ok" ? <Check size={16} /> : <AlertTriangle size={15} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold">Matches your instructions</span>
          <span className={clsx("block text-[12.5px] leading-snug", tone === "ok" || tone === "wait" ? "text-ink3" : "text-warn")} aria-live="polite">
            {head}
          </span>
        </span>
        <ChevronDown size={17} className={clsx("shrink-0 text-ink3 transition-transform duration-300", open && "rotate-180")} />
      </button>

      {findings}

      <Collapse open={open}>{details}</Collapse>
    </Card>
  );
}
