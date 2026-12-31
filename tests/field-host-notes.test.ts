import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { restaurant } from "../scripts/samples";
import { toFacts } from "@/lib/composer/facts";
import { ensureSeeded, restoreVersion, saveProposal, setDB, snapshotVersion, StudioDB, withMapsOf } from "@/lib/db";
import type { FieldNote } from "@/lib/field/host";
import { addNotes, noteTargets, NotesConflict, startWithNotes } from "@/lib/field/notes";
import { addressOf, compareAddress, noteBlock, withNotesOf } from "@/lib/field/noteText";
import { buildPdfModel } from "@/lib/pdf/model";
import { priceProposal, priceText } from "@/lib/engine/pricing";
import { commercialKey, documentKey } from "@/lib/quote/key";
import { storyBody } from "@/lib/story/request";
import { storyOf } from "@/lib/story/resolve";
import type { Proposal } from "@/lib/types";
import { writerContext } from "@/lib/writer/aiPayload";
import { deviceProgram, proposalWith } from "./helpers";

/** The rep's observations on their way into a proposal. Every site is made up. */

let d: StudioDB;
beforeEach(async () => {
  setDB((d = new StudioDB(`field-notes-${Math.random()}`)));
  await ensureSeeded(d);
});
const at = new Date("2026-12-31T19:05:00Z");
const note: FieldNote = { site: "Birch Street Diner", address: "120 Birch St, Detroit, MI 48201", notes: "Door gap at the dock.\n\nLids open behind the kitchen." };
const birch = { line1: "120 N. Birch Street, Suite 4", city: "Detroit", state: "MI", zip: "48201" };
const site = async (name: string, over: Partial<Proposal> = {}, address = birch) => {
  const p = proposalWith(deviceProgram(6, 12));
  p.customer.name = p.property.name = name;
  p.property.address = { ...address };
  return saveProposal({ ...p, ...over }, d);
};
const stored = async (id: string) => (await d.proposals.get(id))!;
const to = (p: Proposal) => ({ id: p.id, revision: p.updatedAt });
const without = ({ internalNotes: _n, updatedAt: _u, ...rest }: Proposal) => rest;

describe("adding notes", () => {
  it("puts them behind what is there, under a heading, and changes nothing else", async () => {
    const p = await site("Birch Street Diner", { internalNotes: "Call before noon.\n" });
    const after = await addNotes({ to: to(p), note, at }, d);
    expect(after.internalNotes).toMatch(/^Call before noon\.\n\nField notes, Dec 31, 2026, \d{1,2}:05 [AP]M\nBirch Street Diner, 120 Birch St, Detroit, MI 48201\nDoor gap at the dock\.\n\nLids open behind the kitchen\.$/);
    expect(without(await stored(p.id))).toEqual(without(p));
    expect((await stored(p.id)).updatedAt > p.updatedAt).toBe(true);
    expect(await d.versions.count()).toBe(0);
    expect(await d.customers.count()).toBe(0);
  });

  it("twice the same is once, and new words are added", async () => {
    const p = await site("Birch Street Diner");
    const [one, two] = await Promise.allSettled([addNotes({ to: to(p), note, at }, d), addNotes({ to: to(p), note, at }, d)]);
    expect([one.status, two.status]).toEqual(["fulfilled", "fulfilled"]);
    const now = await stored(p.id);
    expect(now.internalNotes.match(/Door gap/g)).toHaveLength(1);
    await addNotes({ to: to(now), note: { ...note, notes: "Drain cover missing." }, at }, d);
    expect((await stored(p.id)).internalNotes.match(/Field notes,/g)).toHaveLength(2);
  });

  it("nothing goes into a proposal that is sold, closed, gone or has changed", async () => {
    const sold = await site("Meridian Works", { sold: { version: 1, key: "k", at: "2026-12-01", versionId: "v" } });
    await expect(addNotes({ to: to(sold), note }, d)).rejects.toThrow(/Meridian Works is sold, and what was sold stays as it is/);
    for (const [status, says] of [["awaiting_approval", /waiting for approval/], ["approved", /is approved/], ["sent", /was sent/], ["active", /active account/], ["archived", /is archived/]] as const) {
      const p = await site("Meridian Works", { status });
      await expect(addNotes({ to: to(p), note }, d)).rejects.toThrow(says);
      expect(await stored(p.id)).toEqual(p);
    }
    const open = await site("Birch Street Diner");
    await saveProposal({ ...open, title: "Changed elsewhere" }, d);
    await d.proposals.update(open.id, { updatedAt: "2027-01-01T00:00:00.000Z" });
    await expect(addNotes({ to: to(open), note }, d)).rejects.toThrow(NotesConflict);
    expect((await stored(open.id)).internalNotes).toBe("");
    // The rep looks again and confirms: then it goes.
    await addNotes({ to: to(await stored(open.id)), note }, d);
    expect((await stored(open.id)).internalNotes).toContain("Door gap");
    await d.proposals.delete(open.id);
    await expect(addNotes({ to: to(open), note }, d)).rejects.toThrow(/no longer on this device/);
  });

  it("a failed save changes nothing and can be tried again", async () => {
    const p = await site("Birch Street Diner");
    const put = vi.spyOn(d.proposals, "put").mockRejectedValueOnce(new Error("disk full"));
    await expect(addNotes({ to: to(p), note }, d)).rejects.toThrow("disk full");
    put.mockRestore();
    expect(await stored(p.id)).toEqual(p);
    await addNotes({ to: to(p), note }, d);
    expect((await stored(p.id)).internalNotes).toContain("Door gap");
  });
});

