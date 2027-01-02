import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { research, type AICtx } from "@/lib/ai/engine";
import { Body, run } from "@/lib/ai/tasks/talk";
import { setAccess } from "@/lib/ai/who";
import { db, ensureSeeded, getSettings, setDB, StudioDB } from "@/lib/db";
import { addQuestion, answerLast, getTalk, takeBack, toSend, type Talk } from "@/lib/intel/talks";
import { planQuestion, SPECIALISTS } from "@/lib/intel/specialists";
import { MASTER_MEMORY_ID } from "@/lib/memory";

// Keep the real consent, storage, agent selection and task code. Stub the final provider boundary.
vi.mock("@/lib/ai/engine", async (original) => ({
  ...(await original<typeof import("@/lib/ai/engine")>()),
  research: vi.fn(),
}));
const lookup = vi.mocked(research);
const standard = "Test standard. Make a distinction between a report and a finding.";
const prepared = "A customer report is separate from an inspection finding.\nPROPOSAL NOTE: Reported activity.";
const controller = () => new AbortController().signal;
const send = (t: Talk) => answerLast(t.id, controller(), () => {});
let serial = 0;
beforeEach(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("No network during tests");
    }),
  );
  lookup.mockReset().mockResolvedValue({ text: prepared, answer: prepared, cited: [], searches: 0, sources: [] });
  setDB(new StudioDB("specialists-" + ++serial));
  await ensureSeeded();
  await db().knowledge.put({
    id: MASTER_MEMORY_ID,
    name: "Example",
    text: standard,
    mime: "text/plain",
    size: standard.length,
    uploadedAt: new Date().toISOString(),
    extractionMethod: "plain_text",
    notes: "",
    facts: [],
    chunks: [],
  });
});
afterEach(async () => {
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  await db().delete();
});
async function select(ai: "claude" | "openai", consent = true) {
  const s = await getSettings();
  s.ai.use = ai;
  s.ai.researchEnabled = true;
  setAccess(s, ai, { key: "fixture", consent });
  await db().settings.put(s);
}
describe.each(["claude", "openai"] as const)("Direct %s", (ai) => {
  it("sends the selected role only, retaining the original general assistant", async () => {
    await select(ai);
    const prompts = new Set<string>();
    for (const role of [...SPECIALISTS, undefined]) {
      const talk = await addQuestion(null, "Please help", [], "private-proposal-id", role);
      expect(await send(talk)).toBe(true);
      const [c, prompt, said, , options] = lookup.mock.calls.at(-1)!;
      expect(c.ai).toBe(ai);
      expect(JSON.stringify(said)).not.toContain("private-proposal-id");
      expect(prompt.includes(standard)).toBe(role === "memory");
      expect(c.memoryKind).toBe(role === "memory" ? "master" : "generic");
      expect(options?.web).toBe(role !== "memory");
      const turns = (await getTalk(talk.id))!.turns;
      expect(turns.map((t) => t.specialist)).toEqual([role, role]);
      expect(!!turns[1].note).toBe(role !== "memory" && role !== "trainer");
      prompts.add(prompt);
    }
    expect(prompts.size).toBe(6);
  });
  it("requires existing provider permission and can retry the same saved choice", async () => {
    await select(ai, false);
    const talk = await addQuestion(null, "Review the scope", [], null, "scope");
    await expect(send(talk)).rejects.toMatchObject({ fault: { kind: "consent" } });
    expect(lookup).not.toHaveBeenCalled();
    await select(ai);
    await send(talk);
    expect(lookup.mock.calls[0][1]).toContain("Scope of Service Creator");
  });
});
it("does not send a generic standard as master memory when missing", async () => {
  await select("claude");
  await db().knowledge.delete(MASTER_MEMORY_ID);
  const talk = await addQuestion(null, "Which rule applies?", [], null, "memory");
  await expect(send(talk)).rejects.toThrow(/load or unlock/);
  expect(lookup).not.toHaveBeenCalled();
  expect(await takeBack(talk.id)).toEqual({ text: "Which rule applies?", files: [], specialist: "memory" });
});
it("keeps memory questions, files and answers out of later web research", async () => {
  await select("openai");
  const t = await addQuestion(null, "A dock proposal", [], null, "scope");
  await send(t);
  const m = await addQuestion(
    (await getTalk(t.id))!,
    "Private question",
    [{ name: "private.jpg", data: "AAAA", kind: "image", mediaType: "image/jpeg" }],
    null,
    "memory",
  );
  expect((await toSend(m.turns))[0].text).toBe("A dock proposal");
  await send(m);
  const g = await addQuestion((await getTalk(t.id))!, "Check the species", []);
  const outbound = await toSend(g.turns);
  expect(outbound.map((t) => t.role)).toEqual(["user", "assistant", "user"]);
  expect(JSON.stringify(outbound)).not.toContain("private");
});
it("rejects invented roles and prevents server lookups without existing access controls", async () => {
  const data = { specialist: "memory", web: true, today: "today", turns: [{ role: "user", text: "My standard?" }] };
  expect(Body.safeParse({ ...data, specialist: "unsupported" }).success).toBe(false);
  const ctx = { provider: "server", memory: standard, memoryKind: "master", model: "fixture" } as AICtx;
  await expect(run(ctx, Body.parse(data))).rejects.toThrow(/passcode/);
  expect(lookup).not.toHaveBeenCalled();
  await run({ ...ctx, privateConsultation: true }, Body.parse(data));
  expect(lookup.mock.calls[0][1]).toContain(standard);
  expect(lookup.mock.calls[0][4]?.web).toBe(false);
});
it("lets Stop restore the unsent question in its original role", async () => {
  await select("openai");
  const t = await addQuestion(null, "Practice this objection", [], null, "trainer");
  const stop = new AbortController();
  stop.abort();
  await expect(answerLast(t.id, stop.signal, () => {})).rejects.toMatchObject({ name: "AbortError" });
  expect(lookup).not.toHaveBeenCalled();
  expect((await takeBack(t.id))?.specialist).toBe("trainer");
});

