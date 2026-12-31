import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIS, setAccess, type AIName } from "@/lib/ai/who";
import type { AIError } from "@/lib/client";
import { ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { askForMap } from "@/lib/maps/ask";
import { additions, devicesAskedFor, missingShapes, wrongNumber, wronglyKeptOrLost } from "@/lib/maps/asked";
import { plainJpeg } from "@/lib/maps/jpeg";
import type { MapRequest } from "@/lib/maps/types";
import type { Settings } from "@/lib/types";
import { settings } from "./helpers";

/** Placement maps drawn by the rep's own AI. Both services are stand-ins; no request leaves the test. Every site is made up. */

const KEYS: Record<AIName, string> = { claude: ["sk", "ant", "sample"].join("-"), openai: ["sk", "proj", "sample"].join("-") };
/** A tiny JPEG with a JFIF header, as a canvas exports it. */
const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJ/AB//Z";

/** How each service sends an answer. */
const sse = (events: [string, object][], headers: Record<string, string> = {}) => new Response(events.map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream", ...headers } });
const SAYS: Record<AIName, (text: string, end?: "full" | "cut" | "declined") => Response> = {
  claude: (text, end = "full") =>
    sse([
      ["message_start", { message: { id: "m", type: "message", role: "assistant", model: AIS.claude.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 9, output_tokens: 0 } } }],
      ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
      ["content_block_stop", { index: 0 }],
      ["message_delta", { delta: { stop_reason: end === "full" ? "end_turn" : end === "cut" ? "max_tokens" : "refusal", stop_sequence: null }, usage: { output_tokens: 5 } }],
      ["message_stop", {}],
    ]),
  openai: (text, end = "full") => {
    const content = end === "declined" ? [{ type: "refusal", refusal: "No." }] : [{ type: "output_text", text, annotations: [] }];
    const response = { id: "r", object: "response", model: AIS.openai.model, status: end === "cut" ? "incomplete" : "completed", error: null, incomplete_details: end === "cut" ? { reason: "max_output_tokens" } : null, output: [{ type: "message", id: "m", role: "assistant", status: "completed", content }], usage: { input_tokens: 9, output_tokens: 5, total_tokens: 14 } };
    return sse([["response.created", { sequence_number: 0, response: { ...response, status: "in_progress", output: [] } }], [end === "cut" ? "response.incomplete" : "response.completed", { sequence_number: 1, response }]]);
  },
};

let sent: { url: string; key: string; body: string }[] = [];
const using = (ai: AIName): Settings => {
  const s = structuredClone(settings);
  s.ai.use = ai;
  setAccess(s, "claude", { key: KEYS.claude, consent: true });
  setAccess(s, "openai", { key: KEYS.openai, consent: true });
  return s;
};
/** The next requests are answered with these texts, one after the other. */
function answers(ai: AIName, ...list: (unknown | (() => Response))[]) {
  sent = [];
  vi.stubGlobal("fetch", async (u: RequestInfo | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    sent.push({ url: String(u instanceof Request ? u.url : u), key: h.get("x-api-key") ?? h.get("authorization") ?? "", body: String(init?.body) });
    const next = list[Math.min(sent.length, list.length) - 1];
    return typeof next === "function" ? next() : SAYS[ai](JSON.stringify(next));
  });
}
const ask = (ai: AIName, x: Partial<MapRequest>, signal?: AbortSignal) => askForMap({ mode: "draft", text: "", images: [], ...x }, using(ai), signal);
const failure = (p: Promise<unknown>) => p.then(() => { throw new Error("It should have failed."); }, (e: AIError) => e);

beforeEach(async () => {
  const d = new StudioDB(`maps-ai-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const hall = {
  width: 32,
  depth: 20,
  objects: [
    { kind: "door", label: "Entry", x: 6, y: 0.3, w: 5, d: 0.4, angle: 0 },
    { kind: "desk", label: "Front desk", x: 20, y: 10, w: 6, d: 3, angle: 0 },
  ],
  pins: [
    { type: "Monitor", x: 2, y: 3, group: "A" as const },
    { type: "Monitor", x: 10, y: 3, group: "" as const },
    { type: "Bait station", x: 30, y: 18, group: "B" as const },
  ],
};
/** What the editor could hand over by mistake. None of it may be sent. */
const leaky = {
  ...hall,
  id: "map-7",
  title: "PRIVATE customer",
  scope: "PRIVATE scope",
  assumptions: ["PRIVATE doubt"],
  source: "PRIVATE words",
  price: "PRIVATE 21.69",
  objects: hall.objects.map((o) => ({ ...o, id: "PRIVATE-o", cost: "PRIVATE" })),
  pins: hall.pins.map((p) => ({ ...p, id: "PRIVATE-p", note: "PRIVATE note", where: "PRIVATE place" })),
} as unknown as NonNullable<MapRequest["map"]>;
const drawn = { title: "Sample hall", area: "Main floor", width: 32, depth: 20, objects: hall.objects, pins: [{ type: "Monitor", x: 3, y: 2, where: "Left of the entry", group: "" }], assumptions: ["Check the north wall."] };
const monitor = { type: "Monitor", x: 9, y: 2, where: "Right of the entry", group: "" };
const kept = hall.pins.map((p, i) => ({ type: p.type, x: p.x, y: p.y, group: "", where: "", originalIndex: i + 1 }));

describe.each(["claude", "openai"] as const)("Asked with %s", (ai) => {
  const other: AIName = ai === "claude" ? "openai" : "claude";
  const name = AIS[ai].name;

  it("draws from words: one request to the rep's own AI, held to the format", async () => {
    answers(ai, { map: drawn });
    const r = (await ask(ai, { text: "Test hall with an entry and one monitor beside it" })) as { map: { title: string; pins: object[]; assumptions: string[] } };
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toContain(ai === "claude" ? "api.anthropic.com" : "api.openai.com");
    expect(sent[0].key).toContain(KEYS[ai]);
    expect(sent[0].body).not.toContain(KEYS[ai]);
    expect(sent[0].key).not.toContain(KEYS[other]);
    const b = JSON.parse(sent[0].body);
    expect(b.model).toBe(AIS[ai].model);
    const format = ai === "claude" ? b.output_config.format : b.text.format;
    expect(format.type).toBe("json_schema");
    expect(format.schema.required).toEqual(["map"]);
    expect(b.max_tokens ?? b.max_output_tokens).toBeGreaterThanOrEqual(32_000);
    expect(sent[0].body).not.toContain("existingPlan\\\"");
    expect(r.map).toEqual({ ...drawn, objects: hall.objects, assumptions: ["Drawn from your description. Check sizes and positions on site.", "Check the north wall."] });
  });

  it("draws from photos alone, without what the camera added to them, and says to check the scale", async () => {
    answers(ai, { map: drawn });
    const r = (await ask(ai, { images: [PHOTO, PHOTO] })) as { map: { assumptions: string[] } };
    const b = JSON.parse(sent[0].body);
    const parts = ai === "claude" ? b.messages[0].content : b.input[1].content;
    expect(parts.map((p: { type: string }) => p.type.replace("input_", ""))).toEqual(["text", "image", "text", "image", "text"]);
    const data = ai === "claude" ? parts[1].source.data : parts[1].image_url.split(",")[1];
    expect(atob(data)).not.toContain("JFIF");
    expect(atob(data).slice(0, 2)).toBe("\xff\xd8");
    expect(ai === "claude" ? parts[1].source.media_type : parts[1].image_url).toContain("image/jpeg");
    expect(r.map.assumptions[0]).toBe("Drawn from photos. Check sizes, hidden areas and every position on site.");
  });

  it("adds devices to a plan it can't change, and sends the bare drawing only", async () => {
    answers(ai, { pins: [monitor] });
    const before = JSON.stringify(leaky);
    const r = await ask(ai, { mode: "place", text: "One more monitor right of the entry", map: leaky });
    expect(r).toEqual({ pins: [monitor] });
    expect(sent[0].body).not.toMatch(/PRIVATE|map-7|21\.69/);
    expect(sent[0].body).toContain("Front desk");
    // Service groups are the technician's business as well.
    expect(sent[0].body).not.toMatch(/group\\":\\"[AB]/);
    expect(JSON.stringify(leaky)).toBe(before);
    expect(JSON.parse(sent[0].body)[ai === "claude" ? "output_config" : "text"].format.schema.required).toEqual(["pins"]);
  });

  it("changes a plan and keeps track of every device", async () => {
    const pins = [{ ...kept[0] }, { ...kept[2], x: 22, where: "Beside the front desk" }, { ...monitor, originalIndex: 0 }];
    answers(ai, { map: { width: 32, depth: 20, objects: [{ ...hall.objects[0], x: 11 }, { ...hall.objects[1], angle: 450 }], pins, assumptions: ["Check the entry."] } });
    const r = (await ask(ai, { mode: "revise", text: "Remove point 2, move point 3 to the front desk and add one monitor right of the entry. Turn the desk.", map: leaky })) as { map: { objects: { x: number; angle: number }[]; pins: { originalIndex: number; where: string; group: string }[] } };
    expect(sent[0].body).not.toMatch(/PRIVATE|map-7/);
    expect(sent[0].body).toMatch(/originalIndex\\":3/);
    expect(r.map.pins.map((p) => [p.originalIndex, p.where, p.group])).toEqual([[1, "", "A"], [3, "Beside the front desk", "B"], [0, "Right of the entry", ""]]);
    expect(r.map.objects.map((o) => [o.x, o.angle])).toEqual([[11, 0], [20, 90]]);
    expect(Object.keys(r.map).sort()).toEqual(["assumptions", "depth", "objects", "pins", "width"]);
    expect(hall.objects[0].x).toBe(6);
  });

  it("what didn't change keeps its exact numbers, although only rounded ones are sent", async () => {
    const outline = { ...hall, width: 32.004, objects: [{ ...hall.objects[0], x: 6.12345, w: 5.98765, angle: 33.690067 }, hall.objects[1]], pins: [{ ...hall.pins[0], x: 16.667 }, hall.pins[1]] };
    answers(ai, { map: { width: 32, depth: 20, objects: [{ ...hall.objects[0], x: 6.12, w: 5.99, angle: 33.69 }, { ...hall.objects[1], x: 22 }], pins: [{ ...kept[0], x: 16.7 }, { ...kept[1], x: 12, where: "Beside the desk" }], assumptions: [] } });
    const r = (await ask(ai, { mode: "revise", text: "Move the desk and monitor 2 a little to the right", map: outline })) as { map: { width: number; objects: object[]; pins: { x: number }[] } };
    expect(sent[0].body).not.toMatch(/6\.12345|33\.690067|16\.667|32\.004/);
    expect(r.map.width).toBe(32.004);
    expect(r.map.objects).toEqual([outline.objects[0], { ...hall.objects[1], x: 22 }]);
    expect(r.map.pins.map((p) => p.x)).toEqual([16.667, 12]);
  });

  it("sends the groups when the rep talks about them, and takes the new ones", async () => {
    answers(ai, { map: { width: 32, depth: 20, objects: hall.objects, pins: kept.map((p) => ({ ...p, group: "B" })), assumptions: [] } });
    const r = (await ask(ai, { mode: "revise", text: "Put all devices in group B", map: leaky })) as { map: { pins: { group: string }[] } };
    expect(sent[0].body).toMatch(/group\\":\\"A/);
    expect(r.map.pins.map((p) => p.group)).toEqual(["B", "B", "B"]);
  });

  const bad: [string, unknown][] = [
    ["a plan that is too big", { ...drawn, width: 2001 }],
    ["a shape nobody knows", { ...drawn, objects: [hall.objects[0], { ...hall.objects[1], kind: "spaceship" }] }],
    ["a shape without a size", { ...drawn, objects: [{ ...hall.objects[0], w: 0 }] }],
    ["a shape with a part missing", { ...drawn, objects: [hall.objects[0], { kind: "desk", label: "", x: 3, y: 3, w: 2, d: 2 }] }],
    ["a device outside", { ...drawn, pins: [{ ...monitor, x: -1 }] }],
    ["a device without a place in words", { ...drawn, pins: [{ ...monitor, where: " " }] }],
    ["a device without a name", { ...drawn, pins: [{ ...monitor, type: "" }] }],
    ["a group that doesn't exist", { ...drawn, pins: [{ ...monitor, group: "C" }] }],
    ["the same device twice", { ...drawn, pins: [monitor, { ...monitor, type: "monitor" }] }],
    ["hidden characters in a label", { ...drawn, objects: [{ ...hall.objects[0], label: "Door\u202Ex" }] }],
    ["a label that never ends", { ...drawn, title: "x".repeat(121) }],
    ["too many shapes", { ...drawn, objects: Array(301).fill(hall.objects[1]) }],
    ["too many devices", { ...drawn, pins: Array.from({ length: 501 }, (_, i) => ({ ...monitor, x: i / 20 })) }],
    ["too many assumptions", { ...drawn, assumptions: Array(31).fill("Check.") }],
    ["no assumptions at all", { ...drawn, assumptions: null }],
    ["numbers as text", { ...drawn, width: "32" }],
  ];
  it.each(bad)("refuses %s as a whole", async (_, map) => {
    answers(ai, { map });
    const e = await failure(ask(ai, { text: "A hall with a desk" }));
    expect(e.fault.kind).toBe("invalid");
    expect(e.message).toContain(name);
    expect(e.message).not.toMatch(/proposal|undefined|\bJSON\b|zod/i);
    expect(sent).toHaveLength(1);
  });

  it("an assumption that is long or empty costs nobody the drawing", async () => {
    const long = "The wall on the left is cut off by the edge of the picture. ".repeat(6).trim();
    answers(ai, { map: { ...drawn, assumptions: ["", long, "  "] } });
    expect(((await ask(ai, { text: "A hall" })) as { map: { assumptions: string[] } }).map.assumptions).toEqual(["Drawn from your description. Check sizes and positions on site.", long]);
  });

  it("pulls in a wall that reaches a little over the edge, moves nothing else, and refuses more than that", async () => {
    const wall = (over: object) => ({ kind: "wall", label: "", x: 16, y: 0.3, w: 31.4, d: 0.4, angle: 0, ...over });
    const drawing = async (...objects: object[]) => {
      answers(ai, { map: { ...drawn, objects } });
      return ((await ask(ai, { text: "A hall" })) as { map: { objects: { x: number; y: number; w: number; d: number; angle: number }[]; pins: object[] } }).map;
    };
    // On the very edge, a touch longer than the plan, along the right side, and a door in the same wall.
    const m = await drawing(wall({ y: 0 }), wall({ w: 32.6 }), wall({ x: 32, y: 10, w: 20.4, angle: 90 }), { ...hall.objects[0], y: 0.1 }, hall.objects[1]);
    expect(m.objects.map((o) => [o.x, o.y, o.w, o.d])).toEqual([[16, 0.2, 31.4, 0.4], [16, 0.3, 32, 0.4], [31.8, 10, 20, 0.4], [6, 0.2, 5, 0.4], [20, 10, 6, 3]]);
    expect(m.pins).toEqual(drawn.pins);
    // As the editor measures it, everything is inside now.
    for (const o of m.objects) {
      const [w, d] = o.angle === 90 ? [o.d, o.w] : [o.w, o.d];
      expect(o.x - w / 2 >= -0.001 && o.x + w / 2 <= 32.001 && o.y - d / 2 >= -0.001 && o.y + d / 2 <= 20.001).toBe(true);
    }
    for (const far of [wall({ w: 34 }), { ...hall.objects[1], x: 31 }, { ...hall.objects[1], y: 0.5, d: 3 }]) {
      answers(ai, { map: { ...drawn, objects: [far] } });
      expect((await failure(ask(ai, { text: "A hall" }))).message).toContain("a shape reaches out of the plan");
    }
    // A change is held to the same, and what it didn't touch stays exactly as it was.
    const own = { ...hall, objects: [{ ...hall.objects[0], y: 0.19 }, hall.objects[1]] };
    answers(ai, { map: { width: 32, depth: 20, objects: [own.objects[0], { ...hall.objects[1], y: 18.8 }], pins: kept, assumptions: [] } });
    const r = (await ask(ai, { mode: "revise", text: "Move the desk to the back wall", map: own })) as { map: { objects: { y: number }[] } };
    expect(r.map.objects.map((o) => o.y)).toEqual([0.19, 18.5]);
  });

  it("refuses devices that stand there already, none at all, and more than fit", async () => {
    const say = async (pins: unknown[], map: MapRequest["map"] = hall) => {
      answers(ai, { pins });
      return (await failure(ask(ai, { mode: "place", text: "More monitors along the wall", map }))).message;
    };
    expect(await say([{ ...hall.pins[0], where: "Again" }])).toContain("two devices stand on the same spot");
    expect(await say([])).toBe(`${name} couldn’t tell how many devices you want, or where. Give the number and a wall, room or fixture that is on this plan.`);
    const many = { ...hall, pins: Array.from({ length: 499 }, (_, i) => ({ type: "Monitor", x: i / 20, y: 5, group: "" as const })) };
    expect(await say([monitor, { ...monitor, x: 12 }], many)).toContain("at most 500 points");
  });

  it("refuses a changed plan with mixed up numbers, or a moved device without a place", async () => {
    const say = async (pins: unknown[], text = "Move the monitors, or take some away") => {
      answers(ai, { map: { width: 32, depth: 20, objects: hall.objects, pins, assumptions: [] } });
      return (await failure(ask(ai, { mode: "revise", text, map: hall }))).message;
    };
    const moved = { ...monitor, originalIndex: 1 };
    for (const pins of [[moved, { ...moved, x: 12 }], [{ ...moved, originalIndex: 4 }], [{ ...moved, originalIndex: -1 }], [{ ...moved, originalIndex: 0.5 }]]) expect(await say(pins)).toContain("the numbers of the devices got mixed up");
    expect(await say([monitor])).toContain("a part of it is incomplete");
    expect(await say([{ ...moved, where: "" }])).toContain("a label is missing");
    expect(await say([kept[0], { ...moved, x: 2, y: 3, originalIndex: 2 }])).toContain("same spot");
    expect(await say(kept, "Remove monitor 2")).toBe(`You asked to remove point 2, and ${name} left it on the plan. Nothing was changed. Retry, or say it in other words.`);
    expect(await say(kept.slice(0, 2), "Move point 1 to the left")).toContain(`${name} left out point 3, which you didn’t ask to remove.`);
    // Everything gone is fine when that is what the rep wants.
    answers(ai, { map: { width: 32, depth: 20, objects: hall.objects, pins: [], assumptions: [] } });
    expect((await ask(ai, { mode: "revise", text: "Take all devices away", map: hall })) as { map: { pins: unknown[] } }).toMatchObject({ map: { pins: [] } });
  });

  it("holds the answer to the numbers the rep gave", async () => {
    answers(ai, { pins: [monitor] });
    expect((await failure(ask(ai, { mode: "place", text: "Add two monitors immediately inside the entrance, one on each side.", map: hall }))).message).toBe(`You asked for 2 devices and ${name} placed 1. Nothing was changed. Retry, or say it in other words.`);
    answers(ai, { map: { ...drawn, pins: [] } });
    expect((await failure(ask(ai, { text: "Parts warehouse with two receiving doors on the north wall" }))).message).toContain(`You asked for 2 doors and ${name} drew 1.`);
    answers(ai, { map: { width: 32, depth: 20, objects: hall.objects, pins: [...kept, { ...monitor, originalIndex: 0 }], assumptions: [] } });
    expect((await failure(ask(ai, { mode: "revise", text: "Turn the desk and add three monitors at the back wall", map: hall }))).message).toContain(`You asked for 3 devices and ${name} placed 1.`);
  });

  it("keeps the rep's words for a place that didn't change, unless new ones are dictated", async () => {
    const pins = [{ ...kept[0], where: "Somewhere" }, { ...kept[1], where: "Left of reception" }, kept[2]];
    const say = async (text: string) => {
      answers(ai, { map: { width: 32, depth: 20, objects: hall.objects, pins, assumptions: [] } });
      return ((await ask(ai, { mode: "revise", text, map: hall })) as { map: { pins: { where: string }[] } }).map.pins.map((p) => p.where);
    };
    expect(await say("Label point 2 Left of reception")).toEqual(["", "Left of reception", ""]);
    expect(await say("Turn the desk left of reception")).toEqual(["", "", ""]);
  });

  it("says plainly when an answer was cut off, declined or no plan at all, and asks nobody else", async () => {
    const say = async (r: () => Response) => {
      answers(ai, r);
      const e = await failure(ask(ai, { text: "A hall" }));
      expect(sent.every((s) => s.url.includes(ai === "claude" ? "anthropic" : "openai"))).toBe(true);
      expect(sent).toHaveLength(1);
      return [e.fault.kind, e.message];
    };
    expect(await say(() => SAYS[ai]("{", "cut"))).toEqual(["truncated", `The answer from ${name} was cut off before it finished. Describe one room, or add the devices in smaller groups.`]);
    expect((await say(() => SAYS[ai]("", "declined")))[0]).toBe("refused");
    expect(await say(() => SAYS[ai]("Here is your map."))).toEqual(["invalid", `The answer from ${name} couldn’t be read as a map. Retry. Nothing from that answer was used.`]);
    expect((await say(() => SAYS[ai](JSON.stringify({ map: { ...drawn, objects: [], pins: [] } }))))[1]).toContain(`${name} found nothing to draw.`);
  });

  it("names a key that no longer works, without repeating what the service wrote", async () => {
    const no = (status: number) => () => new Response(JSON.stringify({ error: { type: "x", message: "SECRET detail" } }), { status, headers: { "content-type": "application/json" } });
    answers(ai, no(401));
    const e = await failure(ask(ai, { text: "A hall" }));
    expect([e.fault.kind, e.message.includes("SECRET"), sent.length]).toEqual(["auth", false, 1]);
  });

  it("stops when the rep stops it, and before it even started", async () => {
    const hangs = (_: unknown, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError"))));
    vi.stubGlobal("fetch", vi.fn(hangs));
    const stop = new AbortController();
    const waiting = failure(ask(ai, { text: "A hall" }, stop.signal));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    stop.abort();
    expect((await waiting).fault).toMatchObject({ kind: "cancelled", message: "Stopped before it was finished." });
    vi.mocked(fetch).mockClear();
    expect((await failure(ask(ai, { text: "A hall" }, stop.signal))).fault.kind).toBe("cancelled");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("gives up by itself before the editor does", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("fetch", vi.fn((_: unknown, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError"))))));
    const waiting = failure(ask(ai, { text: "A hall" }));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(151_000);
    const e = await waiting;
    expect([e.fault.kind, e.message]).toEqual(["timeout", `${name} took too long to answer. Retry. If it happens again, describe a smaller area or use fewer photos.`]);
  });

  it("asks nobody without a key, without permission or without a connection", async () => {
    answers(ai, { map: drawn });
    const s = using(ai);
    const say = (x: Settings | undefined) => failure(askForMap({ mode: "draft", text: "A hall", images: [] }, x)).then((e) => e.fault.kind);
    setAccess(s, ai, { consent: false });
    expect(await say(s)).toBe("consent");
    setAccess(s, ai, { key: "", consent: true });
    expect(await say(s)).toBe("key");
    expect(await say(undefined)).toBe("consent");
    vi.stubGlobal("navigator", { onLine: false });
    expect(await say(using(ai))).toBe("offline");
    expect(sent).toHaveLength(0);
  });
});

describe("What isn't fit to send never leaves", () => {
  const refused = async (x: Partial<MapRequest>) => {
    answers("claude", { map: drawn });
    const e = await failure(ask("claude", x));
    expect(sent).toHaveLength(0);
    expect(e.fault.kind).toBe("request");
    return e.message;
  };
  it.each([
    ["nothing to go by", { text: "  " }, "Describe the site or add a photo."],
    ["a text that is too long", { text: "x".repeat(6001) }, "Use up to 6,000 characters."],
    ["five photos", { text: "A hall", images: Array(5).fill(PHOTO) }, "Use up to four photos."],
    ["an address instead of a photo", { text: "A hall", images: ["https://example.invalid/a.jpg"] }, "Use JPEG photos"],
    ["something else that calls itself a photo", { text: "A hall", images: ["data:image/jpeg;base64,ZmFrZQ=="] }, "Use JPEG photos"],
    ["a change without words", { mode: "revise" as const, text: " ", map: hall }, "Say what should change"],
    ["a change with photos", { mode: "revise" as const, text: "Move it", map: hall, images: [PHOTO] }, "Remove the photos"],
    ["devices without a plan", { mode: "place" as const, text: "Two monitors" }, "open the map again"],
    ["a plan that is too small", { mode: "place" as const, text: "Two monitors", map: { ...hall, width: 5 } }, "between 8 and 2,000 feet"],
    ["a plan that is full", { mode: "place" as const, text: "Two monitors", map: { ...hall, pins: Array.from({ length: 500 }, (_, i) => ({ type: "Monitor", x: i / 20, y: 1, group: "" as const })) } }, "second map"],
    ["a plan with too many shapes", { mode: "revise" as const, text: "Move it", map: { ...hall, objects: Array(301).fill(hall.objects[0]) } }, "at most 300 shapes"],
  ])("%s", async (_, x, says) => expect(await refused(x)).toContain(says));

  it("photos lose their extra data and keep the picture", () => {
    const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const raw = bytes(PHOTO.split(",")[1]);
    // A place where the picture was taken, as cameras write it, and a long scan that is joined from pieces.
    const exif = [0xff, 0xe1, 0x00, 0x12, ...[..."Exif GPS 41.65,-83"].slice(0, 16).map((c) => c.charCodeAt(0))];
    const long = [...raw.slice(0, 2), ...exif, ...raw.slice(2, -2), ...Array(70_000).fill(5), 0xff, 0xd9];
    let s = "";
    for (const b of long) s += String.fromCharCode(b);
    const out = bytes(plainJpeg(`data:image/jpeg;base64,${btoa(s)}`)!);
    expect(new TextDecoder("latin1").decode(out)).not.toMatch(/Exif|JFIF|GPS/);
    expect(out.length).toBe(long.length - exif.length - 18);
    expect([...out.slice(-4)]).toEqual([5, 5, 0xff, 0xd9]);
    const huge = [...raw];
    const size = huge.findIndex((b, i) => b === 0xff && huge[i + 1] === 0xc0);
    huge[size + 5] = 0x20;
    expect(plainJpeg(`data:image/jpeg;base64,${btoa(String.fromCharCode(...huge))}`)).toBeNull();
    expect(plainJpeg(`data:image/jpeg;base64,${"A".repeat(4 * 1024 * 1024 + 4)}`)).toBeNull();
    expect(plainJpeg("data:image/png;base64,iVBORw0KGgo=")).toBeNull();
  });
});

describe("Numbers in the rep's own words", () => {
  it.each<[string, number | null]>([
    ["Add two monitors immediately inside the entrance, one on each side.", 2],
    ["A 60 × 40 ft clinic, entrance on the left, front desk and two monitors along the back wall.", 2],
    ["Twenty-four exterior bait stations around the building", 24],
    ["Blank 60 by 40 ft\noutline 1,1 59,1 59,39 1,39\nrow of 4 monitors from 5,3 to 40,3", 4],
    ["Two monitors at the door and two at the window", 4],
    ["a monitor by the sink and another by the fridge", 2],
    ["Add two monitors beside a floor drain", 2],
    ["Add two monitors beside monitors 1 and 2 at the door", 2],
    ["Put a monitor and a snap trap beside dock door 3", 2],
    ["4 monitors 10 ft apart on the north wall", 4],
    // Open: nothing is compared.
    ["four monitors, one in every corner", null],
    ["two monitors between the door and the window", null],
    ["two monitors at the entrance, one to the left and one to the right", null],
    ["80 bait stations around the perimeter, 40 on route A and 40 on route B", null],
    ["Lobby bar with 11 stools and 6 floor drains behind the bar", null],
    ["Place one monitor on each side of each receiving door.", null],
    ["Put a monitor on either side of each door.", null],
    ["about ten monitors along the left wall", null],
    ["5 to 10 monitors along the wall", null],
    ["at least 4 monitors", null],
    ["a bait station every 20 ft along the north wall", null],
    ["monitors along the wall", null],
    ["a monitor by the sink and the fridge", null],
    ["two monitors by the doors", null],
    ["two monitors at the doors, one on each side of the doors", null],
    ["two monitors at the door and one on each side of the window", null],
    ["2 rows of 5 monitors", null],
    ["at dock 4 monitors", null],
    ["Place the two monitors on the left wall", null],
    ["12 existing bait stations outside and 4 monitors at the dock", null],
    ["Small office with 3 rooms and 4 desks", null],
  ])("%s", (text, n) => expect(devicesAskedFor(text)).toEqual(n));

  it("a device nobody counted makes the number uncertain", () => {
    const pins = (...types: string[]) => types.map((type) => ({ type }));
    expect(wrongNumber("Add two monitors and a zapper", pins("Monitor", "Monitor", "Zapper"))).toBeNull();
    expect(wrongNumber("Add two monitors", pins("Monitor", "Rodent monitor", "Monitor"))).toBe(2);
    expect(wrongNumber("Add two fly lights", pins("Insect light", "Insect light"))).toBeNull();
    expect(wrongNumber("Add two fly lights", pins("ILT"))).toBe(2);
  });

  it("shapes may be more than asked for, never fewer", () => {
    const shapes = (...kinds: string[]) => kinds.map((kind) => ({ kind }));
    const brief = "Put two receiving doors on the north wall, a small staff office in the southwest corner and three rows of racks in the middle.";
    expect(missingShapes(brief, shapes("door", "door", "door", "rack", "rack", "shelf"))).toBeNull();
    expect(missingShapes(brief, shapes("door", "rack", "rack", "rack"))).toEqual({ name: "doors", asked: 2, got: 1 });
    expect(missingShapes(brief, shapes("door", "door", "rack"))).toEqual({ name: "racks", asked: 3, got: 1 });
    expect(missingShapes("About four desks, two windows in each room", shapes())).toBeNull();
  });

  it("a point goes when the rep names it, and none goes without a word about it", () => {
    const plan = ["Monitor", "Monitor", "Monitor", "Bait station"].map((type) => ({ type }));
    const off = (text: string, ...stay: number[]) => wronglyKeptOrLost(text, plan, new Set(stay));
    const kit = "Turn the desk ninety degrees, move monitor 3 to the right side of the entrance and remove monitor 2.";
    expect(off(kit, 1, 3, 4)).toBeNull();
    expect(off(kit, 1, 2, 3, 4)).toEqual({ stayed: 2 });
    expect(off(kit, 1, 3)).toEqual({ lost: 4 });
    expect(off("Move point 3 beside the closest door. Keep the other points fixed.", 1, 2, 3)).toEqual({ lost: 4 });
    expect(off("Remove monitors 1, 2 and 3", 3, 4)).toEqual({ stayed: 3 });
    // Said in another way, or with a name that fits another point: the rep sees in the preview what goes.
    expect(off("Keep only the monitors", 1, 2, 3)).toBeNull();
    expect(off("Delete the bait station", 1, 2, 3)).toBeNull();
    expect(off("Remove monitor 4", 1, 2, 4)).toBeNull();
    expect(off("Don’t remove monitor 2. Move point 3 to the door.", 1, 2, 3, 4)).toBeNull();
  });

  it("only the part of a change that adds devices is counted", () => {
    expect(additions("Move point 3 beside the closest door and add two monitors by the sink")).toBe("add two monitors by the sink");
    expect(devicesAskedFor(additions("Remove 2 monitors and 1 trap"))).toBeNull();
    expect(devicesAskedFor(additions("Put the two monitors closer to the door"))).toBeNull();
    expect(additions("Replace the trap with two monitors")).toBe("");
  });
});
