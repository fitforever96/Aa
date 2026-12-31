import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {scan,brief,IntelError} from '../engine.mjs';
import {makeServer} from '../server.mjs';

const now=Date.parse('2026-12-31T08:15:00Z');
const address='410 Azure Loop, Ember, MI 00000';
const query={territory:'Ember, MI',days:30,categories:['distribution','bid']};
const target='https://records.example.org/fictional';
const claim='On 2026-12-26, Ember Works announced a 120,000 square foot distribution center at 410 Azure Loop, Ember, MI. Vendor proposals are due January 12, 2027.';
const cited=(url=target,text=claim)=>[
  {type:'web_search_tool_result',content:[{type:'web_search_result',url,title:'Ember Works announcement',page_age:'December 27, 2026',encrypted_content:'internal use only'}]},
  {type:'text',text,citations:[{type:'web_search_result_location',url,title:'Ember Works',cited_text:text.slice(0,120),encrypted_index:'do not forward'}]}
];
const pause=(content)=>({stop_reason:'pause_turn',content});
const complete=(content)=>({stop_reason:'end_turn',content});
const output=data=>complete([{type:'text',text:JSON.stringify(data)}]);
const response=o=>new Response(JSON.stringify(o),{status:200});
const lead={name:'Ember Works',city:'Ember',category:'distribution',address,date:'2026-12-26',deadline:'',
  event:'A distribution center was announced.',reason:'Set a receiving inspection before launch.',
  opener:'Who is planning receiving reviews?',role:'Facilities lead',scale:'large',fit:'sensitive',refs:[1]};
