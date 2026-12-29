import type { DocLength, Proposal } from "../types";
import { normalizeNumberWords } from "../commands/parse";
import { pageLimit } from "../pdf/condense";

/** The length someone asked for in a message: a page count, a kind of length, or one step up or down. */
export interface LengthAsk {
  length?: DocLength;
  /** An exact number of pages, when it isn't one of the usual lengths. */
  pages?: number | null;
  step?: -1 | 1;
}

const LAST = "(?:first|last|next|other|these|those|both|previous|final|middle|same|right|wrong)";
/** Words about pages that don't set a length: "page two", "the last page", "add a page", "two pages shorter". */
const NOT_LENGTH = new RegExp(
  [
    "\\bpages?\\s+\\d{1,2}(?:\\s*(?:,|and|&|to|-)\\s*\\d{1,2})*\\b",
    `\\b(?:the\\s+)?${LAST}\\s+(?:\\d{1,2}\\s+)?pages?\\b`,
    "\\b(?:add|remove|cut|drop|delete|lose|another|extra|additional|more|fewer|less)\\s+(?:the\\s+|an?\\s+)?(?:\\d{1,2}\\s+)?(?:more\\s+|extra\\s+|additional\\s+|last\\s+|first\\s+)?pages?\\b",
    "\\b\\d{1,2}\\s+pages?\\s+(?:shorter|longer|less|fewer|more)\\b",
    // Somebody else's document: "the customer sent a 12 page RFP".
    "\\b\\d{1,2}\\+?[\\s-]*pages?\\s+(?:rfp|rfq|report|manual|audit|contract|agreement|lease|inspection|specs?|specifications?|list|email|binder|plan|policy|log)\\b",
  ].join("|"),
  "gi",
);
const VERB = /\b(?:make|turn|change|cut|keep|get|fit|shorten|condense|expand|bring|put|switch|use|want|need|max(?:imum)?|at most|no more than|limit(?:ed)?|only|under|within|up to|should be|has to be|must be)\b/i;
const DOC = "(?:\\W+\\w+){0,5}?\\W+(?:proposal|quote|version|document|write-?up)\\b";
const IT = "(?:it|this|that|the (?:proposal|document|quote|pdf|whole thing|text))";
const VERY = "(?:a (?:bit|little) |much |way |even |quite |really |more |less )*";

/** In a first request any length counts. In a revision it takes a verb or a very short message, so "the second page" changes nothing. */
export function lengthAsked(text: string, revision: boolean): LengthAsk | null {
  const t = normalizeNumberWords(text).replace(NOT_LENGTH, " ");
  if (!revision || VERB.test(t) || t.trim().split(/\s+/).length <= 5) {
    const range = /\b(\d{1,2})\s*(?:-|–|to|or)\s*(\d{1,2})[\s-]*pages?\b/i.exec(t);
    const one = /\b(?:1|single)[\s-]*(?:pager?|sheet|sider?)\b/i.test(t);
    const exact = /\b(\d{1,2})\+?[\s-]*pages?\b/i.exec(t);
    const n = range ? Math.max(Number(range[1]), Number(range[2])) : one ? 1 : exact ? Number(exact[1]) : 0;
    if (range && n === 4 && Math.min(Number(range[1]), Number(range[2])) === 3) return { length: "short" };
    if (n === 1) return { length: "one_page" };
    if (n === 2) return { length: "two_page" };
    if (n > 2 && n <= 60) return { length: "auto", pages: n };
    if (/\b(?:as (?:long|many pages) as (?:it (?:needs|takes)|needed|necessary)|any length|you (?:decide|pick|choose) (?:the |how )?(?:length|many pages|long))\b/i.test(t)) return { length: "auto" };
  }
  if (new RegExp(`\\b(?:short|brief|concise)${DOC}`, "i").test(t)) return { length: "short" };
  if (new RegExp(`\\b(?:full|detailed|comprehensive|long|complete|in-?depth)${DOC}`, "i").test(t)) return { length: "full" };
  if (!revision) return null;
  if (new RegExp(`\\b(?:make|cut|keep|get) ${IT} ${VERY}(?:short|brief|concise|condensed)(?:er)?\\b|\\b(?:shorten|condense|tighten|trim) (?:${IT}|(?:up|down))\\b|\\b${IT}(?:'s| is) (?:way |much |a (?:bit|little) )?too long\\b`, "i").test(t)) return { step: -1 };
  if (new RegExp(`\\b(?:make|get) ${IT} ${VERY}(?:long(?:er)?|detailed|comprehensive|thorough)\\b|\\b(?:expand|lengthen) ${IT}\\b|\\b${IT}(?:'s| is) (?:way |much |a (?:bit|little) )?too short\\b`, "i").test(t)) return { step: 1 };
  return null;
}

/**
 * Write it into the proposal. "Shorter" goes one step down from a fixed length; without one, the
 * wording gets shorter and the pages follow (`fixed`: nobody is there to rewrite it, so a length is set).
 */
export function setLength(p: Proposal, ask: LengthAsk | null, fixed = false): void {
  if (!ask) return;
  const o = p.document.options;
  const to = (length: DocLength, pages?: number | null) => {
    o.length = length;
    if (pages) o.pages = pages;
    else delete o.pages;
  };
  if (ask.length) return to(ask.length, ask.pages);
  const now = pageLimit(o);
  if (ask.step === 1) return now ? to("auto") : fixed ? to("full") : undefined;
  if (now == null) return fixed ? to("short") : undefined;
  if (now <= 2) return to("one_page");
  if (now <= 4) return to("two_page");
  to("auto", Math.max(3, Math.round(now * 0.7)));
}

/** A picked length as a request, so Claude writes for it instead of squeezing what is there. */
export const LENGTH_REQUEST: Record<DocLength, string> = {
  auto: "Use as many pages as it needs.",
  one_page: "Make it one page.",
  two_page: "Make it two pages.",
  short: "Make it a short proposal of 3 to 4 pages.",
  full: "Make it a full, detailed proposal.",
};

/** Two documents with the same length setting. */
export const sameLength = (a: Proposal, b: Proposal) => a.document.options.length === b.document.options.length && (a.document.options.pages ?? null) === (b.document.options.pages ?? null);
