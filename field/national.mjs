/* Optional US lookup. The Census address-range point is never proof of a building.
   For Oakland County, a matching parcel supplies the spatial constraint.
   Elsewhere require a unique address on the federal structure feature itself. */
const census='https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
const oakland='https://gisservices.oakgov.com/arcgis/rest/services/Enterprise/EnterpriseOpenParcelDataMapService/MapServer/1/query';
const structures='https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query';
const words={NORTH:'N',SOUTH:'S',WEST:'W',EAST:'E',STREET:'ST',AVENUE:'AVE',ROAD:'RD',ROADWAY:'RDWY',DRIVE:'DR',BOULEVARD:'BLVD',PLACE:'PL',HIGHWAY:'HWY',LANE:'LN',COURT:'CT',PARKWAY:'PKWY',CIRCLE:'CIR',TERRACE:'TER',FREEWAY:'FWY'};
const clean=s=>String(s??'').toUpperCase().replaceAll('.','').replace(/\s+/g,' ').trim();
// Around Detroit half the main roads are called after their mile. Registers write FIVE MILE, 5 MILE and TWENTY-THREE MILE.
const units='ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN ELEVEN TWELVE THIRTEEN FOURTEEN FIFTEEN SIXTEEN SEVENTEEN EIGHTEEN NINETEEN'.split(' ');
const mile=s=>s.replace(new RegExp('\\b(?:(TWENTY|THIRTY)[ -]?)?('+units.join('|')+')?(?= MILE\\b)'),(all,tens,unit)=>all?String((tens==='TWENTY'?20:tens?30:0)+(unit?units.indexOf(unit)+1:0)):all);
const street=s=>mile(clean(s)).split(' ').map(x=>words[x]||x).join(' ');
const town=s=>clean(s).replace(/\bTWP$/,'TOWNSHIP').replace(/^ST /,'SAINT ').replace(/^MT /,'MOUNT ').replace(/^FT /,'FORT ');
const base=(u,p)=>u+'?'+new URLSearchParams(p);
const record=(text,...sources)=>({text,sources,status:'documented'});
const parse=a=>{
 if(typeof a!=='string'||a.length>160||/[\x00-\x1f]/.test(a))return;
 const m=/^(\d{1,7} [A-Z0-9]['A-Z0-9& -]{0,74}), *([A-Z]['A-Z -]{0,44}), *([A-Z]{2})(?:,? (\d{5})(?:-\d{4})?)?$/.exec(clean(a));
 if(!m||/\b(?:APT|SUITE|STE|UNIT|FLOOR)\b/.test(m[1]))return;
 return {street:street(m[1]),city:town(m[2]),state:m[3],zip:m[4],num:m[1].split(' ')[0]};
};
const match=(a,b)=>a&&b&&a.street===b.street&&a.city===b.city&&a.state===b.state&&!!b.zip&&(!a.zip||a.zip===b.zip);
const geoParams={outSR:'4326',returnGeometry:'true',f:'json'};
const valid=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<180&&Math.abs(y)<90;
const validRings=(r,x,y)=>Array.isArray(r)&&r.length>0&&r.length<1000&&r.every(k=>Array.isArray(k)&&k.length>=4&&k.length<50000&&k.every(p=>Array.isArray(p)&&p.length>=2&&valid(...p)&&Math.abs(x-p[0])<.05&&Math.abs(y-p[1])<.05)&&k[0][0]===k.at(-1)[0]&&k[0][1]===k.at(-1)[1]);
function envelope(rings){
 let w=180,e=-180,s=90,n=-90;
 for(const ring of rings)for(const [x,y] of ring){w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y);}
 return {x:(w+e)/2,y:(s+n)/2,box:[w,s,e,n].map(a=>a.toFixed(7)).join(',')};
}
function inside([x,y],rings){
 let yes=false;
 for(const ring of rings)for(let i=1;i<ring.length;i++){
  const [x1,y1]=ring[i-1],[x2,y2]=ring[i];
  if((y1>y)!==(y2>y)&&x<(x2-x1)*(y-y1)/(y2-y1)+x1)yes=!yes;
 }
 return yes;
}
/** Two spellings of one road at one point are one address. The same line twice is not understood and stays ambiguous. */
const onePlace=hits=>hits.length===1||hits.length>1&&new Set(hits.map(h=>h?.matchedAddress)).size===hits.length&&new Set(hits.map(h=>JSON.stringify([parse(h?.matchedAddress),h?.coordinates?.x,h?.coordinates?.y]))).size===1;
async function features(read,url){
 const d=await read(url);
 // Without a match some of these services leave the projection out. That is an empty answer, no failure.
 if(d?.error||!Array.isArray(d?.features)||d.exceededTransferLimit||d.features.length&&d.spatialReference?.wkid!==4326)throw Error('Unusable geometry response');
 return d.features;
}
export async function national({address}={}, {signal,fetchImpl=globalThis.fetch}={}){
 const none=warning=>({site:null,warnings:[warning]});
 signal?.throwIfAborted();
 const input=parse(address);
 if(!input)return none('Enter one US street address, city, two-letter state and optional ZIP. Leave out suite numbers.');
 const read=async url=>{
  const timeout=AbortSignal.timeout(11000);
  const r=await fetchImpl(url,{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([timeout,signal]):timeout});
  if(!r.ok)throw Error('Public service unavailable');
  return r.json();
 };
 const geourl=base(census,{address:address.trim(),benchmark:'Public_AR_Current',format:'json'});
 let d;
 try{d=await read(geourl)}catch{signal?.throwIfAborted();return none('US Census geocoding is unavailable. Please retry.')}
 const hits=d?.result?.addressMatches;
 if(!Array.isArray(hits)||!onePlace(hits))return none('No unique Census match. Check spelling, city, state and ZIP.');
 const hit=hits[0],matched=parse(hit?.matchedAddress),{x,y}=hit?.coordinates||{};
 if(!match(input,matched)||!valid(x,y))return none('Census did not confirm the full street, city, state and ZIP together. Check the address.');
 const site={id:'us-'+matched.zip+'-'+matched.street.replace(/[^A-Z0-9]+/g,'-'),address:matched.street+', '+matched.city+', '+matched.state+' '+matched.zip,
  name:'Commercial site',fields:{},lat:y,lon:x,parcel:[],footprints:[],strategy:[],sources:[{title:'US Census • Address range',url:geourl}]};
 const warnings=[];
 let county;
 if(matched.state==='MI'&&/^48[023]/.test(matched.zip)){
  const url=base(oakland,{where:"SITEADDRESS LIKE '"+input.num+" %' AND SITEZIP5 = '"+matched.zip+"'",outFields:'SITEADDRESS,SITECITY,SITESTATE,SITEZIP5,PIN',...geoParams});
  try{
   const rows=(await features(read,url)).filter(f=>{const a=f?.attributes;return match(matched,parse([a?.SITEADDRESS,a?.SITECITY,a?.SITESTATE+' '+a?.SITEZIP5].join(', ')))});
   if(rows.length===1&&validRings(rows[0].geometry?.rings,x,y)){
    county={title:'Oakland County • Open parcel data',url};site.sources.push(county);
    site.parcel=rows[0].geometry.rings;
    const pin=String(rows[0]?.attributes?.PIN||'');
    if(/^\d{10}$/.test(pin))site.parcelId=pin;
    const center=envelope(site.parcel);
    site.lat=center.y;site.lon=center.x;
    site.fields.boundary=record('Oakland County maps this address to '+(site.parcelId?'parcel '+pin:'one parcel')+'. Confirm shared access and service limits with the site team.',county);
   }else if(rows.length>1)warnings.push('Multiple county parcels share this address. Verify the exact property.');
  }catch{signal?.throwIfAborted();warnings.push('The Oakland County parcel lookup was unavailable.')}
 }
 if(!county)warnings.push('The Census point is an approximate street location. It does not verify occupancy or the entrance.');
 const params=county?{where:'1=1',geometry:envelope(site.parcel).box,geometryType:'esriGeometryEnvelope',outFields:'OBJECTID,SQFEET'}:
  {where:"PROP_ZIP = '"+matched.zip+"' AND PROP_ADDR LIKE '"+input.num+" %'",geometry:x.toFixed(6)+','+y.toFixed(6),geometryType:'esriGeometryPoint',distance:'1200',units:'esriSRUnit_Meter',outFields:'OBJECTID,PROP_ADDR,PROP_CITY,PROP_ST,PROP_ZIP,SQFEET,OUTBLDG,OCC_CLS'};
 const url=base(structures,{...params,inSR:'4326',spatialRel:'esriSpatialRelIntersects',...geoParams});
 try{
  const rows=await features(read,url);
  const candidates=rows.filter(f=>{
   const r=f?.geometry?.rings,a=f?.attributes;
   if(!validRings(r,x,y))return false;
   if(county)return r.every(ring=>ring.every(point=>inside(point,site.parcel)));
   return match(matched,parse([a?.PROP_ADDR,a?.PROP_CITY,a?.PROP_ST+' '+a?.PROP_ZIP].join(', ')));
  });
  if(candidates.length===1){
   const f=candidates[0],source={title:'FEMA / ORNL • USA Structures',url};
   site.sources.push(source);
   site.footprints=f.geometry.rings;
   const sqft=Number(f.attributes?.SQFEET);
   // SQFEET measures the footprint, never a tenant's floor area.
   site.areaRecords={footprintSqft:Number.isFinite(sqft)&&sqft>=1?sqft:null};
   const size=Number.isFinite(sqft)&&sqft>=1?' of about '+Math.round(sqft).toLocaleString('en-US')+' sq ft':'';
   site.fields.building=record('USA Structures maps one footprint'+size+(county?' with vertices inside this parcel.':' at this address.')+' Confirm the current structure and occupied floor area.',...(county?[county]:[]),source);
  }else warnings.push(candidates.length?'Multiple possible structures. Confirm which building is in scope.':'No single verified building footprint returned. Check the site plan.');
 }catch{signal?.throwIfAborted();warnings.push('USA Structures was unavailable. Verify dimensions using the current site plan.')}
 signal?.throwIfAborted();
 return {site,warnings};
}
