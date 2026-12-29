import { describe, expect, it } from "vitest";
import { factsOf, readFacts, splitEvidence } from "@/lib/quote/read";
import { customerAsk, isAsk } from "@/lib/composer/facts";
import { wordDiff } from "@/lib/wordDiff";

const kinds = (t: string) => readFacts(t).map((f) => f.kind);
const one = <K extends Parameters<typeof factsOf>[1]>(t: string, kind: K) => factsOf(readFacts(t), kind)[0];

describe("everyday phrasing is read the same way", () => {
  it.each([
    ["two visits a month", { kind: "twice_monthly" }],
    ["Service twice a month", { kind: "twice_monthly" }],
    ["every other week", { kind: "biweekly" }],
    ["every two weeks", { kind: "biweekly" }],
    ["once a week", { kind: "weekly" }],
    ["monthly service", { kind: "monthly" }],
    ["quarterly", { kind: "quarterly" }],
  ])("%s", (said, frequency) => expect(one(said, "cadence")?.frequency).toMatchObject(frequency));

  it("a range of months is a schedule only when service happens in it", () => {
    expect(one("Mosquito treatment June through September.", "cadence")?.frequency).toMatchObject({ kind: "seasonal", seasonalMonths: [6, 7, 8, 9] });
    expect(one("Service every two weeks from May to September.", "cadence")?.frequency).toMatchObject({ kind: "seasonal", seasonalBase: "biweekly", seasonalMonths: [5, 6, 7, 8, 9] });
    expect(one("Activity rose from June to August.", "cadence")).toBeUndefined();
    expect(one("We open every station on both monthly visits.", "cadence")?.frequency).toEqual({ kind: "twice_monthly" });
    expect(one("The rest follow at the second monthly visit.", "cadence")).toBeUndefined();
    expect(one("The agreement covers 12 monthly visits.", "cadence")?.frequency).toEqual({ kind: "monthly" });
    // A name or a plain adjective names no months.
    expect(one("Seasonal Perimeter Treatment", "cadence")).toBeUndefined();
  });

  it("four visits a month is not weekly", () => {
    expect(one("Service it four times a month.", "cadence")?.frequency.kind).not.toBe("weekly");
    expect(one("Service it every week.", "cadence")?.frequency.kind).toBe("weekly");
  });

  it.each([
    ["$500 per visit", 50000, "visit"],
    ["$500 a visit", 50000, "visit"],
    ["$500 each time we come out", 50000, "visit"],
    ["$1,250.50 per month", 125050, "month"],
    ["$800/month", 80000, "month"],
  ])("%s", (said, cents, unit) => expect(one(`Charge ${said}.`, "price")).toMatchObject({ cents, unit }));

  it.each([
    ["No setup fee.", "initial", "zero"],
    ["Nothing up front.", "initial", "zero"],
    ["We waived the initial charge.", "initial", "waived"],
    ["No equipment charge.", "equipment", "zero"],
    ["Equipment is included.", "equipment", "included"],
    ["No additional fees.", "extra", "zero"],
  ])("%s", (said, fee, state) => expect(factsOf(readFacts(said), "fee")).toContainEqual(expect.objectContaining({ fee, state })));

  it("keeps the site total and the visit count apart", () => {
    const facts = readFacts("There are 84 stations there already. We check 28 each visit.");
    expect(facts).toContainEqual(expect.objectContaining({ kind: "devices", count: 84, status: "existing" }));
    expect(facts).toContainEqual(expect.objectContaining({ kind: "coverage", count: 28 }));
  });

  it("\"every one\" is not a count of one", () => {
    expect(one("Orkin will service 130 stations, with every one covered over 3 visits.", "cover_all")).toMatchObject({ count: undefined, every: { n: 3, unit: "visit" } });
    expect(one("Every one of the 120 stations is inspected once per month.", "cover_all")).toMatchObject({ count: 120, every: { n: 1, unit: "month" } });
  });

  it("a sentence it can't read produces nothing", () => {
    expect(kinds("The parking lot was repaved last summer.")).toEqual([]);
    expect(kinds("Thanks, talk soon!")).toEqual([]);
  });

  it("a budget or an hourly rate is never the price", () => {
    for (const t of ["Their budget is $400 a month.", "Our labor runs $180 an hour."]) {
      const p = one(t, "price");
      expect(p?.role ?? "ask").not.toBe("recurring");
      expect(["ask", "labor", undefined]).toContain(p?.role);
    }
  });

  it.each([
    ["The customer just wrote: “Can you check all 120 stations at every visit for the same price?”", "Can you check all 120 stations at every visit for the same price?"],
    ["The customer just wrote: Can you check all 120 stations at every visit for the same price?", "Can you check all 120 stations at every visit for the same price?"],
    ["Dana got back to me with \"do all 120 every visit for $450\".", "do all 120 every visit for $450"],
    ["Their reply: \"Can you do 80 stations?\"", "Can you do 80 stations?"],
    ["Customer’s email: we only have $400 a month", "we only have $400 a month"],
    ["Message from the customer: \"Please come weekly.\"", "Please come weekly."],
  ])("the customer's own words are evidence: %s", (said, evidence) => {
    const r = splitEvidence(said);
    expect(r.evidence).toBe(evidence);
    expect(readFacts(r.directions)).toEqual([]);
  });

  it.each(["Customer: Harbor Point Logistics. Charge $500 per visit.", "Text: rodent service at $300 per month", "Lower it to $450 per visit, they asked for a discount."])("the rep's own words stay directions: %s", (said) => expect(splitEvidence(said)).toEqual({ directions: said, evidence: "" }));

  it("a pasted e-mail is evidence, not direction", () => {
    const { directions, evidence } = splitEvidence("Reword the opening.\n\nFrom: Dana Sample <dana@example.com>\nSubject: Pricing\nCan you do all 120 stations every visit for $450?");
    expect(directions).toContain("Reword the opening");
    expect(directions).not.toContain("$450");
    expect(evidence).toContain("$450");
  });
});

