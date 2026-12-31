import type { Proposal } from "../types";
import { chargesOf, includedOf } from "./charges";
import { feesNote, saleExclusions, scopeOf } from "../writer/scope";
import { termsOf } from "./ledger";
import { printedMaps, publicMap } from "../maps/read";

/** A short, stable fingerprint (FNV-1a, 64 bits in two halves). Not a security feature. */
export function hashOf(value: unknown): string {
  const s = typeof value === "string" ? value : JSON.stringify(value);
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

/**
 * What was offered: site, scope, schedule, prices, fees and terms. It changes only when the deal
 * changes, never because of wording, layout or an internal cost.
 */
export function commercialKey(p: Proposal): string {
  const a = p.property.address;
  return hashOf([
    p.customer.name,
    p.property.name,
    [a.line1, a.city, a.state, a.zip],
    p.programs.map((pr) => {
      const s = scopeOf(p, pr);
      return [pr.id, pr.services, s.timing, s.lines.map((l) => l.text)];
    }),
    chargesOf(p).map((c) => [c.id, c.cents, c.unit]),
    ...((free) => (free.length ? [free.map((x) => x.programId)] : []))(includedOf(p)),
    feesNote(p),
    saleExclusions(p),
    termsOf(p).filter((t) => t.kind === "price" && t.state === "unknown").map((t) => [t.cents, t.unit]),
    p.portfolioSchedules.map((s) => [s.frequency, s.rows.map((r) => [r.name, r.units, r.aptsPerVisit, r.rateCents])]),
  ]);
}

/** Everything that prints. A PDF, its checks and an approval belong to one of these. */
export function documentKey(p: Proposal): string {
  const { sections, ...rest } = p.document;
  const site = [p.property.propertyType, p.property.squareFeet, p.property.apartmentCount, p.property.buildingCount];
  const options = p.specialtyItems.filter((s) => s.approved).map((s) => [s.name, s.description, s.basis, s.qualifier]);
  const maps = printedMaps(p);
  return hashOf([commercialKey(p), p.title, p.subtitle, p.customer, site, options, p.portfolioSchedules, rest, sections, p.story ? [p.story.hero, p.story.blocks] : null, p.design?.plan ?? null, ...(rest.options.show?.agreement ? [p.agreement?.assetId ?? "none"] : []), p.research.filter((r) => r.status === "accepted"), ...(maps.length ? [maps.map(publicMap)] : [])]);
}
