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
 if(/screens? missing/i.test(t))return 'envelope';
 if(/drain|moisture|leak|plumbing/i.test(t))return 'moisture';
 if(/refuse|waste|garbage|dumpster/i.test(t))return 'waste';
 if(/clutter|storage|unused/i.test(t))return 'storage';
 if(/exterior|door|opening|roof/i.test(t))return 'envelope';
 return 'cleaning';
}
const roles={hospital:'Environmental services director',nursing:'Administrator or environmental services lead',assisted:'Administrator or maintenance lead',lodging:'Director of engineering or executive housekeeper',housing:'Property manager or maintenance supervisor',tickets:'Facilities manager or building representative',food:'General manager or food safety lead'};
const kindNames={food:'Detroit food service',nursing:'Nursing facility',assisted:'Assisted living',hospital:'Hospital',lodging:'Hotel',housing:'Apartment community',tickets:'Commercial building'};
const isTicket=r=>/^City ticket\b/.test(r.title||'')||r.dismissed===true||r.paid===true;
const isDay=d=>/^\d{4}-\d\d-\d\d$/.test(d||'');
const plain=s=>String(s||'').normalize('NFKD').toUpperCase().replace(/[^\p{L}\d]+/gu,' ').trim();
const correctedOn=r=>[r.correctedDate,r.correctionDate].find(isDay)||'';
const say=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});

/** What the record itself says about the follow-up. A missing correction is never read as a problem that continues. */
function disposition(r){
 const s=String(r.status||''),said=String(r.disposition||'').toLowerCase(),on=correctedOn(r);
 const is=(word,re)=>said===word||re.test(s);
 if(r.dismissed===true||/^Dismissed\b/i.test(s))return {key:'withdrawn',label:'Dismissed'};
 if(r.paid===true||/^Paid in full\b/i.test(s))return {key:'paid',label:'Fine paid in full'};
 if(/^No decision yet\b/i.test(s))return {key:'planned',label:'No decision yet'};
 if(isTicket(r))return {key:'open',label:s.split('. ')[0].replace(/\.$/,'')||'Decision not stated'};
 if(is('withdrawn',/\b(?:withdrawn|rescinded|vacated|dismissed)\b/i))return {key:'withdrawn',label:'Withdrawn'};
 if(is('superseded',/\b(?:superseded|replaced by|amended by)\b/i))return {key:'superseded',label:'Replaced by a later version'};
 if(r.disputed===true||is('disputed',/\b(?:disput\w*|appeal(?:ed)?|IDR|IIDR)\b/i))return {key:'disputed',label:'Dispute pending'+(on?', correction date '+say(on):'')};
 if(/conflicting correction/i.test(s))return {key:'unknown',label:'Correction dates conflict'};
 if(on||is('corrected',/^(?:marked )?corrected\b|has date of correction|past non-?compliance/i))return {key:'corrected',label:on?'Corrected '+say(on):'Marked corrected, no date'};
 if(/\bplan of correction\b/i.test(s)&&!/\bno plan\b/i.test(s))return {key:'planned',label:'Correction plan filed'};
 if(is('open',/\bno correction\b|\bno plan of correction\b|\bnot corrected\b/i))return {key:'open',label:'No correction on this record'};
 return {key:'unknown',label:'Follow-up unknown'};
}
/** Only what the agency filed for this licence, operator and suite. A neighbor or a sister site never lends a finding. */
function belongs(f,r){
 if(r.ccn&&f.ccn&&r.ccn!==f.ccn)return false;
 if(r.establishmentId&&f.establishmentId&&String(r.establishmentId)!==String(f.establishmentId))return false;
 if(r.operator&&plain(r.operator)!==plain(f.name))return false;
 if(r.address&&plain(r.address)!==plain(f.address))return false;
 return true;
}
const followUpRow=/^(?:correction|revisit|reinspection|follow-?up|appeal|dispute|amendment|duplicate)$/i;
/**
 * The findings that count, newest first. One report is one date per topic. A correction, an appeal, an amendment
 * or a second copy of a row belongs to the report it follows, and a withdrawn or replaced finding counts for nothing.
 */
