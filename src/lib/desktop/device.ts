export type DeviceClass = "desktop" | "tablet" | "phone" | "unknown";

/**
 * What kind of device this is, from what the browser says about itself. Only a computer is ever
 * called a desktop. Everything in doubt is "unknown", and keeps the interface it has.
 * Nothing is stored or sent.
 */
export function deviceClass(n: { userAgent?: string; maxTouchPoints?: number } | undefined = typeof navigator === "undefined" ? undefined : navigator): DeviceClass {
  const ua = n?.userAgent ?? "";
  const touch = n?.maxTouchPoints;
  if (!ua || touch == null) return "unknown";
  if (/iPhone|iPod|Windows Phone|\bMobi/i.test(ua) && !/iPad|Tablet/i.test(ua)) return "phone";
  if (/iPad|Android|Tablet|PlayBook|Silk|Kindle|KF[A-Z]{3,}/i.test(ua)) return "tablet";
  // An iPad asks for desktop pages as a "Macintosh". It gives itself away by its touch screen; no Mac has one.
  if (/Macintosh/.test(ua)) return touch === 0 ? "desktop" : "tablet";
  if (/Windows NT/.test(ua)) return "desktop";
  // A Chromebook or a Linux device with a touch screen may be a tablet, or an Android one asking for desktop pages.
  if (/CrOS|X11|Linux/.test(ua)) return touch === 0 ? "desktop" : "unknown";
  return "unknown";
}
