/* Orthographic survey viewer. Source rings stay flat. The orbit control only
   changes the camera and no inferred roofs, floors or site features are added. */
(() => {
'use strict';
const pi=Math.PI, rad=pi/180;
function ground(site) {
  const valid=rs=>(Array.isArray(rs)?rs:[]).filter(r=>Array.isArray(r)&&r.length>=3&&r.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90));
  const parcels=valid(site?.parcel), buildings=valid(site?.footprints);
  const anchor=parcels[0]?.[0]||buildings[0]?.[0];
  if(!anchor)return;
  // WGS84 local east/south plane, appropriate for a parcel-sized area.
  const [lon,lat]=anchor, m=1-0.00669437999014*Math.sin(lat*rad)**2;
  const px=6378137*Math.cos(lat*rad)*rad/Math.sqrt(m)/.3048, py=6335439.327*rad/Math.pow(m,1.5)/.3048;
  const project=r=>r.map(([x,y])=>[(x-lon)*px,(lat-y)*py]);
  const rings=[...parcels,...buildings].map(project);
  let length=0, theta=0;
  for(const ring of rings.slice(0,parcels.length||rings.length))ring.forEach(([x,y],i)=>{
    const [a,b]=ring[(i+1)%ring.length],d=Math.hypot(x-a,y-b);
    if(d>length){theta=Math.atan2(y-b,x-a);length=d;}
  });
  if(length<.01)return;
  const flat=rings.flat(), extent=points=>{
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
    for(const [a,b] of points){x=Math.min(x,a);y=Math.min(y,b);u=Math.max(u,a);v=Math.max(v,b);}
    return {w:u-x,h:v-y,x:(x+u)/2,y:(y+v)/2};
  };
  const bounds=angle=>{
    const c=Math.cos(angle),s=Math.sin(angle);
    return extent(flat.map(([x,y])=>[x*c-y*s,y*c+x*s]));
  };
  const primary=bounds(-theta);
  let yaw=-theta+(primary.h>primary.w?pi/2:0)-.36;
  yaw-=pi*Math.round(yaw/pi);
  return {bounds,yaw,parcel:rings.slice(0,parcels.length),building:rings.slice(parcels.length)};
}
function mount(el,site){
  const g=ground(site),wrap=document.createElement('div');
  wrap.className='psiCad';
  wrap.innerHTML=`<style>
    .psiCad{position:absolute;inset:0;isolation:isolate;overflow:hidden;border-radius:inherit;background:radial-gradient(ellipse at 52% 47%,#112838 0%,#08131e 55%,#040910 96%);color:#c3d7e8;font:500 12px/1.3 system-ui,sans-serif;user-select:none}
    .psiCad canvas{width:100%;height:100%;display:block;cursor:grab;touch-action:none;outline-offset:-3px}
    .psiCad canvas:active{cursor:grabbing}
    .psiCad .pcKeys,.psiCad .pcModes{position:absolute;display:flex;align-items:center;top:14px;gap:13px;z-index:1}
    .psiCad .pcKeys{left:16px;min-height:34px;pointer-events:none;text-shadow:0 1px 3px #000}
    .psiCad .pcKeys span{display:flex;align-items:center;gap:6px}
    .psiCad .pcKeys span:before{content:"";width:12px;height:2px;background:#ff674b;box-shadow:0 0 8px #f63b17aa}
    .psiCad .pcKeys span:last-child:before{height:8px;width:10px;border:1px solid #8de6ff;background:#286880;box-shadow:none}
    .psiCad .pcModes{right:14px;padding:3px;gap:2px;border-radius:9px;background:#060e17e0;border:1px solid #304556}
    .psiCad .pcModes button{appearance:none;display:block;padding:0 12px;min-width:48px;min-height:29px;border:0;border-radius:6px;font:600 12px system-ui;color:#abc3d8;background:none;box-shadow:none;cursor:pointer}
    .psiCad .pcModes button[aria-pressed=true]{background:#233848;color:#effbff}
    .psiCad .pcModes button:hover{color:#fff;background:#182c39}
    .psiCad .pcTip{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);color:#91a8b8;white-space:nowrap;pointer-events:none;font-size:11px}
    .psiCad.pcSmall .pcKeys{left:11px;top:10px;gap:8px;font-size:11px}
    .psiCad.pcSmall .pcModes{right:9px;top:8px}
    .psiCad.pcSmall .pcModes button{min-height:32px;padding:0 7px}
    .psiCad.pcSmall .pcTip{font-size:10px}
  </style><canvas tabindex="0" role="img" aria-label="Parcel plan. Drag or use arrow keys to orbit. Press Home to reset."></canvas><div class="pcKeys"><span>Parcel</span><span>Footprint</span></div><div class="pcModes"><button type="button" aria-pressed="true">Orbit</button><button type="button" aria-pressed="false" title="North up">Plan</button></div><div class="pcTip">Drag to orbit</div>`;
  el.replaceChildren(wrap);
  const canvas=wrap.querySelector('canvas'), ctx=canvas.getContext('2d');
  if(!g||!ctx){wrap.textContent='No usable site geometry available.';return ()=>wrap.remove();}
  const [parcelKey,buildingKey]=wrap.querySelectorAll('.pcKeys span'), [orbit,plan]=wrap.querySelectorAll('button');
  if(!g.parcel.length)parcelKey.style.display='none';
  if(!g.building.length)buildingKey.style.display='none';
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yaw=g.yaw,tilt=.83,target=yaw,pitch=tilt,raf=0,drag=null,dead=false;
  const nice=n=>{const k=10**Math.floor(Math.log10(n));return k*[1,2,5,10].find(i=>k*i>=n);};
  function render(){
    const w=wrap.clientWidth,h=wrap.clientHeight,small=w<490,dpr=Math.min(2,window.devicePixelRatio||1);
    if(!w||!h)return;
    wrap.classList.toggle('pcSmall',small);
    const W=Math.round(w*dpr),H=Math.round(h*dpr);
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
    const c=ctx,S=Math.sin(yaw),C=Math.cos(yaw),T=Math.cos(tilt);
    c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,w,h);
    const b=g.bounds(yaw),k=Math.min(Math.max(1,w-(small?42:80))/Math.max(.01,b.w),Math.max(1,h-116)/Math.max(.01,b.h*T));
    const x=w/2-b.x*k,y=h/2+4-b.y*k*T;
    const pt=(a,v)=>[x+k*(a*C-v*S), y+k*T*(a*S+v*C)];
    const line=(a,v,col,sw=.8)=>{c.beginPath();c.moveTo(...a);c.lineTo(...v);c.lineWidth=sw;c.strokeStyle=col;c.stroke();};
    const ticks=nice(16/k),scope=Math.hypot(w,h)/T/k;
    const gx=Math.round((b.x*C+b.y*S)/ticks),gy=Math.round((b.y*C-b.x*S)/ticks),n=Math.ceil(scope/ticks);
    for(let i=-n;i<=n;i++){
      const a=(gx+i)*ticks,v=(gy+i)*ticks;
      const ink=j=>j%5?'#76cbfe12':'#76cbfe24';
      line(pt(a,(gy-n)*ticks),pt(a,(gy+n)*ticks),ink(gx+i));
      line(pt((gx-n)*ticks,v),pt((gx+n)*ticks,v),ink(gy+i));
    }
    const path=rings=>{
      const p=new Path2D();
      for(const r of rings){r.forEach((v,i)=>{const a=pt(...v);if(i)p.lineTo(...a);else p.moveTo(...a);});p.closePath();}
      return p;
    };
    const parcel=path(g.parcel),building=path(g.building);
    c.lineJoin='round';
    c.fillStyle='#fb4f2920';c.fill(parcel,'evenodd');
    c.save(); c.clip(building,'evenodd');
    const gradient=c.createLinearGradient(0,0,w*.35,h);
    gradient.addColorStop(0,'#8cdfff88');gradient.addColorStop(.55,'#40bbdf66');gradient.addColorStop(1,'#0c749744');
    c.fillStyle=gradient;c.fillRect(0,0,w,h);
    for(let i=-h;i<w+h;i+=6)line([i,0],[i-h,h],'#bfefff41',.7);
    c.restore();
    const edge=(p,col,size,glow,blur)=>{c.save();c.strokeStyle=col;c.lineWidth=size;c.shadowColor=glow;c.shadowBlur=blur*dpr;c.stroke(p);c.restore();};
    edge(building,'#9febff',1.35,'#63d9ff',5);
    edge(parcel,'#ff391378',4,'#ff2f06',14);
    edge(parcel,'#ff6842',1.9,'#ff4220',6);
    const seen=[];
    c.fillStyle='#ffdec7';
    for(const r of g.parcel)for(const q of r){
      const [u,v]=pt(...q);
      if(seen.length>=60||seen.some(([a,b])=>Math.hypot(a-u,b-v)<32))continue;
      seen.push([u,v]); c.beginPath(); c.arc(u,v,2.15,0,2*pi); c.fill();
    }
    const shade=c.createLinearGradient(0,0,0,h);
    shade.addColorStop(0,'#040a11eb');shade.addColorStop(.19,'#040a1100');shade.addColorStop(.81,'#040a1100');shade.addColorStop(1,'#040a11ed');
    c.fillStyle=shade;c.fillRect(0,0,w,h);
    c.save();c.translate(36,h-33);
    c.beginPath();c.arc(0,0,18,0,2*pi);c.strokeStyle='#7196aa70';c.lineWidth=1;c.stroke();
    const a=Math.atan2(S,C*T);
    c.textAlign='center'; c.font='bold 10px system-ui'; c.fillStyle='#f3faff'; c.fillText('N',25*Math.sin(a),3-25*Math.cos(a));
    c.rotate(a); c.beginPath();c.moveTo(0,-13);c.lineTo(5,8);c.lineTo(0,5);c.lineTo(-5,8);c.closePath();c.fill();c.restore();
    // Horizontal screen distances remain true to scale under this projection.
    const ft=nice((small?27:40)/k),r=w-19,l=r-ft*k,Y=h-19;
    line([l,Y],[r,Y],'#a7c5d6',1.2);
    for(const u of [l,r])line([u,Y+1],[u,Y-5],'#a7c5d6',1.2);
    c.fillStyle='#c5deeb';c.textAlign='right';c.font='11px system-ui';c.fillText('≈ '+Number(ft.toPrecision(5)).toLocaleString('en-US')+' ft',r,Y-10);
  }
  function frame(){
    raf=0;if(dead)return;
    const a=target-yaw,b=pitch-tilt;
    if(reduce||Math.abs(a)+Math.abs(b)<.001){yaw=target;tilt=pitch;}else{yaw+=a*.23;tilt+=b*.23;raf=requestAnimationFrame(frame);}
    render();
  }
  function schedule(){if(!raf&&!dead)raf=requestAnimationFrame(frame);}
  function mode(isPlan){orbit.setAttribute('aria-pressed',String(!isPlan));plan.setAttribute('aria-pressed',String(isPlan));}
  function reset(isPlan){
    const angle=isPlan?0:g.yaw;
    target=angle+2*pi*Math.round((yaw-angle)/(2*pi));pitch=isPlan?0:.83;mode(isPlan);schedule();
  }
  orbit.onclick=()=>reset(false);plan.onclick=()=>reset(true);
  canvas.ondblclick=()=>reset(false);
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,tilt};
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    target=drag.yaw+(e.clientX-drag.x)*.009;
    pitch=Math.min(1.19,Math.max(0,drag.tilt+(e.clientY-drag.y)*.006));
    mode(false);schedule();
  };
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=()=>{drag=null;};
  canvas.onkeydown=e=>{
    if(e.key==='Home'){e.preventDefault();reset(false);return;}
    if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();target+=e.key==='ArrowLeft'?-.14:e.key==='ArrowRight'?.14:0;
    pitch=Math.min(1.19,Math.max(0,pitch+(e.key==='ArrowUp'?-.10:e.key==='ArrowDown'?.10:0)));mode(false);schedule();
  };
  const observer=new ResizeObserver(schedule);observer.observe(wrap);render();
  return ()=>{dead=true;cancelAnimationFrame(raf);observer.disconnect();wrap.remove();};
}
window.Parcel=Object.freeze({mount});
})();
