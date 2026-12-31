/* Site Intelligence in the form the app ships, with addresses that are not among the captured ones: node field/tests/site.cjs */
'use strict';
const assert=require('node:assert/strict'),{stage}=require('./stage.cjs');
const done=t=>console.log('PASS '+t);
stage(async open=>{
 for(const size of ['desktop','tablet','phone']){
  let how=()=>700;const s=await open({size,plan:{view:'site',ai:'Example AI'},say:w=>how(w)}),{f,p,$,tap,text}=s;
  const look=async a=>{await $('#address').fill(a);await tap('#addressForm [type=submit]')},said=()=>f.waitForSelector('#modal[open]').then(()=>text('#modal'));
  // Typed on the page itself, looked up, watched, there. The suggestions don't stay in front of it.
  await look('218 Birch St, Detroit, MI');await $('#doing').waitFor();assert(await $('#hits').isHidden());assert.match(await text('#doing'),/Asking Detroit’s property records about 218 Birch St… Cancel/);
  await $('#overview').waitFor();assert.match(await text('#overview'),/218 BIRCH/i);assert(await $('#doing').isHidden());
  assert.match(await text('.sizes'),/Building floor area 12,000 sq ft/);assert.deepEqual(await $('.switch button').allInnerTexts(),['Orbit','Plan','Aerial']);
  assert.deepEqual(await s.asked(),[],'The free lookup asks nobody through the app');
  // The dot at the end of a parcel number stays in the sources and out of the sentences.
  assert.doesNotMatch(await f.evaluate(()=>document.querySelector('#app').innerText),/01000218\. /);
  // Surroundings and Refresh say what they do and can be stopped.
  await tap('[data-a=checks]');await $('#doing').waitFor();assert.match(await text('#doing'),/Checking named water.*Cancel/);
  await f.waitForFunction(()=>/Example Creek/.test(document.querySelector('#field-water')?.textContent));assert.match(await $('#field-environment').textContent(),/storage \(3\)/);
  await tap('#siteTabs [data-v=sources]');await tap('#facts [data-a=refresh]');await $('#doing').waitFor();await f.waitForFunction(()=>document.querySelector('#doing').hidden);
  assert.match(await text('#facts'),/Checked /);assert.equal(await $('#siteTabs [data-v=sources]').getAttribute('aria-pressed'),'true');
  how=()=>9000;await tap('#facts [data-a=refresh]');await tap('#doing [data-a=stopLookup]');assert(await $('#doing').isHidden());assert.match(await text('.siteOverview h2'),/218 BIRCH/i);
  // No answer is told apart from no match, and what was there stays with its date.
  how=()=>'down';await tap('#facts [data-a=refresh]');await f.waitForFunction(()=>/did not answer\. The record of .*20\d\d stays/.test(document.querySelector('#facts').textContent));assert.equal(await $('#modal[open]').count(),0);assert.match(await text('.sizes, #facts'),/did not answer/);
  await look('77 Alder, Detroit, MI');assert.match(await said(),/No answer The city’s records did not answer\. Try again in a minute/);how=()=>undefined;await tap('#modal [data-a=lookAddress]');await f.waitForFunction(()=>/77 ALDER/i.test(document.querySelector('#overview')?.textContent));
  await look('999 Nowhere St, Detroit, MI');assert.match(await said(),/No confirmed match/);await tap('#modal [data-a=close]');assert.match(await text('.siteOverview h2'),/77 ALDER/i);
  // Elsewhere in the country, through the app. The same three answers.
  await look('5 Silent Rd, Royal Oak, MI');assert.match(await said(),/No answer The public address records did not answer/);await tap('#modal [data-a=close]');
  await look('6 Nowhere Rd, Royal Oak, MI');assert.match(await said(),/No confirmed match/);await tap('#modal [data-a=close]');
  await look('1200 Example Ave, Royal Oak, MI');await f.waitForFunction(()=>/1200 Example/.test(document.querySelector('#overview')?.textContent));assert.equal((await s.asked('us')).length,3);

  // Notes and checkmarks: there after another tool, after another site, and after the page was closed.
  await tap('#siteTabs [data-v=walk]');await tap('#facts .step input');await $('#observations').fill('Door 3 has a gap.');
  // The word about it reaches the app a moment later.
  await p.waitForFunction(()=>window.states.at(-1).unsaved===true,null,{timeout:4000});
  await tap('.nav [data-v=field]');await tap('.nav [data-v=site]');assert.equal(await $('#observations').inputValue(),'Door 3 has a gap.');
  await tap('#facts [data-a=handoff]');await f.getByText('Added to a proposal.').waitFor();assert.deepEqual((await s.asked('handoff'))[0][1],{address:'1200 Example Ave, Royal Oak, MI',site:'1200 Example Ave',notes:'Door 3 has a gap.'});
  assert.equal(await p.evaluate(()=>window.states.at(-1).unsaved),false);
  const again=await s.start({view:'site',address:'1200 Example Ave, Royal Oak, MI'});await again.$('#overview').waitFor();await again.tap('#siteTabs [data-v=walk]');
  assert.equal(await again.$('#observations').inputValue(),'Door 3 has a gap.');assert(await again.$('#facts .step input').first().isChecked());
  // Handed over by the app, before and after it is open. Then only another tool.
  assert.match(await again.text('#overview'),/1200 Example/);await p.evaluate(()=>window.tellFrame({action:'show',view:'site',address:'218 Birch St, Detroit, MI'}));
  await again.f.waitForFunction(()=>/218 BIRCH/i.test(document.querySelector('#overview')?.textContent));assert.equal(await p.evaluate(()=>window.states.at(-1).address),'218 BIRCH, Detroit, MI');
  await p.evaluate(()=>window.tellFrame({action:'show',view:'radar'}));await again.$('#leads .lead').first().waitFor();await p.evaluate(()=>window.tellFrame({action:'show',view:'site'}));assert.match(await again.text('#overview'),/218 BIRCH/i);
  assert.equal((await again.asked('site')).length,0);assert.deepEqual(s.errors,[]);await s.close();done(size+': look up, progress and cancel, surroundings, refresh, no answer, no match, notes, hand-over');
 }
 {
  // Research is asked for once, says what it does, can be stopped, and never takes away what was there.
  const s=await open({plan:{view:'site',ai:'Example AI',slow:900}}),{f,p,$,tap,text}=s;
  await $('#address').fill('218 Birch St, Detroit, MI');await tap('#addressForm [type=submit]');await $('#overview').waitFor();
  await tap('#facts [data-a=research]');assert.match(await text('#modal'),/Example AI looks for.*about 30 cents.*Only the public address/);await tap('[data-a=goResearch]');await $('.working').waitFor();assert.match(await text('.working'),/Example AI is researching this site/);
  await f.evaluate(()=>{for(let i=0;i<3;i++){FieldWorkspace.site.act('research');document.querySelector('[data-a=goResearch]').click()}});await tap('.nav [data-v=radar]');assert.match(await text('#jobs'),/Researching 218 BIRCH/i);
  await tap('.nav [data-v=site]');assert.equal((await s.asked('site')).length,1,'One tap, one request');
  await f.waitForFunction(()=>/313-555-0142/.test(document.querySelector('#facts').textContent));assert.match(await text('.siteOverview h2'),/Meridian Works/);
  await tap('#siteTabs [data-v=facts]');assert.match(await text('.sizes'),/Space this business uses 9,000 sq ft Building floor area 12,000 sq ft/);
  await p.evaluate(()=>{window.plan.fail=true;window.plan.slow=100});await tap('#siteTabs [data-v=sources]');await tap('#facts [data-a=research]');await tap('[data-a=goResearch]');await f.waitForFunction(()=>/did not finish/.test(document.querySelector('#modal[open]')?.textContent));await tap('#modal [data-a=close]');
  await tap('#siteTabs [data-v=contacts]');assert.match(await text('#facts'),/313-555-0142/);
  await p.evaluate(()=>{window.plan.fail=false;window.plan.slow=5000});await tap('#facts [data-a=research]');await tap('[data-a=goResearch]');await tap('.working [data-a=stopJob]');await f.getByText('Research stopped. What was there before stays.').waitFor();assert.equal(await p.evaluate(()=>window.stopped.length),1);
  // The next time it is there without paying again.
  const again=await s.start({view:'site',ai:'Example AI',address:'218 Birch St, Detroit, MI'});await again.$('#overview').waitFor();await again.tap('#siteTabs [data-v=contacts]');assert.match(await again.text('#facts'),/313-555-0142/);assert.equal((await again.asked('site')).length,0);
  assert.deepEqual(s.errors,[]);await s.close();done('research: price first, one request, progress elsewhere, failure and cancel keep everything, kept for the next time');
 }
 {
  // Only with the setting of the app does research start by itself, once for a site.
  const s=await open({plan:{view:'site',ai:'Example AI',research:'auto'}});await s.$('#address').fill('218 Birch St, Detroit, MI');await s.tap('#addressForm [type=submit]');await s.f.waitForFunction(()=>/313-555-0142/.test(document.querySelector('#facts')?.textContent));
  await s.tap('.nav [data-v=radar]');await s.tap('.nav [data-v=site]');assert.equal((await s.asked('site')).length,1);
  // Without an AI nothing paid is offered, and no name is guessed.
  const t=await s.start({view:'site'});await t.$('#address').fill('77 Alder, Detroit, MI');await t.tap('#addressForm [type=submit]');await t.$('#overview').waitFor();assert.equal(await t.$('[data-a=research]').count(),0);assert.doesNotMatch(await t.f.evaluate(()=>document.body.innerText),/Claude|OpenAI/);
  assert.deepEqual(s.errors,[]);await s.close();done('research by itself only when it is turned on, nothing paid without an AI');
 }
 {
  // A lead without a captured parcel: its brief opens at once and the city is asked beside it. The answer moves nobody.
  let wait=1500;const permit={address:'218 BIRCH ST',parcel_id:'01000218.',zip_code:'48201',latitude:42.3602,longitude:-83.0721,record_id:'BLD-1',issued_date:new Date(Date.now()-2*864e5).toISOString().slice(0,10),permit_type:'New',proposed_use_type:'Restaurant',current_use_type:'',use_group:'B'};
  const s=await open({say:w=>['parcel','footprint','checks'].includes(w)?wait:undefined,more:{permits:[permit],visits:[],places:[],sales:[]}}),{f,p,$,tap,text}=s,where=()=>f.evaluate(()=>FieldWorkspace.view),answered=()=>f.waitForFunction(()=>FieldWorkspace.site.state.focus?.parcel?.length>0);
  await tap('[data-a=scan]');await f.waitForFunction(()=>/218 BIRCH/i.test(document.querySelector('#leads').textContent));const brief=async()=>{await f.evaluate(()=>[...document.querySelectorAll('#leads [data-a=choose]')].find(b=>/218 BIRCH/i.test(b.textContent)).click());await tap('#detail [data-a=brief]');await $('#overview').waitFor()};
  await brief();assert.equal(await $('.sizes .main').count(),0);await tap('.nav [data-v=radar]');await answered();await p.waitForTimeout(200);assert.equal(await where(),'radar','Whoever has gone back to the Radar stays there');
  await tap('.nav [data-v=site]');assert.match(await text('.sizes'),/12,000 sq ft/);
  // The same while typing: the words and the cursor stay, the picture and the size come in.
  await f.evaluate(()=>{const w=FieldWorkspace;w.site.cache.clear();w.site.state.focus=null});await tap('.nav [data-v=radar]');await brief();await tap('#siteTabs [data-v=walk]');await $('#observations').type('Back door');await answered();await p.waitForTimeout(200);
  assert.equal(await f.evaluate(()=>document.activeElement.id),'observations');await p.keyboard.type(' open');assert.equal(await $('#observations').inputValue(),'Back door open');assert.equal(await $('#stage .psiCad').count(),1);assert.equal(await $('#switch').isHidden(),false);
  // The agency history is offered on every site, also when no report of it is loaded.
  await tap('.summary [data-a=agency]');await $('.fd').waitFor();assert.equal(await where(),'field');assert.match(await f.evaluate(()=>[...document.querySelectorAll('.fd input')].map(i=>i.value).join(' ')),/218 BIRCH/i);
  assert.deepEqual(s.errors,[]);await s.close();done('a quiet answer fills in the brief and moves nobody, agency history on every site');
 }
 {
  // Every button of the site page once, on every tab. Each does something and none breaks the page.
  const s=await open({plan:{view:'site',ai:'Example AI'}}),{f,p,$}=s,seen=new Set();
  await f.evaluate(()=>{window.print=()=>{window.printed=(window.printed||0)+1}});
  await $('#address').fill('218 Birch St, Detroit, MI');await s.tap('#addressForm [type=submit]');await $('#overview').waitFor();
  for(const tab of ['facts','contacts','walk','sources']){
   await s.tap('#siteTabs [data-v='+tab+']');
   const list=await f.evaluate(()=>[...document.querySelectorAll('#app [data-a],#bar [data-a]')].filter(b=>b.offsetParent&&!b.disabled).map(b=>b.dataset.a+'|'+(b.dataset.v||'')));
   for(const key of list)if(!seen.has(key)){
    seen.add(key);const [a,v]=key.split('|');await f.evaluate(([a,v])=>[...document.querySelectorAll('[data-a="'+a+'"]')].find(b=>(b.dataset.v||'')===v&&b.offsetParent)?.click(),[a,v]);await p.waitForTimeout(260);
    assert.deepEqual(s.errors,[],'after '+key);assert((await f.evaluate(()=>document.querySelector('#app').innerText.trim().length))>40,'empty page after '+key);
    await f.evaluate(()=>{if(document.querySelector('#modal[open]'))document.querySelector('#modal [data-a=close]').click()});
    if(await f.evaluate(()=>FieldWorkspace.view!=='site'))await s.tap('.nav [data-v=site]');await f.evaluate(t=>{if(FieldWorkspace.site.state.tab!==t)document.querySelector('#siteTabs [data-v='+t+']').click()},tab);
   }
  }
  assert(seen.size>20,[...seen].join(' '));assert.equal(await f.evaluate(()=>window.printed),1);assert.equal((await s.asked('site')).length,0,'No button starts a paid search without asking');await s.close();done(seen.size+' buttons of the site page');
 }
}).catch(e=>{console.error(e);process.exitCode=1});
