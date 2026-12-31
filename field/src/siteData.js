/* Read-only City of Detroit ArcGIS services. All joins are exact parcel keys.
   No owner, business contact, tax, or inspector names are requested. */
(function () {
'use strict';
const root='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/';
const layers={
  parcel:{service:'Parcels_Current',title:'Detroit • Parcel record',key:'parcel_number',street:'address',
    fields:'address,parcel_number,property_class_desc,use_code_desc,total_square_footage,total_acreage,frontage,depth,num_bldgs,total_floor_area,year_built,zoning'},
  footprint:{service:'Commercial_Industrial_or_Institutional_Building_Footprints',title:'Detroit • Commercial footprints',key:'parcel_number',street:'address',
    fields:'parcel_id,address,parcel_number,status'},
  inspections:{service:'bseed_commercial_building_compliance',title:'Detroit BSEED • Building compliance',key:'parcel_id',street:'parcel_address',
    fields:'parcel_id,parcel_address,property_class_description,use_code_description,latest_inspection_date,latest_inspection_type,latest_inspection_result,longitude,latitude'}
};
const unique=a=>[...new Set(a.filter(Boolean))];
const clean=v=>String(v??'').trim().replace(/\s+/g,' ').toUpperCase();

const parcelId=v=>/^[0-9]{7,9}[A-Z.\d-]{0,14}$/.test(clean(v))?clean(v):'';
const ordinal='ZERO FIRST SECOND THIRD FOURTH FIFTH SIXTH SEVENTH EIGHTH NINTH TENTH ELEVENTH TWELFTH THIRTEENTH FOURTEENTH FIFTEENTH SIXTEENTH SEVENTEENTH EIGHTEENTH NINETEENTH TWENTIETH'.split(' ');
const streetTypes={STREET:'ST',AVENUE:'AVE',ROAD:'RD',DRIVE:'DR',BOULEVARD:'BLVD',PLACE:'PL',HIGHWAY:'HWY',LANE:'LN',COURT:'CT',PARKWAY:'PKWY',CIRCLE:'CIR',TERRACE:'TER',FREEWAY:'FWY'};
function parse(input){
 const a=clean(input?.address), pid=parcelId(input?.parcelId);
 if(input?.parcelId&&!pid)return {error:'Check the Detroit parcel number and preserve any trailing dot or suffix.'};
 if(input?.city&&clean(input.city)!=='DETROIT')return {error:'This municipal lookup covers Detroit only.'};
 if(!a)return pid?{pid,variants:[]}:{error:'Enter a street address or Detroit parcel number.'};
 const parts=a.replace(/\./g,'').split(',').map(clean);
 const detroitTail=/^(?:DETROIT(?: (?:MI|MICHIGAN))?|MI|MICHIGAN)?(?: ?482\d{2}(?:-\d{4})?)?(?: USA)?$/;
 if(parts.length>1&&!detroitTail.test(parts.slice(1).join(' '))) return {error:'This municipal lookup covers Detroit only. Check the city and ZIP code.'};
 const street=parts[0].replace(/(?: DETROIT)?(?: MI(?:CHIGAN)?)?(?: 482\d{2}(?:-\d{4})?)?(?: USA)?$/,'')
   .replace(/ (?:SUITE|STE|UNIT|#)\s*[-A-Z0-9]+$/,'').replace(/^(\d+) (WEST|NORTH|SOUTH|EAST) /,(_,n,d)=>n+' '+d[0]+' ')
   .replace(/ ([A-Z]+)$/,(all,x)=>streetTypes[x]?' '+streetTypes[x]:all);
 if(!/^\d{1,6} [A-Z0-9][A-Z0-9 '&-]{0,73}$/.test(street)||/ AND \d/.test(street))return {error:'Use one Detroit street address at a time. Include the house number and street name.'};
 const strip=v=>v.replace(/ (ST|AVE|RD|DR|BLVD|PL|HWY|LN|CT|PKWY|CIR|TER|FWY)$/,'');
 const base=strip(street);
 const spelled=base.replace(/\b(\d{1,2})(ST|TH|ND|RD)\b/g,(s,n)=>ordinal[+n]||s).replace(/\bEIGHT MILE\b/g,'8 MILE');
 const variants=unique([street,base,spelled,spelled+street.slice(base.length)]);
 return {pid,street,variants};
}
function link(layer,ids,streets,pjson=false){
 const list=v=>' IN ('+unique(v).map(s=>"'"+s.replaceAll("'","''")+"'").join(',')+')';
 const where=[ids.length&&layer.key+list(ids),ids.length&&layer===layers.footprint&&'parcel_id'+list(ids),streets.length&&layer.street+list(streets)].filter(Boolean).join(' OR ');
 return root+layer.service+'/FeatureServer/0/query?'+new URLSearchParams({where,outFields:layer.fields,returnGeometry:String(layer!==layers.inspections),outSR:'4326',f:pjson?'pjson':'json',resultRecordCount:'500'});
}
const pidOf=f=>parcelId(f.attributes.parcel_number)||parcelId(f.attributes.parcel_id);
const streetOf=f=>clean(f.attributes.parcel_address||f.attributes.address);
const isDetroit=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>-83.4&&x< -82.85&&y>42.20&&y<42.5;
const ringsOf=f=>(f?.geometry?.rings||[]).filter(r=>Array.isArray(r)&&r.length>=4&&r.every(pt=>Array.isArray(pt)&&isDetroit(...pt))).map(r=>r.map(([x,y])=>[x,y]));
function spatial(points){
 const geometry=JSON.stringify({points,spatialReference:{wkid:4326}});
 return root+layers.parcel.service+'/FeatureServer/0/query?'+new URLSearchParams({geometry,geometryType:'esriGeometryMultipoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:layers.parcel.fields,returnGeometry:'true',outSR:'4326',f:'json'});
}
async function query(layer,ids,streets,signal,timeout,points){
 const controller=new AbortController(),abort=()=>controller.abort();
 signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,timeout);
 try{
  if(signal?.aborted)throw signal.reason;
  const response=await fetch(points?spatial(points):link(layer,ids,streets),{method:'GET',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!response.ok)throw Error('HTTP '+response.status);
  const data=await response.json();
  if(data.error||!Array.isArray(data.features)||data.exceededTransferLimit)throw Error('Incomplete response');
  return {rows:data.features.filter(f=>f?.attributes&&pidOf(f)&&(layer!==layers.footprint||clean(f.attributes.status)==='CURRENT'))};
 }catch(err){
  if(signal?.aborted)throw signal.reason||err;
  return {rows:[],warning:layer.title+' unavailable or incomplete. Retry to check these records.'};
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
// Extents are horizontal projections, never surveyed dimensions or floor area.
function bounds(rings){
 let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
 for(const r of rings)for(const [x,y] of r){
  left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
 }
 if(!isFinite(left))return null;
 const lat=(top+bottom)/2,lon=(left+right)/2;
 return {lat,lon,width:Math.round((right-left)*365765*Math.cos(lat*Math.PI/180)),height:Math.round((top-bottom)*364445)};
}
/** silent: the layers that gave no answer. Without the parcel layer nobody can say that an address has no match. */
function brief(parsed,rows,warnings,silent=[]){
 const all=Object.values(rows).flat();
 const unmatched=note=>({site:null,warnings:warnings.concat(note)});
 const matches=unique(all.filter(f=>parsed.pid?pidOf(f)===parsed.pid:parsed.variants.includes(streetOf(f))).map(pidOf));
 if(!matches.length&&silent.includes('parcel'))return {site:null,warnings,failed:true};
 if(!matches.length)return unmatched('No exact Detroit parcel match returned. Check the city, street or parcel number.');
 if(matches.length!==1)return unmatched('Several parcel IDs match this address. Enter a parcel number to select one.');
 // The city writes most parcel numbers with a dot at the end. In a sentence it would read like a slip.
 const pid=matches[0],lot=pid.replace(/\.$/,''),same=f=>pidOf(f)===pid;
 const parcels=rows.parcel.filter(same),buildings=rows.footprint.filter(same),checks=rows.inspections.filter(same);
 if(parcels.length>1)return unmatched('Multiple parcel records share this identifier. Check the assessor record before using a boundary.');
 const a=parcels[0]?.attributes||{}, c=checks[0]?.attributes||{};
 const street=clean(a.address||c.parcel_address||buildings[0]?.attributes.address);
 if(parsed.variants.length&&street&&!parsed.variants.includes(street)){
  warnings.push('The city lists '+street+' for parcel '+lot+' — confirm the street address and suite before using this parcel record.');
 }
 const parcel=ringsOf(parcels[0]),footprints=buildings.flatMap(ringsOf);
 const bbox=bounds(footprints),center=bounds(parcel)||bbox||(isDetroit(c.longitude,c.latitude)?{lon:c.longitude,lat:c.latitude}:null);
 const ref=k=>({title:layers[k].title,url:link(layers[k],[pid],[],true)});
 const p=parcels.length?[ref('parcel')]:[],b=buildings.length?[ref('footprint')]:[],i=checks.length?[ref('inspections')]:[];
 const source=p.length?p:i,sources=[...p,...b,...i];
 const fact=(text,sources,status='documented')=>({text,sources,status}),unknown=text=>fact(text,[],'unknown');
 const number=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
 const area=a.total_acreage>0?number(a.total_acreage)+' acres':a.total_square_footage>0?number(a.total_square_footage)+' sq ft':'';
 const boundary=parcel.length||area?fact('Parcel '+lot+' • '+[area,a.frontage>0&&number(a.frontage)+' ft frontage',a.zoning&&'zone '+a.zoning,parcel.length&&'assessor outline'].filter(Boolean).join(' · ')+'. Verify shared access and service limits.',p)
   :unknown('Parcel '+lot+' matched. Confirm the service boundary against a current site plan.');
 const size=a.total_floor_area>0?'Assessor floor area across this parcel is '+number(a.total_floor_area)+' sq ft.':'';
 const building=bbox?fact('Mapped building extent is about '+number(bbox.width)+' ft east–west by '+number(bbox.height)+' ft north–south. '+(size||'This span includes gaps between mapped structures.'),[...b,...p],'inferred')
   :size?fact(size+' Verify the occupied area on site.',p):unknown('Confirm the occupied area and request a floor plan. No reliable building dimensions returned.');
 const use=clean(a.use_code_desc||c.use_code_description||a.property_class_desc||c.property_class_description);
 const operations=use?fact('City classification • '+use.toLowerCase()+'. Confirm current tenants, operating hours and use.',a.use_code_desc||!c.use_code_description?source:i):unknown('Ask who occupies the space and when deliveries and closing work take place.');
 const latest=checks.map(f=>f.attributes).filter(c=>/^\d{4}-\d{2}-\d{2}$/.test(c.latest_inspection_date)).sort((x,y)=>y.latest_inspection_date.localeCompare(x.latest_inspection_date))[0];
 const history=latest?fact([latest.latest_inspection_date,latest.latest_inspection_type||'Building inspection',latest.latest_inspection_result].filter(Boolean).join(' · ')+'. This concerns building compliance only. Check for separate pest service records.',i)
   :unknown('No dated building inspection returned. Ask for the latest inspection and service log.');
 const demolition=checks.map(f=>f.attributes).find(r=>clean(r.latest_inspection_result)==='DEMOLISHED');
 if(demolition){
  const date=/^\d{4}-\d{2}-\d{2}$/.test(demolition.latest_inspection_date)?' dated '+demolition.latest_inspection_date:'';
  const warning='A city record'+date+' reports demolition. Confirm current structures on site.';
  warnings.push(warning);
  if(building.status!=='unknown'){
   building.text='Historical record only. '+warning+' '+building.text;
   building.sources.push(...i);
  }
 }
 const fields={
  building,boundary,operations,history,
  environment:unknown('Walk shared walls, landscaping and adjoining lots. Check where vegetation or materials touch the building.'),
  water:unknown('Confirm drains, runoff and standing water after rain. Ask where water collects.'),
  docks:unknown('Confirm whether a dock or delivery entrance is used. Check door seals and staging practices.'),
  waste:unknown('Locate the collection area with staff. Check lids, pickup frequency and the route from the building.'),
  people:unknown('Ask for the site manager and confirm who approves service for the building and any tenant spaces.'),
  locations:unknown('Ask whether other locations use the same purchasing team. Common ownership has not been verified.')
 };
 const route=/MANUF|WAREHOUS|INDUSTR|FACTORY|DISTRIBUT/.test(use)?['Walk receiving with facilities','Trace a delivery from the exterior door to storage. Check seals, packaging and access during shift changes.']
  :/FOOD|RESTAU|CAFE|BAKERY|BAR |GROC/.test(use)?['Follow a delivery','Walk from receiving to storage and preparation. Review the closing routine and the route to waste pickup.']
  :/HOTEL|APT |APART|DWELL|RESIDENT/.test(use)?['Separate shared and private areas','Review entry permissions, service corridors and shared waste areas with property management.']
  :['Trace a normal workday','Follow the route for deliveries, staff and waste. Identify who controls shared entrances.'];
 const strategy=[
  {title:'Confirm the service area',detail:'Review parcel '+lot+' with the site contact. '+(parcel.length?'Mark any shared yards, boundaries and excluded spaces on the outline.':'Request the current site plan before marking the service limits.')},
  {title:route[0],detail:route[1]},
  {title:'Check the perimeter',detail:(demolition?'Ask for the latest site plan after demolition. ':bbox?'Use the mapped building outline to plan the walk. ':'Walk each accessible exterior wall. ')+'Record door gaps, moisture and waste access only where observed.'},
  {title:'Review records and agree on access',detail:(latest?'Ask what changed after the '+latest.latest_inspection_date+' building inspection. ':'Request the most recent inspection and service logs. ')+'Agree on entry windows and who approves corrective work.'}
 ];
 // Keep the assessor's distinct measures intact even if a later web result
 // supplies different building text. total_square_footage describes LAND.
 const measure=value=>{
  const n=typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim())?Number(value):value;
  return Number.isFinite(n)&&n>=0?n:null;
 };
 const areaRecords={floorSqft:measure(a.total_floor_area),parcelSqft:measure(a.total_square_footage),
  parcelAcres:measure(a.total_acreage),retired:!!demolition};
 return {site:{id:'detroit-'+pid,parcelId:pid,areaRecords,name:street||'Parcel '+lot,address:street?street+', Detroit, MI':'Detroit, MI',fields,strategy,sources,parcel,footprints,...(center?{lat:center.lat,lon:center.lon}:{})},warnings};
}
async function batch(inputs,signal,options={}){
 if(!Array.isArray(inputs)||inputs.length>25)throw Error('Pass up to 25 Detroit records per lookup.');
 if(signal?.aborted)throw signal.reason;
 const parsed=inputs.map(parse),keys=unique(parsed.map(r=>r.pid)),streets=unique(parsed.flatMap(r=>r.pid?[]:r.variants||[]));
 const results={},warnings=[],silent=[];
 if(keys.length||streets.length){
  const duration=options.timeout||30000;
  const load=async(name,points)=>{
   const result=await query(layers[name],keys,streets,signal,duration,points);
   results[name]=result.rows;
   if(result.warning){warnings.push(result.warning);silent.push(name)}
  };
  // Coordinates only accelerate the spatial query. The join still requires an
  // exact key or street address. Never take the nearest polygon as a match.
  const known=inputs.filter((r,i)=>!parsed[i].error&&isDetroit(r?.lon,r?.lat)).map(r=>[r.lon,r.lat]);
  const mapped=known.length===parsed.filter(p=>!p.error).length;
  if(mapped)await Promise.all([load('parcel',known),load('inspections'),load('footprint')]);
  else {
   await Promise.all([load('inspections'),load('footprint')]);
   const pts=known.concat(results.inspections.map(f=>[f.attributes.longitude,f.attributes.latitude]).filter(pt=>isDetroit(...pt)));
   for(const f of results.footprint){const b=bounds(ringsOf(f)); if(b)pts.push([b.lon,b.lat]);}
   const uniq=[...new Map(pts.map(pt=>[pt.join(','),pt])).values()];
   await load('parcel',uniq.length&&uniq.length<=35?uniq:undefined);
  }
 }
 if(signal?.aborted)throw signal.reason;
 return parsed.map(p=>p.error?{site:null,warnings:[p.error]}:brief(p,results,warnings.slice(),silent));
}
window.SiteData={lookup:async(input)=>(await batch([input],input?.signal))[0],batch};
})();
