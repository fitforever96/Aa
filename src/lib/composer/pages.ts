import type { Asset, Proposal, Settings } from "../types";
import type { AIMeta, FaultKind } from "../ai/meta";
import { AIError } from "../client";
import { termsOf } from "../quote/ledger";
import { splitSentences } from "../quote/read";
import { wishesOf } from "../quote/display";
import { design, isDesigned, limitsOf } from "../design";
import { askDesign, lookOf } from "../design/ask";
import { db } from "../db";
import { designFonts } from "../design/fonts";
import type { Laid } from "../design/layout";
import { styleReference } from "../style";

/**
 * When Claude arranges the pages. The first version of a document always gets a design made for it.
 * After that the design stays: a price or a sentence changes in place. Claude is asked again only when
 * the rep asked for something about the look or the length, or when the pages no longer hold the text.
 */

const NTH: Record<string, number> = { one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6 };
const PAGE = /\bpages?\s+(one|two|three|four|five|six|\d{1,2})\b|\b(first|second|third|fourth|fifth|sixth|last)\s+page\b/gi;
const ABOUT_TEXT = /\b(?:short\w*|cut|trim\w*|tighten\w*|condens\w*|re-?writ\w*|re-?word\w*|re-?phras\w*|simplif\w*|clean\w*|expand\w*|longer|tone|sound\w*|reads?|explain\w*|improve\w*|polish\w*|fix\w*|chang\w*|less|more|add|remove|drop|mention\w*|half)\b/i;

/**
 * "Make page two shorter": the only pages whose text may change. Null when the message asks for
 * anything else about the text, because then it may concern the whole document.
 */
export function pagesNamed(request: string, last: number): Set<number> | null {
  const about = splitSentences(request).filter((s) => ABOUT_TEXT.test(s));
  const out = new Set<number>();
  for (const s of about) {
    const named = [...s.matchAll(PAGE)].map((m) => (m[2]?.toLowerCase() === "last" ? last : (NTH[(m[1] ?? m[2]).toLowerCase()] ?? Number(m[1]))));
    if (!named.length || named.some((n) => n < 1 || n > last)) return null;
    named.forEach((n) => out.add(n));
  }
  return out.size ? out : null;
}

/** Each wish counts, also when the same words come a second time. */
export const looksOf = (p: Proposal) => termsOf(p).filter((t) => t.kind === "display" && t.show === "look").map((t) => t.id).join();
const frame = (p: Proposal) => JSON.stringify([limitsOf(p), !!p.document.options.show?.noPhotos, p.document.options.show?.pictures?.cover ?? null, p.document.options.length ?? null]);
const strained = (d: Laid) => d.over || d.scale < 0.9 || d.pages.slice(0, -1).some((g) => g.fill < 0.5) || (d.pages.length > 1 && d.pages[d.pages.length - 1].fill < 0.2);
/** Pieces that deserve a place of their own instead of going under what they follow. */
const WEIGHTY = new Set(["photo", "options", "schedules", "guarantee", "prices"]);

export async function needsDesign(base: Proposal | null, p: Proposal, assets: Asset[]): Promise<boolean> {
  const plan = p.design?.plan;
  if (!base || !isDesigned(base) || !plan || p.design?.source !== "ai") return true;
  if (looksOf(base) !== looksOf(p) || frame(base) !== frame(p)) return true;
  const fonts = await designFonts();
  const now = design(p, assets, fonts);
  const planned = new Set([...plan.leftOut, ...plan.pages.flatMap((g) => g.bands.flatMap((b) => b.flatMap((c) => c.ids)))]);
  const added = now.units.filter((u) => u.kind !== "cover" && !planned.has(u.id));
  if (added.length > 2 || added.some((u) => WEIGHTY.has(u.kind))) return true;
  const before = design(base, assets, fonts).laid;
  // A small addition should not cost a page. Claude finds room for it, or decides that it needs one.
  return now.laid.pages.length > before.pages.length || (strained(now.laid) && !strained(before));
}

/** What the rep's other recent proposals look like, so a new one doesn't repeat them out of habit. */
async function recentLooks(p: Proposal): Promise<string[]> {
  const list = await db().proposals.orderBy("updatedAt").reverse().filter((x) => x.id !== p.id && x.design?.source === "ai").limit(3).toArray();
  return list.map((x) => lookOf(x.design!.plan));
}

/** Claude answered, but not with pages that can be used. Anything else says something about the connection. */
const UNUSABLE = new Set<FaultKind>(["invalid", "refused", "truncated", "request", "other"]);

export interface Arranged {
  calls: AIMeta[];
  /** Claude's one sentence on what it did with the pages. */
  reason: string;
  /** Said to the rep when Claude's pages could not be used. */
  note: string | null;
}

/**
 * Gives the proposal its pages. Null when the ones it has still fit. A lost connection is thrown, so the
 * turn can go on from here later. The app's own arrangement is never passed off as Claude's.
 */
const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/**
 * "I wrote a two-page proposal" is said before the pages are laid out. Afterwards the number is known,
 * so the reply gives the real one. A page the rep asked about ("page two") is left alone.
 */
export function withPages(reply: string, pages: number): string {
  const said = [...reply.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})([- ])pages?\b(?! (?:one|two|three|four|five|\d))/gi)];
  if (pages < 1 || said.length !== 1) return reply;
  const [m] = said,
    word = m[1].toLowerCase(),
    n = /^\d/.test(word) ? Number(word) : WORDS.indexOf(word);
  if (n === pages) return reply;
  const name = /^\d/.test(word) || pages >= WORDS.length ? String(pages) : WORDS[pages];
  const own = m[1][0] === m[1][0].toUpperCase() && !/^\d/.test(m[1]) ? name.replace(/^./, (c) => c.toUpperCase()) : name;
  return `${reply.slice(0, m.index!)}${own}${m[2]}${m[2] === "-" || pages === 1 ? "page" : "pages"}${reply.slice(m.index! + m[0].length)}`;
}

export async function arrangePages(o: { base: Proposal | null; p: Proposal; assets: Asset[]; request: string; settings: Settings; signal?: AbortSignal; force?: boolean; onStart?: () => void }): Promise<Arranged | null> {
  const { p, signal } = o;
  if (!isDesigned(p) || !(o.force || (await needsDesign(o.base, p, o.assets)))) return null;
  o.onStart?.();
  try {
    const like = p.design ? null : await styleReference(p, o.request);
    const r = await askDesign({ p, assets: o.assets, request: o.request, wishes: wishesOf(p), recent: p.design || like ? [] : await recentLooks(p), style: like?.style.look, settings: o.settings, signal });
    p.design = r.design;
    return { calls: r.calls, reason: r.design.reason, note: null };
  } catch (e) {
    if (signal?.aborted || (e instanceof AIError && !UNUSABLE.has(e.fault.kind))) throw e;
    return { calls: [], reason: "", note: p.design ? "The new page design couldn’t be used, so the pages keep the design they had. Ask for it again to have another try." : "The page design couldn’t be used, so the pages have the app’s standard arrangement. Ask for a new design to have another try." };
  }
}
