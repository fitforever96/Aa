"use client";

import clsx from "clsx";
import { ClipboardList, Copy, FileText, GitCompareArrows, PencilLine, RotateCcw, ShieldCheck, Smartphone, TriangleAlert, Wrench, X } from "lucide-react";
import { AssistantShell, WorkingCard } from "@/components/chat/Reply";
import { RichText } from "@/components/intel/Answer";
import { useToast } from "@/components/shell/Toast";
import { Card } from "@/components/ui";
import type { Working } from "@/lib/residential/desk";
import type { Turn } from "@/lib/residential/store";
import { KIND_NAME, piecesOf } from "@/lib/residential/text";

const clock = (at: string) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** A document as Claude wrote it, line by line. Only the service headings are set in bold. */
function Paper({ text, held }: { text: string; held?: boolean }) {
  return (
    <div className={clsx("select-text whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/40 px-3.5 py-3 text-[15px] leading-[1.55]", held && "opacity-60")} data-testid="document">
      {text.split("\n").map((l, i, all) => (
        <span key={i} className={/^♦|^WORK ORDER\b|^RAC Financing\b/u.test(l) ? "font-semibold text-white" : undefined}>
          {l}
          {i < all.length - 1 && "\n"}
        </span>
      ))}
    </div>
  );
}

const NEXT: { say: string; target: "bms" | "workOrder" | "forms"; label: string; icon: typeof FileText }[] = [
  { say: "BMS", target: "bms", label: "BMS comments", icon: Smartphone },
  { say: "WORK ORDER", target: "workOrder", label: "Work order", icon: ClipboardList },
  { say: "FORMS", target: "forms", label: "Forms", icon: FileText },
];

