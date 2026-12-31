import type { ID, Proposal, ProposalSection, Story, StoryBlock } from "../types";
import type { BlockOutT, BlockWireT, StoryOutput } from "../ai/tasks/story";
import { blockToWire } from "../ai/tasks/story";
import { SERVICE_LABELS } from "../engine/assumptions";
import { frequencyLabel } from "../engine/frequency";
import { formatMoney } from "../engine/money";
import { uid } from "../ids";
import { sentences } from "../pdf/condense";
import { blockTexts, quoteFacts, sentenceConflict, withReach, withShare, type QuoteFacts } from "../quote/match";
import { termsOf } from "../quote/ledger";
import { reasonFor, summaryFor } from "../writer/plan";
import { rotationCheck } from "../writer/rationale";
import { concernSentence, concernsOf, feesNote, saleExclusions, scopeOf } from "../writer/scope";
import { saidIn, similarity } from "../writer/text";
import { forbiddenPromise } from "../writer/promises";
import { appLines, closingBlocks, isAppBlock, prose, refreshStory, scopeBlock, scopeHeading, type CardText } from "./blocks";
import { idleLabels, withoutBlocks } from "./flow";
import { brandsIn } from "../quote/brands";
import { heroFor, heroStats } from "./hero";
import { onDesktop } from "../desktop/scope";
import { doorRound, doorsOf, planOf } from "../engine/labor";
import { doorNoun } from "../quote/labor";

// ───────────────────────── What Claude is given ─────────────────────────

/** The checked facts of the sale. No prices, rates, minutes, costs or internal notes. */
export function storyFacts(p: Proposal, sections: ProposalSection[]) {
  const a = p.property;
  const hidden = termsOf(p).some((t) => t.kind === "site_size");
  const concerns = termsOf(p).filter((t) => t.kind === "concern" && t.text);
  const old = concerns.length ? [] : Object.values(a.conditions).filter((v): v is string => typeof v === "string" && !!v.trim());
  const rot = p.programs.map((pr) => rotationCheck(a, pr)).find(Boolean);
  const method = sections.find((s) => s.type === "ipm" && s.enabled);
  return {
    customer: p.customer.name || null,
    // Only a program the rep asked for by name; otherwise no branded name may be used.
    programName: termsOf(p).find((t) => t.kind === "program_name" && t.state === "confirmed")?.text ?? null,
    contact: p.customer.contactName || null,
    site: a.name || p.customer.name || null,
    address: [a.address.line1, a.address.city, a.address.state].filter(Boolean).join(", ") || null,
    propertyType: a.propertyType || null,
    /** Who reads it and decides, when the rep said so. */
    reader: p.reader?.audience || null,
    squareFeet: hidden ? null : a.squareFeet,
    buildings: a.buildingCount > 1 ? a.buildingCount : null,
    floors: a.floorCount > 1 ? a.floorCount : null,
    apartments: a.apartmentCount,
    reported: [...concerns.filter((t) => t.basis !== "observed").map((t) => t.text!), ...old],
    foundByTheRep: concerns.filter((t) => t.basis === "observed").map((t) => t.text!),
    activityLevel: a.activityStated ? a.activityLevel : null,
    programs: p.programs.map((pr, i) => {
      const s = scopeOf(p, pr);
      const why = reasonFor(p, pr);
      const plan = planOf(pr);
      const doors = plan ? doorsOf(pr) : null;
      return {
        id: `p${i}`,
        name: pr.name,
        services: pr.services.map((x) => SERVICE_LABELS[x]),
        kind: s.install ? "one-time installation" : s.once ? "one-time job" : "recurring service",
        schedule: s.timing,
        devices: s.routes.map((r) => ({
          what: r.noun,
          total: r.total,
          ...(r.lines.every((e) => e.status) ? { alreadyOnSite: r.existing, newToInstall: r.added, replacements: r.replaced } : { onSiteOrNew: "not stated" }),
          ...(s.once ? {} : { inspectedEachVisit: Math.round(r.coverage.perVisit), everyOneCovered: r.coverage.cycle }),
          // The visits come more often than each device is checked. Said here, or the text promises too much.
          ...(onDesktop() && !s.once && r.coverage.rotates ? { groupsThatTakeTurns: r.coverage.groups.length, coverageRule: `Each one is checked ${r.coverage.cycle}, not at every service. Never write that the ${r.short} are checked or serviced ${s.timing.toLowerCase()}.` } : {}),
        })),
        // Apartments take turns. How long that takes and what each one costs is nobody else's business.
        ...(doors ? { [`${doorNoun(p)}ServicedAtEachVisit`]: doors.length > 1 ? doors.join(", then ") : doors[0], ...(doorRound(pr, a.apartmentCount) ? { everyOneReached: doorRound(pr, a.apartmentCount)!.text } : {}) } : {}),
        ...(plan?.areas.list.length ? { commonAreasServiced: plan.areas.list } : {}),
        ...(why ? { reasonForSchedule: [why.text, why.emphasis].filter(Boolean).join(" ") } : {}),
      };
    }),
    optionalServices: p.specialtyItems.filter((s) => s.approved).map((s) => s.name),
    notIncluded: saleExclusions(p),
    rotationMath: rot ? { apartments: rot.units, apartmentsPerVisit: rot.aptsPerVisit, visitsPerMonth: rot.visitsPerMonth, apartmentServicesPerMonth: rot.monthlyCapacity, ...(/month/.test(rot.time) ? { monthsToReachEveryApartment: rot.cycleMonths } : { timeToReachEveryApartment: rot.time }) } : null,
    research: p.research.filter((r) => r.status === "accepted").map((r) => ({ topic: r.topic, summary: r.summary })),
    approvedMethodWording: method ? prose(method.body)[0] : null,
  };
}

