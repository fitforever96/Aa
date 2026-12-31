/* The workspace: the tabs, the dialogs, and whatever reaches across the three tools. Each tool keeps its own state, so
   going from one to another and back finds everything as it was. */
(async function(){
 'use strict';
 const {esc,tidy,ic,btn,ico,fmt,sourceList,radar:dish}=V,{categories,titles,stamp,scored,today}=Domain;
 const $=q=>document.querySelector(q),bar=$('#bar'),app=$('#app'),modal=$('#modal');
 const names={radar:'Opportunity Radar',site:'Autonomous Site Intelligence',field:'Reports & bids'},short={radar:['Radar'],site:['Site','Intelligence'],field:['Reports','& bids']},icons={radar:'Radar',site:'Scan',field:'FileCheck2'};
 const w={app,cap:{copies:{}},view:'radar',saved:new Map(),jobs:new Map(),touring:false};
 let leave=()=>{},requested=null,tipTimer,opener=null,scrolls={};

 // ───────── Small things everybody uses ─────────
 w.still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 w.toast=text=>{const t=$('#toast');t.textContent=text;t.classList.add('on');clearTimeout(tipTimer);tipTimer=setTimeout(()=>t.classList.remove('on'),Math.max(3200,text.length*62))};
 w.box=(title,html,cls='')=>{
  if(!modal.open)opener=document.activeElement;
  modal.className=cls;modal.innerHTML='<div class="modalHead line"><h2 id="dialogTitle">'+esc(title)+'</h2>'+ico('close','Close','X','quiet')+'</div><div class="body stack">'+html+'</div>';
  if(!modal.open)modal.showModal();modal.scrollTop=0;Marks.show(modal);
 };
 w.close=()=>{if(w.touring)return tour.end();if(!modal.open)return;modal.close();const back=opener;opener=null;if(back?.isConnected)back.focus({preventScroll:true})};
 w.problem=(text,title='Check this first')=>w.box(title,'<p>'+esc(text)+'</p>'+btn('close','Back','','primary'));
 w.copy=async text=>{try{await navigator.clipboard.writeText(text);w.toast('Copied.')}catch{w.box('Copy this text','<textarea id="clip" readonly>'+esc(text)+'</textarea>');$('#clip').select()}};
 w.keepSaved=()=>{Shelf.saved.leads=[...w.saved.values()];Shelf.save('saved')};
 modal.addEventListener('cancel',e=>{e.preventDefault();w.close()});
 modal.addEventListener('click',e=>{if(e.target===modal&&!w.touring&&e.detail){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)w.close()}});
 /** Runs once the parcel outlines are here. They usually are by the time somebody asks. */
 async function withParcels(run){
  if(Files.ready('parcels'))return run();
  const slow=setTimeout(()=>w.toast('Loading the property outlines…'),350);
  try{await Files.load('parcels')}catch(e){return w.problem(e.message)}finally{clearTimeout(slow)}
  run();
 }

 const radar=w.radar=Radar(w),site=w.site=Site(w),tour=w.tour=Tour(w);
 let ended=[];
 /** What finishes during the tour waits until the rep has their own screen back. */
 w.quiet=()=>w.touring?new Promise(go=>ended.push(go)):Promise.resolve();
 w.tourOver=()=>{const all=ended;ended=[];all.forEach(go=>go())};

 // ───────── Tabs and pages ─────────
 function head(){
  const {cap}=w,live=w.view!=='radar'||!radar.captured();
  bar.innerHTML='<div class="barInside">'+(cap.embedded?'':'<div class="brand"><span class="mark">ORKIN</span><b></b><span>Proposal Studio</span></div>')+
   '<nav class="nav" aria-label="Field Intelligence">'+Object.keys(names).map(k=>'<button type="button" data-a="header" data-v="'+k+'" class="'+(k===w.view?'active':'')+'" '+(k===w.view?'aria-current="page" ':'')+'aria-label="'+esc(names[k])+'" title="'+esc(names[k])+'">'+(icons[k]==='Radar'?dish(18):ic(icons[k],17))+'<span>'+short[k].map((t,i)=>i?'<em>'+esc(t)+'</em>':esc(t)).join(' ')+'</span></button>').join('')+'</nav>'+
   '<div class="headerRight"><button type="button" data-a="guide" class="quiet guideBtn" title="'+esc('Quick tour & map key')+'">'+ic('Info',17)+'<span>Guide</span></button>'+
   '<button type="button" data-a="status" class="quiet statusBtn" aria-label="Data sources" title="Data sources"><span class="conn '+(live?'':'stale')+'"></span>'+ic('Layers',17)+'<span class="statusText">Data sources</span></button>'+ico('settings','Research settings','SlidersHorizontal','quiet')+'</div></div>';
 }
 function main(){
  leave();leave=()=>{};head();document.documentElement.dataset.view=w.view;document.title=names[w.view]+' | Proposal Studio';
  if(w.view==='radar')leave=radar.draw();
  else if(w.view==='site')leave=site.draw();
  else if(Files.ready('reports')){leave=FieldDesk.render(app,{cap:w.cap,open:openRecord,box:w.box,copy:w.copy},requested)||leave;requested=null}
  else waiting('reports','Loading the agency records');
  paintJobs();tell();
 }
 w.main=main;
 /** A page whose records are still on their way. It draws itself once they are here. */
 function waiting(name,label){
  app.innerHTML='<div class="waiting" role="status"><p>'+esc(label)+'…</p><i></i><i></i></div>';const mine=w.view;
  Files.load(name).then(()=>{if(w.view===mine)main()},e=>{if(w.view===mine)app.innerHTML='<div class="empty big"><h2>Not on this device yet</h2><p>'+esc(e.message)+'</p>'+btn('again','Try again','RefreshCcw','primary')+'</div>'});
 }
 const page=()=>document.scrollingElement||document.documentElement;
 w.go=(view,again=false)=>{
  if(view===w.view&&!again)return;
  if(modal.open&&!w.touring)modal.close();
  scrolls[w.view]=page().scrollTop;w.view=view;main();
  // A desk or a brief one comes back to is where it was left. A new brief starts at its beginning.
  page().scrollTop=again?0:scrolls[view]||0;
 };
 /** Where the rep is, for the app around the workspace. Not during the tour, which only borrows the screen. */
 function tell(){if(!w.touring)IntelBridge.state({view:w.view,address:w.view==='site'?String(site.state.focus?.address||'').slice(0,240):'',unsaved:site.unsaved()})}
 w.tell=tell;
 function openRecord(f,when){void withParcels(()=>site.openPlace(f,when))}
 /** The desk opens at this very facility and keeps its own filters if it can. */
 function desk(seed){requested=seed||null;w.go('field',true)}

 // ───────── Research that runs ─────────
 /** One request for one question. Whoever asks again while it runs gets the same answer and pays once. */
 w.research=(key,{title,address='',run})=>{
  const old=w.jobs.get(key);if(old)return old.said;
  const job={key,title,address,text:'Starting…',from:Date.now(),stop:new AbortController()};
  job.said=(async()=>{
   try{const r=await run(job.stop.signal,text=>{job.text=text;site.paintJob(job);paintJobs()});await w.quiet();return r}
   catch(e){await w.quiet();if(job.stop.signal.aborted)w.toast('Research stopped. What was there before stays.');else w.problem(e.message+' What was found earlier is still there.','The research did not finish');return null}
   finally{w.jobs.delete(key);paintJobs()}
  })();
  w.jobs.set(key,job);paintJobs();return job.said;
 };
 let jobClock=0;
 /** A line under the tabs while something is researched, except where the brief itself shows it. */
 function paintJobs(){
  let el=$('#jobs');clearTimeout(jobClock);
  const list=[...w.jobs.values()].filter(j=>!site.shows(j.key));
  if(!list.length){el?.remove();return}
  if(!el){el=document.createElement('div');el.id='jobs';el.setAttribute('role','status');bar.after(el)}
  const time=j=>{const n=Math.floor((Date.now()-j.from)/1000);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
  if(el.dataset.keys!==list.map(j=>j.key).join())el.innerHTML=list.map(j=>'<div class="job"><div class="bar"></div><b>'+esc(j.title)+'</b><span></span><em></em>'+(j.address?btn('showJob','Show','','miniLink',j.address):'')+btn('stopJob','Cancel','','miniLink',j.key)+'</div>').join('');
  el.dataset.keys=list.map(j=>j.key).join();
  list.forEach((j,i)=>{const row=el.children[i];row.querySelector('span').textContent=j.text;row.querySelector('em').textContent=time(j)});
  jobClock=setTimeout(paintJobs,1000);
 }

 // ───────── Dialogs both tools open ─────────
 const lead=v=>(v&&(site.state.lead?.id===v&&site.state.lead||radar.find(v)))||(w.view==='site'?site.state.lead:radar.current());
 function callPlan(l){
  const x=site.siteFor(l),info=Insight.profile(x,l),bid=l.category==='bid',part=(t,text)=>'<div class="factBox"><span class="caps">'+esc(t)+'</span><p>'+esc(text)+'</p></div>';
  w.box('Call plan','<div><h3>'+esc(l.name)+'</h3><small>'+esc(l.address||l.city||'')+'</small></div>'+part('Why now',l.reason)+part(bid?'Way to ask':'Ask for',l.role)+(l.address?ContactUI.compact(info,l.id):'')+
   (l.deadline?'<p class="warn">Closes '+fmt(l.deadline,true)+'. Check the exact time and follow the contact rules of the solicitation.</p>':'')+
   '<div class="factBox"><span class="caps">'+(bid?'Question for the official channel':'Opening question')+'</span><div class="quote">“'+esc(l.opener)+'”</div></div><div class="actions">'+btn('copycall','Copy question','Copy','',l.id)+(w.view==='site'?'':btn('brief','Open site brief','Scan','primary',l.id))+btn('record','Sources','FileText','miniLink',l.id)+'</div>');
 }
 function evidence(l){
  w.box('Source records','<div><h3>'+esc(l.name)+'</h3><small>'+esc(l.address||l.city||'')+'</small></div><p>'+esc(l.event)+'</p>'+sourceList(l.sources)+'<small>An inspection is history. A permit doesn’t say that the work is finished. Confirm who is there today and whether they already have a provider.</small>'+btn('call','Call plan','ClipboardList','primary',l.id));
 }
 function guide(part){w.box('Guide',FieldGuide.key(part||(w.view==='field'?'reports':'map'),window.FieldDesk?.boxHelp||''),'wide')}
 function sources(){if(w.view==='field')return w.box('Data sources',FieldDesk.directory());return radar.sources()}

 // ───────── Export and print ─────────
 function csv(){
  const rows=radar.state.shown;if(!rows.length)return w.toast('There is nothing to export with these filters.');
  const cell=v=>{const t=String(v??'').replace(/[\u0000-\u001f]/g,' ');return '"'+(/^\s*[=+@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"'},join=a=>a.join(' | ');
  const reports=radar.state.tab==='reports';
  const table=reports?[['Facility','Kind','Address','Agency ID','Topics','Report dates','Latest report','Capacity','Question','Map position','Records from','Day of the records','Sources'],...rows.map(({f,p,from})=>[f.name,p.kind,f.address,f.ccn||f.establishmentId||'',join(p.topics.map(t=>t.label+' '+t.count)),p.dates,p.topics.map(t=>t.last).sort().pop()||'',join(Signals.measures(f).map(([n,k])=>k+' '+n)),p.question,Number.isFinite(f.lat)?'In the record':'None in the record',from.text,from.day,join([...new Set([f.source,...(f.records||[]).map(r=>r.source)].map(x=>x?.url).filter(Boolean))])])]
   :[['Rank','Opportunity','Category','Address','City','Record date','Deadline','Event','Reason to call','Suggested contact','Suggested question','Floor or tenant sq ft','Area basis','Other measurements','Published business channels','Possible decision makers - verify authority','Roles to ask for','Since last scan','Sources'],...rows.map(l=>{
    const x=site.siteFor(l),p=Insight.profile(x,l);
    return [scored(l),x.name,categories[l.category],l.address,l.city,l.date,l.deadline,l.event,l.reason,l.role,l.opener,p.primary?.sqft||'',p.primary?.label||(p.conflict?'Conflicting records':'Unconfirmed'),
     join(p.areas.filter(a=>a!==p.primary).map(a=>a.label+' '+Insight.pretty(a))),join(p.contacts.map(c=>c.scope+' '+c.label+' '+c.value)),join(p.people.map(c=>c.name+' · '+c.role+' · '+c.scope)),join(p.roles),radar.state.mark.get(l.id)||'',join(x.sources.map(o=>o.url))];
   })];
  const url=URL.createObjectURL(new Blob(['\ufeff',table.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download=(reports?'Agency-reports-'+radar.ages(rows).file:'Opportunities-'+radar.state.asOf)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function print(){
  const {focus:x,lead:l,when,notes}=site.state,visit=site.visit(),p=Insight.profile(x,l),refs=new Map(x.sources.map((s,i)=>[s.url,i+1])),cite=list=>(list||[]).map(s=>refs.get(s.url)?'['+refs.get(s.url)+']':'').join(' ');
  // The first page is for the call, the second one goes along on the walk. Who works there already stands at the top.
  const plan=Stage.picture(x),by=k=>Object.entries(x.fields).filter(([name,f])=>f.status===k&&!(name==='people'&&p.people.length)),said={documented:'On record',inferred:'Inferred'};
  $('#paper').innerHTML='<small>AUTONOMOUS SITE INTELLIGENCE · INTERNAL FIELD BRIEF</small><h1>'+esc(x.name)+'</h1><p>'+esc(x.address)+' · '+esc(when)+'</p>'+
   ContactUI.print(p,refs,x)+
   (l?'<h2>Reason to call</h2><p>'+esc(l.event)+' '+esc(l.reason)+'</p><p class="ask">“'+esc(l.opener)+'”</p>':'')+
   (x.fieldRecord?'<p>Findings and fines in agency reports are history. They are not the result of a current inspection.</p>':'')+
   '<h2 class="nextPage">Inspection plan</h2><p>'+esc(x.address)+'</p>'+
   (plan?'<img class="outline" alt="Site outline" src="'+plan+'"><p class="under">'+[x.parcel?.length?'Orange: parcel':'',x.footprints?.length?'Blue: mapped building footprint':''].filter(Boolean).join('. ')+'. North is up. From the assessor’s map, not a survey.</p>':'')+
   x.strategy.map(t=>'<article><b>'+(visit.done.includes(t.title)?'[x]':'[   ]')+' '+esc(t.title)+'</b><p>'+esc(t.detail)+'</p></article>').join('')+
   (visit.notes?.trim()?'<h2>Field notes</h2><pre>'+esc(visit.notes)+'</pre>':'<h2>Field notes</h2><div class="lines"><i></i><i></i><i></i><i></i></div>')+
   '<h2>Site records</h2>'+[...by('documented'),...by('inferred')].map(([k,f])=>'<article><b>'+esc(titles[k])+' · '+said[f.status]+'</b><p>'+esc(tidy(f.text))+' '+cite(f.sources)+'</p></article>').join('')+
   '<h2>Still to check on site</h2><ul>'+by('unknown').map(([,f])=>'<li>'+esc(f.text)+'</li>').join('')+'</ul>'+
   '<h2>Sources</h2><p>Outlines are approximate. Confirm conditions, dimensions and who is there today.</p>'+notes.map(n=>'<p>'+esc(n)+'</p>').join('')+x.sources.map((s,i)=>'<article>'+sourceList([{...s,title:'['+(i+1)+'] '+s.title}])+'</article>').join('');
  window.print();
 }

 // ───────── What the rep does ─────────
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||b.disabled)return;
  const a=b.dataset.a,v=b.dataset.v||'';
  switch(a){
   case 'close':return w.close();
   case 'again':return main();
   case 'header':return w.go(v);
   case 'guide':return guide();
   case 'key':return guide('map');
   case 'guidePart':return guide(v);
   case 'startTour':return void withParcels(()=>tour.start());
   case 'prevTour':return tour.go(-1);
   case 'nextTour':return tour.go(1);
   case 'endTour':return tour.end();
   case 'status':return sources();
   case 'stopJob':return w.jobs.get(v)?.stop.abort();
   case 'showJob':{const x=site.state.focus;if(x&&site.matches(v,x.address))return w.go('site');return void withParcels(()=>site.lookup(v))}
   case 'agency':{const x=site.state.focus;if(w.view!=='site')return desk(null);const h=site.historyOf(x);return desk(h?{...x,fieldRecord:h.f}:x)}
   case 'placeDesk':{const p=radar.placeOf(v);return p&&desk({...Signals.site(p.f),fieldRecord:p.f})}
   case 'placeBrief':{const p=radar.placeOf(v);return p&&openRecord(p.f,radar.from(p.f))}
   case 'brief':{const l=lead(v);return void withParcels(()=>site.openLead(l))}
   case 'contacts':return void withParcels(()=>site.act(a,v,b));
   case 'record':{const l=lead(v);return l&&evidence(l)}
   case 'call':{const l=lead(v);return l&&void withParcels(()=>callPlan(l))}
   case 'copycall':{const l=lead(v);return l&&w.copy(l.opener)}
   case 'csv':return void withParcels(csv);
   case 'print':return print();
   case 'lookTerritory':{const r=Find.read(v);w.go('radar');if(Scan.isDetroit(r.text)&&Scan.isDetroit(radar.state.area))return void radar.scan();radar.settings();$('#area').value=r.text;return}
  }
  // The rest belongs to one of the tools. What one of them doesn't know, the other one does.
  const order=w.view==='site'?[site,radar]:[radar,site];
  const run=()=>{for(const t of order)if(t.act(a,v,b)!==false)return};
  if(['pickOccupant','lookBare','lookAgain','openHit','lookAddress','goResearch','refresh'].includes(a))void withParcels(run);else run();
 });
 document.addEventListener('input',e=>{if(e.target.id==='filter')radar.type(e.target.value);else site.input(e)});
 document.addEventListener('change',e=>{site.change(e)});
 document.addEventListener('focusin',e=>{if(w.view==='site'&&(e.target.id==='address'||!e.target.closest?.('#addressForm')))setTimeout(()=>site.hits(e.target.id!=='address'))});
 document.addEventListener('pointerdown',e=>{if(w.view==='site'&&!e.target.closest?.('#addressForm'))site.hits(true)});
 document.addEventListener('submit',e=>{
  if(!['filters','setup','addressForm'].includes(e.target.id))return;
  e.preventDefault();
  if(e.target.id==='filters')radar.submitFilters();
  else if(e.target.id==='setup')radar.submitSettings(e.submitter?.value||'free');
  else{const wanted=$('#address').value;$('#address').blur();site.hits(true);void withParcels(()=>Find.read(wanted).address?site.lookup(wanted):byName(wanted))}
 });
 /** A name instead of an address: the one it can only be, or the list to choose from. */
 function byName(text){
  const l=Find.best(radar.state.list,text,'',3),p=Find.best(radar.places().map(o=>o.f),text,'',3);
  if(l.length===1&&(!p.length||Insight.matchesCompany(l[0],p[0].name)))return site.openLead(l[0]);
  if(!l.length&&p.length===1)return openRecord(p[0],radar.from(p[0]));
  $('#address').focus();site.hits();
 }
 document.addEventListener('keydown',e=>{
  if(w.touring)return tour.key(e);
  if(w.view==='radar'&&radar.key(e))return e.preventDefault();
  // The arrows go from the field into the suggestions under it and back.
  const form=e.target.closest?.('#addressForm');if(!form||!['ArrowDown','ArrowUp','Escape'].includes(e.key))return;
  const list=[...form.querySelectorAll('#hits button')],i=list.indexOf(document.activeElement);
  if(e.key==='Escape'){if($('#hits').hidden)return;$('#hits').hidden=true;$('#address').setAttribute('aria-expanded','false');if(i>=0)$('#address').focus()}
  else if(list.length){if(e.target.tagName==='SELECT')return;const next=i+(e.key==='ArrowDown'?1:-1);if(next<0)$('#address').focus();else list[Math.min(next,list.length-1)].focus()}
  e.preventDefault();
 });

 /** The app's menu, its Back button, or an address that came along. Never anything paid. */
 function show(view,address){
  if(w.touring)tour.end();
  if(modal.open)w.close();
  if(address){
   const x=site.state.focus;if(x&&(x.address===address||site.matches(address,x.address)))return w.go('site');
   return void withParcels(()=>site.lookup(address));
  }
  w.go(view);
 }

 // ───────── Start ─────────
 window.FieldWorkspace=w;
 // The first picture comes before the work: the page is painted, then it fills itself.
 await new Promise(go=>{setTimeout(go,50);requestAnimationFrame(()=>setTimeout(go))});
 const records=Files.load('records').then(()=>'',e=>e.message);
 w.cap=await IntelBridge.init();w.view=names[w.cap.view]?w.cap.view:'radar';
 const [missing]=await Promise.all([records,Shelf.open({embedded:w.cap.embedded,failed:w.cap.failed,onProblem:w.toast})]);
 if(missing){head();app.innerHTML='<div class="empty big"><h2>Not on this device yet</h2><p>'+esc(missing)+'</p></div>';return}
 for(const l of Shelf.saved.leads)if(l?.id&&l?.name&&l?.sources?.length&&typeof l.date==='string'&&categories[l.category])w.saved.set(l.id,l);
 radar.restore();IntelBridge.onShow(show);main();
 if(w.cap.address)show('site',w.cap.address);
 if(w.cap.failed)w.toast('The connection to the app is missing. Close Field Intelligence and open it again from the menu.');
 // The reports are needed for the layer and the search. They come right after the first picture, the rest while the rep reads.
 Files.load('reports').then(()=>{if(w.view==='radar'&&!w.touring){radar.legend();if(radar.state.layer||radar.state.tab==='reports'||radar.state.query)radar.results()}},()=>{});
 radar.daily();
 (window.requestIdleCallback||(f=>setTimeout(f,1500)))(()=>void Files.rest(),{timeout:4000});
})();
