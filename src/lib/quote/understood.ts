import { eachService, inUnits, perService } from "../desktop/scope";
import type { Cents, DeviceStatus, EquipmentAllocation, EquipmentItem, FrequencySpec, ID, LineItem, Proposal, QuoteTerm, ServiceProgram, TermKind, TermOrigin, TermState } from "../types";
import { coverageOf, deviceStatus, devicesPerVisit, setCoverage, setQuantity, type Coverage } from "../engine/coverage";
import { frequencyLabel, termMonthsOf } from "../engine/frequency";
import { formatMoney } from "../engine/money";
import { priceProposal, type ProgramPricingResult } from "../engine/pricing";
import { nowISO, uid } from "../ids";
import { deviceShort } from "./devices";
import { displayLabel, writeDisplay } from "./display";
import { chargesOf } from "./charges";
import { addTerm, coverageConflict, deviceNoun, deviceTag, dropTerms, leftOut, suppliedIn, termsForProgram, termsOf, workOf, writeTerms } from "./ledger";

/** Where a device comes from, in the words used on every screen. */
export const DEVICE_STATUS: { value: DeviceStatus; label: string }[] = [
  { value: "existing", label: "On site" },
  { value: "new", label: "New" },
  { value: "replacement", label: "Replace" },
];

/** Devices of one type at a site, added together whatever line they are on. */
export interface Route {
  key: string;
  noun: string;
  short: string;
  location: "interior" | "exterior";
  total: number;
  existing: number;
  added: number;
  replaced: number;
  coverage: Coverage;
  lines: EquipmentAllocation[];
}

export function routesOf(pr: Pick<ServiceProgram, "equipment" | "frequency">): Route[] {
  const groups = new Map<string, EquipmentAllocation[]>();
  for (const e of pr.equipment) {
    if (e.quantity <= 0) continue;
    const key = deviceTag(e);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups].map(([key, lines]) => {
    const total = lines.reduce((n, e) => n + e.quantity, 0);
    const per = lines.reduce((n, e) => n + devicesPerVisit(e), 0);
    const noun = deviceNoun(key, total);
    const sum = (s: DeviceStatus) => lines.filter((e) => deviceStatus(e) === s).reduce((n, e) => n + e.quantity, 0);
    const joined = lines.length === 1 ? lines[0] : { ...lines[0], quantity: total, groups: undefined, perVisit: Math.round(per) === total ? null : Math.round(per), servicedFraction: per / total };
    return { key, noun, short: total === 1 ? deviceShort(key).replace(/s$/, "") : deviceShort(key), location: lines[0].location, total, existing: sum("existing"), added: sum("new"), replaced: sum("replacement"), coverage: coverageOf(pr, joined as EquipmentAllocation), lines };
  });
}

/** Where a type of device stands and how often it is checked, as the table in the document says it. */
export function routeNote(r: Route): string {
  // Whether devices are new is printed only when somebody said so.
  const state = r.lines.every((e) => e.status) && [r.existing && (r.existing === r.total ? "On site today" : `${r.existing} on site`), r.added && (r.added === r.total ? "New" : `${r.added} new`), r.replaced && `${r.replaced} replaced`].filter(Boolean).join(", ");
  return [r.location === "interior" ? "Inside" : "Outside", state, r.coverage.rotates ? `${Math.round(r.coverage.perVisit)} at each visit` : "all at each visit"].filter(Boolean).join(" · ");
}

// ───────────────────────── What I understood ─────────────────────────

export type EditKind = "count" | "perVisit" | "status" | "cadence" | "months" | "money" | "setup" | "site" | "audience" | "drop" | "none";

export interface Understood {
  id: string;
  programId: ID | null;
  kind: TermKind | "charge" | "site" | "audience" | "option";
  /** Short form for the strip. */
  label: string;
  /** What it means, for the expanded list. */
  detail: string;
  state: TermState;
  /** The exact words, or "" when nobody said it. */
  source: string;
  origin: TermOrigin | null;
  edit: EditKind;
  value?: number | null;
  unit?: "visit" | "month";
  frequency?: FrequencySpec;
  status?: DeviceStatus;
  refId?: ID;
  /** The words that can be changed by hand, for the kind of site and the reader. */
  text?: string;
}

