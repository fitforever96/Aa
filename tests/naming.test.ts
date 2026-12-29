import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { applyFacts } from "@/lib/composer/facts";
import { approveName, dropSentence, editQuote } from "@/lib/composer/edit";
import { localNew, localRevision } from "@/lib/composer/local";
import { db, ensureSeeded, saveProposal } from "@/lib/db";
import { brandsAsked, insiteAsked, unaskedName } from "@/lib/quote/brands";
import { STARTER_TEMPLATES } from "@/lib/templates";
import { MODEL_CONTEXT, SERVICE_COPY } from "@/lib/writer/library";
import { adoptEdits, termsOf } from "@/lib/quote/ledger";
import { acceptedLines, blockers, matchReport, quoteFacts, sentenceConflict } from "@/lib/quote/match";
import { autoTitle, forNewSite } from "@/lib/quote/naming";
import { understood } from "@/lib/quote/understood";
import { finalizeAIStory, storyFacts } from "@/lib/story/ai";
import { storyBody } from "@/lib/story/request";
import { storyOf } from "@/lib/story/resolve";
import type { BuildDeps } from "@/lib/quick/brief";
import type { Proposal } from "@/lib/types";
import { detail, facts, paragraph, price, program, stations, term, words } from "./claude";

let deps: BuildDeps;
beforeAll(async () => {
  await ensureSeeded();
  const [settings, version, catalog, capabilities] = await Promise.all([db().settings.get("settings"), db().assumptionVersions.toCollection().first(), db().equipment.toArray(), db().capabilities.toArray()]);
  deps = { settings: settings!, version: version!, catalog, capabilities };
});

const PLANT = "Proposal for Maple Ridge Foods, a food manufacturing plant in Toledo, OH. They get audited twice a year. Weekly rodent service, 40 existing exterior bait stations, $300 per visit. No setup fee.";
const plantFacts = (over = {}) =>
  facts({
    details: [detail("customer", "Maple Ridge Foods"), detail("city", "Toledo"), detail("state", "OH"), detail("property_type", "Food manufacturing plant", "a food manufacturing plant")],
    facility: "large_industrial",
    programs: [program({ name: "Gold Medal QA Program", frequency: "weekly", quote: "Weekly rodent service" })],
    devices: [stations({ status: "existing", quantity: 40, quote: "40 existing exterior bait stations" })],
    prices: [price("per_visit", 300, "$300 per visit"), price("first_service", 0, "No setup fee")],
    title: "Gold Medal QA Proposal",
    ...over,
  });
const claude = (request: string, over = {}, base: Proposal | null = null, earlier: string[] = []) => {
  const p = applyFacts(plantFacts(over), base, deps, { request, earlier, files: [], lookup: null, unreadable: false }).proposal;
  p.chat = [...(base?.chat ?? []), { id: `u${earlier.length}`, role: "user", text: request, at: p.updatedAt }];
  return p;
};
const everything = (p: Proposal) => JSON.stringify([p.title, p.programs.map((x) => x.name), storyOf(p)]);

