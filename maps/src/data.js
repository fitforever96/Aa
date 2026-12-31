(function(root){
 'use strict';
 const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 const limit=(n,min,max)=>Math.min(max,Math.max(min,n));
 const round=n=>Math.round(1000*n)/1000;
 const s=(value,len=120)=>typeof value==='string'?value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\u202A-\u202E\u2066-\u2069]/g,' ').trim().slice(0,len):'';
 const num=(v,min,max)=>{if(!Number.isFinite(v)||v<min||v>max)throw Error('Check the dimensions and positions on this map.');return v};
 function normalize(m){
  const width=num(m.width,8,2000),depth=num(m.depth,8,2000);
  if(!Array.isArray(m.objects)||!Array.isArray(m.pins)||m.pins.length>500||m.objects.length>300)throw Error('Use up to 300 shapes and 500 points per map.');
  const set=new Set();
  const unique=v=>{let t=s(v,160)||id();if(set.has(t))t=id();set.add(t);return t};
  const pos=o=>({id:unique(o.id),x:num(o.x,0,width),y:num(o.y,0,depth)});
  return {version:1,id:s(m.id,160)||id(),title:s(m.title)||'Untitled site',area:s(m.area)||'Site plan',width,depth,
   angle:num(m.angle??-16,-360000,360000),pitch:limit(num(m.pitch??52,0,90),25,80),demo:m.demo===true,
   verified:m.verified===true,scope:s(m.scope,1800),source:s(m.source,65)||'Sketch',
   assumptions:(Array.isArray(m.assumptions)?m.assumptions:[]).slice(0,32).map(t=>s(t,512)),
   objects:m.objects.map(o=>{
    if(!MapScene.kinds.includes(o.kind))throw Error('This shape is unavailable in this version.');
    return {...pos(o),kind:o.kind,w:num(o.w,.01,3000),d:num(o.d,.01,3000),angle:num(o.angle??0,-360000,360000),label:s(o.label)}
   }),
   pins:m.pins.map(p=>({...pos(p),type:s(p.type,80)||'Device',where:s(p.where,240),note:s(p.note,1500),group:['A','B'].includes(p.group)?p.group:''}))};
 }
 function fit(o,m){
   let t=o.angle*Math.PI/180,c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
   let rx=(o.w*c+o.d*s)/2,ry=(o.w*s+o.d*c)/2;
   if(rx*2>m.width+.003||ry*2>m.depth+.003)throw Error('The shape is too large for this angle. Reduce its size or enlarge the site.');
   o.x=limit(o.x,rx,m.width-rx);o.y=limit(o.y,ry,m.depth-ry);
   return o;
 }
 function check(m){
   const alerts=[];
   if(!m.objects.length&&!m.pins.length)alerts.push('Add a wall, shape or device first.');
   const bad=m.objects.findIndex(o=>{try{const a=fit({...o},m);return Math.hypot(a.x-o.x,a.y-o.y)>.02}catch{return true}});
   if(bad>=0)alerts.push('Shape '+(bad+1)+' extends outside the map. Move it within the site.');
   const seen=new Set();
   for(let i=0;i<m.pins.length;i++){const p=m.pins[i],key=p.x.toFixed(2)+' '+p.y.toFixed(2);
    if(seen.has(key)){alerts.push('Point '+(i+1)+' shares a location with another point. Separate them first.');break}seen.add(key)}
   return alerts;
 }
 function line(m,p1,p2,count,type,where,group){
   num(count,1,500-m.pins.length);if(!Number.isInteger(count))throw Error('Enter a whole number of devices.');
   const result=Array.from({length:count},(_,i)=>{
     const f=count===1?.5:i/(count-1);return {id:id(),type,x:round(p1.x+(p2.x-p1.x)*f),y:round(p1.y+(p2.y-p1.y)*f),where:where||'',group:group||'',note:''}
   });return result;
 }
 function resize(m,w,d){
   num(w,8,2000);num(d,8,2000);
   const rx=w/m.width,ry=d/m.depth,map=structuredClone(m);
   for(const p of [...map.pins,...map.objects]){
    p.x=limit(p.x*rx,0,w);p.y=limit(p.y*ry,0,d);
    if(p.kind){
     const a=(p.angle||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
     p.w*=Math.hypot(c*rx,s*ry);p.d*=Math.hypot(c*ry,s*rx);p.angle=Math.atan2(s*ry,c*rx)*180/Math.PI;
     if(!Number.isFinite(p.w)||p.w<.01||p.d<.01)throw Error('This size makes a shape too small.');
    }
   }
   map.width=w;map.depth=d;map.verified=false;return normalize(map)
 }
 function saveProposal(proposal,map,matchId){
   const draft=structuredClone(proposal);let copy=normalize(map);
   const i=draft.maps.findIndex(t=>t.id===matchId);
   if(matchId&&i<0)throw Error('This map is no longer available in that draft.');
   if(i>=0){copy.id=matchId;draft.maps[i]=copy}else{copy.id=id();draft.maps.push(copy)}
   draft.updated=Date.now();draft.revision++;return {draft,copy};
 }
 root.Model={normalize,fit,check,id,limit,round,line,resize,saveProposal};
})(globalThis);
