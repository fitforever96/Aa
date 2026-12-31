import type { Proposal } from "../types";
import { formatMoney } from "../engine/money";
import { priceProposal } from "../engine/pricing";
import { frequencyLabel } from "../engine/frequency";
import { areasText, planOf } from "../engine/labor";
import { lengthName } from "../pdf/condense";
import { chargesOf, includedOf, UNIT_LABEL } from "../quote/charges";
import { displayLabel } from "../quote/display";
import { doorsText } from "../quote/labor";
import { termsOf } from "../quote/ledger";
import { blockTexts } from "../quote/match";
import { isAppBlock } from "../story/blocks";
import { storyOf } from "../story/resolve";
import { feesNote, saleExclusions, scopeOf, statedTerm } from "../writer/scope";

// ───────────────────────── What changed ─────────────────────────

export type ChangeGroup = "site" | "scope" | "schedule" | "price" | "terms" | "format";
export interface Change {
  group: ChangeGroup;
  label: string;
  before: string;
  after: string;
}

/** The deal, field by field, in customer words. */
function fields(p: Proposal): Map<string, { group: ChangeGroup; label: string; value: string }> {
  const m = new Map<string, { group: ChangeGroup; label: string; value: string }>();
  const set = (key: string, group: ChangeGroup, label: string, value: string) => value && m.set(key, { group, label, value });
  const a = p.property.address;
  set("customer", "site", "Customer", p.customer.name);
  set("address", "site", "Address", [a.line1, a.city, a.state].filter(Boolean).join(", "));
  set("kind", "site", "Kind of site", p.property.propertyType);
  set("audience", "site", "Written for", p.reader?.audience ?? "");
  set("programs", "scope", "Services", p.programs.map((x) => x.name).join(", "));
  const several = p.programs.length > 1;
  for (const pr of p.programs) {
    const s = scopeOf(p, pr);
    const months = s.once ? null : statedTerm(p, pr);
    set(`${pr.id}:frequency`, "schedule", `${pr.name} frequency`, frequencyLabel(pr.frequency));
    set(`${pr.id}:term`, "schedule", several ? `${pr.name} term` : "Term", months ? `${months} months` : "");
    const devices = s.routes.map((r) => `${r.total.toLocaleString("en-US")} ${r.lines.every((e) => e.status) ? (r.existing === r.total ? "existing " : r.added === r.total ? "new " : "") : ""}${r.noun}`);
    set(`${pr.id}:devices`, "scope", `${pr.name} devices`, devices.join(", ") || pr.equipment.filter((e) => e.quantity > 0).map((e) => `${e.quantity} ${e.name}`).join(", "));
    if (!s.once) set(`${pr.id}:coverage`, "scope", `${pr.name} coverage`, s.routes.map((r) => (r.coverage.rotates ? `${Math.round(r.coverage.perVisit).toLocaleString("en-US")} ${r.short} at each visit, every one covered ${r.coverage.cycle}` : `All ${r.total.toLocaleString("en-US")} ${r.short} at every visit`)).join("; "));
    const plan = planOf(pr);
    if (pr.apartmentsPerVisit) set(`${pr.id}:apartments`, "scope", `${pr.name} rotation`, !plan ? `${pr.apartmentsPerVisit} apartments at each visit` : `${doorsText(p, pr)}${s.once ? "" : plan.doors ? ", one group at each service" : " at each service"}`);
    if (plan?.areas.list.length) set(`${pr.id}:areas`, "scope", `${pr.name} common areas`, areasText(plan.areas.list).replace(/^./, (x) => x.toUpperCase()));
  }
  for (const c of chargesOf(p)) {
    const name = p.programs.find((x) => x.id === c.programId)?.name;
    const label = c.step ? `${name} · service ${c.step.index + 1} of ${c.step.of}` : c.phase === "recurring" ? `${name} · recurring price` : c.phase === "initial" ? `${name} · ${c.unit === "project" ? "project total" : "initial service"}` : c.shared || (c.phase === "equipment" && !several) ? c.label : c.phase === "equipment" ? `${name} · ${c.label.toLowerCase()}` : c.label;
    // Every service of a rotation has its own line, or only the last one would be compared.
    set(`price:${c.lineId ?? (c.phase === "equipment" ? c.id : `${c.programId}:${c.phase}${c.step?.index ? `:${c.step.index}` : ""}`)}`, "price", label, `${formatMoney(c.cents)}${c.unit === "visit" || c.unit === "month" ? ` ${UNIT_LABEL[c.unit]}` : ""}${c.each != null ? ` (${formatMoney(c.each)} each)` : ""}`);
  }
  for (const x of includedOf(p)) set(`price:${x.programId}:recurring`, "price", `${p.programs[x.program].name} · ${p.programs[x.program].chargeType === "one_time" ? "project total" : "recurring price"}`, "Included");
  set("fees", "terms", "Fees", feesNote(p));
  set("excluded", "terms", "Not included", saleExclusions(p).join(" "));
  set("guarantee", "terms", "Triple Guarantee", p.document.sections.some((s) => s.type === "triple_guarantee" && s.enabled) ? "Included" : "");
  set("length", "format", "Length", lengthName(p.document.options));
  set("shown", "format", "Shown in the PDF", termsOf(p).filter((t) => t.kind === "display" && t.show !== "look").map(displayLabel).join(", "));
  return m;
}

