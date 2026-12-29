/**
 * Promises a proposal may not make unless the executed agreement does: response times, guaranteed
 * outcomes, compliance, refunds. One list for the checks and for what Claude writes.
 */

const RESPONSE = /(within\s+(\d+|two|twenty-four|one)\s*(hours?|hrs?|minutes?|business days?|days?))|(\d+[-\s]hour\s+(response|on-site|onsite))|(\b2\s*[x×]\s*24\b)|same[-\s]day|24\/7|(on-?site\s+(representative|response|technician)?.{0,30}\b(within|in)\s+\d+)/i;
const OUTCOME = /\b(eradicat\w*|pest[-\s]free|eliminat\w*\s+(all|every)|guarantee[sd]?\s+(elimination|eradication|results|compliance|infection)|permanent(ly)?\s+(eliminat\w*|resolv\w*|solv\w*)|prevent(s)?\s+(all|every)\s+infest\w*|ensures?\s+(regulatory\s+|food[-\s]safety\s+)?compliance|unlimited\s+(free\s+)?(service|treatment|callbacks?)|unconditional\s+refund|increase[sd]?\s+(property\s+value|occupancy))\b/gi;

export const promisesResponseTime = (text: string) => RESPONSE.test(text);
export const overpromises = (text: string): string[] => [...new Set(text.match(OUTCOME) ?? [])];

/** Why a sentence can't go into a proposal, or null when it makes no such promise. */
export function forbiddenPromise(sentence: string): string | null {
  if (promisesResponseTime(sentence)) return "it promises a response time that only the signed agreement can set.";
  const over = overpromises(sentence);
  if (over.length) return `it promises an outcome (“${over[0]}”) that a proposal can't guarantee.`;
  if (/\bnational account/i.test(sentence)) return "it claims a National Account.";
  return null;
}

/** Work that takes time or money. A proposal may offer it only when the rep asked for it. */
const EXTRAS: [RegExp, string][] = [
  [/\bwalk-?throughs?\b|\bwalk (?:the|your|through)\b[^.]{0,60}\bwith (?:you|your|the site|a site|a contact)\b/i, "a walk-through"],
  [/\b(?:staff|employee|team|tenant|resident) training\b|\btrain(?:ing)? (?:for )?(?:your|the) (?:staff|team|employees|residents|tenants)\b/i, "training"],
  [/\b(?:review|planning|quarterly|annual|monthly|kick-?off) meetings?\b|\bbusiness reviews?\b|\bmeet with (?:you|your)\b/i, "meetings"],
  [/\b(?:site|station|device|placement|digital) maps?\b|\bmaps? (?:of|showing) (?:every|each|all|the)\b/i, "a map"],
  [/\bat no (?:additional |extra |added )?(?:charge|cost)\b|\bfree of charge\b|\bcomplimentary\b|\bfree (?:replacements?|service|visits?|inspections?)\b/i, "free work"],
  [/\b(?:extra|additional|unscheduled|unlimited) (?:service )?(?:visits?|calls?)\b/i, "extra visits"],
];

/** Extra work a sentence offers, unless the rep's own words ask for the same thing. */
export function extraWork(sentence: string, asked: string): string | null {
  return EXTRAS.find(([re]) => re.test(sentence) && !re.test(asked))?.[1] ?? null;
}
