/* What the workspace and the app say to each other: channel "intel:1", same origin only. Opened by itself the workspace
   has no app around it. Then it uses the public sources the browser reaches, and the small local server if one runs. */
window.IntelBridge=(()=>{
 'use strict';
 const params=new URLSearchParams(location.search);
 const embed=parent!==window&&location.origin!=='null'&&params.get('ps')==='1';
 const localEndpoint=['127.0.0.1','localhost','[::1]'].includes(location.hostname)||document.querySelector('meta[name="ps-runtime"]')?.content==='records';
 const pending=new Map(),views=['radar','site','field'];
 const text=(v,max)=>typeof v==='string'?v.slice(0,max):'';
 const view=v=>views.includes(v)?v:'radar';
 let attached=false,ready,onShow,said='';

 function send(data){parent.postMessage({channel:'intel:1',...data},location.origin)}
 function setup(m){
  const copies=m.copies&&typeof m.copies==='object'?m.copies:{};
  // What a paid search costs, in the app's own words. They stand beside the button.
  const cost=Object.fromEntries(['scan','brief','documents'].map(k=>[k,text(m.cost?.[k],300)]));
  return {embedded:true,view:view(m.view),address:text(m.address,240),field:m.field===true,configured:m.configured===true,ai:text(m.ai,40),
   research:m.research==='auto'?'auto':'ask',public:m.public===true,us:m.us===true,sam:m.sam===true,renewals:m.renewals===true,
   handoff:m.handoff===true,companion:m.companion===true,copies,cost};
 }
 function receive(e){
  const m=e.data;
  if(!m||e.source!==parent||e.origin!==location.origin||m.channel!=='intel:1')return;
  if(m.action==='configure'&&!attached&&ready){attached=true;ready(setup(m));return}
  if(m.action==='show'&&attached){onShow?.(view(m.view),text(m.address,240));return}
  const call=pending.get(m.id);if(!call)return;
  if(m.action==='progress'){call.progress?.(text(m.text,300));return}
  if(m.action!=='result')return;
  pending.delete(m.id);
  if(m.error)call.reject(Error(String(m.error).slice(0,300)));else call.resolve(m.result);
 }
 async function init(){
  if(embed){
   window.addEventListener('message',receive);
   return new Promise(resolve=>{
    // The app may still be getting ready itself, so the question is asked again until it answers.
    const ask=setInterval(()=>send({action:'ready'}),700),late=setTimeout(()=>done({failed:true,embedded:true,copies:{},research:'ask',view:view(params.get('view'))}),8000);
    const done=info=>{clearInterval(ask);clearTimeout(late);ready=null;resolve(info)};
    ready=done;send({action:'ready'});
   });
  }
  const alone={view:view(location.hash==='#reports'?'field':location.hash==='#site'?'site':params.get('view')),research:'ask',copies:{}};
  if(localEndpoint){
   try{
    const r=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(7000)});
    if(r.ok){const s=await r.json();return {...alone,field:s.field===true,configured:s.configured===true,ai:s.configured===true?'Claude':'',sam:s.sam===true,local:true,us:true,public:s.public===true}}
   }catch{}
  }
  return {...alone,configured:false};
 }
 /** onProgress gets the app's own words while a long search runs. */
 async function request(action,input,signal,onProgress){
  if(embed){
   if(!attached)throw Error('Close Field Intelligence and open it again from the menu.');
   signal?.throwIfAborted();
   const id=crypto.randomUUID();
   try{
    return await new Promise((resolve,reject)=>{
     pending.set(id,{resolve,reject,progress:onProgress});
     signal?.addEventListener('abort',()=>{send({action:'cancel',id});reject(signal.reason)},{once:true});
     send({action,input,id});
    });
   }finally{pending.delete(id)}
  }
  if(!['site','radar','us','public','field'].includes(action)||!localEndpoint)throw Error('This search runs inside Proposal Studio.');
  const r=await fetch('/api/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input),signal});
  const body=await r.json().catch(()=>({error:'The answer could not be read. Try again.'}));
  if(!r.ok||body.error)throw Error(body.error||'The search failed. Try again.');
  return body;
 }
 /** Where the rep is, for the app's menu, its Back button and its question before leaving. Only when something changed. */
 function state(now){
  if(!attached)return;
  const key=JSON.stringify(now);if(key===said)return;
  said=key;send({action:'state',...now});
 }
 return {embed,init,request,state,stored:()=>attached,onShow:fn=>{onShow=fn},close:()=>embed&&send({action:'close'})};
})();
