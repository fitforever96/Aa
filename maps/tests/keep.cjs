// Nothing gets lost: an unfinished drawing stays on the device until it is attached or discarded.
const assert=require('node:assert/strict'),{suite,serve,inApp}=require('./support.cjs'),{diner}=require('./maps.cjs');
suite('nothing gets lost',async({page:open,browser})=>{
 const site=await serve(),context=await browser.newContext({viewport:{width:1200,height:800}}),page=await context.newPage();page.setDefaultTimeout(6000);
 const keys=(p=page)=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('ops-map-draft:')).sort());
 const type=async(e,text)=>{await e.act('textEdit');await e.f.locator('#directions').fill(text);await e.act('previewEdit');await e.act('applyEdit');await e.f.locator('#modal').waitFor({state:'hidden'})};
 const count=e=>e.f.locator('[data-a=pickPin]').count(),again=async(o,p=page)=>{await p.reload();await p.waitForFunction(()=>window.up);return inApp(site,p,o)};
 const map=diner(),proposals=m=>[{id:'birch',title:'Birch Street Diner',updated:Date.now(),revision:4,maps:[m]},{id:'meridian',title:'Meridian Works',updated:1,revision:1,maps:[]}];
 // Looking at a map leaves nothing behind, and closing it needs no question.
 let e=await inApp(site,page,{mapId:'dining',proposals:proposals(map)});await page.waitForTimeout(400);assert.deepEqual(await keys(),[]);await e.act('exit');await page.waitForFunction(()=>app.closed===1);
 // A change is kept for this proposal and this map. The window goes in the same moment.
 e=await again({mapId:'dining',proposals:proposals(map)});await type(e,'add monitor at 30,10');e=await again({mapId:'dining',proposals:proposals(map)});await e.f.locator('[data-a=goOn]').waitFor();
 assert.deepEqual(await keys(),['ops-map-draft:birch:dining']);assert.match(await e.f.locator('#modal').innerText(),/today at .* before it was attached: 3 devices/);assert.doesNotMatch(await e.f.locator('#modal').innerText(),/changed after that/);await e.act('goOn');assert.equal(await count(e),3);
 // Back to the map as it was: nothing to keep any more.
 await type(e,'remove device 3');await page.waitForTimeout(400);assert.deepEqual(await keys(),[]);await type(e,'add monitor at 30,10');
 // Leaving asks. Closing for later keeps it, also when the proposal's own map changes in the meantime.
 await e.act('exit');assert.match(await e.f.locator('#modal').innerText(),/not in a proposal yet/);await page.keyboard.press('Escape');assert.equal(await count(e),3);await e.act('exit');await e.act('leaveKept');await page.waitForFunction(()=>app.closed===1);
 const changed={...map,area:'Dining room and bar'};e=await again({mapId:'dining',proposals:proposals(changed)});assert.match(await e.f.locator('#modal').innerText(),/changed after that/);
 // Another map of this proposal, or another proposal, doesn't get to see it.
 e=await again({mapId:undefined,proposals:proposals(map)});await e.f.locator('#brief').waitFor();
 // Discarding is final and opens the saved map.
 e=await again({mapId:'dining',proposals:proposals(map)});await e.act('forget');assert.equal(await count(e),2);assert.deepEqual(await keys(),[]);
 // A refused save leaves everything where it is and says what to do. A save that works clears the copy.
 await type(e,'add monitor at 30,10');await page.evaluate(()=>app.refuse='This proposal was sold in the meantime.');await e.act('done');await e.act('attach');await e.f.locator('#err:not([hidden])').waitFor();
 assert.match(await e.f.locator('#err').innerText(),/^This proposal was sold in the meantime\. Your drawing is kept on this device\. Try again, choose another proposal, or close the map and open it again/);assert.deepEqual(await keys(),['ops-map-draft:birch:dining']);
 await page.evaluate(()=>app.refuse='');await e.act('attach');await page.waitForFunction(()=>app.closed===1);assert.deepEqual(await keys(),[]);assert.equal(await page.evaluate(()=>app.saved[0].map.pins.length),3);
 // A new map that was made for a proposal which is closed now is offered with the next new map.
 e=await again({proposals:proposals(map)});await e.act('cancel');await type(e,'add monitor at 5,5');e=await again({proposalId:'meridian',proposals:proposals(map).slice(1)});assert.match(await e.f.locator('#modal').innerText(),/not open any more/);await e.act('goOn');assert.equal(await count(e),1);assert.deepEqual(await keys(),['ops-map-draft:meridian:new']);await e.act('exit');await e.act('leaveLost');assert.deepEqual(await keys(),[]);
 // Two windows on one proposal: the other one's Done takes nothing away from this one.
 e=await again({proposals:proposals(map)});await e.act('cancel');await type(e,'add monitor at 7,7');await page.waitForTimeout(400);const two=await context.newPage();two.setDefaultTimeout(6000);const o=await inApp(site,two,{proposals:proposals(map)});await o.act('forget');await o.act('cancel');await type(o,'add trap at 9,9; add trap at 12,9');await o.act('done');await o.act('attach');await two.waitForFunction(()=>app.closed===1);
 e=await again({proposals:proposals(map)});await e.act('goOn');assert.equal(await count(e),1);
 // No room on the device: said once, and the drawing goes on.
 await page.evaluate(()=>{for(let n=2**20;n>8;n>>=1)try{for(let i=0;;i++)localStorage.setItem('full'+n+'-'+i,'x'.repeat(n))}catch{}});await type(e,'row of 40 monitors from 1,20 to 39,20');await e.f.locator('#toast').getByText('no room to keep').waitFor();assert.equal(await count(e),41);
 return 'kept at once, offered again, discarded, asked before leaving, refused and working saves, closed proposals, two windows, a full device';
});
