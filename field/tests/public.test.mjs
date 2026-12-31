import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeServer} from '../server.mjs';
import {makePublic} from '../public.mjs';

const scans=['permits','sales','inspections'];
const point={lat:42.310424,lon:-83.09137,parcelId:'16000234.'};
const inputs={
 permits:{days:90},sales:{days:90},inspections:{days:90},water:point,nearby:point,
 detroit:{address:'4617 W Fort St, Detroit, MI',city:'Detroit',...point}
};
const payload=action=>({action,input:inputs[action]});
async function server(t,fetchImpl){
 const app=makeServer({apiKey:'',samKey:'',fetchImpl});
 t.after(()=>app.close());
 await new Promise(r=>app.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+app.address().port;
 const action=(body,from=origin)=>fetch(origin+'/api/public',{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)});
 return {action,origin};
}
const empty=()=>Response.json({features:[]});
test('Local public endpoint is discoverable, keyless and disallows foreign origins',async t=>{
 const calls=[];
 const {action,origin}=await server(t,async(...a)=>{calls.push(a);return empty()});
 const status=await fetch(origin+'/api/status');
 assert.deepEqual(await status.json(),{sam:false,configured:false,public:true,field:true});
 assert.equal((await action(payload('sales'),'https://outside.example.org')).status,403);
 assert.equal((await fetch(origin+'/api/public')).status,405);
 assert.equal(calls.length,0);
 for(const key of Object.keys(inputs)){
  const reply=await action(payload(key));
  assert.equal(reply.status,200);
  const data=await reply.json();
  if(scans.includes(key))assert.deepEqual(data.opportunities,[]);
  else if(key==='detroit')assert.equal(data.site,null);
  else assert.equal(data.status,'unknown');
 }
 assert.equal(calls.length,10);
 for(const [link,opts] of calls){
  const url=new URL(link);
  assert.ok(url.origin==='https://services2.arcgis.com'||url.origin==='https://hydro.nationalmap.gov');
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
  assert.equal(opts.method,'GET');assert.equal(opts.headers,undefined);
  assert.doesNotMatch(url.searchParams.get('outFields')||'',/\*|applicant|owner|taxpayer|inspector/i);
  if(url.hostname==='hydro.nationalmap.gov')assert.doesNotMatch(link,/16000234/);
 }
});
test('Reject unrecognized inputs and never turn a supplied value into a URL or code',async t=>{
 let calls=0;const {action}=await server(t,async()=>{calls++;return empty()});
 for(const payload of [
  null,{},[],{action:'toString',input:{}},{action:'fetch',input:{url:'https://outside.example.org'}},
  ...[0,1000,'90',null,2.3].map(days=>({action:'sales',input:{days}})),
  {action:'permits',input:{days:7,notes:'do not send'}},{action:'detroit',input:{address:'4617 W FORT',city:'Brooklyn'}},
  {action:'detroit',input:{address:'4617 W FORT',lat:42.3}},
  {action:'water',input:{lat:140,lon:0}},{action:'water',input:{lat:'42',lon:0}},
  {action:'nearby',input:{...point,parcelId:"' OR 1=1"}},{action:'nearby',input:{...point,lon:-93}}
 ])assert.equal((await action(payload)).status,400);
 assert.equal(calls,0);
});
test('Three parallel scans and two parallel surrounding searches have independent capacity',async()=>{
 let resume;const gate=new Promise(r=>{resume=r});
 const dispatch=makePublic({fetchImpl:async()=>{await gate;return empty()}});
 const tasks=Object.keys(inputs).map(k=>dispatch(payload(k)));
 try{
  for(const k of ['permits','water','detroit'])await assert.rejects(dispatch(payload(k)),{status:429});
 }finally{resume()}
 assert.equal((await Promise.all(tasks)).length,6);
 assert.ok((await dispatch(payload('sales'))).opportunities);
});
test('No network details in public failures, caller cancellation is propagated',async()=>{
 const dispatch=makePublic({fetchImpl:async()=>{throw Error('secret detail')}});
 await assert.rejects(dispatch(payload('sales')),e=>e.status===502&&!e.message.includes('secret'));
 await assert.rejects(dispatch(payload('sales'),{signal:AbortSignal.abort()}),{name:'AbortError'});
});
if(process.argv.includes('--live'))test('Live local public reads with no credentials',async t=>{
 const {action}=await server(t);
 await Promise.all(Object.keys(inputs).map(async key=>{
  const reply=await action(payload(key));const data=await reply.json();
  assert.equal(reply.status,200,key+' '+(data.error||''));
  if(scans.includes(key))assert.ok(Array.isArray(data.opportunities));
  else if(key==='detroit')assert.equal(data.site?.parcelId,point.parcelId);
  else assert.equal(data.status,'documented');
 }));
});