export function Reply({ t, latest, canCompare, onNext, onCompare, onAgain, onEdit }: {
  t: Turn;
  latest: boolean;
  canCompare: boolean;
  onNext: (say: string, target: "bms" | "workOrder" | "forms") => void;
  onCompare: () => void;
  onAgain: () => void;
  onEdit: () => void;
}) {
  const toast = useToast();
  const pieces = piecesOf(t.text);
  const copy = (text: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => toast("Copied", "ok"),
      () => toast("Couldn’t copy. Select the text instead.", "warn"),
    );
  if (t.held)
    return (
      <AssistantShell label="CLAUDE · HELD FOR REVIEW" tone="red" time={clock(t.at)}>
        <p className="text-[15px] font-semibold leading-snug">This reply didn’t pass the checks, also after a repair.</p>
        <p className="mt-1 text-[13.5px] leading-snug text-ink2">It is shown for review only. Your job is unchanged.</p>
        <ul className="my-3 space-y-1" data-testid="held-reasons">
          {t.held.map((c) => (
            <li key={c} className="flex gap-2 text-[13.5px] leading-snug text-ink2">
              <TriangleAlert size={14} className="mt-[3px] shrink-0 text-warn" aria-hidden />
              <span>{c}</span>
            </li>
          ))}
        </ul>
        {pieces.map((p, i) => (
          <Paper key={i} text={p.text} held />
        ))}
        {latest && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary !py-2.5 text-[13.5px]" onClick={onAgain}>
              <RotateCcw size={15} /> Try again
            </button>
            <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={onEdit}>
              <PencilLine size={15} /> Edit request
            </button>
          </div>
        )}
      </AssistantShell>
    );
  const isDocument = pieces.some((p) => p.document);
  return (
    <AssistantShell label={`CLAUDE · ${t.question ? "ONE QUESTION" : KIND_NAME[t.kind ?? "general"].toUpperCase()}`} time={clock(t.at)}>
      <div className="space-y-2.5">
        {pieces.map((p, i) =>
          p.document ? (
            <div key={i}>
              <Paper text={p.text} />
              <button className="btn-secondary mt-2 !py-2.5 text-[13.5px]" onClick={() => copy(p.text)}>
                <Copy size={14} /> Copy
              </button>
            </div>
          ) : (
            <RichText key={i} text={p.text} />
          ),
        )}
      </div>
      {!!t.warnings?.length && (
        <div className="mt-3.5">
          <div className="hud-mono mb-1.5 text-[10px] uppercase text-ink3">Check before you use it</div>
          <ul className="space-y-1" data-testid="warnings">
            {t.warnings.map((c) => (
              <li key={c} className="flex gap-2 text-[13.5px] leading-snug text-ink2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isDocument && (
        <p className="mt-3 flex gap-2 text-[12.5px] leading-snug text-ink3" data-testid="checks">
          {t.repaired ? <Wrench size={14} className="mt-px shrink-0 text-info" aria-hidden /> : <ShieldCheck size={14} className="mt-px shrink-0 text-ok" aria-hidden />}
          <span>
            {t.repaired ? `The app stopped the first version: ${t.repaired.join(" ")} Claude repaired it, and this one passed the format and price checks.` : "Passed the format and price checks."} Review findings, scope and terms yourself.
          </span>
        </p>
      )}
      {latest && isDocument && (
        <div className="mt-3 border-t hairline pt-3">
          <div className="hud-mono mb-2 text-[10px] uppercase text-ink3">Next for this job</div>
          <div className="flex flex-wrap gap-1.5">
            {canCompare && (
              <button className="chip !py-2 hover:border-red/40 hover:text-ink" onClick={onCompare}>
                <GitCompareArrows size={14} className="text-red" /> Review changes
              </button>
            )}
            {NEXT.filter((n) => n.target !== t.kind).map((n) => (
              <button key={n.target} className="chip !py-2 hover:border-red/40 hover:text-ink" onClick={() => onNext(n.say, n.target)}>
                <n.icon size={14} className="text-red" /> {n.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="-mb-1 mt-1.5 flex items-center justify-between gap-3">
        <span className="hud-mono text-[10px] uppercase text-ink3" data-testid="provider">
          {t.model ?? "model not reported"} · live
        </span>
        <button className="hud-mono flex min-h-[40px] shrink-0 items-center gap-1.5 text-[11px] uppercase text-ink3 hover:text-ink" onClick={() => copy(t.text)}>
          <Copy size={12} /> Copy original
        </button>
      </div>
    </AssistantShell>
  );
}

/** A request without an answer: what happened, and what to do. */
export function NotAnswered({ message, setup, onAgain, onEdit, onDrop }: { message: string; setup?: () => void; onAgain: () => void; onEdit: () => void; onDrop: () => void }) {
  return (
    <Card hud className="msg-in border-red/40">
      <div role="alert">
        <div className="hud-eyebrow mb-2 flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-red" />
          Claude · no answer
          <button className="-my-2 -mr-2 ml-auto flex h-9 w-9 items-center justify-center rounded-full text-ink3 hover:text-ink" onClick={onDrop} aria-label="Dismiss this request">
            <X size={15} />
          </button>
        </div>
        <p className="break-words text-[15px] font-semibold leading-snug">{message}</p>
        <p className="mt-1 text-[13px] leading-snug text-ink3">Your request is kept, and the job is unchanged. Residential never answers without live Claude.</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary !py-2.5 text-[13.5px]" onClick={onAgain}>
          <RotateCcw size={15} /> Send again
        </button>
        <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={onEdit}>
          <PencilLine size={15} /> Edit request
        </button>
        {setup && (
          <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={setup}>
            Residential settings
          </button>
        )}
      </div>
    </Card>
  );
}

export function Progress({ w, onStop }: { w: Working; onStop: () => void }) {
  const step = { asking: "read", writing: "write", repairing: "check" } as const;
  return (
    <WorkingCard
      onStop={onStop}
      working={{
        startedAt: w.startedAt,
        step: step[w.phase],
        steps: [
          { key: "read", label: "Claude is reading the Master, the Builder and your job" },
          { key: "write", label: "Claude is writing. The complete reply is checked before you see it" },
          { key: "check", label: "Claude is repairing what didn’t pass the checks" },
        ],
      }}
    />
  );
}