describe.each(["claude", "openai"] as const)("One Pest Intelligence assistant with %s", (ai) => {
  it("combines a photo, objection and scope in one reply and follows up in the same chat", async () => {
    await select(ai);
    const first = await addQuestion(null, "Write a scope and help me respond to a price objection.",
      [{ name: "sample.jpg", kind: "image", mediaType: "image/jpeg", data: "AAAA" }], null, "auto");
    const skills = ["sales", "scope", "entomologist"];
    expect(first.turns[0].skills).toEqual(skills);
    await send(first);
    expect(lookup).toHaveBeenCalledTimes(1);
    const [ctx, prompt, , , options] = lookup.mock.calls[0];
    expect(ctx.ai).toBe(ai);
    expect(prompt).toContain("sales, scope writing, identification");
    expect(prompt).toContain("one coherent answer");
    expect(prompt).not.toContain(standard);
    expect(options?.web).toBe(true);
    const log = (await getTalk(first.id))!;
    expect(log.turns[1].skills).toEqual(skills);
    const next = await addQuestion(log, "Make it shorter and coach me on how to present it.", [], null, "auto");
    expect(next.turns.at(-1)?.skills).toEqual(["sales", "trainer", "scope", "entomologist"]);
    await send(next);
    expect(lookup).toHaveBeenCalledTimes(2);
    const history = lookup.mock.calls[1][2];
    if (!Array.isArray(history)) throw new Error("Expected a conversation");
    expect(history.map((turn) => turn.role)).toEqual(["user", "assistant", "user"]);
    expect((await getTalk(first.id))!.turns).toHaveLength(4);
  });

  it("can apply all five capabilities, continue in private and return to general research", async () => {
    await select(ai);
    const start = await addQuestion(null, "Identify this beetle, draft a scope under our proposal rules, and coach me on price objections.",
      [{ name: "private.jpg", kind: "image", mediaType: "image/jpeg", data: "AAAA" }], null, "auto");
    expect(start.turns[0].skills).toEqual(SPECIALISTS);
    await send(start);
    expect(lookup).toHaveBeenCalledTimes(1);
    const [ctx, prompt, , , options] = lookup.mock.calls[0];
    expect(ctx.ai).toBe(ai);
    expect(prompt).toContain(standard);
    expect(options?.web).toBe(false);
    expect((await getTalk(start.id))!.turns[1].note).toBeUndefined();
    const follow = await addQuestion((await getTalk(start.id))!, "Can you rewrite that for my buyer?", [], null, "auto");
    expect(follow.turns.at(-1)?.skills).toContain("memory");
    await send(follow);
    expect(lookup.mock.calls[1][4]?.web).toBe(false);
    expect(lookup.mock.calls[1][2]).toHaveLength(3);
    const publicTurn = await addQuestion((await getTalk(start.id))!, "Search for the latest news about ants.", [], null, "auto");
    await send(publicTurn);
    const [publicCtx, publicPrompt, publicTurns, , publicOptions] = lookup.mock.calls[2];
    expect(publicCtx.memory).toBe("");
    expect(publicPrompt).not.toContain(standard);
    expect(publicTurns).toEqual([{ role: "user", content: "Search for the latest news about ants." }]);
    expect(publicOptions?.web).toBe(true);
    expect((await getTalk(start.id))!.turns).toHaveLength(6);
  });
});

