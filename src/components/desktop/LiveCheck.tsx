"use client";

import { useEffect } from "react";
import { Activity, Check, CircleDashed, Copy, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { AIS } from "@/lib/ai/who";
import { useSettings } from "@/lib/client";
import { TRIAL_LABEL, type TrialStep } from "@/lib/composer/trial";
import { bindingKey, bindingOf, clearOldChecks, settleChecks, startCheck, stopCheck, useCheck, type CheckRun } from "@/lib/desktop/check";

const STEPS = Object.keys(TRIAL_LABEL) as TrialStep[];
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
/** What the result belongs to, in one line. The connection is a number that goes up when the key or the permission changes. */
const about = (r: CheckRun) => [AIS[r.binding.ai].name, r.report?.model ?? r.binding.model, `build ${r.binding.build}`, when(r.startedAt), `connection ${r.binding.connection}`].join(" · ");
/** Everything the result says, without a word about a customer and without the key. */
const asText = (r: CheckRun) => [`Proposal Studio live check`, about(r), r.report?.memory === "master" ? "Written with your master memory" : "Written by the standard rules", ...r.lines.map((l) => `${l.ok ? "Passed" : "Failed"}: ${TRIAL_LABEL[l.step]} (${l.secs} s). ${l.detail}`)].join("\n");

/** One tap: a made-up job goes through the picked AI, the PDF and the Negotiation Assistant. It never touches the real proposals. */
export function LiveCheck() {
  const settings = useSettings();
  const toast = useToast();
  const binding = bindingOf(settings);
  const ai = AIS[binding.ai];
  const r = useCheck(binding);
  const key = bindingKey(binding);
  useEffect(() => {
    if (settings) settleChecks(bindingOf(settings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !settings]);
  useEffect(() => {
    void clearOldChecks();
    // Leaving the page ends a check that is under way.
    return () => stopCheck();
  }, []);
  const run = () => void startCheck(binding).catch((e) => toast(e instanceof Error ? e.message : "The check stopped. Try again.", "error"));
  const all = !!r?.report && r.report.lines.length === STEPS.length && r.report.lines.every((l) => l.ok);
  return (
    <div className="space-y-3">
      <p className="text-[13.5px] leading-snug text-ink2">
        A made-up customer goes through the whole app with real {ai.name}. It is kept apart from your proposals and deleted afterwards. It takes about a minute. Keep this screen open.
      </p>
      {r && (
        <>
          <p className="text-[12.5px] leading-snug text-ink3" data-testid="check-about">
            {about(r)}
          </p>
          <ul className="space-y-2.5" aria-live="polite" data-testid="check-lines">
            {STEPS.map((s) => {
              const l = r.lines.find((x) => x.step === s);
              return (
                <li key={s} className="flex gap-2.5 text-[13.5px] leading-snug">
                  {l ? l.ok ? <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-label="Passed" /> : <X size={15} className="mt-0.5 shrink-0 text-red" aria-label="Failed" /> : r.step === s ? <Spinner size={14} /> : <CircleDashed size={15} className="mt-0.5 shrink-0 text-ink3" aria-label="Not done" />}
                  <span className="min-w-0">
                    <span className={l || r.step === s ? "text-ink" : "text-ink3"}>{TRIAL_LABEL[s]}</span>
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
        </>
      )}
      {r?.report && (
        <p role="status" className={all ? "text-[14px] font-semibold text-ok" : "text-[14px] font-semibold text-warn"}>
          {all ? `Everything works with ${ai.name}. Every answer came from ${r.report.model}.` : "Something needs a look. The line above says what."}
        </p>
      )}
      {r?.stopped && (
        <p role="status" className="text-[14px] font-semibold text-ink2">
          Stopped before it was finished. The made-up customer is deleted.
        </p>
      )}
      {!r && <p className="text-[13px] text-ink3">{ai.name} hasn’t been checked with this key and this version yet.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {r?.step ? (
          <button className="btn-secondary" onClick={stopCheck}>
            Stop
          </button>
        ) : (
          <button className="btn-secondary" onClick={run}>
            <Activity size={16} /> {r ? "Check again" : "Run the check"}
          </button>
        )}
        {r?.report && (
          <button
            className="btn-ghost"
            onClick={() =>
              void navigator.clipboard?.writeText(asText(r)).then(
                () => toast("Copied. There is no customer in it and no key.", "ok"),
                () => toast("Couldn’t copy. Take a screenshot instead.", "warn"),
              )
            }
          >
            <Copy size={15} /> Copy the result
          </button>
        )}
      </div>
    </div>
  );
}
