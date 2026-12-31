import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localNew } from "@/lib/composer/local";
import { pretendDesktop } from "@/lib/desktop/scope";
import { kickoffEmail } from "@/lib/ops/email";
import { kickoffOf, openQuestions } from "@/lib/ops/kickoff";
import { placeIn, routeNames, scopeState, siteCheck, taskLine, tasksOf } from "@/lib/ops/tasks";
import { wasSeen } from "@/lib/quote/seen";
import { commercialKey } from "@/lib/quote/key";
import { addTerm } from "@/lib/quote/ledger";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { storyOf } from "@/lib/story/resolve";
import type { Proposal, QuoteTerm } from "@/lib/types";
import { settings, version } from "./helpers";

/** Fictional throughout. */
const ASK = "Proposal for Meridian Fold Demo Warehouse, a warehouse in Toledo, Ohio. Offer exterior rodent monitoring twice per month at $600 per service. There are 80 existing exterior stations. Inspect 40 per service on alternating routes A and B so every station is checked monthly. Check Dock 4 on both services. No initial charge.";
const job = (ask: string, ...later: string[]): Proposal => {
  const p = localNew(ask, [], { length: "auto" }, { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES, length: "auto" as const }).proposal;
  p.chat = [ask, ...later].map((text, i) => ({ id: `t${i}`, role: "user" as const, text, at: "2026-12-31T00:00:00.000Z" }));
  return p;
};
const term = (p: Proposal, t: Partial<QuoteTerm> & Pick<QuoteTerm, "kind">) => addTerm(p, { state: "confirmed", origin: "request", source: "", programId: null, ...t } as never);
const lines = (p: Proposal) => tasksOf(p).tasks.map((t) => [t.title, t.when, t.action]);
beforeEach(() => pretendDesktop(true));
afterEach(() => pretendDesktop(null));

