import { deviceClass } from "./device";
import { DESKTOP_REFRESH } from "./flag";

/**
 * Repairs made for the Commercial desktop. Code that phones and tablets share asks here first, so on
 * every other device, and with the desktop switch off, it behaves exactly as it did before.
 */
let set: boolean | null = null;
export const onDesktop = (): boolean => set ?? (DESKTOP_REFRESH && deviceClass() === "desktop");

// The words are the same on every device, so a price reads the same in the app and in every PDF.

/** The unit of a price that is charged each time we come. */
export const perService = () => "per service";
/** The same for a unit that is part of a longer text or was stored with an optional service. */
export const inUnits = (text: string) => text.replace(/\bper (?:service )?visit\b/g, "per service");
/** Labels and app sentences next to such a price use the same word: "at each service". */
export const eachService = (text: string) => inUnits(text).replace(/\b(each|every) visit\b/g, "$1 service");
/** "24 visits × $600", a count next to such a price. */
export const inServices = (text: string) => text.replace(/(^|[\s(])(\d[\d,]*|\?) visits?\b/g, (_, before: string, n: string) => `${before}${n} service${n === "1" ? "" : "s"}`);
/** For tests only: be a computer, be anything else, or go by the real device again. */
export const pretendDesktop = (on: boolean | null) => void (set = on);
