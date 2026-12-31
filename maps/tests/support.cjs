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

/** The app's editor, served like the app serves it: under /Aa/, with nothing else on the line. */
async function serve(pages={}){
 const dir=build(),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript'};
 const server=http.createServer((req,res)=>{
  const at=new URL(req.url,'http://x').pathname,file=path.join(dir,path.basename(at));
  const body=pages[at]??(at.startsWith('/Aa/map-editor/')&&fs.existsSync(file)?fs.readFileSync(file):null);
  res.writeHead(body===null?404:200,{'content-type':types[path.extname(at)]||'text/html'});res.end(body??'');
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 return {url:'http://127.0.0.1:'+server.address().port+'/Aa/',close:()=>server.close()};
}
/** Runs one suite, closes the browser whatever happens, and says what the page showed when it failed. */
function suite(name,run){
 (async()=>{
  const browser=await launch(),errors=[];
  const page=async(options={})=>{const p=await browser.newPage(options);p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e));return p};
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
module.exports={maps,pictures,engine,build,standalone,launch,serve,suite};
