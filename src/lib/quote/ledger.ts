import { perService } from "../desktop/scope";
import type { BillUnit, Cents, EquipmentAllocation, EquipmentItem, FrequencySpec, ID, LineItem, Proposal, QuoteTerm, ServiceCategory, ServiceProgram, SpecialtyItem, TermOrigin, TermState } from "../types";
import { countWord, devicesPerVisit, setCoverage, setPerVisit, visitsPerCalendarMonth } from "../engine/coverage";
import { frequencyLabel, visitsPerYear } from "../engine/frequency";
import { planOf } from "../engine/labor";
import { formatMoney, roundCents } from "../engine/money";
import { nowISO, uid } from "../ids";
import { detectServices } from "../commands/parse";
import { brandOf, brandsAsked, brandsIn, ownNames } from "./brands";
import { noteDisplay, writeDisplay } from "./display";
import { deviceIn, deviceKeyOf, deviceLine, deviceNoun, deviceTag, fits as mayMean, INTERIOR_DEVICES, type DeviceKey } from "./devices";
import { ADDS, factsOf, readFacts, splitEvidence, splitSentences, type Fact, type FactOf } from "./read";

/**
 * The accepted requirements of a sale. What the rep says becomes a term, with the exact words it
 * came from; the terms then set the structured quote. Every view reads that one quote.
 */

export { deviceKeyOf, deviceNoun, deviceTag };

// ───────────────────────── Ledger ─────────────────────────

export const termsOf = (p: Pick<Proposal, "terms">): QuoteTerm[] => p.terms ?? [];

/** "Equipment", "New devices", "Equipment package": the words name no single item. */
const GENERAL_EQUIPMENT = /^(?:(?:the|all|new|other|this|that)\s+)*(?:equipment|devices?|hardware)(?:\s+(?:and|&)\s+install\w*)?(?:\s+(?:costs?|charges?|package|purchase|price|fee|total|once))*$/i;
export const isGeneralEquipment = (label?: string): boolean => !label?.trim() || GENERAL_EQUIPMENT.test(label.trim());
export const itemKey = (label?: string) => (label ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(?:new|the|a|an|one|1|once|charge|cost|price|fee)\b/g, " ").replace(/([a-z]{3,})s\b/g, "$1").replace(/\s+/g, " ").trim();
/** "Fly light" and "New fly lights" are the same item; two general equipment prices are one charge. */
export const sameItem = (a?: string, b?: string) => (isGeneralEquipment(a) && isGeneralEquipment(b)) || (!!itemKey(a) && itemKey(a) === itemKey(b));

/** Two amounts for one charge: the later one replaces the earlier one. Two items that were bought are two charges. */
const samePriceOf = (a: QuoteTerm, b: QuoteTerm) => {
  if (a.phase !== b.phase) return false;
  if (a.phase !== "equipment" && a.phase !== "charge") return true;
  if (a.text === "each" || b.text === "each") return a.text === b.text && a.device === b.device;
  if (a.refId && b.refId) return a.refId === b.refId;
  return a.phase === "equipment" ? sameItem(a.text, b.text) : same(a.text, b.text);
};

const sameSubject = (a: QuoteTerm, b: QuoteTerm) =>
  a.kind === b.kind &&
  a.programId === b.programId &&
  (a.kind === "devices" ? a.device === b.device && (a.status ?? "") === (b.status ?? "") : a.kind === "coverage" || a.kind === "cover_all" ? !a.device || !b.device || a.device === b.device : a.kind === "price" ? samePriceOf(a, b) : a.kind === "record" || a.kind === "concern" || a.kind === "instruction" || a.kind === "left_out" ? same(a.text, b.text) : a.kind === "program_name" ? brandOf(a.text) === brandOf(b.text) : true);
