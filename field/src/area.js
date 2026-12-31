/* Source-specific square footage for a single public record.
   There is no conversion from land or a mapped footprint to occupied space.
   Assemble a site with Domain.assemble before merging any web estimates. */
(function(){
'use strict';
const positive=n=>Number.isFinite(n)&&n>=1&&Number.isSafeInteger(Math.round(n));
const detroit='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/';
const parcel=detroit+'Parcels_Current/FeatureServer/0/query';
const outlines=detroit+'Commercial_Industrial_or_Institutional_Building_Footprints/FeatureServer/0/query';
const usa='https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query';
const county='https://gisservices.oakgov.com/arcgis/rest/services/Enterprise/EnterpriseOpenParcelDataMapService/MapServer/1/query';
const plant='https://detroitmi.gov/news/grounded-stays-and-grows-detroit-mayor-and-degc-celebrate-ev-makers-official-grand-opening';
const sqFtPerAcre=43560;

// For a missing area attribute use only closed, unambiguous WGS84 outlines.
// A local ellipsoidal scale projects the small site to feet before integration.
// Count cutouts by containment, independent of exterior ring winding. Reject
// self-intersections, overlap and shared edges to avoid double counting.
function mapped(rings,stats={}){
 if(!Array.isArray(rings)||!rings.length||rings.length>150)return;
 const [x,y]=Array.isArray(rings[0]?.[0])?rings[0][0]:[];
 if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(y)>=90||Math.abs(x)>180)return;
 const rad=Math.PI/180,lat=y*rad,e2=0.00669437999014;
 const den=1-e2*Math.sin(lat)**2,scale=6378137*rad/.3048;
 const sx=scale*Math.cos(lat)/Math.sqrt(den),sy=scale*(1-e2)/den**1.5;
 const polys=[],edges=[];
 const equal=(p,q)=>p[0]===q[0]&&p[1]===q[1];
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 for(const ring of rings){
  if(!Array.isArray(ring)||ring.length<4||edges.length+ring.length>2500)return;
  const pts=[];
  for(const point of ring){
   if(!Array.isArray(point))return;
   const [lon,lat]=point;
   if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>=90||Math.abs(lon-x)>.1||Math.abs(lat-y)>.1)return;
   const p=[(lon-x)*sx,(lat-y)*sy];
   if(!pts.length||!equal(pts.at(-1),p))pts.push(p);
  }
  if(pts.length<4||!equal(pts[0],pts.at(-1)))return;
  let twice=0;
  for(let i=1;i<pts.length;i++){
   const a=pts[i-1],b=pts[i];
   twice+=a[0]*b[1]-b[0]*a[1];
   edges.push({pts,i,a,b,x1:Math.min(a[0],b[0]),x2:Math.max(a[0],b[0]),y1:Math.min(a[1],b[1]),y2:Math.max(a[1],b[1])});
  }
  if(!twice)return;
  polys.push({pts,area:Math.abs(twice)/2});
 }
 edges.sort((a,b)=>a.x1-b.x1);
 for(let i=0;i<edges.length;i++){
  const e=edges[i];
  for(let j=i+1;j<edges.length&&edges[j].x1<=e.x2;j++){
   const f=edges[j];
   if(e.y2<f.y1||e.y1>f.y2)continue;
   if(e.pts===f.pts&&[1,e.pts.length-2].includes(Math.abs(e.i-f.i)))continue;
   if(cross(e.a,e.b,f.a)*cross(e.a,e.b,f.b)<=0&&cross(f.a,f.b,e.a)*cross(f.a,f.b,e.b)<=0)return;
  }
 }
 function contains(pts,[x,y]){
  let inside=false;
  for(let i=1;i<pts.length;i++){
   const [a,b]=pts[i-1],[c,d]=pts[i];
   if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
 }
 let sum=0;
 stats.outlines=0;
 for(const p of polys){
  const depth=polys.filter(q=>q!==p&&contains(q.pts,p.pts[0])).length;
  sum+=p.area*(depth%2?-1:1);
  if(depth%2===0)stats.outlines++;
 }
 // Avoid implying survey precision from an outline.
 return sum>=10000?Math.round(sum/100)*100:sum>=100?Math.round(sum/10)*10:Math.round(sum);
}

// A parcel ID can survive a split or a redevelopment. Check every footprint
// vertex against the matched parcel, including holes. A 30 ft tolerance is a
// display safeguard for offsets in different map layers, not a legal setback.
function geometryOK(site){
 const lot=site?.parcel,shapes=site?.footprints;
 if(!lot?.length||!shapes?.length)return true;
 const valid=rings=>Array.isArray(rings)&&rings.every(r=>Array.isArray(r)&&r.length>=4&&
  r.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<90)&&
  r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1]);
 if(!valid(lot)||!valid(shapes))return false;
 // Limit work for oversized responses. Only a verified parcel match is
 // eligible for displaying the corresponding combined footprint.
 const n=rings=>rings.reduce((total,r)=>total+r.length,0);
 if(n(lot)*n(shapes)>2000000)return false;
 const sx=365765*Math.cos(lot[0][0][1]*Math.PI/180),sy=364445;
 function matched([x,y]){
  let inside=false;
  for(const ring of lot)for(let i=1;i<ring.length;i++){
   const [a,b]=ring[i-1],[c,d]=ring[i];
   if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
   // Also accept points very close to an edge.
   const ux=(x-a)*sx,uy=(y-b)*sy,vx=(c-a)*sx,vy=(d-b)*sy;
   const t=Math.max(0,Math.min(1,(ux*vx+uy*vy)/(vx*vx+vy*vy||1)));
   if((ux-t*vx)**2+(uy-t*vy)**2<=30**2)return true;
  }
  return inside;
 }
 return shapes.every(r=>r.every(matched));
}