describe("the branch gets one action for each place and route", () => {
  it("Dock 4 on both services first, then route A and route B with 40 each", () => {
    const p = job(ASK);
    expect(lines(p)).toEqual([
      ["Dock 4", "Both services", "Check Dock 4."],
      ["Route A", "First service each month", "Inspect 40 exterior bait stations."],
      ["Route B", "Second service each month", "Inspect the other 40 exterior bait stations."],
    ]);
    expect(tasksOf(p).start.map((t) => t.action)).toEqual(["Find the 80 existing exterior bait stations and confirm the count.", "Write down which stations belong to Route A and which to Route B."]);
    // Nobody promised a report, so none is listed.
    expect(tasksOf(p).commitments).toEqual([]);
  });
  it("the same whether the AI filed it as a concern, a report or a promise, and never twice", () => {
    for (const add of [
      (p: Proposal) => term(p, { kind: "record", text: "We will check Dock 4 at both services.", source: "Check Dock 4 on both services." }),
      (p: Proposal) => term(p, { kind: "instruction", topic: "promise", text: "Dock 4 will be checked at both services.", source: "Check Dock 4 on both services." }),
      (p: Proposal) => term(p, { kind: "concern", basis: "reported", text: "Rodents were reported near Dock 4.", source: "Rodents were reported near Dock 4." }),
    ]) {
      const p = job(ASK);
      add(p);
      expect(lines(p).map((x) => x[0])).toEqual(["Dock 4", "Route A", "Route B"]);
      expect(tasksOf(p).commitments).toEqual([]);
      const sheet = JSON.stringify(kickoffOf(p));
      expect(sheet).not.toMatch(/Check the reported concern|Check the inspection finding|Report as promised/);
    }
    // Without a chat, for example after an import, the terms are enough.
    const p = job(ASK);
    p.chat = [];
    term(p, { kind: "instruction", topic: "promise", text: "Dock 4 is checked at both services.", source: "Check Dock 4 on both services." });
    expect(lines(p)[0]).toEqual(["Dock 4", "Both services", "Check Dock 4."]);
  });
  it("what is known about a place stands with its task, with who saw it", () => {
    const p = job(ASK);
    term(p, { kind: "concern", basis: "observed", text: "Daylight was found under the door at Dock 4 during the site inspection.", source: "I saw daylight under the door at Dock 4." });
    term(p, { kind: "concern", basis: "reported", text: "Droppings were reported along the east wall.", source: "They reported droppings along the east wall." });
    term(p, { kind: "concern", basis: "reported", text: "Two damaged cartons were reported after overnight deliveries.", source: "They reported two damaged cartons after overnight deliveries." });
    const { tasks } = tasksOf(p);
    expect(tasks.map((t) => [t.title, t.when])).toEqual([
      ["Dock 4", "Both services"],
      ["East wall", "First service"],
      ["What was reported", "First service"],
      ["Route A", "First service each month"],
      ["Route B", "Second service each month"],
    ]);
    expect(tasks[0].known).toEqual([{ text: "Daylight was found under the door at Dock 4 during the site inspection.", seen: true }]);
    expect(tasks[1].action).toBe("Check the east wall.");
    expect(tasks[2].known.map((k) => k.seen)).toEqual([false]);
    // "I saw" is a sighting, whatever the AI filed it as.
    expect(wasSeen({ basis: "reported", source: "I saw daylight under the door at Dock 4." })).toBe(true);
    expect(wasSeen({ basis: "reported", source: "They saw a mouse at Dock 4." })).toBe(false);
    expect(taskLine(tasks[0])).toBe("Dock 4, both services: Check Dock 4. Daylight was found under the door at Dock 4 during the site inspection.");
  });
  it("a promise the rep dictated is listed as long as the customer can read it", () => {
    const say = "Add one sentence: we will go over the Dock 4 findings with the warehouse manager after 60 days.";
    const p = job(ASK, say);
    // Said, but not in the document: nobody was promised anything.
    expect(tasksOf(p).commitments).toEqual([]);
    p.story = structuredClone(storyOf(p));
    p.story.blocks.push({ kind: "paragraph", id: "x", priority: 1, text: "Thank you for the walk. We'll go over the Dock 4 findings with your warehouse manager after 60 days." });
    expect(tasksOf(p).commitments).toEqual([{ text: "We'll go over the Dock 4 findings with your warehouse manager after 60 days.", source: say, report: false }]);
    // It is a promise and no task, and it is never listed twice.
    expect(lines(p).map((x) => x[0])).toEqual(["Dock 4", "Route A", "Route B"]);
    term(p, { kind: "instruction", topic: "promise", text: "We will go over the Dock 4 findings with the warehouse manager after 60 days.", source: say });
    expect(tasksOf(p).commitments).toHaveLength(1);
    // What the service does anyway is not a promise of its own.
    const q = job(ASK, "We will inspect the stations twice a month.");
    q.story = structuredClone(storyOf(q));
    q.story.blocks.push({ kind: "paragraph", id: "y", priority: 1, text: "We will inspect the stations twice a month." });
    expect(tasksOf(q).commitments).toEqual([]);
  });
  it("confirmed reports and promises are listed on their own, word for word", () => {
    const p = job(ASK);
    term(p, { kind: "record", text: "We will document activity and access issues after each visit.", source: "Document activity and access issues after each visit." });
    term(p, { kind: "instruction", topic: "promise", text: "After 60 days, we will compare our Dock 4 inspection records with your receiving log.", source: "Add one sentence: we will compare our Dock 4 inspection records with their receiving log after 60 days." });
    term(p, { kind: "instruction", topic: "access", text: "Check in at the guard house.", source: "Technicians check in at the guard house." });
    expect(tasksOf(p).commitments.map((c) => [c.report, c.text])).toEqual([
      [true, "We will document activity and access issues after each visit."],
      [true, "After 60 days, we will compare our Dock 4 inspection records with your receiving log."],
    ]);
    const site = kickoffOf(p).sites[0];
    expect(site.lists.find((l) => l.key === "access")!.items).toEqual(["Check in at the guard house."]);
    expect(site.lists.find((l) => l.key === "reporting")!.items).toHaveLength(2);
  });
  it("a word taken back is no task any more, and a customer's email is none", () => {
    expect(lines(job(ASK, "Don't check Dock 4 on both services after all.")).map((x) => x[0])).toEqual(["Route A", "Route B"]);
    expect(lines(job(ASK, 'The customer wrote: "Please check the break room at every visit."')).map((x) => x[0])).toEqual(["Dock 4", "Route A", "Route B"]);
  });
  it.each([
    ["Check Dock 4 on both services.", "Dock 4", true],
    ["At every visit, check the compactor.", "Compactor", false],
    ["The north wall is inspected at each service.", "North wall", false],
    ["Inspect the trash room every time.", "Trash room", false],
    ["Check all 80 stations at every visit.", null, false],
    ["Inspect 40 per service on alternating routes A and B.", null, false],
    ["Service the stations at each visit.", null, false],
  ])("%s", (s, place, both) => expect(siteCheck(s)).toEqual(place ? { place, both } : null));
  it("reads places and route names, and leaves the customer's own name alone", () => {
    expect(placeIn("Rodent activity was reported near the loading docks at Harbor Point Logistics.", ["Harbor Point Logistics"])).toBe("Loading docks");
    expect(placeIn("Rodents were reported at Meridian Fold Demo Warehouse.", ["Meridian Fold Demo Warehouse"])).toBeNull();
    expect(placeIn("Mice were seen by staff at night.")).toBeNull();
    expect(routeNames(["Alternate routes A, B and C."], 3)).toEqual(["Route A", "Route B", "Route C"]);
    expect(routeNames(["Route 1 covers the docks. Route 2 covers the yard."], 2)).toEqual(["Route 1", "Route 2"]);
    expect(routeNames(["Two groups take turns."], 2)).toBeNull();
    expect(
      lines(job(ASK.replace(" on alternating routes A and B", "")))
        .slice(1)
        .map((x) => x[0]),
    ).toEqual(["First group", "Second group"]);
  });
  it("one-time work and services without devices have their own single action", () => {
    const once = job("One-time rodent station installation only for Sample Ridge Foods in Toledo, OH. Install 60 exterior bait stations for a flat $4,800 including equipment and labor. No recurring service.");
    expect(lines(once)).toEqual([["Installation", "On the job", "Install the 60 exterior bait stations and record where each one stands."]]);
    const ants = job("Ant treatment for Sample Ridge Foods in Toledo, OH, once a month at $95 per visit. No setup fee.");
    expect(lines(ants)).toHaveLength(1);
  });
});

