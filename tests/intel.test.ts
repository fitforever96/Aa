import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { classify } from "@/lib/ai/classify";
import { patient } from "@/lib/ai/patient";
import { runDirect, testKey } from "@/lib/ai/direct";
import type { AICtx } from "@/lib/ai/engine";
import * as talk from "@/lib/ai/tasks/talk";
import * as updates from "@/lib/ai/tasks/updates";
import { AIS, setAccess } from "@/lib/ai/who";
import { db, ensureSeeded, exportBackup, getSettings, importBackup, setDB, StudioDB } from "@/lib/db";
import { addQuestion, deleteTalk, getTalk, listTalks, takeBack, toSend } from "@/lib/intel/talks";

/** Pest Intelligence: what goes out, what comes back, and what stays on the device. Prepared replies, no AI is asked. */

const FOUND = [{ url: "https://www.epa.gov/ipm", title: "IPM" }, { url: "https://extension.example.edu/drains", title: "Drains" }, { url: "https://other.example/unused", title: "Unused" }];
type Reply = { text: string; cites?: number[]; search?: string };
const stream = (events: [string, object][]) => new Response(events.map(([t, d]) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join(""), { headers: { "content-type": "text/event-stream", "request-id": "req_1", "x-request-id": "req_1" } });

function claudeSays({ text, cites = [], search }: Reply) {
  const block = (index: number, start: object, ...deltas: object[]): [string, object][] => [["content_block_start", { index, content_block: start }], ...deltas.map((delta): [string, object] => ["content_block_delta", { index, delta }]), ["content_block_stop", { index }]];
  return stream([
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
    ...(search
      ? [
          ...block(0, { type: "text", text: "" }, { type: "text_delta", text: "Let me look that up." }),
          ...block(1, { type: "server_tool_use", id: "s1", name: "web_search", input: {} }, { type: "input_json_delta", partial_json: JSON.stringify({ query: search }) }),
          ...block(2, { type: "web_search_tool_result", tool_use_id: "s1", content: FOUND.map((f) => ({ type: "web_search_result", ...f, encrypted_content: "x", page_age: null })) }),
        ]
      : []),
    ...block(search ? 3 : 0, { type: "text", text: "" }, { type: "text_delta", text }, ...cites.map((i) => ({ type: "citations_delta", citation: { type: "web_search_result_location", ...FOUND[i], encrypted_index: "x", cited_text: "" } }))),
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 9 } }],
    ["message_stop", {}],
  ]);
}
function openaiSays({ text, cites = [], search }: Reply) {
  const call = { type: "web_search_call", id: "w", status: "completed", action: { type: "search", query: search, sources: FOUND.map((f) => ({ type: "url", url: `${f.url}?utm_source=openai` })) } };
  const said = (t: string, annotations: object[] = []) => ({ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: t, annotations }] });
  const output = [...(search ? [said("Let me look that up."), call] : []), said(text, cites.map((i) => ({ type: "url_citation", start_index: 0, end_index: 1, url: `${FOUND[i].url}?utm_source=openai`, title: FOUND[i].title })))];
  const response = { id: "r", object: "response", model: "gpt-6.3-astra", status: "completed", error: null, incomplete_details: null, output, usage: { input_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens: 9, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 10 } };
  return stream([["response.created", { response: { ...response, output: [] } }], ...(search ? [["response.output_item.done", { output_index: 1, item: call }] as [string, object]] : []), ["response.content_part.added", { part: { type: "output_text", text: "", annotations: [] } }], ["response.output_text.delta", { delta: text }], ["response.completed", { response }]]);
}

const SECRET = "PRIVATE MASTER MEMORY";
let sent: Record<string, unknown>[] = [];
let steps: (string | null)[] = [];
function ask(ai: "claude" | "openai", reply: Reply): AICtx {
  sent = [];
  steps = [];
  const fetch = (async (_u: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init!.body)));
    return ai === "claude" ? claudeSays(reply) : openaiSays(reply);
  }) as typeof globalThis.fetch;
  const rest = { model: AIS[ai].model, memory: SECRET, calls: [], onStep: (s: string | null) => void steps.push(s) };
  return ai === "claude" ? { ...rest, ai, client: new Anthropic({ apiKey: "sk-ant-test", dangerouslyAllowBrowser: true, fetch, maxRetries: 0 }) } : { ...rest, ai, client: new OpenAI({ apiKey: "sk-test", dangerouslyAllowBrowser: true, fetch, maxRetries: 0 }) };
}
const body = (over: Partial<Parameters<typeof talk.run>[1]> = {}) => talk.Body.parse({ turns: [{ role: "user", text: "Small flies at the drains?" }], web: true, today: "December 29, 2026", ...over });

