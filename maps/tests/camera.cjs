'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
require('../src/scene.js');require('../src/camera.js');
const map={width:72,depth:40,objects:[],pins:[]},stage=[1000,600];
const make=(still=false)=>{const c=Camera({lens:v=>MapScene.lens(map,...stage,v),stage:()=>stage,still:()=>still});c.open(false,-16,52);return c};
const lens=c=>MapScene.lens(map,...stage,c.view());
const run=(c,ms=1200,dt=16)=>{const seen=[];for(let t=0;t<ms;t+=dt){const on=c.step(dt);seen.push(c.view());if(!on)break}return seen};
const near=(a,b,by=1e-6)=>assert.ok(Math.abs(a-b)<=by,a+' is not '+b);

test('the plan and 3D are one continuous movement that ends exactly',()=>{
 const c=make();c.look(true);assert.equal(c.plan,true);
 let before=MapScene.lens(map,...stage,{angle:-16,pitch:52}).point(0,0),most=0;
 for(const v of run(c)){const p=MapScene.lens(map,...stage,v).point(0,0);most=Math.max(most,Math.hypot(p[0]-before[0],p[1]-before[1]));before=p}
 assert.ok(most<26,'one frame moved a corner by '+most+' px');assert.equal(c.view().plan,true);assert.equal(c.resting,true);
 const end=MapScene.lens(map,...stage,{plan:true}).point(0,0);near(before[0],end[0],.01);near(before[1],end[1],.01);
 c.look(false);run(c);near(c.view().angle,-16);near(c.view().pitch,52);
});
test('a view change can be taken over at any moment without a jump',()=>{
 for(const at of [32,96,180,300]){
  const c=make();c.look(true);run(c,at);const a=lens(c).point(10,10);
  c.look(false);c.step(4);const b=lens(c).point(10,10);assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<9,at+' ms: '+Math.hypot(a[0]-b[0],a[1]-b[1]));
  const v=c.view();c.turn(5,0);near(c.view().angle,v.angle+5);run(c);near(c.view().angle,-11,.03);near(c.view().pitch,52,.03);
 }
});
test('zooming keeps the spot under the pointer, at once and swinging',()=>{
 for(const swing of [false,true])for(const plan of [false,true]){
  const c=make();c.look(plan);run(c);const p=lens(c).floor(700,200);c.zoom(2.4,700,200,swing);
  for(let i=0;i<70;i++){c.step(16);const q=lens(c).point(p.x,p.y);near(q[0],700,.02);near(q[1],200,.02)}
  near(c.view().zoom,2.4,.001);
 }
});
test('two fingers move, zoom and turn around the spot between them',()=>{
 const c=make();c.zoom(2,500,300);const p=lens(c).floor(420,310);c.pinch({x:420,y:310},{x:450,y:280},1.3,12);
 const q=lens(c).point(p.x,p.y);near(q[0],450,.001);near(q[1],280,.001);near(c.view().zoom,2.6,1e-9);near(c.view().angle,-4);
});
test('looked at closely, the site turns around the middle of the stage and a change of view keeps it there',()=>{
 const c=make();c.zoom(4,200,200);const p=lens(c).floor(500,300);c.turn(35,8);let q=lens(c).point(p.x,p.y);near(q[0],500,.01);near(q[1],300,.01);
 c.look(true);run(c);q=lens(c).point(p.x,p.y);near(q[0],500,.05);near(q[1],300,.05);near(c.view().zoom,4,.01);
 c.look(true,true);run(c);near(c.view().zoom,1);near(c.view().panX,0);
});
test('a flick runs out softly and stops, and never leaves the site behind',()=>{
 const c=make();c.look(true);run(c);c.zoom(3,500,300);c.flick(1.5,.4,false);const seen=run(c,3000).map(v=>v.panX);
 const steps=seen.slice(1).map((x,i)=>x-seen[i]);assert.ok(steps.length>20&&steps.every((s,i)=>!i||s<=steps[i-1]+1e-9),'it slows down steadily');assert.equal(c.resting,true);
 c.flick(3,0,false);run(c,5000);assert.ok(Math.abs(c.view().panX)<=.485*3*1000+.001);
 c.flick(.01,.01,false);assert.equal(c.resting,true);
});
test('pitch stays in the range of 3D and keys glide',()=>{
 const c=make();c.turn(0,-90);near(c.view().pitch,25);c.turn(0,200);near(c.view().pitch,80);
 c.nudge(6,0);assert.ok(Math.abs(c.view().angle+16)<1e-9);run(c);near(c.view().angle,-10,.03);
});
test('without movement every change is there at once',()=>{
 const c=make(true);c.look(true);assert.equal(c.view().plan,true);assert.equal(c.step(16),false);
 c.zoom(2,300,300,true);near(c.view().zoom,2);c.flick(2,2,false);assert.equal(c.resting,true);c.look(false);near(c.view().pitch,52);
});
