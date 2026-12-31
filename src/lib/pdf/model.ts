import { inUnits } from "../desktop/scope";
import type { Asset, CoverStyle, DocLength, Proposal, ProposalSection } from "../types";
import { priceProposal } from "../engine/pricing";
import { formatMoney } from "../engine/money";
import { frequencyLabel } from "../engine/frequency";
import { planOf } from "../engine/labor";
import { captionOf as unitsOf, chargesOf, includedOf, initialReplaces, jobLabel, openOf, type Charge } from "../quote/charges";
import { OPEN_PRICE } from "../story/open";
import { shownTotals } from "../quote/totals";
import { captionOf, isPlan, mayPrint, picturesIn, planNote } from "../pictures";
import { plainLength } from "./condense";
import { feesNote, scopeOf, termNote } from "../writer/scope";

/**
 * Customer-facing PDF view model. This is the ONLY data the customer document
 * receives: approved scope and prices in the approved billing model. Internal
 * minutes, labor rates, yields, per-door math and notes are never copied here.
 */

export interface PdfPriceLine {
  label: string;
  detail: string;
  amount: string;
  emphasis?: boolean;
}

/** One amount as the classic layouts print it. */
export interface PdfCharge {
  kind: Charge["phase"];
  label: string;
  value: string;
  sub: string;
  /** One service of a rotation whose services differ. There can be many of them, so a dense layout gives them more than one row. */
  turn?: true;
}

export interface PdfProgram {
  name: string;
  frequency: string;
  billingLabel: string;
  /** What is billed each time we come: "completed service". Older quotes keep the words they went out with. */
  billedEach: string;
  monthly: string | null;
  /** Every charge of this service once, the recurring price first. */
  charges: PdfCharge[];
  equipment: { name: string; location: string; quantity: number; reserve: number; unit: string | null; total: string | null }[];
  contractTotal: string | null;
  /** The rotation and the common areas this price is for. Only on services priced by the rep's own entries. */
  covers: string;
  terms: string;
  services: string[];
}

export interface PdfModel {
  title: string;
  subtitle: string;
  customer: string;
  property: string;
  address: string;
  contact: string;
  dateLabel: string;
  cover: { style: CoverStyle; badge: string; tagline: string; image: string | null; stats: { value: string; label: string }[] };
  preparedBy: { name: string; title: string; phone: string; email: string }[];
  sections: ProposalSection[];
  programs: PdfProgram[];
  /** Charges that cover all services together. */
  shared: PdfCharge[];
  /** Length of service and what does not cost extra, printed with the prices at every length. */
  deal: string;
  specialty: { name: string; description: string; price: string }[];
  schedules: { code: string; title: string; subtitle: string; rateLabel: string; rows: { name: string; address: string; metro: string; units: string; rot: string; apv: string; rate: string }[]; homes: number }[];
  photos: { src: string; caption: string }[];
  floorPlans: { src: string; caption: string }[];
  orientation: "landscape" | "portrait";
  accent: string;
  length: Exclude<DocLength, "auto">;
}

export function formatDateLong(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function coverStats(p: Proposal): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  if (p.portfolioSchedules.length) {
    const communities = p.portfolioSchedules.reduce((s, x) => s + x.rows.length, 0);
    const homes = p.portfolioSchedules.reduce((s, x) => s + x.rows.reduce((a, r) => a + (r.units ?? 0), 0), 0);
    out.push({ value: communities.toLocaleString(), label: "Communities" });
    if (homes) out.push({ value: homes.toLocaleString(), label: "Apartment homes" });
    return out;
  }
  if (p.property.apartmentCount) out.push({ value: p.property.apartmentCount.toLocaleString(), label: "Apartment homes" });
  else if (p.property.squareFeet) out.push({ value: p.property.squareFeet.toLocaleString(), label: "Square feet" });
  if (p.property.buildingCount > 1) out.push({ value: String(p.property.buildingCount), label: "Buildings" });
  const devices = p.programs.reduce((s, x) => s + x.equipment.reduce((a, e) => a + e.quantity + (e.reserveQuantity || 0), 0), 0);
  if (devices) out.push({ value: devices.toLocaleString(), label: "Protection devices" });
  if (out.length < 2 && p.programs[0]) out.push({ value: frequencyLabel(p.programs[0].frequency).toUpperCase(), label: "Service" });
  return out.slice(0, 3);
}

