// No network or paid requests. Real captured Detroit rows and controlled geometry inputs.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
for(const file of ['records','secondary','cadastre','domain'])require('../src/'+file+'.js');
const area=require('../src/area.js');
const leads=[...Records.leads,...Secondary];
const lead=id=>leads.find(l=>l.id===id);
const sample=id=>area(Domain.assemble(lead(id),Cadastre[id]),lead(id));
const burger='det-permit-BLD2026-01936';
const shape=(x,y,w,h=w)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
const original=Cadastre[burger];
function mapped(footprints){
 return area({...original,footprints,parcel:[],fields:{}}).find(row=>row.kind==='footprint')?.sqft;
}

test('The creamery floor area comes from the assessor and remains distinct from an estimated footprint and land',()=>{
 const [floor,foot,land]=sample(burger);
 assert.equal(window.PSArea,area);
 assert.equal(floor.kind,'building');assert.equal(floor.sqft,75482);assert.equal(floor.estimated,false);
 assert.match(floor.sources[0].url,/Parcels_Current/);
 assert.match(foot.sources[0].url,/Building_Footprints/);
 assert.equal(foot.kind,'footprint');assert.ok(foot.sqft>79000&&foot.sqft<82000);
 assert.equal(foot.estimated,true);assert.notEqual(foot.sqft,532*389);
 assert.equal(land.kind,'parcel');assert.equal(land.sqft,299300);assert.equal(land.estimated,true);
});
test('The stadium demolition retires earlier floors and mapped structures, not parcel land',()=>{
 const rows=sample('det-permit-BLD2026-00958');
 assert.deepEqual(rows.map(row=>row.kind),['parcel']);
 for(const s of [{retired:true},{areaRecords:{retired:true,floorSqft:75482}},{fields:{...original.fields,history:{text:'City record reports demolition.'}}}])
  assert.deepEqual(area({...original,...s}).map(r=>r.kind),['parcel']);
});
test('The plant announcement describes a different scope than parcel-wide floor area; sale prices do not become areas',()=>{
 const [plant,floor]=sample('mi-grounded-fort');
 assert.equal(plant.kind,'tenant');assert.equal(plant.sqft,50000);assert.match(plant.sources[0].url,/detroitmi.gov/);
 assert.equal(floor.kind,'building');assert.equal(floor.sqft,145822);
 const sale=sample('det-sale-4879107');
 assert.equal(sale[0].sqft,1500);assert.match(sale[0].sources[0].url,/Parcels_Current/);
 assert.deepEqual(area(lead('det-sale-4879107')),[]);
});
test('Mismatched parcels, untraceable prose and unsourced geometry cannot supply areas',()=>{
 assert.deepEqual(area(original,lead('mi-grounded-fort')),[]);
 assert.deepEqual(area({...original,parcelId:'0000000'}),[]);
 assert.deepEqual(area({...original,sources:[]}),[]);
 assert.deepEqual(area({...original,fields:{building:{text:'The tenant has 25,000 sq ft.',sources:original.sources}},parcel:[],footprints:[]}),[]);
 assert.deepEqual(area(null),[]);
});
test('Projection subtracts courtyards and rejects broken, self-crossing and overlapping outlines',()=>{
 const outer=shape(-83,42,.001),inner=shape(-82.9998,42.0002,.0005);
 const base=mapped([outer]);assert.ok(base>98000&&base<100000);
 for(const ring of [inner,inner.slice().reverse()])assert.ok(Math.abs(mapped([outer,ring])/base-.75)<.002);
 for(const rings of [[outer.slice(1)],[outer,outer],[outer,shape(-83.0002,42.0002,.001)],
  [[outer[0],outer[2],outer[1],outer[3],outer[0]]],[shape(-83,42,0)],[shape(-83,NaN,.001)],[shape(-83,42,1)]])
  assert.equal(mapped(rings),undefined);
});
test('Detroit public reader keeps floor and land as separate fields even when another source supplants the prose',async()=>{
 const {makePublic}=await import('../public.mjs');
 const fetchImpl=async url=>Response.json({features:url.includes('Parcels_Current')?[{
  attributes:{address:'8101 GREENFIELD',parcel_number:original.parcelId,total_square_footage:300001,total_acreage:6.87,total_floor_area:75482},
  geometry:{rings:original.parcel}
 }]:[]});
 const query=makePublic({fetchImpl});
 const {site}=await query({action:'detroit',input:{address:'8101 Greenfield, Detroit, MI'}});
 assert.deepEqual(area({...site,fields:{}}).map(({kind,sqft,estimated})=>[kind,sqft,estimated]),[['building',75482,false],['parcel',300001,false]]);
});
test('USA Structures square footage is a footprint only; Oakland County geometry measures land',async()=>{
 const {national}=await import('../national.mjs');
 const address='31435 Stephenson Hwy, Madison Heights, MI 48071';
 const point={coordinates:{x:-83.119921,y:42.523103},matchedAddress:'31435 STEPHENSON HWY, MADISON HEIGHTS, MI, 48071'};
 const region={attributes:{SITEADDRESS:'31435 STEPHENSON HWY',SITECITY:'MADISON HEIGHTS',SITESTATE:'MI',SITEZIP5:'48071',PIN:'2502327003'},geometry:{rings:[shape(-83.121,42.523,.001)]}};
 const building={attributes:{SQFEET:20489.09},geometry:{rings:[shape(-83.1208,42.5234,.0003)]}};
 const fetchImpl=async url=>Response.json(url.includes('census.gov')?{result:{addressMatches:[point]}}:
  {spatialReference:{wkid:4326},features:[url.includes('oakgov.com')?region:building]});
 const {site}=await national({address},{fetchImpl});
 const rows=area(site);assert.deepEqual(rows.map(r=>r.kind),['footprint','parcel']);
 assert.equal(rows[0].sqft,20489);assert.equal(rows[0].estimated,true);assert.equal(rows[0].sources.length,2);
 assert.equal(rows[1].estimated,true);assert.match(rows[1].sources[0].url,/oakgov.com/);
});
test('Every archived size has a positive value and source in the matching brief',()=>{
 for(const l of leads){
  const site=Domain.assemble(l,Cadastre[l.id]),before=JSON.stringify(site),rows=area(site,l);
  assert.equal(before,JSON.stringify(site));
  assert.equal(rows.length,new Set(rows.map(r=>r.kind)).size);
  for(const r of rows){
   assert.ok(Number.isSafeInteger(r.sqft)&&r.sqft>0);
   assert.ok(r.sources.length&&r.sources.every(ref=>site.sources.some(s=>s.url===ref.url)));
  }
 }
});

