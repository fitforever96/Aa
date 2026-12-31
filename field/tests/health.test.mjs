import {test} from 'node:test';
import assert from 'node:assert/strict';
import {health} from '../health.mjs';
// Synthetic parser tests only. No fixtures enter the application.
const base={kind:'nursing',state:'MI'};
const nh={provider_name:'Test & Co',provider_address:'100 Main Street',citytown:'Detroit',state:'MI',zip_code:'48201',cms_certification_number_ccn:'012341',number_of_certified_beds:'120',average_number_of_residents_per_day:'104.5',processing_date:'2026-11-01',telephone_number:'3135550100'};
const svc={...nh,survey_date:'2026-01-10',deficiency_prefix:'F',deficiency_tag_number:'0925',deficiency_corrected:'Correction date listed',correction_date:'2026-02-10',citation_under_idr:'Y',narrative:'private-text'};
const fine={...nh,penalty_date:'2026-01-10',penalty_type:'Fine',fine_id:'116',fine_amount:'2345.78'};
const hosp={...nh,facility_name:'Test Hospital',address:nh.provider_address,facility_id:'0123A1'};
const report={'Provider CCN':hosp.facility_id,'State Code':'MI','Street Address':'100 MAIN ST',City:'Detroit','Zip Code':'48201','Fiscal Year End Date':'2024-12-31','Number of Beds':'200','Number of Beds + Total for all Subproviders':'332'};
const datasets={'4pq5-n9py':[nh],'g6vv-u9sr':[fine],'r5ix-sfxw':[svc],'xubh-q36u':[hosp],cost:[report]};
const one={...base,ccn:'012341'},hos={kind:'hospital',state:'MI',ccn:'0123A1'};
function run(q,patch={},urls=[]){
 return health(q,{fetchImpl:async (url,opt)=>{
  urls.push(url);
  assert.equal(opt.redirect,'error');assert.equal(opt.credentials,'omit');
  const u=new URL(url);assert.equal(u.origin,'https://data.cms.gov');
  const key=u.pathname.startsWith('/data-api/')?'cost':u.pathname.split('/')[6];
  const values={...datasets,...patch}[key];
  if(!Array.isArray(values))return new Response('bad',{status:503});
  return Response.json(key==='cost'?values:{results:values,count:values.length});
 }});
}
test('Facility filters preserve leading zero, exact state, city, ZIP and separate capacity figures',async()=>{
 const urls=[];
 const {facilities:[f],records}=await run({...base,city:'detroit',name:'test',zip:'48201'},{},urls);
 assert.equal(f.ccn,'012341');assert.equal(f.certifiedBeds,120);assert.equal(f.occupancy,104.5);
 assert.equal(f.address,'100 Main Street, Detroit, MI 48201');
 assert.equal(records.length,0);assert.equal(urls.length,1);assert(!urls[0].includes('test'));
 assert.equal((await run({...base,city:'Troy'})).facilities.length,0);
});
test('F925 territory lookup requests the padded tag and rejects sanitation-only, non-F, and unrelated entries',async()=>{
 const urls=[];
 const {records,facilities}=await run({...base,pestOnly:true},{'r5ix-sfxw':[svc,{...svc,deficiency_tag_number:'0812'},{...svc,deficiency_prefix:'K'},{...svc,deficiency_tag_number:'0777'}]},urls);
 assert.equal(records.length,1);assert.equal(records[0].relevance,'direct');assert.equal(records[0].disputed,true);
 assert.equal(records[0].correctionDate,'2026-02-10');assert.deepEqual(facilities[0].records,records);
 assert.ok(!JSON.stringify(records).includes('private-text'));assert.ok(urls[1].includes('0925'));
});
test('F812 secondary territory lookup remains a non-pest signal',async()=>{
 const urls=[];
 const {records}=await run({...base,sanitationOnly:true},{'r5ix-sfxw':[svc,{...svc,deficiency_tag_number:'0812'}]},urls);
 assert.equal(records.length,1);assert.equal(records[0].relevance,'related');assert.equal(records[0].code,'F812');
 assert.ok(urls[1].includes('0812'));
});
test('Only the selected operator, facility and location can contribute enforcement history',async()=>{
 const {records,warnings}=await run(one,{'r5ix-sfxw':[svc,{...svc,deficiency_tag_number:'0584'},{...svc,deficiency_tag_number:'0814'}],
  'g6vv-u9sr':[fine,{...fine,fine_id:'117',provider_name:'Former'},{...fine,fine_id:'118',provider_address:'100 Main Street Suite 4'},{...fine,fine_id:'119',cms_certification_number_ccn:'123456'},{...fine,penalty_type:'Payment Denial'}]});
 assert.equal(records.length,5);
 assert.equal(records.find(r=>r.type==='fine').amount,2345.78);
 assert.equal(records.find(r=>r.type==='fine').relevance,'context');
 assert.equal(records.find(r=>r.type==='enforcement').amount,undefined);
 assert.ok(warnings.some(w=>w.includes('withheld')));
});
test('Partial history preserves evidence and shows a warning. Unavailable search fails distinctly from zero matches.',async()=>{
 const {records,warnings}=await run(one,{'g6vv-u9sr':null});
 assert.equal(records.length,1);assert.ok(warnings.some(w=>w.includes('unavailable')));
 await assert.rejects(run({...base,pestOnly:true},{'r5ix-sfxw':null}),e=>e.status===502);
 await assert.rejects(run(base,{'4pq5-n9py':null}),e=>e.status===502);
});
test('Hospital capacity requires exact matched historical period and excludes subprovider totals',async()=>{
 const f=(await run(hos)).facilities[0];
 assert.equal(f.hospitalBeds,200);assert.equal(f.bedPeriodEnd,'2024-12-31');assert.equal(f.certifiedBeds,undefined);
 for(const cost of [[{...report,'Street Address':'111 Other St'}],[report,{...report,'Number of Beds':'110'}],[{...report,'Number of Beds':''}]]){
  const r=await run(hos,{cost});assert.equal(r.facilities[0].hospitalBeds,undefined);assert.ok(r.warnings.length);
 }
});
test('Conflicting identifiers, absent values and bad inputs are contained',async()=>{
 const {facilities}=await run(one,{'4pq5-n9py':[nh,{...nh,provider_address:'101 Main Street'}]});assert.equal(facilities.length,0);
 const f=(await run(base,{'4pq5-n9py':[{...nh,number_of_certified_beds:'',average_number_of_residents_per_day:'Not Available'}]})).facilities[0];
 assert.equal(f.certifiedBeds,undefined);assert.equal(f.occupancy,undefined);
 for(const q of [null,{...base,notes:'secret'},{...base,zip:'123'},{...base,name:'https://other.org'}, {...base,state:'AA'},{...base,pestOnly:true,sanitationOnly:true},{...hos,pestOnly:true},{...one,name:'test'}])
  await assert.rejects(run(q),e=>e.status===400);
 const abort=new AbortController();abort.abort();await assert.rejects(health(base,{signal:abort.signal}),e=>e.name==='AbortError');
});
