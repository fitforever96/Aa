import { inUnits } from "../desktop/scope";
import type { ID, Proposal, ProposalSection, ScopeCard, Story, StoryBlock } from "../types";
import { firstSentences } from "../pdf/condense";
import { captionOf, chargesOf, includedOf, jobLabel, openOf, UNIT_CAPTION, type Charge } from "../quote/charges";
import { shownTotals } from "../quote/totals";
import { accessLine, feesNote, nextStepFor, saleExclusions, scopeOf } from "../writer/scope";
import { responsibilitiesFor } from "../writer/plan";
import { asSentence, distinct, saidIn, similarity } from "../writer/text";
import { heroStats } from "./hero";

/**
 * The parts of the document that carry the deal: scope lines, prices, terms, guarantee and next
 * step. They are written here, from the quote, for both engines. Claude and the local writer only
 * supply the argument around them, so wording can never change what was sold.
 */

export const bulletLines = (body: string) => body.split("\n").filter((l) => /^\s*[-•]\s/.test(l)).map((l) => l.replace(/^\s*[-•]\s+/, "").trim());
export const prose = (body: string) => body.split(/\n{2,}/).filter((b) => !b.split("\n").every((l) => /^\s*[-•]\s/.test(l))).map((b) => b.replace(/\n/g, " ").trim()).filter(Boolean);

const APP_ROLES = new Set(["scope", "options", "schedules", "guarantee", "terms", "prices", "next", "sources"]);
/** Kept up to date by the app. Everything else is wording that can be rewritten or locked. */
export const isAppBlock = (b: StoryBlock) => !!b.role && APP_ROLES.has(b.role);

const find = (sections: ProposalSection[], t: ProposalSection["type"]) => sections.find((s) => s.type === t && s.enabled);
const edited = (s: ProposalSection | undefined) => !!s && s.source !== "template";

export interface CardText {
  title?: string;
  eyebrow?: string;
  extra?: string[];
}

/** One card for each program: when, what, how many, what is recorded. */
export function scopeCards(p: Proposal, text: Map<ID, CardText> = new Map()): ScopeCard[] {
  return p.programs.map((pr) => {
    const s = scopeOf(p, pr);
    const own = text.get(pr.id);
    const lines = s.lines.map((l) => l.text);
    // The app's own lines come first; a bullet that only says them again, or one of them in other words, is left out.
    const again = (x: string) => saidIn(x, lines) >= 0.7 || lines.some((l) => similarity(l, x) >= 0.55 || (saidIn(l, [x]) >= 0.7 && saidIn(x, lines) >= 0.4));
    const extra = distinct((own?.extra ?? []).map(asSentence).filter((x) => x.trim() && !again(x)), 0.7);
    return { programId: pr.id, eyebrow: s.timing, title: own?.title?.trim() || pr.name, price: null, priceSuffix: "", bullets: [...lines, ...extra], extra };
  });
}

/** What a price is for, in the words the customer sees. */
export function chargeLabel(p: Proposal, c: Charge): string {
  const pr = p.programs.find((x) => x.id === c.programId);
  const name = p.programs.length > 1 && pr && !c.shared ? `${pr.name} · ` : "";
  if (c.phase === "initial") return `${name}${c.unit === "project" ? jobLabel(p, c) : "Initial service"}`;
  if (c.phase === "recurring") return `${name}${serviceLabel(c.label, !!name)}`;
  if (c.phase === "equipment") return `${name}${c.label}`;
  return c.label;
}
const serviceLabel = (label: string, named: boolean) => (named ? label.replace(/^Service, (\w)/, (_, x: string) => x.toUpperCase()) : label);