const findings={name:'Ember Works',identityRefs:[1],fields:[
  {key:'building',status:'documented',text:'Reported size of 120,000 square feet.',refs:[1]},
  {key:'water',status:'inferred',text:'Nearby river',refs:[1]},
  {key:'environment',status:'inferred',text:'Check traffic routes.',refs:[1]},
  {key:'operations',status:'documented',text:'Distribution center.',refs:[999]},
  {key:'people',status:'documented',text:'Example@example.org',refs:[1]}
],strategy:[{title:'Walk receiving',detail:'Ask for permission to walk the unloading route.'}]};
const setup=(...steps)=>{
  const calls=[];
  async function run(url,options){
    calls.push({url,options});
    if(!steps.length) throw Error('Unexpected request');
    const item=steps.shift();
    if(item instanceof Error)throw item;
    return item instanceof Response?item:response(item);
  }
  return {apiKey:'fixture',samKey:'',now,fetchImpl:run,calls};
};
test('radar uses native citations only, deduplicates, scores and omits untrusted coordinates and supplied private data',async()=>{
  const ctx=setup(complete(cited()),output({opportunities:[{...lead,lat:23,lon:10},lead]}));
  const out=await scan({...query,passcode:'private-memory'},ctx);
  assert.equal(out.opportunities.length,1);
  const l=out.opportunities[0];
  assert.equal(l.address,address);
  assert.equal(l.value,80);assert.equal(l.fit,80);assert.equal(l.timing,90);
  assert.equal(l.lat,undefined);
  assert.deepEqual(l.sources,[{title:'Ember Works announcement',url:target,date:'2026-12-27'}]);
  assert.equal(ctx.calls.length,2);
  const [p1,p2]=ctx.calls.map(c=>JSON.parse(c.options.body));
  assert.equal(p1.tools[0].name,'web_search');
  assert.ok(!p1.output_config&&!p2.tools&&p2.output_config.format.type==='json_schema');
  assert.ok(!ctx.calls.some(c=>c.options.body.includes('private-memory')));
  assert.ok(!JSON.stringify(out).includes('encrypted_content')&&!JSON.stringify(out).includes('do not forward'));
  assert.ok(!ctx.calls[1].options.body.includes('internal use only'));
});
test('radar filters unsupported dates, invalid source numbers, out-of-scope categories and expired bids',async()=>{
  const bad=[{date:'2026-11-01'},{date:'2026-12-25'},{date:'2027-01-12'},{refs:[0]},{refs:[1,2]},
    {category:'construction'},{category:'bid',deadline:'2026-12-26'},{name:'Placeholder Outlet'},
    {deadline:'2027-01-13',category:'bid'},{role:'<script>'}].map(o=>({...lead,...o}));
  const ctx=setup(complete(cited()),output({opportunities:bad}));
  const out=await scan(query,ctx);
  assert.deepEqual(out.opportunities,[]);assert.ok(out.warnings.length);
});
test('future dated bid survives and a pause continues with original encrypted results',async()=>{
  const [hits,block]=cited();
  const result=setup(pause([hits]),complete([block]),output({opportunities:[{...lead,category:'bid',deadline:'2027-01-12'}]}));
  const out=await scan(query,result);
  assert.equal(out.opportunities[0].timing,95);
  assert.equal(out.opportunities[0].deadline,'2027-01-12');
  assert.deepEqual(JSON.parse(result.calls[1].options.body).messages[1],{role:'assistant',content:[hits]});
});
test('site omissions and unsupported inferences become specific field questions',async()=>{
  const ctx=setup(complete(cited()),output(findings));
  const {site}=await brief({address},ctx);
  assert.equal(Object.keys(site.fields).length,10);
  assert.equal(site.fields.building.sources[0].url,target);
  assert.equal(site.fields.water.status,'unknown');
  assert.equal(site.fields.environment.status,'inferred');
  assert.equal(site.fields.operations.status,'unknown');
  assert.equal(site.fields.people.status,'unknown');
  assert.equal(site.strategy[0].title,'Walk receiving');
  assert.ok(!site.lat);assert.equal(ctx.calls.length,2);
});
test('site identity mismatch drops the attribution and custom strategy',async()=>{
  const ctx=setup(complete(cited()),output(findings));
  const {site}=await brief({address:'421 Drift Loop, Ember, MI'},ctx);
  assert.ok(Object.values(site.fields).every(f=>f.status==='unknown'&&f.sources.length===0));
  assert.equal(site.strategy[0].title,'Confirm the site first');
  assert.equal(site.name,'Commercial site');
});
test('no web citations, unsupported link types or unmatched citations skip extraction',async()=>{
  const x=cited();x[1].citations[0].url='https://records.example.org/other';
  for(const content of [x,cited('http://other.example.org'),cited('https://local.test'),cited('https://127.0.0.1/'),cited('javascript:alert(1)'),cited('https://user:secret@example.com'),[{type:'web_search_tool_result',content:[]}]]){
    const ctx=setup(complete(content));const out=await scan(query,ctx);
    assert.equal(ctx.calls.length,1);assert.deepEqual(out.opportunities,[]);assert.ok(out.warnings.length>0);
  }
});
test('only explicit opt-in permits geocoding and only a single match provides a pin',async()=>{
  const hit={matchedAddress:address,coordinates:{x:-80.3,y:42.1}};
  for(const matches of [[hit],[hit,hit],[],[{...hit,matchedAddress:'461 Another Road'}],[{...hit,coordinates:{x:300,y:140}}]]){
    const ctx=setup(complete(cited()),output(findings),{result:{addressMatches:matches}});
    const {site}=await brief({address,geocode:true},ctx);
    assert.equal(ctx.calls.length,3);
    const {url,options}=ctx.calls[2];assert.equal(new URL(url).host,'geocoding.geo.census.gov');
    assert.equal(options.headers,undefined);
    assert.equal(site.lat,matches.length===1&&matches[0]===hit?42.1:undefined);
  }
});
test('bad queries or missing credentials cannot trigger billed calls',async()=>{
  const ctx=setup();
  const cases=[null,{...query,days:366},{...query,categories:['anything']},{...query,geocode:1},{...query,territory:'x'}];
  for(const bad of cases)await assert.rejects(scan(bad,ctx),{status:400});
  await assert.rejects(brief({address:'sk-ant-redacted'},ctx),{status:400});
  await assert.rejects(scan(query,{...ctx,apiKey:''}),{status:503});
  await assert.rejects(scan(query,{...ctx,signal:AbortSignal.abort()}),{status:504});
  assert.equal(ctx.calls.length,0);
});
test('rate limits, tools offline, broken schemas, refusals and long pauses fail explicitly',async()=>{
  const failures=[
    [new Response('unused',{status:429})],[new Error('Network private details')],
    [complete([{type:'web_search_tool_result',content:{type:'web_search_tool_result_error'}}])],
    [complete([{type:'text',text:'I did not search'}])],[pause(cited()),pause(cited())],
    [complete(cited()),{stop_reason:'refusal',content:[]}],[complete(cited()),output({})],
    [complete(cited()),complete([{type:'text',text:'bad JSON'}])]
  ];
  for(const arr of failures)await assert.rejects(scan(query,setup(...arr)),e=>e instanceof IntelError&&[429,502].includes(e.status)&&!e.message.includes('private details'));
});
test('loopback accepts only JSON from the local origin, protects files and forwards the right query',async t=>{
  const ctx=setup(complete(cited()),output({opportunities:[lead]}),complete(cited()),output(findings));
  const server=makeServer(ctx);
  t.after(()=>server.close());
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const post=(data,site='/api/radar',from=origin,type='application/json')=>fetch(origin+site,{method:'POST',body:JSON.stringify(data),headers:{origin:from,'content-type':type}});
  const status=await fetch(origin+'/api/status');assert.deepEqual(await status.json(),{configured:true,sam:false,public:true,field:true});
  assert.equal((await fetch(origin+'/engine.mjs')).status,404);
  assert.equal((await post(query,'/api/radar','https://other.example.org')).status,403);
  assert.equal((await post(query,'/api/radar',origin,'text/plain')).status,415);
  assert.equal((await post({extra:'X'.repeat(5000)})).status,413);
  assert.equal((await post({})).status,400);
  assert.equal(ctx.calls.length,0);
  assert.equal((await (await post(query)).json()).opportunities[0].name,lead.name);
  assert.equal((await (await post({address},'/api/site')).json()).site.address,address);
});
test('a conflicting city or suite cannot be paired with an otherwise matching street',async()=>{
  for(const siteAddress of ['410 Azure Loop, Daybreak, MI 11111','410 Azure Loop Suite 8, Ember, MI 00000']){
    const ctx=setup(complete(cited()),output(findings));
    const out=await brief({address:siteAddress},ctx);
    assert.equal(out.site.sources,undefined);assert.equal(out.site.fields.building.status,'unknown');
  }
});
test('failed geocoding never erases a sourced lead or adds model coordinates',async()=>{
  const ctx=setup(complete(cited()),output({opportunities:[{...lead,lat:42,lon:-83}]}),new Error('Census unavailable'));
  const out=await scan({...query,geocode:true},ctx);
  assert.equal(out.opportunities.length,1);assert.equal(out.opportunities[0].lat,undefined);
  assert.ok(out.warnings.some(x=>x.includes('no unique')));
});
test('reported measurements and conflicting postal codes are checked against cited content',async()=>{
  const fields=[{key:'building',text:'A 620,000 square foot facility',status:'documented',refs:[1]}];
  const opt=()=>setup(complete(cited(target, claim.replace('Ember, MI.', 'Ember, MI 00000.'))),output({...findings,fields}));
  const found=await brief({address},opt());
  assert.equal(found.site.fields.building.status,'unknown');assert.ok(found.site.sources);
  const conflict=await brief({address:'410 Azure Loop, Ember, MI 11111'},opt());
  assert.equal(conflict.site.sources,undefined);
});

