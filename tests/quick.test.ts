import { describe, it, expect } from "vitest";
import { buildQuickProposal, parseAddress, parseBrief, parsePrice, estimateDevices } from "@/lib/quick/brief";
import { priceProposal } from "@/lib/engine/pricing";
import { runQC } from "@/lib/qc";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { settings, version } from "./helpers";

const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES };

describe("Quick Build: reading a short brief", () => {
  it("pulls address, price and pest from a few words", () => {
    const plan = parseBrief("Riverside Foods, 1234 Woodward Ave, Detroit MI 48226. Mice in the back room and loading dock. $350 a visit.");
    expect(plan.address).toEqual({ line1: "1234 Woodward Ave", city: "Detroit", state: "MI", zip: "48226" });
    expect(plan.customerName).toBe("Riverside Foods");
    expect(plan.priceCents).toBe(35000);
    expect(plan.priceBasis).toBe("per_visit");
    expect(plan.services).toContain("rodent");
    expect(plan.tinCats).toBeGreaterThan(0);
    expect(plan.exteriorStations).toBeGreaterThan(0);
    expect(plan.equipmentBasis).toBe("estimate");
  });

  it("handles spoken prices and addresses without a city", () => {
    expect(parsePrice("three hundred fifty dollars a month")).toEqual({ cents: 35000, basis: "per_month" });
    expect(parsePrice("$1,250.50")).toEqual({ cents: 125050, basis: "per_visit" });
    expect(parsePrice("no price yet")).toBeNull();
    expect(parseAddress("400 Monroe St roaches in kitchen")?.line1).toBe("400 Monroe St");
    expect(parseAddress("400 Monroe St roaches in kitchen")?.city).toBe("");
  });

  it("never invents contact details", () => {
    const { proposal } = buildQuickProposal(parseBrief("1234 Woodward Ave Detroit MI, mice, $300"), deps);
    expect(proposal.customer.email).toBe("");
    expect(proposal.customer.phone).toBe("");
    expect(proposal.customer.contactName).toBe("");
  });

  it("uses stated device counts and frequency over estimates", () => {
    const plan = parseBrief("Warehouse at 55 Industrial Dr, 40 Tin Cats and 30 stations, weekly, $350");
    expect(plan.tinCats).toBe(40);
    expect(plan.exteriorStations).toBe(30);
    expect(plan.frequency).toEqual({ kind: "weekly" });
    expect(plan.equipmentBasis).toBe("stated");
  });

  it("estimates more devices for bigger buildings", () => {
    const small = estimateDevices("warehouse", 50_000, 1, 1);
    const big = estimateDevices("warehouse", 400_000, 1, 1);
    expect(big.exteriorStations).toBeGreaterThan(small.exteriorStations);
    expect(big.tinCats).toBeGreaterThan(small.tinCats);
    expect(small.exteriorStations % 2).toBe(0);
  });
});

describe("Quick Build: complete proposal", () => {
  it("locks Anthony's stated price exactly and writes every section", () => {
    const { proposal, priceNote } = buildQuickProposal(parseBrief("Riverside Foods, 1234 Woodward Ave, Detroit MI 48226. Mice in the back room. $350 a visit."), deps);
    const r = priceProposal(proposal)[0];
    expect(r.recurring!.finalCents).toBe(35000);
    expect(proposal.programs[0].pricing.recurringOverride?.locked).toBe(true);
    expect(priceNote).toBeNull();
    expect(proposal.document.sections.length).toBeGreaterThan(8);
    expect(proposal.document.sections.every((s) => s.body || s.items.length)).toBe(true);
    expect(proposal.property.address.line1).toBe("1234 Woodward Ave");
    expect(proposal.recommendation?.assumptions.length).toBeGreaterThan(0);
    expect(runQC(proposal).filter((c) => c.status === "fail").map((c) => c.id)).toEqual([]);
  });

  it("keeps a monthly price monthly on a weekly service", () => {
    const { proposal } = buildQuickProposal(parseBrief("12 Main St, roaches, weekly, $800 a month"), deps);
    const pr = proposal.programs[0];
    expect(pr.frequency).toEqual({ kind: "weekly" });
    expect(pr.billing.method).toBe("fixed_monthly");
    expect(priceProposal(proposal)[0].billing?.fixedMonthlyCents).toBe(80000);
  });

  it("works with no price: shows the calculated price", () => {
    const { proposal, priceNote } = buildQuickProposal(parseBrief("Office at 9 Elm St, 10 Tin Cats, monthly, mice"), deps);
    expect(priceNote).toMatch(/No price/);
    expect(priceProposal(proposal)[0].recurring!.finalCents).toBeGreaterThan(0);
  });
});
