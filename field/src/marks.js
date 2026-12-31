/* The symbols of the map. The map, the list and the map key all draw them here, so the key can never show something else.
   Every one differs in shape as well as in colour: a ring around the dot for high priority, a plain dot for the next group,
   an open circle below that, a diamond for places with agency reports. */
window.Marks=(()=>{
 'use strict';
 const hue={hot:'#ff3355',warm:'#ffb32e',cool:'#6cc9ff',report:'#eef3fa',saved:'#ffb32e',dark:'#0b0d12',line:'#ffffff'};
 const TAU=Math.PI*2,sprites=new Map();
 const circle=(g,x,y,r)=>{g.beginPath();g.arc(x,y,r,0,TAU)};
 const diamond=(g,x,y,r)=>{g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r,y);g.lineTo(x,y+r);g.lineTo(x-r,y);g.closePath()};
 const veil=(hex,a)=>hex+Math.round(a*255).toString(16).padStart(2,'0');
 function glow(g,x,y,r,color,a){
  if(!shine)return;
  const f=g.createRadialGradient(x,y,0,x,y,r);f.addColorStop(0,veil(color,a));f.addColorStop(.45,veil(color,a*.34));f.addColorStop(1,veil(color,0));
  g.fillStyle=f;circle(g,x,y,r);g.fill();
 }
 let shine=true;
 /** What a symbol is: {kind:'lead'|'report', band:'hot'|'warm'|'cool', approx, saved, fresh, over} */
 function drawing(g,x,y,{kind='lead',band='cool',approx=false,saved=false,fresh=false,over=false}){
  const big=over?1.22:1;
  if(kind==='report'){
   const r=6.2*big;glow(g,x,y,18,hue.report,over?.34:.2);
   diamond(g,x,y,r+1.6);g.fillStyle=veil(hue.dark,.85);g.fill();
   diamond(g,x,y,r);
   if(approx){g.setLineDash([2.6,2]);g.lineWidth=1.6;g.strokeStyle=hue.report;g.stroke();g.setLineDash([])}
   else{g.fillStyle=hue.report;g.fill()}
  }else{
   const c=hue[band];
   glow(g,x,y,band==='hot'?24:19,c,over?.6:band==='hot'?.5:.3);
   if(band==='hot'){
    circle(g,x,y,9.4*big);g.lineWidth=1.3;g.strokeStyle=veil(c,.95);g.stroke();
    circle(g,x,y,5.2*big);g.fillStyle=c;g.fill();
   }else if(band==='warm'){circle(g,x,y,5*big);g.fillStyle=c;g.fill()}
   else{circle(g,x,y,4.2*big);g.fillStyle=hue.dark;g.fill();g.lineWidth=2;g.strokeStyle=c;g.stroke()}
   if(approx){circle(g,x,y,13*big);g.setLineDash([2.4,3]);g.lineWidth=1.2;g.strokeStyle=veil(c,.8);g.stroke();g.setLineDash([])}
  }
  const out=band==='hot'&&kind!=='report'?9.5:7;
  // Saved: a small pennant. New or changed: a small cross-tick on the other side.
  if(saved){const a=x+out*.72,b=y-out*.72;g.lineWidth=1.3;g.strokeStyle=hue.saved;g.beginPath();g.moveTo(a,b+3);g.lineTo(a,b-8);g.stroke();g.beginPath();g.moveTo(a,b-8.4);g.lineTo(a+7,b-5.6);g.lineTo(a,b-2.8);g.closePath();g.fillStyle=hue.saved;g.fill()}
  if(fresh){const a=x-out*.8,b=y-out*.8;g.lineWidth=1.6;g.strokeStyle=hue.line;g.beginPath();g.moveTo(a-3.4,b);g.lineTo(a+1.6,b);g.moveTo(a-.9,b-2.5);g.lineTo(a-.9,b+2.5);g.stroke()}
 }
 const radius=n=>n<10?12.5:n<50?15:18;
 /** Several in one place: how many, and in the ring how they are divided. */
 function crowd(g,x,y,{kind='lead',n,hot=0,warm=0,cool=0,over=false}){
  const r=radius(n)*(over?1.1:1);
  if(kind==='report'){
   glow(g,x,y,r*2,hue.report,.16);diamond(g,x,y,r*1.22);g.fillStyle=veil('#10151d',.96);g.fill();g.lineWidth=1.8;g.strokeStyle=hue.report;g.stroke();
  }else{
   glow(g,x,y,r*2.1,hot?hue.hot:warm?hue.warm:hue.cool,.26);
   circle(g,x,y,r);g.fillStyle=veil('#10151d',.96);g.fill();
   const parts=[[hot,'hot'],[warm,'warm'],[cool,'cool']].filter(p=>p[0]),gap=parts.length>1?.16:0;
   let at=-TAU/4;g.lineWidth=2.6;
   for(const [part,name] of parts){const len=part/n*TAU;g.beginPath();g.arc(x,y,r,at+gap/2,at+Math.max(len-gap/2,gap/2+.12));g.strokeStyle=hue[name];g.stroke();at+=len}
  }
  g.fillStyle='#fff';g.font='700 '+(n<100?11.5:10.5)+'px Inter,system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(n),x,y+.5);
 }
 /** Drawn once for each look and density, then only copied. */
 function sprite(key,size,dpr,paint){
  const id=key+'@'+dpr;let s=sprites.get(id);
  if(!s){
   if(sprites.size>400)sprites.clear();
   s=document.createElement('canvas');s.width=s.height=Math.ceil(size*dpr);const g=s.getContext('2d');g.scale(dpr,dpr);paint(g,size/2);s.half=size/2;s.css=s.width/dpr;sprites.set(id,s);
  }
  return s;
 }
 function put(g,x,y,look,dpr){
  const s=look.n>1
   ?sprite('c'+look.kind+look.n+'|'+look.hot+'|'+look.warm+'|'+look.cool+(look.over?'o':''),84,dpr,(c,m)=>crowd(c,m,m,look))
   :sprite((look.kind||'lead')+look.band+(look.approx?'a':'')+(look.saved?'s':'')+(look.fresh?'f':'')+(look.over?'o':''),52,dpr,(c,m)=>drawing(c,m,m,look));
  g.drawImage(s,x-s.half,y-s.half,s.css,s.css);
 }
 /** The corners around what is chosen. */
 function brackets(g,x,y,half=17,arm=6){
  g.lineWidth=1.6;g.strokeStyle='#fff';g.beginPath();
  for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){g.moveTo(x+a*half,y+b*(half-arm));g.lineTo(x+a*half,y+b*half);g.lineTo(x+a*(half-arm),y+b*half)}
  g.stroke();
 }
 const named={
  hot:{band:'hot'},warm:{band:'warm'},cool:{band:'cool'},saved:{band:'warm',saved:true},fresh:{band:'cool',fresh:true},approx:{band:'cool',approx:true},
  report:{kind:'report'},'report-approx':{kind:'report',approx:true},group:{kind:'lead',n:9,hot:2,warm:3,cool:4},reports:{kind:'report',n:4},chosen:{band:'hot',chosen:true}
 };
 /** A symbol for a text: <canvas data-mark="hot">. show() draws them once they are on the page. */
 const tag=(name,size=36)=>'<canvas class="mark" data-mark="'+name+'" width="'+size+'" height="'+size+'" style="width:'+size+'px;height:'+size+'px" aria-hidden="true"></canvas>';
 function show(root){
  const dpr=Math.min(3,window.devicePixelRatio||1);
  for(const el of root.querySelectorAll('canvas[data-mark]')){
   const size=parseFloat(el.style.width)||36,g=el.getContext('2d'),look=named[el.dataset.mark];if(!look||el.dataset.done)continue;
   el.width=el.height=Math.round(size*dpr);el.dataset.done='1';g.scale(dpr,dpr);
   // In a text there is no room for the glow around a symbol. It would end in a square.
   shine=size>40;if(look.n)crowd(g,size/2,size/2,look);else drawing(g,size/2,size/2,look);shine=true;
   if(look.chosen)brackets(g,size/2,size/2,size/2-2,5.5);
  }
 }
 return {put,radius,brackets,tag,show,hue,names:Object.keys(named)};
})();
