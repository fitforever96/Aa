import type { Kind } from "./engine.ts";

// These helpers choose a validator. Leave all notes and service code ordering intact.
const modePrefix =
  /^(?:BMS|Boss\s+Mobile(?:\s+General\s+Comments)?|work[\s-]*order|forms?|agreements?)\b[\s:;,.!–—-]*/i;
const resetPrefix = /^new\b[\s:;,.!–—-]*/i;
const revisionNoun =
  /^(?:(?:approved|customer|revised|requested|corrected|WR|DDT|FUME|EX|AR|OT)\s+)*(?:price|cost|total|rate|amount|renewal|deposit|discount|warranty|wording|description|finding|scope|measurement|dimension|vendor|option|note|term|quantity|lumber|insulation|(?:crawl\s*space\s+)?(?:access\s+)?door|garage\s+door|Xcluder)s?\b/i;
const commands =
  /^(?:change|correct|correction|edit|update|keep|remove|add|revise|rewrite|resend|repeat|lock|unlock|vendor|final|same|replace|delete|include|exclude|switch|instead|reword|leave|undo|make it|price|cost|approved price|wording|actually|also|only|turn this|that should be|use the same)\b/i;
const formats = /\b(?:FCB|CB|code\s*block|RAC(?:\s*(?:12|24|36|48|60))?)\b/i;
const smallTalk =
  /^(?:hi|hey|hello|thanks|thank you|thx|ok(?:ay)?|great|perfect|nice|got it|never ?mind|good (?:morning|afternoon|evening))\b[\s!.,]*$/i;
const question =
  /^(?:what|when|where|why|how|does|do|which|explain|who|can|could|would|should|may|is|are|will|did|tell me about|help me understand)\b/i;
const request =
  /^(?:(?:can|could|would|will) you|may I|can I)\s+(?:please\s+)?(?:build|send|give|show|get|have|list|provide|create|prepare|generate|revise|make|update|change|write|redo|draft|include|add|remove|resend|put|turn|price|quote|adjust)\b/i;
const facts =
  /\b(?:observed|found|verified|identified|noted|reports?|reported|inspection|findings?|rodents?|termites?|damage|wings|droppings|attic|porch|crawl\s*space|homeowner|property|house|customer|garage|insulation|repairs?|moisture|weathered|signs of|recommended|footage|infestation)\b|\d[\d,.]*\s*(?:LF|M|sq\.?\s*ft|feet|foot)\b/i;
const code =
  /\b(?:FUME|DDT(?:[2-5]|_ODD)?|PDDT|COMBO|PP|CPP|DLB|SEN|PPB|EX|CEX|OT|SOT|SAN|AR|CO|CCO|AS|RB|ALP|MB|WR|OS|OSB|LS|PC|WT|GS|BB[ _](?:LOCAL|FUME)|BEE(?:_RR)?)\b/;

function afterMode(t: string) {
  return t.trim().replace(modePrefix, "");
}

export function isFresh(text: string): boolean {
  const t = afterMode(text);
  if (!/^new(?:$|[\s:;,.!–—-])/i.test(t)) return false;
  // An explicit separator distinguishes a reset from "New price ..." etc.
  if (/^new(?:$|[.:;,!\n–—-])/i.test(t)) return true;
  const tail = t.replace(resetPrefix, "");
  return !revisionNoun.test(tail) && !/^\$/.test(tail);
}

export function intakeText(text: string): string {
  const t = afterMode(text);
  return isFresh(text) ? afterMode(t.replace(resetPrefix, "")) : t;
}

export function bareNew(text: string): boolean {
  return isFresh(text) && !intakeText(text);
}

