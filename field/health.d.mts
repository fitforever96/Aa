import type { AgencyRecord, Facility, ReadOptions } from "../src/lib/field/records/types";
export function health(input: unknown, options?: ReadOptions): Promise<{ facilities: Facility[]; records: AgencyRecord[]; warnings: string[] }>;
