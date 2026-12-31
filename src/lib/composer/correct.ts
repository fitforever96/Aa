"use client";

import { rotationText } from "../engine/coverage";
import { formatMoney } from "../engine/money";
import { nowISO } from "../ids";
import { UNIT_LABEL } from "../quote/charges";
import { documentSentences, mentionedAmounts, quoteFacts, sentenceConflict, statesSchedule, type Finding, type QuoteFacts, withReach } from "../quote/match";
import { periodsIn, said } from "../quote/periods";
import { storyOf } from "../story/resolve";
import type { FrequencySpec, ID, Proposal, StoryBlock } from "../types";
import { blockFields, current, editableStory, editQuote, emptied, mapBlock, reply, save, type EditResult } from "./edit";

/** "Twice-monthly service", "twice a month". */
const OFTEN: Partial<Record<FrequencySpec["kind"], [before: string, after: string]>> = {
  weekly: ["weekly", "every week"],
  biweekly: ["every-other-week", "every two weeks"],
  twice_monthly: ["twice-monthly", "twice a month"],
  monthly: ["monthly", "once a month"],
  bimonthly: ["every-other-month", "every other month"],
  quarterly: ["quarterly", "once a quarter"],
  semiannual: ["twice-yearly", "twice a year"],
  annual: ["annual", "once a year"],
  five_day_weekly: ["five-day", "five days a week"],
};
const WORDS = ["", "once", "twice", "three times", "four times", "five times", "six times"];
function often(f: FrequencySpec): [string, string] | null {
  if (f.kind === "custom" && f.customPerMonth) return [`${WORDS[f.customPerMonth] ?? `${f.customPerMonth}-times`}-a-month`.replace(/\s/g, "-"), `${WORDS[f.customPerMonth] ?? `${f.customPerMonth} times`} a month`];
  return OFTEN[f.kind] ?? null;
}

/** Where a place in the normalized sentence stands in the words as they were written. */
function asWritten(sentence: string, start: number, end: number): [number, number] | null {
  const t = said(sentence);
  const edges = [0, ...[...sentence.matchAll(/\b/g)].map((m) => m.index!), sentence.length];
  const from = edges.filter((i) => said(sentence.slice(0, i)) === t.slice(0, start)).at(-1);
  const to = edges.find((i) => i > (from ?? 0) && said(sentence.slice(i)) === t.slice(end));
  return from == null || to == null ? null : [from, to];
}

/** The same sentence with the schedule of the quote in the place of the wrong one. */
function withSchedule(q: QuoteFacts, sentence: string, programId?: ID | null): string | null {
  const x = q.programs.length === 1 ? q.programs[0] : q.programs.find((y) => y.pr.id === programId);
  const words = x && !x.once ? often(x.pr.frequency) : null;
  const wrong = periodsIn(sentence).filter((p) => p.role === "service");
  if (!words || wrong.length !== 1) return null;
  const at = asWritten(sentence, wrong[0].start, wrong[0].end);
  if (!at) return null;
  let before = sentence.slice(0, at[0]);
  const old = sentence.slice(...at),
    after = sentence.slice(at[1]);
  // "One visit per month covers it" can't become "two visits per month covers it".
  if (/\d|visit|service|time/i.test(old.replace(/^(?:once|twice)\b/i, "")) && !/^(?:once|twice|every)\b/i.test(old)) return null;
  const adjective = /^\s+(?!(?:on|at|in|of|by|to|for|and|or|but|so|with|from|between|during|while|as|if|unless|before|after)\b)[a-z]/i.test(after) && /ly$/i.test(old);
  let next = words[adjective ? 0 : 1];
  before = before.replace(/\b(an?)(\s+)$/i, (_, a: string, gap: string) => `${/^[aeiou]/i.test(next) ? (a[0] === "A" ? "An" : "an") : a[0] === "A" ? "A" : "a"}${gap}`);
  if (old === old.toUpperCase()) next = next.toUpperCase();
  else if (/^[A-Z]/.test(old)) next = next[0].toUpperCase() + next.slice(1);
  return `${before}${next}${after}`;
}

/** The same sentence with the right unit behind the price: "$600 per month" becomes "$600 per service". */
function withUnit(q: QuoteFacts, sentence: string): string | null {
  for (const c of q.charges) {
    const amount = formatMoney(c.cents).replace(/\.00$/, "").replace(/[$.]/g, "\\$&");
    const re = new RegExp(`(${amount}(?:\\.00)?)\\s*(?:(?:\\/|per|an?|each|every)\\s*(?:service\\s+)?(?:visit|service|month|week|quarter|year|mo)\\b|(?:monthly|weekly)\\b(?=\\s*[.,;]|\\s*$))`, "i");
    if (re.test(sentence)) return sentence.replace(re, `$1 ${UNIT_LABEL[c.unit]}`);
  }
  return null;
}