const same = (a?: string, b?: string) => (a ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === (b ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Later directions replace the earlier ones they contradict. */
const REPLACES: ((n: QuoteTerm, o: QuoteTerm) => boolean)[] = [
  (n, o) => n.kind === "cadence" && n.frequency?.kind !== "one_time" && (o.kind === "recurring_service" || o.kind === "installation"),
  (n, o) => (n.kind === "recurring_service" || (n.kind === "cadence" && n.frequency?.kind === "one_time")) && ((o.kind === "cadence" && o.frequency?.kind !== "one_time") || (o.kind === "price" && o.phase === "recurring") || o.kind === "coverage" || o.kind === "cover_all"),
  (n, o) => n.kind === "price" && n.phase === "initial" && o.kind === "initial_fee",
  (n, o) => n.kind === "initial_fee" && o.kind === "price" && o.phase === "initial" && o.unit !== "project",
  (n, o) => n.kind === "price" && n.phase === "equipment" && (n.text === "each" ? false : isGeneralEquipment(n.text)) && o.kind === "equipment_fee",
  (n, o) => n.kind === "equipment_fee" && o.kind === "price" && o.phase === "equipment",
  (n, o) => n.kind === "devices" && INTERIOR_DEVICES.includes(n.device ?? "") && (n.count ?? 0) > 0 && o.kind === "interior",
  (n, o) => n.kind === "interior" && o.kind === "devices" && o.device !== "station",
  (n, o) => n.kind === "devices" && n.status !== "existing" && !!n.status && o.kind === "new_equipment",
  (n, o) => n.kind === "new_equipment" && o.kind === "devices" && !!o.status && o.status !== "existing",
  (n, o) => n.kind === "devices" && o.kind === "devices" && n.device === o.device && !n.status, // a plain count is the whole count
  (n, o) => n.kind === "coverage" && o.kind === "cover_all",
];
const overlaps = (n: QuoteTerm, o: QuoteTerm) => n.programId == null || o.programId == null || n.programId === o.programId;

export function addTerm(p: Proposal, t: Omit<QuoteTerm, "id" | "at"> & { at?: string }): QuoteTerm {
  const list = termsOf(p);
  const term: QuoteTerm = { ...t, id: uid("term"), at: t.at ?? nowISO() };
  const old = list.find((o) => sameSubject(term, o));
  if (old) term.id = old.id;
  // A count without "existing" or "new" keeps what was already known about the devices.
  if (term.kind === "devices" && !term.status) {
    const known = list.filter((o) => o.kind === "devices" && o.device === term.device && o.programId === term.programId && o.status);
    if (known.length === 1) {
      term.status = known[0].status;
      term.id = known[0].id;
    }
  }
  p.terms = [...list.filter((o) => o.id !== term.id && !sameSubject(term, o) && !(overlaps(term, o) && REPLACES.some((r) => r(term, o)))), term];
  return term;
}

/**
 * The equipment charge a stated amount changes, or undefined when it is one more charge.
 * "Equipment is $950 now" changes the one that is there. "Add a fly light for $290" adds one.
 */
export function equipmentLineFor(pr: ServiceProgram, label: string, adds: boolean, known: ReadonlySet<string>, taken: ReadonlySet<ID>): LineItem | undefined {
  const lines = pr.pricing.additionalInitial.filter((l) => (l.kind === "equipment" || isGeneralEquipment(l.label)) && !taken.has(l.id));
  const same = lines.find((l) => !isGeneralEquipment(l.label) && sameItem(l.label, label));
  if (same) return same;
  if (adds) return undefined;
  const general = lines.find((l) => isGeneralEquipment(l.label)) ?? (lines.length === 1 ? lines[0] : undefined);
  if (isGeneralEquipment(label)) return general;
  // "The monitors and stations are $950" names what the one equipment charge already covers.
  const named = [...label.toLowerCase().split(/\s+(?:and|&)\s+|,\s*/)].map((x) => deviceIn(x));
  const covered = named.length > 0 && named.every((d) => d && [...known].some((tag) => mayMean(d, tag)));
  return lines.length === 1 && covered ? general : undefined;
}

/**
 * "Three fly lights at $620 each": the price of one goes with the devices, and the app does the
 * sum. When fewer are priced than there are on the quote, or the item isn't a device on it, the
 * sum becomes its own charge.
 */
export function priceEach(p: Proposal, pr: ServiceProgram, x: { say: Pick<QuoteTerm, "origin" | "source"> & { cents: number }; label: string; fact: FactOf<"price">; piece?: EquipmentAllocation; line?: LineItem }, questions: string[]) {
  const { say, fact } = x;
  const what = fact.pieces?.what ?? fact.subject;
  const word = deviceIn(what) ?? deviceIn(x.label.toLowerCase()) ?? deviceIn(fact.label);
  const count = fact.pieces?.count;
  const each = { ...say, kind: "price" as const, state: "confirmed" as const, phase: "equipment" as const, unit: "once" as const };

  // A new price for pieces that already have their own line: "make the fly lights $600 each".
  const named = (l: LineItem) => {
    const d = deviceIn(l.label.toLowerCase());
    return !!l.pieces && (l === x.line || (word && d ? d === word || mayMean(word, d) : [x.label, what].some((n) => itemKey(n) && itemKey(l.label).includes(itemKey(n)))));
  };
  const owner = fact.adds ? undefined : p.programs.flatMap((program) => program.pricing.additionalInitial.filter(named).map((line) => ({ program, line })))[0];
  if (owner) {
    const { program, line } = owner;
    const n = count ?? line.pieces!.count;
    addTerm(p, { ...each, cents: say.cents * n, each: say.cents, count: n, text: line.label.replace(/^\d[\d,]*(?=\s)/, n.toLocaleString("en-US")), refId: line.id, programId: program.id });
    return;
  }

  const bought = p.programs.flatMap((program) => program.equipment.filter((e) => e.status !== "existing").map((e) => ({ program, e, tag: deviceTag(e) })));
  const hit = bought.find((b) => (x.piece ? b.e === x.piece : word && (b.tag === word || mayMean(word, b.tag)))) ?? bought.find((b) => [x.label, what].some((n) => itemKey(n) && [itemKey(b.e.name), itemKey(b.tag)].includes(itemKey(n))));
  if (hit && (!count || count === hit.e.quantity)) {
    addTerm(p, { ...each, text: "each", device: hit.tag, programId: hit.program.id });
    return;
  }
  if (!count) {
    addTerm(p, { ...say, kind: "price", state: "unknown", phase: "charge", text: x.label || fact.subject || "Equipment", programId: pr.id });
    questions.push(`How many are sold at ${formatMoney(say.cents).replace(/\.00$/, "")} each? I found it in “${say.source}”.`);
    return;
  }
  const more = !fact.adds ? "" : /\bnew\b/i.test(say.source) ? "new " : "additional ";
  const name = hit ? `${more}${deviceNoun(hit.tag, count)}` : (what || x.label).toLowerCase().replace(/^(?:more|additional|new)\s+/, more);
  addTerm(p, { ...each, cents: say.cents * count, each: say.cents, count, text: `${count.toLocaleString("en-US")} ${name}`, programId: (hit?.program ?? pr).id });
}

/** Keep what the rep said about branded programs: named on request, or ruled out. */
export function noteNames(p: Proposal, text: string, origin: TermOrigin = "request"): void {
  for (const b of brandsAsked(text, ownNames(p))) addTerm(p, { kind: "program_name", programId: null, state: b.on ? "confirmed" : "excluded", origin, source: b.source, text: b.name });
}

/** Take a service off the quote with everything that was agreed for it. It is remembered, so that no sentence goes on offering it. */
export function removeProgram(p: Proposal, id: ID, by: { origin: TermOrigin; source: string } = { origin: "request", source: "" }): void {
  const gone = p.programs.find((x) => x.id === id);
  if (!gone) return;
  p.programs = p.programs.filter((x) => x !== gone);
  dropTerms(p, (t) => t.programId === id);
  addTerm(p, { ...by, kind: "left_out", programId: null, state: "excluded", text: gone.name });
}

export interface LeftOut {
  term: QuoteTerm;
  name: string;
  /** Does this sentence speak of the service? */
  named: (sentence: string) => boolean;
}

/** Services that were taken off and haven't come back. One that shares its subject with a service that stays can't be told apart. */
export function leftOut(p: Proposal): LeftOut[] {
  const kept = p.programs.flatMap((pr) => coreNames(pr.name));
  return termsOf(p).flatMap((term) => {
    if (term.kind !== "left_out") return [];
    const own = coreNames(term.text ?? "").filter((n) => !kept.some((k) => k.includes(n)));
    if (!own.length) return [];
    const re = new RegExp(`\\b(?:${own.map((n) => `${n.replace(/s$/, "").replace(/ /g, "[\\s-]+")}(?:s|es)?`).join("|")})\\b`, "i");
    return [{ term, name: term.text ?? "", named: (s: string) => re.test(s) }];
  });
}

/** The one service a sentence names, or null when it names none or could mean two. */
/** Which service "no setup fee" is about. On its own, or next to several services, it holds for every one of them. */
export function feeFor(p: Proposal, quote: string): ID | null {
  if (p.programs.length < 2) return p.programs[0]?.id ?? null;
  const named = p.programs.filter((pr) => mentions(quote, pr) > 0);
  return named.length === 1 ? named[0].id : null;
}
export const programNamed = (p: Proposal, quote: string): ServiceProgram | null => mentioned(p, { quote } as Fact);

/**
 * Work the customer may add or leave: an optional service, an add-on, an alternate in a bid. It has its
 * own price, is never part of the scope or of a total, and no cost is planned for it.
 */
const UNIT_END = /[\s,;:(]+(?:(?:billed|charged|priced|at|for)\s+)?(?:(?:per|an?|each|every)\s+(?:service\s+)?(?:visit|month)|monthly|each)\)?\.?$/i;
const PRICE_END = /[\s,;:(]+(?:(?:billed|charged|priced)\s+)?(?:(?:at|for)\s+)?\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:\/|per|an?|each|every)\s*(?:service\s+)?(?:visit|month|one|piece)?)?\)?\.?$/i;
/** The price stands next to the name: "12 interior traps, $95 per month" is "12 interior traps". */
export const withoutPrice = (name: string) => name.replace(PRICE_END, "").trim() || name;

export function addOption(p: Proposal, o: { id?: ID; name: string; cents: Cents | null; unit?: BillUnit | "each" | "term" | "hour" | null; description?: string }): SpecialtyItem {
  const basis = o.unit === "visit" ? "per visit" : o.unit === "month" ? "per month" : o.unit === "each" ? "each" : "";
  o = { ...o, name: withoutPrice(o.name).replace(UNIT_END, "").trim() || o.name };
  const old = p.specialtyItems.find((s) => s.id === o.id) ?? p.specialtyItems.find((s) => itemKey(s.name) === itemKey(o.name));
  if (old) {
    Object.assign(old, { name: o.name || old.name, priceCents: o.cents, approved: true, ...(basis || o.unit ? { basis } : {}) });
    return old;
  }
  const item: SpecialtyItem = { id: uid("spc"), name: o.name, description: o.description ?? "", priceCents: o.cents, priceHighCents: null, basis, qualifier: "", source: "manual", approved: true };
  p.specialtyItems.push(item);
  return item;
}

/** What an included charge covers, in the rep's own word: "materials included" is not equipment. */
export function suppliedIn(t: QuoteTerm): "Equipment" | "Materials" | "Equipment and materials" {
  if (!/\bmaterials?\b/i.test(t.source)) return "Equipment";
  return /\b(?:equipment|devices?|stations?|traps?|fly lights?)\b/i.test(t.source) ? "Equipment and materials" : "Materials";
}

export function dropTerms(p: Proposal, match: (t: QuoteTerm) => boolean) {
  if (p.terms) p.terms = p.terms.filter((t) => !match(t));
}

/** An option the customer took is a charge and a line of work. This is the work that belongs to a charge. */
export const workOf = (label: string) => (t: QuoteTerm) => t.kind === "instruction" && t.topic === "option" && itemKey(t.text ?? "") === itemKey(label);

// ───────────────────────── Which program is a sentence about ─────────────────────────

const COMMON = new Set("service services program programs plan control management commercial pest pests treatment recurring monthly weekly annual the and for with".split(" "));
/** What a service is about, without the words every service has: "Fly Light and Drain Service" is "fly light" and "drain". */
const coreNames = (name: string): string[] =>
  name
    .toLowerCase()
    .split(/\s+(?:and|with)\s+|[&+/,]/)
    .map((part) => part.split(/[^a-z]+/).filter((w) => w && !COMMON.has(w) && !/^(?:treatments?|quarterly|biweekly|twice|general|visits?|exterior|interior|a|an|of|in|at)$/.test(w)).join(" "))
    .filter((x) => x.length > 2);
const nameWords = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !COMMON.has(w));

