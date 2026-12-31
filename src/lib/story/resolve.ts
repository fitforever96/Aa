import type { DocLength, ID, PriceRef, Proposal, ProposalSection, Story, StoryBlock } from "../types";
import { priceProposal } from "../engine/pricing";
import { formatMoney } from "../engine/money";
import { buildPdfModel, formatDateLong, type PdfModel } from "../pdf/model";
import { firstSentences, plainLength } from "../pdf/condense";
import { planNote } from "../pictures";
import { pricedByPiece } from "../quote/charges";
import { shownTotals } from "../quote/totals";
import { similarity } from "../writer/text";
import { refreshStory } from "./blocks";
import { OPEN_PRICE } from "./open";
import { composeStory } from "./compose";
import { withoutBlocks } from "./flow";

/** Everything the portrait story PDF needs. Prices are resolved here, from the pricing engine only. */
export interface StoryModel {
  hero: Story["hero"];
  blocks: StoryBlock[];
  price: (ref: PriceRef | null) => string | null;
  customer: string;
  site: string;
  address: string;
  programTitle: string;
  dateLabel: string;
  preparedBy: { name: string; title: string; phone: string; email: string }[];
  length: Exclude<DocLength, "auto">;
  coverImage: string | null;
  /** The part of the cover picture that has to stay visible. */
  coverFocus: [number, number];
  schedules: PdfModel["schedules"];
  /** Photos pinned to a finding, by asset id. */
  photo: (id: ID) => string | null;
  /** Floor plans and maps are shown whole, never cropped. */
  whole: (id: ID) => boolean;
  /** Said under a plan while devices still have to be placed. */
  planNote: string;
}

/** Whole-dollar amounts drop the cents ("$885"); others keep them ("$885.50"). */
export function storyMoney(cents: number): string {
  const s = formatMoney(cents);
  return s.endsWith(".00") ? s.slice(0, -3) : s;
}

/** The story as it reads now: written by Claude with its deal lines brought up to date, or composed from the quote. */
export function storyOf(p: Proposal): Story {
  const sections: ProposalSection[] = p.document.sections.filter((s) => s.enabled);
  return p.story ? refreshStory(p.story, p, sections) : composeStory(p, sections);
}

/** Look up the amount for a price reference, by program and line id first; older drafts only have positions and labels. */
export function priceResolver(p: Proposal): (ref: PriceRef | null) => string | null {
  const results = priceProposal(p);
  return (ref) => {
    if (!ref || p.document.options.show?.noPrices) return null;
    if ("total" in ref) {
      const t = shownTotals(p).list.find((x) => x.kind === ref.total);
      return t ? storyMoney(t.cents) : null;
    }
    if ("specialty" in ref) {
      const s = p.specialtyItems.find((x) => x.name === ref.specialty && x.approved);
      return s && s.priceCents == null ? "On request" : s?.priceCents != null ? `${s.qualifier ? `${s.qualifier} ` : ""}${storyMoney(s.priceCents)}${s.priceHighCents ? `–${storyMoney(s.priceHighCents)}` : ""}` : null;
    }
    if ("included" in ref) return "Included";
    const pr = ref.programId ? p.programs.find((x) => x.id === ref.programId) : p.programs[ref.program];
    const r = pr && results.find((x) => x.programId === pr.id);
    if (!pr || !r) return null;
    if ("line" in ref) {
      const lines = ref.phase === "initial" ? pr.pricing.additionalInitial : pr.pricing.additionalRecurring;
      const l = (ref.lineId ? lines.find((x) => x.id === ref.lineId) : undefined) ?? lines.find((x) => x.label === ref.line && x.approved);
      return l?.approved ? storyMoney(l.amountCents) : null;
    }
    if (ref.part === "initial") return r.initial.finalCents ? storyMoney(r.initial.finalCents) : pr.chargeType === "one_time" && r.initial.finalCents == null ? OPEN_PRICE : null;
    if (ref.part === "equipment") {
      if (r.equipment.unpriced.length) return null;
      const own = pricedByPiece(p, pr);
      const cents = r.equipment.lines.filter((l) => (ref.allocationId ? l.allocationId === ref.allocationId : !own.has(l.allocationId))).reduce((n, l) => n + (l.totalCents ?? 0), 0);
      return cents > 0 ? storyMoney(cents) : null;
    }
    if (!r.recurring) return null;
    const monthly = r.billing?.method === "fixed_monthly" ? r.billing.fixedMonthlyCents : null;
    const own = r.recurring.steps ? r.recurring.steps[ref.step ?? 0]?.cents : r.recurring.finalCents;
    return own == null ? OPEN_PRICE : storyMoney(monthly ?? own);
  };
}

