// Shared by the browser suites: a fresh build of the editor, a browser, and the app's side of the frame.
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const {chromium,webkit}=require('playwright');

const maps=path.resolve(__dirname,'..');
/** Pictures for looking at. Set QA_OUT to keep them. */
const pictures=process.env.QA_OUT||path.join(os.tmpdir(),'map-editor-checks');fs.mkdirSync(pictures,{recursive:true});
const build=(...form)=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-editor-'));execFileSync(process.execPath,[path.join(maps,'build.mjs'),...form,dir],{stdio:'pipe'});process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));return dir};
/** The editor by itself, with its made-up examples. */
const standalone=()=>pathToFileURL(path.join(build('--standalone'),'index.html')).href;
/** Safari's engine: BROWSER=webkit, with its program in WEBKIT_BIN when it isn't where Playwright looks. */
const engine=process.env.BROWSER||'chromium';
const launch=()=>engine==='webkit'?webkit.launch({executablePath:process.env.WEBKIT_BIN||undefined}):chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});

/** The app around the frame, as small as it can be. It keeps to HOST.md, answers the way a test tells it to and remembers everything
    it was asked. app.reply: {result}, {error} or null for no answer at all; app.refuse: the reason for a save that fails. */
const APP=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>App</title>
<body style="margin:0;background:#000"><button id="before">Page behind</button><div id="slot" style="position:fixed;inset:0;display:none"></div><script>
const app=window.app={ai:false,aiName:'',reply:null,refuse:'',late:0,closed:0,heard:[],saved:[],proposals:[]};let frame=null,busy='';
// An iPhone lays its keyboard over the page and only makes the visual viewport smaller.
const seen=new EventTarget();seen.scale=1;seen.offsetTop=0;Object.defineProperty(seen,'height',{get:()=>innerHeight-(app.keyboard||0)});
if(new URLSearchParams(location.search).has('glass'))Object.defineProperty(window,'visualViewport',{value:seen});
window.keyboard=(n,off=0)=>{app.keyboard=n;seen.offsetTop=off;seen.dispatchEvent(new Event('resize'))};
const send=m=>frame&&frame.contentWindow.postMessage(m,location.origin);
window.mount=(proposalId,mapId)=>{slot.style.display='block';frame=document.createElement('iframe');frame.title='Map editor';frame.style.cssText='display:block;width:100%;height:100%;border:0';frame.src='/Aa/map-editor/index.html?ps=1';slot.replaceChildren(frame);frame.focus();app.open={proposalId,mapId}};
addEventListener('message',e=>{
 if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin)return;const d=e.data;app.heard.push(d);
 if(d.kind==='ps:ready')send({kind:'ps:init',ai:app.ai,aiName:app.aiName,proposals:structuredClone(app.proposals),...app.open});
 if(d.kind==='ps:close'){app.closed++;frame.remove();frame=null;slot.style.display='none'}
 if(d.kind==='ps:stop'&&busy===d.requestId){busy='';send({kind:'ps:result',requestId:d.requestId,error:'Stopped before it was finished.'})}
 if(d.kind==='ps:generate'){
  if(busy)return send({kind:'ps:result',requestId:d.requestId,error:'One moment, the last request is still running.'});
  busy=d.requestId;if(app.reply)setTimeout(()=>{if(busy!==d.requestId&&!app.stubborn)return;busy='';send({kind:'ps:result',requestId:d.requestId,...app.reply})},app.late);
 }
 if(d.kind==='ps:attach'){
  const p=app.proposals.find(p=>p.id===d.proposalId),error=app.refuse||(!p||p.revision!==d.expectedRevision?'This proposal changed or was closed after you opened the map, so the map wasn’t saved.':'');
  if(!error){p.maps=p.maps.filter(m=>m.id!==d.map.id).concat(d.map);p.revision++;app.saved.push(d)}
  setTimeout(()=>send({kind:'ps:saved',requestId:d.requestId,...(error?{error}:{})}),20);
 }
});window.up=true</script>`;
/** The app's editor, served like the app serves it: under /Aa/, with nothing else on the line. */
async function serve(pages={}){
 const dir=build(),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript'};
 const server=http.createServer((req,res)=>{
  const at=new URL(req.url,'http://x').pathname,file=path.join(dir,path.basename(at));
  const body=pages[at]??(at==='/Aa/'?APP:at.startsWith('/Aa/map-editor/')&&fs.existsSync(file)?fs.readFileSync(file):null);
  res.writeHead(body===null?404:200,{'content-type':types[path.extname(at)]||'text/html'});res.end(body??'');
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 return {url:'http://127.0.0.1:'+server.address().port+'/Aa/',close:()=>server.close()};
}
/** Opens the editor inside the app. set: what the app knows and answers. Gives back the page, the frame and the usual handles. */
async function inApp(site,page,{proposalId='birch',mapId,glass=false,...set}={}){
 if(!page.url().startsWith(site.url)){await page.goto(site.url+(glass?'?glass':''));await page.waitForFunction(()=>window.up)}
 const proposals=[{id:'birch',title:'Birch Street Diner',updated:Date.now()-36e5,revision:4,maps:[]},{id:'meridian',title:'Meridian Works',updated:Date.now()-6e4,revision:'r7',maps:[]},{id:'harbor',title:'Harbor Clinic',updated:Date.now()-9*864e5,revision:1,maps:[]}];
 await page.evaluate(([set,proposals,p,m])=>{Object.assign(app,{proposals},set);mount(p,m)},[set,proposals,proposalId,mapId]);
 const f=page.frameLocator('iframe');await f.locator('#site span').first().waitFor();
 const inside=()=>page.frames().find(x=>x.url().includes('ps=1'));
 return {page,f,inside,app:g=>page.evaluate(g),
  act:async a=>f.locator('[data-a="'+a+'"]:visible').first()[page.touches?'tap':'click'](),
  /** The map as it is kept on this device. */
  kept:()=>page.evaluate(()=>{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith('ops-map-draft:'))return JSON.parse(localStorage.getItem(k)).map}return null}),
  spot:async(x,y)=>{const b=await f.locator('#view').boundingBox();return [b.x+b.width*x,b.y+b.height*y]},
  focus:()=>inside().evaluate(()=>{const a=document.activeElement;return a.id||a.dataset.a+(a.dataset.v===undefined?'':':'+a.dataset.v)})};
}
/** Runs one suite, closes the browser whatever happens, and says what the page showed when it failed. */
function suite(name,run){
 (async()=>{
  const browser=await launch(),errors=[];
  const page=async(options={})=>{const p=await browser.newPage(options);p.touches=!!options.hasTouch;p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e));return p};
  try{
   const said=await run({browser,page,errors});
   if(errors.length)throw errors[0];
   console.log('PASS '+name+(engine==='chromium'?'':' ('+engine+')')+(said?': '+said:''));
  }catch(e){
   for(const p of browser.contexts().flatMap(c=>c.pages()))for(const f of p.frames())console.error('On screen: '+(await f.locator('body').innerText().catch(()=>'')).slice(-600));
   throw e;
  }finally{await browser.close()}
 })().catch(e=>{console.error('FAIL '+name+'\n',e);process.exitCode=1}).finally(()=>process.exit());
}
module.exports={maps,pictures,engine,build,standalone,launch,serve,inApp,suite};
