/* Orthographic 3-D renderer. The floor, extrusions and pin anchors use the same
 * world coordinates. No WebGL extension, CDN, texture asset or model call needed. */
(function(root){
'use strict';
const rad=Math.PI/180,lim=(x,a,b)=>Math.max(a,Math.min(b,x)),pi=Math.PI;
const hue=['#ff204d','#00c6ed','#ffad42','#54e0aa','#b992ff','#f98aba'];
const kinds='wall door window room counter bar shelf rack table round chair desk sofa bed plant sink fridge crate column stairs parking tree machine conveyor car building'.split(' ');
const colors=m=>Array.from(new Set(m.pins.map(p=>p.type))).reduce((a,k,i)=>a.set(k,hue[i%hue.length]),new Map());
function lens(m,W,H,v={}){
 const {width:w,depth:d}=m,plan=v.plan||false,t=plan?0:(v.angle??-16)*rad,p=plan?pi/2:(v.pitch??52)*rad;
 const c=Math.cos(t),s=Math.sin(t),a=Math.sin(p),b=Math.cos(p);
 const Z=Math.min(1, Math.min(w,d)/15),tall=m.objects.some(o=>o.kind==='building')?Math.min(22,Math.min(w,d)*.24):7.5*Z;
 const sc=Math.min(W/(Math.abs(w*c)+Math.abs(d*s)),H/((Math.abs(w*s)+Math.abs(d*c))*a+tall*b))*(v.zoom||1)*(plan?.87:.885);
 const cx=W*.5+(v.panX||0),cy=H*.5+(v.panY||0)+sc*tall*b*.45;
 const x=(u,y)=>cx+((u-w/2)*c-(y-d/2)*s)*sc, y=(u,vv,z=0)=>cy+(((u-w/2)*s+(vv-d/2)*c)*a-z*b)*sc;
 const point=(u,vv,z)=>[x(u,vv),y(u,vv,z)];
 const floor=(X,Y)=>{const U=(X-cx)/sc,V=(Y-cy)/(sc*a);return {x:w/2+U*c+V*s,y:d/2+V*c-U*s}};
 return {x,y,point,floor,c,s,a,b,sc,cx,cy,plan,Z,w,d,tall};
}
function draw(canvas,m,v={}){
 const W=canvas.width,H=canvas.height,q=canvas.getContext('2d',{alpha:false});
 const cam=lens(m,W,H,v),{w,d,point,floor,c,s,a,b,sc,cx,cy,plan,Z,tall}=cam;
 const lite=!!v.moving,px=lim(Math.min(W,H)/540,.7,6),ink='#acc9dd88',detail='#cdeaff55',highlight='#d8ebf9c4';
 const line=(p,r,color=ink,l=.7)=>{q.beginPath();q.moveTo(...p);q.lineTo(...r);q.strokeStyle=color;q.lineWidth=l*px;q.stroke()};
 function poly(P,fill,stroke,l=.7){
   q.beginPath();q.moveTo(...P[0]);for(let j=1;j<P.length;j++)q.lineTo(...P[j]);q.closePath();
   if(fill){q.fillStyle=fill;q.fill()} if(stroke){q.lineWidth=l*px;q.strokeStyle=stroke;q.stroke()}
 }
 function glow(X,Y,r,color){
   if(!r||r<0)return;const g=q.createRadialGradient(X,Y,0,X,Y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');q.fillStyle=g;q.fillRect(X-r,Y-r,r*2,r*2);
 }
 function grad(p1,p2,A,B){const g=q.createLinearGradient(...p1,...p2);g.addColorStop(0,A);g.addColorStop(1,B);return g}
 const txt=(msg,x,y,z,color='#eef7ff',weight='bold')=>{q.textBaseline='middle';q.textAlign='center';q.fillStyle=color;q.font=weight+' '+z+'px Inter, Arial, sans-serif';q.fillText(msg,x,y)};
 q.setTransform(1,0,0,1,0,0);q.lineJoin='round';q.lineCap='round';
 const bg=q.createRadialGradient(W*.54,H*.39,0,W*.54,H*.44,W*.65);
 bg.addColorStop(0,'#192a38');bg.addColorStop(.65,'#0c141d');bg.addColorStop(1,'#090c11');
 q.fillStyle=bg;q.fillRect(0,0,W,H);
 const p4=(x,y,l,h,z=0)=>[point(x,y,z),point(l,y,z),point(l,h,z),point(x,h,z)];
 const floorQuad=p4(0,0,w,d);
 if(!lite){
  const step=Math.max(24,60*px);
  for(let x=cx%step;x<W;x+=step)for(let y=cy%step;y<H;y+=step)q.fillStyle='#91c4ee24',q.fillRect(x,y,1.25*px,1.25*px);
  glow(W*.6,H*.93,W*.4,'#9d14231a');
  q.shadowColor='#000000e6';q.shadowOffsetY=14*px;q.shadowBlur=25*px;poly(floorQuad,'#080e15');q.shadowColor='transparent';q.shadowBlur=0;q.shadowOffsetY=0;
 }
 if(!plan){
   for(let i=0;i<4;i++){
     const k=(i+1)%4,U=floorQuad[i],V=floorQuad[k],h=Math.min(12*px,.48*sc*Z);
     poly([U,V,[V[0],V[1]+h],[U[0],U[1]+h]],'#101821','#61798d',.75);
   }
 }
 poly(floorQuad,grad(point(0,0),point(w,d),'#263b4a','#121d27'),'#a8c0d5',1.1);
 const step=[.5,1,2,4,5,10,20,50,100,200,500].find(n=>n*sc>=22*px)||500;
 for(let x=step;x<w;x+=step)line(point(x,0),point(x,d), '#bbd6f535',.68);
 for(let y=step;y<d;y+=step)line(point(0,y),point(w,y),'#bbd6f535',.68);
 if(v.reference&&plan){q.save();q.globalAlpha=v.alpha??.56;q.drawImage(v.reference,...point(0,0),w*sc,d*sc);q.restore()}
 const objects=m.objects.map((o,id)=>({o,id,dist:(o.x-w/2)*s+(o.y-d/2)*c})).sort((A,B)=>A.dist-B.dist);
 const shadow=(o)=>{const ang=o.angle*rad,rc=Math.cos(ang),rs=Math.sin(ang);
  q.save();q.translate(...point(o.x,o.y));q.transform((c*rc-s*rs)*sc,(s*rc+c*rs)*sc*a,(-c*rs-s*rc)*sc,(-s*rs+c*rc)*sc*a,0,0);
  const spread=Math.min(o.w,o.d,1.6)*.19;
  for(let k=lite?0:3;k>=0;k--){const f=(1+k)*spread;q.fillStyle=k?'#02070b30':'#00050a87';q.fillRect(-o.w/2-f/2,-o.d/2-f/2,o.w+f,o.d+f);}
  q.restore();
 };
 for(const {o} of objects)if(!['room','parking','wall','window','door'].includes(o.kind))shadow(o);
 const pick=[],labels=[],B='#485e71',T='#8da5b7',D='#253849',E='#132433',R='#897966',L='#d9e7ee';
 const shadeCache=new Map();
 function dim(color,n){
   const key=color+n;if(shadeCache.has(key))return shadeCache.get(key);
   const f=i=>Math.min(255,Math.round(parseInt(color.slice(i,i+2),16)*n)).toString(16).padStart(2,'0');
   const rgb='#'+f(1)+f(3)+f(5)+color.slice(7);shadeCache.set(key,rgb);return rgb;
 }
 function object({o,id,dist}){
   const A=(o.angle||0)*rad,cc=Math.cos(A),ss=Math.sin(A),u=c*cc-s*ss,vv=s*cc+c*ss;
   const ox=cam.x(o.x,o.y),oy=cam.y(o.x,o.y),k=o.kind;
   const P=(x,y,z=0)=>[ox+sc*(x*u-y*vv),oy+sc*(a*(x*vv+y*u)-b*z)];
   const W=o.w,Dp=o.d,X=W/2,Y=Dp/2,h=Z;
   const rect=(x,y,z,l,t)=>[P(x-l/2,y-t/2,z),P(x+l/2,y-t/2,z),P(x+l/2,y+t/2,z),P(x-l/2,y+t/2,z)];
   const sel=v.object===id;
   const plane=(x,y,z,l,t,col,edge=ink,lw=.5)=>poly(rect(x,y,z,l,t),col,edge,lw);
   function box(x,y,z,l,t,height,col,edge=ink){
     const Q=rect(x,y,z+height,l,t),dy=height*sc*b,stroke=lite?null:edge;
     if(!plan&&dy>.15){
       for(const i of [vv>0?1:3,u>0?2:0]){
         const U=Q[i],V=Q[(i+1)%4],f=i%2?.44:.64;
         poly([U,V,[V[0],V[1]+dy],[U[0],U[1]+dy]],dim(col,f),stroke,.55);
       }
     }
     poly(Q,lite?col:grad(Q[0],Q[2],dim(col,1.13),dim(col,.84)),edge,.66);
   }
   function tube(x,y,z,r,height,col,edge=ink){
     const U=P(x,y,z+height),rx=r*sc,ry=rx*a,dy=sc*b*height;
     if(!plan&&dy>0){
       q.fillStyle=lite?dim(col,.6):grad([U[0]-rx,U[1]],[U[0]+rx,U[1]],dim(col,.84),dim(col,.32));
       q.beginPath();q.ellipse(U[0],U[1]+dy,rx,ry,0,0,pi);q.lineTo(U[0]-rx,U[1]);q.lineTo(U[0]+rx,U[1]);q.fill();
       if(!lite){q.strokeStyle=edge;q.lineWidth=.55*px;q.stroke()}
     }
     q.beginPath();q.ellipse(...U,rx,ry,0,0,2*pi);q.fillStyle=col;q.fill();q.strokeStyle=edge;q.lineWidth=.65*px;q.stroke();
   }
   const top=(z,c1)=>box(0,0,0,W,Dp,z*h,c1);
   const stripe=(z,n,dir=false,col=detail)=>{if(!lite)for(let i=1;i<n;i++){
     const t=i/n-.5;line(dir?P(-X,Dp*t,z):P(t*W,-Y,z),dir?P(X,Dp*t,z):P(t*W,Y,z),col,.5);
   }};
   const r=Math.min(X,Y);
   let ht=0;
   switch(k){
   case 'parking':case 'room':
     plane(0,0,0,W,Dp,k==='room'?'#769abd25':'#2233407a',ink,.9);
     if(k==='parking'){stripe(0,Math.min(30,Math.ceil(W/9)),false,highlight);line(P(-X,-Y*.82),P(X,-Y*.82),highlight)}
     else if(o.label)labels.push({o,pos:P(0,-Y*.77),size:Math.min(W*sc*.8,190*px)});
     break;
   case 'door':
     if(plan||dist>0){plane(0,0,0,W,Dp,'#8aa9be88');const sign=o.y>d*.5?-1:1;line(P(-X,0),P(-X,W*sign),ink,1);
       q.setLineDash([3*px,3*px]);for(let i=0;i<13;i++){const door=j=>P(-X+W*Math.cos(pi*j/26),W*sign*Math.sin(pi*j/26));line(door(i),door(i+1),ink,.5)}q.setLineDash([])}
     else{for(const j of [-1,1])box(j*X,0,0,.13*h,Dp,6.8*h,T);box(0,0,6.8*h,W,Dp,.12*h,T);box(0,0,0,W,.1,6.8*h,'#92b6ce22');}
     break;
   case 'wall':case 'window':{
     const glass=k==='window',front=(o.x-w*.5)*ss*(-u)+(o.y-d*.5)*cc*u>0;
     const height=ht=(plan?.1:(front?1.05:glass?7.3:7.1))*h;
     box(0,0,0,W,Dp,height,glass?'#a3dae82a':front?'#accae548':'#789db47c',highlight);
     box(0,0,height,W,Dp,h*.075,glass?'#a2cfe5':'#aec8d9');
     if(!lite&&!plan&&!front){const n=Math.ceil(W/(glass?3:6));
      for(let i=0;i<=n;i++)line(P(-X+W*i/n,0),P(-X+W*i/n,0,height),glass?highlight:ink,glass?1.3:.82);
      if(!glass&&W>5)line(P(-X,0,height*.92),P(X,0,height*.92),'#d5f6ffb0',1.1);
     } break;
   }
   case 'shelf':case 'rack':{
     const bar=/back bar/i.test(o.label),n=lim(Math.round(W/(bar?5:4)),2,28);
     ht=bar?6.75*h:k==='rack'?8*h:5*h;
     if(bar&&u<0&&!plan){box(0,0,0,W,Dp,1.35*h,'#7295ae66');break}
     if((lite&&!bar)||plan||W*sc<20){top(ht/h,B);stripe(ht,n);break}
     if(bar){
       box(0,-Y*.85,0,W,.12*h,ht,'#132637');
       box(0,0,0,W,Dp,2.45*h,B);
       for(let j=1;j<2*n;j++)line(P(-X+W*j/(n*2),Y,.12*h),P(-X+W*j/(2*n),Y,2.36*h),E,.75);
     }
     const base=bar?2.5*h:0,levels=3;
     for(let j=0;j<=levels;j++){
       const z=base+(ht-base)*j/levels;
       box(0,0,z,W,Dp*(j||!bar?.9:1),h*.13,bar?D:T);
       if(bar)line(P(-X,Y*.46,z+.1*h),P(X,Y*.46,z+.1*h),'#f1cf8ee0',.94);
       if(j<levels)for(let i=0;i<n;i++){
         const x=-X+W*(i+.5)/n;
         if(!bar){box(x,0,z+.14*h,W/n*.84,Dp*.74,(ht-base)*.21, [R,B,'#766b60'][i%3]);continue}
         for(let l=-3;l<=3;l++){
          const xx=x+l*W/n/8,hi=(.44+((l+i*3+j*13+3)%5)*.058)*h;
          const p=P(xx,Y*.79,z+.15*h),p2=P(xx,Y*.79,z+.15*h+hi),bottle=['#5c8480','#b19164','#bfc7c3','#6e6862'][(l+i+3+j)%4];
          line(p,p2,bottle,Math.max(.6,sc*.19*h/px));line(p2,P(xx,Y*.79,z+.35*h+hi),bottle,.65);
         }
       }
     }
     for(let i=0;i<=n;i++)box(-X+i*W/n,0,0,.085*h,Dp*.88,ht,bar?B:T);
     break;
   }
   case 'counter':case 'bar':{
     ht=2.96*h;box(0,0,0,W*.957,Dp*.81,ht-.24*h,k==='bar'?D:B);
     if(k==='bar')for(let i=1;i<Math.min(96,W*3);i++){
       const x=W*.957*(i/Math.min(96,W*3)-.5);line(P(x,Y*.81,.12*h),P(x,Y*.81,ht-.2*h),ink,.47);
     }
     box(0,0,ht-.24*h,W,Dp,.24*h,'#8395a4',highlight);
     if(k==='bar'){
       for(const j of [-1,1]){
         plane(j*W*.36,0,ht,W*.075,Dp*.53,D,highlight);
         plane(j*W*.36,0,ht,W*.066,Dp*.41,E,ink);
         const x=j*W*.084;plane(x,0,ht,W*.126,Dp*.62,B);
         for(let i=-4;i<=4;i++)line(P(x+W*i*.012,-Y*.48,ht),P(x+W*i*.012,Y*.48,ht),D,.85);
       }box(0,0,ht,.32*h,.6*h,.9*h,T);box(0,.17*h,ht+.9*h,1.5*h,.18*h,.12*h,L);
     }
     break;
   }
   case 'round':case 'table':case 'desk':{
     ht=2.6*h;
     if(!plan){tube(0,0,0,r*.48,h*.13,B);tube(0,0,0,r*.11,ht,T)}
     if(k==='round'){
       tube(0,0,ht-.19*h,r,.19*h,'#aca99f',highlight);
       if(!lite){tube(0,0,ht,.17*h,.52*h,'#efe5cb');glow(...P(0,0,ht+.53*h),r*sc*.92,'#fff1b995');plane(X*.44,Y*.2,ht,.39*r,.48*r,'#536777')}
     }else{
       box(0,0,ht-.22*h,W,Dp,.22*h,T);
       if(k==='desk'){box(0,-Y*.41,ht,W*.43,.27*h,1.26*h,D);plane(0,Y*.24,ht,W*.32,Dp*.23,B)}
     }break;
   }
   case 'chair':{
     const stool=/stool/i.test(o.label);ht=h*(stool?2.23:1.45);
     if(stool){if(!plan){tube(0,0,0,r*.87,.12*h,B);tube(0,0,.12*h,r*.14,ht,T);tube(0,0,h,r*.44,.04*h,T)}
       tube(0,0,ht-.18*h,r,.22*h,'#536b80',highlight);if(!lite)tube(0,0,ht+.03*h,r*.84,.05*h,D);
     }else{box(0,0,.28*h,W,Dp,ht,B);box(0,-.83*Y,ht,W,.28*Dp,1.58*h,D);
       for(let i of [-1,1])box(.88*i*X,0,ht,.22*X,Dp,.68*h,D);
     }break;
   }
   case 'sofa':case 'bed':{
     const bed=k==='bed';top(1.75,bed?T:B);ht=h*1.75;box(0,-.93*Y,0,W,.15*Dp,3*h,D);
     for(const j of [-1,1])box(.45*X*j,bed?-Y*.5:0,ht,X*.84,Y*(bed?.47:1.46),.44*h,bed?L:T);break;
   }
   case 'tree':case 'plant':{
     const z=k==='tree'?Math.min(13,r*1.7):2*h;ht=z*1.5;
     tube(0,0,0,r*.45,z*.58,D);
     if(lite)tube(0,0,z*.5,r,z*.5,'#395758');
     else for(let i=0;i<12;i++){const x=Math.cos(i*2.4)*r,y=Math.sin(i*2.4)*r,hh=z*(.88+i*.066);
       poly([P(0,0,z*.44),P(x*.77-y*.26,y*.77+x*.26,hh*.82),P(x,y,hh),P(x*.68+y*.3,y*.68-x*.3,hh*.93)],['#294949','#53766e','#3c605c'][i%3],'#80ada580',.4)}
     break;
   }
   case 'building':{
     ht=Math.min(tall*.77,Math.min(W,Dp)*.34);
     box(0,0,0,W,Dp,ht,'#485e73',highlight);
     const side=(u>=0?1:-1)*Y;
     const n=lim(Math.round(W/12),2,26);
     if(!lite){
       for(let i=0;i<n;i++){const x=(i+.5)*W/n-X,ww=W/n*.32;
         poly([P(x-ww,side),P(x-ww,side,ht*.66),P(x+ww,side,ht*.66),P(x+ww,side)],E,ink);
         line(P(x-ww,side,ht*.56),P(x+ww,side,ht*.56),'#ebcd95',1.2);
         line(P(x-ww,side,ht*.31),P(x+ww,side,ht*.31),ink,.6);
       }
     }
     box(0,0,ht,W*1.004,Dp*1.008,.5,'#687f90',highlight);stripe(ht+.5,Math.min(100,Math.round(W/2.9)));
     for(let i=0;i<Math.min(12,n);i++){const x=(i+.5)*W/Math.min(12,n)-X;box(x,-Y*.38,ht+.5,W/n*.42,Y*.22,ht*.13,T)}
     for(let j of [-1,1])box(j*X*.51,Y*.35,ht+.5,W*.32,Dp*.06,.24,D);
     break;
   }
   case 'column':tube(0,0,0,r,5*h,T);break;
   case 'car':top(2.7,T);box(0,0,h*2.7,W*.89,Dp*.66,1.5*h,E);box(0,-Y*.17,h*4.2,W*.84,Dp*.44,.35*h,T);break;
   case 'stairs':case 'conveyor':top(.4,B);stripe(.4*h,16,true,highlight);break;
   case 'sink':top(2.9,T);plane(0,0,2.9*h,.72*W,.73*Dp,B);tube(0,0,2.9*h,r*.1,.02,D);break;
   default:ht=k==='fridge'?6*h:3.3*h;top(ht/h,k==='crate'?R:B);stripe(ht,3,false);box(0,0,ht,.81*W,.82*Dp,.2*h,T);
   }
   if(sel){poly(rect(0,0,.04*h,W,Dp),'#50d7ff28','#58e5ff',1.6);for(const pt of rect(0,0,.04*h,W,Dp))glow(...pt,7*px,'#4edfffdd')}
   pick.push([id,rect(0,0,0,W,Dp),ht]);
 }
 for(const o of objects)if(['room','parking'].includes(o.o.kind))object(o);
 for(const o of objects)if(!['room','parking'].includes(o.o.kind))object(o);
 if(plan)for(const {o,pos,size} of labels)if(size>38*px)txt(o.label.slice(0,24),...pos,Math.min(px*13,size/(.6*Math.min(24,o.label.length))),'#dae8f3');
 for(let i=0;i<4;i++){const from=floorQuad[i];for(let delta of [1,3]){const to=floorQuad[(i+delta)%4];line(from,[from[0]+(to[0]-from[0])*.036,from[1]+(to[1]-from[1])*.036],highlight,1.5)}}
 if(v.geometryOnly)return {...cam,marks:[],pick};
 const palette=colors(m),n=m.pins.length;
 const buildings=objects.filter(({o})=>o.kind==='building');
 const anchors=m.pins.map(p=>point(p.x,p.y));
 let rad0=Math.min(W,H)*.026;
 if(n>16)rad0*=n>90?.52:.68;
 const unit=v.unit||px;rad0=lim(rad0,unit*7,unit*16);
 let min=rad0*2.35;
 if(n<170)for(let i=0;i<n;i++)for(let j=0;j<i;j++){const dist=Math.hypot(anchors[i][0]-anchors[j][0],anchors[i][1]-anchors[j][1]);if(dist>.2)min=Math.min(min,dist)}
 const rr=Math.max(unit*4.8,Math.min(rad0,min/2.15)),marks=[];
 for(let i=0;i<n;i++){
   const pin=m.pins[i],active=v.pin===i;
   if(v.group&&v.group!==pin.group)continue;
   const [xo,yo]=anchors[i],color=palette.get(pin.type);
   const phase=v.reveal==null?1:lim((v.reveal-i/Math.max(n,1)*.68)/.29,0,1);
   if(!phase)continue;
   const r=rr*(active?1.22:1)*(.4+.6*phase);
   // Keep far-side exterior stations visibly outside the roof line in angled views.
   let raise=plan?0:r*(n>25?.38:.96),occluded=false;
   if(!plan)for(const {o} of buildings){
     const roof=Math.min(tall*.77,Math.min(o.w,o.d)*.34);
     const shift=roof*b/a,dx=pin.x+s*shift-o.x,dy=pin.y+c*shift-o.y;
     const an=o.angle*rad,cc=Math.cos(an),ss=Math.sin(an);
     if(Math.abs(dx*cc+dy*ss)<=o.w/2&&Math.abs(dy*cc-dx*ss)<=o.d/2){
       occluded=true;
       raise=Math.max(raise,(roof+.8)*b*sc+r*1.34);
     }
   }
   const dy=yo-raise;
   q.globalAlpha=phase;
   if(!lite||n<40){if(!occluded)glow(xo,yo,r*3.3,color+'6a');glow(xo,dy,r*2.32,color+'75')}
   if(occluded)line([xo,dy+r],[xo,dy+r*1.72],color,1.35);
   else if(!plan&&(n<28||raise>r)){
     q.beginPath();q.ellipse(xo,yo,r*1.03,r*.98*a,0,0,2*pi);q.fillStyle=color+'42';q.fill();q.lineWidth=.95*px;q.strokeStyle=color;q.stroke();
     line([xo,yo],[xo,dy],'#ffd1dd',1.1);
   }
   const circle=(R,col,edge,l)=>{q.beginPath();q.arc(xo,dy,R,0,2*pi);if(col){q.fillStyle=col;q.fill()}q.strokeStyle=edge;q.lineWidth=l;q.stroke()};
   if(active||v.theater)circle(r*1.52,null,color+'9c',px);
   if(v.theater&&n<26){circle(.82*r,color+'88','#ffeaef',px*1.05);circle(.29*r,'#ffffff','#ffffff',.1)}
   else{circle(r,dim(color,.83),'#ffeef5',Math.max(.55,Math.min(r*.095,px*1.25)));
     if(n<180||r>=7*unit||active)txt(String(i+1).padStart(2,'0'),xo,dy+.03*r,r*(i>=99?.9:1.12),'#ffffff')}
   marks.push({i,x:xo,y:dy,r,anchorY:yo});q.globalAlpha=1;
 }
 return {...cam,marks,pick};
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
root.MapScene={draw,lens,render,colors,kinds};
})(globalThis);
