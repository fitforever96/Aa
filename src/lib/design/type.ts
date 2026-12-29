/** Real font measurements, so the app knows where every line ends before it draws a page. */

export type Face = "Lato" | "RobotoCondensed";
export interface TypeStyle {
  face: Face;
  weight: 400 | 700 | 800 | 900;
  size: number;
  /** Distance between baselines, as a multiple of the size. */
  lead: number;
  /** Extra space after each letter, as a multiple of the size. */
  track?: number;
  upper?: boolean;
  fill: string;
  align?: "left" | "right" | "center";
}

/** What the PDF engine's font object offers. */
export interface FontData {
  unitsPerEm: number;
  ascent: number;
  layout: (text: string) => { advanceWidth: number };
  hasGlyphForCodePoint?: (code: number) => boolean;
}

const SPOKEN: Record<string, string> = { "→": "to", "⇒": "to", "≥": "at least", "≤": "at most", "✓": "", "✔": "", "★": "", "■": "", "●": "•", "◆": "•", "‑": "-", "\u2009": " ", "\u202f": " ", "\u00a0": " " };

export class Fonts {
  private widths = new Map<string, number>();
  private glyphs = new Map<string, boolean>();
  constructor(private get: (face: Face, weight: number) => FontData) {}

  width(text: string, s: Pick<TypeStyle, "face" | "weight" | "size" | "track">): number {
    const key = `${s.face}${s.weight}|${text}`;
    let em = this.widths.get(key);
    if (em == null) {
      const f = this.get(s.face, s.weight);
      em = f.layout(text).advanceWidth / f.unitsPerEm;
      this.widths.set(key, em);
    }
    return em * s.size + (s.track ?? 0) * s.size * Array.from(text).length;
  }

  /** Distance from the top of a line to its baseline, as a multiple of the size. */
  ascent(face: Face, weight: number): number {
    const f = this.get(face, weight);
    return f.ascent / f.unitsPerEm;
  }

  /** Characters the fonts don't have are written out or left away, never printed as empty boxes. */
  clean(text: string, face: Face = "Lato", weight = 400): string {
    let out = "";
    for (const c of text.normalize("NFC")) {
      if (c in SPOKEN) out += SPOKEN[c];
      else if (/\s/.test(c) || c < "\u007f") out += c;
      else {
        let ok = this.glyphs.get(face + c);
        if (ok == null) this.glyphs.set(face + c, (ok = this.get(face, weight).hasGlyphForCodePoint?.(c.codePointAt(0)!) ?? true));
        out += ok ? c : "";
      }
    }
    return out.replace(/[ \t]{2,}/g, " ").trim();
  }

  /** Break text into lines that fit a width. A word that is wider than the line is split. */
  wrap(raw: string, width: number, s: TypeStyle): string[] {
    const text = this.clean(s.upper ? raw.toUpperCase() : raw, s.face, s.weight);
    const lines: string[] = [];
    const space = this.width(" ", s);
    for (const part of text.split(/\n+/)) {
      let line = "";
      let used = 0;
      for (let word of part.trim().split(/\s+/)) {
        if (!word) continue;
        let w = this.width(word, s);
        if (line && used + space + w <= width) {
          line += ` ${word}`;
          used += space + w;
          continue;
        }
        if (line) lines.push(line);
        while (w > width && word.length > 1) {
          let n = word.length - 1;
          while (n > 1 && this.width(word.slice(0, n), s) > width) n--;
          const at = Math.max(word.slice(0, n).lastIndexOf("/"), word.slice(0, n).lastIndexOf("@"), word.slice(0, n).lastIndexOf("-"), word.slice(0, n).lastIndexOf("."));
          if (at > 3) n = at + 1;
          lines.push(word.slice(0, n));
          word = word.slice(n);
          w = this.width(word, s);
        }
        line = word;
        used = w;
      }
      lines.push(line);
    }
    return lines.length > 1 ? lines.filter((l, i) => l || (i > 0 && i < lines.length - 1)) : lines;
  }

  /** The same number of lines, but of similar length, so a heading never ends on one short word. */
  balance(raw: string, width: number, s: TypeStyle): string[] {
    const lines = this.wrap(raw, width, s);
    if (lines.length < 2) return lines;
    let lo = Math.max(...raw.split(/\s+/).map((w) => this.width(s.upper ? w.toUpperCase() : w, s)));
    let hi = width;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (this.wrap(raw, mid, s).length <= lines.length) hi = mid;
      else lo = mid;
    }
    return this.wrap(raw, hi, s);
  }
}
