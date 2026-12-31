/**
 * SAM.gov Get Opportunities v2, executed on the server only.
 * Never log request URLs (the API requires the key in the query string).
 * Source contract and blind spots are in BIDS.md.
 */
import { IntelError } from './error.mjs';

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
export function fromCopy(input,copy,{now=Date.now()}={}){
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
export async function bids(input,{samKey,signal,fetchImpl=globalThis.fetch,now=Date.now()}={}){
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