function PSArea(site,lead){
 if(!site||typeof site!=='object'||(lead?.parcelId&&site.parcelId&&lead.parcelId!==site.parcelId))return [];
 const rows=[],fields=site.fields||{},raw=site.areaRecords||{};
 const sources=Array.isArray(site.sources)?site.sources:[];
 function source(path){
  return sources.find(s=>{
   if(typeof s?.url!=='string'||!s.url.startsWith(path+'?'))return false;
   if(path!==parcel&&path!==outlines)return true;
   // A neighboring comparison parcel must never vouch for this site's size.
   const where=new URLSearchParams(s.url.slice(path.length+1)).get('where');
   return !!site.parcelId&&where?.includes("'"+site.parcelId+"'");
  });
 }
 const p=source(parcel),b=source(outlines),f=source(usa),c=source(county);
 const building=fields.building?.text||'',boundary=fields.boundary?.text||'';
 const retired=site.retired||raw.retired||/\bdemoli(?:shed|tion)\b|historical record only/i.test(building+' '+(fields.history?.text||''));
 function add(kind,sqft,label,estimated,...refs){
  if(!positive(sqft)||!refs.length||refs.some(r=>!r?.url))return;
  rows.push({kind,sqft:Math.round(sqft),label,estimated,sources:refs});
 }
 // Only accept the two original Detroit reader sentences in older captures.
 // Never parse arbitrary measurements, room counts or dimensions in AI prose.
 function archived(field,ref,match){
  if(site.areaRecords||!ref||!match||!Array.isArray(field?.sources)||!field.sources.some(s=>s?.url===ref.url))return;
  return Number(match[1].replaceAll(',',''));
 }
 if(!retired){
  const plantSource=lead?.id==='mi-grounded-fort'&&lead?.parcelId==='16000234.'&&site.parcelId===lead.parcelId&&
   Array.isArray(lead.sources)&&lead.sources.find(s=>s.url===plant);
  if(plantSource&&lead.event?.includes('50,000 sq ft manufacturing plant'))
   add('tenant',50000,'Announced plant space',false,plantSource);
  if(p){
   const floor=raw.floorSqft??archived(fields.building,p,building.match(/(?:^|\. )Assessor floor area across this parcel is ([\d,]+(?:\.\d+)?) sq ft\./));
   add('building',floor,'Assessor floor area · all buildings',false,p);
  }
  if((b||f)&&geometryOK(site)){
   const refs=b?[b]:c?[f,c]:[f];
   const stats={};
   const sqft=f&&positive(raw.footprintSqft)?raw.footprintSqft:mapped(site.footprints,stats);
   const floor=rows.find(row=>row.kind==='building')?.sqft;
   // Canopies, detached structures and stale records can produce a much larger
   // outline than the assessor floor area. Avoid presenting a conflicting
   // modeled value as an alternative building size.
   const label=stats.outlines>1?'Combined mapped footprints':'Mapped footprint';
   if(!floor||sqft<=floor*2)add('footprint',sqft,floor&&sqft>floor*1.25?label+' · verify extent':label,true,...refs);
  }
 }
 if(p||c){
  const match=boundary.match(/^Parcel [A-Z0-9.\-]+ • ([\d,]+(?:\.\d+)?) (acres|sq ft)\b/);
  const historic=archived(fields.boundary,p,match);
  const land=raw.parcelSqft??(match?.[2]==='sq ft'?historic:null);
  const acres=raw.parcelAcres??(match?.[2]==='acres'?historic:null);
  if(p&&positive(land))add('parcel',land,'Assessor land area',false,p);
  else if(p&&Number.isFinite(acres)&&acres>0)
   add('parcel',Math.round(acres*sqFtPerAcre/100)*100,'Land from assessor acreage',true,p);
  else add('parcel',mapped(site.parcel),'Mapped parcel land',true,p||c);
 }
 return rows;
}
PSArea.geometryOK=geometryOK;
// Normalize the reader result before combining it with web research. Never
// modify the stored capture or hide the source references from the reviewer.
PSArea.checked=function checked(site){
 if(!site||geometryOK(site)||site.retired||site.areaRecords?.retired)return site;
 const floor=PSArea(site).find(a=>a.kind==='building');
 const text=(floor?'Assessor floor area across this parcel is '+floor.sqft.toLocaleString('en-US')+' sq ft. ':'')+
  'The mapped outline could not be reconciled with the parcel. Ask for current plans to confirm the building and service area.';
 const building={text,status:floor?'documented':'unknown',sources:floor?.sources||[]};
 return {...site,footprints:[],fields:{...site.fields,building}};
};
if(typeof window!=='undefined')window.PSArea=PSArea;
if(typeof module!=='undefined'&&module.exports)module.exports=PSArea;
})();
