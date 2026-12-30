"use client";

import { ArrowRight, Check, X } from "lucide-react";
import { Card } from "@/components/ui";
import { caseSteps } from "@/lib/residential/checks";
import type { Target } from "./Dock";

export const EXAMPLE_TITLE = "Example: wood repairs";
export const EXAMPLE_TARGETS: Target[] = ["proposal", "proposal", "workOrder"];
const CHECK = [
  "Look for the approved $3,200 price and the concealed damage exclusion. The internal vendor reference stays private.",
  "Compare both proposals under Review changes. The door should be the only new scope line. Check the price and the exclusion again.",
  "Find the door in the crew’s tasks. Check for photos, completion verification and a final customer checkout.",
];

/** Three prompts of a made-up case, one after the other: quote the repair, add the door, brief the crew. */
export function Example({ done, onUse, onClose }: { /** Steps that were answered. */ done: number; onUse: (step: number) => void; onClose?: () => void }) {
  const next = caseSteps[done];
  return (
    <Card hud className="msg-in">
      <div className="hud-eyebrow mb-1.5 flex items-center gap-2">
        Guided example · {next ? `Step ${done + 1} of 3` : "Done"}
        {onClose && (
          <button className="-my-2 -mr-2 ml-auto flex h-9 w-9 items-center justify-center rounded-full text-ink3 hover:text-ink" onClick={onClose} aria-label="Close the example">
            <X size={15} />
          </button>
        )}
      </div>
      {done > 0 && (
        <p className="mb-3 flex gap-2 text-[13.5px] leading-snug text-ink2">
          <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-hidden />
          <span>
            <span className="text-ink3">What to check: </span>
            {CHECK[done - 1]}
          </span>
        </p>
      )}
      {next ? (
        <>
          <p className="text-[15px] font-semibold leading-snug">{next.action}</p>
          <p className="mt-0.5 text-[13.5px] leading-snug text-ink2">{next.hint} The case is made up.</p>
          <button className="btn-secondary mt-3 !py-2.5 text-[13.5px]" onClick={() => onUse(done)}>
            Put this prompt in the box <ArrowRight size={15} />
          </button>
        </>
      ) : (
        <p className="text-[13.5px] leading-snug text-ink2">That was the whole way from the quote to the crew. Start your own job with New job.</p>
      )}
    </Card>
  );
}