/** How clearly a sentence speaks of one service: its name and its kind of work. */
export function mentions(sentence: string, pr: ServiceProgram): number {
  const t = sentence.toLowerCase();
  const words = nameWords(pr.name);
  const named = words.filter((w) => t.includes(w.replace(/s$/, ""))).length;
  const services = detectServices(sentence).filter((s) => pr.services.includes(s)).length;
  return named * 2 + services;
}

/** Tie each fact to one program. A follow-on sentence ("This service is $80") belongs to the one before it. */
function binder(p: Proposal, facts: Fact[]) {
  const by = new Map<number, ServiceProgram | null>();
  let last: ServiceProgram | null = null;
  for (const f of [...facts].sort((a, b) => a.index - b.index)) {
    if (by.has(f.index)) continue;
    if (p.programs.length === 1) {
      by.set(f.index, p.programs[0]);
      continue;
    }
    const scored = p.programs.map((pr) => ({ pr, n: mentions(f.quote, pr) })).sort((a, b) => b.n - a.n);
    let hit: ServiceProgram | null = scored[0].n > 0 && scored[0].n > (scored[1]?.n ?? 0) ? scored[0].pr : null;
    if (!hit && last && /^\s*(?:this|that|it|the (?:price|charge|service|cost)|price|charge|cost|quote|\$)/i.test(f.quote)) hit = last;
    if (hit) last = hit;
    by.set(f.index, hit);
  }
  return (f: Fact) => by.get(f.index) ?? null;
}

// ───────────────────────── Facts → terms ─────────────────────────

export interface Reconciled {
  /** Plain descriptions of what was set. */
  applied: string[];
  /** Amounts or terms that could mean two things. Nothing is changed for these. */
  questions: string[];
}

export interface DirectionOptions {
  origin?: TermOrigin;
  /** Use only the facts this accepts (for example, only what Claude left out). */
  accept?: (f: Fact, program: ServiceProgram | null) => boolean;
}

/**
 * Read directions, record them as accepted terms and make the structured quote match. Pasted
 * correspondence is left out: a customer's request is not an authorization to change the sale.
 */
export function applyDirections(p: Proposal, text: string, catalog: EquipmentItem[], opts: DirectionOptions = {}): Reconciled {
  const origin = opts.origin ?? "request";
  const out: Reconciled = { applied: [], questions: [] };
  const { directions } = splitEvidence(text);
  noteNames(p, text, origin);
  noteDisplay(p, text, origin);
  const read = directions ? readFacts(directions) : [];
  const programOf = binder(p, read);
  const facts = opts.accept ? read.filter((f) => opts.accept!(f, programOf(f))) : read;
  if (!facts.length) {
    noteIncluded(p, directions, origin);
    writeTerms(p, catalog);
    return out;
  }
  const add = (f: Fact, t: Omit<QuoteTerm, "id" | "at" | "origin" | "source" | "programId"> & { programId?: ID | null }) => addTerm(p, { programId: t.programId !== undefined ? t.programId : (programOf(f)?.id ?? null), origin, source: f.quote, ...t });

  // Schedule first: it decides whether there is any recurring service to price or rotate.
  const cadences = factsOf(facts, "cadence");
  const seen = new Map<ID, FactOf<"cadence">>();
  for (const f of cadences) {
    const pr = programOf(f);
    if (!pr) continue;
    const before = seen.get(pr.id);
    if (before && frequencyLabel(before.frequency) !== frequencyLabel(f.frequency) && before.index !== f.index && before.frequency.kind !== "one_time" && f.frequency.kind !== "one_time")
      out.questions.push(`You gave two schedules for ${pr.name}: ${frequencyLabel(before.frequency).toLowerCase()} and ${frequencyLabel(f.frequency).toLowerCase()}. Which one should the price follow?`);
    seen.set(pr.id, f);
    add(f, { kind: "cadence", state: "confirmed", frequency: f.frequency });
  }
  for (const f of factsOf(facts, "exclude")) {
    if (f.what === "recurring") {
      // "No monthly service" next to a stated schedule rules out a different service, not this one.
      const pr = programOf(f);
      const recurring = pr ? seen.get(pr.id) : undefined;
      if (recurring && recurring.frequency.kind !== "one_time" && recurring.index > f.index) continue;
      add(f, { kind: "recurring_service", state: "excluded" });
    } else if (f.what === "interior") add(f, { kind: "interior", state: "excluded", programId: null });
    else if (f.what === "new_equipment") add(f, { kind: "new_equipment", state: "excluded" });
    else if (f.what === "monthly_charge") add(f, { kind: "monthly_charge", state: "excluded", programId: null });
    else if (f.what === "site_size") add(f, { kind: "site_size", state: "excluded", programId: null });
    else add(f, { kind: "installation", state: "excluded" });
  }
  for (const f of factsOf(facts, "installation")) add(f, { kind: "installation", state: f.state === "included" ? "included" : "confirmed" });
  for (const f of factsOf(facts, "term")) add(f, { kind: "term", state: "confirmed", count: f.months, programId: p.programs.length > 1 ? (mentioned(p, f)?.id ?? null) : null });

  // Devices on site, bought or replaced. "The interior traps" are the ones already on the quote, whatever kind they are.
  const meant = (d: DeviceKey): string => {
    const have = [...new Set(p.programs.flatMap((pr) => pr.equipment.filter((e) => e.quantity > 0).map(deviceTag)))];
    if (have.includes(d)) return d;
    const could = have.filter((tag) => mayMean(d, tag));
    return could.length === 1 ? could[0] : d;
  };
  const devicePrograms = (d: string) => {
    const holders = p.programs.filter((pr) => pr.equipment.some((e) => deviceTag(e) === d));
    if (holders.length === 1) return holders[0];
    const rodent = p.programs.filter((pr) => pr.services.some((s) => (d === "fly_light" ? s === "fly" : s === "rodent" || s === "exterior_baiting" || s === "interior_trapping")));
    return holders[0] ?? rodent[0] ?? p.programs[0];
  };
  for (const f of factsOf(facts, "devices")) {
    if (INTERIOR_DEVICES.includes(f.device) && termsOf(p).some((t) => t.kind === "interior") && facts.some((x) => x.kind === "exclude" && x.what === "interior" && x.index === f.index)) continue;
    // "Replace 10 of the 120": the ten come out of the total that was already on site.
    const replaced = f.status !== "replacement" ? factsOf(facts, "devices").find((x) => x.device === f.device && x.status === "replacement" && x.index === f.index) : undefined;
    const count = replaced && f.count > replaced.count ? f.count - replaced.count : f.count;
    const device = meant(f.device);
    add(f, { kind: "devices", state: "confirmed", device, count, status: replaced ? "existing" : f.status, programId: (programOf(f) && p.programs.length > 1 ? (devicePrograms(device) ?? programOf(f))! : devicePrograms(device)).id });
  }

  // How many are inspected each time.
  for (const f of factsOf(facts, "coverage")) {
    const d = f.device ? meant(f.device) : mainDevice(p);
    const pr = d ? devicePrograms(d) : programOf(f);
    if (!pr) continue;
    const total = f.of ?? (f.all ? f.count : undefined);
    if (d && total && !factsOf(facts, "devices").some((x) => x.device === d)) add(f, { kind: "devices", state: "confirmed", device: d, count: total, programId: pr.id });
    add(f, { kind: "coverage", state: "confirmed", device: d ?? undefined, programId: pr.id, ...coverageOfFact(f) });
  }
  for (const f of factsOf(facts, "cover_all")) {
    const d = mainDevice(p);
    const pr = d ? devicePrograms(d) : programOf(f);
    if (!pr) continue;
    if (d && f.count && !factsOf(facts, "devices").some((x) => x.device === d)) add(f, { kind: "devices", state: "confirmed", device: d, count: f.count, programId: pr.id });
    add(f, { kind: "cover_all", state: "confirmed", device: d ?? undefined, every: f.every, programId: pr.id });
  }

  readMoney(p, facts, programOf, add, origin, out);

  for (const f of factsOf(facts, "record")) add(f, { kind: "record", state: "confirmed", text: f.text, programId: p.programs.length > 1 ? (mentioned(p, f)?.id ?? null) : null });
  for (const f of factsOf(facts, "concern")) add(f, { kind: "concern", state: "confirmed", text: f.text, basis: f.basis, programId: null });

  noteIncluded(p, directions, origin);
  writeTerms(p, catalog);
  return out;
}

