/* Reads a very large CSV file row by row. Only one row is in memory at a time. */
export class CsvReader {
  constructor(onRow) {
    this.onRow = onRow;
    this.field = '';
    this.row = [];
    this.quoted = false;
    this.closing = false; // the last character was a quote inside a quoted field: the end of it, or half of an escaped one
  }
  push(text) {
    let i = 0;
    while (i < text.length) {
      if (this.quoted) {
        if (this.closing) {
          this.closing = false;
          if (text[i] === '"') { this.field += '"'; i++; continue; }
          this.quoted = false;
          continue;
        }
        const end = text.indexOf('"', i);
        if (end < 0) { this.field += text.slice(i); return; }
        this.field += text.slice(i, end);
        this.closing = true;
        i = end + 1;
        continue;
      }
      const c = text[i];
      if (c === '"' && !this.field) { this.quoted = true; i++; continue; }
      if (c === ',') { this.row.push(this.field); this.field = ''; i++; continue; }
      if (c === '\n') { this.line(); i++; continue; }
      if (c !== '\r') this.field += c;
      i++;
    }
  }
  line() {
    if (!this.row.length && !this.field) return;
    this.row.push(this.field);
    this.field = '';
    const row = this.row;
    this.row = [];
    this.onRow(row);
  }
  end() {
    this.quoted = this.closing = false;
    this.line();
  }
}

/** Streams a CSV answer and hands over every row as an object. Resolves with the number of rows and bytes. */
export async function readCsv(response, onRow, { encoding = 'utf-8', columns = [], maxBytes = 600e6 } = {}) {
  const decoder = new TextDecoder(encoding);
  let head, rows = 0, bytes = 0;
  const reader = new CsvReader((cells) => {
    if (!head) {
      head = cells.map((c) => c.replace(/^\uFEFF/, '').trim());
      const missing = columns.filter((c) => !head.includes(c));
      if (missing.length) throw new Error('The file no longer has the columns ' + missing.join(', '));
      return;
    }
    rows++;
    onRow(Object.fromEntries(head.map((name, i) => [name, cells[i] ?? ''])));
  });
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new Error('The file is larger than expected');
    reader.push(decoder.decode(chunk, { stream: true }));
  }
  reader.push(decoder.decode());
  reader.end();
  const said = Number(response.headers.get('content-length'));
  if (said && !response.headers.get('content-encoding') && bytes !== said) throw new Error('The file broke off after ' + bytes + ' of ' + said + ' bytes');
  return { rows, bytes };
}