/** The wording Claude may change, in the shape it writes. The deal lines are listed separately. */
export function currentText(p: Proposal, story: Story): { hero: { eyebrow: string; subtitle: string; tagline: string }; blocks: (BlockWireT & { locked: boolean })[] } {
  const { eyebrow, subtitle, tagline } = story.hero;
  const blocks: (BlockWireT & { locked: boolean })[] = [];
  for (const b of story.blocks) {
    const w = toOut(b, p);
    if (w) blocks.push({ ...blockToWire(w), locked: !!b.locked });
  }
  return { hero: { eyebrow, subtitle, tagline }, blocks };
}

function toOut(b: StoryBlock, p: Proposal): BlockOutT | null {
  const id = b.id ?? "";
  const base = { id, priority: b.priority };
  switch (b.kind) {
    case "scope":
      return { ...base, kind: "scope", cards: b.cards.map((c, i) => ({ program: `p${Math.max(0, c.programId ? p.programs.findIndex((x) => x.id === c.programId) : i)}`, title: c.title, bullets: c.extra ?? c.bullets })) };
    case "photo":
      return { ...base, kind: "photo", photo: b.assetId, caption: b.caption, finding: b.finding };
    case "heading":
    case "label":
    case "paragraph":
    case "callout":
    case "checks":
    case "darkColumns":
    case "stats":
    case "bigNumber":
    case "note":
    case "steps": {
      if (isAppBlock(b)) return null;
      const { role, locked, ...rest } = b;
      void role;
      void locked;
      return { ...rest, id } as BlockOutT;
    }
    default:
      return null;
  }
}

/** Lines the app prints itself. */
export const addedLines = appLines;

// ───────────────────────── What Claude wrote ─────────────────────────

const AMOUNT = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{2})?)\s?(?:dollars|USD)\b/gi;
const amountsIn = (s: string) => [...s.matchAll(AMOUNT)].map((m) => Math.round(Number((m[1] ?? m[2]).replace(/,/g, "")) * 100));