/** Every charge once, with its billing unit, the totals the rep asked for, and what does not cost extra. */
export function priceBlock(p: Proposal): StoryBlock | null {
  if (p.document.options.show?.noPrices) return null;
  const place = (id: ID | null, shared?: boolean) => (shared ? p.programs.length : p.programs.findIndex((x) => x.id === id));
  const items = [
    ...chargesOf(p)
      .filter((c) => c.phase !== "option")
      .map((c) => ({ at: place(c.programId, c.shared), label: chargeLabel(p, c), price: c.ref, caption: captionOf(c) })),
    // A draft shows where the price goes. It can't be sent before there is one.
    ...openOf(p).map((x) => ({ at: x.program, label: p.programs.length > 1 ? `${p.programs[x.program].name} · ${serviceLabel(x.label, true)}` : x.unit === "project" ? "Project total" : x.label, price: x.ref, caption: UNIT_CAPTION[x.unit] })),
    ...includedOf(p).map((x) => ({ at: x.program, label: p.programs[x.program].chargeType === "one_time" ? x.label : `${p.programs[x.program].name} · ${serviceLabel(x.label, true)}`, price: { included: x.programId }, caption: "No separate charge" })),
  ]
    .sort((a, b) => a.at - b.at)
    .map(({ at: _, ...item }) => item);
  if (!items.length) return null;
  const totals = shownTotals(p).list.map((t) => ({ label: t.label, price: { total: t.kind }, caption: t.caption, total: true }));
  const note = feesNote(p);
  return { id: "prices", role: "prices", kind: "priceStrip", priority: 1, items: [...items, ...totals], ...(note ? { note } : {}) };
}

/** Optional services, quoted on their own. */
function optionBlocks(p: Proposal): StoryBlock[] {
  return p.specialtyItems
    .filter((s) => s.approved && s.name.trim())
    .map((s) => ({ id: `option-${s.id}`, role: "options", kind: "charge", priority: 1, title: s.name, price: { specialty: s.name }, priceLabel: s.basis && s.priceCents != null && !p.document.options.show?.noPrices ? ` ${s.basis === "each" ? "each" : `/ ${inUnits(s.basis).replace(/^per /, "")}`}` : "", text: s.description }));
}

function guaranteeBlock(sections: ProposalSection[]): StoryBlock | null {
  const g = find(sections, "triple_guarantee");
  if (!g) return null;
  return { id: "guarantee", role: "guarantee", kind: "callout", priority: 1, title: g.eyebrow || "Orkin commercial guarantee", text: prose(g.body).join(" "), items: g.items, emphasis: g.callout };
}

function termsBlock(p: Proposal, sections: ProposalSection[]): StoryBlock {
  const resp = find(sections, "customer_responsibilities");
  const excl = find(sections, "exclusions");
  // Library wording written for apartment buildings reads oddly elsewhere.
  const fit = (t: string) => (p.property.model === "multifamily" ? t : t.replace(/resident or occupant/gi, "occupant").replace(/units or areas/gi, "areas"));
  const from = (s: ProposalSection | undefined) => (s ? [...bulletLines(s.body), ...s.items.map((i) => i.title)] : []);
  const left = edited(resp) ? from(resp) : responsibilitiesFor(p);
  return {
    id: "terms",
    role: "terms",
    kind: "twoLists",
    priority: 1,
    left: { title: "Customer responsibilities", items: distinct((left.length ? left : [accessLine(p)]).map(fit)) },
    right: { title: "Not included", items: distinct([...saleExclusions(p), ...from(excl)], 0.75) },
  };
}

function nextBlock(p: Proposal, sections: ProposalSection[]): StoryBlock {
  const c = find(sections, "conclusion");
  const own = edited(c) ? prose(c!.body).at(-1) : null;
  return { id: "next", role: "next", kind: "paragraph", priority: 1, text: own || nextStepFor(p) };
}

function sourcesBlock(p: Proposal): StoryBlock | null {
  const items = p.research.filter((r) => r.status === "accepted" && r.sources.length).flatMap((r) => r.sources.map((s) => `${s.title}: ${s.url}`));
  return items.length ? { id: "sources", role: "sources", kind: "sources", priority: 3, items: [...new Set(items)].slice(0, 6) } : null;
}

/** Everything after the argument, in order. */
export function closingBlocks(p: Proposal, sections: ProposalSection[]): StoryBlock[] {
  const schedules: StoryBlock | null = p.portfolioSchedules.length && find(sections, "portfolio_schedules") ? { id: "schedules", role: "schedules", kind: "schedules", priority: 1 } : null;
  return [schedules, ...optionBlocks(p), guaranteeBlock(sections), termsBlock(p, sections), priceBlock(p), nextBlock(p, sections), sourcesBlock(p)].filter((b): b is StoryBlock => !!b);
}

