/* Run in Chromium to verify the bridge without Proposal Studio or customer data.
   The --live option queries all three Detroit municipal feeds. It cannot call paid services. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {once}=require('node:events');
(async()=>{
 const {makeServer}=await import('../server.mjs');
 const server=makeServer({apiKey:'',samKey:''});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 let b;
 try{
  b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
  const p=await b.newPage({viewport:{width:1440,height:920}});
  const errors=[],actions=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(r.url()===base+'/api/public')actions.push(r.postDataJSON().action)});
  await p.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin!==base)return route.abort();
   if(u.pathname==='/host.mjs')return route.fulfill({contentType:'text/javascript',body:readFileSync(join(__dirname,'../src/host.mjs'))});
   if(u.pathname==='/host')return route.fulfill({contentType:'text/html',body:`<!doctype html><main style="height:900px"></main>
   <script type="module">
   import {openIntelligence} from './host.mjs';
   window.reviews=[];
   openIntelligence({container:document.querySelector('main'),src:'/',
    records:async (data,signal)=>{
      const r=await fetch('/api/public',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
      if(!r.ok)throw Error();return r.json()
    },
    reviewDraft:async data=>{window.reviews.push(data);return window.reviews.length===2}
   });
   </script>`});
   return route.continue();
  });
  await p.goto(base+'/host');
  const ui=p.frameLocator('iframe');
  await ui.locator('#filter').fill('8101 Greenfield');
  await ui.locator('#detail [data-a=brief]').click();
  await ui.locator('.summary [data-a=walk]').click();
  const obs='Confirm access with facilities.';
  await ui.locator('#observations').fill(obs);
  // Turned down: the workspace says so. Accepted: the app has said it, and here only the note itself is marked.
  for(const expected of ['No notes added.','Added to a proposal.']){
   await ui.locator('[data-a=handoff]').click();
   await ui.getByText(expected,{exact:true}).waitFor();
  }
  const reviews=await p.evaluate(()=>window.reviews);
  assert.equal(reviews.length,2);assert.deepEqual(Object.keys(reviews[0]).sort(),['address','notes','site']);
  assert.equal(reviews[1].notes,obs);assert.match(reviews[0].address,/8101 Greenfield/i);
  assert.equal(actions.length,0);
  if(process.argv.includes('--live')){
   await ui.locator('.summary [data-a=header][data-v=radar]').click();
   await ui.locator('[data-a=scan]').click();
   await ui.locator('.head small').filter({hasText:/Scanned/}).waitFor({timeout:70000});
   assert.deepEqual(actions.sort(),['inspections','permits','sales']);
   console.log('Live Detroit records',await ui.locator('#cnt').textContent());
  }
  // Inside the app there is no cross of its own any more. The message behind it still closes the frame.
  assert.equal(await ui.locator('[data-a=exit]').count(),0);
  await p.frames()[1].evaluate(()=>IntelBridge.close());
  await p.locator('iframe').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);console.log('PASS same-origin frame, notes review cancellation and acceptance, cleanup');
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
