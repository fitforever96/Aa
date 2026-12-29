import type { DisplayChoices, DisplayTopic, ID, PictureChoices, PictureMark, Proposal, QuoteTerm, TermOrigin, TotalKind } from "../types";
import { normalizeNumberWords } from "../commands/parse";
import { nowISO, uid } from "../ids";
import { splitEvidence, splitSentences } from "./read";

/**
 * What the rep says about showing things: totals, prices on page one, photos, the agreement, the
 * look. These directions are kept like every other accepted instruction, so they survive a
 * rewrite, a reopened draft and an export, but they never change the deal.
 */

export interface DisplayAsk {
  show: DisplayTopic;
  on: boolean;
  /** The sentence it came from. */
  source: string;
  /** The picture it is about, and what the rep knows it by. */
  assetId?: ID;
  name?: string;
  mark?: PictureMark;
}

const NT = "(?:n['’]?t| not)";
const NOT = `(?:no|not|without|never|skip|omit|hide|drop|remove|delete|lose|leave (?:off|out)|take (?:off|out|away)|get rid of|do${NT} (?:do|show|include|add|put|list|give|want|need|print|calculate|write|use|state|mention|display|have|make|see)|(?:should|must|can)${NT} (?:be|have|show))`;
/** Words that may stand between "no" and "totals". Anything else ("no change to the total") means something different. */
const BETWEEN =
  "(?:any|all|an?|the|those|these|extra|added|extended|line|combined|overall|grand|running|project|prices?|costs?|dollar|monthly|month(?:['’]s)?|annual(?:ized)?|yearly|year(?:['’]s)?|12[- ]month|per|for|each|equipment|install(?:ation)?|one[- ]time|up-?front|initial|start-?up|set-?up|service|recurring|locations?|sites?|portfolio|multi-?site|and|or|nor|of|sorts?|kinds?|types?|more|need|needed|to|see|show(?:ing)?|calculat(?:e|ing)|sub|,)";
const TOTAL = "(?:sub-?totals?|totals?|roll-?ups?)";
const COUNTED = /^\s*(?:of \d|number|count|stations?|devices?|traps?|units?|visits?|sq|square)/i;

const NO_TOTAL = new RegExp(`\\b${NOT}((?:\\s*${BETWEEN})*)\\s+${TOTAL}\\b([^.;,]{0,40})`, "gi");
const TOTALS_OFF = new RegExp(`\\b(?:leave|keep|take)((?:\\s*${BETWEEN})*)\\s+${TOTAL}\\s+(?:off|out|away)\\b`, "i");
const DONT_ADD_UP = new RegExp(`\\bdo${NT} (?:total|sum)\\b|\\bdo${NT} add (?:\\w+ ){0,3}up\\b`, "i");
const YES_TOTAL = new RegExp(`\\b(?:show|include|add|put|give|list|display|print|provide|calculate|need|want|like|with|see|have|only|just)(?: (?:me|us|them|him|her|in))?((?:\\s*${BETWEEN})*)\\s+${TOTAL}\\b([^.;,]{0,40})`, "gi");
const EXCEPT = new RegExp(`\\b(?:except|other than|besides|apart from|only|just)(?: for)?((?:\\s*${BETWEEN})*)\\s+${TOTAL}\\b`, "gi");
const ANY_TOTAL = new RegExp(`((?:\\s*${BETWEEN})*)\\s+${TOTAL}\\b(?=([^.;,]{0,40}))`, "gi");
/** "Show the monthly cost" of a service that is priced by the visit is a total as well. */
const PERIOD_COST = /\b(?:show|include|add|give|display|list|print|put)(?: (?:me|them|him|her|in))? (?:the |a |an |their |his |her )?(?:total )?(annual|yearly|monthly)(?: service)? (?:cost|price|amount|figure|number|spend|investment|value)s?\b/i;
const NO_ANNUAL = new RegExp(`\\bdo${NT} annuali[sz]e\\b|\\b${NOT}(?: (?:any|an|the))? (?:annual(?:ized)?|yearly|12[- ]month) (?:numbers?|figures?|amounts?|costs?|pric(?:e|es|ing)|value|spend|investment)\\b`, "i");
const ADD_UP = /^(?:(?:and|then|please|can you|could you|now)\s+)*(?:total (?:it|them|that|everything|this) up|total up\b|add (?:it|them|that|everything|this) up\b)/i;