describe("a branded program is named only when the rep asks for it", () => {
  it("a food plant with audits is not Gold Medal, whatever Claude suggests", () => {
    const p = claude(PLANT);
    expect(everything(p)).not.toMatch(/gold medal/i);
    expect(p.title).toMatch(/rodent/i);
    expect(storyFacts(p, []).programName).toBeNull();
    const f = finalizeAIStory(words([paragraph("Maple Ridge Foods runs a food plant in Toledo. This Gold Medal QA program brings every station into one record. Each weekly visit checks all 40 stations.")], { hero: { eyebrow: "GOLD MEDAL QA", subtitle: "Gold Medal Food Protection", tagline: "Inspect | Gold Medal standard | Record" } }), p, [], { mode: "new", request: PLANT, prev: null, lengthChanged: false, mentioned: new Set(), numbers: undefined, photos: new Set() });
    p.story = f.story;
    expect(everything(p)).not.toMatch(/gold medal/i);
    expect(everything(p)).toMatch(/every station|all 40|40 /i);
    expect(f.removed.join(" ")).toMatch(/Gold Medal/);
    expect(blockers(matchReport(p))).toEqual([]);
  });

  it("uses the name after the rep asks, and drops it when the rep takes it back", () => {
    const p = claude(PLANT);
    const on = claude("Make this a Gold Medal QA proposal.", { programs: [], devices: [], prices: [], details: [], title: "Gold Medal QA Rodent Program", wording: "some" }, p, [PLANT]);
    expect(on.title).toBe("Gold Medal QA Rodent Program");
    expect(termsOf(on).find((t) => t.kind === "program_name")).toMatchObject({ state: "confirmed", text: "Gold Medal QA", source: "Make this a Gold Medal QA proposal." });
    expect(understood(on).flatMap((g) => g.items).some((i) => i.label === "Gold Medal QA")).toBe(true);
    expect(acceptedLines(on).join("\n")).toMatch(/Named Gold Medal QA/);
    expect(storyFacts(on, []).programName).toBe("Gold Medal QA");
    expect(sentenceConflict(quoteFacts(on), "The Gold Medal QA program covers 40 stations.")).toBeNull();
    const off = localRevision(on, "Take out Gold Medal, this is a standard rodent program.", deps).proposal;
    expect(everything(off)).not.toMatch(/gold medal/i);
    expect(termsOf(off).find((t) => t.kind === "program_name")?.state).toBe("excluded");
  });

  it.each([
    ["Make this a Gold Medal QA proposal.", true],
    ["Can you turn this into a Gold Medal proposal?", true],
    ["Gold Medal account, weekly service.", true],
    ["Call it Healthcare Precision Protection.", true],
    ["No interior service and make it Gold Medal.", true],
    ["They want the Gold Medal program, weekly at $300.", true],
    ["Dont call it Gold Medal.", false],
    ["Don't call it Gold Medal.", false],
    ["This is an audited plant but it's not Gold Medal.", false],
    ["Remove the Gold Medal name.", false],
    ["Gold Medal is not part of this.", false],
    ["Take Gold Medal out of the title.", false],
  ])("%s", (said, on) => expect(brandsAsked(said).map((b) => b.on)).toEqual([on]));

  it.each([
    "Does this site qualify for Gold Medal?",
    "Make it look like the Gold Medal proposal I sent before.",
    "Same layout as my Gold Medal sample.",
    "Proposal for Gold Medal Bakery in Columbus.",
    "The customer wrote: “We want the Gold Medal program at the same price.”",
    "Only use Gold Medal when I ask for it.",
    "Weekly rodent service for an audited food plant.",
  ])("decides nothing: %s", (said) => expect(brandsAsked(said).filter((b) => b.on)).toEqual([]));

  it("the cover shows the name once it is asked for, also when Claude keeps the earlier cover words", () => {
    const p = claude(PLANT);
    const out = { reply: "", hero: { eyebrow: "GOLD MEDAL QA", subtitle: "Weekly Rodent Program", tagline: "Check | Record | Compare" }, blocks: [{ kind: "paragraph" as const, id: "", priority: 1 as const, text: "We check every station and glue board each week." }] };
    const cover = (q: typeof p) => Object.values(finalizeAIStory(out, q, [], { mode: "new", request: "", prev: null }).story.hero).filter((x) => typeof x === "string").join(" | ");
    expect(cover(p)).not.toMatch(/gold medal/i);
    const on = claude("Make this a Gold Medal QA proposal.", { programs: [], devices: [], prices: [], details: [], title: "Gold Medal QA Rodent Program", wording: "some" }, p, [PLANT]);
    expect(cover(on)).toMatch(/gold medal qa/i);
    out.hero.eyebrow = "COMMERCIAL RODENT CONTROL";
    expect(cover(on)).toMatch(/Gold Medal QA Rodent Program/);
  });

  it("a customer can be called Gold Medal Bakery", () => {
    const text = PLANT.replace("Maple Ridge Foods", "Gold Medal Bakery");
    const p = claude(text, { details: [detail("customer", "Gold Medal Bakery")], title: "Weekly Rodent Program", programs: [program({ frequency: "weekly", quote: "Weekly rodent service" })] });
    expect(p.customer.name).toBe("Gold Medal Bakery");
    expect(sentenceConflict(quoteFacts(p), "Gold Medal Bakery gets weekly service.")).toBeNull();
    expect(sentenceConflict(quoteFacts(p), "Gold Medal Bakery gets the Gold Medal program.")?.kind).toBe("brand");
  });

  it("the offline engine follows the same rule", () => {
    const p = localNew(PLANT, [], { length: "two_page" }, deps).proposal;
    expect(everything(p)).not.toMatch(/gold medal|precision protection/i);
  });

  it("a name typed by hand is a decision, and a leftover one blocks the document with a direct fix", async () => {
    const p = claude(PLANT, { title: "Weekly Rodent Program", programs: [program({ frequency: "weekly", quote: "Weekly rodent service" })] });
    const typed = structuredClone(p);
    typed.title = "Gold Medal QA Program";
    adoptEdits(p, typed);
    expect(termsOf(typed).some((t) => t.kind === "program_name" && t.origin === "editor")).toBe(true);
    expect(blockers(matchReport(typed)).filter((x) => /Gold Medal/.test(x.title))).toEqual([]);

    // The same title from somewhere else is held up until the rep settles it.
    const old = await saveProposal({ ...structuredClone(p), title: "Gold Medal QA Program" });
    const f = blockers(matchReport(old)).find((x) => /Gold Medal/.test(x.title))!;
    expect(f.fixes).toEqual(["wording", "approve", "manual"]);
    const fixed = (await dropSentence(old.id, f.sentence!)).proposal;
    expect(fixed.title).toBe(autoTitle(fixed));
    expect(blockers(matchReport(fixed)).filter((x) => /Gold Medal/.test(x.title))).toEqual([]);
    const again = (await editQuote(old.id, (x) => void (x.customer.contactName = "Dana Sample"), { say: "x" })).proposal;
    const kept = (await approveName((await saveProposal({ ...again, title: "Gold Medal QA Program" })).id, "Gold Medal QA Program")).proposal;
    expect(kept.title).toBe("Gold Medal QA Program");
    expect(blockers(matchReport(kept)).filter((x) => /Gold Medal/.test(x.title))).toEqual([]);
  });
});

