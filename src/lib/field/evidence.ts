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
  brief: { searches: 6, ms: 220_000 },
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
  suggestedRoles: string[];
  sources?: FieldSource[];
  lat?: number;
  lon?: number;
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
  const parts = address.split(",").map(norm).filter(Boolean);
  const words = (parts[0] ?? "").split(" ");
  const corpus = ` ${norm(body)} `;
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

const SHORT: Record<string, string> = { street: "st", road: "rd", boulevard: "blvd", drive: "dr", north: "n", south: "s", east: "e", west: "w", avenue: "ave", lane: "ln", court: "ct", parkway: "pkwy", highway: "hwy", place: "pl", circle: "cir", trail: "trl" };
const streetWords = (s: string) => norm(s).replace(/\b(?:street|road|boulevard|drive|north|south|east|west|avenue|lane|court|parkway|highway|place|circle|trail)\b/g, (w) => SHORT[w]);
const STREET = /\b\d{1,6}\s+(?:(?:n|s|e|w|nw|ne|sw|se) )?(?:[a-z0-9]+ ){1,4}(?:st|rd|blvd|dr|ave|ln|ct|pkwy|hwy|pl|cir|trl|loop|way)\b/g;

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
  /** Every page the search found or opened. */
  pages: { url: string; title?: string; date?: string }[];
  /** Every citation in the answer, in its order. `excerpt` holds the page's own words. */
  cited: { url: string; title?: string; claim: string; excerpt: string; line?: string; copied?: boolean }[];
}
export const MOST_ROWS = 60;

/** "December 27, 2026" or a plain date. Anything vaguer is no date. */
function updated(t: unknown): string | undefined {
  if (validDay(t)) return t;
  if (typeof t === "string" && /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(t) && Number.isFinite(Date.parse(`${t} UTC`))) return day(Date.parse(`${t} UTC`));
}