function findings(f){
 const own=(f.records||[]).filter(r=>belongs(f,r)),replaced=new Set(own.flatMap(r=>[r.supersedes,r.amends].flat().filter(Boolean)));
 const rows=[],known=new Set();
 for(const r of own){
  const key=topic(r);if(!key||!isDay(r.date))continue;
  if(r.of||followUpRow.test(r.event||'')||r.id&&(replaced.has(r.id)||known.has(r.id)))continue;
  const state=disposition(r);if(['withdrawn','superseded'].includes(state.key))continue;
  if(r.id)known.add(r.id);
  rows.push({record:r,key,date:r.date,state});
 }
 // A row with this code on the day an earlier one was corrected, without a later correction of its own, is that correction.
 const closed=new Set(rows.filter(x=>x.record.code&&correctedOn(x.record)>x.date).map(x=>x.record.code+' '+correctedOn(x.record)));
 return rows.filter(x=>!(closed.has(x.record.code+' '+x.date)&&!(correctedOn(x.record)>x.date))).sort((a,b)=>b.date.localeCompare(a.date));
}
const cleanTopics=['cleaning','waste','storage','moisture'];
function profile(f){
 const groups=new Map(),dates=new Set(),sanDates=new Set(),pestDates=new Set(),found=findings(f);
 const actions=(f.records||[]).filter(r=>(r.type==='fine'||r.type==='enforcement')&&belongs(f,r));
 for(const {key:k,date,state} of found){
  if(!groups.has(k))groups.set(k,new Map());
  const days=groups.get(k);
  // Two rows on one day are one date. It counts as corrected only when every row of that day is.
  days.set(date,(days.get(date)??true)&&['corrected','paid'].includes(state.key));
  dates.add(date);
  if(k==='pest')pestDates.add(date);
  if(cleanTopics.includes(k))sanDates.add(date);
 }
 const ordered=[...groups].map(([key,ds])=>({key,count:ds.size,last:[...ds.keys()].sort().pop(),dates:[...ds].map(([date,corrected])=>({date,corrected})).sort((a,b)=>a.date.localeCompare(b.date)),label:profiles[key][0],question:profiles[key][1],step:profiles[key][2]})).sort((a,b)=>b.count-a.count||b.last.localeCompare(a.last));
 const kind=f.kind||'food',role=roles[kind]||'Facilities manager';
 const defaults={lodging:'How do housekeeping and engineering coordinate room inspections while minimizing disruption to guests?',hospital:'How do environmental services, facilities and food service coordinate preventive inspections across this campus?',nursing:'Who coordinates environmental services, dining and facilities reviews at this location?',assisted:'Who follows up on housekeeping, kitchen and maintenance checks at this home?',housing:'How do maintenance and the office track pest and trash requests until the unit is checked again?',tickets:'Who looks after the waste area and the outside of this building between pickups?',food:'Who reviews receiving, food storage and closing checks with the team?'};
 const has=Object.fromEntries(Object.keys(profiles).filter(k=>k!=='pest').map(k=>[k,groups.has(k)]));
 const corrected=found.filter(x=>x.state.key==='corrected').length;
 return {kind,role,topics:ordered,dates:dates.size,sanitation:sanDates.size,prevention:ordered.some(t=>['storage','moisture','envelope'].includes(t.key)),pest:pestDates.size,actions,repeat:ordered.some(x=>x.count>1),repeatSanitation:ordered.some(t=>t.count>1&&cleanTopics.includes(t.key)),question:ordered[0]?.question||defaults[kind]||defaults.food,
  ...has,findings:found,latest:found[0]?.date||'',corrected,allCorrected:found.length>0&&corrected===found.length,settled:found.length>0&&found.every(x=>['corrected','paid'].includes(x.state.key)),disputed:found.some(x=>x.state.key==='disputed')};
}
/** The latest report with a finding and everything the records say happened after it. */
function latest(f){
 const {findings:found}=profile(f),date=found[0]?.date||'';
 const visits=(f.records||[]).filter(r=>r.type==='inspection'&&r.relevance==='context'&&isDay(r.date)&&belongs(f,r)).sort((a,b)=>b.date.localeCompare(a.date));
 const items=found.filter(x=>x.date===date);
 return {date:date||visits[0]?.date||'',items,visit:visits.find(r=>r.date===date)||(!date?visits[0]:undefined),later:date?visits.find(r=>r.date>date):undefined};
}
const listed=a=>a.length<2?a[0]||'':a.slice(0,-1).join(', ')+' and '+a.at(-1);
const words={waste:'waste handling',cleaning:'cleaning',moisture:'plumbing or drainage',storage:'storage',envelope:'entry points',pest:'the pest program',environment:'environmental services'};
const upper=s=>s.charAt(0).toUpperCase()+s.slice(1);
/** The word a sentence uses for a topic, as narrow as the codes allow: a plumbing code names no leak, F812 names food. */
function wordFor(key,rows){
 const titles=rows.filter(x=>x.key===key).map(x=>String(x.record.title||''));
 if(titles.length&&titles.every(t=>/^City ticket · /.test(t))){const own=[...new Set(titles.map(t=>t.slice(14)))];return own[0].charAt(0).toLowerCase()+own[0].slice(1)}
 if(key==='moisture'&&titles.length&&titles.every(t=>/plumbing/i.test(t)))return 'plumbing';
 if(key==='moisture'&&titles.length&&titles.every(t=>/drain/i.test(t)))return 'drainage';
 if(key==='cleaning'&&titles.length&&titles.every(t=>/^F812\b|food handling/i.test(t)))return 'food sanitation';
 return words[key];
}
/** One short sentence for the rep. It says what the record says, and never what the place is like today. */
function why(f){
 const p=profile(f),top=p.topics[0];
 if(!top)return plainly(f);
 const last=p.findings.filter(x=>x.date===top.last&&(top.count<2||x.key===top.key)).map(x=>x.state.key),state=k=>last.every(x=>x===k),ticket=p.findings.every(x=>isTicket(x.record));
 const after=state('corrected')?', and since corrected.':state('paid')?'. The fine is paid.':last.includes('disputed')?', and the finding is disputed.':last.includes('planned')?ticket?', without a decision yet.':', with a correction plan filed.':'.';
 if(ticket){
  if(top.count>1)return 'The city wrote tickets on '+top.count+' dates for '+wordFor(top.key,p.findings)+', last on '+say(top.last)+after;
  return 'The city wrote a ticket on '+say(top.last)+' for '+listed(p.topics.filter(t=>t.last===top.last).map(t=>wordFor(t.key,p.findings)))+after;
 }
 if(top.count>1)return upper(wordFor(top.key,p.findings))+' was cited on '+top.count+' separate report dates, last on '+say(top.last)+after;
 const all=p.topics.filter(t=>t.last===top.last).map(t=>wordFor(t.key,p.findings));
 return upper(listed(all))+(all.length>1||['envelope','environment'].includes(top.key)?' were':' was')+' cited on '+say(top.last)+after;
}
/** The same in a few words, for a row whose date stands beside it. */
function brief(f){
 const p=profile(f),top=p.topics[0];
 if(!top)return Number.isFinite(f.score)?'Federal score '+f.score+' of 100'+(f.score<60?', below passing':', passed'):f.kind==='housing'?'No federal score on record':f.ruleViolation===true?'Rule violation within the last year':f.kind==='assisted'?'No rule violation within the last year':plainly(f);
 const rows=p.findings.filter(x=>x.date===top.last&&(top.count<2||x.key===top.key)),all=k=>rows.every(x=>x.state.key===k),ticket=p.findings.every(x=>isTicket(x.record));
 const after=all('corrected')?', since corrected':all('paid')?', fine paid':rows.some(x=>x.state.key==='disputed')?', dispute pending':rows.some(x=>x.state.key==='planned')?ticket?', no decision yet':', correction plan filed':ticket?'':all('open')?', no correction on record':'';
 if(top.count>1)return upper(wordFor(top.key,p.findings))+(ticket?' ticketed on ':' cited on ')+top.count+' dates'+after;
 const what=listed(p.topics.filter(t=>t.last===top.last).map(t=>wordFor(t.key,p.findings)));
 return ticket?'City ticket for '+what+after:upper(what)+' cited'+after;
}
/** A place without a dated finding: what else is on record, or that nothing is loaded. */
function plainly(f){
 if(Number.isFinite(f.score))return 'The last federal inspection gave '+f.score+' of 100 points'+(isDay(f.scoreDate)?' on '+say(f.scoreDate):'')+'. '+(f.score<60?'60 is needed to pass.':'60 or more passes.');
 if(f.kind==='housing')return 'No federal inspection score is on record for this community.';
 if(f.ruleViolation===true)return 'The state noted a rule violation within the last year. Its list doesn\u2019t say which rule.';
 if(f.kind==='assisted')return 'No rule violation is noted within the last year. The license '+(isDay(f.licenseTo)?'runs until '+say(f.licenseTo)+'.':'has no end date on this list.');
 if((f.records||[]).some(r=>r.dismissed))return 'Every city ticket on this list was dismissed.';
 if((f.records||[]).length)return 'Inspected, with no cleaning, entry or pest code in these records.';
 const m=measures(f)[0];
 return (m?upper(m[1].split(' · ')[0].toLowerCase())+': '+m[0].toLocaleString('en-US')+'. ':'')+'No report is loaded for this site yet.';
}
const stages=['proposed','imposed','appealed','reduced','final'];
/**
 * Fines and orders of the facility. Each amount keeps the stage the document gives it. Nothing here is joined to a
 * citation: a shared date or a shared facility number says nothing about the cause.
 */