export const INCLUDED = /\b(?:included|no (?:extra|additional|separate|added) (?:charge|cost|fee)|part of the (?:same |service |weekly |monthly )?price)\b/i;
const NOT_A_SERVICE = /\b(?:equipment|install\w*|labou?r|devices?|set-?up|start-?up|initial|reports?|reporting|documentation|photos?|guarantee|tax(?:es)?)\b/i;

/** "Exterior once a month included": another price covers this service, so it never gets one that is worked out. */
function noteIncluded(p: Proposal, text: string, origin: TermOrigin): void {
  if (p.programs.length < 2 || !INCLUDED.test(text)) return;
  const priced = (pr: ServiceProgram) => termsOf(p).some((t) => t.kind === "price" && t.programId === pr.id && (t.phase === "recurring" || t.phase === "initial"));
  if (!p.programs.some(priced)) return;
  for (const sentence of splitSentences(text))
    for (const clause of sentence.split(/[,;]|\s(?:and|but|plus|with)\s/)) {
      if (!INCLUDED.test(clause) || NOT_A_SERVICE.test(clause)) continue;
      const pr = programNamed(p, clause);
      if (pr && !priced(pr)) addTerm(p, { kind: "price", state: "included", origin, source: sentence, cents: 0, phase: isOnce(p, pr) ? "initial" : "recurring", unit: isOnce(p, pr) ? "project" : "visit", programId: pr.id });
    }
}

/** Coverage as a term keeps it: a count, uneven groups, or a share of the route. */
export const coverageOfFact = (f: FactOf<"coverage">): Pick<QuoteTerm, "share" | "groups" | "count" | "spread"> => (f.all ? { share: 1 } : f.groups ? { groups: f.groups } : f.share ? { share: f.share } : f.count ? { count: f.count, ...(f.overlap ? { spread: "overlap" as const } : (f.groupCount ?? 0) > 1 ? { spread: "rest" as const } : {}) } : { share: 1 / (f.groupCount ?? 1) });

const mentioned = (p: Proposal, f: Fact) => {
  const s = p.programs.map((pr) => ({ pr, n: mentions(f.quote, pr) })).sort((a, b) => b.n - a.n);
  return s[0]?.n && s[0].n > (s[1]?.n ?? 0) ? s[0].pr : null;
};

const mainDevice = (p: Proposal): string | null => {
  const stated = termsOf(p).filter((t) => t.kind === "devices" && (t.count ?? 0) > 0);
  if (stated.length === 1) return stated[0].device ?? null;
  if (stated.some((t) => t.device === "station")) return "station";
  const all = p.programs.flatMap((pr) => pr.equipment);
  const keys = [...new Set(all.map(deviceTag))];
  return keys.length === 1 ? keys[0] : keys.includes("station") ? "station" : null;
};

// ───────────────────────── Money ─────────────────────────

type Adder = (f: Fact, t: Omit<QuoteTerm, "id" | "at" | "origin" | "source" | "programId"> & { programId?: ID | null }) => QuoteTerm;

const isOnce = (p: Proposal, pr: ServiceProgram) => {
  const own = termsOf(p).filter((t) => overlaps({ programId: pr.id } as QuoteTerm, t));
  if (own.some((t) => t.kind === "cadence" && t.frequency?.kind !== "one_time")) return false;
  return own.some((t) => t.kind === "recurring_service" || (t.kind === "cadence" && t.frequency?.kind === "one_time") || (t.kind === "installation" && t.state === "confirmed")) || pr.chargeType === "one_time";
};

/** Every amount already on the quote, so a stated price is tied to the line that carries it. */
function slots(p: Proposal) {
  return p.programs.flatMap((pr) => [
    ...(pr.pricing.recurringOverride ? [{ pr, phase: "recurring" as const, cents: pr.pricing.recurringOverride.cents, line: null as LineItem | null }] : []),
    ...(pr.pricing.initialOverride ? [{ pr, phase: "initial" as const, cents: pr.pricing.initialOverride.cents, line: null }] : []),
    ...pr.pricing.additionalInitial.map((line) => ({ pr, phase: (line.kind === "equipment" ? "equipment" : "charge") as "equipment" | "charge", cents: line.amountCents, line })),
    ...pr.pricing.additionalRecurring.map((line) => ({ pr, phase: "charge" as const, cents: line.amountCents, line })),
  ]);
}

