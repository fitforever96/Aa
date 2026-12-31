import type { CareCopy } from "../../src/lib/field/records/types";
type Table = CareCopy["tables"][string];
export const TAGS: string[];
export const SETS: Record<"nursing" | "hospitals" | "surveys" | "penalties", { id: string; columns: string[] }>;
export function pack(rows: object[], columns: string[], homes?: Map<string, object>): Table;
export function care(options?: { state?: string }): Promise<Omit<CareCopy, "retrieved">>;
