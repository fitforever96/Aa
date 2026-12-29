import "fake-indexeddb/auto";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { NumberField } from "@/components/ui";
import { readBackup } from "@/components/settings/RestoreSheet";
import { ownFigures } from "@/components/proposal/AskClaude";
import { priceOf } from "@/components/proposal/LiveEstimate";
import { createProposal, saveProfile } from "@/lib/actions";
import { suggestions } from "@/lib/composer/suggest";
import { trialQuote } from "@/lib/composer/trial";
import { db, ensureSeeded, exportBackup, saveProposal, setDB, StudioDB } from "@/lib/db";
import { devicesPerVisit, setPerVisit } from "@/lib/engine/coverage";
import { priceProposal } from "@/lib/engine/pricing";
import { EXAMPLES } from "@/lib/examples";
import { buildPdfModel } from "@/lib/pdf/model";
import { runQC, stepFor } from "@/lib/qc";
import { adoptEdits } from "@/lib/quote/ledger";
import { readFacts } from "@/lib/quote/read";
import { STEPS } from "@/components/proposal/types";
import type { Proposal, ServiceProgram } from "@/lib/types";
import { deviceProgram, proposalWith } from "./helpers";

/** What a person meets who opens the app for the first time. */

beforeEach(async () => {
  const d = new StudioDB(`first-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
const override = (cents: number, more: Partial<NonNullable<ServiceProgram["pricing"]["recurringOverride"]>> = {}) => ({ cents, locked: false, lockedAt: null, note: "", ...more });
const qc = (p: Proposal, id: string) => runQC(p).find((c) => c.id === id);

describe("The sender", () => {
  it("is asked for once, and then printed on proposals that were already started", async () => {
    const p = await createProposal();
    expect(p.document.preparedBy).toEqual([]);
    expect(buildPdfModel(p, []).preparedBy).toEqual([]);
    expect(qc(p, "doc_brand")!.status).toBe("warn");
    const other = await createProposal();
    await saveProposal({ ...other, document: { ...other.document, preparedBy: [{ name: "Casey Other", title: "", phone: "", email: "" }] } });
    await saveProfile({ name: "Jordan Sample", title: "Account Manager", phone: "(313) 555-0142" });
    expect((await db().proposals.get(p.id))!.document.preparedBy.map((x) => x.name)).toEqual(["Jordan Sample"]);
    expect((await db().proposals.get(other.id))!.document.preparedBy.map((x) => x.name)).toEqual(["Casey Other"]);
    expect((await createProposal()).document.preparedBy[0].phone).toBe("(313) 555-0142");
  });
  it("is never printed as an empty line", () => {
    const p = proposalWith(deviceProgram(4, 10));
    p.document.preparedBy = [{ name: " ", title: "", phone: "", email: "" }];
    expect(buildPdfModel(p, []).preparedBy).toEqual([]);
  });
});

describe("Examples and ideas", () => {
  it("every example is a complete job, without a program nobody asked for", () => {
    expect(EXAMPLES.length).toBeGreaterThan(1);
    for (const e of EXAMPLES) {
      expect(e.text).not.toMatch(/gold medal/i);
      expect(e.text, e.title).toMatch(/\$\d/);
      expect(readFacts(e.text).length, e.title).toBeGreaterThan(0);
    }
  });
  it("suggests only what makes sense for the proposal", () => {
    const p = proposalWith(deviceProgram(4, 10));
    const labels = (pages: number) => suggestions(p, pages).map((x) => x.label);
    expect(labels(3)).toContain("Make it one page");
    expect(labels(1)).not.toContain("Make it one page");
    p.document.options.show = { ...p.document.options.show, noPrices: true };
    expect(labels(3)).not.toContain("Change the price");
    // A sentence the rep still has to finish is never sent as it is.
    p.document.options.show = {};
    expect(suggestions(p, 1).filter((x) => /\$$/.test(x.say)).every((x) => x.open)).toBe(true);
  });
});

describe("Editing by hand", () => {
  it("a monthly price stays monthly", () => {
    const p = proposalWith(deviceProgram(4, 10, { kind: "twice_monthly" }));
    p.programs[0].pricing.recurringOverride = override(52000, { basis: "month" });
    const r = priceProposal(p)[0];
    expect(priceOf(r, p.programs[0], "service")).toMatchObject({ cents: 52000, monthly: true, words: null });
    expect(qc(p, `fin_rec_${p.programs[0].id}`)!.detail).toMatch(/\$520/);
    expect(qc(p, `fin_rec_${p.programs[0].id}`)!.detail).toMatch(/month/);
  });
  it("an included service is complete, and shown as included", () => {
    const p = proposalWith(deviceProgram(4, 10));
    p.programs[0].pricing.recurringOverride = override(0, { included: true });
    expect(priceOf(priceProposal(p)[0], p.programs[0], "service").words).toBe("Included");
    expect(qc(p, `fin_rec_${p.programs[0].id}`)!.status).toBe("pass");
  });
  it("a count for one kind of device leaves the others alone", () => {
    const before = proposalWith(deviceProgram(12, 60));
    const after = structuredClone(before);
    const [tin, station] = after.programs[0].equipment;
    setPerVisit(station, 30, 2);
    adoptEdits(before, after);
    expect(devicesPerVisit(after.programs[0].equipment.find((e) => e.id === station.id)!)).toBe(30);
    expect(devicesPerVisit(after.programs[0].equipment.find((e) => e.id === tin.id)!)).toBe(12);
  });
  it("the rep’s own rate is answered on this device, and anything else goes to Claude", () => {
    const p = proposalWith(deviceProgram(12, 60));
    const pricing = priceProposal(p);
    expect(ownFigures("What would the price be at $95 per hour?", p, pricing)[0]).toMatch(/\$95/);
    expect(ownFigures("Make the opening shorter and add a fly light for $300", p, pricing)).toEqual([]);
  });
});

describe("The checks before sending", () => {
  it("judge only what the chosen layout prints, and lead to a step that exists", () => {
    const p = proposalWith(deviceProgram(4, 10));
    p.document.options.layout = "designed" as never;
    const checks = runQC(p);
    expect(checks.some((c) => c.id === "doc_cover_image")).toBe(false);
    for (const c of checks) expect(STEPS[stepFor(c)], c.id).toBeTruthy();
  });
});

describe("A backup", () => {
  it("says what is in it before anything is changed, and refuses other files", async () => {
    await createProposal();
    const file = (x: unknown) => new File([typeof x === "string" ? x : JSON.stringify(x)], "backup.json");
    expect(await readBackup(file(await exportBackup()))).toMatchObject({ proposals: 1, documents: 0 });
    await expect(readBackup(file("not json"))).rejects.toThrow(/isn’t a Proposal Studio backup/);
    await expect(readBackup(file({ format: "something-else", data: {} }))).rejects.toThrow(/isn’t a Proposal Studio backup/);
  });
});

describe("The check in Settings", () => {
  it("compares the quote with what the sample job says", () => {
    const p = proposalWith(deviceProgram(0, 24, { kind: "monthly" }));
    p.programs[0].pricing.recurringOverride = override(18000);
    expect(trialQuote(p, 18000)).toMatchObject({ ok: true });
    const wrong = trialQuote(p, 19500);
    expect(wrong.ok).toBe(false);
    expect(wrong.detail).toMatch(/Expected 24 stations, monthly, \$195/);
  });
});

describe("a number with plus and minus", () => {
  it("its label belongs to the number, and each button says what it changes", () => {
    const html = renderToStaticMarkup(<NumberField label="Tin Cats" value={4} onChange={() => {}} stepper />);
    const own = html.match(/<label[^>]* for="([^"]+)"/)?.[1];
    expect(own).toBeTruthy();
    expect(html).toMatch(new RegExp(`<input[^>]* id="${own}"`));
    expect(html).toContain('aria-label="Decrease Tin Cats"');
    expect(html).toContain('aria-label="Increase Tin Cats"');
  });
});
