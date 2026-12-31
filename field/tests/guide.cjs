'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.window=global;
for(const file of ['views','marks','guide'])require('../src/'+file+'.js');
test('The map key names priority bands, geometry, evidence, saving and refresh',()=>{
 const guide=FieldGuide.key();
 for(const label of ['85–100','70–84','Below 70','Saved','Parcel','footprint','Inferred','Verify on site','Quick tour','Scan territory','authority'])assert.ok(guide.includes(label),label);
 // The rest of the list in START-HERE.md, each in words.
 for(const label of ['Your selection','No map position','orange line','blue area','Orbit','north is always up','Aerial','historical photograph','Approximate','On record','Captured or scanned','doesn’t answer','Site or organization','fresh brief','Your observations'])assert.ok(guide.includes(label),label);
 // Every symbol in the key is one the map can draw, and each part of the guide can be opened.
 for(const [,mark] of guide.matchAll(/data-mark="([^"]+)"/g))assert.ok(Marks.names.includes(mark),mark);
 for(const part of ['map','brief','reports'])assert.match(FieldGuide.key(part),new RegExp('data-v="'+part+'" class="active" aria-pressed="true"'));
});
test('All seven tour cards have valid progress, exit and navigation with no paid actions',()=>{
 assert.equal(FieldGuide.steps.length,7);
 FieldGuide.steps.forEach(([screen,target,title],i)=>{
  const html=FieldGuide.card(i);
  assert.ok(target&&screen);assert.ok(html.includes(title));
  assert.ok(html.includes((i+1)+' of 7'));assert.match(html,/Exit tour/);
  assert.ok(html.includes(i?'Back':'Skip'));assert.ok(html.includes(i===6?'Finish':'Next'));
  assert.doesNotMatch(html,/data-a="(?:research|scan|goResearch|handoff|print|pin)"/)
 })
});
test('The desktop and compact routes share an accessible name and the built app includes all modules',()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const html=read('dist/index.html');
 for(const text of ['Autonomous Site Intelligence','Quick tour & map key','siteTabs','contactPane','Public directory','Research contacts & size'])assert.ok(html.includes(text),text);
 for(const name of ['guide','insight','contacts','area','directory','app'])assert.ok(html.includes(read('src/'+name+'.js').replace(/<\/script/ig,'<\\/script')),name);
 for(const pattern of ['process.env.ANTHROPIC_API_KEY','sk-ant-','sk-proj-','Ember Works'])assert.equal(html.includes(pattern),false);
});