const PERIODS: [TotalKind, RegExp][] = [
  ["annual", /\b(?:annual(?:ized)?|yearly|years?|12[- ]month)\b/i],
  ["monthly", /\b(?:monthly|months?)\b(?!.*\b12[- ]month)/i],
  ["one_time", /\b(?:equipment|install(?:ation)?|one[- ]time|up-?front|initial|start-?up|set-?up)\b/i],
];
const periodsIn = (s: string): DisplayTopic[] => {
  const found = PERIODS.filter(([k, re]) => (k === "monthly" ? re.test(s.replace(/\b12[- ]months?\b/gi, "")) : re.test(s))).map(([k]) => `total_${k}` as DisplayTopic);
  // "No equipment and service totals" speaks of all of them.
  return found.length && !(found.length === 1 && found[0] === "total_one_time" && /\bservice\b/i.test(s)) ? found : ["total"];
};

/** The totals a short text names: "monthly", "one-time", "annual", or all of them. */
export const totalTopics = (text: string) => periodsIn(text);

const PRICE = "(?:pric(?:e|es|ing)|costs?|dollars?|dollar amounts?|numbers|investment|money|rates?|\\$)";
const PAGE_ONE = "(?:page 1|(?:the )?(?:first|front|1st) page|(?:the )?cover(?: page)?)";
const LATER = "(?:page [2-9]|(?:the )?(?:second|2nd|last|final|back) page|(?:the )?(?:end|back))";
const PRICE_LATER = [
  new RegExp(`\\b(?:no|not|never|without|do${NT} (?:put|show|include|have|list|want|like|print|mention))\\b[^.;]{0,24}(?:\\b|(?=\\$))${PRICE}[^.;]{0,24}\\b(?:on|until|till|before)\\s+(?:${PAGE_ONE}|page 2|(?:the )?second page)`, "i"),
  new RegExp(`\\b(?:keep|leave|take|move|hold)\\b[^.;]{0,16}\\b${PRICE}[^.;]{0,16}\\b(?:off|out of|away from|until|for)\\s+(?:of )?(?:${PAGE_ONE}|page [2-9]|(?:the )?second page)`, "i"),
  new RegExp(`\\b(?:put|move|place|push|show|print|list|keep)\\b[^.;]{0,16}\\b${PRICE}\\s+(?:back |down |over |only )*(?:on|to|at|in)\\s+${LATER}\\b`, "i"),
  new RegExp(`\\b${PRICE}\\s+(?:only |goes |go |belongs? |should be |should go )*(?:on|at)\\s+${LATER}\\b(?! of the (?:month|quarter|year|visit))`, "i"),
];
const PRICE_FIRST = [
  new RegExp(`\\b(?:put|move|bring|show|print|list|keep|have|want)\\b[^.;]{0,16}\\b${PRICE}\\s+(?:back |up |over )*(?:on|to|onto)\\s+${PAGE_ONE}`, "i"),
  new RegExp(`\\b(?:move|bring|pull|put)\\b[^.;]{0,16}\\b(?:pric(?:e|es|ing)|investment)\\s+(?:section |summary |table )?(?:further |higher )?(?:up|first|earlier|higher|to the (?:top|front))\\b`, "i"),
  new RegExp(`\\b(?:pric(?:e|es|ing)|investment)\\s+(?:is |are |goes |stays |can (?:be|go|stay) )?on\\s+${PAGE_ONE}`, "i"),
  /\b(?:lead|open|start) with (?:the )?(?:pric(?:e|es|ing)|investment)\b/i,
];
/** The document without prices. "No price increase" and "no price yet" say something else. */
const NO_PRICES = new RegExp(`\\b${NOT}(?:\\s+(?:any|all|the|of|those|these|my))*\\s+(?:pric(?:es?|ing)|dollar amounts?|investment)(?: section| page| table| summary)?\\b(?!\\s*(?:on|until|till|before|yet|for|from|per|change|increase|adjustment|difference|list|match|is|was|quoted|given|at (?:the )?(?:end|back)|\\$|\\d))`, "i");
const PRICES_OUT = /\b(?:leave|take|keep)\s+(?:the |any |all |my )*(?:pric(?:es?|ing)|investment)(?: section| page| table)?\s+(?:out|off)\b(?!\s+(?:of )?(?:the )?(?:page|first|front|cover))/i;
const PRICES_BACK = /\b(?:(?:put|bring|add) (?:the )?(?:pric(?:es?|ing)|investment)(?: section)? back|(?:show|include) (?:the )?(?:pric(?:es?|ing)|investment)(?: again)?)\b(?!\s*(?:for|on|per|of|as))/i;

