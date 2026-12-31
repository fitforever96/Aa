type Row = Record<string, string>;
export interface CopiedNotice {
  noticeId: string;
  title: string;
  match: "code" | "title" | "text";
  placeFrom?: "earlier" | "zip" | "text";
  placeOfPerformance: { state: { code: string }; city: { name: string } } | null;
  actions: number;
  versions: { posted: string; type: string; deadline: string }[];
  [key: string]: unknown;
}
export const COLUMNS: string[];
export function namesService(text: string): boolean;
export function stateOfZip(zip: string): string;
export function agencyName(text: string): string;
export function scopeText(text: string, max?: number): string;
export function factsOf(text: string): { kind: string; text: string }[];
export function winner(text: string): string;
export function collector(options?: { now?: number; keepDays?: number; closedDays?: number }): { row(r: Row): void; result(): { rows: number; newest: string; notices: CopiedNotice[] } };
