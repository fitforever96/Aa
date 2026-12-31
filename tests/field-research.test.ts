import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIS } from "@/lib/ai/who";
import { ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { siteBrief } from "@/lib/field/research";
import { NAMES, answers, sent, using, type Finding } from "./field-research";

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
