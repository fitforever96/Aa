import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDirect } from "@/lib/ai/direct";
import { GENERIC_STANDARD } from "@/lib/ai/standard";
import { db, ensureSeeded, importBackup, setDB, StudioDB } from "@/lib/db";
import { MASTER_MEMORY_ID } from "@/lib/memory";
import { decryptPack, encryptPack, WrongPasscodeError } from "@/lib/privatePack";
import { settings } from "./helpers";

/** The rep's master memory: loaded once on a device, then in every request that reads notes, plans or writes. All of it made up here. */

const NOTES = "Sample house rule: walk the dock first, then the grounds. Earlier job: Quartz Harbor Mills, 77 stations.";
const memory = { id: MASTER_MEMORY_ID, name: "Master memory", mime: "text/plain", size: NOTES.length, uploadedAt: "2026-12-29T00:00:00.000Z", text: NOTES, chunks: [], facts: [], extractionMethod: "text", notes: "" };

let sent: { system: { text: string }[] }[] = [];
beforeEach(async () => {
  sent = [];
  const d = new StudioDB(`memory-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "stop here" } }), { status: 400, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const ask = async () => {
  await runDirect("/api/ai/recommend", { facts: { site: "Sample warehouse" } }, { ...settings, ai: { ...settings.ai, apiKey: "sk-ant-sample" } }).catch(() => null);
  return sent.at(-1)!.system.map((s) => s.text).join("\n");
};

describe("The master memory", () => {
  it("reaches Claude once it is loaded, with the note that its earlier jobs are not content", async () => {
    expect(await ask()).toContain(GENERIC_STANDARD);
    await db().knowledge.put(memory as never);
    const system = await ask();
    expect(system).toContain(NOTES);
    expect(system).toMatch(/never carry one of them into this proposal/);
    expect(system).not.toContain(GENERIC_STANDARD);
  });

  it("is unlocked with the passcode, and only with the right one", async () => {
    const pack = await encryptPack(JSON.stringify({ format: "orkin-proposal-studio-backup", version: 1, data: { knowledge: [memory] } }), "SAMP-LEPA-SSCO-DE01", 1000);
    expect(JSON.stringify(pack)).not.toContain("walk the dock");
    await expect(decryptPack(pack, "WRON-GCOD-E000-0000")).rejects.toBeInstanceOf(WrongPasscodeError);
    await importBackup(await decryptPack(pack, "samp lepa ssco de01"), "merge");
    expect(await ask()).toContain(NOTES);
  });

  it("is part of every task that reads the rep's notes, plans, designs or writes", () => {
    for (const task of ["compose", "story", "write", "design", "reply", "recommend", "command"]) expect(readFileSync(`src/lib/ai/tasks/${task}.ts`, "utf8"), task).toMatch(/ctx\.memory/);
  });
});
