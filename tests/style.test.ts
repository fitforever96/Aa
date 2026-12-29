import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Body as StoryBody } from "@/lib/ai/tasks/story";
import { cleanStyle, namesIn, styleDocOf, styleFor } from "@/lib/style";
import { storyBody } from "@/lib/story/request";
import type { StyleNotes } from "@/lib/types";
import { PAST_STYLE } from "./industries";
import { deviceProgram, proposalWith } from "./helpers";

const PAST = readFileSync("scripts/live/papers/past-proposal.txt", "utf8");
const on = (over: Partial<StyleNotes> = {}): StyleNotes => ({ on: true, at: "2026-12-29", industry: "", job: "", outline: ["Opens with the problem"], pacing: "", sentences: ["[Who] reported [what]."], look: [], ...over });

describe("a finished proposal as a style reference", () => {
  it("knows the names in it", () => {
    const names = namesIn(PAST);
    for (const n of ["morgan", "lane", "storage", "building", "march"]) expect(names.has(n), n).toBe(true);
    for (const n of ["the", "route", "mice", "stations"]) expect(names.has(n), n).toBe(false);
  });
  it("keeps the way of writing and drops every line with a fact or a promise", () => {
    const s = cleanStyle(PAST_STYLE, PAST);
    expect(s.outline).toEqual(PAST_STYLE.outline.filter((x) => !/Casey/.test(x)));
    expect(s.sentences).toEqual(PAST_STYLE.sentences.slice(0, 2));
    expect(s.industry).toBe("Warehouse, distribution center");
    expect(JSON.stringify(s)).not.toMatch(/Harrow|Casey|Morgan|\d/);
  });
  it("leaves out counts, prices, brands, links and promises wherever they stand", () => {
    const s = cleanStyle({ industry: "Storage at Harrow Lane", job: "Gold Medal rodent work", outline: ["Shows 34 stations", "Explains Gold Medal reporting", "Links to www.example.com", "Shows the price by service"], pacing: "Four pages, 2 of them prices", sentences: ["We guarantee [result].", "We promise compliance at [place].", "At [place], we [action]."], look: ["Landscape, dark ground", "$612 in large type"] }, PAST);
    expect(s).toEqual({ industry: "", job: "", outline: ["Shows the price by service"], pacing: "", sentences: ["At [place], we [action]."], look: ["Landscape, dark ground"] });
  });
  it("finds a name at the start of a line, on the cover only, or two letters long", () => {
    const text = "Service proposal\nPrepared for Brightwater Commons\n\nWe met Riley at the loading dock on the east side. The rodent stations are read there first, and QX pays for the door repair.";
    const wire = (sentences: string[]) => cleanStyle({ industry: "", job: "", outline: [], pacing: "", sentences, look: [] }, text).sentences;
    expect(wire(["Riley confirms the date.", "At Brightwater, we [action].", "Brightwater keeps the doors closed.", "For QX, we start at [place].", "[Name] keeps the doors closed.", "The rodent stations are read first."])).toEqual(["[Name] keeps the doors closed.", "The rodent stations are read first."]);
    // An ordinary word stays, also when the document writes it with a capital somewhere.
    expect(cleanStyle({ industry: "Loading dock", job: "Rodent control", outline: ["Rodent work comes first"], pacing: "", sentences: [], look: [] }, `${text} Ask for the Rodent Report before the visit.`)).toMatchObject({ job: "Rodent control", outline: ["Rodent work comes first"] });
  });
  it("is used for the matching kind of job, and only when the rep approved it", () => {
    const p = proposalWith({ ...deviceProgram(0, 40), name: "Exterior Rodent Service" });
    p.property.propertyType = "Distribution center";
    const warehouse = { name: "a.pdf", style: on({ industry: "Warehouse, distribution center", job: "Rodent control" }) };
    const flats = { name: "b.pdf", style: on({ industry: "Apartments", job: "German cockroach cleanout" }) };
    const any = { name: "c.pdf", style: on() };
    expect(styleFor(p, "", [flats, any, warehouse])?.name).toBe("a.pdf");
    expect(styleFor(p, "", [flats, any])?.name).toBe("c.pdf");
    expect(styleFor(p, "", [flats])).toBeNull();
    expect(styleFor(p, "", [{ name: "a.pdf", style: { ...warehouse.style, on: false } }])).toBeNull();
    expect(styleFor(p, "This one is for an apartment complex with roaches", [flats])?.name).toBe("b.pdf");
  });
  it("goes to the writer as a way of writing, without anything else from that document", () => {
    const p = proposalWith(deviceProgram(0, 40));
    const body = storyBody(p, p.document.sections, { mode: "new", request: "Proposal for a warehouse", chat: [], prev: null, style: { ...on(), ...cleanStyle(PAST_STYLE, PAST) } });
    expect(StoryBody.parse(body).style).toEqual({ outline: PAST_STYLE.outline.filter((x) => !/Casey/.test(x)), pacing: PAST_STYLE.pacing, sentences: PAST_STYLE.sentences.slice(0, 2) });
    expect(JSON.stringify(body)).not.toMatch(/Harrow|Casey|612/);
  });
  it("keeps no text of a proposal made in the app, only the notes", () => {
    const p = proposalWith(deviceProgram(0, 40));
    p.story = { hero: { eyebrow: "", title: "", subtitle: "", tagline: "" }, blocks: [{ id: "a", kind: "paragraph", text: "Mice were seen at the dock.", priority: 1 }], source: "ai", updatedAt: "" } as never;
    const { doc, text } = styleDocOf(p);
    expect(text).toBe("Mice were seen at the dock.");
    expect(doc.text).toBe("");
    expect(JSON.stringify(doc)).not.toMatch(/Mice/);
  });
});