describe.each(["claude", "openai"] as const)("A question to %s", (ai) => {
  it("is answered from what was found, with the pages it rests on and the note for a proposal kept apart", async () => {
    const text = "**Drain flies.** They breed in the film ([epa.gov](https://www.epa.gov/ipm)).\n\n- Brush the pipe. See https://extension.example.edu/drains\n\n**PROPOSAL NOTE:** The kitchen has drain flies.";
    const r = await talk.run(ask(ai, { text, search: "drain flies", cites: [0, 1] }), body());
    expect(r).toEqual({ text: "**Drain flies.** They breed in the film.\n\n- Brush the pipe. See", note: "The kitchen has drain flies.", sources: FOUND.slice(0, 2), searches: 1 });
    expect(steps.filter((s, i) => s !== steps[i - 1])).toEqual(ai === "claude" ? [null, "drain flies", null] : ["drain flies", null]);
  });

  it("carries the conversation and its pictures, and no proposal, price or master memory", async () => {
    const turns = [
      { role: "user" as const, text: "What is this?", attachments: [{ kind: "image" as const, name: "a.jpg", mediaType: "image/jpeg", data: "AAAA" }] },
      { role: "assistant" as const, text: "A cockroach.", attachments: [] },
      { role: "user" as const, text: "Which kind?", attachments: [] },
    ];
    const r = await talk.run(ask(ai, { text: "Brown-banded, most likely." }), body({ turns }));
    expect(r).toEqual({ text: "Brown-banded, most likely.", note: "", sources: [], searches: 0 });
    const all = JSON.stringify(sent[0]);
    expect(all).not.toContain(SECRET);
    expect(all).toContain("Today is December 29, 2026");
    const said = (sent[0].messages ?? sent[0].input) as { role: string; content: string | { type: string }[] }[];
    expect(said.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect((said[0].content as { type: string }[]).map((b) => b.type)).toEqual(ai === "claude" ? ["image", "text"] : ["input_image", "input_text"]);
    expect(JSON.stringify(sent[0].tools)).toContain("web_search");
  });

  it("turns tables, quotes and separators into lines the screen can show", async () => {
    const text = "### Rules\n\n| Section | Application |\n|---|---|\n| **1. How I Sell** | Start with the dishwasher area. |\n| **2. My Words:** | **Required:** a visit log. |\n\n---\n\n> **Frequency:** Weekly.\n> > Inspect the drains.\n\nFly | Size | Look\n:--- | :---: | ---:\nDrain fly | 1/8 in | fuzzy\nPhorid fly | | humpbacked\n\n***\n> 50 stations are too many | say so.\n- Brush the pipe.\n**Done.** -- really";
    const r = await talk.run(ask(ai, { text }), body());
    expect(r.text).toBe(
      "### Rules\n\n- **1. How I Sell:** Start with the dishwasher area.\n- **2. My Words:** **Required:** a visit log.\n\n**Frequency:** Weekly.\nInspect the drains.\n\n- **Drain fly:** Size: 1/8 in; Look: fuzzy\n- **Phorid fly:** Look: humpbacked\n\n> 50 stations are too many | say so.\n- Brush the pipe.\n**Done.** -- really",
    );
  });

  it("searches nothing when lookups are off, and is told to say so", async () => {
    await talk.run(ask(ai, { text: "From general knowledge." }), body({ web: false }));
    expect(sent[0]).not.toHaveProperty("tools");
    expect(JSON.stringify(sent[0])).toContain("WEB LOOKUPS ARE OFF");
  });

  it("brings updates only from pages that were found", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const item = { title: "New label rules", date: today, summary: "The agency changed a label.", why: "Tell customers.", url: "https://www.epa.gov/ipm/" };
    const text = `Here:\n\`\`\`json\n${JSON.stringify({ items: [item, { ...item, title: "Invented", url: "https://nowhere.example/x" }] })}\n\`\`\``;
    const r = await updates.run(ask(ai, { text, search: "pest news", cites: [0] }), updates.Body.parse({ today, region: "Detroit" }));
    expect(r.items).toEqual([{ ...item, url: FOUND[0].url, source: "epa.gov" }]);
    expect((await updates.run(ask(ai, { text: "I found nothing.", search: "pest news" }), updates.Body.parse({ today }))).items).toEqual([]);
  });
});

