import type { EquipmentAllocation, EquipmentItem } from "../types";
import { CONFIRMED_DEVICE_IDS } from "../engine/catalogIds";
import { allocationFromCatalog } from "../factories";

/**
 * What a device is called. The rep's own word decides: "interior traps" are never printed as Tin Cats,
 * and glue boards are never printed as insect monitors.
 */
export type DeviceKey = "station" | "indoor_station" | "tin_cat" | "snap_trap" | "trap" | "fly_light" | "insect_monitor" | "glue_board" | "monitor" | "indoor_device";

interface Family {
  /** How it is written in a request (lower case, without "existing", "rodent" and the like). */
  words: string;
  /** Enough when the count stands with it or it is the name of a line: "6 monitors". */
  loose?: string;
  noun: [string, string];
  short: string;
  /** The catalog item whose service time fits. */
  like: string;
  /** The line is that catalog item. */
  item?: true;
}

export const ADJ = "(?:(?:existing|exterior|outdoor|outside|perimeter|new|current|installed|rodent|rat|mouse|bait|total|additional|damaged|broken|missing|worn|interior|indoor|inside|scheduled|tamper[- ]resistant|rock[- ]style|landscape[- ]style|of the|the)\\s+)*";
const INSIDE = "(?:interior|indoor|inside)\\s+(?:(?:existing|new|current|rodent|mouse|rat|bait)\\s+)*";

const FAMILY: Record<DeviceKey, Family> = {
  tin_cat: { words: "tin[\\s-]*cats?(?:\\s+(?:interior\\s+)?(?:rodent\\s+)?traps?)?|multi(?:ple)?[- ]catch(?:\\s+(?:mouse\\s+)?traps?)?", noun: ["interior Tin Cat trap", "interior Tin Cat traps"], short: "Tin Cats", like: CONFIRMED_DEVICE_IDS.tinCat, item: true },
  fly_light: { words: "insect\\s+light\\s+traps?|fly\\s+lights?|light\\s+traps?", noun: ["insect light trap", "insect light traps"], short: "light traps", like: "eq_fly_light", item: true },
  glue_board: { words: "glue\\s*boards?|sticky\\s+boards?", noun: ["interior glue board", "interior glue boards"], short: "glue boards", like: "eq_glue_board" },
  insect_monitor: { words: "insect\\s+monitors?", noun: ["insect monitor", "insect monitors"], short: "monitors", like: "eq_glue_board", item: true },
  snap_trap: { words: "snap\\s*traps?", noun: ["snap trap", "snap traps"], short: "snap traps", like: "eq_snap_trap_station" },
  trap: { words: `${INSIDE}traps?`, loose: "traps?", noun: ["interior trap", "interior traps"], short: "traps", like: CONFIRMED_DEVICE_IDS.tinCat },
  monitor: { words: `${INSIDE}monitors?`, loose: "monitors?", noun: ["interior monitor", "interior monitors"], short: "monitors", like: CONFIRMED_DEVICE_IDS.tinCat },
  indoor_station: { words: `${INSIDE}(?:stations?|bait\\s*boxe?s?)`, noun: ["interior station", "interior stations"], short: "interior stations", like: "eq_snap_trap_station" },
  indoor_device: { words: `${INSIDE}devices?`, noun: ["interior device", "interior devices"], short: "interior devices", like: CONFIRMED_DEVICE_IDS.tinCat },
  station: { words: "stations?|bait\\s*boxes|bait\\s*box", noun: ["exterior bait station", "exterior bait stations"], short: "stations", like: CONFIRMED_DEVICE_IDS.baitStation, item: true },
};
export const DEVICE_KEYS = Object.keys(FAMILY) as DeviceKey[];
export const isKnown = (tag: string | undefined): tag is DeviceKey => !!tag && tag in FAMILY;

/** Patterns for reading a request, most specific first. */
export const DEVICE_WORDS: [DeviceKey, string][] = DEVICE_KEYS.map((k) => [k, `${ADJ}(?:${FAMILY[k].words})`]);
export const ANY_DEVICE = `(?:${DEVICE_WORDS.map(([, re]) => re).join("|")}|${ADJ}(?:devices?|traps?|monitors?|boxes))`;

export const deviceIn = (text: string): DeviceKey | undefined => DEVICE_WORDS.find(([, re]) => new RegExp(`\\b${re}\\b`).test(text))?.[0];

