import type { DesktopSurface } from "@/components/desktop/eligibility";
import { approvalState } from "../actions";
import { frequencyLabel } from "../engine/frequency";
import { formatMoney } from "../engine/money";
import { handoffState } from "../ops/store";
import { exportConflicts, runQC } from "../qc";
import { doorsOf, planOf } from "../engine/labor";
import { chargesOf, openOf, UNIT_LABEL } from "../quote/charges";
import { doorNoun } from "../quote/labor";
import { termsOf } from "../quote/ledger";
import { openQuestion, routesOf } from "../quote/understood";
import type { Proposal } from "../types";

/** What moves a sale forward now, and why. Always one thing. */
export interface NextStep {
  label: string;
  why: string;
  to: DesktopSurface | "chat";
}
export function nextStep(p: Proposal): NextStep {
  const q = openQuestion(p);
  if (q?.blocking) return { label: "Answer one question", why: q.text, to: "chat" };
  const wrong = exportConflicts(runQC(p));
  if (wrong.length) return { label: "Fix the proposal", why: "Its text says something else than your quote.", to: "review" };
  const handed = handoffState(p);
  if (handed === "sold") return { label: "Release to operations", why: "It is sold. The branch needs the work, the access and the contacts.", to: "handoff" };
  if (handed === "amended") return { label: "Release the changes", why: "The quote changed after the branch got it.", to: "handoff" };
  if (handed === "released") return { label: "Open the handoff", why: "Sold and handed to operations.", to: "handoff" };
  const approval = approvalState(p);
  if (approval === "superseded") return { label: "Approve the new version", why: "The quote changed after it was approved.", to: "review" };
  if (p.status === "sent" || p.status === "active") return { label: "Record the sale", why: "It is with the customer. When they accept, record it and hand it to operations.", to: "handoff" };
  if (p.status === "approved") return { label: "Send the proposal", why: "Approved and ready for the customer.", to: "review" };
  if (p.status === "awaiting_approval") return { label: "Approve the proposal", why: "It waits for the approval.", to: "review" };
  return { label: "Review and send", why: "Read the finished PDF, then send it.", to: "review" };
}

/** How far the sale is. Only what was recorded counts. */
export const STAGES = ["Draft", "Approved", "Sent", "Sold", "With operations"] as const;
export function stageOf(p: Proposal): number {
  if (handoffState(p) === "released") return 4;
  if (p.sold) return 3;
  if (p.status === "sent" || p.status === "active") return 2;
  return approvalState(p) === "current" || p.status === "approved" ? 1 : 0;
}

export interface DealFact {
  label: string;
  value: string;
  note: string;
}
const num = (n: number) => n.toLocaleString("en-US");
const money = (cents: number) => formatMoney(cents).replace(/\.00$/, "");

/** The deal in three facts: what is done, how often, and what it is priced by. */
export function dealFacts(p: Proposal): DealFact[] {
  const [first] = p.programs;
  if (!first) return [];
  const several = p.programs.length > 1,
    once = first.chargeType === "one_time";
  const r = routesOf(first)[0],
    c = r?.coverage,
    doors = planOf(first) ? doorsOf(first) : null;
  const scope: DealFact = several
    ? { label: "Scope", value: `${p.programs.length} services`, note: p.programs.map((x) => x.name).join(", ") }
    : r
      ? { label: "Scope", value: `${num(r.total)} ${r.noun}`, note: once ? "Done once" : c!.rotates ? `${num(Math.round(c!.perVisit))} at each service` : "All of them at every service" }
      : doors
        ? { label: "Scope", value: p.property.apartmentCount ? `${num(p.property.apartmentCount)} ${doorNoun(p)}` : first.name, note: once ? "Done once" : `${doors.map(num).join(", then ")} at each service` }
        : { label: "Scope", value: first.name, note: first.apartmentsPerVisit ? `${num(first.apartmentsPerVisit)} apartments at each service` : "" };
  const kinds = [...new Set(p.programs.map((x) => (x.chargeType === "one_time" ? "One-time work" : frequencyLabel(x.frequency))))];
  const schedule: DealFact = { label: "Schedule", value: kinds[0], note: kinds.length > 1 ? kinds.slice(1).join(", ") : !several && c?.rotates ? `All ${num(r!.total)} checked ${c.cycle}` : "" };
  const charges = chargesOf(p).filter((x) => x.cents > 0 && x.phase !== "option");
  const main = openOf(p).length ? undefined : (charges.find((x) => x.phase === "recurring") ?? charges[0]);
  // The services of an unequal rotation are one price in several amounts.
  const turns = main?.step ? charges.filter((x) => x.step && x.programId === main.programId) : [];
  const amount = main && (turns.length ? `${money(Math.min(...turns.map((x) => x.cents)))} to ${money(Math.max(...turns.map((x) => x.cents)))}` : money(main.cents));
  const rest = charges.filter((x) => x !== main && !turns.includes(x));
  const start = rest.find((x) => x.phase === "initial");
  const free = termsOf(p).some((t) => t.kind === "initial_fee" && t.state !== "confirmed");
  const price: DealFact = main
    ? { label: "Price basis", value: `${amount} ${UNIT_LABEL[main.unit]}`, note: !main.confirmed ? "Worked out by the app, not confirmed yet" : rest.length > 1 || (rest.length && !start) ? `${rest.length} more ${rest.length === 1 ? "price" : "prices"} on the quote` : start ? `${money(start.cents)} to start` : free ? "No initial charge" : "" }
    : { label: "Price basis", value: "No price yet", note: "" };
  return [scope, schedule, price];
}
