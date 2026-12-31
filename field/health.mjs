// CMS Provider Data Catalog. Only fixed public datasets and validated record IDs enter requests.
// HEALTH.md documents the reporting periods and evidentiary limits of these sources.
import {IntelError} from './error.mjs';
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
export async function health(input,{signal,fetchImpl=globalThis.fetch}={}){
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