describe("open questions stay open, and a draft says that it is one", () => {
  it("contact and access are asked, not made up", () => {
    const k = kickoffOf(job(ASK));
    expect(openQuestions(k).map((q) => q.id)).toEqual(expect.arrayContaining(["contact", "access", "address", "date"]));
    expect(JSON.stringify(k.sites)).not.toMatch(/Meet the site contact/);
    expect(k.sites[0].lists.find((l) => l.key === "reporting")!.items).toEqual(["Nobody promised a particular report."]);
  });
  it("draft, approved and sold are told apart on the page, the sheet and in the email", () => {
    const p = job(ASK);
    expect(scopeState(p)).toMatchObject({ tag: "Draft scope", tone: "warn" });
    expect(kickoffOf(p).sites[0].services[0].lists[0].title).toBe("Draft scope");
    expect(kickoffEmail(p, kickoffOf(p), "preview").body).toMatch(/Draft scope\n[\s\S]*Tasks, in this order\n1\. Dock 4, both services: Check Dock 4\./);
    const approved: Proposal = { ...p, status: "approved", approvedSnapshot: { approvedAt: "2026-12-30T12:00:00.000Z", version: 1, prices: {}, key: commercialKey(p) } as never };
    expect(scopeState(approved)).toMatchObject({ tag: "Approved scope", tone: "ok" });
    expect(scopeState({ ...p, sold: { version: 1, key: commercialKey(p), at: "2026-12-30T12:00:00.000Z", versionId: "v" } })).toMatchObject({ tag: "Sold scope", tone: "ok" });
    expect(scopeState({ ...p, sold: { version: 1, key: "other", at: "2026-12-30T12:00:00.000Z", versionId: "v" } })).toMatchObject({ tag: "Changed since the sale", tone: "warn" });
  });
  it("phones and tablets keep the sheet they had", () => {
    pretendDesktop(false);
    const k = kickoffOf(job(ASK));
    expect(k.plan).toBeUndefined();
    expect(k.sites[0].lists.map((l) => l.title)).toContain("First visit checklist");
    expect(k.sites[0].services[0].lists[0].title).toBe("Quoted scope");
  });
});