export interface Finalize {
  mode: "new" | "revise" | "section";
  request: string;
  /** The story before this turn. */
  prev: Story | null;
  section?: string | null;
  lengthChanged?: boolean;
  /** The rep named a page: only these blocks may change, and the cover only with page one. */
  only?: { ids: Set<ID>; cover: boolean };
  /** Amounts the rep gave, which a comparison may repeat. */
  mentioned?: Set<number>;
  /** Every number the rep, the files or the lookup gave. Undefined = don't check. */
  numbers?: Set<number>;
  photos?: Set<ID>;
}
export interface Finalized {
  story: Story;
  /** Sentences that were left out, each with the reason. */
  removed: string[];
}

const REMOVES = /\b(?:remove|delete|drop|take (?:out|off)|leave out|cut|shorten|shorter|condense|trim|tighten|start over|redo|from scratch|re-?write (?:it|this|the (?:whole|entire|proposal|document))|less (?:text|detail)|too long|simplif\w*|(?:one|two|three|four|five|six|\d{1,2})[- ]pages?)\b/i;

/** Starts by pointing at the sentence before it. */
const REFERS_BACK = /^(?:they|it|its|their|these|those|this|that|both|each of (?:them|these)|as a result|because of (?:this|that)|for (?:this|that) reason)\b/i;
const RULES_OUT = /\b(?:no|not|excluded?|without)\b/i;

/** Checks every sentence against the quote. What doesn't fit is left out and reported, never quietly changed. */
/** "The copy of our license is not included in this document" is a note to the rep. */
const MISSING = /\b(?:cop(?:y|ies)|licen[sc]es?|certificates?|certifications?|forms?|attachments?|references|paperwork|insurance|documents? (?:you )?request\w*)\b[^.]*\b(?:not (?:yet )?(?:included|attached|enclosed|provided|part of)|missing|to follow|sent separately|will be (?:added|attached|sent|provided))\b/i;

class Checker {
  readonly removed: string[] = [];
  private said: string[];
  private inCards: string[] = [];
  private excluded: string[];
  constructor(
    private q: QuoteFacts,
    private opt: Finalize,
    app: string[],
  ) {
    this.said = app.map((x) => x.replace(/^(?:Customer responsibility|Not included|Price summary|Optional service): /, ""));
    this.excluded = [...app.filter((x) => x.startsWith("Not included: ")), feesNote(q.p) ?? ""];
  }

  private reject(s: string, why: string) {
    const line = `Left out “${s.length > 140 ? `${s.slice(0, 139)}…` : s}”: ${why}`;
    if (!this.removed.includes(line)) this.removed.push(line);
  }

  ok(s: string): boolean {
    // The writer sees amounts covered up. A sentence built on one says nothing without it.
    if (/\[(?:price|amount)\]/i.test(s)) return false;
    const amounts = amountsIn(s);
    if (amounts.length) {
      const known = amounts.every((a) => this.q.mentioned.has(a) || this.q.charges.some((c) => c.cents === a));
      const comparison = amounts.some((a) => !this.q.charges.some((c) => c.cents === a));
      if (!known) {
        this.reject(s, `${amounts.map((a) => formatMoney(a)).join(" and ")} did not come from you.`);
        return false;
      }
      if (!comparison) return false; // the price summary already says it
    }
    if (MISSING.test(s)) {
      this.reject(s, "what is still to be added is for you, not for the customer.");
      return false;
    }
    const promise = forbiddenPromise(s);
    if (promise) {
      this.reject(s, promise);
      return false;
    }
    const c = sentenceConflict(this.q, s);
    if (c) {
      this.reject(s, c.consequence);
      return false;
    }
    if (this.opt.numbers) {
      const loose = [...s.replace(AMOUNT, " ").matchAll(/(?<![\d.,/-])(\d[\d,]*(?:\.\d+)?)(\s?%| percent)?/g)].find((m) => {
        const n = Number(m[1].replace(/,/g, ""));
        return (m[2] || n >= 10) && !this.opt.numbers!.has(n);
      });
      if (loose) {
        this.reject(s, `${loose[0].trim()} is not a figure you gave.`);
        return false;
      }
    }
    return true;
  }

