/**
 * Same-origin embed. Supply authorized server callbacks and a review-only draft action.
 * Static inspection notes stay separate from public research. No key, draft list or customer history enters the frame.
 */
export function openIntelligence({container,src,view='radar',scan,brief,national,records,field,sam=false,reviewDraft,close}){
 const u=new URL(src,location.href);
 if(u.origin!==location.origin||u.username||u.password||location.origin==='null') throw Error('Use a trusted same-origin path.');
 u.searchParams.set('ps','1');
 const f=document.createElement('iframe');
 f.title='Opportunity Radar and Autonomous Site Intelligence'; f.src=u.href; f.style.cssText='border:0;width:100%;height:100%;display:block';
 f.allow='clipboard-write'; const calls=new Map();
 let stopped=false;
 const tell=data=>{if(!stopped)f.contentWindow?.postMessage({channel:'intel:1',...data},u.origin)};
 const live=typeof scan==='function'&&typeof brief==='function';
 const publicEnabled=typeof records==='function', federal=sam===true&&typeof scan==='function';
 const shapes=new Map([
  ['permits',['days']], ['sales',['days']], ['inspections',['days']],
  ['detroit',['address','city','parcelId','lat','lon']], ['nearby',['lat','lon','parcelId']], ['water',['lat','lon']]
 ]);
 function dispose(){if(stopped)return;stopped=true;window.removeEventListener('message',receive);for(const c of calls.values()) c.abort();calls.clear();f.remove()}
 async function receive(e){
  const m=e.data;if(stopped||e.origin!==u.origin||e.source!==f.contentWindow||!m||m.channel!=='intel:1')return;
  const {id,action,input}=m;
  if(action==='ready')return tell({action:'configure',configured:live,field:typeof field==='function',public:publicEnabled,sam:federal,us:typeof national==='function',handoff:typeof reviewDraft==='function',view});
  if(action==='close'){dispose();close?.();return}
  if(typeof id!=='string'||id.length>80)return;
  if(action==='cancel'){calls.get(id)?.abort();return}
  if(calls.has(id))return;
  // Three public reads and three free searches may run next to one paid or federal request.
  const free=['food','health','bids','renewals','property'],kind=action==='public'?'public':action==='us'||action==='field'&&free.includes(input?.action)?'free':'one';
  if([...calls.values()].filter(c=>c.kind===kind).length>=(kind==='one'?1:3))return tell({action:'result',id,error:'Please wait for the previous request to finish.'});
  const controller=new AbortController();controller.kind=kind;calls.set(id,controller);
  try{
   if(!input||typeof input!=='object')throw Error();
   let result;
   if(action==='field'&&typeof field==='function'){
    const keys={food:['query','days','signal'],health:['kind','state','city','name','zip','ccn','pestOnly','sanitationOnly'],bids:['state','city','days'],discover:['topic','query','where']};
    if(typeof input.action!=='string'||!Object.hasOwn(keys,input.action)||!input.input||typeof input.input!=='object'||Array.isArray(input.input))throw Error();
    if(input.action==='bids'&&!federal||input.action==='discover'&&!live)throw Error();
    const values=Object.entries(input.input);
    if(!values.every(([k,v])=>keys[input.action].includes(k)&&(typeof v==='string'&&v.length<=160||typeof v==='boolean'||Number.isFinite(v))))throw Error();
    result=await field({action:input.action,input:Object.fromEntries(values)},controller.signal);
   }
   else if(action==='public'&&publicEnabled){
    const fields=shapes.get(input.action), raw=input.input;
    if(!fields||!raw||typeof raw!=='object'||Array.isArray(raw))throw Error();
    const data={};
    for(const key of fields){
     const v=raw[key];if(v===undefined||v===null)continue;
     if(!(typeof v==='string'&&v.length<=160||Number.isFinite(v)))throw Error();
     data[key]=v;
    }
    result=await records({action:input.action,input:data},controller.signal);
   }
   else if(action==='site'&&live)result=await brief({address:input.address,geocode:input.geocode===true},controller.signal);
   else if(action==='us'&&typeof national==='function'&&typeof input.address==='string'&&input.address.length<=160)
    result=await national({address:input.address},controller.signal);
   else if(action==='radar'&&(live||federal))result=await scan({territory:input.territory,categories:input.categories,days:input.days,geocode:input.geocode===true,onlySam:input.onlySam===true||!live},controller.signal);
   else if(action==='handoff'&&reviewDraft&&typeof input.notes==='string'&&input.notes.trim()&&input.notes.length<=8000){
    const ok=await reviewDraft({address:String(input.address).slice(0,240),site:String(input.site).slice(0,160),notes:input.notes.trim()},controller.signal);
    result={ok:ok===true};
   }else throw Error();
   if(!controller.signal.aborted)tell({action:'result',id,result});
  }catch{if(!controller.signal.aborted)tell({action:'result',id,error:'The workspace could not complete this action. Check access and try again.'})}
  finally{calls.delete(id)}
 }
 window.addEventListener('message',receive);container.append(f);return dispose;
}
