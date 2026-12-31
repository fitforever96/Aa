// Commercial field workspace. Independent of pricing, customer files and provider selection.
window.FieldDesk=(()=>{
'use strict';
const {esc:e,ic,btn,sourceList,fmt}=V;
const portals={
 'State surveys & licenses':[
 ['Michigan LARA · survey reports and plans of correction','https://www.michigan.gov/lara/bureau-list/bchs/resources'],
 ['Michigan · hospitals, homes for the aged and licensed providers','https://www.michigan.gov/en/lara/bureau-list/bchs/verify-lic'],
 ['Michigan · CON bed inventory, planning figures only','https://www.michigan.gov/en/mdhhs/doing-business/providers/certificateofneed/reports/bed-inventories'],
 ['CMS · Nursing health surveys','https://data.cms.gov/provider-data/dataset/r5ix-sfxw'],
 ['CMS · Nursing facility penalties','https://data.cms.gov/provider-data/dataset/g6vv-u9sr']],
 'Health departments & food audits':[
 ['Detroit · Food safety','https://detroitmi.gov/departments/detroit-health-department/programs-and-services/food-safety'],
 ['Michigan MDARD · food inspections and records','https://www.michigan.gov/mdard/about/foia'],
 ['Oakland County · Food safety','https://www.oakgov.com/community/health/public-health-services/environmental-health/food-safety'],
 ['Wayne County · Environmental health','https://www.waynecountymi.gov/Government/Departments/Health-Human-Veterans-Services/Public-Health/Environmental-Health'],
 ['Macomb County · Restaurant inspections','https://www.macombgov.org/departments/health-department/environmental-health-services/food-safety-program/food-3'],
 ['Washtenaw County · Restaurant inspections','https://www.washtenaw.org/restaurant-inspection-reports'],
 ['FDA · Inspection citations','https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/inspection-references/inspection-citation']],
 'Purchasing & contract renewals':[
 ['SAM.gov · Federal contracting','https://sam.gov/'],
 ['Michigan · Purchasing forecast and opportunities','https://www.michigan.gov/dtmb/procurement/contractconnect/vendor-opportunity-dashboard'],
 ['Michigan · SIGMA registration and access','https://www.michigan.gov/en/dtmb/procurement/contractconnect/how-to-register'],
 ['Michigan · Contract list and amendments','https://www.michigan.gov/dtmb/procurement/contractconnect/contract-list'],
 ['Detroit · Supplier portal','https://detroitmi.gov/departments/office-chief-financial-officer/ocfo-divisions/office-contracting-and-procurement/supplier-support'],
 ['Wayne County · Procurement','https://www.waynecountymi.gov/Government/Departments/Management-Budget/Procurement'],
 ['Detroit public schools · Procurement','https://www.detroitk12.org/services-and-supports/services/procurement'],
 ['Detroit Housing Commission · Open solicitations','https://dhcmi.org/doing-business/open-solicitations']]
};
const topics={sanitation:'Health inspections & sanitation',surveys:'State surveys & correction plans',enforcement:'Fines & enforcement orders',capacity:'Bed, room & unit counts',audits:'Audits, housing & food safety',tender:'State & local bids',awards:'Awards, renewals & contracts'};
const modes={local:'Public snapshot',food:'Restaurants',health:'Health care',bids:'Bid desk',discover:'Public research'};
const label={nursing:'Nursing facility',hospital:'Hospital',food:'Food service',lodging:'Hotel'};
const mark=(s,c='')=>'<span class="tag '+c+'">'+e(s)+'</span>';
const select=(title,name,d,chosen)=>'<label>'+e(title)+'<select name="'+name+'">'+Object.entries(d).map(([k,v])=>'<option value="'+k+'" '+(k===String(chosen)?'selected':'')+'>'+e(v)+'</option>').join('')+'</select></label>';
const input=(title,name,value='',hint='',length=94)=>'<label>'+e(title)+'<input name="'+name+'" maxlength="'+length+'" value="'+e(value)+'" placeholder="'+e(hint)+'" autocomplete="off"></label>';
const profiles=new WeakMap();
function profile(f){if(!profiles.has(f))profiles.set(f,Signals.profile(f));return profiles.get(f)}
const reportDay=d=>fmt(d,true);
const inline=(src,title)=>{try{const url=new URL(src.url);if(url.protocol!=='https:'||url.username||url.password)return '';return '<a target="_blank" rel="noreferrer noopener" href="'+e(url.href)+'">'+e(title||src.title)+ic('ArrowUpRight',13)+'</a>'}catch{return ''}};
const dateOptions={30:'30 days',90:'90 days',180:'180 days',365:'365 days'};
const boxHelp='<h3>Reading an agency report</h3><p>Choose Restaurants or Health care for a new search. Leave the restaurant name blank to look across Detroit. Check the location, agency ID, date, correction and any later reports. Public snapshot holds a dated selection only.</p><p>Sanitation covers food handling, cleaning, waste, storage and moisture. Storage, water &amp; entry highlights upkeep and possible access routes. Categories can overlap. Food residue, available water and access points are reasons to inspect even when no pest code appears. A pest code can concern documentation or a device. Neither label confirms a current infestation. Repeat dates means the same topic on two or more distinct dates at one facility. Repeat sanitation narrows that to cleaning, waste, storage and moisture. It includes corrected items. Check the latest status below each record.</p><p>Fines appear separately. Follow the source link to check what was ordered, amended or withdrawn. Hospital cost reports, certified beds, hotel rooms and daily resident averages measure different things.</p><h3>Finding a contract</h3><p>Bid desk checks federal notices when connected. Public research covers other agencies through optional paid searches. Check issuer amendments, required site visits, question cutoffs, eligibility and the official submission channel. A renewal date alone does not establish a bid.</p>';
function directory(index=-1){
 return '<div class="fdLinks"><small>External portals for manual review. Some require registration.</small>'+Object.entries(portals).map(([title,list],i)=>'<details '+(index===i?'open':'')+'><summary>'+title+'</summary>'+sourceList(list.map(([title,url])=>({title,url})))+'</details>').join('')+'</div>';
}
const presets={
 local:{},food:{query:'',days:'90',signal:'sanitation'},health:{kind:'nursing',state:'MI',city:'Detroit',mode:'all',name:'',zip:''},
 bids:{state:'MI',city:'',days:'90'},discover:{topic:'surveys',query:'',where:'Detroit, MI'}
};
const states={};
for(const [k,form] of Object.entries(presets))states[k]={form,result:k==='local'?{facilities:FieldCapture}:null,term:'',filter:'all',idx:0,err:'',scope:''};
let mode='local',host,wrap,job,listener;
const $=s=>wrap.querySelector(s);
const fit=()=>states[mode];
const caption=()=>mode==='local'?'Detroit · Selected public records captured Dec 31, 2026':fit().result?'Checked '+new Date(fit().result.checkedAt).toLocaleString():'On demand · No search run';
const title=t=>'<div class="caps">'+e(t)+'</div>';
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
function form(){
 if(mode==='local')return '';
 const a=fit().form,ok=host.cap.field&&(mode!=='bids'||host.cap.sam)&&(mode!=='discover'||host.cap.configured);
 const loc=input('State','state',a.state,'MI',2)+input('City · optional','city',a.city,'Statewide',78);
 let fields='',help='',action='Search';
 if(mode==='food'){
  fields=input('Detroit business, street or ZIP','query',a.query,'Blank for citywide',120)+select('Citywide focus','signal',{sanitation:'Sanitation & waste',prevention:'Storage, plumbing & entry',pest:'Pest codes'},a.signal)+select('History','days',dateOptions,a.days);
  help='Named searches include all matched inspection dates and relevant codes. Leave the first field blank to scan recent citations by topic.';
  action='Check inspections';
 }else if(mode==='health'){
  fields=select('CMS directory','kind',{nursing:'Nursing facilities',hospital:'Hospitals'},a.kind)+loc+input('ZIP · optional','zip',a.zip,'ZIP',5)+input('Facility or chain','name',a.name,'Any name')+(a.kind==='nursing'?select('Survey history','mode',{all:'Any facility',sanitation:'Sanitation · F812',pest:'Pest program · F925'},a.mode):'');
  help='Select a location, then load its public records by certification number. For state licenses, assisted living and corrections, use Public research or Agency links.';
  action='Find facilities';
 }else if(mode==='bids'){
  fields=loc+select('Posted within','days',dateOptions,a.days);
  help='Federal notices by place of performance. Use Public research for local solicitations, awards and buying forecasts.';
  action='Search SAM.gov';
 }else{
  fields=select('Research topic','topic',topics,a.topic)+input('Site, public address or industry','query',a.query,'Facility name or address',150)+input('Territory','where',a.where,'City and state');
  help='Optional paid web search. Only these public search terms are shared. Open each original to confirm the match. Never enter private notes or patient details.';
  action='Search web · paid';
 }
 return '<form class="fdForm" id="fdForm">'+fields+'<button class="primary" type="submit" '+(ok?'':'disabled')+'>'+ic('Search')+action+'</button></form><div class="fdHelp"><small>'+help+'</small>'+
 (!ok?'<b>'+(!host.cap.field?'Start the included server or connect the host to search.':mode==='bids'?'SAM.gov connection required for federal searches.':'Server web research is not connected.')+'</b>':'')+'</div>';
}
const pickFilters={all:'All sites',sanitation:'Sanitation',prevention:'Storage, water & entry',pest:'Pest codes',repeat:'Repeat dates',repeatSanitation:'Repeat sanitation',actions:'Fines & actions',size:'Capacity'};
const stages={all:'All notices',Open:'Open',Watch:'Watch',Verify:'Verify',Awarded:'Awards',Closed:'Closed',Canceled:'Canceled'};
function federalStage(r){return r.status==='Open'&&!Signals.officialDeadline(r)?'Verify':r.status}
function options(){return mode==='bids'?stages:mode==='discover'?{all:'All sources',gov:'Government domains'}:pickFilters}
function matches(r,key){
 if(key==='all')return true;
 if(mode==='bids')return federalStage(r)===key;
 if(mode==='discover')return key==='gov'&&r.gov;
 if(key==='size')return Signals.measures(r).length>0;
 if(key==='actions')return profile(r).actions.length>0;
 return !!profile(r)[key];
}
function filterText(r){
 return [r.name,r.city,r.state,r.zip,r.ccn,r.address,r.chain,r.legalName,r.agency,r.title,r.number,r.source?.title,...(r.source?.url&&r.cues?r.cues:[]),...(!r.cues&&r.records?profile(r).topics.map(t=>t.label):[]),r.kind||(!r.cues&&!r.stage?'food':''),...(r.records||[]).flatMap(x=>[x.code,x.title,x.status])].join(' ').toLowerCase();
}
function all(){
 const a=fit(),out=a.result;
 return (out?.facilities||out?.notices||out?.documents||[]).map((r,idx)=>({r,idx})).filter(({r})=>filterText(r).includes(a.term.toLowerCase().trim()));
}
function row(r,i,current){
 const bid=mode==='bids',doc=mode==='discover',p=bid||doc?null:profile(r);
 const [name,hint,summary]=bid?[r.title,r.agency,federalStage(r)+' · '+[r.city,r.state].filter(Boolean).join(', ')]:doc?[r.source.title,new URL(r.source.url).hostname,r.gov?'Government domain':'Check publisher']:[r.name,r.address,[label[p.kind],p.sanitation?'Sanitation':p.prevention?'Entry & upkeep':'',p.pest?'Pest code':'',p.repeat?'Repeat dates':''].filter(Boolean).join(' · ')];
 return '<button type="button" data-fd="choose" data-n="'+i+'" aria-pressed="'+current+'" class="fdItem"><span><strong>'+e(name)+'</strong><small>'+e(hint)+'</small><em>'+e(summary)+'</em></span>'+ic('ChevronRight',16)+'</button>';
}
function metric(n,k,s){return '<div><strong>'+e(n.toLocaleString('en-US'))+'</strong><small>'+e(k)+'</small>'+inline(s,'Source')+'</div>'}
function history(rec,prefix=''){
 const stamp=rec.type==='fine'&&rec.amount?money(rec.amount):rec.relevance==='direct'?'Pest code':rec.relevance==='related'?'Prevention':rec.type==='inspection'?'Inspection':'Agency action';
 return '<article class="fdEvent"><div class="actions">'+mark(stamp,rec.relevance==='related'?'inferred':'')+'<small>'+e(reportDay(rec.date))+'</small></div><b>'+e(rec.title)+'</b><p>'+e(rec.text)+'</p><div class="fdStatus">'+e(rec.status)+'</div>'+inline(rec.source,rec.ccn?'CMS dataset · search '+rec.ccn:'Original record')+'</article>';
}
function facility(f){
 const p=profile(f),m=Signals.measures(f),records=f.records||[],timeline=records.filter(r=>!['fine','enforcement'].includes(r.type));
 const token=f.ccn?'CMS '+e(f.ccn):f.establishmentId?'Detroit ID '+e(f.establishmentId):'Operator listing';
 const enrich=!!host.cap.field&&!!f.ccn;
 const siteTag=label[p.kind]+' · '+token;
 return '<div class="fdName">'+title(siteTag)+'<h2>'+e(f.name)+'</h2><p>'+ic('MapPin',15)+e(f.address)+'</p>'+
 '<div class="actions">'+btn('fdBrief','Open site brief','Scan','primary')+(enrich?btn('fdRecords',p.kind==='hospital'?'Check CMS beds':'Surveys & fines','ClipboardList'):'')+btn('fdMore','Research this site','Search')+'</div></div>'+
 '<div class="fdBody">'+(m.length?'<div class="fdMetrics">'+m.map(a=>metric(...a)).join('')+'</div>':'')+
 '<div class="fdMeta">'+[f.phone,f.chain,f.facilityType,f.ownership,f.listedStatus&&'Listing · '+f.listedStatus].filter(Boolean).map(e).join(' &nbsp; · &nbsp; ')+' '+inline(f.source,f.ccn?'CMS dataset':'Facility record')+'</div>'+
 (f.ccn?'<div class="fdMeta"><small>Use this facility ID to check the source dataset.</small>'+btn('fdID','Copy ID '+e(f.ccn),'Copy','miniLink')+'</div>':'')+
 (f.scopeNotes||[]).map(s=>'<small>'+e(s)+'</small>').join('')+
 '<div class="fdQuestion">'+title('Ask the '+p.role)+'<p>'+e(p.question)+'</p>'+btn('fdCopy','Copy question','Copy','miniLink')+'</div>'+
 (p.topics.length?'<h3>Inspection priorities</h3>'+p.topics.map(t=>'<div class="fdPriority"><b>'+e(t.label)+'</b>'+mark(t.count+' date'+(t.count===1?'':'s'))+'<small>Latest report · '+e(reportDay(t.last))+'</small><p>'+e(t.step)+'</p></div>').join(''):'')+
 (p.actions.length?'<div><h3>Financial & enforcement actions</h3><small>Facility-level history. The cause is unconfirmed here. Review the order separately.</small>'+p.actions.map(history).join('')+'</div>':'')+
 '<div><h3>Report history</h3><small>'+(timeline.length?'Verify later inspections and corrections. A past code does not establish present conditions.':'No survey history loaded in this view. Check agency records and any follow-up reports.')+'</small>'+timeline.map(history).join('')+'</div></div>';
}
function notice(r){
 let stage=federalStage(r),open=Signals.officialDeadline(r);
 return '<div class="fdName">'+mark(stage,open?'documented':'inferred')+'<h2>'+e(r.title)+'</h2><p>'+e(r.agency)+'</p>'+inline({url:r.url},'Review official notice')+'</div><div class="fdBody">'+
 [['Solicitation',r.number||r.id],['Notice type',r.stage],['Work location',r.address||[r.city,r.state].filter(Boolean).join(', ')],['Posted',r.posted],['Response deadline',r.deadline],['Set-aside',r.setAside],['Classification',r.scope]].map(([k,v])=>'<div class="fdMeta">'+title(k)+'<b>'+e(v||'Verify with issuer')+'</b></div>').join('')+
 '<div class="fdQuestion">'+title('Next action')+'<p>'+e(stage!==r.status?'Recheck this notice before proceeding. The previously listed deadline has passed.':r.nextStep)+'</p></div>'+
 (open?btn('fdCalendar','Download deadline (.ics)','Clock3')+'<small>One calendar event at the published close. It will not update automatically if the issuer changes the deadline.</small>':'')+
 '<h3>Before responding</h3>'+['Confirm the latest addendum and service locations.','Check the mandatory walk and question deadlines.','Verify eligibility, insurance, licenses and scope.','Use only the issuer’s permitted response channel.'].map(x=>'<p>'+e(x)+'</p>').join('')+'</div>';
}
function documentCard(r){
 return '<div class="fdName">'+title(topics[r.topic]||'Public document')+'<h2>'+e(r.source.title)+'</h2>'+inline(r.source,'Open original document')+'</div><div class="fdBody">'+mark('Needs review','inferred')+
 (r.source.date?'<p>Source date · '+e(reportDay(r.source.date))+'</p>':'')+
 (r.cues.length?'<h3>What to look for</h3>'+r.cues.map(s=>'<p>'+e(s)+'</p>').join(''):'')+
 '<p>Check the exact organization, facility and date on the original. These search clues are not assigned to a site.</p><p>'+e(({tender:'Confirm the latest addendum, pre-bid walk, question cutoff, closing time and authorized submission channel.',awards:'Check the award term and exercised options. Expiration alone does not confirm a rebid.',capacity:'Separate rooms from beds and compare the specific property to any campus totals.',enforcement:'Read the full order. Distinguish proposed, assessed, settled, paid, appealed and withdrawn amounts.'})[r.topic]||'Check the cited code, correction plan, later visits and any dispute before preparing a question.')+'</p></div>';
}
function updateList(){
 const a=fit(),rows=all(),shown=rows.filter(({r})=>matches(r,a.filter));
 if(!shown.some(x=>x.idx===a.idx))a.idx=shown[0]?.idx??-1;
 const r=shown.find(x=>x.idx===a.idx)?.r;
 $('#fdFilters').innerHTML=Object.entries(options()).map(([k,v])=>'<button type="button" data-fd="filter" data-n="'+k+'" aria-pressed="'+(a.filter===k)+'">'+v+' <span>'+rows.filter(({r})=>matches(r,k)).length+'</span></button>').join('');
 $('#fdList').innerHTML=shown.map(({r,idx})=>row(r,idx,idx===a.idx)).join('')||'<div class="fdBody">No matches in this result set. Clear the filter or check the source.</div>';
 $('#fdCount').textContent=shown.length+(shown.length===1?' result':' results');
 const cue=$('#fdCue');
 const prevent=['sanitation','repeatSanitation','prevention'].includes(a.filter)&&shown.length;
 cue.hidden=!prevent;
 cue.textContent=prevent?shown.filter(({r})=>!profile(r).pest).length+' of '+shown.length+' sites have no pest code in these results. Check correction dates before your visit.':'';
 $('#fdRight').innerHTML=r?(mode==='bids'?notice(r):mode==='discover'?documentCard(r):facility(r)):'<div class="fdBody"><h2>Check the search scope</h2><p>Missing data does not establish a clean history. Try a different time window or a broader locality.</p></div>';
 if(r)$('#fdRight').insertAdjacentHTML('afterbegin','<div class="fdBack">'+btn('fdBack','Results','ArrowLeft','miniLink')+'</div>');
 $('#fdRight').scrollTop=0;
}
function paint(){
 const a=fit(),i=mode==='food'?1:mode==='bids'?2:mode==='discover'&&['tender','awards'].includes(a.form.topic)?2:0;
 wrap.innerHTML='<div class="fdHead"><div>'+title('Field Intelligence')+'<h1>Reports & bids</h1></div><div class="actions">'+btn('fdHelp','Reading reports','Info')+btn('fdLinks','Agency links','Layers')+'</div></div>'+
 '<nav class="fdTabs" aria-label="Public record search">'+Object.entries(modes).map(([k,v])=>'<button type="button" aria-pressed="'+(mode===k)+'" data-fd="mode" data-n="'+k+'">'+v+'</button>').join('')+'</nav>'+
 form()+'<div role="status" class="fdNotice" id="fdNotice"></div>'+
 (a.result?'<div class="fdSub"><div><b>'+e(caption())+'</b><small>'+e(mode==='local'?'Selected Detroit locations. Use a source tab to run a new search.':a.scope)+'</small></div>'+
 (a.result.warnings?.length?'<details><summary>Coverage notes · '+a.result.warnings.length+'</summary>'+a.result.warnings.map(t=>'<p>'+e(t)+'</p>').join('')+'</details>':'')+'</div>'+
 '<div class="fdSplit"><section class="panel"><div class="fdFilterHead"><label class="search">'+ic('Search')+'<input type="search" id="fdFilter" placeholder="Filter these results" aria-label="Filter these results" value="'+e(a.term)+'"></label><em id="fdCount" role="status"></em></div><div id="fdFilters" class="fdFilters"></div><div id="fdCue" role="status" hidden></div><div id="fdList"></div></section><section class="panel" id="fdRight" aria-label="Selected record" tabindex="-1"></section></div>':
 '<div class="fdLaunch panel"><div><h2>'+({health:'Check a specific campus',food:'Find a location or scan Detroit',bids:'Track the purchasing window',discover:'Search beyond the directory'})[mode]+'</h2><p>'+({health:'Look for food sanitation and pest program citations separately. Check the reported operator and the latest correction date.',food:'Check cleaning, waste and pest program codes individually. A total inspection count cannot establish the cause of a finding.',bids:'Distinguish open solicitations from market research and awards. Look for planned work before the next invitation to bid.',discover:'Find original reports, licenses, capacity data and procurement documents. Verify each result at its source.'})[mode]+'</p>'+
 (mode==='bids'?'<div class="actions">'+btn('fdTenders','Local bids','FileCheck2')+btn('fdAwards','Awards & renewals','Clock3')+'</div>':'')+'</div>'+directory(i)+'</div>');
 if(a.result)updateList();
 if(mode==='bids'&&a.result)$('#fdForm').insertAdjacentHTML('afterend','<div class="actions">'+btn('fdTenders','Local bids','FileCheck2','miniLink')+btn('fdAwards','Awards & renewals','Clock3','miniLink')+'</div>');
 if(a.err)$('#fdNotice').textContent=a.err;
}
function stop(){if(job){job.abort();job=null}}
function store(){
 if($('#fdForm'))fit().form={...fit().form,...Object.fromEntries(new FormData($('#fdForm')))};
}
function change(k){stop();store();mode=k;paint()}
function current(){const o=fit().result;return (o?.facilities||o?.notices||o?.documents||[])[fit().idx]}
function research(topic,f){
 stop();store();mode='discover';const a=fit();
 a.form={topic,query:f?.name||'',where:f?.address||[states.bids.form.city,states.bids.form.state].filter(Boolean).join(', ')||'MI'};a.result=null;a.err='';paint();$('#fdForm input')?.focus();
}
async function search(detail){
 if(job)return;
 store();const a=fit(),x=a.form;
 let input,action=mode;
 const trim=k=>String(x[k]||'').trim();
 if(detail){
   action='health';
   input={kind:detail.kind,state:detail.state,ccn:detail.ccn};
 }else if(mode==='food')input={query:trim('query'),days:+x.days,signal:x.signal};
 else if(mode==='health')input={kind:x.kind,state:trim('state').toUpperCase(),city:trim('city'),zip:trim('zip'),name:trim('name'),...(x.kind==='nursing'&&x.mode!=='all'?{[x.mode==='pest'?'pestOnly':'sanitationOnly']:true}:{})};
 else if(mode==='bids')input={state:trim('state').toUpperCase(),city:trim('city'),days:+x.days};
 else if(mode==='discover')input={query:trim('query'),topic:x.topic,where:trim('where')};
 else return;
 const controller=job=new AbortController(),timer=setTimeout(()=>controller.abort(),155000);
 const key=mode; a.err='';
 $('#fdNotice').innerHTML='<div class="line"><span>Checking '+({health:'CMS records',food:'Detroit inspection tables',bids:'SAM.gov notices',discover:'public source documents'})[action]+'…</span>'+btn('fdCancel','Cancel','','sm')+'</div>';
 wrap.querySelectorAll('#fdForm button,[data-a="fdRecords"]').forEach(b=>b.disabled=true);
 try{
  const result=await IntelBridge.request('field',{action,input},controller.signal);
  if(controller.signal.aborted||job!==controller||mode!==key)return;
  if(!Array.isArray(result[({health:'facilities',food:'facilities',bids:'notices',discover:'documents'})[action]]))throw Error('Incomplete public response.');
  if(detail){
   const f=result.facilities.find(r=>r.ccn===detail.ccn&&r.name===detail.name&&r.address===detail.address);
   if(!f)throw Error('The location or operator changed. Search the directory and compare the original records.');
   const keyOf=f=>f.ccn+'|'+f.name+'|'+f.address;
   // Never mutate the local snapshot or combine different operators.
   const dest=states.health;
   if(detail.operatorBeds&&detail.operatorSource){f.operatorBeds=detail.operatorBeds;f.operatorSource=detail.operatorSource}
   f.scopeNotes=result.warnings;
   const source=key==='health'?a.result.facilities:[detail];
   const index=source.findIndex(v=>keyOf(v)===keyOf(f));
   if(index<0)throw Error('The selected record changed. Select the facility again.');
   dest.result={...result,facilities:source.map((v,i)=>i===index?f:v)};
   dest.filter='all';dest.term='';dest.idx=index;dest.err='';
   dest.scope='Selected site checked by CMS number '+f.ccn+'. Other directory rows retain their earlier dates.';
   if(key!=='health')dest.form={kind:f.kind,state:f.state,city:f.city,mode:'all',zip:f.zip,name:''};
   mode='health';
  }else{
   a.result=result;a.term='';a.filter='all';a.idx=0;
   a.scope=mode==='food'?'Detroit · '+(input.query||input.signal)+' · '+input.days+' days':mode==='health'?[label[input.kind],input.city,input.state,input.zip,input.name,input.pestOnly?'F925':input.sanitationOnly?'F812':''].filter(Boolean).join(' · '):mode==='bids'?[input.city,input.state,input.days+' days'].filter(Boolean).join(' · '):[topics[input.topic],input.query,input.where].filter(Boolean).join(' · ');
  }
 }catch(err){if(job===controller)a.err=(controller.signal.aborted?'Search timed out.':err.message)+(a.result?' Previous results retained.':'')}
 finally{clearTimeout(timer);if(job===controller){job=null;paint();if(detail&&mode==='health'&&!fit().err)focusRecord()}}
}
function focusRecord(){
 const card=$('#fdRight');if(!card)return;
 card.focus({preventScroll:true});
 if(innerWidth<901)card.scrollIntoView({block:'start'});
}
function click(action,n){
 if(action==='mode'){change(n);return}
 if(action==='fdHelp')return host.box('Reading reports',boxHelp);
 if(action==='fdLinks')return host.box('Agency links',directory(mode==='food'?1:mode==='bids'?2:0));
 if(action==='fdCancel'){stop();store();fit().err='Search canceled.';paint();return}
 if(action==='fdTenders'||action==='fdAwards')return research(action==='fdTenders'?'tender':'awards');
 if(action==='filter'){fit().filter=n;updateList();$('.fdFilters [data-n="'+n+'"]')?.focus();return}
 if(action==='choose'){
  const y=$('#fdList').scrollTop;fit().idx=+n;updateList();$('#fdList').scrollTop=y;focusRecord();return
 }
 const r=current();if(!r)return;
 if(action==='fdBack'){$('#fdList button[aria-pressed=true]')?.focus();return}
 if(action==='fdID'&&r.ccn)return host.copy(r.ccn);
 if(action==='fdCopy')return host.copy(profile(r).question);
 if(action==='fdMore')return research(r.kind==='lodging'?'capacity':r.kind?'surveys':'sanitation',r);
 if(action==='fdRecords')return search(r);
 if(action==='fdBrief'){stop();store();host.open(r,caption());return}
 if(action==='fdCalendar'){
  const data=Signals.calendar(r);if(!data){paint();return}
  const url=URL.createObjectURL(new Blob([data],{type:'text/calendar;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='SAM-response-deadline.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
}
function render(root,callbacks,seed){
 host=callbacks;
 if(seed?.fieldRecord && fit().result?.facilities?.some(f=>f===seed.fieldRecord)){
  if(!all().some(x=>x.r===seed.fieldRecord&&matches(x.r,fit().filter))){fit().term='';fit().filter='all'}
  fit().idx=fit().result.facilities.indexOf(seed.fieldRecord);
 }else if(seed){
  mode='local';const a=fit();a.term=seed.name==='Commercial site'?seed.address.split(',')[0]:seed.name;
  a.filter='all';a.idx=0;
  const found=FieldCapture.findIndex(f=>f.ccn&&f.ccn===seed.fieldRecord?.ccn||f.id&&f.id===seed.fieldRecord?.id);
  if(found>=0){a.term='';a.idx=found}else a.idx=FieldCapture.findIndex(f=>f.name===seed.name&&f.address===seed.address)
  if(!all().length||found<0&&!all().some(x=>x.r.name===seed.name&&x.r.address===seed.address)){const det=/Detroit, MI/i.test(seed.address)&&!/(hospital|medical|nursing|health|care)/i.test(seed.name);mode=det?'food':'discover';const s=fit();s.result=null;s.err='';s.form=det?{query:seed.address.split(',')[0],days:'365',signal:'sanitation'}:{query:seed.name==='Commercial site'?seed.address.split(',')[0]:seed.name,topic:'surveys',where:seed.address}}
 }
 root.innerHTML='<div class="fd"></div>';wrap=root.firstElementChild;paint();
 listener=new AbortController();const opts={signal:listener.signal};
 wrap.addEventListener('submit',event=>{if(event.target.id==='fdForm'){event.preventDefault();search()}},opts);
 wrap.addEventListener('input',event=>{if(event.target.id==='fdFilter'){fit().term=event.target.value;updateList()}},opts);
 wrap.addEventListener('change',event=>{if(event.target.name==='kind'){stop();store();fit().result=null;fit().err='';fit().form.mode='all';paint();$('[name="kind"]')?.focus()}},opts);
 wrap.addEventListener('click',event=>{const b=event.target.closest('[data-fd],[data-a^="fd"]');if(b){event.stopPropagation();click(b.dataset.fd||b.dataset.a,b.dataset.n)}},opts);
 return ()=>{stop();listener.abort()};
}
return {render,boxHelp,directory,profiles:profile};
})();
