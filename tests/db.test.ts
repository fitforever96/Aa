import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach } from "vitest";
import { StudioDB, setDB, ensureSeeded, getSettings, updateSettings, activeAssumptionVersion, publishAssumptions, saveProposal, snapshotVersion, restoreVersion, exportBackup, importBackup } from "@/lib/db";
import { newProposal, allocationFromCatalog } from "@/lib/factories";
import { priceProgram } from "@/lib/engine/pricing";
import { cloneAssumptions } from "@/lib/engine/assumptions";
import { withStatus } from "@/lib/actions";
import { DEFAULT_EXCLUSIONS, EARLIER_CAPABILITY_TEXT, EARLIER_EXCLUSIONS, SEED_CAPABILITIES, specialtyLine } from "@/lib/seed";

let d: StudioDB;
beforeEach(async () => {
  d = new StudioDB(`test-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});

async function makeProposal() {
  const p = newProposal(await getSettings(d), await activeAssumptionVersion(d));
  const items = await d.equipment.toArray();
  p.programs[0].equipment.push(allocationFromCatalog(items.find((i) => i.id === "eq_tin_cat")!, 40), allocationFromCatalog(items.find((i) => i.id === "eq_exterior_bait_station")!, 30));
  p.customer.name = "Persisted Co";
  await saveProposal(p, d);
  return p;
}

describe("Persistence", () => {
  it("seeds settings, equipment, historical library and a labeled sample rate", async () => {
    const s = await getSettings(d);
    // A new device asks who sends the proposals. Nobody else's name or number is ever filled in.
    expect([s.profile.name, s.profile.title, s.profile.phone, s.profile.email, s.profile.branch]).toEqual(["", "", "", "", ""]);
    expect((await activeAssumptionVersion(d)).assumptions.sampleRate).toBe(true);
    expect(await d.historical.count()).toBe(0); // confidential history ships only in the private data pack
    const tin = await d.equipment.get("eq_tin_cat");
    expect(tin!.unitPriceCents).toBeNull(); // historical prices are never applied
  });
  it("keeps every change when two settings are saved at almost the same moment", async () => {
    await Promise.all([updateSettings((s) => void (s.profile.name = "Jordan Sample"), d), updateSettings((s) => void (s.profile.phone = "(313) 555-0142"), d), updateSettings((s) => void (s.profile.title = "Account Manager"), d)]);
    expect((await getSettings(d)).profile).toMatchObject({ name: "Jordan Sample", phone: "(313) 555-0142", title: "Account Manager" });
  });
  it("proposals survive a new connection (page refresh)", async () => {
    const p = await makeProposal();
    const again = new StudioDB(d.name);
    const got = await again.proposals.get(p.id);
    expect(got?.customer.name).toBe("Persisted Co");
  });
  it("changing the default rate does not reprice existing proposals", async () => {
    const p = await makeProposal();
    const v = await activeAssumptionVersion(d);
    const a = cloneAssumptions(v.assumptions);
    a.laborRateCentsPerHour = 25000;
    await publishAssumptions(a, "raise", "2027-01-01", d);
    const stored = (await d.proposals.get(p.id))!;
    expect(stored.assumptions.laborRateCentsPerHour).toBe(v.assumptions.laborRateCentsPerHour);
    expect(priceProgram(stored, stored.programs[0]).rateCentsPerHour).toBe(v.assumptions.laborRateCentsPerHour);
    expect((await activeAssumptionVersion(d)).assumptions.laborRateCentsPerHour).toBe(25000);
  });
  it("an earlier install gets the shorter standard exclusions, and keeps the ones somebody edited", async () => {
    await getSettings(d);
    await updateSettings((s) => void (s.defaultExclusions = [EARLIER_EXCLUSIONS[0], "Our own line about sheds.", EARLIER_EXCLUSIONS[2], EARLIER_EXCLUSIONS[3]]), d);
    await d.meta.delete("seeded_v3");
    expect((await getSettings(d)).defaultExclusions).toEqual([DEFAULT_EXCLUSIONS[0], "Our own line about sheds.", DEFAULT_EXCLUSIONS[2]]);
    // Only once: what the rep types afterwards stays.
    await updateSettings((s) => void s.defaultExclusions.push(EARLIER_EXCLUSIONS[1]), d);
    expect((await getSettings(d)).defaultExclusions).toHaveLength(4);
  });
  it("the standard line about specialty work never rules out what is being sold", () => {
    expect(specialtyLine()).toBe("Bed bugs, intensive cockroach cleanouts, exclusion work, wildlife, termites and other specialty work require separate written authorization.");
    expect(specialtyLine([{ services: ["bed_bug_heat"], name: "Heat treatment" }, { services: ["custom"], name: "Door sweep and gap sealing" }])).toBe("Intensive cockroach cleanouts, wildlife, termites and other specialty work require separate written authorization.");
  });
  it("an earlier guarantee text becomes the concrete one, unless somebody edited or verified it", async () => {
    const old = (over: object) => ({ ...SEED_CAPABILITIES.find((c) => c.id === "cap_triple_guarantee")!, customerFacingText: EARLIER_CAPABILITY_TEXT.cap_triple_guarantee, ...over });
    const after = async (over: object) => {
      await d.capabilities.put(old(over));
      await d.meta.delete("seeded_v3");
      await ensureSeeded(d);
      return (await d.capabilities.get("cap_triple_guarantee"))!;
    };
    expect((await after({})).customerFacingText).toMatch(/^Response: .*\nReimbursement: .*\n360° satisfaction: /);
    expect((await after({ customerFacingText: "Our own approved wording." })).customerFacingText).toBe("Our own approved wording.");
    expect(await after({ status: "verified" })).toMatchObject({ status: "verified", customerFacingText: EARLIER_CAPABILITY_TEXT.cap_triple_guarantee });
  });
  it("price override persists across saves", async () => {
    const p = await makeProposal();
    p.programs[0].pricing.recurringOverride = { cents: 15000, locked: true, lockedAt: "x", note: "" };
    await saveProposal(p, d);
    const got = (await d.proposals.get(p.id))!;
    expect(priceProgram(got, got.programs[0]).recurring!.finalCents).toBe(15000);
  });
});

describe("Versioning", () => {
  it("snapshots and restores an earlier version", async () => {
    const p = await makeProposal();
    await snapshotVersion(p, "v1", "", d);
    p.title = "Changed";
    await saveProposal(p, d);
    const versions = await d.versions.where("proposalId").equals(p.id).toArray();
    const restored = await restoreVersion(versions[0].id, d);
    expect(restored.title).not.toBe("Changed");
    expect(await d.versions.where("proposalId").equals(p.id).count()).toBe(2); // auto-save before restore
  });
  it("approval snapshots prices", async () => {
    const p = await makeProposal();
    p.programs[0].labor!.minutes = 90;
    const a = withStatus(p, "approved");
    expect(a.approvedSnapshot).not.toBeNull();
    // 90 minutes at $210, and twice that for the initial service.
    expect(Object.values(a.approvedSnapshot!.prices).sort((x, y) => x - y).slice(0, 2)).toEqual([31500, 63000]);
  });
});

describe("Private data pack", () => {
  it("merges historical records and a knowledge document without touching proposals or settings", async () => {
    await makeProposal();
    const before = await getSettings(d);
    const pack = { format: "orkin-proposal-studio-backup", version: 1, data: { historical: [{ id: "hist_x", customer: "Sample", program: "P", category: "Commercial", description: "", priceCents: 15000, priceHighCents: null, source: "pack", basis: "per visit", status: "customer_specific", frequency: "Weekly", version: "", effectiveDate: null, notes: "", tags: [], metrics: {} }], knowledge: [{ id: "doc_mm", name: "Standards", mime: "text/plain", size: 1, uploadedAt: "x", text: "t", chunks: [], facts: [], extractionMethod: "plain_text", notes: "" }] } };
    const r = await importBackup(pack, "merge", d);
    expect(r.counts.historical).toBe(1);
    expect(await d.proposals.count()).toBe(1);
    expect((await getSettings(d)).profile.name).toBe(before.profile.name);
  });
});

describe("Backup & restore", () => {
  it("adding a backup keeps the hourly rate saved on this device, and a device without one takes the backup's", async () => {
    const rate = async (x: StudioDB) => (await activeAssumptionVersion(x)).assumptions.laborRateCentsPerHour;
    const publish = async (x: StudioDB, cents: number) => {
      setDB(x);
      const { sampleRate: _s, ...next } = structuredClone((await activeAssumptionVersion(x)).assumptions);
      void _s;
      await publishAssumptions({ ...next, laborRateCentsPerHour: cents }, "Hourly sell rate", "2026-12-31");
    };
    const other = new StudioDB(`rate-other-${Math.random()}`), fresh = new StudioDB(`rate-fresh-${Math.random()}`);
    for (const x of [other, fresh]) {
      setDB(x);
      await ensureSeeded(x);
    }
    await publish(other, 24000);
    const backup = JSON.parse(JSON.stringify(await exportBackup(other)));
    await publish(d, 30000);
    await importBackup(structuredClone(backup), "merge", d);
    expect(await rate(d)).toBe(30000);
    await importBackup(structuredClone(backup), "merge", fresh);
    expect(await rate(fresh)).toBe(24000);
    await importBackup(structuredClone(backup), "replace", d);
    expect(await rate(d)).toBe(24000);
    setDB(d);
  });
  it("round-trips data and strips the AI passcode", async () => {
    await makeProposal();
    const s = await getSettings(d);
    await d.settings.put({ ...s, ai: { ...s.ai, accessToken: "secret" } });
    const b = await exportBackup(d);
    expect(JSON.stringify(b)).not.toContain("secret");
    const fresh = new StudioDB(`restore-${Math.random()}`);
    await ensureSeeded(fresh);
    const r = await importBackup(JSON.parse(JSON.stringify(b)), "replace", fresh);
    expect(r.counts.proposals).toBe(1);
    expect((await fresh.proposals.toArray())[0].customer.name).toBe("Persisted Co");
  });
  it("rejects files that are not backups", async () => {
    await expect(importBackup({ hello: 1 }, "merge", d)).rejects.toThrow(/not an Orkin Proposal Studio backup/);
  });
});
