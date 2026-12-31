import type { Proposal } from "../types";
import { applyOps, type Op } from "../commands/ops";
import { normalizeNumberWords, parseCommand } from "../commands/parse";
import { factsOf, readFacts } from "../quote/read";
import { addTerm, adoptEdits, applyDirections, assumeNoSetup, deviceTag, programNamed, removeProgram, termsOf, writeTerms } from "../quote/ledger";
import { buildQuickProposal, parseBrief, type BuildDeps } from "../quick/brief";
import { autoProgramName, autoTitle, forNewSite } from "../quote/naming";
import { reconcileStory, storyFacts, upgradeStory } from "../story/ai";
import { refreshStory } from "../story/blocks";
import { refreshDocument } from "../writer/generate";
import { quoteFacts, sentenceConflict } from "../quote/match";
import { movesOf, withPlaces } from "../quote/moved";
import { applyWorkText } from "../quote/labor";
import { compareQuotes } from "./changes";
import { customerAsk, Sources } from "./facts";
import { lengthAsked, setLength, type LengthAsk } from "./length";

/**
 * The offline engine's turn: no connection, no key, no wording service. It reads the request with
 * the same rules that check Claude, so both engines keep the same deal.
 */

export interface LocalTurn {
  proposal: Proposal;
  reply: string;
  assumptions: string[];
  questions: string[];
  notes: string[];
}

