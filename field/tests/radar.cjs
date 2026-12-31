/* Opportunity Radar in the form the app ships: scan, marks, reports, search, selection, sheet, tour. node field/tests/radar.cjs */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{stage}=require('./stage.cjs');
const done=t=>console.log('PASS '+t),day=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
const at=(i,street)=>({address:street,parcel_id:'0100'+(100+i),zip_code:'48201',latitude:42.35+i*.004,longitude:-83.06-i*.005});
const permit=(i,street,use,more)=>({...at(i,street),record_id:'BLD-'+i,issued_date:day(i+1),permit_type:'New',proposed_use_type:use,current_use_type:'',use_group:'B',...more});
const visit=(id,n)=>({inspection_id:700+id,establishment_id:id,inspection_date:day(n),inspection_type:'Routine Inspection',is_in_compliance:'True',num_priority_violations:0,num_foundation_violations:0,num_core_violations:1});
const place=(id,name,i)=>({...at(i,(100+i)+' Cedar St'),establishment_id:id,establishment_name:name,establishment_status:'Open',establishment_type:'Food Service Establishment',city:'Detroit'});
const sale=(i,street)=>({...at(i,street),sale_id:900+i,sale_date:day(i),amt_sale_price:250000,term_of_sale:"03-ARM'S LENGTH",sale_verification:'DEED',pct_property_transferred:100,is_multi_parcel_sale:'false',property_class_code:'301',property_class_description:'INDUSTRIAL'});
const rows=()=>({permits:[permit(0,'10 Alder St','Warehouse'),permit(1,'20 Alder St','Restaurant'),permit(2,'30 Alder St','Hotel')],visits:[visit(1,3),visit(2,5)],places:[place(1,'Birch Street Diner',5),place(2,'Harbor Lane Deli',6)],sales:[sale(7,'70 Harbor Ln')]});

