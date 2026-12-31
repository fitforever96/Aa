import type { AgencyRecord, Facility, HomesCopy } from "../src/lib/field/records/types";
export function homes(input: unknown, copy: HomesCopy): { facilities: Facility[]; records: AgencyRecord[]; warnings: string[]; found: number };
