"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MessageSquare, RotateCcw, Send } from "lucide-react";
import { AssistantCard, stepsFor, WorkingCard, type Working } from "@/components/chat/Reply";
import { CompareSheet } from "@/components/chat/CompareSheet";
import { ClaudeFix } from "@/components/ClaudeFix";
import { claudeNeedsSetup, ClaudeStatus } from "@/components/ClaudeStatus";
import { useToast } from "@/components/shell/Toast";
import { VoiceInput } from "@/components/VoiceInput";
import { useEngine, useAI } from "@/lib/client";
import { fault, type Fault } from "@/lib/ai/meta";
import { parseCommand } from "@/lib/commands/parse";
import { suggestions } from "@/lib/composer/suggest";
import { composeTurn, TurnError, type ComposeStep, type Resume } from "@/lib/composer/run";
import { db, restoreVersion } from "@/lib/db";
import { formatMinutes, formatMoney, laborCents } from "@/lib/engine/money";
import type { ProgramPricingResult } from "@/lib/engine/pricing";
import { uid } from "@/lib/ids";
import type { ChatTurn, Proposal } from "@/lib/types";
import type { StepProps } from "./types";

/** Questions about the rep's own figures. The app answers them itself, so the figures never leave the device. */
export function ownFigures(text: string, p: Proposal, pricing: ProgramPricingResult[]): string[] {
  const { ops, intake } = parseCommand(text);
  if (intake || !ops.length) return [];
  const out: string[] = [];
  for (const op of ops) {
    if (op.op !== "show_price_at_rate" && op.op !== "explain_estimate") return [];
    out.push(...figuresFor(op, p, pricing));
  }
  return out;
}
export function figuresFor(op: { op: "show_price_at_rate"; cents: number } | { op: "explain_estimate" }, p: Proposal, pricing: ProgramPricingResult[]): string[] {
  const out: string[] = [];
  {
    for (const r of pricing) {
      const name = p.programs.find((x) => x.id === r.programId)!.name;
      if (r.plan) {
        const minutes = r.plan.minutes;
        const once = !r.recurring;
        out.push(
          op.op === "show_price_at_rate"
            ? minutes == null
              ? `${name}: there is no time per service yet. Enter it in the Labor step to compare rates.`
              : `${name}: ${formatMinutes(minutes)} at ${formatMoney(op.cents)} an hour is ${formatMoney(laborCents(minutes, op.cents))}${once ? "" : " for one service"}. Your prices are unchanged.`
            : minutes == null
              ? `${name}: the time isn’t entered. You decide how long it takes in the Labor step.`
              : `${name}: ${formatMinutes(minutes)} ${once ? "for the job" : r.plan.mode === "doors" ? "in the common areas at each service" : "for one service"}, as you entered it.`,
        );
        continue;
      }
      const { recurring, initial, deviceServicing, technicians, confidence } = r.estimate;
      if (op.op === "show_price_at_rate")
        out.push(`${name}: at ${formatMoney(op.cents)} an hour, the work is worth ${r.recurring ? `${formatMoney(laborCents(recurring.technicianMinutes, op.cents))} for each visit and ` : ""}${formatMoney(laborCents(initial.technicianMinutes, op.cents))} for the first visit. Your prices are unchanged.`);
      else
        out.push(
          `${name}: ${r.recurring ? `each visit takes ${formatMinutes(recurring.technicianMinutes)} of work, about ${formatMinutes(recurring.elapsedMinutes)} on site with ${technicians} ${technicians === 1 ? "technician" : "technicians"}` : `the job takes ${formatMinutes(initial.technicianMinutes)} of work`}. Checking the devices is ${formatMinutes(deviceServicing.minutes)} of that. How sure this is: ${confidence.level}.`,
        );
    }
  }
  return out;
}

/**
 * Talk to Claude from any step. It is the same path as a message in the chat: checked against the
 * quote, listed in the conversation, and undone the same way.
 */
