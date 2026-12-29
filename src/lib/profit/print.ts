import type { EquipmentItem, Proposal } from "../types";
import { devicesText, profitOf, reviewOf, ROLE_LABEL, type Costs, type ReviewRule, type Sums } from "../engine/profit";
import { fmtNum } from "../engine/money";
import { PER_LABEL, SOURCE, hrs, pct, usd } from "./format";
import { reviewState, type Sheet } from "./sheet";

/** Everything on the printed worksheet, as text. */
export interface WorksheetModel {
  name: string;
  title: string;
  version: number;
  period: string;
  date: string;
  preparedBy: string;
  totals: { label: string; value: string; sub?: string; loss?: boolean }[];
  missing: string[];
  reminder: { label: string; text: string; reasons: string[]; rule: string };
  periods: string[][];
  revenue: string[][];
  options: string[];
  costs: string[][];
  assumptions: string[];
  versions: string[][];
  review: { head: string; detail: string; note: string } | null;
}

const REMINDER = { review: "Review suggested", basis: "Confirm review basis", unknown: "Needs confirmation", none: "No reminder at this amount" } as const;
const row = (name: string, s: Pick<Sums, "revenue" | "expenses" | "profit" | "margin" | "hours">) => [name, usd(s.revenue), usd(s.expenses), usd(s.profit), pct(s.margin), hrs(s.hours)];

export function worksheetModel(p: Proposal, costs: Costs, items: Pick<EquipmentItem, "id" | "purchaseCostCents">[], rule: ReviewRule, sheet: Pick<Sheet, "reviews" | "costs" | "log"> | null, now = new Date()): WorksheetModel {
  const f = profitOf(p, costs, items);
  const r = reviewOf(f, rule);
  const t = f.sums.combined;
  const several = f.jobs.length > 1;
  const last = reviewState(sheet, p);
  const date = (iso: string | Date) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const n = (x: number) => fmtNum(x, Number.isInteger(x) ? 0 : 1);
  return {
    name: p.customer.name || p.property.name || p.title,
    title: p.title,
    version: p.quote?.version ?? 1,
    period: f.period,
    date: date(now),
    preparedBy: p.document.preparedBy.map((x) => x.name).filter(Boolean).join(", "),
    totals: [
      { label: "Revenue", value: usd(t.revenue) },
      { label: "Estimated expenses", value: usd(t.expenses), sub: t.expenses == null ? `${usd(t.known)} so far` : undefined },
      { label: "Estimated profit", value: usd(t.profit), sub: t.profit != null && t.profit < 0 ? "A loss" : undefined, loss: t.profit != null && t.profit < 0 },
      { label: "Margin", value: pct(t.margin), sub: t.profit != null && t.margin == null ? "No revenue" : t.markup != null ? `${pct(t.markup)} markup on cost` : undefined },
    ],
    missing: f.missing.map((m) => m.question),
    reminder: {
      label: REMINDER[r.state],
      text: r.text,
      reasons: r.reasons,
      rule: `${rule.confirmed ? "Rule confirmed by Finance." : "Working rule, not confirmed by Finance."} Compared by ${rule.by === "site" ? "site" : "opportunity"}, ${rule.charges === "all" ? "all charges" : "service and setup only"}, over ${rule.basis === "term" ? "the quoted term" : "one year"}. Sent to: ${ROLE_LABEL[rule.role]}.`,
    },
    periods: f.views.length > 1 ? [row("One-time work", f.sums.initial), row("Recurring service", f.sums.recurring), row("Combined", t)] : [],
    revenue: [...f.revenue.map((l) => [`${several && l.program && l.program !== l.label ? `${l.program}: ` : ""}${l.label}`, l.unit === "visit" || l.unit === "month" ? `${l.units ?? "?"} ${l.unit === "visit" ? "visits" : "months"} × ${usd(l.unitCents)}${l.confirmed ? "" : " (suggested price, not confirmed)"}` : `One time${l.confirmed ? "" : " (suggested price, not confirmed)"}`, usd(l.cents)]), ["Total revenue", "", usd(t.revenue)]],
    options: f.options.map((o) => `Optional and not counted: ${o.label}, ${usd(o.cents)}.`),
    costs: [...f.costs.map((l) => [l.label, l.formula || "Not answered yet", l.cents == null ? "Open" : SOURCE[l.by], usd(l.cents)]), ["Total expenses", t.expenses == null ? "Not complete" : "", "", usd(t.expenses)]],
    assumptions: [
      ...f.jobs.flatMap((j) => {
        const name = several ? `${j.name}: ` : "";
        const out: string[] = [];
        if (j.recurring) out.push(`${name}${j.visits == null ? "number of visits not confirmed" : `${n(j.visits)} visits over ${n(j.months)} months`} (${j.visitsNote.replace(/\.$/, "")}).`);
        if (j.recurring && j.time.minutes != null) out.push(`${name}${j.time.people} ${j.time.people === 1 ? "person" : "people"}, ${n(j.time.fixed ?? 0)} minutes besides devices${j.devices.filter((d) => d.perVisit > 0).map((d) => `, ${devicesText(d.perVisit, d.tag)} at ${n(j.time.each[d.id] ?? 0)} minutes each`).join("")}, at each visit.`);
        if (j.once) out.push(`${name}one-time work with ${j.once.people} ${j.once.people === 1 ? "person" : "people"}, ${n(j.once.hours)} hours a day, ${j.once.days} ${j.once.days === 1 ? "day" : "days"}.`);
        for (const d of j.devices) out.push(`${name}${devicesText(d.total, d.tag)}, ${d.buy ? `${n(d.buy)} to buy (${d.status})` : "already on site"}.`);
        return out;
      }),
      costs.wage != null ? `Labor cost ${usd(costs.wage)} per person, per hour. This is a cost, not the selling rate.` : "Labor cost per hour not answered.",
      ...(costs.other ?? []).map((o) => `${o.label}: ${usd(o.cents)} ${PER_LABEL[o.per]}.`),
      ...(costs.target != null ? [`Target margin ${pct(costs.target)}.`] : []),
      ...f.open,
    ],
    versions: (sheet?.log ?? []).map((v) => row(`Version ${v.version}, ${date(v.at)}`, v)),
    review: last.last
      ? {
          head: `${last.state === "outdated" ? "Superseded: " : ""}${last.last.decision === "ok" ? "Looks good" : "Needs changes"}`,
          detail: `${last.last.name}, ${ROLE_LABEL[last.last.role]}. Version ${last.last.version}, ${date(last.last.at)}.${last.why ? ` ${last.why}` : ""}`,
          note: last.last.note,
        }
      : null,
  };
}

/** The printable worksheet. Made on this device; nothing is sent anywhere. */
export async function worksheetPdf(p: Proposal, costs: Costs, items: EquipmentItem[], rule: ReviewRule, sheet: Sheet | null): Promise<Blob> {
  const [React, r, { WorksheetDocument }, { registerPdfFonts }, { withBase }] = await Promise.all([import("react"), import("@react-pdf/renderer"), import("../pdf/WorksheetDocument"), import("../pdf/ProposalDocument"), import("../base")]);
  registerPdfFonts(window.location.origin + withBase(""));
  const el = React.createElement(WorksheetDocument, { m: worksheetModel(p, costs, items, rule, sheet) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return r.pdf(el as any).toBlob();
}
