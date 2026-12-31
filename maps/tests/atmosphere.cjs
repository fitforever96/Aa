'use strict';
// Exercise the actual renderer, projection, presentation clock and callouts without a browser.
const test=require('node:test'),assert=require('node:assert/strict');
const {diner,crowded,receiving}=require('./maps.cjs');
let serial=0;
const frames=new Map();
globalThis.requestAnimationFrame=f=>{frames.set(++serial,f);return serial};
globalThis.cancelAnimationFrame=id=>frames.delete(id);
function step(t){
 const pending=[...frames.values()];frames.clear();
 for(const f of pending)f(t);
}
function canvas(width=900,height=600){
 const labels=[],paths=[];
 const ctx=new Proxy({measureText:s=>({width:s.length*6}),fillText:(...s)=>labels.push(s),moveTo:(...p)=>paths.push(p)},
  {get:(o,k)=>k in o?o[k]:/^create/.test(String(k))?()=>({addColorStop(){}}):()=>{}});
 return {getContext:()=>ctx,labels,paths,width,height};
}
globalThis.window=globalThis;
globalThis.document={createElement:()=>canvas()};
require('../src/scene.js');require('../src/atmosphere.js');
const unit=1.5,view={angle:-24,pitch:48,live:true,spatial:true,unit};
const css=([x,y])=>({x:x/unit,y:y/unit,type:'mouse'});
const pin=i=>({list:'pins',i}),shape=i=>({list:'objects',i});

test('fixture picking uses the current orientation, elevation, pan and device scale',()=>{
 const m=diner(),fx=MapAtmosphere(),base=canvas(),lights=canvas();
 m.pins=[];m.objects=[{...m.objects[1],angle:41,w:14,d:2,kind:'rack'}];
 const o=m.objects[0],r=o.angle*Math.PI/180,at=(dx,dy,z)=>[o.x+Math.cos(r)*dx-Math.sin(r)*dy,o.y+Math.sin(r)*dx+Math.cos(r)*dy,z];
 for(const angle of [-48,20,135]){
  const keep={};
  for(const panX of [0,8]){
   const cam=MapScene.draw(base,m,{...view,angle,keep,panX});
   const z=cam.fixtures[0].z;assert.ok(z>7);
   fx.mount(lights,m,cam,unit,600,400,null);
   assert.deepEqual(fx.pick(css(cam.point(...at(5.5,.6,z)))),shape(0));
   assert.deepEqual(fx.pick(css(cam.point(...at(-4.8,0,z/2)))),shape(0));
   assert.equal(fx.pick(css(cam.point(...at(11,9,0)))),null);
  }
 }
 fx.reset();assert.equal(frames.size,0);
});

test('the overlay respects filtered pins and never exposes technician notes',()=>{
 const m=diner(),before=JSON.stringify(m),fx=MapAtmosphere(),lights=canvas();
 const cam=MapScene.draw(canvas(),m,{...view,group:'A',plan:true});
 assert.deepEqual(cam.marks.map(k=>k.i),[0]);
 fx.pause(true);fx.mount(lights,m,cam,unit,600,400,pin(0));
 assert.equal(frames.size,0);assert.deepEqual(fx.pick(css(cam.point(8,18))),pin(0));
 assert.equal(fx.pick(css(cam.point(26,20))),null);
 assert.ok(lights.labels.some(([s])=>s.includes('Beside the window table')));
 assert.ok(!JSON.stringify(lights.labels).includes('PRIVATE'));
 fx.point(shape(1));assert.ok(lights.labels.some(([s])=>s.includes('Window table')));
 fx.pause(false);step(1);step(18);assert.equal(frames.size,1);fx.sleep(true);assert.equal(frames.size,0);
 fx.sleep(false);assert.equal(frames.size,1);fx.reset();assert.equal(frames.size,0);
 assert.equal(JSON.stringify(m),before);
});

