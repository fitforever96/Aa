"use client";

import { AlertTriangle } from "lucide-react";

/** The answer would cover less than the quote. It is said in numbers, and the rep confirms it before the words can go to the customer. */
export function LostCoverage({ text, known, onKnown }: { text: string; known: boolean; /** Absent where it is only repeated. */ onKnown?: (on: boolean) => void }) {
  const [head, ...rest] = text.split(". ");
  return (
    <section role="alert" aria-label="Less coverage" className="rounded-[13px] border border-warn/45 bg-warn/[0.07] p-4">
      <p className="flex items-center gap-2 text-[15px] font-bold text-warn">
        <AlertTriangle size={17} className="shrink-0" aria-hidden /> {head}.
      </p>
      <p className="mt-1.5 text-[13.5px] leading-relaxed">{rest.join(". ")}</p>
      {onKnown && (
        <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[13.5px] font-medium leading-snug">
          <input type="checkbox" className="mt-0.5 h-[17px] w-[17px] shrink-0 accent-[#e4072c]" checked={known} onChange={(e) => onKnown(e.target.checked)} />I want to offer this coverage, and the customer has to agree to it.
        </label>
      )}
    </section>
  );
}
