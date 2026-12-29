import { describe, expect, it } from "vitest";
import { displayAsked, displayLabel, noteDisplay, wishesOf, writeDisplay } from "@/lib/quote/display";
import { shownTotals, totalsFor } from "@/lib/quote/totals";
import { lengthAsked, LENGTH_REQUEST, setLength } from "@/lib/composer/length";
import { termsOf, writeTerms } from "@/lib/quote/ledger";
import { commercialKey, documentKey } from "@/lib/quote/key";
import { matchReport } from "@/lib/quote/match";
import { chargesOf } from "@/lib/quote/charges";
import { localNew } from "@/lib/composer/local";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import type { DocLength, Proposal } from "@/lib/types";
import { settings, version } from "./helpers";

const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES };
const read = (s: string) => displayAsked(s).map((a) => `${a.on ? "+" : "-"}${a.show}`).join(" ");
const tell = (p: Proposal, ...said: string[]) => {
  for (const s of said) noteDisplay(p, s);
  writeTerms(p, SEED_EQUIPMENT);
  return p;
};
const quote = (text: string) => localNew(text, [], { length: "two_page" }, deps).proposal;

/** What a rep types, and what it means for the document. Empty: it says nothing about how the document is shown. */
const SAID: [string, string][] = [
  ["add one fly light $290 for equipment. actually make service $205 per visit. DO NOT do any totals.", "-total"],
  ["Same monthly exterior service. No all location total.", "-total"],
  ["Keep it two pages. No price on page one. White background, black text, Orkin red, no fancy illustrations.", "-price_first +look"],
  ["go completely different, white background, editorial, no photos, keep my pricing", "-photos +look"],
  ["Make page two shorter and put the agreement last", "+agreement"],
  ["Completely different design", "+look"],
  ["No photos", "-photos"],
  // Which picture that is, Claude says by its number.
  ["use the third picture first", ""],
  ["use picture 2 on the cover", ""],
  ["use the third picture first and make it landscape", "+look"],
  ["move the investment up", "+price_first +look"],
  // Totals
  ["No totals", "-total"],
  ["leave the totals off", "-total"],
  ["don't add it up", "-total"],
  ["no subtotals or rollups", "-total"],
  ["No totals, just per visit price", "-total"],
  ["No annual total", "-total_annual"],
  ["do not annualize it", "-total_annual"],
  ["No monthly or annual totals", "-total_annual -total_monthly"],
  ["Hide the equipment total", "-total_one_time"],
  ["show the monthly total", "+total_monthly"],
  ["show the monthly cost", "+total_monthly"],
  ["Include a total for equipment", "+total_one_time"],
  ["with monthly total and equipment total", "+total_monthly +total_one_time"],
  ["total it up", "+total"],
  ["No totals except the monthly total", "-total +total_monthly"],
  ["No totals, but show the monthly total", "-total +total_monthly"],
  ["No totals. Show the annual total.", "-total +total_annual"],
  ["show the monthly price as $430", ""],
  ["add 10 stations total", ""],
  ["there are 120 stations total", ""],
  ["We need a total of four visits", ""],
  ["no change to the total", ""],
  ["what's the total?", ""],
  // Where prices stand
  ["No pricing on page one", "-price_first"],
  ["leave pricing off the cover", "-price_first"],
  ["put the price on page two", "-price_first"],
  ["no pricing until page two", "-price_first"],
  ["Prices at the end", "-price_first"],
  ["price on page one is fine", "+price_first"],
  ["price is due at the end of the month", ""],
  // Prices at all
  ["Don't show any prices", "-prices"],
  ["leave the pricing out", "-prices"],
  ["put the pricing back", "+prices"],
  ["No price increase", ""],
  ["no price yet", ""],
  ["No price for the equipment", ""],
  ["No cost for the initial", ""],
  // Photos and the agreement
  ["take the pictures out", "-photos"],
  ["use my photos", "+photos"],
  ["no photos of the kitchen", ""],
  ["attach our agreement", "+agreement"],
  ["leave out the agreement", "-agreement"],
  ["include a 12-month agreement", ""],
  ["The agreement is 12 months", ""],
  // The look
  ["make it landscape", "+look"],
  ["keep the layout but make the background white", "+look"],
  ["the look is too busy", "+look"],
  ["Lead with the findings", "+look"],
  ["landscape maintenance is separate", ""],
  ["fly light near the black door", ""],
  ["white-footed mice", ""],
  ["It looks like mice are entering at dock 4", ""],
  ["The dock looks good now", ""],
  ["They want a new format for reports", ""],
  ["keep the same scope but completely different service", ""],
  ["keep the same design", ""],
  // Somebody else's words
  ['The customer said "no photos please and no totals"', ""],
];

