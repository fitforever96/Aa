(async function(){
'use strict';
const {esc,ic,btn,ico,fmt,sourceList,catI,fieldI,badge,color,ring,radar}=V;
const {categories,titles,stamp,today,scored,group,assemble}=Domain;
const siteName='Autonomous Site Intelligence';
const keys=Object.keys(categories),$=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const bar=$('#bar'),app=$('#app'),modal=$('#modal');
const tag=(t,cls='')=>'<span class="tag '+cls+'">'+esc(t)+'</span>';
const sub=(s)=>'<div class="caps">'+esc(s)+'</div>';
const block=(title,text)=>'<div class="stack" style="gap:6px">'+sub(title)+'<p>'+esc(text)+'</p></div>';
const savedKey='prospecting.v3.pinned';
function readSaved(){try{return JSON.parse(localStorage.getItem(savedKey)||'[]')}catch{return []}}
const restored=readSaved();const saved=new Map((Array.isArray(restored)?restored:[]).filter(l=>l?.id&&l?.name&&l?.sources?.length&&typeof l.date==='string'&&keys.includes(l.category)).map(l=>[l.id,l]));
let cap={},view='radar',period=90,area='Detroit, MI',query='',category='',tab='all',selected='',origin='Snapshot',asOf=stamp,scanNotes=[],stampTime='',mode='map',focusSite=null,analysis=null,sourceLead=null,siteTab='facts',seat='parcel',siteNotes=[],siteQuery='',runAI=false,locate=false,scopes=keys.slice(),lens='priority';
let list=group([...Records.leads,...Secondary],asOf,period),available=list,cleanView=()=>{},job=null,tipTimer,delayId;
let checked=new Map(),changes=new Map(),handed=new Map(),cache=new Map(),savedScroll=0;
const control=()=>$('#filter'), choose=(o)=>o.value,find=id=>list.find(x=>x.id===id)||saved.get(id), current=()=>find(selected);
function alertTip(msg){let t=$('#toast');t.textContent=msg;t.classList.add('on');clearTimeout(tipTimer);tipTimer=setTimeout(()=>t.classList.remove('on'),3500)}
function box(title,html){
 modal.innerHTML='<div class="modalHead line"><h2 id="dialogTitle">'+esc(title)+'</h2>'+ico('close','Close','X','quiet')+'</div><div class="body stack">'+html+'</div>';
 if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function cancel(){if(tour){finishTour();return}if(job){clearTimeout(delayId);job.abort();job=null}if(modal.open)modal.close()}
modal.addEventListener('cancel',e=>{e.preventDefault();cancel()});
function failure(text){box('Check the request','<p>'+esc(text)+'</p>'+btn('close','Return to workspace','','primary'))}
function load(title,msg){
 cancel();let c=job=new AbortController();
 box(title,'<div class="loading"><div class="ping">'+radar(53)+'</div><p id="loadingMsg">'+esc(msg)+'</p><small>This can take a moment. Your last results are preserved.</small><br>'+btn('close','Cancel')+'</div>');
 delayId=setTimeout(()=>{if(job===c){cancel();failure('The request timed out. Narrow the territory or try again.')}},230000);
 return c
}
function end(c){if(c!==job||c.signal.aborted)return false;job=null;clearTimeout(delayId);modal.close();return true}
let requestedRecord=null;
function openPublicFacility(f,when){
 const rec=Signals.site(f),plan=Signals.profile(f);
 const l={name:f.name,address:f.address,id:rec.id,category:'facility',event:Signals.facts(f),role:plan.role,opener:plan.question,
    reason:plan.question,sources:rec.sources};
 const site=assemble(l,rec);site.publicResult=rec;site.fieldRecord=f;
 cache.set(l.id,{site,warnings:f.scopeNotes||[],when});
 showSite(l,site,f.scopeNotes||[],when);
}
function head(){
 bar.innerHTML='<div class="barInside">'+(cap.embedded?'':'<div class="brand"><span class="mark">ORKIN</span><b></b>Proposal Studio</div>')+'<nav class="nav" aria-label="Intelligence">'+
 btn('header','Opportunity Radar','Radar',view==='radar'?'active':'','radar')+btn('header','<span class="fullLabel">Autonomous Site Intelligence</span><span class="shortLabel">Site Intelligence</span>','Scan',view==='site'?'active':'','site')+
 btn('header','<span class="fullLabel">Reports &amp; bids</span><span class="shortLabel">Reports &amp; bids</span>','FileCheck2',view==='field'?'active':'','field')+
 '</nav><div class="row headerRight">'+btn('guide','<span>Guide</span>','Info','quiet')+btn('status','<span class="conn '+(origin==='Snapshot'?'stale':'')+'"></span><span class="statusText">Data sources</span>','Layers','quiet')+ico('settings','Research settings','SlidersHorizontal','quiet')+'</div></div>';
}
function main(){cleanView();cleanView=()=>{};head();document.title=(view==='radar'?'Opportunity Radar':view==='field'?'Reports & bids':siteName)+' | Proposal Studio';
 $('.nav [data-v="site"]').setAttribute('aria-label',siteName);
 $('.nav [data-v="site"]').title=siteName;
 $('[data-a="guide"]').title=view==='field'?'Reading reports and finding bids':'Quick tour and map key';
 $('[data-a="status"]').setAttribute('aria-label','Data sources');if(view==='radar')drawRadar();
 else if(view==='field'){
  if(!Files.ready('reports')){waiting('reports','Loading the agency records');return}
  cleanView=FieldDesk.render(app,{cap,open:openPublicFacility,box,copy},requestedRecord);
  requestedRecord=null;
 }else drawSite();
 tell()}
/** A view whose records are still on their way. It draws itself once they are here. */
function waiting(name,label){
 app.innerHTML='<div class="waiting" role="status"><p>'+esc(label)+'…</p><i></i><i></i></div>';
 const mine=view;
 Files.load(name).then(()=>{if(view===mine)main()},e=>{if(view===mine)app.innerHTML='<div class="empty panel"><h2>Not on this device yet</h2><p>'+esc(e.message)+'</p>'+btn('again','Try again','RefreshCcw','primary')+'</div>'});
}
/** Runs once the parcel outlines are here. They are a file of their own and usually are by the time somebody asks. */
function withParcels(run){
 if(Files.ready('parcels'))return run();
 alertTip('Loading property outlines…');
 Files.load('parcels').then(run,e=>failure(e.message));
}
/** Tells the app where the rep is. Not during the tour, which only borrows the screen. */
function tell(){
 if(tour)return;
 IntelBridge.state({view,address:view==='site'?String(focusSite?.address||'').slice(0,240):'',unsaved:[...changes].some(([k,v])=>v.trim()&&handed.get(k)!==v.trim())});
}
function pin(l){return ico('pin',saved.has(l.id)?'Remove from saved':'Save opportunity','Pin',saved.has(l.id)?'saved':'',l.id)}
const segment=(act,names,active)=>Object.entries(names).map(([key,label])=>btn(act,esc(label),'',key===active?'active':'',key)).join('');
const scopeInfo=()=>esc(area)+' · '+(origin==='Snapshot'?'Records captured '+fmt(stamp,true):esc(origin)+' · '+esc(stampTime));
function drawRadar(){
 app.innerHTML='<div class="head"><div><h1>Opportunity Radar</h1><small>'+scopeInfo()+'</small></div><div class="actions">'+
 btn('settings','<span>'+esc(area)+'</span>'+ic('ChevronDown',14),'MapPin','region')+
 btn('scan','Scan territory','Radar','primary')+'</div></div>'+
 '<div class="workspace"><section class="panel mapPane"><div id="map" class="map"></div><div id="detail" class="detail"></div></section>'+
 '<aside class="panel feed"><div class="feedTop"><div class="line"><h2>Opportunities <span id="cnt"></span></h2>'+btn('filters','Filters','SlidersHorizontal','sm')+'</div><div class="search">'+ic('Search',18)+'<input type="search" id="filter" autocomplete="off" placeholder="Find a business, street or ZIP" aria-label="Filter opportunities" value="'+esc(query)+'"></div></div><div id="tabs" class="tabs"></div><div id="leads" class="feedRows"></div><div id="foot" class="feedFoot"></div></aside></div>';
 renderResults();
}
function renderResults(){
 const pool=tab==='saved'?[...saved.values()].map(s=>list.find(o=>o.id===s.id)||s):list;
 available=pool.filter(l=>(!category||category===l.category)&&(tab!=='priority'||scored(l)>=85)&&[l.name,Insight.entry(l)?.name,l.city,l.address,l.event,categories[l.category],l.role].join(' ').toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>(lens==='date'?b.date.localeCompare(a.date):0)||scored(b)-scored(a)||b.date.localeCompare(a.date));
 if(!available.some(r=>r.id===selected))selected=available[0]?.id||'';
 $('#cnt').textContent=available.length;$('#tabs').innerHTML=segment('tab',{all:'All',priority:'High priority',saved:'Saved'+(saved.size?' ('+saved.size+')':'')},tab);
 const grouped=category||lens!=='priority';
 $('#foot').innerHTML=(grouped?btn('filters',esc(categories[category]||'Newest first'),'SlidersHorizontal','miniLink'):btn('score','How ranking works','Info','miniLink'))+btn('csv','Export CSV','Download','miniLink');
 const el=$('#leads');
 el.innerHTML=available.map(l=>'<div class="lead'+(selected===l.id?' on':'')+'">'+btn('choose',ring(scored(l))+'<div><b>'+esc(l.name)+'</b><span class="mtype">'+esc(categories[l.category])+'</span><small>'+esc(l.city)+' · '+fmt(l.date)+(l.deadline?' · Due '+fmt(l.deadline):'')+'</small></div>','','rowBtn',l.id)+pin(l)+'</div>').join('')||'<div class="empty">'+ic('Search',26)+'<h3>'+(tab==='saved'?'No saved matches':'No matching records')+'</h3><p>'+(tab==='saved'?'Use the pin beside a prospect to keep it on this device.':'Change your filters or try a broader search.')+'</p>'+btn('clear','Show all opportunities')+'</div>';
 el.scrollTop=savedScroll;savedScroll=0;
 cleanView();
 const map=$('#map');map.innerHTML='<div class="mapKey"><span><i class="dot hot"></i>85 to 100</span><span><i class="dot warm"></i>70 to 84</span><span><i class="dot cool"></i>Below 70</span></div>';
 cleanView=Geo.mount(map,{items:available,selected,onSelect:id=>selectLead(id,true)});
 showDetail();
}
function showDetail(){
 const l=current();
 $('#detail').innerHTML=!l?'<div class="empty"><h3>Choose an opportunity</h3>'+btn('settings','Set up a scan','Radar')+'</div>':
 '<div class="line topline"><span class="eyebrow">'+ic(catI[l.category],15)+esc(categories[l.category])+'</span>'+btn('record',l.sources.length+' source'+(l.sources.length===1?'':'s')+' · '+fmt(l.date),'FileText','miniLink',l.id)+'</div>'+
 '<div class="line"><div class="fill"><h2>'+esc(l.name)+'</h2><span class="where">'+ic('MapPin',14)+esc(l.address||l.city+' · Street address unconfirmed')+'</span></div>'+btn('score',ring(scored(l)),'','detailscore',l.id)+'</div>'+
 '<p>'+esc(l.event)+'</p><div class="ia"><span>'+btn('call','<span class="mhide">Call plan</span>','ClipboardList','',l.id)+btn('record','<span class="mhide">Evidence</span>','Layers','',l.id)+'</span>'+btn('brief','Open site brief','Scan','primary',l.id)+'</div>';
 const [a,b]=$$('#detail .ia span button');if(a)a.setAttribute('aria-label','Call plan');if(b)b.setAttribute('aria-label','Evidence');
}
function selectLead(id,fromMap=false){
 if(!available.some(l=>l.id===id))return;
 selected=id;
 $$('.lead').forEach(n=>n.classList.toggle('on',n.querySelector('.rowBtn').dataset.v===id));
 $('#map .psGeo')?.dispatchEvent(new CustomEvent('highlight',{detail:id}));showDetail();
 const el=$('.lead.on'),pane=$('#leads');
 if(fromMap&&el)pane.scrollTop+=el.getBoundingClientRect().top-pane.getBoundingClientRect().top-12;
 if(innerWidth<=900&&!fromMap)$('#detail').scrollIntoView({block:'center',behavior:'smooth'});
}
function filterBox(){
 box('Filter results','<form id="filters" class="stack"><label>Opportunity type<div class="select"><select id="kind"><option value="">All categories</option>'+keys.map(k=>'<option value="'+k+'" '+(k===category?'selected':'')+'>'+categories[k]+' ('+list.filter(o=>o.category===k).length+')</option>').join('')+'</select>'+ic('ChevronDown')+'</div></label><label>Sort by<div class="select"><select id="sort"><option value="priority">Highest priority</option><option value="date" '+(lens==='date'?'selected':'')+'>Most recent record</option></select>'+ic('ChevronDown')+'</div></label><div class="line">'+btn('clear','Clear filters','RotateCcw','quiet')+'<button class="primary" type="submit">Show results</button></div></form>');
}
function how(l){
 box('Opportunity score','<div class="row">'+(l?ring(scored(l)):'')+'<p>'+(l?esc(l.name):'Ranked using three signals.')+'</p></div>'+[['value','Potential value','35%','Scale of the operation and service scope'],['timing','Timing','35%','Record age, planned event or bid deadline'],['fit','Service fit','30%','Relevance to commercial pest management']].map(([k,n,w,h])=>'<div><div class="line"><b>'+n+' · '+w+'</b><span>'+(l?l[k]+'/100':'')+'</span></div><small>'+h+'</small>'+(l?'<div class="meter"><span style="width:'+l[k]+'%"></span></div>':'')+'</div>').join('')+'<small>Scores are estimates for deciding whom to research. They do not measure contract value, buying intent or the likelihood of a sale. A score of 85 starts the high priority list.</small>');
}
const roleLabel=l=>l.category==='bid'?'Procurement route':'Suggested contact';
function siteFor(l){
 const savedEntry=cache.get(l.id)?.site;
 if(savedEntry&&addr(savedEntry.address)===addr(l.address))return savedEntry;
 return Insight.decorate(assemble(l,Cadastre[l.id]),l)
}
function outreach(l){
 const site=siteFor(l);
 const info=Insight.profile(site,l);
 box(l.name,block('Why now',l.reason)+block(roleLabel(l),l.role)+(l.address?ContactUI.compact(info,l.id):'')+(l.deadline?'<p class="warn">Bid deadline '+fmt(l.deadline,true)+'. Verify the exact time and follow the solicitation’s contact rules.</p>':'')+sub(l.category==='bid'?'Question for the official channel':'Suggested opening question')+'<div class="quote">“'+esc(l.opener)+'”</div><div class="actions">'+btn('copycall','Copy question','Copy','',l.id)+btn('brief','Open site brief','Scan','primary',l.id)+'</div>'+btn('record','Review sources','FileText','miniLink',l.id));
}
function evidence(l){
 box('Source records','<h3>'+esc(l.name)+'</h3><p>'+esc(l.event)+'</p>'+sourceList(l.sources)+'<small>Confirm current occupancy and whether a provider is already in place. An inspection is a historical record. A permit does not establish that work is complete.</small>'+btn('call','View call plan','ClipboardList','primary',l.id));
}
const keyless=()=>!cap.configured&&!cap.sam;
function settings(){
 const defaultArea=cap.configured||cap.sam?area:'Detroit, MI';
 box('Research settings','<form id="setup" class="stack"><label>Territory<input id="area" maxlength="160" minlength="2" required value="'+esc(defaultArea)+'" '+(keyless()?'readonly':'')+'></label><label>Records from<div class="select"><select id="days">'+[7,14,30,60,90,180,365].map(k=>'<option value="'+k+'" '+(period===k?'selected':'')+'>Last '+k+' days</option>').join('')+'</select>'+ic('ChevronDown')+'</div></label>'+sub('Data connection')+
 '<div class="stack" style="gap:9px"><p>Detroit public records cover commercial permits, food inspections and property sales.</p>'+
 (cap.configured?'<label class="check"><input type="checkbox" id="useai" '+(runAI?'checked':'')+'>Include Claude web research</label><small>Uses paid API searches for scans and site briefs. Checks published contacts, possible decision makers and square footage when you look up a site. Sends public search terms and the address only.</small>':'<small>Broader territories and AI research need the configured Claude server in the integration kit.</small>')+
 (cap.sam?'<small>SAM.gov searches active federal pest management bids when Public bids is selected.</small>':'')+
 ((cap.configured||cap.sam)?'<label class="check"><input type="checkbox" id="geocode" '+(locate?'checked':'')+'>Match U.S. business addresses via Census</label>':'')+'</div>'+
 sub('Signals to include')+'<div class="checkgrid">'+keys.map(k=>'<label class="check"><input type="checkbox" name="type" value="'+k+'" '+(scopes.includes(k)?'checked ':'')+(!cap.configured&&!['inspection','construction','acquisition'].includes(k)&&!(cap.sam&&k==='bid')?'disabled':'')+'>'+categories[k]+'</label>').join('')+'</div><small>Grayed options need a connected source. Refresh runs only when requested. The opening announcement in the initial view is a dated public source.</small><div class="warn" id="setError" hidden></div><div class="line">'+btn('snapshot','Restore snapshot','RotateCcw','quiet')+'<button class="primary" type="submit">'+radar(18)+'Scan now</button></div></form>');
}
function dataStatus(){
 box('Data sources','<div class="stack">'+block('Opportunity records',area+' · '+(origin==='Snapshot'?'Captured '+fmt(stamp,true):origin+' '+stampTime))+
 '<div class="line"><b>Detroit Open Data</b>'+tag(cap.public?'Server connector':'Browser access','documented')+'</div><div class="line"><b>Claude web search</b>'+tag(cap.configured?runAI?'Enabled':'Available':'Setup required',cap.configured?'documented':'')+'</div><div class="line"><b>Federal bids</b>'+tag(cap.sam?'SAM.gov configured':'Setup required',cap.sam?'documented':'')+'</div>'+
 '<small>Detroit departments publish records on different schedules. A new scan checks what is available now. Older publication dates and partial coverage are expected. Source links are available on each result.</small>'+
 (scanNotes.length?'<ul>'+scanNotes.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'')+
 '<small>The initial view contains public records with their capture date and separately sourced announcements. Scans replace that view. Pinning saves public lead details in this browser.</small>'+btn('settings','Research settings','SlidersHorizontal','primary')+'</div>');
}
function readPublic(action,fields,signal,fallback){
 if(cap.public)return IntelBridge.request('public',{action,input:fields},signal);
 return fallback({...fields,signal});
}
async function runScan(params){
 const {territory,days,types,ai,geo}=params||{territory:area,days:period,types:scopes,ai:runAI,geo:locate};
 const det=/^detroit(?:,?\s+(?:mi|michigan))?$/i.test(territory.trim());
 let jobs=[];
 if(det)for(const [k,title,fn] of [['construction','Permits',Permits.scan],['inspection','Health inspections',Permits.inspections],['acquisition','Sales',Sales.scan]]){
  if(types.includes(k))jobs.push([title,s=>readPublic(({construction:'permits',acquisition:'sales',inspection:'inspections'})[k],{days},s,fn)]);
 }
 if(ai&&cap.configured||cap.sam&&types.includes('bid'))jobs.push([ai?'Web research':'Federal bids',s=>IntelBridge.request('radar',{territory,categories:types,days,geocode:geo,onlySam:!ai},s)]);
 if(!jobs.length){failure('Choose a Detroit public feed or connect web research for this territory.');return}
 const c=load('Scanning '+territory,'Checking '+jobs.map(j=>j[0].toLowerCase()).join(', ')+'.');
 let done=0;
 const results=await Promise.allSettled(jobs.map(async ([name,fn])=>{
  try{let r=await fn(c.signal);if(!Array.isArray(r?.opportunities))throw Error('Incomplete source response.');return r}
  finally{if(c===job&&$('#loadingMsg'))$('#loadingMsg').textContent=++done+' of '+jobs.length+' sources checked. '+name+' finished.'}
 }));
 if(!end(c))return;
 let valid=results.filter(r=>r.status==='fulfilled'),bad=results.flatMap((r,i)=>r.status==='rejected'?[jobs[i][0]+': '+(r.reason?.message||'unavailable')]:[]);
 if(!valid.length){failure(bad.join(' ')+' Your previous results are unchanged.');return}
 area=territory;period=days;scopes=types;runAI=ai;locate=geo;asOf=today();stampTime=new Date().toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 origin=bad.length?'Partial scan':'Scanned';scanNotes=[...bad,...valid.flatMap(r=>r.value.warnings||[])];list=group(valid.flatMap(r=>r.value.opportunities),asOf,days);query=category=selected='';savedScroll=0;tab='all';lens='priority';view='radar';main();
 if(bad.length||!list.length)dataStatus();else alertTip(list.length+' opportunities from '+valid.length+' source groups')
}
const hasPlan=s=>s?.parcel?.length||s?.footprints?.length;
const point=s=>Number.isFinite(s?.lat)&&Number.isFinite(s?.lon);
const canUS=()=>cap.local||cap.us;
const addr=s=>String(s||'').toLowerCase().replace(/\s+/g,' ').replace(/[.]/g,'').trim();
function matches(x,y){
 if(!x||!y)return false;
 const clean=s=>addr(s).replace(/\bmichigan\b/g,'mi').replace(/\bstreet\b/g,'st').replace(/\bavenue\b/g,'ave').replace(/\broad\b/g,'rd').replace(/\bboulevard\b/g,'blvd').replace(/\s*,\s*/g,', ').replace(/^8101 greenfield rd(?=,|$)/,'8101 greenfield');
 let a=clean(x),b=clean(y);
 if(a===b)return true;
 if(!a.includes(','))return a===b.split(',')[0]&&/, detroit, mi\b/i.test(b);
 return !/\d{5}$/.test(a)&&a===b.replace(/ \d{5}$/,'')
}
function matchLead(address){
 let hits=[...new Map([...list,...saved.values(),...group([...Records.leads,...Secondary],stamp,365)].filter(l=>matches(address,l.address)).map(l=>[l.id,find(l.id)||l])).values()];
 if(hits.some(l=>l.parcelId!==hits[0].parcelId||l.name!==hits[0].name))return null;
 return hits.sort((a,b)=>b.date.localeCompare(a.date))[0]
}
function openLead(l,section='facts'){
 cancel();
 if(!l?.address){failure('This record lacks a street address. Confirm the location from its source and enter the street address under Autonomous Site Intelligence.');return}
 if(view==='radar')savedScroll=$('#leads').scrollTop;
 const cached=cache.get(l.id),record=Cadastre[l.id];
 const site=siteFor(l);
 showSite(l,site,cached?.warnings||[],cached?.when||(record?'Parcel records captured '+fmt(stamp,true):'From opportunity record'),section);
}
let siteWhen='',addressChoices=[];
function showSite(l,s,notes,when,section='facts'){
 sourceLead=l;siteQuery=s.address;focusSite=Insight.decorate(s,l);siteTab=section;siteNotes=notes;siteWhen=when;
 seat=hasPlan(s)?'parcel':'aerial';view='site';main();window.scrollTo(0,0);
 if(innerWidth<=900&&section==='contacts')$('#siteTabs').scrollIntoView({block:'start'})
}
function drawSite(){
 let s=focusSite;
 const form='<form id="addressForm" class="row"><div class="search">'+ic('Search')+'<input type="search" id="address" required minlength="4" maxlength="160" aria-label="Commercial street address" placeholder="Street address, city, state" value="'+esc(siteQuery)+'"></div><button class="primary" type="submit">'+ic('Scan')+'Look up</button>'+(cap.configured&&!runAI?ico('researchAddress','Research this address with Claude','WandSparkles'):'')+'</form>';
 app.innerHTML='<div class="siteHead"><div><h1>Autonomous Site Intelligence</h1><small>'+(canUS()?'U.S. commercial addresses':cap.configured&&runAI?'Web search and Detroit records':'Detroit public records')+(cap.configured&&runAI?' · Claude enabled':'')+'</small></div>'+form+'</div>';
 if(!s){
  app.insertAdjacentHTML('beforeend','<section class="panel empty">'+radar(46)+'<h2>Prepare for a site visit</h2><p>Search a commercial street address or open a property from Opportunity Radar.</p>'+btn('header','Explore territory','Map','', 'radar')+'</section>');return
 }
 const choices={};if(hasPlan(s))choices.parcel='Site plan';if(point(s))choices.aerial='Aerial';
 app.insertAdjacentHTML('beforeend','<div class="siteWork"><div class="panel"><div class="siteOverview"><div class="line"><h2>'+esc(s.name)+'</h2>'+(Object.keys(choices).length>1?'<div class="switch">'+segment('scene',choices,seat)+'</div>':'')+'</div><div class="where">'+ic('MapPin',15)+esc(s.address)+'</div></div>'+
 '<div class="siteStage map" id="stage"></div><div class="siteFoot"><small>'+esc(siteWhen)+'</small><div class="actions">'+(s.fieldRecord&&point(s)&&!hasPlan(s)?btn('refresh','Look up map & size','Map','miniLink'):'')+btn('checks','Check surroundings','Layers','miniLink')+btn('print','Print brief','Printer','miniLink')+'</div></div>'+
 '<div class="summary">'+sub(s.retired?'Previous building removed':sourceLead?'Reason to call':'Visit preparation')+'<p>'+esc(s.retired?'Confirm the new layout with the project team. The assessor outline shows parcel limits. Ask for a current site plan.':sourceLead?.reason||s.strategy[0].detail)+'</p><div class="line">'+btn('header','Return to radar','ArrowLeft','miniLink','radar')+
 (sourceLead?.category==='facility'?btn('agency','Report history','ClipboardList','miniLink','field'):sourceLead?btn('call','Call plan','ClipboardList','miniLink',sourceLead.id):'')+btn('walk','Inspection plan','ListChecks','primary')+'</div></div></div>'+
 '<aside class="panel"><div class="tabs siteTabs" id="siteTabs"></div><div class="facts" id="facts"></div></aside></div>');
 const el=$('#stage');
 if(seat==='parcel'&&hasPlan(s))cleanView=Parcel.mount(el,s);
 else if(point(s))cleanView=Geo.mount(el,{items:[s],selected:s.id,site:true,onSelect:()=>{}});
 else el.innerHTML='<div class="empty">'+ic('MapPinned',32)+'<h3>Location unconfirmed</h3><p>Confirm the address before using a map.</p>'+(s.fieldRecord?btn('refresh','Look up map & size','Map','primary'):'')+'</div>';
 renderFacts()
}
const noteKey=()=>focusSite.id+'|'+addr(focusSite.address);
const progressKey=()=>noteKey()+JSON.stringify(focusSite.strategy);
function renderFacts(){
 const s=focusSite, profile=Insight.profile(s,sourceLead), keys=Object.keys(titles),documented=keys.filter(k=>s.fields[k].status==='documented');
 $('#siteTabs').innerHTML=segment('section',{facts:'Overview',contacts:'Contacts',walk:'Walkthrough',sources:'Sources'},siteTab);
 let html='';
 if(siteTab==='facts'){
  const order=[...documented,...keys.filter(k=>s.fields[k].status==='inferred'),...keys.filter(k=>s.fields[k].status==='unknown')];
  html=ContactUI.overview(profile)+'<div class="fdEntry">'+(s.fieldRecord?'<b>'+esc(Signals.facts(s.fieldRecord))+'</b>':'')+btn('agency','Reports & bids','FileCheck2','miniLink')+'</div>'+'<div class="sourceSummary"><span class="text"><b>'+documented.length+' of 10</b> on record</span>'+btn('section','Check sources'+(siteNotes.length?' •':'') ,'FileCheck2','miniLink','sources')+'</div>'+
   order.map((k,i)=>{const f=s.fields[k];return '<details '+(i===0?'open':'')+'><summary><span class="sectionTitle">'+ic(fieldI[k],17)+esc(titles[k])+'</span><span class="row slim">'+tag(badge[f.status],f.status)+ic('ChevronDown',15)+'</span></summary><div class="expandText"><p>'+esc(f.text)+'</p>'+(f.sources?.length?btn('field',f.sources.length+' source'+(f.sources.length===1?'':'s'),'ArrowUpRight','miniLink',k):'')+'</div></details>'}).join('');
 }else if(siteTab==='contacts'){
  html=ContactUI.panel(profile,s,sourceLead,cap)
 }else if(siteTab==='walk'){
  const set=checked.get(progressKey())||new Set();
  html='<div class="sheet"><div class="line"><h3>Inspection plan</h3><small id="done"></small></div><div class="progress"><span></span></div>'+
   s.strategy.map((step,i)=>'<label class="step"><input type="checkbox" data-step="'+i+'" '+(set.has(i)?'checked':'')+'><span><b>'+esc(step.title)+'</b><p>'+esc(step.detail)+'</p></span></label>').join('')+
   '<label style="display:block;margin:18px 0 8px" for="observations">Your observations</label><textarea id="observations" maxlength="8000" placeholder="Record what you verified on site…">'+esc(changes.get(noteKey())||'')+'</textarea><small>Notes and checkmarks stay in this tab until you reload. Copy or print before leaving.</small><div class="actions">'+btn('notes','Copy notes','Copy')+(cap.handoff?btn('handoff','Review for proposal','FilePlus2','primary'):btn('print','Print brief','Printer','primary'))+'</div></div>';
 }else{
  html='<section class="stack">'+(siteNotes.length?'<div class="warn">'+siteNotes.map(esc).join('<br>')+'</div>':'')+
   '<p>Check publication dates before relying on records. Mapped outlines are approximate. Verify the service area with the operator.</p>'+
   (sourceLead?block('Opportunity',sourceLead.event):'')+sourceList(s.sources)+btn('refresh','Refresh address','RefreshCcw')+(cap.configured?btn('research','Research contacts & size','WandSparkles')+'<small>Uses paid Claude web search for this address.</small>':'')+'</section>';
 }
 $('#facts').innerHTML=html;$('#facts').scrollTop=0;if(siteTab==='walk')updateProgress()
}
function updateProgress(){
 const total=focusSite.strategy.length,count=checked.get(progressKey())?.size||0;
 $('#done').textContent=count+' of '+total+' complete';$('.progress span').style.width=count/total*100+'%';
}
async function lookupSite(input,refresh=false,ai=runAI,section='facts'){
 const address=input.trim();if(address.length<4)return failure('Enter a street address.');
 const matchesHere=focusSite?.address===address;
 const l=refresh&&matchesHere?sourceLead:matchLead(address);
 if(!refresh&&!l){
  const candidates=[...new Map([...list,...group([...Records.leads,...Secondary],stamp,365)].filter(x=>matches(address,x.address)).map(x=>[x.id,x])).values()];
  if(candidates.length>1){
   addressChoices=candidates;
   return box('Choose the business','<p>More than one record matches this address. Select the business or project you mean before reviewing contacts.</p>'+candidates.map((x,i)=>btn('pickOccupant','<span><strong>'+esc(x.name)+'</strong><small>'+esc(categories[x.category])+' · '+fmt(x.date,true)+'</small></span>','Building2','listbtn',i)).join(''))
  }
 }
 if(!refresh&&!l&&!/^\d+[A-Za-z-]*\s+\S/.test(address))return failure('Use a street number and name, followed by city and state.');
 if(!refresh&&l&&!ai&&(cache.has(l.id)||Cadastre[l.id]||Insight.entry(l))){openLead(l);return}
 const det=/,\s*Detroit(?:\s*,?\s*(?:MI|Michigan)(?:\s+\d{5})?)?$/i.test(address)||!address.includes(',');
 const jobs=[];
 if(det)jobs.push(['Detroit',signal=>readPublic('detroit',{address,city:'Detroit',parcelId:l?.parcelId,lat:l?.lat,lon:l?.lon},signal,SiteData.lookup)]);
 else if(canUS())jobs.push(['U.S. records',signal=>IntelBridge.request('us',{address},signal)]);
 const fullAddress=l?.address||(det&&!address.includes(',')?address+', Detroit, MI':address);
 if(cap.configured&&ai)jobs.push(['Claude',signal=>IntelBridge.request('site',{address:fullAddress,geocode:locate},signal)]);
 if(!jobs.length)return failure('For Detroit, enter the street or use Street, Detroit, MI. For other U.S. cities, launch the local server in the kit or enable connected web research.');
 const c=load('Looking up the property','Searching '+jobs.map(j=>j[0]).join(' and ')+'. Only confirmed matches will be mapped.');
 // The local server shares one nonmunicipal request slot. Detroit and Claude can run together.
 let results=[];
 if(det)results=await Promise.allSettled(jobs.map(j=>Promise.resolve().then(()=>j[1](c.signal))));
 else for(const j of jobs){if(c.signal.aborted)return;results.push(...await Promise.allSettled([Promise.resolve().then(()=>j[1](c.signal))]))}
 if(!end(c))return;
 let rec,web,notes=[];
 results.forEach((r,i)=>{if(r.status==='rejected')notes.push(jobs[i][0]+' · '+r.reason?.message);else{const {site,warnings=[]}=r.value;notes.push(...warnings);if(jobs[i][0]==='Claude'){if(site&&(site.contacts?.length||site.decisionMakers?.length||site.areas?.length||Object.values(site.fields||{}).some(f=>f.status!=='unknown'))){
    if(!Insight.matchesCompany(l,site.name)||!matches(fullAddress,site.address))notes.push('A different operator appeared in web research. Confirm the tenant before using these results.');
    else web={...site,researched:today()}
   }}else rec=site}});
 const prior=focusSite&&matches(address,focusSite.address)&&(l?l.id===focusSite.id:!sourceLead)?focusSite:cache.get(l?.id)?.site;
 if(!rec&&!web)return failure(notes.join(' ')||'No confirmed public match. Check the address and include the city and state.');
 if(!rec&&prior?.publicResult){rec=prior.publicResult;notes.push('Retained the earlier property record.')}
 if(!rec&&l&&Cadastre[l.id]){rec=Cadastre[l.id];notes.push('Using the previously captured Detroit parcel record from '+fmt(stamp,true)+'.')}
 if(rec&&l?.parcelId&&rec.parcelId&&l.parcelId!==rec.parcelId)return failure('The records point to different parcels. Verify the street address.');
 // A public-only refresh or an interrupted search must not silently delete a sourced brief.
 const retained=prior?.webResult;
 if(!web&&retained){
  web=retained;
  notes.push('Kept web research from '+fmt(retained.researched,true)+'. Check source dates before calling.')
 }
 if(l?.category==='facility'&&prior?.fieldRecord){
  const pub=Signals.site(prior.fieldRecord);
  rec={...pub,...rec,id:pub.id,fields:{...rec?.fields,operations:pub.fields.operations},
     contacts:[...pub.contacts,...(web?.contacts||[])],strategy:pub.strategy,
     fieldRecord:prior.fieldRecord,sources:[...pub.sources,...(rec?.sources||[])]};
  notes.push('Report history retains its original dates. Recheck Reports & bids for agency updates.');
 }
 const site=assemble(l,rec,web);
 site.publicResult=rec;site.webResult=web;
 if(rec&&!rec.areaRecords)site.archivedAreas=PSArea(rec,l);
 if(web?.name&&web.name!=='Commercial site'&&(!l||/^.+ · \d/.test(l.name)))site.name=web.name;
 if(ai&&!web)notes.push('Web research could not confirm additional information. Review the available public records.');
 Insight.decorate(site,l);
 if(!l&&!rec?.id)site.id='lookup:'+addr(address);
 const when='Checked '+fmt(today(),true)+(notes.length?' · See sources':'');
 cache.set(site.id,{site,warnings:notes,when});showSite(l,site,notes,when,section);
 if(ai&&!web)alertTip('No matching web research. See Sources for details.');
 else if(notes.length)alertTip('Review coverage notes under Sources.')
}
async function checkArea(){
 const s=focusSite;
 if(!point(s))return failure('No verified coordinates. Confirm the address before checking nearby features.');
 const queries=[['water',Water]];
 if(s.parcelId&&/Detroit, MI/i.test(s.address))queries.push(['environment',Nearby]);
 const c=load('Checking surroundings','Checking named water features'+(queries.length>1?' and nearby Detroit parcel uses.':'.'));
 const results=await Promise.allSettled(queries.map(([key,api])=>readPublic(key==='water'?'water':'nearby',{lat:s.lat,lon:s.lon,...(key==='water'?{}:{parcelId:s.parcelId})},c.signal,api.lookup)));
 if(!end(c))return;
 let summary='';
 results.forEach((r,i)=>{
  const k=queries[i][0],f=r.value||{text:'Source unavailable. Check on site.',status:'unknown',sources:[]};
  if(f.status==='documented'||s.fields[k].status==='unknown')s.fields[k]=f;
  summary+=block(titles[k],f.text)+(f.sources?.length?sourceList(f.sources):'')
 });
 s.sources=[...new Map([...s.sources,...Object.values(s.fields).flatMap(f=>f.sources)].map(t=>[t.url,t])).values()];
 cache.set(s.id,{site:s,warnings:siteNotes,when:siteWhen});siteTab='facts';renderFacts();box('Surroundings',summary)
}
function printBrief(){
 const s=focusSite,el=$('#paper'),set=checked.get(progressKey())||new Set();
 let thumb='';try{const can=$('#stage .psiCad canvas');if(can){
  const paper=document.createElement('canvas');paper.width=can.width;paper.height=can.height;
  const ink=paper.getContext('2d');ink.fillStyle='#0a1926';ink.fillRect(0,0,paper.width,paper.height);ink.drawImage(can,0,0);
  thumb='<img class="outline" alt="Site outline" src="'+paper.toDataURL()+'"><p style="text-align:center;font-size:9pt">'+
   [s.parcel?.length?'Orange · parcel':'',s.footprints?.length?'Blue · mapped footprint':''].filter(Boolean).join(' &nbsp; / &nbsp; ')+'</p>';
 }}catch{}
 const refs=new Map(s.sources.map((x,i)=>[x.url,i+1]));
 el.innerHTML='<small>PROPOSAL STUDIO  /  AUTONOMOUS SITE INTELLIGENCE  •  INTERNAL FIELD BRIEF</small><h1>'+esc(s.name)+'</h1><p>'+esc(s.address)+' • '+esc(siteWhen)+'</p>'+
 (sourceLead?'<h2>Reason to call</h2><p>'+esc(sourceLead.event)+' '+esc(sourceLead.reason)+'</p>':'')+
 (s.fieldRecord?'<h2>Review with the site lead</h2><p>'+esc(Signals.profile(s.fieldRecord).question)+'</p><p>Check the dated records separately. Historical findings and fines are not current inspection results.</p>':'')+
 '<h2>Site records</h2>'+thumb+
 Object.entries(s.fields).filter(([k,f])=>f.status!=='unknown').map(([k,f])=>'<article><b>'+esc(titles[k])+' · '+esc(badge[f.status])+'</b><p>'+esc(f.text)+' '+(f.sources||[]).map(x=>'['+refs.get(x.url)+']').join(' ')+'</p></article>').join('')+
 ContactUI.print(Insight.profile(s,sourceLead),refs)+
 '<h2 class="nextPage">Inspection plan</h2><p>'+esc(s.address)+'</p>'+s.strategy.map((st,i)=>'<article><b>'+(set.has(i)?'[x]':'[   ]')+' '+esc(st.title)+'</b><p>'+esc(st.detail)+'</p></article>').join('')+
 '<h2>Verify on site</h2><ul>'+Object.entries(s.fields).filter(([k,f])=>f.status==='unknown').map(([k,f])=>'<li>'+esc(f.text)+'</li>').join('')+'</ul>'+
 (changes.get(noteKey())?'<h2>Field notes</h2><pre>'+esc(changes.get(noteKey()))+'</pre>':'')+
 '<h2>Sources</h2><p>Parcel and footprint outlines are approximate. Confirm conditions, dimensions and current occupants on site.</p>'+siteNotes.map(n=>'<p>'+esc(n)+'</p>').join('')+
 s.sources.map((x,i)=>'<article>'+sourceList([{...x,title:'['+(i+1)+'] '+x.title}])+'</article>').join('');
 window.print()
}
async function copy(text){
 try{await navigator.clipboard.writeText(text);alertTip('Copied to clipboard')}
 catch{box('Copy text','<textarea id="clip" readonly>'+esc(text)+'</textarea>');$('#clip').select()}
}
function saveCSV(){
 if(!available.length)return alertTip('There are no results to export.');
 const cell=v=>{let t=String(v??'').replace(/[\u0000-\u001f]/g,' ');return '"'+(/^\s*[=+@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"'};
 const rows=[['Rank','Opportunity','Category','Address','City','Record date','Deadline','Event','Reason to call','Suggested contact','Suggested question','Floor or tenant sq ft','Area basis','Other measurements','Published business channels','Possible decision makers - verify authority','Roles to ask for','Sources'],...available.map(l=>{
  const s=siteFor(l),p=Insight.profile(s,l);
  const join=a=>a.join(' | ');
  return [scored(l),s.name,categories[l.category],l.address,l.city,l.date,l.deadline,l.event,l.reason,l.role,l.opener,
    p.primary?.sqft||'',p.primary?.label||(p.conflict?'Conflicting records':'Unconfirmed'),
    join(p.areas.filter(a=>a!==p.primary).map(a=>a.label+' '+Insight.pretty(a))),
    join(p.contacts.map(c=>c.scope+' '+c.label+' '+c.value)),join(p.people.map(c=>c.name+' · '+c.role+' · '+c.scope)),join(p.roles),join(s.sources.map(x=>x.url))];
 })];
 const u=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=u;a.download='Opportunities-'+asOf+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)
}
async function handoff(){
 const notes=changes.get(noteKey())?.trim();if(!notes)return alertTip('Enter your own observations first.');
 if(!cap.handoff)return copy(notes);
 const c=load('Review notes','Waiting for review in Proposal Studio.');
 try{
  const result=await IntelBridge.request('handoff',{address:focusSite.address,site:focusSite.name,notes},c.signal);
  if(result?.ok){handed.set(noteKey(),notes);tell()}
  if(end(c))alertTip(result?.ok?'Notes accepted in Proposal Studio.':'No notes added.')
 }catch(e){if(end(c))failure(e.message)}
}
document.addEventListener('input',e=>{
 if(e.target.id==='filter'){query=e.target.value;renderResults()}
 if(e.target.id==='observations'){changes.set(noteKey(),e.target.value);tell()}
 if(e.target.id==='address')siteQuery=e.target.value;
});
document.addEventListener('change',e=>{
 if(e.target.dataset.step!==undefined){
 const s=checked.get(progressKey())||new Set(),i=Number(e.target.dataset.step);
 if(e.target.checked)s.add(i);else s.delete(i);checked.set(progressKey(),s);updateProgress()
 }
});
document.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='filters'){
  category=$('#kind').value;lens=$('#sort').value;cancel();renderResults()
 }else if(e.target.id==='setup'){
  const territory=$('#area').value.trim(),days=Number($('#days').value),types=$$('[name="type"]:checked:not(:disabled)').map(choose),ai=!!$('#useai')?.checked,geo=!!$('#geocode')?.checked;
  if(!types.length||!territory){$('#setError').hidden=false;$('#setError').textContent='Choose a territory and at least one available source.';return}
  runScan({territory,days,types,ai,geo})
 }else if(e.target.id==='addressForm'){const wanted=$('#address').value;withParcels(()=>lookupSite(wanted))}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-a]');if(!b)return;
 const a=b.dataset.a,v=b.dataset.v,l=(v&&(view==='site'&&sourceLead?.id===v&&sourceLead||find(v)))||current();
 switch(a){
  case 'close':return cancel();
  case 'agency':
    requestedRecord=focusSite;view='field';main();window.scrollTo(0,0);return;
  case 'guide':return view==='field'?box('Reports & bids guide',FieldDesk.boxHelp):box('Quick tour & map key',FieldGuide.key());
  case 'startTour':return withParcels(startTour);
  case 'prevTour':return tourStep(tour.index-1);
  case 'nextTour':return tourStep(tour.index+1);
  case 'endTour':return finishTour();
  case 'pickOccupant':{const choice=addressChoices[Number(v)];addressChoices=[];if(choice)return withParcels(()=>openLead(choice));return}
  case 'contacts':return withParcels(()=>openLead(l,'contacts'));
  case 'areas':return box('Square footage',ContactUI.sizes(Insight.profile(focusSite,sourceLead),focusSite));
  case 'copychannel':{
   const c=Insight.profile(focusSite,sourceLead).contacts[Number(v)];if(c)return copy(c.value);return
  }
  case 'copyprofile':{
   const p=Insight.profile(focusSite,sourceLead);
   return copy([focusSite.name,focusSite.address,...Insight.describe(p),...(sourceLead?[sourceLead.opener]:[]),'Sources',...p.refs.map(x=>x.url)].join('\n'))
  }
  case 'again':return main();
  case 'header':
   cancel();if(view===v)return;
   if(view==='radar')savedScroll=$('#leads').scrollTop;
   if(v==='site'&&!focusSite)siteQuery='';
   view=v;main();window.scrollTo(0,0);break;
  case 'status':return view==='field'?box('Reports & bids sources',FieldDesk.directory()):dataStatus();
  case 'settings':return settings();
  case 'scan':return runScan();
  case 'filters':return filterBox();
  case 'tab':tab=v;renderResults();break;
  case 'pin':{
   savedScroll=$('#leads').scrollTop;
   if(saved.has(l.id))saved.delete(l.id);else saved.set(l.id,l);
   try{localStorage.setItem(savedKey,JSON.stringify([...saved.values()]))}catch{alertTip('Pins will stay in this tab only.')}
   renderResults();break
  }
  case 'choose':return selectLead(v);
  case 'score':return how(l);
  case 'clear':tab='all';query=category='';lens='priority';control().value='';cancel();renderResults();break;
  case 'record':return evidence(l);
  case 'call':return withParcels(()=>outreach(l));
  case 'brief':
   if(!Files.ready('parcels'))return withParcels(()=>b.click());
   if(l?.address&&cap.configured&&runAI&&!cache.get(l.id)?.site?.webResult&&l.category!=='bid'){
    openLead(l);return lookupSite(l.address,true,true)
   }
   if(l?.address&&!cache.has(l.id)&&!Cadastre[l.id]&&(canUS()||/Detroit, MI/i.test(l.address))){
    openLead(l);return lookupSite(l.address,true,false)
   }
   return openLead(l);
  case 'copycall':return copy(l.opener);
  case 'csv':return withParcels(saveCSV);
  case 'snapshot':
   cancel();asOf=stamp;origin='Snapshot';stampTime=category=query=selected='';savedScroll=0;lens='priority';area='Detroit, MI';period=90;scopes=keys.slice();tab='all';runAI=locate=false;scanNotes=[];list=group([...Records.leads,...Secondary],stamp,period);view='radar';main();break;
  case 'section':siteTab=v;renderFacts();break;
  case 'walk':siteTab='walk';renderFacts();if(innerWidth<=900)$('#siteTabs').scrollIntoView({behavior:'smooth'});break;
  case 'scene':seat=v;main();break;
  case 'field':return box(titles[v],'<p>'+esc(focusSite.fields[v].text)+'</p>'+sourceList(focusSite.fields[v].sources));
  case 'checks':return checkArea();
  case 'refresh':return lookupSite(focusSite.address,true,false);
  case 'researchAddress':{
   const address=$('#address').value.trim();
   if(!$('#address').reportValidity()||address.length<5)return;
   return box('Research a commercial address','<p>Use paid Claude web search to find the operator, contact details, square footage and inspection context at <b>'+esc(address)+'</b>?</p><div class="actions">'+btn('close','Cancel')+btn('confirmAddress','Research site','WandSparkles','primary',address)+'</div>');
  }
  case 'confirmAddress':return lookupSite(v,false,true,'contacts');
  case 'research':return box('Research contacts & size','<p>Claude will search for published business contacts, relevant staff, floor area and site records at <b>'+esc(focusSite.address)+'</b>. Your notes and proposals stay here. This uses paid web search.</p><div class="actions">'+btn('close','Cancel')+btn('goResearch','Research site','WandSparkles','primary')+'</div>');
  case 'goResearch':return lookupSite(focusSite.address,true,true,'contacts');
  case 'print':return printBrief();
  case 'notes':return changes.get(noteKey())?.trim()?copy(changes.get(noteKey())):alertTip('Add a field note first.');
  case 'handoff':return handoff();
 }
});
// The tour always uses a dated public record. It cannot initiate a scan or a
// paid request. Preserve the rep's workspace, including the selected lead.
let tour=null;
function startTour(){
 if(tour)return;
 const id='det-permit-BLD2026-01936';
 const data=group([...Records.leads,...Secondary],stamp,90);
 const lead=data.find(l=>l.id===id);
 if(!lead)return failure('This record is unavailable. Open the map key to review the controls.');
 cancel();
 tour={index:0,x:scrollX,y:scrollY,lead,site:Insight.decorate(assemble(lead,Cadastre[id]),lead),previous:{view,period,area,query,category,tab,selected,origin,asOf,stampTime,focusSite,sourceLead,siteTab,seat,siteNotes,siteQuery,list,lens,siteWhen,savedScroll,feedScroll:$('#leads')?.scrollTop||0,factsScroll:$('#facts')?.scrollTop||0}};
 list=data;area='Detroit, MI';origin='Snapshot';asOf=stamp;period=90;category='';tab='all';lens='priority';savedScroll=0;selected=id;
 modal.classList.add('touring');
 tourStep(0)
}
function placeTour(){
 if(!tour||!modal.open)return;
 const target=$('.tourTarget');if(!target)return;
 const rect=target.getBoundingClientRect(),w=modal.offsetWidth,h=modal.offsetHeight;
 let left=Math.max(12,Math.min(innerWidth-w-12,rect.left)),top=innerHeight-h-12;
 if(rect.left>=w+32){left=rect.left-w-17;top=rect.top}
 else if(innerWidth-rect.right>=w+32){left=rect.right+17;top=rect.top}
 else if(rect.bottom+16+h<=innerHeight-12)top=rect.bottom+16;
 else if(rect.top-h-16>=12)top=rect.top-h-16;
 modal.style.left=Math.max(12,Math.min(innerWidth-w-12,left))+'px';
 modal.style.top=Math.max(12,Math.min(innerHeight-h-12,top))+'px'
}
function tourStep(i){
 if(!tour)return;
 const step=FieldGuide.steps[i];if(!step)return finishTour();
 tour.index=i;
 if(step[0]==='radar'){
  view='radar';query=i?'8101 Greenfield':'';
 }else{
  view='site';siteWhen='Parcel records captured '+fmt(stamp,true);siteQuery=tour.lead.address;
  focusSite=tour.site;sourceLead=tour.lead;seat='parcel';siteTab=step[0]==='site'?'facts':step[0];siteNotes=[]
 }
 main();
 const target=$(step[1])||app;
 target.classList.add('tourTarget');
 modal.innerHTML=FieldGuide.card(i);
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
 target.scrollIntoView({block:innerWidth>900?'nearest':'start',behavior:'instant'});
 placeTour();
 modal.querySelector('.primary')?.focus({preventScroll:true});
 requestAnimationFrame(placeTour)
}
function finishTour(){
 if(!tour)return;
 const {previous:p,x,y}=tour;tour=null;
 modal.close();modal.classList.remove('touring');modal.style.removeProperty('left');modal.style.removeProperty('top');
 ({view,period,area,query,category,tab,selected,origin,asOf,stampTime,focusSite,sourceLead,siteTab,seat,siteNotes,siteQuery,list,lens,siteWhen,savedScroll}=p);
 if(view==='radar')savedScroll=p.feedScroll;
 main();if($('#facts'))$('#facts').scrollTop=p.factsScroll;
 window.scrollTo(x,y);$('[data-a=guide]').focus({preventScroll:true})
}
window.addEventListener('resize',placeTour);
document.addEventListener('keydown',e=>{
 if(tour&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){
  e.preventDefault();tourStep(Math.max(0,tour.index+(e.key==='ArrowRight'?1:-1)))
 }
});

/** The app's menu, its Back button, or an address handed over with it. Never a paid search. */
function show(next,address){
 if(tour)finishTour();
 if(address){withParcels(()=>{if(focusSite&&matches(address,focusSite.address)){view='site';main()}else lookupSite(address,false,false)});return}
 if(next===view)return;
 if(view==='radar')savedScroll=$('#leads')?.scrollTop||0;
 cancel();view=next;main();window.scrollTo(0,0);
}
// The first picture comes before the work: the page is painted, then it fills itself.
await new Promise(go=>{setTimeout(go,60);requestAnimationFrame(()=>setTimeout(go))});
const records=Files.load('records').then(()=>'',e=>e.message);
cap=await IntelBridge.init();view=cap.view||'radar';
const missing=await records;
if(missing){app.innerHTML='<div class="empty panel"><h2>Not on this device yet</h2><p>'+esc(missing)+'</p></div>';return}
list=available=group([...Records.leads,...Secondary],asOf,period);
IntelBridge.onShow(show);main();
if(cap.address)show('site',cap.address);
if(cap.failed)alertTip('The connection to the app is missing. Close Field Intelligence and open it again from the menu.');
(window.requestIdleCallback||(f=>setTimeout(f,1500)))(()=>Files.rest(),{timeout:4000});
})();
