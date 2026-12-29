import "fake-indexeddb/auto";
import { describe,it,expect } from "vitest";
import { dealRevenue, profit, reviewAbove, sheetKey } from "@/lib/engine/profitability";
import { Body } from "@/lib/ai/tasks/scope-review";
import { buildQuickProposal,parseBrief } from "@/lib/quick/brief";
import { StudioDB, setDB, ensureSeeded, exportBackup, saveProposal } from "@/lib/db";
import { deleteProposal } from "@/lib/actions";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { settings,version } from "./helpers";

const quote = (s:string) => buildQuickProposal(parseBrief(s),{settings,version,catalog:SEED_EQUIPMENT,capabilities:SEED_CAPABILITIES}).proposal;
const costs={hours:"72",wage:"50",equipment:"0",supplies:"1200",sales:"10",production:"0",misc:"0",target:"50"};
const brief="Service 120 existing exterior bait stations. Inspect 60 stations per visit, twice monthly for 12 months. No initial charge. No interior devices. $500 per visit.";
describe("Price and profit worksheet",()=>{
  it.each([999999,1000000,1000001])("applies the advisory strictly above $10k, %i cents",amount=>{
    expect(reviewAbove(amount,0)).toBe(amount>1000000);
    expect(reviewAbove(0,amount)).toBe(amount>1000000);
    expect(reviewAbove(600000,600000)).toBe(false);
  });
  it("keeps baseline and expanded coverage separate, charges one time equipment only once",()=>{
    const p=quote(brief);
    const d=dealRevenue(p);
    expect(d.revenue).toBe(1200000);
    expect(d.fullCoverageHours).toBe(48);
    expect(profit(d.revenue,costs)).toMatchObject({earnings:600000,margin:50});
    const alt=profit(d.revenue,costs,d.fullCoverageHours);
    expect(alt).toMatchObject({earnings:360000,margin:30,target:1800000});
    expect(alt!.target!/d.rows[0].units).toBe(75000);
    expect(dealRevenue(p)).toEqual(d);
    const job=quote("One-time installation only. Install 120 exterior bait stations. No interior devices. Flat total of $12,000 including all equipment.");
    expect(dealRevenue(job)).toMatchObject({once:1200000,recurring:0,revenue:1200000,review:true});
    expect(profit(dealRevenue(job).revenue,{...costs,hours:"48",equipment:"2400",supplies:"0"})).toMatchObject({earnings:600000,margin:50});
    p.programs.push(job.programs[0]);
    expect(dealRevenue(p).revenue).toBe(2400000);
  });
  it("distinguishes partial terms, calendar months and every other week",()=>{
    const p=quote(brief);
    const pr=p.programs[0];
    pr.frequency.kind="biweekly";
    expect(dealRevenue(p).recurring).toBe(1300000);
    p.document.options.contractMonths=11;
    expect(dealRevenue(p).revenue).toBeNull();
    expect(dealRevenue(p,{[pr.id]:"23"}).recurring).toBe(1150000);
    pr.frequency.kind="twice_monthly";
    pr.billing.method="fixed_monthly";
    pr.billing.fixedMonthlyApproved=true;
    expect(dealRevenue(p,{[pr.id]:"23"}).recurring).toBe(1100000);
    expect(dealRevenue(p,{[pr.id]:"1.5"}).revenue).toBeNull();
  });
  it("handles missing costs, impossible targets, dollar commissions, negative profit and zero revenue",()=>{
    expect(profit(1200000,{...costs,misc:""})).toBeNull();
    expect(profit(1200000,{...costs,misc:"-500"})).toBeNull();
    expect(profit(1200000,{...costs,misc:"0.02",target:"90"})?.target).toBeNull();
    expect(profit(0,costs)).toMatchObject({earnings:-480000,margin:null});
    expect(profit(1200000,{...costs,commission:"flat",sales:"1200"})).toMatchObject({earnings:600000,margin:50,target:1200000});
    expect(profit(1001,{...costs,sales:"50"})?.commission).toBe(501);
  });
  it("rejects extra account and cost data in the Claude review request",()=>{
    const input={scope:[{visits:24,devices:120,perVisit:60,exteriorOnly:true,existing:true,billing:"per_visit"}],scenario:"all_devices",targetStatus:"below"};
    expect(Body.safeParse(input).success).toBe(true);
    expect(Body.safeParse({...input,costs}).success).toBe(false);
    expect(Body.safeParse({...input,scope:[{...input.scope[0],customer:"PRIVATE"}]}).success).toBe(false);
  });
  it("isolates worksheet storage from backups and removes it with the proposal",async()=>{
    const d=new StudioDB("profit-"+Math.random());
    setDB(d);
    await ensureSeeded(d);
    const p=quote(brief);
    await saveProposal(p,d);
    await d.meta.put({key:sheetKey(p.id),value:{costs,secret:"PRIVATE_WORKSHEET_SENTINEL"}});
    expect(JSON.stringify(await exportBackup(d))).not.toContain("PRIVATE_WORKSHEET_SENTINEL");
    expect(JSON.stringify(await d.proposals.get(p.id))).not.toContain("PRIVATE_WORKSHEET_SENTINEL");
    await deleteProposal(p.id);
    expect(await d.meta.get(sheetKey(p.id))).toBeUndefined();
  });
});
