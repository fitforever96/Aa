"use client";

import { useState } from "react";
import { Activity } from "lucide-react";
import { Callout, Spinner } from "@/components/ui";
import { aiCall, useSettings } from "@/lib/client";
import { providerLabel } from "@/lib/ai/meta";
import { BUILD_ID } from "@/lib/build";
import type { FactsT } from "@/lib/ai/tasks/compose";

/** One tap: send a small real request through the proposal engine and show exactly what happened. */
export function EngineTest() {
  const settings = useSettings();
  const [state, setState] = useState<{ busy?: boolean; ok?: string; err?: string }>({});
  const run = async () => {
    setState({ busy: true });
    const t0 = Date.now();
    const secs = () => Math.round((Date.now() - t0) / 1000);
    try {
      const { data, meta } = await aiCall<FactsT>("/api/ai/compose", { request: "Engine test: one-page general pest proposal for a small office in Lansing, MI. $95 a month.", transcript: [], current: null, accepted: [], lookupNotes: null, attachments: [], defaultLength: "one_page" }, settings);
      if (!data.prices.some((p) => p.amount === 95)) throw new Error("Claude answered, but the price in the sample request was not in the answer.");
      setState({ ok: `The proposal engine works. ${providerLabel(meta)} answered in ${secs()} s with the right price.` });
    } catch (e) {
      setState({ err: `${e instanceof Error ? e.message : "The test failed."} (after ${secs()} s)` });
    }
  };
  return (
    <div className="rounded-xl border hairline p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[14px] font-medium">Test the proposal engine</div>
          <div className="hud-mono mt-0.5 text-[10px] uppercase text-ink3">Build {BUILD_ID}</div>
        </div>
        <button className="btn-secondary btn-sm shrink-0" onClick={run} disabled={state.busy}>
          {state.busy ? <Spinner size={14} /> : <Activity size={15} />} {state.busy ? "Testing…" : "Run test"}
        </button>
      </div>
      {state.busy && <p className="mt-2 text-[12.5px] text-ink3">Sends a small sample request to Claude (no customer data). Keep this screen open.</p>}
      {state.ok && <Callout tone="ok" className="mt-2">{state.ok}</Callout>}
      {state.err && (
        <Callout tone="red" className="mt-2">
          <span className="whitespace-pre-wrap break-words">{state.err}</span>
        </Callout>
      )}
    </div>
  );
}
