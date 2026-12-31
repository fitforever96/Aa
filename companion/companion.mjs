/* Built by companion/build.mjs from companion/source.mjs and the readers in field/. Change those, not this file. */

// ───────── field/error.mjs ─────────
const error$=(()=>{
/* One error for every reader: a number a server can answer with, and a sentence a person can read.
   It has a file of its own so that the readers also run in a browser, where engine.mjs can't. */
class IntelError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'IntelError';
    this.status = status;
  }
}
return {IntelError};
})();

// ───────── field/food.mjs ─────────
const food$=(()=>{
// Detroit Health Department. Three public tables joined by agency keys, never by proximity.
// Source field definitions and editorial controls are in FOOD.md.
const {IntelError}=error$;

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
async function food(input,{signal,fetchImpl=globalThis.fetch,now=Date.now()}={}){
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
return {food};
})();

// ───────── field/health.mjs ─────────
const health$=(()=>{
// CMS Provider Data Catalog. Only fixed public datasets and validated record IDs enter requests.
// HEALTH.md documents the reporting periods and evidentiary limits of these sources.
const {IntelError}=error$;
const root='https://data.cms.gov/provider-data/';
const ids={nursing:'4pq5-n9py',hospital:'xubh-q36u',survey:'r5ix-sfxw',penalty:'g6vv-u9sr'};
const titles={nursing:'Provider Information',hospital:'Hospital General Information',survey:'Health Deficiencies',penalty:'Penalties'};
const cost='https://data.cms.gov/data-api/v1/dataset/44060663-47d8-4ced-a115-b53b4c270acb/data';
const cert='cms_certification_number_ccn';
// Only what is read below. The full rows of a state are megabytes.
const place=['citytown','state','zip_code'],home=[cert,'provider_name','provider_address',...place];
const columns={
 nursing:[...home,'telephone_number','number_of_certified_beds','average_number_of_residents_per_day','provider_type','ownership_type','legal_business_name','chain_name','processing_date'],
 hospital:['facility_id','facility_name','address',...place,'telephone_number','hospital_type','hospital_ownership'],
 survey:[...home,'survey_date','deficiency_prefix','deficiency_tag_number','scope_severity_code','deficiency_corrected','correction_date','citation_under_idr','citation_under_iidr','processing_date'],
 penalty:[...home,'penalty_date','penalty_type','fine_id','fine_amount','payment_denial_start_date','processing_date']
};
const states=new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI').split(' '));
const invalid=message=>{throw new IntelError(400,message)};
const clean=v=>typeof v==='string'&&!/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(v)&&v.length<=300?v.replace(/\s+/g,' ').trim():'';
const date=v=>/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:'';
const words=s=>clean(s).toUpperCase().replace(/[^\p{L}0-9]+/gu,' ').trim();
const number=v=>/^\d{1,10}(?:\.\d{1,4})?$/.test(String(v))?Number(v):undefined;
const street=v=>words(v).replace(/\b(ROAD|AVENUE|STREET|BOULEVARD|DRIVE|LANE|HIGHWAY|NORTH|EAST|SOUTH|WEST)\b/g,w=>({ROAD:'RD',AVENUE:'AVE',STREET:'ST',BOULEVARD:'BLVD',DRIVE:'DR',LANE:'LN',HIGHWAY:'HWY',NORTH:'N',EAST:'E',SOUTH:'S',WEST:'W'})[w]);
function parse(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['state','kind','city','zip','name','ccn','pestOnly','sanitationOnly'].includes(k)))invalid('Use public facility search fields only.');
 const {kind,state,city='',name='',zip='',ccn='',pestOnly=false,sanitationOnly=false}=input;
 if(!['nursing','hospital'].includes(kind)||typeof state!=='string'||!states.has(state.toUpperCase()))invalid('Choose a facility type and a two-letter US state or territory.');
 for(const value of [city,name])if(typeof value!=='string'||value.length>105||value&&(!words(value)||!/^[-\p{L}\p{N} .,\u2019'&()#\/]+$/u.test(value)||/sk-(?:ant|proj)-/i.test(value)))invalid('Use a public facility name or city.');
 if(typeof zip!=='string'||zip&&!/^\d{5}$/.test(zip))invalid('Enter a five-digit ZIP.');
 if(typeof ccn!=='string'||ccn&&!/^[0-9A-Z]{6}$/i.test(ccn)||typeof pestOnly!=='boolean'||typeof sanitationOnly!=='boolean'||(sanitationOnly||pestOnly)&&kind!=='nursing'||sanitationOnly&&pestOnly||ccn&&(pestOnly||sanitationOnly||city||name||zip))invalid('Choose one listed facility or refine the search.');
 return {kind,state:state.toUpperCase(),city:words(city),name:words(name),zip,ccn:ccn.toUpperCase(),surveyTag:pestOnly?'0925':sanitationOnly?'0812':''};
}
function cmsSource(kind,ccn,stamp,state){
 if(!states.has(state)||!Object.hasOwn(ids,kind)||!/^[0-9A-Z]{6}$/.test(ccn))throw new IntelError(400,'Invalid public source.');
 return {title:'CMS • '+titles[kind]+' • '+ccn,url:root+'dataset/'+ids[kind],...(date(stamp)?{date:stamp}:{})};
}
const source=cmsSource;
function facility(row,kind){
 const nh=kind==='nursing',ccn=clean(nh?row[cert]:row.facility_id).toUpperCase();
 const state=clean(row.state).toUpperCase(),name=clean(nh?row.provider_name:row.facility_name),city=clean(row.citytown),zip=clean(row.zip_code),line=clean(nh?row.provider_address:row.address);
 if(!/^[0-9A-Z]{6}$/.test(ccn)||!states.has(state)||!name||!city||!/^\d{5}$/.test(zip)||!line)return;
 const f={kind,ccn,name,street:line,address:line+', '+city+', '+state+' '+zip,city,state,zip,source:source(kind,ccn,row.processing_date,state)};
 const tel=clean(row.telephone_number).replace(/[^0-9]/g,'');
 if(/^[2-9]\d{2}[2-9]\d{6}$/.test(tel))f.phone=tel.replace(/(...)(...)(....)/,'$1-$2-$3');
 if(nh){
  const beds=number(row.number_of_certified_beds),avg=number(row.average_number_of_residents_per_day);
  if(Number.isInteger(beds)&&beds>0)f.certifiedBeds=beds;
  if(avg!==undefined)f.occupancy=avg;
 }
 for(const [key,value]of Object.entries({facilityType:nh?row.provider_type:row.hospital_type,ownership:nh?row.ownership_type:row.hospital_ownership,legalName:row.legal_business_name,chain:row.chain_name})){
  if(clean(value))f[key]=clean(value);
 }
 return f;
}
function sameLocation(f,ccn,st,line,city,zip){
 return f.ccn===ccn&&f.state===st&&street(f.street)===street(line)&&words(f.city)===words(city)&&f.zip===zip;
}
function citation(row,f){
 const d=date(row.survey_date),tag=clean(row.deficiency_tag_number),prefix=clean(row.deficiency_prefix);
 if(!d||prefix!=='F'||!/^\d{3,4}$/.test(tag))return;
 const code='F'+Number(tag);
 const topic={F925:'Pest control program',F812:'Food handling and sanitation',F814:'Garbage and refuse disposal',F584:'Clean and comfortable environment',F921:'Safe and functional environment'}[code];
 // Specific program tags only. No patient, staff or free-text survey narratives.
 if(!topic)return;
 const status=clean(row.deficiency_corrected)||'Correction status unavailable',corrected=date(row.correction_date);
 const disputed=[row.citation_under_idr,row.citation_under_iidr].includes('Y');
 const severity=/^[A-L]$/.test(row.scope_severity_code)?row.scope_severity_code:'';
 const direct=code==='F925';
 const purpose=direct?'The survey cited a pest control program requirement. Verify corrective actions before discussing prevention.':'This survey category may inform site questions. It does not document pest activity.';
 return {id:'cms-'+f.ccn+'-'+code+'-'+d,ccn:f.ccn,type:'survey',title:code+' · '+topic,text:purpose+(severity?' Scope/severity '+severity+'.':''),
  date:d,status:status+(corrected?' · Correction date '+corrected:'')+(disputed?' · Dispute review flagged':''),code,correctionDate:corrected,disputed,
  source:source('survey',f.ccn,row.processing_date,f.state),relevance:direct?'direct':'related'};
}
function penalty(row,f){
 const d=date(row.penalty_date),fine=row.penalty_type==='Fine',denial=row.penalty_type==='Payment Denial';
 if(!d||(!fine&&!denial))return;
 const amount=number(row.fine_amount),ref=/^\d{1,16}$/.test(row.fine_id)?row.fine_id:'';
 const start=date(row.payment_denial_start_date);
 return {id:'cms-'+f.ccn+'-'+d+'-'+(fine?'fine-'+(ref||amount):'denial-'+start),ccn:f.ccn,type:fine?'fine':'enforcement',
  title:fine?'CMS fine'+(ref?' #'+ref:''):'CMS payment denial',text:'Facility-level action. CMS does not link this entry to a specific pest citation.',
  date:d,status:denial&&start?'Denial start '+start:'Reported by CMS · verify disposition',...(fine&&amount>0?{amount}:{}),source:source('penalty',f.ccn,row.processing_date,f.state),relevance:'context'};
}
async function hospitalBeds(f,get,warn){
 const u=cost+'?'+new URLSearchParams({'filter[Provider CCN]':f.ccn,size:'50'});
 const rows=await get(u);
 if(!Array.isArray(rows))throw Error('Invalid cost report');
 const matches=rows.filter(r=>sameLocation(f,r['Provider CCN'],r['State Code'],r['Street Address'],r.City,r['Zip Code'])&&date(r['Fiscal Year End Date'])).sort((a,b)=>b['Fiscal Year End Date'].localeCompare(a['Fiscal Year End Date']));
 const end=matches[0]?.['Fiscal Year End Date'];
 const counts=new Set(matches.filter(r=>r['Fiscal Year End Date']===end).map(r=>number(r['Number of Beds'])));
 const [beds]=counts;
 if(rows.length>=50||counts.size!==1||!Number.isInteger(beds)||beds<1)return warn('No unambiguous site-matched hospital bed count. Check the current facility license.');
 f.hospitalBeds=beds;f.bedPeriodEnd=end;f.bedSource={title:'CMS • Hospital Provider Cost Report 2024',url:u,date:end};
 warn('Period-end hospital beds are a historical provider figure. Confirm campus boundaries, current licensed capacity and room count separately.');
}
async function health(input,{signal,fetchImpl=globalThis.fetch}={}){
 const q=parse(input),warnings=new Set(),warn=t=>warnings.add(t);
 signal?.throwIfAborted();
 const timeout=AbortSignal.timeout(30000),stop=signal?AbortSignal.any([signal,timeout]):timeout;
 const get=async url=>{
  stop.throwIfAborted();
  const r=await fetchImpl(url,{signal:stop,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{accept:'application/json','user-agent':'public-records-lookup/1.0'}});
  if(!r.ok||Number(r.headers?.get?.('content-length'))>13000000)throw Error('Request failed');
  return r.json();
 };
 const read=async kind=>{
  const conditions=[['state',q.state]];
  if(q.ccn)conditions.push([q.kind==='hospital'?'facility_id':cert,q.ccn]);
  if(q.surveyTag&&kind==='survey')conditions.push(['deficiency_tag_number',q.surveyTag]);
  const out=[],limit=1500;
  for(let page=0;page<3;page++){
   const p=new URLSearchParams({limit:String(limit)});
   columns[kind].forEach((c,i)=>p.set('properties['+i+']',c));
   if(page)p.set('offset',String(out.length));
   conditions.forEach(([property,value],i)=>{for(const [k,v]of Object.entries({property,value,operator:'='}))p.set('conditions['+i+']['+k+']',v)});
   const data=await get(root+'api/1/datastore/query/'+ids[kind]+'/0?'+p);
   if(!Array.isArray(data?.results)||data.results.length>limit)throw Error('Unexpected CMS response');
   out.push(...data.results);
   const count=number(data.count);
   if(count!==undefined&&out.length>=count||count===undefined&&data.results.length<limit)return out;
   if(!data.results.length)break;
  }
  warn('Only part of '+titles[kind]+' could be searched. Verify in the CMS catalog.');
  return out;
 };
 const result=(facilities,records=[])=>({facilities,records,warnings:[...warnings]});
 let rows;
 try{rows=await read(q.kind)}catch{signal?.throwIfAborted();throw new IntelError(502,'CMS facility directory unavailable. Try again or check the CMS catalog.')}
 const entries=new Map(),ambiguous=new Set();
 for(const row of rows){
  const f=row&&facility(row,q.kind);
  if(!f){warn('Some incomplete CMS facility rows were withheld.');continue}
  if(f.state!==q.state||q.ccn&&f.ccn!==q.ccn)continue;
  const other=entries.get(f.ccn);
  if(other&&(other.address!==f.address||other.name!==f.name)){ambiguous.add(f.ccn);continue}
  entries.set(f.ccn,f);
 }
 for(const key of ambiguous){entries.delete(key);warn('Conflicting sites under one CMS identifier were withheld. Verify the campus manually.')}
 const selected=[...entries.values()].filter(f=>(!q.city||words(f.city)===q.city)&&(!q.zip||f.zip===q.zip)&&(!q.name||[f.name,f.chain,f.legalName].some(x=>words(x).includes(q.name))));
 const records=new Map();
 if(q.kind==='hospital'&&q.ccn&&selected.length){
  try{await hospitalBeds(selected[0],get,warn)}catch{signal?.throwIfAborted();warn('The historical CMS hospital bed report was unavailable.')}
 }
 if(q.kind==='nursing'&&(q.ccn||q.surveyTag)&&selected.length){
  const jobs=q.surveyTag?['survey']:['survey','penalty'];
  const relevant=new Map(selected.map(f=>[f.ccn,f]));
  const data=await Promise.allSettled(jobs.map(read));
  signal?.throwIfAborted();
  for(const [i,res]of data.entries()){
   const kind=jobs[i];
   if(res.status==='rejected'){
    if(q.surveyTag)throw new IntelError(502,'CMS survey search unavailable. Retry or check Health Deficiencies.');
    warn(titles[kind]+' unavailable. This search is incomplete.');continue;
   }
   for(const r of res.value){
    const f=relevant.get(r?.[cert]);
    if(!f)continue;
    if(!sameLocation(f,r[cert],r.state,r.provider_address,r.citytown,r.zip_code)||words(f.name)!==words(r.provider_name)){
      warn('Historical records with a different operator or location were withheld. Check the original agency record.');continue;
    }
    const rec=kind==='survey'?citation(r,f):penalty(r,f);
    if(!rec||q.surveyTag&&rec.code!=='F'+Number(q.surveyTag))continue;
    records.set(rec.id,rec);
   }
  }
  warn('CMS publishes a limited history. Verify dates and corrections. A citation is not evidence of current pest activity. Fines are separate facility actions.');
 }
 signal?.throwIfAborted();
 const history=[...records.values()].sort((a,b)=>b.date.localeCompare(a.date));
 for(const f of selected)f.records=history.filter(r=>r.ccn===f.ccn);
 const matches=selected.filter(f=>!q.surveyTag||f.records.length).sort((a,b)=>(b.records[0]?.date||'').localeCompare(a.records[0]?.date||'')||a.name.localeCompare(b.name));
 if(matches.length>100)warn('Showing 100 of '+matches.length+' facilities. Narrow the search by city, ZIP or name.');
 const shown=matches.slice(0,100),keys=new Set(shown.map(f=>f.ccn));
 return result(shown,history.filter(r=>keys.has(r.ccn)));
}
return {health};
})();

// ───────── field/bids.mjs ─────────
const bids$=(()=>{
/**
 * SAM.gov Get Opportunities v2, executed on the server only.
 * Never log request URLs (the API requires the key in the query string).
 * Source contract and blind spots are in BIDS.md.
 */
const {IntelError}=error$;

const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' '));
const URL_BASE='https://api.sam.gov/opportunities/v2/search';
const DAY=86400000, LIMIT=1000, MAX_PAGES=3;
const filters=[['ncode','561710','NAICS 561710'],['ccode','S207','PSC S207']];
const isoDay=ms=>new Date(ms).toISOString().slice(0,10);
const printable=(s,n=180)=>typeof s==='string' && s.length<=n && !/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|(?:https?:\/\/|www\.|api_key=|@)/i.test(s) ? s.replace(/\s+/g,' ').trim() : '';
const normalized=s=>s.toUpperCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\d]+/gu,' ').trim();
const asDay=v=>typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && isoDay(Date.parse(v))===v ? v : '';
const asUS=d=>d.slice(5,7)+'/'+d.slice(8,10)+'/'+d.slice(0,4);
const validID=v=>/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(v);
const recognized=/\b(?:pest(?:s| control| management)?|rodent\w*|vermin|bed[ -]?bugs?|mosquito\w*|termite\w*|cockroach\w*|insect\w*|wildlife (?:management|exclusion|control)|bird (?:control|abatement|exclusion)|animal exclusion|exterminat\w*|fumigation|integrated pest management|IPM services)\b/i;
const cancel=/\b(?:cancel(?:l?ed|l?ation|ling|s)?|rescind(?:ed)?|withdraw(?:n|al)|no award|no longer soliciting|deleted|revoked|superseded)\b/i;
const archive=/\b(?:inactive|closed|archive[d]?|expired)\b/i;
const priority={Open:0,Verify:1,Watch:2,Awarded:3,Closed:4,Canceled:5};
function query(input,now){
  const state=typeof input?.state==='string'?input.state.trim().toUpperCase():'';
  const city=typeof input?.city==='string'?input.city.trim():'';
  if(!input||Array.isArray(input)||Object.keys(input).some(k=>!['city','state','days'].includes(k))||
      !STATES.has(state)|| ![30,90,180,365].includes(input.days) ||
      (input.city!==undefined && (typeof input.city!=='string'||input.city.length>85)) ||
      (city && (!/^[\p{L}][\p{L}\p{M}\d .’'()-]{0,78}$/u.test(city)||/\b(?:sk-ant-|sk-proj-)/i.test(city))))
    throw new IntelError(400,'Choose a US state, an optional city and a 30, 90, 180 or 365 day posting window.');
  return {state,city:normalized(city),from:isoDay(now-(input.days-1)*DAY),to:isoDay(now)};
}
function deadlineOf(row) {
  const raw=[row.responseDeadLine,row.reponseDeadLine,row.responseDeadline].find(s=>typeof s==='string'&&s.trim());
  const s=printable(raw,50);
  // Never let Date.parse silently assume the server time zone.
  const m=/^(\d{4}-\d{2}-\d{2})(?:[ T]((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?)(Z|[+-](?:(?:0\d|1[0-3]):?[0-5]\d|14:?00))?)?$/i.exec(s);
  if(!m||!asDay(m[1]))return {deadline:'',instant:null};
  const deadline=s.replace(' ','T').replace(/([+-]\d{2})(\d{2})$/,'$1:$2');
  let instant=m[3]&&!/^-00:?00$/.test(m[3])?Date.parse(deadline):NaN;
  return {deadline,instant:Number.isFinite(instant)?instant:null};
}
function stageOf(r,title){
  const type=normalized(printable(r.type,90)), raw=printable(r.status,40);
  if(cancel.test(type+' '+raw+' '+title))return 'Canceled';
  if(type==='AWARD NOTICE'||/\b(?:award(?:ed)? notice|contract awarded|notice of award)\b/i.test(title)||r.award?.number)return 'Award';
  if(archive.test(raw+' '+title)||/^no$/i.test(r.active))return 'Archived';
  if(type==='SOURCES SOUGHT'||/\b(?:sources? sought|request for information|RFI|market research)\b/i.test(title))return 'Sources sought';
  if(/^(?:PRE ?SOLICITATION|PRESOLICITATION NOTICE)$/.test(type)||/\bpre[ -]?solicitation\b/i.test(title))return 'Presolicitation';
  if(/\b(?:special notice|sole source|notice of intent|intent to award|draft|justification|postponed|suspended)\b/i.test(title))return 'Special notice';
  return ['SOLICITATION','COMBINED SYNOPSIS SOLICITATION'].includes(type)?'Solicitation':'Special notice';
}
function disposition(stage,r,instant,now){
  if(stage==='Canceled')return 'Canceled';
  if(stage==='Award')return 'Awarded';
  if(stage==='Archived'||instant!==null&&instant<=now)return 'Closed';
  if(stage!=='Solicitation')return 'Watch';
  if(instant===null||String(r.active).trim().toLowerCase()!=='yes'||
      (r.status && !/^active$/i.test(r.status))||
      (r.archiveDate && asDay(String(r.archiveDate).slice(0,10)) && String(r.archiveDate).slice(0,10)<=isoDay(now)))
    return 'Verify';
  return 'Open';
}
function nextStep(stage,status){
  if(status==='Open')return 'Check eligibility, amendments, site visit, question cutoff and the submission channel in the official notice.';
  if(status==='Verify')return 'Confirm the latest amendment, active status, exact time and time zone in SAM.gov before treating this as open.';
  if(status==='Awarded')return 'Review award documents for the service period and option years. No rebid date is assumed.';
  if(status==='Closed'||status==='Canceled')return 'Historical record. Check SAM.gov for a replacement or a new solicitation.';
  if(stage==='Sources sought')return 'Market research only. Check the notice for a capability statement request and its response window.';
  return 'Monitor the official record for follow-up. This is not an invitation to bid.';
}

async function page(q,key,filter,index,fetchImpl,signal){
  const u=new URL(URL_BASE);
  u.search=new URLSearchParams({api_key:key,state:q.state,postedFrom:asUS(q.from),postedTo:asUS(q.to),
      [filter[0]]:filter[1],limit:String(LIMIT),offset:String(index)});
  const response=await fetchImpl(u.href,{method:'GET',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal});
  if(response.status===429)throw new IntelError(429,'SAM.gov reached its request limit. Retry later.');
  if([401,403].includes(response.status))throw new IntelError(503,'Check the SAM.gov server key and access.');
  if(!response.ok)throw new IntelError(502,'SAM.gov returned an error.');
  const data=await response.json();
  const count=Number(data?.totalRecords);
  const rows=data?.opportunitiesData??(count===0&&data?.totalRecords!=null?[]:null);
  if(data?.error||data?.errorCode||!Array.isArray(rows)||rows.length>LIMIT||
     (data.totalRecords!=null&&(!Number.isSafeInteger(count)||count<0||count<rows.length))||
     (data.offset!=null&&Number(data.offset)!==index))
    throw new IntelError(502,'SAM.gov returned an unexpected response.');
  return {rows,total:data.totalRecords==null?undefined:count};
}

function collect(rows,q,now,partial,warnings,key){
  const byId=new Map(),byNumber=new Map(),unmatched=new Map();
  let omitted=false;
  function keep(map,k,record){
    const old=map.get(k);
    if(!old){map.set(k,record);return;}
    // Prefer newer actions. When a day is tied, do not revive a canceled or closed notice.
    if(record.posted>old.posted||record.posted===old.posted&&priority[record.status]>priority[old.status]){
      map.set(k,record);return;
    }
    if(record.posted===old.posted&&record.status==='Open'&&old.status==='Open'&&
       (record.deadline!==old.deadline||record.id!==old.id)){
      old.status='Verify';old.open=false;old.deadline='';old.nextStep=nextStep(old.stage,'Verify');
      warnings.add('Same-day notices conflict. Confirm the latest version and deadline in SAM.gov.');
    }
  }
  for(const r of rows){
    if(!r||typeof r!=='object')continue;
    const id=printable(r.noticeId,40).toLowerCase(), title=printable(r.title,500),
      posted=asDay(printable(r.postedDate,50).slice(0,10));
    const place=r.placeOfPerformance, state=printable(place?.state?.code,2).toUpperCase(),
      city=printable(place?.city?.name,90),country=printable(place?.country?.code,4);
    const number=printable(r.solicitationNumber,110);
    if(state!==q.state||country&&!/^(?:US|USA)$/i.test(country)||!validID(id)||!posted||
       posted<q.from||posted>q.to||!title) {
      // A returned newer action can omit the place of performance or a usable ID.
      // Never resurrect the previous open version just because the new one cannot be mapped.
      if(number && (!state||state===q.state)){
        const k=number.toUpperCase(), day=posted||q.to;
        if(!unmatched.has(k)||day>unmatched.get(k))unmatched.set(k,day);
      }
      omitted=true;continue;
    }
    const stage=stageOf(r,title);
    const tags=[String(r.naicsCode)==='561710'?'NAICS 561710':'',String(r.classificationCode).toUpperCase()==='S207'?'PSC S207':''].filter(Boolean);
    if(!tags.length&&!r.match&&!recognized.test(title)&&!['Canceled','Award','Archived'].includes(stage)){
      if(number) {
        const k=number.toUpperCase();
        if(!unmatched.has(k)||posted>unmatched.get(k))unmatched.set(k,posted);
      }
      continue;
    }
    const {deadline,instant}=deadlineOf(r);
    let status=disposition(stage,r,instant,now);
    if(partial&&status==='Open')status='Verify';
    const agency=printable(r.fullParentPathName,500)||printable(r.office,160)||printable(r.department,160)||'Agency not provided';
    const street=printable(place?.streetAddress,155);
    const postal=/^\d{5}(?:-\d{4})?$/.test(place?.zip)?String(place.zip):'';
    const address=street&&city?[street,city,[state,postal].filter(Boolean).join(' ')].join(', '):'';
    const setAside=printable(r.typeOfSetAsideDescription,250)||printable(r.setAside,250)||printable(r.typeOfSetAside,40)||printable(r.setAsideCode,40);
    const record={id,number,title,agency,city,state,address,posted,deadline,stage,status,setAside,
      scope:tags.join(' · ')||(r.match?'Pest control is named in the notice':'Check the notice scope'),url:'https://sam.gov/opp/'+id+'/view',
      open:status==='Open',nextStep:nextStep(stage,status)};
    if(key.length>5&&JSON.stringify(record).includes(key)){omitted=true;continue;}
    keep(byId,id,record);
  }
  for(const r of byId.values()){
    const k=r.number&&!/^(?:N\/?A|NONE|TBD|UNKNOWN|PENDING)$/i.test(r.number)?
      [normalized(r.agency),r.number.toUpperCase()].join('|') : r.id;
    keep(byNumber,k,r);
  }
  if(omitted)warnings.add('Some records lacked usable location, date or notice details. Confirm related actions in SAM.gov.');
  const result=[...byNumber.values()].filter(r=>(!q.city||normalized(r.city)===q.city)&&
      (r.scope!=='Check the notice scope'||recognized.test(r.title)));
  for(const r of result){
    if(r.open&&unmatched.get(r.number.toUpperCase())>=r.posted){
      r.open=false;r.status='Verify';r.nextStep=nextStep(r.stage,r.status);
      warnings.add('An unverified action shares a solicitation number. Check the latest notice before pursuing the bid.');
    }
  }
  return result.sort((a,b)=>priority[a.status]-priority[b.status]||
      (a.open&&b.open?Date.parse(a.deadline)-Date.parse(b.deadline):b.posted.localeCompare(a.posted))||a.title.localeCompare(b.title));
}

/* The same reading for SAM.gov's public daily file, kept as a dated copy by scripts/field/notices.mjs. There, the versions
   of one solicitation are already one record, with every deadline it had. The day of the question decides what has closed. */
const FRESH=7;
const extras=r=>{
  const out={copy:true};
  for(const k of ['office','text','facts','versions','actions','match','award','placeFrom'])if(r[k]!==undefined&&r[k]!=='')out[k]=r[k];
  if(r.placeOfPerformance?.zip)out.zip=r.placeOfPerformance.zip;
  return out;
};
function fromCopy(input,copy,{now=Date.now()}={}){
  const q=query(input,now),age=Math.floor((now-Date.parse(copy.date))/DAY),old=age>FRESH;
  const warnings=new Set(['Federal notices only, from the daily file SAM.gov publishes. Check the notice itself for changes since then.']);
  if(old)warnings.add('This copy is '+age+' days old, so nothing in it is called open. Open the notice to see where it stands.');
  const about=new Map(copy.rows.map(r=>[String(r.noticeId).toLowerCase(),r]));
  // What can still be answered is shown whenever it was posted. The posting window is for everything else.
  const timely=copy.rows.filter(r=>r.postedDate>=q.from||Date.parse(r.responseDeadLine)>now);
  const read=(rows,where,notes=new Set())=>collect(rows,{...where,from:'2000-01-01'},now,old,notes,'').map(n=>({...n,...extras(about.get(n.id))}));
  const placed=timely.filter(r=>r.placeOfPerformance?.state?.code),nowhere=timely.filter(r=>!r.placeOfPerformance?.state?.code);
  const inState=state=>placed.filter(r=>r.placeOfPerformance.state.code===state);
  const notices=read(inState(q.state),q,warnings);
  // Some agencies forget to say where the work is. Those are shown apart, never as a match for a state.
  const unplaced=read(nowhere.map(r=>({...r,placeOfPerformance:{state:{code:q.state}}})),{...q,city:''}).filter(n=>n.match!=='text'&&['Open','Verify','Watch'].includes(n.status)).map(n=>({...n,state:'',city:'',address:''}));
  const elsewhere=[...new Set(placed.map(r=>r.placeOfPerformance.state.code))].filter(s=>s!==q.state).map(state=>{
    const all=read(inState(state),{...q,state,city:''});
    return {state,open:all.filter(n=>n.status==='Open'||old&&n.status==='Verify').length,watch:all.filter(n=>n.status==='Watch').length};
  }).filter(s=>s.open||s.watch).sort((a,b)=>b.open-a.open||b.watch-a.watch||a.state.localeCompare(b.state));
  if(!notices.length)warnings.add('No matches in this copy. Try the state without the city, or check the purchasing portals.');
  return {notices,unplaced,elsewhere,warnings:[...warnings],checkedAt:copy.retrieved,asOf:copy.date,from:'copy',partial:old};
}

/** Each search is explicit. Returns only selected public fields. No outreach or submissions. */
async function bids(input,{samKey,signal,fetchImpl=globalThis.fetch,now=Date.now()}={}){
  const q=query(input,now);
  const key=typeof samKey==='string'?samKey.trim():'';
  if(!key)throw new IntelError(503,'Connect SAM.gov on the server to search federal notices.');
  const warnings=new Set(['Federal notices only. Confirm current amendments, scope, eligibility and deadlines on SAM.gov.']);
  const rows=[];
  let success=0,partial=false,failure;
  const timeout=AbortSignal.timeout(22000);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;
  for(const filter of filters){
    let seen=0;
    if(failure&&[429,503].includes(failure.status))break;
    for(let i=0;i<MAX_PAGES;i++){
      signal?.throwIfAborted();
      try{
        combined.throwIfAborted();
        const p=await page(q,key,filter,i,fetchImpl,combined);
        success++;seen+=p.rows.length;rows.push(...p.rows);
        if(p.total!==undefined?seen>=p.total:p.rows.length<LIMIT)break;
        if(!p.rows.length||i+1===MAX_PAGES){
          partial=true;warnings.add('Incomplete '+filter[2]+' results. Narrow the posting window.');break;
        }
      }catch(e){
        signal?.throwIfAborted();
        partial=true;failure=e instanceof IntelError?e:new IntelError(502,'SAM.gov was unavailable. Retry later.');
        warnings.add(filter[2]+' incomplete. '+failure.message);break;
      }
    }
  }
  signal?.throwIfAborted();
  if(!success)throw failure||new IntelError(502,'SAM.gov was unavailable.');
  if(partial)warnings.add('Partial federal search. Check the official source before treating any notice as open.');
  const notices=collect(rows,q,now,partial,warnings,key);
  if(!notices.length)warnings.add('No matches in the returned records. Try the state without the city or check the purchasing portals.');
  return {notices,warnings:[...warnings],checkedAt:new Date(now).toISOString(),partial};
}
return {fromCopy,bids};
})();

// ───────── field/local-contracts.mjs ─────────
const local_contracts$=(()=>{
/* Pest control contracts outside the federal register. For the City of Detroit from the list its Office of Contracting and Procurement publishes and
   updates. Live, no key. The city has no column for options, set-asides or offers, so those stay unknown here.
   What it does write down is often in the description: an amendment, an extension, the department. It is kept as written.
   For the State of Michigan from a dated copy of the table its military department publishes (scripts/field/contracts.mjs). */
const DETROIT='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/OCP_Procurement_Contracts/FeatureServer/0/query';
const fields='number,supplier,description,status,start_date,end_date,amount,contract_link,po_type';
const words=['PEST','RODENT','EXTERMINAT','VERMIN','INSECT','BED BUG','MOSQUITO','TERMITE','WILDLIFE','PIGEON','FUMIGAT'];
const service=/\b(?:pest(?:s|icides?)?|rodents?|exterminat\w*|vermin|insects?|bed ?bugs?|mosquito(?:e?s)?|termites?|wildlife|pigeons?|fumigat\w*)\b/i;
const departments=[[/\bGSD\b/,'General Services Department'],[/\bDWSD\b/,'Water and Sewerage Department'],[/\bDDOT\b/,'Department of Transportation'],[/\bDPD\b/,'Police Department'],[/\bDFD\b/,'Fire Department'],[/\bHRD\b/,'Housing and Revitalization Department'],[/\bDPW\b/,'Department of Public Works'],[/\bAirport\b/i,'City Airport']];
const day=v=>Number.isFinite(v)?new Date(v).toISOString().slice(0,10):'';
const text=(v,n=600)=>typeof v==='string'?v.replace(/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';

/** One row of the city's list, in the shape renewals.mjs works with. */
function cityContract(r){
 const number=text(r?.number,20),scope=text(r?.description),end=day(r?.end_date),incumbent=text(r?.supplier,160);
 if(!/^\d{5,9}$/.test(number)||!end||!scope||!incumbent||!service.test(scope)&&!service.test(incumbent))return;
 let paper;
 try{const u=new URL(r.contract_link);if(u.protocol==='https:'&&/(?:^|\.)detroitmi\.gov$/.test(u.hostname))paper={title:'The contract (PDF)',url:u.href}}catch{/* not every row has one */}
 const url=DETROIT+'?'+new URLSearchParams({where:"number='"+number+"'",outFields:'number,supplier,description,status,start_date,end_date,amount,contract_link',returnGeometry:'false',f:'html'});
 return {id:'detroit-'+number,level:'city',number,agency:'City of Detroit',branch:'City of Detroit',office:departments.find(([code])=>code.test(scope))?.[1]??'',incumbent,scope,start:day(r.start_date),end,
  amount:Number.isFinite(r.amount)&&r.amount>1?r.amount:undefined,city:'Detroit',state:'MI',zip:'',county:'Wayne',named:true,mixed:false,match:'words',status:text(r.status,40),
  extended:/\bextension\b|\bextend(?:s|ed|ing)?\b/i.test(scope),paper,source:{title:'City of Detroit · Contract '+number,url}};
}

/** The city's rows for contracts that end after `from`, as the city writes them. `read` is the one request path of the caller. */
async function cityRows(read,from){
 const names=words.map(w=>"UPPER(description) LIKE '%"+w+"%' OR UPPER(supplier) LIKE '%"+w+"%'").join(' OR ');
 const d=await read(DETROIT+'?'+new URLSearchParams({where:"po_type='CONTRACT' AND end_date >= DATE '"+from+"' AND ("+names+')',outFields:fields,orderByFields:'end_date ASC',resultRecordCount:'200',returnGeometry:'false',f:'json'}));
 if(d?.error||!Array.isArray(d?.features))throw Error('Unexpected answer');
 return d.features.map(f=>f?.attributes).filter(Boolean);
}
const detroit=async(read,from)=>(await cityRows(read,from)).map(cityContract).filter(Boolean);
/** The same from the copy that comes with the app, for a day on which the city's list is slow. Each row says its day. */
const detroitCopy=(copy,from)=>copy.rows.map(cityContract).filter(c=>c&&c.end>=from).map(c=>({...c,asOf:copy.date,source:{...c.source,date:copy.date}}));

/** One row of the state department's table. It names neither the amount nor the place. */
function stateContract(r,copy){
 const number=text(r?.number,20),scope=text(r?.scope),incumbent=text(r?.incumbent,160),end=/^\d{4}-\d\d-\d\d$/.test(r?.end)?r.end:'';
 if(!number||!scope||!incumbent||!end)return;
 return {id:'michigan-'+number,level:'state',number,agency:'Michigan Department of Military and Veterans Affairs',branch:'Michigan Department of Military and Veterans Affairs',office:'',incumbent,scope,start:r.start||'',end,
  city:'',state:'MI',zip:'',named:true,mixed:false,match:'words',...(r.document?{paper:{title:'The contract (PDF)',url:r.document}}:{}),source:{title:copy.source.title+' · '+number,url:copy.source.url,date:copy.date}};
}
return {DETROIT,cityContract,cityRows,detroit,detroitCopy,stateContract};
})();

// ───────── field/renewals.mjs ─────────
const renewals$=(()=>{
/* Pest control contracts that end soon: the federal ones from USAspending.gov, for Michigan also those of the City of
   Detroit and of one state department (local-contracts.mjs). Public, no key.
   The federal search lists contracts by the place where the work is done. The office, the options, the set-aside and
   the number of offers are only on the award itself, so just the contracts that end first are opened.
   An end date is a day to look into. It never proves that the work will be bid again. */
const {IntelError}=error$;
const {detroit,stateContract,detroitCopy}=local_contracts$;

const api='https://api.usaspending.gov/api/v2/';
const page='https://www.usaspending.gov/award/';
const STATES=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' '));
const WITHIN=[30,90,120,180,365];
const DAY=86400000, LIMIT=100, PAGES=5, DETAILS=20, SHOWN=60, PAST=120, PATIENCE=30000;
const fields=['Award ID','Recipient Name','Start Date','End Date','Award Amount','Description','Awarding Agency','Awarding Sub Agency','NAICS','PSC','Primary Place of Performance','Contract Award Type'];
// Three questions, because agencies file the same work differently: by industry, by service code, or only in words.
const terms=['pest control','pest management','rodent control','insect control','bed bug','termite','extermination','exterminating','vermin','fumigation','mosquito control','wildlife control','bird control'];
const lists=[
 ['by industry code',{naics_codes:{require:['561710']}}],
 ['by service code',{psc_codes:['S207']}],
 ['by their description',{keywords:terms,psc_codes:{require:[['Service']],exclude:[['Service','S','S2','S207']]}}]
];
const pest=/\b(?:pests?|rodents?|roach(?:es)?|cockroach(?:es)?|insects?|vermin|bed ?bugs?|termites?|mosquito(?:e?s)?|exterminat\w*|fumigat\w*|(?:wildlife|bird|bat|goose|geese|animal) (?:control|abatement|exclusion|removal|mitigation)|IPM)\b/i;
const broad=/\b(?:janitorial|custodial|housekeeping|cleaning|grounds?|landscap\w*|facilit(?:y|ies) (?:management|maintenance|support)|base operati(?:ng|ons?)|operations? (?:&|and) maintenance)\b/i;

const day=ms=>new Date(ms).toISOString().slice(0,10);
const asDay=v=>{const d=typeof v==='string'?v.slice(0,10):'';return /^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&day(Date.parse(d))===d?d:'';};
const text=(v,n=200)=>typeof v==='string'?v.replace(/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const money=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?Math.round(v*100)/100:undefined;
const known=(o)=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined&&v!==''));
const awardId=v=>typeof v==='string'&&/^CONT_AWD_[A-Za-z0-9_.-]{4,160}$/.test(v)?v:'';
/** St., Ft. and Mt. are written both ways in the same register. */
const cityKey=s=>text(s,90).toUpperCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^A-Z0-9]+/g,' ').trim().replace(/^ST /,'SAINT ').replace(/^FT /,'FORT ').replace(/^MT /,'MOUNT ');
/** The first letters only say which law the spending falls under. The rest is the scope as the agency wrote it. */
const scopeOf=v=>text(v,600).replace(/^(?:IGF::[A-Z]+::IGF)[\s:-]*(?:FOR OTHER FUNCTIONS|OTHER FUNCTIONS?)?[\s:-]*/i,'').trim();
/** The register adds the office number in brackets. It means nothing to a reader. */
const officeOf=v=>text(v,160).replace(/\s*\([A-Z0-9]{4,8}\)\s*$/i,'').trim();

/** The register writes these in capitals. Whoever reads them wants to know one thing: who may bid. */
const reserved=v=>{
 const s=text(v,120);
 if(!s)return '';
 if(/^NO SET ASIDE/i.test(s))return 'None';
 if(/SDVOSB|SERVICE DISABLED/i.test(s))return 'Service-disabled veteran-owned small business'+(/SOLE SOURCE/i.test(s)?', sole source':'');
 if(/VETERAN|VOSB/i.test(s))return 'Veteran-owned small business';
 if(/^8\(?A\)?/i.test(s))return '8(a) small business program'+(/SOLE SOURCE/i.test(s)?', sole source':'');
 if(/HUBZONE/i.test(s))return 'HUBZone small business';
 if(/WOMEN/i.test(s))return 'Women-owned small business';
 if(/INDIAN|TRIBAL/i.test(s))return 'Indian or tribal business';
 if(/^SMALL BUSINESS SET ASIDE - PARTIAL/i.test(s))return 'Small business, in part';
 if(/^SMALL BUSINESS/i.test(s))return 'Small business';
 return s.charAt(0)+s.slice(1).toLowerCase();
};

/** How a contract was bid, in plain words. SAP stands for the short procedure the government uses for smaller purchases. */
const bidding=v=>{
 const s=text(v,120);
 if(!s)return '';
 if(/^NOT AVAILABLE FOR COMPETITION/i.test(s))return 'Not open to competition';
 if(/^(?:NOT COMPETED|NON-COMPETITIVE)/i.test(s))return 'Without competition';
 if(/AFTER EXCLUSION OF SOURCES/i.test(s))return 'Competition among the businesses it was reserved for';
 if(/^FULL AND OPEN COMPETITION/i.test(s))return 'Open competition';
 if(/^COMPETED UNDER SAP/i.test(s))return 'Competition, by the short procedure for smaller purchases';
 if(/^FOLLOW.ON TO COMPETED/i.test(s))return 'Follow-on to a contract that was won in competition';
 if(/^COMPETITIVE DELIVERY ORDER/i.test(s))return 'Competition among the holders of a larger contract';
 return s.charAt(0)+s.slice(1).toLowerCase();
};

function query(input){
 const {state,city='',within}=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 if(!input||Object.keys(input).some(k=>!['state','city','within'].includes(k))||typeof state!=='string'||!STATES.has(state.trim().toUpperCase())||!WITHIN.includes(within)||
  typeof city!=='string'||city.length>85||city.trim()&&!/^[\p{L}][\p{L}\p{M}\d .’'()-]{0,78}$/u.test(city.trim()))
  throw new IntelError(400,'Choose a US state, a city if you like, and 30, 90, 120, 180 or 365 days.');
 return {state:state.trim().toUpperCase(),city:cityKey(city),within};
}

function listed(r,state){
 const id=awardId(r?.generated_internal_id),number=text(r?.['Award ID'],60),end=asDay(r?.['End Date']),place=r?.['Primary Place of Performance']||{};
 if(!id||!number||!end||place.state_code!==state)return;
 const naics=text(r.NAICS?.code,8),psc=text(r.PSC?.code,6),scope=scopeOf(r.Description),coded=naics==='561710'||psc==='S207';
 // A word search also finds a software product with "pest" in its name. Without a code the description has to say it.
 if(!coded&&!pest.test(scope))return;
 return {id,number,end,start:asDay(r['Start Date']),incumbent:text(r['Recipient Name'],160)||'Not named in the record',scope:scope||'No description in the record',
  agency:text(r['Awarding Agency'],160)||'Agency not named',branch:text(r['Awarding Sub Agency'],160),amount:money(r['Award Amount']),
  city:text(place.city_name,90),state,zip:/^\d{5}$/.test(place.zip5)?place.zip5:'',county:text(place.county_name,60),match:coded?'code':'words',
  // Agencies also file cleaning and grounds work under the pest code, and pest control under cleaning.
  mixed:broad.test(scope),named:pest.test(scope),level:'federal'};
}

function detailed(c,d){
 if(!d||typeof d!=='object'||text(d.piid,60)!==c.number)throw Error('Another award came back');
 const p=d.period_of_performance||{},x=d.latest_transaction_contract_data||{},place=d.place_of_performance||{};
 // An extension shows first in one of the two. The later day is the one that counts.
 const end=[c.end,asDay(p.end_date)].sort().pop(),options=asDay(p.potential_end_date),offers=/^\d{1,4}$/.test(String(x.number_of_offers_received??''))?Number(x.number_of_offers_received):undefined;
 const total=money(d.base_and_all_options),amount=money(d.total_obligation)??c.amount;
 return {...c,end,start:asDay(p.start_date)||c.start,agency:text(d.awarding_agency?.toptier_agency?.name,160)||c.agency,branch:text(d.awarding_agency?.subtier_agency?.name,160)||c.branch,
  office:officeOf(d.awarding_agency?.office_agency_name),site:officeOf(d.funding_agency?.office_agency_name),incumbent:text(d.recipient?.recipient_name,160)||c.incumbent,
  scope:scopeOf(d.description)||c.scope,amount,...(total&&(!amount||total>amount)?{amountWithOptions:total}:{}),...(options>end?{endWithOptions:options}:{}),
  setAside:reserved(x.type_set_aside_description),competed:bidding(x.extent_competed_description),offers,solicitation:text(x.solicitation_identifier,60),
  parent:text(d.parent_award?.piid,60),kind:text(d.type_description,60),changed:asDay(p.last_modified_date),
  city:text(place.city_name,90)||c.city,zip:/^\d{5}$/.test(place.zip5)?place.zip5:c.zip};
}

/** Another contract for the same place that starts when this one ends: the work may already be taken. */
function successor(c,all){
 const next=all.filter(o=>o.id!==c.id&&o.named&&o.branch===c.branch&&(o.level==='federal'||o.level===c.level&&o.office===c.office)&&(o.zip&&o.zip===c.zip||cityKey(o.city)===cityKey(c.city))&&o.start&&o.end>c.end&&Date.parse(o.start)>=Date.parse(c.end)-60*DAY).sort((a,b)=>a.start.localeCompare(b.start))[0];
 return next&&{number:next.number,incumbent:next.incumbent,start:next.start,end:next.end,url:next.source?.url??page+next.id+'/'};
}

function told(c,all,today){
 const next=successor(c,all);
 const notes=[];
 if(c.extended)notes.push('The '+(c.level==='city'?'city':'agency')+' writes that this contract was extended. Ask its procurement office what follows.');
 if(/\borkin\b/i.test(c.incumbent))notes.push('Orkin holds this contract today, so this is a renewal to defend.');
 if(c.end<today&&!next)notes.push('This contract has ended, and no newer one was found in the same list. Ask who does the work now.');
 if(next)notes.push('A newer contract at this place starts '+next.start+' and ends '+next.end+'. Check whether it replaces this one.');
 if(c.setAside&&c.setAside!=='None')notes.push('This contract was reserved: '+c.setAside+'. Check who may bid next time.');
 if(c.match==='code'&&!c.named&&c.mixed)notes.push('Filed under insect and rodent control, but the description names other work. Read the scope first.');
 else if(c.named&&c.mixed)notes.push('Pest control is one part of a larger package. The contractor may buy it from somebody else.');
 return known({id:c.id,level:c.level,number:c.number,agency:c.agency,branch:c.branch===c.agency?'':c.branch,office:c.office,site:c.site,incumbent:c.incumbent,scope:c.scope,start:c.start,end:c.end,endWithOptions:c.endWithOptions,
  amount:c.amount,amountWithOptions:c.amountWithOptions,city:c.city,state:c.state,zip:c.zip,county:c.county,setAside:c.setAside,competed:c.competed,offers:c.offers,solicitation:c.solicitation,parent:c.parent,kind:c.kind,changed:c.changed,status:c.status,
  asOf:c.asOf,match:c.match,complete:c.level!=='federal'||c.office!==undefined,successor:next,notes,document:c.paper,
  source:c.source??{title:'USAspending.gov · Contract '+c.number,url:page+c.id+'/',...(c.changed?{date:c.changed}:{})}});
}

async function every(items,atOnce,run){
 const out=[];let next=0;
 await Promise.all(Array.from({length:Math.min(atOnce,items.length)},async()=>{while(next<items.length){const i=next++;out[i]=await run(items[i])}}));
 return out;
}

/** `state` is the dated copy of the state's own contracts, when there is one. */
async function renewals(input,{signal,fetchImpl=globalThis.fetch,now=Date.now(),state}={}){
 const q=query(input),today=day(now),until=day(now+q.within*DAY);
 signal?.throwIfAborted();
 const local=q.state==='MI'&&(!q.city||q.city==='DETROIT'),past=day(now-PAST*DAY);
 const own=q.state==='MI'&&!q.city&&state?.rows?state.rows.map(r=>stateContract(r,state)).filter(Boolean):[];
 const warnings=new Set([(local?'Federal contracts and those of the City of Detroit'+(own.length?' and of Michigan’s military and veterans department':'')+'.':'Federal contracts only.')+' An end date is a day to look into. It doesn’t prove that the work will be bid again.']);
 if(own.length)warnings.add('The department’s contracts are from a copy of '+state.date+'. The others were read just now.');
 async function read(url,body,ms=20000){
  const timer=AbortSignal.timeout(ms);
  const r=await fetchImpl(url,{method:body?'POST':'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([timer,signal]):timer,...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
  if(!r.ok)throw Error('USAspending.gov '+r.status);
  return r.json();
 }
 // The contract that ends last comes first, so a list is complete as soon as it reaches one that has ended.
 async function list(filter){
  const rows=[];
  for(let p=1;p<=PAGES;p++){
   const d=await read(api+'search/spending_by_award/',{filters:{award_type_codes:['A','B','C','D'],place_of_performance_locations:[{country:'USA',state:q.state}],...filter},fields,sort:'End Date',order:'desc',limit:LIMIT,page:p});
   if(!Array.isArray(d?.results)||d.results.length>LIMIT)throw Error('Unexpected answer');
   rows.push(...d.results);
   if(!d.page_metadata?.hasNext||!d.results.length||(asDay(d.results.at(-1)?.['End Date'])||today)<today)return rows;
  }
  // The list runs from the last end to the first, so what is cut off are the ones that end soonest.
  warnings.add('This state has more contracts than one search reads. Some that end soon may be missing.');
  return rows;
 }
 // The city's list takes from one second to twenty. Is it silent, the copy speaks for it. Without a copy it's asked once more.
 let copied='';
 async function theCity(){
  const own=!!state?.city?.rows?.length;
  try{return await detroit(url=>read(url,undefined,own?8000:20000),past)}catch{
   signal?.throwIfAborted();
   if(!own)return detroit(url=>read(url,undefined,30000),past);
   copied=state.city.date;return detroitCopy(state.city,past);
  }
 }
 const [answers,[city]]=await Promise.all([Promise.allSettled(lists.map(([,filter])=>list(filter))),Promise.allSettled([local?theCity():[]])]);
 signal?.throwIfAborted();
 const failed=answers.flatMap((a,i)=>a.status==='rejected'?[lists[i][0]]:[]),silent=failed.length===lists.length;
 if(silent&&(!local||city.status==='rejected'))throw new IntelError(502,'USAspending.gov isn’t answering right now. Nothing was found or ruled out. Try again later.');
 if(silent)warnings.add('USAspending.gov didn’t answer, so no federal contract is shown. Search again to complete the list.');
 else if(failed.length)warnings.add('The search '+failed.join(' and ')+' didn’t answer, so federal contracts may be missing. Search again to complete the list.');
 if(copied)warnings.add('Detroit’s contract list didn’t answer just now. The city’s contracts are from a copy of '+copied+'. Check them in the city’s portal.');
 if(city.status==='rejected')warnings.add('Detroit’s contract list didn’t answer, so the city’s own contracts are missing. Search again to complete the list.');
 const all=new Map([...(city.value??[]),...own].map(c=>[c.id,c]));
 for(const a of answers)if(a.status==='fulfilled')for(const r of a.value){const c=listed(r,q.state);if(c&&!all.has(c.id))all.set(c.id,c)}
 const soonest=(a,b)=>a.end.localeCompare(b.end)||a.number.localeCompare(b.number),here=[...all.values()].filter(c=>!q.city||cityKey(c.city)===q.city);
 const due=here.filter(c=>c.end>=today&&c.end<=until).sort(soonest);
 let missing=0;
 // On a slow day the list is worth more than the last details.
 const enough=Date.now()+PATIENCE;
 const opened=await every(due.slice(0,DETAILS),4,async c=>{
  signal?.throwIfAborted();
  if(c.level!=='federal')return c;
  if(Date.now()>enough){missing++;return c}
  try{return detailed(c,await read(api+'awards/'+encodeURIComponent(c.id)+'/'))}catch{signal?.throwIfAborted();missing++;return c}
 });
 signal?.throwIfAborted();
 if(missing)warnings.add('Office, options and offers of '+missing+(missing===1?' contract':' contracts')+' couldn’t be read. Open the award for them.');
 if(due.length>DETAILS)warnings.add('Office, options and offers are shown for the '+DETAILS+' contracts that end first.');
 const everything=[...all.values()];
 const contracts=[...opened,...due.slice(DETAILS)].filter(c=>c.end<=until).sort(soonest).map(c=>told(c,everything,today));
 // Work whose contract ran out without a visible successor: somebody still does it, or nobody.
 const ended=here.filter(c=>c.named&&c.end<today&&c.end>=past&&!successor(c,everything)).sort((a,b)=>soonest(b,a)).slice(0,10).map(c=>told(c,everything,today));
 if(contracts.length>SHOWN)warnings.add('Showing the '+SHOWN+' that end first of '+contracts.length+'. Choose fewer days or a city.');
 return {checkedAt:new Date(now).toISOString(),partial:failed.length>0||city.status==='rejected',warnings:[...warnings],contracts:contracts.slice(0,SHOWN),ended};
}
return {WITHIN,cityKey,renewals};
})();

// ───────── field/property.mjs ─────────
const property$=(()=>{
/* Buildings worth a visit that no restaurant or nursing home list knows. Live, no key.
   housing: apartment communities with federal assistance, with their units, the score of the last federal inspection and
            the company that manages them (HUD). One company often runs many of them.
   tickets: commercial buildings in Detroit with a city ticket for waste, rodent harborage or an unclean interior, with the
            decision and the fine. The city's list names owners, many of them private people. Names are never asked for,
            and a parcel counts only when the assessor lists it as commercial or industrial with a building on it. */
const {IntelError}=error$;

const HUD='https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/MULTIFAMILY_PROPERTIES_ASSISTED/FeatureServer/0/query';
const CITY='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/';
const TICKETS=CITY+'blight_tickets/FeatureServer/0/query',PARCELS=CITY+'Parcels_Current/FeatureServer/0/query';
const STATES=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' '));
const DAY=86400000,SHOWN=100,PASSING=60;
// [what the ticket is about, whether it is about pests]. The words of the ordinance stand below each ticket.
const CODES={
 '8-15-105':['Rodent harborage','direct'],'8-15-351':['Insects or rodents inside','direct'],'8-15-355':['Rodent and pest prevention','direct'],'8-15-353(2)':['Pest control not carried out','direct'],
 '8-15-39(a)2':['Unsanitary conditions or vermin','direct'],
 '42-2-97(a)':['Waste on the property','related'],'42-2-97(b)':['Bulk waste left on the property','related'],'8-15-101':['Waste piled up','related'],'8-15-331':['Waste piled up inside','related'],
 '42-2-22':['Waste stored the wrong way','related'],'42-2-80':['Waste containers not secured','related'],'42-2-93(a)':['Waste not removed in time','related'],'42-2-53 (a)':['Waste containers missing','related'],
 '8-15-303':['Interior surfaces not clean','related'],'8-15-301':['Interior not clean or in disrepair','related'],'8-15-19(b)':['Building not sanitary','related'],
 '8-15-438':['Plumbing or drainage hazard','related'],'8-15-434':['Drainage defect','related'],'8-15-215':['Insect screens missing at exterior openings','related']
};
const day=ms=>new Date(ms).toISOString().slice(0,10);
const asDay=v=>typeof v==='number'?Number.isFinite(v)?day(v):'':/^\d{4}-\d\d-\d\d$/.test(v)?v:'';
const text=(v,n=160)=>typeof v==='string'?v.replace(/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const key=v=>text(v).toUpperCase().normalize('NFKD').replace(/[^A-Z0-9]+/g,' ').trim();
const cityKey=v=>key(v).replace(/^ST /,'SAINT ').replace(/^MT /,'MOUNT ');
/** Names of companies end in many ways. For counting, "KMG Prestige, Inc." and "KMG PRESTIGE INC" are one. */
const firm=v=>key(v).replace(/(?: (?:INC|LLC|L L C|LP|L P|LTD|CO|CORP|CORPORATION|COMPANY|LIMITED))+$/,'');
/** Registers write in capitals. Small words and compass points keep their usual form. */
const proper=v=>text(v).toLowerCase().replace(/[a-z][a-z']*/g,(w,i)=>/^(?:n|s|e|w|ne|nw|se|sw|ii|iii|iv|llc|lp|usa)$/.test(w)?w.toUpperCase():/^(?:of|the|and|at|for)$/.test(w)&&i?w:w[0].toUpperCase()+w.slice(1)).replace(/\bmc([a-z])/gi,(_,c)=>'Mc'+c.toUpperCase());
const phone=v=>{const m=/(\d{3})\D*(\d{3})\D*(\d{4})/.exec(text(v,40));return m&&/^[2-9]/.test(m[1])?m.slice(1).join('-'):undefined};
const dollars=n=>'$'+n.toLocaleString('en-US',{maximumFractionDigits:2});
const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
const record=(base,where,fields)=>base+'?'+new URLSearchParams({where,outFields:fields,returnGeometry:'false',f:'html'});

function query(input){
 const {kind,state,city='',name='',zip='',days=90}=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const words=[city,name].every(v=>typeof v==='string'&&v.length<=105&&(!v.trim()||/^[-\p{L}\p{N} .,’'&()#/]+$/u.test(v)));
 if(!input||Object.keys(input).some(k=>!['kind','state','city','name','zip','days'].includes(k))||!['housing','tickets'].includes(kind)||typeof state!=='string'||!STATES.has(state.trim().toUpperCase())||!words||
  typeof zip!=='string'||zip&&!/^\d{5}$/.test(zip)||![30,90,180,365].includes(days))
  throw new IntelError(400,'Choose a US state, and if you like a city, a five-digit ZIP or a name or street.');
 const q={kind,state:state.trim().toUpperCase(),city:cityKey(city),name:key(name),zip,days};
 if(kind==='tickets'&&(q.state!=='MI'||q.city&&q.city!=='DETROIT'))throw new IntelError(400,'City tickets are published for Detroit only.');
 return q;
}

// ───────── Apartment communities ─────────

const HUD_FIELDS='PROPERTY_ID,PROPERTY_NAME_TEXT,ADDRESS_LINE1_TEXT,STD_ADDR,STD_CITY,STD_ZIP5,TOTAL_UNIT_COUNT,PROPERTY_ON_SITE_PHONE_NUMBER,CLIENT_GROUP_NAME,REAC_LAST_INSPECTION_SCORE,REAC_LAST_INSPECTION_DATE,MGMT_AGENT_ORG_NAME,MGMT_CONTACT_MAIN_PHN_NBR,IS_NURSING_HOME_IND,LAST_UPDT_DTTM,LAT,LON';
const HUD_SHOWN='PROPERTY_ID,PROPERTY_NAME_TEXT,STD_ADDR,STD_CITY,STD_ZIP5,TOTAL_UNIT_COUNT,REAC_LAST_INSPECTION_SCORE,REAC_LAST_INSPECTION_DATE,MGMT_AGENT_ORG_NAME,LAST_UPDT_DTTM';

function community(r,state,now){
 const id=text(r?.PROPERTY_ID,12),name=proper(r?.PROPERTY_NAME_TEXT),street=proper(text(r?.STD_ADDR)||r?.ADDRESS_LINE1_TEXT),city=proper(r?.STD_CITY),zip=text(r?.STD_ZIP5,5);
 if(!/^\d{6,12}$/.test(id)||!name||!street||!city||!/^\d{5}$/.test(zip)||r.IS_NURSING_HOME_IND==='Y')return;
 const listed=asDay(r.LAST_UPDT_DTTM),source={title:'HUD · Assisted apartment property '+id,url:record(HUD,'PROPERTY_ID='+quote(id),HUD_SHOWN),...(listed?{date:listed}:{})};
 const units=Number.isInteger(r.TOTAL_UNIT_COUNT)&&r.TOTAL_UNIT_COUNT>0?r.TOTAL_UNIT_COUNT:undefined;
 const f={kind:'housing',id:'hud-'+id,name,street,address:street+', '+city+', '+state+' '+zip,city,state,zip,facilityType:'Apartments'+(/elder/i.test(r.CLIENT_GROUP_NAME)?' for seniors':''),...(units?{units}:{}),source,records:[]};
 if(Number.isFinite(r.LAT)&&Number.isFinite(r.LON)&&r.LAT)Object.assign(f,{lat:r.LAT,lon:r.LON});
 const onSite=phone(r.PROPERTY_ON_SITE_PHONE_NUMBER);if(onSite)f.phone=onSite;
 const manager=text(r.MGMT_AGENT_ORG_NAME,120);
 if(manager){const call=phone(r.MGMT_CONTACT_MAIN_PHN_NBR);f.manager={name:manager,...(call?{phone:call}:{})}}
 const score=/^\s*(\d{1,3})(?!\d)/.exec(String(r.REAC_LAST_INSPECTION_SCORE??''))?.[1],when=asDay(r.REAC_LAST_INSPECTION_DATE);
 if(score!==undefined&&Number(score)<=100&&when&&Date.parse(when)<=now){
  f.score=Number(score);f.scoreDate=when;
  f.records.push({id:'hud-visit-'+id,type:'inspection',title:'Federal housing inspection, score '+f.score+' of 100',date:when,relevance:'context',source,
   status:f.score<PASSING?'Below the passing score of '+PASSING:'Passed. '+PASSING+' or more is needed.',
   text:'HUD looks at apartments, shared areas, building systems and the grounds. The score covers all of it and doesn’t say what was found. Ask the manager for the report.'});
 }
 return f;
}

async function housing(q,read,now,warnings){
 const rows=[];
 for(let page=0;page<4;page++){
  const d=await read(HUD,{where:'STD_ST='+quote(q.state),outFields:HUD_FIELDS,orderByFields:'PROPERTY_ID ASC',resultOffset:String(page*2000),resultRecordCount:'2000'});
  rows.push(...d.features);
  if(!d.exceededTransferLimit)break;
  if(page===3)warnings.add('This state has more communities than one search reads. Add a city.');
 }
 const all=new Map();
 for(const r of rows){const f=community(r.attributes,q.state,now);if(f)all.set(f.id,f)}
 const sites=new Map();
 for(const f of all.values())if(f.manager)sites.set(firm(f.manager.name),(sites.get(firm(f.manager.name))??0)+1);
 for(const f of all.values())if(f.manager)f.manager.sites=sites.get(firm(f.manager.name));
 const updated=[...all.values()].map(f=>f.source.date).filter(Boolean).sort().pop();
 warnings.add('Apartment communities with federal assistance only'+(updated?', as HUD listed them on '+updated:'')+'. A score covers the whole property. It doesn’t say that pests or waste were found.');
 return [...all.values()].filter(f=>(!q.city||cityKey(f.city)===q.city)&&(!q.zip||f.zip===q.zip)&&(!q.name||[f.name,f.manager?.name,f.street].some(v=>key(v).includes(q.name))))
  .sort((a,b)=>(a.score??101)-(b.score??101)||(b.units??0)-(a.units??0)||a.name.localeCompare(b.name));
}

// ───────── City tickets ─────────

const TICKET_FIELDS='ticket_id,ordinance_law,ordinance_description,disposition,ticket_issued_date,hearing_date,amt_fine,amt_judgment,amt_balance_due,payment_status,parcel_id,latitude,longitude';
const uses=[[/^APT|^COOPERATIVE|ROW HOUSE/,'Apartment building'],[/^STORE/,'Store'],[/^RESTAURANT/,'Restaurant building'],[/^WAREHOUSE/,'Warehouse'],[/OFFICE BLDG|^MAJOR OFFICE/,'Office building'],[/^RELIGIOUS/,'Religious building'],[/^HEALTH PROF|MEDICAL/,'Medical office'],[/MANUFACTURING|TOOL AND DIE|INDUSTRIAL/,'Industrial building'],[/^HOTEL|^MOTEL/,'Hotel or motel'],[/^GAS STATION/,'Gas station'],[/^SERVICE AND REPAIR|^AUTO/,'Repair shop'],[/^MIXED USE/,'Mixed-use building'],[/COLD STORAGE/,'Cold storage']];
const home=/FAMILY|PARSONAGE|RESIDENTIAL|BUNGALOW/;
const labelOf=v=>{const s=text(v,80).toUpperCase();return uses.find(([r])=>r.test(s))?.[1]??(s&&!/^VACANT|OTHER|^SPEC ACT|IMPROVED NO/.test(s)?proper(s.split(/[/,]/)[0]).replace(/ .*/,w=>w.toLowerCase()):'Commercial building')};

/** What became of the ticket comes first, then the money. */
function decision(t,today){
 const d=text(t.disposition,80),paid=t.payment_status==='PAID IN FULL',fine=Number.isFinite(t.amt_fine)&&t.amt_fine>0?t.amt_fine:0,due=Number.isFinite(t.amt_judgment)&&t.amt_judgment>0?t.amt_judgment:0;
 if(/^Not responsible|dismissal/i.test(d))return {status:'Dismissed. Nothing is owed.',dismissed:true};
 const hearing=asDay(t.hearing_date);
 if(!/^Responsible/i.test(d))return {status:'No decision yet.'+(hearing>=today?' The hearing is on '+hearing+'.':'')+(fine?' The ticket asks for '+dollars(fine)+'.':''),fine};
 const how=/waived/i.test(d)?'Found responsible, the fine was waived.':/default/i.test(d)?'Found responsible because nobody answered the ticket.':/admission/i.test(d)?'Responsibility was admitted.':'Found responsible after a hearing.';
 const money=/waived/i.test(d)||!fine?'':' Fine '+dollars(fine)+(due>fine?', with fees '+dollars(due):'')+'.';
 return {status:(paid?'Paid in full. ':'')+how+money+(paid||!money?'':t.payment_status==='PARTIAL PAYMENT APPLIED'?' Partly paid.':t.payment_status==='NO PAYMENT APPLIED'?' Nothing paid yet.':''),paid,fine,...(due?{amount:due}:{})};
}

function ticket(t,today){
 const about=Object.hasOwn(CODES,t?.ordinance_law)&&CODES[t.ordinance_law],date=asDay(t?.ticket_issued_date);
 if(!about||!date||date>today||!Number.isInteger(t.ticket_id))return;
 const [title,relevance]=about,{status,dismissed,paid,amount,fine}=decision(t,today),wording=/infest/i.test(t.ordinance_description)?'':text(t.ordinance_description,220);
 return {id:'det-ticket-'+t.ticket_id,type:'inspection',title:'City ticket · '+title,code:t.ordinance_law,date,relevance:dismissed?'context':relevance,topic:relevance==='direct'?'pest':'sanitation',status,...(dismissed?{dismissed}:{}),...(paid?{paid}:{}),...(fine?{fine}:{}),...(amount?{amount}:{}),
  text:(wording?'The city’s words: “'+wording+'”. ':'')+(relevance==='direct'?'This rule is about conditions that let pests stay. The ticket doesn’t report what lives there today.':'Look whether it was cleared before you mention it.'),
  source:{title:'City of Detroit · Ticket '+t.ticket_id,url:record(TICKETS,'ticket_id='+t.ticket_id,'ticket_id,address,ordinance_law,ordinance_description,disposition,ticket_issued_date,hearing_date,amt_fine,amt_judgment,amt_balance_due,payment_status'),date}};
}

async function tickets(q,read,now,warnings){
 const today=day(now),from=day(now-(q.days-1)*DAY);
 const street=/^(\d{1,6})\s+(.+)$/.exec(q.name),name=(street?.[2]??q.name).replace(/^(?:N|S|E|W|NORTH|SOUTH|EAST|WEST) /,'').replace(/ (?:ST|STREET|AVE|AVENUE|RD|ROAD|BLVD|HWY|DR|DRIVE|PL|CT)$/,'');
 const base=["ticket_issued_date >= DATE '"+from+"'","ticket_issued_date <= DATE '"+today+"'",'ordinance_law IN ('+Object.keys(CODES).map(quote).join(',')+')',...(q.zip?['zip_code='+quote(q.zip)]:[]),...(street?['street_number='+Number(street[1])]:[]),...(name?['UPPER(street_name) LIKE '+quote('%'+name.split(' ').join('%')+'%')]:[])];
 const ask=(more)=>read(TICKETS,{where:[...base,...more].join(' AND '),outFields:TICKET_FIELDS,orderByFields:'ticket_issued_date DESC,ticket_id DESC',resultRecordCount:'1000'});
 // The few tickets about pests always come along. Of the many about waste only the latest thousand are read.
 const pests=Object.keys(CODES).filter(c=>CODES[c][1]==='direct').map(quote).join(',');
 const answers=await Promise.all([ask(['ordinance_law IN ('+pests+')']),ask(['ordinance_law NOT IN ('+pests+')'])]);
 const rows=answers.flatMap(d=>d.features.map(f=>f.attributes)),last=answers[1].features.at(-1)?.attributes.ticket_issued_date;
 if(answers[1].exceededTransferLimit)warnings.add('The city wrote many waste tickets. The latest thousand are read, back to '+asDay(last)+'.');
 const ids=[...new Set(rows.map(r=>text(r.parcel_id,30)).filter(v=>/^[A-Z0-9.\-]{4,30}$/i.test(v)))],parcels=new Map();
 const groups=Array.from({length:Math.ceil(ids.length/400)},(_,i)=>ids.slice(i*400,i*400+400));
 for(const d of await Promise.all(groups.map(g=>read(PARCELS,{where:"property_class IN ('201','207','301','307') AND num_bldgs > 0 AND parcel_number IN ("+g.map(quote).join(',')+')',outFields:'parcel_number,address,zip_code,use_code_desc,total_floor_area,num_bldgs,year_built',resultRecordCount:'2000'}))))
  for(const f of d.features)if(!home.test(text(f.attributes.use_code_desc).toUpperCase()))parcels.set(text(f.attributes.parcel_number,30),f.attributes);
 const sites=new Map(),seen=new Set();
 for(const r of rows){
  const p=parcels.get(text(r.parcel_id,30)),t=p&&!seen.has(r.ticket_id)&&ticket(r,today);
  if(!t)continue;
  seen.add(r.ticket_id);
  const id=text(p.parcel_number,30);
  if(!sites.has(id)){
   const line=proper(p.address),zip=/^\d{5}/.exec(text(p.zip_code,10))?.[0]??'',use=labelOf(p.use_code_desc),lat=r.latitude,lon=r.longitude,here=lat>=42.2&&lat<=42.5&&lon>=-83.4&&lon<=-82.85;
   if(!/^\d+\s+\S/.test(line))continue;
   sites.set(id,{kind:'tickets',id:'det-parcel-'+id,parcelId:id,name:use+', '+line,street:line,address:line+', Detroit, MI'+(zip?' '+zip:''),city:'Detroit',state:'MI',zip,facilityType:use,...(p.total_floor_area>0?{floorArea:Math.round(p.total_floor_area)}:{}),...(p.num_bldgs>1?{buildings:p.num_bldgs}:{}),...(here?{lat,lon}:{}),
    source:{title:'City of Detroit · Assessor, parcel '+id,url:record(PARCELS,'parcel_number='+quote(id),'parcel_number,address,property_class_desc,use_code_desc,total_floor_area,num_bldgs,year_built')},records:[]});
  }
  sites.get(id).records.push(t);
 }
 warnings.add('Commercial and industrial buildings in Detroit with a city ticket for waste, rodent harborage or an unclean interior. A ticket goes to whoever owns or runs the building. It says nothing about today.');
 const live=f=>f.records.filter(r=>!r.dismissed),dates=f=>new Set(live(f).map(r=>r.date)).size,pest=f=>live(f).some(r=>r.relevance==='direct');
 for(const f of sites.values())f.records.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 // For a street or an address every ticket is shown. A look across the city leaves out what was dismissed.
 return [...sites.values()].filter(f=>q.name||live(f).length).sort((a,b)=>pest(b)-pest(a)||(dates(b)>1)-(dates(a)>1)||b.records[0].date.localeCompare(a.records[0].date)||a.name.localeCompare(b.name));
}

async function property(input,{signal,fetchImpl=globalThis.fetch,now=Date.now()}={}){
 const q=query(input),warnings=new Set();
 signal?.throwIfAborted();
 // Sent as a form: a list of parcels is longer than an address may be.
 const read=async(url,fields)=>{
  // The city's parcel table takes a second on a good day and close to a minute on a bad one.
  const timer=AbortSignal.timeout(url===PARCELS?80000:20000);
  const r=await fetchImpl(url,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([timer,signal]):timer,headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,returnGeometry:'false',f:'json'}).toString()});
  const d=r.ok?await r.json():null;
  if(!Array.isArray(d?.features))throw Error('Unexpected answer');
  return d;
 };
 let found;
 try{found=await (q.kind==='housing'?housing:tickets)(q,read,now,warnings)}
 catch{signal?.throwIfAborted();throw new IntelError(502,(q.kind==='housing'?'HUD’s housing list':'Detroit’s ticket list')+' isn’t answering right now. Nothing was found or ruled out. Try again later.')}
 signal?.throwIfAborted();
 if(found.length>SHOWN)warnings.add('Showing '+SHOWN+' of '+found.length+'. Narrow the search by city, ZIP or name.');
 return {checkedAt:new Date(now).toISOString(),warnings:[...warnings],facilities:found.slice(0,SHOWN),found:found.length};
}
return {property};
})();

// ───────── field/national.mjs ─────────
const national$=(()=>{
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
async function national({address}={}, {signal,fetchImpl=globalThis.fetch}={}){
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
return {national};
})();

// ───────── companion/source.mjs ─────────
const {IntelError}=error$,{food}=food$,{health}=health$,{bids}=bids$,{renewals}=renewals$,{property}=property$,{national}=national$;
/* The companion server: the readers of the app, on a server of its own. It adds what a browser can't do: Medicare records
   straight from CMS for every state, and federal bids straight from SAM.gov with a key that must never be in the app.
   The same file runs under Node and as a Cloudflare Worker. Everything secret comes from the environment:
     ACCESS_CODE       at least 16 characters. Without it the server refuses every request.
     SAM_API_KEY       optional, for federal bids
     ALLOWED_ORIGINS   optional, the addresses of the app, separated by commas
   It keeps nothing, writes no log and contains no AI. */
const HOME='https://fitforever96.github.io';
const LONGEST=4096,MINUTE=60000;
const readers={food,health,bids,renewals,property};
// How many requests a code may make: all of them per minute, and the ones that cost quota at SAM.gov.
const limits={all:[40,MINUTE],bids:[6,MINUTE]};
const used=new Map();

function spend(key,[most,time],now){
 const list=(used.get(key)??[]).filter(t=>t>now-time&&t<=now);
 if(list.length>=most)return Math.max(1,Math.ceil((list[0]+time-now)/1000));
 list.push(now);used.set(key,list);
 if(used.size>1000)for(const [k,v] of used)if(v.at(-1)<now-MINUTE*60)used.delete(k);
 return 0;
}

/** Both sides become a hash of the same length first, so the time it takes says nothing about how much of a guess was right. */
async function same(given,right){
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([hash(given),hash(right)]);
 let off=0;
 for(let i=0;i<a.length;i++)off|=a[i]^b[i];
 return off===0;
}

/** Reads the body up to the limit, whatever length the request claims to have. */
async function question(request){
 if(!/^application\/json\b/i.test(request.headers.get('content-type')??''))throw new IntelError(415,'Send the search as JSON.');
 if(Number(request.headers.get('content-length'))>LONGEST)throw new IntelError(413,'This is more than a search.');
 const reader=request.body?.getReader(),parts=[];let size=0;
 for(;reader;){
  const {done,value}=await reader.read();
  if(done)break;
  size+=value.length;
  if(size>LONGEST){await reader.cancel().catch(()=>{});throw new IntelError(413,'This is more than a search.')}
  parts.push(value);
 }
 const all=new Uint8Array(size);let at=0;
 for(const p of parts){all.set(p,at);at+=p.length}
 try{const d=JSON.parse(new TextDecoder().decode(all));if(d&&typeof d==='object'&&!Array.isArray(d))return d}catch{/* said below */}
 throw new IntelError(400,'The search couldn’t be read.');
}

async function answer(path,data,key,options){
 if(path==='/api/us'){
  if(Object.keys(data).length!==1||typeof data.address!=='string'||!data.address.trim()||data.address.length>160)throw new IntelError(400,'Send one US street address with city and state.');
  return national({address:data.address},options);
 }
 const {action,input}=data;
 if(Object.keys(data).some(k=>!['action','input'].includes(k))||typeof action!=='string'||!Object.hasOwn(readers,action)||!input||typeof input!=='object'||Array.isArray(input))throw new IntelError(400,'This search isn’t available here.');
 if(action==='health'&&input.kind==='assisted')throw new IntelError(400,'Assisted living is in the app’s own copy of the state’s license list.');
 const result=await readers[action](input,action==='bids'?{...options,samKey:key}:options);
 return {checkedAt:new Date(options.now??Date.now()).toISOString(),from:'live',...result};
}

export async function handle(request,env={},options={}){
 const now=options.now??Date.now(),{pathname:path}=new URL(request.url),origin=request.headers.get('origin')??'';
 const code=String(env.ACCESS_CODE??'').trim(),key=String(env.SAM_API_KEY??'').trim();
 const allowed=String(env.ALLOWED_ORIGINS??'').split(',').map(s=>s.trim().replace(/\/+$/,'')).filter(Boolean);
 const known=(allowed.length?allowed:[HOME]).includes(origin);
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'",vary:'Origin',...(known?{'access-control-allow-origin':origin,'access-control-expose-headers':'Retry-After'}:{})};
 const say=(status,body,more={})=>new Response(body===undefined?null:JSON.stringify(body),{status,headers:{...headers,...(body===undefined?{}:{'content-type':'application/json; charset=utf-8'}),...more}});
 const no=(status,error,more)=>say(status,{error},more);
 if(!known)return no(403,'This address isn’t on the companion server’s list. Add it to ALLOWED_ORIGINS.');
 if(request.method==='OPTIONS')return say(204,undefined,{'access-control-allow-methods':'GET, POST','access-control-allow-headers':'authorization, content-type','access-control-max-age':'600',
  // Chrome asks this before a page from the internet may talk to a server on the same computer.
  ...(request.headers.get('access-control-request-private-network')==='true'?{'access-control-allow-private-network':'true'}:{})});
 if(code.length<16)return no(503,'The companion server has no access code yet. Set ACCESS_CODE to at least 16 characters.');
 const given=/^Bearer (\S{1,200})$/.exec(request.headers.get('authorization')??'')?.[1]??'';
 if(!await same(given,code)){
  const wait=spend('wrong',[20,MINUTE],now);
  return wait?no(429,'Too many wrong access codes. Wait a minute.',{'retry-after':String(wait)}):no(401,'The access code is wrong.');
 }
 const get=path==='/api/status';
 if(!get&&!['/api/field','/api/us'].includes(path))return no(404,'There is nothing at this address.');
 if(request.method!==(get?'GET':'POST'))return no(405,'Use '+(get?'GET':'POST')+' here.',{allow:get?'GET':'POST'});
 if(get)return say(200,{field:true,us:true,sam:!!key,searches:Object.keys(readers).filter(a=>a!=='bids'||key)});
 try{
  let wait=spend('all',limits.all,now);
  if(wait)return no(429,'Too many searches. Wait a moment and try again.',{'retry-after':String(wait)});
  const data=await question(request);
  if(data.action==='bids'){
   if(!key)return no(503,'The companion server has no SAM.gov key. Add SAM_API_KEY, or use the dated notices in the app.');
   wait=spend('bids',limits.bids,now);
   if(wait)return no(429,'Too many searches at SAM.gov. Wait a moment and try again.',{'retry-after':String(wait)});
  }
  return say(200,await answer(path,data,key,{signal:request.signal,...(options.fetchImpl?{fetchImpl:options.fetchImpl}:{}),...(options.now?{now:options.now}:{})}));
 }catch(e){
  // Nothing about the source's address reaches the answer: SAM.gov wants the key in it.
  return e instanceof IntelError?no(e.status,e.message):no(502,'A public source didn’t answer. Try again in a moment.');
 }
}

export default {fetch:(request,env)=>handle(request,env)};

/** The same handler behind Node's own server. Only this computer can reach it unless HOST says otherwise. */
export async function serve({env=process.env,port=Number(env.PORT||4327),host=env.HOST||'127.0.0.1',options={}}={}){
 const {createServer}=await import('node:http'),{Readable}=await import('node:stream');
 const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  const stop=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)stop.abort()});
  try{
   const body=['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req);
   const r=await handle(new Request('http://'+(req.headers.host||'localhost')+req.url,{method:req.method,headers:req.headers,body,signal:stop.signal,...(body?{duplex:'half'}:{})}),env,options);
   if(res.destroyed)return;
   res.writeHead(r.status,Object.fromEntries(r.headers));
   res.end(Buffer.from(await r.arrayBuffer()));
  }catch{if(!res.headersSent&&!res.destroyed){res.writeHead(400);res.end()}}
 });
 await new Promise((ok,no)=>{server.once('error',no);server.listen(port,host,ok)});
 return server;
}

const direct=typeof process!=='undefined'&&process.versions?.node&&process.argv?.[1]&&/[\\/]companion\.mjs$/.test(process.argv[1]);
if(direct)serve().then(s=>console.log('The companion server runs at http://'+s.address().address+':'+s.address().port+'. '+(String(process.env.ACCESS_CODE??'').trim().length<16?'Set ACCESS_CODE to at least 16 characters, it refuses every request until then.':process.env.SAM_API_KEY?.trim()?'SAM.gov is connected.':'No SAM.gov key: federal bids stay with the dated copy in the app.')+' Stop it with Control + C.'),e=>{console.error(e.code==='EADDRINUSE'?'This port is taken. Set PORT to another number.':'The companion server couldn’t start.');process.exitCode=1});
