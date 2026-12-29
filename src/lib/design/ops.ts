import type { Face, TypeStyle } from "./type";

/** What a designed page is made of: plain data, so it can be measured and checked before it is drawn. */
export type Op =
  | { t: "rect"; x: number; y: number; w: number; h: number; fill: string; r?: number }
  /** One line of text; y is its baseline. `on` is the color behind it. */
  | { t: "text"; x: number; y: number; w: number; text: string; face: Face; weight: number; size: number; track: number; fill: string; on: string; align: "left" | "right" | "center"; link?: string }
  | { t: "image"; x: number; y: number; w: number; h: number; src: string; fx: number; fy: number }
  /** From a solid color to nothing, over the edge of a picture. */
  | { t: "fade"; x: number; y: number; w: number; h: number; color: string; from: "left" | "right" | "top" | "bottom"; strength: number }
  | { t: "path"; x: number; y: number; w: number; h: number; vw: number; vh: number; d: string; fill: string }
  | { t: "mark"; x: number; y: number; w: number }
  | { t: "anchor"; x: number; y: number; id: string };

export const shift = (ops: Op[], dx: number, dy: number): Op[] => ops.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy }));

/** Something laid out at a known width. A stretchable one can be drawn taller. */
export interface Box {
  h: number;
  ops: Op[];
  stretch?: { min: number; max: number; draw: (h: number) => Op[] };
}

/** Collects lines and shapes from top to bottom. */
export class Column {
  ops: Op[] = [];
  y = 0;
  constructor(
    private fonts: import("./type").Fonts,
    readonly w: number,
    private bg: string,
  ) {}
  gap(n: number) {
    this.y += n;
    return this;
  }
  rect(x: number, y: number, w: number, h: number, fill: string, r?: number) {
    this.ops.push({ t: "rect", x, y, w, h, fill, ...(r ? { r } : {}) });
    return this;
  }
  rule(fill: string, h = 0.7, x = 0, w = this.w) {
    this.rect(x, this.y, w, h, fill);
    this.y += h;
    return this;
  }
  /** Prints text and moves down past it. Returns the number of lines. */
  text(raw: string | undefined, s: TypeStyle, o: { x?: number; w?: number; balance?: boolean; link?: string; on?: string } = {}): number {
    if (!raw?.trim()) return 0;
    const x = o.x ?? 0;
    const w = o.w ?? this.w - x;
    const lines = o.balance ? this.fonts.balance(raw, w, s) : this.fonts.wrap(raw, w, s);
    const step = s.size * s.lead;
    // The line sits in the middle of its step, like type on a grid.
    const drop = (step - s.size * 1.2) / 2 + this.fonts.ascent(s.face, s.weight) * s.size;
    lines.forEach((text, i) => this.ops.push({ t: "text", x, y: this.y + i * step + drop, w, text, face: s.face, weight: s.weight, size: s.size, track: (s.track ?? 0) * s.size, fill: s.fill, on: o.on ?? this.bg, align: s.align ?? "left", ...(o.link ? { link: o.link } : {}) }));
    this.y += lines.length * step;
    return lines.length;
  }
  /** Places something already laid out, without moving down. */
  put(ops: Op[], x: number, y = this.y) {
    this.ops.push(...shift(ops, x, y));
    return this;
  }
  box(): Box {
    return { h: this.y, ops: this.ops };
  }
}
