const test=require('node:test'), assert=require('node:assert/strict');
global.window=global;
require('../src/nearby.js');
const point={lat:42.351833831,lon:-83.197662445,parcelId:'22051251.002'};
test('exclude subject parcel and request only aggregate uses',async t=>{
  t.mock.method(global,'fetch',async (url,opts)=>{
    const q=new URL(url).searchParams;
    assert.equal(q.get('where'),"parcel_number <> '22051251.002'");
    assert.equal(q.get('geometry'),'-83.19766,42.35183');
    assert.equal(q.get('distance'),'300');assert.equal(q.get('groupByFieldsForStatistics'),'use_code_desc');
    assert.equal(q.get('returnGeometry'),'false');assert.equal(opts.credentials,'omit');
    assert.equal(q.has('outFields'),false);
    return {ok:true,json:async()=>({features:[['STORE-RETAIL',2],['SHOPPING CENTER',1],['SINGLE FAMILY',130],['VACANT RESIDENTIAL',31],['<script>',8],[null,1]].map(([use_code_desc,total])=>({attributes:{use_code_desc,total}}))})};
  });
  const result=await Nearby.lookup(point);
  assert.equal(result.status,'documented');assert.match(result.text,/retail \(3\)/);
  assert.match(result.text,/residential \(130\)/);assert.doesNotMatch(result.text,/SINGLE FAMILY|script/);
});
test('do not query without validated site, and continue to respect cancellation',async t=>{
  const fn=t.mock.method(global,'fetch',async()=>{throw Error('Offline')});
  for(const p of [{lat:NaN},{lon:100},{parcelId:"' or 1=1"},{parcelId:undefined}]){
    assert.equal((await Nearby.lookup({...point,...p})).status,'unknown');
  }
  const ctl=new AbortController();ctl.abort();
  await assert.rejects(Nearby.lookup({...point,signal:ctl.signal}),{name:'AbortError'});
  assert.equal(fn.mock.callCount(),0);
  assert.equal((await Nearby.lookup(point)).status,'unknown');
});
