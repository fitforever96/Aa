/** Color arithmetic for generated page designs. Every text color is checked against what it sits on. */

export const HEX = /^#[0-9a-f]{6}$/i;
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const join = (v: number[]) => `#${v.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function luminance(c: string): number {
  const [r, g, b] = parts(c).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `t` of color b in color a: 0 = a, 1 = b. */
export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [parts(a), parts(b)];
  return join(x.map((v, i) => v + (y[i] - v) * t));
};

export const isDark = (c: string) => luminance(c) < 0.2;

/** The color itself when it reads well on the background, otherwise the nearest lighter or darker one that does. */
export function legible(color: string, bg: string, min: number): string {
  const toward = isDark(bg) ? "#FFFFFF" : "#000000";
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(color, toward, t);
    if (contrast(c, bg) >= min) return c;
  }
  return toward;
}

/** Hue in degrees, and how far the color is from gray (0 to 255). */
export function hueOf(c: string): { hue: number; chroma: number } {
  const [r, g, b] = parts(c);
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (!chroma) return { hue: 0, chroma };
  const h = max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  return { hue: (h * 60 + 360) % 360, chroma };
}

/** Orkin red, for light and for dark pages. */
export const BRAND_RED = { light: "#C8102E", dark: "#F02E43" };
export const isRed = (c: string) => {
  const { hue, chroma } = hueOf(c);
  return chroma > 90 && (hue >= 336 || hue <= 12);
};

export interface Palette {
  bg: string;
  /** Headings and figures. */
  ink: string;
  /** Running text. */
  text: string;
  /** Captions and secondary lines. */
  dim: string;
  rule: string;
  panel: string;
  /** Rules, markers and large figures (3:1 or better). */
  accent: string;
  /** Labels and small headings (4.5:1 or better). */
  label: string;
}

export function palette(bg: string, ink: string, accent: string, highlight: string): Palette {
  const strong = legible(ink, bg, 7);
  return {
    bg,
    ink: strong,
    text: legible(mix(strong, bg, 0.13), bg, 6),
    dim: legible(mix(strong, bg, 0.36), bg, 4.6),
    rule: mix(bg, strong, isDark(bg) ? 0.22 : 0.16),
    panel: mix(bg, strong, isDark(bg) ? 0.065 : 0.045),
    accent: legible(accent, bg, 3.1),
    label: legible(highlight, bg, 4.6),
  };
}
