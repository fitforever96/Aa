/* node tests/siteData.cjs --live executes public Detroit read-only checks. */
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../src/siteData.js');
const {lookup,batch}=global.SiteData;
const original=global.fetch;
const parcel='16000234.', street='4617 W FORT', address='4617 W Fort St, Detroit, MI';
const lon=-83.09137,lat=42.31042;
const rings=[[[lon,lat],[lon+.001,lat],[lon+.001,lat+.001],[lon,lat+.001],[lon,lat]]];
const geo={rings};
const prop={attributes:{parcel_number:parcel,address:street,total_acreage:3.51,total_floor_area:145822},geometry:geo};
const footprint={attributes:{parcel_number:parcel,address:street,status:'Current'},geometry:geo};
const compliance={attributes:{parcel_id:parcel,parcel_address:street,longitude:lon,latitude:lat,use_code_description:'LIGHT MANUFACTURING'}};
const unrelated={attributes:{parcel_number:'10005873.002L',address:'2001 15TH ST'},geometry:geo};
function stub({parcels=[prop],buildings=[footprint],checks=[compliance]}={}){
 const urls=[];
 global.fetch=async (url,options)=>{
  const u=new URL(url);urls.push([u,options]);
  const rows=u.pathname.includes('/Parcels_Current/')?parcels:u.pathname.includes('/bseed_')?checks:buildings;
  return {ok:true,json:async()=>Array.isArray(rows)?{features:rows}:rows};
 };
 return urls;
}
test('No public names, applicant details, owner data or credentials are requested',async()=>{
 const calls=stub();
 const {site,warnings}=await lookup({address});
 assert.equal(site.parcelId,parcel);assert.deepEqual(warnings,[]);assert.equal(calls.length,3);
 for(const [url,options] of calls){
  assert.equal(url.host,'services2.arcgis.com');assert.equal(url.protocol,'https:');
  assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.method,'GET');
  assert.doesNotMatch(url.searchParams.get('outFields'),/\*|name|owner|taxpayer|applicant|email|inspector|phone|amount/i);
 }
 assert.ok(calls.some(([u])=>u.searchParams.get('geometryType')==='esriGeometryMultipoint'));
 assert.deepEqual(site.footprints,rings);assert.deepEqual(site.parcel,rings);
 assert.equal(site.fields.building.status,'inferred');assert.match(site.fields.building.text,/145,822/);
 assert.equal(site.fields.boundary.status,'documented');assert.match(site.fields.boundary.text,/3.51 acres/);
 assert.equal(site.fields.history.status,'unknown');assert.ok(site.strategy.length>=4);
 for(const k of ['environment','docks','waste','people','locations','water'])assert.equal(site.fields[k].status,'unknown');
 assert.equal(site.sources.length,3);
 for(const s of site.sources)assert.ok(new URL(s.url).searchParams.get('where').includes(parcel));
});
test('Address variants preserve ordinal and remove unit from public requests',async()=>{
 const calls=stub();
 await lookup({address:'2401 20th Street Suite 410, Detroit, MI 48216'});
 assert.ok(calls.some(([u])=>u.searchParams.get('where')?.includes('2401 TWENTIETH')));
 assert.ok(calls.every(([u])=>!u.href.includes('410')));
});
test('Invalid or outside city requests do not issue a query',async()=>{
 const calls=stub();
 for(const a of [{address:'4617 W Fort St, Ann Arbor, MI'},{address:'4617 W Fort St, Detroit, OH'},{address:'4617 W Fort St; DROP'},{parcelId:"' OR 1=1 --"},{}]){
  const r=await lookup(a);assert.equal(r.site,null);assert.ok(r.warnings.length);
 }
 assert.equal(calls.length,0);
});
test('No guessing among different IDs, or if only nearby records are returned',async()=>{
 stub({parcels:[prop,{...unrelated,attributes:{...unrelated.attributes,address:street}}]});
 assert.equal((await lookup({address})).site,null);
 stub({parcels:[unrelated],checks:[],buildings:[]});
 assert.equal((await lookup({address,lat,lon})).site,null);
});
test('Missing geometry, failed queries, and retired records never become made-up data',async()=>{
 stub({parcels:{error:{code:400}},buildings:[{...footprint,attributes:{...footprint.attributes,status:'Removed'}}]});
 const r=await lookup({address});
 assert.deepEqual(r.site.footprints,[]);assert.deepEqual(r.site.parcel,[]);
 assert.equal(r.site.fields.building.status,'unknown');assert.equal(r.site.fields.boundary.status,'unknown');assert.ok(r.warnings.length);
});
test('No answer is told apart from no match, and the dot of a parcel number stays out of sentences',async()=>{
 stub({parcels:{error:{code:503}},buildings:{error:{code:503}},checks:{error:{code:503}}});
 const silent=await lookup({address});
 assert.equal(silent.site,null);assert.equal(silent.failed,true);assert.doesNotMatch(silent.warnings.join(' '),/No exact/);
 stub({parcels:[],buildings:[],checks:[]});
 const none=await lookup({address});
 assert.equal(none.site,null);assert.equal(none.failed,undefined);assert.match(none.warnings.join(' '),/No exact Detroit parcel match/);
 stub();const {site}=await lookup({address});
 assert.equal(site.parcelId,parcel);assert.match(site.strategy[0].detail,/Review parcel 16000234 with/);assert.match(site.fields.boundary.text,/^Parcel 16000234 • /);
});
test('Parcel keys isolate adjacent records in a batch and do not silently override street discrepancies',async()=>{
 stub({parcels:[prop,unrelated]});
 const r=await batch([{address,parcelId:parcel,lat,lon},{parcelId:'10005873.002L',lat,lon},{parcelId:'10005873.002L',address,lat,lon}]);
 assert.equal(r[1].site.footprints.length,0);assert.equal(r[0].site.footprints.length,1);
 assert.equal(r[1].site.name,'2001 15TH ST');assert.ok(r[2].warnings.length);
});
test('Demolition records qualify historical geometry and suggested walkthrough',async()=>{
 stub({checks:[{attributes:{...compliance.attributes,latest_inspection_result:'Demolished',latest_inspection_date:'2026-06-25'}}]});
 const {site,warnings}=await lookup({address});
 assert.match(site.fields.building.text,/Historical record only/);assert.match(warnings[0],/demolition/);
 assert.ok(site.strategy.some(step=>step.detail.includes('demolition')));
});
test('Cancellation propagates and never reports an empty successful result',async()=>{
 const calls=stub();const ac=new AbortController();ac.abort(new Error('stop'));
 await assert.rejects(lookup({address,signal:ac.signal}),/stop/);assert.equal(calls.length,0);
});
if(process.argv.includes('--live'))test('Public city data • address-only lookup, parcel and footprint geometry',async()=>{
 global.fetch=original;
 const res=await batch([{address},{address:'2001 15th St, Detroit, MI'}],undefined,{timeout:45000});
 assert.equal(res[0].site?.parcelId,'16000234.',JSON.stringify(res[0].warnings));
 assert.equal(res[1].site?.parcelId,'10005873.002L',JSON.stringify(res[1].warnings));
 assert.ok(res[0].site.footprints.length>0);
 for(const x of res)assert.ok(x.site.parcel.length>0,JSON.stringify(x.warnings));
});
