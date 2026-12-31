/* Autonomous Site Intelligence: one address, the ground it stands on, and a brief that answers in this order: who to ask
   for, how to reach them, how large it is, what to inspect first, what still needs checking. */
window.Site=w=>{
 'use strict';
 const {esc,tidy,ic,btn,ico,fmt,sourceList,fieldI,state:sign,radar:dish}=V,{titles,stamp,today,group,assemble}=Domain;
 const $=q=>document.querySelector(q),NAME='Autonomous Site Intelligence';
 const s={focus:null,lead:null,tab:'facts',mode:'orbit',notes:[],query:'',when:'',scroll:0,choices:[],look:{type:'',found:null,error:'',busy:false,open:false}};
 const cache=new Map();let stage=null,job=null,doing=null,asking=null;

 // ───────── Which business is meant ─────────
 const addr=t=>String(t||'').toLowerCase().replace(/\s+/g,' ').replace(/[.]/g,'').trim();
 function matches(x,y){
  if(!x||!y)return false;
  const clean=t=>addr(t).replace(/\bmichigan\b/g,'mi').replace(/\bstreet\b/g,'st').replace(/\bavenue\b/g,'ave').replace(/\broad\b/g,'rd').replace(/\bboulevard\b/g,'blvd').replace(/\bdrive\b/g,'dr').replace(/\s*,\s*/g,', ').replace(/^8101 greenfield rd(?=,|$)/,'8101 greenfield');
  const a=clean(x),b=clean(y);
  if(a===b)return true;
  if(!a.includes(','))return a===b.split(',')[0]&&/, detroit, mi\b/i.test(b);
  return !/\d{5}$/.test(a)&&a===b.replace(/ \d{5}$/,'');
 }
 const allLeads=()=>[...new Map([...group([...Records.leads,...Secondary],stamp,365),...w.saved.values(),...w.radar.state.list].map(l=>[l.id,l])).values()];
 /** Everybody known at an address, each once: leads and agency records of the same business belong together, others never do. */
 function occupants(address){
  const found=[];
  for(const l of allLeads().filter(l=>matches(address,l.address)).sort((a,b)=>b.date.localeCompare(a.date))){
   const same=found.find(o=>o.lead&&Insight.matchesCompany(l,o.lead.name)&&(o.lead.parcelId===l.parcelId));if(!same)found.push({name:l.name,lead:l});
  }
  for(const p of w.radar.places().filter(p=>matches(address,p.f.address))){
   const same=found.find(o=>o.lead?Insight.matchesCompany(o.lead,p.name):Find.plain(o.name)===Find.plain(p.name));if(same)same.place??=p;else found.push({name:p.name,place:p});
  }
  return found;
 }
 const historyOf=site=>site.fieldRecord?{f:site.fieldRecord}:occupants(site.address).find(o=>o.place&&(o.name===site.name||s.lead&&o.lead?.id===s.lead.id))?.place||null;
 const others=site=>occupants(site.address).filter(o=>o.name!==site.name&&o.lead?.id!==site.id&&o.place?.id!==site.id);
 function choose(list){
  s.choices=list;
  w.box('Several businesses at this address','<p>Their records are never mixed. Choose who you mean.</p>'+list.map((o,i)=>btn('pickOccupant','<span><strong>'+esc(o.name)+'</strong><small>'+esc([o.lead&&Domain.categories[o.lead.category]+', '+fmt(o.lead.date,true),o.place&&'Agency reports'].filter(Boolean).join(' · '))+'</small></span>'+ic('ChevronRight'),'','listbtn',i)).join('')+'<small>Someone else? Search the name, or look the address up without a business.</small>'+btn('lookBare','Look up the property only','MapPin','miniLink'));
 }

 // ───────── Opening ─────────
 function siteFor(l){
  const known=cache.get(l.id)?.site;if(known&&addr(known.address)===addr(l.address))return known;
  const kept=paid(l,l.address),site=assemble(l,Cadastre[l.id],kept);
  if(kept)site.webResult=kept;if(Cadastre[l.id])site.publicResult=Cadastre[l.id];
  return Insight.decorate(site,l);
 }
 /** Research from before, for this very lead, or for the address if it was looked up without one. Never for a neighbor. */
 const paid=(l,address)=>Shelf.saved?.briefs.find(b=>(b.lead||'')===(l?.id||'')&&(l?.id||matches(b.address,address)))?.web;
 function openLead(l,section='facts'){
  w.close();
  if(!l?.address)return w.problem('This record has no street address. Confirm the location from its source, then enter the street address under Site Intelligence.');
  const c=cache.get(l.id),record=Cadastre[l.id];
  show(l,siteFor(l),c?.notes||[],c?.when||(record?'Parcel record captured '+fmt(stamp,true):'From the opportunity record'),section);
  // What the city or the county knows about the parcel is free, so it is fetched when it is missing.
  if(!record&&!c&&(free(l.address)))void lookup(l.address,{refresh:true,quiet:true});
  automatic();
 }
 function openPlace(f,when,section='facts'){
  const rec=Signals.site(f),plan=Signals.profile(f),l={name:f.name,address:f.address,id:rec.id,category:'facility',event:Signals.facts(f),role:plan.role,opener:plan.question,reason:plan.question,sources:rec.sources,date:plan.topics[0]?.last||''};
  const known=cache.get(l.id),kept=paid(l,f.address),site=known?.site.fieldRecord===f?known.site:assemble(l,rec,kept);
  site.publicResult??=rec;site.fieldRecord=f;if(kept)site.webResult=kept;Insight.decorate(site,l);
  const notes=known?.notes||f.scopeNotes||[];cache.set(l.id,{site,notes,when});show(l,site,notes,when,section);automatic();
 }
 function show(l,site,notes,when,section='facts'){
  const other=s.focus?.id!==site.id;
  Object.assign(s,{lead:l,query:site.address,focus:Insight.decorate(site,l),tab:section,notes,when,scroll:0});
  if(other||!modes(site)[s.mode])s.mode=Object.keys(modes(site))[0]||'none';
  w.go('site',true);
 }
 /** Something more is known about a site, and nobody has asked to be taken there. If it is still the open one it is filled in,
     without moving the page and without a word under the cursor. If the rep is elsewhere they stay there. */
 function renew(l,site,notes,when,tab){
  if(s.focus?.id!==site.id)return;
  Object.assign(s,{lead:l,focus:Insight.decorate(site,l),notes,when,...(tab?{tab,scroll:0}:{})});
  if(!modes(s.focus)[s.mode])s.mode=Object.keys(modes(s.focus))[0]||'none';
  if(w.view!=='site'||w.touring)return;
  overview();summary();switcher();picture();if(document.activeElement?.id!=='observations')facts({keep:!tab});
 }
 const hasPlan=x=>!!(x?.parcel?.length||x?.footprints?.length),point=x=>Number.isFinite(x?.lat)&&Number.isFinite(x?.lon)&&(x.lat!==0||x.lon!==0);
 const modes=x=>({...(hasPlan(x)?{orbit:'Orbit',plan:'Plan'}:{}),...(point(x)||hasPlan(x)?{aerial:'Aerial'}:{})});
 const inDetroit=a=>/,\s*Detroit(?:\s*,?\s*(?:MI|Michigan)(?:\s+\d{5}(?:-\d{4})?)?)?$/i.test(a)||!a.includes(','),abroad=()=>w.cap.us||w.cap.local,free=a=>inDetroit(a)||abroad();

 // ───────── The free lookup ─────────
 const step=text=>{doing=text;const el=$('#doing p');if(el)el.textContent=text};
 function busy(){
  const el=$('#doing');if(!el)return;el.hidden=!job;
  if(job)el.innerHTML='<div class="bar"></div><p>'+esc(doing||'')+'</p>'+btn('stopLookup','Cancel','','miniLink');
 }
 /** Asks the public records for one address. It never uses the rep's AI account. */
 async function lookup(input,{refresh=false,quiet=false,bare=false,section='facts'}={}){
  const address=String(input||'').trim().replace(/\s+/g,' ');
  if(address.length<4)return w.problem('Enter a street address.');
  const here=refresh&&s.focus&&s.focus.address===address,known=here?[]:occupants(address);
  if(!here&&!bare&&known.length>1)return choose(known);
  const found=here||bare?null:known[0],l=here?s.lead:found?.lead||null;
  if(!here&&!bare&&!refresh&&found){if(found.lead)return openLead(l,section);return openPlace(found.place.f,w.radar.from(found.place.f),section)}
  if(!here&&!/^\d+[A-Za-z-]*\s+\S/.test(address))return w.problem('Start with the street number and name, then the city and state. For example: 1000 Example Avenue, Detroit, MI.');
  if(!free(address))return w.problem('Outside Detroit the lookup needs Proposal Studio around it. Open Field Intelligence there.');
  job?.abort();const mine=job=new AbortController(),{signal}=mine,det=inDetroit(address),full=l?.address||(det&&!address.includes(',')?address+', Detroit, MI':address);
  step('Asking '+(det?'Detroit’s property records':'the Census, the county and the national building map')+' about '+address.split(',')[0]+'…');
  if(w.view!=='site')w.go('site',true);else busy();
  const notes=[],who=det?'The city’s records':'The public address records';let rec=null,silent=false;
  try{
   const r=det?await(w.cap.public?IntelBridge.request('public',{action:'detroit',input:{address,city:'Detroit',parcelId:l?.parcelId,lat:l?.lat,lon:l?.lon}},signal):SiteData.lookup({address,city:'Detroit',parcelId:l?.parcelId,lat:l?.lat,lon:l?.lon,signal})):await IntelBridge.request('us',{address},signal,step);
   signal.throwIfAborted();rec=r?.site||null;notes.push(...(r?.warnings||[]));
   // An answer that didn't come says nothing about the address.
   silent=!rec&&(r?.failed===true||/unavailable|unreachable|timed out|did not answer/i.test(notes.join(' ')));
  }catch(e){if(signal.aborted){if(job===mine){job=null;busy()}return}silent=true;notes.push(e?.message||'')}
  if(job!==mine)return;job=null;busy();
  if(!rec&&here){
   const day=/([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(s.when)?.[1],stays=who+(silent?' did not answer.':' have no exact match for this address today.')+(day?' The record of '+day+' stays.':' What was here before stays.');
   s.notes=[...new Set([stays,...s.notes])];if(w.view==='site')facts({keep:true});if(!quiet)w.toast(stays);return;
  }
  if(!rec&&silent&&!l&&!quiet)return w.box('No answer','<p>'+who+' did not answer. Try again in a minute.</p>'+btn('lookAddress','Try again','RefreshCcw','primary',address)+(w.cap.configured?'<p>'+esc(w.cap.ai)+' can look for this address on the web instead.</p>'+btn('researchAddress','Research this address','WandSparkles','',address)+cost():''));
  const made=combine({l,rec,web:null,notes,address:full});
  if(!made){
   if(quiet)return;
   return w.box('No confirmed match','<p>'+esc(notes.join(' ')||'The public records have no confirmed match. Check the number, the street, the city and the state.')+'</p>'+(w.cap.configured?'<p>'+esc(w.cap.ai)+' can look for this address on the web instead.</p>'+btn('researchAddress','Research this address','WandSparkles','primary',address)+cost():'')+btn('close','Back',''));
  }
  if(quiet)return renew(l,made,notes,'Checked '+fmt(today(),true));
  show(l,made,notes,'Checked '+fmt(today(),true),here?s.tab:section);
  if(notes.length&&!quiet)w.toast('Something about this address is worth a look. See Sources.');
  if(!here)automatic();
 }
 /** Puts together what is known. What was found earlier stays, with its date, when a new answer is missing. */
 function combine({l,rec,web,notes,address}){
  const prior=s.focus&&matches(address,s.focus.address)&&(l?l.id===s.focus.id:!s.lead)?s.focus:cache.get(l?.id)?.site;
  if(!rec&&!web)return null;
  if(!rec&&prior?.publicResult){rec=prior.publicResult;notes.push('The property record is the earlier one.')}
  if(!rec&&l&&Cadastre[l.id]){rec=Cadastre[l.id];notes.push('The parcel record is the one captured '+fmt(stamp,true)+'.')}
  if(rec&&l?.parcelId&&rec.parcelId&&l.parcelId!==rec.parcelId){w.problem('The records point to different parcels. Verify the street address before you rely on either.');return null}
  const retained=prior?.webResult||paid(l,address)||rec?.address&&paid(l,rec.address);
  if(!web&&retained){web=retained;notes.push('Web research is from '+fmt(retained.researched,true)+'. Check the source dates before you call.')}
  if(l?.category==='facility'&&prior?.fieldRecord){
   const pub=Signals.site(prior.fieldRecord);
   rec={...pub,...rec,id:pub.id,fields:{...rec?.fields,operations:pub.fields.operations},contacts:[...pub.contacts,...(web?.contacts||[])],strategy:pub.strategy,fieldRecord:prior.fieldRecord,sources:[...pub.sources,...(rec?.sources||[])]};
   notes.push('The report history keeps its own dates. Look in Reports & bids for newer reports.');
  }
  const site=assemble(l,rec,web);
  site.publicResult=rec;site.webResult=web;
  if(rec&&!rec.areaRecords)site.archivedAreas=PSArea(rec,l);
  if(web?.name&&web.name!=='Commercial site'&&(!l||/^.+ · \d/.test(l.name)))site.name=web.name;
  Insight.decorate(site,l);
  if(!l&&!rec?.id)site.id='lookup:'+addr(address);
  cache.set(site.id,{site,notes,when:'Checked '+fmt(today(),true)});
  return site;
 }

 // ───────── Research with the rep's own AI ─────────
 const cost=()=>'<small class="cost">'+esc(w.cap.cost?.brief||'Uses your own '+(w.cap.ai||'AI')+' account.')+' Only the public address is sent. It usually takes one to three minutes, and you can cancel it.</small>';
 const jobKey=a=>'site|'+addr(a);
 const useful=x=>x&&(x.contacts?.length||x.decisionMakers?.length||x.areas?.length||Object.values(x.fields||{}).some(f=>f.status!=='unknown'));
 function askResearch(address){
  asking=address;
  w.box('Research contacts & size','<p>'+esc(w.cap.ai)+' looks for published business contacts, people in charge, floor area and inspection history at <b>'+esc(address)+'</b>. Your notes and proposals stay here.</p>'+cost()+'<div class="line">'+btn('close','Not now')+btn('goResearch','Research this site','WandSparkles','primary')+'</div>');
 }
 async function research(address){
  const here=s.focus&&matches(address,s.focus.address)?s.focus:null,l=here?s.lead:occupants(address)[0]?.lead||null,full=l?.address||here?.address||(address.includes(',')?address:address+', Detroit, MI');
  w.close();
  const run=w.research(jobKey(full),{title:'Researching '+(here?.name||full.split(',')[0]),address:full,run:(signal,onStep)=>IntelBridge.request('site',{address:full,geocode:true},signal,onStep)});
  if(w.view==='site')facts();
  const answer=await run;
  if(w.view==='site'&&s.focus)facts();
  if(!answer)return;
  const notes=[...(answer.warnings||[])],found=answer.site;let web=null;
  if(useful(found)){
   if(!Insight.matchesCompany(l,found.name)||!matches(full,found.address))notes.push('The web shows a different operator at this address. Confirm who is there before you use those results.');
   else web={...found,researched:today()};
  }
  const still=s.focus&&matches(full,s.focus.address)?s.focus:null,seen=still?.webResult||paid(l,full);
  if(!web)notes.push('The web research confirmed nothing new.'+(seen?' What was found on '+fmt(seen.researched,true)+' stays.':''));
  const made=combine({l,rec:still?.publicResult||null,web,notes,address:full});
  if(!made){w.toast('The research confirmed nothing for this address.');return}
  if(web){const id=(l?.id||'address')+'|'+addr(full),list=Shelf.saved.briefs.filter(b=>b.id!==id);list.push({id,lead:l?.id||'',address:full,web});Shelf.saved.briefs=list.slice(-40);Shelf.save('saved')}
  const c=cache.get(made.id);c.notes=[...new Set([...(s.focus?.id===made.id?s.notes:[]),...notes])];
  // Only what is shown is counted: without a confirmed operator no contact counts as one of this site.
  const p=Insight.profile(made,l),of=list=>list.filter(x=>x.origin==='Web research').length,many=(n,one)=>n&&n+' '+one+(n>1?'s':'');
  const got=[many(of(p.contacts),'contact'),many(of(p.people),'name'),of(p.areas)&&'a size'].filter(Boolean).join(', ');
  c.when='Researched '+fmt(today(),true);
  if(still)renew(l,made,c.notes,c.when,document.activeElement?.id==='observations'?'':web?'contacts':'sources');else if(w.view==='site'&&!s.focus)show(l,made,c.notes,c.when,'contacts');
  w.toast(web?'Research on '+made.name+': '+(got||'context for the visit, no confirmed contact')+'.':'Research finished. Nothing new could be confirmed. See Sources.');
 }
 /** Only if the rep turned it on in Settings, once for a site, never for a bid. */
 function automatic(){
  const {cap}=w,x=s.focus;
  if(cap.research!=='auto'||!cap.configured||w.touring||!x||x.webResult||s.lead?.category==='bid'||w.jobs.has(jobKey(x.address))||s.tried?.has(x.id))return;
  (s.tried??=new Set()).add(x.id);void research(x.address);
 }

 // ───────── Surroundings ─────────
 async function surroundings(){
  const x=s.focus;if(!point(x))return w.problem('This site has no confirmed position yet. Confirm the address first.');
  job?.abort();const mine=job=new AbortController(),{signal}=mine;
  const asks=[['water','water',{lat:x.lat,lon:x.lon},Water]];if(x.parcelId&&/Detroit, MI/i.test(x.address))asks.push(['environment','nearby',{lat:x.lat,lon:x.lon,parcelId:x.parcelId},Nearby]);
  step('Checking named water'+(asks.length>1?' and what the neighbors are used for':'')+' around this site…');busy();
  const all=await Promise.allSettled(asks.map(([,action,input,api])=>w.cap.public?IntelBridge.request('public',{action,input},signal):api.lookup({...input,signal})));
  if(job!==mine)return;job=null;busy();if(signal.aborted)return;
  all.forEach((r,i)=>{const k=asks[i][0],f=r.value||{text:'The source did not answer. Check it on site.',status:'unknown',sources:[]};if(f.status==='documented'||x.fields[k].status==='unknown')x.fields[k]=f});
  x.sources=[...new Map([...x.sources,...Object.values(x.fields).flatMap(f=>f.sources)].map(t=>[t.url,t])).values()];
  cache.set(x.id,{site:x,notes:s.notes,when:s.when});if(s.focus!==x||w.view!=='site')return;
  s.tab='facts';facts();for(const [k] of asks){const el=$('#field-'+k);if(el)el.open=true}$('#field-water')?.scrollIntoView({block:'center',behavior:w.still()?'auto':'smooth'});
  w.toast('Surroundings added to the ten records.');
 }

 // ───────── Notes and checkmarks ─────────
 const noteKey=(x=s.focus)=>x.id+'|'+addr(x.address);
 function visit(make=false){
  const id=noteKey(),v=Shelf.visits.get(id);
  return v||{...(make?{id,name:s.focus.name,address:s.focus.address}:{}),notes:'',done:[],given:''};
 }
 const typedNow=new Set();
 function touch(v){const ok=Shelf.keepVisit(v);w.tell();return ok}
 /** Observations of this sitting that went into no proposal yet. */
 const unsaved=()=>[...typedNow].some(id=>{const v=Shelf.visits.get(id);return !!v?.notes.trim()&&v.given!==v.notes.trim()});

 // ───────── The page ─────────
 function searchBar(){
  return '<form id="addressForm" class="finder" role="search"><div class="search">'+ic('Search',18)+'<input type="search" id="address" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" minlength="3" maxlength="160" aria-label="Commercial street address or business name" aria-expanded="false" aria-controls="hits" placeholder="Address or business name" value="'+esc(s.query)+'"></div><button class="primary" type="submit">'+ic('Scan')+'<span>Look up</span></button><div id="hits" class="hits" hidden></div></form>';
 }
 function draw(){
  const x=s.focus;
  w.app.innerHTML='<div class="sitePage'+(x?'':' bare')+'"><section class="stagePane"><div class="siteStage map" id="stage"></div><div class="siteHead"><div class="headText"><h1>'+NAME+'</h1><small id="siteScope">'+(abroad()?'U.S. commercial addresses, from public records':'Detroit public records')+'</small></div>'+searchBar()+'<div id="doing" class="doing" role="status" hidden></div></div>'+
   (x?'<div class="switch" id="switch" role="group" aria-label="How the site is shown"></div>':'')+
   (x?'<div class="summary" id="summary"></div>':'')+'</section>'+
   (x?'<aside class="siteBrief" aria-label="Site brief"><div class="siteOverview" id="overview"></div><div class="tabs siteTabs" id="siteTabs"></div><div class="facts" id="facts"></div></aside>':'')+'</div>';
  busy();
  if(!x){$('#stage').innerHTML=empty();return leave}
  overview();summary();switcher();picture();facts({keep:true});
  const box=$('#facts');box.addEventListener('scroll',()=>{if(box.isConnected)s.scroll=box.scrollTop},{passive:true});
  watch=new ResizeObserver(pads);watch.observe($('#summary'));
  return leave;
 }
 let watch=null;
 function leave(){stage?.();stage=null;watch?.disconnect();watch=null}
 const wide=()=>matchMedia('(min-width:900px)').matches;
 function pads(){if(!stage)return;const on=getComputedStyle($('#summary')).position==='absolute';stage.pad(on?{t:($('.siteHead')?.offsetHeight||0)+18,b:$('#summary').offsetHeight+22,l:4,r:4}:{t:$('#switch').hidden?8:46,b:0,l:0,r:0})}
 function empty(){
  const recent=[...Shelf.visits.values()].sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,3),first=w.radar.state.list.filter(l=>l.address).slice(0,3);
  return '<div class="empty big">'+dish(44)+'<h2>Prepare for a site visit</h2><p>Enter a commercial address or a name. You get who to ask for, how to reach them, the size and a plan for the walk.</p>'+(recent.length?'<div class="recent"><h3>With your notes</h3>'+recent.map(v=>btn('lookAgain','<span><strong>'+esc(v.name)+'</strong><small>'+esc(v.address)+'</small></span>'+ic('ChevronRight'),'','listbtn',v.address)).join('')+'</div>':'')+
   (first.length?'<div class="recent"><h3>First on the Radar</h3>'+first.map(l=>btn('openHit','<span><strong>'+esc(l.name)+'</strong><small>'+esc(l.address)+'</small></span>'+ic('ChevronRight'),'','listbtn','lead|'+l.id)).join('')+'</div>':'')+'</div>';
 }
 function switcher(){const m=modes(s.focus),el=$('#switch');el.hidden=Object.keys(m).length<2;el.innerHTML=Object.entries(m).map(([k,t])=>'<button type="button" data-a="scene" data-v="'+k+'" aria-pressed="'+(k===s.mode)+'"'+(k==='plan'?' title="North up"':'')+'>'+t+'</button>').join('')}
 function picture(){
  const el=$('#stage'),x=s.focus;stage?.();stage=null;
  if(Object.keys(modes(x)).length)stage=Stage.mount(el,{site:x,mode:s.mode});
  if(!stage){el.innerHTML='<div class="empty">'+ic('MapPinned',30)+'<h3>No confirmed position</h3><p>The record has an address but no point on the map.</p>'+(free(x.address)?btn('refresh','Find the map and the size','Map','primary')+'<small>Free, from public records.</small>':'')+'</div>';return}
  pads();if(stage.flat&&!x.retired)requestAnimationFrame(()=>window.PSCommercialMotion?.sweep(stage?.root));
 }
 function overview(){
  const x=s.focus,more=others(x);
  $('#overview').innerHTML='<h2>'+esc(x.name)+'</h2><div class="where">'+ic('MapPin',15)+'<span>'+esc(x.address)+'</span></div>'+(more.length?btn('neighbors',more.length+' other '+(more.length===1?'business':'businesses')+' at this address','Building2','miniLink'):'');
 }
 function summary(){
  const x=s.focus,l=s.lead;
  $('#summary').innerHTML='<div class="why"><span class="caps">'+(x.retired?'Previous building removed':l?'Reason to call':'Visit preparation')+'</span><p>'+esc(x.retired?'Confirm the new layout with the project team. The outline shows the parcel only. Ask for a current site plan.':l?.reason||x.strategy[0].detail)+'</p></div>'+
   '<div class="summaryActs">'+btn('walk','Inspection plan','ListChecks','primary')+(l&&l.category!=='facility'?btn('call','Call plan','ClipboardList','',l.id):'')+btn('agency','Agency history','FileCheck2','','field')+'<span class="minor">'+btn('header','Radar','ArrowLeft','miniLink','radar')+(point(x)?btn('checks','Surroundings','Layers','miniLink'):'')+btn('print','Print brief','Printer','miniLink')+'</span></div>';
 }
 const names={facts:'Overview',contacts:'Contacts',walk:'Walkthrough',sources:'Sources'};
 function facts({keep=false}={}){
  const x=s.focus,box=$('#facts');if(!box||!x)return;
  $('#siteTabs').innerHTML=Object.entries(names).map(([k,t])=>'<button type="button" data-a="section" data-v="'+k+'" class="'+(k===s.tab?'active':'')+'" aria-pressed="'+(k===s.tab)+'">'+t+(k==='sources'&&s.notes.length?'<i class="point" title="Notes about coverage"></i>':'')+'</button>').join('');
  const p=Insight.profile(x,s.lead);
  box.innerHTML=progress(x)+({facts:()=>tabFacts(x,p),contacts:()=>ContactUI.panel(p,x,s.lead,w.cap),walk:()=>tabWalk(x),sources:()=>tabSources(x)})[s.tab]();
  Marks.show(box);if(s.tab==='walk')counted();
  box.scrollTop=keep?s.scroll:0;if(!keep)s.scroll=0;
 }
 /** What is being researched for this very site, in its own brief. */
 function progress(x){
  const j=w.jobs.get(jobKey(x.address));if(!j)return '';
  return '<div class="working" role="status" data-job="'+esc(j.key)+'"><div class="bar"></div><b>'+esc(w.cap.ai)+' is researching this site</b><p>'+esc(j.text)+'</p>'+btn('stopJob','Cancel','','sm',j.key)+'</div>';
 }
 function tabFacts(x,p){
  const keys=Object.keys(titles),by=k=>keys.filter(f=>x.fields[f].status===k),order=[...by('documented'),...by('inferred'),...by('unknown')],history=historyOf(x);
  return ContactUI.overview(p,{site:x,lead:s.lead,cap:w.cap,done:visit().done,open:by('unknown').map(k=>[k,titles[k],x.fields[k].text])})+
   '<button type="button" class="agencyLine" data-a="agency">'+Marks.tag('report',26)+'<span><b>Agency history</b><small>'+esc(history?Signals.facts(history.f):'No reports of this site are loaded. Search inspections, surveys and fines.')+'</small></span>'+ic('ChevronRight')+'</button>'+
   '<div class="recordsHead"><h3>All ten records</h3><small>'+by('documented').length+' on record, '+by('inferred').length+' inferred, '+by('unknown').length+' to verify</small></div>'+
   order.map(k=>{const f=x.fields[k];return '<details id="field-'+k+'"><summary><span class="sectionTitle">'+ic(fieldI[k],17)+esc(titles[k])+'</span><span class="row slim">'+sign(f.status)+ic('ChevronDown',15)+'</span></summary><div class="expandText"><p>'+esc(tidy(f.text))+'</p>'+(f.sources?.length?btn('field',f.sources.length+' source'+(f.sources.length===1?'':'s'),'ArrowUpRight','miniLink',k):'')+'</div></details>'}).join('');
 }
 function tabWalk(x){
  const v=visit();
  return '<div class="sheet"><div class="line"><h3>Inspection plan</h3><small id="done"></small></div><div class="progress"><span></span></div>'+
   x.strategy.map((t,i)=>'<label class="step"><input type="checkbox" data-step="'+i+'" '+(v.done.includes(t.title)?'checked':'')+'><span><b>'+esc(t.title)+'</b><p>'+esc(t.detail)+'</p></span></label>').join('')+
   '<div class="notes" data-psm-notes><label for="observations">Your observations</label><textarea id="observations" maxlength="8000" placeholder="Write down what you saw and checked yourself.">'+esc(v.notes||'')+'</textarea><small id="noteState">'+(v.at&&v.notes?'Kept on this device, last changed '+new Date(v.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Notes and checkmarks are kept on this device.')+(v.given&&v.given===v.notes?.trim()?' Added to a proposal.':'')+'</small></div>'+
   '<div class="actions">'+(w.cap.handoff?btn('handoff','Review for a proposal','FilePlus2','primary'):'')+btn('notes','Copy notes','Copy')+btn('print','Print brief','Printer')+'</div></div>';
 }
 function tabSources(x){
  const j=w.jobs.has(jobKey(x.address));
  return '<section class="stack">'+(s.notes.length?'<div class="warn"><b>About these records</b><ul>'+s.notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></div>':'')+
   '<p>'+esc(s.when)+'. Check the date of a source before you rely on it. Mapped outlines are approximate.</p>'+(s.lead?'<div class="factBox"><span class="caps">The record behind this lead</span><p>'+esc(s.lead.event)+'</p></div>':'')+sourceList(x.sources)+
   '<div class="way"><div><b>Refresh the public records</b><small>Free. Parcel, buildings and city records as they are today.</small></div>'+btn('refresh','Refresh','RefreshCcw')+'</div>'+
   (w.cap.configured?'<div class="way"><div><b>'+esc('Research contacts & size')+'</b>'+cost()+'</div>'+btn('research','Research','WandSparkles',j?'waiting':'')+'</div>':'')+'</section>';
 }
 function counted(){
  const total=s.focus.strategy.length,n=s.focus.strategy.filter(t=>visit().done.includes(t.title)).length;
  $('#done').textContent=n+' of '+total+' complete';$('.sheet .progress span').style.transform='scaleX('+n/total+')';
 }

 // ───────── One field for names and addresses ─────────
 const hit=(kind,id,name,line)=>btn('openHit','<span><strong>'+esc(name)+'</strong><small>'+esc(line)+'</small></span>'+ic('ChevronRight',15),'','hit',kind+'|'+id);
 /** Who these words could mean, then what can be asked. Nothing is asked before somebody taps it. */
 function offers(text,{leads=true,places=true}={}){
  const r=Find.read(text),type=s.look.type,{cap}=w,out=[],q=r.text;
  if(leads){const l=Find.best(allLeads(),q,type,5);if(l.length)out.push('<h4>Opportunities</h4>'+l.map(x=>hit('lead',x.id,x.name,Domain.categories[x.category]+' · '+(x.address||x.city))).join(''))}
  if(places){const p=Find.best(w.radar.places().map(o=>o.f),q,type,4);if(p.length)out.push('<h4>Places with agency reports</h4>'+p.map(f=>hit('place',w.radar.placeId(f),f.name,f.address+(f.ccn?' · CMS '+f.ccn:''))).join(''))}
  const seen=s.look.found?.text===q?s.look.found:null;
  if(seen)out.push('<h4>Found at the agency</h4>'+(seen.list.length?seen.list.slice(0,12).map((f,i)=>hit('found',i,f.name,f.address+(f.ccn?' · CMS '+f.ccn:f.establishmentId?' · City ID '+f.establishmentId:''))).join('')+(seen.list.length>12?'<small>And '+(seen.list.length-12)+' more. Reports & bids shows them all.</small>':''):'<p>The agencies list nobody with these words. That says nothing about the place itself.</p>'));
  const more=[];
  if(r.address)more.push(btn('lookAddress','<span><strong>Look up this address</strong><small>Free. '+(inDetroit(q)?'Detroit’s property records, parcel and size.':'Census, county and national building map.')+'</small></span>','Scan','ask',q));
  if(cap.field&&!seen&&!r.zip&&!(r.address&&['hospital','nursing'].includes(type)))more.push(btn('lookAgency','<span><strong>Search agency records</strong><small>Free. '+({food:'Detroit restaurant inspections.',hospital:'The CMS list of hospitals.',nursing:'The CMS list of nursing homes.'}[type]||'Detroit inspections, then hospitals and nursing homes.')+'</small></span>','ClipboardList','ask',q));
  if(r.territory)more.push(btn('lookTerritory','<span><strong>Scan '+esc(q)+'</strong><small>'+(Scan.isDetroit(q)?'Free, the city’s public records.':'Shows what is free there and what isn’t.')+'</small></span>','Radar','ask',q));
  if(r.address&&cap.configured)more.push(btn('researchAddress','<span><strong>Research with '+esc(cap.ai)+'</strong><small>Contacts, size and people in charge from the web. Uses your own account. It asks first.</small></span>','WandSparkles','ask paid',q));
  if(s.look.busy)more.splice(0,9,'<div class="working" role="status"><div class="bar"></div><p>Asking the agencies about “'+esc(q)+'”…</p>'+btn('stopLook','Cancel','','sm')+'</div>');
  out.push('<div class="askHead"><h4>Look further</h4><label>Type of business<select id="lookType">'+Object.entries(Find.types).map(([k,t])=>'<option value="'+k+'" '+(k===type?'selected':'')+'>'+t+'</option>').join('')+'</select></label></div>'+(s.look.error?'<p class="failed">'+esc(s.look.error)+'</p>':'')+(more.join('')||'<p>Add a street number to look up an address, or a city and state to scan a territory.</p>'));
  return '<div class="offers">'+out.join('')+'</div>';
 }
 const typed=()=>w.view==='site'?$('#address')?.value||'':$('#filter')?.value||'';
 function again(){if(w.view==='site')hits();else{const el=$('#further');if(el)el.innerHTML=offers(typed(),{leads:false,places:w.radar.state.tab!=='reports'&&!w.radar.state.layer})}}
 /** Open while the rep is in the search field, and while the agencies are asked from it: the button they tapped is redrawn, so the focus is gone. */
 function hits(away=false){
  if(away)s.look.open=false;
  const el=$('#hits'),field=$('#address');if(!el)return;const text=field.value.trim(),open=!away&&(s.look.open||document.activeElement&&$('#addressForm').contains(document.activeElement))&&text.length>1&&!(s.focus&&text===s.focus.address);
  el.hidden=!open;field.setAttribute('aria-expanded',!!open);el.innerHTML=open?offers(text):'';
 }
 let looking=null;
 async function lookAgency(text){
  looking?.abort();const mine=looking=new AbortController(),type=s.look.type,name=Find.read(text).address?text.split(',')[0]:text;
  Object.assign(s.look,{busy:true,error:'',found:null,open:w.view==='site'});again();
  const state=/\b([A-Z]{2})\s*(?:\d{5})?$/.exec(w.radar.state.area.toUpperCase())?.[1]||'MI';
  const ways={food:{action:'food',input:{query:name,days:365,signal:'sanitation'}},nursing:{action:'health',input:{kind:'nursing',state,name}},hospital:{action:'health',input:{kind:'hospital',state,name}}},order=ways[type]?[type]:Find.read(text).address?['food']:['food','nursing','hospital'];
  const list=[],problems=[];let at='';
  for(const k of order){
   try{const r=await IntelBridge.request('field',ways[k],mine.signal);if(Array.isArray(r?.facilities)){list.push(...r.facilities);at=r.checkedAt||at}}catch(e){if(mine.signal.aborted)return;problems.push(e.message)}
   if(list.length)break;
  }
  if(looking!==mine)return;looking=null;
  Object.assign(s.look,{busy:false,error:!list.length&&problems.length===order.length?problems[0]:'',found:problems.length===order.length?null:{text,list,at}});again();
 }
 function openHit(v){
  const [kind,id]=[v.slice(0,v.indexOf('|')),v.slice(v.indexOf('|')+1)];
  if(kind==='lead')return openLead(allLeads().find(l=>l.id===id));
  if(kind==='place'){const p=w.radar.placeOf(id).f;return openPlace(p,w.radar.from(p))}
  const f=s.look.found?.list[Number(id)];if(f)openPlace(f,'Checked '+new Date(s.look.found.at||Date.now()).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}));
 }

 // ───────── What the rep does ─────────
 function act(a,v,b){
  const x=s.focus;
  switch(a){
   case 'scene':s.mode=v;document.querySelectorAll('.switch [data-a=scene]').forEach(o=>o.setAttribute('aria-pressed',o.dataset.v===v));stage?.look(v);return;
   case 'section':s.tab=v;facts();$('#siteTabs [data-v="'+v+'"]')?.focus({preventScroll:true});if(!wide())$('.siteTabs').scrollIntoView({block:'start'});return;
   case 'walk':s.tab='walk';facts();if(!wide())$('.siteTabs').scrollIntoView({block:'start',behavior:w.still()?'auto':'smooth'});else $('#facts .step input')?.focus({preventScroll:true});return;
   case 'pickOccupant':{const o=s.choices[Number(v)];s.choices=[];w.close();if(o?.lead)openLead(o.lead);else if(o?.place)openPlace(o.place.f,w.radar.from(o.place.f));return}
   case 'neighbors':return choose(others(x));
   case 'lookBare':{const address=x&&!$('#address')?.value?x.address:$('#address')?.value||s.query;w.close();return void lookup(address,{bare:true})}
   case 'lookAgain':return void lookup(v);
   case 'openHit':return openHit(v);
   case 'lookAddress':return void lookup(v);
   case 'lookAgency':return void lookAgency(v);
   case 'stopLook':looking?.abort();looking=null;s.look.busy=false;return again();
   case 'stopLookup':job?.abort();job=null;return busy();
   case 'contacts':return openLead(w.radar.find(v)||s.lead,'contacts');
   case 'refresh':return void lookup(x.address,{refresh:true});
   case 'checks':return void surroundings();
   case 'field':return w.box(titles[v],'<p>'+esc(tidy(x.fields[v].text))+'</p>'+sourceList(x.fields[v].sources));
   case 'areas':return w.box('Square footage',ContactUI.sizes(Insight.profile(x,s.lead),x));
   case 'research':return askResearch(x.address);
   case 'researchAddress':return askResearch(v||x.address);
   case 'goResearch':return void research(asking||x.address);
   case 'copychannel':{const c=Insight.profile(x,s.lead).contacts[Number(v)];return c&&w.copy(c.value)}
   case 'copyprofile':{const p=Insight.profile(x,s.lead);return w.copy([x.name,x.address,...Insight.describe(p),...(s.lead?[s.lead.opener]:[]),'Sources',...p.refs.map(r=>r.url)].join('\n'))}
   case 'notes':return visit().notes?.trim()?w.copy(visit().notes):w.toast('Write down an observation first.');
   case 'handoff':return void handoff();
   default:return false;
  }
 }
 function change(e){
  if(e.target.dataset.step!==undefined){const v=visit(true),t=s.focus.strategy[Number(e.target.dataset.step)].title;v.done=e.target.checked?[...new Set([...v.done,t])]:v.done.filter(o=>o!==t);touch(v);counted();return true}
  if(e.target.id==='lookType'){s.look.type=e.target.value;s.look.found=null;again();$('#lookType')?.focus();return true}
  return false;
 }
 function input(e){
  if(e.target.id==='observations'){const v=visit(true);v.notes=e.target.value;typedNow.add(v.id);$('#noteState').textContent=touch(v)?'Kept on this device.':'Not stored. Copy your notes before you close Field Intelligence.';return true}
  if(e.target.id==='address'){s.query=e.target.value;s.look.error='';hits();return true}
  return false;
 }
 /** Only the rep's own words go to the proposal, and only after they have seen them there once more. */
 async function handoff(){
  const v=visit(),notes=v.notes?.trim();if(!notes)return w.toast('Write down your own observations first.');
  if(asking==='handoff')return;asking='handoff';const b=$('[data-a=handoff]');if(b)b.disabled=true;
  try{const r=await IntelBridge.request('handoff',{address:s.focus.address,site:s.focus.name,notes},new AbortController().signal);if(r?.ok){v.given=notes;touch(v);const t=$('#noteState');if(t)t.textContent='Added to a proposal.'}else w.toast('No notes added.')}
  catch(e){w.problem(e.message)}finally{asking=null;if(b)b.disabled=false}
 }
 return {state:s,cache,draw,facts,act,change,input,lookup,openLead,openPlace,siteFor,matches,offers,hits,visit,noteKey,unsaved,historyOf,occupants,pads,repaint:()=>{if(w.view==='site'){overview();summary();facts({keep:true})}},stage:()=>stage,
  /** Whether the open brief shows this research itself. */
  shows:key=>w.view==='site'&&!!s.focus&&key===jobKey(s.focus.address),
  paintJob(j){const el=document.querySelector('.working[data-job="'+CSS.escape(j.key)+'"] p');if(el)el.textContent=j.text;else if(w.view==='site'&&s.focus&&j.key===jobKey(s.focus.address))facts({keep:true})}};
};