export const scopeBlock = (p: Proposal, text?: Map<ID, CardText>, locked?: boolean): StoryBlock => ({ id: "scope", role: "scope", kind: "scope", priority: 1, cards: scopeCards(p, text), ...(locked ? { locked } : {}) });
export const scopeHeading = (p: Proposal): StoryBlock => ({ id: "scope-heading", kind: "heading", priority: 1, title: p.programs.every((pr) => pr.chargeType === "one_time") ? "Scope of work" : "Scope of service", accent: "", lead: "" });

const cardText = (b: StoryBlock | undefined): Map<ID, CardText> => new Map(b?.kind === "scope" ? b.cards.filter((c) => c.programId).map((c) => [c.programId!, { title: c.title, extra: c.extra ?? [] }]) : []);

/**
 * Bring the deal lines of a saved story up to date with the quote. Wording stays as it is; the
 * check under Matches your instructions points out any of it that no longer fits.
 */
export function refreshStory(story: Story, p: Proposal, sections: ProposalSection[]): Story {
  if (!story.blocks.some((b) => b.role === "prices" || b.role === "terms")) return story; // from an earlier version: shown as saved
  const old = story.blocks.find((b) => b.role === "scope");
  // A name that was only the program's old name follows the program.
  const names = new Set(p.programs.map((pr) => pr.name));
  const text = cardText(old);
  for (const [id, t] of text) if (t.title && !names.has(t.title) && !t.extra?.length && p.programs.length > 1) text.set(id, { ...t, title: undefined });
  const closing = closingBlocks(p, sections);
  const fresh = new Map<string, StoryBlock>([["scope", scopeBlock(p, text, old?.locked)], ...closing.map((b): [string, StoryBlock] => [b.id!, b])]);
  const used = new Set<string>();
  const blocks: StoryBlock[] = [];
  for (const b of story.blocks) {
    if (!isAppBlock(b)) blocks.push(b);
    else if (b.id && fresh.has(b.id) && !used.has(b.id)) {
      blocks.push(fresh.get(b.id)!);
      used.add(b.id);
    }
  }
  if (!used.has("scope")) {
    const at = blocks.findIndex(isAppBlock);
    blocks.splice(at < 0 ? blocks.length : at, 0, fresh.get("scope")!);
  }
  // A new part (a guarantee that was switched on, a second price) goes to its usual place.
  closing.forEach((b, i) => {
    if (used.has(b.id!)) return;
    const after = closing.slice(0, i).reverse().map((x) => blocks.findIndex((y) => y.id === x.id)).find((n) => n >= 0);
    const before = closing.slice(i + 1).map((x) => blocks.findIndex((y) => y.id === x.id)).find((n) => n >= 0);
    blocks.splice(after != null ? after + 1 : (before ?? blocks.length), 0, b);
    used.add(b.id!);
  });
  return { ...story, hero: { ...story.hero, title: p.property.name || p.customer.name || story.hero.title, stats: heroStats(p) }, blocks };
}

/** Deal lines the app prints itself, so Claude neither repeats nor contradicts them. */
export function appLines(p: Proposal, sections: ProposalSection[]): string[] {
  const out: string[] = [];
  for (const c of scopeCards(p)) out.push(`${p.programs.length > 1 ? `${c.title}, ` : ""}${c.eyebrow}`, ...c.bullets);
  for (const b of closingBlocks(p, sections)) {
    if (b.kind === "twoLists") out.push(...b.left.items.map((x) => `Customer responsibility: ${x}`), ...b.right.items.map((x) => `Not included: ${firstSentences(x, 1)}`));
    else if (b.kind === "priceStrip") out.push(...b.items.map((i) => `Price summary: ${i.label} (${i.caption.toLowerCase()})`), ...(b.note ? [b.note] : []));
    else if (b.role === "guarantee") out.push("The Orkin Commercial Triple Guarantee wording");
    else if (b.role === "options" && b.kind === "charge") out.push(`Optional service: ${b.title}`);
    else if (b.role === "next" && b.kind === "paragraph") out.push(b.text);
  }
  return out;
}