describe("Industry updates", () => {
  it("leave out what has no clear date, is old, lies in the future or comes twice, and put the newest first", () => {
    const now = new Date("2026-12-29T18:00:00Z");
    const item = (title: string, date: string, url: string) => ({ title, date, url, summary: "S", why: "W" });
    const found = ["a", "b", "c", "d", "e"].map((x) => ({ url: `https://www.site.example/${x}?ref=1` }));
    const kept = updates.keep([item("old", "2026-07-01", "https://site.example/a"), item("vague", "December", "https://site.example/b"), item("first", "2026-11-20", "https://site.example/c"), item("newest", "2026-12-28", "http://www.site.example/d/"), item("again", "2026-12-27", "https://site.example/d"), item("future", "2027-02-01", "https://site.example/e")], found, now);
    expect(kept.map((i) => [i.title, i.url, i.source])).toEqual([["newest", found[3].url, "site.example"], ["first", found[2].url, "site.example"]]);
  });
});

describe("Conversations on the device", () => {
  let k = 0;
  beforeEach(async () => {
    setDB(new StudioDB(`intel-${k++}`));
    await ensureSeeded();
  });
  const photo = (name: string) => ({ kind: "image" as const, name, mediaType: "image/jpeg", data: "AAAA", preview: "data:image/jpeg;base64,AAAA" });
  const keys = async () => (await db().meta.toCollection().primaryKeys()).filter((x) => x.startsWith("talk")).length;

  it("keep a question before it is sent, and give it back with its photo", async () => {
    const t = await addQuestion(null, "What is this?", [photo("a.jpg")]);
    expect((await getTalk(t.id))?.turns).toMatchObject([{ role: "user", text: "What is this?", attachments: [{ name: "a.jpg", kind: "image" }] }]);
    expect(await takeBack(t.id)).toEqual({ text: "What is this?", files: [photo("a.jpg")] });
    expect([await listTalks(), await keys()]).toEqual([[], 0]);
  });

  it("send the photos of the last two questions that had one, and only the names of older ones", async () => {
    let t = await addQuestion(null, "One", [photo("1.jpg")]);
    for (const [q, f] of [["Two", "2.jpg"], ["Three", "3.jpg"], ["And now?", ""]]) t = await addQuestion({ ...t, turns: [...t.turns, { id: `a-${q}`, role: "assistant", text: "Answer", at: "" }] }, q, f ? [photo(f)] : []);
    const out = await toSend(t.turns);
    expect(out.map((x) => x.attachments.length)).toEqual([0, 0, 1, 0, 1, 0, 0]);
    expect(out[0].text).toBe("One\n[Attached then, not shown again: 1.jpg]");
    await deleteTalk(t);
    expect(await keys()).toBe(0);
  });

  it("go along in a backup, and an older backup leaves them alone", async () => {
    const t = await addQuestion(null, "Kept", [photo("a.jpg")]);
    await db().meta.put({ key: "compose:pending:new", value: "private" });
    const file = await exportBackup();
    expect(file.data.research).toHaveLength(2);
    expect(JSON.stringify(file)).not.toContain("compose:pending");
    await importBackup({ ...file, data: { ...file.data, research: undefined } }, "replace");
    expect(await keys()).toBe(2);
    await deleteTalk(t);
    await importBackup({ ...file, data: { ...file.data, research: [...file.data.research, { id: "seeded_v3", value: "no" }] } }, "replace");
    expect((await getTalk(t.id))?.turns[0].text).toBe("Kept");
    expect((await db().meta.get("seeded_v3"))?.value).not.toBe("no");
  });
});

it("says that the account has no credit when OpenAI refuses for that reason", async () => {
  const say = "You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.";
  const fetch = (async () => new Response(JSON.stringify({ error: { message: say, type: "insufficient_quota", code: "insufficient_quota", param: null } }), { status: 429, headers: { "content-type": "application/json" } })) as typeof globalThis.fetch;
  const e = await new OpenAI({ apiKey: "sk-test", dangerouslyAllowBrowser: true, fetch, maxRetries: 0 }).responses.create({ model: "m", input: "x" }).catch((x: unknown) => x);
  expect(classify(e, "openai", OpenAI)).toMatchObject({ kind: "billing", message: expect.stringMatching(/credit/i) });
});

