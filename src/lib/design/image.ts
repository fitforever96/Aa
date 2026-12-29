/** Width divided by height of a JPEG, PNG or WebP data URL, read from its header. Null when it can't be read. */
export function imageRatio(dataUrl: string): number | null {
  const at = dataUrl.indexOf(",");
  if (at < 0 || !/;base64/i.test(dataUrl.slice(0, at))) return null;
  // The size is near the start. Camera files can carry a long header before it.
  const raw = atob(dataUrl.slice(at + 1, at + 1 + 4 * 90_000).replace(/[^A-Za-z0-9+/]/g, "").replace(/^((?:.{4})*).*$/s, "$1"));
  const b = (i: number) => raw.charCodeAt(i);
  const u16 = (i: number) => (b(i) << 8) | b(i + 1);
  const ratio = (w: number, h: number) => (w > 0 && h > 0 ? w / h : null);
  if (raw.startsWith("\x89PNG")) return ratio(u16(16) * 65536 + u16(18), u16(20) * 65536 + u16(22));
  if (raw.startsWith("RIFF") && raw.slice(8, 12) === "WEBP") {
    const kind = raw.slice(12, 16);
    if (kind === "VP8X") return ratio(1 + b(24) + (b(25) << 8) + (b(26) << 16), 1 + b(27) + (b(28) << 8) + (b(29) << 16));
    if (kind === "VP8 ") return ratio((b(26) | (b(27) << 8)) & 0x3fff, (b(28) | (b(29) << 8)) & 0x3fff);
    return null;
  }
  if (b(0) !== 0xff || b(1) !== 0xd8) return null;
  for (let i = 2; i + 9 < raw.length; ) {
    if (b(i) !== 0xff) return null;
    const m = b(i + 1);
    // Start of frame: every kind except tables and restart markers.
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return ratio(u16(i + 7), u16(i + 5));
    i += 2 + u16(i + 2);
  }
  return null;
}

/** Where a picture has to sit in a box it fills, so that what matters stays as near the middle as the picture allows. */
export function aim(ratio: number, w: number, h: number, [fx, fy]: [number, number]): { fx: number; fy: number } {
  const tall = Math.max(h, w / ratio);
  const wide = tall * ratio;
  const at = (box: number, img: number, f: number) => (img - box < 0.5 ? 0.5 : Math.min(1, Math.max(0, (f * img - box / 2) / (img - box))));
  return { fx: at(w, wide, fx), fy: at(h, tall, fy) };
}