function readMoney(p: Proposal, facts: Fact[], programOf: (f: Fact) => ServiceProgram | null, add: Adder, origin: TermOrigin, out: Reconciled) {
  const fees = factsOf(facts, "fee");
  for (const f of fees) {
    const programId = p.programs.length > 1 ? (mentioned(p, f)?.id ?? null) : p.programs[0].id;
    if (f.fee === "initial") add(f, { kind: "initial_fee", state: f.state as TermState, cents: 0, programId: feeFor(p, f.quote) });
    else if (f.fee === "equipment") add(f, { kind: "equipment_fee", state: f.state as TermState, cents: 0, programId });
    else add(f, { kind: "extra_fees", state: "zero", cents: 0, programId: null });
  }
  const equipmentIncluded = fees.some((f) => f.fee === "equipment" && f.state !== "zero");
  const accepted = factsOf(facts, "price").filter((f) => !["was", "ask", "discount", "labor", "door", "option"].includes(f.role));
  for (const f of factsOf(facts, "price")) if (f.role === "option" && !p.specialtyItems.some((s) => s.priceCents === f.cents)) addOption(p, { name: f.subject.replace(/^./, (c) => c.toUpperCase()) || "Optional work", cents: f.cents, unit: f.unit });

  const known = new Set(p.programs.flatMap((pr) => pr.equipment.map(deviceTag)));
  const taken = new Set<ID>();
  for (const f of accepted) {
    if (f.cents === 0) continue; // "$0 setup" is read as a stated zero fee above
    if (f.unit === "each" && f.role !== "equipment") {
      out.questions.push(`How should ${formatMoney(f.cents)} for each one be billed? I found it in “${f.quote}”.`);
      add(f, { kind: "price", state: "unknown", cents: f.cents, phase: "charge", text: f.subject || "Price", programId: programOf(f)?.id ?? null });
      continue;
    }
    if (f.unit === "each") {
      priceEach(p, programOf(f) ?? p.programs[0], { say: { origin, source: f.quote, cents: f.cents }, label: "", fact: f }, out.questions);
      continue;
    }
    let pr = programOf(f);
    if (f.unit === "term") {
      const months = termsOf(p).find((t) => t.kind === "term")?.count ?? p.document.options.contractMonths;
      if (pr && isOnce(p, pr)) f.role = "project";
      else {
        const visits = pr ? (visitsPerYear(pr.frequency) * months) / 12 : 0;
        const each = pr && visits ? `, which is ${formatMoney(roundCents(f.cents / visits))} ${perService()} or ${formatMoney(roundCents(f.cents / months))} per month` : "";
        out.questions.push(`You gave ${formatMoney(f.cents)} as a total for the agreement${each}. How should it be billed?`);
        add(f, { kind: "price", state: "unknown", cents: f.cents, unit: "once", phase: "recurring", programId: pr?.id ?? null });
        continue;
      }
    }
    // Already on the quote in a place that fits: tie the words to it.
    const fits = slots(p).filter((s) => s.cents === f.cents && (!pr || s.pr === pr) && (f.role === "recurring" ? s.phase === "recurring" : f.role === "initial" ? s.phase === "initial" : f.role === "equipment" ? s.phase === "equipment" || s.phase === "charge" : f.role === "project" ? s.phase !== "recurring" || !isOnce(p, s.pr) : true));
    if (!pr && fits.length === 1) pr = fits[0].pr;
    if (!pr) {
      if (fits.length) continue; // the same amount is on more than one line; each line keeps it
      if (f.role === "equipment" && !equipmentIncluded) pr = p.programs.find((x) => x.equipment.length) ?? p.programs[0];
      else {
        out.questions.push(`Which service is ${formatMoney(f.cents)} for? I found it in “${f.quote}” but no service was named with it.`);
        add(f, { kind: "price", state: "unknown", cents: f.cents, phase: "charge", text: f.subject || "Price", programId: null });
        continue;
      }
    }
    const once = isOnce(p, pr);
    const own = !f.subject || nameWords(f.subject).every((w) => pr!.name.toLowerCase().includes(w.replace(/s$/, ""))) || detectServices(f.subject).some((s) => pr!.services.includes(s)) || /^(?:rodents?|pests?|stations?|bait stations?|exterior(?: bait)? stations?|install\w*|equipment|job|warehouse)(?:\s+(?:install\w*|stations?|equipment|labor))*$/.test(f.subject);
    const slot = fits.find((s) => s.pr === pr);
    // "Equipment $900 and one fly light $290": the second amount is equipment as well.
    const bought = f.role === "equipment" || (f.role === "open" && !f.unit && !!f.pieces && !!deviceIn(f.pieces.what) && (f.adds || accepted.some((x) => x !== f && x.index === f.index && x.role === "equipment")));
    if (f.role === "initial") add(f, { kind: "price", state: "confirmed", cents: f.cents, unit: "once", phase: once ? "charge" : "initial", text: once ? "Initial service" : undefined, programId: pr.id });
    else if (bought) {
      // "Equipment is $300" and "the first service is $800 and includes equipment": one price, not two.
      if (equipmentIncluded || f.includes) continue;
      const own = f.subject.replace(/^(?:of|for|the|new|more|another|additional|replace)\s+/, "");
      const said = own && !isGeneralEquipment(own) && !/^(?:install\w*|labor)$/.test(own) ? own.replace(/^./, (c) => c.toUpperCase()) : "Equipment";
      const line = slot?.line ?? equipmentLineFor(pr, said, !!f.adds, known, taken);
      if (line) {
        line.kind = "equipment";
        taken.add(line.id);
      }
      add(f, { kind: "price", state: "confirmed", cents: f.cents, unit: "once", phase: "equipment", text: line?.label ?? said, refId: line?.id, programId: pr.id });
    } else if (f.either && !once) {
      out.questions.push(`Is ${formatMoney(f.cents)} ${perService()}, or for the full month?`);
      add(f, { kind: "price", state: "unknown", cents: f.cents, phase: "recurring", programId: pr.id });
    } else if (once) {
      if (f.role === "recurring" && f.unit !== "visit") {
        out.questions.push(`This is a one-time job, but ${formatMoney(f.cents)} was given per month. Is it the total for the job?`);
        add(f, { kind: "price", state: "unknown", cents: f.cents, unit: "month", phase: "recurring", programId: pr.id });
      } else if (f.role === "open" && !own) charge(f, pr, slot?.line);
      else add(f, { kind: "price", state: "confirmed", cents: f.cents, unit: "project", phase: "initial", programId: pr.id });
    } else if (f.role === "recurring" || (f.role === "open" && own && f.unit !== "once" && !(slot && slot.phase !== "recurring"))) {
      if (f.role === "open" && !f.unit && /\btotal\b/i.test(f.label)) {
        out.questions.push(`Is ${formatMoney(f.cents)} the price ${perService()}, per month, or the total for the agreement?`);
        add(f, { kind: "price", state: "unknown", cents: f.cents, phase: "recurring", programId: pr.id });
        continue;
      }
      const perMonth = visitsPerCalendarMonth(pr.frequency) === 1 && pr.pricing.recurringOverride?.basis === "month";
      add(f, { kind: "price", state: "confirmed", cents: f.cents, unit: f.unit === "month" || (f.unit == null && perMonth) ? "month" : "visit", phase: "recurring", programId: pr.id });
    } else if (f.role === "project" && !f.subject && !slot) {
      out.questions.push(`Is ${formatMoney(f.cents)} the total for the whole agreement? This is a recurring service, so it needs a price ${perService()} or per month.`);
      add(f, { kind: "price", state: "unknown", cents: f.cents, unit: "project", phase: "recurring", programId: pr.id });
    } else if (slot?.phase === "initial") add(f, { kind: "price", state: "confirmed", cents: f.cents, unit: "once", phase: "initial", programId: pr.id });
    else charge(f, pr, slot?.line);
  }

  function charge(f: FactOf<"price">, pr: ServiceProgram, line?: LineItem | null) {
    const label = line?.label || (f.subject ? f.subject.replace(/^./, (c) => c.toUpperCase()) : "Additional work");
    add(f, { kind: "price", state: "confirmed", cents: f.cents, unit: "once", phase: "charge", text: label, refId: line?.id, programId: pr.id });
  }

  // "10% off", "$25 more": worked out here, in whole cents, from the current price.
  for (const f of factsOf(facts, "adjust")) {
    const pr = programOf(f) ?? (p.programs.length === 1 ? p.programs[0] : null);
    if (!pr) {
      out.questions.push(`Which service should change? “${f.quote}” didn't name one.`);
      continue;
    }
    const phase = f.phase === "initial" || isOnce(p, pr) ? "initial" : "recurring";
    const ov = phase === "initial" ? pr.pricing.initialOverride : pr.pricing.recurringOverride;
    if (!ov || !ov.cents) {
      out.questions.push(`There is no set price to change yet. What should the price be?`);
      continue;
    }
    if (accepted.some((x) => x.index === f.index)) continue; // the new price was given as well
    const cents = Math.max(0, f.percent != null ? roundCents(ov.cents * (1 + (f.sign * f.percent) / 100)) : ov.cents + f.sign * (f.cents ?? 0));
    out.applied.push(`${formatMoney(ov.cents)} ${f.sign > 0 ? "plus" : "less"} ${f.percent != null ? `${f.percent}%` : formatMoney(f.cents ?? 0)} = ${formatMoney(cents)}`);
    add(f, { kind: "price", state: "confirmed", cents, unit: phase === "initial" ? (isOnce(p, pr) ? "project" : "once") : ov.basis === "month" ? "month" : "visit", phase, programId: pr.id });
  }
}

// ───────────────────────── Terms → structured quote ─────────────────────────

const forProgram = (p: Proposal, pr: ServiceProgram) => termsOf(p).filter((t) => t.programId === pr.id || (t.programId == null && (p.programs.length === 1 || ["recurring_service", "interior", "initial_fee", "equipment_fee", "extra_fees", "new_equipment", "term"].includes(t.kind))));

const price = (t: QuoteTerm) => ({ cents: t.cents ?? 0, locked: true, lockedAt: t.at, note: t.source ? `“${t.source}”` : "Set by you." });
const samePrice = (a: { cents: number; basis?: string; assumed?: boolean; included?: boolean } | null, cents: number, basis?: string) => !!a && !a.assumed && !a.included && a.cents === cents && (a.basis ?? "visit") === (basis ?? "visit");

/** Make the structured quote agree with every accepted term. Safe to run again: nothing changes twice. */
export function writeTerms(p: Proposal, catalog: EquipmentItem[]): void {
  const all = termsOf(p);
  if (p.document.options.show || all.some((t) => t.kind === "display")) writeDisplay(p);
  if (!all.length) return;
  // Nothing recurring anywhere: drop an unpriced recurring program a draft added on its own.
  if (p.programs.length > 1 && all.some((t) => t.kind === "recurring_service" && t.programId == null)) {
    const keep = p.programs.filter((pr) => pr.chargeType === "one_time" || all.some((t) => t.programId === pr.id));
    if (keep.length) p.programs = keep;
  }
  for (const pr of p.programs) writeProgram(p, pr, forProgram(p, pr), catalog);
  if (all.some((t) => t.kind === "site_size")) p.property.squareFeet = null;
  const months = all.find((t) => t.kind === "term" && t.programId == null)?.count;
  if (months) p.document.options.contractMonths = months;
}

