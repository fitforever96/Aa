import { deviceClass } from "./device";
import { DESKTOP_REFRESH } from "./flag";

/**
 * Repairs made for the Commercial desktop. Code that phones and tablets share asks here first, so on
 * every other device, and with the desktop switch off, it behaves exactly as it did before.
 */
let set: boolean | null = null;
export const onDesktop = (): boolean => set ?? (DESKTOP_REFRESH && deviceClass() === "desktop");
/** For tests only: be a computer, be anything else, or go by the real device again. */
/** The unit of a price that is charged each time we come. */
export const perService = () => (onDesktop() ? "per service" : "per visit");
/** The same for a unit that is part of a longer text or was stored with an optional service. */
export const inUnits = (text: string) => (onDesktop() ? text.replace(/\bper (?:service )?visit\b/g, "per service") : text);
export const pretendDesktop = (on: boolean | null) => void (set = on);