/** Several sites with the same work: it is described once, and the other cards say so instead of repeating every line. */
function sameWork(b: StoryBlock): StoryBlock {
  if (b.kind !== "scope" || b.cards.length < 2) return b;
  const alike = (x: string[], y: string[]) => x.length > 1 && x.length === y.length && x.every((t) => y.some((u) => similarity(t, u) >= 0.8));
  return {
    ...b,
    cards: b.cards.map((c, i) => {
      const mine = c.extra ?? [];
      const first = b.cards.slice(0, i).find((o) => alike(mine, o.extra ?? []));
      if (!first) return c;
      const line = `The same work as listed for ${first.title}.`;
      return { ...c, bullets: [...c.bullets.filter((x) => !mine.includes(x)), line], extra: [line] };
    }),
  };
}

export function buildStoryModel(p: Proposal, coverImage: string | null = null, photos: Map<ID, string> = new Map(), o: { focus?: [number, number]; plans?: ID[] } = {}): StoryModel {
  const story = storyOf(p);
  const a = p.property.address;
  return {
    hero: story.hero,
    blocks: story.blocks.filter((b) => b.kind !== "photo" || photos.has(b.assetId)).map(sameWork),
    price: priceResolver(p),
    customer: p.customer.name || p.property.name,
    site: story.hero.title || p.property.name || p.customer.name,
    address: [a.line1, [a.city, a.state].filter(Boolean).join(", "), a.zip].filter(Boolean).join(" "),
    programTitle: p.title,
    dateLabel: formatDateLong(p.document.date),
    preparedBy: p.document.preparedBy.filter((x) => x.name.trim()),
    length: plainLength(p.document.options),
    coverImage,
    coverFocus: o.focus ?? [0.5, 0.5],
    schedules: buildPdfModel(p, []).schedules,
    photo: (id) => photos.get(id) ?? null,
    whole: (id) => !!o.plans?.includes(id),
    planNote: planNote(p),
  };
}

/** A fitting step: text tightness level plus the indexes of optional blocks left out. */
export interface StoryPlan {
  level: number;
  drop: number[];
  /** Index into STORY_GROW. */
  grow?: number;
}

/** Least valuable optional blocks go first; essential (priority 1) and locked blocks are never dropped. */
const DROP_ORDER: StoryBlock["kind"][] = ["sources", "note", "paragraph", "darkColumns", "steps", "checks", "stats", "bigNumber", "callout", "heading"];

/**
 * Fitting sequence for a page budget: full story, then optional blocks removed one at a
 * time (depth first, then supporting argument, least valuable first), then tighter text.
 * The first plan that fits is used, so pages stay as full as the budget allows.
 */
