import type { Settings } from "../types";
import type { MapAnswer, MapRequest } from "./types";

/** Ask the rep's own AI for a drawing, for more devices or for a changed plan. */
export async function askForMap(_x: MapRequest, _settings: Settings | undefined, _signal?: AbortSignal): Promise<MapAnswer> {
  throw new Error("Not built yet.");
}