const bid={active:'Yes',type:'Combined Synopsis/Solicitation',title:'Inspection procurement',noticeId:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  solicitationNumber:'T-01',postedDate:'2026-12-29',responseDeadLine:'2027-01-05T19:00:00-05:00',naicsCode:'561710',
  fullParentPathName:'AGENCY. PROCUREMENT DIVISION',placeOfPerformance:{city:{name:'Ember'},state:{code:'MI'},zip:'00000',streetAddress:'410 Azure Loop'},
  pointOfContact:[{name:'Private contact'}],uiLink:'https://invalid.example/secret'};
const federalContext=(...responses)=>({...setup(...responses),apiKey:'',samKey:'fixture-federal'});
test('direct SAM.gov feed rejects closed, cancelled, unrelated, other-state, other-city and future postings',async()=>{
  const excludes=[{active:'No'},{title:'CANCELLATION'},{type:'Award Notice'},{naicsCode:'000000'},{responseDeadLine:'2026-12-30'},
    {postedDate:'2027-01-01'},{placeOfPerformance:null},{placeOfPerformance:{city:{name:'Elsewhere'},state:{code:'MI'}}},
    {placeOfPerformance:{city:{name:'Ember'},state:{code:'TN'}}}].map((b,i)=>({...bid,...b,solicitationNumber:'Excluded'+i}));
  const ctx=federalContext({opportunitiesData:[bid,...excludes,bid]});
  const out=await scan(query,ctx);
  assert.equal(out.opportunities.length,1);
  assert.equal(out.opportunities[0].deadline,'2027-01-05');
  assert.equal(out.opportunities[0].sources[0].url,'https://sam.gov/opp/'+bid.noticeId+'/view');
  assert.ok(!JSON.stringify(out).includes('fixture-federal')&&!JSON.stringify(out).includes('Private contact'));
  const url=new URL(ctx.calls[0].url);
  assert.equal(url.host,'api.sam.gov');assert.equal(url.searchParams.get('state'),'MI');
  assert.equal(url.searchParams.get('ncode'),'561710');assert.equal(url.searchParams.get('postedFrom'),'12/02/2026');
  assert.equal(ctx.calls.length,1);
});
test('SAM.gov is opt-in and mixed searches tolerate a failed provider without false claims',async()=>{
  const ctx={...setup(complete(cited()),{opportunitiesData:[bid]},output({opportunities:[lead]})),samKey:'enabled'};
  const out=await scan(query,ctx);
  assert.deepEqual(out.opportunities.map(o=>o.category),['bid','distribution']);
  const failed={...setup(new Error('test'),{opportunitiesData:[bid]}),samKey:'enabled'};
  const partial=await scan({...query,territory:'Michigan'},failed);
  assert.equal(partial.opportunities.length,1);
  assert.ok(partial.warnings.some(x=>x.includes('Claude web research failed')));
  await assert.rejects(scan({...query,categories:['opening']},federalContext()),{status:503});
  await assert.rejects(scan({...query,territory:'Southeast Michigan'},federalContext()),{status:400});
  await assert.rejects(scan(query,federalContext(new Error('private URL'))),e=>e.status===502&&!e.message.includes('private URL'));
});
test('SAM.gov alone does not activate web research or site synthesis',async t=>{
  const ctx=federalContext({opportunitiesData:[]});
  const server=makeServer(ctx);t.after(()=>server.close());
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const status=await fetch(origin+'/api/status');assert.deepEqual(await status.json(),{configured:false,sam:true,public:true,field:true});
  assert.ok(status.headers.get('content-security-policy').includes('https://services2.arcgis.com'));
  assert.equal((await fetch(origin+'/api/site',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({address})})).status,503);
  assert.equal(ctx.calls.length,0);
});