describe("a new proposal for the site", () => {
  it("has the name, the address and the notes, and is like any other new one", async () => {
    const p = await startWithNotes(note, at, d);
    expect(await d.proposals.count()).toBe(1);
    const s = await stored(p.id);
    expect([s.customer.name, s.property.name, s.status, s.title]).toEqual(["Birch Street Diner", "Birch Street Diner", "draft", "Commercial Pest Management Proposal"]);
    expect(s.property.address).toEqual({ line1: "120 Birch St", city: "Detroit", state: "MI", zip: "48201" });
    expect(s.internalNotes).toContain("Lids open behind the kitchen.");
    // Nothing that a public record says becomes a fact of the quote.
    expect([s.property.squareFeet, s.property.propertyType, s.property.facilityNotes, s.customer.contactName, s.customer.phone, s.research, s.terms ?? [], s.programs[0].equipment, s.chat ?? []]).toEqual([null, "", "", "", "", [], [], [], []]);
    expect(priceText(priceProposal(s)[0])).toBeFalsy();
  });
});

describe("which proposals are offered", () => {
  it("open ones, those at this address first, then the last one changed", async () => {
    const ids: string[] = [];
    for (const [name, over, address] of [
      ["Harbor Foods", {}, { line1: "9 Harbor Rd", city: "Romulus", state: "MI", zip: "48174" }],
      ["Birch Street Diner", {}, birch],
      ["No address yet", {}, { line1: "", city: "", state: "", zip: "" }],
      ["Sold here", { sold: { version: 1, key: "k", at: "2026-12-01", versionId: "v" } }, birch],
      ["Archived here", { status: "archived" }, birch],
      ["Sent elsewhere", { status: "sent" }, { line1: "4 Elm St", city: "Detroit", state: "MI", zip: "48201" }],
    ] as const) {
      const p = await site(name, over as Partial<Proposal>, address);
      ids.push(p.id);
      await d.proposals.update(p.id, { updatedAt: `2026-12-3${ids.length === 1 ? 1 : 0}T00:00:0${ids.length}.000Z` });
    }
    const { open, closed } = await noteTargets(note.address, d);
    expect(open.map((t) => [t.name, t.address, t.place])).toEqual([["Birch Street Diner", "same", "120 N. Birch Street, Suite 4, Detroit"], ["Harbor Foods", "other", "9 Harbor Rd, Romulus"], ["No address yet", "none", "Commercial Pest Management Proposal"]]);
    expect(closed).toEqual([expect.stringMatching(/^Sold here is sold/)]);
  });
});

