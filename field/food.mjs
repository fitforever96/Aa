// Detroit Health Department. Three public tables joined by agency keys, never by proximity.
// Source field definitions and editorial controls are in FOOD.md.
import {IntelError} from './error.mjs';

const base='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/food_service_establishment_inspections/FeatureServer/';
const fields=[
 'establishment_id,establishment_name,establishment_type,establishment_status,address,city,zip_code,latitude,longitude',
 'establishment_id,establishment_name,inspection_id,inspection_type,inspection_date,is_in_compliance,num_priority_violations,num_foundation_violations,num_core_violations,num_corrected_violations',
 'establishment_id,establishment_name,inspection_id,inspection_date,inspection_violation_id,violation_code,violation_type,area_description,item_description,sub_item,problem_description,is_corrected,corrected_date'
];
const currentDay=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(new Date(now));
const day=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d);
const id=n=>Number.isSafeInteger(n)&&n>0;
const clean=s=>typeof s==='string'&&s.length<=256&&!/[<>@\x00-\x1f\u202a-\u202e]/.test(s)?s.trim().replace(/\s+/g,' '):'';
const canonical=s=>clean(s).normalize('NFKD').toUpperCase().replace(/[^\p{L}\d]/gu,'');
const operator=(row,fac)=>!row.establishment_name||canonical(row.establishment_name)===canonical(fac.name);
const approvedTypes=['Food Service Establishment','Shared Kitchen'];
const agency='Detroit Health Department';
const bad=()=>new IntelError(400,'Use a business name, street address or Detroit ZIP and a 30, 90, 180 or 365 day window. Leave the search empty for a citywide scan.');
const direct={'6-501.111':'Pest control','6-501.112':'Dead or trapped pests','6-202.13':'Insect control devices'};
const sanitation={
 '6-501.12':'Cleaning premises','6-501.114':'Clutter and disused equipment','6-501.13':'Floor cleaning',
 '5-501.110':'Refuse storage','5-501.111':'Refuse enclosure or container repair','5-501.112':'Outside waste storage',
 '5-501.113':'Covered refuse containers','5-501.114':'Waste container plugs','5-501.115':'Refuse area cleanliness',
 '5-501.116':'Waste container cleaning','5-502.11':'Refuse removal frequency','6-202.110':'Refuse area drainage'
};
// The three discovery sets are disjoint. Entry protection and plumbing citations
// flag maintenance topics only. They do not prove an opening, leak or active pest.
const exclusion={'6-202.15':'Exterior openings','6-202.16':'Exterior walls and roof'};
const prevention={
 '3-305.11':'Food storage','4-903.11':'Clean equipment and supply storage',
 '4-601.11':'Equipment and utensil cleanliness','4-602.11':'Food contact surface cleaning',
 '4-602.12':'Cooking equipment cleaning','4-602.13':'Nonfood contact surface cleaning',
 '5-205.15':'Plumbing maintenance','6-501.18':'Plumbing fixture cleaning','6-202.19':'Outdoor surface drainage',
 ...exclusion
};
const sets={pest:direct,sanitation,prevention};
const related={...prevention,...sanitation};
// The four sanitation topics of the report desk (src/signals.js). The same topic on several days counts as repeated,
// two different ones don't. Entry points are upkeep, no sanitation.
const topicOf=title=>/drain|plumbing/i.test(title)?'moisture':/refuse|waste/i.test(title)?'waste':/clutter|storage/i.test(title)?'storage':'cleaning';
const repeated=Object.fromEntries(Object.entries(related).filter(([code])=>!Object.hasOwn(exclusion,code)).map(([code,title])=>[code,topicOf(title)]));
function topic(code){
 if(Object.hasOwn(direct,code))return [direct[code],'direct'];
 if(Object.hasOwn(related,code))return [related[code],'related'];
 return ['Other food code citation','context'];
}
function link(i,where,opts={}){
 return base+i+'/query?'+new URLSearchParams({where,outFields:fields[i],returnGeometry:'false',f:'json',...opts});
}
function source(i,where,label,date){
 return {title:agency+' · '+label,url:link(i,where,{f:'pjson'}),...(date?{date}:{})};
}
function capture(d) {
 const s=clean(d.address).replace(/,?\s+Detroit(?:,?\s+MI(?:\s+\d{5})?)?$/i,'');
 const name=clean(d.establishment_name),zip=/^482\d\d$/.test(d.zip_code)?String(d.zip_code):'';
 if(!name||!id(d.establishment_id)||!approvedTypes.includes(d.establishment_type)||!/^Detroit$/i.test(clean(d.city))||!/^\d+[\w-]*\s+\S/.test(s))return;
 const {latitude:lat,longitude:lon}=d;
 const geo=Number.isFinite(lat)&&lat>=42.2&&lat<=42.5&&Number.isFinite(lon)&&lon>=-83.4&&lon<=-82.85?{lat,lon}:{};
 return {id:'det-food-'+d.establishment_id,establishmentId:String(d.establishment_id),name,city:'Detroit',state:'MI',zip,
  address:[s+', Detroit, MI',zip].filter(Boolean).join(' '),...geo,listedStatus:clean(d.establishment_status)||'Unknown',
  source:source(0,'establishment_id = '+d.establishment_id,'Establishment '+d.establishment_id),records:[]};
}
function search(query){
 const q=query.toUpperCase().replace(/’/g,"'").replace(/,?\s+DETROIT,?\s+(?:MI|MICHIGAN)(?:\s+482\d\d)?$/,'').trim();
 if(!/^[\p{L}\p{M}\d .,'&()#\/-]{2,120}$/u.test(q)||canonical(q).length<2)throw bad();
 if(/^482\d\d$/.test(q))return {where:"zip_code = '"+q+"'",match:f=>f.zip===q};
 // Only alphanumeric fragments enter the ArcGIS expression. Wildcards are ours.
 const terms=q.match(/[\p{L}\p{M}\d]+/gu);
 if(!terms||terms.length>12)throw bad();
 const isStreet=/^\d+\s+/.test(q)&&terms.length>=2;
 const stem=isStreet?q.replace(/\s+(ST(REET)?|AVE(NUE)?|BLVD|BOULEVARD|RD|ROAD|DR(IVE)?|HWY|HIGHWAY|LN|LANE|CT|COURT|PL(ACE)?|PKWY|PARKWAY)\.?$/,''):q;
 const fragment=stem.match(/[\p{L}\p{M}\d]+/gu).join('%');
 const where="(UPPER(establishment_name) LIKE '%"+terms.join('%')+"%' OR UPPER(address) LIKE '"+(isStreet?'':'%')+fragment+"%')";
 return {where,match:f=>canonical(f.name).includes(canonical(q))||(isStreet?canonical(f.address.split(',')[0]).startsWith(canonical(stem))&&f.address.split(' ')[0]===terms[0]:canonical(f.address.split(',')[0]).includes(canonical(stem)))};
}
function correction(row,end){
 const d=row.corrected_date;
 if(d&&(!day(d)||d<row.inspection_date||d>end||row.is_corrected==='False'))return 'Conflicting correction data. Verify the report.';
 if(row.is_corrected==='True')return d?'Corrected '+d:'Marked corrected. Date unavailable.';
 if(row.is_corrected==='False')return 'No correction shown on this record';
 return 'Correction status unknown';
}
function inspection(v){
 const name=clean(v.inspection_type),date=v.inspection_date;
 const counts=[['priority',v.num_priority_violations],['foundation',v.num_foundation_violations],['core',v.num_core_violations],['priority or foundation corrected',v.num_corrected_violations]]
   .filter(([,n])=>Number.isSafeInteger(n)&&n>=0).map(([label,n])=>n+' '+label);
 const note=counts.length?'All categories · '+counts.join(' · ')+'.':'Category counts unavailable.';
 return {id:'det-visit-'+v.inspection_id,inspectionId:String(v.inspection_id),type:'inspection',title:'Inspection '+v.inspection_id+(name?' · '+name:''),date,
  status:v.is_in_compliance==='True'?'Inspection marked in compliance':v.is_in_compliance==='False'?'Inspection marked out of compliance':'Compliance not reported',
  text:note+' Check later reports for changes.',relevance:'context',source:source(1,'establishment_id = '+v.establishment_id+' AND inspection_id = '+v.inspection_id,'Inspection '+v.inspection_id,date)};
}
// Translate only known, short, structured labels. Never pass free-text narratives through.
function finding(r,end) {
 const key=r.inspection_violation_id,date=r.inspection_date,code=clean(r.violation_code);
 if(typeof key!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(key)||!/^\d-\d{3}\.\d{2,3}$/.test(code))return;
 const [title,relevance]=topic(code);
 if(relevance==='context')return;
 const tags=[];
 const item=clean(r.item_description).toLowerCase(),sub=clean(r.sub_item).toLowerCase(),problem=clean(r.problem_description).toLowerCase();
 const area=clean(r.area_description).toLowerCase();
 if(['priority','foundation','priority foundation','core','p','f','c'].includes(clean(r.violation_type).toLowerCase()))tags.push(r.violation_type);
 if(['kitchen','dry storage area','prep area(s)','walk-in cooler','back door','bar','back door area','dishwashing area','basement','restroom','mop sink area','back preparation area','back storage room','cooking area','receiving area','storage room'].includes(area))tags.push(area);
 if(['pest(s)','routine inspections','dead/trapped pest(s)','insect control device(s)','outer opening(s)','harborage conditions','holes or gaps along'].includes(item))tags.push(item);
 if(['door(s)','flies','cockroaches','gnats','insects','rodents','mice','rats','ants','holes or gaps along','litter/garbage'].includes(sub))tags.push(sub);
 if(['present in facility','not performed','not removed from facility','not sealed to prevent pest entry','not eliminated','not tight-fitting','located over preparation area'].includes(problem))tags.push(problem);
 const correctedDate=r.is_corrected==='True'&&day(r.corrected_date)&&r.corrected_date>=date&&r.corrected_date<=end?r.corrected_date:null;
 const caution=Object.hasOwn(exclusion,code)?'Confirm the specific maintenance issue. The code alone does not establish a gap or pest activity.':/plumbing|drainage/i.test(title)?'Review the cited requirement. The code alone does not establish a leak, standing water or pest activity.':'Related maintenance topic. This alone gives no evidence of pest activity.';
 const where='establishment_id = '+r.establishment_id+' AND inspection_id = '+r.inspection_id+" AND inspection_violation_id = '"+key+"'";
 return {id:'det-citation-'+key,inspectionId:String(r.inspection_id),type:'inspection',title:title+' · '+code,code,date,relevance,status:correction(r,end),topic:relevance==='direct'?'pest':Object.hasOwn(sanitation,code)?'sanitation':'prevention',...(correctedDate?{correctedDate}:{}),
  text:'Inspection '+r.inspection_id+(tags.length?' · '+tags.join(' · '):'')+'. '+(relevance==='direct'?'Pest-related code. Verify what was observed and any later correction.':caution),
  source:source(2,where,'Citation '+code+' · inspection '+r.inspection_id,date)};
}
export async function food(input,{signal,fetchImpl=globalThis.fetch,now=Date.now()}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['days','query','signal'].includes(k))||!['pest','sanitation','prevention','repeat',undefined].includes(input.signal)||typeof input.query!=='string'||input.query.length>120||![30,90,180,365].includes(input.days))throw bad();
 signal?.throwIfAborted();
 const query=input.query.trim(),end=currentDay(now),start=new Date(Date.parse(end)-(input.days-1)*86400000).toISOString().slice(0,10);
 const within=d=>day(d)&&d>=start&&d<=end;
 const range="inspection_date >= DATE '"+start+"' AND inspection_date <= DATE '"+end+"'";
 const warning=new Set(['Detroit food service only. Posted records can lag. Verify the operator and current conditions. This feed does not report monetary penalties.']);
 // Only the search for repeated sanitation counts the whole city: `found` of `of` places.
 let counted={};
 const done=facilities=>({facilities,warnings:[...warning],...counted});
 async function request(i,where,orderByFields,resultRecordCount,extra={},more){
   const timer=AbortSignal.timeout(18000);
   try{
    signal?.throwIfAborted();
    const result=await fetchImpl(link(i,where,{orderByFields,resultRecordCount,...extra}),{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([timer,signal]):timer});
    if(!result.ok)throw Error();
    const body=await result.json();signal?.throwIfAborted();
    if(body.error||!Array.isArray(body.features))throw Error();
    if(body.exceededTransferLimit||body.features.length>resultRecordCount)more?more():warning.add('Partial '+['location','inspection','citation'][i]+' results. Narrow the search or shorten the date range.');
    return body.features.slice(0,resultRecordCount).map(f=>f?.attributes).filter(Boolean);
   }catch{signal?.throwIfAborted();throw new IntelError(502,'Detroit inspection data is temporarily unavailable. Try again or open the city portal.');}
 }
 const selected=new Set(),again=new Map(),wanted=input.signal==='repeat'?repeated:sets[input.signal??'pest'];
 const criterion=query?search(query):null;
 const list=codes=>Object.keys(codes).map(k=>"'"+k+"'").join(',');
 // The whole city in two or three requests: the service counts by location, code and day itself.
 async function repeats(){
  const days=new Map();
  for(let page=0,more=true;more&&page<4;page++){
   more=false;
   const rows=await request(2,range+' AND violation_code IN ('+list(repeated)+')','establishment_id,inspection_date,violation_code',1000,{outFields:'establishment_id,violation_code,inspection_date',groupByFieldsForStatistics:'establishment_id,violation_code,inspection_date',
    outStatistics:JSON.stringify([{statisticType:'count',onStatisticField:'ObjectId',outStatisticFieldName:'n'}]),resultOffset:page*1000},()=>{more=true});
   for(const r of rows)if(id(r.establishment_id)&&within(r.inspection_date)&&Object.hasOwn(repeated,r.violation_code)){
    const key=r.establishment_id+' '+repeated[r.violation_code];
    days.set(key,(days.get(key)??new Set()).add(r.inspection_date));
   }
  }
  for(const [key,ds] of days)if(ds.size>1){
   const [site,topic]=[Number(key.split(' ')[0]),key.split(' ')[1]],best=again.get(site),last=[...ds].sort().pop();
   if(!best||ds.size>best.days||ds.size===best.days&&last>best.last)again.set(site,{topic,days:ds.size,last});
  }
  const sites=new Set([...days.keys()].map(k=>k.split(' ')[0])).size;
  counted={found:again.size,of:sites};
  warning.add(again.size+' of '+sites+' locations with a sanitation finding had the same topic on two or more days within '+input.days+' days. Shown are the 24 with the most days. Corrected items and follow-up visits count.');
  return [...again].sort(([,a],[,b])=>b.days-a.days||b.last.localeCompare(a.last)).map(([site])=>site);
 }
 if(!query&&input.signal==='repeat'){
  for(const site of await repeats())selected.add(site);
  if(!selected.size)return done([]);
 }
 else if(!query){
   const recent=await request(2,range+' AND violation_code IN ('+list(wanted)+')','inspection_date DESC,inspection_id DESC',300,{outFields:'establishment_id,inspection_date,violation_code,inspection_id'});
   for(const v of recent)if(id(v.establishment_id)&&within(v.inspection_date)&&Object.hasOwn(wanted,v.violation_code))selected.add(v.establishment_id);
   warning.add('Discovery samples up to 24 locations from the latest 300 qualifying citations. Search by name for a specific history.');
   if(!selected.size)return done([]);
 }
 const where="establishment_type IN ('Food Service Establishment','Shared Kitchen') AND "+(query?criterion.where:'establishment_id IN ('+[...selected].slice(0,24).join(',')+')');
 const sites=new Map(),ambiguous=new Set();
 for(const row of await request(0,where,'establishment_name ASC,establishment_id ASC',24)){
  const site=capture(row),key=row.establishment_id;
  if(!site||!(query?criterion.match(site):selected.has(key)))continue;
  const previous=sites.get(key);
  if(previous&&(previous.name!==site.name||previous.address!==site.address))ambiguous.add(key);
  sites.set(key,site);
 }
 for(const key of ambiguous)sites.delete(key);
 if(ambiguous.size)warning.add('Conflicting establishment identifiers were withheld.');
 if(!sites.size)return done([]);
 const byVisit=new Map(),ids=[...sites.keys()].join(','),filter='establishment_id IN ('+ids+') AND '+range;
 const matches=(row,site)=>site&&id(row.inspection_id)&&within(row.inspection_date)&&operator(row,site);
 const [visits,details]=await Promise.allSettled([
  request(1,filter,'inspection_date DESC,inspection_id DESC',500),
  request(2,filter,'inspection_date DESC,inspection_id DESC',1000)
 ]);
 signal?.throwIfAborted();
 if(visits.status==='rejected')throw visits.reason;
 if(!query&&details.status==='rejected')throw details.reason;
 for(const v of visits.value){
  const site=sites.get(v.establishment_id);
  if(!matches(v,site)){warning.add('Some records could not be matched to the listed operator and date.');continue;}
  const key=v.establishment_id+':'+v.inspection_id+':'+v.inspection_date;
  if(byVisit.has(key))continue;
  byVisit.set(key,v);site.records.push(inspection(v));
 }
 const unique=new Set();
 if(details.status==='rejected')warning.add('Citation details unavailable. Only inspection summaries were retrieved.');
 else for(const r of details.value){
  const site=sites.get(r.establishment_id),key=r.establishment_id+':'+r.inspection_id+':'+r.inspection_date;
  if(!matches(r,site)||!byVisit.has(key)){warning.add('Some citations could not be matched to a listed inspection.');continue;}
  const x=finding(r,end);
  if(!x||unique.has(x.id))continue;
  unique.add(x.id);site.records.push(x);
 }
 const priority={direct:0,related:1,context:2};
 const result=[...sites.values()].filter(f=>query||f.records.some(r=>Object.hasOwn(wanted,r.code)));
 for(const f of result){
  f.records.sort((a,b)=>b.date.localeCompare(a.date)||priority[a.relevance]-priority[b.relevance]);
  // Distinct dates within the requested window, not a claim of a recurring violation.
  f.citationDays=Object.fromEntries(Object.entries({...sets,exclusion}).map(([key,codes])=>[key,new Set(f.records.filter(r=>Object.hasOwn(codes,r.code)).map(r=>r.date)).size]));
 }
 for(const f of result){const most=again.get(Number(f.establishmentId));if(most)f.repeated={topic:most.topic,days:most.days,last:most.last};}
 if(again.size)result.sort((a,b)=>(b.repeated?.days??0)-(a.repeated?.days??0)||String(b.repeated?.last).localeCompare(String(a.repeated?.last)));
 else if(!query)result.sort((a,b)=>String(b.records.find(r=>Object.hasOwn(wanted,r.code))?.date||'').localeCompare(String(a.records.find(r=>Object.hasOwn(wanted,r.code))?.date||'')));
 return done(result);
}
