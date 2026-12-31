import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureSeeded, exportBackup, importBackup, StudioDB } from "@/lib/db";
import { FieldProblem } from "@/lib/field/host";
import { askCompanion, changeFieldOwn, companion, companionAddress, companionStatus, fieldOwn, fieldSetup, FIELD_OWN } from "@/lib/field/setup";
import { SHELF_LIMIT } from "@/lib/field/shelves";
import { shelf } from "@/lib/field/store";

/** What Field Intelligence keeps on the device, in and out of a backup. Every name is made up. */

let d: StudioDB;
const fresh = async () => {
  const x = new StudioDB(`field-store-${Math.random()}`);
  await ensureSeeded(x);
  return x;
};
beforeEach(async () => void (d = await fresh()));
const get = async (key: "saved" | "watch" | "seen" | "prefs" | "scan", from = d) => ((await shelf({ op: "get", key }, from)) as { value: unknown }).value;
const set = (key: "saved" | "watch" | "seen" | "prefs" | "scan", value: unknown, into = d) => shelf({ op: "set", key, value }, into);
const lead = (id: string, name = id) => ({ id, name, category: "facility" });
const passed = async (from: StudioDB) => JSON.parse(JSON.stringify(await exportBackup(from)));

describe("the shelves", () => {
  it("give back what was put there, as plain data, and nothing when there is nothing", async () => {
    expect(await get("saved")).toBeNull();
    expect(await set("saved", [lead("a"), { ...lead("b"), gone: undefined }])).toEqual({ ok: true });
    expect(await get("saved")).toEqual([lead("a"), lead("b")]);
    await set("saved", null);
    expect(await get("saved")).toBeNull();
    expect(await d.meta.where("key").startsWith("field:").count()).toBe(0);
  });

  it("have a limit, and what was there before stays", async () => {
    await set("scan", { at: "2026-12-31", leads: [lead("a")] });
    const round: Record<string, unknown> = {};
    round.self = round;
    for (const much of ["x".repeat(SHELF_LIMIT), round]) await expect(set("scan", much)).rejects.toThrow(FieldProblem);
    expect(await get("scan")).toEqual({ at: "2026-12-31", leads: [lead("a")] });
  });

  it("live in the table there is, with the version of the database there is", async () => {
    await set("prefs", { view: "field" });
    expect(d.verno).toBe(1);
    expect(d.tables.map((t) => t.name).sort()).toEqual(["assets", "assumptionVersions", "capabilities", "customers", "equipment", "historical", "knowledge", "meta", "proposals", "settings", "versions"]);
  });
});

describe("a backup", () => {
  it("brings everything to a new device", async () => {
    await set("saved", [lead("a")]);
    await set("watch", { "SAM-1": { until: "2027-02-01" } });
    await set("prefs", { view: "field" });
    const there = await fresh();
    await importBackup(await passed(d), "merge", there);
    expect([await get("saved", there), await get("watch", there), await get("prefs", there), await get("scan", there)]).toEqual([[lead("a")], { "SAM-1": { until: "2027-02-01" } }, { view: "field" }, null]);
  });

  it("added to what is here keeps what is here and adds what is missing", async () => {
    const other = await fresh();
    await set("saved", [lead("b", "Old name"), lead("c")], other);
    await set("watch", { items: [lead("w1"), lead("w2")], sorted: "date" }, other);
    await set("seen", ["r1", "r2"], other);
    await set("prefs", { view: "radar", days: 30 }, other);
    await set("scan", { at: "2026-10-01", leads: [lead("old")] }, other);
    await set("saved", [lead("a"), lead("b", "New name")]);
    await set("watch", { items: [lead("w1", "Mine")], sorted: "name" });
    await set("seen", ["r2", "r3"]);
    await set("prefs", { view: "field" });
    await set("scan", { at: "2026-12-31", leads: [lead("new")] });
    await importBackup(await passed(other), "merge", d);
    expect(await get("saved")).toEqual([lead("a"), lead("b", "New name"), lead("c")]);
    expect(await get("watch")).toEqual({ items: [lead("w1", "Mine"), lead("w2")], sorted: "name" });
    expect(await get("seen")).toEqual(["r2", "r3", "r1"]);
    expect(await get("prefs")).toEqual({ view: "field" });
    expect(await get("scan")).toEqual({ at: "2026-12-31", leads: [lead("new")] });
  });

  it("in place of what is here leaves only what it holds", async () => {
    const other = await fresh();
    await set("saved", [lead("b")], other);
    await set("saved", [lead("a")]);
    await set("watch", ["w"]);
    await importBackup(await passed(other), "replace", d);
    expect([await get("saved"), await get("watch")]).toEqual([[lead("b")], null]);
  });

  it("from before there was Field Intelligence leaves it alone, also when it replaces everything", async () => {
    await set("saved", [lead("a")]);
    const old = await passed(await fresh());
    delete old.data.field;
    await importBackup(old, "replace", d);
    expect(await get("saved")).toEqual([lead("a")]);
  });

  it("brings no record under another name, none that is too large, and none that isn't a list", async () => {
    const b = await passed(d);
    b.data.field = [{ id: "field:saved", value: [lead("a")] }, { id: "profit:v2:x", value: 1 }, { id: FIELD_OWN, value: { research: "auto" } }, { id: "field:other", value: 1 }, { id: "field:scan", value: "x".repeat(SHELF_LIMIT) }, null, { id: 7 }];
    await importBackup(b, "merge", d);
    expect(await d.meta.where("key").startsWith("field").toArray()).toEqual([{ key: "field:saved", value: [lead("a")] }]);
    expect(await d.meta.get("profit:v2:x")).toBeUndefined();
    await importBackup({ ...b, data: { ...b.data, field: "REDACT" } }, "replace", d);
    expect(await get("saved")).toEqual([lead("a")]);
  });
});