function writeProgram(p: Proposal, pr: ServiceProgram, terms: QuoteTerm[], catalog: EquipmentItem[]) {
  const get = (k: QuoteTerm["kind"]) => terms.filter((t) => t.kind === k).at(-1);
  const cadence = get("cadence");
  const installOnly = get("installation")?.state === "confirmed";
  const once = cadence ? cadence.frequency?.kind === "one_time" : !!get("recurring_service") || installOnly;

  if (once) {
    if (pr.chargeType === "recurring" && pr.pricing.recurringOverride && !terms.some((t) => t.kind === "price" && t.phase === "initial")) pr.pricing.initialOverride = { ...pr.pricing.recurringOverride, basis: undefined };
    pr.chargeType = "one_time";
    pr.frequency = { kind: "one_time" };
    pr.billing = { ...pr.billing, method: "one_time", fixedMonthlyApproved: false };
    pr.pricing.recurringOverride = null;
    pr.pricing.additionalRecurring = [];
    for (const e of pr.equipment) setCoverage(e, null);
  } else if (cadence?.frequency) {
    if (pr.chargeType === "one_time") {
      pr.chargeType = "recurring";
      pr.billing = { ...pr.billing, method: "per_visit" };
    }
    pr.frequency = { ...cadence.frequency };
  }
  const own = terms.find((t) => t.kind === "term" && t.programId === pr.id && p.programs.length > 1);
  if (own?.count) pr.termMonths = own.count;

  // Devices.
  const noInterior = !!get("interior");
  if (noInterior) {
    pr.equipment = pr.equipment.filter((e) => e.location !== "interior");
    pr.zones = pr.zones.filter((z) => !z.interior);
  }
  const devices = [...new Set(terms.filter((t) => t.kind === "devices" && t.device).map((t) => t.device!))];
  for (const d of devices) {
    const wanted = terms.filter((t) => t.kind === "devices" && t.device === d);
    let pool = pr.equipment.filter((e) => deviceTag(e) === d);
    const used: EquipmentAllocation[] = [];
    for (const t of [...wanted].sort((a, b) => (a.status === "existing" ? 0 : 1) - (b.status === "existing" ? 0 : 1))) {
      if (!t.count) continue;
      let e = pool.find((x) => x.id === t.refId) ?? pool.find((x) => t.status && x.status === t.status) ?? pool.find((x) => !x.status || !t.status) ?? pool[0];
      if (!e) {
        const fresh = deviceLine(d, t.count, catalog);
        if (!fresh) continue;
        e = fresh;
        if (e.unitPriceCents == null) e.billable = false;
      } else pool = pool.filter((x) => x !== e);
      if (e.quantity !== t.count) {
        const per = e.groups?.length || e.perVisit != null ? null : e.servicedFraction;
        e.quantity = t.count;
        setCoverage(e, e.groups ? null : (e.perVisit ?? null), e.groups);
        if (per != null && per < 1) e.servicedFraction = per;
      }
      if (t.status) e.status = t.status;
      else if (installOnly || (once && !e.status)) e.status = "new";
      t.refId = e.id;
      used.push(e);
    }
    // The rep's count is the whole count for this device: lines a draft added on its own are removed.
    pr.equipment = [...pr.equipment.filter((e) => deviceTag(e) !== d || used.includes(e)), ...used.filter((e) => !pr.equipment.includes(e))];
  }
  if (once && installOnly && devices.length) pr.equipment = pr.equipment.filter((e) => devices.includes(deviceTag(e)));
  // Devices somebody added since then stay new; Matches your instructions points out the difference.
  if (get("new_equipment")) for (const e of pr.equipment) if (!terms.some((t) => t.kind === "devices" && t.status === e.status && (t.refId ? t.refId === e.id : t.device === deviceTag(e)))) e.status = "existing";
  if (get("installation")?.state === "excluded") for (const e of pr.equipment) if (!e.status) e.status = "existing";
  // What is already there isn't sold again. Only a price the rep gave for it is.
  if (planOf(pr)) for (const e of pr.equipment) if (e.status === "existing" && e.priceSource === "catalog_approved") e.billable = false;
  const fee = get("equipment_fee");
  if (fee) {
    for (const e of pr.equipment) e.billable = false;
    const sold = new Set(terms.filter((t) => t.kind === "price" && t.phase === "equipment").map((t) => t.refId));
    pr.pricing.additionalInitial = pr.pricing.additionalInitial.filter((l) => sold.has(l.id) || (l.kind !== "equipment" && !/^\s*(?:equipment|devices?|stations?)\b[\w\s]*(?:charge|cost|fee|package)?\s*$/i.test(l.label)));
  } else if (get("price") && !terms.some((t) => t.kind === "price" && t.phase === "equipment")) for (const e of pr.equipment) if (e.unitPriceCents == null) e.billable = false;

  // Rotation. A rule for every device first, then those for one kind.
  if (!once) {
    const rules = terms.filter((t) => t.kind === "coverage" || t.kind === "cover_all").sort((a, b) => Number(!!a.device) - Number(!!b.device));
    for (const rule of rules) {
      const lines = pr.equipment.filter((e) => (rule.device ? deviceTag(e) === rule.device : true));
      const total = lines.reduce((n, e) => n + e.quantity, 0);
      if (!total) continue;
      if (rule.kind === "coverage") {
        const share = rule.share ?? (rule.groups ? rule.groups.reduce((a, b) => a + b, 0) / rule.groups.length / total : (rule.count ?? total) / total);
        for (const e of lines) {
          if (share >= 1) setCoverage(e, null);
          else if (lines.length === 1 && rule.groups) setCoverage(e, null, rule.groups);
          else if (lines.length === 1 && rule.count && rule.spread && groupsFor(rule.count, total, visitsPerCalendarMonth(pr.frequency), rule.spread)) setCoverage(e, null, groupsFor(rule.count, total, visitsPerCalendarMonth(pr.frequency), rule.spread)!, rule.spread === "overlap");
          else {
            const each = lines.length === 1 && rule.count ? rule.count : e.quantity * share;
            if (Number.isInteger(each)) setPerVisit(e, each, visitsPerCalendarMonth(pr.frequency));
            else {
              setCoverage(e, null);
              e.servicedFraction = share;
            }
          }
        }
      } else if (rule.every) {
        // "All 120 once per month" with two visits a month means 60 at each visit.
        const visits = visitsIn(pr.frequency, rule.every);
        if (visits && visits > 1 && Number.isInteger(visits)) for (const e of lines) setPerVisit(e, Math.ceil(e.quantity / visits), visitsPerCalendarMonth(pr.frequency));
      }
    }
  }

  // Money.
  const setup = get("initial_fee");
  if (setup && !terms.some((t) => t.kind === "price" && t.phase === "initial" && t.unit !== "project")) {
    pr.pricing.additionalInitial = pr.pricing.additionalInitial.filter((l) => !/\b(?:initial|set[ -]?up|start[ -]?up|onboarding)\b/i.test(l.label));
    if (!once && !samePrice(pr.pricing.initialOverride, 0)) pr.pricing.initialOverride = price({ ...setup, cents: 0 });
  }
  const pieces = new Set(terms.filter((t) => t.kind === "price" && t.phase === "equipment" && t.text === "each").map((t) => t.device));
  for (const t of terms.filter((x) => x.kind === "price" && (x.state === "confirmed" || x.state === "included"))) {
    if (t.state === "included") {
      const part = once ? "initialOverride" : "recurringOverride";
      if (!pr.pricing[part]?.included) pr.pricing[part] = { ...price(t), cents: 0, included: true };
      if (!once) pr.billing = { ...pr.billing, method: "per_visit", fixedMonthlyApproved: false };
    } else if (t.phase === "recurring" && !once) {
      const basis = t.unit === "month" ? "month" : undefined;
      if (!samePrice(pr.pricing.recurringOverride, t.cents ?? 0, basis)) pr.pricing.recurringOverride = { ...price(t), ...(basis ? { basis } : {}) };
      pr.billing = { ...pr.billing, method: basis ? "fixed_monthly" : "per_visit", fixedMonthlyApproved: !!basis };
    } else if (t.phase === "initial") {
      if (!samePrice(pr.pricing.initialOverride, t.cents ?? 0)) pr.pricing.initialOverride = price(t);
    } else if (t.phase === "equipment" && t.text === "each") {
      for (const e of pr.equipment.filter((x) => deviceTag(x) === t.device && x.status !== "existing")) Object.assign(e, { billable: true, unitPriceCents: t.cents ?? 0, priceSource: "user" as const });
    } else if (t.phase === "equipment" || t.phase === "charge") {
      const repeats = !once && (t.unit === "visit" || t.unit === "month");
      const lines = repeats ? pr.pricing.additionalRecurring : pr.pricing.additionalInitial;
      // Each term has its own line. A second item never takes over the line of the first.
      const free = (l: LineItem) => !terms.some((x) => x !== t && x.refId === l.id);
      let line = lines.find((l) => l.id === t.refId) ?? lines.find((l) => free(l) && (t.phase === "equipment" ? sameItem(l.label, t.text) && (l.kind === "equipment" || isGeneralEquipment(l.label)) : same(l.label, t.text)));
      if (!line) lines.push((line = { id: uid("line"), label: t.text ?? "Additional work", description: "", amountCents: 0, approved: true }));
      Object.assign(line, { amountCents: t.cents ?? 0, approved: true, separate: true, basis: repeats ? t.unit : "once", kind: t.phase === "equipment" ? "equipment" : (line.kind ?? "other") });
      if (t.each != null && t.count) line.pieces = { count: t.count, each: t.each };
      else delete line.pieces;
      // One fee for the whole proposal is not pinned to a service nobody named with it.
      if (p.programs.length > 1 && t.source) line.shared = !programNamed(p, t.source);
      t.refId = line.id;
      // The devices are billed on this line, once. Those with a price for each piece have their own.
      if (t.phase === "equipment") for (const e of pr.equipment) if (!pieces.has(deviceTag(e))) e.billable = false;
    }
  }
}

