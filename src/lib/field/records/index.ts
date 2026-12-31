import { FieldProblem } from "../host";
import type { FieldCopies, FieldSearch, SearchResult } from "../types";

/** Stand-in until the readers of the agency records arrive. The names and the results are those of the contract. */
export interface ReadOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  now?: Date;
}
type Of<A extends FieldSearch["action"]> = Extract<FieldSearch, { action: A }>["input"];
const later = async (): Promise<never> => {
  throw new FieldProblem("This search isn’t connected yet.");
};

export const food = (_: Of<"food">, _o: ReadOptions = {}): Promise<SearchResult> => later();
export const health = (_: Of<"health">, _o: ReadOptions = {}): Promise<SearchResult> => later();
export const bids = (_: Of<"bids">, _o: ReadOptions = {}): Promise<SearchResult> => later();
export const renewals = (_: Of<"renewals">, _o: ReadOptions = {}): Promise<SearchResult> => later();
export const national = (_: { address: string }, _o: ReadOptions = {}): Promise<{ site: unknown; warnings: string[] }> => later();
export const copies = async (): Promise<FieldCopies> => ({});