test('both Present angles orbit smoothly, keeping the tapped pin and callout attached through pause and resume',()=>{
 for(const angle of [-16,138]){
  const m=diner(),before=JSON.stringify(m),fx=MapAtmosphere(),lights=canvas(),site=canvas();
  let pose,cam,prev,offset;
  const render=v=>{pose=v;return cam=MapScene.draw(site,m,v)};
  fx.mount(lights,m,null,unit,600,400,null,{view:{...view,angle},render});
  assert.equal(pose.angle,angle);fx.point(pin(0),true);fx.point(null);
  for(let i=1;i<=150;i++){
   step(i*16.67);const mark=cam.marks[0],p=css([mark.x,mark.y]);
   assert.deepEqual(fx.pick(p),pin(0));
   const [text,x]=lights.labels.at(-2);assert.match(text,/Monitor/);
   if(!offset)offset=x-p.x;
   assert.ok(Math.abs(x-p.x-offset)<.01,'the label tracks its marker');
   if(prev)assert.ok(Math.hypot(p.x-prev.x,p.y-prev.y)<1,'no single-frame jumps');
   prev=p;
  }
  assert.ok(Math.abs(pose.angle-angle)>4);assert.notEqual(pose.pitch,view.pitch);
  const saved=pose;
  fx.pause(true);assert.equal(frames.size,0);step(9000);assert.equal(pose,saved);
  fx.pause(false);step(10000);step(10016.67);assert.ok(Math.abs(pose.angle-saved.angle)<.1);
  fx.reset();assert.equal(frames.size,0);assert.equal(before,JSON.stringify(m));
 }
});

test('the overhead presentation and editor animate without redrawing the model',()=>{
 for(const m of [receiving(),crowded(),{...diner(),pins:[],objects:[]}]){
  const fx=MapAtmosphere(),lights=canvas(),site=canvas();
  let renders=0;
  const render=v=>{renders++;return MapScene.draw(site,m,v)};
  fx.mount(lights,m,null,unit,600,400,null,{view:{...view,plan:true},render});
  step(17);step(34);step(51);
  assert.equal(renders,1);assert.ok(lights.paths.length>0);
  fx.reset();assert.equal(frames.size,0);
 }
});

test('the screen palette leaves print colours and mark positions unchanged',()=>{
 const m=diner(),screen=MapScene.draw(canvas(),m,view),print=MapScene.draw(canvas(),m,{...view,live:false});
 assert.equal(screen.marks[0].color,MapScene.signals(m).get('Monitor'));
 assert.equal(print.marks[0].color,'#ff204d');assert.equal(print.fixtures,undefined);
 for(const k of ['x','y','anchorY','r'])assert.equal(screen.marks[0][k],print.marks[0][k]);
});

test('a slow device gets fewer pictures of the light, and the presented site rests when even that is too much',()=>{
 const m=diner(),lights=canvas(),site=canvas();let again=null;
 /** Runs for so many seconds. Whoever paints a picture needs its time for it, and the screen has a beat of its own. */
 function run(fx,seconds,cost,from=0,beat=16.7){
  let t=from,painted=0,seen=lights.paths.length;
  while(t<from+seconds*1000){step(t);const drew=lights.paths.length>seen;seen=lights.paths.length;painted+=drew;t+=drew?Math.max(beat,Math.ceil(cost/beat)*beat):beat;again?.()}
  return {painted,t};
 }
 const cam=MapScene.draw(canvas(),m,view),fresh=()=>{const fx=MapAtmosphere();fx.mount(lights,m,cam,unit,600,400,null);return fx};
 let fx=fresh();assert.ok(run(fx,3,5).painted>150,'a fast device keeps every picture');fx.reset();
 // A phone that saves its battery shows 30 frames a second. That is no slow phone.
 fx=fresh();const saving=run(fx,4,5,0,33.4),later=run(fx,3,5,saving.t,33.4).painted;assert.ok(later>=85,'all of the 30 a second: '+later);fx.reset();
 fx=fresh();const slow=run(fx,4,45),after=run(fx,3,45,slow.t);
 assert.ok(after.painted>=22&&after.painted<=48,'a slow one gets '+after.painted+' in three seconds');
 fx.reset();fx.mount(lights,m,cam,unit,600,400,null);assert.ok(run(fx,2,45,after.t).painted<=32,'and keeps what was learned after a gesture');fx.reset();
 // In Present the app draws the site again whenever it is asked to, with the next frame.
 let renders=0,asked=false;const sharp=[],show={view,render:v=>{renders++;return MapScene.draw(site,m,v)}};
 fx=MapAtmosphere(()=>{asked=true});assert.equal(fx.sharpness(m),1);fx.mount(lights,m,null,unit,600,400,null,show);
 again=()=>{if(asked){asked=false;sharp.push(fx.sharpness(m));fx.mount(lights,m,null,unit,600,400,null,show)}};
 const heavy=run(fx,9,140);
 assert.ok(sharp[0]<1,'the site is asked for again, less sharp');assert.equal(sharp.at(-1),1,'and once more in full, where it stops');
 const at=renders;run(fx,3,20,heavy.t);assert.equal(renders,at,'the site stands still under the light');
 fx.reset();assert.equal(frames.size,0);
});