stage(async open=>{
 {
  let how=()=>undefined;const more=rows(),s=await open({say:w=>how(w),more}),{f,p,$,tap,text}=s,scan=async()=>{await tap('[data-a=scan]');await f.waitForFunction(()=>!FieldWorkspace.radar.running())},names=()=>$('#leads .lead .rowBtn>div b').allTextContents();
  assert.match(await text('#scope'),/Records captured Dec 31, 2026/);
  // Every source tells how it is doing while the list stays usable. Cancel leaves everything as it was.
  const first=await $('#leads .lead').count();how=w=>w==='permits'?0:4000;await tap('[data-a=scan]');await f.waitForFunction(()=>document.querySelector('#scan .here'));assert.match(await text('#scan'),/Scanning Detroit, MI Cancel Building permits 3 Food inspections Checking… Property sales Checking…/);
  await $('#leads [data-a=choose]').nth(1).click();await tap('#scan [data-a=stopScan]');assert.equal(await $('#leads .lead').count(),first);assert(await $('#scan').isHidden());
  // A finished scan replaces the captured records of these sources, with its own time.
  how=()=>undefined;await scan();assert.match(await text('#scope'),/Scanned /);assert.match(await text('#scan'),/6 records from 3 sources/);
  const listed=await names();for(const n of ['Birch Street Diner','Harbor Lane Deli','Storage · 10 Alder St','Industrial · 70 Harbor Ln'])assert(listed.includes(n),n);
  // The next day: one is gone, one has changed, one is new. A day is what the marks are measured by.
  await p.waitForFunction(()=>window.shelves.scan);
  await p.evaluate(()=>{const r=JSON.parse(localStorage.getItem('shelves')),back=t=>new Date(Date.parse(t)-864e5).toISOString();for(const x of Object.values(r.scan.runs)){x.day=back(x.day).slice(0,10);x.at=back(x.at)}r.scan.mark=[];r.scan.gone=[];localStorage.setItem('shelves',JSON.stringify(r))});
  more.permits=[permit(0,'10 Alder St','Warehouse',{permit_type:'Addition'}),permit(1,'20 Alder St','Restaurant'),permit(4,'40 Alder St','Dairy')];
  const b=await s.start();assert.match(await b.text('#scope'),/Scanned /,'The last scan is there when it is opened again, with its own time');
  await b.tap('[data-a=scan]');await b.f.waitForFunction(()=>!FieldWorkspace.radar.running());assert.match(await b.text('#scan'),/1 new 1 changed 1 no longer listed since/);
  await b.tap('#scan [data-a=gone]');assert.match(await b.text('#modal'),/Hospitality · 30 Alder St/);await b.tap('#modal [data-a=close]');
  await b.tap('#scan [data-a=onlyNew]');assert.deepEqual(await b.$('#leads .lead .rowBtn>div b').allTextContents(),['Food production · 40 Alder St']);assert.equal(await b.text('#leads .news'),'New');await b.tap('#chips [data-a=unfilter]');
  // Scanning twice in a day takes no mark away. A source that fails keeps its records and its time.
  how=w=>w==='visits'?'down':undefined;await b.tap('[data-a=scan]');await b.f.waitForFunction(()=>!FieldWorkspace.radar.running());const said=await b.text('#scan');assert.match(said,/Food inspections did not answer\. Those from .* stay in the list/);assert.match(said,/1 new 1 changed/);assert((await b.$('#leads').textContent()).includes('Birch Street Diner'));
  await b.tap('[data-a=status]');assert.match(await b.text('#modal'),/Without an answer in the last scan/);await b.tap('#modal [data-a=close]');
  how=()=>'down';const before=await b.$('#leads .lead').count();await b.tap('[data-a=scan]');await b.f.waitForFunction(()=>!FieldWorkspace.radar.running());assert.match(await b.text('#scan'),/No source answered.*Your list is unchanged/);assert.equal(await b.$('#leads .lead').count(),before);
  // Nothing found is an answer too, and never filled up with something else.
  how=()=>undefined;for(const k of Object.keys(more))more[k]=[];await b.tap('[data-a=scan]');await b.f.waitForFunction(()=>!FieldWorkspace.radar.running());assert.match(await b.text('#scan'),/Nothing listed in the last 90 days/);assert(!(await b.$('#leads').textContent()).includes('Birch Street Diner'));
  await b.tap('.headerRight [data-a=settings]');await b.tap('#modal [data-a=snapshot]');assert.match(await b.text('#scope'),/Records captured Dec 31, 2026/);assert.equal(await b.$('#leads .lead').count(),first);
  assert.deepEqual(await b.asked(),[]);assert.deepEqual(s.errors,[]);await s.close();done('scan: progress, cancel, its own time, new, changed and gone, partial failure, outage, empty answer, back to the captured records');
 }
 {
  // By itself only when the rep wants it, once a day, and only what is free.
  let n=0;const s=await open({plan:{ai:'Example AI'},say:w=>{if(w==='permits')n++},more:rows()});await s.p.waitForTimeout(400);assert.equal(n,0);
  await s.tap('.headerRight [data-a=settings]');assert.match(await s.text('#modal'),/at most once a day\. Nothing runs while the app is closed/);await s.$('#onOpen').check();await s.tap('#setup [value=free]');await s.f.waitForFunction(()=>document.querySelector('#scan b')&&!FieldWorkspace.radar.running());assert.equal(n,1);
  const t=await s.start();await t.f.waitForFunction(()=>document.querySelector('#scan b')&&!FieldWorkspace.radar.running());assert.equal(n,2);await s.start();await s.p.waitForTimeout(600);assert.equal(n,2);
  // The web search is another button, with its price beside it, asked for once.
  const u=await s.start({ai:'Example AI',slow:500});await u.tap('.headerRight [data-a=settings]');assert.match(await u.text('#modal'),/Search the web with Example AI One search, about 40 cents/);await u.$('#area').fill('Flint, MI');await u.tap('#setup [value=free]');assert.match(await u.text('#setError'),/free city sources cover Detroit/);
  await u.tap('#setup [value=web]');await u.$('#jobs').waitFor();assert.match(await u.text('#jobs'),/Searching the web for Flint, MI/);await u.f.waitForFunction(()=>/Meridian Works/.test(document.querySelector('#leads').textContent));assert.equal((await u.asked('radar')).length,1);assert.equal((await u.asked('radar'))[0][1].territory,'Flint, MI');assert.equal(await u.$('#leads .lead').count(),1);
  assert.match(await u.text('#scan'),/1 record from the web 1 lead found\./);assert.equal(await u.$('#leads .news').count(),0,'Nothing is new when there was no list before');
  assert.deepEqual(s.errors,[]);await s.close();done('scan on opening once a day, web search with its price and once');
 }
 {
  // The same places as in Reports & bids, under the same number, also those without a point on the map.
  const s=await open({plan:{ai:'Example AI'}}),{f,$,tap,text}=s;await f.waitForFunction(()=>FieldCapture.length>0);
  await tap('.layerBtn');assert.equal(await $('.layerBtn').getAttribute('aria-pressed'),'true');assert(await $('.psGeoPin[aria-label*="agency reports"]').count()>5);
  await tap('#tabs [data-v=reports]');const all=await f.evaluate(()=>FieldCapture.length);assert.equal(await $('#leads .place').count(),all);assert.equal(await f.locator('#leads .place',{hasText:'No map position'}).count(),await f.evaluate(()=>FieldCapture.filter(x=>!Number.isFinite(x.lat)).length));
  await tap('#chips [data-v=repeatSanitation]');const some=await $('#leads .place').count();assert(some>3&&some<all);await $('#leads [data-a=choose]').nth(2).click();const name=await text('#detail h2'),id=await f.evaluate(()=>FieldWorkspace.radar.state.selected);assert.match(await text('#detail'),/A report is history/);
  await tap('#detail [data-a=placeDesk]');await $('.fd').waitFor();assert.match(await text('#fdRight'),new RegExp(name.split(/[ ,]/)[0],'i'));
  await tap('.nav [data-v=radar]');assert.equal(await f.evaluate(()=>FieldWorkspace.radar.state.selected),id);assert.equal(await $('#leads .place').count(),some);assert.equal(await text('#detail h2'),name);
  await tap('#detail [data-a=placeBrief]');await $('#overview').waitFor();await tap('.summary [data-a=agency]');await $('.fd').waitFor();assert.match(await text('#fdRight'),new RegExp(name.split(/[ ,]/)[0],'i'));await tap('.nav [data-v=radar]');
  const [file]=await Promise.all([s.p.waitForEvent('download'),tap('#foot [data-a=csv]')]);const csv=(await fs.readFile(await file.path(),'utf8')).trim().split('\r\n');assert.equal(csv.length,some+1);assert.match(csv[0],/"Facility","Kind","Address","Agency ID"/);
  // One field: a name filters, an address can be looked up, an agency can be asked. Nothing is asked before a tap, and nothing paid without the question.
  await tap('#tabs [data-v=all]');const asked=(await s.asked()).length;await $('#filter').fill('Example Diner');assert.match(await text('#leads'),/Nothing here with these words.*Search agency records Free/);assert.equal((await s.asked()).length,asked);
  await $('#filter').fill('Birch Street');await $('#lookType').selectOption('food');await tap('[data-a=lookAgency]');await f.waitForFunction(()=>/Birch Street Diner/.test(document.querySelector('#further').textContent));assert.deepEqual((await s.asked()).slice(asked).map(a=>[a[0],a[1].action,a[1].input.query]),[['field','food','Birch Street']]);
  await tap('#further [data-a=openHit]');await $('#overview').waitFor();assert.match(await text('#overview'),/Birch Street Diner/);await tap('.nav [data-v=radar]');
  await $('#filter').fill('218 Birch St, Detroit, MI');assert.match(await text('#further'),/Look up this address Free\..*Research with Example AI .*It asks first/);await tap('#further [data-a=researchAddress]');assert.match(await text('#modal'),/about 30 cents/);await tap('#modal [data-a=close]');assert.equal((await s.asked('site')).length,0);
  assert.deepEqual(s.errors,[]);await s.close();done('reports layer: same places, same selection in the desk and back, CSV, one search field');
 }
 {
  // A scan never asks for reports, so they keep their own day beside the day of the scan: in the header, the key, the card and the file.
  const s=await open({more:rows(),plan:{newer:'2027-01-20T15:05:00.000Z',copies:{health:{date:'2026-12-02'}}}}),{f,p,$,tap,text}=s;await f.waitForFunction(()=>FieldCapture.length>0);const all=await f.evaluate(()=>FieldCapture.length);
  await tap('[data-a=scan]');await f.waitForFunction(()=>!FieldWorkspace.radar.running());assert.match(await text('#scope'),/Scanned /);await tap('.layerBtn');assert.match(await text('.layerBtn'),/Reports captured Dec 31, 2026/);assert.match(await text('#scope'),/Scanned /);
  await tap('#tabs [data-v=reports]');assert.match(await text('#scope'),/^Detroit, MI · Reports captured Dec 31, 2026$/);assert.match(await text('#detail'),/Records captured Dec 31, 2026\. A report is history/);
  const file=async()=>{const [d]=await Promise.all([p.waitForEvent('download'),tap('#foot [data-a=csv]')]);return [d.suggestedFilename(),(await fs.readFile(await d.path(),'utf8')).trim().split('\r\n')]};
  let [name,lines]=await file();assert.equal(name,'Agency-reports-captured-2026-12-31.csv');assert.match(lines[0],/"Records from","Day of the records"/);assert(lines.slice(1).every(l=>l.includes('"captured Dec 31, 2026","2026-12-31"')));
  // The desk reads the city's own list. Those places come along under the same number, each with the day it is from.
  await tap('.nav [data-v=field]');await f.waitForFunction(()=>FieldDesk.layer().live&&FieldDesk.layer().facilities.length===2);await tap('.nav [data-v=radar]');assert.equal(await $('#leads .place').count(),all+2);
  assert.match(await text('#scope'),/Reports: Detroit as of Jan 20, .*, CMS copy Dec 2, 2026, others captured Dec 31, 2026$/);
  const card=async name=>{await $('#filter').fill(name);await $('#leads [data-a=choose]').first().click();return text('#detail')};
  assert.match(await card('Harbor Lane'),/Harbor Lane Deli .*Detroit as of Jan 20, .*\. A report is history/);assert.match(await text('#scope'),/Reports: Detroit as of [^,]*, [^,]*$/);assert.match(await card('Alder Grove'),/CMS copy Dec 2, 2026\. A report is history/);
  await tap('#detail [data-a=placeBrief]');await $('#overview').waitFor();assert.match(await f.evaluate(()=>FieldWorkspace.site.state.when),/^CMS copy Dec 2, 2026$/);await tap('.nav [data-v=radar]');await $('#filter').fill('');[name,lines]=await file();assert.equal(name,'Agency-reports-2026-12-02-to-2027-01-20.csv');assert.equal(lines.length,all+3);
  assert.deepEqual(s.errors,[]);await s.close();done('reports keep their own day beside a scan, in the header, the key, the card and the file, also the newer ones of the desk');
 }
 {
  // Another territory: Detroit's reports never stand under its name, and a first scan has nothing to be compared with.
  const notice={id:'n1',number:'EX-27-1',title:'Pest control services',agency:'Example Agency',city:'Toledo',state:'OH',address:'',posted:day(3),deadline:day(-20)+'T14:00:00-05:00',status:'Open',open:true,url:'https://example.org/n1'};
  const s=await open({plan:{sam:true,notices:[notice]}}),{f,$,tap,text}=s,pins=()=>$('.psGeoPin[aria-label*="agency reports"]').count();await f.waitForFunction(()=>FieldCapture.length>0);
  await tap('.layerBtn');assert(await pins()>5);const move=async to=>{await tap('.headerRight [data-a=settings]');await $('#area').fill(to);await tap('#setup [value=free]');await f.waitForFunction(()=>!FieldWorkspace.radar.running())};
  await move('Toledo, OH');assert.match(await text('#scan'),/1 record from 1 source 1 lead found\. The next scan shows what has changed\./);assert.doesNotMatch(await text('#scan'),/since|Dec 31/);assert.equal(await $('#leads .lead').count(),1);
  assert.equal(await pins(),0);assert.equal(await $('.layerBtn').getAttribute('aria-pressed'),'false');await tap('.layerBtn');assert.match(await text('#toast'),/These reports cover Detroit\. Look in Reports & bids for other places\./);
  await tap('#tabs [data-v=reports]');assert.equal(await $('#leads .place').count(),0);assert.equal(await pins(),0);assert.match(await text('#leads'),/No reports for Toledo, OH These reports cover Detroit\. Look in Reports & bids for other places\. Open Reports & bids/);assert.doesNotMatch(await text('#scope'),/Scanned|captured/);
  await tap('#leads [data-a=agency]');await $('.fd').waitFor();await tap('.nav [data-v=radar]');await tap('#tabs [data-v=all]');await tap('[data-a=scan]');await f.waitForFunction(()=>!FieldWorkspace.radar.running());assert.match(await text('#scan'),/No change since /);
  await move('Detroit, MI');assert(await pins()>5);assert.deepEqual(s.errors,[]);await s.close();
  const t=await open({plan:{sam:true,fail:true}});await t.tap('.headerRight [data-a=settings]');await t.$('#area').fill('Toledo, OH');await t.tap('#setup [value=free]');await t.f.waitForFunction(()=>!FieldWorkspace.radar.running());assert.match(await t.text('#scope'),/^Toledo, OH · Not scanned yet$/);assert.deepEqual(t.errors,[]);await t.close();done('another territory: no Detroit reports in list, map and key, the way to the desk, and a first scan counts instead of comparing');
 }
 for(const size of ['desktop','tablet','phone']){
  // Map, row and card always show the same one, by pointer and by keyboard.
  const s=await open({size,plan:{ai:'Example AI'}}),{f,p,$,tap,text}=s,same=async()=>{await f.waitForFunction(()=>{const id=FieldWorkspace.radar.state.selected;return document.querySelector('.psGeoPin[aria-pressed=true]')?.dataset.uid===id&&document.querySelector('.lead.on')?.dataset.id===id});return text(size==='phone'?'.lead.on .rowBtn>div b':'#detail h2')};
  const one=await same();await $('#leads [data-a=choose]').nth(3).click();const two=await same();assert.notEqual(one,two);
  await $('#leads .on .rowBtn').focus();await p.keyboard.press('ArrowDown');const three=await same();assert.notEqual(two,three);await p.keyboard.press('ArrowUp');assert.equal(await same(),two);
  await f.evaluate(()=>[...document.querySelectorAll('.psGeoPin[aria-pressed=false]')][0].click());const four=await same();assert.notEqual(four,two);
  if(size==='phone'){
   // The sheet: the button for those who can't drag, the finger for all others. A choice on the map brings it up again.
   const top=()=>f.evaluate(()=>document.querySelector('#feed').getBoundingClientRect().top),half=await top();await tap('[data-a=sheet]');const full=await top();assert(full<half-150);await tap('[data-a=sheet]');assert(Math.abs(await top()-half)<2);
   const g=await $('#grip').boundingBox(),cdp=await s.ctx.newCDPSession(p),touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:g.x+190,y}]});
   await touch('touchStart',g.y+10);for(let i=1;i<=8;i++)await touch('touchMove',g.y+10+i*40);await touch('touchEnd');await f.waitForFunction(()=>FieldWorkspace.radar.state.sheet==='low');
   await f.evaluate(()=>[...document.querySelectorAll('.psGeoPin[aria-pressed=false]')][0].click());assert.equal(await f.evaluate(()=>FieldWorkspace.radar.state.sheet),'half');await same();
  }
  // A scroll that is still running when the page is left breaks nothing and doesn't forget the place.
  await f.evaluate(()=>{const l=document.querySelector('#leads');l.scrollTop=600;l.dispatchEvent(new Event('scroll'));document.querySelector('.nav [data-v=site]').click();l.scrollTop=0;l.dispatchEvent(new Event('scroll'))});await p.waitForTimeout(150);await tap('.nav [data-v=radar]');assert.equal(await f.evaluate(()=>Math.round(document.querySelector('#leads').scrollTop)),600);await f.evaluate(()=>{document.querySelector('#leads').scrollTop=0});
  // Without a connection the map says so where nothing lies over it.
  await f.evaluate(()=>{document.querySelector('.psGeoState').textContent='Map pictures unavailable'});assert(await f.evaluate(()=>{const e=document.querySelector('.psGeoState'),r=e.getBoundingClientRect();return [[r.left+4,r.top+r.height/2],[r.right-4,r.top+r.height/2]].every(([x,y])=>{const t=document.elementsFromPoint(x,y)[0];return t===e||t.contains(e)||e.contains(t)})}),'the message about the map is covered');
  assert(await f.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1),'One scroll area');
  // The tour, from the rep's own state: back, escape, again, and everything is where it was. It asks nobody.
  await $('#filter').fill('Ave');await $('#leads').evaluate(n=>{n.scrollTop=160});await p.waitForTimeout(80);const kept=()=>f.evaluate(()=>[document.querySelector('#filter').value,FieldWorkspace.radar.state.selected,Math.round(document.querySelector('#leads').scrollTop),document.querySelectorAll('.lead').length,FieldWorkspace.radar.state.tab]),mine=await kept(),was=await p.evaluate(()=>window.states.length);
  await tap('[data-a=guide]');await f.waitForSelector('#modal[open]');assert.match(await text('#modal'),/Map key/);await tap('#modal [data-a=startTour]');await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowLeft');assert.match(await text('.tourCard .caps'),/1 OF 7/i);
  for(let i=1;i<7;i++){await p.keyboard.press('ArrowRight');assert.match(await text('.tourCard .caps'),new RegExp((i+1)+' OF 7','i'));assert.equal(await $('.tourTarget').count(),1);const [c,t]=await f.evaluate(()=>['.tourCard','.tourTarget'].map(q=>document.querySelector(q).getBoundingClientRect()).map(r=>[r.left,r.top,r.right,r.bottom]));const [W,H]=await f.evaluate(()=>[innerWidth,innerHeight]);assert(c[0]>=0&&c[1]>=0&&c[2]<=W&&c[3]<=H,'card inside at '+i);assert(t[3]>0&&t[1]<H,'control in view at '+i)}
  await p.keyboard.press('Escape');assert.deepEqual(await kept(),mine);assert.equal(await f.evaluate(()=>document.activeElement.dataset.a),'guide');assert.equal(await p.evaluate(()=>window.states.length),was,'The app hears nothing of the tour');
  await tap('[data-a=guide]');await tap('#modal [data-a=startTour]');await tap('#modal [data-a=endTour]');assert.deepEqual(await kept(),mine);assert.deepEqual(await s.asked(),[]);
  assert.deepEqual(s.errors,[]);await s.close();done(size+': map, row and card in step, keyboard, one scroll area, tour restores everything');
 }
}).catch(e=>{console.error(e);process.exitCode=1});
