// Record language is deliberately conservative. A finding is a question to verify,
// never a diagnosis or proof of need. Dates count once per site and topic.
window.Signals=(()=>{
'use strict';
const profiles={
 waste:['Waste handling','How do you verify that waste containers are secured and the enclosure is cleaned between collections?','Walk the waste route with the operator. Review dumpster lids, accumulated debris, spills, washdown, drainage and pickup responsibility.'],
 cleaning:['Cleaning and food handling','How does each shift verify that food residue is removed around equipment and storage areas?','Walk receiving, dry storage and cleaning stations with permission. Ask how staff document access behind equipment and remove food residue.'],
 moisture:['Moisture and drainage','How are leaks, drain maintenance and water accumulation logged and assigned for follow-up?','Confirm who checks drains and leak reports. Ask which repairs were completed and how conditions were rechecked.'],
 storage:['Storage and clutter','How do receiving teams check packaging and maintain clear inspection access in storage?','Review material rotation, unused equipment and cleanable space around storage. Ask about damaged or returned goods.'],
 envelope:['Entry points','Who checks delivery door seals and how are repairs tracked?','Review thresholds, exterior openings, utility entries and repair ownership. Confirm what has already been corrected.'],
 pest:['Pest program','How do you track service recommendations through to closure and verify them at the next inspection?','Review monitoring records, escalation procedures and verification of completed corrections with the authorized site lead.'],
 environment:['Environmental services','How do housekeeping and facilities coordinate corrective work and document its completion?','Ask for the latest corrective action log. Verify shared space, cleaning access and maintenance responsibility.']
};
function topic(r){
 if(r.type==='fine'||r.type==='enforcement'||r.relevance==='context')return '';
 if(r.relevance==='direct')return 'pest';
 if(r.relevance!=='related')return '';
 if(r.code==='F921'||r.code==='F584')return 'environment';
 if(r.code==='F814')return 'waste';
 if(r.code==='F812')return 'cleaning';
 const t=String(r.title||'');
 if(/drain|moisture|leak|plumbing/i.test(t))return 'moisture';
 if(/refuse|waste|garbage|dumpster/i.test(t))return 'waste';
 if(/clutter|storage|unused/i.test(t))return 'storage';
 if(/exterior|door|opening|roof/i.test(t))return 'envelope';
 return 'cleaning';
}
const roles={hospital:'Environmental services director',nursing:'Administrator or environmental services lead',lodging:'Director of engineering or executive housekeeper',food:'General manager or food safety lead'};
function profile(f){
 const groups=new Map(),dates=new Set(),sanDates=new Set(),pestDates=new Set();
 const actions=[];
 for(const r of f.records||[]){
  if(r.type==='fine'||r.type==='enforcement'){actions.push(r);continue}
  const k=topic(r);if(!k||!/^\d{4}-\d\d-\d\d$/.test(r.date))continue;
  if(!groups.has(k))groups.set(k,new Set());
  groups.get(k).add(r.date);dates.add(r.date);
  if(k==='pest')pestDates.add(r.date);
  if(['cleaning','moisture','waste','storage'].includes(k))sanDates.add(r.date);
 }
 const ordered=[...groups].map(([key,ds])=>({key,count:ds.size,last:[...ds].sort().pop(),label:profiles[key][0],question:profiles[key][1],step:profiles[key][2]})).sort((a,b)=>b.count-a.count||b.last.localeCompare(a.last));
 const kind=f.kind||'food',role=roles[kind]||'Facilities manager';
 const defaults={lodging:'How do housekeeping and engineering coordinate room inspections while minimizing disruption to guests?',hospital:'How do environmental services, facilities and food service coordinate preventive inspections across this campus?',nursing:'Who coordinates environmental services, dining and facilities reviews at this location?',food:'Who reviews receiving, food storage and closing checks with the team?'};
 return {kind,role,topics:ordered,dates:dates.size,sanitation:sanDates.size,prevention:ordered.some(t=>['storage','moisture','envelope'].includes(t.key)),pest:pestDates.size,actions,repeat:ordered.some(x=>x.count>1),repeatSanitation:ordered.some(t=>t.count>1&&['cleaning','waste','storage','moisture'].includes(t.key)),question:ordered[0]?.question||defaults[kind]||defaults.food};
}
function measures(f){
 return [[f.certifiedBeds,'Certified beds',f.source],[f.occupancy,'Avg. residents / day',f.source],[f.hospitalBeds,'Reported beds · FY end '+(f.bedPeriodEnd||''),f.bedSource],[f.operatorBeds,'Operator-reported beds',f.operatorSource],[f.rooms,'Guest rooms',f.source]].filter(([n,,s])=>Number.isFinite(n)&&n>=0&&s?.url);
}
function facts(f){
 const p=profile(f);
 return [p.kind==='food'?'Detroit food service':p.kind==='nursing'?'Nursing facility':p.kind==='lodging'?'Hotel':'Hospital', ...measures(f).map(([n,k])=>k+' '+n)].join(' · ');
}
function strategy(f){
 const p=profile(f);
 return [{title:'Verify the site and scope',detail:'Confirm the current operator, occupancy and service areas with the '+p.role.toLowerCase()+'. Ask what has changed since the published records.'},
 ...p.topics.slice(0,4).map(t=>({title:t.label,detail:t.step})),
 {title:'Confirm access and handoffs',detail:['nursing','hospital'].includes(p.kind)?'Coordinate with environmental services. Ask about visitor procedures, restricted areas, food service and linen routes. Exclude patient and resident information.':p.kind==='lodging'?'Agree on room access with housekeeping. Review linen movement, laundry, waste and guest-service escalation with the manager.':'Review receiving, cleaning verification and waste collection schedules with the site lead.'},
 {title:'Review corrective work',detail:'Ask for the latest inspection or maintenance log. Separate resolved issues, open questions and your own observations before preparing a scope.'}];
}
function site(f){
 const p=profile(f),sources=[f.source,...measures(f).map(x=>x[2]),...f.records.map(x=>x.source)].filter(Boolean);
 const id='public-'+(f.ccn||f.id);
 return {id,address:f.address,name:f.name,lat:f.lat,lon:f.lon,fields:{operations:{status:'documented',text:facts(f),sources:[f.source,...measures(f).map(x=>x[2])]}},sources,contacts:f.phone?[{kind:'phone',scope:'site',value:f.phone,label:'Published main number',sources:[f.source]}]:[],suggestedRoles:[p.role],strategy:strategy(f),fieldRecord:f};
}
function officialDeadline(r,now=Date.now()){
 if(!r?.open||r.status!=='Open'||!/(?:Z|[+-]\d\d:?\d\d)$/i.test(String(r.deadline)))return null;
 const t=Date.parse(r.deadline);
 return Number.isFinite(t)&&t>now?t:null;
}
function calendar(r,now=Date.now()){
 const time=officialDeadline(r,now);if(!time||!/^https:\/\/sam\.gov\/opp\/[a-z0-9-]+\/view$/i.test(r.url))return;
 const dt=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');
 const safe=s=>String(s||'').replace(/[\n\r\u0000-\u001f]/g,' ').replace(/[\\;,]/g,m=>'\\'+m);
 const fold=line=>{let out='',bytes=0;const enc=new TextEncoder();for(const c of line){const len=enc.encode(c).length;if(bytes+len>73){out+='\r\n ';bytes=1}out+=c;bytes+=len}return out};
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Proposal Studio//Federal notice review//EN','BEGIN:VEVENT','UID:'+safe(r.id)+'@field.proposalstudio','DTSTAMP:'+dt(now),'DTSTART:'+dt(time),'SUMMARY:Posted response deadline · '+safe(r.number||r.title),'DESCRIPTION:Verify current amendments and closing time on SAM.gov. '+safe(r.url),'URL:'+safe(r.url),'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
}
return {profile,measures,facts,strategy,site,topic,officialDeadline,calendar}
})();