describe("audits and certifications", () => {
  const q = (asked: string) => quoteFacts(claude(asked, { title: "", programs: [program({ frequency: "weekly", quote: "Weekly rodent service" })] }));
  it("are mentioned only when somebody mentioned them", () => {
    const plain = q("Weekly rodent service for a packaging plant, 40 existing exterior bait stations, $300 per visit.");
    expect(sentenceConflict(plain, "The records support your SQF certification.")).toMatchObject({ kind: "standard" });
    expect(sentenceConflict(plain, "Our certified technicians open every station.")?.severity).toBe("fail");
    expect(sentenceConflict(plain, "Findings are ready for your next audit.")).toMatchObject({ kind: "standard", severity: "warn" });
    expect(sentenceConflict(plain, "Records support your quality assurance program.")).toBeNull();
    expect(sentenceConflict(q(PLANT), "Findings are ready for your next audit.")).toBeNull();
    expect(sentenceConflict(q(PLANT), "The plant is SQF certified.")?.kind).toBe("standard");
    expect(sentenceConflict(q(`${PLANT} Their SQF audit is in March.`), "The records are kept for the SQF audit in March.")).toBeNull();
  });
});

describe("the app's own wording", () => {
  it("never carries a branded program or an audit into a proposal", () => {
    const own = JSON.stringify([STARTER_TEMPLATES, SERVICE_COPY, MODEL_CONTEXT]);
    expect(unaskedName(own, { brands: new Set(), own: [], asked: "" })).toBeNull();
  });
});

