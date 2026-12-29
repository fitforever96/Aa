"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, GitCompareArrows, RotateCcw, Scale, ShieldCheck, Square } from "lucide-react";
import { Card } from "@/components/ui";
import { providerLabel } from "@/lib/ai/meta";
import { madeBy } from "@/lib/ai/who";
import type { ComposeStep, PreparedAttachment } from "@/lib/composer/run";
import type { ChatTurn } from "@/lib/types";

/** One reply and one progress card. The chat and "Ask …" in the step screens show the same ones. */

const stepLabel = (ai: string): Record<ComposeStep, string> => ({
  read: "Reading your request",
  lookup: "Researching the site and pest",
  compose: `${ai} is reading the deal terms`,
  apply: "Checking every number against your words",
  write: `${ai} is writing the proposal`,
  design: `${ai} is designing the pages`,
  check: "Checking core information",
});

export interface Working {
  request: string;
  attachments: PreparedAttachment[];
  steps: { key: ComposeStep; label: string }[];
  step: ComposeStep | null;
  first: boolean;
  startedAt: number;
  resolved?: boolean;
}

/** What happens to a request. `ai` is the name of the one that answers, or null when it stays on this device. */
export function stepsFor(ai: string | null, first: boolean, lookup: boolean): Working["steps"] {
  const label = stepLabel(ai ?? "");
  if (!ai) return [
    { key: "read", label: label.read },
    { key: "compose", label: first ? "Building with the offline engine" : "Applying your change" },
    { key: "check", label: label.check },
  ];
  return (["read", ...(lookup ? ["lookup"] : []), "compose", "apply", "write", "design", "check"] as ComposeStep[]).map((k) => ({ key: k, label: k === "write" && !first ? `${ai} is revising the wording` : label[k] }));
}

/** What happens when a negotiated change was applied. */
export const refreshSteps = (ai: string): Working["steps"] => [
  { key: "write", label: `${ai} is updating the wording to match` },
  { key: "design", label: stepLabel(ai).design },
  { key: "check", label: stepLabel(ai).check },
];

export function AssistantShell({ label, children, tone, time }: { label: string; children: React.ReactNode; tone?: "red"; time?: string }) {
  return (
    <Card hud className={clsx("msg-in", tone === "red" && "border-red/40")}>
      <div className="hud-eyebrow mb-2 flex items-center gap-2">
        <span className={clsx("h-1.5 w-1.5 rounded-full", tone === "red" ? "bg-red" : "bg-ok")} />
        {label}
        {time && <span className="ml-auto">{time}</span>}
      </div>
      {children}
    </Card>
  );
}