/** The same sentence with the number of devices on the quote, when only one can be meant. */
function withCount(q: QuoteFacts, sentence: string): string | null {
  const routes = q.programs.flatMap((x) => x.routes);
  if (routes.length !== 1) return null;
  const known = new Set([routes[0].total, routes[0].existing, routes[0].added, routes[0].replaced, Math.round(routes[0].coverage.perVisit), ...routes[0].coverage.groups]);
  const wrong = [...sentence.matchAll(/(?<![$\d.,])\b\d[\d,]*\b(?!\s*(?:%|visits?|services?|months?|weeks?|years?|times?|days?|hours?|am|pm)\b)/g)].filter((m) => !known.has(Number(m[0].replace(/,/g, ""))));
  if (wrong.length !== 1) return null;
  const { index } = wrong[0];
  return sentence.slice(0, index) + routes[0].total.toLocaleString("en-US") + sentence.slice(index + wrong[0][0].length);
}

/** What the quote says about it in a sentence of its own. */
function plain(q: QuoteFacts, f: Finding, rest: string[]): string | null {
  const text = rest.join(" ");
  const list = q.programs.filter((x) => !x.once && (f.programId == null || x.pr.id === f.programId));
  if (f.kind === "schedule") {
    const x = list.length === 1 ? list[0] : null;
    const words = x && often(x.pr.frequency);
    return x && words && !statesSchedule(x, text) ? `${q.programs.length > 1 ? x.pr.name : "Service"} is provided ${words[1]}.` : null;
  }
  if (f.kind === "coverage") {
    const x = q.programs.find((y) => y.routes.some((r) => r.key === f.scope?.device)) ?? list[0];
    const r = x?.routes.find((y) => !f.scope?.device || y.key === f.scope.device);
    // The scope card lists every route with its devices at each visit. Without one, the document says it here.
    return x && r && r.lines.length === 1 && !storyOf(q.p).blocks.some((b) => b.kind === "scope") ? rotationText(x.pr, r.lines[0], r.short) : null;
  }
  return null;
}

const names = (p: Proposal) => [p.title, ...p.programs.map((pr) => pr.name)];
const holds = (b: StoryBlock, sentence: string) => blockFields(b).some((f) => f.value.includes(sentence));
/** A figure is read together with its caption: "80 stations at each visit". */
const figure = (x: { value: string; label: string }) => `${x.value} ${x.label}`.trim();
/** The words behind "Not included: weekly service". The list prints them without the first two. */
const bare = (s: string) => s.replace(/^Not included: /, "");

/** Can the words be changed in place, or are they put together from a figure and its caption, or printed by the app? */
const written = (p: Proposal, sentence: string): boolean => {
  const { hero, blocks } = storyOf(p);
  return [...names(p), hero.eyebrow, hero.title, hero.subtitle, hero.tagline].includes(sentence) || blocks.some((b) => holds(b, sentence)) || p.document.sections.some((s) => [s.headline, s.headlineAccent, s.body, s.callout, ...s.items.flatMap((i) => [i.title, i.body])].some((t) => t.includes(sentence)));
};

/**
 * How a wrong sentence is put right: the words that take its place, or null when it is simply taken out
 * because the document says the right thing elsewhere. Nothing is offered that the checks would refuse.
 */
export function correctionFor(p: Proposal, f: Finding): string | null {
  if (!f.sentence || !written(p, f.sentence)) return null;
  const q = quoteFacts(p, mentionedAmounts(p));
  const rest = documentSentences(p).filter((s) => s !== f.sentence);
  const good = (s: string | null) => !!s && s !== f.sentence && !rest.includes(s) && !sentenceConflict(q, s);
  const tries = [f.kind === "schedule" ? withSchedule(q, f.sentence, f.programId) : f.kind === "unit" ? withUnit(q, f.sentence) : f.kind === "count" ? withCount(q, f.sentence) : withReach(q, f.sentence), plain(q, f, rest)];
  return tries.find(good) ?? null;
}

/** The scope card of a service takes one more point; without a card it is a paragraph of its own. */
function withPoint(blocks: StoryBlock[], line: string, programId: ID | null | undefined): StoryBlock[] {
  const at = blocks.findIndex((b) => b.kind === "scope");
  if (at < 0) return [...blocks.slice(0, 1), { kind: "paragraph", id: `added-${blocks.length}`, priority: 1, text: line } as StoryBlock, ...blocks.slice(1)];
  return blocks.map((b, i) => {
    if (i !== at || b.kind !== "scope") return b;
    const mine = Math.max(
      0,
      b.cards.findIndex((c) => programId != null && c.programId === programId),
    );
    return { ...b, cards: b.cards.map((c, j) => (j === mine ? { ...c, bullets: [...c.bullets, line], extra: [...(c.extra ?? []), line] } : c)) };
  });
}

