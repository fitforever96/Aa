import type { Facility, ReadOptions } from "../src/lib/field/records/types";
export function food(input: unknown, options?: ReadOptions): Promise<{ facilities: Facility[]; warnings: string[]; found?: number; of?: number }>;
