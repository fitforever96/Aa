import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { exportBackup, setDB, StudioDB } from "@/lib/db";
import { ensureSeeded } from "@/lib/db";
import { encryptPack } from "@/lib/privatePack";
import { again, answer, deskState, send, stopNow, takeBack } from "@/lib/residential/desk";
import * as documents from "@/lib/residential/documents";
import { deleteJob, getAccess, getFiles, getJob, listJobs, residentialDb, setAccess, titleOf, useDatabase, type Job } from "@/lib/residential/store";
import { piecesOf } from "@/lib/residential/text";

// Made-up documents: the real ones are private and never part of a test in this repository.
const pair = { master: "Made-up master", builder: "Made-up builder\nClosing contact line: Contact Test at Example." };
const f = "```";
const quote = (price: string) => [f, "A sample finding was reported.", "", `♦️ Sample Sealing - EX - $${price}`, "• Sample sealing", f].join("\n");
const CANARY = "commercial-canary-5521";

let answers: (string | Response | Error)[] = [];
let sent: { messages: { role: string; content: string }[]; system: string }[] = [];
let hold: Promise<void> | null = null;
beforeEach(async () => {
  const commercial = new StudioDB(`commercial-${Math.random()}`);
  setDB(commercial);
  await ensureSeeded(commercial);
  await commercial.meta.put({ key: "canary", value: CANARY });
  useDatabase(`residential-${Math.random()}`);
  await setAccess({ key: "sk-ant-test", model: "claude-test", checkedAt: "" });
  vi.spyOn(documents, "openDocuments").mockResolvedValue(pair);
  answers = [];
  sent = [];
  hold = null;
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    if (hold) await Promise.race([hold, new Promise((_r, no) => init.signal!.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError"))))]);
    const a = answers.shift()!;
    if (a instanceof Error) throw a;
    return a instanceof Response ? a : Response.json({ model: "claude-test", stop_reason: "end_turn", content: [{ type: "text", text: a }] });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const done = async () => {
  await vi.waitFor(() => expect(deskState().working).toBeNull(), { timeout: 4000 });
};
const ask = async (job: Job | null, text: string) => {
  const id = await send(job?.id ?? null, text, "auto");
  await done();
  return (await getJob(id))!;
};

describe("Residential jobs", () => {
  it("keeps a request before it is sent, and the reply with everything needed to go on", async () => {
    let go!: () => void;
    hold = new Promise((r) => (go = r));
    answers = [quote("500"), quote("650")];
    const id = await send(null, "NEW. EX $500, gaps reported.", "auto");
    expect((await getJob(id))!.turns).toMatchObject([{ role: "user", text: "NEW. EX $500, gaps reported." }]);
    await expect(send(null, "Another one", "auto")).rejects.toThrow(/still working/);
    go();
    await done();
    const job = await ask((await getJob(id))!, "Change EX to $650");
    expect(job.turns.map((t) => [t.role, t.kind, !!t.held])).toEqual([["user", undefined, false], ["assistant", "proposal", false], ["user", undefined, false], ["assistant", "proposal", false]]);
    expect(job.state.lastProposal).toContain("$650");
    expect(sent[1].messages).toHaveLength(3);
    expect(sent[1].system).toContain("Made-up master");
  });

  it("has a failed reply repaired once, and shows a second failure for review without using it", async () => {
    answers = [quote("500"), quote("550"), quote("500"), quote("550"), quote("560"), quote("500")];
    let job = await ask(null, "NEW. EX $500, gaps reported.");
    job = await ask(job, "Reword the summary");
    expect(job.turns.at(-1)).toMatchObject({ role: "assistant", held: undefined });
    expect(job.turns.at(-1)!.repaired!.join()).toMatch(/price/);
    const state = job.state;
    job = await ask(job, "Reword it once more");
    expect(job.turns.at(-1)!.held!.join()).toMatch(/price/);
    expect(job.state).toEqual(state);
    await again(job.id);
    expect((await getJob(job.id))!.turns.at(-1)).toMatchObject({ role: "assistant", text: quote("500"), held: undefined });
    expect((await getJob(job.id))!.turns).toHaveLength(6);
  });

  it("starts a job of its own with NEW, and a bare NEW takes over nothing but the last intake", async () => {
    answers = [quote("500"), quote("800"), quote("800")];
    const first = await ask(null, "NEW. EX $500, gaps at the blue house.");
    const second = await ask(first, "NEW. EX $800, gaps at the yellow house.");
    expect(second.id).not.toBe(first.id);
    expect(JSON.stringify(sent[1].messages)).not.toContain("blue");
    const third = await ask(second, "New");
    expect(third.id).not.toBe(second.id);
    expect(sent[2].messages).toEqual([{ role: "user", content: "NEW. EX $800, gaps at the yellow house." }]);
    expect(await listJobs()).toHaveLength(3);
    await expect(send(null, "New", "auto")).rejects.toThrow(/verified findings/);
  });

  it("gives a stopped or failed request back and leaves the job as it was", async () => {
    answers = [quote("500"), new TypeError("Failed to fetch"), Response.json({ error: { message: "Your credit balance is too low" } }, { status: 400 })];
    let job = await ask(null, "NEW. EX $500, gaps reported.");
    const state = job.state;
    job = await ask(job, "Reword the summary");
    expect(deskState().problem).toMatchObject({ jobId: job.id, kind: "network" });
    expect(job.state).toEqual(state);
    await answer(job.id);
    expect(deskState().problem).toMatchObject({ kind: "credit" });
    expect(await takeBack(job.id)).toEqual({ text: "Reword the summary", target: "auto", empty: false });
    expect((await getJob(job.id))!.turns).toHaveLength(2);
    hold = new Promise(() => {});
    const id = await send(null, "NEW. EX $900, gaps.", "auto");
    await vi.waitFor(() => expect(sent).toHaveLength(4));
    stopNow();
    await done();
    expect(deskState().problem?.kind).toBe("stopped");
    expect((await takeBack(id))?.empty).toBe(true);
    expect(await getJob(id)).toBeUndefined();
  });

  it("adds what follows a request without an accepted reply to it, so Claude gets both", async () => {
    answers = [new TypeError("Failed to fetch"), quote("500"), quote("550"), quote("560"), quote("650")];
    let job = await ask(null, "NEW. EX $500, gaps reported.");
    job = await ask(job, "The house is blue.");
    expect(job.turns.map((t) => t.text)).toEqual(["NEW. EX $500, gaps reported.\nThe house is blue.", quote("500")]);
    expect(sent.at(-1)!.messages).toEqual([{ role: "user", content: "NEW. EX $500, gaps reported.\nThe house is blue." }]);
    job = await ask(job, "Reword the summary");
    expect(job.turns.at(-1)!.held).toBeDefined();
    job = await ask(job, "And change EX to $650.");
    expect(job.turns).toHaveLength(4);
    expect(job.turns.at(-1)).toMatchObject({ text: quote("650"), held: undefined });
    expect(sent.at(-1)!.messages.at(-1)!.content).toBe("Reword the summary\nAnd change EX to $650.");
    // "NEW" is a job of its own, whatever is still open in this one.
    answers = [new TypeError("Failed to fetch"), quote("900")];
    job = await ask(job, "Shorter");
    const next = await ask(job, "NEW. EX $900, other house.");
    expect(next.id).not.toBe(job.id);
    expect((await getJob(job.id))!.turns.at(-1)).toMatchObject({ role: "user", text: "Shorter" });
  });

  it("goes by the job as it is stored, not as a screen last saw it", async () => {
    answers = [quote("500"), quote("650")];
    const job = await ask(null, "NEW. EX $500, gaps reported.");
    job.turns.length = 0; // what a screen might still show
    const after = await ask(job, "Change EX to $650");
    expect(after.turns).toHaveLength(4);
    expect(sent.at(-1)!.messages).toHaveLength(3);
  });

  it("answers nothing without internet, documents or key", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    let job = await ask(null, "NEW. EX $500, gaps reported.");
    expect(deskState().problem?.message).toMatch(/only with live Claude, so nothing was sent/);
    vi.stubGlobal("navigator", { onLine: true });
    await setAccess(null);
    await answer(job.id);
    expect(deskState().problem?.message).toMatch(/Connect Claude/);
    vi.mocked(documents.openDocuments).mockResolvedValue(null);
    await answer(job.id);
    expect(deskState().problem?.message).toMatch(/Unlock both documents/);
    job = (await getJob(job.id))!;
    expect(job.turns).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });

  it("does not bring back a job that was deleted while Claude was writing", async () => {
    let go!: () => void;
    hold = new Promise((r) => (go = r));
    answers = [quote("500")];
    const id = await send(null, "NEW. EX $500, gaps reported.", "auto");
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await deleteJob(id);
    go();
    await done();
    expect(await getJob(id)).toBeUndefined();
  });
});

describe("Residential and Commercial", () => {
  it("know nothing of each other", async () => {
    answers = [quote("500")];
    await ask(null, "NEW. EX $500, gaps at the residential-canary house.");
    expect(JSON.stringify(sent)).not.toContain(CANARY);
    const backup = JSON.stringify(await exportBackup());
    expect(backup).not.toContain("residential-canary");
    expect(backup).not.toContain("sk-ant-test");
    expect(residentialDb().name).not.toContain("commercial");
    expect((await getAccess())!.key).toBe("sk-ant-test");
  });
});

describe("The two documents", () => {
  const file = (name: string, text: string | Uint8Array) => new File([text as BlobPart], name);
  it("are only taken when both are the originals, also out of the ZIP they came in", async () => {
    await expect(documents.addDocuments([file("Master.docx", "a")])).rejects.toThrow(/exactly two/i);
    await expect(documents.addDocuments([file("Master.docx", "a"), file("Builder.docx", "b")])).rejects.toThrow(/do not match/i);
    const zip = zipSync({ "originals/Master.docx": strToU8("a"), "originals/Builder.docx": strToU8("b"), "agent/src/x.ts": strToU8("c"), "__MACOSX/._Master.docx": strToU8("d") });
    await expect(documents.addDocuments([file("package.zip", zip)])).rejects.toThrow(/do not match/i);
    expect(await getFiles()).toBeUndefined();
  });

  it("open with the access code only, and are not kept when they are not the originals", async () => {
    const pack = await encryptPack(JSON.stringify({ format: "residential-documents", files: [{ name: "a.docx", data: btoa("a") }, { name: "b.docx", data: btoa("b") }] }), "RIGHT-CODE1", 1000);
    vi.stubGlobal("fetch", async () => Response.json(pack));
    await expect(documents.unlockDocuments("WRONG-CODE1")).rejects.toThrow(/passcode/);
    await expect(documents.unlockDocuments("right code1")).rejects.toThrow(/do not match/i);
    expect(await getFiles()).toBeUndefined();
  });
});

describe("What is shown", () => {
  it("leaves the fence lines out and keeps every other character", () => {
    expect(piecesOf(quote("500"))).toEqual([{ document: true, text: quote("500").split("\n").slice(1, -1).join("\n") }]);
    expect(piecesOf(`${quote("500")}\n\n${quote("600")}`).map((p) => p.document)).toEqual([true, true]);
    expect(piecesOf("What is the price?")).toEqual([{ document: false, text: "What is the price?" }]);
  });
  it("names a job after its intake", () => {
    expect(titleOf("NEW. EX $500, gaps reported.")).toBe("EX $500, gaps reported.");
    expect(titleOf("BMS NEW. WR $420")).toBe("WR $420");
    expect(titleOf("New")).toBe("New");
  });
});
