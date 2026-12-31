import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fault, type AIMeta } from "@/lib/ai/meta";
import { AIS, connectionOf, setAccess } from "@/lib/ai/who";
import { db, ensureSeeded, getSettings, setDB, StudioDB, updateSettings } from "@/lib/db";
import { pretendDesktop } from "@/lib/desktop/scope";
import { detail, facts, pagesFor, paragraph, price, program, stations, words } from "./claude";

/** What the AI answers, one request after the other. `model` is who it says it is. */
let model = "claude-opus-5-5";
let hold: Promise<void> | null = null;
let fail: string | null = null;
let asked: string[] = [];
vi.mock("@/lib/client", async (original) => {
  const real = (await original()) as typeof import("@/lib/client");
  return {
    ...real,
    aiCall: async (path: string, body: { request?: string; pieces?: never }, _s: unknown, signal?: AbortSignal) => {
      asked.push(path);
      if (hold) await Promise.race([hold, new Promise((_, no) => signal?.addEventListener("abort", () => no(new real.AIError(fault("cancelled")))))]);
      if (signal?.aborted) throw new real.AIError(fault("cancelled"));
      if (fail && path.includes(fail)) throw new real.AIError(fault("overloaded"));
      const second = /195/.test(body.request ?? "");
      const data =
        path === "/api/ai/compose"
          ? second
            ? facts({ reply: "Changed it.", wording: "some", prices: [price("per_visit", 195, "$195 per visit")] })
            : facts({
                details: [detail("customer", "Maple Court Storage"), detail("city", "Lansing"), detail("state", "Michigan")],
                programs: [program({ quote: "Check them once a month" })],
                devices: [stations({ status: "existing", quantity: 24, quote: "24 existing exterior rodent stations" })],
                prices: [price("per_visit", 180, "$180 per visit"), price("first_service", 0, "No initial charge")],
              })
          : path === "/api/ai/story"
            ? words([paragraph("Maple Court Storage gets monthly service of its 24 exterior bait stations.")])
            : path === "/api/ai/design"
              ? pagesFor((body.pieces ?? []) as never, {}, body as never)
              : { ask: "Two visits a month at the same price", samePrice: true, question: "", readings: [], changes: [{ kind: "visit_frequency", program: "p0", words: "Could you come twice a month instead", currentTerm: "", device: "none", deviceStatus: "not_stated", everyDeviceEachVisit: false, devicesPerVisit: 0, deviceTotal: 0, devicesAdded: 0, devicesRemoved: 0, schedule: "twice_monthly", visits: 0, months: 0, amount: 0, amountPer: "not_stated", percent: 0, waived: "none", task: "" }] };
      const meta: AIMeta = { provider: "direct", model, requestId: `req_${asked.length}`, at: "2026-12-31T00:00:00.000Z", ms: 5, stopReason: "end_turn", inputTokens: 1, outputTokens: 1, cachedTokens: 0, memory: "generic" };
      return { data, meta };
    },
  };
});
vi.mock("@/lib/pdf/client", () => ({ generateCustomerPdf: async () => new Blob(["pdf"]), inspectPdf: async () => ({ text: "Maple Court Storage. Monthly service of 24 exterior bait stations. $195.00 per service. There is no initial charge.", pageCount: 1, ranAt: "", pages: [], checks: [] }) }));

import { bindingKey, bindingOf, peek, settleChecks, startCheck, stopCheck, type Binding } from "@/lib/desktop/check";

