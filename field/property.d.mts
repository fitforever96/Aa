import type { Facility, ReadOptions } from "../src/lib/field/records/types";
export function property(input: unknown, options?: ReadOptions): Promise<{ facilities: Facility[]; found: number; warnings: string[]; checkedAt: string }>;
