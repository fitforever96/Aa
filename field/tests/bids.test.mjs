import test from 'node:test';
import assert from 'node:assert/strict';
import {bids} from '../bids.mjs';

// Synthetic transport fixtures. No test records are bundled into the app.
const now=Date.parse('2026-12-31T17:00Z');
const query={state:'MI',city:'Detroit',days:30};
const key='test-token-never-return';
const base={title:'Fixture pest control',noticeId:'a'.repeat(32),solicitationNumber:'FIX-1',fullParentPathName:'TEST DEPARTMENT.TEST AUTHORITY',
  active:'Yes',type:'Combined Synopsis/Solicitation',postedDate:'2026-12-29',responseDeadLine:'2026-12-31T13:00:00-05:00',naicsCode:561710,
  typeOfSetAsideDescription:'Test set aside',classificationCode:'S207',
  placeOfPerformance:{state:{code:'MI'},city:{name:'Detroit'},country:{code:'USA'},streetAddress:'1 Sample Way',zip:'00000'}};
const result=rows=>({opportunitiesData:rows,totalRecords:rows.length});
function prepare(...payloads){
  const calls=[];
  return {samKey:key,now,calls,fetchImpl:async(url,options)=>{
    calls.push({u:new URL(url),options});
    const value=payloads.shift()??result([]);
    if(value instanceof Error)throw value;
    if(value instanceof Response)return value;
    return Response.json(value);
  }};
}
const response=async rows=>bids(query,prepare(result(rows)));
const other=(patch={},code='b')=>({...base,noticeId:code.repeat(32),solicitationNumber:'FIX-'+code,...patch});