describe("what the rep set on this device", () => {
  const server = { url: "https://companion.example", code: "made-up-code" };

  it("starts with research only when asked, and stays out of every backup", async () => {
    expect(await fieldOwn(d)).toEqual({ research: "ask", companion: null });
    await changeFieldOwn({ companion: server }, d);
    await changeFieldOwn({ research: "auto" }, d);
    expect(await fieldOwn(d)).toEqual({ research: "auto", companion: server });
    const b = JSON.stringify(await exportBackup(d));
    expect(b).not.toContain(server.code);
    expect(b).not.toContain(server.url);
    expect(b).not.toContain(FIELD_OWN);
    // A backup of another device doesn't change it either, and doesn't start anything paid.
    const other = await fresh();
    await importBackup(await passed(d), "replace", other);
    expect(await fieldOwn(other)).toEqual({ research: "ask", companion: null });
    await importBackup(await passed(other), "replace", d);
    expect(await fieldOwn(d)).toEqual({ research: "auto", companion: server });
  });

  it("a server's address is encrypted, or this computer itself", () => {
    expect(companionAddress(" companion.example/ ")).toBe("https://companion.example");
    expect(companionAddress("https://companion.example/field/api/")).toBe("https://companion.example/field");
    expect(companionAddress("http://localhost:4327")).toBe("http://localhost:4327");
    for (const bad of ["", "http://companion.example", "http://192.168.1.4:4327", "ftp://companion.example", "https://me:secret@companion.example", "javascript:alert(1)"]) expect(() => companionAddress(bad)).toThrow(FieldProblem);
  });

  const answers = (status: number, body: unknown) => vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new Error("not JSON"); return body; } }) as Response);

  it("the test says what the server can do, or what is wrong with it", async () => {
    const good = answers(200, { configured: false, sam: true, public: true, field: true });
    expect(await companionStatus(server, undefined, good)).toEqual({ sam: true, field: true });
    expect(good.mock.calls[0][0]).toBe("https://companion.example/api/status");
    expect(good.mock.calls[0][1]).toMatchObject({ credentials: "omit", headers: { authorization: "Bearer made-up-code" } });
    await expect(companionStatus(server, undefined, answers(401, { error: "x" }))).rejects.toThrow(/doesn’t accept this access code/);
    await expect(companionStatus(server, undefined, answers(200, undefined))).rejects.toThrow(/isn’t the companion server/);
    await expect(companionStatus(server, undefined, answers(200, { hello: 1 }))).rejects.toThrow(/isn’t the companion server/);
    await expect(companionStatus(server, undefined, vi.fn(async () => { throw new TypeError("REDACT"); }))).rejects.toThrow(/doesn’t answer/);
    const stop = new AbortController();
    stop.abort();
    await expect(companionStatus(server, stop.signal, vi.fn(async () => { throw new DOMException("x", "AbortError"); }))).rejects.toThrow(/too long/);
  });

  it("a search sends the code and the public fields, and passes on what the server says", async () => {
    const x = { action: "bids", input: { state: "MI", days: 90 } } as const;
    await expect(askCompanion(x, new AbortController().signal, d, answers(200, {}))).rejects.toThrow(/No companion server/);
    await changeFieldOwn({ companion: server }, d);
    const good = answers(200, { notices: [], warnings: [] });
    expect(await askCompanion(x, new AbortController().signal, d, good)).toEqual({ notices: [], warnings: [] });
    expect(good.mock.calls[0]).toEqual(["https://companion.example/api/field", expect.objectContaining({ method: "POST", body: JSON.stringify(x), headers: { "content-type": "application/json", authorization: "Bearer made-up-code" } })]);
    await expect(askCompanion(x, new AbortController().signal, d, answers(429, { error: "Search limit reached. Please try again in a minute." }))).rejects.toThrow("Search limit reached. Please try again in a minute.");
    expect(await companion(d)).toEqual(server);
  });

  it("the workspace is told what can be used here, and never the code", () => {
    const own = { research: "auto" as const, companion: server };
    const none = fieldSetup({ view: "radar", ai: "", own: { research: "ask", companion: null }, copies: {}, server: null });
    expect(none).toMatchObject({ configured: false, ai: "", sam: false, companion: false, field: true, renewals: true, handoff: true });
    expect(fieldSetup({ view: "radar", ai: "OpenAI", own, copies: { bids: { date: "2026-12-30" } }, server: null })).toMatchObject({ configured: true, ai: "OpenAI", research: "auto", sam: true, companion: false });
    const all = fieldSetup({ view: "field", ai: "Claude", own, copies: {}, server: { sam: true, field: true } });
    expect(all).toMatchObject({ sam: true, companion: true });
    expect(JSON.stringify(all)).not.toMatch(/made-up-code|companion\.example/);
  });
});
