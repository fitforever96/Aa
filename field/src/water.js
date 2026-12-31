/* Opt-in public USGS National Hydrography Dataset search. Only rounded coordinates leave the device.
   ArcGIS buffers nonprojected input geodesically. This is a radius test, not a distance or a site survey. */
(function(){
'use strict';
const root='https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/';
const layers=[[6,'Flowlines'],[9,'Areas'],[12,'Waterbodies']];
const waterTypes=new Set([336,390,436,460,466,558]);
async function read([layer,label],point,signal){
  const outFields=layer===6?'gnis_name,ftype,fcode':'GNIS_NAME,FTYPE,FCODE';
  const url=root+layer+'/query?'+new URLSearchParams({where:'1=1',outFields,geometry:point,
    geometryType:'esriGeometryPoint',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',
    distance:'1609',units:'esriSRUnit_Meter',returnGeometry:'false',f:'json'});
  const r=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal});
  if(!r.ok)throw Error('USGS returned HTTP '+r.status);
  const b=await r.json();
  if(b.error||!Array.isArray(b.features))throw Error('USGS returned no usable data.');
  const names=[];
  for(const f of b.features){
    const a=f?.attributes||{},type=Number(a.ftype??a.FTYPE),name=a.gnis_name??a.GNIS_NAME;
    // A named artificial path (558) can carry a river name through a wide polygon.
    // Unnamed features and subsurface conduits are never treated as identified waters.
    if(!waterTypes.has(type)||typeof name!=='string'||name.length>100||/[<>@\x00-\x1f]/.test(name))continue;
    const cleaned=name.trim().replace(/\s+/g,' ');
    if(cleaned&&!/^(?:unnamed|unknown|no name|null|n\/a)$/i.test(cleaned))names.push(cleaned);
  }
  return {names,source:{title:'USGS NHD · '+label,url},limited:b.exceededTransferLimit===true};
}
async function lookup({lat,lon,signal}={}){
  const unknown=(text,sources=[])=>({text,status:'unknown',sources});
  if(signal?.aborted)throw signal.reason||new Error('Cancelled');
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
    return unknown('Confirm the site location before checking nearby water.');
  const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,20000);
  signal?.addEventListener('abort',abort,{once:true});
  try{
    const point=lon.toFixed(5)+','+lat.toFixed(5);
    const results=await Promise.allSettled(layers.map(l=>read(l,point,ctl.signal)));
    if(signal?.aborted)throw signal.reason||new Error('Cancelled');
    const usable=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
    if(!usable.length)return unknown('USGS water data unavailable. Check drainage and standing water on site.');
    const names=[...new Set(usable.flatMap(r=>r.names))].slice(0,3);
    const partial=usable.length<layers.length||usable.some(r=>r.limited)?' Partial USGS coverage.':'';
    if(!names.length)return unknown('No named surface water confirmed within about one mile. Nearby ponds, ditches or standing water may still be present.'+partial,usable.map(r=>r.source));
    const list=new Intl.ListFormat('en-US',{type:'conjunction'}).format(names);
    return {text:'USGS maps '+list+' within about one mile. Verify current drainage and water conditions on site.'+partial,
      status:'documented',sources:usable.filter(r=>r.names.some(n=>names.includes(n))).map(r=>r.source)};
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
window.Water={lookup};
})();
