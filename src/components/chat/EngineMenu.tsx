"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { updateSettings } from "@/lib/db";
import { relTime, useAILast, type EngineState } from "@/lib/client";
import { AIPicker } from "@/components/AIPicker";
import { ClaudeDot, claudeUp, claudeWord } from "@/components/ClaudeStatus";

/** Who would answer a request sent now. */
export const engineWord = (e: EngineState): string => (e.ready || e.required ? claudeWord(e) : "Offline engine");

/** The composer's engine control: which AI writes, whether only it may write, and what the connection last did. */
export function EngineMenu({ engine, disabled }: { engine: EngineState; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const last = useAILast();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const set = (only: boolean) => void updateSettings((s) => void (s.ai.requireClaude = only));
  const AI = engine.ai.name;
  const failed = last?.failed && (!last.ok || last.failed.at > last.ok.at) ? last.failed : null;
  return (
    <div ref={ref} className="relative ml-auto">
      <button className="hud-mono flex min-h-[32px] items-center gap-1.5 rounded-md border border-white/10 px-2 py-1 text-[10px] uppercase text-ink2 transition hover:border-white/20" onClick={() => setOpen(!open)} disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label={`Engine: ${engine.required ? `${AI} required` : engine.ready ? AI : "Offline engine"}`}>
        {engine.ready || engine.required ? <ClaudeDot engine={engine} /> : <span className="h-1.5 w-1.5 rounded-full bg-ink3" />}
        <span className="font-semibold text-ink">{engine.required || engine.ready ? AI : "Offline engine"}</span>
        <ChevronDown size={11} className={clsx("text-ink3 transition-transform duration-300", open && "rotate-180")} />
      </button>
      {open && (
        <div role="dialog" aria-label="Engine" className="menu-up absolute bottom-full right-0 mb-2 w-[min(300px,calc(100vw-32px))] overflow-hidden rounded-xl border border-white/10 bg-surface/95 p-3.5 shadow-2xl backdrop-blur-xl">
          <AIPicker className="mb-3.5" />
          <div className="flex items-start justify-between gap-3">
            <label htmlFor="require-claude" className="min-w-0 flex-1 cursor-pointer">
              <span className="block text-[14px] font-semibold">Require {AI}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-ink3">Every proposal and revision is written by {AI}. If {AI} can’t answer, your request is kept and nothing is written in its place.</span>
            </label>
            <button id="require-claude" type="button" role="switch" aria-checked={engine.required} onClick={() => set(!engine.required)} className={clsx("relative mt-0.5 h-[30px] w-[50px] shrink-0 rounded-full transition", engine.required ? "bg-red" : "bg-surface3")}>
              <span className={clsx("absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all", engine.required ? "left-[23px]" : "left-[3px]")} />
            </button>
          </div>
          <dl className="mt-3 space-y-1.5 border-t hairline pt-3 text-[12px] leading-snug">
            <div className="flex justify-between gap-3">
              <dt className="text-ink3">Now</dt>
              <dd className={clsx("text-right", claudeUp(engine) ? "text-ok" : "text-warn")}>{claudeWord(engine)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink3">Last answer</dt>
              <dd className="text-right text-ink2">{last?.ok ? `${relTime(last.ok.at)} · ${last.ok.model}` : "None yet"}</dd>
            </div>
            {failed && (
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-ink3">Last problem</dt>
                <dd className="text-right text-warn">
                  {failed.message} <span className="text-ink3">{relTime(failed.at)}</span>
                </dd>
              </div>
            )}
          </dl>
          <Link href="/settings#ai" className="mt-3 block text-[12.5px] font-medium text-red">
            Connection settings
          </Link>
        </div>
      )}
    </div>
  );
}