/** The citations that count: they point to a page the search really found, and the page speaks to people. */
export function rowsFrom(found: Findings, today: string, warnings: string[]): Row[] {
  const pages = new Map<string, { url: string; title: string; date?: string }>();
  for (const p of found.pages) {
    const url = webUrl(p.url);
    if (!url) continue;
    const old = pages.get(pageKey(url));
    const date = updated(p.date);
    pages.set(pageKey(url), { url: old?.url ?? url, title: old?.title || plain(p.title, 180), ...(date && date <= today ? { date } : old?.date ? { date: old.date } : {}) });
  }
  const cited = found.cited.flatMap((c) => {
    const url = webUrl(c.url);
    const page = url && pages.get(pageKey(url));
    const claim = plain(c.claim, 900);
    if (!page || !claim || SOCIAL.test(hostOf(page.url))) return [];
    const source: FieldSource = { url: page.url, title: page.title || plain(c.title, 180) || hostOf(page.url), ...(page.date ? { date: page.date } : {}) };
    const line = plain(c.line, 900);
    return [{ source, claim, snippet: plain(c.excerpt, 300), ...(line && line !== claim ? { line } : {}), ...(c.copied ? { copied: true as const } : {}) }];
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
const PHONE = /(?<!\d)(?:\+?1[.\s-]?)?\(?[2-9]\d\d\)?[.\s-]*[2-9]\d\d[.\s-]*\d{4}(?!\d)/g;
const dial = (s: string) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const DIRECTORY = /(?:^|\.)(?:linkedin|facebook|instagram|yelp|zoominfo|rocketreach|mapquest|yellowpages|apollo|spokeo|crunchbase|dnb|whitepages|signalhire|lusha|contactout)\./i;

/** The phone number, mailbox or page, if the page's own words publish it for the business. */
function channel(c: BriefDraft["contacts"][number], row: Row): string | undefined {
  if (c.kind === "website") {
    const u = new URL(row.source.url);
    return u.search || /@|%40|\.(?:pdf|xlsx?|docx?|zip|exe)$/i.test(u.pathname) ? undefined : u.href;
  }
  if (typeof c.value !== "string") return;
  if (c.kind === "phone") {
    if (!/^\+?[0-9(). -]{10,25}$/.test(c.value)) return;
    const digits = dial(c.value);
    const at = [...row.snippet.matchAll(PHONE)].find((m) => dial(m[0]) === digits);
    if (!at) return;
    const before = row.snippet.slice(Math.max(0, at.index - 24), at.index);
    const behind = row.snippet.slice(at.index + at[0].length);
    if (/\b(?:fax|mobile|cell|personal|direct|sms|text|home)\b/i.test(before) || /^\s*\(?(?:fax|mobile|cell|private|personal|direct)\b/i.test(behind)) return;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  const mail = c.value.toLowerCase();
  const [local, domain] = mail.split("@");
  const host = hostOf(row.source.url);
  if (mail.length >= 160 || !SHARED_BOX.test(local) || !domain || !(host === domain || host.endsWith(`.${domain}`))) return;
  return row.snippet.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)?.includes(mail) ? mail : undefined;
}

/** One size, in square feet, of exactly this kind, for a building that stands. Estimates, plans and expansions are no size. */
function areaHolds(a: BriefDraft["areas"][number], excerpt: string): boolean {
  if (!Number.isSafeInteger(a.sqft) || a.sqft <= 0 || a.sqft > 500_000_000) return false;
  const low = excerpt.toLowerCase().replace(/(?<=\d),(?=\d)/g, "");
  // Large buildings are often given in millions. That is the page's own number, only written shorter.
  const hits = [...low.matchAll(/\b(\d+(?:\.\d+)?)\s*(million|thousand)?\s*[-–]?\s*(?:sq\.?[\s-]*(?:ft|feet|foot)|square[ -](?:foot|feet)|sf\b|ft²)/gi)];
  if (hits.length !== 1 || Math.round(Number(hits[0][1]) * ({ million: 1e6, thousand: 1e3 }[hits[0][2]] ?? 1)) !== a.sqft) return false;
  if (/\b(?:proposed|plans?|planned|future|project|construction|expansion|addition|redevelop\w*|estimated?|approximately|approx|about|up to|over|more than|nearly|former|demolition|renovation|portfolio|totaling|available)\b|[~±]/i.test(low)) return false;
  const kind = /\b(?:footprint|ground coverage)\b/.test(low) ? "footprint" : /\b(?:lot|parcel|land|site area)\b/.test(low) ? "parcel" : /\b(?:tenant|leased?|suite|occupied|leasable)\b/.test(low) ? "tenant" : /\b(?:building|floor area|facility|warehouse|plant|distribution center|gross area|gfa|structure)\b/.test(low) ? "building" : "";
  return a.kind === kind;
}

const few = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v.slice(0, 20) : []);

/**
 * Contacts, people and sizes. A sentence of the AI is never enough for these: the page's own words have to
 * show the value, on a page that is about this address or belongs to the business that is there.
 */
function enrich(site: SiteBrief, draft: BriefDraft, q: BriefQuery, rows: Row[], warnings: string[]) {
  const picks = (refs: unknown) => few(refs as number[]).map((i) => rows[i - 1]).filter((r) => r?.snippet);
  // Excerpts are put together within one page only, never across two.
  const pages = new Map<string, string>();
  for (const r of rows) pages.set(r.source.url, `${pages.get(r.source.url) ?? ""} ${r.snippet}`.trim());
  const pageOf = (r: Row) => pages.get(r.source.url) ?? "";

  const unit = q.address.match(UNIT)?.[1];
  const state = q.address.match(/[,\s]([A-Z]{2})(?:\s+\d{5}(?:-\d+)?)?\s*$/i)?.[1].toUpperCase();
  const street = streetWords(q.address.split(",")[0].replace(/(?:\b(?:suite|ste|unit|floor)\b|#).*$/i, ""));
  const oneSite = (text: string) => !(streetWords(text).match(STREET) ?? []).some((s) => !hasWords(street, s));
  const here = (text: string) =>
    linksPlace(q.address, text) && hasWords(streetWords(text), street) && oneSite(text) &&
    (!unit || [...text.matchAll(UNITS)].some((m) => norm(m[1]) === norm(unit))) &&
    (!state || hasWords(text, state) || hasWords(text, STATES[state] ?? ""));

  const claimed = few(draft.contacts).length + few(draft.decisionMakers).length + few(draft.areas).length;
  const identity = picks(draft.identityRefs).filter((r) => here(r.snippet));
  if (!identity.length) {
    if (claimed) warnings.push("Contacts and sizes were left out because no page confirms this exact address in its own words.");
    return;
  }
  const named = site.name !== UNNAMED && identity.some((r) => hasWords(r.snippet, site.name));
  const brand = norm(site.name).split(" ").filter((t) => !["the", "group", "inc", "corp", "ltd", "llc", "company", "city", "department", "services", "corporation"].includes(t));
  // The name of the city alone is no sign of the business: the local newspaper has it in its address too.
  const place = norm(`${q.address.split(",").slice(1).join(" ")} ${STATES[state ?? ""] ?? ""}`).split(" ");
  const telling = brand.filter((t) => t.length >= 4 && !place.includes(t));
  /** The business's own website. */
  const own = (row: Row) => {
    const host = hostOf(row.source.url);
    if (!named || DIRECTORY.test(host)) return false;
    const labels = host.split(".").slice(0, -1).map((t) => t.replace(/-/g, ""));
    return labels.some((l) => telling.some((t) => l.includes(t)) || (brand.join("").length >= 3 && l === brand.join(""))) && (hasWords(pageOf(row), site.name) || hasWords(row.source.title, site.name));
  };
  const holds = (x: { scope: string }, row: Row) => own(row) && (x.scope === "site" ? here(row.snippet) || (here(pageOf(row)) && oneSite(pageOf(row))) : x.scope === "organization" && !(streetWords(row.snippet).match(STREET) ?? []).length);

  let omitted = 0;
  let copied = false;
  for (const c of few(draft.contacts)) {
    const row = picks(c.refs).find((r) => holds(c, r) && channel(c, r));
    const value = row && channel(c, row);
    if (!row || !value) {
      omitted++;
      continue;
    }
    if (site.contacts.some((x) => (x.kind === c.kind && x.scope === c.scope) || x.value === value)) continue;
    site.contacts.push({ kind: c.kind, value, label: { phone: "Business phone", email: "Shared inbox", website: "Official website" }[c.kind], scope: c.scope, sources: [row.source] });
    copied ||= !!row.copied;
  }
  for (const p of few(draft.decisionMakers)) {
    const [name, role] = [safeText(p?.name, 100), safeText(p?.role, 100)];
    const real = name && role && /^[\p{L} .’'-]+$/u.test(name) && norm(name).includes(" ") && RELEVANT.test(role);
    const row = real ? picks(p.refs).find((r) => holds(p, r) && (hasWords(r.snippet, `${name} ${role}`) || hasWords(r.snippet, `${role} ${name}`)) && !FORMER.test(r.snippet)) : undefined;
    if (!row) {
      omitted++;
      continue;
    }
    if (site.decisionMakers.length >= 3 || site.decisionMakers.some((x) => norm(x.name) === norm(name))) continue;
    site.decisionMakers.push({ name, role, scope: p.scope, sources: [row.source] });
    copied ||= !!row.copied;
  }
  for (const a of few(draft.areas)) {
    const row = picks(a.refs).find((r) => (here(r.snippet) || here(pageOf(r))) && areaHolds(a, r.snippet));
    if (!row) {
      omitted++;
      continue;
    }
    if (site.areas.length >= 8 || site.areas.some((x) => x.kind === a.kind && x.sqft === a.sqft)) continue;
    site.areas.push({ sqft: a.sqft, kind: a.kind, sources: [row.source] });
    copied ||= !!row.copied;
  }
  if (new Set(site.areas.map((a) => a.kind)).size < site.areas.length) warnings.push("Published sizes differ for the same kind of area. Check the dates and ask for a current plan before you quote.");
  site.suggestedRoles = [...new Set(few(draft.suggestedRoles).filter((r) => (ROLES as readonly string[]).includes(r)))].slice(0, 3);
  if (site.decisionMakers.length)
    site.fields.people = { status: "documented", text: `Published roles include ${site.decisionMakers.map((p) => p.role).join(", ")}. Confirm who oversees this site and approves service.`, sources: site.decisionMakers.flatMap((p) => p.sources) };
  site.sources = [...new Map([...(site.sources ?? []), ...[...site.contacts, ...site.decisionMakers, ...site.areas].flatMap((x) => x.sources)].map((s) => [s.url, s])).values()];
  if (omitted) warnings.push(`${omitted === 1 ? "One contact, name or size was" : `${omitted} contacts, names or sizes were`} left out because the page’s own words don’t show ${omitted === 1 ? "it" : "them"} for this site.`);
  if (copied) warnings.push("The AI copied these contacts and sizes from pages it opened. Open the source before you use one.");
  if (site.contacts.length || site.decisionMakers.length) warnings.push("Check the contacts and who is responsible today. A job title doesn’t show who may sign.");
}

export function briefResult(draft: BriefDraft | null, q: BriefQuery, rows: Row[], warnings: string[]): { site: SiteBrief; warnings: string[] } {
  const site: SiteBrief = {
    name: UNNAMED,
    address: q.address,
    fields: Object.fromEntries(SITE_FIELDS.map((k) => [k, { text: QUESTIONS[k], status: "unknown", sources: [] }])) as unknown as SiteBrief["fields"],
    strategy: [],
    contacts: [],
    decisionMakers: [],
    areas: [],
    suggestedRoles: [],
  };
  const identity = evidence(rows, draft?.identityRefs);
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
      if (f.key === "building" && !supportedNumbers(f.text, f.refs.map((i) => rows[i - 1].snippet).join(" "))) continue;
      const samePage = e.sources.some((s) => identity.sources.some((i) => i.url === s.url));
      const sameName = site.name !== UNNAMED && norm(e.body).includes(norm(site.name));
      if (!samePage && !sameName && !linksPlace(q.address, e.body)) continue;
      if (f.status !== "documented" && !(f.status === "inferred" && ["environment", "operations"].includes(f.key))) continue;
      site.fields[f.key] = { text, status: f.status, sources: e.sources };
    }
    enrich(site, draft, q, rows, warnings);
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
    const missing = [!site.contacts.some((c) => c.kind === "phone") && "a business phone", !site.decisionMakers.length && "a named contact", !site.areas.some((a) => a.kind === "building" || a.kind === "tenant") && "a confirmed floor area", site.fields.history.status === "unknown" && "an inspection record"].filter(Boolean);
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

/** The page or its citation names the city, the state or the ZIP that was asked for, or the site and no other state. */
function aboutPlace(where: string, query: string, row: Row): boolean {
  const said = `${row.source.title} ${row.claim} ${row.snippet}`;
  const text = `${said} ${readable(row.source.url)}`;
  const state = stateOf(where);
  const zip = where.match(/\b\d{5}\b/g)?.at(-1);
  const parts = where.split(",").map((p) => p.replace(/\b\d{5}(?:-\d{4})?\b/, "").trim()).filter((p) => p.length > 2 && !/^\d/.test(p) && norm(p) !== norm(state ? STATES[state] : ""));
  if (!state && !parts.length) return true;
  if (parts.some((p) => hasWords(text, p)) || (zip && text.includes(zip))) return true;
  if (state && (hasWords(text, STATES[state]) || new RegExp(`\\b${state}\\b`).test(said) || new RegExp(`(?:^|\\.)${state}\\.(?:gov|us)$`, "i").test(hostOf(row.source.url)))) return true;
  // The words can be the name of a business or just "pest control". Those are the same everywhere.
  return !!query && hasWords(text, query) && !Object.values(STATES).some((name) => hasWords(text, name));
}

export interface DocumentQuery {
  topic: Topic;
  where: string;
  query: string;
}

export function documentsResult(rows: Row[], q: DocumentQuery, warnings: string[], now: number): { documents: FoundDocument[]; warnings: string[]; checkedAt: string } {
  const docs = new Map<string, FoundDocument>();
  const elsewhere = new Set<string>();
  for (const row of rows) {
    const { source, snippet } = row;
    const host = hostOf(source.url);
    const gov = isGovernment(host);
    // A page named after a patient, a resident or a mailbox isn't for a sales call.
    if (isPrivate(source.title) || /[\w.+-]+@[\w-]+\.|\b(?:medical[\s_-]*record|resident|patient|inmate)[\s_-]*(?:no\.?|number|#|id)[\s_=:#-]*\d/i.test(`${source.title} ${source.url}`)) continue;
    if (!docs.has(source.url) && !aboutPlace(q.where, q.query, row)) {
      elsewhere.add(source.url);
      continue;
    }
    const d = docs.get(source.url) ?? { source, gov, cues: [], topic: q.topic };
    d.cues = [...new Set([...d.cues, ...cues(isPrivate(snippet) ? "" : snippet, q.topic, gov)])].slice(0, 6);
    docs.set(source.url, d);
  }
  const lost = [...elsewhere].filter((u) => !docs.has(u)).length;
  if (lost) warnings.push(`${lost === 1 ? "One page was" : `${lost} pages were`} left out because ${lost === 1 ? "it doesn’t" : "they don’t"} name the place you asked for.`);
  const documents = [...docs.values()].sort((a, b) => Number(b.gov) - Number(a.gov) || b.cues.length - a.cues.length).slice(0, 18);
  if (!documents.length && rows.length) warnings.push("No document for this place was found. Try the agency’s own page, or a shorter name.");
  if (documents.length && !documents.some((d) => d.gov)) warnings.push("No government page was among the results. Look for the agency’s own record before you use one of these.");
  warnings.push("These are pages to check. Verify the operator, address, date and current status in the original. A page can carry a later date than the record.");
  return { documents, warnings, checkedAt: new Date(now).toISOString() };
}
