/* The drawing as it is right now, kept on this device while a map is open in the app. Nothing is lost when the window closes,
   the app is updated, a save is refused or the phone runs empty. One copy for each proposal and map, until it is attached or
   the rep discards it. It includes the private notes, like the proposal itself. */
(function(root){
 'use strict';
 const PREFIX='ops-map-draft:',key=(pid,mid)=>PREFIX+(pid||'new')+':'+(mid||'new');
 const store=()=>{try{return root.localStorage}catch{return null}};
 /** A short mark for a drawing. The same drawing has the same one. */
 function print(m){
  const text=JSON.stringify([m.title,m.area,m.width,m.depth,m.angle,m.pitch,m.scope,m.verified,m.objects.map(o=>[o.kind,o.label,o.x,o.y,o.w,o.d,o.angle]),m.pins.map(p=>[p.type,p.where,p.note,p.group,p.x,p.y])]);
  let a=0xdeadbeef,b=0x41c6ce57;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
  return (a>>>0).toString(36)+(b>>>0).toString(36)+text.length.toString(36);
 }
 function read(k){
  try{const d=JSON.parse(store().getItem(k));return d&&{...d,key:k,map:root.Model.normalize(d.map)}}catch{return null}
 }
 root.Keep=Object.freeze({
  print,key,
  /** base: the mark of the map as it is in the proposal, to notice later that it was changed there in the meantime. */
  save(pid,mid,map,base){try{store().setItem(key(pid,mid),JSON.stringify({at:Date.now(),pid,mid,map,base}));return true}catch{return false}},
  /** The drawing left for this map. For a new map also one whose proposal isn't open any more, which would never be asked for again. */
  find(pid,mid,open){
   const own=read(key(pid,mid));if(own||mid)return own;
   const s=store();
   for(let i=0;s&&i<s.length;i++){const k=s.key(i);if(!k.startsWith(PREFIX))continue;const d=read(k);if(d&&d.pid&&!open.includes(d.pid))return {...d,stray:true}}
   return null;
  },
  drop(pid,mid){try{store().removeItem(key(pid,mid))}catch{}},
  dropKey(k){try{store().removeItem(k)}catch{}}
 });
})(globalThis);
