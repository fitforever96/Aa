/**
 * The one switch for the desktop look of the six Commercial screens. A build with
 * NEXT_PUBLIC_DESKTOP_REFRESH=off is the app exactly as it was before.
 */
export const DESKTOP_REFRESH = process.env.NEXT_PUBLIC_DESKTOP_REFRESH !== "off";
