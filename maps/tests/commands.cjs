'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
for(const file of ['scene','data','planner','examples','commands'])require('../src/'+file+'.js');
const {run}=MapCommands;
const blank=()=>Model.normalize({width:48,depth:32,objects:[],pins:[],verified:true});
test('commands add fixtures and exact points without touching original',()=>{
 const original=blank(),m=run(original,'wall from 3,4 to 40,4; add room Office at 20,18 size 16x10\nadd rack at 12,12 size 5x7;add bait station at 3,4');
 assert.equal(original.objects.length,0);assert.equal(original.pins.length,0);assert.equal(original.verified,true);
 assert.equal(m.verified,false);assert.equal(m.objects[0].w,37);assert.equal(m.objects[1].label,'Office');
 assert.equal(m.objects[2].d,7);assert.equal(m.pins[0].type,'Bait station');assert.equal(m.pins[0].x,3);
 assert.equal(Model.check(m).length,0);assert.deepEqual(Model.normalize(m),m);
});
test('row includes both endpoints and sequential edits preserve identity',()=>{
 const a=run(blank(),'row of 5 monitors from 5,2 to 40,2');
 assert.deepEqual(a.pins.map(p=>p.x),[5,13.75,22.5,31.25,40]);
 a.pins[2].note='private';a.pins[2].where='west';a.pins[2].group='B';
 const b=run(a,'move 3 to 16,18; move device 3 left 2 ft');
 assert.deepEqual(b.pins[2],{...a.pins[2],x:14,y:18,where:''});
 const c=run(b,'move 3 to the top left corner; remove device 2');
 assert.equal(c.pins.length,4);assert.equal(c.pins[1].x,0);assert.equal(c.pins[1].y,0);assert.equal(c.pins[1].id,b.pins[2].id);
 assert.equal(a.pins[2].where,'west');
});
test('a whole row moves, is named and goes with one line',()=>{
 const m=run(blank(),'row of 6 monitors from 5,2 to 40,2');
 for(const text of ['move devices 1 to 5 down 2 ft','move 1-5 down 2 ft','shift points 1 through 5 south 2','move devices 1, 2, 3, 4 and 5 2 ft down','move device 1-3 down 2 ft; move 4 and 5 down 2 ft'])
  assert.deepEqual(run(m,text).pins.map(p=>p.y),[4,4,4,4,4,2],text);
 assert.deepEqual(run(m,'move devices 1, 2 and 4 to the right 1 ft').pins.map((p,i)=>Math.round((p.x-m.pins[i].x)*1000)/1000),[1,1,0,1,0,0]);
 assert.deepEqual(run(m,'remove devices 2 to 4').pins.map(p=>p.id),[0,4,5].map(i=>m.pins[i].id));
 assert.deepEqual(run(m,'label devices 1 and 6 Beside a door').pins.map(p=>p.where),['Beside a door','','','','','Beside a door']);
 const mixed=run(m,'add bait station at 8,20; add bait station at 12,20; add rack at 30,20 size 6x4; add rack at 40,20 size 6x4');
 assert.deepEqual(run(mixed,'move all bait stations down 2 ft').pins.map(p=>p.y),[2,2,2,2,2,2,22,22]);assert.deepEqual(run(mixed,'move all devices to the right 1.5 ft').pins.map((p,i)=>p.x-mixed.pins[i].x),Array(8).fill(1.5));
 assert.deepEqual(run(mixed,'move all racks 3 ft left').objects.map(o=>o.x),[27,37]);assert.equal(run(mixed,'remove all the monitors').pins.length,2);assert.equal(run(mixed,'remove all shapes').objects.length,0);assert.throws(()=>run(mixed,'move all fly lights up 1 ft'),/nothing called fly lights/);
 // One device and a place, as before.
 assert.deepEqual((({x,y})=>[x,y])(run(m,'move device 1 to 7,8').pins[0]),[7,8]);assert.deepEqual((({x,y})=>[x,y])(run(m,'move 1 to 7, 8').pins[0]),[7,8]);
 for(const bad of ['move devices 1 to 5 to 10,10','move devices 5 to 1 down 2 ft','move devices 1 to 9 down 2 ft','move devices 1 to 6 up 5 ft'])assert.throws(()=>run(m,bad),Error,bad);
 const s=run(blank(),'add rack at 10,10 size 4x6;add rack at 20,10 size 4x6');assert.deepEqual(run(s,'move shapes 1 and 2 down 3 ft').objects.map(o=>o.y),[13,13]);
});
test('shape addressing, decimals, rotation and relative moves',()=>{
 let m=run(blank(),'add a room "Break Room" at (10, 11) size 10 × 14; add rack at 25,20 6 by 5');
 m=run(m,'rotate shape 1 to 90 degrees;resize shape 1 to 12x14;move shape #1 2.5 feet east;remove shape 2');
 assert.equal(m.objects.length,1);assert.equal(m.objects[0].angle,90);assert.equal(m.objects[0].w,12);assert.equal(m.objects[0].x,12.5);
 assert.equal(m.objects[0].label,'Break Room');
});
test('outlines include closing edge, support concave geometry and reject self intersections',()=>{
 let m=run(blank(),'outline 1,1 38,1 38,20 1,20');assert.equal(m.objects.length,4);
 m=run(blank(),'polygon (0,0) (48,0) (48,16) (12,16) (12,32) (0,32) (0,0)');
 assert.equal(m.objects.length,6);assert.deepEqual(Model.check(m),[]);
 assert.throws(()=>run(blank(),'outline 0,0 5,5 0,5 5,0'));
});
test('unknown or invalid commands reject whole batch',()=>{
 const m=blank();for(const bad of ['','zzz','move device 2 left','remove shape 1','add monitor at 70,31','add rack at 1,1 size 10x6','add monitor at 1,1; add trap at 1,1','row of 501 traps from 1,1 to 8,2','wall from 0,0 to 0,0','move 1 to 5,6','add trap at -1,3','add room Office at 20,18 size 1x0']){
  assert.throws(()=>run(m,bad),Error,bad);assert.equal(m.pins.length,0);assert.equal(m.objects.length,0);
 }
 assert.throws(()=>run(m,'add trap at 1,1; nonsense'),/Command 2/);assert.equal(m.pins.length,0);
});
test('natural language and precise instructions can be combined',()=>{
 const a=run(blank(),'place four monitors along the north wall; add custom sensor at 5.5,16.5; move point 1 to 10,15;label pin 1 Behind reception');
 assert.equal(a.pins.length,5);assert.equal(a.pins[0].where,'Behind reception');assert.equal(a.pins[4].type,'Custom sensor');
});
test('a single, named landmark can reposition a numbered device',()=>{
 const input=Model.normalize(Examples.drawing('works'));
 const moved=run(input,'Move device 1 beside the Staff entrance');
 assert.ok(moved.pins[0].x>60 && moved.pins[0].y>30);
 assert.equal(input.pins[0].note,moved.pins[0].note);
 assert.equal(input.pins[0].id,moved.pins[0].id);
 assert.throws(()=>run(input,'Move 1 next to the missing unit'));
 assert.throws(()=>run(input,'Move 1 next to the door'));
});
