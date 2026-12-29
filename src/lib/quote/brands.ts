import type { Proposal } from "../types";
import { splitEvidence, splitSentences } from "./read";

/**
 * Names only the rep can give a proposal. Gold Medal and Orkin's other branded programs have their own
 * standard and commitments, so a food plant, an audited account or an earlier proposal never makes a
 * job one of them. The same goes for audit standards: they are claims about the customer's site.
 */
const BRANDS: { key: string; name: string; re: RegExp }[] = [
  { key: "gold_medal", name: "Gold Medal", re: /\bgold[\s-]*medal(?:[\s-]+(?:QA|quality[\s-]+assurance))?(?:[\s-]+(?:program|protection|service|standards?))?\b/i },
  { key: "precision_protection", name: "Precision Protection", re: /\bprecision[\s-]+protection\b/i },
  { key: "vitalclean", name: "VitalClean", re: /\bvital\s?clean\b/i },
  { key: "airremedi", name: "AirRemedi", re: /\bair\s?remedi\b/i },
  // "Your quality assurance program" is the customer's own.
  { key: "qa_program", name: "Quality Assurance program", re: /(?<!\b(?:your|their|own|site['’]s|plant['’]s) )\b(?:QA|quality[\s-]+assurance)[\s-]+(?:pest[\s-]+(?:control|management)[\s-]+)?(?:program|protection|service|plan)\b/i },
];
const STANDARD = /\b(?:SQF|BRC(?:GS)?|AIB|HACCP|GFSI|FSMA|c?GMPs?|FSSC(?:\s?\d+)?|Primus\s?GFS|ISO\s?\d{4,5}|LEED|Joint Commission|accredit(?:ed|ations?)|certif(?:y|ies|ied|ications?))\b/i;
const AUDIT = /\baudit(?:s|or|ors|ed|ing)?\b/i;

/** "Gold Medal Bakery" is a customer, not a program. */
const BUSINESS = /^\s+(?!(?:QA|Quality|Program|Protection|Proposal|Pest|Rodent|Service|Standards?|Plan|Package|Commercial|Customer|Account|Level|Quote|Version|Format|For|And|With|At)\b)[A-Z]/;
/** "Make it look like the Gold Medal one" asks for a look. */
const LIKENESS = /\b(?:like|similar to|same \w+ as|style of|look of|based on|inspired by|modell?ed (?:on|after)|compared (?:to|with)|as good as|from (?:the|my|our|that))\b(?:(?!\b(?:and|but)\b)[^,;.])*$/i;
const RULED_OUT = /\b(?:no|not|never|without|remove|drop|delete|lose|cut|skip|avoid|stop|nothing|instead of|rather than|take (?:out|off)|leave (?:out|off)|get rid of|cannot|(?:do|does|did|is|are|was|were|ca|wo|could|would|should|has|have|had|must|need|ai)n['’]?t)\b(?:(?!\b(?:and|but|just)\b)[^,;.])*$/i;
const RULED_OUT_AFTER = /^[^,;.]{0,24}?\b(?:out|off|not|no longer|never|\w+n['’]t)\b/i;
const OPEN = /\b(?:if|unless|when|whether|might|maybe|qualif\w*|eligib\w*)\b|\?\s*$/i;
const PLEASE = /^\W*(?:can|could|would|will) (?:you|we)\b.*\b(?:make|use|call|title|name|label|turn|change|write|build|create|put|add|include)\b/i;

/** Orkin InSite is reporting that comes with some accounts, so it is named only when the rep asks for it. The last word on it counts. */
const INSITE = /\bin-?site\b/i;
export function insiteAsked(said: string): boolean {
  const last = splitSentences(said).filter((s) => INSITE.test(s)).at(-1);
  if (!last) return false;
  const at = last.search(INSITE);
  return !RULED_OUT.test(last.slice(0, at)) && !RULED_OUT_AFTER.test(last.slice(at).replace(INSITE, "")) && !(OPEN.test(last) && !PLEASE.test(last));
}

/** The customer's and the site's own names, which may contain anything. */
export const ownNames = (p: Pick<Proposal, "customer" | "property">): string[] => [p.customer.name, p.property.name].filter((x) => x.trim().length > 3);
const without = (s: string, own: string[]) => own.reduce((t, n) => t.split(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).join(" "), s);

/** Branded programs a text names. */
export function brandsIn(text: string, own: string[] = []): { key: string; name: string; said: string }[] {
  let rest = without(text, own);
  return BRANDS.flatMap(({ key, name, re }) => {
    const m = re.exec(rest);
    if (!m) return [];
    rest = rest.replace(re, " ");
    return [{ key, name: key === "gold_medal" && /QA|quality/i.test(m[0]) ? "Gold Medal QA" : name, said: m[0] }];
  });
}
export const brandOf = (text = ""): string => brandsIn(text)[0]?.key ?? text.toLowerCase();

/** What the rep decided about branded programs in one message. Pasted correspondence, questions and comparisons decide nothing. */
export function brandsAsked(text: string, own: string[] = []): { key: string; name: string; source: string; on: boolean }[] {
  return splitSentences(splitEvidence(text).directions).flatMap((source) => {
    const s = without(source, own);
    return brandsIn(s).flatMap(({ key, name, said }) => {
      const at = s.indexOf(said);
      const before = s.slice(0, at);
      const after = s.slice(at + said.length);
      if (BUSINESS.test(after) || LIKENESS.test(before)) return [];
      const on = !RULED_OUT.test(before) && !RULED_OUT_AFTER.test(after);
      return on && OPEN.test(s) && !PLEASE.test(s) ? [] : [{ key, name, source, on }];
    });
  });
}

/** The branded programs this sale may be called. Drafts from before the terms were kept go by the conversation. */
export function brandsAllowed(p: Proposal): Set<string> {
  const on = new Map<string, boolean>();
  if (!p.terms) for (const t of p.chat ?? []) if (t.role === "user") for (const b of brandsAsked(t.text, ownNames(p))) on.set(b.key, b.on);
  for (const t of p.terms ?? []) if (t.kind === "program_name") on.set(brandOf(t.text), t.state === "confirmed");
  return new Set([...on].filter(([, yes]) => yes).map(([key]) => key));
}

/** A branded program, a certification or an audit that a sentence names although nobody mentioned it. */
export function unaskedName(sentence: string, q: { brands: Set<string>; own: string[]; asked: string }): { kind: "brand" | "reporting" | "standard" | "audit"; said: string } | null {
  const brand = brandsIn(sentence, q.own).find((b) => !q.brands.has(b.key));
  if (brand) return { kind: "brand", said: brand.said };
  const text = without(sentence, q.own);
  if (INSITE.test(text) && !insiteAsked(q.asked)) return { kind: "reporting", said: "InSite" };
  const standard = STANDARD.exec(text)?.[0];
  if (standard && !new RegExp(`\\b${/^(?:certif|accredit)/i.test(standard) ? "(?:certif|accredit)" : standard.replace(/s$/i, "")}`, "i").test(q.asked)) return { kind: "standard", said: standard };
  const audit = AUDIT.exec(text)?.[0];
  return audit && !AUDIT.test(q.asked) && !STANDARD.test(q.asked) ? { kind: "audit", said: audit } : null;
}
