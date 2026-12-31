/* Pest control contracts that end soon: the federal ones from USAspending.gov, for Michigan also those of the City of
   Detroit and of one state department (local-contracts.mjs). Public, no key.
   The federal search lists contracts by the place where the work is done. The office, the options, the set-aside and
   the number of offers are only on the award itself, so just the contracts that end first are opened.
   An end date is a day to look into. It never proves that the work will be bid again. */
import {IntelError} from './error.mjs';
import {detroit,stateContract,detroitCopy} from './local-contracts.mjs';

const api='https://api.usaspending.gov/api/v2/';
const page='https://www.usaspending.gov/award/';
const STATES=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' '));
export const WITHIN=[30,90,120,180,365];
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
export const cityKey=s=>text(s,90).toUpperCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^A-Z0-9]+/g,' ').trim().replace(/^ST /,'SAINT ').replace(/^FT /,'FORT ').replace(/^MT /,'MOUNT ');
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
export async function renewals(input,{signal,fetchImpl=globalThis.fetch,now=Date.now(),state}={}){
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
