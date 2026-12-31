// A whole map without a pointer: an outline with corners, a shape, a row of own devices that is moved, a name, undo, both views,
// a change in words, and Done into an earlier proposal. Then where the focus goes, and what the keys leave alone.
const assert=require('node:assert/strict'),{suite,serve,inApp}=require('./support.cjs'),{diner}=require('./maps.cjs');
suite('drawing without a pointer',async({page:open})=>{
 const site=await serve();let page=await open({viewport:{width:1440,height:900}}),e=await inApp(site,page),{f}=e;
 const key=async(k,n=1)=>{for(let i=0;i<n;i++)await page.keyboard.press(k)},text=t=>page.keyboard.insertText(t),heads=()=>f.locator('#heads').innerText(),kept=async()=>{await page.waitForTimeout(330);return e.kept()};
 await f.locator('#brief').waitFor();assert.equal(await e.focus(),'brief');
 // To the blank site with the Tab key, then its size
 for(let i=0;i<14&&await e.focus()!=='blank:';i++)await key('Tab');await key('Enter');await f.locator('#newWidth').waitFor();assert.equal(await e.focus(),'newWidth');await text('60');await key('Control+Enter');await f.locator('#modal').waitFor({state:'hidden'});
 assert.equal(await e.focus(),'view');assert.match(await heads(),/first corner/);
 // The cross starts in the middle of the site, and an L with six corners grows from there.
 const go=async(x,y)=>{for(const [k,n] of [[x<0?'ArrowLeft':'ArrowRight',Math.abs(x)],[y<0?'ArrowUp':'ArrowDown',Math.abs(y)]]){await key('Shift+'+k,Math.floor(n/5));await key(k,n%5)}};
 await go(-25,-15);assert.match(await heads(),/^5, 5 ft · Return sets the first corner/);await key('Enter');for(const [x,y] of [[50,0],[0,17],[-22,0],[0,13]]){await go(x,y);await key('Enter')}
 await go(3,0);await key('Enter');await key('Backspace');await go(-28,0);await key('Enter');assert.match(await heads(),/C closes the outline/);await key('c');
 let m=await kept();assert.equal(m.objects.length,6);assert.deepEqual(m.objects.map(o=>Math.round(o.w)),[50,17,22,13,28,30]);assert.ok(m.objects.every(o=>o.angle%90===0));
 // A counter from corner to corner
 await key('s');for(let i=0;i<12&&await e.focus()!=='shape';i++)await key('Tab');assert.equal(await e.focus(),'shape');await f.locator('#shape').focus();await page.keyboard.type('counter');await key('Escape');await go(-20,-10);await key('Enter');await go(8,3);await key('Enter');await key('Escape');
 m=await kept();assert.equal(m.objects[6].kind,'counter');assert.deepEqual([m.objects[6].w,m.objects[6].d],[8,3]);
 // A row of own devices
 await key('r');for(let i=0;i<12&&await e.focus()!=='dev';i++)await key('Tab');await key('Control+a');await text('Moth trap');await key('Tab');await key('Control+a');await text('5');await key('Enter');assert.equal(await e.focus(),'view');
 await go(-20,-12);await key('Enter');await go(24,0);await key('Enter');await key('Escape');m=await kept();assert.deepEqual(m.pins.map(p=>[p.type,p.x,p.y]),[0,1,2,3,4].map(i=>['Moth trap',10+6*i,8]));
 // The whole row two feet down with one line, seen before it is made, and back with one step
 await key('e');assert.equal(await e.focus(),'directions');await text('move devices 1 to 5 down 2 ft');await key('Control+Enter');await f.locator('#afterEdit').waitFor();assert.match(await f.locator('#modal').innerText(),/5 devices moved/);assert.deepEqual((await kept()).pins.map(p=>p.y),[8,8,8,8,8]);
 await key('Control+Enter');await f.locator('#modal').waitFor({state:'hidden'});assert.equal(await e.focus(),'view');assert.deepEqual((await kept()).pins.map(p=>p.y),[10,10,10,10,10]);
 await key('Control+z');assert.deepEqual((await kept()).pins.map(p=>p.y),[8,8,8,8,8]);await key('Control+Shift+z');assert.deepEqual((await kept()).pins.map(p=>p.y),[10,10,10,10,10]);await key('Control+z');await key('Control+y');assert.deepEqual((await kept()).pins.map(p=>p.y),[10,10,10,10,10]);
 // One device: next to next, fine and coarse steps as one step back, then words for its place
 await key('PageDown',2);assert.match(await f.locator('#panel h3').innerText(),/Point 02/);await key('ArrowRight',3);await key('Shift+ArrowDown');m=await kept();assert.deepEqual([m.pins[1].x,m.pins[1].y],[16.3,11]);await key('Control+z');assert.deepEqual((await kept()).pins[1].x,16);
 await key('Enter');assert.equal(await e.focus(),'where');await text('Beside the walk-in, d and e');await key('Control+Enter');assert.equal((await kept()).pins[1].where,'Beside the walk-in, d and e');await key('Escape');assert.equal(await e.focus(),'view');
 // Both views, closer, all of it, and the presentation
 const on=()=>f.locator('.segment .on').innerText();await key('Escape');await key('3');assert.equal(await on(),'3D');await key('2');assert.equal(await on(),'Plan');await key('3');await key('ArrowLeft',3);await key('+',2);await key('f');await key('p');await f.locator('#presenter h1').waitFor();assert.equal(await f.locator('#presenter h1').innerText(),'Five moth traps.');await key('ArrowRight');assert.equal(await f.locator('#presenter h1').innerText(),'Placement plan.');await key('Escape');assert.equal(await e.focus(),'view');
 // Done into an earlier proposal
 await key('d');assert.equal(await f.locator('[name=destination]:checked').inputValue(),'birch');await key('ArrowDown',2);assert.match(await f.locator('[data-a=attach]').innerText(),/^Attach to Harbor Clinic$/);await key('Control+Enter');await page.waitForFunction(()=>app.closed===1);
 const saved=await page.evaluate(()=>app.saved[0]);assert.equal(saved.proposalId,'harbor');assert.equal(saved.map.pins.length,5);assert.equal(saved.map.objects.length,7);assert.equal(saved.map.width,60);await page.close();

 // Keys that are faster than the first layout: the frame has no size yet, and everything still lands on the site.
 page=await open({viewport:{width:1200,height:800}});await page.goto(site.url);await page.waitForFunction(()=>window.up);
 await page.evaluate(()=>{app.proposals=[{id:'birch',title:'Birch Street Diner',updated:1,revision:1,maps:[]}];mount('birch');document.querySelector('iframe').style.display='none'});
 const early=()=>page.frames().find(x=>x.url().includes('ps=1'));for(let i=0;i<60&&!(early()&&await early().evaluate(()=>!!document.getElementById('brief')).catch(()=>false));i++)await page.waitForTimeout(50);
 await early().evaluate(()=>{
  const act=a=>document.querySelector('[data-a="'+a+'"]').click(),key=(key,n=1,o={})=>{for(let i=0;i<n;i++)document.getElementById('view').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...o}))};
  if(innerWidth)throw Error('the frame has a size');act('blank');act('makeBlank');
  key('w');key('ArrowLeft',20);key('ArrowUp',10);key('Enter');key('ArrowRight',30);key('Enter');key('ArrowDown',12);key('Enter');key('ArrowLeft',30);key('Enter');key('c');
  key('s');key('Enter');key('ArrowRight',4);key('ArrowDown',3);key('Enter');key('Escape');key('a');key('ArrowLeft',5);key('Enter');key('r');key('ArrowUp',5);key('Enter');key('ArrowRight',9);key('Enter');key('Escape');
  key('PageDown');key('ArrowDown',10);key('+');key('f');
 });
 await page.waitForTimeout(350);await page.evaluate(()=>{document.querySelector('iframe').style.display='block'});const first=await page.evaluate(()=>JSON.parse(localStorage.getItem('ops-map-draft:birch:new')).map);
 assert.deepEqual(first.objects.map(o=>[o.kind,Math.round(o.x),Math.round(o.y),Math.round(o.w)]),[['wall',25,10,30],['wall',40,16,12],['wall',25,22,30],['wall',10,16,12],['room',32,22,4]]);assert.equal(first.pins.length,5);assert.deepEqual([first.pins[0].x,first.pins[0].y],[25,21]);
 assert.ok([...first.objects,...first.pins].every(o=>Number.isFinite(o.x)&&Number.isFinite(o.y)));await page.close();

 page=await open({viewport:{width:1440,height:900}});e=await inApp(site,page,{mapId:'dining',proposals:[{id:'birch',title:'Birch Street Diner',updated:1,revision:1,maps:[diner()]}]});f=e.f;await f.locator('[data-a=pickPin]').first().waitFor();
 // From the front to the back with the Tab key: every area once, every stop visible.
 await e.inside().evaluate(()=>document.getElementById('exit').focus());const stops=[await e.focus()];for(let i=0;i<40;i++){await page.keyboard.press('Tab');const at=await e.inside().evaluate(()=>{const a=document.activeElement;if(!a||a===document.body||!document.hasFocus())return null;const r=a.getBoundingClientRect(),s=getComputedStyle(a);return {name:a.id||a.dataset.a+(a.dataset.v===undefined?'':':'+a.dataset.v),seen:r.width>0&&r.height>0,ring:s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2||!!a.closest('.agent')}});if(!at)break;assert.ok(at.seen,at.name+' is hidden');assert.ok(at.ring,at.name+' shows no focus');stops.push(at.name)}
 assert.deepEqual(stops,['exit','textEdit','present','done','site','mapMotion','cam3','view','in','out','fit','help','tool:select','tab:items','manual:','command','locateLocal:','pickPin:0'].map(n=>n.replace(/:$/,'')));
 // Inside a list and a bar the arrow keys move, and a number goes to that device.
 await page.keyboard.press('ArrowDown');assert.equal(await e.focus(),'pickPin:1');await page.keyboard.press('1');assert.equal(await e.focus(),'pickPin:0');await page.keyboard.press('Enter');assert.match(await f.locator('#panel h3').innerText(),/Point 01/);await page.keyboard.press('Escape');assert.equal(await e.focus(),'pickPin:0');
 // Every sheet gives the focus back to where it was.
 for(const [start,open_,sheet] of [['[data-a=textEdit]','Enter','#directions'],['#site','Enter','#title'],['#view','?','.keys'],['[data-a=manual]','?','.keys'],['#command','Control+Enter','']]){await f.locator(start).focus();const was=await e.focus();await page.keyboard.press(open_);if(!sheet)continue;await f.locator(sheet).waitFor();await page.keyboard.press('Escape');await f.locator('#modal').waitFor({state:'hidden'});assert.equal(await e.focus(),was,start)}
 // Letters are letters in a field, and keys of the browser and of a screen reader are left alone.
 await f.locator('#command').focus();await page.keyboard.type('endpwar?23f');assert.equal(await f.locator('#command').inputValue(),'endpwar?23f');assert.equal(await f.locator('#modal').isVisible(),false);await f.locator('#view').focus();
 const left=await e.inside().evaluate(()=>[['d',{ctrlKey:true}],['f',{metaKey:true}],['ArrowLeft',{altKey:true}],['ArrowRight',{ctrlKey:true,altKey:true}],['ArrowLeft',{metaKey:true}],['p',{ctrlKey:true}],['Tab',{}],['F6',{}]].filter(([key,o])=>!document.getElementById('view').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...o}))).map(x=>x[0]));assert.deepEqual(left,[]);
 // The licenses are two keys away.
 await page.keyboard.press('?');await f.locator('[data-a=notices]').focus();await page.keyboard.press('Enter');assert.match(await f.locator('.notices').innerText(),/Lucide Icons[^]*Mozilla|Apache License/);await page.keyboard.press('Escape');assert.equal(await e.focus(),'view');
 return 'cross, corners back and closed, shape, row, one typed line for all, undo, steps, words, views, presentation, Done; Tab order, focus, lists, letters in fields, foreign keys, licenses';
});
