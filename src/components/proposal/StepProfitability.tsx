"use client";

import { Worksheet } from "@/components/profit/Worksheet";
import { openQuestion } from "@/lib/quote/understood";
import type { StepProps } from "./types";

export function StepProfitability({ proposal, goStep, negotiate, desk }: StepProps) {
  return <Worksheet key={proposal.id} desk={desk ? { onReview: () => goStep(7) } : undefined} proposal={proposal} onQuote={() => goStep(5)} onNegotiate={openQuestion(proposal)?.blocking ? undefined : () => negotiate()} />;
}