describe("titles come from the services that are sold", () => {
  const titled = (text: string) => localNew(text, [], { length: "two_page" }, deps).proposal.title;
  it("names the services, the place and the kind of job", () => {
    expect(titled("Monthly fly service and rodent service at Birch Hall in Flint, MI. $200 per month.")).toMatch(/^(?:Rodent and Fly|Fly and Rodent) Management Program$/);
    expect(titled("Exterior rodent service for Birch Hall, 30 existing exterior bait stations, monthly, $200 per visit. No interior service.")).toBe("Exterior Rodent Management Program");
    expect(titled("One-time bed bug treatment at Birch Hall for $900.")).toBe("One-Time Bed Bug Service");
    expect(titled("Install 40 new exterior bait stations at Birch Hall. One time job, $4,000 total.")).toBe("Rodent Station Installation");
  });
});

describe("InSite is mentioned only when the rep asks for it", () => {
  it.each([
    ["Add InSite reporting.", true],
    ["Weekly service. They want InSite® so mention it.", true],
    ["Can you add Orkin InSite to the reporting part?", true],
    ["Mention InSite.\nActually leave InSite out.", false],
    ["No InSite for this one.", false],
    ["Don't mention InSite.\nThey do have InSite, put it in.", true],
    ["Does InSite come with this account?", false],
    ["Service the stations on site. Report activity after each visit.", false],
  ])("%s", (said, yes) => expect(insiteAsked(said)).toBe(yes));

  const sentence = "Your team follows every visit in Orkin InSite.";
  it("a sentence that names it is refused until then, and the writer gets the approved wording once it is asked for", () => {
    const p = claude(PLANT);
    expect(sentenceConflict(quoteFacts(p), sentence)).toMatchObject({ title: expect.stringMatching(/InSite is named/) });
    const body = (q: Proposal, request: string) => storyBody(q, [], { mode: "revise", request, chat: [], prev: null, library: deps.capabilities }).facts as { approvedReportingWording?: string };
    expect(body(p, PLANT).approvedReportingWording).toBeUndefined();
    const asked = claude("Mention InSite for the reports.", { details: [], programs: [], devices: [], prices: [], title: "" }, p, [PLANT]);
    expect(sentenceConflict(quoteFacts(asked), sentence)).toBeNull();
    expect(body(asked, "Mention InSite for the reports.").approvedReportingWording).toMatch(/online dashboard/);
  });
});

describe("the kind of site was wrong", () => {
  it.each([
    ["Weekly Interior Restaurant Service", "restaurant", "distribution warehouse", "Weekly Interior Service"],
    ["Rodent Control for the Restaurant", "Restaurant", "Distribution warehouse", "Rodent Control"],
    ["Restaurant’s Fly Program", "restaurants", "warehouse", "Fly Program"],
    ["Food Plant Rodent Program", "Food processing plant", "Food distribution warehouse", "Rodent Program"],
    // Nothing is left that says what the work is: the plain name is used instead.
    ["Restaurant Service", "restaurant", "warehouse", ""],
    // The new kind of site shares the word, or the name never mentioned the old one.
    ["Warehouse Rodent Program", "food warehouse", "distribution warehouse", "Warehouse Rodent Program"],
    ["Exterior Rodent Program", "restaurant", "warehouse", "Exterior Rodent Program"],
    ["Commercial Pest Service", "commercial kitchen", "warehouse", "Commercial Pest Service"],
  ])("%s", (name, was, now, expected) => expect(forNewSite(name, was, now)).toBe(expected));
});