function visitsIn(f: FrequencySpec, every: NonNullable<QuoteTerm["every"]>): number | null {
  const perMonth = visitsPerCalendarMonth(f);
  if (every.unit === "visit") return every.n;
  if (every.unit === "week") return f.kind === "weekly" ? every.n : null;
  const months = every.unit === "month" ? every.n : every.unit === "quarter" ? every.n * 3 : every.n * 12;
  if (perMonth) return perMonth * months;
  const perYear = visitsPerYear(f);
  return perYear && Number.isInteger((perYear * months) / 12) ? (perYear * months) / 12 : null;
}

/**
 * A price for the service without a word about setup: no setup charge is added on anyone's behalf.
 * It is kept as an assumption, so it reads as open until someone confirms it.
 */
export function assumeNoSetup(p: Proposal, before: Proposal | null = null): void {
  // The rep named what the initial service of this deal costs. No second one is added for another service.
  const named = p.programs.filter((x) => x.chargeType === "recurring" && (x.pricing.initialOverride ? !x.pricing.initialOverride.assumed && x.pricing.initialOverride.cents > 0 : x.pricing.initialTimes?.by === "you"));
  p.programs.forEach((pr, i) => {
    const each = pr.pricing.recurringOverride;
    // Where one service has one clear price, the initial service is a multiple of it unless the rep says otherwise.
    const uneven = !!pr.labor?.doors && !each;
    const was = before?.programs.find((x) => x.id === pr.id)?.pricing;
    const covered = named.some((x) => x !== pr) && !(was?.initialTimes && !was.initialOverride);
    if (pr.chargeType === "recurring" && pr.pricing.initialTimes && (pr.pricing.initialTimes.by === "you" || !(each?.basis === "month" || each?.included || uneven || covered))) {
      if (pr.pricing.initialOverride?.assumed && !pr.pricing.initialOverride.cents) pr.pricing.initialOverride = null;
      return;
    }
    // A quote from before that already had its price keeps the initial service it showed, whatever this message is about.
    if (!planOf(pr) && was && (was.recurringOverride || i > 0)) return;
    if (pr.chargeType === "recurring" && !pr.pricing.initialOverride && ((each && !each.assumed) || i > 0)) pr.pricing.initialOverride = { cents: 0, locked: false, lockedAt: null, note: "No initial charge was mentioned.", assumed: true };
  });
}

export interface CoverageQuestion {
  text: string;
  options: { label: string; apply: (p: Proposal, catalog: EquipmentItem[]) => void }[];
}
const num = (n: number) => n.toLocaleString("en-US");

/** Rotation facts that can't all be true (60 a visit, one visit a month, all 120 every month), or that can be read two ways. */
export function coverageConflict(p: Proposal): CoverageQuestion | null {
  for (const pr of p.programs) {
    if (pr.chargeType !== "recurring") continue;
    const terms = forProgram(p, pr);
    const period = terms.find((t) => t.kind === "cover_all");
    const cover = terms.find((t) => t.kind === "coverage");
    const lines = pr.equipment.filter((e) => !cover?.device || deviceTag(e) === cover.device);
    const total = lines.reduce((n, e) => n + e.quantity, 0);
    const per = lines.reduce((n, e) => n + devicesPerVisit(e), 0);
    if (cover?.count && cover.count > total && total) return { text: `You asked for ${cover.count} at each visit but there are only ${total} on site. Which number is right?`, options: [] };
    if (cover?.groups && cover.groups.reduce((a, b) => a + b, 0) !== total && total) return { text: `The visits add up to ${cover.groups.reduce((a, b) => a + b, 0)}, but there are ${total} on site. Which number is right?`, options: [] };
    // 54 at each of two visits, with 104 on site: four are checked twice, or the second visit is shorter. Only the rep knows.
    const monthly = visitsPerCalendarMonth(pr.frequency) ?? 1;
    if (cover?.count && !cover.spread && lines.length === 1 && monthly > 1 && cover.count < total && Math.ceil(total / cover.count) === monthly && cover.count * monthly > total) {
      const n = cover.count;
      const noun = deviceNoun(deviceTag(lines[0]), total);
      const rest = total - n * (monthly - 1);
      const over = n * monthly - total;
      const answer = (label: string, patch: Partial<QuoteTerm>) => ({
        label,
        apply: (x: Proposal, catalog: EquipmentItem[]) => {
          const t = termsOf(x).find((y) => y.id === cover.id);
          if (t) Object.assign(t, { groups: undefined, share: undefined, ...patch, at: nowISO() });
          writeTerms(x, catalog);
        },
      });
      return {
        text: `${num(n)} at each of ${countWord(monthly)} visits is ${num(n * monthly)} checks a month, but there are ${num(total)} ${noun}. How should the visits be split?`,
        options: [
          answer(`${Array<string>(monthly - 1).fill(num(n)).join(", ")}, then the last ${num(rest)}`, { spread: "rest" }),
          answer(`${num(n)} every visit, ${num(over)} checked twice`, { spread: "overlap" }),
          ...(total % monthly === 0 ? [answer(`${num(total / monthly)} at each visit`, { count: total / monthly })] : []),
        ],
      };
    }
    if (!period?.every || !cover || !total) continue;
    const visits = visitsIn(pr.frequency, period.every);
    if (visits != null && per * visits < total - 0.01) return { text: `${Math.round(per)} at each visit, ${frequencyLabel(pr.frequency).toLowerCase()}, does not reach all ${total} ${period.every.n === 1 ? `once per ${period.every.unit}` : `every ${period.every.n} ${period.every.unit}s`}. Should each visit cover more, or should there be more visits?`, options: [] };
  }
  return null;
}

/** Group sizes over the month's visits: the last one takes the rest, or every visit takes the same number. */
function groupsFor(each: number, total: number, monthly: number | null, spread: "rest" | "overlap"): number[] | null {
  if (!monthly || monthly < 2 || each >= total) return null;
  if (spread === "overlap") return each * monthly > total ? Array<number>(monthly).fill(each) : null;
  const rest = total - each * (monthly - 1);
  return rest > 0 && rest < total ? [...Array<number>(monthly - 1).fill(each), rest] : null;
}

// ───────────────────────── Corrections made in the app ─────────────────────────

/**
 * A change made by hand is the current direction: the matching term is updated to it. Adding
 * something the rep had excluded is not silently accepted; it shows up under Matches your instructions.
 */