test('SAM uses the two pest classifications, correct dates, no browser metadata and distinct notices',async()=>{
  const ctx=prepare(result([base]),result([base,other({naicsCode:'123456'})]));
  const out=await bids(query,ctx);
  assert.equal(ctx.calls.length,2);assert.equal(out.notices.length,2);
  for(const {u,options} of ctx.calls){
    assert.equal(u.origin+u.pathname,'https://api.sam.gov/opportunities/v2/search');
    assert.equal(u.searchParams.get('state'),'MI');assert.equal(u.searchParams.get('api_key'),key);
    assert.equal(u.searchParams.get('postedFrom'),'12/02/2026');assert.equal(u.searchParams.get('postedTo'),'12/31/2026');
    assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
  }
  assert.equal(ctx.calls[0].u.searchParams.get('ncode'),'561710');
  assert.equal(ctx.calls[1].u.searchParams.get('ccode'),'S207');
  const n=out.notices[0];assert.equal(n.status,'Open');assert.equal(n.number,'FIX-1');assert.equal(n.open,true);
  assert.equal(n.address,'1 Sample Way, Detroit, MI 00000');assert.equal(n.setAside,'Test set aside');
  assert.equal(n.url,'https://sam.gov/opp/'+base.noticeId+'/view');
  assert.equal(out.partial,false);assert.ok(!JSON.stringify(out).includes(key));
});
test('Exact time, date rollover, deadline spelling variants and ambiguous zones',async()=>{
  const rows=[base,other({responseDeadLine:'2026-12-31T12:00-05:00'}),other({responseDeadLine:'2027-01-01T02:00+10:00'},'c'),
    other({responseDeadLine:'2027-01-01'},'d'),other({responseDeadLine:'2027-01-01T13:00'},'e'),
    other({responseDeadLine:null,reponseDeadLine:'2026-12-31T18:02:00Z'},'f')];
  const states=Object.fromEntries((await response(rows)).notices.map(x=>[x.id[0],x.status]));
  assert.deepEqual(states,{a:'Open',b:'Closed',c:'Closed',d:'Verify',e:'Verify',f:'Open'});
});
test('Ambiguous or invalid data never asserts a live bid',async()=>{
  for(const raw of ['2027-02-29T16:30Z','2027-01-01T16:30-00:00','not yet','2027-01-08T33:30+00:00',null]){
    const out=await response([{...base,responseDeadLine:raw}]);assert.equal(out.notices[0].status,'Verify');
  }
  const inactive=await response([{...base,active:'No'}]);assert.equal(inactive.notices[0].status,'Closed');
});
test('Latest solicitation wins, cancel prevails on same day across sources',async()=>{
  const amended=other({solicitationNumber:'FIX-1',postedDate:'2026-12-30',title:'Amended Integrated Pest Management'});
  const after=await response([amended,base]);assert.equal(after.notices[0].title,amended.title);
  const cancel={...amended,noticeId:'c'.repeat(32),type:'Special Notice',title:'Cancellation'};
  const canceled=await bids(query,prepare(result([amended,base]),result([cancel])));
  assert.equal(canceled.notices.length,1);assert.equal(canceled.notices[0].status,'Canceled');
  const conflict=await response([amended,{...amended,responseDeadLine:'2027-01-01T23:59Z'}]);
  assert.equal(conflict.notices[0].status,'Verify');
});
test('Separate sources sought, presolicitation and awards from actionable solicitations',async()=>{
  const rows=[{...base,type:'Sources Sought'},other({type:'Pre-solicitation'}),other({type:'Award Notice'},'c'),
        other({type:'Special Notice',title:'No award'},'d'),other({title:'Notice of intent to sole source'},'e')];
  const notices=(await response(rows)).notices;assert(!notices.some(x=>x.open));
  const states=Object.fromEntries(notices.map(x=>[x.id[0],x.status]));
  assert.deepEqual(states,{a:'Watch',b:'Watch',c:'Awarded',d:'Canceled',e:'Watch'});
});
test('Location is place of performance, with no fallback to office, wrong market or unsupported codes',async()=>{
  const variations=[{placeOfPerformance:null,officeAddress:{state:'MI',city:'Detroit'}},
    {placeOfPerformance:{state:{code:'MI'},city:{name:'Detroit Lakes'}}},
    {placeOfPerformance:{state:{code:'OH'},city:{name:'Detroit'}}},
    {title:'Parking lot repair',naicsCode:'123456',classificationCode:''},{postedDate:'2026-11-30'},
    {title:'<b>Unknown</b>'},{noticeId:'bad'+'?'},{noticeId:'b'.repeat(32),title:key}];
  const out=await response(variations.map(x=>({...base,...x})));assert.equal(out.notices.length,0);
  const stateOnly=await bids({state:'MI',days:90},prepare(result([{...base,placeOfPerformance:{state:{code:'MI'}}}])));
  assert.equal(stateOnly.notices[0].address,'');
});
test('No keys in output, no arbitrary URLs, no accidental private query fields',async()=>{
  const out=await response([{...base,description:'https://untrusted.test/?api_key='+key,uiLink:'https://untrusted.test/',pointOfContact:[{email:'test@example.com'}]}]);
  assert.doesNotMatch(JSON.stringify(out),/untrusted|api_key|example\.com/);
  const ctx=prepare();
  for(const patch of [{state:'ZZ'},{days:400},{city:'A&api_key='},{notes:'test'}])await assert.rejects(bids({...query,...patch},ctx),{status:400});
  await assert.rejects(bids(query,{...ctx,samKey:''}),{status:503});assert.equal(ctx.calls.length,0);
});
test('Pages use page indexes, partial responses fail conservatively, quota stops retries',async()=>{
  const ctx=prepare({opportunitiesData:[base],totalRecords:2},{opportunitiesData:[other()],totalRecords:2},new Error(key));
  const reply=await bids(query,ctx);
  assert.equal(ctx.calls[1].u.searchParams.get('offset'),'1');
  assert.equal(reply.notices.length,2);assert(reply.partial);assert(!reply.notices.some(n=>n.open));
  assert(!JSON.stringify(reply).includes(key));
  const limited=prepare(new Response(null,{status:429}));
  await assert.rejects(bids(query,limited),{status:429});assert.equal(limited.calls.length,1);
});
test('Abort, failure and zero records have distinct outcomes',async()=>{
  const ctl=new AbortController();ctl.abort();const ctx=prepare();
  await assert.rejects(bids(query,{...ctx,signal:ctl.signal}),{name:'AbortError'});assert.equal(ctx.calls.length,0);
  await assert.rejects(bids(query,prepare({invalid:true},new Error(key))),{status:502});
  const empty=await bids(query,prepare({totalRecords:0},result([])));
  assert.equal(empty.notices.length,0);assert.equal(empty.partial,false);
});
test('Unmapped or unverified later amendments suppress a stale open flag',async()=>{
  for(const patch of [{placeOfPerformance:null},{noticeId:''},{title:'Unrelated title',classificationCode:'X',naicsCode:'123456'}]){
    const resp=await response([base,{...base,title:'Canceled',postedDate:'2026-12-31',...patch}]);
    assert.equal(resp.notices.length,1);assert.equal(resp.notices[0].status,'Verify');assert.equal(resp.notices[0].open,false);
  }
});
