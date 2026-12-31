interface Made {
  date: string;
  [key: string]: unknown;
}
export function makeCopies(options: {
  out: string;
  force?: boolean;
  only?: string[];
  now?: number;
  log?: (line: string) => void;
  copies?: Record<string, { file: string; make: (x: { now: number }) => Promise<Made>; enough: (d: never) => boolean }>;
  keep?: (name: string) => Promise<Made>;
}): Promise<{ made: string; files: Record<string, { file: string; date: string; retrieved: string; counts: Record<string, number> }> }>;
