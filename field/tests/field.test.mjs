import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from '../server.mjs';
import {field} from '../field.mjs';
import {discover,cues} from '../discovery.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const win={};
for(const file of ['signals','field-capture'])runInNewContext(readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8'),{window:win,TextEncoder});
const {Signals:S,FieldCapture:capture}=win;
test('published snapshot uses distinct sites, sourced history, capacity and agency IDs',()=>{
 assert(capture.length>20);const keys=new Set;
 for(const f of capture){
  const id=f.ccn||f.id;assert(id&&!keys.has(id));keys.add(id);
  assert(f.address&&f.name&&f.source.url.startsWith('https://'));
  assert(f.records.every(r=>r.date&&r.source.url.startsWith('https://')&&(!r.ccn||r.ccn===f.ccn)));
  const site=S.site(f);assert(site.strategy.length>=3);assert(!Object.hasOwn(site,'price'));
 }
 assert(capture.some(x=>x.rooms===227));assert(capture.some(x=>x.operatorBeds===877));
 assert(capture.some(x=>x.hospitalBeds&&x.bedPeriodEnd));assert(capture.some(x=>x.certifiedBeds));
 assert(capture.some(x=>x.records.some(r=>r.type==='fine'&&r.amount)));
});
test('one date counts once and repeats never imply a current condition',()=>{
 const r={date:'2026-11-02',code:'F812',status:'Corrected',relevance:'related'};
 const f={kind:'nursing',records:[r,r,{...r,code:'F925',relevance:'direct'}]};
 let p=S.profile(f);assert.equal(p.sanitation,1);assert.equal(p.pest,1);assert.equal(p.repeat,false);
 f.records.push({...r,date:'2026-11-01'});p=S.profile(f);assert(p.repeat);
 assert.equal(p.sanitation,2);assert.doesNotMatch(p.question,/violat|infest|fine/i);
});
test('penalties never turn into pest incidents or determine the call plan',()=>{
 const r={type:'fine',relevance:'direct',amount:5000,date:'2026-10-01'};
 let p=S.profile({records:[r]});assert.equal(p.pest,0);assert.equal(p.dates,0);
 assert.equal(p.actions.length,1);assert(!p.repeat);assert.doesNotMatch(p.question,/fine|5,?000/);
});
test('capacity cues are specific, no portfolio or planned counts, no model claims',()=>{
 assert.deepEqual(cues('227 guest rooms','capacity',false),['227 guest rooms']);
 assert.deepEqual(cues('1,200 certified beds across four campuses','capacity',true),[]);
 assert.deepEqual(cues('Planned expansion by 300 guest rooms','capacity',true),[]);
 assert.deepEqual(cues('A $400,000 penalty','enforcement',false),[]);
 assert.deepEqual(cues('A $400,000 penalty','enforcement',true),['$400,000 · amount mentioned, verify disposition']);
 assert.deepEqual(cues('$40,000 and $30,000 settlement','enforcement',true),[]);
});
test('public document discovery discards invented citations, isolates keys and weak matches',async()=>{
 let count=0;
 const url='https://www.michigan.gov/test';
 const opt={apiKey:'fixture',fetchImpl:async(uri,req)=>{
   count++;assert.equal(uri,'https://api.anthropic.com/v1/messages');assert(!req.body.includes('fixture'));
   return Response.json({stop_reason:'end_turn',content:[{type:'web_search_tool_result',content:[{type:'web_search_result',url,title:'State report'}]},
   {type:'text',text:'300 beds, unsupported',citations:[{type:'web_search_result_location',url,cited_text:'212 staffed beds'},{type:'web_search_result_location',url:'https://example.com/ignored',cited_text:'300 beds'}]}]});
 }};
 const q={query:'Commercial facility',where:'Michigan',topic:'capacity'};
 const out=await discover(q,opt);
 assert.equal(out.documents.length,1);assert.deepEqual(out.documents[0].cues,['212 staffed beds']);
 assert(!JSON.stringify(out).includes('300 beds'));
 for(const extra of [{notes:'private'},{topic:'invalid'},{where:'https://other.org'},{query:'a@b.net'}])await assert.rejects(discover({...q,...extra},opt),{status:400});
 assert.equal(count,1);
});
test('calendar export accepts a future zoned open notice only and neutralizes line breaks',()=>{
 const now=Date.parse('2026-01-01T00:00:00Z');
 const r={id:'1234',url:'https://sam.gov/opp/1234/view',number:'A, B\r\nBEGIN:VALARM',open:true,status:'Open',deadline:'2026-03-06T13:00:00-05:00'};
 assert.match(S.calendar(r,now),/DTSTART:20260306T180000Z/);assert(!S.calendar(r,now).includes('\r\nBEGIN:VALARM'));
 for(const p of [{status:'Watch'},{open:false},{deadline:'2026-01-30'},{deadline:'2025-12-30T10:00:00Z'},{url:'https://other.com/'}])assert(!S.calendar({...r,...p},now))
});
test('all public request shapes reject extra fields and unknown adapters before network',async()=>{
 let count=0;const opts={fetchImpl:()=>{count++}};
 for(const x of [{action:'site'},null,{action:'__proto__',input:{}},{action:'health',input:{kind:'hospital',state:'MI',notes:'xyz'}},{action:'food',input:{query:'',days:30,account:'1'}},{action:'bids',input:{state:'MI',days:90,contact:'x'}}])await assert.rejects(field(x,opts),{status:400});
 assert.equal(count,0);
});
test('new local API requires same origin and keeps paid services opt-in',async t=>{
 const server=makeServer({apiKey:'',samKey:'',fetchImpl:async()=>Response.json({count:0,results:[]})});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 const send=(action,input,from=origin)=>fetch(origin+'/api/field',{method:'POST',body:JSON.stringify({action,input}),headers:{'content-type':'application/json',origin:from}});
 const h={kind:'nursing',state:'MI'};
 assert.equal((await send('health',h,'https://outside.org')).status,403);
 assert.equal((await send('bids',{state:'MI',days:90})).status,503);
 assert.equal((await send('discover',{topic:'surveys',query:'Nursing',where:'Detroit'})).status,503);
 const result=await send('health',h);assert.equal(result.status,200);assert.deepEqual((await result.json()).facilities,[]);
});
test('agency signals follow the site into the inspection plan and remain internal',()=>{
 const root={};
 runInNewContext(readFileSync(new URL('../src/domain.js',import.meta.url),'utf8'),{window:root});
 const f=capture.find(f=>!S.profile(f).pest&&S.profile(f).sanitation&&S.profile(f).repeat);
 assert(f);const record=S.site(f);
 const b=root.Domain.assemble({id:record.id,name:f.name,address:f.address,category:'facility'},record,{strategy:[{title:'unrelated'},{title:'generic'}]});
 assert.equal(b.strategy[1].detail,S.profile(f).topics[0].step);
 assert.equal(b.fieldRecord,f);
 assert(!('draft' in b));
});
test('sanitation and maintenance can be discovered without any pest code',()=>{
 const codes=[['Food contact surface cleaning','cleaning'],['Garbage and refuse disposal','waste'],['Exterior openings','envelope'],['Plumbing maintenance','moisture'],['Food storage','storage']];
 for(const [title,topic] of codes){
  const f={records:[{title,date:'2026-01-01',relevance:'related',status:'Corrected'}]};
  const p=S.profile(f);assert.equal(p.pest,0);assert.equal(p.topics[0].key,topic);
  assert(p.prevention||p.sanitation);assert.match(p.question,/\?$/);
 }
});
test('repeat sanitation groups the same subject only, independent of pest or monetary actions',()=>{
 const c=(date,title)=>({date,title,relevance:'related',status:'Corrected'});
 const f={records:[c('2026-04-09','Garbage'),c('2026-04-09','Waste'),c('2026-01-10','Storage'),c('2026-03-20','Exterior openings'),c('2026-02-12','Exterior openings')]};
 assert.equal(S.profile(f).repeat,true);assert.equal(S.profile(f).repeatSanitation,false);
 f.records.push(c('2026-01-02','Waste'));assert.equal(S.profile(f).repeatSanitation,true);
 assert.equal(S.profile(f).pest,0);
});
test('CMS source links use catalog pages and carry a provider identifier',()=>{
 for(const f of capture.filter(f=>f.ccn)){
  for(const {source} of [f,...f.records]){
   const u=new URL(source.url);assert.equal(u.origin,'https://data.cms.gov');
   assert.match(u.pathname,/^\/provider-data\/dataset\/[0-9a-z-]+$/);assert(!u.search);assert(source.title.includes(f.ccn));
  }
 }
});
test('public facility searches are limited independently of provider calls',async t=>{
 const server=makeServer({apiKey:'',samKey:'',fetchImpl:async()=>Response.json({count:0,results:[]})});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 async function send(action,input){
  const r=await fetch(origin+'/api/field',{method:'POST',body:JSON.stringify({action,input}),headers:{'content-type':'application/json',origin}});
  await r.json();return r;
 }
 const h={kind:'hospital',state:'MI'};
 for(let i=0;i<10;i++)assert.equal((await send('health',h)).status,200);
 const limited=await send('health',h);
 assert.equal(limited.status,429);assert(Number(limited.headers.get('Retry-After'))>0);
 assert.equal((await send('bids',{state:'MI',days:90})).status,503);
});
