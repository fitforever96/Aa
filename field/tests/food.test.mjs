import {test} from 'node:test';
import assert from 'node:assert/strict';
import {food} from '../food.mjs';

// Test-only records never packaged into the browser dataset.
const now=Date.parse('2026-02-12T04:00:00Z');
const site={establishment_id:20,establishment_name:"QA's Restaurant",city:'DETROIT',zip_code:'48201',address:'100 Example St',establishment_type:'Food Service Establishment',establishment_status:'Open',latitude:42.35,longitude:-83.04};
const visit={establishment_id:20,inspection_id:42,establishment_name:site.establishment_name,inspection_date:'2026-02-10',inspection_type:'Routine Inspection',num_core_violations:2,is_in_compliance:'True'};
const cite={...visit,inspection_violation_id:'qa-c1',violation_code:'6-501.111',is_corrected:'True',corrected_date:'2026-02-11',problem_description:'Present in facility',area_description:'KITCHEN',sub_item:'flies',violation_description:'REMOVE-ME'};
const trash={...cite,inspection_violation_id:'qa-c2',violation_code:'5-501.113',is_corrected:'False',corrected_date:null,area_description:'REMOVE-ME',problem_description:'REMOVE-ME',sub_item:'REMOVE-ME'};
function fake({locations=[site],visits=[visit],citations=[cite,trash],seeds=citations,limited=false}={}){
 const urls=[];
 const opts={now,fetchImpl:async (url,request)=>{
   const u=new URL(url);urls.push(u);
   assert.equal(u.host,'services2.arcgis.com');assert.equal(request.redirect,'error');assert.equal(request.method,'GET');
   assert.doesNotMatch(u.searchParams.get('outFields'),/\*|inspector|owner|violation_description|correction_description/);
   const i=Number(u.pathname.split('/').at(-2));
   const a=u.searchParams.get('where').includes('violation_code IN')?seeds:[locations,visits,citations][i];
   return {ok:!!a,json:async()=>({features:a.map(attributes=>({attributes})),exceededTransferLimit:limited})};
 }};
 return {urls,opts};
}
const name={query:"QA's",days:30};
test('name and full address return dated inspection and separately identified citation statuses',async()=>{
 for(const query of ["QA's",'100 Example Street, Detroit, MI 48201','48201']){
   const {opts,urls}=fake();const {facilities}=await food({...name,query},opts);
   assert.equal(urls.length,3);assert.equal(facilities.length,1);
   const [f]=facilities;assert.equal(f.address,'100 Example St, Detroit, MI 48201');
   const [direct,related,summary]=f.records;
   assert.equal(direct.relevance,'direct');assert.match(direct.status,/Corrected 2026-02-11/);
   assert.match(direct.text,/kitchen · flies/);assert.equal(related.relevance,'related');assert.match(related.status,/No correction shown/);
   assert.equal(summary.relevance,'context');assert.match(summary.status,/marked in compliance/);assert(!JSON.stringify(f).includes('REMOVE-ME'));
   assert(!Object.hasOwn(direct,'amount'));
   assert.equal(new URL(direct.source.url).searchParams.get('where'),"establishment_id = 20 AND inspection_id = 42 AND inspection_violation_id = 'qa-c1'");
   assert.match(urls[1].searchParams.get('where'),/>= DATE '2026-01-13'.*<= DATE '2026-02-11'/);
 }
});
test('site keys separate shared-address tenants and reject stale operators and dates',async()=>{
 const {opts}=fake({locations:[site,{...site,establishment_id:21,establishment_name:'Other restaurant'}],
 visits:[visit,{...visit,inspection_id:99,establishment_name:'Previous owner'},{...visit,inspection_id:98,inspection_date:'2026-02-12'}],
 citations:[cite,cite,{...trash,inspection_id:99},{...trash,inspection_date:'2026-02-09'},{...trash,establishment_id:21}]});
 const {facilities}=await food({...name,query:'100 Example'},opts);assert.deepEqual(facilities.map(f=>f.records.length),[2,0]);
});
test('citywide pest and sanitation filters require explicit codes, never unrelated or near matches',async()=>{
 for(const [mode,key,code] of [['pest','direct','6-501.111'],['sanitation','related','5-501.113']]){
  const q={query:'',days:365,signal:mode};
  const {opts,urls}=fake({citations:[mode==='pest'?cite:trash]});const result=await food(q,opts);
  assert.equal(urls.length,4);assert(urls[0].searchParams.get('where').includes("'"+code+"'"));
  assert.equal(result.facilities[0].records[0].relevance,key);
  for(const extra of ['5-501.17','6-501.115','6-501.1110','6-202.15','3-501.16',mode==='pest'?'5-501.111':'6-501.111']){
    const {opts,urls}=fake({citations:[{...cite,violation_code:extra}]});
    assert.equal((await food(q,opts)).facilities.length,0);assert.equal(urls.length,1);
  }
 }
});
test('correction conflicts, missing citation data and truncated responses stay visible',async()=>{
 let a=await food(name,fake({citations:[{...cite,corrected_date:'2026-01-28'}]}).opts);
 assert.match(a.facilities[0].records[0].status,/Conflicting/);
 a=await food(name,fake({citations:null,limited:true}).opts);assert.match(a.warnings.join(' '),/Partial.*Citation details unavailable/);
 assert.deepEqual(a.facilities[0].records.map(r=>r.relevance),['context']);
 await assert.rejects(food({...name,query:''},fake({seeds:[cite],citations:null}).opts),{status:502});
});
test('reject arbitrary fields, bad periods, wildcards, invalid modes, and pre-aborted calls',async()=>{
 const {opts,urls}=fake();
 for(const x of [{query:'x%'},{query:'_'},{query:'a'},{query:'Foo; bar'},{query:'*'},{query:'A'.repeat(121)},{days:'90'},{signal:'all'},{notes:'private'}])await assert.rejects(food({...name,...x},opts),{status:400});
 await assert.rejects(food(name,{...opts,signal:AbortSignal.abort()}),{name:'AbortError'});
 assert.equal(urls.length,0);
});
test('count dates, not repeated rows, and distinguish protection of exterior openings from sanitation',async()=>{
 const extra={...cite,inspection_violation_id:'qa-alt'};
 const second={...cite,inspection_id:44,inspection_date:'2026-01-28',inspection_violation_id:'qa-earlier'};
 const openings={...cite,violation_code:'6-202.15',inspection_violation_id:'qa-doors'};
 const {opts}=fake({visits:[visit,second],citations:[extra,second,openings,trash,cite]});
 const [f]=(await food(name,opts)).facilities;
 assert.deepEqual(f.citationDays,{pest:2,sanitation:1,prevention:1,exclusion:1});
 assert.equal(f.records[0].correctedDate,'2026-02-11');
 assert.equal(f.records.find(r=>r.code==='6-202.15').relevance,'related');
});
test('prevention discovery joins exact codes to their field topics and counts each day once',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const context={window:{}};
 runInNewContext(readFileSync(new URL('../src/signals.js',import.meta.url),'utf8'),context);
 const groups={storage:['3-305.11','4-903.11'],cleaning:['4-601.11','4-602.11','4-602.12','4-602.13'],moisture:['5-205.15','6-501.18','6-202.19'],envelope:['6-202.15','6-202.16']};
 const codes=Object.values(groups).flat();
 const citations=codes.map(code=>({inspection_violation_id:'a-'+code.replace('.',''),inspection_id:42,inspection_date:visit.inspection_date,establishment_id:20,violation_code:code}));
 const {opts,urls}=fake({citations});
 const [f]=(await food({query:'',days:90,signal:'prevention'},opts)).facilities;
 assert.deepEqual(f.citationDays,{pest:0,sanitation:0,prevention:1,exclusion:1});
 const filter=urls[0].searchParams.get('where');assert.ok(!filter.includes('6-501.111')&&!filter.includes('6-501.12'));
 for(const [topic,group] of Object.entries(groups))for(const code of group){
   assert.ok(filter.includes("'"+code+"'"));const x=f.records.find(r=>r.code===code);
   assert.equal(x.topic,'prevention');assert.equal(x.relevance,'related');
   assert.equal(context.window.Signals.topic(x),topic);
   assert.doesNotMatch(x.title,/leak|standing water|infestation|unsealed|gap/i);
   if(topic==='moisture')assert.match(x.text,/does not establish a leak/);
 }
 assert.equal(context.window.Signals.topic({type:'inspection',relevance:'related',title:'Waste container plugs · 5-501.114'}),'waste');
 for(const code of ['6-501.111','5-501.112','6-202.150','6-501.12','4-602.131','3-501.16','5-205.11']){
   const {opts}=fake({citations:[{...cite,violation_code:code}]});
   assert.equal((await food({query:'',days:90,signal:'prevention'},opts)).facilities.length,0);
 }
});
test('repeated sanitation is found across the city by topic and day, and corrected items stay marked',async()=>{
 const rows=[[20,'6-501.12','2026-02-10'],[20,'4-601.11','2026-01-20'],[20,'5-501.113','2026-01-20'],[21,'6-501.12','2026-02-01'],[21,'5-501.113','2026-01-05'],[22,'6-202.15','2026-02-01'],[22,'6-202.15','2026-01-01']];
 const urls=[];
 const other={...site,establishment_id:21};
 const first={...visit},second={...visit,inspection_id:41,inspection_date:'2026-01-20'};
 const opts={now,fetchImpl:async url=>{
  const u=new URL(url);urls.push(u);
  const i=Number(u.pathname.split('/').at(-2)),stat=u.searchParams.get('groupByFieldsForStatistics');
  const data=stat?(u.searchParams.get('resultOffset')==='0'?rows.slice(0,4):rows.slice(4)).map(([establishment_id,violation_code,inspection_date])=>({establishment_id,violation_code,inspection_date,n:1})):
   [[site,other],[first,second],[{...cite,violation_code:'6-501.12',inspection_violation_id:'a'},{...cite,...second,violation_code:'4-601.11',inspection_violation_id:'b',is_corrected:'False',corrected_date:null}]][i];
  return {ok:true,json:async()=>({features:data.map(attributes=>({attributes})),exceededTransferLimit:!!stat&&u.searchParams.get('resultOffset')==='0'})};
 }};
 const {facilities,warnings,found,of}=await food({query:'',days:365,signal:'repeat'},opts);
 assert.deepEqual([found,of],[1,2]);
 // Two topics on two days are no repetition, and an opening is upkeep.
 assert.deepEqual(facilities.map(f=>[f.establishmentId,f.repeated]),[['20',{topic:'cleaning',days:2,last:'2026-02-10'}]]);
 assert.match(warnings.join(' '),/1 of 2 locations with a sanitation finding had the same topic on two or more days within 365 days/);
 assert.doesNotMatch(warnings.join(' '),/Partial/);
 assert.equal(urls.filter(u=>u.searchParams.has('groupByFieldsForStatistics')).length,2);
 assert.match(urls.find(u=>u.pathname.includes('/0/query')).searchParams.get('where'),/IN \(20\)/);
 const status=Object.fromEntries(facilities[0].records.filter(r=>r.code).map(r=>[r.date,r.status]));
 assert.match(status['2026-02-10'],/^Corrected/);assert.match(status['2026-01-20'],/^No correction/);
});
