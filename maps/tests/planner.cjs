'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../src/planner.js');require('../src/examples.js');
const {draft,place}=globalThis.Planner,{drawing:example}=globalThis.Examples;

function boundsCheck(m){
  const {width:W,depth:D}=m;
  assert.ok(m.title&&m.area&&m.assumptions.length);
  assert.ok(W>=8&&D>=8&&W<=2000&&D<=2000);
  assert.ok(m.pins.length<=500&&m.objects.length<=300);
  for(const p of m.pins){
    assert.ok(p.type&&p.where&&['','A','B'].includes(p.group));
    assert.ok(p.x>=0&&p.x<=W&&p.y>=0&&p.y<=D,p.where);
  }
  for(const o of m.objects){
    const {x,y,w,d,angle}=o;
    const [sx,sy]=angle%180?[d,w]:[w,d];
    assert.ok(w>=.01&&d>=.01&&x-sx/2>=0&&y-sy/2>=0&&x+sx/2<=W&&y+sy/2<=D,JSON.stringify(o));
  }
}
test('hotel bar is a modeled aisle between the shelf and counter, with six drains',()=>{
  const m=example('hotel');boundsCheck(m);
  const bar=m.objects.find(o=>o.kind==='bar'), shelf=m.objects.find(o=>o.kind==='shelf');
  assert.equal(m.pins.length,6);
  assert.equal(m.objects.filter(o=>o.label==='Bar stool').length,11);
  assert.ok(m.pins.every(p=>p.type==='Floor drain'&&p.y<bar.y-bar.d/2&&p.y>shelf.y+shelf.d/2&&Math.abs(p.x-bar.x)<bar.w/2));
  assert.equal(new Set(m.pins.map(p=>p.x)).size,6);
});
test('warehouse stations are outside the building and evenly split across two rotations',()=>{
  const m=example('warehouse');boundsCheck(m);
  assert.equal(m.pins.length,80);assert.equal(new Set(m.pins.map(p=>p.x+','+p.y)).size,80);
  for(const group of ['A','B'])assert.equal(m.pins.filter(p=>p.group===group).length,40);
  const b=m.objects.find(o=>o.kind==='building');
  assert.ok(m.pins.every(p=>p.type==='Bait station'&&(Math.abs(p.x-b.x)>b.w/2||Math.abs(p.y-b.y)>b.d/2)));
});
test('custom footprint and measured dimensions stay inside the supported range',()=>{
  for(const shape of ['warehouse','warehouse exterior','office','bar','reception','apartment','nursing home','restaurant','kitchen','store','campus','food production','archive with three shelves','blank']){
    for(const dim of ['8x8','75 feet by 38 feet','2000 x 2000','90x100','17.5 × 1000','500 x 8','15,000 sq ft']){
      const m=draft(shape+' '+dim+' with 3 traps at the door');
      boundsCheck(m);assert.doesNotMatch(m.title,/Velaire|Northline|Meridian/);
    }
  }
  const a=draft('45 by 27 warehouse with 4 rows of pallet racks');
  assert.equal(a.objects.filter(o=>o.kind==='rack').length,4);
  assert.equal(a.width,45);assert.equal(a.depth,27);
  assert.equal(draft('10m x 8m office').width,32.808);
  assert.equal(draft('88 ft wide 42 ft long room').depth,42);
  assert.equal(draft('Site: Alpine Inn, 30 by 36 hotel lobby bar').title,'Alpine Inn');
});
test('plan remains immutable when adding points and examples are independent',()=>{
  const m=example('office'),prev=JSON.stringify(m);
  const pins=place(m,'Put four bait stations along the north wall and two traps by the door.');
  assert.equal(pins.length,6);
  assert.ok(pins.slice(0,4).every(p=>p.type==='Bait station'&&p.y<m.depth*.17));
  assert.ok(pins.slice(4).every(p=>p.type==='Trap'&&p.x>m.width*.85));
  assert.equal(JSON.stringify(m),prev);
  m.pins.length=0;assert.equal(example('office').pins.length,3);
});
test('brief placements with pronouns, shorthand and multiple directions',()=>{
  assert.equal(draft('A bar with six floor drains behind it').pins[0].y,example('hotel').pins[0].y);
  const m=draft('60x40 office with 3 traps by north wall and 4 along south wall');
  assert.equal(m.pins.length,7);
  assert.ok(m.pins.slice(0,3).every(p=>p.y<10));
  assert.ok(m.pins.slice(3).every(p=>p.y>30));
  const corners=place(m,'2 bait stations in the northwest and southeast corners');
  assert.ok(corners[0].x<10&&corners[0].y<10&&corners[1].x>50&&corners[1].y>30);
  assert.equal(place(m,'a monitor in each corner').length,4);
  assert.equal(place(m,'one trap at (12, 16)')[0].x,12);
  assert.equal(place(m,'1 bait station at (900,900)').length,0);
  assert.equal(place(m,'three traps near the entrance for group B')[0].group,'B');
});
test('unsupported commands and vague quantities create no assumed points',()=>{
  const m=draft('42x30 empty site');
  for(const text of ['hello','Move some traps to a new location','remove all bait stations','zero monitors','no traps','How many bait stations?','501 drains','delete the point','some monitors','gas station']){
    assert.deepEqual(place(m,text),[],text);
  }
  assert.equal(draft('20x25 office').pins.length,0);
  assert.equal(place(m,'20 devices at the perimeter').length,20);
  assert.equal(place(m,'6 ILTs, 2 snap traps, 3 glue boards, 4 multi-catch traps').length,15);
});
test('public placement labels omit costs and private instructions',()=>{
  const m=example('hotel');
  for(const text of ['two monitors by the door, internal instructions 12345','three traps along west wall $12345','2 floor drains behind the bar; 12345 staff only']){
    const pins=place(m,text);assert.ok(pins.length>0);assert.ok(pins.every(p=>!p.where.includes('12345')));
  }
});
test('a stated total and placement breakdown are counted once',()=>{
  const selected=draft('4 monitors, two by the north wall and two by the south wall');
  assert.equal(selected.pins.length,4);
  const perDoor=draft('1 monitor on each side of the entrance');
  assert.equal(perDoor.pins.length,2);
  const perDock=draft('Warehouse, 2 bait stations at each loading dock');
  assert.equal(perDock.pins.length,8);
  const rotation=draft('Warehouse, 80 perimeter bait stations, split into groups A and B');
  assert.equal(rotation.pins.filter(p=>p.group==='A').length,40);
  assert.equal(rotation.pins.filter(p=>p.group==='B').length,40);
});
test('custom room fixtures respect requested wall directions',()=>{
  const m=draft('Laundry room 60 x 35 with four washers along the west wall and two dryers along the right wall');
  const machines=m.objects.filter(o=>o.kind==='machine');boundsCheck(m);
  assert.equal(machines.filter(o=>o.x<10).length,4);
  assert.equal(machines.filter(o=>o.x>50).length,2);
});
test('dimensions do not imply fixture or room quantities',()=>{
  const m=draft('A 20 x 30 room');
  assert.equal(m.objects.filter(o=>o.kind==='room').length,0);
  assert.equal(draft('A 50 by 90 hotel').objects.filter(o=>o.kind==='room').length,8);
  assert.equal(draft('An office with 30 workstations').objects.filter(o=>o.kind==='desk').length,30);
  assert.equal(draft('A warehouse with one hundred bait stations around the perimeter').pins.length,100);
});