const EXTRA_SUB: Record<Exclude<Charge["unit"], "visit">, string> = { month: "billed monthly", project: "one-time charge", once: "one-time" };
const PHASE_ORDER: Charge["phase"][] = ["recurring", "initial", "extra", "equipment", "option"];

export function buildPdfModel(p: Proposal, assets: Asset[]): PdfModel {
  const results = priceProposal(p);
  const { noPrices, noTotals } = p.document.options.show ?? {};
  const charges = noPrices ? [] : chargesOf(p, results).filter((c) => c.phase !== "option");
  // The switch in the Pricing step prints the agreement's total under each service instead.
  const totals = noPrices || p.document.options.showContractTotals ? [] : shownTotals(p).list;
  /** A service priced by the rep's own entries is billed "per service". Older quotes keep the words they went out with. */
  const planned = (id: string | null) => p.programs.some((x) => x.id === id && !!planOf(x));
  const each = (id: string | null) => `completed service${planned(id) ? "" : " visit"}`;
  const card = (c: Charge, frequency: string): PdfCharge => {
    const base = { kind: c.phase, value: formatMoney(c.cents) };
    // The services of a rotation that differ carry their own name, so the customer can tell them apart.
    if (c.step) return { ...base, label: c.label, sub: unitsOf(c).replace(/^./, (x) => x.toLowerCase()), turn: true };
    if (c.phase === "recurring") return c.unit === "month" ? { ...base, label: "Monthly service", sub: /^monthly$/i.test(frequency) ? "billed monthly" : `${frequency.toLowerCase()}, billed monthly` } : { ...base, label: planned(c.programId) ? "Per service" : "Per service visit", sub: frequency };
    if (c.phase === "initial") return c.unit === "project" ? { ...base, label: jobLabel(p, c, charges), sub: "one-time charge" } : { ...base, label: "Initial service", sub: "one-time, before recurring service" };
    return { ...base, label: c.label, sub: c.each != null ? `${formatMoney(c.each)} each, one-time` : c.unit === "visit" ? `per ${each(c.programId)}` : EXTRA_SUB[c.unit] };
  };
  const free = noPrices ? [] : includedOf(p);
  const open = noPrices ? [] : openOf(p, results);
  const a = p.property.address;
  const programs: PdfProgram[] = p.programs.map((pr, i) => {
    const r = results[i];
    const billing = r.billing;
    const monthly = !noPrices && billing?.method === "fixed_monthly" && billing.fixedMonthlyCents != null ? formatMoney(billing.fixedMonthlyCents) : null;
    return {
      name: pr.name,
      frequency: frequencyLabel(pr.frequency),
      billingLabel: billing?.customerLabel ?? (pr.chargeType === "one_time" ? "one-time service" : "per completed service visit"),
      billedEach: each(pr.id),
      monthly,
      charges: [
        ...free.filter((x) => x.programId === pr.id).map((x): PdfCharge => ({ kind: pr.chargeType === "one_time" ? "initial" : "recurring", value: "Included", label: x.label, sub: "no separate charge" })),
        ...open.filter((x) => x.programId === pr.id).map((x): PdfCharge => ({ kind: x.unit === "project" ? "initial" : "recurring", value: OPEN_PRICE, label: x.unit === "project" ? "Project total" : "Per service", sub: x.unit === "project" ? "one-time charge" : frequencyLabel(pr.frequency) })),
        ...charges
          .filter((c) => c.programId === pr.id && !c.shared)
          .sort((a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase))
          .map((c) => card(c, frequencyLabel(pr.frequency))),
      ],
      equipment: pr.equipment
        .filter((e) => e.quantity + (e.reserveQuantity || 0) > 0)
        .map((e) => ({
          name: e.name,
          location: e.location === "interior" ? "Interior" : "Exterior",
          quantity: e.quantity,
          reserve: e.reserveQuantity || 0,
          unit: !noPrices && e.billable && e.unitPriceCents != null ? formatMoney(e.unitPriceCents) : null,
          total: noPrices ? null : e.billable && e.unitPriceCents != null ? formatMoney(e.unitPriceCents * (e.quantity + (e.reserveQuantity || 0))) : e.billable ? null : "Included",
        })),
      contractTotal: r.contractTotal && !noTotals && !noPrices ? `${formatMoney(r.contractTotal.cents)} over ${r.contractTotal.months} months${initialReplaces(pr, charges) && !billing?.fixedMonthlyCents ? ", after the initial service" : ""}` : null,
      covers: planOf(pr) ? scopeOf(p, pr).lines.flatMap((l) => (l.role === "apartments" || l.role === "areas" ? [l.text] : [])).join(" ") : "",
      terms: pr.billing.terms,
      services: pr.services,
    };
  });
  const enabled = p.document.sections.filter((s) => s.enabled && !(noPrices && s.type === "investment"));
  const printed = picturesIn(assets).filter((x) => mayPrint(p, x));
  const byPlan = (plan: boolean) => printed.filter((x) => isPlan(x) === plan && x.kind !== "cover" && x.proposalId === p.id).map((x) => ({ src: x.dataUrl, caption: [captionOf(x), plan ? planNote(p) : ""].filter(Boolean).join(" ") }));
  const cover = [p.document.options.show?.pictures?.cover, p.document.coverImageAssetId].map((id) => printed.find((x) => x.id === id)).find(Boolean);
  return {
    title: p.title || "Commercial Pest Management Proposal",
    subtitle: p.subtitle,
    customer: p.customer.name || p.property.name,
    property: p.property.name,
    address: [a.line1, [a.city, a.state].filter(Boolean).join(", "), a.zip].filter(Boolean).join(" ").replace(/ (\d{5})$/, " $1"),
    contact: [p.customer.contactName, p.customer.contactTitle].filter(Boolean).join(", "),
    dateLabel: formatDateLong(p.document.date),
    cover: {
      style: p.document.coverStyle,
      badge: p.document.coverBadge || (p.customer.name ? `Prepared for ${p.customer.name}` : "Commercial proposal"),
      tagline: p.document.coverTagline,
      image: cover?.dataUrl ?? null,
      stats: p.document.options.showCoverStats ? coverStats(p) : [],
    },
    preparedBy: p.document.preparedBy.filter((x) => x.name.trim()),
    sections: enabled,
    programs,
    shared: [...charges.filter((c) => c.shared).map((c) => card(c, "")), ...totals.map((t): PdfCharge => ({ kind: "extra", label: t.label, value: formatMoney(t.cents), sub: t.caption.toLowerCase() }))],
    deal: [termNote(p), feesNote(p)].filter(Boolean).join(" "),
    specialty: p.specialtyItems
      .filter((s) => s.approved && s.name.trim())
      .map((s) => ({ name: s.name, description: s.description, price: noPrices ? "" : s.priceCents == null ? "On request" : `${s.qualifier ? `${s.qualifier} ` : ""}${formatMoney(s.priceCents)}${s.priceHighCents ? `–${formatMoney(s.priceHighCents)}` : ""}${s.basis ? ` / ${inUnits(s.basis).replace(/^per /, "")}` : ""}` })),
    schedules: p.portfolioSchedules.map((s) => ({
      code: s.code,
      title: s.title,
      subtitle: s.subtitle,
      rateLabel: s.rateLabel || "Rate / visit",
      homes: s.rows.reduce((x, r) => x + (r.units ?? 0), 0),
      rows: s.rows.map((r) => ({ name: r.name, address: r.address, metro: r.metro, units: r.units?.toLocaleString() ?? "", rot: r.rotationPerMonth?.toString() ?? "", apv: r.aptsPerVisit?.toString() ?? "", rate: r.rateCents != null && !noPrices ? formatMoney(r.rateCents) : "" })),
    })),
    photos: byPlan(false),
    floorPlans: byPlan(true),
    orientation: p.document.options.pageOrientation,
    accent: p.document.options.accentHex || "#E4002B",
    length: plainLength(p.document.options),
  };
}