export function allowsSeparate(text: string): boolean {
  if (
    /\b(?:don't|do not|never|no|without|avoid)\s+(?:\w+\s+){0,3}(?:separate|split|multiple|individual)\b/i.test(
      text,
    )
  )
    return false;
  return /\b(?:separate|distinct|individual|multiple|both|two|three|four|five|[2-9]|\d{2,})\s+(?:customer\s+)?(?:proposals|quotes|estimates)\b|\b(?:proposals|quotes|estimates)\s+(?:separately|individually|in separate blocks)\b|\b(?:one|a|separate)\s+(?:proposal|quote|estimate)\s+(?:each|per|for each)\b/i.test(
    text,
  );
}

function hasServiceCode(t: string): boolean {
  // Short lowercase dictation fragments such as "ex/ot 1200" are also valid.
  return (
    code.test(t) ||
    (/^[a-z0-9_]{2,10}(?:[\/,] ?[a-z0-9_]{2,10})*(?:\s+\$?\d[\d,.]*)?\.?$/i.test(
      t,
    ) &&
      code.test(t.toUpperCase()))
  );
}

export function classify(text: string, previous?: Kind): Kind {
  const t = text.trim().replace(/^please[\s,]+/i, "");
  const forms = /\b(?:forms?|agreements?|paperwork)\b/i.test(t);
  if (
    forms &&
    /^(?:(?:what|which)\s+(?:\w+\s+){0,3}(?:forms?|agreements?|paperwork)|(?:do|will) (?:I|we) need (?:any )?(?:forms?|agreements?))\b/i.test(
      t,
    )
  )
    return "forms";
  if (smallTalk.test(t)) return "general";
  if (question.test(t) && !request.test(t)) return "general";
  if (
    /^(?:release[ -](?:files?|notes?)|inspector guide|help|instructions|show (?:the )?release files?)\b/i.test(
      t,
    )
  )
    return "general";
  if (
    forms &&
    /^(?:new[\s.:,-]+)?(?:forms?|agreements?|paperwork|list|show|give|provide|prepare|pull|generate|required)\b/i.test(
      t,
    )
  )
    return "forms";
  if (/\bwork[\s-]*order\b/i.test(t)) return "workOrder";
  if (/\b(?:BMS|Boss\s+Mobile)\b/i.test(t)) return "bms";
  if (forms && request.test(t)) return "forms";
  if (
    isFresh(t) ||
    commands.test(t) ||
    formats.test(t) ||
    /\b(?:new|proposals?|quotes?|estimates?|options?|templates?|example|change|revision|resend|revise|rewrite|add|remove|keep all|lock|unlock|final)\b/i.test(
      t,
    ) ||
    hasServiceCode(t) ||
    facts.test(t)
  )
    return "proposal";
  return previous && previous !== "general" ? previous : "proposal";
}

// Never replace the latest substantive notes with a control, a support question,
// a wording change or a price correction. A short standalone code is valid intake.
export function isIntake(text: string): boolean {
  const t = intakeText(text).replace(/^please[\s,]+/i, "");
  if (
    !t ||
    commands.test(t) ||
    question.test(t) ||
    (!isFresh(text) &&
      revisionNoun.test(t.replace(/^new\s+/i, "")) &&
      !/^(?:WR|DDT|FUME|EX|AR|OT)\s+price\b/i.test(t)) ||
    /^(?:new\s+|the\s+)?(?:price|scope|warranty|vendor|wording|renewal|deposit|measurement|access door|crawl\s*space access door)\b/i.test(
      t,
    ) ||
    /^(?:FCB|CB\)?|code\s*block|RAC(?:\s*\d+)?)\b/i.test(t) ||
    /\b(?:current|existing|last|same|previous|this|that)\s+(?:proposal|job|one|quote|scope|service|customer|order)\b/i.test(
      t,
    )
  )
    return false;
  if (isFresh(text)) return true;
  if (
    /^(?:create|prepare|show|print|send|draft|give|generate|write|list)\b/i.test(
      t,
    ) &&
    !facts.test(t) &&
    !/\$\s*\d/.test(t)
  )
    return false;
  return (
    facts.test(t) ||
    hasServiceCode(t) ||
    /\b(?:job|inspection|intake|case|site|property|customer|home)\b.{2,}/i.test(
      t,
    )
  );
}
