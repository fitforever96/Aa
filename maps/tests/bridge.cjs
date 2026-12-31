// Cross-window contract test using a fictional host and simulated vision callback.
// host.mjs is the adapter as it was supplied, so this also proves that the editor still keeps to HOST.md.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{suite,serve}=require('./support.cjs');
suite('the supplied host adapter',async({page:open})=>{
const page=await open({viewport:{width:1300,height:830}});
const site=await serve({'/Aa/host.mjs':fs.readFileSync(path.join(__dirname,'host.mjs')),'/Aa/':`<!doctype html><body style="margin:0"><div style="height:100vh" id="container"></div><script type="module">
 import {openMapEditor} from "/Aa/host.mjs";
 window.items=[{id:"previous",title:"Old draft",updated:1,revision:3,maps:[]},{id:"current",title:"New draft",updated:2,revision:4,maps:[]},{id:"locked",title:"Sold",updated:3,revision:1,maps:[],sold:true}];
 window.draws=[];window.mount=(proposalId,mapId)=>openMapEditor({container,proposalId,mapId,src:'/Aa/map-editor/index.html',listProposals:async()=>items,
 generate:async input=>{
   draws.push(input);
   if(input.mode==='revise')return {map:{...input.map,pins:[{...input.map.pins[0],originalIndex:1,x:21.75,where:'Beside the wall'}],assumptions:['Check placement.']}};
   if(input.mode==='place')return {pins:[{type:'Custom',x:4.25,y:4.75,where:'Inside office',note:'',group:''}]};
   return {map:{width:40,depth:20,title:'Mock photo',area:'Office',objects:[{kind:'wall',x:20,y:.15,w:40,d:.3,angle:0,label:'Partition'}],assumptions:['Verify dimensions.'],pins:[]}};
 },
 save:async ({proposalId,expectedRevision,map})=>{let p=items.find(p=>p.id===proposalId);if(p.revision!==expectedRevision)throw Error('Stale');
   p.maps=p.maps.filter(t=>t.id!==map.id).concat(map);p.revision++}
 });
 await mount('current');
 </script>`});
await page.goto(site.url);const f=page.frameLocator('iframe');
const click=async name=>f.locator('[data-a="'+name+'"]:visible').first().click();
const picture=await page.evaluate(()=>{let c=document.createElement('canvas');c.width=80;c.height=50;c.getContext('2d').fillRect(5,5,40,30);return c.toDataURL('image/jpeg').split(',')[1]});
assert.equal(await f.locator('#siteName').inputValue(),'New draft');
const [file]=await Promise.all([page.waitForEvent('filechooser'),click('photo')]);await file.setFiles({name:'fictional.jpg',mimeType:'image/jpeg',buffer:Buffer.from(picture,'base64')});await f.locator('.thumb').waitFor();await click('draftAI');
await f.locator('#modal').waitFor({state:'hidden'});await click('tab');await f.locator('#command').fill('Place one custom point in the office');await click('locate');await click('acceptPins');
await click('pickPin');await f.locator('#note').fill('PRIVATE field');await click('textEdit');await f.locator('#directions').fill('Move the first device beside the wall.');await click('previewEdit');await click('applyEdit');
await click('done');assert.equal(await f.locator('[name=destination]').count(),2);assert.equal(await f.locator('[name=destination]:checked').inputValue(),'current');await f.locator('[name=destination][value=previous]').check();assert.match(await f.locator('[data-a=attach]').innerText(),/Attach to Old draft/);await click('attach');
await page.waitForSelector('iframe',{state:'detached'});
const cap=await page.evaluate(()=>({items,draws,storage:localStorage.length}));assert.equal(cap.storage,0);assert.equal(cap.items[0].maps.length,1);assert.equal(cap.items[0].maps[0].pins.length,1);assert.equal(cap.items[1].maps.length,0);
assert.equal(cap.items[0].maps[0].pins[0].x,21.75);assert.equal(cap.items[0].maps[0].pins[0].note,'PRIVATE field');assert(!JSON.stringify(cap.draws).includes('PRIVATE'));assert.equal(cap.draws[0].images.length,1);assert.equal(cap.draws[1].images.length,0);assert(!JSON.stringify(cap.items).includes('base64'));
await page.evaluate(()=>mount('previous',items[0].maps[0].id));await click('pickPin');await f.locator('#xx').fill('8.3');await f.locator('#where').fill('West entrance');await click('done');await click('attach');await page.waitForSelector('iframe',{state:'detached'});
const updates=await page.evaluate(()=>items[0]);assert.equal(updates.maps.length,1);assert.equal(updates.maps[0].pins[0].x,8.3);assert.equal(updates.maps[0].pins[0].where,'West entrance');
await page.evaluate(()=>mount('previous',items[0].maps[0].id));await click('done');await page.evaluate(()=>items[0].revision++);await click('attach');await f.locator('#err').waitFor();assert.match(await f.locator('#err').innerText(),/changed/);
return 'photo and placement callbacks (simulated), previous proposal, edit in place, lock checks, revision conflict, no local copy';
});