test('A distant outline cannot inflate the Mack Avenue estimate or survive in the corrected map',()=>{
 const record=Cadastre['det-inspection-51624735'];
 assert.equal(area.geometryOK(record),false);
 const safe=area.checked(record);
 assert.deepEqual(safe.footprints,[]);
 assert.equal(record.footprints.length,2);
 assert.match(safe.fields.building.text,/6,050 sq ft/);
 assert.doesNotMatch(safe.fields.building.text,/793 ft/);
 assert.deepEqual(area(safe).map(r=>r.kind),['building','parcel']);
 assert.deepEqual(area(safe),area(record));
 const live={...record,areaRecords:{floorSqft:6050,parcelSqft:37030}};
 assert.deepEqual(area(area.checked(live)).map(r=>r.sqft),[6050,37030]);
 assert.equal(area.geometryOK(Cadastre['mi-grounded-fort']),false);
 assert.equal(area.geometryOK(original),true);
 assert.match(area(original).find(r=>r.kind==='footprint').label,/Combined/);
});
test('A footprint in a parcel cutout is rejected. An implausibly large outline never supplies a competing size',()=>{
 const lot=shape(-83,42,.01),cutout=shape(-82.998,42.002,.004),outline=shape(-82.997,42.003,.001);
 const s={...original,parcel:[lot,cutout],footprints:[outline]};
 assert.equal(area.geometryOK(s),false);
 const closed={...s,parcel:[lot],areaRecords:{floorSqft:10000}};
 assert.equal(area.geometryOK(closed),true);
 assert.equal(area(closed).some(r=>r.kind==='footprint'),false);
});
test('All eight directory records retain the correct floor area scope or explicitly lack a confirmed floor area',()=>{
 require('../src/directory.js');
 require('../src/insight.js');
 const expected={
  'det-permit-BLD2026-01936':75482,'det-permit-BLD2026-00958':null,
  'det-permit-BLD2025-02769':null,'det-permit-BLD2026-00801':null,
  'det-inspection-51624735':6050,'det-permit-BLD2026-01949':null,
  'mi-grounded-fort':50000,'mi-nomad-michigan-central':null
 };
 for(const [id,size] of Object.entries(expected)){
  const l=lead(id),s=Domain.assemble(l,area.checked(Cadastre[id])),profile=Insight.profile(s,l);
  assert.ok(profile.directory);
  assert.equal(profile.primary?.sqft??null,size,id);
  if(id==='det-permit-BLD2026-00801')assert.ok(profile.areas.some(r=>r.sqft===276000&&r.planned));
 }
});
