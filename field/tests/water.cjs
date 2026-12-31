const test=require('node:test'),assert=require('node:assert/strict');
global.window=global;
require('../src/water.js');
const point={lat:42.32976,lon:-83.04};
const response=rows=>({ok:true,json:async()=>({features:rows.map(attributes=>({attributes}))})});
test('USGS named river layers deduplicate and request only the point and public metadata',async t=>{
  const calls=[];
  t.mock.method(global,'fetch',async(url,options)=>{
    calls.push(url);
    const parsed=new URL(url);
    assert.equal(parsed.origin,'https://hydro.nationalmap.gov');
    assert.equal(parsed.searchParams.get('geometry'),'-83.04000,42.32976');
    assert.equal(parsed.searchParams.get('distance'),'1609');
    assert.equal(parsed.searchParams.get('units'),'esriSRUnit_Meter');
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    return response([{ftype:558,gnis_name:'Detroit River'},{FTYPE:460,GNIS_NAME:'Detroit River'},{ftype:428,gnis_name:'Conduit'}]);
  });
  const y=await Water.lookup({...point,address:'Never sent'});
  assert.equal(y.status,'documented');assert.equal(calls.length,3);
  assert.equal(y.text.match(/Detroit River/g).length,1);assert.doesNotMatch(y.text,/Conduit/);
  assert.equal(y.sources.length,3);assert.ok(calls.every(u=>!u.includes('Never')));
});
test('unnamed, malformed or empty records do not imply absence of water',async t=>{
  t.mock.method(global,'fetch',async()=>response([{ftype:558,gnis_name:null},{ftype:390,gnis_name:'<script>'}]));
  const y=await Water.lookup(point);
  assert.equal(y.status,'unknown');assert.match(y.text,/still be present/);
});
test('partial response is labeled and valid features retained',async t=>{
  t.mock.method(global,'fetch',async url=>url.includes('/12/query')?response([{FTYPE:390,GNIS_NAME:'Test Lake'}]):{ok:false,status:500});
  const y=await Water.lookup(point);
  assert.equal(y.status,'documented');assert.match(y.text,/Test Lake/);assert.match(y.text,/Partial/);assert.equal(y.sources.length,1);
});
test('missing coordinates do not query, cancellation rejects, failed fetch returns unknown',async t=>{
  const fn=t.mock.method(global,'fetch',async()=>{throw Error('offline')});
  assert.equal((await Water.lookup({lat:null,lon:0})).status,'unknown');
  const ctl=new AbortController();ctl.abort();
  await assert.rejects(Water.lookup({...point,signal:ctl.signal}),{name:'AbortError'});
  assert.equal(fn.mock.callCount(),0);
  const y=await Water.lookup(point);
  assert.equal(y.status,'unknown');assert.deepEqual(y.sources,[]);
});