  /** "Stations checked twice a month" gets the number at each visit, "all 120 twice a month" how often each one is reached, and the rep is told. */
  private clear = (s: string): string => {
    const put = withReach(this.q, s) ?? withShare(this.q, s);
    if (!put) return s;
    const line = `Made clear: “${put.length > 180 ? `${put.slice(0, 179)}…` : put}” Each device isn’t checked at every visit.`;
    if (!this.removed.includes(line)) this.removed.push(line);
    return put;
  };

  /** One short piece: a title, a label, a stat. */
  line = (raw: string): string => {
    const s = this.clear(raw.trim());
    return s && this.ok(s) ? s : "";
  };

  /** Running text, sentence by sentence. Repeats are dropped, and so is what is left of a passage that mostly had to go. */
  text = (t: string): string => {
    const all = sentences(t).map(this.clear);
    let cut = 0;
    let after = false;
    const kept = all.filter((s) => {
      // "They hold mice" means nothing once the sentence about the traps is gone.
      const dangling = after && REFERS_BACK.test(s);
      if (dangling || !this.ok(s)) {
        if (dangling) this.reject(s, "it continued a sentence that was left out.");
        cut++;
        return !(after = true);
      }
      after = false;
      const long = s.split(/\s+/).length >= 6;
      // The document has one list of what is not included.
      if (RULES_OUT.test(s) && saidIn(s, this.excluded) >= 0.6) return false;
      if (long && this.said.some((x) => similarity(x, s) >= 0.8)) return false;
      if (long) this.said.push(s);
      return true;
    });
    if (all.length > 2 && cut > kept.length) {
      kept.forEach((s) => this.reject(s, "the rest of the passage no longer applies."));
      return "";
    }
    return kept.join(" ");
  };

  /** Two services may be done the same way. Each card says so itself, or the second one would stand there empty. */
  card = (bullets: string[]): string[] => {
    const before = this.said;
    this.said = before.filter((s) => !this.inCards.includes(s));
    const from = this.said.length;
    const kept = bullets.map(this.text).filter(Boolean);
    const mine = this.said.slice(from);
    this.inCards.push(...mine);
    this.said = [...before, ...mine];
    return kept;
  };

  /** The words above and below the site name. The tagline is a row of short phrases, so one can go without the others. */
  hero(h: Pick<Story["hero"], "eyebrow" | "subtitle" | "tagline">, base: Story["hero"]): Story["hero"] {
    const said = h.tagline.split("|").map((x) => x.trim()).filter(Boolean);
    const kept = said.map(this.line).filter(Boolean);
    const out = { ...base, eyebrow: this.line(h.eyebrow).toUpperCase() || base.eyebrow, subtitle: this.line(h.subtitle) || base.subtitle, tagline: kept.length > 1 || kept.length === said.length ? kept.join("  |  ") || base.tagline : base.tagline };
    // A program the rep named belongs on the cover, also when the words around it were written before.
    const named = brandsIn(base.subtitle, this.q.own).filter((b) => this.q.brands.has(b.key));
    const shown = brandsIn([out.eyebrow, out.subtitle, out.tagline].join(". "), this.q.own).map((b) => b.key);
    return named.some((b) => !shown.includes(b.key)) ? { ...out, subtitle: base.subtitle } : out;
  }

  /** A point keeps its place only with its explanation. One that never had any can stand alone. */
  items = (xs: { title: string; body: string }[]) =>
    xs
      .map((i) => ({ title: this.line(i.title), body: this.text(i.body), alone: !i.body.trim() && i.title.trim().split(/\s+/).length > 2 }))
      .filter((i) => i.title && (i.body || i.alone))
      .map(({ title, body }) => ({ title, body }));

