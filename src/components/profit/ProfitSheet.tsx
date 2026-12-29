"use client";

import { Badge, Sheet } from "@/components/ui";
import type { Proposal } from "@/lib/types";
import { Worksheet } from "./Worksheet";

/** The worksheet over the screen the rep is on. Closing it goes back to exactly where they were. */
export function ProfitSheet({ proposal, onClose, onNegotiate, onQuote, onUse }: { proposal: Proposal; onClose: () => void; onNegotiate?: () => void; onQuote?: () => void; onUse?: () => void }) {
  return (
    <Sheet
      open
      side
      wide
      tall
      onClose={onClose}
      title={
        <span className="flex items-center gap-2.5">
          Price &amp; Profit <Badge>Internal</Badge>
        </span>
      }
    >
      <Worksheet proposal={proposal} onNegotiate={onNegotiate} onQuote={onQuote} onUse={onUse} />
    </Sheet>
  );
}
