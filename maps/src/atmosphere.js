/* Screen-only lighting for the editor and presentation. The base canvas stays still
 * between gestures. Everything here is projected from the current, filtered scene.
 * Coordinates below are CSS pixels, independent of the map's adaptive pixel ratio. */
(function(root){
'use strict';
const tau=2*Math.PI,amber='#ffbd77',mint='#7ff9df',ice='#69cbe4';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const num=n=>Math.round(n*100)/100,number=i=>String(i+1).padStart(2,'0');
const title=s=>s[0].toUpperCase()+s.slice(1);
const sprites=new Map();
function light(q,x,y,r,color,opacity,flat=1){
 let img=sprites.get(color);
 if(!img){
  img=document.createElement('canvas');img.width=img.height=128;
  const p=img.getContext('2d'),g=p.createRadialGradient(64,64,0,64,64,64);
  for(const [u,a] of [[0,'ff'],[.12,'b6'],[.32,'5a'],[.62,'1d'],[1,'00']])g.addColorStop(u,color+a);
  p.fillStyle=g;p.fillRect(0,0,128,128);sprites.set(color,img);
 }
 q.globalAlpha=opacity;q.drawImage(img,x-r,y-r*flat,2*r,2*r*flat);
}
function line(q,A,B,color,opacity,width){
 q.globalAlpha=opacity;q.strokeStyle=color;q.lineWidth=width;q.beginPath();q.moveTo(...A);q.lineTo(...B);q.stroke();
}
function outline(q,path,color,opacity,width,dy=0){
 q.globalAlpha=opacity;q.lineWidth=width;q.strokeStyle=color;q.beginPath();
 for(const [x,y] of path)q.lineTo(x,y+dy);q.closePath();q.stroke();
}

/** Cache projection and hit volumes only once at rest. A moving camera draws just the base scene. */
function projection(cam,m,unit,W,H){
 const {w,d,c,s,a,b}=cam,scale=cam.sc/unit,pt=(x,y,z=0)=>[cam.x(x,y)/unit,cam.y(x,y,z)/unit];
 const floor=[pt(0,0),pt(w,0),pt(w,d),pt(0,d)];
 const marks=cam.marks.map(k=>({...k,x:k.x/unit,y:k.y/unit,r:k.r/unit,anchorY:k.anchorY/unit,u:m.pins[k.i].x/w}))
  .filter(k=>k.x>-50&&k.x<W+50&&k.y>-50&&k.y<H+50);
 // The orbit reprojects every frame. Build hit volumes on demand only when inspected.
 let parts;
 const fixtures=()=>parts??=(cam.fixtures||[]).map(({i,z})=>{
  const o=m.objects[i],r=(o.angle||0)*tau/360,cs=Math.cos(r),sn=Math.sin(r);
  const corner=(x,y,h)=>pt(o.x+(x*o.w*cs-y*o.d*sn)/2,o.y+(x*o.w*sn+y*o.d*cs)/2,h);
  const quad=h=>[corner(-1,-1,h),corner(1,-1,h),corner(1,1,h),corner(-1,1,h)];
  // A ray from the floor towards the camera, expressed along this object's own axes.
  const dx=(s*cs+c*sn)*b/a,dy=(c*cs-s*sn)*b/a;
  return {o,i,z,cs,sn,dx,dy,base:quad(0),top:quad(z),center:pt(o.x,o.y,z)};
 });
 function pick(p){
  let near=Infinity,found=null;
  for(const k of marks){
   const dist=Math.hypot(k.x-p.x,k.y-p.y);
   if(dist<Math.max(k.r+4,p.type==='mouse'?13:22)&&dist<near){near=dist;found={list:'pins',i:k.i}}
  }
  if(found)return found;
  const parts=fixtures(),floorPt=cam.floor(p.x*unit,p.y*unit),pad=(p.type==='mouse'?2:5)/scale;
  // Reverse painter's order. Test both visible sides as well as the top of rotated fixtures.
  for(let j=parts.length-1;j>=0;j--){
   const {o,i,z,cs,sn,dx,dy}=parts[j],x=floorPt.x-o.x,y=floorPt.y-o.y;
   let low=0,high=z;
   function meets(start,step,r){
    if(Math.abs(step)<1e-8)return Math.abs(start)<=r;
    const from=(-r-start)/step,to=(r-start)/step;
    low=Math.max(low,Math.min(from,to));high=Math.min(high,Math.max(from,to));return high>=low;
   }
   if(meets(x*cs+y*sn,dx,o.w/2+pad)&&meets(y*cs-x*sn,dy,o.d/2+pad))return {list:'objects',i};
  }
  return null;
 }
 return {cam,m,W,H,marks,fixtures,floor,scale,pt,pick};
}

/** Catch the passing beam on raised edges. Intersect its floor line with the
 * object's rotated footprint and lift that segment to the painted height. */
const reflectors=new Set(['rack','shelf','wall','window','counter','crate','building']);
function reflect(q,scene,x,intensity){
 const {cam,m,pt}=scene;
 let count=0;
 for(const {i,z} of cam.fixtures){
  const o=m.objects[i],dx=x-o.x;
  if(!reflectors.has(o.kind)||Math.abs(dx)>(o.w+o.d)/2||!z)continue;
  const r=(o.angle||0)*tau/360,c=Math.cos(r),s=Math.sin(r);
  let low=-Infinity,high=Infinity;
  function clip(offset,step,half){
   if(Math.abs(step)<1e-8)return Math.abs(offset)<=half;
   const mid=-offset/step,span=half/Math.abs(step);
   low=Math.max(low,mid-span);high=Math.min(high,mid+span);return high>low;
  }
  if(!clip(dx*c,s,o.w/2)||!clip(-dx*s,c,o.d/2))continue;
  const near=o.y+(cam.c>=0?high:low),far=o.y+(cam.c>=0?low:high);
  const A=pt(x,near,z),B=pt(x,far,z),C=pt(x,near);
  // Fade at entry and exit so a long, parallel aisle never switches on all at once.
  const edge=(Math.abs(c)*o.w+Math.abs(s)*o.d)/2;
  const shine=intensity*Math.min(1,(edge-Math.abs(dx))/Math.max(.01,Math.min(edge*.65,m.width*.012)));
  if(shine<=0)continue;
  line(q,A,B,amber,.16*shine,6);line(q,A,B,'#ffdb9f',.88*shine,1.12);
  line(q,A,C,amber,.6*shine,.9);light(q,...A,18,amber,.56*shine,.74);
  if(++count===24)break;
 }
}

/** A single light travels in floor coordinates. Never change the camera or move a pin's hit area. */
function sweep(q,scene,t){
 const {cam,floor,scale,marks,W,H}=scene,{c,s,a,b,w,d}=cam;
 const speed=t*.54-.76,f=.5+.596*Math.sin(speed),dir=Math.sign(Math.cos(speed)),x=f*w;
 const left=clamp(Math.min(x,x-dir*.17*w),0,w),right=clamp(Math.max(x,x-dir*.17*w),0,w);
 q.save();q.translate(...floor[0]);q.transform(c*scale,s*a*scale,-s*scale,c*a*scale,0,0);
 if(right>left){
  const g=q.createLinearGradient(x,0,x-dir*.17*w,0);
  g.addColorStop(0,'#ffbf7d48');g.addColorStop(.19,'#fcb17023');g.addColorStop(1,'#ee985000');
  q.fillStyle=g;q.globalAlpha=cam.plan?.38:.72;q.fillRect(left,0,right-left,d);
 }
 q.restore();
 if(f>=0&&f<=1){
  const A=[floor[0][0]+x*c*scale,floor[0][1]+x*s*a*scale],B=[A[0]-s*d*scale,A[1]+c*a*d*scale];
  const intensity=(cam.plan?.54:1)*Math.min(1,f*16,(1-f)*16);
  line(q,A,B,amber,intensity*.08,9);line(q,A,B,amber,intensity*.18,3);line(q,A,B,'#ffe1af',intensity*.84,1);
  if(!cam.plan)reflect(q,scene,x,intensity);
  for(const p of [A,B])light(q,...p,24,amber,.45*intensity,.65);
 }
 // A soft shaft of mint light rolls over the opposite side of the slab.
 const u=.5+.38*Math.sin(t*.37+1.5),v=.5+.37*Math.cos(t*.49),r=Math.min(W,H)*.52;
 light(q,floor[0][0]+(u*w*c-v*d*s)*scale,floor[0][1]+a*(u*w*s+v*d*c)*scale,r,ice,cam.plan?.045:.1,.85);
 if(!cam.plan){
  const drop=Math.min(12,scale*cam.Z*.48)*Math.min(1,b/.35);
  for(let i=0;i<4;i++){
   const p=floor[i],to=floor[(i+1)%4];if(to[0]>p[0])continue;
   const A=[p[0],p[1]+drop+3],B=[to[0],to[1]+drop+3],v=(i*.34+t*.125)%1;
   const at=k=>[A[0]+(B[0]-A[0])*k,A[1]+(B[1]-A[1])*k];
   line(q,A,B,ice,.33,.7);line(q,at(Math.max(0,v-.09)),at(v),mint,.74*Math.sin(v*Math.PI),1.3);
   light(q,...at(v),26,mint,.4*Math.sin(v*Math.PI),.42);
  }
 }
 // A dense drawing gets a small, bounded number of simultaneous pulse rings.
 const dense=marks.length>40;
 for(const k of marks){
  const {x,y,r,color,i}=k,pass=Math.max(0,1-Math.abs(k.u-f)*12),phase=(t*.38+i*.61803)%1;
  if(dense&&(pass<.35||i%Math.ceil(marks.length/96)))continue;
  const alpha=(1-phase)**2;
  q.globalAlpha=(.47*alpha+.24*pass)*(dense?.6:1);q.strokeStyle=color;q.lineWidth=.85;
  const R=r*(1.17+phase*1.72),ground=!k.hidden&&!cam.plan&&!dense;
  q.beginPath();q.ellipse(x,ground?k.anchorY:y,R,ground?R*a:R,0,0,tau);q.stroke();
  if(!dense){
   const pulse=.5+.5*Math.cos(t*2.38+i*2.4);
   light(q,x,y,r*3.35,color,.065+.058*pulse+.16*pass);
   light(q,x,y-r,r*1.48,color,.25+.28*pulse+.18*pass,.32);
  }
 }
 // Keep the white-hot edge of the beam clear of the placement numbers.
 q.globalCompositeOperation='destination-out';q.globalAlpha=1;q.fillStyle='#000';q.beginPath();
 for(const k of marks){
  if(dense&&Math.abs(k.u-f)>.12)continue;
  const r=k.r*.94;q.moveTo(k.x+r,k.y);q.arc(k.x,k.y,r,0,tau);
 }
 q.fill();q.globalCompositeOperation='lighter';
}

/** Only public placement fields are shown. Service groups and technician notes do not enter this layer. */
function anchor(scene,target){
 if(!target)return null;
 const {i,list}=target;
 if(list==='pins'){
  const k=scene.marks.find(mark=>mark.i===i);if(!k)return null;
  const p=scene.m.pins[i];
  return {...k,heading:number(i)+'   '+p.type,detail:p.where||num(p.x)+' × '+num(p.y)+' ft'};
 }
 const part=scene.fixtures().find(o=>o.i===i);if(!part)return null;
 const {o,center:[x,y]}=part;
 return {part,x,y,r:4,color:mint,heading:o.label||title(o.kind)+' '+number(i),detail:(o.label?title(o.kind)+'  ·  ':'')+num(o.w)+' × '+num(o.d)+' ft'};
}
function callout(q,scene,k,t){
 const {W,H}=scene,{x,y,r,color,part}=k;
 if(x<0||x>W||y<0||y>H)return;
 if(part){
  outline(q,part.base,mint,.65,1);
  if(!scene.cam.plan)outline(q,part.top,mint,.48,1);
  light(q,x,y,13,mint,.83);q.beginPath();q.arc(x,y,2.5,0,tau);q.fillStyle='#f2ffff';q.fill();
 }else{
  q.beginPath();q.arc(x,y,r*1.34,0,tau);q.globalAlpha=.94;q.strokeStyle=color;q.lineWidth=1.6;q.stroke();
 }
 if(W<210||H<125)return;
 // Lay out once per focus. Prefer space above the anchor and away from other points.
 if(!k.box){
  const max=Math.min(W-90,212),height=53;
  const fit=(str,font)=>{
   q.font=font;
   let text=str.replace(/\s+/g,' ').slice(0,64);
   if(q.measureText(text).width>max||str.length>64){
    while(text.length&&q.measureText(text+'…').width>max)text=text.slice(0,-1);
    text=text.trimEnd()+'…';
   }
   return {text,font,width:q.measureText(text).width};
  };
  const head=fit(k.heading,'bold 13px Inter, sans-serif'),sub=fit(k.detail,'12px Inter, sans-serif');
  const width=Math.ceil(Math.max(103,head.width,sub.width))+25;
  const places=[];
  for(const side of [1,-1])for(const up of [-1,1]){
   const near=x+side*28,tx=clamp(side===1?near:near-width,10,W-width-10);
   const ty=clamp(y+up*(r+29)-(up===-1?height:0),8,H-height-8);
   const occupied=scene.marks.reduce((n,p)=>n+(p.x>tx-p.r&&p.x<tx+width+p.r&&p.y>ty-p.r&&p.y<ty+height+p.r?1:0),0);
   const score=occupied*14+(ty<37?6:0)+(ty+height>H-38?7:0)+(tx+width>W-54?3:0)+(up===1?1:0)
    +(up===1?ty-y<r+6:y-ty-height<r+6)*40;
   places.push({dx:tx-x,dy:ty-y,width,height,head,sub,score});
  }
  k.box=places.sort((a,b)=>a.score-b.score)[0];
 }
 const {dx,dy,width,height,head,sub}=k.box;
 const tx=clamp(x+dx,10,W-width-10),ty=clamp(y+dy,8,H-height-8);
 const ty2=ty+1.5*Math.sin(t*1.5),u=clamp(x,tx+12,tx+width-12),v=ty2+(ty2<y?height:0),angle=Math.atan2(v-y,u-x);
 q.globalCompositeOperation='source-over';
 line(q,[x+(r+3)*Math.cos(angle),y+(r+3)*Math.sin(angle)],[u,v],color,.85,1);
 q.globalAlpha=1;q.beginPath();q.roundRect(tx,ty2,width,height,9);q.fillStyle='#07141cf5';q.fill();
 q.strokeStyle=color+'86';q.lineWidth=1;q.stroke();
 q.textBaseline='middle';q.font=head.font;q.fillStyle=color;q.fillText(head.text,tx+12,ty2+17);
 q.font=sub.font;q.fillStyle='#dee9ed';q.fillText(sub.text,tx+12,ty2+36);
}

/** Enter the orbit with zero velocity where the opening move ends. Always
 * sample the original view, so even a long presentation cannot accumulate drift. */
function orbit(view,t){
 if(view.plan)return view;
 const ease=1-Math.exp(-t*2);
 return {...view,angle:view.angle+6.2*ease*Math.sin(.43*t),
  pitch:view.pitch+2.85*ease*Math.sin(.57*t)};
}

/** How many frames pass between two pictures and how sharp the presented site is, from a fast device to a slow one. */
const paces=[[0,1],[1,.9],[2,.75],[3,.6]];
/** One lightweight overlay, shared by the two screens. No animation callbacks while paused or hidden.
 * slower() asks for the presented site again, with the sharpness this device can keep up with. */
function MapAtmosphere(slower=()=>{}){
 let target=null,q,scene,hover=null,selected=null,focus=null,paused=false,asleep=false,frame=0,elapsed=0,last=0;
 let flight=null,age=0,interval=14;
 // What this device can do with a plan of this size. Learned once, never while a hand is on the map.
 const learned=new Map();
 let plan='',level=0,ticks=0,spent=0,late=0,prev=0,skipped=0;
 // The beat of the screen itself: 60 frames a second, and 30 on a phone that saves its battery.
 let beat=16.7,idle=0,rests=0;
 const cancel=()=>{cancelAnimationFrame(frame);frame=last=prev=0};
 const take=to=>{level=to;learned.set(plan,to)};
 /** Frames that keep coming later than the screen's own beat mean that the light takes too much. Then it gets fewer pictures, so
  * that the map answers at once. When even that is too much, the presented site stands still where it is, sharp again, under the light. */
 function pace(now){
  const gap=now-prev;prev=now;
  if(gap>1000)return;
  ticks++;spent+=Math.min(gap,250);
  // After a frame without a picture the next one comes with the beat of the screen.
  if(skipped){idle+=gap;rests++}
  if(ticks<6||spent<500)return;
  const mean=spent/ticks,rest=rests>2?idle/rests:0;ticks=spent=idle=rests=0;
  if(rest>25&&rest<40&&mean<rest*1.15){beat=rest;late=0;if(level===1)take(0);return}
  if(mean<beat*1.5){late=0;return}
  // A single slow half second is something else, such as a plan that has just been opened.
  if(!level&&!late++)return;
  if(level<paces.length)take(Math.min(paces.length,level+(mean>(level?60:110)?2:1)));
  const shown=flight;if(level===paces.length)flight=null;
  if(shown)slower();
 }
 function paint(){
  if(!target)return;
  q.clearRect(0,0,scene.W+1,scene.H+1);
  q.globalCompositeOperation='lighter';
  if(!paused)sweep(q,scene,elapsed);
  if(focus)callout(q,scene,focus,elapsed);
 }
 function tick(now){
  frame=0;
  if(!target||asleep||paused)return;
  pace(now);
  if(!last||now-last>interval&&skipped>=paces[Math.min(level,paces.length-1)][0]){
   skipped=0;
   const dt=last?Math.min(.066,(now-last)/1000):0;
   elapsed+=dt;last=now;
   if(flight&&dt){
    age+=dt;
    const cam=flight.render(orbit(flight.view,age)),box=focus?.box;
    scene=projection(cam,scene.m,flight.unit,scene.W,scene.H);
    focus=anchor(scene,hover||selected);if(focus)focus.box=box;
   }
   paint();
  }else skipped++;
  frame=requestAnimationFrame(tick);
 }
 function start(){
  cancel();if(!target||asleep)return;
  paint();if(!paused)frame=requestAnimationFrame(tick);
 }
 function reset(){
  if(!target)return;
  cancel();q.clearRect(0,0,scene.W+1,scene.H+1);
  target=scene=focus=selected=hover=q=flight=null;age=0;
 }
 function mount(canvas,m,cam,unit,W,H,pick,show=null){
  if(target!==canvas)reset();
  target=canvas;
  const size=(show?'show ':'edit ')+Math.round((m.objects.length+m.pins.length)/60);
  if(plan!==size){plan=size;level=learned.get(size)||0;ticks=spent=late=idle=rests=0}
  const ratio=Math.min(level>1?1.5:2,window.devicePixelRatio||1,Math.sqrt(2400000/(W*H)));
  const w=Math.max(1,Math.round(W*ratio)),h=Math.max(1,Math.round(H*ratio));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  q=canvas.getContext('2d');q.setTransform(w/W,0,0,h/H,0,0);q.lineCap=q.lineJoin='round';
  // Only Present can move the camera. A large site uses a steady 30 Hz budget.
  flight=show&&!show.view.plan&&level<paces.length?{...show,unit}:null;
  interval=flight&&m.objects.length+m.pins.length>185?30:14;
  if(show)cam=show.render(orbit(show.view,age));
  scene=projection(cam,m,unit,W,H);
  if(!show){selected=pick;hover=null}
  focus=anchor(scene,hover||selected);start();
 }
 function point(over,lock=false){
  if(!target)return;
  if(lock)selected=over;
  else if(hover?.list===over?.list&&hover?.i===over?.i)return;
  hover=over;focus=anchor(scene,over||selected);if(paused&&!asleep)paint();
 }
 return {mount,reset,point,get active(){return !!target},
  /** How sharp the presented site is drawn, from 1 down. */
  sharpness:m=>(paces[learned.get('show '+Math.round((m.objects.length+m.pins.length)/60))||0]||[0,1])[1],
  pick:p=>scene?.pick(p)||null,
  pause(value){paused=value;start()},sleep(value){asleep=value;start()}};
}
root.MapAtmosphere=MapAtmosphere;
})(typeof window!=='undefined'?window:globalThis);
