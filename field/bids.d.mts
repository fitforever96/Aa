import type { BidsAnswer, Notice, NoticesCopy, ReadOptions } from "../src/lib/field/records/types";
export function bids(input: unknown, options?: ReadOptions & { samKey?: string }): Promise<{ notices: Notice[]; warnings: string[]; checkedAt: string; partial: boolean }>;
export function fromCopy(input: unknown, copy: NoticesCopy, options?: { now?: number }): BidsAnswer;
