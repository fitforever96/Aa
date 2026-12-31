import type { HomesCopy } from "../../src/lib/field/records/types";
export const COLUMNS: string[];
export function homeRow(line: string[]): (string | number)[] | undefined;
export function homes(): Promise<Omit<HomesCopy, "retrieved">>;
