/* Buildings worth a visit that no restaurant or nursing home list knows. Live, no key.
   housing: apartment communities with federal assistance, with their units, the score of the last federal inspection and
            the company that manages them (HUD). One company often runs many of them.
   tickets: commercial buildings in Detroit with a city ticket for waste, rodent harborage or an unclean interior, with the
            decision and the fine. The city's list names owners, many of them private people. Names are never asked for,
            and a parcel counts only when the assessor lists it as commercial or industrial with a building on it. */
import {IntelError} from './error.mjs';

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

export async function property(input,{signal,fetchImpl=globalThis.fetch,now=Date.now()}={}){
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
