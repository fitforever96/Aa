"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, Check, CircleDashed, Copy, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { BUILD_ID } from "@/lib/build";
import { TRIAL_LABEL, type TrialLine, type TrialReport, type TrialStep } from "@/lib/composer/trial";
import { useAI } from "@/lib/client";
import { LiveCheck } from "@/components/desktop/LiveCheck";
import { onDesktop } from "@/lib/desktop/scope";

const STEPS = Object.keys(TRIAL_LABEL) as TrialStep[];

/** Everything the result says, without a word about a customer and without the key. */
const asText = (r: TrialReport) =>
  [`Proposal Studio check, ${new Date(r.at).toLocaleString("en-US")}`, `Build ${BUILD_ID} · ${r.model ?? "no answer"} · ${r.memory === "master" ? "your master memory" : "standard writing rules"}`, ...r.lines.map((l) => `${l.ok ? "Passed" : "Failed"}: ${TRIAL_LABEL[l.step]} (${l.secs} s). ${l.detail}`)].join("\n");

/** On a computer the check has a place of its own and every result says what it belongs to. */
export const EngineTest = () => (onDesktop() ? <LiveCheck /> : <TouchTest />);

/** One tap: a made-up job goes through real Claude, the PDF and the Negotiation Assistant, and is deleted again. */
function TouchTest() {
  const AI = useAI().name;
  const toast = useToast();
  const [at, setAt] = useState<TrialStep | null>(null);
  const [lines, setLines] = useState<TrialLine[]>([]);
  const [report, setReport] = useState<TrialReport | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    // A check that was cut off, for example by closing the app, leaves its sample behind.
    void import("@/lib/composer/trial").then((m) => (stop.current ? undefined : m.clearTrial()));
    return () => stop.current?.abort();
  }, []);

  const run = async () => {
    const control = new AbortController();
    stop.current = control;
    setLines([]);
    setReport(null);
    setAt("write");
    try {
      const { runTrial } = await import("@/lib/composer/trial");
      const r = await runTrial({ signal: control.signal, onStep: setAt, onLine: (l) => setLines((x) => [...x, l]) });
      if (!control.signal.aborted) setReport(r);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The check stopped. Try again.", "error");
    } finally {
      setAt(null);
      stop.current = null;
    }
  };
  const all = !!report && report.lines.length === STEPS.length && report.lines.every((l) => l.ok);

  return (
    <div className="space-y-3">
      <p className="text-[13.5px] leading-snug text-ink2">A made-up customer goes through the whole app with real {AI} and is deleted afterwards. It takes about a minute. Keep this screen open.</p>
      {(at || lines.length > 0) && (
        <ul className="space-y-2.5" aria-live="polite" data-testid="check-lines">
          {STEPS.map((s) => {
            const l = lines.find((x) => x.step === s);
            return (
              <li key={s} className="flex gap-2.5 text-[13.5px] leading-snug">
                {l ? l.ok ? <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-label="Passed" /> : <X size={15} className="mt-0.5 shrink-0 text-red" aria-label="Failed" /> : at === s ? <Spinner size={14} /> : <CircleDashed size={15} className="mt-0.5 shrink-0 text-ink3" />}
                <span className="min-w-0">
                  <span className={l || at === s ? "text-ink" : "text-ink3"}>{TRIAL_LABEL[s]}</span>
                  {l && (
                    <span className={l.ok ? "block text-[12.5px] text-ink3" : "block break-words text-[12.5px] text-warn"}>
                      {l.detail} ({l.secs} s)
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {report && (
        <p role="status" className={all ? "text-[14px] font-semibold text-ok" : "text-[14px] font-semibold text-warn"}>
          {all ? "Everything works." : "Something needs a look. The line above says what."}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {at ? (
          <button className="btn-secondary" onClick={() => stop.current?.abort()}>
            Stop
          </button>
        ) : (
          <button className="btn-secondary" onClick={() => void run()}>
            <Activity size={16} /> {report ? "Check again" : "Run the check"}
          </button>
        )}
        {report && (
          <button
            className="btn-ghost"
            onClick={() =>
              void navigator.clipboard?.writeText(asText(report)).then(
                () => toast("Copied. There is no customer in it and no key.", "ok"),
                () => toast("Couldn’t copy. Take a screenshot instead.", "warn"),
              )
            }
          >
            <Copy size={15} /> Copy the result
          </button>
        )}
        <span className="hud-mono ml-auto text-[10px] uppercase text-ink3">Build {BUILD_ID}</span>
      </div>
    </div>
  );
}
