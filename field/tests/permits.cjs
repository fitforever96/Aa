/* Runs offline. For a public read-only end-to-end request use:
   node tests/permits.cjs --live */
'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
global.window=global;
require('../src/permits.js');
const {scan,inspections}=global.Permits;
const day=new Date(Date.now()-86400000).toISOString().slice(0,10);
const loc={address:'1942 Example St',zip_code:'48201',parcel_id:'001.0220-A',latitude:42.332,longitude:-83.131};
const p={...loc,record_id:'BLD2026-00001',issued_date:day,permit_type:'New',use_group:'F-1 306.2',proposed_use_type:'Factory'};
const v={establishment_id:111,inspection_id:44321,inspection_date:day,inspection_type:'Routine Inspection',num_core_violations:0,num_priority_violations:0,num_foundation_violations:0,is_in_compliance:'True'};
const s={...loc,establishment_id:111,establishment_name:'Demo Cafe',city:'Detroit',establishment_type:'Food Service Establishment',establishment_status:'Open'};
const nativeFetch=fetch;
function stub(...responses){
 const calls=[];
 global.fetch=async(link,opts)=>{
   const u=new URL(link);assert.equal(u.host,'services2.arcgis.com');
   assert.equal(opts.method,'GET');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.credentials,'omit');
   assert.doesNotMatch(u.searchParams.get('outFields'),/\*|owner|inspector|work_description/i);
   calls.push(u);
   if(opts.signal.aborted)throw opts.signal.reason;
   const value=responses.shift();
   if(value instanceof Error)throw value;
   return {ok:true,json:async()=>Array.isArray(value)?{features:value.map(attributes=>({attributes}))}:value};
 };
 return calls
}
test('Commercial only, dedupe site, keep parcel ID, date, source and coordinates',async()=>{
 const bad=[{permit_type:'Demolition'},{use_group:'R-1'},{proposed_use_type:'Residential over retail'},{issued_date:'2001-01-01'},{issued_date:'2099-01-01'},{record_id:"x' OR 1=1"},{address:'<unsafe>'},{proposed_use_type:'Unknown'}];
 const calls=stub([{...p,unneeded:'internal'},{...p,record_id:'BLD-002'},...bad.map((a,i)=>({...p,address:i+' Other St',...a}))]);
 const {opportunities:o}=await scan({days:90});
 assert.equal(o.length,1);assert.equal(o[0].parcelId,loc.parcel_id);assert.equal(o[0].lat,loc.latitude);assert.equal(o[0].lon,loc.longitude);
 assert.equal(o[0].date,day);assert.equal(o[0].category,'construction');
 assert.equal(o[0].role,'Plant manager');assert.match(o[0].opener,/dock seals/);assert.equal(o[0].sources.length,1);
 assert(!JSON.stringify(o).includes('internal'));assert.equal(new URL(o[0].sources[0].url).searchParams.get('where'),"record_id = 'BLD2026-00001'");
 assert.match(calls[0].searchParams.get('where'),/issued_date >= DATE/);
});
test('Only open, fixed Detroit businesses with a qualifying inspection result',async()=>{
 const v2=i=>({...v,establishment_id:i}),s2=i=>({...s,establishment_id:i,address:i+' Other St'});
 const calls=stub([v,{...v2(2),is_in_compliance:'False'},v2(2),{...v2(3),inspection_type:'Complaint'},v2(4),v2(5),v2(6),v2(7),{...v2(8),is_in_compliance:null}],
 [s,{...s2(4),establishment_status:'Temporarily Closed'},{...s2(5),city:'Elsewhere'},{...s2(6),establishment_type:'Mobile'},{...s2(7),establishment_name:'Example School'}]);
 const {opportunities:o}=await inspections({days:90});
 assert.equal(o.length,1);assert.equal(o[0].category,'inspection');assert.equal(o[0].name,'Demo Cafe');assert.match(o[0].event,/in compliance/);assert.match(o[0].event,/0 total findings/);
 assert.equal(o[0].sources.length,2);assert.equal(o[0].parcelId,loc.parcel_id);assert.equal(calls.length,2);
});
test('Counts never imply a current issue and null is distinct from zero',async()=>{
 for(const [n,phrase] of [[1,'1 total finding across'],[4,'4 total findings across'],[null,'']]){
   stub([{...v,num_core_violations:n}],[s]);
   const o=(await inspections()).opportunities[0];
   if(n===null)assert(!o.event.includes('total'));
   else {assert(o.event.includes(phrase));assert(o.event.includes('does not establish a pest issue'))}
 }
});
test('Never substitute a lead after a blocked, missing or invalid response',async()=>{
 const c=stub([]);assert.equal((await inspections()).opportunities.length,0);assert.equal(c.length,1);
 await assert.rejects(()=>scan({days:'30'}),/365/);
 stub({error:{}});await assert.rejects(()=>scan(),/could not return/);
 stub(new TypeError('network'));await assert.rejects(()=>inspections(),/unreachable/);
 const ctl=new AbortController();ctl.abort();await assert.rejects(()=>scan({signal:ctl.signal}),{name:'AbortError'});
});
if(process.argv.includes('--live'))test('Live public feeds, no records written to disk',async()=>{
 global.fetch=nativeFetch;
 for(const fn of [scan,inspections]){
   const result=await fn({days:90}),list=result.opportunities;
   assert(list.length);assert(list.every(o=>o.sources.length&&o.address&&o.date));
   console.log(fn.name,list.length,'qualifying locations');
   for(const link of list[0].sources){
     const q=await nativeFetch(link.url,{signal:AbortSignal.timeout(40000)});
     assert.equal(q.ok,true);assert.equal((await q.json()).features.length,1);
   }
 }
});
