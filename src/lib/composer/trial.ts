import type { AIMeta } from "../ai/meta";
import { AIError, aiCall } from "../client";
import { deleteProposal } from "../actions";
import { AIS, madeBy, type AIName } from "../ai/who";
import { db, getSettings, type StudioDB } from "../db";
import { formatMoney } from "../engine/money";
import { readRequest } from "../negotiation/read";
import { exportConflicts, runQC } from "../qc";
import { chargesOf } from "../quote/charges";
import type { ID, Proposal } from "../types";
import { composeTurn, TurnError } from "./run";
import { inUnits } from "../desktop/scope";

/**
 * One tap in Settings: a made-up job goes through everything a real one goes through, with this
 * device's own key and standard. Claude writes it and changes it, the PDF is made and checked, and a
 * customer's request is read. The sample is deleted at the end, also when something fails.
 */

export type TrialStep = "write" | "change" | "pdf" | "request";
export const TRIAL_LABEL: Record<TrialStep, string> = { write: "A proposal is written", change: "It is changed", pdf: "The PDF is made and checked", request: "The Negotiation Assistant reads a request" };
export interface TrialLine {
  step: TrialStep;
  ok: boolean;
  detail: string;
  secs: number;
}
export interface TrialReport {
  at: string;
  model: string | null;
  memory: AIMeta["memory"] | null;
  lines: TrialLine[];
}

const JOB = "Proposal for Maple Court Storage, a warehouse in Lansing, Michigan. They have 24 existing exterior rodent stations. Check them once a month at $180 per visit. No initial charge.";
const CHANGE = "Make it $195 per visit and shorten the opening.";
const CUSTOMER = "Could you come twice a month instead, for the same price per visit?";
const LEFT = "trial";

/** What the quote says, or what is wrong with it. */
export function trialQuote(p: Proposal, cents: number): { ok: boolean; detail: string } {
  const price = chargesOf(p).find((c) => c.phase === "recurring");
  const stations = p.programs.flatMap((pr) => pr.equipment).reduce((n, e) => n + e.quantity, 0);
  const visits = p.programs[0]?.frequency.kind;
  const ok = price?.cents === cents && price.unit === "visit" && stations === 24 && visits === "monthly" && p.programs.length === 1;
  return { ok, detail: `${stations} stations, ${visits?.replace("_", " ") ?? "no schedule"}, ${price ? `${formatMoney(price.cents)} ${inUnits(`per ${price.unit}`)}` : "no price"}${ok ? "" : `. Expected 24 stations, monthly, ${formatMoney(cents)} ${inUnits("per visit")}`}` };
}

/** A sample that an earlier, interrupted check left behind. */
export async function clearTrial(): Promise<void> {
  const id = (await db().meta.get(LEFT))?.value as ID | undefined;
  if (!id) return;
  await deleteProposal(id);
  await db().meta.delete(LEFT);
}

export async function runTrial(opts: { signal?: AbortSignal; onStep?: (s: TrialStep) => void; onLine?: (l: TrialLine) => void; /** A place of its own for the sample, apart from the real proposals. */ store?: StudioDB; /** The AI whose answers count. Another one's is a failure. */ ai?: AIName } = {}): Promise<TrialReport> {
  const { signal, store } = opts;
  const expected = (model: string | undefined, provider?: string) => {
    if (opts.ai && (provider === "local" || !model || madeBy(model).id !== opts.ai)) throw new Error(`${AIS[opts.ai].name} was asked, and the answer came from ${provider === "local" ? "the offline writer" : (model ?? "somewhere unknown")}.`);
  };
  const out: TrialReport = { at: new Date().toISOString(), model: null, memory: null, lines: [] };
  let p: Proposal | null = null;
  const step = async (s: TrialStep, run: () => Promise<{ ok: boolean; detail: string }>) => {
    if (signal?.aborted || (out.lines.length && !p)) return;
    opts.onStep?.(s);
    const t0 = Date.now();
    let r: { ok: boolean; detail: string };
    try {
      r = await run();
    } catch (e) {
      if (signal?.aborted) return;
      const f = e instanceof TurnError || e instanceof AIError ? e.fault : null;
      r = { ok: false, detail: f ? `${f.message} ${f.action}` : e instanceof Error ? e.message : "It stopped before it finished." };
    }
    const line = { step: s, ...r, secs: Math.round((Date.now() - t0) / 1000) };
    out.lines.push(line);
    opts.onLine?.(line);
  };
  const turn = async (request: string) => {
    const r = await composeTurn({ proposalId: p?.id ?? null, request, attachments: [], useAI: true, length: "auto", signal, ...(store ? { store } : {}) });
    p = r.proposal;
    if (!store) await db().meta.put({ key: LEFT, value: p.id });
    expected(r.turn.source?.model, r.turn.source?.provider);
    if (r.turn.source) [out.model, out.memory] = [r.turn.source.model ?? out.model, r.turn.source.memory ?? out.memory];
    return p;
  };
  if (!store) await clearTrial();
  try {
    await step("write", async () => {
      const r = trialQuote(await turn(JOB), 18000);
      // The memory belongs to this device. A copy of the app without one writes by the general rules.
      return { ...r, detail: `${r.detail}. ${out.memory === "master" ? "Written with your master memory" : "Your master memory isn’t loaded, so general rules were used"}.` };
    });
    await step("change", async () => trialQuote(await turn(CHANGE), 19500));
    await step("pdf", async () => {
      const { generateCustomerPdf, inspectPdf } = await import("../pdf/client");
      const qa = await inspectPdf(await generateCustomerPdf(p!, []));
      const text = qa.text ?? "";
      const wrong = [...exportConflicts(runQC(p!, qa)), ...qa.checks.filter((c) => c.status === "fail")].map((c) => c.detail);
      if (!text.includes("$195")) wrong.push("The new price is not in the document.");
      if (/\$180\b/.test(text)) wrong.push("The old price is still in the document.");
      return { ok: !wrong.length, detail: wrong.length ? wrong.join(" ") : `${qa.pageCount} ${qa.pageCount === 1 ? "page" : "pages"}, with the new price and none of the old one` };
    });
    await step("request", async () => {
      const { reading, meta } = await readRequest(aiCall, p!, CUSTOMER, "customer", await getSettings(), signal);
      if (opts.ai) expected(meta?.model, meta?.provider);
      const f = reading.moves.find((m) => m.kind === "frequency");
      const ok = f?.kind === "frequency" && f.frequency.kind === "twice_monthly";
      return { ok, detail: ok ? "Understood: two visits a month at the same price. Nothing was changed." : `Read as: ${reading.ask || reading.question?.text || "nothing"}` };
    });
  } finally {
    if (!store) await clearTrial();
  }
  return out;
}