const PICTURES = "(?:photos?|pictures?|pics?|images?|photography|photographs?)";
/** One picture by its number or place. Claude knows which one that is. */
const ONE_PICTURE = /\b(?:photo|picture|pic|image)\s*(?:no\.?|number|#)?\s*\d+\b|\b(?:first|second|third|fourth|fifth|sixth|last|other|1st|2nd|3rd|\d+th) (?:photo|picture|pic|image)\b(?! (?:page|section))/i;
const NO_PHOTOS = new RegExp(`\\b${NOT}(?:\\s+(?:any|all|the|of|those|these|my))*\\s+${PICTURES}\\b(?!\\s+(?:of|from|with|showing|on|in|that|number|\\d))`, "i");
const PHOTOS_OUT = new RegExp(`\\b(?:leave|take|keep)\\s+(?:the |any |all |my )*${PICTURES}\\s+(?:out|off)\\b`, "i");
const PHOTOS_BACK = new RegExp(`\\b(?:(?:put|bring|add) (?:the |my |those )?${PICTURES} back|(?:use|include|add|with|show) (?:the |my |these |those |all (?:the )?|some )?${PICTURES}(?: again)?\\b(?!\\s+(?:of|from) (?:food|products?)))`, "i");

const AGREEMENT = "(?:(?:service |signed |approved |standard |orkin |master )*(?:agreement|contract)(?: (?:pdf|file|document|form))?)";
const AGREEMENT_ON = [
  new RegExp(`\\b(?:put|place|move|keep|have|attach|append|include|add|stick|tack)\\s+(?:in |on )?(?:the|our|my|this|that|their|a copy of the)\\s+${AGREEMENT}\\b(?![^.;]{0,20}\\b\\d)`, "i"),
  new RegExp(`\\b${AGREEMENT}\\s+(?:goes |go |should (?:be|go) |is )?(?:last|at the (?:end|back)|behind (?:it|the proposal))\\b`, "i"),
];
const AGREEMENT_OFF = new RegExp(`\\b(?:no|without|skip|omit|leave (?:off|out)|remove|drop|take (?:off|out)|do${NT} (?:include|attach|append|add|put(?: in)?))\\s+(?:the |an? |our |any |that )?${AGREEMENT}\\b(?!\\s*(?:length|term|period|months?))`, "i");

const COLOR = "(?:white|black|dark|light|gr[ae]y|charcoal|graphite|cream|ivory|red|orkin red|gold|navy|blue|green)";
const PART = "(?:investment|pric(?:e|es|ing)|scope|guarantee|maps?|(?:floor |site |equipment )?plan|photos?|pictures?|pics?|stats|figures|schedule|responsibilities|terms|next steps?|findings?|summary|headline|title|logo|checklist|rotation|diagram|table|cover)";
/** Sentences about the look or the arrangement of the document. */
const LOOK = new RegExp(
  [
    `\\b${COLOR}\\s+(?:background|text|type|lettering|letters|paper|ink|theme|pages?|version|look|headings?|headlines?|accents?|cover)\\b`,
    `\\bbackground\\s+(?:to |in |should be |be )?${COLOR}\\b`,
    "\\b(?:on|in) (?:white|black) (?:paper|background)\\b",
    "\\bblack (?:and|&|on) white\\b|\\bwhite on black\\b",
    "\\b(?:different|new|another|fresh|cleaner|simpler|better|nicer|original|modern|premium|elegant|professional|custom|unique|bolder|minimal|basic|plain) (?:\\w+ )?(?:design|layout|look|style|presentation|format)\\b(?! (?:for|of) (?:the |their |our |all )?(?:reports?|records?|logs?|service|visits?|data|invoices?))",
    "\\b(?:change|redo|rework|update|improve|refresh|re-?do|fix|simplify|clean up|rethink|try) (?:the |its |this |that )?(?:whole |entire |overall )?(?:design|layout|look|style|format(?:ting)?|colou?rs?|fonts?|typography)\\b",
    "\\bre-?design\\b",
    "\\b(?:go|make it|make this|something|look) (?:\\w+ )?(?:completely|totally|entirely|very) different\\b|\\bcompletely different\\b(?! (?:service|scope|site|location|building|customer|address|price))",
    "\\bmake (?:it|this|that|the (?:proposal|document|pdf|cover|page)) look\\b",
    "\\bmake (?:it|this|that) (?:pop|prettier|nicer|fancier|sleeker|cleaner|more (?:visual|modern|elegant|premium|polished|colou?rful|minimal|exciting|unique|creative|designed))\\b",
    "\\b(?:it|this|that|look|design|layout|style|fonts?|cover|pages?|proposal|document|pdf)(?:'s| is| are| still| just)*(?: (?:looks?|feels?))? (?:too |very |so |really |kind of )*(?:busy|crowded|boring|generic|cluttered|cramped|cheap|ugly|colou?rful|plain|bland)\\b",
    "\\b(?:editorial|minimalist(?:ic)?|minimal|magazine[- ]style|typographic|(?:two|one|2|1|single)[- ]columns?|more white ?space|less white ?space|airy|airier)\\b",
    "\\bno (?:\\w+ )?(?:illustrations?|graphics?|icons?|diagrams?|charts?|decorations?|clip ?art|boxes|panels|gradients?)\\b",
    "\\b(?:bigger|larger|smaller|bolder|thinner) (?:text|type|fonts?|headlines?|headings?|titles?|photos?|pictures?|margins?)\\b|\\b(?:text|type|fonts?|headlines?|headings?|titles?|photos?|pictures?|margins?)(?: size)? (?:bigger|larger|smaller|bolder|thinner)\\b",
    "\\b(?:make|turn|switch|flip) (?:it|this|that) (?:to |into |in )?(?:a )?(?:landscape|portrait)\\b|\\b(?:landscape|portrait) (?:layout|orientation|format|mode|pages?|version|pdf)\\b|\\bin (?:landscape|portrait)\\b|(?:^|, ?)(?:landscape|portrait)(?: please)?(?=$|[,.!])",
    `\\b(?:move|put|bring|place|shift|pull|push|start with|lead with|open with)\\b[^.;]{0,14}\\b${PART}\\s*(?:section |summary |table |block )?(?:up|down|first|last|earlier|later|higher|lower|before|after|above|below|to (?:the )?(?:top|bottom|end|front|page|cover))\\b`,
    `\\b(?:lead|open|start) with (?:the |my )?(?:\\w+ )?${PART}\\b`,
    "\\b(?:colou?r scheme|colou?r palette|typeface|serif|sans[- ]serif)\\b",
  ].join("|"),
  "i",
);
/** "Keep the layout" asks for no change at all. */
const KEEPS = /\b(?:keep|leave|like|love|same|don't (?:change|touch))\s+(?:the |this |that |its |your |my |current |same |overall |whole )*(?:design|layout|look|style|format|colou?rs?|fonts?)\b(?: (?:as (?:it )?is|the same|alone))?/gi;
/** A new start for the look: what was said about it before no longer counts. */
const AFRESH = /\b(?:completely|totally|entirely|whole|brand)[- ](?:different|new)\b|\b(?:start (?:over|fresh)|from scratch)\b/i;

/** Read the display directions in what the rep wrote. A pasted email from the customer is left out. */
export function displayAsked(text: string): DisplayAsk[] {
  const { directions } = splitEvidence(text);
  if (!directions) return [];
  const out: DisplayAsk[] = [];
  for (const raw of splitSentences(directions)) {
    const s = normalizeNumberWords(raw).replace(/[’]/g, "'");
    const add = (show: DisplayTopic, on: boolean) => {
      const old = out.findIndex((x) => x.show === show && show !== "look");
      if (old >= 0) out.splice(old, 1);
      out.push({ show, on, source: raw });
    };

    // Totals. "No totals, but show the monthly one" says both, in that order.
    let off = false;
    for (const m of s.matchAll(NO_TOTAL)) {
      if (COUNTED.test(m[2])) continue;
      off = true;
      const trailing = /^\s*(?:for|on|of|in)\b/i.test(m[2]) ? m[2] : "";
      for (const t of periodsIn(`${m[1]} ${trailing}`)) add(t, false);
    }
    const kept = TOTALS_OFF.exec(s);
    if (!off && kept) for (const t of periodsIn(kept[1])) add(t, (off = true) && false);
    if (!off && DONT_ADD_UP.test(s)) add("total", !(off = true));
    if (NO_ANNUAL.test(s)) add("total_annual", false);
    const rest = s.replace(NO_TOTAL, " ").replace(TOTALS_OFF, " ").replace(DONT_ADD_UP, " ").replace(NO_ANNUAL, " ");
    const asked = !/^\s*(?:what|how|which|why|who|do|does|did|is|are|was)\b.*\?\s*$/i.test(s);
    if (off) for (const m of s.matchAll(EXCEPT)) for (const t of periodsIn(m[1])) add(t, true);
    // One verb can ask for more than one: "with a monthly total and an equipment total".
    if (asked && [...rest.matchAll(YES_TOTAL)].some((m) => !COUNTED.test(m[2])))
      for (const m of rest.matchAll(ANY_TOTAL)) {
        if (COUNTED.test(m[2])) continue;
        const trailing = /^\s*(?:for|on|of|per|a|each|monthly|annual|yearly|equipment)\b/i.test(m[2]) ? m[2] : "";
        for (const t of periodsIn(`${m[1]} ${trailing}`)) add(t, true);
      }
    if (ADD_UP.test(rest)) add("total", true);
    const cost = asked && !s.includes("$") ? PERIOD_COST.exec(rest) : null;
    if (cost) add(/monthly/i.test(cost[1]) ? "total_monthly" : "total_annual", true);

    if (PRICE_LATER.some((re) => re.test(s))) add("price_first", false);
    else if (PRICE_FIRST.some((re) => re.test(s))) add("price_first", true);

    if (NO_PRICES.test(s) || PRICES_OUT.test(s)) add("prices", false);
    else if (PRICES_BACK.test(s)) add("prices", true);

    const one = ONE_PICTURE.test(s);
    if (!one && (NO_PHOTOS.test(s) || PHOTOS_OUT.test(s))) add("photos", false);
    else if (!one && PHOTOS_BACK.test(s)) add("photos", true);

    if (AGREEMENT_OFF.test(s)) add("agreement", false);
    else if (AGREEMENT_ON.some((re) => re.test(s))) add("agreement", true);

    if (LOOK.test(s.replace(KEEPS, " "))) add("look", true);
  }
  return out;
}

const sameTopic = (a: QuoteTerm, b: QuoteTerm) => a.kind === "display" && b.kind === "display" && a.show === b.show && (a.show === "cover_picture" || a.assetId === b.assetId) && (a.show !== "look" || (a.text ?? "").toLowerCase() === (b.text ?? "").toLowerCase());

/** Remember one display direction. The latest one about a subject is the one that counts. */
export function addDisplay(p: Proposal, ask: DisplayAsk, origin: TermOrigin = "request"): void {
  const text = ask.show === "look" ? ask.source.trim().slice(0, 240) : ask.name;
  const term: QuoteTerm = { id: uid("term"), kind: "display", programId: null, state: ask.on ? "confirmed" : "excluded", origin, source: ask.source, at: nowISO(), show: ask.show, ...(text ? { text } : {}), ...(ask.assetId ? { assetId: ask.assetId } : {}), ...(ask.mark ? { mark: ask.mark } : {}) };
  const list = (p.terms ?? []).filter((o) => {
    if (sameTopic(term, o)) return false;
    if (o.kind !== "display") return true;
    if (ask.show === "total" && o.show?.startsWith("total_")) return false;
    // A picture that is left out is not on the cover, and one that is wanted there is not left out.
    if (ask.assetId && ask.assetId === o.assetId && ((ask.show === "picture" && !ask.on && o.show !== "picture") || (ask.show !== "picture" && o.show === "picture" && o.state === "excluded"))) return false;
    return !(ask.show === "look" && o.show === "look" && AFRESH.test(ask.source));
  });
  p.terms = [...list, term];
  // The two earlier layouts have a fixed order, so they can't follow a wish about the look or about where prices stand.
  if (ask.show === "look" || ask.show === "price_first") p.document.options.layout = "designed";
}

/** Keep every display direction in this text. */
export function noteDisplay(p: Proposal, text: string, origin: TermOrigin = "request"): void {
  for (const ask of displayAsked(text)) addDisplay(p, ask, origin);
}

const displayTerms = (p: Pick<Proposal, "terms">) => (p.terms ?? []).filter((t) => t.kind === "display");

/** What the rep asked for about the look, oldest first. */
export const wishesOf = (p: Pick<Proposal, "terms">): string[] => displayTerms(p).filter((t) => t.show === "look").map((t) => t.text ?? t.source).filter(Boolean).slice(-8);

/** The directions in force, worked out from all of them in the order they were given. */
export function choicesOf(p: Pick<Proposal, "terms">): DisplayChoices {
  const out: DisplayChoices = {};
  const pictures: PictureChoices = {};
  let totals: TotalKind[] = [];
  for (const t of displayTerms(p)) {
    const on = t.state !== "excluded";
    switch (t.show) {
      case "total":
        // Yearly figures only ever appear when they are asked for by name.
        totals = on ? ["monthly", "one_time"] : [];
        out.noTotals = !on;
        break;
      case "total_monthly":
      case "total_one_time":
      case "total_annual": {
        const kind = t.show.slice(6) as TotalKind;
        totals = [...totals.filter((k) => k !== kind), ...(on ? [kind] : [])];
        break;
      }
      case "price_first":
        out.priceLater = !on;
        break;
      case "prices":
        out.noPrices = !on;
        break;
      case "photos":
        out.noPhotos = !on;
        break;
      case "agreement":
        out.agreement = on;
        break;
      case "picture":
        if (t.assetId) (pictures[on ? "use" : "out"] ??= []).push(t.assetId);
        break;
      case "cover_picture":
        if (on && t.assetId) pictures.cover = t.assetId;
        break;
      case "picture_mark":
        if (on && t.assetId && t.mark) (pictures.marks ??= {})[t.assetId] = t.mark;
        break;
    }
  }
  if (Object.keys(pictures).length) out.pictures = pictures;
  if (totals.length) out.totals = totals;
  if (out.noTotals && totals.length) delete out.noTotals;
  for (const k of ["noTotals", "priceLater", "noPrices", "noPhotos"] as const) if (!out[k]) delete out[k];
  return out;
}

/** Write the directions into the document options, where the PDF and its checks read them. */
export function writeDisplay(p: Proposal): void {
  const show = choicesOf(p);
  if (Object.keys(show).length) p.document.options.show = show;
  else delete p.document.options.show;
}

const TOTAL_NAME: Record<TotalKind, string> = { monthly: "monthly total", one_time: "one-time total", annual: "annual total" };

/** One direction in a few words, for What I understood and for the checks. */
export function displayLabel(t: Pick<QuoteTerm, "show" | "state" | "text" | "source">): string {
  const on = t.state !== "excluded";
  switch (t.show) {
    case "total":
      return on ? "Show totals" : /\blocations?|sites?\b/i.test(t.source) ? "No combined total for the locations" : "No totals";
    case "total_monthly":
    case "total_one_time":
    case "total_annual": {
      const name = TOTAL_NAME[t.show.slice(6) as TotalKind];
      return on ? `Show the ${name}` : `No ${name}`;
    }
    case "price_first":
      return on ? "Price near the front" : "No price on page one";
    case "prices":
      return on ? "Show prices" : "Prices left out of the PDF";
    case "photos":
      return on ? "Use photos" : "No photos";
    case "agreement":
      return on ? "Agreement goes last" : "No agreement attached";
    case "picture":
      return `${t.text ?? "Picture"} ${on ? "used" : "left out"}`;
    case "cover_picture":
      return `${t.text ?? "Picture"} on the cover`;
    case "picture_mark":
      return `${t.text ?? "Picture"}: spot circled`;
    default:
      return `Look: ${(t.text ?? t.source).replace(/[.!]+$/, "")}`;
  }
}