describe("A key that OpenAI refuses without letting the browser read why", () => {
  const key = "sk-refused";
  const refusing = (model: () => Response | Promise<Response>) => vi.fn(async (url: string | URL | Request) => (String(url instanceof Request ? url.url : url).includes("/models/") ? model() : Promise.reject(new TypeError("Failed to fetch"))));
  const no = () => new Response(JSON.stringify({ error: { message: "Incorrect API key provided.", type: "invalid_request_error", code: "invalid_api_key" } }), { status: 401, headers: { "content-type": "application/json" } });
  afterEach(() => vi.unstubAllGlobals());

  it("is called a refused key, when it is connected and when it stops working later", async () => {
    vi.stubGlobal("fetch", refusing(no));
    await expect(testKey("openai", key)).rejects.toMatchObject({ fault: { kind: "auth" } });
    const s = await getSettings();
    s.ai.use = "openai";
    setAccess(s, "openai", { key, consent: true });
    await expect(runDirect("/api/ai/talk", { turns: [{ role: "user", text: "x" }], web: false, today: "2026-12-29" }, s)).rejects.toMatchObject({ fault: { kind: "auth" } });
  }, 30_000);

  it("stays a lost connection when OpenAI can't be reached, and points to the credit when the key is fine", async () => {
    const gone = () => Promise.reject(new TypeError("Failed to fetch"));
    const there = () => new Response(JSON.stringify({ id: "m", object: "model" }), { status: 200, headers: { "content-type": "application/json" } });
    for (const [model, says] of [[gone, /connection to OpenAI dropped/], [there, /accepts your key/]] as const) {
      vi.stubGlobal("fetch", refusing(model));
      const lost = { fault: { kind: "network", message: expect.stringMatching(says) } };
      await expect(testKey("openai", key)).rejects.toMatchObject(lost);
      const s = await getSettings();
      s.ai.use = "openai";
      setAccess(s, "openai", { key, consent: true });
      await expect(runDirect("/api/ai/talk", { turns: [{ role: "user", text: "x" }], web: false, today: "2026-12-29" }, s)).rejects.toMatchObject(lost);
    }
  }, 30_000);
});

describe("A connection that dies while an answer is on its way", () => {
  const enc = new TextEncoder();
  const first = {
    claude: `event: message_start\ndata: {"type":"message_start","message":{"id":"m","type":"message","role":"assistant","model":"m","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":1,"output_tokens":0}}}\n\n`,
    openai: `event: response.created\ndata: {"type":"response.created","response":{"id":"r"}}\n\n`,
  };
  const ask = async (ai: "claude" | "openai", fetch: typeof globalThis.fetch) => {
    const rest = { apiKey: "test", dangerouslyAllowBrowser: true, maxRetries: 0, fetch };
    try {
      if (ai === "claude") await new Anthropic(rest).messages.stream({ model: "m", max_tokens: 5, messages: [{ role: "user", content: "x" }] }).finalMessage();
      else for await (const e of await new OpenAI(rest).responses.create({ model: "m", input: "x", stream: true })) void e;
    } catch (e) {
      return classify(e, ai, ai === "claude" ? Anthropic : OpenAI).kind;
    }
    return "answered";
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(["claude", "openai"] as const)("counts as dropped, so %s is asked again", async (ai) => {
    const broken = (async () => new Response(new ReadableStream({ start: (c) => (c.enqueue(enc.encode(first[ai])), void setTimeout(() => c.error(new TypeError("Load failed")), 5)) }), { headers: { "content-type": "text/event-stream" } })) as typeof fetch;
    expect(await ask(ai, broken)).toBe("network");
  });

  it.each(["claude", "openai"] as const)("is given up after two silent minutes with %s, and not while there are signs of life", async (ai) => {
    vi.useFakeTimers();
    let to!: ReadableStreamDefaultController<Uint8Array>;
    let closed = false;
    vi.stubGlobal("fetch", async () => new Response(new ReadableStream<Uint8Array>({ start: (c) => void (to = c).enqueue(enc.encode(first[ai])), cancel: () => void (closed = true) }), { headers: { "content-type": "text/event-stream" } }));
    let end: string | null = null;
    void ask(ai, patient).then((k) => (end = k));
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(100_000);
      to.enqueue(enc.encode(`event: ping\ndata: {"type":"ping"}\n\n`));
    }
    await vi.advanceTimersByTimeAsync(100_000);
    expect([end, closed]).toEqual([null, false]);
    await vi.advanceTimersByTimeAsync(25_000);
    expect([end, closed]).toEqual(["network", true]);
  });
});
