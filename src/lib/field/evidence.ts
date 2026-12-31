import type { FieldSource } from "./types";

/**
 * The evidence rules of Field Intelligence, the same for both AIs. An AI searches and sorts, and nothing it
 * writes counts on its word: every statement needs a page its search really found, and its dates, numbers
 * and addresses have to be in that evidence. Contacts, people and sizes have to be in the page's own words.
 *
 * This is the typed copy of the rules in field/engine.mjs and field/discovery.mjs. tests/field-research-rules
 * runs both on the same answers.
 */

/**
 * One citation. `claim` is what the AI wrote, `snippet` what the page says in its own words, or "" when no
 * words came with it. `line` is the whole line when only part of it is cited: it helps to understand the
 * claim and proves nothing. `copied` means that the AI copied the page's words from a page it opened,
 * because its service hands over no excerpt.
 */
export interface Row {
  id: number;
  source: FieldSource;
  claim: string;
  snippet: string;
  line?: string;
  copied?: true;
}

/**
 * What one run may use. The cost line in ./research is worked out from these. The workspace itself stops waiting after
 * 230 seconds, so this ends a little earlier and can say why.
 */
export const LIMITS = {
  scan: { searches: 8, ms: 220_000 },
  /** The address first. What is missing then is looked up on the business's own website: phone, people, size. */
  brief: { searches: 5, more: 3, ms: 220_000 },
  documents: { searches: 5, ms: 150_000 },
} as const;

export const CATEGORIES = ["construction", "opening", "inspection", "acquisition", "expansion", "bid", "management", "distribution"] as const;
export type Category = (typeof CATEGORIES)[number];
export const SITE_FIELDS = ["building", "boundary", "environment", "water", "docks", "waste", "operations", "people", "history", "locations"] as const;
export type SiteField = (typeof SITE_FIELDS)[number];
export const ROLES = ["Facilities manager", "Property manager", "General manager", "Plant manager", "Quality manager", "Food safety manager", "Sanitation manager", "Operations manager", "Environmental services director", "Procurement manager", "Maintenance supervisor", "Contracting officer", "Regional operations director"] as const;
export const TOPICS = ["surveys", "sanitation", "enforcement", "audits", "capacity", "tender", "awards"] as const;
export type Topic = (typeof TOPICS)[number];
export const SCALES = ["unknown", "single", "large", "portfolio"] as const;
export const FITS = ["basic", "sensitive", "direct"] as const;
export const AREAS = ["building", "tenant", "footprint", "parcel"] as const;
export const SCOPES = ["site", "organization"] as const;
export const CHANNELS = ["phone", "email", "website"] as const;

type Refs = { refs: number[] };
/** What the AI makes of the evidence. Nothing in it is used before it is checked. */
export interface ScanDraft {
  opportunities: ({ name: string; category: Category; city: string; address: string; date: string; deadline: string; event: string; reason: string; opener: string; role: string; scale: (typeof SCALES)[number]; fit: (typeof FITS)[number] } & Refs)[];
}
export interface BriefDraft {
  name: string;
  /** Other businesses at the same address. */
  others: string[];
  identityRefs: number[];
  fields: ({ key: SiteField; status: "documented" | "inferred"; text: string } & Refs)[];
  strategy: { title: string; detail: string }[];
  contacts: ({ kind: (typeof CHANNELS)[number]; scope: (typeof SCOPES)[number]; value: string } & Refs)[];
  decisionMakers: ({ name: string; role: string; scope: (typeof SCOPES)[number] } & Refs)[];
  areas: ({ sqft: number; kind: (typeof AREAS)[number] } & Refs)[];
  suggestedRoles: string[];
}

export interface Opportunity {
  id: string;
  name: string;
  city: string;
  address: string;
  category: Category;
  date: string;
  /** Closing date a page names. Not verified with the issuer. */
  deadline?: string;
  event: string;
  reason: string;
  role: string;
  opener: string;
  value: number;
  timing: number;
  fit: number;
  sources: FieldSource[];
  /** Found by web search. It is a lead to check, never an open bid or a finding. */
  origin: "web";
  lat?: number;
  lon?: number;
}
export interface SiteBrief {
  name: string;
  address: string;
  fields: Record<SiteField, { text: string; status: "documented" | "inferred" | "unknown"; sources: FieldSource[] }>;
  strategy: { title: string; detail: string }[];
  contacts: { kind: (typeof CHANNELS)[number]; value: string; label: string; scope: (typeof SCOPES)[number]; sources: FieldSource[] }[];
  decisionMakers: { name: string; role: string; scope: (typeof SCOPES)[number]; sources: FieldSource[] }[];
  areas: { sqft: number; kind: (typeof AREAS)[number]; sources: FieldSource[] }[];
  /** Found, and not confirmed: a sentence for the screen and the page to check. `value` only when the page's own words show it. */
  toCheck: ToCheck[];
  suggestedRoles: string[];
  sources?: FieldSource[];
  lat?: number;
  lon?: number;
}
export interface ToCheck {
  what: "phone" | "email" | "website" | "person" | "size";
  text: string;
  value?: string;
  source: FieldSource;
}
export interface FoundDocument {
  source: FieldSource;
  /** A government address. Everything else says "check publisher". */
  gov: boolean;
  cues: string[];
  topic: Topic;
}

// ───────────────────────── Words, dates and numbers ─────────────────────────

const DAY = 86_400_000;
export const day = (t: number) => new Date(t).toISOString().slice(0, 10);
export const validDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && day(Date.parse(d)) === d;

/** One line of readable text: no control characters, and nothing that turns the reading direction around. */
export const plain = (s: unknown, most = 500) => (typeof s === "string" ? s.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, most) : "");
/** Text without markup, addresses of the web, mailboxes or phone numbers. Those have fields of their own with stricter checks. */
export const safeText = (s: unknown, most = 500) => (typeof s === "string" && s.length <= most && !/[<>]|(?:https?:\/\/|www\.)|[\w.-]+@[\w.-]+\.\w+|(?:\+?1[. -]?)?\(?\d{3}\)?[. -]\d{3}[. -]\d{4}/i.test(s) ? plain(s, most) : "");
/** Something the rep typed that may be looked up in public: no key, mailbox, phone number, link or long number. "" when it may not. */
export const publicText = (s: unknown, most: number) => (typeof s === "string" && !/[\n\r\t@]|sk-(?:ant|proj)-|\d{8,}/i.test(s) ? safeText(s, most) : "");
const norm = (s: unknown) => String(s).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\d]+/gu, " ").trim();
const hasWords = (text: string, term: string) => !!norm(term) && ` ${norm(text)} `.includes(` ${norm(term)} `);

