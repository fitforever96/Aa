type Row = Record<string, string>;
export class CsvReader {
  constructor(onRow: (cells: string[]) => void);
  push(text: string): void;
  end(): void;
}
export function readCsv(response: Response, onRow: (row: Row) => void, options?: { encoding?: string; columns?: string[]; maxBytes?: number }): Promise<{ rows: number; bytes: number }>;