export function storyPlans(blocks: StoryBlock[], length: DocLength): StoryPlan[] {
  if (length === "full") return [{ level: 0, drop: [] }];
  const optional = (pri: number) =>
    blocks
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => b.priority === pri && b.kind !== "label" && !b.locked)
      .sort((a, b) => DROP_ORDER.indexOf(a.b.kind) - DROP_ORDER.indexOf(b.b.kind) || b.i - a.i)
      .map(({ i }) => i);
  const plans: StoryPlan[] = [{ level: 0, drop: [] }];
  const drop: number[] = [];
  for (const i of optional(3)) {
    drop.push(i);
    plans.push({ level: 0, drop: [...drop] });
  }
  plans.push({ level: 2, drop: [...drop] });
  if (length === "short") return plans;
  // The reason for the schedule is the argument of the proposal, so it goes last.
  const reason = optional(2).filter((i) => blocks[i].role === "why");
  for (const i of optional(2).filter((x) => !reason.includes(x))) {
    drop.push(i);
    plans.push({ level: 2, drop: [...drop] });
  }
  plans.push({ level: 3, drop: [...drop] });
  if (reason.length) {
    plans.push({ level: 4, drop: [...drop] });
    drop.push(...reason);
    plans.push({ level: 3, drop: [...drop] });
  }
  plans.push({ level: 4, drop: [...drop] });
  return plans;
}

/** Apply a plan. The title of a block that is left out goes with it. */
export function applyPlan(blocks: StoryBlock[], plan: StoryPlan): StoryBlock[] {
  const gone = new Set(plan.drop);
  return withoutBlocks(condenseStory(withoutBlocks(blocks, (_, i) => gone.has(i)), plan.level));
}

/**
 * Tighten text for shorter lengths. The deal is never shortened: scope lines, fees, the price
 * summary, terms and the next step print in full at every length.
 */
export function condenseStory(blocks: StoryBlock[], level: number): StoryBlock[] {
  if (level <= 0) return blocks;
  const sent = level >= 3 ? 1 : 2;
  const out: StoryBlock[] = [];
  // Drafts from earlier versions print the price on the card; a summary would only repeat it.
  const key = (r: unknown) => JSON.stringify(r);
  const shown = new Set(blocks.flatMap((b) => (b.kind === "scope" ? b.cards.map((c) => key(c.price)) : b.kind === "charge" ? [key(b.price)] : [])));
  for (const b of blocks) {
    if (level >= 3 && b.kind === "stats" && b.role !== "scope") continue; // the counts are already in the scope lines
    if (level >= 3 && b.kind === "priceStrip" && b.items.every((i) => shown.has(key(i.price)))) continue;
    if (level < 2 || b.locked || b.role === "next" || b.role === "guarantee") {
      out.push(b);
      continue;
    }
    switch (b.kind) {
      case "paragraph":
      case "callout":
      case "bigNumber":
        out.push({ ...b, text: firstSentences(b.text, b.role === "summary" ? sent + 1 : sent) });
        break;
      case "heading":
        out.push({ ...b, lead: "" });
        break;
      case "checks":
      case "steps":
        out.push({ ...b, items: b.items.map((i) => ({ ...i, body: firstSentences(i.body, 1) })) });
        break;
      case "scope":
        out.push({
          ...b,
          cards: b.cards.map((c) => {
            const extra = c.extra ?? (c.programId ? [] : c.bullets);
            const deal = c.programId ? c.bullets.filter((x) => !extra.includes(x)) : [];
            const room = Math.max(c.programId ? 0 : 2, (level >= 4 ? 2 : level >= 3 ? 3 : 4) - deal.length);
            return { ...c, bullets: [...deal, ...extra.slice(0, room).map((x) => firstSentences(x, 1))] };
          }),
        });
        break;
      case "charge":
        out.push(level >= 3 ? { ...b, text: firstSentences(b.text, 1) } : b);
        break;
      default:
        out.push(b);
    }
  }
  return out;
}

/** Type scale per condense level (the last level tightens type slightly). */
export const STORY_SCALE = [1, 1, 0.97, 0.94, 0.9];
/** Extra tightening tried when it saves a nearly empty last page. */
export const STORY_SQUEEZE = [1, 0.96, 0.92];
/** Roomier type and spacing, tried when a fixed page count leaves the last page part empty. */
export const STORY_GROW = [1, 1.04, 1.08, 1.12, 1.16, 1.2];