export interface UnderstoodGroup {
  programId: ID | null;
  name: string;
  items: Understood[];
}

export const STATE_LABEL: Record<TermState, string> = { confirmed: "Confirmed", estimated: "Estimated", unknown: "Not stated", zero: "Stated as zero", waived: "Waived", included: "Included", excluded: "Not included" };

const cadenceShort = (f: FrequencySpec) => {
  if (f.kind === "twice_monthly") return "2 visits a month";
  if (f.kind === "custom" && f.customPerMonth) return `${f.customPerMonth} visits a month`;
  if (f.kind === "biweekly") return "Every 2 weeks";
  if (f.kind === "one_time") return "One-time job";
  return frequencyLabel(f);
};

const money = (c: Cents) => (c % 100 === 0 ? formatMoney(c).replace(/\.00$/, "") : formatMoney(c));

/** The facts the quote is built on, each with where it came from. */
export function understood(p: Proposal, prices: ProgramPricingResult[] = priceProposal(p)): UnderstoodGroup[] {
  const groups: UnderstoodGroup[] = p.programs.map((pr) => {
    const terms = termsForProgram(p, pr);
    const get = (k: TermKind, test: (t: QuoteTerm) => boolean = () => true) => terms.filter((t) => t.kind === k && test(t)).at(-1);
    const items: Understood[] = [];
    const add = (i: Omit<Understood, "id" | "programId" | "state" | "source" | "origin"> & Partial<Pick<Understood, "state">>, t: QuoteTerm | undefined, fallback: TermState = "estimated") =>
      items.push({ id: `${pr.id}:${i.kind}:${i.refId ?? i.label}`, programId: pr.id, state: i.state ?? t?.state ?? fallback, source: t?.source ?? "", origin: t?.origin ?? null, ...i });
    const r = prices.find((x) => x.programId === pr.id)!;
    const once = pr.chargeType === "one_time";
    const install = get("installation");

    for (const route of routesOf(pr)) {
      const t = get("devices", (x) => !x.device || x.device === route.key);
      const cover = get("coverage", (x) => !x.device || x.device === route.key) ?? get("cover_all", (x) => !x.device || x.device === route.key);
      const mixed = [route.existing && `${route.existing} existing`, route.added && `${route.added} new`, route.replaced && `${route.replaced} replacement`].filter(Boolean) as string[];
      const statusKnown = route.lines.every((e) => e.status) || !!get("new_equipment");
      const word = mixed.length > 1 ? mixed.join(" + ") : statusKnown ? `${route.total.toLocaleString()} ${route.existing ? "existing" : route.replaced ? "replacement" : "new"}` : route.total.toLocaleString();
      add({ kind: "devices", label: `${word} ${route.short}`, detail: `${route.noun.replace(/^./, (c) => c.toUpperCase())}${statusKnown ? "" : ". Already on site, or new for this job?"}`, edit: "count", value: route.total, status: statusKnown ? (route.lines.length === 1 ? route.lines[0].status : undefined) : undefined, refId: route.lines[0].id }, t);
      if (!once) add({ kind: "coverage", label: route.coverage.rotates ? `${route.coverage.groups.length && route.lines[0].groups ? route.coverage.groups.join(", then ") : Math.round(route.coverage.perVisit).toLocaleString()} ${perService()}` : eachService("All at every visit"), detail: route.coverage.rotates ? `${route.coverage.groups.length} rotating groups. Every ${route.short.replace(/s$/, "")} is reached ${route.coverage.cycle}.` : `Every ${route.short.replace(/s$/, "")} is inspected at each visit.`, edit: "perVisit", value: Math.round(route.coverage.perVisit), refId: route.lines[0].id }, cover, "estimated");
    }
    add({ kind: "cadence", label: cadenceShort(pr.frequency), detail: once ? "One visit or project. Nothing repeats." : frequencyLabel(pr.frequency), edit: "cadence", frequency: pr.frequency }, get("cadence") ?? (once ? get("recurring_service") ?? install : undefined));

    if (!once) {
      const t = get("price", (x) => x.phase === "recurring");
      const ov = pr.pricing.recurringOverride;
      const monthly = r.billing?.fixedMonthlyCents;
      const cents = monthly ?? r.recurring?.finalCents ?? 0;
      if (ov?.included) add({ kind: "price", label: "Included in the price", detail: "Another price covers this service, so it has no charge of its own.", edit: "money", value: 0, unit: "visit", refId: "recurring", state: "included" }, t);
      else add({ kind: "price", label: `${money(cents)} ${monthly != null ? "per month" : perService()}`, detail: ov?.assumed ? "Read from your attachment. Confirm it or set your own." : ov ? "Recurring service price" : "Worked out from time on site. Confirm it or set your own.", edit: "money", value: cents, unit: monthly != null ? "month" : "visit", refId: "recurring", state: ov && !ov.assumed ? (cents === 0 ? "zero" : "confirmed") : "estimated" }, t);
    }
    const priceTerm = get("price", (x) => x.phase === "initial");
    const setup = get("initial_fee");
    const ov = pr.pricing.initialOverride;
    if (once && ov?.included) add({ kind: "price", label: "Included in the price", detail: "Another price covers this work, so it has no charge of its own.", edit: "money", value: 0, refId: "initial", state: "included" }, priceTerm);
    else if (once) add({ kind: "price", label: `${money(r.initial.finalCents)} total`, detail: ov?.assumed ? "Read from your attachment. Confirm it or set your own." : ov ? "One price for the whole job" : "Worked out from time on site. Confirm it or set your own.", edit: "money", value: r.initial.finalCents, refId: "initial", state: ov && !ov.assumed ? "confirmed" : "estimated" }, priceTerm);
    else if (ov?.assumed && !setup && !priceTerm) {
      // Work that another price covers needs no word about a setup fee of its own.
      if (ov.cents || !pr.pricing.recurringOverride?.included)
        add(ov.cents ? { kind: "initial_fee", label: `${money(ov.cents)} initial service`, detail: "Read from your attachment. Confirm it or set your own.", edit: "setup", value: ov.cents, state: "estimated" } : { kind: "initial_fee", label: "Setup fee not mentioned", detail: "Nothing is charged for it and the document doesn't mention it. Set one here, or enter 0 to print that there is none.", edit: "setup", value: 0, state: "unknown" }, undefined);
    } else if (setup || ov) {
      const zero = r.initial.finalCents === 0;
      const state: TermState = zero ? (setup?.state ?? "zero") : "confirmed";
      add({ kind: "initial_fee", label: zero ? (state === "waived" ? "Setup waived" : state === "included" ? "Setup included" : "No setup fee") : `${money(r.initial.finalCents)} initial service`, detail: zero ? "The customer is not charged to start service." : "Charged once, with the first service.", edit: "setup", value: r.initial.finalCents, state }, setup ?? priceTerm);
    } else add({ kind: "initial_fee", label: r.initial.finalCents ? `${money(r.initial.finalCents)} initial service?` : "Setup fee?", detail: "No initial charge was mentioned. This figure is worked out from time on site.", edit: "setup", value: r.initial.finalCents, state: "unknown" }, undefined);

    for (const c of r.charges) {
      const t = terms.find((x) => x.refId === c.id);
      add({ kind: "charge", label: `${c.label.replace(/^./, (x) => x.toUpperCase())} ${money(c.cents)} ${c.basis === "once" ? "once" : inUnits(`per ${c.basis}`)}`, detail: c.description || "Billed separately, one time.", edit: "none", value: c.cents, refId: c.id, state: "confirmed" }, t);
    }
    for (const c of chargesOf(p, prices).filter((x) => x.programId === pr.id && x.phase === "equipment" && !x.lineId))
      add({ kind: "charge", label: `${money(c.cents)} for ${c.label.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}`, detail: c.each != null ? `${money(c.each)} each, billed once.` : "Billed once.", edit: "none", value: c.cents, refId: c.id, state: "confirmed" }, get("price", (x) => x.phase === "equipment" && x.text === "each" && pr.equipment.some((e) => c.id.endsWith(e.id) && deviceTag(e) === x.device)) ?? get("price", (x) => x.phase === "equipment"));
    const fee = get("equipment_fee");
    if (fee) add({ kind: "equipment_fee", label: fee.state === "included" ? `${suppliedIn(fee)} included` : fee.state === "waived" ? "Equipment waived" : "No equipment charge", detail: fee.state === "included" ? "Covered by the price above." : "No charge for devices.", edit: "none" }, fee);
    if (install && install.state !== "confirmed") add({ kind: "installation", label: install.state === "included" ? "Installation included" : "No installation", detail: install.state === "included" ? "Installation labor is part of the price." : "Nothing is installed under this quote.", edit: "none" }, install);
    if (!once && pr.termMonths) add({ kind: "term", label: `${termMonthsOf(pr, p.document.options.contractMonths)} months`, detail: "Length of this service.", edit: "months", value: pr.termMonths }, get("term"));
    return { programId: pr.id, name: pr.name, items };
  });

  // Whole-quote facts.
  const all = termsOf(p);
  const off = leftOut(p);
  const shared: Understood[] = [];
  const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
  const { propertyType } = p.property;
  if (propertyType) shared.push({ id: "site", programId: null, kind: "site", label: capital(propertyType), detail: p.reader?.siteSource === "" ? "The kind of site, worked out from your notes. It decides what the text puts first, never the scope." : "The kind of site. It decides what the text puts first, never the scope.", state: p.reader?.siteSource === "" ? "estimated" : "confirmed", source: p.reader?.siteSource ?? "", origin: p.reader?.siteSource ? "request" : null, edit: "site", text: propertyType });
  if (p.reader?.audience) shared.push({ id: "audience", programId: null, kind: "audience", label: `Written for ${p.reader.audience}`, detail: "Who reads it and decides. Private: it guides the writing and isn’t printed.", state: "confirmed", source: p.reader.audienceSource ?? "", origin: "request", edit: "audience", text: p.reader.audience });
  const add = (t: QuoteTerm, label: string, detail: string, over: Partial<Understood> = {}) => shared.push({ id: t.id, programId: null, kind: t.kind, label, detail, state: t.state, source: t.source, origin: t.origin, edit: "none", ...over });
  const months = p.document.options.contractMonths;
  if (p.programs.some((x) => x.chargeType === "recurring" && !x.termMonths)) {
    const t = all.find((x) => x.kind === "term" && x.programId == null);
    shared.push({ id: "term", programId: null, kind: "term", label: `${months} months`, detail: t ? "Length of the agreement" : "Length not stated. 12 months is used for planning only and is not printed.", state: t ? "confirmed" : "unknown", source: t?.source ?? "", origin: t?.origin ?? null, edit: "months", value: months });
  }
  for (const t of all) {
    if (t.kind === "interior") add(t, "No interior service", "Interior areas and devices are left out.");
    else if (t.kind === "recurring_service") add(t, "No recurring service", "Nothing continues after the job.");
    else if (t.kind === "new_equipment") add(t, "No new equipment", "Service uses the devices already on site.");
    else if (t.kind === "monthly_charge") add(t, "No monthly charge", "Nothing is billed by the month.");
    else if (t.kind === "extra_fees") add(t, "No additional fees", "The price above is everything.");
    else if (t.kind === "site_size") add(t, "Building size left out", "No square footage appears.");
    else if (t.kind === "record") add(t, "Reporting", t.text ?? "");
    else if (t.kind === "concern") add(t, t.basis === "observed" ? "Inspection finding" : "Reported concern", t.text ?? "");
    else if (t.kind === "left_out" && off.some((x) => x.term === t)) add(t, `${t.text} taken off`, "The document no longer offers it.");
    else if (t.kind === "program_name") add(t, t.state === "excluded" ? `Not ${t.text}` : t.text ?? "", t.state === "excluded" ? "The name stays out of the document." : "The proposal uses this program name because you asked for it.");
    else if (t.kind === "price" && t.state === "unknown") add(t, `${money(t.cents ?? 0)} not placed`, "This amount needs a decision before it can be used.");
    // The charge of an option the customer took already names the work.
    else if (t.kind === "instruction" && all.some((x) => x.kind === "price" && workOf(x.text ?? "")(t))) continue;
    else if (t.kind === "instruction") add(t, t.topic === "access" ? "Access" : t.topic === "timing" ? "Timing" : t.topic === "work" || t.topic === "option" ? "Work" : "Promise", t.text ?? "");
    else if (t.kind === "display") add(t, displayLabel(t), t.show === "look" ? "Followed when the pages are designed." : "How the PDF is shown. It doesn’t change the deal.", { edit: "drop", state: "confirmed" });
  }
  for (const s of p.specialtyItems.filter((x) => x.approved && x.name.trim()))
    shared.push({ id: s.id, programId: null, kind: "option", label: `Optional: ${s.name.replace(/^optional\s*:?\s*/i, "")}, ${s.priceCents == null ? "no price yet" : `${money(s.priceCents)}${s.basis ? ` ${s.basis}` : ""}`}`, detail: "The customer can add it. It isn’t part of the work, the total or the worksheet.", state: s.priceCents == null ? "unknown" : "confirmed", source: "", origin: null, edit: "drop", refId: s.id });
  if (shared.length) groups.push({ programId: null, name: "Whole proposal", items: shared });
  return groups;
}

