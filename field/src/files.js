/* The records and outlines that aren't in the page. In the single page they are there from the start; in the app they are
   files of their own, fetched once when they are needed. Whoever asks twice gets the same answer. */
window.Files=(()=>{
 'use strict';
 const urls=window.FieldFiles||{},asked=new Map(),here=new Set();
 // The code holds on to these from the start, so they are filled and never replaced.
 const put={
  records:rows=>Records.leads.push(...rows),
  parcels:rows=>Object.assign(Cadastre,rows),
  reports:rows=>FieldCapture.push(...rows)
 };
 async function get(name){
  let answer;
  try{answer=await fetch(urls[name],{credentials:'same-origin'})}catch{}
  if(!answer?.ok)throw Error('These records aren’t on this device yet. Connect to the internet once and try again.');
  put[name](await answer.json());here.add(name);
 }
 const ready=name=>!urls[name]||here.has(name);
 function load(name){
  if(ready(name))return Promise.resolve();
  if(!asked.has(name))asked.set(name,get(name).catch(e=>{asked.delete(name);throw e}));
  return asked.get(name);
 }
 /** Everything else, while the rep reads. Afterwards the workspace opens without a connection. */
 async function rest(){
  for(const name of Object.keys(urls))await load(name).catch(()=>{});
  // Pictures only help later if the app keeps them.
  if(!navigator.serviceWorker?.controller||navigator.connection?.saveData)return;
  for(const url of new Set([...Object.values(window.Terrain||{}),...Object.values(window.AerialTiles||{})])){
   if(url.startsWith('data:')||!navigator.onLine)return;
   await fetch(url,{priority:'low'}).then(r=>r.blob()).catch(()=>{});
  }
 }
 return {ready,load,rest};
})();