export function AssistantCard({ t, fresh, hold, latest, onAsk, onUndo, onCompare, onNegotiate }: { t: ChatTurn; fresh: boolean; hold: boolean; latest: boolean; onAsk: (q: string) => void; onUndo: () => void; onCompare: () => void; onNegotiate: (words: string) => void }) {
  const [text, revealed] = useReveal(t.text, fresh, hold);
  const time = new Date(t.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <AssistantShell label={t.mode === "manual" ? "YOUR EDIT" : t.mode === "offline" ? "OFFLINE ENGINE" : madeBy(t.source?.model).name.toUpperCase()} time={time}>
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
        {text}
        {!revealed && <span className="hud-blink ml-0.5 text-red">▌</span>}
      </p>
      {revealed && (
        <div className={clsx(fresh && "stagger")}>
          {!!t.changes?.length && (
            <div className="mt-3">
              <div className="hud-mono mb-1.5 text-[10px] uppercase text-ink3">Changes</div>
              <ul className="space-y-1">
                {t.changes.map((c) => (
                  <li key={c} className="flex gap-2 text-[13.5px] leading-snug text-ink2">
                    <span className="hud-mono shrink-0 text-red">Δ</span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!t.assumptions?.length && (
            <div className="mt-3">
              <div className="hud-mono mb-1.5 text-[10px] uppercase text-ink3">Assumed · verify before sending</div>
              <ul className="space-y-1">
                {t.assumptions.map((c) => (
                  <li key={c} className="flex gap-2 text-[13.5px] leading-snug text-ink2">
                    <span className="hud-mono mt-[3px] shrink-0 self-start rounded border border-warn/40 px-1 text-[9px] uppercase leading-[14px] text-warn">Est</span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!t.guards?.length && (
            <div className="mt-3">
              <div className="hud-mono mb-1.5 text-[10px] uppercase text-ink3">Left out or corrected</div>
              <ul className="space-y-1">
                {t.guards.map((c) => (
                  <li key={c} className="flex gap-2 text-[13.5px] leading-snug text-ink2">
                    <ShieldCheck size={14} className="mt-[3px] shrink-0 text-info" aria-hidden />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!t.questions?.length && (
            <div className="mt-3">
              <div className="hud-mono mb-1.5 text-[10px] uppercase text-ink3">Need from you</div>
              <div className="flex flex-col gap-1.5">
                {t.questions.map((q) => (
                  <button key={q} onClick={() => onAsk(q)} className="rounded-xl border border-white/10 bg-surface2/70 px-3 py-2 text-left text-[13.5px] leading-snug transition hover:border-red/40">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!!t.core?.length && <CoreStrip core={t.core} />}
          {t.ask && latest && (
            <div className="mt-3 rounded-xl border border-white/10 bg-surface2/70 p-3">
              <p className="text-[13.5px] leading-snug text-ink2">This would change the deal, so it wasn’t applied. See what each answer costs first.</p>
              <button className="btn-secondary mt-2.5 !py-2.5 text-[13.5px]" onClick={() => onNegotiate(t.ask!)}>
                <Scale size={15} /> Compare the options
              </button>
            </div>
          )}
          {t.beforeVersionId && !!t.changes?.length && (
            <div className="-mb-1 mt-2 flex flex-wrap gap-x-4">
              <button className="hud-mono flex min-h-[40px] items-center gap-1.5 text-[11px] uppercase text-ink3 hover:text-ink" onClick={onCompare}>
                <GitCompareArrows size={13} /> Compare changes
              </button>
              {latest && (
                <button className="hud-mono flex min-h-[40px] items-center gap-1.5 text-[11px] uppercase text-ink3 hover:text-ink" onClick={onUndo}>
                  <RotateCcw size={12} /> Undo this change
                </button>
              )}
            </div>
          )}
          {t.mode !== "manual" && (t.source || t.mode === "offline") && (
            <p className="hud-mono mt-2 text-[10px] uppercase text-ink3" data-testid="provider">
              Written by {providerLabel(t.source ?? { provider: "local" })}
            </p>
          )}
        </div>
      )}
    </AssistantShell>
  );
}

/** Reveals a new reply word by word (about a second and a half). `hold` waits, e.g. behind the build screen. */
export function useReveal(text: string, active: boolean, hold: boolean): [string, boolean] {
  const parts = useMemo(() => text.split(/(\s+)/), [text]);
  const [n, setN] = useState(active ? 0 : parts.length);
  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(parts.length);
    setN(0);
    if (hold) return;
    const per = Math.max(10, Math.min(36, 1500 / parts.length));
    let i = 0;
    const t = setInterval(() => {
      i += 2;
      setN(i);
      if (i >= parts.length) clearInterval(t);
    }, per * 2);
    return () => clearInterval(t);
  }, [active, hold, parts]);
  return [parts.slice(0, n).join(""), n >= parts.length];
}

/** What every proposal should say, and what is still missing in this one. */
function CoreStrip({ core }: { core: NonNullable<ChatTurn["core"]> }) {
  const [open, setOpen] = useState(false);
  const ok = core.filter((c) => c.ok).length;
  const all = ok === core.length;
  return (
    <div className="mt-3 border-t hairline pt-2.5">
      <button className="flex w-full items-center gap-2.5" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="hud-mono text-[10px] font-semibold uppercase text-ink3">Checklist</span>
        <span className="flex flex-1 gap-[3px]">
          {core.map((c, i) => (
            <span key={c.item} className={clsx("core-seg h-[5px] flex-1 rounded-[1px]", c.ok ? "bg-ok/80" : "bg-warn")} style={{ animationDelay: `${i * 40}ms` }} />
          ))}
        </span>
        <span className={clsx("num hud-mono text-[11px] font-semibold", all ? "text-ok" : "text-warn")}>
          {ok} of {core.length}
        </span>
        <ChevronDown size={14} className={clsx("text-ink3 transition-transform duration-300", open && "rotate-180")} />
      </button>
      <div className={clsx("collapse-grid", open && "collapse-open")}>
        <div className="overflow-hidden">
          <ul className="grid gap-1 pt-2.5 sm:grid-cols-2">
            {core.map((c) => (
              <li key={c.item} className="flex gap-2 text-[12.5px] leading-snug">
                {c.ok ? <Check size={14} className="mt-px shrink-0 text-ok" /> : <AlertTriangle size={14} className="mt-px shrink-0 text-warn" />}
                <span>
                  <span className={c.ok ? "text-ink2" : "text-ink"}>{c.item}</span>
                  {c.note && <span className="block text-ink3">{c.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function WorkingCard({ working, onStop }: { working: Pick<Working, "steps" | "step" | "startedAt">; onStop: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - working.startedAt) / 1000));
  const idx = Math.max(0, working.steps.findIndex((x) => x.key === working.step));
  const label = working.steps[idx]?.label ?? "Working";
  return (
    <Card hud className="msg-in overflow-hidden">
      <div className="hud-eyebrow flex items-center gap-2">
        <span className="build-ping-dot h-1.5 w-1.5 rounded-full bg-red" />
        Engine · working
        <span className="num ml-auto">T+{String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}</span>
      </div>
      <div key={label} className="hud-swap mt-2 text-[15px] font-semibold" aria-live="polite">
        {label}
      </div>
      <div className="mt-3 h-[2px] overflow-hidden rounded-full bg-white/10">
        <div className="work-bar h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-red to-transparent" />
      </div>
      <ol className="mt-3 flex gap-1">
        {working.steps.map((x, i) => (
          <li key={x.key} className="flex-1">
            <div className={clsx("h-[3px] rounded-full transition-colors duration-500", i < idx ? "bg-ok/80" : i === idx ? "bg-red" : "bg-white/10")} />
          </li>
        ))}
      </ol>
      <button className="hud-mono -mb-2 mt-1 flex min-h-[40px] items-center gap-1.5 text-[11px] uppercase text-ink3 hover:text-ink" onClick={onStop}>
        <Square size={10} fill="currentColor" /> Stop
      </button>
    </Card>
  );
}
