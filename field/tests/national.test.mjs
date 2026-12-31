import {test} from 'node:test';
import assert from 'node:assert/strict';
import {national} from '../national.mjs';
import {makeServer} from '../server.mjs';
const address='31435 Stephenson Hwy, Madison Heights, MI 48071';
const point={coordinates:{x:-83.119921,y:42.523103},matchedAddress:'31435 STEPHENSON HWY, MADISON HEIGHTS, MI, 48071'};
const census=(...hits)=>({result:{addressMatches:hits}});
const arc=(...features)=>({spatialReference:{wkid:4326},features});
const ring=(x,y,n)=>[[[x,y],[x+n,y],[x+n,y+n],[x,y+n],[x,y]]];
const parcel={attributes:{SITEADDRESS:'31435 STEPHENSON HWY',SITECITY:'MADISON HEIGHTS',SITESTATE:'MI',SITEZIP5:'48071',PIN:'2502327003'},geometry:{rings:ring(-83.121,42.523,.001)}};
const building={attributes:{SQFEET:20489.09},geometry:{rings:ring(-83.1208,42.5234,.0003)}};
function stub(...rows){
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push({url:new URL(url),options});
  const body=rows.shift();if(body instanceof Error)throw body;
  return Response.json(body);
 };
 return {calls,fetchImpl};
}
test('Public US lookup keeps ZIP and direction, requires unique exact Census address',async()=>{
 for(const hits of [[],[point,point],...['31434 STEPHENSON HWY','31435 W STEPHENSON HWY','31435 STEPHENSON ST'].map(prefix=>[{...point,matchedAddress:prefix+', MADISON HEIGHTS, MI, 48071'}])]){
  const deps=stub(census(...hits));
  assert.equal((await national({address},deps)).site,null);assert.equal(deps.calls.length,1);
 }
 for(const x of ['48080','48071, USA','MIx','TX','',null]){
  const deps=stub(census(point));
  const a=x==='TX'?address.replace(', MI',', TX'):x?address.replace('48071',x):x;
  assert.equal((await national({address:a},deps)).site,null);
 }
});
test('Uses only the exact county address and an enclosed structure, without private fields',async()=>{
 const deps=stub(census(point),arc(parcel),arc(building));
 const {site,warnings}=await national({address},deps);
 assert.equal(site.sources.length,3);assert.equal(site.parcelId,parcel.attributes.PIN);
 assert.equal(site.fields.building.status,'documented');assert.match(site.fields.building.text,/20,489/);
 assert.deepEqual(site.footprints,building.geometry.rings);assert.equal(warnings.length,0);
 assert.deepEqual(deps.calls.map(c=>c.url.hostname),['geocoding.geo.census.gov','gisservices.oakgov.com','services2.arcgis.com']);
 for(const {url,options} of deps.calls){
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.doesNotMatch(url.searchParams.get('outFields')||'',/NAME|OWNER|ASSESS|POSTAL|TAX|\*/i);
 }
});
test('Ambiguity, wrong projection or a neighboring property never creates an attributed footprint',async()=>{
 const neighbor={...building,geometry:{rings:ring(-83.119,42.523,.001)}};
 for(const data of [arc(neighbor),arc(building,building),{...arc(building),exceededTransferLimit:true},{...arc(building),spatialReference:{wkid:3857}}]){
  const {site}=await national({address},stub(census(point),arc(parcel),data));
  assert.equal(site.footprints.length,0);assert.equal(site.fields.building,undefined);
 }
});
test('Outside Michigan an address range alone is insufficient to choose a footprint',async()=>{
 const other='233 S Wacker Dr, Chicago, IL 60606';
 const geo=census({matchedAddress:other,coordinates:{x:-87.6366,y:41.8789}});
 const shape={attributes:{PROP_ADDR:'235 S Wacker Dr',PROP_CITY:'CHICAGO',PROP_ST:'IL',PROP_ZIP:'60606'},geometry:{rings:ring(-87.636,41.878,.0001)}};
 const {site}=await national({address:other},stub(geo,arc(shape)));
 assert.deepEqual(site.fields,{});assert.equal(site.lon,-87.6366);
 shape.attributes.PROP_ADDR='233 South Wacker Drive';
 const {site:exact}=await national({address:other},stub(geo,arc(shape)));
 assert.equal(exact.footprints.length,1);
});
test('Two spellings of one mile road are one address, and a township is a township',async()=>{
 const hit=(road,x=-83.4)=>({matchedAddress:'100 '+road+', EXAMPLE TOWNSHIP, OH, 44101',coordinates:{x,y:42.39}});
 const ask=(road,...hits)=>national({address:'100 '+road+', Example Twp, OH 44101'},stub(census(...hits),{features:[]}));
 for(const [typed,...found] of [['Five Mile Rd','FIVE MILE RD','5 MILE RD'],['Twenty-Three Mile Road','23 MILE RD'],['W Thirty Mile Rd','W 30 MILE RD'],['Milestone Dr','MILESTONE DR']]){
  const {site,warnings}=await ask(typed,...found.map(r=>hit(r)));
  assert.ok(site,typed);assert.match(site.address,/EXAMPLE TOWNSHIP/);
  // An empty list of buildings is no failure of the source.
  assert.match(warnings.join(' '),/No single verified building/);assert.doesNotMatch(warnings.join(' '),/unavailable/);
 }
 assert.equal((await ask('Five Mile Rd',hit('FIVE MILE RD'),hit('5 MILE RD',-83.1))).site,null);
 assert.equal((await ask('Five Mile Rd',hit('6 MILE RD'))).site,null);
});
test('A failed lookup is explicit and abort is propagated',async()=>{
 assert.equal((await national({address},stub(new Error('failure')))).site,null);
 await assert.rejects(national({address},{signal:AbortSignal.abort()}),{name:'AbortError'});
});
async function runServer(t,fetchImpl){
 const server=makeServer({apiKey:'',samKey:'',fetchImpl});
 t.after(()=>server.close());
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const post=(body,from=origin)=>fetch(origin+'/api/us',{method:'POST',headers:{'content-type':'application/json',origin:from},body:JSON.stringify(body)});
 return {origin,post};
}
test('Local route works without keys, preserves origin checks, strips no extra data silently, and enables USGS hydrology',async t=>{
 const ctx=stub(census(point),arc(parcel),arc(building));
 const {origin,post}=await runServer(t,ctx.fetchImpl);
 assert.equal((await post({address},'https://other.example.org')).status,403);
 assert.equal((await post({address,notes:'private'})).status,400);
 assert.equal((await fetch(origin+'/api/us')).status,405);
 assert.equal(ctx.calls.length,0);
 const r=await post({address});assert.equal(r.status,200);
 assert.match(r.headers.get('content-security-policy'),/connect-src [^;]*https:\/\/hydro\.nationalmap\.gov/);
 const {site}=await r.json();assert.equal(site.parcelId,'2502327003');assert.equal(ctx.calls.length,3);
});
if(process.argv.includes('--live'))test('Live loopback to US Census, Oakland County and FEMA • Madison Heights',async t=>{
 const {post}=await runServer(t);
 const r=await post({address});assert.equal(r.status,200);
 const {site,warnings}=await r.json();
 assert.equal(site?.parcelId,'2502327003',JSON.stringify(warnings));
 assert.ok(site.footprints.length,JSON.stringify(warnings));
});
test('Embedded US lookup is available without an AI callback and forwards only the address',async t=>{
 const {openIntelligence}=await import('../src/host.mjs');
 const messages=[];let receive,src,invocation;
 const origin='https://workspace.example.org';
 const frame={style:{},contentWindow:{postMessage:(msg,target)=>messages.push({msg,target})},remove(){}};
 const win={addEventListener:(_,fn)=>{receive=fn},removeEventListener(){}};
 const unmock=[];
 for(const [k,v] of Object.entries({location:{origin,href:origin+'/'},document:{createElement:()=>frame},window:win})){
  const previous=Object.getOwnPropertyDescriptor(globalThis,k);
  Object.defineProperty(globalThis,k,{configurable:true,value:v});
  unmock.push(()=>previous?Object.defineProperty(globalThis,k,previous):delete globalThis[k]);
 }
 t.after(()=>{for(const restore of unmock)restore()});
 const stop=openIntelligence({container:{append:f=>{src=f.src}},src:'/intel',national:async(input,signal)=>{invocation={input,signal};return {site:{address},warnings:[]}}});
 const send=(action,extra={})=>receive({origin,source:frame.contentWindow,data:{channel:'intel:1',action,...extra}});
 await send('ready');assert.equal(src,origin+'/intel?ps=1');
 assert.equal(messages[0].msg.configured,false);assert.equal(messages[0].msg.us,true);
 await send('us',{id:'request',input:{address,notes:'not forwarded'}});
 assert.deepEqual(invocation.input,{address});assert.ok(invocation.signal instanceof AbortSignal);
 assert.equal(messages[1].target,origin);assert.equal(messages[1].msg.result.site.address,address);
 stop();
});