/** A question about the quote, or a "what if". It never changes anything. */
export const isWhatIf = (request: string) => /^\s*(?:what if|what would|what's|what is|show me|how much|how many|calculate|compare|would it)\b/i.test(request);

const context = (deps: BuildDeps) => ({ settings: deps.settings, capabilities: deps.capabilities, includeGuarantee: deps.settings.guarantee.includeByDefault, includeReporting: false });

export function localNew(request: string, files: string[], length: LengthAsk, deps: BuildDeps): LocalTurn {
  const q = buildQuickProposal(parseBrief([request, ...files].join("\n\n")), deps);
  setLength(q.proposal, lengthAsked(request, false) ?? length, true);
  return { proposal: q.proposal, reply: "Built with the offline engine from your words. Connect an AI for research, findings and custom writing.", assumptions: [...q.plan.assumptions, ...(q.priceNote ? [q.priceNote] : [])], questions: q.questions, notes: [] };
}

/** Commands about the document itself. Everything about the deal is read as directions instead. */
const DOCUMENT_OPS: Op["op"][] = ["set_technicians", "add_program", "add_section", "remove_section", "toggle_guarantee", "set_cover", "set_title", "set_labor_rate"];
const ADDS = /^\s*(?:please\s+)?(?:add|include|put in|install)\b(?!.*\b(?:total|altogether)\b)/i;
const DROPS = /\b(?:remove|drop|delete|cancel|take (?:out|off)|get rid of|cut)\b/i;

/**
 * Two directions the sentence reader leaves to the conversation, because they depend on what is
 * already quoted: "add 10 stations" means ten more, and "remove the drain service" names a service.
 * Returns the sentences it used.
 */
function relative(p: Proposal, lines: string[]): string[] {
  const used: string[] = [];
  for (const line of lines) {
    const devices = ADDS.test(line) ? factsOf(readFacts(line), "devices") : [];
    if (devices.length) {
      const pr = programNamed(p, line) ?? p.programs.find((x) => x.equipment.some((e) => deviceTag(e) === devices[0].device)) ?? p.programs[0];
      for (const d of devices) {
        const status = d.status === "replacement" ? "replacement" : "new";
        const had = termsOf(p).find((t) => t.kind === "devices" && t.device === d.device && t.status === status && t.programId === pr.id)?.count ?? 0;
        // Devices from before the terms were kept get a term first, so the new ones are added to them.
        for (const e of pr.equipment.filter((x) => deviceTag(x) === d.device && x.quantity > 0)) if (!termsOf(p).some((t) => t.kind === "devices" && t.device === d.device && (t.status ?? "existing") === (e.status ?? "existing"))) addTerm(p, { kind: "devices", device: d.device, count: e.quantity, status: e.status ?? "existing", state: "confirmed", origin: "request", source: line, programId: pr.id });
        addTerm(p, { kind: "devices", device: d.device, count: had + d.count, status, state: "confirmed", origin: "request", source: line, programId: pr.id });
      }
      used.push(line);
    } else if (DROPS.test(line) && p.programs.length > 1 && !/\$|\b(?:charge|fee|price|stations?|traps?|devices?|section|page)\b/i.test(line)) {
      const pr = programNamed(p, line);
      if (!pr) continue;
      removeProgram(p, pr.id, { origin: "request", source: line });
      used.push(line);
    }
  }
  return used;
}

export function localRevision(base: Proposal, request: string, deps: BuildDeps): LocalTurn {
  const same = (reply: string, notes: string[] = []): LocalTurn => ({ proposal: structuredClone(base), reply, assumptions: [], questions: [], notes });
  if (isWhatIf(request)) return same("The quote is unchanged. Open Profitability to model a different price or scope.");
  const said = new Sources({ request, earlier: [], files: [], lookup: null, unreadable: false }, true);
  const text = said.now.map((l) => l.text).join(" ");
  const parsed = parseCommand(text || request).ops;

  let p = structuredClone(base);
  const used = relative(p, said.now.map((l) => l.text));
  const ops = parsed.filter((o) => DOCUMENT_OPS.includes(o.op) || (o.op === "add_equipment" && !used.length));
  if (ops.length) {
    const before = structuredClone(p);
    p = applyOps(p, ops, new Set(ops.map((_, i) => i))).proposal;
    adoptEdits(before, p);
  }
  const directions = said.now.map((l) => l.text).filter((l) => !used.includes(l)).join(" ");
  const read = directions.trim() ? applyDirections(p, directions, deps.catalog) : { applied: [], questions: [] };
  const notes = applyWorkText(p, directions, deps.version.assumptions.laborRateCentsPerHour);
  if (used.length) writeTerms(p, deps.catalog);
  assumeNoSetup(p, base);
  setLength(p, lengthAsked(text, true), true);

  for (const pr of p.programs) {
    const was = base.programs.find((x) => x.id === pr.id);
    if (was && was.name === autoProgramName(base, was)) pr.name = autoProgramName(p, pr);
  }
  if (base.title === autoTitle(base)) p.title = autoTitle(p);
  const removed = settleText(base, p, deps);
  const changed = compareQuotes(base, p).length > 0 || ops.length > 0 || JSON.stringify(base.programs.map((x) => x.labor)) !== JSON.stringify(p.programs.map((x) => x.labor));
  const rewrite = said.all.some((l) => l.origin === "wording") || parsed.some((o) => o.op === "rewrite" || o.op === "condense");
  const ask = customerAsk(request);
  return {
    proposal: p,
    reply: changed ? "Done with the offline engine." : read.questions.length ? "One answer is needed before the quote can change." : ask ? "That reads like a request from the customer, so the quote is unchanged. Open Negotiate to compare your options." : read.applied.length || readFacts(text).length ? "The quote already matches those instructions." : rewrite ? "Rewriting text needs Claude or OpenAI, so nothing was changed. The offline engine can change prices, schedule, devices, coverage, terms, length and cover. You can also edit a section by hand." : "The offline engine can change prices, schedule, devices, coverage, terms, length and cover. Connect Claude or OpenAI for anything else.",
    assumptions: [],
    questions: read.questions,
    notes: [...notes, ...removed, ...(changed && ask ? ["Part of that reads like a request from the customer. It was not applied. Open Negotiate to compare your options."] : []), ...(normalizeNumberWords(text).match(/\$\s?[\d,.]+\s*(?:an|per|\/)\s*(?:hour|hr)\b/i) && !parsed.some((o) => o.op === "set_labor_rate") && !p.programs.some((x) => x.labor?.said?.rate) ? ["An hourly rate is a cost, not a price, so it was not put on the quote."] : [])],
  };
}

/** Standard sections and deal lines follow the quote. Returns the sentences that had to go. */
export function settleText(base: Proposal, p: Proposal, deps: BuildDeps, guarantee: "include" | "exclude" | "keep" = "keep", mentioned?: Set<number>): string[] {
  // The site is something else than first said: names no longer mention the old kind.
  const [was, now] = [base.property.propertyType, p.property.propertyType];
  if (was && now && was !== now) {
    const own = [p.customer.name, p.property.name].filter((n) => n && forNewSite(n, was, now) !== n);
    const renamed = (name: string, plain: () => string) => (own.some((n) => name.includes(n)) ? name : forNewSite(name, was, now) || plain());
    for (const pr of p.programs) pr.name = renamed(pr.name, () => autoProgramName(p, pr));
    p.title = renamed(p.title, () => autoTitle(p));
  }
  p.document.sections = refreshDocument(base, p, context(deps), guarantee);
  // A name that says something the quote no longer does is replaced by the plain one.
  const q = quoteFacts(p, mentioned);
  for (const pr of p.programs) if (sentenceConflict(q, pr.name)) pr.name = autoProgramName(p, pr);
  if (sentenceConflict(q, p.title)) p.title = autoTitle(p);
  // A corrected place is corrected everywhere, also in text that stays as it is. Locked text is the rep's own.
  const moves = movesOf(p);
  if (moves.length) {
    p.title = withPlaces(p.title, moves);
    p.document.sections = p.document.sections.map((s) => (s.locked ? s : withPlaces(s, moves)));
    if (p.story) p.story = { ...p.story, hero: withPlaces(p.story.hero, moves), blocks: p.story.blocks.map((b) => (b.locked ? b : withPlaces(b, moves))) };
  }
  if (!p.story) return [];
  const sections = p.document.sections.filter((s) => s.enabled);
  const story = upgradeStory(p.story, p, sections);
  // Nothing about the job changed, only how it is shown: the text stays word for word.
  const facts = (x: Proposal) => JSON.stringify(storyFacts(x, sections));
  if (story === p.story && base.story && facts(base) === facts(p) && !compareQuotes(base, p).some((c) => c.group !== "format")) {
    p.story = refreshStory(story, p, sections);
    return [];
  }
  const r = reconcileStory(story, p, sections, mentioned);
  p.story = r.story;
  return r.removed;
}