describe("addresses", () => {
  it.each([
    ["120 Birch St, Detroit, MI 48201", ["120 Birch St", "Detroit", "MI", "48201"]],
    ["120 Birch St, Suite 4, Detroit, MI 48201-1234, USA", ["120 Birch St, Suite 4", "Detroit", "MI", "48201"]],
    ["120 Birch St, Detroit, Michigan", ["120 Birch St", "Detroit", "MI", ""]],
    ["120 Birch St, Detroit MI 48201", ["120 Birch St", "Detroit", "MI", "48201"]],
    ["120 Birch St, Detroit, MI, 48201", ["120 Birch St", "Detroit", "MI", "48201"]],
    ["Dock 4, behind the mill", ["Dock 4, behind the mill", "", "", ""]],
    ["", ["", "", "", ""]],
  ])("%s", (text, [line1, city, state, zip]) => expect(addressOf(text)).toEqual({ line1, city, state, zip }));

  it.each([
    ["same", "120 North Birch St, Detroit, MI 48201", birch],
    ["same", "120 N Birch, Detroit, MI", birch],
    ["same", "120 Birch St, Detroit, MI 48201", birch],
    ["other", "122 N Birch St, Detroit, MI 48201", birch],
    ["other", "120 N Birch St, Romulus, MI 48174", birch],
    ["other", "120 S Birch St, Detroit, MI 48201", birch],
    ["none", "120 Birch St, Detroit, MI", { line1: " ", city: "Detroit", state: "MI", zip: "" }],
  ] as const)("%s: %s", (is, text, address) => expect(compareAddress(text, address)).toBe(is));
});

describe("a proposal that is open in another window", () => {
  it("takes the new notes over, so its next save doesn't drop them", async () => {
    const p = await site("Birch Street Diner", { internalNotes: "Call before noon." });
    const typing = { ...p, internalNotes: "Call before noon. Ask for the back door.", title: "Typed a moment ago" };
    const now = await addNotes({ to: to(p), note, at }, d);
    const taken = withMapsOf(typing, now);
    expect(taken.title).toBe("Typed a moment ago");
    expect(taken.internalNotes).toBe(`Call before noon. Ask for the back door.\n\n${noteBlock(note, at)}`);
    // Once is enough, and what isn't new leaves the copy as it is.
    expect(withMapsOf(taken, now)).toBe(taken);
    expect(withMapsOf(typing, p)).toBe(typing);
    expect(withMapsOf(typing, undefined)).toBe(typing);
    expect(withNotesOf("Mine", "Somebody typed something else")).toBe("Mine");
  });

  it("an undone change keeps them, like a map that was drawn since", async () => {
    const p = await site("Birch Street Diner");
    const v = await snapshotVersion(p, "Before", "", d);
    await addNotes({ to: to(p), note, at }, d);
    expect((await restoreVersion(v.id, d, { keepMaps: true })).internalNotes).toBe(noteBlock(note, at));
    // Going back to an earlier version on purpose brings the notes of that time. What was there is kept as a version.
    expect((await restoreVersion(v.id, d)).internalNotes).toBe("");
    expect((await d.versions.toArray()).some((x) => x.snapshot.internalNotes.includes("Door gap"))).toBe(true);
  });
});

describe("what a customer and an AI get", () => {
  it("is the same with and without field notes", async () => {
    const p = await saveProposal({ ...restaurant(), status: "draft" }, d);
    const now = await addNotes({ to: to(p), note, at }, d);
    const ask = { mode: "full", request: "Make it shorter", chat: [], prev: null } as unknown as Parameters<typeof storyBody>[2];
    // New parts of a page get a random number. Here they count from one, so the two can be compared.
    let n = 0;
    vi.useFakeTimers({ toFake: ["Date"], now: at });
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}` as ReturnType<Crypto["randomUUID"]>);
    const seen = (x: Proposal) => (n = 0, { page: buildPdfModel(x, []), story: storyOf(x), key: documentKey(x), deal: commercialKey(x), prices: priceProposal(x), writer: writerContext(x), facts: toFacts(x), request: storyBody(x, x.document.sections, ask) });
    expect(now.internalNotes).toContain("Door gap");
    expect(JSON.stringify(seen(now))).toBe(JSON.stringify(seen(p)));
    expect(JSON.stringify(seen(now))).not.toMatch(/Door gap|Field notes|Lids open/);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
});