export function AskClaude({ proposal: p, pricing, commit, negotiate, chips = true, empty, placeholder, onBusy }: Pick<StepProps, "proposal" | "pricing" | "commit" | "negotiate"> & { chips?: boolean; /** What the button does while the box is empty. */ empty?: { label: string; say: string }; placeholder?: string; onBusy?: (busy: boolean) => void }) {
  const AI = useAI().name;
  const engine = useEngine();
  const toast = useToast();
  const [text, setText] = useState("");
  const [working, setWorking] = useState<Working | null>(null);
  const [answer, setAnswer] = useState<{ asked: string; turn?: ChatTurn; own?: string[]; undone?: boolean } | null>(null);
  const [problem, setProblem] = useState<{ asked: string; fault: Fault } | null>(null);
  const [comparing, setComparing] = useState(false);
  const stop = useRef<AbortController | null>(null);
  // A retry goes on where the first try ended and can never be applied twice.
  const kept = useRef<{ id: string; text: string; resume: Resume | null } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const busy = !!working;
  useEffect(() => onBusy?.(busy), [busy, onBusy]);

  const send = async (words: string) => {
    const asked = words.trim();
    if (!asked || busy) return;
    setAnswer(null);
    setProblem(null);
    const own = ownFigures(asked, p, pricing);
    if (own.length) {
      setText("");
      return setAnswer({ asked, own });
    }
    const turn = kept.current?.text === asked ? kept.current : { id: uid("turn"), text: asked, resume: null };
    kept.current = turn;
    const control = new AbortController();
    stop.current = control;
    const steps = stepsFor(AI, false, false);
    setWorking({ request: asked, attachments: [], steps, step: "read", first: false, startedAt: Date.now() });
    try {
      let reply: ChatTurn | undefined;
      await commit(async () => {
        const r = await composeTurn({
          proposalId: p.id,
          request: asked,
          attachments: [],
          useAI: true,
          length: p.document.options.length ?? "auto",
          turnId: turn.id,
          resume: turn.resume,
          signal: control.signal,
          onStep: (step: ComposeStep) => setWorking((w) => (w && steps.some((x) => x.key === step) ? { ...w, step } : w)),
        });
        reply = r.turn;
        return r.proposal;
      });
      kept.current = null;
      setText("");
      setAnswer({ asked, turn: reply });
    } catch (e) {
      setText(asked);
      if (control.signal.aborted) return toast("Stopped. The proposal is unchanged.", "info");
      if (e instanceof TurnError) turn.resume = e.resume;
      setProblem({ asked, fault: e instanceof TurnError ? e.fault : { ...fault("other"), message: e instanceof Error ? e.message : fault("other").message } });
    } finally {
      setWorking(null);
      stop.current = null;
    }
  };

  const undo = async (turn: ChatTurn) => {
    try {
      await commit(() => restoreVersion(turn.beforeVersionId!, db(), { keepMaps: true }));
      setAnswer((a) => (a ? { ...a, undone: true } : a));
      toast("Undone. The proposal is back to how it was before.", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't undo", "error");
    }
  };

  const start = (words: string) => {
    setText(words);
    box.current?.querySelector("textarea")?.focus();
  };

  return (
    <div className="space-y-3">
      <div ref={box} className={busy ? "pointer-events-none opacity-60" : undefined}>
        <VoiceInput value={text} onChange={setText} rows={3} placeholder={placeholder ?? "Say what should change, the way you would in a message. For example: make it twice a month at $195 a visit."} />
      </div>
      {!busy && chips && !text.trim() && !answer && !problem && engine.ready && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Ideas for a change">
          {suggestions(p, 2).map((s) => (
            <button key={s.label} type="button" className="chip" onClick={() => (s.open ? start(s.say) : void send(s.say))}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {!busy && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button className="btn-primary" disabled={!engine.ready || !(text.trim() || empty)} onClick={() => void send(text.trim() || empty!.say)}>
            <Send size={16} /> {text.trim() || !empty ? `Send to ${AI}` : empty.label}
          </button>
          <ClaudeStatus engine={engine} className="text-[12.5px] text-ink3" />
          {claudeNeedsSetup(engine) && (
            <Link href="/settings#ai" className="text-[13px] font-semibold text-red">
              Open {AI} settings
            </Link>
          )}
        </div>
      )}
      {working && <WorkingCard working={working} onStop={() => stop.current?.abort()} />}
      {problem && (
        <div className="card card-pad border-red/40" role="alert">
          <p className="text-[14.5px] font-semibold leading-snug">{problem.fault.message}</p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink2">{problem.fault.action}</p>
          <p className="mt-1.5 text-[12.5px] text-ink3">Your proposal is unchanged and your request is still in the box.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ClaudeFix kind={problem.fault.kind} onConnected={() => void send(problem.asked)} />
            <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={() => void send(problem.asked)}>
              <RotateCcw size={15} /> Try again
            </button>
          </div>
        </div>
      )}
      {answer?.own && (
        <div className="card card-pad space-y-2 text-[14px] leading-relaxed" aria-live="polite">
          {answer.own.map((x) => (
            <p key={x}>{x}</p>
          ))}
          <p className="text-[12.5px] text-ink3">Worked out on this device. {AI} never sees your rate or your hours.</p>
        </div>
      )}
      {answer?.turn && (
        <div aria-live="polite" className={answer.undone ? "opacity-60" : undefined}>
          <AssistantCard
            t={answer.turn}
            fresh={false}
            hold={false}
            latest={!answer.undone}
            onAsk={start}
            onUndo={() => void undo(answer.turn!)}
            onCompare={() => setComparing(true)}
            onNegotiate={(words) => negotiate({ message: words })}
          />
        </div>
      )}
      {!!p.chat?.length && !busy && (
        <Link href={`/compose?id=${p.id}`} className="inline-flex min-h-[40px] items-center gap-1.5 text-[13.5px] font-medium text-ink2 hover:text-ink">
          <MessageSquare size={15} className="text-red" /> Open the whole conversation
        </Link>
      )}
      <CompareSheet proposal={p} turn={comparing ? (answer?.turn ?? null) : null} onClose={() => setComparing(false)} />
    </div>
  );
}
