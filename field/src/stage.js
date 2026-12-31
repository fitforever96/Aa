/* The site itself: its parcel and buildings on the ground, seen from the side (Orbit), from above with north up (Plan) or
   on a photograph (Aerial). All three are one picture with one camera, so changing between them is a movement and not a
   new page. Everything lies flat, because nothing here knows how tall a building is. */
window.Stage=(()=>{
 'use strict';
 const RAD=Math.PI/180,TAU=Math.PI*2,lim=(n,a,b)=>Math.min(b,Math.max(a,n)),still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const MODES={orbit:{tilt:.86,photo:.5},plan:{tilt:0,photo:0},aerial:{tilt:0,photo:1}},LEVEL=16;
 const DARK={parcel:'#ff6a45',glow:'#ff4a22',building:'#8fe3ff',fill:'#46b9e033',grid:'#8fc4e8',ink:'#eaf1f8',soft:'#a9b8c8',back:'#0a0d12'};
 const PAPER={parcel:'#d8431c',glow:null,building:'#1d6f93',fill:'#2f95bd22',grid:'#8aa0b3',ink:'#111820',soft:'#4b5866',back:'#ffffff'};
 const css=`
.psiCad{position:absolute;inset:0;overflow:hidden;isolation:isolate;contain:strict;background:#0a0d12;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;color:#dfe7f0;font:500 12px/1.35 Inter,system-ui,sans-serif}
.psiCad canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;outline-offset:-3px}.psiCad canvas:focus-visible{outline:2px solid #fff}.psiCad.held canvas{cursor:grabbing}
.pcKeys{position:absolute;z-index:1;left:16px;display:flex;flex-wrap:wrap;gap:4px 14px;pointer-events:none;text-shadow:0 1px 4px #000;max-width:calc(100% - 32px)}
.pcKeys span{display:flex;align-items:center;gap:7px}.pcKeys i{width:16px;height:0;border-top:2.5px solid #ff6a45}.pcKeys .b i{height:9px;border:1.5px solid #8fe3ff;background:repeating-linear-gradient(135deg,#8fe3ff66 0 1px,#1b3d4d 1px 4px)}.pcKeys .p i{width:10px;height:10px;border:1.5px dashed #fff;border-radius:50%}
.pcTip{position:absolute;z-index:1;left:16px;pointer-events:none;color:#c1ccd8;font-size:11px;line-height:1.3;text-shadow:0 1px 3px #000}@media(max-width:519px){.pcTip{font-size:10.5px;letter-spacing:-.01em}}@media(min-width:372px) and (max-width:519px){.pcTip{white-space:nowrap}}.pcKeys em{font-style:normal;margin-left:-7px}@media(max-width:371px){.pcTip{font-size:9.5px}.pcKeys em{display:none}}.pcTip a{pointer-events:auto;color:inherit}
.psiCad .psm-light{z-index:0}`;

 /** Feet east and south of the first corner. WGS84 at this latitude, exact enough for the size of a parcel. */
 function ground(site){
  const clean=rs=>(Array.isArray(rs)?rs:[]).filter(r=>Array.isArray(r)&&r.length>=3&&r.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<85));
  const lots=clean(site?.parcel),halls=clean(site?.footprints),here=Number.isFinite(site?.lat)&&Number.isFinite(site?.lon)&&(site.lat||site.lon);
  const anchor=lots[0]?.[0]||halls[0]?.[0]||(here?[site.lon,site.lat]:null);if(!anchor)return null;
  const [lon,lat]=anchor,m=1-.00669437999014*Math.sin(lat*RAD)**2,px=6378137*Math.cos(lat*RAD)*RAD/Math.sqrt(m)/.3048,py=6335439.327*RAD/m**1.5/.3048;
  const to=([x,y])=>[(x-lon)*px,(lat-y)*py],parcel=lots.map(r=>r.map(to)),building=halls.map(r=>r.map(to)),spot=!parcel.length&&!building.length?to([site.lon,site.lat]):null;
  const flat=spot?[[spot[0]-330,spot[1]-330],[spot[0]+330,spot[1]+330],[spot[0]-330,spot[1]+330],[spot[0]+330,spot[1]-330]]:[...parcel,...building].flat();
  let long=0,theta=0;
  for(const ring of parcel.length?parcel:building)ring.forEach(([x,y],i)=>{const [a,b]=ring[(i+1)%ring.length],d=Math.hypot(x-a,y-b);if(d>long){long=d;theta=Math.atan2(y-b,x-a)}});
  const bounds=angle=>{
   const c=Math.cos(angle),s=Math.sin(angle);let a=Infinity,b=Infinity,u=-Infinity,v=-Infinity;
   for(const [x,y] of flat){const p=x*c-y*s,q=x*s+y*c;a=Math.min(a,p);b=Math.min(b,q);u=Math.max(u,p);v=Math.max(v,q)}
   return {w:Math.max(1,u-a),h:Math.max(1,v-b),x:(a+u)/2,y:(b+v)/2};
  };
  // Along its longest side the parcel fills a wide picture best. A little turned, it reads as ground.
  const side=bounds(-theta);let yaw=-theta+(side.h>side.w?Math.PI/2:0)-.36;yaw-=Math.PI*Math.round(yaw/Math.PI);
  return {parcel,building,spot,bounds,yaw:spot?-.3:yaw,lon,lat,px,py,sides:sides(parcel)};
 }
 /** The long straight sides of the parcel with their length. Corners that hardly bend belong to one side. */
 function sides(rings){
  const all=[];
  for(const ring of rings){
   const p=ring.filter((q,i)=>{const [a,b]=ring[(i+1)%ring.length];return Math.hypot(q[0]-a,q[1]-b)>.5});if(p.length<3)continue;
   const way=i=>{const a=p[i%p.length],b=p[(i+1)%p.length];return Math.atan2(b[1]-a[1],b[0]-a[0])},turn=(a,b)=>Math.abs(((b-a+Math.PI*3)%TAU)-Math.PI);
   const first=p.findIndex((_,i)=>turn(way((i-1+p.length)%p.length),way(i))>.12);if(first<0)continue;
   for(let i=0;i<p.length;){let j=i+1;while(j<p.length&&turn(way(first+j-1),way(first+j))<=.12)j++;const a=p[(first+i)%p.length],b=p[(first+j)%p.length],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(d>40)all.push({a,b,d});i=j}
  }
  return all.sort((a,b)=>b.d-a.d).slice(0,6);
 }
 const nice=n=>{const k=10**Math.floor(Math.log10(n));return k*[1,2,5,10].find(i=>k*i>=n)};

 /** Where the camera stands: turns ground feet into pixels and back. */
 function lens(g,v,area){
  const C=Math.cos(v.yaw),S=Math.sin(v.yaw),T=Math.cos(v.tilt),b=g.bounds(v.yaw),k=Math.min(area.w/b.w,area.h/(b.h*T))*2**v.zoom;
  const mx=b.x+v.x*C-v.y*S,my=b.y+v.x*S+v.y*C;
  return {C,S,T,k,to:(x,y)=>[area.x+k*(x*C-y*S-mx),area.y+k*T*(x*S+y*C-my)],from:(X,Y)=>{const u=(X-area.x)/k+mx,w=(Y-area.y)/(k*T)+my;return [u*C+w*S,w*C-u*S]}};
 }
 /** Lays a picture whose edges are west, north, east and south flat on the ground. */
 function lay(c,g,l,dpr,[west,north,east,south],draw){
  const x=(west-g.lon)*g.px,y=(g.lat-north)*g.py,w=(east-west)*g.px/256,h=(north-south)*g.py/256,[e,f]=l.to(x,y);
  c.setTransform(dpr*l.k*l.C*w,dpr*l.k*l.T*l.S*w,-dpr*l.k*l.S*h,dpr*l.k*l.T*l.C*h,dpr*e,dpr*f);draw();
 }
 function photograph(c,g,l,W,H,dpr,sharp){
  const n=2**LEVEL,lonOf=col=>col/n*360-180,latOf=row=>Math.atan(Math.sinh(Math.PI*(1-2*row/n)))/RAD;
  const corners=[[0,0],[W,0],[W,H],[0,H]].map(p=>l.from(...p)).map(([x,y])=>[g.lon+x/g.px,g.lat-y/g.py]);
  const cols=corners.map(p=>(p[0]+180)/360*n),rows=corners.map(p=>(.5-Math.asinh(Math.tan(lim(p[1],-85,85)*RAD))/TAU)*n);
  const a=Math.floor(Math.min(...cols)),b=Math.floor(Math.max(...cols)),d=Math.floor(Math.min(...rows)),e=Math.floor(Math.max(...rows)),seen={};
  if((b-a+1)*(e-d+1)<=70)for(let row=d;row<=e;row++)for(let col=a;col<=b;col++)lay(c,g,l,dpr,[lonOf(col),latOf(row),lonOf(col+1),latOf(row+1)],()=>{
   const how=Tiles.draw('aerial',LEVEL,row,col,(p,sx,sy,part,alpha)=>{c.globalAlpha=alpha;c.drawImage(p,sx,sy,part,part,-.4,-.4,256.8,256.8)},still());seen[how]=(seen[how]||0)+1;
  });
  if(sharp){const t=Math.min(1,(performance.now()-sharp.at)/420);lay(c,g,l,dpr,sharp.edges,()=>{c.globalAlpha=still()?1:t;c.drawImage(sharp.picture,0,0,256,256)});if(t<1&&!still())seen.fading=1}
  c.globalAlpha=1;c.setTransform(dpr,0,0,dpr,0,0);return seen;
 }
 function render(c,g,v,{W,H,dpr,area,sharp,ink=DARK,paper=false}){
  const l=lens(g,v,area),photo=v.photo;let seen={};
  c.setTransform(dpr,0,0,dpr,0,0);c.globalAlpha=1;c.fillStyle=ink.back;c.fillRect(0,0,W,H);
  if(photo>.01){seen=photograph(c,g,l,W,H,dpr,sharp);c.fillStyle='rgba(8,11,16,'+(1-photo*.92).toFixed(3)+')';c.fillRect(0,0,W,H)}
  const line=(a,b)=>{c.moveTo(...a);c.lineTo(...b)};
  // Squares on the ground, every fifth line stronger.
  const lines=1-photo*.95;
  if(lines>.06){
   const step=nice(22/l.k),reach=Math.ceil(Math.hypot(W,H)/l.T/l.k/step/1.6),[mx,my]=l.from(area.x,area.y).map(n=>Math.round(n/step));
   for(const strong of [false,true]){
    c.beginPath();for(let i=-reach;i<=reach;i++){if(((mx+i)%5===0)===strong)line(l.to((mx+i)*step,(my-reach)*step),l.to((mx+i)*step,(my+reach)*step));if(((my+i)%5===0)===strong)line(l.to((mx-reach)*step,(my+i)*step),l.to((mx+reach)*step,(my+i)*step))}
    c.lineWidth=1;c.strokeStyle=ink.grid;c.globalAlpha=(strong?.17:.075)*lines*(paper?2.2:1);c.stroke();
   }
   c.globalAlpha=1;
  }
  const path=rings=>{const p=new Path2D();for(const r of rings){r.forEach((q,i)=>{const a=l.to(...q);if(i)p.lineTo(...a);else p.moveTo(...a)});p.closePath()}return p};
  const lot=path(g.parcel),hall=path(g.building);
  c.lineJoin='round';
  if(g.parcel.length){c.fillStyle=ink.parcel+(photo>.8?'0d':'16');c.fill(lot,'evenodd')}
  if(g.building.length){
   c.save();c.clip(hall,'evenodd');c.fillStyle=photo>.8?'#46b9e01c':ink.fill;c.fillRect(0,0,W,H);
   if(photo<.8){c.beginPath();for(let i=-H;i<W+H;i+=6)line([i,0],[i-H,H]);c.lineWidth=.8;c.strokeStyle=ink.building;c.globalAlpha=.34;c.stroke();c.globalAlpha=1}
   c.restore();
  }
  const edge=(p,col,w,halo)=>{
   if(photo>.4&&!paper){c.lineWidth=w+3;c.strokeStyle='#05080db0';c.stroke(p)}
   if(halo)for(const [more,a] of [[11,.07],[6,.13],[3,.24]]){c.lineWidth=w+more;c.strokeStyle=halo;c.globalAlpha=a;c.stroke(p)}
   c.globalAlpha=1;c.lineWidth=w;c.strokeStyle=col;c.stroke(p);
  };
  edge(hall,ink.building,1.5,ink.glow&&'#53cdfb');edge(lot,ink.parcel,2,ink.glow);
  if(g.spot){
   const [x,y]=l.to(...g.spot),r=l.k*150;c.setLineDash([6,6]);c.lineWidth=1.6;c.strokeStyle='#ffffffd0';c.beginPath();c.ellipse(x,y,r,r*l.T,0,0,TAU);c.stroke();c.setLineDash([]);
   c.beginPath();line([x-9,y],[x+9,y]);line([x,y-9],[x,y+9]);c.stroke();
  }
  // Corners, and how long the sides are. Both come from the mapped outline, so every length says that it is about right.
  c.font='600 11px Inter,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';const kept=[];
  for(const {a,b,d} of g.sides){
   const p=l.to(...a),q=l.to(...b),long=Math.hypot(p[0]-q[0],p[1]-q[1]),label='≈ '+Math.round(d).toLocaleString('en-US')+' ft';if(long<86)continue;
   let way=Math.atan2(q[1]-p[1],q[0]-p[0]);if(way>Math.PI/2)way-=Math.PI;if(way<=-Math.PI/2)way+=Math.PI;
   const mid=[(p[0]+q[0])/2,(p[1]+q[1])/2],out=[mid[0]-area.x,mid[1]-area.y],n=[-Math.sin(way),Math.cos(way)],s=n[0]*out[0]+n[1]*out[1]>0?1:-1,at=[mid[0]+n[0]*s*13,mid[1]+n[1]*s*13];
   if(at[0]<30||at[1]<20||at[0]>W-30||at[1]>H-20||kept.some(o=>Math.hypot(o[0]-at[0],o[1]-at[1])<58))continue;
   kept.push(at);c.save();c.translate(...at);c.rotate(way);if(!paper){c.lineWidth=3.5;c.strokeStyle='#070a0ed8';c.strokeText(label,0,0)}c.fillStyle=paper?ink.ink:'#ffc3b0';c.fillText(label,0,0);c.restore();
  }
  c.fillStyle=paper?ink.parcel:'#ffd9cb';let dots=0;const put=[];
  for(const r of g.parcel)for(const q of r){const [x,y]=l.to(...q);if(dots>70||put.some(o=>Math.hypot(o[0]-x,o[1]-y)<26))continue;put.push([x,y]);dots++;c.beginPath();c.arc(x,y,2.2,0,TAU);c.fill()}
  return {l,seen};
 }
 /** North and the length of one stretch. Both are drawn on top of everything, at the lower right. */
 function marks(c,l,v,x,y,ink){
  const most=96/l.k,feet=[5,2,1].map(n=>n*10**Math.floor(Math.log10(most))).find(n=>n<=most),wide=feet*l.k;
  c.lineWidth=1.3;c.strokeStyle=ink.soft;c.beginPath();c.moveTo(x-wide,y-5);c.lineTo(x-wide,y);c.lineTo(x,y);c.lineTo(x,y-5);c.stroke();
  c.fillStyle=ink.ink;c.font='500 11px Inter,system-ui,sans-serif';c.textAlign='right';c.textBaseline='alphabetic';c.fillText('≈ '+feet.toLocaleString('en-US')+' ft',x,y-9);
  const a=Math.atan2(l.S,l.C*l.T),X=x-wide-34,Y=y-11;
  c.save();c.translate(X,Y);c.beginPath();c.arc(0,0,15,0,TAU);c.strokeStyle=ink.soft+'88';c.lineWidth=1;c.stroke();
  c.rotate(a);c.beginPath();c.moveTo(0,-10.5);c.lineTo(4.2,6);c.lineTo(0,3.4);c.lineTo(-4.2,6);c.closePath();c.fillStyle=ink.ink;c.fill();c.restore();
  c.font='700 10px Inter,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('N',X+22*Math.sin(a),Y-22*Math.cos(a));
 }

 // ───────── A sharper photograph ─────────
 /* The tiles show a few feet per pixel. The same agency has the pictures of the farm agency's flights with two feet and
    less, but its server needs a while for one. So it comes later, lies down over the first one and stays on this device. */
 const imagery='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/',NAME='field-aerial-1',MOST=24;
 async function kept(url,signal,read){
  const box=await window.caches?.open(NAME).catch(()=>null);
  let r=await box?.match(url);
  if(!r){
   r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',mode:'cors',signal});if(!r.ok)throw Error('No picture');
   const copy=r.clone(),value=await read(r);await box?.put(url,copy).catch(()=>{});
   const all=await box?.keys().catch(()=>[])||[];for(const k of all.slice(0,Math.max(0,all.length-MOST)))await box.delete(k);
   return value;
  }
  return read(r);
 }
 async function sharper(g,signal){
  const b=g.bounds(0),half=lim(Math.max(b.w,b.h)*.72,330,1500),lon=g.lon+b.x/g.px,lat=g.lat-b.y/g.py;
  const R=6378137,x=lon*RAD*R,y=Math.asinh(Math.tan(lat*RAD))*R,m=half*.3048/Math.cos(lat*RAD),box=[x-m,y-m,x+m,y+m].map(n=>Math.round(n)),px=lim(Math.round(half*2/1.15),512,1280);
  const url=imagery+'exportImage?'+new URLSearchParams({bbox:box.join(','),bboxSR:'3857',imageSR:'3857',size:px+','+px,format:'jpg',f:'image'});
  const picture=await kept(url,signal,async r=>{const blob=await r.blob();if(!/^image\//.test(blob.type))throw Error('No picture');const i=new Image();i.src=URL.createObjectURL(blob);await i.decode();URL.revokeObjectURL(i.src);return i});
  const back=(mx,my)=>[mx/R/RAD,Math.atan(Math.sinh(my/R))/RAD],[west,south]=back(box[0],box[1]),[east,north]=back(box[2],box[3]);
  return {picture,edges:[west,north,east,south],at:performance.now()};
 }
 /** The day the photograph was taken, if the agency tells it. */
 async function taken(g,signal){
  const b=g.bounds(0),q=new URLSearchParams({geometry:(g.lon+b.x/g.px).toFixed(5)+','+(g.lat-b.y/g.py).toFixed(5),geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',where:'Category=1',outFields:'acquisition_date,agency,Year',returnGeometry:'false',f:'json'});
  const rows=(await kept(imagery+'query?'+q,signal,r=>r.json())).features?.map(f=>f.attributes).filter(a=>a?.Year>1990)||[];
  const last=rows.sort((a,b)=>b.Year-a.Year)[0];if(!last)return null;
  const day=Number.isFinite(last.acquisition_date)?new Date(last.acquisition_date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):String(last.Year);
  return {day,agency:/^[A-Z]{2,8}$/.test(last.agency||'')?last.agency:''};
 }

 function mount(el,{site,mode='orbit',pad={},onMode}={}){
  if(!document.getElementById('psiCadCss'))document.head.append(Object.assign(document.createElement('style'),{id:'psiCadCss',textContent:css}));
  const g=ground(site);if(!g)return null;
  const root=document.createElement('div');root.className='psiCad';
  root.innerHTML='<canvas tabindex="0" role="img"></canvas><div class="pcKeys">'+(g.parcel.length?'<span><i></i>Parcel</span>':'')+(g.building.length?'<span class="b"><i></i>Building<em>&nbsp;footprint</em></span>':'')+(g.spot?'<span class="p"><i></i>Approximate address</span>':'')+'</div><div class="pcTip"></div>';
  el.replaceChildren(root);
  const canvas=root.querySelector('canvas'),c=canvas.getContext('2d',{alpha:false}),keys=root.querySelector('.pcKeys'),tip=root.querySelector('.pcTip');
  let W=0,H=0,dpr=1,frame=0,last=0,gone=false,inset={t:0,r:0,b:0,l:0,...pad},kind=mode,sharp=null,when=null,asked=null,failed=false;
  const home=m=>({yaw:m==='orbit'?g.yaw:0,tilt:MODES[m].tilt,photo:g.spot?1:MODES[m].photo,zoom:m==='aerial'?-.3:0,x:0,y:0});
  const now=home(mode),goal={...now};let hold=null,coast=null;
  const area=()=>{const m=W<520?20:40,low=W<520?60:40;return {x:(inset.l+W-inset.r)/2,y:(inset.t+H-inset.b-low)/2,w:Math.max(60,W-inset.l-inset.r-2*m),h:Math.max(60,H-inset.t-inset.b-low-2*(W<520?33:m))}};
  const wake=()=>{if(!frame&&!gone){last=0;frame=requestAnimationFrame(tick)}};
  function words(seen){
   const photo=goal.photo>.01,parts=[];
   if(photo){
    parts.push(when?'Photograph '+(when.agency?when.agency+', ':'')+when.day+'. Today it may look different':'Historical photograph. Today it may look different');
    if(!sharp&&asked&&!failed)W>520&&parts.push('A sharper one is on its way');
    if(seen?.missing&&!seen.ok&&!sharp)parts.splice(0,9,'Photograph unavailable. The outlines come from the records');
   }else parts.push('Outlines from the assessor’s map, not a survey');
   const text=parts.join('. ')+'.';if(tip.dataset.text!==text){tip.dataset.text=text;tip.innerHTML=text.replace(/</g,'&lt;')+(photo?' <a href="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer" target="_blank" rel="noopener noreferrer">USDA, USGS</a>':'');above()}
   canvas.setAttribute('aria-label',({orbit:'Site plan seen from the side. Drag or use the arrow keys to turn it.',plan:'Site plan from above, north is up. Drag or use the arrow keys to move it.',aerial:'Photograph from above, north is up. Drag or use the arrow keys to move it.'})[kind]+' Plus and minus zoom, Home shows the whole site.');
  }
  function tick(t){
   frame=0;if(gone||!W||!H)return;
   const ms=last?Math.min(50,t-last):16;last=t;apply();
   let moving=held.size>0;
   if(coast){const k=Math.exp(-ms/300);if(kind==='orbit')turn(coast.x*ms,coast.y*ms);else move(coast.x*ms,coast.y*ms);coast.x*=k;coast.y*=k;if(Math.hypot(coast.x,coast.y)<.02)coast=null;moving=true}
   const left=still()?0:Math.exp(-ms*.0105);
   for(const k of Object.keys(now)){if(hold&&(k==='x'||k==='y'))continue;const d=now[k]-goal[k];if(!d)continue;now[k]=Math.abs(d)<(k==='x'||k==='y'?.05:.0008)?goal[k]:goal[k]+d*left;moving=true}
   if(hold){pin(hold);if(now.zoom===goal.zoom)hold=null}
   const {l,seen}=render(c,g,now,{W,H,dpr,area:area(),sharp:sharp});
   shade();marks(c,l,now,W-inset.r-18,H-inset.b-(W<520?33:16),DARK);words(seen);
   canvas.dataset.mode=kind;canvas.style.touchAction=kind==='orbit'||goal.zoom<=home(kind).zoom+.02?'pan-y':'none';
   if(moving||seen.fading)frame=requestAnimationFrame(tick);
  }
  /** Darker at the rims, so that what lies above can be read on a photograph as well. */
  /** Darker at the edges, so the words up there and the key at the bottom can be read over a bright photograph too. */
  function shade(){
   const up=c.createLinearGradient(0,0,0,H),a=now.photo>.5?.76:.5,low=H-inset.b;
   for(const [y,k] of [[0,a],[Math.min(H*.2,low-116),0],[low-112,0],[low-46,a],[H,a]])up.addColorStop(lim(y/H,0,1),'rgba(8,10,14,'+k+')');
   c.fillStyle=up;c.fillRect(0,0,W,H);
  }
  const eye=()=>lens(g,now,area());
  function pin(h){const [x,y]=eye().from(h.X,h.Y);for(const v of [now,goal]){v.x+=h.x-x;v.y+=h.y-y}}
  function turn(dx,dy){for(const v of [now,goal]){v.yaw+=dx*.0062;v.tilt=lim(v.tilt+dy*.005,0,1.2)}}
  function move(dx,dy){const l=eye(),a=l.from(0,0),b=l.from(dx,dy);for(const v of [now,goal]){v.x+=a[0]-b[0];v.y+=a[1]-b[1]}if(hold){hold.X+=dx;hold.Y+=dy}}
  function zoom(by,X=area().x,Y=area().y){coast=null;const [x,y]=eye().from(X,Y);goal.zoom=lim(goal.zoom+by,-1.6,4);if(still())now.zoom=goal.zoom;hold={X,Y,x,y};wake()}
  function pinch(a,b,by,yaw){const [x,y]=eye().from(a.x,a.y);hold=null;for(const v of [now,goal]){v.zoom=lim(v.zoom+Math.log2(by),-1.6,4);if(kind==='orbit')v.yaw+=yaw}pin({X:b.x,Y:b.y,x,y})}
  function look(m,soft=true){
   kind=m;const to=home(m);to.yaw+=TAU*Math.round((now.yaw-to.yaw)/TAU);Object.assign(goal,to);hold=coast=null;if(!soft||still())Object.assign(now,goal);
   photo();wake();
  }
  function photo(){
   if(asked||goal.photo<.01||gone)return;
   asked=new AbortController();const {signal}=asked,late=setTimeout(()=>asked.abort(),110000);
   // Not for a site that is only passed by.
   setTimeout(()=>{if(gone)return;sharper(g,signal).then(p=>{if(gone)return;sharp=p;wake();return taken(g,signal).then(w=>{when=w;wake()})}).catch(()=>{failed=true;wake()}).finally(()=>clearTimeout(late))},900);
  }

  const held=new Map(),place=e=>{const r=root.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}},far=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  let drag=null,fresh=false,wheel=null,lately=-1e4,clicks=false,squeeze=1,tapped=null;
  canvas.addEventListener('pointerdown',e=>{
   if(e.button!==0||held.size>1)return;
   coast=hold=null;Object.assign(goal,now);held.set(e.pointerId,place(e));try{canvas.setPointerCapture(e.pointerId)}catch{}
   if(held.size===2){const [a,b]=[...held.values()];drag={two:true,a:{...a},b:{...b}}}else{const p=place(e);drag={id:e.pointerId,from:p,last:{...p},moved:false,track:[[e.timeStamp,p.x,p.y]]}}
  });
  canvas.addEventListener('pointermove',e=>{
   const p=held.get(e.pointerId);if(!p)return;Object.assign(p,place(e));fresh=true;
   if(drag?.track){drag.track.push([e.timeStamp,p.x,p.y]);while(drag.track.length>2&&e.timeStamp-drag.track[0][0]>90)drag.track.shift()}
   wake();
  });
  function apply(){
   if(wheel){const w=wheel;wheel=null;if(w.x||w.y)move(w.x,w.y);if(w.by!==1)pinch(w.at,w.at,w.by,0)}
   if(!fresh||!drag)return;fresh=false;
   if(drag.two){
    if(held.size<2)return;const [p,q]=[...held.values()],{a,b}=drag,yaw=far(p,q)>50?Math.atan2(q.y-p.y,q.x-p.x)-Math.atan2(b.y-a.y,b.x-a.x):0;
    pinch(middle(a,b),middle(p,q),(far(p,q)||1)/(far(a,b)||1),Math.abs(yaw)<.6?yaw:0);drag.a={...p};drag.b={...q};return;
   }
   const p=held.get(drag.id);if(!p)return;
   if(!drag.moved){if(far(p,drag.from)<4)return;drag.moved=true;root.classList.add('held')}
   const dx=p.x-drag.last.x,dy=p.y-drag.last.y;drag.last={...p};if(kind==='orbit')turn(dx,dy);else move(dx,dy);
  }
  function release(e,lost){
   if(!held.has(e.pointerId))return;if(!lost)apply();held.delete(e.pointerId);const was=drag;
   if(was?.two){const rest=[...held][0];drag=rest?{id:rest[0],from:{...rest[1]},last:{...rest[1]},moved:true,track:[]}:null;return}
   drag=null;root.classList.remove('held');if(!was)return;
   const a=was.track[0],b=was.track.at(-1),ms=a&&b?b[0]-a[0]:0;
   if(was.moved&&!lost&&ms>12&&e.timeStamp-b[0]<55&&!still())coast={x:lim((b[1]-a[1])/ms,-2.4,2.4),y:lim((b[2]-a[2])/ms,-2.4,2.4)*(kind==='orbit'?.4:1)};
   else if(!was.moved&&!lost){if(tapped&&e.timeStamp-tapped.t<320&&far(tapped,was.from)<30){zoom(1,was.from.x,was.from.y);tapped=null}else tapped={...was.from,t:e.timeStamp}}
   wake();
  }
  // The site turns or moves under the finger. Only where the page itself may scroll is the movement left to it.
  canvas.addEventListener('touchmove',e=>{if(e.cancelable&&(canvas.style.touchAction==='none'||e.touches.length>1||drag?.moved))e.preventDefault()},{passive:false});
  canvas.addEventListener('pointerup',e=>release(e,false));canvas.addEventListener('pointercancel',e=>release(e,true));canvas.addEventListener('lostpointercapture',e=>release(e,true));
  const MAC=/^(?:Mac|iP)/.test(navigator.platform||'');
  canvas.addEventListener('wheel',e=>{
   e.preventDefault();const p=place(e),k=e.deltaMode===1?16:1,dx=e.deltaX*k,dy=e.deltaY*k;
   if(e.timeStamp-lately>250){const n=Math.abs(e.wheelDeltaY||0);clicks=e.deltaMode!==0||(!e.deltaX&&n>0&&(MAC?n%12===0&&e.deltaY*4%1!==0:n%120===0))}lately=e.timeStamp;
   if(clicks){zoom(-lim(dy,-160,160)*.0042,p.x,p.y);return}
   coast=hold=null;wheel??={x:0,y:0,by:1};wheel.at=p;if(e.ctrlKey||e.metaKey)wheel.by*=Math.exp(-lim(dy,-60,60)*.0105);else{wheel.x-=dx;wheel.y-=dy}wake();
  },{passive:false});
  canvas.addEventListener('gesturestart',e=>{e.preventDefault();squeeze=1});
  canvas.addEventListener('gesturechange',e=>{e.preventDefault();if(held.size)return;wheel??={x:0,y:0,by:1};wheel.at=place(e);wheel.by*=e.scale/squeeze;squeeze=e.scale;wake()});
  canvas.addEventListener('gestureend',e=>e.preventDefault());
  canvas.addEventListener('keydown',e=>{
   if(e.metaKey||e.ctrlKey||e.altKey)return;const way={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(way){if(kind==='orbit'){goal.yaw+=way[0]*.16;goal.tilt=lim(goal.tilt+way[1]*.11,0,1.2)}else{const l=eye(),a=l.from(0,0),b=l.from(way[0]*70,way[1]*70);goal.x+=b[0]-a[0];goal.y+=b[1]-a[1]}wake()}
   else if(e.key==='Home')look(kind);else if(e.key==='+'||e.key==='=')zoom(.7);else if(e.key==='-')zoom(-.7);else return;
   e.preventDefault();e.stopPropagation();
  });
  function rims(){const small=root.clientWidth<520;keys.style.left=tip.style.left=inset.l+(small?14:16)+'px';tip.style.bottom=inset.b+(small?9:12)+'px';tip.style.maxWidth=small?'none':'calc(100% - '+(inset.l+inset.r+200)+'px)';above()}
  // The key stands above the note, however many lines the note has.
  function above(){keys.style.bottom=inset.b+(root.clientWidth<520?31:33)+Math.max(0,tip.offsetHeight-16)+'px'}
  function measure(){
   const w=root.clientWidth,h=root.clientHeight,d=Math.min(3,window.devicePixelRatio||1);if(!w||!h||w===W&&h===H&&d===dpr&&canvas.width)return;
   W=w;H=h;dpr=d;canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);cancelAnimationFrame(frame);frame=0;rims();tick(performance.now());
  }
  rims();const watch=Tiles.watch(wake),observer=new ResizeObserver(measure);observer.observe(root);measure();photo();document.fonts?.ready.then(wake);
  function dispose(){gone=true;asked?.abort();cancelAnimationFrame(frame);watch();observer.disconnect();root.remove()}
  return Object.assign(dispose,{root,look,zoom,mode:()=>kind,flat:!g.spot,reset:()=>look(kind),pad(p){inset={...inset,...p};rims();wake()},settled:()=>!frame});
 }
 /** The plan for the printed brief: on white, north up. */
 function picture(site,W=1500,H=590){
  const g=ground(site);if(!g||g.spot)return '';
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;const c=canvas.getContext('2d'),v={yaw:0,tilt:0,photo:0,zoom:0,x:0,y:0},dpr=2;
  const {l}=render(c,g,v,{W:W/dpr,H:H/dpr,dpr,area:{x:W/dpr/2,y:H/dpr/2-6,w:W/dpr-110,h:H/dpr-86},ink:PAPER,paper:true});marks(c,l,v,W/dpr-18,H/dpr-14,PAPER);
  return canvas.toDataURL('image/png');
 }
 return {mount,picture,can:site=>!!ground(site)};
})();
