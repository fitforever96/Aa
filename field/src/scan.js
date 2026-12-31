/* Scanning a territory: the free public sources side by side, what each of them said, and what is different from last time.
   Every source keeps its last good answer with its own time. One that fails changes nothing about what it said before. */
window.Scan=(()=>{
 'use strict';
 const DAY=864e5,DETROIT=/^detroit(?:,?\s+(?:mi|michigan))?$/i;
 const names={construction:'Building permits',inspection:'Food inspections',acquisition:'Property sales',bid:'Federal bids',published:'Announcements',web:'Web research'};
 const isDetroit=area=>DETROIT.test(String(area).trim());
 /** What came with the app, as if it had been scanned on the day it was captured. */
 function snapshot(){
  const day=Domain.stamp,runs={};
  for(const l of Records.leads)(runs[l.category]??={day,captured:true,items:[],warnings:[]}).items.push(l);
  runs.published={day,captured:true,items:Secondary.slice(),warnings:[]};
  return runs;
 }
 /** A federal notice counts here only with an exact closing time that is still ahead, like in the Bid desk. */
 function bid(n,copied=''){
  // One out of the daily file says its day on the card, in the call plan and in the evidence.
  const day=copied?new Date(copied+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'';
  const until=Signals.officialDeadline(n),posted=String(n.posted||'').slice(0,10);
  if(!until||!/^\d{4}-\d\d-\d\d$/.test(posted)||!n.url)return null;
  const days=Math.round((until-Date.now())/DAY);
  return {id:'sam-'+n.id,category:'bid',name:n.title,address:n.address||'',city:[n.city,n.state].filter(Boolean).join(', '),date:posted,deadline:String(n.deadline).slice(0,10),
   event:[n.agency,'posted this solicitation',n.number&&'('+n.number+')'].filter(Boolean).join(' ')+'.'+(day?' From the SAM.gov file of '+day+'.':''),role:'Contracting officer',
   reason:'Read the scope, the site visit and the amendments before you decide. Questions go only through the channel the notice names.',
   opener:'Is a site visit planned before questions close for this solicitation?',value:35,timing:Math.max(45,100-Math.max(0,days-7)),fit:95,provider:'SAM.gov',
   sources:[{title:(day?'SAM.gov copy of '+day:'SAM.gov')+' · '+(n.number||n.id),url:n.url,date:posted}]};
 }
 const window4=days=>[30,90,180,365].find(n=>n>=days)||365;
 function sources({area,types,days,cap}){
  const read=(action,direct)=>signal=>cap.public?IntelBridge.request('public',{action,input:{days}},signal):direct({days,signal});
  const all=isDetroit(area)?[['construction',read('permits',Permits.scan)],['inspection',read('inspections',Permits.inspections)],['acquisition',read('sales',Sales.scan)]]:[];
  const state=/\b([A-Z]{2})\s*$/.exec(area.trim().toUpperCase())?.[1];
  if(cap.sam&&cap.field&&state)all.push(['bid',async signal=>{
   const r=await IntelBridge.request('field',{action:'bids',input:{state,days:window4(days)}},signal);
   if(!Array.isArray(r?.notices))throw Error('The answer was incomplete.');
   return {opportunities:r.notices.map(n=>bid(n,r.from==='copy'?String(r.asOf||'').slice(0,10):'')).filter(Boolean),warnings:[...(r.warnings||[]),...(r.from==='copy'&&r.asOf?['Federal bids come from the public file of '+r.asOf.slice(0,10)+'.']:[])],asOf:r.from==='copy'?r.asOf:''};
  }]);
  return all.filter(([key])=>types.includes(key)).map(([key,run])=>({key,name:names[key],run}));
 }
 /** Asks all of them at once. step(key, {state, count, note, ms}) tells how each is doing. */
 async function run(list,{signal,step}){
  const done={};
  await Promise.all(list.map(async s=>{
   const from=performance.now();step(s.key,{state:'asking'});
   try{
    const r=await s.run(signal);if(!Array.isArray(r?.opportunities))throw Error('The answer was incomplete.');
    signal.throwIfAborted();
    done[s.key]={at:new Date().toISOString(),day:Domain.today(),items:r.opportunities,warnings:r.warnings||[]};
    step(s.key,{state:r.opportunities.length?'here':'empty',count:r.opportunities.length,ms:performance.now()-from});
   }catch(e){if(!signal.aborted)step(s.key,{state:'failed',note:String(e?.message||'No answer.').slice(0,200)})}
  }));
  signal.throwIfAborted();return done;
 }
 const same=l=>[l.date,l.name,l.address,l.event,l.deadline||''].join('|');
 /** What is new, different or no longer listed since the answer before. Only days that both looked at are compared. */
 function compare(before,after,days,was){
  const mark=new Map(),gone=[],from=(day,n)=>new Date(Date.parse(day)-(n-1)*DAY).toISOString().slice(0,10);
  for(const [key,now] of Object.entries(after)){
   const old=before[key];if(!old)continue;
   const had=new Map(old.items.map(l=>[l.id,l])),has=new Set(now.items.map(l=>l.id)),start=from(old.day,was),keep=from(now.day,days);
   for(const l of now.items){const o=had.get(l.id);if(!o){if(l.date>=start)mark.set(l.id,'new')}else if(same(o)!==same(l))mark.set(l.id,'changed')}
   for(const l of old.items)if(!has.has(l.id)&&l.date>=keep)gone.push({id:l.id,name:l.name,address:l.address,date:l.date,category:l.category});
  }
  return {mark,gone};
 }
 return {names,isDetroit,snapshot,sources,run,compare};
})();
