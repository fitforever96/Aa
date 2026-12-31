// The finished PDFs: downloaded like a rep does, then read page by page as text, as a picture and as raw bytes.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { readPdf } from "../live/pdf.mjs";
import { flat, OUT, sleep } from "./stage.mjs";

/** Waits until the button can be used, presses it and keeps the file. */
export async function download(page, name, { button = "Download PDF", ms = 60_000 } = {}) {
  const b = page.getByRole("button", { name: button }).first();
  await b.waitFor({ timeout: 20_000 });
  // While the file is still being made the page may be too busy to answer. That only means: not yet.
  for (const end = Date.now() + ms; Date.now() < end && !(await b.isEnabled({ timeout: 3000 }).catch(() => false)); ) await sleep(150);
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: ms }), b.click()]);
  const file = join(OUT, `${name}.pdf`);
  await d.saveAs(file);
  return Object.assign(await look(file), { called: d.suggestedFilename() });
}

/** A PDF with its pages, and what the map pages say about themselves. */
export async function look(file) {
  const { pages, meta } = await readPdf(file);
  const text = pages.map((p) => flat(p.text));
  // Every map page carries its map and its place in the appendix.
  const maps = text.map((t, i) => ({ page: i + 1, text: t, map: Number(/\bMAP (\d+) \/ /.exec(t)?.[1] ?? 0), kind: /\bMAP \d+ \/ ([A-Z ]+?)(?= {2}|$| (?:CONCEPTUAL|REVIEWED|DRAFT|FICTIONAL|APPENDIX))/.exec(t)?.[1]?.trim() ?? "", nth: Number(/\bAPPENDIX (\d+)/.exec(t)?.[1] ?? 0) })).filter((p) => p.map);
  return { file, bytes: readFileSync(file), text, maps, own: text.length - maps.length, clipped: pages.reduce((n, p) => n + p.clipped, 0), meta };
}

/** Every page as a grey picture, to tell whether two look the same. */
export function pictures(file, { from = 1, to = 999, dpi = 60 } = {}) {
  const raw = execFileSync("pdftoppm", ["-r", String(dpi), "-gray", "-f", String(from), "-l", String(to), file], { maxBuffer: 512e6 }), out = [];
  for (let at = 0; at < raw.length; ) {
    const head = /^P5\s+(\d+)\s+(\d+)\s+\d+\s/.exec(raw.subarray(at, at + 40).toString("latin1")), size = head[1] * head[2], start = at + head[0].length;
    out.push(raw.subarray(start, start + size));
    at = start + size;
  }
  return out;
}

/** The numbers in the list of a map: "01 Monitor Left of the door". Each one starts a row of the index. */
export const listed = (pdf, n, types) => {
  const text = pdf.maps.filter((p) => p.map === n && /INDEX|VIEWS|OVERVIEW/.test(p.kind)).map((p) => p.text).join(" ");
  return [...text.matchAll(new RegExp(`\\b(\\d{2,3}) (?=(?:${types.join("|")})\\b)`, "g"))].map((m) => Number(m[1]));
};

/** Everything a file holds that isn't a picture, also what no reader shows: opened streams, names, notes, plain and in both kinds of text strings. */
export function inside(bytes) {
  const raw = bytes.toString("latin1"), parts = [raw];
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const from = m.index + m[0].length, end = raw.indexOf("endstream", from);
    try {
      parts.push(inflateSync(bytes.subarray(from, end)).toString("latin1"));
    } catch {
      /* a picture or a font */
    }
  }
  const all = parts.join("\n");
  const hex = [...all.matchAll(/<([0-9A-Fa-f\s]{8,})>/g)].map((m) => Buffer.from(m[1].replace(/\s/g, ""), "hex"));
  const words = hex.flatMap((b) => [b.toString("latin1"), Buffer.from(b).swap16?.length % 2 === 0 ? b.toString("utf16le") : ""]);
  return all + "\n" + words.join("\n") + "\n" + all.replace(/\u0000/g, "");
}