/** What holds for the whole proposal and belongs in the strip: the kind of site, and how the PDF is shown. */
export const stripFrame = (groups: UnderstoodGroup[]): Understood[] => groups.filter((g) => !g.programId).flatMap((g) => g.items.filter((i) => i.kind === "site" || i.kind === "audience" || (i.kind === "display" && !/^(?:Look|Picture )/.test(i.label))));

/** The one-line strip: only what identifies the deal, in the order a rep would say it. */
export function understoodStrip(groups: UnderstoodGroup[]): Understood[] {
  const main: Understood["kind"][] = ["devices", "coverage", "cadence", "price", "initial_fee", "charge"];
  const items = groups.filter((g) => g.programId).flatMap((g) => g.items.filter((i) => main.includes(i.kind) && !(i.kind === "coverage" && i.label === eachService("All at every visit") && i.state !== "confirmed")));
  const once = items.some((i) => i.kind === "cadence" && i.frequency?.kind === "one_time");
  const silent = items.filter((i) => i.label === "Setup fee not mentioned").slice(1);
  const extra = groups.flatMap((g) => g.items.filter((i) => (once && (i.kind === "equipment_fee" || i.kind === "installation" || i.kind === "recurring_service")) || (i.kind === "price" && i.state === "unknown" && !items.includes(i))));
  return [...items.filter((i) => !silent.includes(i)), ...extra];
}

