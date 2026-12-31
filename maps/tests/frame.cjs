// The line to the app: what is said, what is never said, and what happens when an answer fails, comes late or is called off.
const assert=require('node:assert/strict'),{suite,serve,inApp}=require('./support.cjs'),{diner}=require('./maps.cjs');
const birch=maps=>[{id:'birch',title:'Birch Street Diner',updated:Date.now(),revision:4,maps}];
suite('the line to the app',async({page:open})=>{
 const site=await serve();
 // Without an AI nothing online is offered, and one line says where it is connected.
 let page=await open({viewport:{width:1300,height:840}}),e=await inApp(site,page),{f}=e;
 await f.locator('#brief').waitFor();assert.equal(await f.locator('[data-a=draftAI]').count(),0);assert.match(await f.locator('#modal').innerText(),/connect it in the app’s Settings/);
 assert.equal(await f.locator('[data-a=draftLocal]').innerText(),'Quick sketch');await e.act('cancel');
 assert.equal(await f.locator('[data-a=locate]').count(),0);assert.equal(await f.locator('[data-a=locateLocal]').innerText(),'Quick sketch');
 await e.act('textEdit');assert.equal(await f.locator('[data-a=editMode]').count(),0);assert.match(await f.locator('#modal').innerText(),/Commands, one on each line/);assert.match(await f.locator('#modal').innerText(),/connect an AI in the app’s Settings/);
 await f.locator('#directions').fill('add monitor at 10,10');await e.act('previewEdit');await e.act('applyEdit');assert.equal(await f.locator('[data-a=pickPin]').count(),1);
 assert.deepEqual((await e.app(()=>app.heard)).map(d=>d.kind),['ps:ready']);await page.close();

 // The connected AI has its name on every button that asks it.
 page=await open({viewport:{width:1300,height:840}});e=await inApp(site,page,{mapId:'dining',ai:true,aiName:'OpenAI',proposals:birch([diner()])});f=e.f;
 const heard=k=>e.app(k=>app.heard.filter(d=>d.kind===k)).catch(()=>[]);
 assert.equal(await f.locator('[data-a=locate]').innerText(),'Place with OpenAI');await e.act('textEdit');assert.equal(await f.locator('[data-a=previewEdit]').innerText(),'Ask OpenAI');assert.equal(await f.locator('[data-a=editMode]').nth(1).innerText(),'Typed commands');
 const devices=()=>f.locator('[data-a=pickPin]').allTextContents(),before=await devices();
 const say=async(text,reply,late=0)=>{await page.evaluate(([reply,late])=>Object.assign(app,{reply,late}),[reply,late]);await f.locator('#directions').fill(text);await e.act('previewEdit')};
 // The words of the app are shown as they are, and the request is still there to be sent again.
 await say('Move the first monitor to the back door',{error:'OpenAI is overloaded right now. Try again in a minute.'});
 await f.locator('#err:not([hidden])').waitFor();assert.equal(await f.locator('#err').innerText(),'OpenAI is overloaded right now. Try again in a minute.');assert.equal(await f.locator('#directions').inputValue(),'Move the first monitor to the back door');
 assert.equal(await f.locator('#afterEdit').count(),0,'nothing on the device answers instead');assert.deepEqual(await devices(),before);
 // What an AI gets to see of a map
 const asked=await e.app(()=>app.heard.find(d=>d.kind==='ps:generate').input);assert.deepEqual(Object.keys(asked).sort(),['images','map','mode','text']);assert.equal(asked.mode,'revise');
 assert.deepEqual(Object.keys(asked.map.pins[0]).sort(),['group','type','x','y']);assert.doesNotMatch(JSON.stringify(asked),/PRIVATE|Beside the window|Birch|p1|dining/);
 // Stop: the app is told, the late answer is ignored, and the next request waits until the app is free again.
 await say('Add a monitor',null);await f.locator('#clock').waitFor();await e.act('stop');await f.locator('#directions').waitFor();
 let all=await e.app(()=>app.heard);assert.equal(all.at(-1).kind,'ps:stop');assert.equal(all.at(-1).requestId,all.at(-2).requestId);assert.equal(await f.locator('#err').isVisible(),false);assert.deepEqual(await devices(),before);
 const answer={result:{map:{width:40,depth:30,objects:asked.map.objects,assumptions:['The door swings inwards.'],pins:[{type:'Monitor',x:29,y:26,group:'A',originalIndex:1,where:'Left of the back door'},{type:'Fly light',x:20,y:4,group:'',originalIndex:0,where:'Above the counter'}]}}};
 await say('Move the first one to the back door, remove the second, add a fly light',answer);await f.locator('#afterEdit').waitFor();
 const words=await f.locator('#modal').innerText();assert.match(words,/1 device added · 1 device moved · 1 device removed/);assert.match(words,/takes its private note along/);assert.match(words,/The door swings inwards/);assert.deepEqual(await devices(),before,'a preview changes nothing');
 await e.act('applyEdit');await f.locator('#modal').waitFor({state:'hidden'});let map=await (await e.kept());for(let i=0;i<20&&!map;i++){await page.waitForTimeout(60);map=await e.kept()}
 assert.equal(map.pins[0].id,'p1');assert.equal(map.pins[0].note,'PRIVATE key under the mat');assert.equal(map.pins[0].where,'Left of the back door');assert.equal(map.pins[1].note,'');assert.equal(map.source,'OpenAI · change');assert.equal(map.verified,false);
 // An answer that cannot be used
 await e.act('textEdit');await say('Do something else',{result:{map:{width:40,depth:30,objects:[],assumptions:[],pins:[{type:'Monitor',x:1,y:1,group:'',originalIndex:7,where:''}]}}});await f.locator('#err:not([hidden])').waitFor();assert.match(await f.locator('#err').innerText(),/Nothing was changed/);await e.act('cancel');
 // More devices from words, shown before they are added
 await page.evaluate(()=>app.reply={result:{pins:[{type:'Monitor',x:5,y:5,where:'Inside the entrance',group:''}]}});await f.locator('#command').fill('A monitor inside the entrance');await e.act('locate');await f.locator('#proposed').waitFor();assert.equal(await f.locator('[data-a=pickPin]').count(),2);await e.act('acceptPins');assert.equal(await f.locator('[data-a=pickPin]').count(),3);
 // Somebody else's messages count for nothing
 await e.inside().evaluate(()=>{for(const source of [window,null])window.dispatchEvent(new MessageEvent('message',{data:{kind:'ps:init',proposals:[],ai:false},origin:location.origin,source}))});assert.equal(await f.locator('[data-a=locate]').innerText(),'Place with OpenAI');
 await page.close();

 // An app that never answers: after its own time the editor gives up, unchanged, with the words and the photo still there.
 page=await open({viewport:{width:1300,height:840}});await page.clock.install();e=await inApp(site,page,{ai:true,aiName:'Claude'});f=e.f;
 await f.locator('#brief').fill('A small diner');await e.act('draftAI');await f.locator('#clock').waitFor();await page.clock.fastForward(100000);assert.match(await f.locator('#clock').innerText(),/^1:4/);
 await page.clock.fastForward(70000);await f.locator('#err:not([hidden])').waitFor();assert.match(await f.locator('#err').innerText(),/No answer came back\. Your map is unchanged/);assert.equal(await f.locator('#brief').inputValue(),'A small diner');
 assert.match(await f.locator('[data-a=draftAI]').innerText(),/Draw with Claude/);assert.equal(await e.kept(),null);
 return 'no AI, its name, its errors, what it gets to see, stop, preview, unusable answers, time running out, foreign messages';
});
