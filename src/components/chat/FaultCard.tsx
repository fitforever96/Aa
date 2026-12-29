"use client";

import { PencilLine, RotateCcw, X } from "lucide-react";
import { ClaudeFix, useKeyHere } from "@/components/ClaudeFix";
import { Card } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { BUILD_ID } from "@/lib/build";
import type { PendingTurn } from "@/lib/composer/pending";
import { NEEDS_SETUP, type EngineState, useAI } from "@/lib/client";

/**
 * A request that didn't finish. The words and files stay on screen, the proposal is as it was, and
 * writing without Claude only happens when it is chosen here.
 */
export function FaultCard({ turn, engine, existing, onRetry, onEdit, onOffline, onDismiss }: { turn: PendingTurn; engine: EngineState; existing: boolean; onRetry: () => void; onEdit: () => void; /** Left out where only the AI can answer. */ onOffline?: () => void; onDismiss: () => void }) {
  const AI = useAI().name;
  const toast = useToast();
  const f = turn.fault!;
  const setup = NEEDS_SETUP.has(f.kind);
  const keyHere = useKeyHere(f.kind);
  const when = new Date(turn.at).toLocaleString("en-US");
  return (
    <Card hud className="msg-in border-red/40">
      <div role="alert">
        <div className="hud-eyebrow mb-2 flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-red" />
          {turn.local ? "Engine · fault" : `${AI} · no answer`}
          <button className="-my-2 -mr-2 ml-auto flex h-9 w-9 items-center justify-center rounded-full text-ink3 hover:text-ink" onClick={onDismiss} aria-label="Dismiss this request">
            <X size={15} />
          </button>
        </div>
        <p className="break-words text-[15px] font-semibold leading-snug">{f.message}</p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink2">{f.action}</p>
        <p className="mt-2 text-[12.5px] leading-snug text-ink3">
          {existing ? "Your proposal is unchanged and" : "Nothing was written, and"} your {onOffline ? "request" : "question"}
          {turn.attachments.length ? " and files are" : " is"} kept.
          {turn.resume ? " The deal terms were already read, so a retry only repeats the writing." : ""}
          {!turn.local && ["network", "offline"].includes(f.kind) ? ` It goes out again as soon as ${AI} is back.` : ""}
        </p>
      </div>
      {keyHere && (
        <div className="mt-3">
          <ClaudeFix kind={f.kind} onConnected={onRetry} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {setup && !keyHere && <ClaudeFix kind={f.kind} />}
        <button className={`${setup ? "btn-secondary" : "btn-primary"} !py-2.5 text-[13.5px]`} onClick={onRetry}>
          <RotateCcw size={15} /> Retry
        </button>
        <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={onEdit}>
          <PencilLine size={15} /> Edit {onOffline ? "request" : "question"}
        </button>
      </div>
      {onOffline && !turn.local && (
        <div className="mt-3 border-t hairline pt-3">
          <button className="text-left text-[13px] font-medium text-ink2 underline decoration-white/20 underline-offset-4 hover:text-ink" onClick={onOffline}>
            {existing ? "Make this change with the offline engine" : "Write a draft with the offline engine"}
          </button>
          <p className="mt-0.5 text-[12px] leading-snug text-ink3">Without {AI}: standard wording, no photo reading, no research. This applies to this request only.</p>
        </div>
      )}
      <div className="hud-mono mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] uppercase text-ink3">
        <span>
          Build {BUILD_ID} · {when}
          {turn.secs ? ` · after ${turn.secs}s` : ""}
        </span>
        <button
          className="py-1 text-ink2 underline underline-offset-2"
          onClick={() => {
            // Diagnostics only: no proposal content and no key.
            const text = `Proposal Studio\n${f.message}\nKind ${f.kind}${f.requestId ? ` · request ${f.requestId}` : ""}\nBuild ${BUILD_ID} · ${when} · after ${turn.secs}s · ${turn.local ? "offline engine" : (engine.model ?? AI)} · ${navigator.userAgent}`;
            void navigator.clipboard?.writeText(text).then(
              () => toast("Details copied. They contain no proposal content.", "ok"),
              () => toast("Couldn't copy. Take a screenshot instead.", "warn"),
            );
          }}
        >
          Copy details
        </button>
      </div>
    </Card>
  );
}
