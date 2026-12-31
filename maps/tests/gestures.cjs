'use strict';
// Which device sends which wheel steps, and that everything between two frames is used once. Without a browser.
const test=require('node:test'),assert=require('node:assert/strict');
const make=platform=>{
 const heard={},calls=[];Object.defineProperty(globalThis,'navigator',{value:{platform},configurable:true});
 delete require.cache[require.resolve('../src/gestures.js')];require('../src/gestures.js');
 const view={clientWidth:1000,clientHeight:500,addEventListener:(t,f)=>heard[t]=f,getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){},classList:{add(){},remove(){}}};
 const camera={plan:false,stop(){calls.push(['stop'])},...Object.fromEntries(['turn','move','zoom','pinch','flick'].map(k=>[k,(...a)=>calls.push([k,...a])]))};
 const ed={wake(){},hit:()=>null,hand:()=>false,press:()=>true,hover(){},tap:(...a)=>calls.push(['tap',...a]),lift:()=>false,carry(){},drop(){},revert(){}};
 const g=Gestures(view,camera,ed);let now=0;
 const send=(type,o)=>heard[type]({timeStamp:now+=8,preventDefault(){},clientX:500,clientY:250,deltaMode:0,deltaX:0,deltaY:0,button:0,pointerId:1,pointerType:'touch',...o});
 return {send,on:o=>Object.assign(ed,o),rest:()=>now+=400,frame:()=>{calls.length=0;g.apply();return calls.filter(c=>c[0]!=='stop')},calls,camera,g};
};
test('a wheel zooms, a trackpad moves, whatever the computer',()=>{
 for(const [platform,name,o,does] of [
  ['Win32','a mouse on Windows',{deltaY:100,wheelDeltaY:-120},'zoom'],['Win32','a mouse with a scaled screen',{deltaY:66.67,wheelDeltaY:-120},'zoom'],['Win32','a trackpad on Windows',{deltaY:3.3,wheelDeltaY:-4},'move'],
  ['Win32','a mouse in Firefox',{deltaY:3,deltaMode:1},'zoom'],['Linux x86_64','a trackpad that goes sideways',{deltaX:12,deltaY:2,wheelDeltaY:-6},'move'],
  ['MacIntel','a mouse on a Mac',{deltaY:4.000244140625,wheelDeltaY:-12},'zoom'],['MacIntel','a fast wheel on a Mac',{deltaY:36.0021,wheelDeltaY:-108},'zoom'],['MacIntel','a trackpad on a Mac',{deltaY:4,wheelDeltaY:-12},'move'],['MacIntel','a trackpad on a zoomed page',{deltaY:.909,wheelDeltaY:-3},'move'],
 ]){
  const m=make(platform);m.send('wheel',o);const now=[...m.calls,...m.frame()].map(c=>c[0]).filter(k=>k!=='stop');assert.deepEqual(now,[does],name);
 }
});
test('the first step decides for the whole movement',()=>{
 const m=make('MacIntel');for(const n of [1,4,12,40,12,4])m.send('wheel',{deltaY:n,wheelDeltaY:-3*n});assert.deepEqual(m.frame(),[['move',0,-73]],'six steps, one movement');
 m.rest();m.send('wheel',{deltaY:-8,ctrlKey:true,wheelDeltaY:24});m.send('wheel',{deltaY:-8,ctrlKey:true,wheelDeltaY:24});const [[k,by,x,y],...rest]=m.frame();assert.equal(k,'zoom');assert.ok(Math.abs(by-Math.exp(16*.0105))<1e-9);assert.deepEqual([x,y,rest.length],[500,250,0]);
});
test('a finger that slips is a tap, one that moves turns the view from there on, and many moves are used once',()=>{
 const m=make('iPhone');m.send('pointerdown',{});m.send('pointermove',{clientX:505,clientY:254});assert.deepEqual(m.frame(),[]);m.send('pointerup',{clientX:505,clientY:254});assert.equal(m.calls.at(-1)[0],'tap');
 m.send('pointerdown',{});m.send('pointermove',{clientX:512});const [[k,by]]=m.frame();assert.equal(k,'turn');assert.ok(Math.abs(by-3*154/1000)<1e-9,'only what is beyond the slack');for(const x of [520,530,540])m.send('pointermove',{clientX:x});assert.deepEqual(m.frame(),[['turn',28*154/1000,0]]);
 m.send('pointerup',{clientX:560});assert.equal(m.calls.filter(c=>c[0]==='flick').length,1);assert.equal(m.calls.filter(c=>c[0]==='tap').length,0);
});
test('a pull that is over before the first picture still arrives, short of the slack at most',()=>{
 for(const [type,slack] of [['touch',9],['mouse',3],['pen',5]]){
  const m=make('Win32'),ed=[];m.on({hit:()=>({list:'pins',i:0}),lift:(f,p)=>{ed.push(['lift',p.x]);return true},carry:p=>ed.push(['carry',p.x]),drop:()=>ed.push(['drop'])});
  m.send('pointerdown',{pointerType:type});for(const x of [560,640,700])m.send('pointermove',{pointerType:type,clientX:x});m.send('pointerup',{pointerType:type,clientX:700});
  assert.deepEqual(ed,[['lift',500+slack],['carry',700],['drop']],type);
 }
});
test('two fingers: a pinch that is not quite straight doesn’t turn the site, a clear turn does',()=>{
 const m=make('iPhone'),two=(a,b)=>{m.send('pointermove',{pointerId:1,clientX:a[0],clientY:a[1]});m.send('pointermove',{pointerId:2,clientX:b[0],clientY:b[1]});return m.frame()[0]};
 m.send('pointerdown',{pointerId:1,clientX:400});m.send('pointerdown',{pointerId:2,clientX:600});m.frame();let p=two([380,246],[620,254]);assert.equal(p[0],'pinch');assert.ok(Math.abs(p[3]-1.2)<.01);assert.equal(p[4],0);
 p=two([390,200],[610,300]);assert.ok(p[4]>15,'turned by '+p[4]);
 // The finger that stays longer moves nothing by itself.
 m.send('pointerup',{pointerId:1,clientX:390,clientY:200});m.send('pointermove',{pointerId:2,clientX:612,clientY:303});assert.deepEqual(m.frame(),[]);m.send('pointerup',{pointerId:2,clientX:612,clientY:303});assert.equal(m.calls.filter(c=>c[0]==='tap').length,0);assert.equal(m.g.held,false);
});
test('what happens between two frames is drawn with the next one, even when the fingers are gone by then',()=>{
 const drawn=m=>{m.calls.length=0;return m.g.apply()};
 const m=make('iPhone');m.send('pointerdown',{pointerId:1,clientX:400});m.send('pointerdown',{pointerId:2,clientX:600});m.send('pointermove',{pointerId:1,clientX:350});m.send('pointermove',{pointerId:2,clientX:650});
 m.send('pointerup',{pointerId:2,clientX:650});m.send('pointerup',{pointerId:1,clientX:350});
 assert.equal(m.calls.filter(c=>c[0]==='pinch').length,1,'the whole pinch, once');assert.equal(drawn(m),true,'so there is something new to show');assert.deepEqual(m.calls,[],'which isn’t used a second time');assert.equal(drawn(m),false);
 const n=make('iPhone');n.send('pointerdown',{});n.send('pointermove',{clientX:640});n.rest();n.send('pointerup',{clientX:640});assert.equal(n.calls.filter(c=>c[0]==='turn').length,1);assert.equal(drawn(n),true,'a turn as well');assert.equal(drawn(n),false);
 const o=make('iPhone');o.send('pointerdown',{});o.send('pointerup',{});assert.equal(drawn(o),false,'a tap moves nothing');
});
