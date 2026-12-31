/* A stand-in for the app around the workspace, and for the city's servers. Every business, address and number is made up.
   The workspace is the one the app ships: scripts/build-field.mjs into a folder of its own. */
'use strict';
const {chromium}=require('playwright'),{execFileSync}=require('node:child_process'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const types={'.html':'text/html','.json':'application/json','.jpg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff'};

/** The parent page. It answers like the app: shelves, free lookups, research with steps in between. */
function parent(){
 const q=new URLSearchParams(location.search),plan=JSON.parse(q.get('plan')||'{}'),wait=ms=>new Promise(r=>setTimeout(r,ms));
 window.asked=[];window.states=[];window.stopped=[];window.plan=plan;
 const shelves=JSON.parse(localStorage.getItem('shelves')||'{}'),frame=document.querySelector('iframe'),tell=m=>frame.contentWindow.postMessage({channel:'intel:1',...m},location.origin);
 window.tellFrame=tell;window.shelves=shelves;
 const src=(title,date)=>[{title,url:'https://example.org/'+encodeURIComponent(title),...(date?{date}:{})}];
 const box=(a,b,w,h)=>[[a,b],[a+w,b],[a+w,b+h],[a,b+h],[a,b]];
 const agency=f=>({address:'40 Harbor Ln, Detroit, MI 48201',city:'Detroit',state:'MI',zip:'48201',source:src('Agency')[0],records:['2026-10-02','2026-11-14'].map((date,i)=>({id:'r'+i+(f.id||f.ccn),type:'inspection',title:'Refuse and waste · 5-501.115',code:'5-501.115',date,relevance:'related',topic:'sanitation',status:'No correction shown on this record',text:'',...(f.ccn?{ccn:f.ccn}:{}),source:{...src('Report')[0],url:'https://example.org/report?establishment_id = '+(f.establishmentId||'')+' AND x'}})),...f});
 const answers={
  us:i=>/nowhere/i.test(i.address)?{site:null,warnings:['No unique Census match. Check spelling, city, state and ZIP.']}:/silent/i.test(i.address)?{site:null,warnings:['US Census geocoding is unavailable. Please retry.']}:{site:{id:'us-1',name:i.address.split(',')[0],address:i.address,lat:42.48,lon:-83.1,parcel:[box(-83.1012,42.4794,.0024,.0014)],footprints:[box(-83.1006,42.4797,.0012,.0006)],fields:{},sources:src('National building map'),strategy:[{title:'Confirm the service area',detail:'Ask for a site plan.'},{title:'Trace a delivery',detail:'Walk from the door to storage.'}]},warnings:[]},
  site:i=>({site:{name:plan.operator||'Meridian Works',address:i.address,contacts:[{kind:'phone',scope:'site',label:'Front office',value:'313-555-0142',sources:src('Company page','2026-11-02')}],decisionMakers:[{name:'Robin Example',role:'Facilities director',scope:'site',sources:src('Company page','2026-11-02')}],suggestedRoles:['Facilities director'],areas:[{kind:'tenant',sqft:9000,sources:src('Company page','2026-11-02')}],fields:{},sources:src('Company page','2026-11-02'),strategy:[]},warnings:[]}),
  radar:i=>({opportunities:[{id:'web-1',name:'Meridian Works',category:'expansion',address:'500 Meridian Ave, '+i.territory,city:i.territory.split(',')[0],date:new Date(Date.now()-864e5*3).toISOString().slice(0,10),event:'Meridian Works announced a second hall.',role:'Plant manager',value:86,timing:92,fit:90,reason:'Ask how receiving changes.',opener:'Who plans the receiving area?',sources:src('News')}],warnings:[]}),
  // The desk's own list as the city has it today, and the nursing homes of the CMS copy. Only when the plan asks for them.
  field:i=>plan.newer&&i.action==='food'&&!i.input.query?{checkedAt:plan.newer,from:'live',found:1,warnings:[],facilities:[agency({id:'det-food-900002',establishmentId:'900002',name:'Harbor Lane Deli',lat:42.36,lon:-83.07})]}:
   plan.newer&&i.action==='health'?{checkedAt:plan.newer,from:'copy',asOf:'2026-12-02',warnings:[],facilities:[agency({kind:'nursing',ccn:'239999',name:'Alder Grove Care Center'})]}:
   i.action==='bids'&&plan.notices?{checkedAt:new Date().toISOString(),from:'live',warnings:[],notices:plan.notices}:i.action==='food'?{checkedAt:new Date().toISOString(),warnings:[],facilities:/birch/i.test(i.input.query)?[{id:'det-food-900001',establishmentId:'900001',kind:'food',name:'Birch Street Diner',address:'218 Birch St, Detroit, MI 48201',city:'Detroit',state:'MI',zip:'48201',source:src('Health department')[0],records:[]}]:[]}:{checkedAt:new Date().toISOString(),warnings:[],facilities:[],notices:[],contracts:[],documents:[]}
 };
 addEventListener('message',async e=>{
  const m=e.data;if(e.source!==frame.contentWindow||m?.channel!=='intel:1')return;
  if(m.action==='ready')return tell({action:'configure',view:'radar',field:true,configured:!!plan.ai,ai:'',research:'ask',public:false,us:true,sam:false,renewals:true,handoff:true,companion:false,copies:{},cost:{scan:'One search, about 40 cents.',brief:'One search, about 30 cents.',documents:''},...plan});
  if(m.action==='state')return window.states.push(m);
  if(m.action==='cancel')return window.stopped.push(m.id);
  if(!m.id)return;
  if(m.action==='store'){const {op,key,value}=m.input;if(op==='get')return tell({action:'result',id:m.id,result:{value:shelves[key]??null}});if(value==null)delete shelves[key];else shelves[key]=value;localStorage.setItem('shelves',JSON.stringify(shelves));return tell({action:'result',id:m.id,result:{ok:true}})}
  window.asked.push([m.action,m.input]);
  if(m.action==='handoff')return tell({action:'result',id:m.id,result:{ok:!plan.refuse}});
  const steps=['site','radar'].includes(m.action)?['Searching for '+(m.input.address||m.input.territory),'Reading 3 pages']:[];
  for(const text of steps){tell({action:'progress',id:m.id,text});await wait(plan.slow||150)}
  if(!steps.length)await wait(plan.slow||150);
  if(plan.fail)return tell({action:'result',id:m.id,error:'The search service is busy. Try again in a few minutes.'});
  tell({action:'result',id:m.id,result:answers[m.action]?.(m.input)??{}});
 });
 frame.src='intelligence/index.html?ps=1';
}
const lots={'218 BIRCH':{pid:'01000218.',floor:12000,acres:1.2,use:'RESTAURANT',at:[-83.0721,42.3602]},'77 ALDER':{pid:'07000077.',floor:0,acres:.4,use:'WAREHOUSE',at:[-83.03,42.35]}};
/** Detroit's open data and the federal water map. say(what) decides: undefined answers, 'down' fails, a number waits that long. */
function city(say=()=>undefined,more={}){
 const square=([x,y],w)=>({rings:[[[x-w,y-w],[x+w,y-w],[x+w,y+w],[x-w,y+w],[x-w,y-w]]]});
 return async route=>{
  const u=new URL(route.request().url()),where=u.searchParams.get('where')||'',p=u.pathname,what=/bseed_building_permits/.test(p)?'permits':/inspections\/FeatureServer\/1/.test(p)?'visits':/inspections\/FeatureServer\/0/.test(p)?'places':/property_sales/.test(p)?'sales':/Parcels_Current/.test(p)?u.searchParams.has('outStatistics')?'nearby':'parcel':/Building_Footprints/.test(p)?'footprint':/building_compliance/.test(p)?'checks':/hydro/.test(u.host)?'water':'other';
  const how=say(what);if(typeof how==='number')await new Promise(r=>setTimeout(r,how));
  if(how==='down')return route.abort().catch(()=>{});
  const hit=Object.entries(lots).find(([s,l])=>where.includes("'"+s+"'")||where.includes(l.pid)||u.searchParams.get('geometry')?.includes(String(l.at[0]).slice(0,7)));
  const rows=more[what]?more[what].map(attributes=>({attributes})):what==='water'?[{attributes:{gnis_name:'Example Creek',GNIS_NAME:'Example Creek',ftype:460,FTYPE:460}}]:what==='nearby'?[{attributes:{use_code_desc:'WAREHOUSE',total:3}}]:!hit?[]:
   what==='parcel'?[{attributes:{address:hit[0],parcel_number:hit[1].pid,total_acreage:hit[1].acres,total_floor_area:hit[1].floor,use_code_desc:hit[1].use,property_class_desc:'COMMERCIAL'},geometry:square(hit[1].at,.0009)}]:
   what==='footprint'?[{attributes:{address:hit[0],parcel_number:hit[1].pid,status:'Current'},geometry:square(hit[1].at,.0004)}]:
   what==='checks'?[{attributes:{parcel_id:hit[1].pid,parcel_address:hit[0],latest_inspection_date:'2026-05-04',latest_inspection_type:'Annual',latest_inspection_result:'Passed',longitude:hit[1].at[0],latitude:hit[1].at[1]}}]:[];
  return route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({features:rows})}).catch(()=>{});
 };
}
const sizes={desktop:{viewport:{width:1280,height:820}},tablet:{viewport:{width:820,height:1120},hasTouch:true,isMobile:true},phone:{viewport:{width:390,height:700},hasTouch:true,isMobile:true}};
/** run(open) gets a function that opens the workspace: open({size, plan, say, more}) */
async function stage(run){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'field-')),root=path.join(__dirname,'../..');
 execFileSync(process.execPath,[path.join(root,'scripts/build-field.mjs'),folder],{stdio:'ignore'});
 const page='<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}iframe{display:block;border:0;width:100%;height:100dvh}</style><iframe></iframe><script>('+parent+')()</script>';
 const server=http.createServer((q,r)=>{
  const p=decodeURIComponent(new URL(q.url,'http://x').pathname);
  if(p==='/app/')return r.writeHead(200,{'content-type':'text/html'}).end(page);
  const f=path.join(folder,p.replace(/^\/app\/intelligence\//,''));
  if(!p.startsWith('/app/intelligence/')||!f.startsWith(folder)||!fs.existsSync(f))return r.writeHead(404).end();
  r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
 try{
  await run(async({size='desktop',plan={},say,more}={})=>{
   const ctx=await browser.newContext({...sizes[size],reducedMotion:'reduce',acceptDownloads:true,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
   p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
   await p.route(/^https:/,r=>/arcgis\.com|hydro\.nationalmap/.test(r.request().url())?city(say,more)(r):r.abort());
   const start=async next=>{
    await p.goto(base+'/app/?plan='+encodeURIComponent(JSON.stringify(next||plan)));
    const f=await(await p.waitForSelector('iframe')).contentFrame();await f.waitForFunction(()=>window.FieldWorkspace&&document.querySelector('#leads .lead,#addressForm,.fd .fdTabs,#overview'));
    return {ctx,p,f,errors,start,$:s=>f.locator(s),text:async s=>(await f.locator(s).first().innerText()).replace(/\s+/g,' ').trim(),tap:s=>f.locator(s).first()[size==='desktop'?'click':'tap'](),asked:k=>p.evaluate(k=>window.asked.filter(a=>!k||a[0]===k),k),close:()=>ctx.close()};
   };
   return start();
  });
 }finally{await browser.close();server.closeAllConnections();server.close();fs.rmSync(folder,{recursive:true,force:true})}
}
module.exports={stage,sizes};