function fines(f){
 return profile(f).actions.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>{
  const steps=Object.fromEntries((Array.isArray(r.amounts)?r.amounts:[]).filter(a=>stages.includes(a?.stage)&&Number.isFinite(a.amount)).map(a=>[a.stage,a]));
  const said=stages.includes(r.stage)?r.stage:'';
  if(said&&Number.isFinite(r.amount)&&!steps[said])steps[said]={stage:said,amount:r.amount,date:r.date,source:r.source};
  const loose=!said&&Number.isFinite(r.amount)&&!Object.keys(steps).length?r.amount:undefined;
  return {id:r.id,title:r.title,date:r.date,status:r.status,source:r.source,kind:r.type,steps,loose,withdrawn:disposition(r).key==='withdrawn'};
 });
}
/** [number, short label, source, exact definition, date]. Beds, rooms, and residents never stand in for each other. */
function measures(f){
 const at=s=>s?.date&&isDay(s.date)?s.date:'';
 return [[f.certifiedBeds,'Certified beds',f.source,'Beds certified for Medicare or Medicaid. Not rooms, and not the number of residents.',at(f.source)],
  [f.licensedCapacity,'Licensed capacity',f.source,'People the state license allows here. Not beds in use, and not the residents of today.',at(f.source)],
  [f.hospitalBeds,'Reported beds · FY end '+(f.bedPeriodEnd||''),f.bedSource,'Hospital beds on the yearly cost report, counted at the end of that fiscal year.',f.bedPeriodEnd||at(f.bedSource)],
  [f.operatorBeds,'Operator-reported beds',f.operatorSource,'Beds the operator states on its own page.',at(f.operatorSource)],
  [f.rooms,'Guest rooms',f.source,'Rooms the hotel states for this property. Not beds.',at(f.source)],
  [f.units,'Apartments',f.unitSource||f.source,'Homes in this community. Not buildings, and not residents.',at(f.unitSource||f.source)],
  [f.floorArea,'Floor area, sq ft',f.source,'From the assessor\u2019s records, all floors. Never the area to be serviced.',at(f.source)],
  [f.occupancy,'Avg. residents / day',f.source,'An average head count. It is not capacity.',at(f.source)]].filter(([n,,s])=>Number.isFinite(n)&&n>=0&&s?.url);
}
function facts(f){
 const p=profile(f);
 return [kindNames[p.kind]||'Facility', ...measures(f).map(([n,k])=>k+' '+n)].join(' · ');
}
function strategy(f){
 const p=profile(f);
 return [{title:'Verify the site and scope',detail:'Confirm the current operator, occupancy and service areas with the '+p.role.toLowerCase()+'. Ask what has changed since the published records.'},
 ...p.topics.slice(0,4).map(t=>({title:t.label,detail:t.step})),
 {title:'Confirm access and handoffs',detail:['nursing','hospital','assisted'].includes(p.kind)?'Coordinate with environmental services. Ask about visitor procedures, restricted areas, food service and linen routes. Exclude patient and resident information.':p.kind==='lodging'?'Agree on room access with housekeeping. Review linen movement, laundry, waste and guest-service escalation with the manager.':p.kind==='housing'?'Agree on unit access with the office. Review trash rooms, chutes, laundry, vacant units and how requests are closed.':p.kind==='tickets'?'Confirm who runs the building and who pays for pest and waste service. Review the waste area, loading doors and the outside walls.':'Review receiving, cleaning verification and waste collection schedules with the site lead.'},
 {title:'Review corrective work',detail:'Ask for the latest inspection or maintenance log. Separate resolved issues, open questions and your own observations before preparing a scope.'}];
}
function site(f){
 const p=profile(f),sources=[f.source,...measures(f).map(x=>x[2]),...f.records.map(x=>x.source)].filter(Boolean);
 const id='public-'+(f.ccn||f.id);
 return {id,address:f.address,name:f.name,lat:f.lat,lon:f.lon,fields:{operations:{status:'documented',text:facts(f),sources:[f.source,...measures(f).map(x=>x[2])]}},sources,contacts:[...(f.phone?[{kind:'phone',scope:'site',value:f.phone,label:'Published main number',sources:[f.source]}]:[]),...(f.manager?.phone&&f.manager.phone!==f.phone?[{kind:'phone',scope:'organization',value:f.manager.phone,label:f.manager.name+', main number',sources:[f.source]}]:[])],suggestedRoles:[p.role],strategy:strategy(f),fieldRecord:f};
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
return {profile,measures,facts,strategy,site,topic,officialDeadline,calendar,disposition,findings,latest,why,brief,fines,stages,wordFor,kindNames,isDay,say}
})();
