/* What stays on this device between two visits: saved leads, research that was paid for, choices, and the last scan. Inside
   the app it lies in the app's own database, so it is in the backup. Opened by itself the workspace uses the browser's
   storage. A shelf that could not be read is never written over.
   What the rep types at a site stays in the browser's storage, one entry for each site, written with every letter. So a
   window that is closed or thrown away loses nothing, and no observation is in a file that leaves the device. */
window.Shelf=(()=>{
 'use strict';
 const MOST=490000,OLD='prospecting.v3.pinned',names=['saved','prefs','scan'];
 const values={saved:null,prefs:null,scan:null},read=new Set(),timers=new Map(),visits=new Map(),VISIT='field.visit.';
 const local=k=>'field.'+k+'.v1',list=v=>Array.isArray(v)?v:[];
 let app=false,warn=()=>{};
 async function get(key){
  if(!app)return JSON.parse(localStorage.getItem(local(key))||'null');
  const r=await IntelBridge.request('store',{op:'get',key});
  return r&&typeof r==='object'&&'value' in r?r.value:null;
 }
 async function put(key,value){if(app)await IntelBridge.request('store',{op:'set',key,value});else localStorage.setItem(local(key),JSON.stringify(value))}
 const whole={
  saved:v=>({v:1,...v,leads:list(v?.leads),briefs:list(v?.briefs)}),
  prefs:v=>({v:1,...v}),
  scan:v=>v&&typeof v==='object'?v:null
 };
 /** Pins from the workspace before this one. They are taken over once, and what they were kept in stays where it is. */
 function pins(){
  if(values.saved.moved)return;
  values.saved.moved=true;
  try{const old=JSON.parse(localStorage.getItem(OLD)||'[]'),have=new Set(values.saved.leads.map(l=>l.id));for(const l of list(old))if(l?.id&&!have.has(l.id))values.saved.leads.push(l)}catch{}
 }
 async function open({embedded=false,failed=false,onProblem}={}){
  app=embedded&&!failed;warn=onProblem||warn;
  await Promise.all(names.map(async key=>{
   let v=null;
   for(let again=0;again<2;again++){try{v=await get(key);read.add(key);break}catch{await new Promise(r=>setTimeout(r,250))}}
   values[key]=whole[key](v);
  }));
  pins();
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k.startsWith(VISIT))continue;const v=JSON.parse(localStorage.getItem(k));if(v?.id)visits.set(v.id,{notes:'',done:[],given:'',...v,done:list(v.done)})}}catch{}
 }
 /** The notes and checkmarks of one site. An empty one is taken away. */
 function keepVisit(v){
  v.at=new Date().toISOString();const empty=!v.notes&&!v.done.length;if(empty)visits.delete(v.id);else visits.set(v.id,v);
  try{if(empty)localStorage.removeItem(VISIT+v.id);else localStorage.setItem(VISIT+v.id,JSON.stringify(v));return true}catch{warn('Your notes can’t be stored on this device. Copy them before you close Field Intelligence.');return false}
 }
 /** Research is the only thing here that can be had again, so it makes room first. Leads never do. */
 function fits(key){
  let text=JSON.stringify(values[key]);
  while(key==='saved'&&text.length>MOST&&values.saved.briefs.length){values.saved.briefs.shift();text=JSON.stringify(values.saved)}
  return text.length<=MOST;
 }
 async function write(key){
  timers.delete(key);
  if(!read.has(key))return warn('This can’t be kept on this device right now. It stays until you close Field Intelligence.');
  if(!fits(key))return warn(key==='scan'?'This scan is too large to keep. It stays until you close Field Intelligence.':'There is no more room for saved leads. Remove a few of them.');
  try{await put(key,values[key])}catch(e){warn(e?.message||'This could not be stored on this device.')}
 }
 /** Almost at once. The app may take the workspace away with the next tap, and then nothing can be handed over any more. */
 function save(key){clearTimeout(timers.get(key));timers.set(key,setTimeout(()=>void write(key),20))}
 function flush(){for(const [key,timer] of timers){clearTimeout(timer);void write(key)}}
 addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});
 return {open,save,flush,visits,keepVisit,get saved(){return values.saved},get prefs(){return values.prefs},get scan(){return values.scan},set scan(v){values.scan=v}};
})();
