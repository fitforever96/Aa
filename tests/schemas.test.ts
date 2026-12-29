import { describe, it, expect } from "vitest";
import { z } from "zod";
import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import * as command from "@/lib/ai/tasks/command";
import * as compose from "@/lib/ai/tasks/compose";
import * as design from "@/lib/ai/tasks/design";
import * as extract from "@/lib/ai/tasks/extract";
import * as look from "@/lib/ai/tasks/look";
import * as style from "@/lib/ai/tasks/style";
import * as negotiate from "@/lib/ai/tasks/negotiate";
import * as recommend from "@/lib/ai/tasks/recommend";
import * as reply from "@/lib/ai/tasks/reply";
import * as story from "@/lib/ai/tasks/story";
import * as write from "@/lib/ai/tasks/write";
import { conform, requestSchema, sanitize } from "@/lib/ai/engine";

/** The API's published limits for structured outputs: 16 union-typed and 24 optional fields per request. */
export function schemaLoad(schema: unknown) {
  let unions = 0;
  let optional = 0;
  const walk = (s: Record<string, unknown> | undefined, isField: boolean) => {
    if (!s || typeof s !== "object") return;
    if (isField && (s.anyOf || Array.isArray(s.type))) unions++;
    if (s.properties) {
      const req = new Set((s.required as string[]) ?? []);
      for (const [k, v] of Object.entries(s.properties as Record<string, Record<string, unknown>>)) {
        if (!req.has(k)) optional++;
        walk(v, true);
      }
    }
    if (s.items) walk(s.items as Record<string, unknown>, true);
    for (const v of (s.anyOf as Record<string, unknown>[]) ?? []) walk(v, false);
    for (const v of Object.values((s.$defs ?? s.definitions ?? {}) as Record<string, Record<string, unknown>>)) walk(v, false);
  };
  walk(schema as Record<string, unknown>, false);
  return { unions, optional };
}

function sent(s: z.ZodType) {
  const raw = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete raw.$schema;
  return transformJSONSchema(raw);
}

/** Exactly what each task sends to the API. */
const OUTPUTS: Record<string, z.ZodType> = { command: command.Wire, "proposal facts": compose.Facts, "proposal wording": story.StoryWire, "page design": design.DesignWire, "picture check": look.LookWire, "style reference": style.StyleWire, extract: extract.Out, negotiate: negotiate.Out, reply: reply.Out, recommend: recommend.Out, write: write.Out };

/** A union of object shapes is what made the first request format too large for the API. */
function shapeUnions(schema: unknown): number {
  let n = 0;
  JSON.stringify(schema, (k, v) => {
    if (k === "anyOf" && Array.isArray(v) && v.filter((x) => x?.type === "object").length > 1) n++;
    return v;
  });
  return n;
}

describe("AI response formats fit the API's limits", () => {
  for (const [name, schema] of Object.entries(OUTPUTS)) {
    it(`${name}: at most 16 union-typed and 24 optional fields`, () => {
      const load = schemaLoad(sent(schema));
      expect(load.unions).toBeLessThanOrEqual(16);
      expect(load.optional).toBeLessThanOrEqual(24);
    });
  }
  it("proposal, negotiation and command formats use one flat shape per list and stay small", () => {
    for (const name of ["proposal facts", "proposal wording", "page design", "picture check", "negotiate", "command"]) {
      const raw = z.toJSONSchema(OUTPUTS[name], { target: "draft-7" }) as Record<string, unknown>;
      const wire = requestSchema(raw);
      expect(shapeUnions(wire), name).toBe(0);
      // The largest format the API has accepted so far was just under 7,000 bytes.
      expect(JSON.stringify(wire).length, name).toBeLessThan(7100);
    }
  });
  it("allowed values reach the API, so an answer can't use a word outside the list", () => {
    const wire = JSON.stringify(requestSchema(z.toJSONSchema(compose.Facts, { target: "draft-7" }) as Record<string, unknown>));
    for (const v of ["per_visit", "whole_job", "exterior_bait_station", "agreement_months"]) expect(wire).toContain(`"${v}"`);
    expect(wire).toContain('"enum"');
  });
});

describe("answers that overrun size hints are trimmed, not rejected", () => {
  const raw = z.toJSONSchema(story.StoryWire, { target: "draft-7" }) as Record<string, unknown>;
  const block = (over: Partial<story.BlockWireT>): story.BlockWireT => ({ kind: "paragraph", id: "", priority: "supporting", title: "", text: "", accent: "", items: [], cards: [], ...over });
  const card = (i: number) => ({ program: "p0", title: `Card ${i}`, bullets: Array.from({ length: 11 }, (_, n) => `Point ${n}`) });
  const answer = {
    reply: "Done.",
    hero: { eyebrow: "E", subtitle: "S", tagline: "x" },
    blocks: [block({ kind: "scope", cards: Array.from({ length: 13 }, (_, i) => card(i + 1)) }), block({ kind: "darkColumns", title: "Only one column", items: [{ title: "a", body: "b" }] }), block({ text: "Kept." })],
  };
  it("trims lists and drops only the block that has too little in it", () => {
    const out = conform(story.StoryWire, sanitize(answer, raw, raw));
    expect(out.blocks[0].cards).toHaveLength(10);
    expect(out.blocks[0].cards[0].bullets).toHaveLength(8);
    expect(out.blocks.map((b) => story.blockFromWire(b)?.kind ?? null)).toEqual(["scope", null, "paragraph"]);
  });
  it("a block survives the round trip to Claude and back", () => {
    const steps: story.BlockOutT = { kind: "steps", id: "b7", priority: 3, title: "First visit", items: [{ title: "Walk", body: "Walk the route." }, { title: "Record", body: "Record the condition." }] };
    expect(story.blockFromWire(story.blockToWire(steps))).toEqual(steps);
  });
  it("names the field when an answer can't be repaired", () => {
    expect(() => conform(story.StoryWire, { reply: "", hero: answer.hero })).toThrow(/blocks/);
  });
});
