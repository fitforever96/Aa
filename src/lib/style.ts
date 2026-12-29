import { aiCall } from "./client";
import type { StyleWireT } from "./ai/tasks/style";
import { db, type StudioDB } from "./db";
import { lookOf } from "./design/ask";
import { brandsIn } from "./quote/brands";
import { blockTexts } from "./quote/match";
import { isAppBlock } from "./story/blocks";
import type { KnowledgeDoc, Proposal, Settings, StyleNotes } from "./types";

/**
 * Private style references. A finished proposal teaches how the rep builds and writes one. Facts, names,
 * prices and promises of that customer stay in that document: the notes are cleaned before the rep sees
 * them, the rep approves or edits them, and only then do they go along with a request to Claude.
 */

const OWN = new Set(["orkin", "ipm", "insite", "assess", "implement", "monitor", "integrated", "pest", "management", "a.i.m"]);
const PROMISE = /\b(?:guarante\w*|refund\w*|reimburs\w*|warrant\w*|free of charge|no charge|24[- ]?hours?|within \w+ hours?|emergenc\w*|unlimited|eliminat\w*|eradicat\w*|complian\w*)\b/i;
const bare = (w: string) => w.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "").replace(/['’]s$/, "");

/** The line that says who a document is for, often the only place on the cover with the name. */
const FOR = /^\s*(?:(?:prepared|proposal|presented|submitted|service agreement)\s+(?:for|to)\b|(?:customer|client|contact|attention|attn|site|location|address|facility|company)\s*:)\s*(.{2,120})$/i;
const capital = (w: string) => /^[("“'[]*[A-Z]/.test(w);
/** Two letters are enough when both are capitals: a short company name. */
const nameLike = (w: string) => capital(w) && !OWN.has(bare(w)) && (bare(w).length > 2 || /^[("“'[]*[A-Z]{2}\b/.test(w));

/** Names in a text: capitalized words that don't start a sentence, outside headings, and whoever it was prepared for. */
export function namesIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const l of text.split("\n")) l.match(FOR)?.[1].split(/\s+/).forEach((w) => nameLike(w) && out.add(bare(w)));
  for (const line of text.split(/\n|(?:[.!?:]\s+)/)) {
    const words = line.trim().split(/\s+/).filter(Boolean);
    const big = words.filter((w) => /^[^a-z]*[A-Z]/.test(w)).length;
    if (words.length < 5 || big > words.length * 0.6) continue; // a heading or a label
    words.slice(1).forEach((w) => nameLike(w) && out.add(bare(w)));
  }
  return out;
}

/** Only what describes the way of writing may stay. A line with a fact in it is left out as a whole. */
export function cleanStyle(w: StyleWireT, text: string): Omit<StyleNotes, "on" | "at"> {
  const names = namesIn(text);
  // "Rodent" at the start of a sentence is an ordinary word when the document also writes "rodent".
  const plain = new Set(text.split(/\s+/).filter((w) => /^[("“']*[a-z]/.test(w)).map(bare));
  const fine = (s: string, strict = false) => {
    if (!s || /[$%@#]|\d|https?:|www\./i.test(s) || brandsIn(s).length || (strict && PROMISE.test(s))) return false;
    const outside = s.replace(/\[[^\]]*\]/g, " ");
    return !outside.trim().split(/\s+/).some((x, i) => capital(x) && names.has(bare(x)) && (i > 0 || !plain.has(bare(x))));
  };
  const line = (s: string, most: number) => s.replace(/[*#`]/g, "").replace(/\s+/g, " ").trim().slice(0, most);
  const list = (xs: string[], most: number, strict?: boolean) => [...new Set(xs.map((x) => line(x, 260)).filter((x) => fine(x, strict)))].slice(0, most);
  const one = (s: string, most: number) => (fine(line(s, most)) ? line(s, most) : "");
  return { industry: one(w.industry, 80), job: one(w.job, 80), outline: list(w.outline, 10), pacing: one(w.pacing, 400), sentences: list(w.sentences, 6, true), look: list(w.look, 4) };
}

/** Asks Claude how a document is done. The rep looks the answer over before anything uses it. */
export async function learnStyle(text: string, look: string, settings: Settings, signal?: AbortSignal): Promise<StyleNotes> {
  const r = await aiCall<StyleWireT>("/api/ai/style", { text: text.slice(0, 120_000), look: look.slice(0, 400) }, settings, signal);
  return { on: false, at: new Date().toISOString(), ...cleanStyle(r.data, text) };
}

export const isEmpty = (s: Pick<StyleNotes, "outline" | "pacing" | "sentences" | "look">) => !s.outline.length && !s.pacing && !s.sentences.length && !s.look.length;

const SKIP = new Set(["and", "the", "for", "with", "site", "sites", "service", "services", "commercial", "control", "pest", "program", "facility", "customer", "kind", "other", "work", "general"]);
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !SKIP.has(w)).map((w) => w.replace(/ies$/, "y").replace(/([^s])s$/, "$1")));

/** The approved reference that fits this job best, if any does. One without a kind of site or work fits every job. */
export function styleFor(p: Pick<Proposal, "property" | "programs">, said: string, docs: Pick<KnowledgeDoc, "name" | "style">[]): { name: string; style: StyleNotes } | null {
  const job = words([p.property.propertyType, p.property.name, ...p.programs.flatMap((x) => [x.name, ...x.services, ...x.equipment.map((e) => e.name)]), said].join(" ").replace(/_/g, " "));
  const hits = (s: string) => [...words(s)].filter((w) => job.has(w)).length;
  const ranked = docs
    .flatMap((d) => (d.style?.on && !isEmpty(d.style) ? [{ name: d.name, style: d.style, score: !d.style.industry && !d.style.job ? 0.5 : hits(d.style.industry) * 2 + hits(d.style.job) }] : []))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.style.at.localeCompare(a.style.at));
  return ranked[0] ? { name: ranked[0].name, style: ranked[0].style } : null;
}

export async function styleReference(p: Proposal, said: string, d: StudioDB = db()) {
  return styleFor(p, said, await d.knowledge.filter((x) => !!x.style?.on).toArray());
}

export const styleDocId = (proposalId: string) => `style_${proposalId}`;

/** A proposal made in the app as a reference. Only its notes are kept, never its text. */
export function styleDocOf(p: Proposal): { doc: KnowledgeDoc; text: string } {
  const text = (p.story?.blocks ?? []).filter((b) => !isAppBlock(b)).flatMap(blockTexts).filter(Boolean).join("\n");
  const plan = p.design?.plan;
  const look = plan ? `${plan.pages.length} ${plan.pages.length === 1 ? "page" : "pages"}, ${plan.orientation}, ${lookOf(plan)}` : "";
  return { text, doc: { id: styleDocId(p.id), name: p.title, mime: "text/plain", size: 0, uploadedAt: new Date().toISOString(), text: "", chunks: [], facts: [], extractionMethod: "none", notes: "", look } };
}
