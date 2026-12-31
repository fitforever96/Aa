import type { ContractsCopy } from "../../src/lib/field/records/types";
export function readTable(html: string): ContractsCopy["rows"];
export function contracts(options: { now: number }): Promise<Omit<ContractsCopy, "retrieved">>;
