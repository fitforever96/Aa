"use client";

import clsx from "clsx";
import { RotateCcw } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui";
import { relTime, useEngine, useAI } from "@/lib/client";
import { AskClaude } from "./AskClaude";
import type { StepProps } from "./types";

const LAYOUTS = [
  { value: "designed", label: "Designed for this job", desc: "The pages are arranged for this customer. Recommended." },
  { value: "story", label: "Portrait proposal", desc: "Dense portrait pages in one fixed style." },
  { value: "classic", label: "Classic landscape", desc: "Designed cover and one section per block." },
] as const;

/** Layout choice, and one box to say what should read or look different. */
export function LayoutCard({ proposal: p, update, commit, pricing, negotiate }: Pick<StepProps, "proposal" | "update" | "commit" | "pricing" | "negotiate">) {
  const AI = useAI().name;
  const engine = useEngine();
  const layout = p.document.options.layout ?? "story";
  const written = p.story?.source === "ai";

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
            {written ? <>Written for this customer {relTime(p.story!.updatedAt)}. Prices and terms always come from your quote.</> : <>This is standard text from the proposal’s details. {AI} hasn’t written it for this customer yet.</>}
            {layout === "designed" && p.design?.source === "ai" && p.design.reason && <span className="mt-1 block text-ink3">The pages: {p.design.reason}</span>}
          </div>
          {(engine.ready || engine.required) && (
            <AskClaude
              proposal={p}
              pricing={pricing}
              commit={commit}
              negotiate={negotiate}
              chips={false}
              placeholder="What should read or look different? For example: stress the dock doors, white background, larger headlines, no photos."
              empty={{ label: `${written ? "Rewrite" : "Write"} with ${AI}`, say: "Rewrite the text of the proposal for this customer. Keep the deal as it is." }}
            />
          )}
          {p.story && (
            <button className="btn-ghost btn-sm -ml-3" onClick={() => update((d) => void (d.story = null))}>
              <RotateCcw size={14} /> Use standard text instead
            </button>
          )}
        </Card>
      )}
    </div>
  );
}