test('SAM-only scans never trigger paid research when federal access is missing',async()=>{
 let called=false;
 await assert.rejects(scan({...query,onlySam:true},{now,apiKey:'fixture',samKey:'',fetchImpl:async()=>{called=true}}),{status:503});
 assert.equal(called,false);
});

// Isolated provider doubles only. No network requests or fixture contacts reach the UI.
const locationPage='https://emberworks.example.org/locations/ember';
const teamPage='https://emberworks.example.org/leadership';
const nativeTexts=[
  'Ember Works at 410 Azure Loop, Ember, MI 00000. Main office (313) 555-0102. Email sales@emberworks.example.org.',
  'The building at 410 Azure Loop, Ember, MI 00000 has 120,000 square feet of floor area.',
  'Ember Works leadership team. Test Person, Facilities Director.',
  'Ember Works corporate office (248) 555-0180.'
];
function enrichment(override={},texts=nativeTexts,urls=[locationPage,locationPage,teamPage,teamPage]){
  const content=texts.flatMap((t,i)=>{
    const blocks=cited(urls[i],nativeTexts[i]);
    blocks[1].citations[0].cited_text=t;
    return blocks;
  });
  const result={name:'Ember Works',identityRefs:[1],fields:[],strategy:[],
    contacts:[
      {scope:'site',kind:'phone',value:'+1-313-555-0102',refs:[1]},
      {scope:'site',kind:'email',value:'sales@emberworks.example.org',refs:[1]},
      {scope:'site',kind:'website',value:'https://not-cited.example.org/',refs:[1]},
      {scope:'organization',kind:'phone',value:'(248) 555-0180',refs:[4]}
    ],
    decisionMakers:[{name:'Test Person',role:'Facilities Director',scope:'organization',refs:[3]}],
    areas:[{sqft:120000,kind:'building',refs:[2]}],
    suggestedRoles:['Facilities manager','Facilities manager','Unknown','Quality manager'],
    ...override};
  return setup(complete(content),output(result));
}
test('Autonomous Site Intelligence surfaces corporate and site channels, sourced roles and correctly typed size',async()=>{
  const ctx=enrichment();
  const {site}=await brief({address},ctx);
  assert.equal(ctx.calls.length,2);
  assert.deepEqual(site.contacts.map(c=>[c.kind,c.value,c.scope]),[
    ['phone','(313) 555-0102','site'],['email','sales@emberworks.example.org','site'],
    ['website',locationPage,'site'],['phone','(248) 555-0180','organization']
  ]);
  assert.equal(site.areas[0].sqft,120000);
  assert.equal(site.areas[0].kind,'building');
  assert.equal(site.decisionMakers[0].name,'Test Person');
  assert.equal(site.decisionMakers[0].scope,'organization');
  assert.equal(site.decisionMakers[0].role,'Facilities Director');
  assert.equal(site.decisionMakers[0].sources[0].url,teamPage);
  assert.deepEqual(site.suggestedRoles,['Facilities manager','Quality manager']);
  assert.deepEqual(site.sources.map(x=>x.url),[locationPage,teamPage]);
  const schema=JSON.parse(ctx.calls[1].options.body).output_config.format.schema;
  for(const key of ['contacts','areas','decisionMakers','suggestedRoles'])assert.ok(schema.required.includes(key));
});
test('AI-written claims alone cannot substantiate contacts, people, authority or size',async()=>{
  const {site}=await brief({address},enrichment({contacts:[
    {kind:'phone',value:'313-555-0102',scope:'site',refs:[1]},
    {kind:'email',value:'sales@emberworks.example.org',scope:'organization',refs:[1]}
  ]},['Ember Works at 410 Azure Loop, Ember, MI 00000.','Price of 120,000.','Ember Works. Test Person, administrative assistant.','No phone published.']));
  assert.deepEqual(site.contacts,[]);
  assert.deepEqual(site.decisionMakers,[]);
  assert.deepEqual(site.areas,[]);
  assert.equal(site.fields.people.status,'unknown');
});
test('Wrong site, organization, third-party contacts and other tenant details cannot fill local channels',async()=>{
  for(const t of ['Other Company at 410 Azure Loop, Ember, MI 00000.','Ember Works at 410 Azure Loop, Elsewhere, MI 11111.','Ember Works at 430 Azure Loop, Ember, MI 00000.']){
    const ctx=enrichment({},[t,...nativeTexts.slice(1)],[locationPage,'https://records.example.org/building',teamPage,teamPage]);
    const {site}=await brief({address},ctx);
    assert.deepEqual(site.contacts,[]);
    assert.deepEqual(site.decisionMakers,[]);
  }
  const {site}=await brief({address},enrichment({},nativeTexts,nativeTexts.map(()=>target)));
  assert.deepEqual(site.contacts,[]);assert.deepEqual(site.decisionMakers,[]);
  const wrongScope=enrichment({contacts:[{kind:'phone',value:'2485550180',scope:'site',refs:[4]}],
    decisionMakers:[{name:'Test Person',role:'Facilities Director',scope:'site',refs:[3]}]});
  const local=await brief({address},wrongScope);
  assert.deepEqual(local.site.contacts,[]);assert.deepEqual(local.site.decisionMakers,[]);
});
test('Business-only channels exclude direct and private inboxes, mobile numbers, fax and former staff',async()=>{
  const ctx=enrichment({contacts:[{kind:'phone',value:'(313) 555-0102',scope:'site',refs:[1]},
    {kind:'email',value:'test.person@emberworks.example.org',scope:'site',refs:[1]},
    {kind:'email',value:'info@personal.example.org',scope:'site',refs:[1]},
    {kind:'phone',value:'(248) 555-0180',scope:'organization',refs:[4]}]},
    ['Ember Works 410 Azure Loop, Ember, MI 00000. Mobile (313) 555-0102. test.person@emberworks.example.org info@personal.example.org',
      nativeTexts[1],'Ember Works former Facilities Director Test Person.','Ember Works fax (248) 555-0180.']);
  const {site}=await brief({address},ctx);
  assert.deepEqual(site.contacts,[]);assert.deepEqual(site.decisionMakers,[]);
});
test('Do not substitute a lot, footprint, quoted project, or estimate for current building floor area',async()=>{
  for(const t of ['120,000 sq ft parcel','building footprint of 120000 square feet','120000 SF expansion','estimated 120,000 sq. ft. building','building of 120,000 sf and 23,000 sf']){
    const {site}=await brief({address},enrichment({},[nativeTexts[0],t,...nativeTexts.slice(2)]));
    assert.deepEqual(site.areas,[]);
  }
  const result=await brief({address},enrichment({areas:[{sqft:120000,kind:'tenant',refs:[2]}]},[nativeTexts[0],'Leased tenant space is 120,000 sq ft.',...nativeTexts.slice(2)]));
  assert.equal(result.site.areas[0].kind,'tenant');
});
test('Enrichment is always empty when citations do not establish identity',async()=>{
  const ctx=enrichment({identityRefs:[99]});
  const {site}=await brief({address},ctx);
  assert.deepEqual(site.contacts,[]);assert.deepEqual(site.decisionMakers,[]);
  assert.deepEqual(site.suggestedRoles,[]);assert.deepEqual(site.areas,[]);
});
test('Citations on a shared locations page cannot move another branch phone to this site',async()=>{
  const ctx=enrichment({contacts:[{kind:'phone',value:'2485550180',scope:'site',refs:[4]}]},
    [...nativeTexts.slice(0,3),'Ember Works 450 Downtown Road, Ember, MI. Main office 248-555-0180.'],
    [locationPage,locationPage,teamPage,locationPage]);
  const {site}=await brief({address},ctx);
  assert.deepEqual(site.contacts,[]);
});
test('Conflicting published sizes are preserved by type with an explicit warning',async()=>{
  const ctx=enrichment({areas:[{kind:'building',sqft:120000,refs:[2]},{kind:'building',sqft:121400,refs:[4]}]},
    [...nativeTexts.slice(0,3),'Ember Works at 410 Azure Loop, Ember, MI 00000. Building area 121,400 sq. ft.'],
    [locationPage,locationPage,teamPage,target]);
  const {site,warnings}=await brief({address},ctx);
  assert.deepEqual(site.areas.map(a=>a.sqft),[120000,121400]);
  assert.ok(warnings.some(w=>w.includes('sizes differ')));
});
