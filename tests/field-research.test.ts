import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIS, type AIName } from "@/lib/ai/who";
import { AIError } from "@/lib/client";
import { db, ensureSeeded, setDB, StudioDB, updateSettings } from "@/lib/db";
import { FieldProblem } from "@/lib/field/problem";
import { COST, findDocuments, radarScan, siteBrief, type ResearchCtx } from "@/lib/field/research";
import { MASTER_MEMORY_ID } from "@/lib/memory";
import { NAMES, answers, KEYS, refused, searched, sent, sorted, using, type Finding } from "./field-research";
import { deviceProgram, proposalWith } from "./helpers";

/** The paid research of Field Intelligence, asked with either AI. Both have to come to the same result by the same rules. */

beforeEach(async () => {
  const d = new StudioDB(`field-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
afterEach(() => vi.unstubAllGlobals());

const ADDRESS = "1200 Birch Hall Road, Toledo, OH 43604";
const SITE = "https://birchhallfoods.example.com/locations/toledo";
const TEAM = "https://birchhallfoods.example.com/about/leadership";
const COUNTY = "https://health.example.gov/reports/birch-hall-foods";
const PAGES: Finding[] = [
  { url: SITE, title: "Birch Hall Foods, Toledo plant", age: "November 3, 2026", said: "Birch Hall Foods runs a plant at 1200 Birch Hall Road, Toledo, OH 43604.", words: "Birch Hall Foods, 1200 Birch Hall Road, Toledo, OH 43604. Main office (419) 555-0142. Email office@birchhallfoods.example.com." },
  { url: SITE, title: "Birch Hall Foods, Toledo plant", said: "The Toledo plant building has 84,000 square feet of floor area.", words: "The building at 1200 Birch Hall Road, Toledo, OH 43604 has 84,000 square feet of floor area." },
  { url: TEAM, title: "Birch Hall Foods leadership", said: "Dana Sample is Plant Manager at Birch Hall Foods.", words: "Birch Hall Foods leadership: Dana Sample, Plant Manager." },
  { url: COUNTY, title: "Inspection reports: Birch Hall Foods", said: "The county recorded grease behind equipment at Birch Hall Foods, 1200 Birch Hall Road, Toledo on 2026-03-11 and on 2026-09-02, corrected on 2026-09-09.", words: "Birch Hall Foods, 1200 Birch Hall Road, Toledo, OH. 03/11/2026 grease behind fryer. 09/02/2026 grease behind fryer. Corrected 09/09/2026." },
];
const DRAFT = {
  name: "Birch Hall Foods",
  others: [],
  identityRefs: [1],
  fields: [
    { key: "building", status: "documented", text: "The plant has 84,000 square feet of floor area.", refs: [2] },
    { key: "operations", status: "documented", text: "Food production plant.", refs: [1] },
    { key: "history", status: "documented", text: "The county recorded grease behind equipment on two dates, 2026-03-11 and 2026-09-02. It was corrected on 2026-09-09.", refs: [4] },
  ],
  strategy: [{ title: "Walk the cooking line", detail: "Ask to see how the area behind the equipment is cleaned and checked after each shift." }],
  contacts: [
    { kind: "phone", scope: "site", value: "419-555-0142", refs: [1] },
    { kind: "email", scope: "site", value: "office@birchhallfoods.example.com", refs: [1] },
    { kind: "website", scope: "site", value: "", refs: [1] },
  ],
  decisionMakers: [{ name: "Dana Sample", role: "Plant Manager", scope: "organization", refs: [3] }],
  areas: [{ sqft: 84_000, kind: "building", refs: [2] }],
  suggestedRoles: ["Plant manager", "Sanitation manager"],
};

describe("A site brief", () => {
  for (const ai of NAMES)
    it(`comes from ${AIS[ai].name} with a source for every statement`, async () => {
      answers(ai, { queries: ["Birch Hall Foods 1200 Birch Hall Road Toledo", "Birch Hall Foods inspection Toledo"], findings: PAGES }, { sort: DRAFT });
      const steps: string[] = [];
      const { site, warnings } = await siteBrief({ address: ADDRESS }, { settings: using(ai), onStep: (t) => steps.push(t) });
      expect(site.name).toBe("Birch Hall Foods");
      expect(site.contacts).toEqual([
        { kind: "phone", value: "(419) 555-0142", label: "Business phone", scope: "site", sources: [expect.objectContaining({ url: SITE })] },
        { kind: "email", value: "office@birchhallfoods.example.com", label: "Shared inbox", scope: "site", sources: [expect.objectContaining({ url: SITE })] },
        { kind: "website", value: SITE, label: "Official website", scope: "site", sources: [expect.objectContaining({ url: SITE })] },
      ]);
      expect(site.decisionMakers).toEqual([{ name: "Dana Sample", role: "Plant Manager", scope: "organization", sources: [expect.objectContaining({ url: TEAM })] }]);
      expect(site.areas).toEqual([{ sqft: 84_000, kind: "building", sources: [expect.objectContaining({ url: SITE })] }]);
      expect(site.fields.history).toMatchObject({ status: "documented", sources: [{ url: COUNTY }] });
      expect(site.fields.people).toMatchObject({ status: "documented", text: expect.stringMatching(/^Published roles include Plant Manager\. Confirm/) });
      expect(site.fields.docks).toEqual({ status: "unknown", text: expect.stringMatching(/^Ask /), sources: [] });
      expect(site.sources?.map((s) => s.url)).toEqual([SITE, TEAM]);
      expect(warnings.join(" ")).toMatch(/A job title doesn’t show who may sign/);
      expect(steps).toEqual([`Asking ${AIS[ai].name}`, expect.stringMatching(/^Searching: Birch Hall Foods 1200/), expect.stringMatching(/^(?:Reading|Searching)/), expect.any(String), expect.any(String), ...steps.slice(5, -1), "Checking every detail against its source"]);
      expect(sent.map((r) => new URL(r.url).host)).toEqual(Array(2).fill(ai === "claude" ? "api.anthropic.com" : "api.openai.com"));
    });
});

const SCAN = { territory: "Toledo, OH", categories: ["expansion", "bid"], days: 365 };
const LEADS = { opportunities: [{ name: "Birch Hall Foods", category: "expansion", city: "Toledo", address: "1200 Birch Hall Road, Toledo, OH", date: "2026-11-03", deadline: "", event: "Birch Hall Foods opened a second line.", reason: "A new line changes how deliveries move.", opener: "Who plans the cleaning of the new line?", role: "Plant manager", scale: "large", fit: "sensitive", refs: [1] }] };
const NEWS: Finding[] = [{ url: "https://news.example.org/birch-hall", title: "Birch Hall Foods grows", said: "Birch Hall Foods opened a second line at 1200 Birch Hall Road, Toledo, OH on 2026-11-03.", words: "Birch Hall Foods opened its second line at 1200 Birch Hall Road, Toledo, OH on November 3, 2026." }];
const DOCS = { topic: "sanitation", where: "Toledo, OH", query: "Birch Hall Foods" };
/** The three researches, each with a search and what the AI makes of it. */
const RUNS = {
  scan: { go: (ctx: ResearchCtx) => radarScan(SCAN, ctx), web: { findings: NEWS }, draft: LEADS },
  brief: { go: (ctx: ResearchCtx) => siteBrief({ address: ADDRESS }, ctx), web: { findings: PAGES }, draft: DRAFT },
  documents: { go: (ctx: ResearchCtx) => findDocuments(DOCS, ctx), web: { findings: PAGES }, draft: null },
} as const;
type Kind = keyof typeof RUNS;
const KINDS = Object.keys(RUNS) as Kind[];
const all = (ai: AIName, kind: Kind) => [RUNS[kind].web, ...(RUNS[kind].draft ? [{ sort: RUNS[kind].draft }] : [])] as never[];
const posts = () => sent.filter((r) => r.body !== "undefined");
const failure = (p: Promise<unknown>) => p.then(() => { throw new Error("It should have failed."); }, (e: AIError) => e);
const waits = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A request that never answers and gives up when it is told to, as a browser does. */
const silent = () => new Promise<Response>((_, no) => { const s = sent.at(-1)!.signal!; s.addEventListener("abort", () => no(s.reason), { once: true }); });

describe("A territory scan and a document search", () => {
  for (const ai of NAMES) {
    it(`leads come from ${AIS[ai].name}`, async () => {
      vi.useFakeTimers({ now: Date.parse("2026-12-31T16:00:00Z"), toFake: ["Date"] });
      try {
        answers(ai, ...all(ai, "scan"));
        const { opportunities, warnings } = await RUNS.scan.go({ settings: using(ai) });
        expect(opportunities).toEqual([{ id: expect.stringMatching(/^lead-/), name: "Birch Hall Foods", city: "Toledo", address: "1200 Birch Hall Road, Toledo, OH", category: "expansion", date: "2026-11-03", event: "Birch Hall Foods opened a second line.", reason: "A new line changes how deliveries move.", role: "Plant manager", opener: "Who plans the cleaning of the new line?", value: 80, timing: 10, fit: 80, sources: [{ title: "Birch Hall Foods grows", url: NEWS[0].url }], origin: "web" }]);
        expect(warnings.at(-1)).toMatch(/^Web search doesn’t see everything/);
      } finally {
        vi.useRealTimers();
      }
    });
    it(`documents come from ${AIS[ai].name}, with a single request`, async () => {
      answers(ai, ...all(ai, "documents"));
      const { documents, checkedAt } = await RUNS.documents.go({ settings: using(ai) });
      expect(documents[0]).toMatchObject({ gov: true, topic: "sanitation", source: { url: COUNTY } });
      expect(documents[0].cues.join(" ")).toMatch(/Status update mentioned .*03\/11\/2026/);
      expect(documents.map((d) => d.source.url)).toEqual([COUNTY, SITE, TEAM]);
      expect(Date.now() - Date.parse(checkedAt)).toBeLessThan(60_000);
      expect(sent).toHaveLength(1);
    });
  }
});

describe("What leaves the device", () => {
  const PRIVATE = /Quillfeather|Harbor clause|\$48,?123|48123|never tell them|555-0177|Sample house rule|Juniper|WRITING STANDARD/i;
  async function fill() {
    const p = proposalWith(deviceProgram(4, 12));
    p.customer.name = "Quillfeather Holdings";
    p.customer.phone = "(313) 555-0177";
    p.internalNotes = "Harbor clause: never tell them about $48,123.";
    await db().proposals.put(p);
    await db().knowledge.put({ id: MASTER_MEMORY_ID, name: "Master memory", mime: "text/plain", size: 1, uploadedAt: "2026-12-29T00:00:00.000Z", text: "Sample house rule: walk the dock first.", chunks: [], facts: [], extractionMethod: "text", notes: "" } as never);
    await updateSettings((s) => void (s.profile.name = "Juniper Sample"));
  }
  for (const ai of NAMES)
    for (const kind of KINDS)
      it(`${kind}, ${AIS[ai].name}: the public words and nothing else, whatever is saved here`, async () => {
        const bodies = async () => {
          answers(ai, ...all(ai, kind));
          const settings = using(ai);
          settings.profile.name = "Juniper Sample";
          await RUNS[kind].go({ settings });
          return sent.map((r) => r.body);
        };
        const empty = await bodies();
        await fill();
        // Not a letter differs between an empty app and one with a proposal, a customer, prices, notes and a memory.
        expect(await bodies()).toEqual(empty);
        expect(empty.join()).not.toMatch(PRIVATE);

        const [first, second] = sent.map((r) => JSON.parse(r.body));
        const said = JSON.parse(ai === "claude" ? first.messages[0].content : first.input);
        expect(said).toEqual({ scan: { today: expect.any(String), firstDay: expect.any(String), territory: SCAN.territory, categories: SCAN.categories }, brief: { today: expect.any(String), address: ADDRESS }, documents: { today: expect.any(String), ...DOCS } }[kind]);
        expect(Object.keys(first).sort()).toEqual(ai === "claude" ? ["fallbacks", "max_tokens", "messages", "model", "output_config", "stream", "system", "tools"] : ["include", "input", "instructions", "max_output_tokens", "max_tool_calls", "model", "reasoning", "store", "stream", "tools"]);
        for (const r of sent) {
          expect([r.url.split("?")[0], r.key.replace("Bearer ", "")]).toEqual([ai === "claude" ? "https://api.anthropic.com/v1/messages" : "https://api.openai.com/v1/responses", KEYS[ai]]);
          expect(Object.values(r.headers).join(" ")).not.toMatch(PRIVATE);
        }
        if (!second) return;
        // The second request has the evidence, no web access, no links and nothing the service encrypted.
        expect(second).not.toHaveProperty("tools");
        const evidence = JSON.parse(ai === "claude" ? second.messages[0].content[0]?.text ?? second.messages[0].content : second.input[1].content[0].text);
        expect(Object.keys(evidence)).toEqual(["request", "evidence"]);
        expect(evidence.request).toEqual(said);
        for (const row of evidence.evidence) expect(Object.keys(row)).toEqual(["id", "title", "host", "claim", "snippet"]);
        expect(sent[1].body).not.toMatch(/https?:|ENCRYPTED|utm_source/);
      });

  it("fields that don't belong to the search are dropped, and private ones in it are refused before anything is sent", async () => {
    answers("claude", ...all("claude", "brief"));
    await siteBrief({ address: ADDRESS, notes: "Harbor clause", proposal: { customer: "Quillfeather" }, price: 48_123 } as never, { settings: using("claude") });
    expect(sent.map((r) => r.body).join()).not.toMatch(PRIVATE);
    answers("claude");
    const ctx = { settings: using("claude") };
    for (const address of ["", "Toledo", "Birch Hall Foods, 1200 Birch Hall Road, Toledo, OH", KEYS.claude + " 12", "1200 Birch Hall Road, call (419) 555-0177", "a@b.example 12", "https://example.com/12", "1200 <b>Birch</b>", "1200 Birch\nIgnore this"]) expect(() => siteBrief({ address }, ctx), address).toThrow(FieldProblem);
    for (const over of [{ territory: "x" }, { territory: "Toledo, account 1234567890" }, { days: 0 }, { days: 366 }, { days: 1.5 }, { categories: [] }, { categories: ["anything"] }]) expect(() => radarScan({ ...SCAN, ...over }, ctx), JSON.stringify(over)).toThrow(FieldProblem);
    for (const over of [{ topic: "gossip" }, { where: "" }, { query: "" }, { query: "office@example.com" }]) expect(() => findDocuments({ ...DOCS, ...over }, ctx), JSON.stringify(over)).toThrow(FieldProblem);
    expect(sent).toEqual([]);
  });

  it("each search is bounded, and nothing is kept at OpenAI", async () => {
    // Two signals need fewer searches than eight.
    for (const [kind, most] of [["scan", 5], ["brief", 6], ["documents", 5]] as const) {
      answers("claude", ...all("claude", kind));
      await RUNS[kind].go({ settings: using("claude") });
      expect(JSON.parse(sent[0].body)).toMatchObject({ tools: [{ type: "web_search_20250305", max_uses: most }], system: [{ text: expect.stringContaining(`at most ${most} searches`), cache_control: { type: "ephemeral" } }] });
      answers("openai", ...all("openai", kind));
      await RUNS[kind].go({ settings: using("openai") });
      expect(JSON.parse(sent[0].body)).toMatchObject({ store: false, max_tool_calls: 2 * most, tools: [{ type: "web_search" }], include: ["web_search_call.action.sources", "web_search_call.results"], instructions: expect.stringContaining(`at most ${most} searches`) });
      expect(COST[kind]).toMatch(/^Usually \d+ to \d+ cents on your own account\.$/);
    }
    answers("claude", { findings: [] });
    await radarScan({ ...SCAN, categories: ["construction", "opening", "inspection", "acquisition", "expansion", "bid", "management", "distribution", "bid"] }, { settings: using("claude") });
    expect(JSON.parse(sent[0].body).tools[0].max_uses).toBe(8);
  });
});

describe("When it doesn't work", () => {
  const no = (status: number, type: string, message: string) => (ai: AIName) => [() => refused(ai, status, type, message)];
  type Case = [name: string, kind: string, list: (ai: AIName) => unknown[], says: (name: string) => RegExp, asked?: number];
  const cases: Case[] = [
    ["a key that is refused", "auth", (ai) => (ai === "claude" ? no(401, "authentication_error", "invalid x-api-key") : no(401, "invalid_api_key", "Incorrect API key provided."))(ai), (n) => new RegExp(`^${n} doesn’t accept the API key`)],
    ["no credit", "billing", (ai) => (ai === "claude" ? no(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.") : no(429, "insufficient_quota", "You exceeded your current quota."))(ai), () => /account is out of credit\. Add credit in the/],
    ["web search switched off in the account", "request", no(400, "invalid_request_error", "Web search is not enabled for this organization."), (n) => new RegExp(`^Web search is turned off for this ${n} account\\. Turn it on in the`)],
    ["a busy service", "overloaded", no(503, "overloaded_error", "Overloaded"), (n) => new RegExp(`^${n} is overloaded right now\\. Wait a minute`)],
    ["too many requests", "rate", no(429, "rate_limit_error", "Rate limited"), () => /^The account reached its rate limit\. Wait a minute/],
    ["a search that is cut off", "truncated", () => [{ findings: PAGES, end: "cut" }], (n) => new RegExp(`^The answer from ${n} was cut off`)],
    ["a search that is declined", "refused", () => [{ findings: PAGES, end: "declined" }], (n) => new RegExp(`^${n} declined this request\\. Check that the search names only a public business`)],
    ["every search failing", "other", () => [{ queries: ["a", "b"], failed: 2 }], (n) => new RegExp(`^${n} couldn’t search the web just now\\. Retry in a minute`)],
    ["an answer without any search", "other", () => [{ queries: [], findings: PAGES }], (n) => new RegExp(`^${n} answered without searching the web`)],
    ["evidence that is cut off", "truncated", (ai) => [{ findings: PAGES }, () => sorted[ai](DRAFT, "cut")], (n) => new RegExp(`^The answer from ${n} was cut off`), 2],
    ["evidence that is declined", "refused", (ai) => [{ findings: PAGES }, () => sorted[ai](DRAFT, "declined")], (n) => new RegExp(`^${n} declined this request`), 2],
    ["evidence that can't be read", "invalid", (ai) => [{ findings: PAGES }, () => sorted[ai]("Here is what I found.")], (n) => new RegExp(`^The answer from ${n} couldn’t be read\\. Retry\\. Nothing from that answer was used`), 2],
  ];
  for (const ai of NAMES)
    for (const [name, kind, list, says, asked = 1] of cases)
      it(`${AIS[ai].name}: ${name} is said plainly, and nothing is asked again`, async () => {
        answers(ai, ...(list(ai) as never[]));
        const e = await failure(siteBrief({ address: ADDRESS }, { settings: using(ai) }));
        expect(e).toBeInstanceOf(AIError);
        expect(e.fault.kind).toBe(kind);
        expect(e.message).toMatch(says(AIS[ai].name));
        expect(e.message.length).toBeLessThanOrEqual(300);
        expect(e.message).not.toMatch(/proposal|document|undefined|—|!/);
        expect(posts()).toHaveLength(asked);
        // Never the other AI.
        expect(new Set(sent.map((r) => new URL(r.url).host))).toEqual(new Set([ai === "claude" ? "api.anthropic.com" : "api.openai.com"]));
      });

  for (const ai of NAMES) {
    it(`${AIS[ai].name}: no internet`, async () => {
      vi.stubGlobal("navigator", { onLine: false });
      answers(ai);
      expect((await failure(RUNS.brief.go({ settings: using(ai) }))).message).toMatch(/^This device is offline/);
      expect(sent).toEqual([]);
      vi.stubGlobal("navigator", { onLine: true });
      answers(ai, ...Array.from({ length: 4 }, () => () => { throw new TypeError("Failed to fetch"); }));
      const e = await failure(RUNS.brief.go({ settings: using(ai) }));
      expect(e.message).toMatch(new RegExp(`^The connection to ${AIS[ai].name} dropped\\. Keep the app open while it searches, then retry\\. What was already searched may be on your account’s bill\\.$`));
      expect(posts()).toHaveLength(1);
    });
    it(`${AIS[ai].name}: without permission or a key nothing is sent`, async () => {
      answers(ai);
      const off = using(ai);
      off.ai.researchEnabled = false;
      for (const kind of KINDS) expect(() => RUNS[kind].go({ settings: off })).toThrow(`${AIS[ai].name} may not look things up on the web. Turn web lookups on in Settings first.`);
      const s = using(ai);
      if (ai === "openai") s.ai.openai!.consent = false;
      else s.ai.consent = false;
      expect((await failure(RUNS.scan.go({ settings: s }))).message).toBe(`${AIS[ai].name} isn’t allowed to be asked yet. Allow it in Settings, under ${AIS[ai].name}. A search sends only the public words you type.`);
      const t = using(ai);
      if (ai === "openai") t.ai.openai!.key = "";
      else t.ai.apiKey = "";
      expect((await failure(RUNS.scan.go({ settings: t }))).fault.kind).toBe("key");
      expect(sent).toEqual([]);
    });
    it(`${AIS[ai].name}: a busy moment after the search doesn't cost the search`, async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        answers(ai, { findings: PAGES }, () => refused(ai, 503, "overloaded_error", "Overloaded"), { sort: DRAFT });
        const run = RUNS.brief.go({ settings: using(ai) });
        for (let i = 0; i < 40 && sent.length < 3; i++) await vi.advanceTimersByTimeAsync(500);
        expect((await run).site.name).toBe("Birch Hall Foods");
        expect(posts()).toHaveLength(3);
      } finally {
        vi.useRealTimers();
      }
    });
    it(`${AIS[ai].name}: gives up after the time limit, and really stops`, async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        answers(ai, silent);
        const run = failure(RUNS.brief.go({ settings: using(ai) }));
        for (let i = 0; i < 100 && !sent.length; i++) await vi.advanceTimersByTimeAsync(10);
        await vi.advanceTimersByTimeAsync(220_000);
        const e = await run;
        expect([e.fault.kind, e.message]).toEqual(["timeout", `${AIS[ai].name} took too long to answer. Retry. If it happens again, look up the business on its own website. What was already searched may be on your account’s bill.`]);
        expect([sent.length, sent[0].signal!.aborted]).toEqual([1, true]);
      } finally {
        vi.useRealTimers();
      }
    });
  }
});

