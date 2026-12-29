import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

/** How much of each page is white paper, measured on a small picture of it. */
function whiteness(file) {
  try {
    const raw = execFileSync("pdftoppm", ["-r", "20", "-gray", file], { maxBuffer: 64e6 }), out = [];
    for (let at = 0; at < raw.length; ) {
      const head = /^P5\s+(\d+)\s+(\d+)\s+\d+\s/.exec(raw.subarray(at, at + 40).toString("latin1"));
      if (!head) break;
      const size = head[1] * head[2], from = at + head[0].length;
      out.push(raw.subarray(from, from + size).reduce((n, v) => n + (v > 235 ? 1 : 0), 0) / size);
      at = from + size;
    }
    return out;
  } catch {
    return [];
  }
}

/** Reads a finished PDF: its text, plus how full each page is and whether anything is cut off. */
export async function readPdf(file) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
  const pages = [], white = whiteness(file);
  let text = "";
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const [x0, y0, x1, y1] = page.view;
    const items = (await page.getTextContent()).items.filter((i) => "str" in i && i.str.trim());
    const line = [];
    let last = null;
    for (const i of items) {
      if (last && Math.abs(i.transform[5] - last.transform[5]) > 2) line.push("\n");
      line.push(i.str, i.hasEOL ? "\n" : " ");
      last = i;
    }
    const body = line.join("");
    text += body + "\n";
    // The footer sits at the bottom of every page, so it does not count toward how full the page is.
    const main = items.filter((i) => i.transform[5] > y0 + 54);
    const ops = await page.getOperatorList();
    const low = Math.min(...main.map((i) => i.transform[5]), y1);
    pages.push({
      text: body,
      size: [Math.round(x1 - x0), Math.round(y1 - y0)],
      white: white[n - 1] ?? 0,
      words: body.split(/\s+/).filter(Boolean).length,
      fill: (y1 - low) / (y1 - y0),
      // The size of every picture in the file, to tell which one it is.
      pictures: ops.fnArray.flatMap((f, i) => (f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintInlineImageXObject ? [f === pdfjs.OPS.paintImageXObject ? { w: ops.argsArray[i][1], h: ops.argsArray[i][2] } : { w: ops.argsArray[i][0].width, h: ops.argsArray[i][0].height }] : [])),
      clipped: items.filter((i) => i.transform[4] < x0 - 1 || i.transform[4] + i.width > x1 + 1 || i.transform[5] < y0 || i.transform[5] > y1).length,
    });
  }
  const meta = await doc.getMetadata().catch(() => null);
  return { text, pages, meta: meta?.info ?? {} };
}