// ───────────────────────── One question at a time ─────────────────────────

export interface FocusedQuestion {
  id: string;
  text: string;
  options: { label: string; apply: (p: Proposal, catalog: EquipmentItem[]) => void }[];
  /** The proposal can't go out until this is answered. */
  blocking: boolean;
}

/** The most important open point, or null. Asked one at a time; the draft is never held up by it. */
export function openQuestion(p: Proposal, prices: ProgramPricingResult[] = priceProposal(p)): FocusedQuestion | null {
  const loose = termsOf(p).find((t) => t.kind === "price" && t.state === "unknown");
  if (loose) {
    const cents = loose.cents ?? 0;
    const pr = p.programs.find((x) => x.id === loose.programId) ?? (p.programs.length === 1 ? p.programs[0] : null);
    const months = pr ? termMonthsOf(pr, p.document.options.contractMonths) : p.document.options.contractMonths;
    const place = (target: ServiceProgram, unit: "visit" | "month" | "project" | "once", phase: QuoteTerm["phase"], value = cents) => (x: Proposal, catalog: EquipmentItem[]) => {
      dropTerms(x, (t) => t.id === loose.id);
      addTerm(x, { kind: "price", programId: target.id, state: "confirmed", origin: loose.origin, source: loose.source, cents: value, unit, phase, text: phase === "charge" ? loose.text : undefined });
      writeTerms(x, catalog);
    };
    if (pr && pr.chargeType === "recurring") {
      const visits = prices.find((x) => x.programId === pr.id)?.contractTotal?.visits ?? 0;
      const per = visits ? Math.round(cents / visits) : 0;
      const total = loose.unit === "once" || loose.unit === "project";
      return {
        id: loose.id,
        text: total ? `${formatMoney(cents)} was given as a total. How should it be billed?` : `Is ${formatMoney(cents)} ${perService()} or per month?`,
        options: total
          ? [...(per && per * visits === cents ? [{ label: `${formatMoney(per)} ${perService()}`, apply: place(pr, "visit", "recurring", per) }] : []), ...(cents % months === 0 ? [{ label: `${formatMoney(cents / months)} per month`, apply: place(pr, "month", "recurring", cents / months) }] : []), { label: "One-time charge", apply: place(pr, "once", "charge") }]
          : [{ label: perService().replace("p", "P"), apply: place(pr, "visit", "recurring") }, { label: "Per month", apply: place(pr, "month", "recurring") }],
        blocking: true,
      };
    }
    if (pr) return { id: loose.id, text: `Is ${formatMoney(cents)} the total for the whole job?`, options: [{ label: "Yes, the total", apply: place(pr, "project", "initial") }], blocking: true };
    return { id: loose.id, text: `Which service is ${formatMoney(cents)} for?`, options: p.programs.slice(0, 4).map((x) => ({ label: x.name, apply: place(x, x.chargeType === "one_time" ? "project" : "visit", x.chargeType === "one_time" ? "initial" : "recurring") })), blocking: true };
  }
  const conflict = coverageConflict(p);
  if (conflict) return { id: "coverage", ...conflict, blocking: true };

  for (const pr of p.programs) {
    const r = prices.find((x) => x.programId === pr.id)!;
    const name = p.programs.length > 1 ? ` for ${pr.name}` : "";
    for (const phase of ["recurring", "initial"] as const) {
      const ov = phase === "recurring" ? pr.pricing.recurringOverride : pr.pricing.initialOverride;
      if (!ov?.assumed || !ov.cents) continue;
      const unit = phase === "initial" ? (pr.chargeType === "one_time" ? "for the job" : "to start") : ov.basis === "month" ? "per month" : perService();
      return { id: `photo:${phase}:${pr.id}`, text: `I read ${formatMoney(ov.cents)} ${unit}${name} from your attachment. Is that right?`, options: [{ label: `Yes, ${formatMoney(ov.cents)}`, apply: confirmPrice(pr.id, phase, ov.cents) }], blocking: true };
    }
    if (pr.chargeType === "recurring" && !pr.pricing.recurringOverride && r.recurring)
      return { id: `price:${pr.id}`, text: `No price was given${name}. ${formatMoney(r.recurring.finalCents)} ${perService()} was worked out from time on site. Use it?`, options: [{ label: `Use ${formatMoney(r.recurring.finalCents)}`, apply: confirmPrice(pr.id, "recurring", r.recurring.finalCents) }], blocking: true };
    if (!pr.pricing.initialOverride) {
      const cents = r.initial.finalCents;
      if (pr.chargeType === "one_time") return { id: `price:${pr.id}`, text: `No price was given${name}. ${formatMoney(cents)} was worked out from time on site. Use it?`, options: [{ label: `Use ${formatMoney(cents)}`, apply: confirmPrice(pr.id, "initial", cents) }], blocking: true };
      return { id: `setup:${pr.id}`, text: `Is there an initial charge${name}? You didn't mention one${cents ? `; ${formatMoney(cents)} was worked out from time on site` : ""}.`, options: [{ label: "No initial charge", apply: confirmPrice(pr.id, "initial", 0) }, ...(cents ? [{ label: `Use ${formatMoney(cents)}`, apply: confirmPrice(pr.id, "initial", cents) }] : [])], blocking: true };
    }
  }
  // Worth knowing for the visit, but the customer copy is right either way.
  for (const pr of p.programs) {
    const name = p.programs.length > 1 ? ` for ${pr.name}` : "";
    const unknown = pr.equipment.filter((e) => e.quantity > 0 && !e.status);
    const stated = termsForProgram(p, pr).some((t) => t.kind === "devices");
    // Equipment that is sold or installed answers it. What is left of it belongs on the worksheet.
    const sold = termsOf(p).some((t) => (t.kind === "installation" && t.state === "included") || t.kind === "equipment_fee" || (t.kind === "price" && t.phase === "equipment"));
    if (stated && unknown.length && !sold) {
      const set = (status: DeviceStatus) => (x: Proposal) => {
        for (const e of x.programs.find((q) => q.id === pr.id)!.equipment) if (!e.status) e.status = status;
        for (const t of termsOf(x)) if (t.kind === "devices" && t.programId === pr.id && !t.status) t.status = status;
      };
      const n = unknown.reduce((a, e) => a + e.quantity, 0);
      return { id: `status:${pr.id}`, text: `Are the ${n.toLocaleString()} devices${name} already on site, or new for this job?`, options: [{ label: "Already on site", apply: set("existing") }, { label: "New, to install", apply: set("new") }], blocking: false };
    }
  }
  return null;
}

