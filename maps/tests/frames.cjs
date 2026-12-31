// How smoothly a map moves: the time from one picture to the next while it turns, changes between 3D and plan, zooms, moves, and while
// a device is dragged. On its own it checks the usual sizes at normal speed. --all measures every size, also with the processor
// slowed four times, and prints a table. FOLDER measures another build. Chromium only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{suite,build,engine}=require('./support.cjs'),{receiving,crowded}=require('./maps.cjs');
const args=process.argv.slice(2),all=args.includes('--all'),only=(args.find(a=>a.startsWith('--only='))||'').slice(7),dir=args.find(a=>!a.startsWith('--'))||build();
const HOST=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#000"><iframe id="f" style="display:block;width:100vw;height:100dvh;border:0"></iframe><script>
addEventListener('message',e=>{if(e.data&&e.data.kind==='ps:ready')f.contentWindow.postMessage({kind:'ps:init',ai:false,aiName:'',proposalId:'p1',mapId:map.id,proposals:[{id:'p1',title:'Birch Street Diner',updated:Date.now(),revision:1,maps:[map]}]},location.origin)});
window.start=m=>{window.map=m;f.src='/Aa/map-editor/index.html?ps=1'}</script>`;
/** Notes, for every picture, how long the scripts before it took and how long after the last one it came. */
const probe=()=>{
 if(!/[?&]ps=1/.test(location.search))return;
 const S=window.__f={on:false,gap:[],work:[]},raf=window.requestAnimationFrame.bind(window);let spent=0,last=0;
 const timed=f=>function(...a){const s=performance.now();try{return f.apply(this,a)}finally{spent+=performance.now()-s}};
 window.requestAnimationFrame=f=>raf(timed(f));const add=EventTarget.prototype.addEventListener;
 EventTarget.prototype.addEventListener=function(t,f,o){return add.call(this,t,typeof f==='function'&&/^(pointer|lostpointer|wheel|gesture)/.test(t)?timed(f):f,o)};
 const tick=t=>{if(S.on){if(last){S.gap.push(t-last);S.work.push(spent)}last=t}else last=0;spent=0;raf(tick)};raf(tick);
};
const SIZES={computer:{viewport:{width:1440,height:900},deviceScaleFactor:2},iPhone:{viewport:{width:393,height:852},deviceScaleFactor:3,isMobile:true,hasTouch:true},iPad:{viewport:{width:1024,height:1366},deviceScaleFactor:2,isMobile:true,hasTouch:true}};
const at=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return +(s[Math.min(s.length-1,Math.floor(p*s.length))]||0).toFixed(1)};
if(engine!=='chromium'){console.log('PASS frame times: only measured in Chromium');process.exit()}
suite('frame times',async({browser})=>{
 const server=http.createServer((q,s)=>{const u=new URL(q.url,'http://x').pathname,f=path.join(dir,path.basename(u)),ok=u==='/Aa/'||fs.existsSync(f);s.writeHead(ok?200:404,{'content-type':u.endsWith('.js')?'text/javascript':'text/html'});s.end(u==='/Aa/'?HOST:ok?fs.readFileSync(f):'')});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const rows=[];
 for(const [size,options] of Object.entries(SIZES))for(const [name,make] of [['normal',receiving],['crowded',crowded]])for(const slow of size==='iPhone'&&all?[1,4]:[1]){
  const key=[size,name,slow>1?'slowed '+slow+' times':''].filter(Boolean).join(', ');if(!all&&(size==='iPad'||size==='computer'&&name==='crowded')||only&&!new RegExp(only).test(key))continue;
  const context=await browser.newContext(options),page=await context.newPage(),map=make(),touch=!!options.hasTouch;await page.addInitScript(probe);
  await page.goto('http://127.0.0.1:'+server.address().port+'/Aa/');await page.evaluate(m=>start(m),map);let f;for(let i=0;i<100&&!(f=page.frames().find(x=>x.url().includes('ps=1')));i++)await page.waitForTimeout(50);
  await f.waitForFunction(()=>document.querySelector('#site')?.textContent.trim().length>3&&!document.querySelector('dialog[open]'));await page.waitForTimeout(1300);
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:slow});
  const b=await f.evaluate(()=>{const r=document.querySelector('#view').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}}),mid={x:b.x+b.w/2,y:b.y+b.h/2},calm=n=>page.waitForTimeout(n*Math.sqrt(slow)),click=s=>f.evaluate(s=>document.querySelector(s).click(),s);
  const drag=async(x,y,dx,dy,ms)=>{
   if(touch)return cdp.send('Input.synthesizeScrollGesture',{x,y,xDistance:dx,yDistance:dy,speed:Math.round(Math.hypot(dx,dy)/ms*1000),gestureSourceType:'touch',preventFling:true});
   await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});const from=Date.now();for(let k=0;k<1;){k=Math.min(1,(Date.now()-from)/ms);await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+dx*k,y:y+dy*k,button:'left',buttons:1})}
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+dx,y:y+dy,button:'left',buttons:0,clickCount:1})};
  const measure=async(what,run)=>{
   await f.evaluate(()=>Object.assign(__f,{gap:[],work:[],on:true}));await run();const r=await f.evaluate(()=>{__f.on=false;return __f});await calm(350);
   rows.push({key,what,n:r.gap.length,gap:[at(r.gap,.5),at(r.gap,.95),at(r.gap,1)],work:[at(r.work,.5),at(r.work,.95),at(r.work,1)],late:r.gap.filter(v=>v>25).length});
  };
  const sx=b.w*.3,sy=b.h*.18;
  await measure('turning',async()=>{await drag(mid.x-sx,mid.y,2*sx,sy,900);await drag(mid.x+sx,mid.y+sy/2,-2*sx,-sy,900)});
  await measure('3D and plan',async()=>{for(const s of ['#cam2','#cam3','#cam2','#cam3']){await click(s);await page.waitForTimeout(480)}});
  await click('#cam2');await calm(700);
  await measure('zooming',async()=>{
   if(touch)for(const s of [2.6,1/2.6])await cdp.send('Input.synthesizePinchGesture',{x:mid.x,y:mid.y,scaleFactor:s,relativeSpeed:500,gestureSourceType:'touch'});
   else for(const d of [-1,1])for(let i=0;i<55;i++){await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:mid.x+60,y:mid.y+30,deltaX:0,deltaY:d*2.6,modifiers:2});await page.waitForTimeout(8)}});
  await click('[data-a=in]');await click('[data-v=pan]');await calm(500);
  await measure('moving',async()=>{await drag(mid.x-sx,mid.y-sy/2,2*sx,sy,900);await drag(mid.x+sx,mid.y+sy/2,-2*sx,-sy,900)});
  await click('[data-v=select]');await click('[data-a=fit]');await calm(800);
  const p=await f.evaluate(m=>{const r=document.querySelector('#view').getBoundingClientRect(),q=m.pins[Math.floor(m.pins.length/2)],[x,y]=MapScene.lens(m,r.width,r.height,{plan:true,zoom:1}).point(q.x,q.y);return {x:x+r.left,y:y+r.top}},map);
  if(touch){for(const type of ['touchStart','touchEnd'])await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchStart'?[{x:p.x,y:p.y,id:1}]:[]});await calm(500)}
  await measure('dragging a device',()=>drag(p.x,p.y,(p.x>mid.x?-1:1)*b.w*.35,(p.y>mid.y?-1:1)*b.h*.25,1200));
  await context.close();
 }
 server.close();const line=(...c)=>console.log(c.map((t,i)=>String(t).padEnd([34,20,26,26,10][i])).join(''));
 line('','','frame, ms','script, ms','late');for(const r of rows)line(r.key,r.what,r.gap.join(' / '),r.work.join(' / '),r.late+' of '+r.n);
 if(process.env.JSON_OUT)fs.writeFileSync(process.env.JSON_OUT,JSON.stringify(rows));
 if(!all&&!only)for(const r of rows){const who=r.key+', '+r.what;assert.ok(r.gap[0]<(r.key.includes('crowded')&&r.what==='turning'?34:21),who+': '+r.gap[0]+' ms in the middle');assert.ok(r.work[0]<8,who+': scripts take '+r.work[0]+' ms')}
 return 'median, 95th percentile and worst of each movement above';
});
