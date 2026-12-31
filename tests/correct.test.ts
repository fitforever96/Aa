import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { correct, correctionFor } from "@/lib/composer/correct";
import { localNew } from "@/lib/composer/local";
import { db, ensureSeeded, saveProposal, setDB, StudioDB } from "@/lib/db";
import { readinessOf } from "@/lib/desktop/readiness";
import { pretendDesktop } from "@/lib/desktop/scope";
import { exportConflicts, runQC } from "@/lib/qc";
import { documentSentences, matchReport } from "@/lib/quote/match";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { storyOf } from "@/lib/story/resolve";
import type { Proposal, StoryBlock } from "@/lib/types";
import { settings, version } from "./helpers";

/** Fictional throughout. */
const ASK = "Proposal for Meridian Fold Demo Warehouse, a warehouse in Toledo, Ohio. Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. Check Dock 4 on both services. No initial charge.";
const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES, length: "auto" as const };
beforeEach(async () => {
  pretendDesktop(true);
  const d = new StudioDB(`correct-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
afterEach(() => pretendDesktop(null));

const withBlock = (over: (p: Proposal) => StoryBlock | null, ask = ASK) => {
  const p = localNew(ask, [], { length: "auto" }, deps).proposal;
  const story = structuredClone(storyOf(p));
  const b = over(p);
  if (b) story.blocks.splice(1, 0, b);
  p.story = { ...story, source: "ai" };
  return saveProposal(p);
};
const block = (b: object) => ({ id: "own", priority: 1, ...b }) as StoryBlock;
const fails = (p: Proposal) => matchReport(p).findings.filter((f) => f.severity === "fail");
const read = (p: Proposal) => ({ current: true, error: null, report: matchReport(p), checks: runQC(p), blocking: exportConflicts(runQC(p)) });

describe("Fix settles a wrong sentence in one step", () => {
  it.each([
    ["Service is provided once a month.", "Service is provided twice a month."],
    ["Monthly exterior rodent service keeps the stations working.", "Twice-monthly exterior rodent service keeps the stations working."],
    ["A weekly visit keeps the time between checks short.", "A twice-monthly visit keeps the time between checks short."],
    ["Our technician comes every week and writes down what the stations show.", "Our technician comes twice a month and writes down what the stations show."],
    ["The price is $600 per month.", /^The price is \$600 per (?:service|visit)\.$/],
    ["All 120 stations are checked monthly.", "All 80 stations are checked monthly."],
  ])("%s", async (wrong, right) => {
    const p = await withBlock(() => block({ kind: "paragraph", text: `${wrong} Findings are written down each time.` }));
    const [f] = fails(p);
    expect(f.sentence).toBe(wrong);
    expect(readinessOf(read(p))).toMatchObject({ state: "blocked", title: "1 thing to fix before this can go out" });
    const said = correctionFor(p, f)!;
    expect(said).toMatch(right);
    const { proposal: q, turn } = await correct(p, f);
    expect(documentSentences(q)).toContain(said);
    expect(documentSentences(q)).not.toContain(wrong);
    expect(documentSentences(q)).toContain("Findings are written down each time.");
    expect(fails(q)).toEqual([]);
    expect(readinessOf(read(q)).state).toBe("ready");
    // The quote itself stays as it was, and the earlier version is kept.
    expect(q.programs).toEqual(p.programs);
    expect(await db().versions.get(turn.beforeVersionId!)).toBeTruthy();
  });
  it.each(["All 80 stations are inspected at each service.", "One visit per month covers the route.", "The price is $540 per service.", "Our margin on this is 50 percent."])("takes out: %s", async (wrong) => {
    const p = await withBlock(() => block({ kind: "paragraph", text: `Rodents were seen near the docks. ${wrong}` }));
    const [f] = fails(p);
    expect(f.sentence).toBe(wrong);
    expect(correctionFor(p, f)).toBeNull();
    const { proposal: q } = await correct(p, f);
    expect(documentSentences(q)).not.toContain(wrong);
    expect(documentSentences(q)).toContain("Rodents were seen near the docks.");
    expect(fails(q)).toEqual([]);
  });
  it("a heading, a figure with its caption, a title and a line of the exclusions", async () => {
    for (const b of [
      block({ kind: "heading", title: "Monthly exterior service", accent: "", lead: "What each service covers." }),
      block({
        kind: "stats",
        title: "At a glance",
        stats: [
          { value: "80", label: "stations at each visit" },
          { value: "2", label: "visits a month" },
          { value: "Dock 4", label: "checked every time" },
        ],
      }),
      block({ kind: "bigNumber", title: "Coverage", value: "80", caption: "stations inspected at each visit", text: "The route is walked in full." }),
      block({
        kind: "checks",
        title: "What each service includes",
        items: [
          { title: "Weekly inspection", body: "Each station is opened and read." },
          { title: "Records", body: "Findings are written down." },
          { title: "Bait", body: "Bait is replaced when it is eaten." },
        ],
      }),
    ]) {
      const p = await withBlock(() => b);
      expect(fails(p).length, b.kind).toBeGreaterThan(0);
      let q = p;
      for (let i = 0; i < 4 && fails(q).length; i++) q = (await correct(q, fails(q)[0])).proposal;
      expect(fails(q), b.kind).toEqual([]);
      for (const x of storyOf(q).blocks) if (x.kind === "heading") expect(x.title, b.kind).toBeTruthy();
    }
    const titled = await withBlock(() => null);
    titled.title = "Monthly Exterior Rodent Service";
    const p = await saveProposal(titled);
    expect(correctionFor(p, fails(p)[0])).toBe("Twice-monthly Exterior Rodent Service");
    expect((await correct(p, fails(p)[0])).proposal.title).toBe("Twice-monthly Exterior Rodent Service");
  });
  it("puts back what is missing: the schedule, where the work is described", async () => {
    const p = await withBlock(() => null);
    const text = "Exterior rodent monitoring for Meridian Fold Demo Warehouse. We inspect 40 stations at the first service and 40 at the second service. All 80 existing exterior bait stations are checked monthly. $600.00 per service. There is no initial charge.";
    const f = matchReport(p, { pdfText: text }).findings.find((x) => /twice monthly/i.test(x.title))!;
    const { proposal: q } = await correct(p, f);
    expect(documentSentences(q).join(" ")).toMatch(/Twice monthly\b/);
  });
});

describe("one status for the whole review", () => {
  it("checking, failed, blocked and ready never overlap", async () => {
    const p = await withBlock(() => block({ kind: "paragraph", text: "Service is provided once a month." }));
    const r = read(p);
    expect(readinessOf({ ...r, current: false })).toMatchObject({ state: "checking", title: "Checking the finished PDF" });
    expect(readinessOf({ ...r, current: false, error: "The connection dropped." })).toMatchObject({ state: "failed", note: "The connection dropped." });
    const b = readinessOf(r);
    expect(b.state).toBe("blocked");
    expect(b.blockers).toHaveLength(1);
    expect(b.blockers[0]).toMatchObject({ place: "In the document", text: "“Service is provided once a month.”", expected: expect.stringMatching(/^Twice monthly service\. 40 of 80/) });
    // A count can't look complete while the file is held back: what blocks it is what is listed.
    expect(r.blocking.length > 0).toBe(b.blockers.length > 0);
  });
  it("a price in the text and the same price check are one point, not two", async () => {
    const p = await withBlock(() => block({ kind: "paragraph", text: "The price is $540 per service." }));
    expect(read(p).blocking.map((c) => c.id)).toEqual(expect.arrayContaining(["fin_text_prices"]));
    expect(readinessOf(read(p)).blockers).toHaveLength(1);
  });
});
