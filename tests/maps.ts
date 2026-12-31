import receivingFile from "../maps/examples/Receiving.json";
import perimeterFile from "../maps/examples/Perimeter.json";
import type { MapObject, MapPin, PlacementMap } from "@/lib/maps/types";

/** Fictional drawings, as the editor saves them. The first two come with the editor. */
const from = (file: unknown, over: Partial<PlacementMap>): PlacementMap => ({ ...(structuredClone(file) as PlacementMap), demo: false, ...over });
export const receiving = (over: Partial<PlacementMap> = {}) => from(receivingFile, over);
export const perimeter = (over: Partial<PlacementMap> = {}) => from(perimeterFile, over);

export const pin = (over: Partial<MapPin>): MapPin => ({ id: `pin-${Math.round((over.x ?? 0) * 100)}-${Math.round((over.y ?? 0) * 100)}-${over.type ?? ""}`, type: "Bait station", where: "", note: "", group: "", x: 1, y: 1, ...over });
export const shape = (over: Partial<MapObject>): MapObject => ({ id: `shape-${over.kind}-${over.x}-${over.y}`, kind: "room", label: "", x: 10, y: 10, w: 4, d: 4, angle: 0, ...over });
export const blank = (over: Partial<PlacementMap> = {}): PlacementMap => ({ version: 1, id: "map-blank", title: "Meridian Works", area: "Office suite", width: 60, depth: 40, angle: -16, pitch: 52, demo: false, verified: false, scope: "", source: "Sketch", assumptions: [], objects: [], pins: [], ...over });

/** The most a map can hold: 300 shapes and 500 points. */
export function dense(over: Partial<PlacementMap> = {}): PlacementMap {
  const kinds = ["rack", "crate", "table", "machine", "shelf", "column"];
  const objects = Array.from({ length: 300 }, (_, i) => shape({ id: `s${i}`, kind: kinds[i % kinds.length], x: 14 + (i % 25) * 15.5, y: 14 + Math.floor(i / 25) * 17.5, w: 9, d: 4 }));
  const types = ["Bait station", "Multi-catch trap", "Insect monitor", "Insect light"];
  const pins = Array.from({ length: 500 }, (_, i) => pin({ id: `p${i}`, type: types[Math.floor(i / 125)], x: 6 + (i % 25) * 16.1, y: 7 + Math.floor(i / 25) * 11.2, where: `Aisle ${(i % 25) + 1}, bay ${Math.floor(i / 25) + 1}`, group: i % 2 ? "A" : "B", note: i % 10 ? "" : `Private note ${i + 1}` }));
  return blank({ id: "map-dense", title: "Northline Demo Packaging", area: "Distribution floor", width: 400, depth: 230, scope: "Every aisle and every bay of the distribution floor.", objects, pins, ...over });
}

/** A long, narrow site: a service corridor of 900 by 24 ft. */
export function narrow(over: Partial<PlacementMap> = {}): PlacementMap {
  const objects = [shape({ id: "n1", kind: "wall", x: 450, y: 0.4, w: 899, d: 0.6 }), shape({ id: "n2", kind: "wall", x: 450, y: 23.6, w: 899, d: 0.6 }), ...Array.from({ length: 12 }, (_, i) => shape({ id: `nd${i}`, kind: "door", label: `Door ${i + 1}`, x: 40 + i * 74, y: 23.6, w: 6, d: 0.6 }))];
  const pins = Array.from({ length: 24 }, (_, i) => pin({ id: `np${i}`, type: i % 3 ? "Multi-catch trap" : "Insect monitor", x: 36 + Math.floor(i / 2) * 74 + (i % 2 ? 8 : 0), y: 22, where: `Door ${Math.floor(i / 2) + 1}, ${i % 2 ? "right" : "left"} side` }));
  return blank({ id: "map-narrow", title: "Meridian Works", area: "Service corridor", width: 900, depth: 24, objects, pins, ...over });
}

const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDwuiiirJP/2Q==";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGPk5BFkYGBgYmBgYGBgAAAB6gAqxGcDRgAAAABJRU5ErkJggg==";
type Scene = { kinds: string[]; render: { canvas?: () => unknown } & ((...a: unknown[]) => unknown) };
export const scene = () => (globalThis as unknown as { MapScene: Scene }).MapScene;
/** Node has no canvas. The renderer runs for real and draws into nothing; each picture is one dark spot. */
export function drawIntoNothing() {
  const ignore = () => undefined;
  const pen = new Proxy({} as Record<string, unknown>, { get: (_, k) => (k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : String(k).startsWith("create") ? () => ({ addColorStop: ignore }) : ignore), set: () => true });
  scene().render.canvas = () => ({ width: 1, height: 1, getContext: () => pen, toDataURL: (type?: string) => (type === "image/jpeg" ? JPEG : PNG) });
}
