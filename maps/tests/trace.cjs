'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/projection.js');
const {check,dimensions,floor,box,output}=require('../src/trace.js');
const c=[[.2,.17],[.75,.13],[.95,.91],[.07,.84]];
test('sloping floor on a perspective photograph maps to a rectangular world plane',()=>{
  check(c);
  for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){
    let u=i/20,v=j/20,screen=E.project(c,{x:u,y:v}),world=floor(c,screen);
    assert.ok(Math.abs(u-world.x)<1e-10);
    assert.ok(Math.abs(v-world.y)<1e-10);
  }
});
test('incorrect order, crossed corners, tiny or incomplete floors and taps outside are rejected',()=>{
  for(const bad of [c.slice(1),[...c].reverse(),[c[0],c[3],c[2],c[1]],[c[0],c[1],c[3],c[2]],[[.3,.1],[.31,.1],[.8,.8],[.2,.8]],[[.2,.1],[.8,.1],[.9,1.1],[.1,.8]]]){
    assert.throws(()=>check(bad),RangeError);
  }
  assert.throws(()=>floor(c,{x:.1,y:.1}),RangeError);
  assert.throws(()=>floor(c,{x:NaN,y:.67}),RangeError);
});
test('dimensions and fixtures respect bounds',()=>{
  for(const w of [0,-1,NaN,Infinity,7.99,2000.01,'25'])assert.throws(()=>dimensions(w,12),RangeError);
  assert.deepEqual(dimensions(8,2000),{width:8,depth:2000});
  const b=box({x:.9,y:.6},{x:.1,y:.3},20,40);
  assert.equal(b.x,10);assert.equal(b.y,18);
  assert.ok(Math.abs(b.w-16)<.002&&Math.abs(b.d-12)<.002);
  assert.throws(()=>box({x:.3,y:.3},{x:.3,y:.7},20,40),RangeError);
});
test('only editable geometry and public labels enter the returned drawing',()=>{
  const mark={kind:'pin',a:{x:.33,y:.45},type:'Floor drain',where:'Under sink',note:'hidden',photo:'internal'};
  const fixture={kind:'sink',a:{x:.22,y:.32},b:{x:.45,y:.48},label:'Main sink',dataUrl:'raw-photo'};
  const cfg={title:'West site',area:'Laundry',width:30,depth:26,walls:true,items:[fixture,mark],metadata:'secret',src:'raw-photo'};
  const result=output(cfg);
  assert.equal(result.objects.length,4);
  assert.equal(result.objects.filter(x=>x.kind==='wall').length,3);
  assert.deepEqual(result.pins,[{x:9.9,y:11.7,type:'Floor drain',where:'Under sink',note:'',group:''}]);
  assert.doesNotMatch(JSON.stringify(result),/raw-photo|internal|hidden|secret/);
  assert.throws(()=>output({...cfg,items:[mark,mark]}),RangeError);
  assert.throws(()=>output({...cfg,items:[...Array(298).fill(fixture)]}),RangeError);
  assert.throws(()=>output({...cfg,items:[{...fixture,kind:'javascript'}]}),RangeError);
});