/** Turn a worked-out price into an accepted one. */
export const confirmPrice = (programId: ID, phase: "initial" | "recurring", cents: Cents) => (p: Proposal) => {
  const pr = p.programs.find((x) => x.id === programId);
  if (!pr) return;
  const zeroSetup = phase === "initial" && cents === 0 && pr.chargeType === "recurring";
  const t = addTerm(p, zeroSetup ? { kind: "initial_fee", programId, state: "zero", origin: "editor", source: "Confirmed by you: no initial charge.", cents: 0 } : { kind: "price", programId, state: "confirmed", origin: "editor", source: `Confirmed by you: ${formatMoney(cents)}.`, cents, phase, unit: phase === "recurring" ? "visit" : pr.chargeType === "one_time" ? "project" : "once" });
  pr.pricing[phase === "initial" ? "initialOverride" : "recurringOverride"] = { cents, locked: true, lockedAt: nowISO(), note: t.source };
};

// ───────────────────────── Correct it on the line ─────────────────────────

export type Correction =
  | { edit: "count"; value: number }
  | { edit: "status"; status: DeviceStatus }
  | { edit: "perVisit"; value: number }
  | { edit: "cadence"; frequency: FrequencySpec }
  | { edit: "months"; value: number }
  | { edit: "money"; cents: Cents; unit?: "visit" | "month" }
  | { edit: "site" | "audience"; text: string }
  | { edit: "drop" }
  | { edit: "setup"; cents: Cents; state?: "zero" | "waived" | "included" };

