/* Opportunity Radar: the map fills the page, the list stands beside it, and what is chosen is the same in the map, the
   list and the card. On a phone the list is a sheet over the map and the card opens inside it. */
window.Radar=w=>{
 'use strict';
 const {esc,ic,btn,ico,fmt,catI,ring,radar:dish}=V,{categories,scored,group,stamp}=Domain;
 const $=q=>document.querySelector(q),keys=Object.keys(categories),plural=(n,one,many)=>n+' '+(n===1?one:many||one+'s');
 const fresh=()=>({area:'Detroit, MI',period:90,scopes:keys.slice(),query:'',category:'',type:'',tab:'all',lens:'priority',only:'',focus:'all',layer:false,selected:'',
  runs:{},mark:new Map(),gone:[],since:'',list:[],shown:[],asOf:stamp,scroll:0,camera:null,steps:null,result:null,sheet:'half'});
 // card is the chosen record's own element. It may stand in the list, so it is kept while the list is drawn anew.
 const s=fresh();let map=null,job=null,rows=new Map(),later=0,watch=null,card=null;
 // Beside the map there is room for a card. Otherwise the card opens in the list, under the row it belongs to.
 const inline=matchMedia('(max-width:699px),(max-height:479px)'),sheeted=matchMedia('(max-width:699px) and (min-height:480px)');

 // ───────── What is in it ─────────
 function build(){
  const runs=Object.values(s.runs);
  s.asOf=runs.map(r=>r.day).sort().pop()||stamp;
  s.list=group(runs.flatMap(r=>r.items),s.asOf,s.period);
 }
 const captured=()=>Object.values(s.runs).every(r=>r.captured);
 const clock=at=>new Date(at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 /** When the records are from. Several answers of different age are named one by one. */
 function when(){
  if(!Object.keys(s.runs).length)return 'Not scanned yet';
  if(captured())return 'Records captured '+fmt(stamp,true);
  const live=Object.entries(s.runs).filter(([,r])=>r.at).sort((a,b)=>b[1].at.localeCompare(a[1].at)),newest=live[0]?.[1].at;
  const old=Object.entries(s.runs).filter(([k,r])=>k!=='published'&&r.at!==newest&&Math.abs(Date.parse(newest)-Date.parse(r.at||r.day))>36e5).map(([k,r])=>Scan.names[k]?.toLowerCase()+' from '+(r.at?clock(r.at):fmt(r.day)));
  return 'Scanned '+clock(newest)+(old.length?' · '+old.join(', '):'');
 }
 const placeId=f=>'public-'+(f.ccn||f.id);
 /** The places with agency reports, under the same number as in Reports & bids: the captured ones, and in their place or
     beside them what the desk has read since from the city and from the CMS copy. A scan of the Radar never asks for reports,
     so each place carries the day its own records are from. */
 let known=null;
 function places(){
  const desk=window.FieldDesk?.layer?.(),newer=desk?.live?desk.facilities.filter(f=>/^detroit$/i.test(f.city||'')&&(f.establishmentId||f.kind==='nursing')):[],key=[FieldCapture.length,newer.length,desk?.checkedAt].join();
  if(known?.key===key)return known.list;
  const own={day:stamp,text:'captured '+fmt(stamp,true)},at=desk?.checkedAt,copy=!w.cap.companion&&w.cap.copies?.health?.date?.slice(0,10);
  const city=newer.length&&{day:at.slice(0,10),text:'Detroit as of '+clock(at)},cms=copy?{day:copy,text:'CMS copy '+fmt(copy,true)}:newer.length&&{day:at.slice(0,10),text:'CMS as of '+clock(at)};
  const all=new Map(FieldCapture.map(f=>[placeId(f),{f,from:own}]));
  for(const f of newer)all.set(placeId(f),{f,from:f.establishmentId?city:cms});
  known={key,list:[...all].map(([id,p])=>({...p,id,name:p.f.name}))};return known.list;
 }
 /** They are all in Detroit. Under the name of another territory none of them is shown. */
 const covered=()=>Scan.isDetroit(s.area),elsewhere='These reports cover Detroit. Look in Reports & bids for other places.';
 const dated=from=>from.day===stamp&&from.text.startsWith('captured')?'Records '+from.text:from.text;
 /** The same for several at once: every day they are from, and in short the first and the last one. */
 function ages(list){
  const all=[...new Map(list.map(p=>[p.from.text,p.from])).values()].sort((a,b)=>a.text.startsWith('captured')-b.text.startsWith('captured')||b.day.localeCompare(a.day)),days=all.map(o=>o.day).sort();
  if(!all.length)return null;
  if(all.length===1&&all[0].text.startsWith('captured'))return {long:'Reports '+all[0].text,short:all[0].text,file:'captured-'+days[0]};
  return {long:'Reports: '+all.map(o=>(o.text.startsWith('captured')?'others ':'')+o.text).join(', '),short:days[0]===days.at(-1)?fmt(days[0],true):fmt(days[0])+' to '+fmt(days.at(-1)),file:days[0]===days.at(-1)?days[0]:days[0]+'-to-'+days.at(-1)};
 }
 const focuses={all:'All reports',sanitation:'Sanitation',repeatSanitation:'Repeat sanitation',prevention:'Storage, water & entry',pest:'Pest program codes',size:'With capacity'};
 const inFocus=f=>s.focus==='all'||(s.focus==='size'?Signals.measures(f).length>0:!!Signals.profile(f)[s.focus]);
 function shownPlaces(){
  if(!covered())return [];
  return places().filter(p=>inFocus(p.f)&&(!s.type||Find.typeOf(p.f)===s.type)&&(!s.query.trim()||Find.fits(p.f,s.query))).map(p=>({...p,p:Signals.profile(p.f)}))
   .sort((a,b)=>(b.p.repeatSanitation-a.p.repeatSanitation)||b.p.sanitation-a.p.sanitation||b.p.dates-a.p.dates||a.name.localeCompare(b.name));
 }
 function shownLeads(tab=s.tab){
  const pool=tab==='saved'?[...w.saved.values()].map(l=>s.list.find(o=>o.id===l.id)||l):s.list;
  return pool.filter(l=>(!s.category||s.category===l.category)&&(!s.type||Find.typeOf(l)===s.type)&&(!s.only||s.mark.get(l.id)===s.only)&&(tab!=='priority'||scored(l)>=85)&&(!s.query.trim()||Find.fits(l,s.query)))
   .sort((a,b)=>(s.lens==='date'?b.date.localeCompare(a.date):0)||scored(b)-scored(a)||b.date.localeCompare(a.date));
 }
 const find=id=>s.list.find(x=>x.id===id)||w.saved.get(id);
 const placeOf=id=>String(id).startsWith('public-')?places().find(p=>p.id===id):null;
 const current=()=>find(s.selected);

 // ───────── The page ─────────
 function head(){
  return '<div class="head"><div class="headText"><h1>Opportunity Radar</h1><small id="scope"></small></div><div class="actions">'+
   btn('settings','<span class="place"><b>'+esc(s.area)+'</b><small id="scopeShort"></small></span>'+ic('ChevronDown',14),'MapPin','region')+btn('scan','<span>Scan<em> territory</em></span>','Radar','primary')+'</div></div>';
 }
 function draw(){
  w.app.innerHTML='<div class="radarPage'+(inline.matches?' inline':'')+(sheeted.matches?' sheeted':'')+'" id="radar"><section class="mapPane" aria-label="Map"><div id="map" class="map"></div>'+head()+
   '<div class="overMap"><div id="scan" class="scanBox" role="status" hidden></div><div id="legend" class="mapKey"></div></div><div id="detail" class="detail"></div></section>'+
   '<aside class="feed" id="feed" aria-label="Results"><div class="grip" id="grip"><button type="button" data-a="sheet" aria-label="Show more of the list" aria-expanded="false"><i></i></button></div>'+
   '<div class="feedTop"><div class="search">'+ic('Search',18)+'<input type="search" id="filter" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="Business, address or ZIP" aria-label="Find a business, an address, a ZIP or a territory" value="'+esc(s.query)+'"></div>'+ico('filters','Filters','SlidersHorizontal','filterBtn')+'</div>'+
   '<div id="tabs" class="tabs"></div><div id="chips" class="chips"></div><div id="leads" class="feedRows"></div><div id="foot" class="feedFoot"></div></aside></div>';
  rows=new Map();card=$('#detail');
  results({first:true});scanBox();
  if(sheeted.matches)sheet();
  watch=new ResizeObserver(()=>pads());watch.observe(card);watch.observe($('#feed'));
  // The last of these events can come when the page is gone already. Then it says nothing about where the rep was.
  const list=$('#leads');list.addEventListener('scroll',()=>{if(list.isConnected)s.scroll=list.scrollTop},{passive:true});
  return leave;
 }
 function leave(){
  if(map){s.camera=map.view();map();map=null}
  clearTimeout(later);watch?.disconnect();watch=null;stopSheet?.();stopSheet=null;
 }
 function scope(){
  const t=$('#scope');document.querySelector('.statusBtn .conn')?.classList.toggle('stale',captured());if(!t)return;
  const reports=s.tab==='reports'&&(ages(s.shown.length?s.shown:covered()?places():[])||{long:'No reports here',short:''});
  t.textContent=s.area+' · '+(reports?reports.long:when());$('#scopeShort').textContent=reports?reports.short?'Reports '+reports.short.replace('captured ',''):reports.long:when().replace(/^Records c/,'C').split(' · ')[0];
 }
 function legend(){
  const el=$('#legend');if(!el)return;
  const on=s.layer&&covered(),age=(on||s.tab==='reports')&&ages(covered()?places():[]);
  el.innerHTML='<div class="keyNames" aria-label="Map key">'+[['hot','85 to 100'],['warm','70 to 84'],['cool','Below 70']].map(([k,t])=>'<span>'+Marks.tag(k,24)+t+'</span>').join('')+'</div>'+
   '<button type="button" data-a="key" class="keyBtn">Key</button>'+
   '<button type="button" data-a="layer" class="layerBtn" aria-pressed="'+on+'" title="'+esc(age?age.long:(on?'Hide':'Show')+' places with agency reports')+'">'+Marks.tag('report',24)+'<span>Reports'+(age?' <small>'+esc(age.short).replace('captured ','<em>captured </em>')+'</small>':'')+'</span></button>';
  Marks.show(el);
 }
 function pads(){
  if(!map)return;
  const pane=$('.mapPane'),over=!inline.matches&&card?.offsetHeight?card.offsetHeight+58:16,hid=sheeted.matches?pane.clientHeight-sheetTop():0;
  const top=($('.head')?.offsetHeight||0)+26;
  map.pad({t:top,r:16,b:Math.max(over,hid+10),l:16,low:sheeted.matches?Math.min(hid,pane.clientHeight*.62):0,foot:!inline.matches&&card?.offsetHeight&&pane.clientWidth<760?card.offsetHeight+10:0});
  $('#radar')?.style.setProperty('--card',Math.max(over-46,hid)+'px');
 }

 // ───────── List ─────────
 function tabs(){
  const names={all:'All',priority:'High priority',saved:'Saved'+(w.saved.size?' ('+w.saved.size+')':''),reports:'Reports'};
  $('#tabs').innerHTML=Object.entries(names).map(([k,t])=>btn('tab',esc(t),'',s.tab===k?'active':'',k)).join('')+'<span class="cnt" id="cnt" aria-label="'+plural(s.shown.length,'result')+'">'+s.shown.length+'</span>';
  $('#tabs').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===s.tab));
 }
 /** Filters that are on, each with a cross to take it away. */
 function chips(){
  const on=[];
  if(s.category&&s.tab!=='reports')on.push(['category',categories[s.category]]);
  if(s.type)on.push(['type',Find.types[s.type]]);
  if(s.only&&s.tab!=='reports')on.push(['only',s.only==='new'?'New since '+s.since:'Changed since '+s.since]);
  if(s.lens==='date'&&s.tab!=='reports')on.push(['lens','Newest first']);
  if(s.tab==='reports'&&covered())on.push(...Object.entries(focuses).map(([k,t])=>['focus',t,k]));
  $('#chips').innerHTML=on.map(([k,t,v])=>v?'<button type="button" class="chip'+(s.focus===v?' on':'')+'" data-a="focus" data-v="'+v+'" aria-pressed="'+(s.focus===v)+'">'+esc(t)+'</button>':'<button type="button" class="chip on" data-a="unfilter" data-v="'+k+'" aria-label="'+esc(t)+'. Remove this filter">'+esc(t)+ic('X',13)+'</button>').join('');
  $('#radar')?.classList.toggle('filtered',!!(s.category||s.type||s.only));
 }
 const newness={new:'New',changed:'Changed'};
 function row(l){
  const news=s.mark.get(l.id),saved=w.saved.has(l.id),key=[l.name,l.date,scored(l),news,saved].join('|');let r=rows.get(l.id);
  if(r?.key===key)return r.el;
  const el=document.createElement('div');el.className='lead';el.dataset.id=l.id;
  el.innerHTML=btn('choose',ring(scored(l))+'<div><b>'+esc(l.name)+'</b><span class="mtype">'+esc(categories[l.category])+'</span><small>'+esc(l.city||'')+' · '+fmt(l.date)+(l.deadline?' · Due '+fmt(l.deadline):'')+(l.address?'':' · No map position')+'</small></div>','','rowBtn',l.id)+
   (news?'<span class="news">'+newness[news]+'</span>':'')+ico('pin',saved?'Remove from saved':'Save opportunity','Pin',saved?'saved':'',l.id);
  rows.set(l.id,{key,el});return el;
 }
 /** The diamond of the map, with the number of report dates in it. */
 const dates=n=>'<span class="dia"><svg viewBox="0 0 42 42" aria-hidden="true"><path d="M21 '+(n?4:13)+' '+(n?38:29)+' 21 21 '+(n?38:29)+' '+(n?4:13)+' 21z" fill="'+(n?'none':'currentColor')+'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" opacity="'+(n?.85:.7)+'"/></svg>'+(n?'<b>'+n+'</b>':'')+'</span>';
 const words=p=>{const t=p.p.topics[0];return p.p.repeatSanitation?'Repeat sanitation · '+plural(p.p.sanitation,'report date'):t?t.label+' · '+plural(t.count,'report date'):Signals.measures(p.f)[0]?Signals.measures(p.f).slice(0,1).map(([n,k])=>n.toLocaleString('en-US')+' '+k.toLowerCase()).join():'No findings in these records'};
 const kinds={nursing:'Nursing facility',hospital:'Hospital',food:'Food service',lodging:'Hotel'};
 function placeRow(p){
  let r=rows.get(p.id);if(r)return r.el;
  const el=document.createElement('div');el.className='lead place';el.dataset.id=p.id;const off=!Number.isFinite(p.f.lat),last=p.p.topics[0]?.last;
  el.innerHTML=btn('choose',dates(p.p.dates)+'<div><b>'+esc(p.name)+'</b><span class="mtype">'+esc(words(p))+'</span><small>'+esc(kinds[p.p.kind]||'Facility')+(last?' · '+fmt(last,true):'')+(off?' · No map position':'')+'</small></div>','','rowBtn',p.id);
  rows.set(p.id,{key:'',el});return el;
 }
 function nothing(){
  const [title,text]=s.tab==='reports'&&!covered()?['No reports for '+esc(s.area),elsewhere.replace('&','&amp;')]:s.tab==='saved'&&!w.saved.size?['Nothing saved yet','Use the pin beside an opportunity to keep it on this device.']:s.query.trim()?['Nothing here with these words','Look it up below, or change the words.']:['No matching records',s.tab==='reports'?'Choose another filter, or search in Reports &amp; bids.':'Change the filters or scan again with a longer period.'];
  const el=document.createElement('div');el.className='empty';el.innerHTML=ic(s.tab==='saved'?'Pin':'Search',24)+'<h3>'+title+'</h3><p>'+text+'</p>'+(s.tab==='reports'&&!covered()?btn('agency','Open Reports & bids','FileCheck2'):s.query||s.category||s.type||s.only||s.tab!=='all'?btn('clear','Show all opportunities'):'');return el;
 }
 /** Works out what is shown and draws it. show: the map moves to where the results are. */
 function results({first=false,show=false}={}){
  s.shown=s.tab==='reports'?shownPlaces():shownLeads();
  const visible=s.tab!=='reports'&&s.layer?shownPlaces():[];
  if(![...s.shown,...visible].some(r=>r.id===s.selected))s.selected=s.shown[0]?.id||'';
  tabs();chips();scope();legend();
  const box=$('#leads'),list=s.shown.map(r=>r.f?placeRow(r):row(r));
  box.replaceChildren(...(list.length?list:[nothing()]),further());
  $('#foot').innerHTML=(s.tab==='reports'?btn('agency','Open Reports & bids','FileCheck2','miniLink'):btn('score','How ranking works','Info','miniLink'))+btn('csv','Export CSV','Download','miniLink');
  paintMap(first,show);showDetail();
  if(first)box.scrollTop=s.scroll;
 }
 function items(){
  const leads=s.tab==='reports'?[]:s.shown.map(l=>({id:l.id,name:l.name,address:l.address,lat:l.lat,lon:l.lon,rank:scored(l),saved:w.saved.has(l.id),fresh:s.mark.has(l.id),says:'score '+scored(l)}));
  const reports=s.tab==='reports'?s.shown:s.layer?shownPlaces():[];
  return [...leads,...reports.map(p=>({id:p.id,kind:'report',name:p.name,address:p.f.address,lat:p.f.lat,lon:p.f.lon,approx:!!p.f.approx,rank:40+p.p.dates,says:'agency reports'}))];
 }
 function paintMap(first,show){
  if(!map){
   map=Geo.mount($('#map'),{items:items(),selected:s.selected,start:s.camera,label:'Opportunities on the map',onSelect:id=>select(id,'map'),onGroup:choices});
   pads();return;
  }
  map.items(items(),{selected:s.selected,show});
 }
 /** Several at one address. Which one is meant is the rep's decision. */
 function choices(list){
  w.box('Several at this address','<p>'+esc(list[0].address||'One position')+'. Choose the business or project you mean.</p>'+list.map(o=>{const l=find(o.id),p=placeOf(o.id);return btn('pickHere','<span><strong>'+esc(o.name)+'</strong><small>'+esc(l?categories[l.category]+' · '+fmt(l.date,true):kinds[Signals.profile(p.f).kind]+' · '+ages([p]).long)+'</small></span>','','listbtn',o.id)}).join(''));
 }
 function select(id,from='list'){
  const known=[...s.shown,...(s.layer?shownPlaces():[])].some(l=>l.id===id);if(!known)return;
  // A place of the other layer isn't in this list. Its card still opens.
  const was=s.selected;s.selected=id;
  mark();showDetail();
  map?.choose(id,{fly:from!=='map'});
  const el=rows.get(id)?.el,pane=$('#leads');
  if(from==='map'){
   if(sheeted.matches&&s.sheet==='low')setSheet('half');
   if(el?.isConnected){const y=el.offsetTop-pane.offsetTop-(inline.matches?6:pane.clientHeight/3);pane.scrollTo({top:y,behavior:w.still()?'auto':'smooth'})}
  }else if(from==='key'){el?.querySelector('.rowBtn')?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'})}
  else if(inline.matches&&el&&was!==id)requestAnimationFrame(()=>{const d=card,bottom=d.offsetTop+d.offsetHeight-pane.offsetTop-pane.scrollTop-pane.clientHeight;if(bottom>0)pane.scrollTo({top:Math.min(pane.scrollTop+bottom+8,el.offsetTop-pane.offsetTop-6),behavior:w.still()?'auto':'smooth'})});
  requestAnimationFrame(()=>window.PSCommercialMotion?.select($('#map .psGeoPin[aria-pressed="true"]'),card));
 }
 function mark(){for(const [id,{el}] of rows){const on=id===s.selected;if(el.classList.contains('on')!==on){el.classList.toggle('on',on);el.querySelector('.rowBtn').setAttribute('aria-current',on?'true':'false')}}}

 // ───────── The card ─────────
 function showDetail(){
  mark();
  const el=card,l=current(),p=!l&&placeOf(s.selected);if(!el)return;
  el.innerHTML=l?leadCard(l):p?placeCard({...p,p:Signals.profile(p.f)}):inline.matches?'':'<div class="empty"><h3>Choose an opportunity</h3><p>Tap a symbol on the map or a row in the list.</p></div>';
  el.hidden=!el.innerHTML;
  // On a phone the card belongs to its row.
  const pane=$('.mapPane'),row=rows.get(s.selected)?.el;
  if(inline.matches&&row?.isConnected)row.after(el);else if(el.parentElement!==pane)pane.append(el);
  const call=el.querySelector('[data-a=call]'),proof=el.querySelector('.ia [data-a=record]');call?.setAttribute('aria-label','Call plan');proof?.setAttribute('aria-label','Evidence');
  Marks.show(el);
 }
 function leadCard(l){
  const news=s.mark.get(l.id);
  return '<div class="topline"><span class="eyebrow">'+ic(catI[l.category],15)+esc(categories[l.category])+' · '+fmt(l.date,true)+'</span>'+(news?'<span class="news">'+newness[news]+' since '+esc(s.since)+'</span>':'')+btn('record',plural(l.sources.length,'source'),'FileText','miniLink',l.id)+'</div>'+
   '<div class="line titleLine"><div class="fill"><h2>'+esc(l.name)+'</h2><span class="where">'+ic('MapPin',14)+esc(l.address||(l.city?l.city+' · ':'')+'Street address not confirmed')+'</span></div>'+btn('score',ring(scored(l))+'<span class="sr">Priority '+scored(l)+' of 100. How ranking works</span>','','detailscore',l.id)+'</div>'+
   '<p class="event">'+esc(l.event)+'</p>'+(l.deadline?'<p class="due">Closes '+fmt(l.deadline,true)+'. Check the exact time in the notice.</p>':'')+
   '<p class="reason"><b>Ask</b> '+esc(l.opener)+'</p>'+
   '<div class="ia">'+btn('brief','Open site brief','Scan','primary',l.id)+btn('call','<span class="mhide">Call plan</span>','ClipboardList','',l.id)+btn('record','<span class="mhide">Evidence</span>','Layers','',l.id)+'</div>';
 }
 function placeCard({f,p,id,from}){
  const t=p.topics[0],m=Signals.measures(f),last=p.findings?.[0],after=last?.state?.label;
  return '<div class="topline"><span class="eyebrow report">'+Marks.tag('report',18)+esc((kinds[p.kind]||'Facility')+(f.ccn?' · CMS '+f.ccn:f.establishmentId?' · City ID '+f.establishmentId:''))+'</span></div>'+
   '<div class="line titleLine"><div class="fill"><h2>'+esc(f.name)+'</h2><span class="where">'+ic('MapPin',14)+esc(f.address)+(Number.isFinite(f.lat)?'':' · No map position in the record')+'</span></div></div>'+
   (m.length?'<p class="event">'+m.map(([n,k])=>'<b>'+n.toLocaleString('en-US')+'</b> '+esc(k.toLowerCase())).join(' · ')+'</p>':'')+
   '<p class="event">'+(t?esc(t.label)+' on '+plural(t.count,'report date')+', last '+fmt(t.last,true)+'.'+(after?' '+esc(after)+'.':'')+' '+esc(dated(from))+'. A report is history, not today’s condition.':'No findings in these records. '+esc(dated(from))+'. That doesn’t establish a clean history.')+'</p>'+
   '<p class="reason"><b>Ask</b> '+esc(p.question)+'</p>'+
   '<div class="ia">'+btn('placeBrief','Open site brief','Scan','primary',id)+btn('placeDesk','Agency history','ClipboardList','',id)+'</div>';
 }

 // ───────── Not in the list ─────────
 /** Under the results: what else these words could mean. Free lookups first, anything paid says so. */
 function further(){
  const el=document.createElement('div');el.className='further';el.id='further';
  if(s.query.trim().length>1)el.innerHTML=w.site.offers(s.query,{leads:false,places:s.tab!=='reports'&&!(s.layer&&covered())});
  return el;
 }

 // ───────── Scan ─────────
 function scanBox(){
  const el=$('#scan');if(!el)return;
  el.hidden=!s.steps&&!s.result;if(el.hidden){el.innerHTML='';return}
  if(s.steps){
   const said={asking:'Checking…',here:t=>t.count.toLocaleString('en-US'),empty:'None',failed:'No answer'};
   el.innerHTML='<div class="line"><b>Scanning '+esc(s.area)+'</b>'+btn('stopScan','Cancel','','miniLink')+'</div><ul>'+s.steps.map(t=>'<li class="'+t.state+'"><i></i><span>'+esc(t.name)+'</span><em>'+(typeof said[t.state]==='function'?said[t.state](t):said[t.state])+'</em></li>').join('')+'</ul>';
   return;
  }
  const r=s.result,news=[...s.mark.values()],n=news.filter(x=>x==='new').length,c=news.length-n,off=s.gone.length;
  el.innerHTML='<div class="line"><b>'+esc(r.title)+'</b>'+ico('hideScan','Close this','X','quiet')+'</div>'+
   (r.failed.length?r.failed.map(f=>'<p class="failed">'+esc(f)+'</p>').join(''):'')+
   (r.ok?'<div class="diff">'+(r.first?'<small>'+(r.found?plural(r.found,'lead')+' found. The next scan shows what has changed.':'')+'</small>':n+c+off?[n&&btn('onlyNew',n+' new','','chip'),c&&btn('onlyChanged',c+' changed','','chip'),off&&btn('gone',off+' no longer listed','','chip')].filter(Boolean).join('')+'<small>since '+esc(s.since)+'</small>':'<small>'+(r.added?plural(r.added,'lead')+' from a source asked for the first time. Otherwise no':'No')+' change since '+esc(s.since)+'.</small>')+'</div>':'')+
   (r.failed.length?'<div>'+btn('scan','Try again','RefreshCcw','sm')+'</div>':'');
 }
 async function scan(){
  if(job)return;
  const {area,period,scopes}=s;
  const list=Scan.sources({area,types:scopes,days:period,cap:w.cap});
  if(!list.length)return Scan.isDetroit(area)?settings('Choose at least one of the free signals: construction, health inspections or property sales.'):settings();
  job=new AbortController();const mine=job,{signal}=mine;
  s.result=null;s.steps=list.map(({key,name})=>({key,name,state:'asking'}));scanBox();
  try{
   const done=await Scan.run(list,{signal,step:(key,now)=>{Object.assign(s.steps.find(t=>t.key===key),now);if(w.view==='radar')scanBox()}});
   if(job!==mine)return;
   const failed=s.steps.filter(t=>t.state==='failed'),ok=Object.keys(done);
   const stays=t=>{const r=s.runs[t.key];return t.name+' did not answer.'+(r?.items.length?' Those from '+(r.at?clock(r.at):fmt(r.day,true))+' stay in the list.':'')};
   s.problems=failed.map(t=>t.name+': '+t.note);
   job=null;s.steps=null;
   if(!ok.length){s.result={ok:false,title:'No source answered',failed:[[...new Set(failed.map(t=>t.note))].join(' '),'Your list is unchanged.']};scanBox();return}
   const {mark,gone,since}=news(done,period);
   const count=list=>list.reduce((n,k)=>n+done[k].items.length,0),found=count(ok),asked=ok.filter(k=>!s.runs[k]);
   Object.assign(s,{runs:{...s.runs,...done},mark,gone,since,scanned:period,only:'',result:{ok:true,title:found?plural(found,'record')+' from '+plural(ok.length,'source'):'Nothing listed in the last '+period+' days',failed:failed.map(stays),found,first:asked.length===ok.length,added:count(asked)}});
   build();keep();
   if(w.view==='radar'){rows.clear();results({show:true});scope();scanBox();if(found&&!failed.length)requestAnimationFrame(()=>window.PSCommercialMotion?.sweep($('#map .psGeoPins')))}
   else w.toast('The scan is finished. '+s.result.title+'.');
  }catch(e){if(job===mine){job=null;s.steps=null;scanBox()}if(!signal.aborted)throw e}
 }
 /** What changed since the last look on an earlier day. Scanning twice in one day adds to that and takes nothing back,
     and a source that didn't answer keeps what was marked before. */
 function news(done,period){
  const today=Domain.today(),again=Object.keys(done).every(k=>s.runs[k]?.day===today&&s.runs[k].at),{mark,gone}=Scan.compare(s.runs,done,period,s.scanned||90);
  const listed=new Set(Object.values(done).flatMap(r=>r.items.map(l=>l.id))),kept=(id,run)=>again?listed.has(id)||!Object.keys(done).includes(run):!Object.keys(done).includes(run);
  const runOf=id=>Object.keys(s.runs).find(k=>s.runs[k].items.some(l=>l.id===id));
  for(const [id,m] of s.mark)if(!mark.has(id)&&kept(id,runOf(id)))mark.set(id,m);
  const earlier=again?s.gone.filter(g=>!listed.has(g.id)&&!gone.some(o=>o.id===g.id)):[];
  const last=Object.values(s.runs).filter(r=>r.at).map(r=>r.at).sort().pop();
  return {mark,gone:[...gone,...earlier],since:again&&s.since?s.since:!Object.keys(s.runs).length?'':captured()?fmt(stamp):clock(last)};
 }
 function stopScan(){job?.abort();job=null;s.steps=null;scanBox();w.toast('Scan stopped. Your list is unchanged.')}
 /** The last scan of this device, with the time it had. */
 function keep(){
  const runs=Object.fromEntries(Object.entries(s.runs).filter(([,r])=>!r.captured));
  Shelf.scan={v:1,area:s.area,period:s.period,scopes:s.scopes,scanned:s.scanned,runs,mark:[...s.mark],gone:s.gone.slice(0,60),since:s.since};Shelf.save('scan');
 }
 function restore(){
  Object.assign(s,fresh(),{runs:Scan.snapshot()});
  const last=Shelf.scan,ok=r=>r&&Array.isArray(r.items)&&typeof r.day==='string'&&typeof r.at==='string';
  if(last?.v===1&&last.runs){
   for(const [k,r] of Object.entries(last.runs))if(ok(r))s.runs[k]=r;
   if(!Scan.isDetroit(last.area||''))for(const [k,r] of Object.entries(s.runs))if(r.captured)delete s.runs[k];
   Object.assign(s,{area:String(last.area||s.area),period:Number(last.period)||90,scanned:last.scanned,scopes:Array.isArray(last.scopes)?last.scopes.filter(k=>keys.includes(k)):s.scopes,mark:new Map(Array.isArray(last.mark)?last.mark:[]),gone:Array.isArray(last.gone)?last.gone:[],since:String(last.since||'')});
  }
  s.layer=Shelf.prefs.layer===true;build();
 }
 function snapshot(){
  job?.abort();job=null;Object.assign(s,fresh(),{runs:Scan.snapshot(),layer:s.layer});build();Shelf.scan=null;Shelf.save('scan');w.go('radar',true);
 }
 /** Research on the web for the whole territory. The rep has just asked for it, with the price line beside the button. */
 async function web(){
  const area=s.area,key='radar|'+area;
  const result=await w.research(key,{title:'Searching the web for '+area,run:(signal,step)=>IntelBridge.request('radar',{territory:area,categories:s.scopes,days:s.period,geocode:true,onlySam:false},signal,step)});
  if(!result||s.area!==area)return;
  const items=(result.opportunities||[]).map(l=>({...l,provider:l.provider||'Web research'})),before=s.runs.web,first=!Object.keys(s.runs).length;
  const {mark}=Scan.compare({web:before||{day:Domain.today(),items:[]}},{web:{day:Domain.today(),items}},s.period,s.period);
  // The first list of a territory has nothing before it to be new against.
  if(!first)for(const [id,m] of mark)s.mark.set(id,m);
  s.since=before?.at?clock(before.at):s.since||(first?'':captured()?fmt(stamp):when().replace(/^Scanned /,'').split(' · ')[0]);
  s.runs.web={at:new Date().toISOString(),day:Domain.today(),items,warnings:result.warnings||[]};s.result={ok:true,title:items.length?plural(items.length,'record')+' from the web':'The web search found nothing with a date and a source',failed:[],found:items.length,first};
  build();keep();if(w.view==='radar'){rows.clear();results({show:true});scope();scanBox();if(items.length)requestAnimationFrame(()=>window.PSCommercialMotion?.sweep($('#map .psGeoPins')))}
 }
 function goneBox(){
  w.box('No longer listed','<p>These were in the list '+(s.since?'on '+esc(s.since):'before')+' and are not in the new answer, although they are still inside the period. A source may have changed or closed the record.</p><ul class="plain">'+s.gone.map(g=>'<li><b>'+esc(g.name)+'</b><small>'+esc(categories[g.category]||'')+' · '+fmt(g.date,true)+(g.address?' · '+esc(g.address):'')+'</small></li>').join('')+'</ul>');
 }

 // ───────── Settings, filters, ranking ─────────
 function settings(problem=''){
  const {cap}=w,det=Scan.isDetroit(s.area),free=k=>['inspection','construction','acquisition'].includes(k)||k==='bid'&&cap.sam&&cap.field,name=cap.ai;
  w.box('Research settings','<form id="setup" class="stack"><div class="pair"><label>Territory<input id="area" maxlength="160" minlength="2" required autocomplete="off" value="'+esc(s.area)+'"></label><label>Records from<div class="select"><select id="days">'+[7,14,30,60,90,180,365].map(k=>'<option value="'+k+'" '+(s.period===k?'selected':'')+'>Last '+k+' days</option>').join('')+'</select>'+ic('ChevronDown')+'</div></label></div>'+
   '<fieldset><legend>Signals</legend><div class="checkgrid">'+keys.map(k=>'<label class="check"><input type="checkbox" name="type" value="'+k+'" '+(s.scopes.includes(k)?'checked':'')+'><span>'+categories[k]+(free(k)?'':'<small>'+(name?'with '+esc(name):'needs an AI')+'</small>')+'</span></label>').join('')+'</div></fieldset>'+
   '<div class="warn" id="setError" '+(problem?'':'hidden')+'>'+esc(problem)+'</div>'+
   '<div class="way"><div><b>Scan the public sources</b><small>Free. '+(det?'Detroit’s building permits, food inspections and property sales'+(cap.sam&&cap.field?', and federal bids':'')+'.':'The city sources cover Detroit only.'+(cap.sam&&cap.field?' Federal bids cover every state.':''))+'</small></div><button class="primary" type="submit" value="free">'+dish(18)+'Scan now</button></div>'+
   (name?'<div class="way"><div><b>Search the web with '+esc(name)+'</b><small>'+esc(cap.cost?.scan||'Uses your own '+name+' account.')+' Only the territory, the period and the signals are sent.</small></div><button type="submit" value="web">'+ic('WandSparkles')+'Search</button></div>':'<div class="way"><div><b>Search the web</b><small>Openings, expansions and new managers beyond Detroit. Connect your AI in the app’s Settings to use it.</small></div></div>')+
   '<label class="check"><input type="checkbox" id="onOpen" '+(Shelf.prefs.scanOnOpen?'checked':'')+'><span>Scan when I open Radar<small>Free sources only, at most once a day. Nothing runs while the app is closed.</small></span></label>'+
   (name?'<small>Research on a site you open: '+(cap.research==='auto'?'runs by itself, because you turned it on in Settings.':'only when you ask for it. You can change that in Settings.')+'</small>':'')+
   (captured()?'':btn('snapshot','Go back to the records of '+fmt(stamp,true),'RotateCcw','miniLink'))+'</form>');
 }
 function submitSettings(how){
  const area=$('#area').value.trim(),days=Number($('#days').value),types=[...document.querySelectorAll('[name="type"]:checked')].map(o=>o.value),bad=t=>{$('#setError').hidden=false;$('#setError').textContent=t};
  Shelf.prefs.scanOnOpen=$('#onOpen').checked;Shelf.save('prefs');
  if(area.length<2)return bad('Enter a territory, for example Detroit, MI.');
  if(!types.length)return bad('Choose at least one signal.');
  if(how==='free'&&!Scan.sources({area,types,days,cap:w.cap}).length)return bad(Scan.isDetroit(area)?'Choose at least one of the free signals: construction, health inspections or property sales.':'The free city sources cover Detroit. '+(w.cap.ai?'For '+area+' use the web search below.':'Connect an AI in Settings to search other places.'));
  move(area,days,types);w.close();
  if(how==='web')void web();else void scan();
 }
 /** Another place or period. Records of the old place never stand under the new name. */
 function move(area,days,types){
  const other=area.toLowerCase()!==s.area.toLowerCase()&&!(Scan.isDetroit(area)&&Scan.isDetroit(s.area));
  if(other){job?.abort();job=null;s.runs=Scan.isDetroit(area)?Scan.snapshot():{};s.mark=new Map();s.gone=[];s.camera=null;s.selected='';s.query='';s.category=s.type=s.only='';s.tab='all'}
  Object.assign(s,{area,period:days,scopes:types,result:null});build();if(w.view==='radar')w.main();
 }
 function filters(){
  const n=k=>s.list.filter(o=>o.category===k).length;
  w.box('Filter results','<form id="filters" class="stack"><label>Opportunity type<div class="select"><select id="kind"><option value="">All types</option>'+keys.map(k=>'<option value="'+k+'" '+(k===s.category?'selected':'')+'>'+categories[k]+' ('+n(k)+')</option>').join('')+'</select>'+ic('ChevronDown')+'</div></label>'+
   '<label>Business type<div class="select"><select id="biz">'+Object.entries(Find.types).map(([k,t])=>'<option value="'+k+'" '+(k===s.type?'selected':'')+'>'+t+'</option>').join('')+'</select>'+ic('ChevronDown')+'</div><small>Read from the record, so a few may be under another type.</small></label>'+
   (s.mark.size?'<label>Since the last scan<div class="select"><select id="only"><option value="">Everything</option><option value="new" '+(s.only==='new'?'selected':'')+'>Only new</option><option value="changed" '+(s.only==='changed'?'selected':'')+'>Only changed</option></select>'+ic('ChevronDown')+'</div></label>':'')+
   '<label>Sort by<div class="select"><select id="sort"><option value="priority">Highest priority</option><option value="date" '+(s.lens==='date'?'selected':'')+'>Most recent record</option></select>'+ic('ChevronDown')+'</div></label><div class="line">'+btn('clear','Clear filters','RotateCcw','quiet')+'<button class="primary" type="submit">Show results</button></div></form>');
 }
 function submitFilters(){s.category=$('#kind').value;s.type=$('#biz').value;s.lens=$('#sort').value;s.only=$('#only')?.value||'';if(s.tab==='reports')s.tab='all';w.close();results({show:true})}
 function how(l){
  const days=l&&Math.round((Date.parse(s.asOf)-Date.parse(l.date))/864e5);
  const facts=[['timing','Timing','35%',l?(l.deadline?'Closes '+fmt(l.deadline,true)+'.':days<1?'Recorded on the day of the list.':'The record was '+plural(days,'day')+' old.'):'How recent the record is, or how close a deadline is.'],['value','Potential value','35%','The size and kind of the operation the record describes.'],['fit','Service fit','30%','How much the site depends on pest prevention: food, health, storage, guests.']];
  w.box('How ranking works',(l?'<div class="row">'+ring(scored(l))+'<div><b>'+esc(l.name)+'</b><small>'+(scored(l)>=85?'High priority':scored(l)>=70?'Next group':'Lower priority')+'</small></div></div>':'<p>Three things decide what to look at first.</p>')+
   facts.map(([k,n,share,t])=>'<div class="factor"><div class="line"><b>'+n+'</b><span>'+(l?l[k]+' of 100 · ':'')+'counts '+share+'</span></div>'+(l?'<div class="meter"><span style="transform:scaleX('+l[k]/100+')"></span></div>':'')+'<small>'+t+'</small></div>').join('')+
   '<small>85 and more is high priority. The number says what to review first. It isn’t a chance of winning, it doesn’t estimate a contract, and it says nothing about a pest problem.</small>');
 }
 function sources(){
  const {cap}=w,line=(name,text,ok)=>'<li><span class="conn '+(ok?'':'stale')+'"></span><div><b>'+esc(name)+'</b><small>'+esc(text)+'</small></div></li>',all=places();
  const own=Object.entries(s.runs).map(([k,r])=>line(Scan.names[k]||k,plural(r.items.length,'record')+(r.at?' · Scanned '+clock(r.at):' · Captured '+fmt(r.day,true)),!!r.at)).join('');
  const notes=[...new Set(Object.values(s.runs).flatMap(r=>r.warnings||[]))],bad=s.problems||[];
  w.box('Data sources','<h3>In this list</h3><ul class="statusList">'+own+(all.length?line('Agency reports',plural(all.length,'place')+' in Detroit · '+ages(all).long,all.some(p=>p.from.text.startsWith('Detroit'))):'')+'</ul>'+(s.steps?'<p>A scan is running.</p>':'')+(bad.length?'<div class="warn"><b>Without an answer in the last scan</b><ul>'+bad.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></div>':'')+
   '<h3>What can be asked</h3><ul class="statusList">'+line('Detroit Open Data','Permits, food inspections, sales, parcels. Free, straight from the city.',true)+line('Other U.S. addresses',cap.us||cap.local?'One address at a time. Free.':'Available inside Proposal Studio.',cap.us||cap.local)+
   line('Federal bids',cap.sam?cap.companion?'Straight from SAM.gov.':'From the public SAM.gov file'+(cap.copies?.bids?.date?' of '+fmt(cap.copies.bids.date,true):'')+'.':'Not connected. The Bid desk links to SAM.gov.',cap.sam)+
   line('Web research',cap.ai?'With your '+cap.ai+' account, only when you ask'+(cap.research==='auto'?' or open a brief':'')+'.':'Connect your AI in the app’s Settings.',!!cap.ai)+'</ul>'+
   (notes.length?'<details class="notes"><summary>Limits of these records '+ic('ChevronDown',15)+'</summary><ul>'+notes.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>':'')+
   '<small>Every department publishes on its own schedule, so the newest record can be days or weeks old. A list from '+(captured()?'a captured day':'an earlier scan')+' is never shown as live.</small>'+btn('settings','Research settings','SlidersHorizontal','primary'));
 }

 // ───────── The sheet on a phone ─────────
 let stopSheet=null;
 const SHEET={full:.02,half:.47,low:1};
 function sheetTop(){const pane=$('.mapPane')?.clientHeight||0;return s.sheet==='low'?pane-116:Math.round(pane*SHEET[s.sheet])}
 function setSheet(to,soft=true){
  s.sheet=to;const feed=$('#feed');if(!feed)return;
  feed.classList.toggle('full',to==='full');
  const y=sheetTop();feed.classList.toggle('moving',soft&&!w.still());feed.style.transform='translate3d(0,'+y+'px,0)';feed.style.setProperty('--under',y+'px');
  const b=$('#grip button');b.setAttribute('aria-expanded',to==='full');b.setAttribute('aria-label',to==='full'?'Show more of the map':'Show more of the list');pads();
 }
 /** The sheet follows the finger and stops at one of three heights. Only its upper part moves it, the list scrolls by itself. */
 function sheet(){
  const feed=$('#feed'),list=$('#leads'),off=new AbortController(),{signal}=off;setSheet(s.sheet,false);
  let drag=null,dropped=-1e4;
  // The tap that ends a drag isn't meant for the button under it.
  feed.addEventListener('click',e=>{if(e.detail&&performance.now()-dropped<300){e.stopPropagation();e.preventDefault()}},{capture:true,signal});
  const begin=(y,t,pull)=>{drag={y,top:sheetTop(),at:sheetTop(),t,v:0,last:y,moved:false,pull}};
  const follow=(y,t)=>{
   if(!drag)return false;const d=y-drag.y;if(!drag.moved){if(Math.abs(d)<7||(drag.pull&&d<0))return false;drag.moved=true;feed.classList.remove('moving');feed.style.setProperty('--under','0px')}
   drag.v=.7*(y-drag.last)/Math.max(1,t-drag.t)+.3*drag.v;drag.last=y;drag.t=t;
   const pane=$('.mapPane').clientHeight;drag.at=Math.max(4,Math.min(pane-100,drag.top+d));feed.style.transform='translate3d(0,'+drag.at+'px,0)';return true;
  };
  const drop=()=>{
   const d=drag;drag=null;if(!d?.moved)return;
   const pane=$('.mapPane').clientHeight,goal=d.at+d.v*190,near=['full','half','low'].map(k=>[Math.abs(goal-(k==='low'?pane-116:pane*SHEET[k])),k]).sort((a,b)=>a[0]-b[0])[0][1];setSheet(near);
   dropped=performance.now();
  };
  for(const el of [$('#grip'),$('.feedTop'),$('#tabs')]){
   el.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)begin(e.clientY,e.timeStamp)},{signal});
   el.addEventListener('pointermove',e=>{if(drag&&e.isPrimary&&follow(e.clientY,e.timeStamp)&&!el.hasPointerCapture(e.pointerId))try{el.setPointerCapture(e.pointerId)}catch{}},{signal});
   for(const k of ['pointerup','pointercancel'])el.addEventListener(k,drop,{signal});
   // Without this the browser takes a quick flick for one of its own, and the next tap only ends that.
   el.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault()},{passive:false,signal});
  }
  // Pulling the list down when it is at its beginning takes the sheet along.
  list.addEventListener('touchstart',e=>{if(e.touches.length===1&&list.scrollTop<=0&&s.sheet==='full')begin(e.touches[0].clientY,e.timeStamp,true)},{passive:true,signal});
  list.addEventListener('touchmove',e=>{if(drag?.pull){if(follow(e.touches[0].clientY,e.timeStamp)&&e.cancelable)e.preventDefault();else if(!drag.moved&&e.touches[0].clientY<drag.y)drag=null}},{passive:false,signal});
  list.addEventListener('touchend',drop,{signal});
  $('#filter').addEventListener('focus',()=>{if(s.sheet!=='full')setSheet('full')},{signal});
  stopSheet=()=>off.abort();
 }

 // ───────── What the rep does ─────────
 function type(text){
  s.query=text;results();clearTimeout(later);
  later=setTimeout(()=>{if(map&&s.shown.length&&s.query.trim())map.items(items(),{selected:s.selected,show:true})},420);
 }
 function clear(){Object.assign(s,{tab:'all',query:'',category:'',type:'',only:'',lens:'priority'});const f=$('#filter');if(f)f.value='';w.close();results({show:true})}
 function pin(l){
  if(!l)return;
  if(w.saved.has(l.id))w.saved.delete(l.id);else w.saved.set(l.id,l);
  w.keepSaved();const y=$('#leads').scrollTop;results();$('#leads').scrollTop=y;$('#leads [data-a=pin][data-v="'+CSS.escape(l.id)+'"]')?.focus({preventScroll:true});
 }
 function act(a,v,b){
  switch(a){
   case 'scan':return void scan();
   case 'stopScan':return stopScan();
   case 'hideScan':s.result=null;return scanBox();
   case 'gone':return goneBox();
   case 'onlyNew':case 'onlyChanged':s.only=a==='onlyNew'?'new':'changed';s.tab='all';return results({show:true});
   case 'unfilter':s[v]=v==='lens'?'priority':'';return results({show:true});
   case 'focus':s.focus=v;return results({show:true});
   case 'layer':if(!covered())return w.toast(elsewhere);s.layer=!s.layer;Shelf.prefs.layer=s.layer;Shelf.save('prefs');if(!s.layer&&s.tab==='reports')s.tab='all';results();$('#legend .layerBtn')?.focus({preventScroll:true});return w.toast(s.layer?plural(places().filter(p=>Number.isFinite(p.f.lat)).length,'place')+' on the map. '+ages(places()).long+'. The others are in the list under Reports.':'Reports are off the map.');
   case 'tab':
    s.tab=v;$('#leads').scrollTop=0;results({show:true});$('#tabs [data-v="'+v+'"]')?.focus({preventScroll:true});return;
   case 'sheet':return setSheet(s.sheet==='full'?'half':'full');
   case 'choose':return select(v,'list');
   case 'pickHere':w.close();if(!s.shown.some(l=>l.id===v))results();return select(v,'map');
   case 'pin':return pin(find(v)||current());
   case 'clear':return clear();
   case 'filters':return filters();
   case 'settings':return settings();
   case 'snapshot':w.close();return snapshot();
   case 'score':return how(v?find(v):null);
   default:return false;
  }
 }
 /** Up and down go through the list, and the map and the card follow. */
 function key(e){
  if(!['ArrowDown','ArrowUp'].includes(e.key)||!e.target.closest?.('.rowBtn'))return false;
  const i=s.shown.findIndex(l=>l.id===e.target.dataset.v),next=s.shown[i+(e.key==='ArrowDown'?1:-1)];if(next)select(next.id,'key');return true;
 }
 for(const q of [inline,sheeted])q.addEventListener('change',()=>{if(w.view==='radar'&&!w.touring)w.main()});
 return {state:s,draw,build,restore,results,find,current,placeOf,places,placeId,ages,from:f=>dated(placeOf(placeId(f))?.from||{day:stamp,text:'captured '+fmt(stamp,true)}),select,scan,act,key,type,settings,submitSettings,submitFilters,sources,how,scope,legend,when,captured,openAt(id){s.selected=id;s.scroll=0},setSheet:to=>setSheet(to,false),running:()=>!!job,camera:()=>map?.view(),
  /** For the tour: the captured records with this one chosen. giveBack puts everything of the rep's in its place again. */
  borrow(id){leave();Object.assign(s,fresh(),{runs:Scan.snapshot(),selected:id});build();s.selected=id},
  giveBack(was){leave();Object.assign(s,was)},
  /** Once a day, only what is free, and only if the rep wants it. */
  daily(){if(!Shelf.prefs.scanOnOpen||Shelf.prefs.scannedOn===Domain.today())return;Shelf.prefs.scannedOn=Domain.today();Shelf.save('prefs');void scan()}};
};
