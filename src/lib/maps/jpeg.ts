const START = "data:image/jpeg;base64,";
/** Three megabytes, as base64. */
const LONGEST = 4 * 1024 * 1024 + START.length;
const SIDE = 4096;

/**
 * The picture the map editor drew from a photo, as base64 without its extra data, such as where and
 * when it was taken. Null when it isn't a JPEG of a size the AI takes.
 */
export function plainJpeg(src: string): string | null {
  if (!src.startsWith(START) || src.length > LONGEST) return null;
  let d: Uint8Array;
  try {
    d = Uint8Array.from(atob(src.slice(START.length)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  if (d.length < 12 || d[0] !== 0xff || d[1] !== 0xd8 || d.at(-2) !== 0xff || d.at(-1) !== 0xd9) return null;
  const u16 = (i: number) => d[i] * 256 + d[i + 1];
  const side = (n: number) => n >= 1 && n <= SIDE;
  const kept = [d.subarray(0, 2)];
  let sized = false;
  for (let at = 2, n = 0; n < 512 && at + 4 < d.length; n++) {
    if (d[at] !== 0xff) return null;
    const [marker, length] = [d[at + 1], u16(at + 2)];
    const end = at + 2 + length;
    if (length < 2 || end > d.length - 2) return null;
    if (marker >= 0xc0 && marker <= 0xc2) {
      if (length < 8 || !side(u16(at + 5)) || !side(u16(at + 7))) return null;
      sized = true;
    }
    // The picture itself starts here and goes to the end.
    if (marker === 0xda) return sized && length >= 6 ? base64([...kept, d.subarray(at)]) : null;
    const extra = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!extra) kept.push(d.subarray(at, end));
    at = end;
  }
  return null;
}

function base64(parts: Uint8Array[]): string {
  let s = "";
  for (const p of parts) for (let i = 0; i < p.length; i += 0x8000) s += String.fromCharCode(...p.subarray(i, i + 0x8000));
  return btoa(s);
}
