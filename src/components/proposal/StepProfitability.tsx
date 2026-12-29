"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Badge, Callout, Card, Row, SectionTitle, Segmented, Spinner, TextField } from "@/components/ui";
import { db } from "@/lib/db";
import { aiFetch, useAIStatus, useOnline, useSettings } from "@/lib/client";
import type { ScopeReview } from "@/lib/ai/tasks/scope-review";
import { formatMoney } from "@/lib/engine/money";
import { dealRevenue, numberField, profit, sheetKey, type Values } from "@/lib/engine/profitability";
import { matchReport } from "@/lib/quote/match";
import type { StepProps } from "./types";

type Sheet = { stamp: string; costs: Values; visits: Values };
const money = (v?: number | null) => formatMoney(v, { showCents: false });
const percent = (v?: number | null) => v == null ? "—" : v.toFixed(1) + "%";

export function StepProfitability(props: StepProps) {
  return <Worksheet key={props.proposal.id} {...props} />;
}

function Worksheet({ proposal: p, pricing, goStep }: StepProps) {
  const key = sheetKey(p.id);
  const settings = useSettings();
  const ai = useAIStatus();
  const online = useOnline();
  const stamp = JSON.stringify([p.programs.map(pr => [pr.frequency,pr.billing,pr.equipment,pr.treatments,pr.zones,pr.technicians,pr.pricing]),
    p.document.options.contractMonths, dealRevenue(p), p.portfolioSchedules.length, p.specialtyItems.length]);
  const [data, setData] = useState<Sheet>();
  const [failed, setFailed] = useState(false);
  const [extra, setExtra] = useState("0");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ signature:string; review?:ScopeReview; error?:string }>();
  useEffect(() => {
    let live = true;
    db().meta.get(key).then(row => {
      if (live) setData(row?.value as Sheet ?? { stamp, costs:{}, visits:{} });
    }).catch(() => { if (live) { setFailed(true); setData({stamp, costs:{}, visits:{}}); } });
    return () => { live = false; };
  }, [key]);
  if (!data) return <Spinner />;
  const stale = data.stamp !== stamp;
  const save = (change: Partial<Sheet>) => {
    const next = { ...data, ...change };
    setData(next);
    void db().meta.put({key, value:next}).catch(() => setFailed(true));
  };
  const { costs, visits } = data;
  const setCost = (field:string, value:string) => save({costs:{...costs,[field]:value}});
  const field = (k:string, label:string, hint?:string) =>
    <TextField label={label} value={costs[k] ?? ""} placeholder="Enter value" inputMode="decimal"
      hint={costs[k] && numberField(costs[k]) == null ? "Use a positive number or zero, up to two decimals." : hint}
      onChange={v => setCost(k,v)} />;
  const deal = dealRevenue(p, visits);
  const issues = [...deal.problems, ...matchReport(p).findings.filter((f) => f.severity === "fail" && f.where !== "document").map((f) => `${f.title}: ${f.found}`)];
  const price = stale || issues.length ? null : deal.revenue;
  const base = profit(price,costs);
  const added = numberField(extra);
  const scenario = added == null ? null : profit(price,costs,added);
  const flat = costs.commission === "flat";
  const first = deal.rows[0];
  const unitTarget = scenario?.target != null && deal.rows.length === 1 && first.recurring && first.units > 0
    ? Math.max(0,Math.ceil((scenario.target-deal.once)/first.units)) : null;
  const equipment = p.programs.flatMap(pr => pr.equipment).filter(e=>e.quantity+e.reserveQuantity>0);
  const signature = JSON.stringify([stamp,data,extra]);
  const only = deal.rows.every(row => !row.recurring);
  const ask = async () => {
    setBusy(true);
    setReply(undefined);
    try {
      const payload = {
        scope:deal.rows.map((row,i) => ({
          billing:!row.recurring ? "one_time" : row.fixed ? "per_month" : "per_visit",
          visits:row.recurring ? row.count : 1,
          devices:p.programs[i].equipment.reduce((a,e)=>a+e.quantity,0),
          perVisit:p.programs[i].equipment.reduce((a,e)=>a+e.quantity*(row.recurring ? e.servicedFraction : 1),0),
          existing:p.programs[i].equipment.some(e=>e.status==="existing"), exteriorOnly:p.programs[i].equipment.length>0 && p.programs[i].equipment.every(e=>e.location==="exterior")
        })),
        scenario:!added ? "as_quoted" : added === deal.fullCoverageHours ? "all_devices" : "extra_work",
        targetStatus:scenario?.margin == null || scenario.goal == null ? "unknown" : scenario.margin < scenario.goal ? "below" : "meets"
      };
      const review = await aiFetch<ScopeReview>("/api/ai/scope-review",payload,settings);
      setReply({signature,review});
    } catch (err) {setReply({signature,error:err instanceof Error ? err.message : "Claude could not review this scope."});}
    finally {setBusy(false);}
  };
  const summary = [
    ["Revenue", money(price)], ["Expenses", money(base?.expenses)], ["Estimated profit", money(base?.earnings)], ["Margin", percent(base?.margin)]
  ];
  const label = only ? "One time" : `${deal.months} months`;
  const rows = <>
    {deal.rows.map(row=><Row key={row.id} label={row.name} value={money(row.amount+row.initial)}
      sub={row.recurring ? `${row.cadence} · ${row.count} visits · ${row.units} × ${money(row.rate)}${row.fixed ? " monthly" : " per visit"}${row.initial ? " + " + money(row.initial) + " upfront" : ""}` : "One time, including any separate equipment charge"} />)}
  </>;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="font-display text-2xl font-bold">Profitability</h2>
        <p className="text-xs text-ink3">Internal only · {label} · Saved separately on this device</p></div>
      <Badge tone={deal.review ? "warn" : "neutral"}>{issues.length || stale ? "Check quote" : deal.review ? "Review suggested" : "Optional review"}</Badge>
    </div>
    {failed && <Callout tone="red">Local storage failed. Keep this page open and verify your figures before leaving.</Callout>}
    {stale && <Callout tone="warn" title="The quote changed">
      Check visit counts, equipment and labor before reusing these costs.
      <button className="btn-secondary btn-sm ml-2" onClick={()=>save({stamp})}>Confirm reviewed inputs</button>
    </Callout>}
    {issues.length>0 && <Callout tone="warn">{issues.join(" ")} <button className="underline" onClick={()=>goStep(5)}>Check pricing</button></Callout>}
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4" aria-live="polite">
      {summary.map(([k,v],i)=><div key={k} className="card min-w-0 p-3 sm:p-4">
        <div className="eyebrow">{k}</div>
        <div className={`num mt-2 break-words font-display text-xl font-bold lg:text-2xl ${i>1 && base && base.earnings < 0 ? "text-red" : ""}`}>{v}</div>
      </div>)}
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
      <Card className="min-w-0">
        <SectionTitle action={<button className="btn-ghost btn-sm" onClick={()=>goStep(5)}>Pricing</button>}>From the proposal</SectionTitle>
        {rows}
        {deal.rows.filter(r=>r.recurring).map(r=><div className="mt-2" key={r.id}>
          <TextField label={`${r.name} · visits in term`} value={visits[r.id] ?? ""} inputMode="numeric"
            onChange={v=>save({visits:{...visits,[r.id]:v}})} placeholder={r.uncertain ? "Confirm visit count" : `${r.count} scheduled`}
            hint={r.fixed ? "Changes workload only. Billing is monthly." : "Leave blank to use the scheduled count when available."} />
        </div>)}
        <p className="mt-3 text-xs leading-relaxed text-ink3">Review is suggested when recurring service over the term or one time charges exceed $10,000 separately. Confirm the basis with your branch.</p>
        <SectionTitle>Costs for the entire {only ? "job" : "term"}</SectionTitle>
        <p className="mb-3 text-sm text-ink2">Enter zero where a cost does not apply. Blank fields keep the result incomplete.</p>
        <div className="grid grid-cols-2 gap-3">
          {field("hours","Total technician hours","All people and visits, including setup and travel.")}
          {field("wage","Cost per hour ($)","Use internal labor cost.")}
        </div>
        <button className="btn-ghost btn-sm mt-1 !h-auto whitespace-normal text-left" disabled={!!issues.length} onClick={()=>setCost("hours",String(deal.suggestedHours))}>Use estimated {deal.suggestedHours} hours</button>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {field("equipment","Equipment cost ($)",equipment.map(e=>`${e.quantity+e.reserveQuantity} ${e.name}`).join(", "))}
          {field("supplies","Materials ($)")}
        </div>
        <div className="my-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">Commissions</span>
          <Segmented size="sm" value={flat ? "flat" : "percent"} options={[{value:"percent",label:"% of revenue"},{value:"flat",label:"Dollars"}]}
            onChange={v=>{if(v!== (flat ? "flat" : "percent"))save({costs:{...costs,commission:v,sales:"",production:""}});}} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {field("sales",flat ? "Sales ($)" : "Sales (%)")}
          {field("production",flat ? "Production ($)" : "Production (%)")}
          {field("misc","Other costs ($)")}
          {field("target","Target margin (%)","Optional")}
        </div>
        {base ? <div className="mt-3">
          <Row label="Labor" value={money(base.labor)} /><Row label="Commissions" value={money(base.commission)} />
        </div> : <p className="mt-3 text-sm text-warn">Check the quote and all seven cost fields. Each commission rate must be 100% or less.</p>}
      </Card>
      <div className="min-w-0 space-y-4">
        <Card hud>
          <SectionTitle>What if the scope changes?</SectionTitle>
          <TextField label="Additional technician hours" inputMode="decimal" value={extra} onChange={setExtra} hint="This comparison leaves the saved price and costs unchanged." />
          <div className="mt-3 flex flex-wrap gap-2">
            {deal.fullCoverageHours > 0 && <button className="btn-secondary btn-sm !h-auto whitespace-normal" onClick={()=>setExtra(String(deal.fullCoverageHours))}>Check all devices every visit · +{deal.fullCoverageHours} h</button>}
            <button className="btn-ghost btn-sm" onClick={()=>setExtra("0")}>Reset</button>
          </div>
          {deal.fullCoverageHours > 0 && <p className="mt-2 text-xs text-ink3">Uses device service minutes only. Confirm travel and supplies separately.</p>}
          <div className="mt-4 divide-hair">
            <Row label="Change in profit" value={money(scenario && base ? scenario.earnings-base.earnings : null)} />
            <Row label="Scenario margin" value={percent(scenario?.margin)} />
            <Row label="Revenue at target" value={money(scenario?.target)} />
            {unitTarget != null && <Row strong label={first.fixed ? "Target per month" : "Target per visit"} value={money(unitTarget)} />}
          </div>
          {scenario && scenario.goal != null && scenario.target == null && <Callout tone="warn">No price can be suggested with these target and commission inputs.</Callout>}
        </Card>
        <Card>
          <SectionTitle>Claude scope review</SectionTitle>
          <p className="mb-3 text-sm text-ink2">Review the service plan and draft a question for the customer. Sends counts, billing type, scope flags and target status. Excludes names, dollar amounts and margin figures.</p>
          {ai?.configured && settings?.ai.consent ?
            <button className="btn-secondary btn-sm" disabled={!online||busy||!!issues.length||stale||added==null} onClick={ask}>{busy?"Reviewing…":!online?"Offline":"Ask Claude"}</button> :
            <Link className="btn-secondary btn-sm" href="/settings">Connect Claude</Link>}
          {reply?.signature===signature && <div role="status" className="mt-3 space-y-2 text-sm">
            {reply.error ? <p className="text-warn">{reply.error}</p> : <><p>{reply.review?.finding}</p><p className="font-semibold">{reply.review?.question}</p></>}
          </div>}
        </Card>
        <Card>
          <SectionTitle>Manager review</SectionTitle>
          <p className="mb-3 text-sm text-ink2">Print the current quote and cost breakdown for internal review. Scenarios stay separate. Costs are excluded from customer PDFs and regular backups.</p>
          <button className="btn-secondary btn-sm" disabled={!base || !price} onClick={()=>window.print()}>Print internal worksheet</button>
        </Card>
      </div>
    </div>
    {base && createPortal(<section id="internal-profit" className="hidden">
      <style>{`@media print {body:has(#internal-profit)>*:not(#internal-profit){display:none!important} #internal-profit{display:block!important;background:white!important;color:#111!important;font:14px/1.5 Arial;padding:18px} #internal-profit *{color:#111!important} #internal-profit h2{font-weight:bold;font-size:22px;margin:14px 0} #internal-profit h3{font-weight:bold;margin-top:18px;border-bottom:2px solid #D40027} #internal-profit p{margin:6px 0}}`}</style>
      <strong>ORKIN COMMERCIAL · INTERNAL ONLY · PRICE AND PROFIT</strong>
      <h2>{p.customer.name || p.property.name} · {label}</h2>
      <p>{p.title} · {p.document.date} · {p.document.preparedBy.map(a=>a.name).join(", ")}</p>
      {rows}
      <h3>Costs included</h3>
      <p>Labor · {costs.hours} hours × {money(Math.round(numberField(costs.wage)!*100))} = {money(base.labor)}</p>
      <p>Equipment · {money(Math.round(numberField(costs.equipment)!*100))} · {equipment.map(e=>`${e.quantity} ${e.name}`).join(", ")}</p>
      <p>Materials · {money(Math.round(numberField(costs.supplies)!*100))} · Other · {money(Math.round(numberField(costs.misc)!*100))}</p>
      <p>Commissions · {money(base.commission)} · {flat ? "Dollars" : "Percent of revenue"} · Sales {costs.sales} · Production {costs.production}</p>
      <h3>Quoted economics</h3>
      {summary.map(([k,v])=><p key={k}><strong>{k}</strong> · {v}</p>)}
      <h3>Manager review</h3>
      <p>Reviewed by ___________________________ &nbsp; Date ___________________</p>
    </section>,document.body)}
  </div>;
}
