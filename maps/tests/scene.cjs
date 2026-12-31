'use strict';
// The renderer without a browser: a canvas that only writes down what is painted. How things look is checked in picture.cjs.
const test=require('node:test'),assert=require('node:assert/strict');
let log=[];
const context=()=>{const state={};return new Proxy(state,{get:(t,k)=>k in t?t[k]:k==='measureText'?()=>({width:9}):/^create/.test(String(k))?()=>({addColorStop(){}}):(...a)=>{log.push([k,...a,k==='fill'||k==='stroke'?String(t[k+'Style']):''])},set:(t,k,v)=>(t[k]=v,true)})};
const canvas=(width=900,height=600)=>{const q=context();return {width,height,getContext:()=>q}};
globalThis.document={createElement:()=>canvas()};
for(const f of ['scene','data','planner','examples'])require('../src/'+f+'.js');
const {receiving,crowded}=require('./maps.cjs');
const paint=(m,v)=>{log=[];const cam=MapScene.draw(canvas(),m,v);return {cam,n:k=>log.filter(e=>e[0]===k).length,log}};
const live={angle:-16,pitch:52,live:true,unit:1.5,lod:5};

test('a crowded hall takes few strokes, because shapes built alike are painted together',()=>{
 // The first picture also fills the sheet with the numbers of 500 points.
 const m=crowded();paint(m,live);const {n}=paint(m,live);
 assert.ok(n('fill')<330,n('fill')+' fills for 300 shapes');assert.ok(n('stroke')<220,n('stroke')+' strokes');assert.equal(n('fillText'),0);
});
test('shapes come together only when nothing in between touches them',()=>{
 // Two crates with a machine that hides a part of the first and is hidden by the second: three times in turn, not two crates at once.
 const at=(kind,y)=>({id:kind+y,kind,x:20,y,w:8,d:6,angle:0,label:''}),far=(kind,x)=>({...at(kind,15),id:kind+x,x});
 const map=objects=>({width:60,depth:30,objects,pins:[]}),order=objects=>{const {log}=paint(map(objects),{...live,angle:0});return log.filter(e=>e[0]==='fill'&&['#584d41','#2e3c48'].includes(e.at(-1))).map(e=>e.at(-1))};
 const between=order([at('crate',8),at('machine',14),at('crate',20)]),apart=order([far('crate',10),far('machine',30),far('crate',50)]);
 assert.equal(between.length,3);assert.deepEqual(between.map(c=>c===between[1]),[false,true,false]);assert.equal(apart.length,2,'crates that nothing touches are one stroke');
});
test('a site that only moves is painted once',()=>{
 const m=crowded(),keep={},v=i=>({...live,keep,moving:i>0,panX:i*9,panY:-i*4});paint(m,v(0));
 paint(m,v(1));for(let i=2;i<9;i++){const {n}=paint(m,v(i));assert.ok(n('fill')<5,'frame '+i+' fills '+n('fill')+' times')}
 assert.ok(paint(m,{...v(9),angle:-15}).n('fill')>50,'turning paints it again');assert.ok(paint({...m,objects:m.objects.slice(1)},v(9)).n('fill')>50,'and so does a change');
 // Zoomed in, it is painted with some room around it, and again when that is used up.
 let times=0;const near=i=>({...live,keep,moving:true,zoom:3,panX:i*30,panY:0});for(let i=0;i<20;i++)if(paint(m,near(i)).n('fill')>50)times++;assert.ok(times<=4,'painted '+times+' times for 20 frames');
});
test('a slow device leaves out the lights of hundreds of points, and only those',()=>{
 const m=crowded(),all=paint(m,{...live,moving:true}).n('drawImage'),few=paint(m,{...live,moving:true,shine:0}).n('drawImage');assert.equal(all-few,m.pins.length);
 assert.equal(paint(receiving(),{...live,shine:0}).n('drawImage'),paint(receiving(),live).n('drawImage'));
});
test('the plan is the same camera seen from straight above',()=>{
 for(const m of [receiving(),...['hotel','warehouse','office'].map(Examples.map)]){
  const a=MapScene.lens(m,900,600,{plan:true}),b=MapScene.lens(m,900,600,{angle:0,pitch:90}),c=MapScene.lens(m,900,600,{angle:0,pitch:89.9});
  for(const [x,y] of [[0,0],[m.width,m.depth],[3,m.depth]]){assert.deepEqual(a.point(x,y),b.point(x,y));const p=a.point(x,y),q=c.point(x,y);assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<2)}
  const f=a.floor(...a.point(7,5));assert.ok(Math.abs(f.x-7)<1e-9&&Math.abs(f.y-5)<1e-9);
 }
});
test('every kind of shape can be painted from every side, small and large, for the screen and for print',()=>{
 for(const kind of MapScene.kinds)for(const angle of [0,37,90,200])for(const v of [{plan:true},{angle:-16,pitch:52},{angle:170,pitch:30},{angle:80,pitch:85}])for(const extra of [{},{live:true,unit:2,lod:5,object:0},{live:true,unit:2,lod:400}]){
  const m={width:60,depth:40,objects:[{kind,x:30,y:20,w:9,d:5,angle,label:kind==='shelf'?'Back bar':kind==='chair'?'Bar stool':''}],pins:[{type:'Monitor',x:31,y:20}]},{cam,log}=paint(m,{...v,...extra});
  assert.equal(cam.marks.length,1);assert.ok(log.every(e=>e.every(x=>typeof x!=='number'||Number.isFinite(x))),kind+' '+angle);
 }
});
test('print paints what it always did: no kept picture, no stamps',()=>{
 const {n}=paint(crowded(),{plan:true});assert.equal(n('drawImage'),0);assert.equal(n('fillText'),506);
});
