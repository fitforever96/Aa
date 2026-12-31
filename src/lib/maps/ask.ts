import { aiCall, AIError } from "../client";
import { asFault, fault, type Fault, type FaultKind } from "../ai/meta";
import { AIS, picked, type AIName } from "../ai/who";
import type { Settings } from "../types";
import type { MapAnswer, MapRequest } from "./types";

/** The editor stops waiting a little later. */
const LIMIT_MS = 150_000;

/** What helps with a map, where the app's own texts speak of a document. */
const HELP: Partial<Record<FaultKind, string>> = {
  truncated: "Describe one room, or add the devices in smaller groups.",
  timeout: "Retry. If it happens again, describe a smaller area or use fewer photos.",
  request: "Use fewer or smaller photos, or shorten the text, then retry.",
};
function aboutMaps(f: Fault, ai: AIName): Fault {
  const usual = fault(f.kind, "", null, ai);
  if (f.kind === "invalid" && f.message.startsWith(usual.message)) return { ...f, message: `The answer from ${AIS[ai].name} couldn’t be read as a map.` };
  return HELP[f.kind] && f.action === usual.action ? { ...f, action: HELP[f.kind]! } : f;
}

/**
 * Ask the rep's own AI for a drawing, for more devices or for a changed plan. One request, with the
 * connection, permission and choice the rep made in Settings. No other AI and no local sketch steps in.
 */
export async function askForMap(x: MapRequest, settings: Settings | undefined, signal?: AbortSignal): Promise<MapAnswer> {
  const ai = picked(settings).id;
  const stop = new AbortController();
  const cancel = () => stop.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    cancel();
  }, LIMIT_MS);
  // Only the drawing leaves the device. What else the editor keeps with it isn't named here, so it can't go along.
  const map = x.map && {
    width: x.map.width,
    depth: x.map.depth,
    objects: x.map.objects.map(({ kind, label, x, y, w, d, angle }) => ({ kind, label, x, y, w, d, angle })),
    pins: x.map.pins.map(({ type, x, y, group }) => ({ type, x, y, group })),
  };
  try {
    return (await aiCall<MapAnswer>("/api/ai/map", { mode: x.mode, text: x.text, images: x.images, ...(map && x.mode !== "draft" ? { map } : {}) }, settings, stop.signal)).data;
  } catch (e) {
    throw new AIError(aboutMaps(late && !signal?.aborted ? fault("timeout", "", null, ai) : asFault(e), ai));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
