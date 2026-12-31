import { beforeEach, describe, expect, it, vi } from "vitest";
import { fault } from "@/lib/ai/meta";
import { AIError } from "@/lib/client";
import { areaOf, fieldHandlers, leadsFrom } from "@/lib/field/handlers";
import { FieldProblem } from "@/lib/field/host";
import type { Notice } from "@/lib/field/records";

/** Who answers which search. The readers, the AI and the companion server are stand-ins, and every name is made up. */

const read = vi.hoisted(() => ({ food: vi.fn(), health: vi.fn(), bids: vi.fn(), renewals: vi.fn(), property: vi.fn(), national: vi.fn(), copies: vi.fn() }));
const ai = vi.hoisted(() => ({ radarScan: vi.fn(), siteBrief: vi.fn(), findDocuments: vi.fn() }));
const server = vi.hoisted(() => ({ askCompanion: vi.fn() }));
vi.mock("@/lib/field/records", () => read);
vi.mock("@/lib/field/research", () => ai);
vi.mock("@/lib/field/setup", () => server);
vi.mock("@/lib/field/store", () => ({ shelf: vi.fn(async () => ({ ok: true })) }));

const notice = (over: Partial<Notice> = {}): Notice => ({ id: "a1", number: "MADE-UP-1", title: "Pest control services", agency: "Made-up Agency", office: "Contracting Office 7", city: "Detroit", state: "MI", address: "120 Birch St, Detroit, MI 48201", posted: "2026-12-20T00:00:00Z", deadline: "2027-01-20T14:00:00-05:00", stage: "Solicitation", status: "Open", open: true, setAside: "", scope: "", url: "https://sam.gov/opp/a1/view", nextStep: "Read the notice.", ...over });
const lead = (id: string, url: string) => ({ id, name: id, city: "Detroit", address: "", category: "bid", date: "2026-12-01", event: "", reason: "", role: "", opener: "", value: 1, timing: 1, fit: 1, sources: [{ title: id, url }], origin: "web" });
const ask = () => ({ signal: new AbortController().signal, onStep: vi.fn() });
const scan = (over = {}) => ({ territory: "Detroit, MI", categories: ["bid", "opening"], days: 90, geocode: false, onlySam: false, ...over });
const make = (status: { sam: boolean; field: boolean } | null = null) => {
  const working = vi.fn();
  return { working, on: fieldHandlers({ settings: () => undefined, server: () => status, working }) };
};
beforeEach(() => {
  for (const f of [...Object.values(read), ...Object.values(ai), ...Object.values(server)]) f.mockReset();
  read.bids.mockResolvedValue({ from: "copy", asOf: "2026-12-30", notices: [notice()], warnings: ["From the copy."] });
  ai.radarScan.mockResolvedValue({ opportunities: [lead("web", "https://news.example/1")], warnings: ["From the web."] });
});

describe("a scan", () => {
  it("for federal notices alone never asks an AI", async () => {
    const { on, working } = make();
    const r = (await on.radar!(scan({ onlySam: true }), ask())) as { opportunities: { id: string }[]; warnings: string[] };
    expect(r.opportunities.map((o) => o.id)).toEqual(["sam-a1"]);
    expect(r.warnings).toEqual(["From the copy."]);
    expect(read.bids.mock.calls[0][0]).toEqual({ state: "MI", city: "Detroit", days: 90 });
    await expect(on.radar!(scan({ onlySam: true, categories: ["opening"] }), ask())).rejects.toThrow(/Choose federal bids/);
    await expect(on.radar!(scan({ onlySam: true, territory: "Springfield" }), ask())).rejects.toThrow(/listed by state/);
    expect(ai.radarScan).not.toHaveBeenCalled();
    expect(working).not.toHaveBeenCalled();
  });

  it("with an AI puts the agency's own notice in front, and once", async () => {
    ai.radarScan.mockResolvedValue({ opportunities: [lead("about the same", "https://sam.gov/opp/a1/view"), lead("web", "https://news.example/1")], warnings: [] });
    const { on, working } = make();
    const r = (await on.radar!(scan(), ask())) as { opportunities: { id: string }[] };
    expect(r.opportunities.map((o) => o.id)).toEqual(["sam-a1", "web"]);
    expect(working.mock.calls).toEqual([[true], [false]]);
    await on.radar!(scan({ categories: ["opening"] }), ask());
    expect(read.bids).toHaveBeenCalledTimes(1);
  });

  it("one that fails doesn't cost the other, and says so", async () => {
    const { on, working } = make();
    ai.radarScan.mockRejectedValueOnce(new AIError(fault("billing", "", null, "claude")));
    const only = (await on.radar!(scan(), ask())) as { opportunities: { id: string }[]; warnings: string[] };
    expect(only.opportunities.map((o) => o.id)).toEqual(["sam-a1"]);
    expect(only.warnings[0]).toMatch(/Only the federal notices are shown\.$/);
    read.bids.mockRejectedValueOnce(new FieldProblem("The copy of the federal notices isn't on this site yet."));
    const web = (await on.radar!(scan(), ask())) as { opportunities: { id: string }[]; warnings: string[] };
    expect(web.opportunities.map((o) => o.id)).toEqual(["web"]);
    expect(web.warnings).toEqual(["From the web.", "The copy of the federal notices isn't on this site yet."]);
    // Nothing at all is an error in the AI's own words, not an empty list.
    ai.radarScan.mockRejectedValueOnce(new AIError(fault("billing", "", null, "claude")));
    read.bids.mockResolvedValueOnce({ notices: [], warnings: [] });
    await expect(on.radar!(scan(), ask())).rejects.toThrow(AIError);
    expect(working.mock.calls.filter(([x]) => x).length).toBe(working.mock.calls.filter(([x]) => !x).length);
  });
});

