// Fingers and a pen on the map. In both engines: real taps, and the pointer events a touch screen sends for everything longer.
const assert=require('node:assert/strict'),{suite,serve,inApp}=require('./support.cjs'),{receiving}=require('./maps.cjs');
suite('fingers and pen',async({page:open})=>{
 const site=await serve(),page=await open({viewport:{width:393,height:800},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const map=receiving(),e=await inApp(site,page,{mapId:map.id,proposals:[{id:'birch',title:'Birch Street Diner',updated:1,revision:1,maps:[map]}]}),{f}=e,in_=e.inside();
 await f.locator('[data-a=pickPin]').first().waitFor();await page.waitForTimeout(1000);
 /** Moves fingers along: each is a list of [x, y] on the stage from 0 to 1. how: what the last event is, and how long it takes. */
 const fingers=(paths,{type='touch',end='pointerup',ms=240,rest=0}={})=>in_.evaluate(async({paths,type,end,ms,rest})=>{
  const view=document.getElementById('view'),r=view.getBoundingClientRect(),n=Math.max(4,Math.round(ms/16)),at=(p,t)=>{const k=t*(p.length-1),i=Math.min(p.length-2,Math.floor(k)),a=p[i],b=p[i+1]||a;return [a[0]+(b[0]-a[0])*(k-i),a[1]+(b[1]-a[1])*(k-i)]};
  const send=(name,id,[x,y])=>view.dispatchEvent(new PointerEvent(name,{pointerId:40+id,pointerType:type,isPrimary:!id,button:name==='pointermove'?-1:0,buttons:name==='pointerup'?0:1,clientX:r.left+x*r.width,clientY:r.top+y*r.height,bubbles:true,cancelable:true}));
  paths.forEach((p,i)=>send('pointerdown',i,p[0]));
  for(let k=1;k<=n;k++){await new Promise(requestAnimationFrame);if(k<=n)paths.forEach((p,i)=>send('pointermove',i,at(p,k/n)))}
  if(rest)await new Promise(ok=>setTimeout(ok,rest));
  paths.forEach((p,i)=>send(end,i,p.at(-1)));await new Promise(ok=>setTimeout(ok,60));
 },{paths,type,end,ms,rest});
 /** Where a spot of the site is on the stage right now, read from the picture's own camera. */
 const spots=()=>in_.evaluate(()=>window.spotsForTest());
 await in_.evaluate(()=>{const draw=MapScene.draw;window.last=null;const r=document.getElementById('view');MapScene.draw=(c,m,v)=>{const cam=draw(c,m,v);if(c===r)window.last={cam,m,v,k:c.width/r.clientWidth,w:c.width,h:c.height};return cam}});
 await in_.evaluate(()=>{window.spotsForTest=()=>{const {cam,m,v}=window.last,p=(x,y)=>cam.point(x,y).map((n,i)=>n/(i?window.last.h:window.last.w));return {pins:cam.marks.map(k=>[k.x/window.last.w,k.y/window.last.h]),anchors:m.pins.map(q=>p(q.x,q.y)),corner:p(0,0),zoom:v.zoom,angle:v.angle,pitch:v.pitch,at:m.pins.map(q=>[q.x,q.y]),objects:m.objects.map(o=>[o.x,o.y])}}});
 await e.act('fit');await page.waitForTimeout(500);
 const near=(a,b,by,what)=>assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<by,what+': '+a.map(n=>n.toFixed(3))+' and '+b.map(n=>n.toFixed(3)));

 // One finger turns 3D. A slip under a fingertip is still a tap, and neither moves a device.
 let s=await spots();await fingers([[[.3,.5],[.7,.55]]],{rest:120});let t=await spots();assert.ok(t.angle>s.angle+40,'turned '+(t.angle-s.angle));assert.deepEqual(t.at,s.at);
 await fingers([[t.pins[3],[t.pins[3][0]+.012,t.pins[3][1]+.01]]]);assert.match(await f.locator('#panel h3').innerText(),/Point 04/);assert.deepEqual((await spots()).at,s.at);
 await e.act('clear');
 // On the plan one finger moves the plan, also when it starts on a device that isn't picked.
 await f.locator('#cam2').tap();await page.waitForTimeout(700);s=await spots();await fingers([[s.pins[1],[s.pins[1][0]-.2,s.pins[1][1]-.15]]],{rest:120});t=await spots();assert.deepEqual(t.at,s.at,'nothing was moved by accident');near(t.corner,[s.corner[0]-.2,s.corner[1]-.15],.035,'the plan follows the finger');
 await e.act('fit');await page.waitForTimeout(600);
 // A picked device follows the finger, in one step that can be undone. When the system takes the touch away, it goes back.
 s=await spots();await fingers([[s.pins[1],s.pins[1]]]);const to=[.35,.55];await fingers([[s.pins[1],to]],{rest:80});t=await spots();near(t.pins[1],to,.04,'the device is under the finger');assert.equal(t.at.filter((p,i)=>p[0]!==s.at[i][0]||p[1]!==s.at[i][1]).length,1);
 await e.act('undo');assert.deepEqual((await spots()).at,s.at);await fingers([[(await spots()).pins[1],[.6,.6]]],{end:'pointercancel'});assert.deepEqual((await spots()).at,s.at,'a touch the system took away changes nothing');
 // A pen works the same way.
 await fingers([[(await spots()).pins[1],[.42,.5]]],{type:'pen',rest:80});near((await spots()).pins[1],[.42,.5],.04,'pen');await e.act('undo');await f.locator('[data-a=clear]').tap();
 // Two fingers: pinch at the spot between them, move along, and on 3D also turn.
 await page.waitForTimeout(300);s=await spots();await fingers([[[.4,.5],[.2,.5]],[[.6,.5],[.8,.5]]],{rest:60});t=await spots();assert.ok(t.zoom>2.5&&t.zoom<3.4,'zoom '+t.zoom);
 const mid=(a,b,k)=>[.5+(b[0]-.5)*k,.5+(b[1]-.5)*k];near(t.corner,mid(null,s.corner,t.zoom/s.zoom),.06,'the spot between the fingers stays');assert.equal(t.angle%360,0,'the plan stays upright');
 await fingers([[[.2,.4],[.35,.52]],[[.6,.4],[.75,.52]]],{rest:60});const u=await spots();near(u.corner,[t.corner[0]+.15,t.corner[1]+.12],.03,'two fingers move it');assert.ok(Math.abs(u.zoom-t.zoom)<.02);
 await f.locator('#cam3').tap();await page.waitForTimeout(800);s=await spots();await fingers([[[.3,.5],[.42,.32],[.5,.3]],[[.7,.5],[.58,.68],[.5,.7]]],{rest:60});t=await spots();assert.ok(Math.abs(t.angle-s.angle)>35,'two fingers turn it by '+(t.angle-s.angle));assert.deepEqual(t.at,s.at);
 // Move by tap: pick from the list, choose the action, tap the spot.
 await e.act('fit');await page.waitForTimeout(500);await f.locator('[data-a=pickPin]').nth(4).tap();await e.act('relocate');await page.waitForTimeout(700);await page.touchscreen.tap(...await e.spot(.3,.5));await page.waitForTimeout(150);s=await spots();near(s.pins[4],[.3,.5],.07,'moved by tap');assert.match(await f.locator('#panel h3').innerText(),/Point 05/);
 // A flick runs on after the finger is gone, and a touch stops it at once.
 await f.locator('[data-a=clear]').tap();await f.locator('#cam3').tap();await page.waitForTimeout(700);await fingers([[[.25,.5],[.75,.5]]],{ms:110});const a=(await spots()).angle;await page.waitForTimeout(140);const b=(await spots()).angle;assert.ok(b>a+1,'it runs on: '+a+' → '+b);await fingers([[[.5,.5],[.5,.5]]],{ms:40});const c=(await spots()).angle;await page.waitForTimeout(250);assert.ok(Math.abs((await spots()).angle-c)<.01,'a touch stops it');
 // The page itself never moves.
 assert.deepEqual(await in_.evaluate(()=>[scrollX,scrollY,document.documentElement.scrollTop,document.body.scrollTop,visualViewport.scale,getComputedStyle(document.getElementById('view')).touchAction]),[0,0,0,0,1,'none']);
 return 'tap, slip, turn, move, picked and unpicked devices, cancelled touches, pen, pinch, turn, move by tap, flick, page at rest';
});