describe("how the rep wants things shown", () => {
  it.each(SAID)("%s", (said, means) => expect(read(said)).toBe(means));

  const deal = () => quote("Packaging plant in Toledo, OH for Birch Hall. 16 existing interior monitors and 20 existing exterior stations. Two visits per month at $205 a visit. Equipment $900 billed once. No setup fee.");

  it("directions are remembered, change no price, and the latest one counts", () => {
    const p = deal();
    const [deal0, doc0] = [commercialKey(p), documentKey(p)];
    tell(p, "No totals. No price on page one. No photos.");
    expect(p.document.options.show).toEqual({ noTotals: true, priceLater: true, noPhotos: true });
    expect(commercialKey(p)).toBe(deal0);
    expect(documentKey(p)).not.toBe(doc0);
    tell(p, "Price on page one is fine.", "Show the monthly total.");
    expect(p.document.options.show).toEqual({ totals: ["monthly"], noPhotos: true });
    expect(termsOf(p).filter((t) => t.kind === "display").map(displayLabel)).toEqual(["No totals", "No photos", "Price near the front", "Show the monthly total"]);
  });

  it("a completely new look forgets earlier looks, never the photo or total rules", () => {
    const p = tell(deal(), "Dark background. No photos. No totals.", "Make the headlines bigger.");
    expect(wishesOf(p)).toEqual(["Dark background.", "Make the headlines bigger."]);
    tell(p, "Go completely different, white background, editorial.");
    expect(wishesOf(p)).toEqual(["Go completely different, white background, editorial."]);
    expect(p.document.options.show).toEqual({ noTotals: true, noPhotos: true });
    expect(p.document.options.layout).toBe("designed");
  });

  it("removing a direction takes it out of the document options", () => {
    const p = tell(deal(), "No photos.");
    p.terms = termsOf(p).filter((t) => t.kind !== "display");
    writeDisplay(p);
    expect(p.document.options.show).toBeUndefined();
  });

  it("totals are exact and only there when asked for", () => {
    const p = deal();
    expect(chargesOf(p).map((c) => [c.cents, c.unit])).toEqual([[20500, "visit"], [90000, "once"]]);
    expect(shownTotals(p).list).toEqual([]);
    tell(p, "Show the monthly total.");
    expect(shownTotals(p).list).toMatchObject([{ kind: "monthly", cents: 41000 }]);
    expect(totalsFor(p, ["annual"]).list[0].cents).toBe(20500 * 24);
  });

  it("a weekly service has no fixed monthly total, and the reason is given instead of a number", () => {
    const p = tell(quote("Weekly rodent service for Birch Hall in Toledo, OH, 20 existing exterior stations, $95 per visit, no setup fee."), "Show the monthly total.");
    expect(shownTotals(p)).toMatchObject({ list: [], missing: [{ kind: "monthly" }] });
  });

  it("the finished file is checked against every direction", () => {
    const p = tell(deal(), "No totals. No price on page one. No photos.");
    const file = (pages: string[], pictures = 0) => matchReport(p, { pdfText: pages.join(" "), pages, pictures }).findings.map((f) => f.title);
    const good = ["Birch Hall 16 interior monitors 20 exterior stations two visits per month", "$205.00 per visit $900.00 billed once no setup fee"];
    const broken = ["A price is on page one", "A total is printed", "A photo is in the document"];
    const found = (pages: string[], pictures?: number) => file(pages, pictures).filter((t) => broken.includes(t));
    expect(found(good)).toEqual([]);
    expect(found([`${good[0]} $205.00 per visit`, good[1]])).toEqual([broken[0]]);
    expect(found([good[0], `${good[1]} Monthly total $410.00`])).toEqual([broken[1]]);
    expect(found(good, 2)).toEqual([broken[2]]);
  });
});

describe("length in plain words", () => {
  const first: [string, string][] = [
    ["Create a one page proposal", "one_page"],
    ["two-page proposal for a clinic", "two_page"],
    ["A short proposal please", "short"],
    ["3 to 4 pages", "short"],
    ["Make it detailed, 8 pages", "auto 8"],
    ["a 15 page proposal", "auto 15"],
    ["The customer sent a 12 page RFP. Quote it.", ""],
    ["Quote the warehouse, $500 a visit", ""],
  ];
  it.each(first)("in a first request: %s", (said, means) => {
    const a = lengthAsked(said, false);
    expect(a ? [a.length, a.pages].filter(Boolean).join(" ") : "").toBe(means);
  });
  const later: [string, string][] = [
    ["Make it two pages", "two_page"],
    ["cut page two in half", ""],
    ["Make page two shorter and put the agreement last", ""],
    ["Move the price to the second page", ""],
    ["make it shorter", "-1"],
    ["it's too long", "-1"],
    ["make it more detailed", "1"],
    ["Change 48 to 50 per visit", ""],
  ];
  it.each(later)("in a revision: %s", (said, means) => {
    const a = lengthAsked(said, true);
    expect(a ? String(a.length ?? a.step) : "").toBe(means);
  });
  it("the length menu says it in words that are read back as the same length", () => {
    for (const [length, said] of Object.entries(LENGTH_REQUEST) as [DocLength, string][]) {
      const a = lengthAsked(said, true);
      expect([a?.length, a?.pages ?? null], said).toEqual([length, null]);
    }
  });
  it("shorter goes one step down, and a page count gives way to a picked length", () => {
    const p = quote("Rodent service for Birch Hall, 20 existing exterior stations, monthly, $95 per visit.");
    const at = () => [p.document.options.length, p.document.options.pages ?? null];
    setLength(p, { length: "auto", pages: 8 });
    expect(at()).toEqual(["auto", 8]);
    setLength(p, { step: -1 });
    expect(at()).toEqual(["auto", 6]);
    setLength(p, { length: "two_page" });
    expect(at()).toEqual(["two_page", null]);
    setLength(p, { step: -1 });
    expect(at()).toEqual(["one_page", null]);
    setLength(p, { step: 1 });
    expect(at()).toEqual(["auto", null]);
  });
});