test('Host permits three simultaneous record reads and a federal query, separates draft fields and rejects foreign frames',async t=>{
 const {openIntelligence}=await import('../src/host.mjs');
 const seen=[],sent=[];let receive;
 const origin='https://workspace.example.org';
 const frame={style:{},contentWindow:{postMessage:(msg,target)=>sent.push(msg)},remove(){}};
 for(const [k,v] of Object.entries({location:{origin,href:origin+'/'},document:{createElement:()=>frame},window:{addEventListener:(_,fn)=>{receive=fn},removeEventListener(){}}})){
  const prev=Object.getOwnPropertyDescriptor(globalThis,k);
  Object.defineProperty(globalThis,k,{configurable:true,value:v});
  t.after(()=>prev?Object.defineProperty(globalThis,k,prev):delete globalThis[k]);
 }
 let release;
 const wait=new Promise(r=>release=r);
 const go=async data=>{seen.push(data);await wait;return {opportunities:[]}};
 const stop=openIntelligence({container:{append(){}},src:'/intel',records:go,scan:go,sam:true});
 const send=(action,id,input,from=origin)=>receive({origin:from,source:frame.contentWindow,data:{channel:'intel:1',action,id,input}});
 await send('ready');assert.equal(sent[0].public,true);assert.equal(sent[0].configured,false);assert.equal(sent[0].sam,true);
 await send('public','bad',{action:'sales',input:{days:90}},'https://other.example.org');
 assert.equal(seen.length,0);
 const pending=['sales','inspections','permits'].map(action=>send('public',action,{action,input:{days:90,notes:'private'}}));
 pending.push(send('radar','bids',{territory:'Detroit, MI',days:90,categories:['bid']}));
 assert.equal(seen.length,4);assert.equal(seen[3].onlySam,true);
 assert.deepEqual(seen[0].input,{days:90});release();await Promise.all(pending);
 assert.equal(sent.filter(x=>x.action==='result'&&!x.error).length,4);
 await send('public','another',{action:'private',input:{}});assert.ok(sent.at(-1).error);
 stop();
});