  block(b: BlockOutT): StoryBlock | null {
    if (b.kind === "keep" || b.kind === "scope") return null;
    const base = { id: b.id, priority: b.priority };
    switch (b.kind) {
      case "heading": {
        const title = this.line(b.title);
        return title ? { ...base, kind: "heading", title, accent: this.line(b.accent), lead: this.text(b.lead) } : null;
      }
      case "label": {
        const text = this.line(b.text);
        return text ? { ...base, kind: "label", text } : null;
      }
      case "paragraph":
      case "note": {
        const text = this.text(b.text);
        return text ? { ...base, kind: b.kind, text } : null;
      }
      case "callout": {
        const text = this.text(b.text);
        const emphasis = this.text(b.emphasis);
        return text || emphasis ? { ...base, kind: "callout", title: this.line(b.title) || REASON, text: text || emphasis, emphasis: text ? emphasis : "" } : null;
      }
      case "checks":
      case "steps": {
        const items = this.items(b.items);
        return items.length > 1 ? { ...base, kind: b.kind, title: this.line(b.title), items } : null;
      }
      case "darkColumns": {
        const columns = this.items(b.columns);
        return columns.length > 1 ? { ...base, kind: "darkColumns", title: this.line(b.title), columns } : null;
      }
      case "stats": {
        const stats = b.stats.filter((x) => x.value.trim() && x.label.trim() && this.ok(`${x.value} ${x.label}`));
        return stats.length > 1 ? { ...base, kind: "stats", title: this.line(b.title), stats } : null;
      }
      case "bigNumber": {
        const text = this.text(b.text);
        return text && this.ok(`${b.value} ${b.caption}`) ? { ...base, kind: "bigNumber", title: this.line(b.title), value: b.value, caption: b.caption, text } : null;
      }
      case "photo":
        return this.opt.photos?.has(b.photo) && b.caption.trim() ? { ...base, kind: "photo", assetId: b.photo, caption: this.text(b.caption) || b.caption, finding: this.text(b.finding) } : null;
    }
  }
}

/** Figures the bar at the top already shows. */
function repeatsBar(b: BlockOutT, p: Proposal): boolean {
  if (b.kind !== "stats") return false;
  const plain = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
  const bar = new Set(heroStats(p).map((s) => plain(s.value)));
  return b.stats.filter((s) => bar.has(plain(s.value))).length > b.stats.length / 2;
}

/** Stands in for the scope while the order of the blocks is worked out. */
const SCOPE_SPOT: StoryBlock = { kind: "scope", role: "scope", priority: 1, cards: [] };
const isScope = (b: StoryBlock | undefined): b is Extract<StoryBlock, { kind: "scope" }> => b?.kind === "scope";

/**
 * Claude's wording → the finished document. Kept and locked blocks come back exactly as they were,
 * blocks Claude forgot are restored, sentences that don't fit the quote are left out and reported,
 * and the deal lines are written by the app.
 */
const REASON = "Why this plan";
/** A heading right above a reason without a title of its own is that title: "Why this visit schedule", then the text. */
function nameReasons(blocks: StoryBlock[]): StoryBlock[] {
  const out = [...blocks];
  for (let i = out.length - 2; i >= 0; i--) {
    const [head, b, next] = [out[i], out[i + 1], out[i + 2]];
    if (head.kind !== "heading" || head.accent || head.lead || head.locked || b.kind !== "callout" || b.title !== REASON || b.locked || b.role) continue;
    if (next && next.kind !== "heading" && next.kind !== "label" && !("title" in next && next.title)) continue;
    out.splice(i, 2, { ...b, title: head.title });
  }
  return out;
}