/** Words that can stand for several kinds. "The interior traps" may be the Tin Cats already on the quote. */
const MAY_MEAN: Partial<Record<DeviceKey, DeviceKey[]>> = {
  trap: ["tin_cat", "snap_trap"],
  monitor: ["insect_monitor", "glue_board", "tin_cat"],
  indoor_device: ["tin_cat", "snap_trap", "trap", "monitor", "glue_board", "insect_monitor", "indoor_station"],
  indoor_station: ["snap_trap"],
};
/** Can this word mean that device? */
export const fits = (word: string | undefined, tag: string): boolean => word === tag || (isKnown(word) && !!MAY_MEAN[word]?.includes(tag as DeviceKey));

type Named = Pick<EquipmentAllocation, "catalogItemId" | "name" | "location">;

/** The kind of a line, by its catalog item or by its name. */
export function deviceKeyOf(e: Named): DeviceKey | null {
  const byItem = DEVICE_KEYS.find((k) => FAMILY[k].item && FAMILY[k].like === e.catalogItemId);
  if (byItem && byItem !== "insect_monitor") return byItem;
  const name = e.name.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
  const whole = DEVICE_KEYS.find((k) => k !== "station" && new RegExp(`^${ADJ}(?:${FAMILY[k].words}${FAMILY[k].loose ? `|${FAMILY[k].loose}` : ""})$`).test(name));
  if (whole && !(whole === "trap" && e.location === "exterior")) return whole;
  if (byItem) return byItem;
  if (e.catalogItemId === "eq_snap_trap_station" || /^snap\s*trap/.test(name)) return "snap_trap";
  if (/tin\s*cat|multiple-catch/.test(name)) return "tin_cat";
  if (/light trap|fly light/.test(name)) return "fly_light";
  if (/station|bait box/.test(name) && e.location === "exterior") return "station";
  return null;
}

/** The plain name of anything else, always in the same form: "Bed bug monitors" is "bed bug monitor". */
export function plainName(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:existing|new|current|additional)\s+)+/, "")
    .replace(/\b(?:inside|indoor)\b/g, "interior")
    .replace(/\b(?:outside|outdoor)\b/g, "exterior")
    .trim();
  return s.replace(/ies$/, "y").replace(/(x|ch|sh)es$/, "$1").replace(/([^s])s$/, "$1") || "device";
}

/** What a term calls a device: a known kind, or the plain name of anything else. */
export const deviceTag = (e: Named): string => deviceKeyOf(e) ?? plainName(e.name);

/** "exterior bait stations", "bed bug monitors": how a device is named to the customer. */
export function deviceNoun(tag: string, n = 2): string {
  if (isKnown(tag)) return FAMILY[tag].noun[n === 1 ? 0 : 1];
  const one = plainName(tag);
  if (n === 1) return one;
  return one.replace(/^(.*?)(?=\s(?:in|with|for|on|at)\s|$)/, (w) => (/(?:x|ch|sh|ss)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`));
}
export const deviceShort = (tag: string): string => (isKnown(tag) ? FAMILY[tag].short : deviceNoun(tag, 2));

/** How this device may be called in finished text. */
export function deviceText(tag?: string): RegExp {
  switch (tag) {
    case "station":
    case "indoor_station":
      return /\bstations?\b/;
    case "tin_cat":
      return /\b(?:tin\s?cats?|traps?)\b/;
    case "snap_trap":
    case "trap":
      return /\btraps?\b/;
    case "fly_light":
      return /\b(?:light traps?|fly lights?)\b/;
    case "glue_board":
      return /\bboards?\b/;
    case "insect_monitor":
    case "monitor":
      return /\bmonitors?\b/;
    case "indoor_device":
      return /\bdevices?\b/;
    default:
      return new RegExp(`\\b${plainName(tag ?? "device").replace(/[^a-z0-9 ]/g, "")}s?\\b`);
  }
}

export const TRAPS: string[] = ["tin_cat", "trap", "snap_trap"];
export const MONITORS: string[] = ["monitor", "glue_board", "insect_monitor"];
export const INTERIOR_DEVICES: string[] = DEVICE_KEYS.filter((k) => k !== "station");

/** A new line for a device. Kinds without a catalog item of their own take the service time of the closest one as an estimate. */
export function deviceLine(tag: string, count: number, catalog: EquipmentItem[]): EquipmentAllocation | null {
  if (!isKnown(tag)) return null;
  const f = FAMILY[tag];
  const item = catalog.find((c) => c.id === f.like);
  if (!item) return null;
  const line = allocationFromCatalog(item, count);
  if (f.item) return line;
  const noun = f.noun[1];
  return { ...line, catalogItemId: null, name: noun[0].toUpperCase() + noun.slice(1), location: "interior", serviceTimeSource: "estimate", installTimeSource: "estimate", billable: false, unitPriceCents: null, priceSource: "not_set" };
}
