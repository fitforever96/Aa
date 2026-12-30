import type { Proposal, ServiceProgram } from "@/lib/types";
import type { ProgramPricingResult } from "@/lib/engine/pricing";
import type { Start } from "@/components/negotiation/useNegotiation";
import type { CustomerPdf } from "@/lib/useCustomerPdf";

export type Commit = (run: () => Promise<Proposal>) => Promise<Proposal>;

export interface StepProps {
  proposal: Proposal;
  update: (fn: (d: Proposal) => void | Proposal) => void;
  replace: (p: Proposal) => void;
  pricing: ProgramPricingResult[];
  programIdx: number;
  setProgramIdx: (i: number) => void;
  goStep: (n: number) => void;
  /** Saves what is on screen, runs a change that stores the proposal itself, and shows the result. */
  commit: Commit;
  /** Opens the Negotiation Assistant over the current step. */
  negotiate: (start?: Start) => void;
  /** The operations handoff, over or instead of the review. */
  handoff: "sheet" | "sale" | null;
  setHandoff: (v: "sheet" | "sale" | null) => void;
  /** The desktop look, and the PDF its screens share so that it is made once. */
  desk?: CustomerPdf | null;
}

export function prog(p: Proposal, i: number): ServiceProgram {
  return p.programs[Math.min(i, p.programs.length - 1)];
}

/** The step screens, by index. They are shown in a different order: Profitability comes right after Pricing. */
export const STEPS = ["Customer", "Services", "Conditions", "Equipment", "Labor", "Pricing", "Document", "Review", "Profitability"];
