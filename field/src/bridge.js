/* Portal transport. Standalone local demo can never send a provider request from a static URL. */
window.IntelBridge=(()=>{
 const embed=parent!==window&&location.origin!=='null'&&new URLSearchParams(location.search).get('ps')==='1';
 const localEndpoint=['127.0.0.1','localhost','[::1]'].includes(location.hostname)||document.querySelector('meta[name="ps-runtime"]')?.content==='records';
 const pending=new Map();
 let attached=false,info,ready;
 function consume(e){
  const m=e.data;
  if(!m||e.source!==parent||e.origin!==location.origin||m.channel!=='intel:1')return;
  if(m.action==='configure'&&!attached&&ready){
   attached=true;info={field:m.field===true,configured:m.configured===true,public:m.public===true,sam:m.sam===true,us:m.us===true,handoff:m.handoff===true,view:m.view==='field'?'field':m.view==='site'?'site':'radar',embedded:true};ready(info);
  }
  if(m.action==='result'&&pending.has(m.id)){
   let p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(String(m.error).slice(0,300))):p.resolve(m.result)
  }
 }
 function send(data){parent.postMessage({channel:'intel:1',...data},location.origin)}
 async function init(){
  if(embed){
   window.addEventListener('message',consume);
   return new Promise(resolve=>{ready=resolve;send({action:'ready'});setTimeout(()=>{if(!attached){ready=null;resolve({failed:true,embedded:true})}},8000)});
  }
  if(localEndpoint){
   try{const r=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(7000)});
    if(r.ok){const s=await r.json();return {field:s.field===true,configured:s.configured===true,sam:s.sam===true,local:true,us:true,public:s.public===true}}}catch{}
  }
  return {configured:false}
 }
 async function request(action,input,signal){
  if(embed){
   if(!attached)throw Error('Reopen Intelligence from the workspace.');
   const id=crypto.randomUUID();
   try{return await new Promise((resolve,reject)=>{
    pending.set(id,{resolve,reject});
    signal.addEventListener('abort',()=>{send({action:'cancel',id});reject(signal.reason)},{once:true});
    send({action,input,id})
   })}finally{pending.delete(id)}
  }
  if(!['site','radar','us','public','field'].includes(action)||!localEndpoint)throw Error('Research requires the approved server.');
  const r=await fetch('/api/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input),signal});
  const body=await r.json().catch(()=>({error:'The service returned an unreadable reply.'}));
  if(!r.ok||body.error)throw Error(body.error||'Research failed. Try again.');
  return body;
 }
 return {init,request,close:()=>embed&&send({action:'close'})}
})();