/** Every deal field that differs, in document order. */
export function compareQuotes(a: Proposal, b: Proposal): Change[] {
  const x = fields(a);
  const y = fields(b);
  const out: Change[] = [];
  for (const key of new Set([...y.keys(), ...x.keys()])) {
    const before = x.get(key);
    const after = y.get(key);
    if (before?.value === after?.value) continue;
    out.push({ group: (after ?? before)!.group, label: (after ?? before)!.label, before: before?.value ?? "", after: after?.value ?? "" });
  }
  return out;
}

export interface WordingChange {
  id: string;
  title: string;
  before: string;
  after: string;
}

/** Blocks of customer wording that differ. Lines the app writes from the quote are listed under the deal instead. */
export function compareWording(a: Proposal, b: Proposal): WordingChange[] {
  const read = (p: Proposal) => {
    const m = new Map<string, { title: string; text: string }>();
    const blocks = storyOf(p).blocks;
    blocks.forEach((s, i) => {
      if (isAppBlock(s) && s.kind !== "scope") return;
      const text = s.kind === "scope" ? s.cards.flatMap((c) => [c.title, ...(c.extra ?? c.bullets)]).join("\n") : blockTexts(s).join("\n");
      m.set(s.id ?? `${s.kind}:${i}`, { title: "title" in s && s.title ? s.title : s.kind === "scope" ? "Scope details" : "Paragraph", text });
    });
    return m;
  };
  const x = read(a);
  const y = read(b);
  const out: WordingChange[] = [];
  for (const id of new Set([...y.keys(), ...x.keys()])) {
    const before = x.get(id);
    const after = y.get(id);
    if (before?.text !== after?.text) out.push({ id, title: (after ?? before)!.title, before: before?.text ?? "", after: after?.text ?? "" });
  }
  return out;
}

/** One line for each change, for the chat reply. */
export function diff(a: Proposal, b: Proposal): string[] {
  const out = compareQuotes(a, b).map((c) => `${c.label}: ${c.before || "none"} → ${c.after || "none"}`);
  if (a.title !== b.title && !out.length) out.push(`Title: ${a.title} → ${b.title}`);
  if (compareWording(a, b).length) out.push("Proposal text updated");
  if (b.design && JSON.stringify(a.design?.plan ?? null) !== JSON.stringify(b.design.plan)) out.push("Pages designed again");
  return out;
}

// ───────────────────────── Core information check ─────────────────────────

export interface CoreItem {
  item: string;
  ok: boolean;
  note?: string;
}

/** Is everything a complete proposal needs in it? Whether it is right is checked separately. */
export function coreCheck(p: Proposal): CoreItem[] {
  const blocks = storyOf(p).blocks;
  const has = (k: (typeof blocks)[number]["kind"]) => blocks.some((b) => b.kind === k);
  const shown = new Set(blocks.flatMap((b) => (b.kind === "priceStrip" ? b.items.map((i) => i.price) : b.kind === "charge" ? [b.price] : b.kind === "scope" ? b.cards.map((c) => c.price) : [])).map((r) => JSON.stringify(r)));
  // Drafts from earlier versions refer to prices by position instead of by id.
  const old = (r: unknown) => JSON.stringify(r, (k, v) => (k === "programId" || k === "lineId" || k === "allocationId" ? undefined : v));
  // The rep can ask for a document without prices.
  const hidden = !!p.document.options.show?.noPrices;
  const missing = hidden ? [] : chargesOf(p).filter((c) => !shown.has(JSON.stringify(c.ref)) && !shown.has(old(c.ref)));
  const rodent = p.programs.some((x) => x.services.some((s) => s === "rodent" || s === "exterior_baiting" || s === "interior_trapping"));
  const devices = p.programs.reduce((n, x) => n + x.equipment.reduce((k, e) => k + e.quantity, 0), 0);
  const lists = blocks.find((b) => b.kind === "twoLists");
  const priced = priceProposal(p);
  const unpriced = p.programs.some((x) => x.chargeType !== "one_time" && !priced.find((r) => r.programId === x.id)?.recurring);
  return [
    { item: "Customer and site", ok: !!(p.customer.name || p.property.name), note: p.customer.name || p.property.name ? undefined : "No customer or site name yet." },
    { item: "Site address", ok: !!p.property.address.line1, note: p.property.address.line1 ? undefined : "No address yet." },
    { item: "Condition / problem", ok: has("paragraph") || has("callout") },
    { item: "Scope of service", ok: has("scope") },
    { item: "Frequency and why it fits", ok: p.programs.every((x) => x.chargeType === "one_time") || (p.programs.every((x) => x.chargeType === "one_time" || !!x.frequency.kind) && (has("callout") || has("checks"))) },
    { item: "Devices", ok: !rodent || devices > 0, note: rodent && !devices ? "Rodent service without a device count." : undefined },
    { item: "Every price shown", ok: !missing.length, note: missing.length ? `Not shown: ${missing.map((c) => c.label).join("; ")}` : hidden ? "Left out, as you asked." : undefined },
    { item: "Billing basis", ok: !unpriced, note: unpriced ? "A recurring program has no recurring price." : undefined },
    { item: "Customer responsibilities", ok: lists?.kind === "twoLists" && lists.left.items.length > 0 },
    { item: "Exclusions", ok: lists?.kind === "twoLists" && lists.right.items.length > 0 },
    { item: "Price summary", ok: hidden || has("priceStrip"), note: hidden ? "Left out, as you asked." : undefined },
    { item: "Next step", ok: blocks.some((b) => b.kind === "paragraph" && (b.role === "next" || /next step/i.test(b.text))) },
    { item: "Prepared by", ok: p.document.preparedBy.some((x) => x.name.trim()) },
  ];
}