const CLAUDE: Binding = { ai: "claude", model: AIS.claude.model, build: "dev", connection: 1 };
const OPENAI: Binding = { ai: "openai", model: AIS.openai.model, build: "dev", connection: 1 };
/** Anything that is written to the real proposals or their history while a check runs. */
let touched: string[] = [];
beforeEach(async () => {
  pretendDesktop(true);
  [model, hold, fail, asked, touched] = ["claude-opus-5-5", null, null, [], []];
  const d = new StudioDB(`main-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  for (const t of [d.proposals, d.versions, d.assets] as Dexie.Table[]) {
    t.hook("creating", () => void touched.push(`${t.name} created`));
    t.hook("updating", () => void touched.push(`${t.name} updated`));
    t.hook("deleting", () => void touched.push(`${t.name} deleted`));
  }
});
afterEach(() => pretendDesktop(null));
const left = async () => (await Dexie.getDatabaseNames()).filter((n) => n.startsWith("orkin-proposal-check-"));

describe("the live check never touches the real proposals", () => {
  it("success", async () => {
    const r = await startCheck(CLAUDE);
    expect(r!.report!.lines.map((l) => [l.step, l.ok, l.detail])).toEqual([
      ["write", true, expect.stringContaining("24 stations, monthly")],
      ["change", true, expect.stringContaining("$195.00")],
      ["pdf", expect.any(Boolean), expect.any(String)],
      ["request", true, expect.stringContaining("two visits a month")],
    ]);
    expect(r).toMatchObject({ binding: CLAUDE, step: null, stopped: false, answeredBy: "Claude" });
    expect(touched).toEqual([]);
    expect(await db().proposals.count()).toBe(0);
    expect(await left()).toEqual([]);
  });
  it("failure", async () => {
    fail = "/story";
    const r = await startCheck(CLAUDE);
    expect(r!.report!.lines[0]).toMatchObject({ step: "write", ok: false });
    expect(touched).toEqual([]);
    expect(await left()).toEqual([]);
  });
  it("cancellation", async () => {
    hold = new Promise(() => {});
    const running = startCheck(CLAUDE);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    stopCheck();
    expect(await running).toMatchObject({ report: null, stopped: true, step: null });
    expect(touched).toEqual([]);
    expect(await left()).toEqual([]);
  });
});

describe("a result belongs to one provider, model, build and connection", () => {
  it("another provider's answer is no pass", async () => {
    model = "gpt-6.3-astra";
    const r = await startCheck(CLAUDE);
    expect(r!.report!.lines[0]).toMatchObject({ ok: false, detail: "Claude was asked, and the answer came from gpt-6.3-astra." });
    model = "gpt-6.3-astra-2026-11-01";
    expect((await startCheck(OPENAI))!.report!.lines[0].ok).toBe(true);
  });
  it("a check that was replaced has nothing to say any more", async () => {
    let go = () => {};
    hold = new Promise<void>((ok) => (go = ok));
    const first = startCheck(CLAUDE);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    hold = null;
    const second = await startCheck(CLAUDE);
    go();
    expect(await first).toBeNull();
    expect(second!.report!.lines).toHaveLength(4);
    expect(await left()).toEqual([]);
  });
  it("a new key, a paused connection or a new build clears it, and the other AI keeps its own", async () => {
    await startCheck(CLAUDE);
    model = "gpt-6.3-astra";
    await startCheck(OPENAI);
    settleChecks(OPENAI);
    expect(peek(CLAUDE)).toBeTruthy();
    expect(peek(OPENAI)).toBeTruthy();
    settleChecks({ ...OPENAI, connection: 2 });
    expect(peek(OPENAI)).toBeNull();
    expect(peek(CLAUDE)).toBeTruthy();
    settleChecks({ ...CLAUDE, build: "next" });
    expect(peek(CLAUDE)).toBeNull();
    expect(new Set([CLAUDE, OPENAI, { ...CLAUDE, connection: 2 }, { ...CLAUDE, model: "x" }].map(bindingKey)).size).toBe(4);
  });
  it("switching the AI stops a check that is under way", async () => {
    hold = new Promise(() => {});
    const running = startCheck(CLAUDE);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    settleChecks(OPENAI);
    expect(await running).toMatchObject({ stopped: true, report: null });
  });
  it("the connection number moves with the key and the permission, never with their content", async () => {
    const at = async () => [connectionOf(await getSettings(), "claude"), connectionOf(await getSettings(), "openai")];
    expect(await at()).toEqual([1, 1]);
    await updateSettings((s) => setAccess(s, "claude", { key: "made-up-one", consent: true }));
    await updateSettings((s) => setAccess(s, "claude", { key: "made-up-one", consent: true }));
    expect(await at()).toEqual([2, 1]);
    await updateSettings((s) => setAccess(s, "openai", { key: "made-up-two" }));
    await updateSettings((s) => setAccess(s, "claude", { consent: false }));
    expect(await at()).toEqual([3, 2]);
    const s = await getSettings();
    expect(JSON.stringify(s.ai.connections)).toBe('{"claude":3,"openai":2}');
    expect(bindingOf(s)).toEqual({ ai: "claude", model: AIS.claude.model, build: "dev", connection: 3 });
    pretendDesktop(false);
    await updateSettings((x) => setAccess(x, "claude", { consent: true }));
    expect(connectionOf(await getSettings(), "claude")).toBe(3);
  });
});
