"use client";

import clsx from "clsx";
import type { DocLength, ProposalDocument } from "@/lib/types";
import { LENGTH_OPTIONS, lengthName } from "@/lib/pdf/condense";

/** Set a length on a proposal. A page count from the chat gives way to the length that was picked. */
export function pickLength(o: ProposalDocument["options"], v: DocLength) {
  o.length = v;
  delete o.pages;
}

/** Proposal length: what was sold is in at every length, and Auto takes the pages the job needs. */
export function LengthPicker({ value, onChange, className }: { value: Pick<ProposalDocument["options"], "length" | "pages">; onChange: (v: DocLength) => void; className?: string }) {
  const at = value.pages ? -1 : LENGTH_OPTIONS.findIndex((o) => o.value === (value.length ?? "full"));
  return (
    <div className={className}>
      <div className="relative grid grid-cols-5 gap-1.5 rounded-2xl bg-surface2 p-1" role="radiogroup" aria-label="Proposal length">
        {/* The red highlight slides to the chosen length. */}
        {at >= 0 && <span aria-hidden className="seg-thumb absolute bottom-1 left-1 top-1 rounded-xl bg-red shadow-md shadow-red/25" style={{ width: "calc((100% - 8px - 24px) / 5)", transform: `translateX(calc(${at} * (100% + 6px)))` }} />}
        {LENGTH_OPTIONS.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={i === at}
            onClick={() => onChange(o.value)}
            className={clsx("relative whitespace-nowrap rounded-xl py-2.5 text-[12.5px] font-semibold transition-colors duration-300 min-[380px]:text-[13.5px]", i === at ? "text-white" : "text-ink2")}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-ink3">{at < 0 ? `Up to ${lengthName(value)}, as you asked. Pick a length to change it.` : `${LENGTH_OPTIONS[at].hint}. What you sold, the prices and the terms are in at every length.`}</p>
    </div>
  );
}
