"use client";

import { Worksheet } from "@/components/profit/Worksheet";
import { openQuestion } from "@/lib/quote/understood";
import type { StepProps } from "./types";

export function StepProfitability({ proposal, goStep, negotiate }: StepProps) {
  return <Worksheet key={proposal.id} proposal={proposal} onQuote={() => goStep(5)} onNegotiate={openQuestion(proposal)?.blocking ? undefined : () => negotiate()} />;
}