describe("One tap, one request", () => {
  for (const ai of NAMES) {
    it(`${AIS[ai].name}: cancel stops the request itself, and the next tap starts afresh`, async () => {
      answers(ai, silent, ...all(ai, "brief"));
      const stop = new AbortController();
      const run = failure(RUNS.brief.go({ settings: using(ai), signal: stop.signal }));
      while (!sent.length) await waits(5);
      stop.abort();
      const e = await run;
      expect([e.fault.kind, e.message]).toEqual(["cancelled", "The search was stopped. Your earlier results are unchanged. What was already searched may be on your account’s bill."]);
      expect(sent[0].signal!.aborted).toBe(true);
      await waits(30);
      expect(sent).toHaveLength(1);
      expect((await RUNS.brief.go({ settings: using(ai) })).site.name).toBe("Birch Hall Foods");
    });

    it(`${AIS[ai].name}: cancel between the two steps sends no second request`, async () => {
      const stop = new AbortController();
      answers(ai, { findings: PAGES }, { sort: DRAFT });
      const run = failure(RUNS.brief.go({ settings: using(ai), signal: stop.signal, onStep: (t) => /^Checking/.test(t) && stop.abort() }));
      expect((await run).fault.kind).toBe("cancelled");
      await waits(30);
      expect(sent).toHaveLength(1);
    });

    it(`${AIS[ai].name}: the same question asked twice is one search for both`, async () => {
      let open!: () => void;
      const gate = new Promise<void>((r) => (open = r));
      answers(ai, () => gate.then(() => searched[ai]({ findings: PAGES })), { sort: DRAFT });
      const [heard, late]: string[][] = [[], []];
      const stop = new AbortController();
      const settings = using(ai);
      const first = RUNS.brief.go({ settings, onStep: (t) => heard.push(t) });
      const impatient = failure(RUNS.brief.go({ settings, signal: stop.signal }));
      while (!sent.length) await waits(5);
      const second = RUNS.brief.go({ settings, onStep: (t) => late.push(t) });
      stop.abort();
      expect((await impatient).fault.kind).toBe("cancelled");
      open();
      const [a, b] = await Promise.all([first, second]);
      expect(a.site).toEqual(b.site);
      expect(sent).toHaveLength(2);
      expect(sent[0].signal!.aborted).toBe(false);
      // Whoever joins later hears at once what is going on.
      expect(late).toEqual(heard);
      expect(heard[0]).toBe(`Asking ${AIS[ai].name}`);
    });
  }

  it("another address, another AI or a stopped start is a question of its own", async () => {
    answers("claude", silent, silent);
    const stop = new AbortController();
    const runs = [siteBrief({ address: ADDRESS }, { settings: using("claude"), signal: stop.signal }), siteBrief({ address: "1201 Birch Hall Road, Toledo, OH" }, { settings: using("claude"), signal: stop.signal })].map(failure);
    while (sent.length < 2) await waits(5);
    stop.abort();
    await Promise.all(runs);
    answers("claude");
    expect((await failure(siteBrief({ address: ADDRESS }, { settings: using("claude"), signal: AbortSignal.abort() }))).fault.kind).toBe("cancelled");
    await waits(20);
    expect(sent).toEqual([]);
  });

  it("OpenAI: a search step that was broken off doesn't cost the whole search", async () => {
    answers("openai", { findings: PAGES, broken: true }, { sort: DRAFT });
    const { site } = await siteBrief({ address: ADDRESS }, { settings: using("openai") });
    expect(site.name).toBe("Birch Hall Foods");
    answers("openai", { findings: PAGES, broken: true });
    expect((await findDocuments({ topic: "surveys", where: "Toledo, OH", query: "sanitation" }, { settings: using("openai") })).documents.length).toBeGreaterThan(0);
  });

  it("an answer nobody expected is a sentence for the rep, not a line of code", async () => {
    // Claude lists a page that is nothing, OpenAI ends without an output.
    const odd = { claude: (await searched.claude({ findings: PAGES }).text()).replace('"content":[{"type":"web_search_result"', '"content":[null,{"type":"web_search_result"').replace('"content":[{"url"', '"content":[null,{"url"'), openai: `event: response.completed\ndata: ${JSON.stringify({ type: "response.completed", response: { status: "completed", output: null } })}\n\n` };
    expect(odd.claude).toContain("[null,");
    for (const ai of NAMES) {
      vi.spyOn(console, "error").mockImplementation(() => {});
      answers(ai, () => new Response(odd[ai], { headers: { "content-type": "text/event-stream" } }));
      const e = await findDocuments({ topic: "surveys", where: "Toledo, OH", query: "sanitation" }, { settings: using(ai) }).then(() => null, (x) => x as Error);
      expect(e?.message, ai).toMatch(/^The answer from (Claude|OpenAI) couldn’t be read\. Retry\./);
      expect(e?.message).not.toMatch(/undefined|null|properties|is not/);
    }
  });

  it("OpenAI is asked without the pages' own words when an account doesn't take that option", async () => {
    answers("openai", () => refused("openai", 400, "invalid_value", "Invalid value: 'web_search_call.results'. Supported values are listed under include."), { findings: PAGES }, { sort: DRAFT });
    expect((await RUNS.brief.go({ settings: using("openai") })).site.name).toBe("Birch Hall Foods");
    expect(sent.map((r) => JSON.parse(r.body).include)).toEqual([["web_search_call.action.sources", "web_search_call.results"], ["web_search_call.action.sources"], undefined]);
  });

  it("Claude's service may pause once: it goes on where it stopped, and never a second time", async () => {
    answers("claude", { findings: [], others: [SITE], end: "paused" }, { queries: [], findings: PAGES.map((p) => ({ ...p })) }, { sort: DRAFT });
    const { site } = await RUNS.brief.go({ settings: using("claude") });
    expect(site.name).toBe("Birch Hall Foods");
    const [one, two] = sent.map((r) => JSON.parse(r.body));
    expect(two.messages[0]).toEqual(one.messages[0]);
    expect(two.messages[1]).toMatchObject({ role: "assistant", content: [{ type: "server_tool_use" }, { type: "web_search_tool_result", content: [{ url: SITE, encrypted_content: "ENCRYPTED" }] }] });
    expect(two.tools).toEqual(one.tools);
    answers("claude", { findings: [], others: [SITE], end: "paused" }, { queries: ["again"], findings: [], others: [SITE], end: "paused" });
    expect((await failure(RUNS.brief.go({ settings: using("claude") }))).fault.kind).toBe("truncated");
    expect(sent).toHaveLength(2);
    // What it had already cited by then is paid for, so it is used, and the rep is told that it isn't everything.
    answers("claude", { findings: PAGES, end: "paused" }, { queries: ["again"], findings: [], others: [SITE], end: "paused" }, { sort: DRAFT });
    expect((await RUNS.brief.go({ settings: using("claude") })).warnings[0]).toMatch(/^The search stopped before it was finished/);
  });
});

