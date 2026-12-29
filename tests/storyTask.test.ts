import { describe, it, expect } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { Body, run, type BlockWireT } from "@/lib/ai/tasks/story";

function sse(text: string) {
  const ev = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }],
    ["message_stop", {}],
  ] as const;
  return new Response(ev.map(([t, d]) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

const block = (over: Partial<BlockWireT>): BlockWireT => ({ kind: "paragraph", id: "", priority: "supporting", title: "", text: "", accent: "", items: [], cards: [], ...over });
const answer = { reply: "Done.", hero: { eyebrow: "E", subtitle: "S", tagline: "a | b" }, blocks: [block({ kind: "note", text: "Hello." })] };
const ask = (over: Partial<import("zod").infer<typeof Body>> = {}) => Body.parse({ mode: "new", request: "Write it.", transcript: [], facts: { customer: "Harbor Point Logistics" }, added: ["$500 per visit is printed by the app."], length: "two_page", pages: null, layout: "story", current: null, section: null, photos: [], lookupNotes: null, attachments: [], ...over });

function client(sent: Record<string, unknown>[]) {
  const fetch = async (_u: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return sse(JSON.stringify(answer));
  };
  return new Anthropic({ apiKey: "sk-ant-test", dangerouslyAllowBrowser: true, fetch: fetch as typeof globalThis.fetch, maxRetries: 0 });
}

describe("wording request", () => {
  it("sends a fixed answer format with the master memory and the facts, and reads the answer", async () => {
    const sent: Record<string, unknown>[] = [];
    const out = await run({ client: client(sent), model: "claude-opus-5-5", memory: "MEMORY" }, ask());
    expect(out.blocks).toEqual([{ kind: "note", id: "", priority: 2, text: "Hello." }]);
    expect(out.reply).toBe("Done.");
    const format = (sent[0].output_config as { format: { type: string; schema: { required: string[] } } }).format;
    expect(format.type).toBe("json_schema");
    expect(format.schema.required).toEqual(["reply", "hero", "blocks"]);
    expect(JSON.stringify(sent[0].system)).toContain("MEMORY");
    expect(JSON.stringify(sent[0].messages)).toContain("Harbor Point Logistics");
  });
  it("refuses fields the task doesn't know, so nothing extra can slip into a request", () => {
    expect(() => Body.parse({ ...ask(), margin: 0.5 })).toThrow(/margin/);
  });
  it("in section mode names the one block to rewrite", async () => {
    const sent: Record<string, unknown>[] = [];
    await run({ client: client(sent), model: "claude-opus-5-5", memory: "" }, ask({ mode: "section", section: "b3", current: { hero: answer.hero, blocks: [{ ...block({ id: "b3", text: "Old text." }), locked: false }] } }));
    expect(JSON.stringify(sent[0].messages)).toContain("b3");
    expect(JSON.stringify(sent[0].messages)).toContain("Old text.");
  });
});