describe("the companion server", () => {
  const bids = { action: "bids", input: { state: "MI", days: 90 } } as const, nursing = { action: "health", input: { kind: "nursing", state: "MI" } } as const, assisted = { action: "health", input: { kind: "assisted", state: "MI" } } as const;
  it("answers what it said it can do. The rest stays with the readers", async () => {
    server.askCompanion.mockResolvedValue({ notices: [notice({ id: "live" })], facilities: [], warnings: [] });
    const all = make({ sam: true, field: true }).on, half = make({ sam: false, field: false }).on;
    expect(await all.field!(bids, ask())).toMatchObject({ from: "live", notices: [{ id: "live" }] });
    expect(await all.field!(nursing, ask())).toMatchObject({ from: "live" });
    await all.field!(assisted, ask());
    await all.field!({ action: "food", input: { query: "", days: 90 } }, ask());
    await half.field!(bids, ask());
    await half.field!(nursing, ask());
    expect(server.askCompanion.mock.calls.map(([x]) => x)).toEqual([bids, nursing]);
    expect([read.bids, read.health, read.food].map((f) => f.mock.calls.length)).toEqual([1, 2, 1]);
  });
  it("that fails is said, and nobody is put in its place", async () => {
    server.askCompanion.mockRejectedValue(new FieldProblem("The companion server doesn’t answer."));
    await expect(make({ sam: true, field: true }).on.field!(bids, ask())).rejects.toThrow("The companion server doesn’t answer.");
    expect(read.bids).not.toHaveBeenCalled();
  });
});

describe("a place in words", () => {
  it.each([
    ["Detroit, MI", { state: "MI", city: "Detroit" }],
    ["ann arbor michigan", { state: "MI", city: "Ann Arbor" }],
    ["Detroit, MI 48201", { state: "MI", city: "Detroit" }],
    ["Michigan", { state: "MI" }],
    ["Wayne County, MI", { state: "MI" }],
    ["Metro Detroit, Michigan", { state: "MI" }],
    ["Charleston, West Virginia", { state: "WV", city: "Charleston" }],
    ["Washington, DC", { state: "DC", city: "Washington" }],
    ["48201", null],
    ["Springfield", null],
    ["", null],
  ])("%s", (text, area) => expect(areaOf(text)).toEqual(area));
});

describe("notices as leads", () => {
  it("only open ones with a place and a date, the next deadline first, and nothing that isn't in the notice", () => {
    const now = Date.parse("2026-12-31T12:00:00Z");
    const all = leadsFrom([notice(), notice({ id: "b2", deadline: "2027-01-05T14:00:00-05:00", number: "", address: "Building 4, Detroit" }), notice({ id: "c3", open: false, status: "Verify" }), notice({ id: "d4", city: "" }), notice({ id: "e5", deadline: "" })], now);
    expect(all.map((l) => [l.id, l.deadline, l.address, l.timing])).toEqual([["sam-b2", "2027-01-05", "", 100], ["sam-a1", "2027-01-20", "120 Birch St, Detroit, MI 48201", 87]]);
    expect(all[1]).toMatchObject({ name: "Contracting Office 7", category: "bid", date: "2026-12-20", event: "Pest control services · MADE-UP-1", role: "Contracting office", sources: [{ title: "SAM.gov · MADE-UP-1", url: "https://sam.gov/opp/a1/view", date: "2026-12-20" }] });
  });
});