export function adoptEdits(before: Proposal, after: Proposal & { terms?: QuoteTerm[] }): void {
  // The words a time or a number of doors was read from no longer belong to it once it is changed by hand.
  for (const pr of after.programs) {
    const [was, now] = [before.programs.find((x) => x.id === pr.id), pr.labor];
    if (!now?.said || !was?.labor?.said) continue;
    const same = (k: keyof typeof now.said, ...v: ((x: ServiceProgram) => unknown)[]) => now.said![k] !== was.labor!.said![k] || v.every((f) => JSON.stringify(f(was)) === JSON.stringify(f(pr)));
    const kept = { time: same("time", (x) => x.labor!.minutes), door: same("door", (x) => x.labor!.doorCents), doors: same("doors", (x) => [x.apartmentsPerVisit, x.labor!.doors]), areas: same("areas", (x) => x.labor!.areas), rate: same("rate", (x) => x.labor!.rateCents) && before.laborRateOverrideCents === after.laborRateOverrideCents };
    now.said = Object.fromEntries(Object.entries(now.said).filter(([k]) => kept[k as keyof typeof kept]));
  }
  // A title or a service name typed by hand is the rep's own choice.
  const names = (x: Proposal) => brandsIn([x.title, ...x.programs.map((pr) => pr.name)].join("\n"), ownNames(x));
  const [had, has] = [names(before), names(after)];
  for (const b of has) if (!had.some((x) => x.key === b.key)) addTerm(after, { kind: "program_name", programId: null, state: "confirmed", origin: "editor", source: "Named by you.", text: b.name });
  if (had.length > has.length) dropTerms(after, (t) => t.kind === "program_name" && t.origin === "editor" && !has.some((x) => x.key === brandOf(t.text)));
  if (!after.terms?.length) return;
  const at = nowISO();
  const edited = (t: QuoteTerm, patch: Partial<QuoteTerm>, was: string) => {
    // Several keystrokes are one change: keep the value it started from.
    const source = t.origin === "editor" && t.source.startsWith("Changed by you") ? t.source : `Changed by you${was ? ` (was ${was})` : ""}.`;
    Object.assign(t, patch, { origin: "editor" as const, state: patch.state ?? "confirmed", source, at });
  };
  after.terms = after.terms.map((t) => ({ ...t }));
  for (const pr of after.programs) {
    const old = before.programs.find((x) => x.id === pr.id);
    if (!old) continue;
    const mine: QuoteTerm[] = after.terms.filter((t) => t.programId === pr.id || (t.programId == null && after.programs.length === 1));
    if (JSON.stringify(old.frequency) !== JSON.stringify(pr.frequency)) {
      const t = mine.find((x) => x.kind === "cadence");
      if (t) edited(t, { frequency: { ...pr.frequency } }, frequencyLabel(old.frequency).toLowerCase());
      if (pr.chargeType === "recurring") after.terms = after.terms.filter((x) => !(x.kind === "recurring_service" && mine.includes(x)));
    }
    for (const phase of ["recurring", "initial"] as const) {
      const key = phase === "recurring" ? "recurringOverride" : "initialOverride";
      const a = old.pricing[key];
      const b = pr.pricing[key];
      if (a?.cents === b?.cents && (a?.basis ?? "") === (b?.basis ?? "")) continue;
      const t = mine.find((x) => x.kind === "price" && x.phase === phase);
      const fee = phase === "initial" ? mine.find((x) => x.kind === "initial_fee") : undefined;
      const was = a ? formatMoney(a.cents) : fee ? "no initial charge" : "";
      if (b && t) edited(t, { cents: b.cents, unit: phase === "recurring" ? (b.basis === "month" ? "month" : "visit") : t.unit }, was);
      else if (b && fee && b.cents > 0) edited(fee, { kind: "price", phase: "initial", cents: b.cents, unit: "once", state: "confirmed" }, was);
      // No charge, included or waived is a term of its own. It is never written down as a price of $0 beside it.
      else if (b && phase === "initial" && b.cents === 0 && pr.chargeType === "recurring") {
        if (!fee) after.terms.push({ id: uid("term"), kind: "initial_fee", state: "zero", cents: 0, origin: "editor", programId: pr.id, source: "Set by you in Pricing.", at });
      }
      else if (b) after.terms.push({ id: uid("term"), kind: "price", phase, cents: b.cents, unit: phase === "initial" ? (pr.chargeType === "one_time" ? "project" : "once") : b.basis === "month" ? "month" : "visit", state: b.cents === 0 ? "zero" : "confirmed", origin: "editor", programId: pr.id, source: "Set by you in Pricing.", at });
      else if (t) after.terms = after.terms.filter((x) => x.id !== t.id);
    }
    for (const e of pr.equipment) {
      const o = old.equipment.find((x) => x.id === e.id);
      const d = deviceTag(e);
      const t = mine.find((x) => x.kind === "devices" && (x.refId ? x.refId === e.id : x.device === d && (!o || !e.status || !x.status || x.status === e.status)));
      if (!o && e.quantity > 0 && (!t || t.refId !== e.id) && mine.some((x) => x.kind === "devices" || x.kind === "new_equipment")) {
        after.terms.push({ id: uid("term"), kind: "devices", device: d, count: e.quantity, status: e.status, refId: e.id, state: "confirmed", origin: "editor", programId: pr.id, source: "Added by you in Equipment.", at });
        continue;
      }
      if (t && (o?.quantity !== e.quantity || o?.status !== e.status)) edited(t, { count: e.quantity, status: e.status ?? t.status, refId: e.id }, o ? `${o.quantity}` : "");
      const [was, now] = [o ? devicesPerVisit(o) : 0, devicesPerVisit(e)];
      if (o && was !== now && o.quantity === e.quantity) {
        // A rule for every device stays as it is for the others: this one gets its own.
        const several = pr.equipment.some((x) => deviceTag(x) !== d && x.quantity > 0);
        const c = mine.find((x) => x.kind === "coverage" && x.device === d) ?? (several ? undefined : mine.find((x) => x.kind === "coverage" && !x.device));
        const rule = { count: Math.round(now), share: now >= e.quantity ? 1 : undefined, groups: e.groups, spread: undefined };
        if (c) edited(c, rule, `${Math.round(was)} at each visit`);
        else if (mine.some((x) => x.kind === "devices" || x.kind === "coverage")) after.terms.push({ id: uid("term"), kind: "coverage", device: d, ...rule, state: "confirmed", origin: "editor", programId: pr.id, source: `Changed by you (was ${Math.round(was)} at each visit).`, at });
      }
    }
    for (const o of old.equipment) if (!pr.equipment.some((e) => e.id === o.id)) after.terms = after.terms.filter((t) => !(t.kind === "devices" && t.refId === o.id));
    for (const l of pr.pricing.additionalInitial) {
      const o = old.pricing.additionalInitial.find((x) => x.id === l.id);
      const t = after.terms.find((x) => x.kind === "price" && x.refId === l.id);
      if (t && o && (o.amountCents !== l.amountCents || o.label !== l.label)) edited(t, { cents: l.amountCents, text: l.label }, formatMoney(o.amountCents));
    }
    for (const o of old.pricing.additionalInitial) if (!pr.pricing.additionalInitial.some((l) => l.id === o.id)) after.terms = after.terms.filter((t) => t.refId !== o.id && !workOf(o.label)(t));
  }
  if (before.document.options.contractMonths !== after.document.options.contractMonths) {
    const t = after.terms.find((x) => x.kind === "term" && x.programId == null);
    if (t) edited(t, { count: after.document.options.contractMonths }, `${before.document.options.contractMonths} months`);
  }
  if (before.property.squareFeet == null && after.property.squareFeet != null) after.terms = after.terms.filter((t) => t.kind !== "site_size");
  for (const x of before.programs) if (after.programs.length && !after.programs.some((pr) => pr.id === x.id)) addTerm(after, { kind: "left_out", programId: null, state: "excluded", origin: "editor", source: "Taken off by you.", text: x.name });
  const ids = new Set(after.programs.map((x) => x.id));
  after.terms = after.terms.filter((t) => t.programId == null || ids.has(t.programId));
}

/** Services named with their own price or schedule in one message, for a request that covers several. */
export interface ServiceAsk {
  name: string;
  services: ServiceCategory[];
  sentence: string;
}
export function servicesAsked(text: string): ServiceAsk[] {
  const { directions } = splitEvidence(text);
  const facts = readFacts(directions);
  const out: ServiceAsk[] = [];
  const rows = [...new Set(facts.filter((f) => (f.kind === "price" && (f.role === "recurring" || f.role === "open")) || f.kind === "cadence").map((f) => f.index))].sort((a, b) => a - b);
  for (const i of rows) {
    const own = facts.filter((f) => f.index === i);
    if (!own.some((f) => f.kind === "price" && (f.role === "recurring" || f.role === "open"))) continue;
    const quote = own[0].quote;
    const services = detectServices(quote);
    if (!services.length) continue;
    if (out.some((o) => o.services.some((s) => services.includes(s)))) continue;
    const lead = quote.split(/[:,–—-]|\$|\b(?:at|for|is|will|visits?|once|twice|one|two|three|four|weekly|monthly|quarterly|every|bi-?weekly)\b/i)[0].trim();
    const name = lead.length > 3 && lead.length < 48 && detectServices(lead).length ? lead.replace(/^(?:add|include|provide|plus|and|also|the)\s+/i, "") : "";
    out.push({ name: name.replace(/\b\w/g, (c) => c.toUpperCase()), services, sentence: quote });
  }
  return out.length > 1 ? out : [];
}

/** Accepted terms that apply to one program. */
export const termsForProgram = forProgram;
/** The whole job happens once. */
export const isOneTimeJob = isOnce;