it("recognizes follow-ups without reading prompts from the answer, customer files or an unrelated topic", () => {
  const conversation: Talk["turns"] = [
    { id: "one", role: "user", text: "Practice a price objection", specialist: "trainer", at: "" },
    { id: "two", role: "assistant", text: "Look at Master Memory", at: "" },
  ];
  expect(planQuestion("What makes coverage most important to you today?", conversation)).not.toContain("memory");
  expect(planQuestion("We include monthly checks.", conversation)).toContain("trainer");
  expect(planQuestion("New topic. What kind of ant is it?", conversation)).toEqual(["entomologist"]);
  expect(planQuestion("Draft a scope without using Master Memory.")).toEqual(["scope"]);
  expect(planQuestion("Don't use our proposal standard for this.")).not.toContain("memory");
  expect(planQuestion("What do you remember about this account?")).not.toContain("memory");
  expect(planQuestion("", [], true)).toEqual(["entomologist"]);
});

it("keeps a full local history while limiting provider context to the recent exchange window", async () => {
  await select("openai");
  let t: Talk | null = null;
  for (let i = 0; i < 17; i++) {
    const q: Talk = await addQuestion(t, "Question " + i, [], null, "auto");
    await send(q);
    t = (await getTalk(q.id))!;
  }
  expect(t!.turns).toHaveLength(34);
  expect(t!.turns[0].text).toBe("Question 0");
  const latest = lookup.mock.calls.at(-1)![2];
  if (!Array.isArray(latest)) throw new Error("Expected a conversation");
  expect(latest).toHaveLength(29);
  expect(latest[0].content).toBe("Question 2");
  expect(latest.at(-1)?.content).toBe("Question 16");
});

it("does not send a missing standard, open private server access or accept unknown skills", async () => {
  await select("claude");
  await db().knowledge.delete(MASTER_MEMORY_ID);
  const t = await addQuestion(null, "Check this scope against Master Memory.", [], null, "auto");
  await expect(send(t)).rejects.toThrow(/load or unlock/);
  const req = { turns: [{ role: "user", text: "Check my standard" }], web: true, today: "today", specialist: "auto" };
  expect(Body.safeParse({ ...req, skills: ["untrusted"] }).success).toBe(false);
  const ctx = { provider: "server", memory: standard, memoryKind: "master", model: "fixture" } as AICtx;
  const body = Body.parse({ ...req, skills: ["scope", "memory"] });
  await expect(run(ctx, body)).rejects.toThrow(/passcode/);
  expect(lookup).not.toHaveBeenCalled();
  await run({ ...ctx, privateConsultation: true }, body);
  expect(lookup.mock.calls[0][4]?.web).toBe(false);
});
