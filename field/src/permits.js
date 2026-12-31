/* Detroit Open Data. Read only. Filter at the source and restrict requested fields.
   BSEED building permits: ArcGIS item 86d47e86062e4beeb19344eb125b75d2
   Health Department inspections: item ffd4ed9aa12a4df5ad13d81175da4e49
   No applicant names, owners, inspectors or free-text notes. */
(function(){
'use strict';
const base='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/';
const buildings=base+'bseed_building_permits/FeatureServer/0/query';
const health=base+'food_service_establishment_inspections/FeatureServer/';
const sites=health+'0/query',visits=health+'1/query';
const addr='address,parcel_id,zip_code,latitude,longitude';
const fields='record_id,issued_date,permit_type,proposed_use_type,current_use_type,use_group,'+addr;
const ms=86400000;
function bounds(days){
  if(!Number.isInteger(days)||days<1||days>365)throw Error('Select 1 to 365 days.');
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Detroit',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const value=k=>parts.find(p=>p.type===k).value;
  const end=value('year')+'-'+value('month')+'-'+value('day');
  const start=new Date(Date.parse(end)-(days-1)*ms).toISOString().slice(0,10);
  return {end,start,where:k=>k+" >= DATE '"+start+"' AND "+k+" <= DATE '"+end+"'",valid:day=>typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&day>=start&&day<=end&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().startsWith(day),
    timing:day=>Math.max(10,100-Math.round((Date.parse(end)-Date.parse(day))/ms))};
}
function url(base,where,outFields,opts={}){
  return base+'?'+new URLSearchParams({where,outFields,returnGeometry:'false',...opts,f:'json'});
}
async function get(link,signal){
  const ctl=new AbortController(),abort=()=>ctl.abort();
  const timeout=setTimeout(abort,35000);
  signal?.addEventListener('abort',abort,{once:true});
  try{
    if(signal?.aborted)abort();
    const r=await fetch(link,{method:'GET',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
    if(!r.ok)throw Error('Detroit Open Data returned HTTP '+r.status+'.');
    const b=await r.json();
    if(b.error||!Array.isArray(b.features))throw Error('Detroit Open Data could not return these records.');
    return {rows:b.features.map(f=>f?.attributes).filter(Boolean),limited:b.exceededTransferLimit===true};
  }catch(err){
    if(signal?.aborted)throw signal.reason||err;
    if(ctl.signal.aborted)throw Error('Detroit Open Data timed out. Try again.');
    if(err?.name==='TypeError')throw Error('Detroit Open Data is unreachable. Check the connection and retry.');
    throw err
  }finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
}
function safe(s,max=120){
  return typeof s==='string'&&s.length<=max&&!/[<>@\x00-\x1f]/.test(s)?s.trim().replace(/\s+/g,' '):'';
}
function location(a){
  const street=safe(a.address).replace(/,?\s+Detroit(?:,?\s+MI(?:\s+\d{5})?)?$/i,'').trim();
  if(!/^\d+[A-Za-z-]*\s+\S+/.test(street))return;
  const zip=/^482\d{2}$/.test(a.zip_code)?' '+a.zip_code:'';
  const o={city:'Detroit',address:street+', Detroit, MI'+zip};
  if(typeof a.parcel_id==='string'&&/^[\dA-Za-z .-]{2,40}$/.test(a.parcel_id))o.parcelId=a.parcel_id;
  if(Number.isFinite(a.latitude)&&a.latitude>=42.23&&a.latitude<=42.47&&Number.isFinite(a.longitude)&&a.longitude>=-83.32&&a.longitude<=-82.88){o.lat=a.latitude;o.lon=a.longitude}
  return o;
}
const commercial=/^(?:B(?:\b|\d)|M\b|A-[1-5]\b|S-[12]\b|F-[12]\b|I-[24]\b|E\b)/i;
const works={
  'New':'new construction','Change of Occupancy/Use':'a change of occupancy or use','Change of Use':'a change of use','Alteration':'an alteration','Addition':'an addition','Foundation Only':'foundation work','Alter Revision':'a revised alteration','New Revision':'a revised construction plan','Add Additional Occupancy/Use':'additional occupancy or use','Add Addition Use':'additional use'
};
const uses=[
  [/dairy|creamery|bottling|food process|food manufactur/i,'Food production',93,98,'quality manager','receiving doors, floor drains and ingredient storage'],
  [/restaurant|carry.out|cafe|kitchen|eating|catering|bakery|grocery/i,'Food service',76,96,'operations manager','delivery access, drains and waste storage'],
  [/manufactur|factory|industrial|processing/i,'Manufacturing',93,88,'plant manager','dock seals, utility penetrations and material staging'],
  [/warehouse|storage|distribution/i,'Storage',85,90,'facility manager','receiving bays, exterior doors and stored materials'],
  [/hospital\b|health care|medical|clinic/i,'Healthcare',84,91,'facilities director','service entrances, waste routes and occupied areas'],
  [/casino|hotel|motel|lodging/i,'Hospitality',87,92,'operations director','laundry returns, food deliveries and housekeeping storage'],
  [/stadium|arena|convent(ion|ions)|recreation/i,'Venue',90,85,'venue manager','concessions, receiving and event waste collection'],
  [/retail|store|shop|market|laundromat/i,'Retail',64,78,'property manager','entrances, stockrooms and waste pickup'],
  [/office|bank|professional/i,'Office',57,65,'building manager','shared entries, break rooms and refuse areas'],
  [/vehicle|automotive|gas station|contractor yard/i,'Service facility',61,72,'site manager','overhead doors, outdoor storage and waste areas'],
];
async function scan({days=90,signal}={}){
  const b=bounds(days);
  const where=b.where('issued_date')+" AND (use_group LIKE 'M%' OR use_group LIKE 'B%' OR use_group LIKE 'A-%' OR use_group LIKE 'S-%' OR use_group LIKE 'F-%' OR use_group LIKE 'I-%' OR use_group LIKE 'E %')";
  const link=url(buildings,where,fields,{orderByFields:'issued_date DESC,ObjectId DESC',resultRecordCount:1000});
  const {rows,limited}=await get(link,signal);
  const seen=new Set(),opportunities=[],warnings=[];
  for(const a of rows){
    const date=a.issued_date,loc=location(a),record=safe(a.record_id,50),action=Object.hasOwn(works,a.permit_type)?works[a.permit_type]:'';
    if(!action||!loc||!b.valid(date)||!commercial.test(a.use_group)||!/^[A-Za-z0-9.\/-]+$/.test(record))continue;
    const use=safe(a.proposed_use_type)||safe(a.current_use_type);
    if(/residential|apartment|lofts?|family|private home|dwelling|day care|school|shelter|substance abuse/i.test(use+' '+safe(a.current_use_type)))continue;
    const target=uses.find(([pattern])=>pattern.test(use));
    const key=loc.address.toLowerCase();if(!target||seen.has(key))continue;
    seen.add(key);
    const [,tag,baseValue,fit,role,check]=target;
    const street=loc.address.split(',')[0];
    const value=Math.min(98,baseValue+(['New','Addition'].includes(a.permit_type)?5:0));
    const early=['Foundation Only','New'].includes(a.permit_type);
    opportunities.push({...loc,id:'det-permit-'+record,category:'construction',name:tag+' · '+street,date,
      event:'Detroit issued permit '+record+' for '+action+' at '+street+'.',
      reason:(early?'Before turnover, ask whether a site walk can cover ':'Find out whether the work affects ')+check+'.',
      opener:'I saw the permit for '+action+' at '+street+'. Who can walk through '+check+' with me '+(early?'before turnover?':'as the work progresses?'),
      role:role[0].toUpperCase()+role.slice(1),value,fit,timing:b.timing(date),
      sources:[{title:'Detroit BSEED · '+record,url:url(buildings,"record_id = '"+record+"'",fields,{resultRecordCount:1}).replace('f=json','f=pjson'),date}]})
  }
  if(limited)warnings.push('Showing qualifying sites from the latest 1,000 matching permits.');
  warnings.push('Detroit commercial permits only. Confirm the operator and construction schedule before calling. A permit does not establish an opening date.');
  return {opportunities,warnings}
}
const visitFields='inspection_id,establishment_id,inspection_date,inspection_type,is_in_compliance,num_priority_violations,num_foundation_violations,num_core_violations';
const siteFields='establishment_id,establishment_name,establishment_status,establishment_type,city,'+addr;
const types={'Routine Inspection':'routine inspection','New Owner/Routine':'new owner inspection','Preopening/New':'preopening inspection'};
async function inspections({days=90,signal}={}){
  const b=bounds(days);
  const q=url(visits,b.where('inspection_date'),visitFields,{orderByFields:'inspection_date DESC,inspection_id DESC',resultRecordCount:450});
  const {rows,limited}=await get(q,signal);
  const current=new Map(),opportunities=[],warnings=[];
  for(const row of rows){
    if(!Number.isSafeInteger(row.establishment_id)||row.establishment_id<1||!b.valid(row.inspection_date))continue;
    if(!current.has(row.establishment_id))current.set(row.establishment_id,row)
  }
  // Require the latest listed inspection to be in compliance. Skip failed attempts,
  // complaints, unknown statuses and unresolved follow-ups rather than implying risk.
  const eligible=[...current.values()].filter(a=>Number.isSafeInteger(a.inspection_id)&&a.is_in_compliance==='True'&&Object.hasOwn(types,a.inspection_type)).slice(0,85);
  const valid=new Map();
  if(eligible.length){
    const where="establishment_status = 'Open' AND establishment_type IN ('Food Service Establishment','Shared Kitchen') AND establishment_id IN ("+eligible.map(a=>a.establishment_id).join(',')+')';
    const matching=await get(url(sites,where,siteFields,{resultRecordCount:120}),signal);
    for(const a of matching.rows){
      if(a.establishment_status!=='Open'||!['Food Service Establishment','Shared Kitchen'].includes(a.establishment_type)||!/^detroit$/i.test(safe(a.city)))continue;
      valid.set(a.establishment_id,a)
    }
  }
  const seen=new Set();
  for(const v of eligible){
    const a=valid.get(v.establishment_id);if(!a)continue;
    const loc=location(a),name=safe(a.establishment_name),date=v.inspection_date;
    if(!loc||!name||/\b(school|academy|elementary|daycare|child care|preschool|head start|hospital|high school|rehab|shelter|nursing|juvenile|detention|residential|k-12)\b/i.test(name)||seen.has(loc.address))continue;
    seen.add(loc.address);
    const kind=types[v.inspection_type],start=kind!=='routine inspection';
    const counts=[v.num_priority_violations,v.num_foundation_violations,v.num_core_violations];
    const total=counts.every(n=>Number.isSafeInteger(n)&&n>=0)?counts.reduce((n,v)=>n+v,0):null;
    const event='Detroit marked the '+kind+' on '+date+' as in compliance.'+(total===null?'':(' The report lists '+total+' total '+(total===1?'finding':'findings')+' across all categories at that inspection.'+(total?' This count does not establish a pest issue or a current condition.':'')));
    const reason=start?'A transition is a good time to offer a preventive walkthrough and set up a log for the operating team.':'Offer to review how staff record routine checks around deliveries and waste handling between inspections.';
    const opener=start?'Who is setting up your preventive service schedule and staff log for deliveries and closing checks?':'How do you document receiving and waste-area checks between scheduled service dates?';
    opportunities.push({...loc,id:'det-inspection-'+a.establishment_id,name,date,category:'inspection',event,reason,opener,role:'Operations manager',value:start?78:65,timing:b.timing(date),fit:90,
      sources:[{title:'Detroit Health Department · Inspection '+v.inspection_id,url:url(visits,'inspection_id = '+v.inspection_id,visitFields,{resultRecordCount:1}).replace('f=json','f=pjson'),date},
               {title:'Detroit Health Department · Establishment',url:url(sites,'establishment_id = '+a.establishment_id,siteFields,{resultRecordCount:1}).replace('f=json','f=pjson')}]})
  }
  warnings.push('Detroit publishes inspection records with a delay. Historical results do not establish present conditions or a need for service.');
  if(limited||eligible.length===85)warnings.push('Sample from up to 450 recent inspections and 85 qualifying establishment matches.');
  return {opportunities,warnings}
}
window.Permits={scan,inspections};
})();