export function finalizeAIStory(out: StoryOutput, p: Proposal, sections: ProposalSection[], opt: Finalize): Finalized {
  const q = quoteFacts(p, opt.mentioned);
  const check = new Checker(q, opt, appLines(p, sections));
  const old = (opt.prev?.blocks ?? []).filter((b) => !isAppBlock(b) && b.kind !== "charge" && b.kind !== "twoLists" && b.kind !== "priceStrip");
  const byId = new Map(old.filter((b) => b.id).map((b) => [b.id!, b]));
  const oldScope = opt.prev?.blocks.find(isScope);
  const cards = new Map<ID, CardText>(isScope(oldScope) ? oldScope.cards.filter((c) => c.programId).map((c) => [c.programId!, { title: c.title, extra: c.extra ?? [] }]) : []);
  const programOf = (key: string, i: number) => p.programs[Number(key.replace(/^p/, ""))] ?? p.programs[i];
  const setCards = (b: Extract<BlockOutT, { kind: "scope" }>) =>
    b.cards.forEach((c, i) => {
      const pr = programOf(c.program, i);
      if (pr) cards.set(pr.id, { title: check.line(c.title) || pr.name, extra: check.card(c.bullets) });
    });

  if (opt.mode === "section" && opt.prev) {
    const id = opt.section ?? "";
    const raw = out.blocks.find((b) => b.kind !== "keep");
    if (!raw) return { story: opt.prev, removed: [] };
    if (raw.kind === "scope") {
      setCards(raw);
      return { story: { ...opt.prev, source: "ai", updatedAt: new Date().toISOString(), blocks: opt.prev.blocks.map((b) => (b.role === "scope" ? scopeBlock(p, cards, b.locked) : b)) }, removed: check.removed };
    }
    const next = check.block(raw);
    const target = byId.get(id);
    if (!next || !target) return { story: opt.prev, removed: check.removed };
    return { story: { ...opt.prev, source: "ai", updatedAt: new Date().toISOString(), blocks: opt.prev.blocks.map((b) => (b.id === id ? { ...next, id, priority: target.priority, ...(target.role ? { role: target.role } : {}) } : b)) }, removed: check.removed };
  }

  let body: (StoryBlock | "scope")[] = [];
  const used = new Set<string>();
  const elsewhere = (b: StoryBlock | undefined) => !!opt.only && !!b?.id && !opt.only.ids.has(b.id);
  /** New blocks with nothing usable in them. They hold their place until it is clear which labels go with them. */
  const empty = new Set<StoryBlock>();
  // Asked for by the rep, a second set of figures stays.
  const wantsFigures = /\b(?:at a glance|stats|figures|numbers)\b/i.test(opt.request);
  for (const raw of out.blocks) {
    if (raw.kind === "scope" || (raw.kind === "keep" && raw.id === "scope")) {
      if (raw.kind === "scope" && !oldScope?.locked && !elsewhere(oldScope)) setCards(raw);
      if (!body.includes("scope")) body.push("scope");
      continue;
    }
    const was = raw.id ? byId.get(raw.id) : undefined;
    if (was && used.has(was.id!)) continue;
    if (raw.kind === "keep" || was?.locked || elsewhere(was)) {
      if (was) {
        body.push(was);
        used.add(was.id!);
      }
      continue;
    }
    const b = !was && !wantsFigures && repeatsBar(raw, p) ? null : check.block(raw);
    if (!b) {
      if (was) continue; // the old block is put back below
      const spot = raw as unknown as StoryBlock;
      empty.add(spot);
      body.push(spot);
      continue;
    }
    if (was) used.add(was.id!);
    body.push({ ...b, id: was?.id ?? uid("blk"), ...(was?.role ? { role: was.role } : {}) });
  }
  const idle = idleLabels(body.map((b) => (b === "scope" ? SCOPE_SPOT : b)), (b) => empty.has(b));
  body = body.filter((b) => b === "scope" || (!empty.has(b) && !idle.has(b)));

  // Blocks Claude left out come back unless the request was to cut something.
  if (opt.mode === "revise") {
    const may = opt.lengthChanged || REMOVES.test(opt.request);
    old.forEach((b, i) => {
      if (!b.id || used.has(b.id) || body.includes(b) || (may && !b.locked && !elsewhere(b))) return;
      const before = old.slice(0, i).reverse().map((x) => body.findIndex((y) => y !== "scope" && y.id === x.id)).find((n) => n >= 0);
      body.splice(before != null ? before + 1 : 0, 0, b);
      used.add(b.id);
    });
  }

  if (!body.includes("scope")) {
    const heading = body.findIndex((b) => b !== "scope" && b.kind === "heading" && /scope|service|work|plan/i.test(b.title));
    body.splice(heading >= 0 ? heading + 1 : body.length, 0, "scope");
  }
  const blocks: StoryBlock[] = [];
  body.forEach((b) => {
    if (b !== "scope") return void blocks.push(b);
    let at = blocks.length - 1;
    while (blocks[at]?.kind === "label") at--;
    if (blocks[at]?.kind !== "heading") blocks.splice((at = at + 1), 0, scopeHeading(p));
    blocks[at] = { ...blocks[at], priority: 1 };
    blocks.push(scopeBlock(p, cards, oldScope?.locked));
  });
  ensureSituation(blocks, p);
  ensureReasons(blocks, p);

  return {
    story: {
      hero: opt.only && !opt.only.cover && opt.prev ? opt.prev.hero : check.hero(out.hero, heroFor(p)),
      blocks: withoutBlocks([...(opt.only ? blocks : nameReasons(blocks)), ...closingBlocks(p, sections)]),
      source: "ai",
      updatedAt: new Date().toISOString(),
    },
    removed: check.removed,
  };
}

