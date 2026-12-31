// Trackpad, mouse and wheel. In both engines, with the events each kind of device sends.
const assert=require('node:assert/strict'),{suite,serve,inApp,engine}=require('./support.cjs'),{receiving}=require('./maps.cjs');
suite('trackpad and mouse',async({page:open})=>{
 const site=await serve(),page=await open({viewport:{width:1440,height:900}}),map=receiving();
 const e=await inApp(site,page,{mapId:map.id,proposals:[{id:'birch',title:'Birch Street Diner',updated:1,revision:1,maps:[map]}]}),{f}=e,in_=e.inside();
 await f.locator('[data-a=pickPin]').first().waitFor();
 await in_.evaluate(()=>{const draw=MapScene.draw,own=document.getElementById('view');MapScene.draw=(c,m,v)=>{const cam=draw(c,m,v);if(c===own)window.last={cam,m,v,w:c.width,h:c.height};return cam};
  window.look=()=>{const {cam,m,v,w,h}=last,at=(x,y)=>{const p=cam.point(x,y);return [p[0]/w,p[1]/h]};return {zoom:v.zoom,angle:v.angle,pitch:v.pitch,plan:v.plan||v.pitch>89.9,corner:at(0,0),far:at(m.width,m.depth),pins:cam.marks.map(k=>[k.x/w,k.y/h]),at:m.pins.map(p=>[p.x,p.y]),middle:(p=>[p.x,p.y])(cam.floor(.7*w,.4*h))}};
  /** Many small steps from a trackpad, or whole clicks from a wheel, at a spot of the stage. */
  window.wheel=async(steps,{x=.7,y=.4,ctrlKey=false,click=0}={})=>{const r=own.getBoundingClientRect();for(const [dx,dy] of steps){const ev=new WheelEvent('wheel',{deltaX:dx,deltaY:dy,ctrlKey,clientX:r.left+x*r.width,clientY:r.top+y*r.height,bubbles:true,cancelable:true});Object.defineProperty(ev,'wheelDeltaY',{value:click?-Math.sign(dy)*click:-3*dy});own.dispatchEvent(ev);window.stopped=ev.defaultPrevented;await new Promise(requestAnimationFrame)}await new Promise(ok=>setTimeout(ok,60))};
  window.squeeze=async(steps,{x=.7,y=.4}={})=>{const r=own.getBoundingClientRect(),send=(t,scale,rotation)=>{const ev=new Event(t,{bubbles:true,cancelable:true});Object.assign(ev,{scale,rotation,clientX:r.left+x*r.width,clientY:r.top+y*r.height});own.dispatchEvent(ev);window.stopped=ev.defaultPrevented};send('gesturestart',1,0);for(const [s,a] of steps){send('gesturechange',s,a);await new Promise(requestAnimationFrame)}send('gestureend',...steps.at(-1));await new Promise(ok=>setTimeout(ok,60))}});
 const look=()=>in_.evaluate(()=>look()),wheel=(...a)=>in_.evaluate(a=>wheel(...a),a),squeeze=(...a)=>in_.evaluate(a=>squeeze(...a),a),near=(a,b,by,what)=>assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<by,what+': '+a.map(n=>n.toFixed(3))+' and '+b.map(n=>n.toFixed(3)));
 const [W,H]=await in_.evaluate(()=>{const v=document.getElementById('view');return [v.clientWidth,v.clientHeight]});
 await f.locator('#cam2').click();await page.waitForTimeout(700);await e.act('in');await page.waitForTimeout(500);
 // Two fingers on a trackpad move the site with them, in every direction, and the page stays where it is.
 let s=await look();await wheel(Array.from({length:12},()=>[-9,-5]));let t=await look();near(t.corner,[s.corner[0]+108/W,s.corner[1]+60/H],.004,'two fingers move');assert.equal(t.zoom,s.zoom);assert.equal(await in_.evaluate(()=>stopped),true);
 // A pinch zooms at the pointer: what lies there stays there.
 s=await look();await wheel(Array.from({length:10},()=>[0,-6]),{ctrlKey:true});t=await look();assert.ok(t.zoom>s.zoom*1.7&&t.zoom<s.zoom*2.1,'pinch '+t.zoom/s.zoom);near(t.middle,s.middle,.15,'the spot under the pointer');
 // Safari sends a pinch and a turn of its own. The plan stays upright, 3D turns along.
 s=await look();await squeeze([[1.1,3],[1.3,8],[1.5,14]]);t=await look();assert.ok(Math.abs(t.zoom/s.zoom-1.5)<.02,'Safari pinch '+t.zoom/s.zoom);near(t.middle,s.middle,.15,'the spot under the pointer in Safari');assert.equal(t.angle%360,0);assert.equal(await in_.evaluate(()=>stopped),true);
 await f.locator('#cam3').click();await page.waitForTimeout(800);s=await look();await squeeze([[1,5],[1,14],[1,24]]);t=await look();assert.ok(t.angle-s.angle>8&&t.angle-s.angle<26,'turned by '+(t.angle-s.angle));
 // A wheel zooms in whole clicks and swings there instead of jumping.
 await e.act('fit');await page.waitForTimeout(600);s=await look();await wheel([[0,-120]],{click:120});await page.waitForTimeout(20);const soon=(await look()).zoom;await page.waitForTimeout(600);t=await look();
 if(!await in_.evaluate(()=>/^(Mac|iP)/.test(navigator.platform))){assert.ok(t.zoom>1.25,'wheel '+t.zoom);assert.ok(soon<t.zoom-.01,'it swings: '+soon+' → '+t.zoom)}
 // The mouse carries what it grabs. A click that slips a little only picks.
 await f.locator('#cam2').click();await e.act('fit');await page.waitForTimeout(800);s=await look();const px=async p=>e.spot(...p),a=await px(s.pins[0]),b=await px([.45,.5]);
 await page.mouse.move(...a);await page.waitForTimeout(60);assert.equal(await in_.evaluate(()=>getComputedStyle(document.getElementById('view')).cursor),'pointer');await page.mouse.down();await page.mouse.move(a[0]+2,a[1]+1);await page.mouse.up();assert.deepEqual((await look()).at,s.at);assert.match(await f.locator('#panel h3').innerText(),/Point 01/);
 await page.mouse.down();for(let i=1;i<=12;i++)await page.mouse.move(a[0]+(b[0]-a[0])*i/12,a[1]+(b[1]-a[1])*i/12);await page.waitForTimeout(80);near((await look()).pins[0],[.45,.5],.01,'the device is under the pointer while it moves');await page.mouse.up();await page.waitForTimeout(80);
 t=await look();near(t.pins[0],[.45,.5],.01,'carried');await e.act('undo');assert.deepEqual((await look()).at,s.at);
 // Dragging the empty floor moves the plan and turns 3D. Shift, or another button, always moves.
 await f.locator('[data-a=clear]').click().catch(()=>{});const drag=async(p,q,shift)=>{const [x,y]=await px(p),[u,v]=await px(q);if(shift)await page.keyboard.down('Shift');await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=10;i++){await page.mouse.move(x+(u-x)*i/10,y+(v-y)*i/10);await page.waitForTimeout(12)}await page.waitForTimeout(110);await page.mouse.up();if(shift)await page.keyboard.up('Shift');await page.waitForTimeout(80)};
 s=await look();await drag([.5,.72],[.6,.6]);t=await look();near(t.corner,[s.corner[0]+.1,s.corner[1]-.12],.012,'the plan moves');assert.deepEqual(t.at,s.at);
 await f.locator('#cam3').click();await page.waitForTimeout(800);s=await look();await drag([.3,.12],[.6,.12]);t=await look();assert.ok(t.angle-s.angle>35,'turned '+(t.angle-s.angle));const c=await look();await drag([.3,.12],[.4,.12],true);t=await look();assert.equal(t.angle,c.angle);
 // A view change can be taken over while it swings: grabbing the site in the middle of it doesn't let it jump.
 await f.locator('#cam2').click();await page.waitForTimeout(130);s=await look();assert.ok(s.pitch>53&&s.pitch<89.9,'on its way '+s.pitch);await f.locator('#cam3').click();const jump=await in_.evaluate(async()=>{let most=0,was=look();for(let i=0;i<30;i++){await new Promise(requestAnimationFrame);const is=look();most=Math.max(most,Math.abs(is.pitch-was.pitch));was=is}return most});assert.ok(jump<8,'largest step '+jump+'°');
 return 'two fingers, pinch at the pointer, Safari’s own pinch and turn, wheel, carry, slip, drag, taking over a view change';
});
