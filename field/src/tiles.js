/* Map pictures of USGS The National Map, 256 px tiles in Web Mercator. What came with the app is used first, then the
   network. A tile index tells the service which area is looked at and nothing else.
   https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer
   https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer */
window.Tiles=(()=>{
 'use strict';
 const base='https://basemap.nationalmap.gov/arcgis/rest/services/',DEEPEST=16;
 const kinds={
  topo:{service:'USGSTopo',here:()=>window.Terrain,level:12},
  aerial:{service:'USGSImageryOnly',here:()=>window.AerialTiles,level:16}
 };
 const KEEP=150,FADE=180;
 const shelf=new Map(),jobs=[],watchers=new Set();
 let working=0;
 const changed=()=>watchers.forEach(f=>f());

 /* The topographic map is made for paper: white land, black letters. For a dark screen every pixel gets a new colour, once,
    when the tile arrives. A filter over the whole map would have to do that again for every picture while it moves.
    The tiles that come with the app have these colours already. */
 const mix=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
 const LAND=[11,14,19],INK=[150,166,186],WATER=[15,34,49],SHORE=[52,104,134],ROAD=[112,130,152];
 const line=Array.from({length:256},(_,d)=>mix(LAND,INK,Math.pow(Math.max(0,d-14)/241,1.22)));
 const road=Array.from({length:256},(_,d)=>mix(LAND,ROAD,Math.min(1,Math.max(0,d-20)/120)));
 const water=Array.from({length:256},(_,d)=>mix(WATER,SHORE,Math.min(1,Math.max(0,d-70)/110)));
 let scratch;
 function night(image){
  const own=document.createElement('canvas');own.width=own.height=256;
  scratch??=Object.assign(document.createElement('canvas'),{width:256,height:256}).getContext('2d',{willReadFrequently:true});
  scratch.drawImage(image,0,0,256,256);
  const pixels=scratch.getImageData(0,0,256,256),p=pixels.data;
  for(let i=0;i<p.length;i+=4){
   const r=p[i],g=p[i+1],b=p[i+2],d=255-((r*77+g*151+b*28)>>8);
   // Blue is water, red a main road, brown a contour line. The last one only says how high the ground is, and Detroit is flat.
   const to=b-r>46?water[d]:r-b>42?(g-b>26?line[d>>2]:road[d]):line[d];
   p[i]=to[0];p[i+1]=to[1];p[i+2]=to[2];
  }
  own.getContext('2d').putImageData(pixels,0,0);
  return own;
 }
 function work(){
  const until=performance.now()+4;
  // At least one for every picture, so that a slow phone gets on as well.
  do{const job=jobs.shift();if(!job)break;job()}while(performance.now()<until);
  working=jobs.length?requestAnimationFrame(work):0;changed();
 }
 function later(job){jobs.push(job);if(!working)working=requestAnimationFrame(work)}

 function fetchTile(kind,z,row,col){
  const {service,here}=kinds[kind],key=z+'/'+row+'/'+col,own=here()?.[key],tile={state:'loading',picture:null,at:0,own:!!own,asked:performance.now()};
  const image=new Image();image.decoding='async';image.referrerPolicy='no-referrer';image.crossOrigin='anonymous';
  const ready=()=>later(()=>{
   try{tile.picture=kind==='topo'&&!own?night(image):image;tile.state='ok';tile.at=performance.now()}catch{tile.state='error';tile.failed=performance.now()}
  });
  // Unpacked beside the page's own work first. Otherwise the first copy of it would stop a moving map.
  image.onload=()=>image.decode().then(ready,ready);
  image.onerror=()=>{tile.state='error';tile.failed=performance.now();changed()};
  image.src=own||base+service+'/MapServer/tile/'+key+'?blankTile=false';
  return tile;
 }
 /** The tile, or its place while it is on its way. Asking again keeps it from being forgotten. */
 function get(kind,z,row,col){
  const n=2**z;if(z<0||z>DEEPEST||row<0||row>=n)return null;
  const id=kind+z+'/'+row+'/'+(((col%n)+n)%n);
  let tile=shelf.get(id);
  // What failed is asked for again after a while: the connection may be back.
  if(tile?.state==='error'&&performance.now()-tile.failed>20000)tile=null;
  if(tile)shelf.delete(id);else tile=fetchTile(kind,z,row,((col%n)+n)%n);
  shelf.set(id,tile);
  if(shelf.size>KEEP)for(const [k,t] of shelf){if(shelf.size<=KEEP)break;if(t.state!=='loading')shelf.delete(k)}
  return tile;
 }
 const has=(kind,z,row,col)=>shelf.get(kind+z+'/'+row+'/'+col);
 /** The nearest larger tile that is there, and which part of it stands in: {picture, x, y, size} in its own pixels.
     ask: the ones that came with the app are fetched for it. They need no connection. */
 function parent(kind,z,row,col,ask){
  const {level,here}=kinds[kind];
  for(let up=1;up<=7&&z-up>=0;up++){
   const f=2**up,r=Math.floor(row/f),c=Math.floor(col/f),key=(z-up)+'/'+r+'/'+c;
   const tile=has(kind,z-up,r,c)||(ask&&z-up<=level&&here()?.[key]?get(kind,z-up,r,c):null);
   if(tile?.state==='ok')return {picture:tile.picture,x:(col-c*f)*256/f,y:(row-r*f)*256/f,size:256/f,up};
  }
  return null;
 }
 /** Draws one tile with this function: put(picture, sx, sy, size, alpha). Tells how it went. */
 function draw(kind,z,row,col,put,still){
  const tile=get(kind,z,row,col),ready=tile?.state==='ok',alpha=ready?still?1:Math.min(1,(performance.now()-tile.at)/FADE):0;
  let from=null;
  // One of our own is here in a moment. Only for what comes from afar, or doesn't come, is it worth to load another.
  if(alpha<1&&(from=parent(kind,z,row,col,tile?.state==='error'||tile?.state==='loading'&&!tile.own)))put(from.picture,from.x,from.y,from.size,1);
  if(ready)put(tile.picture,0,0,256,alpha);
  return ready?alpha<1?'fading':'ok':tile?.state==='loading'?(from?'enlarged-loading':'loading'):from?'enlarged':'missing';
 }
 return {draw,get,DEEPEST,credit:kind=>base+kinds[kind].service+'/MapServer',watch:f=>{watchers.add(f);return ()=>watchers.delete(f)}};
})();