/** Give a story from an earlier version what newer ones have: block ids, and deal lines the app keeps up to date. */
export function upgradeStory(story: Story, p: Proposal, sections: ProposalSection[]): Story {
  const ids = (blocks: StoryBlock[]) => blocks.map((b) => (b.id ? b : { ...b, id: uid("blk") }));
  if (story.blocks.some((b) => b.role === "prices")) return story.blocks.every((b) => b.id) ? story : { ...story, blocks: ids(story.blocks) };
  const cards = new Map<ID, CardText>();
  for (const b of story.blocks)
    if (b.kind === "scope")
      b.cards.forEach((c, i) => {
        const pr = (c.price && "program" in c.price ? p.programs[c.price.program] : undefined) ?? p.programs[i];
        if (pr) cards.set(pr.id, { title: c.title, extra: [...(cards.get(pr.id)?.extra ?? []), ...c.bullets] });
      });
  const blocks = story.blocks.filter((b) => !["charge", "twoLists", "priceStrip", "sources", "schedules"].includes(b.kind) && !(b.kind === "callout" && /guarantee/i.test(b.title)) && !(b.kind === "paragraph" && /^next step/i.test(b.text)));
  const at = blocks.findIndex((b) => b.kind === "scope");
  const narrative: StoryBlock[] = blocks.filter((b) => b.kind !== "scope");
  const scope = scopeBlock(p, cards);
  if (at >= 0) narrative.splice(blocks.slice(0, at).filter((b) => b.kind !== "scope").length, 0, scope);
  else narrative.push(scopeHeading(p), scope);
  return { ...story, blocks: [...ids(narrative), ...closingBlocks(p, sections)] };
}

/**
 * After the quote changed without new wording: take out sentences that are no longer true and say
 * which. Locked blocks stay as they are; the check under Matches your instructions points at them.
 * What comes back is the document as it is shown, so what is saved and what is read are the same.
 */
/** The pictures a text already holds. */
export const photosOf = (story: Story): Set<ID> => new Set(story.blocks.flatMap((b) => (b.kind === "photo" ? [b.assetId] : [])));

/**
 * What the text so far says that the quote no longer says, block by block. The writer is shown these
 * sentences, so it writes them again. One it leaves would be taken out, and the opening with it.
 */
export function outdatedIn(story: Story, p: Proposal): { id: ID; text: string }[] {
  const q = quoteFacts(p);
  return story.blocks.flatMap((b) => (b.id && !b.locked && !isAppBlock(b) && b.kind !== "scope" ? blockTexts(b).flatMap(sentences).filter((s) => sentenceConflict(q, s)).map((text) => ({ id: b.id!, text })) : []));
}

