import type { Proposal, ProposalSection, Story, StoryBlock } from "../types";
import { MODEL_CONTEXT, SERVICE_COPY } from "../writer/library";
import { rotationCheck } from "../writer/rationale";
import { EXTERIOR_PRESSURE, goalsFor, isDeviceJob, isStationJob, reasonFor, RODENT_SERVICES, rotationStats, stepsFor, summaryFor } from "../writer/plan";
import { concernsOf, scopeOf } from "../writer/scope";
import { distinct } from "../writer/text";
import { firstSentences, sentences } from "../pdf/condense";
import { termsOf } from "../quote/ledger";
import { closingBlocks, prose, scopeBlock, scopeHeading, type CardText } from "./blocks";
import { heroFor, pestNoun } from "./hero";

/**
 * The offline engine's story: the quote and its (editable) sections as an argument in the portrait
 * layout. Situation, reason for the response, what happens at a visit, scope, terms, price summary,
 * next step. Works offline. The deal lines come from the same place Claude's version gets them.
 */

/** What each service does, for programs that are not only about devices. */
function programText(p: Proposal, sections: ProposalSection[]): Map<string, CardText> {
  const out = new Map<string, CardText>();
  const method = sections.find((s) => s.type === "service_methodology" && s.enabled);
  const written = method && method.source !== "template" ? [...method.items.map((it) => `${it.title}${it.body ? `: ${firstSentences(it.body, 1)}` : ""}`)] : null;
  const said: string[] = [];
  p.programs.forEach((pr, i) => {
    const s = scopeOf(p, pr);
    if (isDeviceJob(p)) return;
    const interior = !termsOf(p).some((t) => t.kind === "interior");
    const lines = pr.services
      .filter((x) => !(RODENT_SERVICES.includes(x) && s.routes.length))
      .slice(0, 5)
      .map((x) => (x === "rodent" && !interior ? SERVICE_COPY.exterior_baiting.card : SERVICE_COPY[x].card));
    // A single service gets its method as well, so the card explains the work.
    if (pr.services.length === 1 && !s.routes.length) lines.push(...sentences(SERVICE_COPY[pr.services[0]].methodology).filter((x) => x.length > 60).slice(0, 2));
    const extra = distinct([...(i === 0 && written ? written : []), ...lines.filter((x) => !said.includes(x))], 0.6).slice(0, 5);
    said.push(...lines);
    out.set(pr.id, { extra });
  });
  return out;
}

export function composeStory(p: Proposal, sections: ProposalSection[]): Story {
  const sec = (t: ProposalSection["type"]) => sections.find((s) => s.type === t && s.enabled);
  const own = (t: ProposalSection["type"]) => {
    const s = sec(t);
    return s && s.source !== "template" ? s : undefined;
  };
  const svc = [...new Set(p.programs.flatMap((x) => x.services))];
  const pest = pestNoun(svc);
  const env = MODEL_CONTEXT[p.property.model];
  const once = p.programs.every((pr) => pr.chargeType === "one_time");
  const devicesOnly = isDeviceJob(p);
  const blocks: StoryBlock[] = [];
  const push = (b: StoryBlock) => blocks.push(b);

  // ── Situation and offer ──
  const written = [own("property_assessment"), own("executive_overview")].map((s) => (s ? prose(s.body)[0] : "")).filter(Boolean);
  const reported = concernsOf(p).length ? "" : String(p.property.conditions["activity_areas"] ?? "").trim();
  push({ id: "summary-label", kind: "label", text: once ? "Project summary" : "Assessment summary", priority: 1 });
  push({ id: "summary", role: "summary", kind: "paragraph", text: written.length ? written.join(" ") : [reported, summaryFor(p)].filter(Boolean).join(" "), priority: 1 });

  // ── Why this response ──
  p.programs.forEach((pr) => {
    const r = reasonFor(p, pr);
    if (!r) return;
    const freq = p.programs.length === 1 ? own("service_frequency") : undefined;
    push({ id: `why-${pr.id}`, role: "why", kind: "callout", title: r.title, text: freq ? prose(freq.body).join(" ") || r.text : r.text, emphasis: freq ? "" : r.emphasis, priority: p.programs.length > 2 ? 3 : 2 });
  });

  // ── What the program is for ──
  const objectives = sec("program_objectives");
  const goals = devicesOnly && !own("program_objectives") ? goalsFor(p) : (objectives?.items.length ? objectives.items : svc.slice(0, 3).map((s) => ({ title: SERVICE_COPY[s].coverageTitle, body: SERVICE_COPY[s].objective })));
  if (goals.length) push({ id: "goals", kind: "checks", title: "What the program is for", items: goals.slice(0, 4), priority: 2 });

  // ── Where the pressure comes from ──
  if (isStationJob(p)) push({ id: "context", kind: "darkColumns", title: "Where exterior rodent pressure comes from", columns: EXTERIOR_PRESSURE, priority: 3 });
  else if (env.risks.length >= 3) push({ id: "context", kind: "darkColumns", title: `Why ${pest} pressure persists in a ${env.environment}`, columns: env.risks.slice(0, 3), priority: 3 });

  // ── What happens at a visit ──
  const method = sec("service_methodology");
  const steps = own("service_methodology")?.items.length || !stepsFor(p) ? { title: once ? "How the work is carried out" : "What happens at each visit", items: method?.items ?? [] } : stepsFor(p)!;
  if (steps.items.length) push({ id: "steps", kind: "steps", title: steps.title, items: steps.items.slice(0, 5), priority: devicesOnly ? 2 : 3 });

  // ── Scope ──
  push(scopeHeading(p));
  push(scopeBlock(p, programText(p, sections)));

  // ── How the route is shared between visits ──
  if (devicesOnly && p.programs.length === 1) {
    const turn = rotationStats(scopeOf(p, p.programs[0]));
    if (turn) push({ id: "rotation", kind: "stats", title: "How the rotation works", stats: turn, priority: 2 });
  }
  const rot = p.programs.map((pr) => rotationCheck(p.property, pr)).find(Boolean);
  if (rot)
    push({
      id: "apartments",
      kind: "bigNumber",
      title: "Apartment rotation",
      value: String(rot.aptsPerVisit),
      caption: `Up to ${rot.aptsPerVisit} units / visit`,
      text: `At the stated capacity, reaching all ${rot.units.toLocaleString("en-US")} apartments takes about ${rot.cycleMonths} month${rot.cycleMonths === 1 ? "" : "s"} (${rot.monthlyCapacity.toLocaleString("en-US")} apartment services per month), assuming access is provided. High-activity apartments may be revisited, but those follow-ups do not replace the underlying rotation. This finds unreported activity and keeps response consistent across the property.`,
      priority: 2,
    });

  // ── Reporting ──
  const docs = sec("documentation") ?? sec("reporting_capability");
  if (docs && !(devicesOnly && docs.source === "template")) push({ id: "records", kind: "note", text: prose(docs.body)[0] || docs.items.map((i) => i.title).join(", "), priority: 2 });
  if (svc.some((s) => RODENT_SERVICES.includes(s)) && !isStationJob(p)) push({ id: "exclusion-note", kind: "note", text: "Entry points and structural gaps found during service are documented with recommended corrections.", priority: 3 });
  const review = sec("review_milestones");
  if (review && !once && !(devicesOnly && review.source === "template")) push({ id: "review", kind: "paragraph", text: prose(review.body)[0] || "", priority: 3 });

  return { hero: heroFor(p), blocks: [...blocks.filter((b) => b.kind !== "paragraph" || b.text), ...closingBlocks(p, sections)], source: "rules", updatedAt: new Date().toISOString() };
}
