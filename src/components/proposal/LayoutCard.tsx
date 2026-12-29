"use client";

import { useState } from "react";
import clsx from "clsx";
import { RotateCcw, Sparkles } from "lucide-react";
import { Callout, Card, SectionTitle, Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { ClaudeStatus } from "@/components/ClaudeStatus";
import { composeTurn, TurnError } from "@/lib/composer/run";
import { relTime, useEngine } from "@/lib/client";
import type { Proposal } from "@/lib/types";
import type { Commit } from "./types";

const LAYOUTS = [
  { value: "designed", label: "Designed for this job", desc: "Claude arranges the pages for this customer. Recommended." },
  { value: "story", label: "Portrait proposal", desc: "Dense portrait pages in one fixed style." },
  { value: "classic", label: "Classic landscape", desc: "Designed cover and one section per block." },
] as const;

/** Layout choice, and one box to tell Claude what should read or look different. */
export function LayoutCard({ p, update, commit }: { p: Proposal; update: (fn: (d: Proposal) => void) => void; commit: Commit }) {
  const engine = useEngine();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState("");
  const layout = p.document.options.layout ?? "story";
  const written = p.story?.source === "ai";

  // The same path as a message in the chat: checked against the quote, listed in the history, and undone the same way.
  const run = async () => {
    setBusy(true);
    try {
      let said = "";
      await commit(async () => {
        const r = await composeTurn({ proposalId: p.id, request: ask.trim() || "Rewrite the text of the proposal for this customer. Keep the deal as it is.", attachments: [], useAI: true, length: p.document.options.length ?? "auto" });
        said = r.turn.text;
        return r.proposal;
      });
      setAsk("");
      toast(said || "Done.", "ok");
    } catch (e) {
      toast(e instanceof TurnError ? `${e.fault.message} ${e.fault.action}` : e instanceof Error ? e.message : "Claude couldn't change the proposal", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <SectionTitle>Layout</SectionTitle>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {LAYOUTS.map((l) => (
          <button key={l.value} aria-pressed={layout === l.value} onClick={() => update((d) => void (d.document.options.layout = l.value))} className={clsx("card p-3 text-left transition", layout === l.value && "!border-red ring-2 ring-red/30")}>
            <div className="text-[14px] font-semibold">{l.label}</div>
            <div className="mt-0.5 text-[12px] leading-snug text-ink3">{l.desc}</div>
          </button>
        ))}
      </div>
      {layout !== "classic" && (
        <Card className="mt-3 space-y-2.5">
          <div className="text-[13.5px] leading-snug text-ink2">
            {written ? <>Written by Claude {relTime(p.story!.updatedAt)}. Prices and terms always come from your quote.</> : <>This is standard text from the proposal’s details. Claude hasn’t written it for this customer yet.</>}
            {layout === "designed" && p.design?.source === "ai" && p.design.reason && <span className="mt-1 block text-ink3">The pages: {p.design.reason}</span>}
          </div>
          {(engine.ready || engine.required) && (
            <>
              <label className="block">
                <span className="field-label">What should read or look different?</span>
                <textarea className="input resize-y leading-relaxed" rows={2} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Stress the dock doors. White background, larger headlines, no photos." />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-primary" disabled={busy || !engine.ready} onClick={() => void run()}>
                  {busy ? <Spinner /> : <Sparkles size={16} />} {busy ? "Claude is working" : ask.trim() ? "Ask Claude" : written ? "Rewrite with Claude" : "Write with Claude"}
                </button>
                {p.story && (
                  <button className="btn-ghost" disabled={busy} onClick={() => update((d) => void (d.story = null))}>
                    <RotateCcw size={15} /> Use standard text
                  </button>
                )}
                <ClaudeStatus engine={engine} className="text-[12.5px] text-ink3" />
              </div>
            </>
          )}
          {written && <Callout tone="info">Prices, scope lines and terms update on their own. If you change devices, frequency or scope, sentences that no longer match are listed under Matches your instructions.</Callout>}
        </Card>
      )}
    </div>
  );
}