export function reconcileStory(story: Story, p: Proposal, sections: ProposalSection[], mentioned?: Set<number>): Finalized {
  const check = new Checker(quoteFacts(p, mentioned), { mode: "revise", request: "", prev: story, photos: photosOf(story) }, appLines(p, sections));
  const emptied = new Set<StoryBlock>();
  const all = story.blocks.map((b): StoryBlock => {
    if (b.locked) return b;
    if (b.kind === "scope") return { ...b, cards: b.cards.filter((c) => !c.programId || p.programs.some((x) => x.id === c.programId)).map((c) => ({ ...c, title: check.line(c.title) || (p.programs.find((x) => x.id === c.programId)?.name ?? c.title), extra: check.card(c.extra ?? []) })) };
    const out = isAppBlock(b) ? null : toOut(b, p);
    if (!out) return b;
    const next = check.block(out);
    if (!next) emptied.add(b);
    return next ? { ...next, id: b.id, priority: b.priority, ...(b.role ? { role: b.role } : {}) } : b;
  });
  // An opening with nothing left to say is written again from the quote.
  const lead = all.findIndex((b) => b.kind === "paragraph");
  if (lead >= 0 && emptied.delete(all[lead])) all[lead] = { ...all[lead], text: summaryFor(p) } as StoryBlock;
  const blocks = withoutBlocks(all, (b) => emptied.has(b));
  ensureReasons(blocks, p);
  return { story: refreshStory({ ...story, hero: check.hero(story.hero, heroFor(p)), blocks }, p, sections), removed: check.removed };
}

/** The reported concern is always in the document, in the words it was given. */
function ensureSituation(blocks: StoryBlock[], p: Proposal) {
  const text = blocks.flatMap(blockTexts).join(" ").toLowerCase();
  const missing = concernsOf(p).filter((c) => {
    const words = c.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
    return words.length && words.filter((w) => text.includes(w.slice(0, Math.max(4, w.length - 3)))).length / words.length < 0.5;
  });
  if (!missing.length) return;
  const add = missing.map(concernSentence).join(" ");
  const first = blocks.find((b) => b.kind === "paragraph" && !b.locked);
  if (first?.kind === "paragraph") first.text = `${add} ${first.text}`;
  else blocks.unshift({ id: uid("blk"), role: "summary", kind: "paragraph", priority: 1, text: add });
}

const CAUSE = /\b(?:because|so that|so |keeps?|allows?|lets?|gives?|means|fits?|supports?|before|catch\w*|early|reason)\b/i;

/** Every repeating service explains its schedule. */
export function ensureReasons(blocks: StoryBlock[], p: Proposal): void {
  const texts = blocks.filter((b) => !isAppBlock(b)).map((b) => blockTexts(b).join(" "));
  const missing = p.programs.filter((pr) => {
    if (pr.chargeType !== "recurring") return false;
    const label = frequencyLabel(pr.frequency).toLowerCase().split(/[\s-]/)[0];
    const name = pr.name.toLowerCase().split(/\s+/).find((w) => w.length > 4 && !/service|program|pest/.test(w));
    return !texts.some((t) => {
      const low = t.toLowerCase();
      return CAUSE.test(t) && (low.includes(label) || /\b(?:visits? (?:a|per|each|every) (?:month|week|year)|schedule|rotation|frequency)\b/.test(low)) && (p.programs.length === 1 || !name || low.includes(name));
    });
  });
  if (!missing.length) return;
  const reasons = missing.map((pr) => reasonFor(p, pr)).filter((r) => !!r);
  if (!reasons.length) return;
  const at = blocks.findIndex((b) => b.kind === "paragraph") + 1;
  const add: StoryBlock =
    reasons.length === 1
      ? { id: uid("blk"), role: "why", kind: "callout", priority: 1, ...reasons[0]! }
      : { id: uid("blk"), role: "why", kind: "checks", priority: 1, title: "Why each schedule fits", items: missing.map((pr) => ({ title: pr.name, body: sentences(reasonFor(p, pr)!.text).slice(0, 2).join(" ") })) };
  blocks.splice(at, 0, add);
}