/** Change one understood fact. The quote, the ledger and every view follow. */
export function correct(p: Proposal, item: Pick<Understood, "programId" | "refId"> & { id?: string; kind?: Understood["kind"] }, c: Correction, by: { origin: TermOrigin; source: string } = { origin: "editor", source: "Corrected by you." }): void {
  if (c.edit === "site") {
    p.property.propertyType = c.text.trim();
    p.reader = { ...p.reader, siteSource: by.source };
    return;
  }
  if (c.edit === "audience") {
    p.reader = { ...p.reader, audience: c.text.trim(), audienceSource: by.source };
    return;
  }
  if (c.edit === "drop") {
    if (item.kind === "option") p.specialtyItems = p.specialtyItems.filter((s) => s.id !== item.id);
    dropTerms(p, (t) => t.id === item.id);
    writeDisplay(p);
    return;
  }
  const pr = p.programs.find((x) => x.id === item.programId) ?? p.programs[0];
  const line = pr.equipment.find((e) => e.id === item.refId);
  const device = line ? deviceTag(line) : undefined;
  if (c.edit === "count" && line) {
    const others = pr.equipment.filter((e) => e !== line && deviceTag(e) === device).reduce((n, e) => n + e.quantity, 0);
    setQuantity(line, Math.max(0, c.value - others));
    addTerm(p, { ...by, kind: "devices", programId: pr.id, state: "confirmed", device, count: line.quantity, status: line.status, refId: line.id });
  } else if (c.edit === "status" && line) {
    line.status = c.status;
    dropTerms(p, (t) => t.kind === "devices" && t.programId === pr.id && t.device === device && (!t.refId || t.refId === line.id));
    addTerm(p, { ...by, kind: "devices", programId: pr.id, state: "confirmed", device, count: line.quantity, status: c.status, refId: line.id });
  } else if (c.edit === "perVisit" && line) {
    const all = c.value >= line.quantity;
    setCoverage(line, all ? null : c.value);
    addTerm(p, { ...by, kind: "coverage", programId: pr.id, state: "confirmed", device, ...(all ? { share: 1 } : { count: c.value }) });
  } else if (c.edit === "cadence") {
    pr.frequency = c.frequency;
    const once = c.frequency.kind === "one_time";
    if (once !== (pr.chargeType === "one_time")) {
      pr.chargeType = once ? "one_time" : "recurring";
      pr.billing = { ...pr.billing, method: once ? "one_time" : "per_visit" };
      if (once && pr.pricing.recurringOverride) {
        pr.pricing.initialOverride = { ...pr.pricing.recurringOverride, basis: undefined };
        pr.pricing.recurringOverride = null;
      }
    }
    addTerm(p, { ...by, kind: "cadence", programId: pr.id, state: "confirmed", frequency: c.frequency });
  } else if (c.edit === "months") {
    if (item.programId && pr.termMonths) pr.termMonths = c.value;
    else p.document.options.contractMonths = c.value;
    addTerm(p, { ...by, kind: "term", programId: item.programId && pr.termMonths ? pr.id : null, state: "confirmed", count: c.value });
  } else if (c.edit === "money") {
    const phase = item.refId === "initial" ? "initial" : "recurring";
    const basis = phase === "recurring" && c.unit === "month" ? ("month" as const) : undefined;
    pr.pricing[phase === "initial" ? "initialOverride" : "recurringOverride"] = { cents: c.cents, locked: true, lockedAt: nowISO(), note: by.source, ...(basis ? { basis } : {}) };
    if (phase === "recurring") pr.billing = { ...pr.billing, method: basis ? "fixed_monthly" : "per_visit", fixedMonthlyApproved: !!basis };
    addTerm(p, { ...by, kind: "price", programId: pr.id, state: "confirmed", cents: c.cents, phase, unit: phase === "initial" ? "project" : (c.unit ?? "visit") });
  } else if (c.edit === "setup") {
    pr.pricing.initialOverride = { cents: c.cents, locked: true, lockedAt: nowISO(), note: by.source };
    dropTerms(p, (t) => t.programId === pr.id && (t.kind === "initial_fee" || (t.kind === "price" && t.phase === "initial")));
    addTerm(p, c.cents > 0 ? { ...by, kind: "price", programId: pr.id, state: "confirmed", cents: c.cents, phase: "initial", unit: "once" } : { ...by, kind: "initial_fee", programId: pr.id, state: c.state ?? "zero", cents: 0 });
  }
}

/** A charge billed on its own line. */
export const newCharge = (label: string, cents: Cents, kind: LineItem["kind"] = "other", description = ""): LineItem => ({ id: uid("line"), label, description, amountCents: cents, approved: true, separate: true, basis: "once", kind });
