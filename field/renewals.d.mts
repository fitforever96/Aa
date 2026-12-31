import type { Contract, ContractsCopy, ReadOptions } from "../src/lib/field/records/types";
export const WITHIN: number[];
export function cityKey(city: string): string;
export function renewals(input: unknown, options?: ReadOptions & { state?: ContractsCopy }): Promise<{ contracts: Contract[]; ended: Contract[]; warnings: string[]; checkedAt: string; partial: boolean }>;
