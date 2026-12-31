/* Orthographic 3-D renderer. The floor, extrusions and pin anchors use the same
 * world coordinates. No WebGL extension, CDN, texture asset or model call needed.
 *
 * A shape is worked out once, in its own coordinates, as a short list of faces, edges and round parts.
 * A frame only turns these lists into points on the screen, so moving the camera costs little more than
 * the painting itself. The plan is the same scene seen straight from above: whatever stands up lies down
 * step by step on the way there, and nothing jumps. */
(function(root){
'use strict';
const rad=Math.PI/180,lim=(x,a,b)=>Math.max(a,Math.min(b,x)),pi=Math.PI;
/** 0 below a, 1 above b, and a soft step in between. */
const ramp=(x,a,b)=>{const t=lim((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const hue=['#ff204d','#00c6ed','#ffad42','#54e0aa','#b992ff','#f98aba'];
const kinds='wall door window room counter bar shelf rack table round chair desk sofa bed plant sink fridge crate column stairs parking tree machine conveyor car building'.split(' ');
const colors=m=>Array.from(new Set(m.pins.map(p=>p.type))).reduce((a,k,i)=>a.set(k,hue[i%hue.length]),new Map());
const B='#485e71',T='#8da5b7',D='#253849',E='#132433',R='#897966',L='#d9e7ee';
const ink='#acc9dd88',detail='#cdeaff55',highlight='#d8ebf9c4';

function lens(m,W,H,v={}){
 const {width:w,depth:d}=m,plan=v.plan||(v.pitch??52)>89.99,t=v.plan?0:(v.angle??-16)*rad,p=plan?pi/2:(v.pitch??52)*rad;
 const c=Math.cos(t),s=Math.sin(t),a=Math.sin(p),b=plan?0:Math.cos(p);
 const Z=Math.min(1, Math.min(w,d)/15),tall=m.objects.some(o=>o.kind==='building')?Math.min(22,Math.min(w,d)*.24):7.5*Z;
 const sc=Math.min(W/(Math.abs(w*c)+Math.abs(d*s)),H/((Math.abs(w*s)+Math.abs(d*c))*a+tall*b))*(v.zoom||1)*(.87+.015*Math.min(1,b*4));
 const cx=W*.5+(v.panX||0),cy=H*.5+(v.panY||0)+sc*tall*b*.45;
 const x=(u,y)=>cx+((u-w/2)*c-(y-d/2)*s)*sc, y=(u,vv,z=0)=>cy+(((u-w/2)*s+(vv-d/2)*c)*a-z*b)*sc;
 const point=(u,vv,z)=>[x(u,vv),y(u,vv,z)];
 const floor=(X,Y)=>{const U=(X-cx)/sc,V=(Y-cy)/(sc*a);return {x:w/2+U*c+V*s,y:d/2+V*c-U*s}};
 return {x,y,point,floor,c,s,a,b,sc,cx,cy,plan,Z,w,d,tall};
}

const shades=new Map();
/** A colour made lighter or darker. Its transparency stays. */
function dim(color,n){
 const key=color+n;let rgb=shades.get(key);
 if(!rgb){const f=i=>Math.min(255,Math.round(parseInt(color.slice(i,i+2),16)*n)).toString(16).padStart(2,'0');shades.set(key,rgb='#'+f(1)+f(3)+f(5)+color.slice(7))}
 return rgb;
}

/* ───── Shapes ─────
   FACE and TOP hold corners of quads, EDGE holds lines or outlines of n corners each, always as x, y, z
   from the middle of the shape. TUBE is a cylinder, GLOW a light. */
const FACE=0,TOP=1,EDGE=2,TUBE=3,GLOW=4;
/** right and front: which two sides of the shape the camera sees. simple leaves out what is too small to be seen. */
function parts(o,h,tall,right,front,simple,plan){
 const out=[],W=o.w,Dp=o.d,X=W/2,Y=Dp/2,k=o.kind,r=Math.min(X,Y),u=front?1:-1;
 const rect=(x,y,z,l,t)=>[x-l/2,y-t/2,z,x+l/2,y-t/2,z,x+l/2,y+t/2,z,x-l/2,y+t/2,z];
 const face=(c,p)=>out.push({t:FACE,c,p});
 const edges=(c,l,p,n=2)=>{if(p.length)out.push({t:EDGE,c,l,p,n})};
 const line=(a,b,c=ink,l=.7)=>edges(c,l,[...a,...b]);
 /** Boxes of the same height on the same level with room between them. None hides the side of another then, so equal colours go in one stroke of the brush. */
 function boxes(list,edge=ink){
  const x=new Map(),y=new Map(),tops=new Map(),sides=[],rims=[];
  const put=(map,c,p)=>{const q=map.get(c);if(q)q.push(...p);else map.set(c,p)};
  for(const [bx,by,bz,l,t,height,col] of list){
   const q=rect(bx,by,bz+height,l,t);rims.push(...q);put(tops,col,q.slice());
   if(!height)continue;
   for(const i of [right?1:3,front?2:0]){
    const j=(i+1)%4,s=[q[i*3],q[i*3+1],bz+height,q[j*3],q[j*3+1],bz+height,q[j*3],q[j*3+1],bz,q[i*3],q[i*3+1],bz];
    sides.push(...s);put(i%2?x:y,dim(col,i%2?.44:.64),s);
   }
  }
  for(const map of [x,y])for(const [c,p] of map)face(c,p);
  if(list.length>1)edges(edge,.55,sides,4);
  for(const [c,p] of tops)out.push({t:TOP,c,a:dim(c,1.13),b:dim(c,.84),p});
  // One box alone gets all its outlines at once.
  edges(edge,.62,list.length>1?rims:[...sides,...rims],4);
 }
 const box=(x,y,z,l,t,height,col,edge)=>boxes([[x,y,z,l,t,height,col]],edge);
 const tube=(x,y,z,radius,height,c,edge=ink)=>out.push({t:TUBE,c,e:edge,x,y,z,r:radius,h:height});
 const plane=(x,y,z,l,t,col,edge=ink,lw=.5)=>{face(col,rect(x,y,z,l,t));edges(edge,lw,rect(x,y,z,l,t),4)};
 const top=(z,c)=>box(0,0,0,W,Dp,z*h,c);
 const stripe=(z,n,dir=false,col=detail)=>{const p=[];for(let i=1;i<n;i++){const t=i/n-.5;p.push(...(dir?[-X,Dp*t,z,X,Dp*t,z]:[t*W,-Y,z,t*W,Y,z]))}edges(col,.5,p)};
 let ht=0;
 switch(k){
 case 'parking':case 'room':
   plane(0,0,0,W,Dp,k==='room'?'#769abd25':'#2233407a',ink,.9);
   if(k==='parking'){stripe(0,Math.min(30,Math.ceil(W/9)),false,highlight);line([-X,-Y*.82,0],[X,-Y*.82,0],highlight)}
   break;
 case 'shelf':case 'rack':{
   const bar=/back bar/i.test(o.label),n=lim(Math.round(W/(bar?5:4)),2,28);
   ht=bar?6.75*h:k==='rack'?8*h:5*h;
   if(bar&&!front&&!plan){box(0,0,0,W,Dp,1.35*h,'#7295ae66');break}
   if(plan||simple){top(ht/h,B);stripe(ht,n);break}
   if(bar){
     box(0,-Y*.85,0,W,.12*h,ht,'#132637');
     box(0,0,0,W,Dp,2.45*h,B);
     const doors=[];for(let j=1;j<2*n;j++)doors.push(-X+W*j/(n*2),Y,.12*h,-X+W*j/(2*n),Y,2.36*h);
     edges(E,.75,doors);
   }
   const base=bar?2.5*h:0,levels=3;
   for(let j=0;j<=levels;j++){
     const z=base+(ht-base)*j/levels;
     box(0,0,z,W,Dp*(j||!bar?.9:1),h*.13,bar?D:T);
     if(bar)line([-X,Y*.46,z+.1*h],[X,Y*.46,z+.1*h],'#f1cf8ee0',.94);
     if(j===levels)continue;
     if(!bar){boxes(Array.from({length:n},(_,i)=>[-X+W*(i+.5)/n,0,z+.14*h,W/n*.84,Dp*.74,(ht-base)*.21,[R,B,'#766b60'][i%3]]));continue}
     const bottles=new Map(),necks=new Map(),put=(map,c,p)=>map.set(c,[...(map.get(c)||[]),...p]);
     for(let i=0;i<n;i++)for(let l=-3;l<=3;l++){
       const x=-X+W*(i+.5)/n+l*W/n/8,hi=(.44+((l+i*3+j*13+3)%5)*.058)*h,c=['#5c8480','#b19164','#bfc7c3','#6e6862'][(l+i+3+j)%4];
       put(bottles,c,[x,Y*.79,z+.15*h,x,Y*.79,z+.15*h+hi]);put(necks,c,[x,Y*.79,z+.15*h+hi,x,Y*.79,z+.35*h+hi]);
     }
     // As wide as a bottle, whatever the zoom.
     for(const [c,p] of bottles)out.push({t:EDGE,c,l:.6,wide:.19*h,p,n:2});
     for(const [c,p] of necks)edges(c,.65,p);
   }
   // Uprights hide each other, so the farthest comes first.
   for(let i=0;i<=n;i++)box(-X+(right?i:n-i)*W/n,0,0,.085*h,Dp*.88,ht,bar?B:T);
   break;
 }
 case 'counter':case 'bar':{
   ht=2.96*h;box(0,0,0,W*.957,Dp*.81,ht-.24*h,k==='bar'?D:B);
   if(k==='bar'&&!simple){
     const p=[],n=Math.min(96,W*3);for(let i=1;i<n;i++){const x=W*.957*(i/n-.5);p.push(x,Y*.81,.12*h,x,Y*.81,ht-.2*h)}
     edges(ink,.47,p);
   }
   box(0,0,ht-.24*h,W,Dp,.24*h,'#8395a4',highlight);
   if(k==='bar'&&!simple){
     for(const j of [-1,1]){
       plane(j*W*.36,0,ht,W*.075,Dp*.53,D,highlight);
       plane(j*W*.36,0,ht,W*.066,Dp*.41,E,ink);
       const x=j*W*.084,p=[];plane(x,0,ht,W*.126,Dp*.62,B);
       for(let i=-4;i<=4;i++)p.push(x+W*i*.012,-Y*.48,ht,x+W*i*.012,Y*.48,ht);
       edges(D,.85,p);
     }box(0,0,ht,.32*h,.6*h,.9*h,T);box(0,.17*h,ht+.9*h,1.5*h,.18*h,.12*h,L);
   }
   break;
 }
 case 'round':case 'table':case 'desk':{
   ht=2.6*h;
   if(!plan&&!simple){tube(0,0,0,r*.48,h*.13,B);tube(0,0,0,r*.11,ht,T)}
   if(k==='round'){
     tube(0,0,ht-.19*h,r,.19*h,'#aca99f',highlight);
     if(!simple){tube(0,0,ht,.17*h,.52*h,'#efe5cb');out.push({t:GLOW,c:'#fff1b9',f:.584,z:ht+.53*h,r:r*.92});plane(X*.44,Y*.2,ht,.39*r,.48*r,'#536777')}
   }else{
     box(0,0,ht-.22*h,W,Dp,.22*h,T);
     if(k==='desk'){box(0,-Y*.41,ht,W*.43,.27*h,1.26*h,D);if(!simple)plane(0,Y*.24,ht,W*.32,Dp*.23,B)}
   }break;
 }
 case 'chair':{
   const stool=/stool/i.test(o.label);ht=h*(stool?2.23:1.45);
   if(stool){if(!plan&&!simple){tube(0,0,0,r*.87,.12*h,B);tube(0,0,.12*h,r*.14,ht,T);tube(0,0,h,r*.44,.04*h,T)}
     tube(0,0,ht-.18*h,r,.22*h,'#536b80',highlight);if(!simple)tube(0,0,ht+.03*h,r*.84,.05*h,D);
   }else{box(0,0,.28*h,W,Dp,ht,B);box(0,-.83*Y,ht,W,.28*Dp,1.58*h,D);
     if(!simple)boxes([-1,1].map(i=>[.88*i*X,0,ht,.22*X,Dp,.68*h,D]));
   }break;
 }
 case 'sofa':case 'bed':{
   const bed=k==='bed';top(1.75,bed?T:B);ht=h*1.75;box(0,-.93*Y,0,W,.15*Dp,3*h,D);
   boxes([-1,1].map(j=>[.45*X*j,bed?-Y*.5:0,ht,X*.84,Y*(bed?.47:1.46),.44*h,bed?L:T]));break;
 }
 case 'tree':case 'plant':{
   const z=k==='tree'?Math.min(13,r*1.7):2*h;ht=z*1.5;
   tube(0,0,0,r*.45,z*.58,D);
   if(simple)tube(0,0,z*.5,r,z*.5,'#395758');
   else for(let i=0;i<12;i++){const x=Math.cos(i*2.4)*r,y=Math.sin(i*2.4)*r,hh=z*(.88+i*.066);
     const leaf=[0,0,z*.44,x*.77-y*.26,y*.77+x*.26,hh*.82,x,y,hh,x*.68+y*.3,y*.68-x*.3,hh*.93];
     face(['#294949','#53766e','#3c605c'][i%3],leaf);edges('#80ada580',.4,leaf,4)}
   break;
 }
 case 'building':{
   ht=Math.min(tall*.77,Math.min(W,Dp)*.34);
   box(0,0,0,W,Dp,ht,'#485e73',highlight);
   const side=u*Y,n=lim(Math.round(W/12),2,26);
   if(!simple&&!plan){
     const doors=[],lamps=[],sills=[];
     for(let i=0;i<n;i++){const x=(i+.5)*W/n-X,ww=W/n*.32;
       doors.push(x-ww,side,0,x-ww,side,ht*.66,x+ww,side,ht*.66,x+ww,side,0);
       lamps.push(x-ww,side,ht*.56,x+ww,side,ht*.56);sills.push(x-ww,side,ht*.31,x+ww,side,ht*.31);
     }
     face(E,doors);edges(ink,.7,doors,4);edges('#ebcd95',1.2,lamps);edges(ink,.6,sills);
   }
   box(0,0,ht,W*1.004,Dp*1.008,.5,'#687f90',highlight);stripe(ht+.5,Math.min(100,Math.round(W/2.9)));
   const fans=Math.min(12,n);boxes(Array.from({length:fans},(_,i)=>[(i+.5)*W/fans-X,-Y*.38,ht+.5,W/n*.42,Y*.22,ht*.13,T]));
   boxes([-1,1].map(j=>[j*X*.51,Y*.35,ht+.5,W*.32,Dp*.06,.24,D]));
   break;
 }
 case 'column':tube(0,0,0,r,5*h,T);break;
 case 'car':top(2.7,T);box(0,0,h*2.7,W*.89,Dp*.66,1.5*h,E);box(0,-Y*.17,h*4.2,W*.84,Dp*.44,.35*h,T);break;
 case 'stairs':case 'conveyor':top(.4,B);stripe(.4*h,16,true,highlight);break;
 case 'sink':top(2.9,T);plane(0,0,2.9*h,.72*W,.73*Dp,B);tube(0,0,2.9*h,r*.1,.02,D);break;
 default:ht=k==='fridge'?6*h:3.3*h;top(ht/h,k==='crate'?R:B);if(!simple)stripe(ht,3,false);box(0,0,ht,.81*W,.82*Dp,.2*h,T);
 }
 return out;
}
/** Below how many screen pixels per piece the inside of a shape is left out. */
const pieces={rack:o=>o.w/lim(Math.round(o.w/4),2,28),shelf:o=>o.w/lim(Math.round(o.w/4),2,28),chair:o=>o.w*.4,round:o=>o.w*.3,table:o=>o.w*.3,desk:o=>o.w*.3,bar:o=>o.w*.12,plant:o=>o.w*.5,tree:o=>o.w*.5,building:o=>o.w/lim(Math.round(o.w/12),2,26),crate:o=>o.w*.4};
const known=new WeakMap();
/** The parts of a shape for this side of it, worked out once as long as the shape itself stays the same. */
function model(o,h,tall,right,front,simple,plan){
 let k=known.get(o);
 if(!k||k.w!==o.w||k.d!==o.d||k.kind!==o.kind||k.label!==o.label||k.h!==h||k.tall!==tall)known.set(o,k={w:o.w,d:o.d,kind:o.kind,label:o.label,h,tall,views:[]});
 const i=(right?1:0)|(front?2:0)|(simple?4:0)|(plan?8:0);
 return k.views[i]||(k.views[i]=parts(o,h,tall,right,front,simple,plan));
}

/* ───── Lights and numbers, painted once and stamped from then on. Only for the screen; print draws every one. ───── */
const canvasOf=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const lights=new Map();
function light(color){
 let c=lights.get(color);
 if(!c){
  c=canvasOf(96,96);const q=c.getContext('2d'),g=q.createRadialGradient(48,48,0,48,48,48);
  g.addColorStop(0,color);g.addColorStop(1,color+'00');q.fillStyle=g;q.fillRect(0,0,96,96);lights.set(color,c);
 }
 return c;
}
/** The disc of a point with its number. */
function disc(q,x,y,r,color,label,px,small=1){
 q.beginPath();q.arc(x,y,r,0,2*pi);q.fillStyle=dim(color,.83);q.fill();q.strokeStyle='#ffeef5';q.lineWidth=Math.max(.55,Math.min(r*.095,px*1.25));q.stroke();
 if(label){q.textBaseline='middle';q.textAlign='center';q.fillStyle='#ffffff';q.font='bold '+r*1.12*small+'px Inter, Arial, sans-serif';q.fillText(label,x,y+.03*r)}
}
const number=i=>String(i+1).padStart(2,'0');
/** Many points: all discs on one sheet. A point that changes its colour or is new is painted again, the others stay. */
let sheet=null;
function sheetFor(n,r,px){
 const cell=Math.ceil(2*(r+px))+2,cols=Math.max(1,Math.floor(2048/cell)),rows=Math.ceil(n/cols);
 if(!sheet||sheet.r!==r||sheet.px!==px||sheet.rows<rows)sheet={r,px,cell,cols,rows:rows+1,canvas:canvasOf(cols*cell,(rows+1)*cell),has:[]};
 return sheet;
}
const fontsReady=()=>{sheet=null};
if(typeof document!=='undefined')document.fonts?.ready.then(fontsReady);

/** What lies behind the site: its light, a field of dots and a red glow below. On the screen it is a picture of its own that stays put. */
function ground(q,W,H,px,cx=W/2,cy=H/2){
 const bg=q.createRadialGradient(W*.54,H*.39,0,W*.54,H*.44,W*.65);
 bg.addColorStop(0,'#192a38');bg.addColorStop(.65,'#0c141d');bg.addColorStop(1,'#090c11');
 q.fillStyle=bg;q.fillRect(0,0,W,H);
 const step=Math.max(24,60*px);q.fillStyle='#91c4ee24';
 for(let x=cx%step;x<W;x+=step)for(let y=cy%step;y<H;y+=step)q.fillRect(x,y,1.25*px,1.25*px);
 const g=q.createRadialGradient(W*.6,H*.93,0,W*.6,H*.93,W*.4);g.addColorStop(0,'#9d14231a');g.addColorStop(1,'#9d142300');
 q.fillStyle=g;q.fillRect(W*.2,H*.93-W*.4,W*.8,W*.8);
}
const lineScale=(W,H)=>lim(Math.min(W,H)/540,.7,6);

/** v.live: for the screen, on a clear canvas over the ground. v.unit: canvas pixels per CSS pixel. v.lod: pixels a detail needs to be drawn. */
function draw(canvas,m,v={}){
 const W=canvas.width,H=canvas.height,q=canvas.getContext('2d',{alpha:!!v.live}),live=!!v.live;
 const cam=lens(m,W,H,v),{w,d,point,c,s,a,b,sc,cx,cy,plan,Z,tall}=cam;
 const px=lineScale(W,H),unit=v.unit||px;
 // How much of what stands up is left on the way to the plan, and how much of the plan is there already.
 const lift=plan?0:Math.min(1,b/.35),flat=plan?1:1-ramp(b,0,.17);
 const line=(p,r,color=ink,l=.7)=>{q.beginPath();q.moveTo(p[0],p[1]);q.lineTo(r[0],r[1]);q.strokeStyle=color;q.lineWidth=l*px;q.stroke()};
 function poly(P,fill,stroke,l=.7){
   q.beginPath();q.moveTo(P[0][0],P[0][1]);for(let j=1;j<P.length;j++)q.lineTo(P[j][0],P[j][1]);q.closePath();
   if(fill){q.fillStyle=fill;q.fill()} if(stroke){q.lineWidth=l*px;q.strokeStyle=stroke;q.stroke()}
 }
 /** A soft light of this colour, strongest (f) in the middle. */
 function glow(X,Y,r,color,f){
   if(!(r>0))return;
   if(live){q.globalAlpha=f*shown;q.drawImage(light(color),X-r,Y-r,r*2,r*2);q.globalAlpha=shown;return}
   const g=q.createRadialGradient(X,Y,0,X,Y,r);g.addColorStop(0,color+Math.round(f*255).toString(16).padStart(2,'0'));g.addColorStop(1,color+'00');q.fillStyle=g;q.fillRect(X-r,Y-r,r*2,r*2);
 }
 let shown=1;const alpha=n=>{shown=n;q.globalAlpha=n};
 q.setTransform(1,0,0,1,0,0);q.globalAlpha=1;q.lineJoin='round';q.lineCap='round';
 if(live)q.clearRect(0,0,W,H);else ground(q,W,H,px,cx,cy);
 const p4=(x,y,l,h,z=0)=>[point(x,y,z),point(l,y,z),point(l,h,z),point(x,h,z)];
 const floorQuad=p4(0,0,w,d);
 if(live){
   // A blurred shadow for every frame would be the slowest part of the picture. Wide, faint outlines look the same.
   q.beginPath();floorQuad.forEach(([X,Y],i)=>i?q.lineTo(X,Y+14*px):q.moveTo(X,Y+14*px));q.closePath();q.strokeStyle='#000000';
   for(const [l,f] of [[56,.035],[44,.035],[34,.065],[24,.09],[16,.125],[8,.14]]){q.globalAlpha=f;q.lineWidth=l*px;q.stroke()}
   q.globalAlpha=1;q.fillStyle='#00000059';q.fill();
 }else{q.shadowColor='#000000e6';q.shadowOffsetY=14*px;q.shadowBlur=25*px;poly(floorQuad,'#080e15');q.shadowColor='transparent';q.shadowBlur=0;q.shadowOffsetY=0}
 if(lift){
   const h=Math.min(12*px,.48*sc*Z)*lift;
   for(let i=0;i<4;i++){const U=floorQuad[i],V=floorQuad[(i+1)%4];if(V[0]<U[0])poly([U,V,[V[0],V[1]+h],[U[0],U[1]+h]],'#101821','#61798d',.75)}
 }
 const floorLight=q.createLinearGradient(...point(0,0),...point(w,d));floorLight.addColorStop(0,'#263b4a');floorLight.addColorStop(1,'#121d27');
 poly(floorQuad,floorLight,'#a8c0d5',1.1);
 const step=[.5,1,2,4,5,10,20,50,100,200,500].find(n=>n*sc>=22*px)||500;
 q.beginPath();
 for(let x=step;x<w;x+=step){q.moveTo(...point(x,0));q.lineTo(...point(x,d))}
 for(let y=step;y<d;y+=step){q.moveTo(...point(0,y));q.lineTo(...point(w,y))}
 q.strokeStyle='#bbd6f535';q.lineWidth=.68*px;q.stroke();
 if(v.reference&&plan){q.save();q.globalAlpha=v.alpha??.56;q.drawImage(v.reference,...point(0,0),w*sc,d*sc);q.restore()}

 // What a shape needs to get from its own coordinates to the screen: two directions on the floor and one upwards.
 const placed=m.objects.map((o,id)=>{
   const A=(o.angle||0)*rad,cc=Math.cos(A),ss=Math.sin(A),u=c*cc-s*ss,vv=s*cc+c*ss;
   return {o,id,u,vv,cc,ss,ox:cx+((o.x-w/2)*c-(o.y-d/2)*s)*sc,oy:cy+((o.x-w/2)*s+(o.y-d/2)*c)*a*sc,dist:(o.x-w/2)*s+(o.y-d/2)*c};
 }).sort((A,B)=>A.dist-B.dist);
 const floorKind=o=>o.kind==='room'||o.kind==='parking',seen=({o,ox,oy})=>{const e=Math.hypot(o.w,o.d)*sc*.5+14*sc;return ox>-e&&ox<W+e&&oy>-e&&oy<H+e};
 const visible=placed.filter(seen);
 // Contact shadows, all of one softness in one go.
 const standing=visible.filter(({o})=>!floorKind(o)&&!['wall','window','door'].includes(o.kind));
 for(let k=3;k>=0;k--){
   q.beginPath();
   for(const {o,u,vv,ox,oy} of standing){
     const f=(1+k)*Math.min(o.w,o.d,1.6)*.095,X=o.w/2+f,Y=o.d/2+f,ax=X*u*sc,ay=X*vv*sc*a,bx=-Y*vv*sc,by=Y*u*sc*a;
     q.moveTo(ox-ax-bx,oy-ay-by);q.lineTo(ox+ax-bx,oy+ay-by);q.lineTo(ox+ax+bx,oy+ay+by);q.lineTo(ox-ax+bx,oy-ay+by);q.closePath();
   }
   q.fillStyle=k?'#02070b30':'#00050a87';q.fill();
 }

 // On the screen a face this small shows no light running over it. Print shows everything.
 const zz=sc*b,lod=(v.lod||0)*unit,sheen=live?36*unit:0,round=live?9*unit:0;
 function paint(list,{u,vv,ox,oy}){
   const xx=sc*u,xy=-sc*vv,yx=sc*a*vv,yy=sc*a*u;
   for(let i=0;i<list.length;i++){
     const e=list[i],p=e.p;
     if(e.t===TUBE){tube(e,ox+e.x*xx+e.y*xy,oy+e.x*yx+e.y*yy-e.z*zz);continue}
     if(e.t===GLOW){glow(ox,oy-e.z*zz,e.r*sc,e.c,e.f);continue}
     if(e.t===TOP&&(Math.abs(p[3]-p[0])+Math.abs(p[7]-p[4]))*sc>sheen){
       // Large enough to show how the light runs over it.
       for(let j=0;j<p.length;j+=12){
         const z=oy-p[j+2]*zz,x0=ox+p[j]*xx+p[j+1]*xy,y0=z+p[j]*yx+p[j+1]*yy,x2=ox+p[j+6]*xx+p[j+7]*xy,y2=z+p[j+6]*yx+p[j+7]*yy;
         const g=q.createLinearGradient(x0,y0,x2,y2);g.addColorStop(0,e.a);g.addColorStop(1,e.b);q.fillStyle=g;
         q.beginPath();q.moveTo(x0,y0);q.lineTo(ox+p[j+3]*xx+p[j+4]*xy,z+p[j+3]*yx+p[j+4]*yy);q.lineTo(x2,y2);q.lineTo(ox+p[j+9]*xx+p[j+10]*xy,z+p[j+9]*yx+p[j+10]*yy);q.closePath();q.fill();
       }
       continue;
     }
     const n=e.t===EDGE?e.n:4;
     q.beginPath();
     for(let j=0;j<p.length;j+=3){
       const X=ox+p[j]*xx+p[j+1]*xy,Y=oy+p[j]*yx+p[j+1]*yy-p[j+2]*zz,at=(j/3)%n;
       if(!at)q.moveTo(X,Y);else q.lineTo(X,Y);
       if(at===n-1&&n>2)q.closePath();
     }
     if(e.t===EDGE){q.strokeStyle=e.c;q.lineWidth=e.wide?Math.max(e.l*px,sc*e.wide):e.l*px;q.stroke()}
     else{q.fillStyle=e.c;q.fill()}
   }
 }
 function tube(e,X,Y){
   const rx=e.r*sc,ry=rx*a,dy=zz*e.h,y=Y-dy;
   if(dy>.15){
     if(rx>round){const g=q.createLinearGradient(X-rx,y,X+rx,y);g.addColorStop(0,dim(e.c,.84));g.addColorStop(1,dim(e.c,.32));q.fillStyle=g}else q.fillStyle=dim(e.c,.58);
     q.beginPath();q.ellipse(X,Y,rx,ry,0,0,pi);q.lineTo(X-rx,y);q.lineTo(X+rx,y);q.fill();
     if(rx>round/2){q.strokeStyle=e.e;q.lineWidth=.55*px;q.stroke()}
   }
   q.beginPath();q.ellipse(X,y,rx,ry,0,0,2*pi);q.fillStyle=e.c;q.fill();q.strokeStyle=e.e;q.lineWidth=.65*px;q.stroke();
 }
 /** Walls and windows between the camera and the rooms are low. They sink and rise softly as the camera goes around. */
 function wall(at){
   const {o,u,vv,cc,ss}=at,glass=o.kind==='window',X=o.w/2,Y=o.d/2,h=Z;
   const side=((o.y-d*.5)*cc-(o.x-w*.5)*ss)*u,near=Math.abs(side)<1e-9?0:ramp(Math.sign(side)*Math.abs(u),-.09,.09);
   const height=((glass?7.3:7.1)*(1-near)+1.05*near)*h,body=glass?'#a3dae82a':near>.5?'#accae548':'#789db47c',cap=glass?'#a2cfe5':'#aec8d9';
   const right=vv>0,front=u>0,q4=(x,y,z,l,t,z0)=>[x?X:-X,-Y,z,x?X:-X,Y,z,x?X:-X,Y,z0,x?X:-X,-Y,z0];
   const long=y=>[-X,y,height,X,y,height,X,y,0,-X,y,0],end=q4(right,0,height,0,0,0),face=long(front?Y:-Y);
   const list=[{t:FACE,c:dim(body,.44),p:end},{t:FACE,c:dim(body,.64),p:face}],z=height+h*.075,lid=[-X,-Y,z,X,-Y,z,X,Y,z,-X,Y,z];
   list.push({t:EDGE,c:highlight,l:.6,p:[...end,...face],n:4});
   if(near<1&&!plan){
     const p=[],n=Math.ceil(o.w/(glass?3:6));for(let i=0;i<=n;i++)p.push(-X+o.w*i/n,0,0,-X+o.w*i/n,0,height);
     list.push({t:EDGE,c:glass?highlight:ink,l:glass?1.3:.82,p,n:2});
     if(!glass&&o.w>5)list.push({t:EDGE,c:'#d5f6ffb0',l:1.1,p:[-X,0,height*.92,X,0,height*.92],n:2});
   }
   if(plan)list.length=0;
   list.push({t:TOP,c:cap,a:dim(cap,1.13),b:dim(cap,.84),p:lid},{t:EDGE,c:ink,l:.66,p:lid,n:4});
   paint(list,at);
 }
 /** A door on the far side stands in its frame. One on the near side, and every door on the plan, shows how it opens. */
 function door(at){
   const {o,dist,u,vv}=at,X=o.w/2,W=o.w,h=Z,far=plan?0:(1-ramp(dist/Math.max(w,d)*2,-.04,.04))*(1-flat);
   const local=(x,y)=>[at.ox+sc*(x*u-y*vv),at.oy+sc*a*(x*vv+y*u)];
   if(far<1){
     alpha(1-far);
     const sign=o.y>d*.5?-1:1,plane=[-X,-o.d/2,0,X,-o.d/2,0,X,o.d/2,0,-X,o.d/2,0];
     paint([{t:FACE,c:'#8aa9be88',p:plane},{t:EDGE,c:ink,l:.5,p:plane,n:4},{t:EDGE,c:ink,l:1,p:[-X,0,0,-X,W*sign,0],n:2}],at);
     q.setLineDash([3*px,3*px]);q.beginPath();
     for(let i=0;i<=13;i++)q[i?'lineTo':'moveTo'](...local(-X+W*Math.cos(pi*i/26),W*sign*Math.sin(pi*i/26)));
     q.strokeStyle=ink;q.lineWidth=.5*px;q.stroke();q.setLineDash([]);
   }
   if(far){
     alpha(far);
     const post=(x,z,l,t,height,c)=>{const f={w:l,d:t,label:'',kind:''};return {f,x,z,height,c}};
     for(const {f,x,z,height,c} of [post(-X,0,.13*h,o.d,6.8*h,T),post(X,0,.13*h,o.d,6.8*h,T),post(0,6.8*h,W,o.d,.12*h,T),post(0,0,W,.1,6.8*h,'#92b6ce22')])block(at,x,z,f.w,f.d,height,c);
   }
   alpha(1);
 }
 function block(at,x,z,l,t,height,c){
   const Q=[x-l/2,-t/2,x+l/2,-t/2,x+l/2,t/2,x-l/2,t/2],list=[],edges=[];
   for(const i of [at.vv>0?1:3,at.u>0?2:0]){
     const j=(i+1)%4,p=[Q[i*2],Q[i*2+1],z+height,Q[j*2],Q[j*2+1],z+height,Q[j*2],Q[j*2+1],z,Q[i*2],Q[i*2+1],z];
     list.push({t:FACE,c:dim(c,i%2?.44:.64),p});edges.push(...p);
   }
   const top=[];for(let i=0;i<4;i++)top.push(Q[i*2],Q[i*2+1],z+height);
   list.push({t:FACE,c,p:top},{t:EDGE,c:ink,l:.6,p:[...edges,...top],n:4});paint(list,at);
 }
 function object(at){
   const {o,id,u,vv}=at,k=o.kind;
   if(k==='wall'||k==='window')wall(at);
   else if(k==='door')door(at);
   else{
     const right=vv>0,front=u>0,simple=!!lod&&!!pieces[k]&&pieces[k](o)*sc<lod,top=(k==='rack'||k==='shelf')&&flat;
     if(top!==1)paint(model(o,Z,tall,right,front,simple,false),at);
     // From above, shelves close to the plain blocks of the plan.
     if(top){alpha(top);paint(model(o,Z,tall,right,front,simple,true),at);alpha(1)}
   }
   if(v.object===id){
     const X=o.w/2,Y=o.d/2,r=.04*Z,p=[-X,-Y,r,X,-Y,r,X,Y,r,-X,Y,r];
     paint([{t:FACE,c:'#50d7ff28',p},{t:EDGE,c:'#58e5ff',l:1.6,p,n:4}],at);
     for(let j=0;j<12;j+=3)glow(at.ox+sc*(p[j]*u-p[j+1]*vv),at.oy+sc*a*(p[j]*vv+p[j+1]*u),7*px,'#4edfff',.866);
   }
 }
 for(const o of visible)if(floorKind(o.o))object(o);
 for(const o of visible)if(!floorKind(o.o))object(o);
 // Names of rooms, readable from above.
 const named=plan?1:1-ramp(b,0,.09);
 if(named)for(const {o,ox,oy,u,vv} of visible)if(o.kind==='room'&&o.label){
   const size=Math.min(o.w*sc*.8,190*px);if(size<=38*px)continue;
   const Y=-o.d/2*.77,z=Math.min(px*13,size/(.6*Math.min(24,o.label.length)));
   q.globalAlpha=named;q.textBaseline='middle';q.textAlign='center';q.fillStyle='#dae8f3';q.font='bold '+z+'px Inter, Arial, sans-serif';
   q.fillText(o.label.slice(0,24),ox-sc*Y*vv,oy+sc*a*Y*u);q.globalAlpha=1;
 }
 q.beginPath();
 for(let i=0;i<4;i++){const f=floorQuad[i];for(const delta of [1,3]){const to=floorQuad[(i+delta)%4];q.moveTo(f[0],f[1]);q.lineTo(f[0]+(to[0]-f[0])*.036,f[1]+(to[1]-f[1])*.036)}}
 q.strokeStyle=highlight;q.lineWidth=1.5*px;q.stroke();
 if(v.geometryOnly)return {...cam,marks:[]};
 return {...cam,marks:pins(q,m,v,{cam,W,H,px,unit,lift,live,buildings:placed.filter(({o})=>o.kind==='building'),glow,line})};
}

/** The points, above everything else. Gives back where each one was drawn. */
function pins(q,m,v,{cam,W,H,px,unit,lift,live,buildings,glow,line}){
 const {c,s,a,b,sc,cx,cy,w,d,tall}=cam,palette=colors(m),n=m.pins.length,marks=[];
 let size=Math.min(W,H)*.026;
 if(n>16)size*=n>90?.52:.68;
 size=lim(size,unit*7,unit*16);
 const xs=new Float64Array(n),ys=new Float64Array(n);
 for(let i=0;i<n;i++){const p=m.pins[i],U=p.x-w/2,V=p.y-d/2;xs[i]=cx+(U*c-V*s)*sc;ys[i]=cy+(U*s+V*c)*a*sc}
 // Points that come close to each other get smaller, down to a size that can still be read.
 let min=(size*2.35)**2;
 if(n<170)for(let i=0;i<n;i++)for(let j=0;j<i;j++){const e=(xs[i]-xs[j])**2+(ys[i]-ys[j])**2;if(e>.04&&e<min)min=e}
 const rr=Math.max(unit*4.8,Math.min(size,Math.sqrt(min)/2.15));
 for(let i=0;i<n;i++){
   const pin=m.pins[i];
   if(v.group&&v.group!==pin.group)continue;
   const phase=v.reveal==null?1:lim((v.reveal-i/Math.max(n,1)*.68)/.29,0,1);
   if(!phase)continue;
   const r=rr*(v.pin===i?1.22:1)*(.4+.6*phase);
   // Keep far-side exterior stations visibly outside the roof line in angled views.
   let raise=r*(n>25?.38:.96),hidden=false;
   if(lift)for(const {o,cc,ss} of buildings){
     const roof=Math.min(tall*.77,Math.min(o.w,o.d)*.34),shift=roof*b/a,dx=pin.x+s*shift-o.x,dy=pin.y+c*shift-o.y;
     if(Math.abs(dx*cc+dy*ss)<=o.w/2&&Math.abs(dy*cc-dx*ss)<=o.d/2){hidden=true;raise=Math.max(raise,(roof+.8)*b*sc+r*1.34)}
   }
   raise*=lift;
   marks.push({i,x:xs[i],y:ys[i]-raise,r,anchorY:ys[i],phase,hidden,raise,color:palette.get(pin.type)});
 }
 const many=n>40,inside=k=>k.x>-60*unit&&k.x<W+60*unit&&k.y>-60*unit&&k.y<H+60*unit,shown=marks.filter(inside);
 for(const {x,y,r,anchorY,phase,hidden,color} of shown){
   if(!many&&!hidden)glow(x,anchorY,r*3.3,color,.416*phase);
   glow(x,y,r*2.32,color,(many?.62:.459)*phase);
 }
 for(const {x,y,r,anchorY,phase,hidden,raise,color} of shown){
   if(!raise)continue;
   q.globalAlpha=phase*lift;
   if(hidden)line([x,y+r],[x,y+r*1.72],color,1.35);
   else if(n<28||raise>r){
     q.beginPath();q.ellipse(x,anchorY,r*1.03,r*.98*a,0,0,2*pi);q.fillStyle=color+'42';q.fill();q.lineWidth=.95*px;q.strokeStyle=color;q.stroke();
     line([x,anchorY],[x,y],'#ffd1dd',1.1);
   }
 }
 const sharp=live&&!v.moving,stamp=live&&many?sheetFor(n,Math.round(size*2)/2,px):null;
 // Whatever is missing on the sheet first. Painting on it in between would copy it for every single stamp.
 if(stamp){
  let k=null;const {cell,cols}=stamp;
  for(const {i,color} of shown)if(stamp.has[i]!==color){
   k??=stamp.canvas.getContext('2d');const X=i%cols*cell,Y=Math.floor(i/cols)*cell;
   k.clearRect(X,Y,cell,cell);disc(k,X+cell/2,Y+cell/2,stamp.r,color,number(i),px,i>=99?.8:1);stamp.has[i]=color;
  }
 }
 for(const {i,x,y,r,phase,color} of shown){
   q.globalAlpha=phase;
   const active=v.pin===i,ring=(R,l,col)=>{q.beginPath();q.arc(x,y,R,0,2*pi);q.strokeStyle=col;q.lineWidth=l;q.stroke()};
   if(active||v.theater)ring(r*1.52,px,color+'9c');
   if(v.theater&&n<26){
     q.beginPath();q.arc(x,y,.82*r,0,2*pi);q.fillStyle=color+'88';q.fill();q.strokeStyle='#ffeaef';q.lineWidth=px*1.05;q.stroke();
     q.beginPath();q.arc(x,y,.29*r,0,2*pi);q.fillStyle='#ffffff';q.fill();
   }else if(stamp&&!active){
     const {cell,cols}=stamp,X=i%cols*cell,Y=Math.floor(i/cols)*cell,f=r/stamp.r;
     // At rest on whole pixels, so the numbers are as sharp as text.
     const g=cell*f,left=x-g/2,top=y-g/2;
     q.drawImage(stamp.canvas,X,Y,cell,cell,sharp?Math.round(left):left,sharp?Math.round(top):top,g,g);
   }else disc(q,x,y,r,color,n<180||r>=7*unit||active?number(i):'',px,i>=99?.8:1);
 }
 q.globalAlpha=1;
 return marks;
}

function render(map,view,width,height){
 const canvas=typeof render.canvas==='function'?render.canvas(width,height):document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 draw(canvas,map,{plan:view==='plan',angle:view==='reverse'?(map.angle??-16)+154:(map.angle??-16),pitch:view==='reverse'?56:(map.pitch??52)});
 return canvas;
}
// Redraw the exact floor coordinates at print resolution. The PDF owns
// leader lines and marker numbers so that labels stay sharp at any zoom.
render.detail=function(map,width,height,frame){
 const canvas=typeof render.canvas==='function'?render.canvas(width,height):document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const base=lens(map,width,height,{plan:true}),scale=width/frame.w;
 draw(canvas,map,{plan:true,geometryOnly:true,zoom:scale/base.sc,
   panX:(map.width/2-frame.x)*scale,panY:(map.depth/2-frame.y)*scale});
 return canvas;
};
/** The ground for a canvas behind the live one. */
const backdrop=canvas=>ground(canvas.getContext('2d',{alpha:false}),canvas.width,canvas.height,lineScale(canvas.width,canvas.height));
root.MapScene={draw,lens,render,backdrop,colors,kinds};
})(globalThis);