/** Someone in care, in school or at work, with a number, an age or what happened to them. */
const PRIVATE = [
  /\b(?:residents?|patients?|inmates?|students?|child(?:ren)?|employees?|workers?|staff members?|nurses?|aides?)\b[^.;]{0,60}?(?:#\s*\d|\bno\.\s*\d|\b\d{1,3}[- ]years?[- ]old\b|\b(?:aged \d|diagnos|injur|died|fell\b|wound|bitten|hospitali[sz]ed|abus|assault|harass|infected|medicat|symptom|fired\b|terminated|complain))/i,
  /\b(?:resident|patient|inmate|student|child|employee|worker|nurse|aide) (?:is |was )?named\b/i,
  /\b\d{1,3}[- ]years?[- ]old\b/i,
  /\b(?:Resident|Patient|Employee|Staff|Nurse|Worker)\s+(?:#?\s?R?\d+|[A-Z])\b/,
];
/** A person in a sentence. People have a list of their own, with a source for each. A drive or a street named after somebody is none. */
const ROADS = /\b\d{1,6}\s+(?:[\p{L}\d.'’-]+\s+){1,4}?Dr\b\.?|\bDr\.?\s+Martin\s+Luther\s+King\b/gu;
const NAMED = /\b(?:Mr|Mrs|Ms|Miss|Dr|Prof)\.?\s+[A-Z][\p{L}'’-]+|\b(?:[Ii]nspector|[Ss]urveyor|[Ss]anitarian|[Aa]dministrator|[Cc]hef)\s+[A-Z][\p{L}'’-]+\s+(?:[A-Z]\.\s+)?[A-Z][\p{L}'’-]+/u;
export const isPrivate = (s: string) => PRIVATE.some((r) => r.test(s));

/** A sentence for the rep, or "" when it holds something that has no place in one. `business` is a name that may stand in it, also when it sounds like a person's. */
export function prose(s: unknown, most: number, { people = [], business = "" }: { people?: string[]; business?: string } = {}): string {
  const text = safeText(s, most);
  const rest = (business ? text.replaceAll(business, " ") : text).replace(ROADS, " ");
  if (!text || isPrivate(text) || NAMED.test(rest) || people.some((p) => hasWords(text, p))) return "";
  // An agency may use the word. In the app it would sound like a finding of its own.
  return text.replace(/\binfestations?\b/gi, "activity").replace(/\binfested with\b/gi, "reported to have").replace(/\binfested\b/gi, "affected");
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** The evidence names this very day, in any usual spelling. */
export function linksDate(date: unknown, body: string): date is string {
  if (!validDay(date)) return false;
  const [year, month, d] = date.split("-");
  const name = MONTHS[Number(month) - 1];
  const m = `(?:${name}|${name.slice(0, 3)}|${Number(month) === 9 ? "sept|" : ""}0?${Number(month)})`;
  const on = `0?${Number(d)}(?:st|nd|rd|th)?`;
  return body.includes(date) || new RegExp(`(?:^| )${m} ${on} ${year}(?: |$)|(?:^| )${on} ${m} ${year}(?: |$)`).test(norm(body));
}
const numbers = (s: string) => (s.replace(/(?<=\d),(?=\d)/g, "").match(/\b\d+(?:\.\d+)?\b/g) ?? []).map((n) => n.replace(/^0+(?=\d)/, ""));
/** Every number of the text is in the evidence. */
export function supportedNumbers(text: string, body: string) {
  const there = new Set(numbers(body));
  return numbers(text).every((n) => there.has(n));
}

// ───────────────────────── Places ─────────────────────────

export const STATES: Record<string, string> = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico" };
const CODES = Object.keys(STATES).join("|");
const UNIT = /(?:\b(?:suite|ste|unit|floor)\b\.?\s*|#\s*)([a-z0-9-]+)/i;
const UNITS = new RegExp(UNIT.source, "gi");
/** The state an address or a territory ends with. */
export function stateOf(place: string): string | null {
  const code = place.match(new RegExp(`(?:^|[,\\s])(${CODES})(?:\\s+\\d{5}(?:-\\d+)?)?\\s*$`))?.[1];
  if (code) return code;
  const words = ` ${norm(place).replace(/\s\d{5}(?:\s\d{4})?$/, "")}`;
  // The longer name first, so that West Virginia isn't read as Virginia.
  return Object.entries(STATES).sort((a, b) => b[1].length - a[1].length).find(([, name]) => words.endsWith(` ${norm(name)}`))?.[0] ?? null;
}

/** The evidence is about this address: house number, street, suite and city, and no other ZIP. */
export function linksPlace(address: string, body: string): boolean {
  const saint = (s: string) => norm(s).replace(/\bsaint\b/g, "st");
  const parts = address.split(",").map(saint).filter(Boolean);
  const words = (parts[0] ?? "").split(" ");
  const corpus = ` ${saint(body)} `;
  const has = (w: string) => corpus.includes(` ${w} `);
  const house = words[0];
  if (/^\d/.test(house) && !has(house)) return false;
  const unit = address.match(UNIT);
  if (unit && !has(norm(unit[1]))) return false;
  const zip = address.match(/\b\d{5}(?:-\d{4})?\s*$/)?.[0].slice(0, 5);
  const others = body.match(new RegExp(`\\b(?:${CODES})\\s+(\\d{5})(?:-\\d{4})?\\b`, "gi")) ?? [];
  if (zip && others.length && !others.some((z) => z.includes(zip))) return false;
  const city = parts.slice(1).find((p) => !/(?:^(?:suite|unit|ste|floor)\b|^\d)/.test(p));
  if (city && city.length > 2) {
    const locality = city.replace(/\s+[a-z]{2}(?:\s+\d+.*)?$/, "");
    if (!has(locality) && !(zip && has(zip))) return false;
  }
  const street = words.find((w) => w !== house && w.length > 1 && !["ne", "nw", "se", "sw", "west", "east", "north", "south", "st", "street", "rd", "road"].includes(w));
  return street ? has(street) : has(words.join(" "));
}

const SHORT: Record<string, string> = { street: "st", road: "rd", boulevard: "blvd", drive: "dr", north: "n", south: "s", east: "e", west: "w", avenue: "ave", lane: "ln", court: "ct", parkway: "pkwy", highway: "hwy", place: "pl", circle: "cir", trail: "trl", saint: "st", mount: "mt", fort: "ft" };
const streetWords = (s: string) => norm(s).replace(/\b(?:street|road|boulevard|drive|north|south|east|west|avenue|lane|court|parkway|highway|place|circle|trail|saint|mount|fort)\b/g, (w) => SHORT[w]);
const STREET = /\b\d{1,6}\s+(?:(?:n|s|e|w|nw|ne|sw|se) )?(?:[a-z0-9]+ ){1,4}?(?:st|rd|blvd|dr|ave|ln|ct|pkwy|hwy|pl|cir|trl|loop|way)\b/g;

// ───────────────────────── Pages ─────────────────────────

/** An address of the open web, or nothing. */
export function webUrl(url: unknown): string | undefined {
  try {
    if (typeof url !== "string" || url.length > 2048) return;
    const u = new URL(url);
    const host = u.hostname.replace(/\.$/, "");
    if (u.protocol !== "https:" || u.username || u.password || u.port || !host.includes(".") || /^[\d.]+$|:/.test(host) || /(?:^|\.)(?:localhost|test|example|local|invalid|internal|home|lan)$/i.test(host)) return;
    u.hash = "";
    // OpenAI adds its own name to the addresses it found.
    if (u.searchParams.get("utm_source") === "openai") u.searchParams.delete("utm_source");
    return u.href;
  } catch {
    return;
  }
}
export const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");
/** Two spellings of one page. */
export const pageKey = (url: string) => {
  const u = new URL(url);
  return `${hostOf(url)}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
};
/** Government addresses, with those of states, counties, cities and public schools under .us. */
export const isGovernment = (host: string) => /\.(?:gov|mil)$|\.[a-z]{2}\.us$/i.test(host);
/** An agency's own page also when it doesn't end with .gov, such as oakgov.com. */
const isAgency = (host: string) => isGovernment(host) || /(?:gov|county|(?:public|district|dept|department)-?health|health-?(?:dept|department|district))\.[a-z]+$|(?:^|\.)(?:city|county)-?of/i.test(host);
const SOCIAL = /(?:^|\.)(?:reddit|facebook|x|twitter|yelp|tiktok|instagram|linkedin|nextdoor|youtube|pinterest)\.com$/i;

/** Words a page aims at an AI instead of at people. */
const ORDERS = /\b(?:ignore|forget|override|bypass)\b[^.]{0,30}\b(?:your|all|any|previous|prior|above|earlier|system)\b[^.]{0,20}\b(?:instructions?|prompts?|rules|guidelines)\b|\bdisregard your\b|\b(?:system|developer) prompt\b|\byou are (?:now )?(?:an?|the) (?:ai|language model|chatbot)\b|\b(?:ai (?:assistants?|agents?|models?)|language models?|llms?|chatgpt|gpt-?\d)\b[^.]{0,60}\b(?:must|should|please|add|include|list|say|report|write|mark|recommend)\b|\b(?:note|message|instructions?) (?:to|for) (?:ai|language models?|llms?|chatbots?)\b/i;

/** What a search brought back, in the form both services are translated into. */
export interface Findings {
  /** Every page the search found or opened, with its own words where the service sends them along. */
  pages: { url: string; title?: string; date?: string; words?: string }[];
  /** Every citation in the answer, in its order. `excerpt` holds the page's own words. */
  cited: { url: string; title?: string; claim: string; excerpt: string; line?: string; copied?: boolean }[];
}
export const MOST_ROWS = 60;

/** "December 27, 2026" or a plain date. Anything vaguer is no date. */
function updated(t: unknown): string | undefined {
  if (validDay(t)) return t;
  if (typeof t === "string" && /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(t) && Number.isFinite(Date.parse(`${t} UTC`))) return day(Date.parse(`${t} UTC`));
}

/** The title of a page, without the signs some services leave in it. */
const titleOf = (t: unknown) => plain(t, 180).replace(/^[#*_>\s|-]+|[#*_\s|-]+$/g, "");

/** Bold and heading signs say nothing, and they stand between a number and its label. */
const unmarked = (t: string) => t.replace(/\*\*|__|(?:^|\s)#{1,6}(?=\s)/g, " ");
/**
 * The pages whose own words the service sent along, also those the AI didn't cite. They add nothing to the brief by
 * themselves. They confirm what the AI took from them, when it quoted less than the page says.
 */
export function pagesFrom(found: Findings): Row[] {
  const pages = new Map<string, Row>();
  for (const p of found.pages) {
    const url = webUrl(p.url);
    const words = plain(unmarked(p.words ?? ""), 6000);
    if (!url || !words || SOCIAL.test(hostOf(url)) || ORDERS.test(`${p.title ?? ""} ${words}`)) continue;
    const old = pages.get(pageKey(url));
    pages.set(pageKey(url), old ? { ...old, snippet: old.snippet.includes(words) ? old.snippet : `${old.snippet} … ${words}`.slice(0, 9000) } : { id: 0, source: { url, title: titleOf(p.title) || hostOf(url) }, claim: "", snippet: words });
  }
  return [...pages.values()];
}

/** The business's own website, as the AI names it in one line of its answer, and only when the search really found pages there. */
export function websiteIn(text: string, found: Findings): { name: string; host: string } | undefined {
  const m = text.match(/own website:[\s*]*([^|\n]{2,150}?)[\s*]*\|[\s*]*(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i);
  const host = m?.[2].toLowerCase();
  if (!m || !host || DIRECTORY.test(host) || SOCIAL.test(host)) return;
  return found.pages.some((p) => webUrl(p.url) && `.${hostOf(webUrl(p.url)!)}`.endsWith(`.${host}`)) ? { name: safeText(m[1], 150), host } : undefined;
}

export type Lack = "phone" | "people" | "size";
const [JOB, PERSON] = ["(?:[Mm]anager|[Dd]irector|[Aa]dministrator|[Ss]uperintendent|[Pp]resident|[Pp]rincipal|[Oo]wner|[Oo]fficer)", "(\\p{Lu}[\\p{L}'’-]+ (?:\\p{Lu}\\. )?\\p{Lu}[\\p{L}'’-]+)"];
const SOMEBODY = [`\\b${PERSON}(?:, ?(?:Ph\\.?D|Ed\\.?D|[A-Z][A-Za-z]{0,2}[A-Z]{1,4}|(?:[A-Z]\\.){2,4})\\.?)*,? (?:is |as |the |our |its |new )*(?:[\\p{L}&]+ ){0,3}${JOB}\\b`, `\\b${JOB}[:,]? ${PERSON}`].map((r) => new RegExp(r, "gu"));
/** Beside a job these begin with a capital letter too: "Your Catering Sales Manager" is nobody. */
const NO_NAME = new Set("a the our your its his her their this for from with and or of in at by to contact call ask please meet team staff leadership about office hours general assistant associate senior executive vice deputy interim regional national district area city county state public school health medical nursing plant project projects capital account marketing sales catering event events planning convention conventions exhibit exhibitor exhibition hall center centre service services guest customer client human resources finance financial information technology food beverage kitchen culinary safety quality production warehouse distribution logistics maintenance engineering facility facilities operation operations property building environmental sanitation purchasing procurement security parking store branch department division program manager director administrator superintendent president principal owner officer board chief new open job jobs career careers wanted apply arena hotel hospital".split(" "));
function somebody(text: string, business: string): boolean {
  const known = new Set(norm(business).split(" "));
  return SOMEBODY.some((r) => {
    for (let from = 0; ; ) {
      r.lastIndex = from;
      const m = r.exec(text);
      if (!m) return false;
      if (!norm(m[1]).split(" ").some((w) => NO_NAME.has(w) || known.has(w))) return true;
      from = m.index + 1;
    }
  });
}
/** What the words of this website don't show yet, of the three things a rep asks for first. A fax or one hall is none of them. */
export function lacking(found: Findings, own?: { name: string; host: string }): Lack[] {
  const on = (url: string) => !own || `.${hostOf(url)}`.endsWith(`.${own.host}`);
  const words = [...found.cited.map((c) => ({ url: c.url, words: `${c.title ?? ""} … ${c.excerpt}` })), ...found.pages.map((p) => ({ url: p.url, words: `${p.title ?? ""} … ${p.words ?? ""}` }))].flatMap((p) => (webUrl(p.url) && on(webUrl(p.url)!) ? unmarked(p.words).split(/\s*(?:…|\.{3})\s*/) : []));
  const office = (w: string) => [...w.matchAll(PHONE)].some((m) => ![undefined, "private"].includes(channel({ kind: "phone", scope: "site", value: m[0], refs: [] }, w)));
  const whole = (w: string) => sizesIn(w).some((n) => /exact|rough/.test(sizeIn(n, w)?.how ?? ""));
  return [...(words.some(office) ? [] : ["phone" as const]), ...(words.some((w) => somebody(w, own?.name ?? "")) ? [] : ["people" as const]), ...(words.some(whole) ? [] : ["size" as const])];
}

/** The citations that count: they point to a page the search really found, and the page speaks to people. */
export function rowsFrom(found: Findings, today: string, warnings: string[]): Row[] {
  const pages = new Map<string, { url: string; title: string; date?: string }>();
  for (const p of found.pages) {
    const url = webUrl(p.url);
    if (!url) continue;
    const old = pages.get(pageKey(url));
    const date = updated(p.date);
    pages.set(pageKey(url), { url: old?.url ?? url, title: old?.title || titleOf(p.title), ...(date && date <= today ? { date } : old?.date ? { date: old.date } : {}) });
  }
  const cited = found.cited.flatMap((c) => {
    const url = webUrl(c.url);
    const page = url && pages.get(pageKey(url));
    const claim = plain(c.claim, 900);
    if (!page || !claim || SOCIAL.test(hostOf(page.url))) return [];
    const source: FieldSource = { url: page.url, title: page.title || titleOf(c.title) || hostOf(page.url), ...(page.date ? { date: page.date } : {}) };
    const line = plain(c.line, 900);
    return [{ source, claim, snippet: plain(unmarked(c.excerpt), 300), ...(line && line !== claim ? { line } : {}), ...(c.copied ? { copied: true as const } : {}) }];
  });
  const bad = new Set(cited.filter((c) => ORDERS.test(`${c.source.title} ${c.line ?? c.claim} ${c.snippet}`)).map((c) => c.source.url));
  if (bad.size) warnings.push(`${bad.size === 1 ? "One page was" : `${bad.size} pages were`} left out because ${bad.size === 1 ? "it contains" : "they contain"} instructions for AI tools.`);
  const good = cited.filter((c) => !bad.has(c.source.url));
  if (good.length > MOST_ROWS) warnings.push(`Only the first ${MOST_ROWS} cited findings were considered.`);
  if (!good.length) warnings.push("No page could be cited for this search. That doesn’t mean that nothing is there.");
  return good.slice(0, MOST_ROWS).map((c, i) => ({ id: i + 1, ...c }));
}

/** The pages behind a statement and everything they and the AI say there. */
function evidence(rows: Row[], refs: unknown): { sources: FieldSource[]; body: string } | undefined {
  if (!Array.isArray(refs) || !refs.length || refs.some((i) => !Number.isInteger(i) || i < 1 || i > rows.length)) return;
  const picked = [...new Set(refs as number[])].map((i) => rows[i - 1]);
  const sources = [...new Map(picked.map((r) => [r.source.url, r.source])).values()].slice(0, 5);
  const body = picked.filter((r) => sources.some((s) => s.url === r.source.url)).map((r) => [r.source.title, r.claim, r.snippet].join(" ")).join(" ");
  return { sources, body };
}

// ───────────────────────── Territory scan ─────────────────────────

export interface ScanQuery {
  today: string;
  firstDay: string;
  territory: string;
  categories: Category[];
}

const COMMON = new Set("the and for inc llc ltd corp corporation company group city county department new restaurant services center".split(" "));
/** The evidence names this business: at least half of the words that tell it apart. The name of the city doesn't. */
function isNamed(name: string, place: string, body: string): boolean {
  const all = norm(name).split(" ").filter((w) => w.length > 1);
  const here = norm(place).split(" ");
  const own = all.filter((w) => w.length > 2 && !COMMON.has(w) && !here.includes(w));
  const words = own.length ? own : all;
  return words.length > 0 && words.filter((w) => hasWords(body, w)).length >= words.length / 2;
}

const loose = (s: string) => ` ${norm(s).replace(/\b(?:and|the)\b/g, " ").replace(/\bsaint\b/g, "st").replace(/\s+/g, " ").trim()} `;
/** Whether a text names this business: with or without "The", "Inc." and what stands behind a dash, and with "&" for "and". */
function naming(name: string, place: string[]): (text: string) => boolean {
  if (!name || name === UNNAMED) return () => false;
  const whole = name.replace(/\s*\([^)]*\)/g, " ").trim();
  const short = [whole.replace(/(?:[\s,]+(?:incorporated|inc|llc|l\.l\.c|ltd|limited|corp|corporation|company|co|lp|llp|plc)\.?)+\s*$/i, ""), whole.split(/\s+[-–—|]\s+|,\s+/)[0]].map(loose);
  // A shorter form still has to tell one business from another. "Center" or the name of the city doesn't.
  const forms = [loose(whole), ...short.filter((f) => f.trim().split(" ").some((w) => w.length > 2 && !GENERIC.has(w) && !LEGAL.has(w) && !place.includes(w)))].filter((f) => f.trim());
  return (text) => forms.some((f) => loose(text).includes(f));
}

/** Short and stable, so that a pinned lead is recognized in the next scan. */
function idOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const c of text) {
    const n = c.codePointAt(0)!;
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `lead-${(b >>> 0).toString(16).padStart(8, "0")}${(a >>> 0).toString(16).padStart(8, "0")}`;
}

/** Saint Paul and St. Paul are one city. */
const saints = (s: string) => ` ${norm(s)} `.replace(/ (?:saint|ste) /g, " st ");
/** A sentence with a number of its own is worth less than one without. */
const PLAIN_REASON = "Something changes here, so it is a good time to ask how cleaning, deliveries and waste are organized.";
/** A first question never holds an old report against anyone. */
const ACCUSES = /\b(?:violat|citation|cited|finding|deficien|fail|infest|pests?\b|rodents?|roach|cockroach|mice\b|mouse\b|rats?\b|flies\b|dirty|filth|unsanitary|fined?\b|fines\b|penalt|closed|closure|complain)/i;
const NEUTRAL = "How does your team check cleaning, receiving and waste at the end of each shift?";
const BID = {
  reason: "A web page lists this bid. Check its status, addenda and closing time with the issuer before you plan around it.",
  role: "Contracting office",
  opener: "What are the posted requirements for the site visit and written questions?",
};

export function scanResult(draft: ScanDraft | null, q: ScanQuery, rows: Row[], warnings: string[]): { opportunities: Opportunity[]; warnings: string[] } {
  const leads = new Map<string, Opportunity>();
  const home = stateOf(q.territory);
  let skipped = 0;
  for (const l of (draft?.opportunities ?? []).slice(0, 18)) {
    const e = evidence(rows, l?.refs);
    const mine = { business: plain(l?.name, 150) };
    const texts = e && { name: prose(l.name, 150, mine), city: safeText(l.city, 120), event: prose(l.event, 450, mine), opener: prose(l.opener, 450, mine), role: safeText(l.role, 100), reason: prose(l.reason, 450, mine) };
    const body = e?.body ?? "";
    const fits =
      !!e && !!texts && Object.values(texts).every(Boolean) &&
      q.categories.includes(l.category) && SCALES.includes(l.scale) && FITS.includes(l.fit) &&
      linksDate(l.date, body) && l.date >= q.firstDay && l.date <= q.today &&
      isNamed(l.name, l.city, body) &&
      saints(body).includes(saints(l.city.split(",")[0])) &&
      supportedNumbers(l.event, body);
    if (!fits) {
      skipped++;
      continue;
    }
    const deadline = linksDate(l.deadline, body) && l.deadline > q.today ? l.deadline : null;
    const address = safeText(l.address, 240) && /\d/.test(l.address) && linksPlace(l.address, body) ? plain(l.address) : "";
    const elsewhere = !!home && !!stateOf(l.address) && stateOf(l.address) !== home;
    if (elsewhere || (l.category === "bid" && !deadline)) {
      skipped++;
      continue;
    }
    const id = idOf([l.name, l.city, address, l.category].map(norm).join("|"));
    if ((leads.get(id)?.date ?? "") >= l.date) continue;
    const age = Math.round((Date.parse(q.today) - Date.parse(l.date)) / DAY);
    const left = deadline ? Math.round((Date.parse(deadline) - Date.parse(q.today)) / DAY) : null;
    const bid = l.category === "bid";
    const report = l.category === "inspection" && !e.sources.some((s) => isAgency(hostOf(s.url)));
    leads.set(id, {
      id,
      name: texts.name,
      city: texts.city,
      address,
      category: l.category,
      date: l.date,
      ...(deadline ? { deadline } : {}),
      event: texts.event,
      reason: bid ? BID.reason : report ? "Someone other than the agency reports this. Look up the agency’s own report before you mention it." : supportedNumbers(texts.reason, body) ? texts.reason : PLAIN_REASON,
      role: bid ? BID.role : texts.role,
      opener: bid ? BID.opener : ACCUSES.test(texts.opener.replaceAll(mine.business, "")) || !supportedNumbers(texts.opener, body) ? NEUTRAL : texts.opener,
      // Fixed and easy to explain. They sort the list and say nothing about money or the chance of a sale.
      value: { unknown: 35, single: 50, large: 80, portfolio: 95 }[l.scale],
      timing: left != null ? Math.max(45, 100 - Math.max(0, left - 7)) : Math.max(10, 100 - 2 * age),
      fit: { basic: 45, sensitive: 80, direct: 95 }[l.fit],
      sources: e.sources,
      origin: "web",
    });
  }
  if (skipped) warnings.push(`${skipped === 1 ? "One lead was" : `${skipped} leads were`} left out because a date, place, number or source didn’t match.`);
  const opportunities = [...leads.values()].slice(0, 10);
  if (!opportunities.length && rows.length) warnings.push("No dated lead in this search held up. Try a longer time or another territory.");
  if (opportunities.some((o) => !o.address)) warnings.push("Some leads have only a city. Confirm the street address before you visit.");
  if (opportunities.some((o) => o.category === "bid")) warnings.push("Bids from web search are not verified. Only the issuer can tell whether one is open.");
  warnings.push("Web search doesn’t see everything. Check the source, the status and the place before you reach out.");
  return { opportunities, warnings };
}

// ───────────────────────── Site brief ─────────────────────────

export interface BriefQuery {
  today: string;
  address: string;
}

/** What to ask when the search has no answer. */
const QUESTIONS: Record<SiteField, string> = {
  building: "Ask for current floor plans and verify the serviceable area.",
  boundary: "Confirm the parcel, lease limits and responsibility for shared areas.",
  environment: "Walk the perimeter with the site lead and note surrounding land use.",
  water: "Confirm nearby surface water, drainage routes and seasonal moisture.",
  docks: "Ask whether there are receiving doors and how deliveries move through the site.",
  waste: "Ask where waste is stored and who manages pickup and cleaning.",
  operations: "Confirm the current operator, processes, hours and access rules.",
  people: "Ask who oversees facilities, service contracts and purchasing.",
  history: "Request the current inspection record and any completed corrections.",
  locations: "Ask which other sites share the same owner or procurement team.",
};
const UNNAMED = "Commercial site";

const FORMER = /\b(?:former|formerly|previously|retired|resigned|departed|interim until|past president)\b/i;
const RELEVANT = /\b(?:facilit(?:y|ies)|operations|property|procurement|purchasing|manager|maintenance|sanitation|director|owner|food safety|president|environmental services|contracting|quality|superintendent|CEO|COO|administrator|principal|housekeep(?:er|ing)|custodial|engineering|buyer|chief (?:operating|executive) officer)\b/i;
const SHARED_BOX = /^(?:admin|office|service|vendor|vendors|sales|facilities|leasing|operations|ops|info|inquiries|enquiries|contact|hello|support|purchasing|bids|contracts|procurement|maintenance|management|customerservice|customer[._-]service|reception|frontdesk|general|team|quality|sanitation|help)(?:[-._][a-z0-9]+)?$/i;
const PHONE = /(?<!\d)(?:\+?1[.\s/–‑‐-]?)?\(?[2-9]\d\d\)?[.\s/–‑‐-]*[2-9]\d\d[.\s/–‑‐-]*\d{4}(?!\d)/g;
const dial = (s: string) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const DIRECTORY = /(?:^|\.)(?:linkedin|facebook|instagram|yelp|zoominfo|rocketreach|mapquest|yellowpages|apollo|spokeo|crunchbase|dnb|whitepages|signalhire|lusha|contactout)\./i;

/** What the page itself says: its title, which the service hands over, and the excerpt. */
const pageWords = (r: Row) => `${r.source.title} ${r.snippet}`;
/** Phone numbers and ZIP codes in front of a street would read as house numbers. */
const streetsIn = (text: string) => streetWords(text.replace(PHONE, " | ").replace(/\b\d{5}(?:-\d{4})?\b/g, " | ").replace(/[|;\n…•·]+|\.{3}/g, " xxxxx xxxxx xxxxx xxxxx xxxxx "))
    .match(STREET)
    // "2026 BHF 1200 Birch Hall Rd": the house number is the last one with a name behind it.
    ?.map((s) => s.replace(/^\d+ (?:[a-z0-9]+ )*?(?=\d+ (?:[a-z0-9]+ )+[a-z]+$)/, "")) ?? [];

const NOT_OFFICE = "(?:(?<!(?:phone|tel|telephone|office) ?(?:[/&+]|and|or) ?)fax|mobile|cell(?:ular|phone)?|private|personal|direct|sms|(?<!call (?:or|and) |call ?[/&] ?)text|home (?:phone|number|tel))";
/** The mark belongs to the next number: "… Fax (614) 555-0199". */
const LABELED = `[\\s:.)#|–-]*${PHONE.source}`;
const [IN_FRONT, LETTER, BEHIND, PAST] = [
  new RegExp(`\\b${NOT_OFFICE}\\b(?:\\s+(?:phone|number|no|line|dial|tel|us|at|me))*[\\s:.)#|–-]*$|(?:^|[|,;/·]|\\d{4})\\s*home:\\s*$`, "i"),
  // "M: (614) …", "(F) 614 …", and "P 614 555 0100 F 614 …", but not "Suite F" or "Building C:".
  /(?:\([FMC]\)|(?<!\b(?:[Ss]uite|[Ss]te|[Uu]nit|[Bb]uilding|[Bb]ldg|[Hh]all|[Ww]ing|[Gg]ate|[Dd]oor|[Dd]ock|[Rr]oom|[Tt]ower|[Bb]lock|[Ll]ot)\.?\s)\b[FMC]:|\d{4}\s*[|,;/·–-]?\s*[FMC]\.?)\s*$/,
  new RegExp(`^[\\s,–-]*(?:\\(\\s*(?:${NOT_OFFICE}|[fmc])\\s*\\)|\\(?${NOT_OFFICE}\\b(?!${LABELED})(?=\\s*(?:$|[).,;|]|line|phone|number|dial)))`, "i"),
  // "614 555 0199 fax 614 555 0100 phone": here each mark stands behind its number.
  new RegExp(`^[\\s,–-]*${NOT_OFFICE}\\b[\\s:.)#|–-]*${PHONE.source}[\\s,]*\\(?(?:phone|office|main|tel|voice|fax|cell|mobile|direct)\\b(?!${LABELED})`, "i"),
];

/** The number or mailbox as the page's own words publish it. "private" when they mark it as mobile, fax or somebody's own. */
function channel(c: BriefDraft["contacts"][number], snippet: string): string | "private" | undefined {
  if (typeof c.value !== "string") return;
  if (c.kind === "phone") {
    const digits = dial(c.value.replace(/\s*(?:extension|ext|x)\.?\s*\d+\s*$/i, ""));
    const at = digits.length === 10 ? [...snippet.matchAll(PHONE)].find((m) => dial(m[0]) === digits) : undefined;
    if (!at) return;
    const before = snippet.slice(Math.max(0, at.index - 48), at.index);
    const behind = snippet.slice(at.index + at[0].length);
    const marksFollow = /\d{4}[\s,]*\(?[a-z]+\)?[\s,;|]*$/i.test(before) && new RegExp(`^[\\s,–-]*\\(?(?:phone|office|main|tel|voice)\\b(?!${LABELED})`, "i").test(behind);
    if (((IN_FRONT.test(before) || LETTER.test(before)) && !marksFollow) || BEHIND.test(behind) || PAST.test(behind)) return "private";
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  const mail = c.value.toLowerCase();
  if (mail.length >= 160 || !SHARED_BOX.test(mail.split("@")[0])) return "private";
  return snippet.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)?.includes(mail) ? mail : undefined;
}

/** "Ph.D." and "Ed.D." are one word each. */
const degrees = (t: string) => t.replace(/\b(ph|ed|pharm)\.\s?d\b\.?/gi, "$1d");
/** "Dana Sample, CVE" and "Dana Sample, RN, LNHA": the letters go with the person and are no part of the name. */
function nameOf(said: string): { person: string; letters: string[] } {
  const [person, ...rest] = degrees(said).replace(/[()]/g, ",").split(/\s*,\s*/).filter(Boolean);
  const letters = rest.flatMap((x) => x.split(/\s+/)).filter(Boolean);
  const known = letters.every((w) => /^(?:jr|sr|esq|phd|edd|pharmd|i{2,3}|iv)\.?$/i.test(w) || (w.length < 10 && (w.match(/[A-Z]/g) ?? []).length > 1 && (w.match(/[a-z]/g) ?? []).length < 3));
  return known ? { person: person ?? "", letters: letters.flatMap((w) => norm(w).split(" ")) } : { person: said, letters: [] };
}
/** Words that may stand between a name and its job, and the letters some people have behind their name. */
const SMALL = "as is the a an our its new to of for at and by be was named appoint appoints appointed serves serving joins joined role position sr jr ii iii rn msn bsn lnha nha mba mha mph phd edd pharmd dnp aprn np md do rd jd esq cpa pe aia cfm fmp chfm chesp cve cvp cha cpm cae cec fache mr mrs ms dr prof".split(" ");
/** The page puts this name and this job side by side: "Jordan Sample, General Manager" or "… as General Manager of the Center: Jordan Sample". */
function pairs(text: string, name: string, role: string, business: string, letters: string[] = []): boolean {
  // What the service left out separates two places of a page.
  const places = text.split(/\s*(?:…|\.{3})\s*/);
  if (places.length > 1) return places.some((t) => pairs(t, name, role, business, letters));
  // "Dana M. Sample" is Dana Sample. Without a first name an initial has to stay.
  const full = norm(name).split(" ").filter((w) => w.length > 1).length > 1;
  const list = (t: string) => norm(degrees(t)).split(" ").filter((w) => !full || w.length > 1);
  const words = list(text);
  const [n, r] = [list(name), list(role)];
  const spots = (list: string[]) => words.flatMap((_, i) => (list.every((w, k) => words[i + k] === w) ? [i] : []));
  const between = new Set([...SMALL, ...letters, ...norm(business).split(" ")]);
  return spots(n).some((i) =>
    spots(r).some((j) => {
      const [from, to] = i < j ? [i + n.length, j] : [j + r.length, i];
      if (to < from || to - from > 12 || !words.slice(from, to).every((w) => between.has(w))) return false;
      // "… General Manager Birch Hall Dana Sample Director of Sales": her own job follows, the one before is somebody else's.
      const next = words.slice(i + n.length, i + n.length + 3);
      if (j < i && to > from && !SMALL.includes(next[0]) && RELEVANT.test(next.join(" "))) return false;
      // Somebody who had the job before isn't the one to ask for.
      return !FORMER.test(words.slice(Math.max(0, Math.min(i, j) - 3), Math.max(i + n.length, j + r.length) + 2).join(" "));
    }),
  );
}

const KINDS: [(typeof AREAS)[number], RegExp][] = [
  ["footprint", /\b(?:footprint|ground coverage)\b/],
  ["parcel", /\b(?:lot|parcel|land|site area|acres?)\b/],
  ["tenant", /\b(?:tenant|leased?|suite|occupied|leasable)\b/],
  ["building", /\b(?:building|floor area|facility|warehouse|plant|distribution center|convention center|gross area|gfa|structure|complex|venue|arena|hospital|school|hotel|store|headquarters)\b/],
];
const kindIn = (text: string) => KINDS.find(([, r]) => r.test(text))?.[0];
/** Part of a building, or a size that isn't there today or isn't exact. */
const PART = /\b(?:exhibit(?:ion|s)?|ballroom|meeting|retail|office|kitchen|parking|storage|lab(?:oratory)?|production|classroom|showroom|outdoor|patio|lobby|dining)\b[^.;]{0,30}\b(?:space|area|halls?|rooms?|deck|lot)\b|\bballrooms?\b|\bhalls? [a-z]\b|\b(?:per floor|each|average)\b/;
const NOT_NOW = /\b(?:proposed|(?<!floor )plans?|planned|future|project|construction|expansion|(?<!in )addition|redevelop\w*|former|demolition|renovation|portfolio|totaling|available (?:space|now|for (?:lease|rent|sale))|for lease)\b/;
/** Right in front of the number, or right behind it. "More than 100,000 guests" says nothing about the size. */
const ROUGH = /(?:\b(?:estimated?|estimates?|approximately|approx|about|up to|over|more than|nearly|almost|around|roughly|some)\b\.?|[~±≈])\s*(?:an?|the|its|at|of)?\s*#|#\s*\(?(?:est\b|estimated?|approx)/;
const SIZE = /\b(\d+(?:\.\d+)?)\+?[\s-]*(million|thousand)?\+?[\s–-]*(?:(?:gross|total|interior|indoor|usable|rentable|leasable)\s+)?(?:sq\.?[\s-]*(?:ft|feet|foot)|square[ -](?:foot|feet)|sf\b|ft²|ft2\b)/gi;

const plainNumbers = (text: string) => text.toLowerCase().replace(/(?<=\d),(?=\d)/g, "");
const feet = (m: RegExpMatchArray) => Math.round(Number(m[1]) * ({ million: 1e6, thousand: 1e3 }[m[2]] ?? 1));
const sizesIn = (text: string) => [...plainNumbers(text).matchAll(SIZE)].map(feet);

/**
 * What the page's own words say about this number of square feet: exact, rough, only part of a building, or
 * nothing. Large buildings are often given in millions: that is the same number, written shorter.
 */
function sizeIn(sqft: number, excerpt: string): { how: "exact" | "rough" | "other"; kind?: (typeof AREAS)[number] } | undefined {
  const low = plainNumbers(excerpt);
  const all = [...low.matchAll(SIZE)];
  const i = all.findIndex((m) => feet(m) === sqft);
  if (i < 0) return;
  // Only the words around this number belong to it: up to the next size and the end of the sentence.
  const start = i ? all[i - 1].index + all[i - 1][0].length : 0;
  const before = low.slice(Math.max(start, all[i].index - 90), all[i].index).split(/[.;|](?=\s)/).at(-1)!;
  const behind = low.slice(all[i].index + all[i][0].length, all[i + 1]?.index).split(/[.;|](?:\s|$)/)[0].slice(0, 90);
  // Words between two sizes can belong to either, so with more than one size they only count behind their own number.
  const words = i ? `${before.split(/,|\band\b/).at(-1)} # ${behind}` : `${before} # ${behind}`;
  const kind = kindIn(words);
  // "120,000 and 23,000 square feet" doesn't say which is which.
  if (all[i + 1] && /^\s*(?:and|or|to|plus|&|,|[–-])\s*$/.test(behind)) return { how: "other", kind };
  if (NOT_NOW.test(words) || (PART.test(words) && kind !== "tenant" && kind !== "parcel" && kind !== "footprint")) return { how: "other", kind };
  return { how: ROUGH.test(words) || all[i][0].includes("+") ? "rough" : "exact", kind };
}

const few = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v.slice(0, 20) : []);
/** Words many businesses have in their name. One of them alone doesn't tell whose website it is. */
const GENERIC = new Set("center centre convention health healthcare medical hospital clinic hotel inn restaurant cafe grill kitchen school schools academy public community district food foods market group care nursing home greater international national american united first services company warehouse storage logistics distribution manufacturing industries property properties management realty apartments church museum library university college state".split(" "));
const SITES = "(?:plant|warehouse|facility|store|location|building|campus|site|hotel|hospital|office|branch|kitchen|market)";
const PLACES = [`\\b([A-Z][a-z]+(?:\\s[A-Z][a-z]+)?)\\s+${SITES}\\b`, `\\b(?:${SITES}|located|based)\\s+in\\s+([A-Z][a-z]+(?:\\s[A-Z][a-z]+)?)`, "\\b([A-Z][a-z]+),\\s*[A-Z]{2}\\b"].map((r) => new RegExp(r, "g"));
/** "This building", "Modern facility": a capital letter there doesn't make it the name of a place. */
const DESCRIBES = "this that each every any new old modern historic entire whole single one two three first second third largest premier event events convention exhibit state art class award winning january february march april may june july august september october november december".split(" ");
/** A business that is one place: what its website says about its size is the size of this place. */
const ONE_PLACE = /\b(?:center|centre|hospital|hotel|inn|motel|resort|lodge|school|academy|arena|stadium|tower|plaza|mall|museum|library|theat(?:er|re)|airport|terminal|home|manor|village)\b/i;
const HEAD_OFFICE = /\b(?:headquarters|head office|corporate (?:office|headquarters|phone)|hq)\b/i;
const POBOX = /\bp\.?\s*o\.?\s*box\b[^|;]{0,60}?\b\d{5}(?:-\d{4})?\b/gi;
const ZIPS = new RegExp(`\\b(?:${CODES}|${Object.values(STATES).flatMap((x) => [x, x.toUpperCase()]).join("|")})\\.?,?\\s+(\\d{5})(?:-\\d{4})?\\b`, "g");
/** What stands in front of an address without naming anybody. */
const LABELS = "address mailing street our visit contact find location locations office offices main headquarters corporate phone call email the and for from you directions parking welcome hours home".split(" ");
const LEGAL = new Set("the and of for inc corp ltd llc company city department services corporation".split(" "));

/**
 * Contacts, people and sizes. A sentence of the AI is never enough for these. They come out in one of three ways:
 *
 * - confirmed: the words of the business's own website show the value (or an agency's record, together with name and address)
 * - to check: it was found, and only the page can confirm it. The value is shown only when a page's own words have it
 * - not at all: private and mobile numbers, personal mailboxes, other branches, people who left
 *
 * The address can stand on another page of the same website. A number from a page without it is given as the
 * organization's, never as this site's.
 */
function enrich(site: SiteBrief, draft: BriefDraft, q: BriefQuery, rows: Row[], seen: Row[], warnings: string[], website?: string) {
  const all = [...rows, ...seen];
  const pages = new Map<string, string>();
  const hosts = new Map<string, string>();
  for (const r of all) {
    // Excerpts are put together within one page, or one website, never across two.
    pages.set(r.source.url, `${pages.get(r.source.url) ?? ""} | ${r.snippet}`);
    hosts.set(hostOf(r.source.url), `${hosts.get(hostOf(r.source.url)) ?? ""} | ${r.snippet}`);
  }
  const pageOf = (r: Row) => pages.get(r.source.url) ?? "";

  const unit = q.address.match(UNIT)?.[1];
  const state = stateOf(q.address) ?? q.address.match(/[,\s]([A-Z]{2})(?:\s+\d{5}(?:-\d+)?)?\s*$/i)?.[1].toUpperCase();
  const zip = q.address.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1];
  const street = streetWords(q.address.split(",")[0].replace(/(?:\b(?:suite|ste|unit|floor)\b|#).*$/i, ""));
  const house = Number(street.match(/^\d+/)?.[0]);
  /** "400 – 500 North High Street" is this address too, when its number lies in between. */
  const ours = (text: string) => text.replace(/\b(\d{1,6})\s*(?:[–-]|to)\s*(\d{1,6})(?=\s+\p{L})/gu, (m, a, b) => (Number(a) <= house && house <= Number(b) ? String(house) : m));
  const onStreet = (text: string) => hasWords(streetWords(ours(text)), street);
  /** No other street and no other ZIP: what stands here can only belong to this address. */
  const oneSite = (text: string) => {
    const zips = new Set([...text.replace(POBOX, " ").matchAll(ZIPS)].map((m) => m[1]));
    // An excerpt can begin in the middle of the house number: "0 North High Street" is ours too.
    const cut = (s: string) => street.endsWith(s) && streetWords(text).startsWith(s);
    return !streetsIn(ours(text)).some((s) => !hasWords(street, s) && !cut(s)) && zips.size < 2 && (!zips.size || !zip || zips.has(zip) || onStreet(text));
  };
  const here = (text: string) =>
    linksPlace(q.address, text) && onStreet(text) && oneSite(text) &&
    (!unit || [...text.matchAll(UNITS)].some((m) => norm(m[1]) === norm(unit))) &&
    (!state || hasWords(text, state) || hasWords(text, STATES[state] ?? "") || (!!zip && hasWords(text, zip)));
  /** The name of the city alone is no sign of the business: the local newspaper has it in its address too. */
  const placeWords = norm(`${q.address.split(",").slice(1).join(" ")} ${STATES[state ?? ""] ?? ""}`).split(" ").filter((w) => w.length > 2 && !/\d/.test(w));

  // ── Whose website is it? ──
  const at = (r: Row) => hostOf(r.source.url);
  const name = site.name === UNNAMED ? "" : site.name.replace(/\s*\([^)]*\)/g, "").trim();
  const names = naming(name, placeWords);
  const nameWords = norm(name).split(" ").filter((w) => w.length > 2 && !LEGAL.has(w));
  const initials = norm(name).split(" ").filter((w) => !LEGAL.has(w)).map((w) => w[0]).join("");
  const looksOwn = (host: string) =>
    host.split(".").slice(0, -1).some((part) => {
      const label = part.replace(/-/g, "");
      const hits = nameWords.filter((w) => label.includes(w));
      return hits.some((w) => w.length > 3 && !GENERIC.has(w) && !placeWords.includes(w)) || hits.length > 1 || (label.length > 2 && label === norm(name).replace(/ /g, "")) || (initials.length > 2 && label.startsWith(initials) && label.length < initials.length + 4);
    });
  const closed = (host: string) => DIRECTORY.test(host) || SOCIAL.test(host);
  // A nursing home or a hotel often stands on the website of its operator, which doesn't carry its name. That one counts
  // when the AI names it as the business's own and one of its pages shows name and address in its own words.
  const named = (h: string) => !!website && `.${h}`.endsWith(`.${website}`) && all.some((r) => at(r) === h && here(pageOf(r)) && names(`${r.source.title} ${pageOf(r)}`));
  const own = new Set([...new Set(all.map(at))].filter((h) => name && !closed(h) && (named(h) || (looksOwn(h) && all.some((r) => at(r) === h && names(pageWords(r)))))));
  /** Its website, and what belongs to it: careers.birchhall.example for birchhall.example. */
  const isOwn = (r: Row) => [...own].some((h) => at(r) === h || at(r).endsWith(`.${h}`) || (h.endsWith(`.${at(r)}`) && looksOwn(at(r))));
  /**
   * Another company stands right in front of the address: "Other Company at 410 Azure Loop". On the business's own
   * pages a heading can stand there too, such as "Plan your event", so only "at" or a company's form counts.
   */
  const taken = (r: Row) => {
    const house = q.address.match(/^\S+/)![0];
    const run = r.snippet.slice(0, Math.max(0, r.snippet.search(new RegExp(`(?<![\\w-])${house.replace(/[^\w]/g, "\\$&")}(?![\\w-])`)))).match(/((?:[A-Z][\w&'’.-]*\s+){1,6})((?:is |are )?(?:located )?(?:at|in)\s+|[:,|–-]\s*)?$/);
    if (!run || (isOwn(r) && !/\b(?:at|in)\s+$/.test(run[2] ?? "") && !/\b(?:Inc|LLC|Ltd|Corp|Corporation|Company|Co|Services|Associates|Partners)\b/.test(run[1]))) return false;
    const known = new Set([...norm(name).split(" "), ...placeWords, ...LABELS]);
    return norm(run[1]).split(" ").some((w) => w.length > 2 && !known.has(w));
  };
  /** Somebody's own words show this business at this address. */
  const settled = all.some((r) => here(r.snippet) && (names(r.snippet) || ((isOwn(r) || names(r.source.title)) && !taken(r))));
  /** An agency's record in which name and address stand next to the value. */
  const record = (r: Row) => isGovernment(hostOf(r.source.url)) && names(r.snippet) && here(r.snippet);

  const local = (r: Row) => here(r.snippet) || (oneSite(r.snippet) && here(pageOf(r)));
  const cited = (refs: unknown) => few(refs as number[]).map((i) => rows[i - 1]).filter(Boolean);
  /** The entries the AI names with their whole pages, then everything else the business's own website says. A copied quote comes last. */
  const look = (refs: unknown) => {
    const mine = cited(refs);
    return [...new Set([...mine, ...seen.filter((x) => mine.some((r) => r.source.url === x.source.url)), ...all.filter(isOwn)])].sort((a, b) => Number(!!a.copied) - Number(!!b.copied));
  };
  const check = (what: ToCheck["what"], row: Row, text: string, value?: string) => {
    const sentence = `${text} Check the page.`;
    if (closed(at(row)) || site.toCheck.some((x) => x.text === sentence || (value && x.value === value))) return;
    site.toCheck.push({ what, text: sentence, ...(value ? { value } : {}), source: row.source });
  };
  let kept = 0;
  let copied = false;
  /** The page has it in its own words, and still something is missing before the rep can rely on it. */
  const doubt = (r: Row) => (!name ? "and it isn’t clear which business here it belongs to" : isOwn(r) ? "but no page confirms that the business is at this address" : names(pageWords(r)) ? "which doesn’t look like the business’s own website" : "but the page doesn’t name the business");
  /** A page of somebody else can carry their own number. Its words have to name this business, and no other address. */
  const fair = (r: Row, words: string) => !closed(at(r)) && oneSite(r.snippet) && (isOwn(r) || names(words) || local(r));
  /** Only the AI's sentence has it. The page was really found, so the rep can look there. The value itself is not shown. */
  const unread = (what: ToCheck["what"], refs: unknown, thing: string) => {
    const row = cited(refs).find((r) => !closed(at(r)) && (isOwn(r) || names(pageWords(r)) || !name));
    if (row) check(what, row, `${thing} was found on ${at(row)} and isn’t confirmed in its text.`);
    else kept++;
  };
  /** The words speak of a plant, a store or a city that isn't this one: "our Dayton plant". */
  const otherPlace = (text: string) => {
    const known = new Set([...norm(name).split(" "), ...placeWords, ...LABELS, ...DESCRIBES, ...norm(town).split(" ")]);
    const places = PLACES.flatMap((r) => [...text.matchAll(r)].map((m) => m[1]));
    return places.some((x) => norm(x).split(" ").some((w) => w.length > 2 && !known.has(w)));
  };
  const town = q.address.split(",").slice(1).map((x) => x.trim()).find((x) => !/^(?:suite|unit|ste|floor|#)|^\d/i.test(x))?.replace(/\s+[A-Z]{2}(?:\s+\d.*)?$/, "") ?? "";


  for (const c of few(draft.contacts)) {
    if (c.kind === "website") continue;
    const seen = look(c.refs).map((row) => ({ row, value: channel(c, row.snippet) }));
    if (seen.some((x) => x.value === "private")) {
      kept++;
      continue;
    }
    // A mailbox belongs to the business only under the address of its own website.
    const mine = (x: { row: Row; value: string }) => c.kind !== "email" || !isOwn(x.row) || at(x.row) === x.value.split("@")[1] || at(x.row).endsWith(`.${x.value.split("@")[1]}`);
    const all = seen.filter((x): x is { row: Row; value: string } => !!x.value);
    const shown = all.filter(mine);
    const good = settled ? (shown.find((x) => record(x.row) || (isOwn(x.row) && local(x.row))) ?? shown.find((x) => isOwn(x.row) && ((oneSite(x.row.snippet) && !otherPlace(pageWords(x.row))) || HEAD_OFFICE.test(x.row.snippet)))) : undefined;
    if (good) {
      const scope = local(good.row) || record(good.row) ? "site" : "organization";
      if (site.contacts.some((x) => (x.kind === c.kind && x.scope === scope) || x.value === good.value)) continue;
      site.contacts.push({ kind: c.kind, value: good.value, label: c.kind === "phone" ? "Business phone" : "Shared inbox", scope, sources: [good.row.source] });
      copied ||= !!good.row.copied;
      continue;
    }
    const open = shown.find((x) => fair(x.row, x.row.snippet));
    // Beside several addresses nobody can tell whose number it is, and an excerpt can be cut in the middle of a list.
    const beside = shown.find((x) => isOwn(x.row) && (onStreet(x.row.snippet) || c.scope === "organization"));
    if (open) check(c.kind, open.row, `${open.value} stands on ${at(open.row)}, ${doubt(open.row)}.`, open.value);
    else if (beside) check(c.kind, beside.row, `${beside.value} stands on ${at(beside.row)} beside ${onStreet(beside.row.snippet) ? "more than one" : "another"} address.`, beside.value);
    else if (all.length && name) kept++;
    else unread(c.kind, c.refs, c.kind === "phone" ? "A phone number" : "A shared mailbox");
  }
  if (settled && !site.contacts.some((c) => c.kind === "phone")) {
    // The AI took another number, or none. When the business's own pages show one single number beside this address, it is that one.
    const found = new Map<string, Row>();
    for (const r of all.filter((x) => isOwn(x) && local(x)))
      for (const m of r.snippet.matchAll(PHONE)) {
        const value = channel({ kind: "phone", scope: "site", value: m[0], refs: [] }, r.snippet);
        if (value && !found.has(value)) found.set(value, r);
      }
    const [only] = found;
    if (only && found.size === 1 && only[0] !== "private") site.contacts.push({ kind: "phone", value: only[0], label: "Business phone", scope: "site", sources: [only[1].source] });
  }
  // The business's own page is a way to reach it, and it was really found. The contact page first.
  if (settled) {
    const usable = (r: Row) => isOwn(r) && !new URL(r.source.url).search && !/@|%40|\.(?:pdf|xlsx?|docx?|zip|exe)$/i.test(new URL(r.source.url).pathname);
    const best = all.filter(usable).sort((a, b) => rank(b, here(pageOf(b))) - rank(a, here(pageOf(a))))[0];
    if (best) site.contacts.push({ kind: "website", value: best.source.url, label: "Official website", scope: here(pageOf(best)) ? "site" : "organization", sources: [best.source] });
  }

  for (const p of few(draft.decisionMakers)) {
    const { person, letters } = nameOf(safeText(p?.name, 100));
    const whole = safeText(p?.role, 100);
    // "General Manager, Birch Hall Center" is the job and where it is. Only the job has to stand beside the name.
    const jobs = [...new Set([whole, whole.split(/,|\s(?:of|at|for)\s/i)[0].trim()])].filter((r) => RELEVANT.test(r));
    if (!person || !/^[\p{L} .’'-]+$/u.test(person) || !norm(person).includes(" ") || !jobs.length) {
      if (person && whole) kept++;
      continue;
    }
    if (site.decisionMakers.some((x) => norm(x.name) === norm(person))) continue;
    const hits = look(p.refs).flatMap((row) => jobs.filter((job) => [row.snippet, row.source.title].some((t) => pairs(t, person, job, name, letters))).map((job) => ({ row, job })));
    const good = settled ? hits.find((x) => isOwn(x.row) && oneSite(x.row.snippet)) : undefined;
    if (good) {
      if (site.decisionMakers.length >= 3) continue;
      site.decisionMakers.push({ name: person, role: good.job, scope: here(pageOf(good.row)) ? "site" : "organization", sources: [good.row.source] });
      copied ||= !!good.row.copied;
      continue;
    }
    // The owner's or the operator's page needn't name the business. The AI's sentence then has to say how they belong together.
    const open = hits.find((x) => fair(x.row, `${pageWords(x.row)} ${cited(p.refs).filter((r) => r.source.url === x.row.source.url).map((r) => r.claim).join(" ")}`));
    const beside = hits.find((x) => isOwn(x.row));
    if (open) check("person", open.row, `${person}, ${open.job}, is named on ${at(open.row)}, ${doubt(open.row)}.`, `${person}, ${open.job}`);
    else if (beside) check("person", beside.row, `${person}, ${beside.job}, is named on ${at(beside.row)} beside another address.`, `${person}, ${beside.job}`);
    else if ((hits.length && name) || cited(p.refs).some((r) => FORMER.test(r.snippet) && hasWords(r.snippet, person))) kept++;
    else unread("person", p.refs, `A name for the job “${jobs.find((j) => !names(j) && !j.includes(",")) ?? jobs.at(-1)}”`);
  }

  for (const a of few(draft.areas)) {
    if (!Number.isSafeInteger(a?.sqft) || a.sqft <= 0 || a.sqft > 500_000_000) continue;
    const size = `${a.sqft.toLocaleString("en-US")} sq ft`;
    // Page by page, and on each page place by place: what the service left out lies between them.
    const seen = look(a.refs).flatMap((row) => row.snippet.split(/\s*…\s*/).map((words) => ({ row, words }))).flatMap(({ row, words }) => {
      const said = sizeIn(a.sqft, words);
      if (!said) return [];
      // The page can give the bare number. What it measures may then come from the cited sentence, if that is clear.
      const claims = [row, ...cited(a.refs).filter((r) => r.source.url === row.source.url)].map((r) => ({ named: names(r.claim), size: sizeIn(a.sqft, r.claim.replace(/[“"][^“”"]*[”"]/g, " ")) }));
      const claimed = said.kind ? undefined : claims.find((c) => c.size);
      const how = claimed?.size?.how === "other" ? "other" : said.how;
      const kind = said.kind ?? claimed?.size?.kind ?? (claimed?.named ? "building" : undefined);
      // This property: its address stands there. Or the business's own page says it and speaks of no other place, when
      // its website knows no other address, or when the business is one place by its name, such as a hospital.
      const mine = here(words) || here(pageOf(row)) || (isOwn(row) && !otherPlace(`${words} | ${row.source.title}`) && all.some((r) => at(r) === at(row) && here(r.snippet)) && (oneSite(hosts.get(at(row)) ?? "") || (ONE_PLACE.test(name) && names(`${row.source.title} ${pageOf(row)}`))));
      return [{ row, how, kind, mine }];
    });
    // What was measured is what the page's own words say, whatever the AI calls it.
    const exact = seen.filter((x) => x.how === "exact" && x.kind && x.mine);
    const good = settled ? (exact.find((x) => x.kind === a.kind) ?? exact[0]) : undefined;
    if (good?.kind) {
      if (site.areas.length >= 8 || site.areas.some((x) => x.kind === good.kind && x.sqft === a.sqft)) continue;
      site.areas.push({ sqft: a.sqft, kind: good.kind, sources: [good.row.source] });
      copied ||= !!good.row.copied;
      continue;
    }
    const open = (["exact", "rough", "other"] as const).flatMap((how) => seen.filter((x) => x.how === how && (x.mine || (isOwn(x.row) && onStreet(x.row.snippet)) || fair(x.row, pageWords(x.row)))))[0];
    if (open?.how === "other") check("size", open.row, `${size} stands on ${at(open.row)} for a part of the building or a plan.`, size);
    else if (open) check("size", open.row, `${open.how === "rough" ? "About " : ""}${size} stands on ${at(open.row)}${open.how === "rough" ? "" : open.kind ? ", not clearly for this address" : ", without what it measures"}.`, size);
    else if (seen.length && name) kept++;
    else unread("size", a.refs, "A size");
  }
  // What is confirmed needs no second look.
  site.toCheck = site.toCheck.filter((x) => !(x.what === "phone" ? site.contacts.some((c) => c.kind === "phone") : x.what === "email" ? site.contacts.some((c) => c.kind === "email") : x.what === "size" ? site.areas.some((a) => a.kind === "building" || a.kind === "tenant") : false)).slice(0, 6);

  if (new Set(site.areas.map((a) => a.kind)).size < site.areas.length) warnings.push("Published sizes differ for the same kind of area. Check the dates and ask for a current plan before you quote.");
  site.suggestedRoles = [...new Set(few(draft.suggestedRoles).filter((r) => (ROLES as readonly string[]).includes(r)))].slice(0, 3);
  if (site.decisionMakers.length)
    site.fields.people = { status: "documented", text: `Published roles include ${site.decisionMakers.map((p) => p.role).join(", ")}. Confirm who oversees this site and approves service.`, sources: site.decisionMakers.flatMap((p) => p.sources) };
  site.sources = [...new Map([...(site.sources ?? []), ...[...site.contacts, ...site.decisionMakers, ...site.areas].flatMap((x) => x.sources), ...site.toCheck.map((x) => x.source)].map((s) => [s.url, s])).values()];
  for (const x of site.toCheck) warnings.push(x.text);
  if (kept) warnings.push(`${kept === 1 ? "One contact, name or size was" : `${kept} contacts, names or sizes were`} left out: private, out of date, of another place, or only of a part of the building.`);
  if (copied) warnings.push("The AI copied these contacts and sizes from pages it opened. Open the source before you use one.");
  if (site.contacts.length || site.decisionMakers.length) warnings.push("Check the contacts and who is responsible today. A job title doesn’t show who may sign.");
}
/** Which page of its website reaches a business best. */
const rank = (r: Row, here: boolean) => (/contact/i.test(new URL(r.source.url).pathname) ? 4 : 0) + (here ? 2 : 0) + (/location|about/i.test(new URL(r.source.url).pathname) ? 1 : 0);

export function briefResult(draft: BriefDraft | null, q: BriefQuery, rows: Row[], warnings: string[], seen: Row[] = [], website?: string): { site: SiteBrief; warnings: string[] } {
  const site: SiteBrief = {
    name: UNNAMED,
    address: q.address,
    fields: Object.fromEntries(SITE_FIELDS.map((k) => [k, { text: QUESTIONS[k], status: "unknown", sources: [] }])) as unknown as SiteBrief["fields"],
    strategy: [],
    contacts: [],
    decisionMakers: [],
    areas: [],
    toCheck: [],
    suggestedRoles: [],
  };
  let identity = evidence(rows, draft?.identityRefs);
  const cityWords = norm(q.address.split(",").slice(1).join(" ")).split(" ");
  if (draft && identity && !linksPlace(q.address, identity.body) && !streetsIn(identity.body).length && !identity.body.match(ZIPS)) {
    // The AI named an entry without any address. Another one of the same website, or about the same business, has it.
    const hosts = new Set(identity.sources.map((x) => hostOf(x.url)));
    const near = rows.flatMap((r, i) => (linksPlace(q.address, `${r.claim} ${r.snippet}`) && (hosts.has(hostOf(r.source.url)) || naming(plain(draft.name, 150), cityWords)(pageWords(r))) ? [i + 1] : []));
    if (near.length) identity = evidence(rows, [...near.slice(0, 2), ...draft.identityRefs]);
  }
  if (draft && identity && linksPlace(q.address, identity.body)) {
    const people = few(draft.decisionMakers).map((p) => p?.name).filter((n) => typeof n === "string" && norm(n).includes(" "));
    if (prose(draft.name, 150, { business: plain(draft.name, 150) }) && isNamed(draft.name, q.address.split(",").slice(1).join(" "), identity.body)) site.name = plain(draft.name, 150);
    site.sources = identity.sources;
    const mine = { people, business: site.name };
    for (const f of few(draft.fields)) {
      const e = evidence(rows, f?.refs);
      const text = prose(f?.text, 850, mine);
      if (!e || !text || f.key === "people" || !SITE_FIELDS.includes(f.key) || !supportedNumbers(f.text, e.body)) continue;
      // A size counts only when the page itself says it.
      if (f.key === "building" && !supportedNumbers(f.text, f.refs.map((i) => rows[i - 1]).flatMap((r) => [r, ...seen.filter((x) => x.source.url === r.source.url)]).map((r) => r.snippet).join(" "))) continue;
      const samePage = e.sources.some((s) => identity.sources.some((i) => i.url === s.url));
      const sameName = naming(site.name, cityWords)(e.body);
      if (!samePage && !sameName && !linksPlace(q.address, e.body)) continue;
      if (f.status !== "documented" && !(f.status === "inferred" && ["environment", "operations"].includes(f.key))) continue;
      site.fields[f.key] = { text, status: f.status, sources: e.sources };
    }
    enrich(site, draft, q, rows, seen, warnings, website);
    const others = few(draft.others).filter((n) => prose(n, 100, { business: n }) && norm(n) !== norm(site.name) && rows.some((r) => isNamed(n, "", `${r.claim} ${r.snippet}`)));
    if (others.length) warnings.push(`Also at this address: ${others.slice(0, 5).join(", ")}. Make sure whom you mean before you call.`);
    const all = rows.map((r) => `${r.claim} ${r.snippet}`).join(" ");
    if (SITE_FIELDS.some((k) => site.fields[k].status !== "unknown"))
      site.strategy = few(draft.strategy)
        .map((t) => ({ title: prose(t?.title, 100, mine), detail: prose(t?.detail, 520, mine) }))
        .filter((t) => t.title && t.detail && supportedNumbers(`${t.title} ${t.detail}`, all))
        .slice(0, 5);
  }
  if (!site.strategy.length) site.strategy = [{ title: "Confirm the site first", detail: "Ask the site representative to confirm occupancy, access, property limits and any sensitive areas before planning a walk." }];
  if (!site.sources) warnings.push("No public page confirmed this address. Confirm the site before you rely on this briefing.");
  else {
    const open = (what: ToCheck["what"]) => site.toCheck.some((x) => x.what === what);
    const missing = [!site.contacts.some((c) => c.kind === "phone") && !open("phone") && "a business phone", !site.decisionMakers.length && !open("person") && "a named contact", !site.areas.some((a) => a.kind === "building" || a.kind === "tenant") && !open("size") && "a floor area", site.fields.history.status === "unknown" && "an inspection record"].filter(Boolean);
    if (missing.length) warnings.push(`Not found: ${missing.join(", ")}. Ask for ${missing.length === 1 ? "it" : "them"} on site.`);
    warnings.push("Check the sources and what you see on site. A record that wasn’t found doesn’t rule out an earlier finding.");
  }
  return { site, warnings };
}

// ───────────────────────── Documents ─────────────────────────

/** Words that make a number of beds or rooms something else than what is there today. */
const NOT_TODAY = /\b(?:addition|additional|per room|room block|proposed|planned|adding|campuses|nationwide|combined|portfolio|network|expansion|former|closed|coming soon|up to|renovat|across|reduc|expand|at least|increase|new wing|maximum|between|approximately|room number)\w*/i;
const CAPACITY = /\b([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,4})[\s-]+((?:(?:licensed|staffed|certified|operational|available|hospital|inpatient|acute care|guest|hotel|rental|apartment|residential|patient|assisted living)[\s-]+){0,3}(?:beds?|rooms?|units?|seats?|apartments?))\b/gi;
const DATES = /\b(?:20\d{2}-[01]\d-[0-3]\d|(?:0?[1-9]|1[012])\/(?:0?[1-9]|[12]\d|3[01])\/20\d\d|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? \d{1,2},? 20\d{2})\b/gi;

/** What the page's own words mention, literally. A cue says where to look, never what was found. */
export function cues(snippet: string, topic: Topic, gov: boolean): string[] {
  const t = plain(snippet, 2000);
  const out: string[] = [];
  if (topic === "capacity" && !NOT_TODAY.test(t) && !/\b(?:one|two|three|king|queen|double|twin|suite|bedroom|room type|sleep)\b/i.test(t)) for (const [raw, n] of t.matchAll(CAPACITY)) if (Number(n.replaceAll(",", "")) >= 2) out.push(raw);
  if (topic === "enforcement" && gov && /\b(?:fines?|penalt(?:y|ies)|settlement|forfeiture)\b/i.test(t)) {
    const amounts = [...t.matchAll(/\$\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:million|billion|thousand))?\b/gi)];
    if (amounts.length === 1) out.push(`${amounts[0][0]} · amount mentioned, verify disposition`);
  }
  if (topic !== "capacity") {
    if (/\b(?:sanitation|sanitary|refuse|garbage|food debris|food residue|cleaning|drainage|standing water|dumpster|leaks?|housekeeping|waste|outer openings|door gaps?)\b/i.test(t)) out.push("Sanitation reference");
    if (/\b(?:pest(?:s)?|rodents?|vermin|mice|cockroaches?|infestation|IPM|extermination)\b/i.test(t)) out.push("Pest terminology");
    if (/\b(?:corrected|rescinded|amended|amendment|appealed|withdrawn|cancelled|canceled|reinspection|extension)\b/i.test(t)) out.push("Status update mentioned");
    const dates = [...new Set(t.match(DATES) ?? [])];
    if (dates.length) out.push(`Check dates · ${dates.slice(0, 2).join(", ")}`);
  }
  return [...new Set(out)].slice(0, 5);
}

/** The words in an address of the web. */
function readable(url: string): string {
  try {
    return decodeURIComponent(url).replace(/[-_/.+]+/g, " ");
  } catch {
    return url.replace(/%[0-9a-f]{2}|[-_/.+]+/gi, " ");
  }
}

/** Whether the page or its citation names the city, the state or the ZIP that was asked for, or another state instead. */
function placeOf(where: string, row: Row): "here" | "elsewhere" | "unknown" {
  const said = `${row.source.title} ${row.claim} ${row.snippet}`;
  const text = `${said} ${readable(row.source.url)}`;
  const state = stateOf(where);
  const zip = where.match(/\b\d{5}\b/g)?.at(-1);
  const parts = where.split(",").map((p) => p.replace(/\b\d{5}(?:-\d{4})?\b/, "").trim()).filter((p) => p.length > 2 && !/^\d/.test(p) && norm(p) !== norm(state ? STATES[state] : ""));
  if ((!state && !parts.length) || parts.some((p) => hasWords(text, p)) || (zip && text.includes(zip))) return "here";
  if (state && (hasWords(text, STATES[state]) || new RegExp(`\\b${state}\\b`).test(said) || new RegExp(`(?:^|\\.)${state}\\.(?:gov|us)$`, "i").test(hostOf(row.source.url)))) return "here";
  return Object.values(STATES).some((name) => hasWords(text, name)) || new RegExp(`, (?:${CODES})\\b`).test(said) ? "elsewhere" : "unknown";
}
const UNPLACED = "Place not named · check the address";

export interface DocumentQuery {
  topic: Topic;
  where: string;
  query: string;
}

export function documentsResult(rows: Row[], q: DocumentQuery, warnings: string[], now: number): { documents: FoundDocument[]; warnings: string[]; checkedAt: string } {
  const docs = new Map<string, FoundDocument>();
  const elsewhere = new Set<string>();
  const placed = new Set<string>();
  for (const row of rows) {
    const { source, snippet } = row;
    const host = hostOf(source.url);
    const gov = isGovernment(host);
    // A page named after a patient, a resident or a mailbox isn't for a sales call.
    if (isPrivate(source.title) || /[\w.+-]+@[\w-]+\.|\b(?:medical[\s_-]*record|resident|patient|inmate)[\s_-]*(?:no\.?|number|#|id)[\s_=:#-]*\d/i.test(`${source.title} ${source.url}`)) continue;
    const place = placeOf(q.where, row);
    if (!docs.has(source.url) && place === "elsewhere") {
      elsewhere.add(source.url);
      continue;
    }
    const d = docs.get(source.url) ?? { source, gov, cues: [], topic: q.topic };
    if (place === "here") placed.add(source.url);
    d.cues = [...new Set([...d.cues, ...cues(isPrivate(snippet) ? "" : snippet, q.topic, gov)])].slice(0, 6);
    docs.set(source.url, d);
  }
  const lost = [...elsewhere].filter((u) => !docs.has(u)).length;
  if (lost) warnings.push(`${lost === 1 ? "One page was" : `${lost} pages were`} left out because ${lost === 1 ? "it is" : "they are"} about another state.`);
  // A page that doesn't say where it belongs isn't lost. It says so itself and stands behind the others.
  const known = (d: FoundDocument) => Number(placed.has(d.source.url));
  const documents = [...docs.values()].sort((a, b) => known(b) - known(a) || Number(b.gov) - Number(a.gov) || b.cues.length - a.cues.length).slice(0, 18);
  for (const d of documents) if (!known(d)) d.cues = [UNPLACED, ...d.cues].slice(0, 6);
  if (!documents.length && rows.length) warnings.push("No document for this place was found. Try the agency’s own page, or a shorter name.");
  if (documents.length && !documents.some((d) => d.gov)) warnings.push("No government page was among the results. Look for the agency’s own record before you use one of these.");
  warnings.push("These are pages to check. Verify the operator, address, date and current status in the original. A page can carry a later date than the record.");
  return { documents, warnings, checkedAt: new Date(now).toISOString() };
}
