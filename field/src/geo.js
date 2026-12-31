/* The map of Opportunity Radar. Tiles and symbols are painted on one canvas, so a finger moves a picture and not a page
   full of elements. Above it lies one clear button for every symbol: something to tap, to reach with the keyboard and to
   hear with a screen reader. Nothing runs while nothing moves. */
window.Geo=(()=>{
 'use strict';
 const RAD=Math.PI/180,lim=(n,a,b)=>Math.min(b,Math.max(a,n)),FURTHEST=3,NEAREST=17.4;
 const point=(lat,lon)=>({u:(lon+180)/360,v:.5-Math.asinh(Math.tan(lat*RAD))/(2*Math.PI)});
 const latOf=v=>Math.atan(Math.sinh(Math.PI*(1-2*v)))/RAD,lonOf=u=>u*360-180;
 const usable=o=>!!o&&Number.isFinite(o.lat)&&Math.abs(o.lat)<=85.05&&Number.isFinite(o.lon)&&Math.abs(o.lon)<=180&&(o.lat!==0||o.lon!==0);
 const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const MAC=/^(?:Mac|iP)/.test(navigator.platform||'');
 // How far a finger may slip and still be a tap, and how many pixels two symbols need between them.
 const SLACK={touch:9,pen:5,mouse:3},ROOM=z=>z>=15.3?0:z>=13.6?17:27,ALIKE=11;
 const css=`
.psGeo{position:absolute;inset:0;overflow:hidden;isolation:isolate;contain:strict;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:grab;background:#0a0d12;color:#edf2f8;font:500 12px/1.35 Inter,system-ui,sans-serif}
.psGeo.held{cursor:grabbing}.psGeo:focus-visible{outline:2px solid #fff;outline-offset:-3px}
.psGeoCanvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.psGeoPins{position:absolute;inset:0;transform-origin:0 0;pointer-events:none}
.psGeo .psGeoPin{position:absolute;left:0;top:0;width:36px;height:36px;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:50%;background:none;box-shadow:none;pointer-events:auto;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}
.psGeo .psGeoPin:hover{background:none}.psGeo .psGeoPin:focus-visible{outline:2px solid #fff;outline-offset:1px}
.psGeoCtrls{position:absolute;right:14px;bottom:calc(var(--low,0px) + 44px);display:grid;gap:1px;border-radius:11px;overflow:hidden;background:#ffffff1c;border:1px solid #ffffff1c}
.psGeo .psGeoCtl{display:grid;place-items:center;width:40px;height:40px;min-height:0;padding:0;border:0;border-radius:0;background:#0f141bf2;color:#dfe6ee;cursor:pointer}
.psGeo .psGeoCtl:not(:disabled):hover{background:#1c2430;color:#fff}.psGeo .psGeoCtl:disabled{color:#596474;opacity:1;cursor:default}.psGeo .psGeoCtl:focus-visible{outline:2px solid #fff;outline-offset:-3px}
.psGeoFoot{position:absolute;right:14px;bottom:calc(var(--low,0px) + var(--foot,0px) + 10px);display:flex;align-items:center;gap:12px;max-width:calc(100% - 28px);white-space:nowrap;color:#aab6c4;font-size:11px}
.psGeoFoot a{color:inherit;text-decoration:none;text-shadow:0 1px 3px #000}.psGeoFoot a:hover{color:#fff;text-decoration:underline}.psGeoFoot a:focus-visible{outline:2px solid #fff;outline-offset:2px}
.psGeo.tight .psGeoRead{display:none}
.psGeoRead{font:500 10.5px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:#8d9bab;text-shadow:0 1px 3px #000}
.psGeoScale{display:block;height:5px;border:1px solid #aab6c4;border-top:0;font:500 10px/1 Inter,system-ui,sans-serif;text-align:center;position:relative}@media(max-width:359px){.psGeoScale{display:none}}.psGeoScale span{position:absolute;left:0;right:0;bottom:4px;text-shadow:0 1px 3px #000}
.psGeoState{position:absolute;left:16px;top:calc(var(--top,0px) - 6px);max-width:calc(100% - 32px);padding:5px 10px;border-radius:8px;background:#0d1117f2;border:1px solid #ffb32e66;color:#ffcf8a;font-size:12px}.psGeoState:empty{display:none}
.psGeoEmpty{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:8px;padding:24px;text-align:center;cursor:auto;background:linear-gradient(#ffffff0a 1px,transparent 1px) 0 0/44px 44px,linear-gradient(90deg,#ffffff0a 1px,transparent 1px) 0 0/44px 44px}
.psGeoEmpty strong{font-size:17px;letter-spacing:-.02em}.psGeoEmpty span{max-width:330px;color:#aab6c4;font-size:14px;line-height:1.5}
@media(pointer:coarse){.psGeo .psGeoPin,.psGeo .psGeoCtl{width:44px;height:44px}}`;
 const icon=d=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="'+d+'"/></svg>';

 function mount(el,{items=[],selected,onSelect,onGroup,pad={},start,label}={}){
  if(!document.getElementById('psGeoCss'))document.head.append(Object.assign(document.createElement('style'),{id:'psGeoCss',textContent:css}));
  const make=(tag,cls,into,text)=>{const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;into.append(n);return n};
  const root=make('div','psGeo',el);root.tabIndex=0;root.setAttribute('role','region');
  root.setAttribute('aria-label',(label||'Map with approximate locations')+'. Arrow keys move it, plus and minus zoom, Home shows everything.');
  const canvas=make('canvas','psGeoCanvas',root),g=canvas.getContext('2d',{alpha:false}),pins=make('div','psGeoPins',root);
  const controls=make('div','psGeoCtrls',root),foot=make('div','psGeoFoot',root);
  const control=(name,d,run)=>{const b=make('button','psGeoCtl',controls);b.type='button';b.title=name;b.setAttribute('aria-label',name);b.innerHTML=icon(d);b.onclick=run;return b};
  const plus=control('Zoom in','M12 5v14M5 12h14',()=>zoom(1)),minus=control('Zoom out','M5 12h14',()=>zoom(-1));
  control('Show all locations','M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',()=>fit(true));
  // At the top, under the page's own controls. Everything lower down may have a card or a sheet in front of it.
  const state=make('div','psGeoState',root);state.setAttribute('role','status');
  const read=make('span','psGeoRead',foot),scale=make('span','psGeoScale',foot),mile=make('span','',scale);
  const credit=make('a','psGeoCredit',foot,'USGS The National Map');credit.href=Tiles.credit('topo');credit.target='_blank';credit.rel='noopener noreferrer';credit.referrerPolicy='no-referrer';

  let pts=[],nodes=[],active=selected??null,over=null,W=0,H=0,dpr=1,frame=0,last=0,gone=false,empty=null,arranged=null,dressed=null,fitted=false,touched=false,shown=false;
  let inset={t:0,r:0,b:0,l:0,...pad};
  const now={x:.5,y:.5,z:11},buttons=new Map();
  let flight=null,swing=null,coast=null;
  const size=(z=now.z)=>256*2**z,screen=(u,v)=>[(u-now.x)*size()+W/2,(v-now.y)*size()+H/2],at=(x,y)=>({u:now.x+(x-W/2)/size(),v:now.y+(y-H/2)/size()});
  const wake=()=>{if(!frame&&!gone){last=0;frame=requestAnimationFrame(tick)}};

  // ───────── What is on it ─────────
  function take(list){
   items=list||[];
   pts=items.filter(usable).map(o=>{
    const rank=o.rank??(window.Domain&&o.value!=null?Domain.scored(o):0);
    return {o,id:o.id,...point(o.lat,o.lon),kind:o.kind==='report'?'report':'lead',rank,band:o.band||(rank>=85?'hot':rank>=70?'warm':'cool')};
   });
   if(!pts.length&&!empty){
    empty=make('div','psGeoEmpty',root);
    make('strong','',empty,items.length?'No mapped address':'No locations to show');
    make('span','',empty,items.length?'These records have no confirmed position. They stay in the list.':'Run a scan or change the filters to see locations.');
   }else if(pts.length&&empty){empty.remove();empty=null}
   arranged=null;
  }
  /** Which symbols stand alone, which go together, and what gets a name. Worked out for one zoom and kept until it changes. */
  function arrange(){
   const S=size(),room=ROOM(now.z),before=new Map(nodes.flatMap(n=>n.items.map(p=>[p.id,n])));
   const order=[...pts].sort((a,b)=>(b.id===active)-(a.id===active)||b.rank-a.rank||(a.id<b.id?-1:1));
   const apart=(m,n)=>Math.hypot((n.u-m.u)*S+n.dx-m.dx,(n.v-m.v)*S+n.dy-m.dy),wide=n=>n.items.length>1?Marks.radius(n.items.length)+(n.kind==='report'?3:1):8;
   let made=[];
   for(const p of order){
    const near=room&&p.id!==active&&made.find(n=>n.kind===p.kind&&!n.alone&&Math.hypot((n.u-p.u)*S,(n.v-p.v)*S)<room);
    if(near)near.items.push(p);else made.push({kind:p.kind,u:p.u,v:p.v,items:[p],alone:p.id===active,dx:0,dy:0});
   }
   // A group that has grown into its neighbor takes it in.
   for(let again=!!room;again;){
    again=false;
    for(const n of made)for(const m of made)if(!again&&n!==m&&n.kind===m.kind&&!n.alone&&!m.alone&&n.items.length>=m.items.length&&n.items.length>1&&apart(n,m)<wide(n)+wide(m)){n.items.push(...m.items);n.items.sort((a,b)=>b.rank-a.rank);made=made.filter(k=>k!==m);again=true}
   }
   if(now.z<13.6){
    // From far away they only make room for each other, first for the one that is chosen. The offset is smaller than what a position is off anyway.
    const firm=made.filter(n=>n.alone);
    for(const n of [...made.filter(n=>n.kind!=='report'),...made.filter(n=>n.kind==='report')])if(!firm.includes(n)){
     for(let i=0;i<3;i++)for(const m of firm){const d=apart(m,n),need=(m.alone?21:wide(m))+wide(n)-1;if(d<need){const x=(n.u-m.u)*S+n.dx-m.dx||.5,y=(n.v-m.v)*S+n.dy-m.dy||1,k=(need-d)/(d||1);n.dx+=x*k;n.dy+=y*k}}
     firm.push(n);
    }
   }else{
    // Several at the very same spot fan out around it. The one that is chosen stays where it is.
    const seen=new Set();
    for(const n of made){
     if(seen.has(n))continue;
     const same=made.filter(m=>!seen.has(m)&&Math.hypot((m.u-n.u)*S,(m.v-n.v)*S)<ALIKE);same.forEach(m=>seen.add(m));
     if(same.length<2)continue;
     const keep=same.find(m=>m.alone),ring=same.filter(m=>m!==keep),r=keep?27:Math.max(15,ring.length*6);
     ring.forEach((m,i)=>{const a=-Math.PI/2+(keep?.6:0)+i*2*Math.PI/ring.length;m.dx=Math.cos(a)*r;m.dy=Math.sin(a)*r;m.tied=true});
    }
   }
   const t=performance.now();
   for(const n of made){
    const top=n.items[0],many=n.items.length>1;
    n.key=(many?'g':'p')+n.kind+top.id;n.top=top;
    n.look=many?{kind:n.kind,n:n.items.length,hot:0,warm:0,cool:0}:{kind:n.kind,band:top.band,approx:!!top.o.approx,saved:!!top.o.saved,fresh:!!top.o.fresh};
    if(many)for(const p of n.items)n.look[p.band]++;
    // It grows out of, or runs into, the group it was part of.
    const old=before.get(top.id);
    if(old&&(old.key!==n.key||old.dx!==n.dx||old.dy!==n.dy)&&!still()){n.from={u:old.u,v:old.v,dx:old.dx,dy:old.dy};n.born=t}
   }
   nodes=made.sort((a,b)=>(a.alone-b.alone)||(a.top.rank-b.top.rank)||a.v-b.v);
   names();arranged=now.z;dressed=null;
  }
  const spot=(n,t)=>{
   let {u,v,dx,dy}=n;
   if(n.from){const k=lim((t-n.born)/240,0,1),e=1-(1-k)**3,f=n.from;if(k>=1)n.from=null;else{u=f.u+(u-f.u)*e;v=f.v+(v-f.v)*e;dx=f.dx+(dx-f.dx)*e;dy=f.dy+(dy-f.dy)*e}}
   const [x,y]=screen(u,v);return [x+dx,y+dy];
  };
  /** Names beside the symbols, as long as there is room for them. */
  function names(){
   const singles=nodes.filter(n=>n.items.length===1).sort((a,b)=>(b.alone-a.alone)||b.top.rank-a.top.rank),taken=[];
   taken.push([W-(W<960?210:330),H-inset.b-(W<700?30:0),W,H,null]);
   const key=W<700?H-inset.b-58:H;if(W<700)taken.push([0,key,186,H-inset.b,null]);
   for(const n of nodes){n.name=null;const [x,y]=spot({...n,from:null}),r=n.items.length>1?19:11;taken.push([x-r,y-r,x+r,y+r,n])}
   // From far away only the chosen one has a name. More of them would compete with it.
   const far=W<700?now.z<13||nodes.length>9:now.z<12.4&&nodes.length>14;
   if(far&&!singles.some(n=>n.alone))return;
   let left=W<700?6:20;
   for(const n of singles){
    if(!left||far&&!n.alone)break;
    const text=n.top.o.name||n.top.o.address;if(!text)continue;
    const w=Math.min(word(text,n.alone).css,220),[x,y]=spot({...n,from:null}),r=n.alone?24:14;
    if(x<-40||y<-20||x>W+40||y>H+20)continue;
    for(const [a,b] of [[x+r,y-9],[x-r-w,y-9],[x-w/2,y+r-2],[x-w/2,y-r-16]]){
     if(a<inset.l+4||a+w>W-inset.r-4)if(!n.alone)continue;
     if(taken.some(q=>q[4]!==n&&a<q[2]&&a+w>q[0]&&b<q[3]&&b+18>q[1]))continue;
     n.name={text,dx:a-x,dy:b-y};taken.push([a,b,a+w,b+18,null]);left--;break;
    }
    // The chosen one has its name in any case, over other symbols if need be, but not under the key.
    if(n.alone&&!n.name){const a=lim(x-w/2,inset.l+4,Math.max(inset.l+4,W-inset.r-w-4));n.name={text,dx:a-x,dy:y+r+16>key?-r-16:r-2}}
   }
  }
  const words=new Map();
  function word(text,strong){
   const key=(strong?'!':'')+text+'@'+dpr;let s=words.get(key);
   if(!s){
    if(words.size>260)words.clear();
    const font=(strong?'600 12.5px':'500 11.5px')+' Inter,system-ui,sans-serif';
    g.font=font;let shown=text;while(shown.length>4&&g.measureText(shown).width>198)shown=shown.slice(0,-2);
    if(shown!==text)shown=shown.trimEnd()+'…';
    const w=Math.ceil(g.measureText(shown).width)+(strong?18:8);
    s=document.createElement('canvas');s.width=Math.ceil(w*dpr);s.height=Math.ceil(24*dpr);s.css=s.width/dpr;
    const c=s.getContext('2d');c.scale(dpr,dpr);c.font=font;c.textBaseline='middle';
    if(strong){c.beginPath();c.roundRect?.(.5,1.5,w-1,21,6);c.fillStyle='#0b0f15f2';c.fill();c.lineWidth=1;c.strokeStyle='#ffffff30';c.stroke()}
    else{c.lineWidth=3.2;c.lineJoin='round';c.strokeStyle='#080b10e0';c.strokeText(shown,4,12.5)}
    c.fillStyle=strong?'#fff':'#d5dee9';c.fillText(shown,strong?9:4,12.5);words.set(key,s);
   }
   return s;
  }

  // ───────── Painting ─────────
  function ground(quiet){
   const L=lim(Math.round(now.z+(dpr>1.4?.35:0)),0,Tiles.DEEPEST),n=2**L,S=256*2**(now.z-L),left=now.x*n-W/2/S,top=now.y*n-H/2/S;
   const snap=v=>Math.round(v*dpr)/dpr,seen={};
   for(let row=Math.max(0,Math.floor(top));row<Math.min(n,top+H/S);row++)for(let col=Math.floor(left);col<left+W/S;col++){
    const x=snap((col-left)*S),y=snap((row-top)*S),w=snap((col+1-left)*S)-x,h=snap((row+1-top)*S)-y;
    const how=Tiles.draw('topo',L,row,col,(picture,sx,sy,part,alpha)=>{g.globalAlpha=alpha;g.drawImage(picture,sx,sy,part,part,x,y,w,h)},quiet);
    seen[how]=(seen[how]||0)+1;
   }
   g.globalAlpha=1;return seen;
  }
  function grid(){
   // Thin crosses at round coordinates. Without a map they are all there is to tell where one is.
   const step=360/2**Math.round(now.z+1.6),S=size();
   g.strokeStyle='#ffffff1f';g.lineWidth=1;g.beginPath();
   const west=lonOf(now.x-W/2/S),east=lonOf(now.x+W/2/S),south=latOf(now.y+H/2/S),north=latOf(now.y-H/2/S);
   for(let lon=Math.ceil(west/step)*step;lon<east;lon+=step)for(let lat=Math.ceil(south/step)*step;lat<north;lat+=step){
    const p=point(lat,lon),[x,y]=screen(p.u,p.v).map(v=>Math.round(v)+.5);
    g.moveTo(x-4,y);g.lineTo(x+4,y);g.moveTo(x,y-4);g.lineTo(x,y+4);
   }
   g.stroke();
  }
  function paint(t){
   g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#0a0d12';g.fillRect(0,0,W,H);
   // The first picture is simply there. Later ones come in softly over what they replace.
   const seen=ground(still()||!shown);grid();if(!seen.loading&&!seen['enlarged-loading'])shown=true;
   let busy=!!seen.fading;
   for(const n of nodes){
    const [x,y]=spot(n,t);if(n.from)busy=true;
    n.x=x;n.y=y;if(x<-60||y<-60||x>W+60||y>H+60)continue;
    if(n.tied){const [a,b]=screen(n.u,n.v);g.strokeStyle='#ffffff66';g.lineWidth=1;g.beginPath();g.moveTo(a,b);g.lineTo(x,y);g.stroke();g.beginPath();g.arc(a,b,1.8,0,7);g.fillStyle='#fff';g.fill()}
    Marks.put(g,x,y,n===over?{...n.look,over:true}:n.look,dpr);
    if(n.alone)Marks.brackets(g,x,y);
   }
   for(const n of nodes)if(n.name&&n!==over){const s=word(n.name.text,n.alone);g.drawImage(s,n.x+n.name.dx,n.y+n.name.dy-3,s.css,s.height/dpr)}
   if(over&&!over.alone&&over.x!=null){
    const s=word(over.items.length>1?over.items.length+(over.kind==='report'?' places with reports':' opportunities'):over.top.o.name||over.top.o.address||'Location',true);
    g.drawImage(s,lim(over.x-s.css/2,4,Math.max(4,W-s.css-4)),over.y>70?over.y-(over.items.length>1?46:40):over.y+18,s.css,s.height/dpr);
   }
   tell(seen);
   return busy;
  }
  let said=0;
  function tell(seen){
   plus.disabled=now.z>=NEAREST-.01;minus.disabled=now.z<=FURTHEST+.01;
   read.textContent=Math.abs(latOf(now.y)).toFixed(3)+'°'+(now.y>.5?'S':'N')+' '+Math.abs(lonOf(now.x)).toFixed(3)+'°'+(now.x<.5?'W':'E');
   // Feet up close, miles from further away.
   const foot=156543.03392*Math.cos(latOf(now.y)*RAD)/2**now.z/.3048,most=92*foot,unit=most>2640?5280:1,k=10**Math.floor(Math.log10(most/unit)),nice=[5,2,1].find(i=>i*k*unit<=most)*k;
   scale.style.width=Math.round(nice*unit/foot)+'px';mile.textContent=nice.toLocaleString('en-US')+(unit>1?' mi':' ft');
   const good=(seen.ok||0)+(seen.fading||0),stand=(seen.enlarged||0),none=seen.missing||0,wait=(seen.loading||0)+(seen['enlarged-loading']||0);
   canvas.toggleAttribute('data-ready',good+stand>0&&!seen.loading);canvas.dataset.zoom=now.z.toFixed(2);
   const text=!good&&!stand&&none&&!wait?'Map pictures unavailable':none?'Some map pictures unavailable':stand&&!wait?'Enlarged map':'';
   if(text!==state.textContent&&performance.now()-said>400){state.textContent=text;said=performance.now()}
  }
  /** The buttons follow the picture. While it moves they are carried along together, afterwards each is put in its place. */
  function dress(whole){
   if(!whole&&dressed){
    const k=size()/size(dressed.z);
    pins.style.transform='translate('+(W/2-W/2*k+(dressed.x-now.x)*size())+'px,'+(H/2-H/2*k+(dressed.y-now.y)*size())+'px) scale('+k+')';return;
   }
   const want=new Set();pins.style.transform='';dressed={...now};
   const first=nodes.find(n=>n.alone)||nodes.at(-1);
   for(const n of nodes){
    want.add(n.key);let b=buttons.get(n.key);
    if(!b){
     b=make('button','psGeoPin',pins);b.type='button';buttons.set(n.key,b);
     b.onpointerenter=e=>{if(e.pointerType==='mouse'&&!held.size)hover(b.node)};b.onpointerleave=()=>hover(null);
     b.onfocus=()=>{if(b.matches(':focus-visible')){hover(b.node);inside(b.node)}};b.onblur=()=>hover(null);
     b.onclick=e=>press(e.detail?nearest(e)||b.node:b.node);
    }
    b.node=n;const o=n.top.o,[x,y]=spot({...n,from:null}),many=n.items.length>1;
    b.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) translate(-50%,-50%)';b.style.zIndex=n.alone?2:many?0:1;
    b.setAttribute('aria-label',many?n.items.length+(n.kind==='report'?' places with agency reports':' opportunities')+' around '+(o.name||o.address)+'. Show them closer':[o.name,o.address,o.says,o.approx?'approximate position':''].filter(Boolean).join(' · ')||'Location');
    if(many)b.removeAttribute('aria-pressed');else b.setAttribute('aria-pressed',String(!!n.alone));
    b.dataset.uid=o.id;b.tabIndex=n===first?0:-1;
   }
   for(const [key,b] of buttons)if(!want.has(key)){b.remove();buttons.delete(key)}
  }
  function hover(n){if(over!==n){over=n;wake()}}
  function nearest(e){
   const r=root.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
   return nodes.map(n=>[Math.hypot((n.x??1e4)-x,(n.y??1e4)-y),n]).sort((a,b)=>a[0]-b[0]).find(p=>p[0]<30)?.[1];
  }

  // ───────── Moving ─────────
  const inner=()=>({x:(inset.l+W-inset.r)/2,y:(inset.t+H-inset.b)/2,w:Math.max(60,W-inset.l-inset.r),h:Math.max(60,H-inset.t-inset.b)});
  /** Where the camera has to be to show these places in the part of the map that nothing covers. */
  function around(list,closest=15){
   const us=list.map(p=>p.u),vs=list.map(p=>p.v),a=Math.min(...us),b=Math.max(...us),c=Math.min(...vs),d=Math.max(...vs),box=inner();
   const z=lim(Math.min(Math.log2(Math.max(40,box.w-56)/(256*Math.max(b-a,1e-9))),Math.log2(Math.max(40,box.h-56)/(256*Math.max(d-c,1e-9)))),FURTHEST,closest),S=256*2**z;
   return {x:(a+b)/2-(box.x-W/2)/S,y:(c+d)/2-(box.y-H/2)/S,z};
  }
  function go(to,ms=460){
   coast=swing=null;
   if(still()||!W){Object.assign(now,to);flight=null;arranged=null;wake();return}
   flight={from:{...now},to,ms,t:0};wake();
  }
  function fit(soft){if(pts.length&&W){touched=false;const to=around(pts,pts.length===1?14.2:15);soft?go(to,520):(Object.assign(now,to),flight=null,arranged=null,wake())}}
  function zoom(by,x=inner().x,y=inner().y){
   touched=true;flight=coast=null;const goal=lim((swing?.goal??now.z)+by,FURTHEST,NEAREST),p=at(x,y);
   if(still()){now.z=goal;hold({...p,x,y});arranged=null}else swing={goal,...p,x,y};
   wake();
  }
  function hold(h){const S=size();now.x=h.u-(h.x-W/2)/S;now.y=h.v-(h.y-H/2)/S}
  function move(dx,dy){const S=size();now.x=lim(now.x-dx/S,0,1);now.y=lim(now.y-dy/S,0,1);if(swing){swing.x+=dx;swing.y+=dy}touched=true}
  function pinch(from,to,by){const p=at(from.x,from.y);now.z=lim(now.z+Math.log2(by),FURTHEST,NEAREST);hold({...p,x:to.x,y:to.y});touched=true;swing=flight=null}
  /** Brings a place into the part of the map that can be seen, without changing how close it is. */
  function inside(n,near){
   const box=inner(),[x,y]=screen(n.u,n.v),mx=Math.min(54,box.w/4),my=Math.min(54,box.h/4);
   const out=x<inset.l+mx||x>W-inset.r-mx||y<inset.t+my||y>H-inset.b-my;
   const z=near?Math.max(now.z,near):now.z;if(!out&&z===now.z)return;
   const S=256*2**z;go({x:n.u-(box.x-W/2)/S,y:n.v-(box.y-H/2)/S,z},420);
  }
  function step(ms){
   let moving=false;
   if(flight){
    const f=flight;f.t=Math.min(1,f.t+ms/f.ms);const e=f.t<.5?4*f.t**3:1-(-2*f.t+2)**3/2,dz=f.to.z-f.from.z;
    now.z=f.from.z+dz*e;
    // Closing in on a fixed point of the screen, as if the map came towards one.
    const k=Math.abs(dz)<.01?e:(1-2**(-dz*e))/(1-2**-dz);
    now.x=f.from.x+(f.to.x-f.from.x)*k;now.y=f.from.y+(f.to.y-f.from.y)*k;
    if(f.t>=1)flight=null;moving=true;
   }
   if(swing){
    const left=Math.exp(-ms*.0135);now.z=swing.goal+(now.z-swing.goal)*left;
    if(Math.abs(now.z-swing.goal)<.004)now.z=swing.goal;hold(swing);if(now.z===swing.goal)swing=null;moving=true;
   }
   if(coast){
    const c=coast,left=Math.exp(-ms/310);move(c.x*ms,c.y*ms);c.x*=left;c.y*=left;
    if(Math.hypot(c.x,c.y)<.018)coast=null;moving=true;
   }
   return moving;
  }
  // A device that can't keep up gets a coarser picture while it moves, and the sharp one as soon as it rests.
  let full=1,quick=9,pace=16;
  function density(want){if(want===dpr)return;dpr=want;canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr)}
  function tick(t){
   // Without a place there is no area to ask for a picture of.
   frame=0;if(gone||!W||!H||empty)return;
   const gap=last?t-last:16,ms=Math.min(50,gap);last=t;
   const used=apply(),moving=step(ms)||used||held.size>0;
   if(moving&&(used||flight||swing||coast)){
    pace+=(Math.min(120,gap)-pace)*.16;
    if(pace>25&&Math.min(full,quick)>1){quick=Math.max(1,Math.min(full,quick)-(pace>40?1:.5));pace=16}
   }
   density(moving?Math.min(full,quick):full);
   if(arranged===null||Math.abs(arranged-now.z)>(moving?.42:.02))arrange();
   const busy=paint(performance.now());
   dress(!moving);
   if((moving&&(flight||swing||coast||fresh))||busy){frame=requestAnimationFrame(tick)}
  }

  // ───────── Fingers, mouse, trackpad, wheel, keys ─────────
  const held=new Map(),place=e=>{const r=root.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top,type:e.pointerType||'mouse'}};
  const far=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y),middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  let drag=null,fresh=false,wheel=null,dragged=false,tapped=null;
  const own=e=>!e.target.closest('.psGeoCtrls,.psGeoFoot');
  root.addEventListener('pointerdown',e=>{
   if(e.button!==0||held.size>1||!own(e))return;
   const p=place(e);flight=swing=coast=null;held.set(e.pointerId,p);hover(null);
   if(held.size===2){const [a,b]=[...held.values()];drag={two:true,a:{...a},b:{...b}};dragged=true}
   else{drag={id:e.pointerId,from:{...p},last:{...p},moved:false,track:[[e.timeStamp,p.x,p.y]]};dragged=false}
  });
  root.addEventListener('pointermove',e=>{
   const p=held.get(e.pointerId);if(!p)return;
   Object.assign(p,place(e));fresh=true;
   if(drag?.id===e.pointerId){
    drag.track.push([e.timeStamp,p.x,p.y]);while(drag.track.length>2&&e.timeStamp-drag.track[0][0]>90)drag.track.shift();
    // Only a real movement takes the pointer. Before that it may still become a tap on a symbol.
    if(!drag.moved&&far(p,drag.from)>=SLACK[p.type])try{root.setPointerCapture(e.pointerId)}catch{}
   }
   wake();
  });
  /** Everything since the last picture, once. */
  function apply(){
   let used=false;
   if(wheel){const w=wheel;wheel=null;if(w.x||w.y)move(w.x,w.y);if(w.by!==1)pinch(w.at,w.at,w.by);used=true}
   if(!fresh||!drag)return used;
   fresh=false;
   if(drag.two){
    if(held.size<2)return used;
    const [p,q]=[...held.values()],{a,b}=drag;pinch(middle(a,b),middle(p,q),(far(p,q)||1)/(far(a,b)||1));drag.a={...p};drag.b={...q};return true;
   }
   const p=held.get(drag.id);if(!p)return used;
   if(!drag.moved){
    const d=far(p,drag.from),slack=SLACK[p.type];if(d<slack)return used;
    // It starts where the slack ends, so the map doesn't jump.
    drag.moved=dragged=true;drag.last={x:drag.from.x+(p.x-drag.from.x)*slack/d,y:drag.from.y+(p.y-drag.from.y)*slack/d};root.classList.add('held');
   }
   move(p.x-drag.last.x,p.y-drag.last.y);drag.last={...p};return true;
  }
  function release(e,lost){
   if(!held.has(e.pointerId))return;
   if(!lost)apply();
   held.delete(e.pointerId);const was=drag;
   if(was?.two){const rest=[...held][0];drag=rest?{id:rest[0],from:{...rest[1]},last:{...rest[1]},moved:true,track:[]}:null;arranged=null;wake();return}
   if(was?.id!==e.pointerId)return;
   drag=null;root.classList.remove('held');
   if(was.moved&&!lost&&!still()){
    const a=was.track[0],b=was.track.at(-1),ms=b&&a?b[0]-a[0]:0;
    if(ms>12&&e.timeStamp-b[0]<55){coast={x:(b[1]-a[1])/ms,y:(b[2]-a[2])/ms};const v=Math.hypot(coast.x,coast.y);if(v>3.4){coast.x*=3.4/v;coast.y*=3.4/v}}
   }else if(!was.moved&&!e.target.closest('.psGeoPin')){
    // Two quick taps on the map itself come closer.
    if(tapped&&e.timeStamp-tapped.t<320&&far(tapped,was.from)<30){zoom(1,was.from.x,was.from.y);tapped=null}else tapped={...was.from,t:e.timeStamp};
   }
   dressed=dressed&&was.moved?dressed:null;wake();
  }
  root.addEventListener('pointerup',e=>release(e,false));
  root.addEventListener('pointercancel',e=>release(e,true));
  root.addEventListener('lostpointercapture',e=>release(e,true));
  root.addEventListener('click',e=>{if(dragged&&e.detail&&own(e)){e.stopPropagation();e.preventDefault()}},true);
  root.addEventListener('contextmenu',e=>{if(own(e))e.preventDefault()});
  // Without this the browser takes a quick flick for one of its own, and the next tap only ends that.
  root.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
  let lately=-1e4,clicks=false;
  /** A wheel turns in clicks of a fixed size. A trackpad sends many small steps. The first one decides for the whole movement. */
  function turns(e){
   if(e.timeStamp-lately>250){const n=Math.abs(e.wheelDeltaY||0);clicks=e.deltaMode!==0||(!e.deltaX&&n>0&&(MAC?n%12===0&&e.deltaY*4%1!==0:n%120===0))}
   lately=e.timeStamp;return clicks;
  }
  root.addEventListener('wheel',e=>{
   e.preventDefault();if(held.size)return;
   const p=place(e),k=e.deltaMode===1?16:e.deltaMode===2?H:1,dx=e.deltaX*k,dy=e.deltaY*k,wheels=turns(e);
   flight=coast=null;
   if(wheels){touched=true;const goal=lim((swing?.goal??now.z)-lim(dy,-160,160)*.0042,FURTHEST,NEAREST);if(still()){pinch(p,p,2**(goal-now.z))}else swing={goal,...at(p.x,p.y),x:p.x,y:p.y};wake();return}
   swing=null;wheel??={x:0,y:0,by:1};wheel.at=p;
   if(e.ctrlKey||e.metaKey)wheel.by*=Math.exp(-lim(dy,-60,60)*.0105);else{wheel.x-=dx;wheel.y-=dy}
   wake();
  },{passive:false});
  // Safari tells about a pinch on a trackpad in its own way. On glass the fingers themselves already say it.
  let squeeze=1;
  root.addEventListener('gesturestart',e=>{e.preventDefault();squeeze=1});
  root.addEventListener('gesturechange',e=>{e.preventDefault();if(held.size)return;wheel??={x:0,y:0,by:1};wheel.at=place(e);wheel.by*=e.scale/squeeze;squeeze=e.scale;wake()});
  root.addEventListener('gestureend',e=>e.preventDefault());
  root.addEventListener('keydown',e=>{
   if(e.metaKey||e.ctrlKey||e.altKey)return;
   const way={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key],pin=e.target.closest?.('.psGeoPin');
   if(way&&pin){
    // From symbol to symbol, in the direction of the arrow.
    const from=pin.node,next=nodes.filter(n=>n!==from&&n.x!=null).map(n=>{const x=n.x-from.x,y=n.y-from.y,along=-(x*way[0]+y*way[1]),aside=Math.abs(x*way[1])+Math.abs(y*way[0]);return [along>2?along+aside*2.2:1e9,n]}).sort((a,b)=>a[0]-b[0])[0];
    if(next&&next[0]<1e9)buttons.get(next[1].key)?.focus({preventScroll:true});
   }else if(way){flight=coast=null;const by=still()?90:0;if(by){move(way[0]*by,way[1]*by);wake()}else go({x:now.x-way[0]*110/size(),y:now.y-way[1]*110/size(),z:now.z},220);touched=true}
   else if(e.key==='Home')fit(true);
   else if(e.key==='+'||e.key==='=')zoom(1);
   else if(e.key==='-')zoom(-1);
   else return;
   e.preventDefault();e.stopPropagation();
  });

  /** A tap on a symbol. A group comes closer until it opens. If it can't, because all are at one address, the list is offered. */
  function press(n){
   if(!n)return;
   if(n.items.length===1){choose(n.top.id);onSelect?.(n.top.id);return}
   const to=around(n.items,16.2);
   if(to.z<=now.z+.05||n.items.every(p=>Math.hypot(p.u-n.u,p.v-n.v)*256*2**16<ALIKE)){if(onGroup&&now.z>14)return onGroup(n.items.map(p=>p.o));go({...around(n.items,16.2),z:16.2});return}
   touched=true;go(to,480);
  }
  function choose(id,{fly=false}={}){
   const p=pts.find(q=>q.id===id);
   if(active!==id){active=id;arranged=null}
   if(p&&fly)inside(p);
   wake();
  }
  function measure(){
   const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
   const sharp=Math.min(3,window.devicePixelRatio||1);
   if(w===W&&h===H&&sharp===full)return;
   W=w;H=h;full=sharp;dpr=0;density(full);root.classList.toggle('tight',W<960);
   if(!fitted){fitted=true;if(start)Object.assign(now,start);else fit()}else if(!touched&&!start)fit();
   arranged=null;
   // The size of the canvas has just cleared it. Waiting for the next picture would show that.
   cancelAnimationFrame(frame);frame=0;tick(performance.now());
  }
  take(items);
  const watch=Tiles.watch(wake),observer=new ResizeObserver(measure);observer.observe(root);measure();
  document.fonts?.ready.then(()=>{words.clear();arranged=null;wake()});
  function dispose(){gone=true;cancelAnimationFrame(frame);watch();observer.disconnect();root.remove()}
  return Object.assign(dispose,{
   root,pins,choose,
   /** New results. The view only follows when asked to. */
   items(list,{selected:id=active,show=false}={}){active=id??null;take(list);if(show&&pts.length)go(around(pts,pts.length===1?14.2:15),520);wake()},
   /** What lies over the map at each side. low is what covers its whole width from below, foot what only the last line has to clear. */
   pad({low=0,foot=0,...p}){root.style.setProperty('--low',low+'px');root.style.setProperty('--foot',foot+'px');if(p.t!=null)root.style.setProperty('--top',p.t+'px');const next={...inset,...p};if(JSON.stringify(next)===JSON.stringify(inset))return;inset=next;if(!touched&&!start&&fitted&&!flight)fit();else{arranged=null;wake()}},
   fit:()=>fit(true),view:()=>({...now}),mapped:()=>pts.length,settled:()=>!frame,closer:list=>go(around(list.filter(usable).map(o=>({...point(o.lat,o.lon)})),16),480)
  });
 }
 return {mount,point};
})();
