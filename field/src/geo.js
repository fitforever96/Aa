/* Live maps only. USGS The National Map, EPSG:3857, 256 px tiles.
   https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer
   https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer
   Viewport tile indices reveal a geographic area. Never include customer data in requests. */
(function(){
'use strict';
const tileBase='https://basemap.nationalmap.gov/arcgis/rest/services/';
const {PI,atan,sinh,asinh,tan,abs,min,max,round,floor,hypot,log2}=Math;
const d=PI/180,clamp=(x,a,b)=>min(b,max(a,x));
const css=`
.psGeo{position:absolute;inset:0;isolation:isolate;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;background:#0a111c;color:#edf4ff;font:500 13px/1.3 Inter,system-ui,sans-serif;text-align:left}
.psGeo:focus-visible{outline:2px solid #b7d9f5;outline-offset:-2px}
.psGeoGrid,.psGeoTiles,.psGeoPins{display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.psGeoTile{position:absolute;width:256px;height:256px;max-width:none;max-height:none;margin:0;border:0;border-radius:0;visibility:hidden}
.psGeoTiles{filter:invert(1) grayscale(.78) sepia(.18) hue-rotate(167deg) brightness(.72) contrast(.79)}
.psGeoPhoto .psGeoTiles{filter:saturate(.76) brightness(.8)}
.psGeoPin,.psGeoCtl{display:grid;place-items:center;gap:0;margin:0;padding:0;border:none;color:white;cursor:pointer;pointer-events:auto;min-width:0;min-height:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.psGeoPin{position:absolute;transform:translate(-50%,-50%);border-radius:50%;background:transparent;width:40px;height:40px;overflow:visible;touch-action:none}
.psGeoPin:before{content:"";display:block;width:13px;height:13px;background:#ff2049;border:2px solid #ffdadf;border-radius:50%;box-shadow:0 0 0 6px #ff204932,0 0 0 7px #ff204952,0 1px 8px #061220}
.psGeoPin[aria-pressed=true],.psGeoPin:hover,.psGeoPin:focus-visible{z-index:2}
.psGeoPin[aria-pressed=true]:before,.psGeoPin:hover:before,.psGeoPin:focus-visible:before{width:17px;height:17px;border-color:white;box-shadow:0 0 0 7px #ff204959,0 0 0 8px #ff647b,0 0 0 15px #ff204924,0 2px 10px #071421}
.psGeoLabel{display:none;position:absolute;top:calc(100% + 5px);left:50%;transform:translateX(-50%);max-width:190px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;color:#f5f8ff;background:#0b111be6;border:1px solid #ffffff28;border-radius:6px;padding:5px 9px;font:600 12px/1.3 Inter,system-ui,sans-serif;letter-spacing:normal;pointer-events:none}
.psGeoPin[aria-pressed=true] .psGeoLabel,.psGeoPin:hover .psGeoLabel,.psGeoPin:focus-visible .psGeoLabel,.psGeoFallback .psGeoLabel{display:block}
.psGeoCtrls{display:flex;flex-direction:column;gap:3px;position:absolute;right:12px;top:12px}
.psGeoCtl{background:#0c131fef;border:1px solid #ffffff28;border-radius:8px;width:39px;height:39px;font:400 22px/1 system-ui}
.psGeoCtl:hover{background:#28384b}
.psGeoCtl:disabled{color:#8792a0;cursor:default}
.psGeoCtl:focus-visible,.psGeoPin:focus-visible,.psGeoCredit:focus-visible{outline:2px solid white;outline-offset:2px}
.psGeoCredit,.psGeoState,.psGeoQty{position:absolute;padding:6px 9px;border-radius:6px;background:#09101ce6;border:1px solid #ffffff16;color:#d0dce7;letter-spacing:normal;text-decoration:none;font:500 11px/1.35 Inter,system-ui,sans-serif}
.psGeoCredit{bottom:7px;right:8px;max-width:94%}
.psGeoCredit:hover{text-decoration:underline}
.psGeoState{bottom:7px;left:8px;max-width:48%;pointer-events:none}
.psGeoState:empty{display:none}
.psGeoQty{top:12px;left:12px;max-width:calc(100% - 90px);pointer-events:none}
.psGeoEmpty{background:linear-gradient(#40566b22 1px,transparent 1px),linear-gradient(90deg,#40566b22 1px,transparent 1px);background-size:40px 40px;position:absolute;inset:0;display:grid;place-content:center;text-align:center;gap:9px;padding:24px;cursor:auto}
.psGeoEmpty strong{font-size:19px}.psGeoEmpty span{max-width:330px;color:#b1bfce;line-height:1.55;font-size:14px}
.psGeoCompact .psGeoState{bottom:40px;max-width:90%}
.psGeoCompact .psGeoCredit{left:8px;right:auto}
@media(pointer:coarse){.psGeoCtl,.psGeoPin{width:44px;height:44px}}
`;
function mount(el,{items=[],selected,site=false,onSelect}={}){
  function make(tag,cls,p,t){
    const n=document.createElement(tag);n.className=cls;
    if(t!=null)n.textContent=t;
    p.appendChild(n);return n;
  }
  const root=make('div','psGeo'+(site?' psGeoPhoto':''),el);
  make('style','',root,css);
  const pts=items.filter(o=>o&&Number.isFinite(o.lat)&&abs(o.lat)<=85.05112878&&Number.isFinite(o.lon)&&abs(o.lon)<=180&&(o.lat!==0||o.lon!==0))
    .map(o=>({o,u:(o.lon+180)/360,v:.5-asinh(tan(o.lat*d))/(2*PI)}));
  if(!pts.length){
    const empty=make('div','psGeoEmpty',root);
    make('strong','',empty,items.length?'No mapped address':'No locations to show');
    make('span','',empty,items.length?'Enable address matching and run the search with a complete U.S. street address. Pins require a unique coordinate match.':'Run a search or adjust your filters to see locations.');
    return ()=>root.remove()
  }
  let active=selected??(site?pts[0].o.id:undefined);
  root.tabIndex=0;root.setAttribute('role','region');
  root.setAttribute('aria-label','Approximate locations. Arrows pan. Plus and minus zoom. Home fits all locations.');
  const grid=make('canvas','psGeoGrid',root),tiles=make('div','psGeoTiles',root),pins=make('div','psGeoPins',root);
  // Project the same source rings onto the imagery in Web Mercator.
  // Never infer a parcel from a point or draw unrecorded buildings.
  const overlay=site&&(pts[0].o?.parcel?.length||pts[0].o?.footprints?.length)?make('canvas','psGeoOutline',root):null;
  if(overlay)overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  const controls=make('div','psGeoCtrls',root),qty=make('div','psGeoQty',root);
  const status=make('div','psGeoState',root);status.setAttribute('role','status');
  const service=site?'USGSImageryOnly':'USGSTopo';
  const credit=make('a','psGeoCredit',root,site?'USDA · USGS The National Map ↗':'USGS The National Map ↗');
  credit.href=tileBase+service+'/MapServer';credit.target='_blank';credit.rel='noopener noreferrer';credit.referrerPolicy='no-referrer';
  function button(label,text,fn){
    const b=make('button','psGeoCtl',controls,text);
    b.type='button';b.title=label;b.setAttribute('aria-label',label);b.onclick=fn;return b;
  }
  if(overlay){
   const visibility=button('Toggle property outlines','◇',()=>{overlay.hidden=!overlay.hidden;visibility.setAttribute('aria-pressed',String(!overlay.hidden));paint()});
   visibility.setAttribute('aria-pressed','true')
  }
  const plus=button('Zoom in','+',()=>zoom(Z+1)),minus=button('Zoom out','−',()=>zoom(Z-1));
  button('Fit all locations','⌖',()=>{clearTiles();fit()});
  const loaded=new Map(),touches=new Map();
  const xValues=pts.map(p=>p.u),yValues=pts.map(p=>p.v);
  const xMin=min(...xValues),xMax=max(...xValues),yMin=min(...yValues),yMax=max(...yValues);
  let W=0,H=0,Z=12,X=.5,Y=.5,frame,timer,dirty=false,done=false,hasDrag=false;
  const world=()=>256*2**Z;
  const canvasXY=e=>{const r=root.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
  function showActive(){
    const other=items.length-pts.length;
    qty.textContent=overlay?'Historical imagery · Approximate outlines':site?'Approximate address · Historical imagery':pts.length+' of '+items.length+' mapped'+(other?' · '+other+' without coordinates':'')+' · Approximate';
    if(active!=null&&!pts.some(p=>p.o.id===active))qty.textContent='Selected address unmapped · '+pts.length+' other locations';
    for(const p of pts)p.b.setAttribute('aria-pressed',String(active===p.o.id))
  }
  for(const p of pts){
    const full=[p.o.name,p.o.address].filter(Boolean).join(' · ')||'Location';
    p.b=make('button','psGeoPin',pins);
    const z=window.Domain?.scored(p.o)||0;
    p.b.classList.add(site||z>=85?'hot':z>=70?'warm':'cool');p.b.type='button';p.b.title=full;
    p.b.setAttribute('aria-label',full);
    p.label=make('span','psGeoLabel',p.b,p.o.name||p.o.address||'Location');
    p.b.onclick=e=>{
      if(hasDrag&&e.detail)return;
      const group=pts.filter(a=>hypot((a.u-p.u)*world(),(a.v-p.v)*world())<16);
      const target=e.detail&&group.length>1?group[(group.findIndex(a=>a.o.id===active)+1)%group.length]:p;
      active=target.o.id;showActive();onSelect?.(active)
    };
    p.b.dataset.uid=p.o.id;p.b.onfocus=()=>{
      if(p.b.matches(':focus-visible')&&
        (abs(p.u-X)*world()>W/2-25||abs(p.v-Y)*world()>H/2-25)){
        X=p.u;Y=p.v;paint()
      }
    }
  }
  showActive();
  root.addEventListener('highlight',e=>{
   active=e.detail;showActive(); const t=pts.find(p=>p.o.id===active);
   if(t&&(abs(t.u-X)*world()>W/2-55||abs(t.v-Y)*world()>H/2-65)){X=t.u;Y=t.v;paint()}
  });
  function fit(){
    X=(xMin+xMax)/2;Y=(yMin+yMax)/2;
    Z=clamp(floor(log2(min(max(W-86,50)/(256*(xMax-xMin)),max(H-108,50)/(256*(yMax-yMin))))),0,site?16:pts.length===1?13:15);
    dirty=false;paint()
  }
  function zoom(target,x=W/2,y=H/2){
    const old=world();Z=clamp(target,0,site?19:16);
    X+=(x-W/2)*(1/old-1/world());Y+=(y-H/2)*(1/old-1/world());dirty=true;paint()
  }
  function pan(dx,dy){X-=dx/world();Y-=dy/world();dirty=true;paint()}
  function remove(im){im.onload=im.onerror=null;im.remove()}
  function clearTiles(){loaded.forEach(remove);loaded.clear()}
  function feedback(){
    if(done)return;
    const a=Array.from(loaded.values()),ok=a.filter(i=>i.dataset.state==='ok').length,bad=a.filter(i=>i.dataset.state==='error').length;
    root.classList.toggle('psGeoFallback',!ok);
    const ready=a.some(i=>i.dataset.parent)
      ?(site?'Enlarged imagery · Verify on site':'Enlarged map · Approximate locations')
      :(site?'Verify current conditions on site':'');
    const msg=!a.length?'Coordinate view':bad?(ok?'Some map tiles unavailable':'Map unavailable · Coordinate view'):(ok===a.length?ready:'Loading map…');
    if(status.textContent!==msg)status.textContent=msg
  }
  function position(image,key){
    const [z,row,col]=key.split('/');
    image.style.left=round(W/2-X*world())+col*256+'px';
    image.style.top=round(H/2-Y*world())+row*256+'px';
  }
  function restoreParent(im,z,row,col){
    // Use only the matching source and extent. Crop one child cell out of
    // its bundled parent so the pin remains aligned even at a blocked zoom.
    const level=site?16:12, cache=site?window.AerialTiles:window.Terrain;
    if(!cache||z<=level||z>(site?19:16)||im.dataset.parent)return false;
    const factor=2**(z-level);
    const fallback=cache[level+'/'+floor(row/factor)+'/'+floor(col/factor)];
    if(!fallback)return false;
    im.dataset.parent='1';
    im.style.objectPosition='center';
    im.style.width=im.style.height=(256*factor)+'px';im.style.objectFit='fill';
    const dx=256*(col%factor),dy=256*(row%factor);
    im.style.transform='translate('+(-dx)+'px,'+(-dy)+'px)';
    im.style.clipPath='inset('+dy+'px '+(256*(factor-1)-dx)+'px '+(256*(factor-1)-dy)+'px '+dx+'px)';
    im.src=fallback;return true
  }
  function fetchTiles(){
    if(done||!W||!H)return;
    const n=2**Z,dx=X*n-W/512,dy=Y*n-H/512,keep=new Set();
    for(let row=max(0,floor(dy));row<min(n,dy+H/256);row++){
      for(let col=max(0,floor(dx));col<min(n,dx+W/256);col++){
        const key=Z+'/'+row+'/'+col;keep.add(key);
        if(!loaded.has(key)){
          const im=make('img','psGeoTile',tiles);
          im.alt='';im.referrerPolicy='no-referrer';im.decoding='async';im.draggable=false;
          im.onload=()=>{im.style.visibility='visible';im.dataset.state='ok';feedback()};
          im.onerror=()=>{if(restoreParent(im,Z,row,col))return;im.dataset.state='error';feedback()};
          loaded.set(key,im);
          position(im,key);
          im.src=(site?window.AerialTiles?.[key]:window.Terrain?.[key])||tileBase+service+'/MapServer/tile/'+key+'?blankTile=false'
        }
      }
    }
    loaded.forEach((image,key)=>{if(!keep.has(key)){remove(image);loaded.delete(key)}});feedback()
  }
  function axes(){
    const px=min(2,window.devicePixelRatio||1);
    if(grid.width!==round(W*px)||grid.height!==round(H*px)){grid.width=round(W*px);grid.height=round(H*px)}
    const ctx=grid.getContext('2d');
    ctx.setTransform(px,0,0,px,0,0);ctx.clearRect(0,0,W,H);ctx.font='11px monospace';ctx.fillStyle='#708ca1';ctx.strokeStyle='#1c2c3d';ctx.lineWidth=1;
    const s=world(),step=128,dp=Z<7?1:Z<12?2:4;
    ctx.beginPath();
    const ox=X*s-W/2,oy=Y*s-H/2;
    for(let x=Math.ceil(max(0,ox)/step)*step;x<min(ox+W,s);x+=step){
      const a=x-ox,lon=x/s*360-180;
      ctx.moveTo(a,0);ctx.lineTo(a,H);ctx.fillText(abs(lon).toFixed(dp)+'°'+(lon<0?'W':'E'),a+5,H-49)
    }
    for(let y=Math.ceil(max(0,oy)/step)*step;y<min(oy+H,s);y+=step){
      const b=y-oy,lat=atan(sinh(PI*(1-2*y/s)))/d;
      ctx.moveTo(0,b);ctx.lineTo(W,b);ctx.fillText(abs(lat).toFixed(dp)+'°'+(lat<0?'S':'N'),6,b-5)
    }
    ctx.stroke()
  }
  function drawSurvey(ox,oy,scale){
   if(!overlay)return;
   const px=min(2,window.devicePixelRatio||1);
   if(overlay.width!==round(W*px)||overlay.height!==round(H*px)){overlay.width=round(W*px);overlay.height=round(H*px)}
   const c=overlay.getContext('2d'); c.setTransform(px,0,0,px,0,0);c.clearRect(0,0,W,H);
   c.lineJoin='round';
   for(const [rings,color] of [[pts[0].o.parcel,'#ff563a'],[pts[0].o.footprints,'#6ae2ff']]){
    if(!Array.isArray(rings))continue;
    c.beginPath();
    for(const r of rings){
     if(!Array.isArray(r)||r.length<3)continue;
     let first=true;
     for(const [x,y] of r){
      if(!Number.isFinite(x)||!Number.isFinite(y)||abs(y)>85)continue;
      const u=ox+(x+180)/360*scale,v=oy+(.5-asinh(tan(y*d))/(2*PI))*scale;
      if(first)c.moveTo(u,v);else c.lineTo(u,v);first=false
     }
     c.closePath()
    }
    c.lineWidth=4;c.strokeStyle='#061526a8';c.stroke();
    c.fillStyle=color+'22';c.fill('evenodd');c.strokeStyle=color;c.lineWidth=1.9;c.stroke();
   }
  }
  function paint(){
    clearTimeout(timer);
    if(done||W===0||H===0)return;
    X=clamp(X,0,1);Y=clamp(Y,0,1);
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      if(done)return;
      const s=world(),ox=W/2-X*s,oy=H/2-Y*s;
      if(tiles.dataset.z!==String(Z)){clearTiles();tiles.dataset.z=Z;feedback()}
      loaded.forEach(position);
      for(const p of pts){
        const x=ox+p.u*s,y=oy+p.v*s;
        if(overlay)p.b.hidden=!overlay.hidden;
        p.b.style.left=x+'px';p.b.style.top=y+'px';
        p.label.style.transform='translateX('+(x<106?-15:x>W-106?-86:-50)+'%)';
        p.label.style.top=y>H-80?'-39px':'calc(100% + 12px)'
      }
      axes();drawSurvey(ox,oy,s);plus.disabled=Z>=(site?19:16);minus.disabled=Z<=0;
      clearTimeout(timer);timer=setTimeout(fetchTiles,dirty?135:0)
    })
  }
  function gesture(){
    const [a,b]=touches.values();
    if(!a)return;
    return b?[(a[0]+b[0])/2,(a[1]+b[1])/2,hypot(a[0]-b[0],a[1]-b[1])]:a
  }
  let pinch=0,start;
  root.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('.psGeoCtl,.psGeoCredit')||touches.size>=2)return;
    const pos=canvasXY(e);if(!touches.size){start=pos;hasDrag=false}
    touches.set(e.pointerId,pos);if(touches.size===2){pinch=gesture()[2];hasDrag=true}
    e.target.setPointerCapture(e.pointerId);
  };
  root.onpointermove=e=>{
    if(!touches.has(e.pointerId))return;
    const end=canvasXY(e);
    if(!hasDrag&&hypot(start[0]-end[0],start[1]-end[1])<5)return;
    hasDrag=true;const old=gesture();touches.set(e.pointerId,end);
    const now=gesture();pan(now[0]-old[0],now[1]-old[1]);
    if(now[2]&&pinch>0&&abs(log2(now[2]/pinch))>.65){
      zoom(Z+(now[2]>pinch?1:-1),now[0],now[1]);pinch=now[2]
    }
  };
  root.onpointerup=root.onpointercancel=root.onlostpointercapture=e=>touches.delete(e.pointerId);
  let lastWheel=0;
  root.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey||!e.deltaY)return;
    e.preventDefault();if(performance.now()-lastWheel<125&&lastWheel)return;
    lastWheel=performance.now();zoom(Z-Math.sign(e.deltaY),...canvasXY(e))
  },{passive:false});
  root.onkeydown=e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    const move={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]}[e.key];
    if(move)pan(...move);
    else if(e.key==='Home')fit();
    else if(e.key==='+'||e.key==='=')zoom(Z+1);
    else if(e.key==='-')zoom(Z-1);
    else return;
    e.preventDefault();e.stopPropagation()
  };
  function measure(){
    W=root.clientWidth;H=root.clientHeight;root.classList.toggle('psGeoCompact',W<480);
    if(W&&H){if(!dirty)fit();else paint()}
  }
  const observer=new ResizeObserver(measure);observer.observe(root);measure();
  return ()=>{done=true;clearTimeout(timer);cancelAnimationFrame(frame);observer.disconnect();clearTiles();root.remove()}
}
window.Geo={mount};
})();
