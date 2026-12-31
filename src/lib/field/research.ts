import type { Settings } from "../types";
import { FieldProblem, type ScanAsk, type SiteAsk } from "./host";
import type { FieldSearch } from "./types";

/** Stand-in until the research with the rep's own AI arrives. The names and the results are those of the contract. */
export interface ResearchContext {
  settings: Settings | undefined;
  signal: AbortSignal;
  onStep?: (text: string) => void;
}
const later = async (): Promise<never> => {
  throw new FieldProblem("Research isn’t connected yet.");
};

export const radarScan = (_: ScanAsk, _c: ResearchContext): Promise<{ opportunities: unknown[]; warnings: string[] }> => later();
export const siteBrief = (_: SiteAsk, _c: ResearchContext): Promise<{ site: unknown; warnings: string[] }> => later();
export const findDocuments = (_: Extract<FieldSearch, { action: "discover" }>["input"], _c: ResearchContext): Promise<{ documents: unknown[]; warnings: string[] }> => later();