describe("word-by-word comparison", () => {
  it("marks only what changed", () => {
    expect(wordDiff("Charge $500 per visit.", "Charge $465 per visit.")).toEqual([
      { text: "Charge ", kind: "same" },
      { text: "$500", kind: "removed" },
      { text: "$465", kind: "added" },
      { text: " per visit.", kind: "same" },
    ]);
  });
  it("handles added and removed text at the ends", () => {
    expect(wordDiff("", "New text")).toEqual([{ text: "New text", kind: "added" }]);
    expect(wordDiff("Old text", "")).toEqual([{ text: "Old text", kind: "removed" }]);
    expect(wordDiff("Same", "Same")).toEqual([{ text: "Same", kind: "same" }]);
  });
  it("both sides can be rebuilt from the result", () => {
    const a = "We inspect 60 stations at the first visit and 60 at the second.";
    const b = "We inspect all 120 stations at both visits each month.";
    const d = wordDiff(a, b);
    expect(d.filter((x) => x.kind !== "added").map((x) => x.text).join("")).toBe(a);
    expect(d.filter((x) => x.kind !== "removed").map((x) => x.text).join("")).toBe(b);
  });
});

describe("asking is not deciding", () => {
  it.each(["The customer wants weekly service.", "They want 10% off.", "Could they get all 120 at every visit?", "“Can you check all 120 stations at every visit for the same price?”", "The manager is asking for a lower price."])("%s", (said) => {
    expect(isAsk(said)).toBe(true);
    expect(customerAsk(said)).toBeTruthy();
  });
  it.each(["The customer asked for all 120 every visit and we agreed at $600 per visit.", "Lower it to $450 per visit, they asked for a discount.", "The customer approved $450 per visit.", "Can you make it monthly?", "Change it to $450 per visit."])("%s", (said) => expect(isAsk(said)).toBe(false));
  it("in a first request, what the customer wants is the job", () => expect(isAsk("The customer wants monthly service.", false)).toBe(false));
  it("a question about a figure is not a request to change the deal", () => expect(customerAsk("How much is that a year?")).toBeNull());
});
