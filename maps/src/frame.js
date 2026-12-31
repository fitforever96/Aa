/* The line to the app around the editor. HOST.md of the supplied package describes it. The app has added three things to it:
   aiName with the data at the start, its own words when a request fails, and ps:stop for a request the rep calls off.
   One request at a time, only to this address, and only heard from the window around this one. */
(function(root){
 'use strict';
 const inside=root.parent!==root&&new URLSearchParams(location.search).get('ps')==='1',{origin}=location;
 // The app gives an AI 150 seconds and answers by itself then. These limits are for an app that doesn't answer at all.
 const LIMIT={'ps:generate':165000,'ps:attach':60000},ANSWER={'ps:generate':'ps:result','ps:attach':'ps:saved'};
 const SILENT={'ps:generate':'No answer came back. Your map is unchanged. Try again.',
  'ps:attach':'The app has not confirmed that the map was saved. Look at the proposal before you attach it again.'};
 class Stopped extends Error{}
 let begin=null,current=null,ending=null;
 const send=message=>root.parent.postMessage(message,origin);

 async function request(kind,payload){
  // A request that was called off is over when the app says so, or soon after.
  if(ending)await Promise.race([ending.done,new Promise(ok=>setTimeout(ok,4000))]);
  ending=null;
  return new Promise((resolve,reject)=>{
   const requestId=root.Model.id(),timer=setTimeout(()=>{current=null;reject(Error(SILENT[kind]))},LIMIT[kind]);
   current={kind,requestId,resolve,reject,timer};send({kind,requestId,...payload});
  });
 }
 root.addEventListener('message',e=>{
  if(!inside||e.origin!==origin||e.source!==root.parent||!e.data)return;
  const d=e.data;
  if(d.kind==='ps:init'){const start=begin;begin=null;start?.(d);return}
  if(ending&&d.requestId===ending.requestId){ending.over();return}
  const c=current;if(!c||d.requestId!==c.requestId||d.kind!==ANSWER[c.kind])return;
  clearTimeout(c.timer);current=null;if(d.error)c.reject(Error(String(d.error)));else c.resolve(d.result);
 });
 root.Frame=Object.freeze({
  inside,Stopped,
  /** Says that the editor is there. start gets the data, once. */
  ready(start){begin=start;send({kind:'ps:ready'})},
  generate:input=>request('ps:generate',{input}),
  attach:payload=>request('ps:attach',payload),
  /** Calls a running AI request off. Whatever still comes back for it is ignored. */
  stop(){
   const c=current;if(c?.kind!=='ps:generate')return;
   clearTimeout(c.timer);current=null;ending={requestId:c.requestId};ending.done=new Promise(ok=>ending.over=ok);
   send({kind:'ps:stop',requestId:c.requestId});c.reject(new Stopped('Stopped. Your map is unchanged.'));
  },
  close(){send({kind:'ps:close'})}
 });
})(globalThis);