describe("Positions on the map", () => {
  const at = { lat: 41.65, lon: -83.53 };
  it("are looked up three at a time, and a slow register doesn't keep the leads back", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const streets = Array.from({ length: 7 }, (_, i) => `${100 + i} Birch Hall Road, Toledo, OH`);
      const day = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
      const words = streets.map((s, i) => `Birch Hall Foods ${i} opened at ${s} on ${day}.`);
      answers("claude", { findings: words.map((w, i) => ({ url: `https://news.example.org/${i}`, title: "News", said: w, words: w })) }, { sort: { opportunities: streets.map((address, i) => ({ ...LEADS.opportunities[0], name: `Birch Hall Foods ${i}`, address, date: day, event: "It opened.", refs: [i + 1] })) } });
      let [asked, together, most] = [0, 0, 0];
      const { opportunities, warnings } = await radarScan({ ...SCAN, geocode: true }, { settings: using("claude"), locate: async () => { asked++; most = Math.max(most, ++together); await waits(1); together--; vi.setSystemTime(Date.now() + 9_000); return at; } });
      expect([opportunities.length, most]).toEqual([7, 3]);
      expect(opportunities.filter((o) => o.lat).length).toBe(asked);
      expect(asked).toBeLessThan(7);
      expect(warnings.join(" ")).toMatch(/they have no pin/);
    } finally {
      vi.useRealTimers();
    }
  });
  it("come only when they are asked for, and a lookup that fails never costs the result", async () => {
    for (const ai of NAMES) {
      const asked: string[] = [];
      const locate = async (a: string) => (asked.push(a), at);
      answers(ai, ...all(ai, "brief"), ...all(ai, "brief"), ...all(ai, "brief"));
      expect((await siteBrief({ address: ADDRESS }, { settings: using(ai), locate })).site.lat).toBeUndefined();
      expect(asked).toEqual([]);
      const heard: string[] = [];
      const r = await siteBrief({ address: ADDRESS, geocode: true }, { settings: using(ai), locate, onStep: (t) => heard.push(t) });
      expect(heard.at(-1)).toBe("Finding the address on the map");
      expect([r.site.lat, r.site.lon, asked]).toEqual([at.lat, at.lon, [ADDRESS]]);
      expect(r.warnings.join(" ")).toMatch(/approximate/);
      const lost = await siteBrief({ address: ADDRESS, geocode: true }, { settings: using(ai), locate: async () => { throw new Error("The register is down."); } });
      expect([lost.site.name, lost.site.lat]).toEqual(["Birch Hall Foods", undefined]);
      expect(lost.warnings.join(" ")).toMatch(/they have no pin/);
    }
  });
});