/** Puts the right words in the place of a sentence wherever the document has it, or takes it out. */
async function reword(id: ID, sentence: string, put: string | null): Promise<EditResult> {
  const base = await current(id);
  const p = structuredClone(base);
  const story = editableStory(p);
  const { hero } = story;
  const heading = [...names(p), hero.eyebrow, hero.title, hero.subtitle, hero.tagline].includes(sentence);
  // In a title, a service name or the opening nothing can be taken out: they are named again from the quote.
  if (heading && !put) return editQuote(id, () => {}, { say: "Named the proposal after the services it sells." });
  const turn = (t: string) =>
    t.includes(sentence)
      ? t
          .replace(sentence, put ?? "")
          .replace(/[^\S\n]{2,}/g, " ")
          .replace(/[^\S\n]+([.,;])/g, "$1")
          .trim()
      : t;
  const plain = bare(sentence);
  if (p.title === sentence) p.title = put!;
  for (const pr of p.programs) if (pr.name === sentence) pr.name = put!;
  p.story = {
    ...story,
    updatedAt: nowISO(),
    hero: { ...hero, eyebrow: turn(hero.eyebrow), title: turn(hero.title), subtitle: turn(hero.subtitle), tagline: turn(hero.tagline), stats: hero.stats.filter((x) => figure(x) !== sentence) },
    blocks: story.blocks.flatMap((b): StoryBlock[] => {
      if (b.kind === "stats" && b.stats.some((x) => figure(x) === sentence)) {
        const stats = b.stats.filter((x) => figure(x) !== sentence);
        return stats.length > 1 ? [{ ...b, stats }] : [];
      }
      if (b.kind === "bigNumber" && `${b.value} ${b.caption}`.trim() === sentence) return [];
      if (b.kind === "twoLists")
        return [
          {
            ...b,
            left: { ...b.left, items: b.left.items.map(turn).filter(Boolean) },
            right: {
              ...b.right,
              items: b.right.items
                .filter((x) => x !== plain)
                .map(turn)
                .filter(Boolean),
            },
          },
        ];
      if (!holds(b, sentence)) return [b];
      const next = mapBlock(b, turn);
      // A section keeps its heading. When the heading itself was wrong it is named after the work.
      if (next.kind === "heading" && !next.title) return next.lead || next.accent ? [{ ...next, title: next.accent || p.programs[0]?.name || "Your service", accent: "" }] : [];
      return emptied(next);
    }),
  };
  const line = (t: string) =>
    t
      .split("\n")
      .map((x) => (x.replace(/^\s*[-•]\s*/, "").trim() === plain && plain !== sentence ? "" : turn(x)))
      .filter((x, i, all) => x || (all[i - 1] ?? "x"))
      .join("\n")
      .trim();
  p.document.sections = p.document.sections.map((s) => ({ ...s, headline: turn(s.headline), headlineAccent: turn(s.headlineAccent), body: line(s.body), callout: turn(s.callout), items: s.items.map((i) => ({ ...i, title: turn(i.title), body: line(i.body) })).filter((i) => i.title || i.body) }));
  const same = (x: Proposal) => JSON.stringify([x.title, x.programs.map((pr) => pr.name), editableStory(x).hero, editableStory(x).blocks, x.document.sections]);
  // The app prints this line from the quote itself, so it is made again from the quote.
  if (same(base) === same(p)) return editQuote(id, () => {}, { say: "Brought the document up to date with the quote." });
  return save(base, p, reply(put ? "Corrected a sentence that didn’t match the quote." : "Took out a sentence that didn’t match the quote.", [put ? `“${sentence}” now reads “${put}”` : `Removed “${sentence}”`]), { say: "Correct wording" });
}

/** Settles a finding in the document in one step. The PDF is made and checked again afterwards. */
export async function correct(p: Proposal, f: Finding): Promise<EditResult> {
  if (f.sentence) return reword(p.id, f.sentence, correctionFor(p, f));
  // Something agreed is not in the document: say it where the work is described.
  if (f.where === "document" && f.expected && f.fixes[0] === "wording" && f.kind !== "twice") {
    const line = f.expected;
    return editQuote(
      p.id,
      (d) => {
        const story = editableStory(d);
        d.story = { ...story, updatedAt: nowISO(), blocks: withPoint(story.blocks, line, f.programId) };
      },
      { say: "Added what was agreed to the document." },
    );
  }
  return editQuote(p.id, () => {}, { say: "Brought the document up to date with the quote." });
}
