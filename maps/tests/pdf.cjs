/* node tests/pdf.cjs. Needs Playwright, Chromium, pdftotext. Intermediate files
   stay in a temporary folder unless PDF_TEST_OUT points to a chosen location. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const project=path.resolve(__dirname,'..');
const out=process.env.PDF_TEST_OUT||fs.mkdtempSync(path.join(os.tmpdir(),'map-pdf-'));
fs.mkdirSync(out,{recursive:true});
const save=(name,b64)=>{const file=path.join(out,name+'.pdf');fs.writeFileSync(file,Buffer.from(b64,'base64'));return file;};
const extract=file=>execFileSync('pdftotext',['-layout',file,'-'],{encoding:'utf8'});
(async()=>{
 const executablePath=process.env.CHROMIUM_BIN||(['/usr/bin/chromium','/usr/bin/chromium-browser'].find(fs.existsSync));
 const browser=await chromium.launch({executablePath});
 try{
   const page=await browser.newPage();
   page.on('pageerror',e=>console.error(e));
   await page.addScriptTag({path:path.join(project,'vendor/pdf-lib.js')});
   await page.addScriptTag({path:path.join(project,'src/pdf.js')});
   await page.addScriptTag({path:path.join(project,'src/scene.js')});
   const browserData=await page.evaluate(async()=>{
     const to64=a=>{let s='';for(let i=0;i<a.length;i+=4096)s+=String.fromCharCode(...a.subarray(i,i+4096));return btoa(s);};
     const views=[];
     const render=(map,view,w,h)=>{
       views.push(view);
       if(JSON.stringify(map).includes('SECRET')&&!map.pins.some(p=>p.note))throw Error('Private data entered public drawing');
       const c=document.createElement('canvas');c.width=w;c.height=h;
       const ctx=c.getContext('2d');
       ctx.fillStyle='#0d121a';ctx.fillRect(0,0,w,h);
       ctx.translate(w/2,h/2);ctx.scale(w*.8/map.width,h*.66/map.depth);
       if(view!=='plan'){ctx.transform(1,view==='hero'?-.19:.19,.27,.85,0,0);}
       ctx.translate(-map.width/2,-map.depth/2);
       ctx.fillStyle='#162334';ctx.fillRect(0,0,map.width,map.depth);
       ctx.strokeStyle='#425773';ctx.lineWidth=.06;
       for(let i=0;i<map.width;i+=3)for(let j=0;j<map.depth;j+=3)ctx.strokeRect(i,j,3,3);
       ctx.fillStyle='#798ca1';ctx.fillRect(4,11,37,4);
       for(const p of map.pins){ctx.fillStyle='#ff2348';ctx.beginPath();ctx.arc(p.x,p.y,.72,0,Math.PI*2);ctx.fill();}
       return c;
     };
     render.detail=MapScene.render.detail;
     const base=await PDFLib.PDFDocument.create();
     base.addPage([421,645]).drawText('Original proposal page');
     const unsigned=await base.save();
     base.catalog.set(PDFLib.PDFName.of('Perms'),base.context.obj({}));
     const signed=await base.save();
     const sample={title:'Velaire Hotel',area:'Lobby bar',assumptions:['SECRET assumptions'],sourceImage:'SECRET image',demo:true,width:48,depth:24,verified:true,scope:'Inspect six floor drains behind the lobby bar. Document any buildup and report findings to the hotel team.',pins:Array.from({length:6},(_,i)=>({type:'Floor drain',x:6+i*6,y:8,where:'Behind the bar, position '+(i+1),note:'SECRET note '+(i+1),group:'B'}))};
     const large={...sample,title:'Pérez '.repeat(22),area:'Distribution facility '.repeat(5),scope:'Service '.repeat(90)+'END_SCOPE',verified:false,pins:Array.from({length:80},(_,i)=>({...sample.pins[i%6],type:i===7?'Étage':i<4?'Monitor':'Trap',where:i===0?'X'.repeat(450)+' END_PLACEMENT':'Location '+(i+1),note:i===0?'Private '.repeat(450)+'END_INTERNAL':'SECRET note '+(i+1)}))};
     const make=(map,base,field=false)=>MapPDF.create({render,base,maps:Array.isArray(map)?map:[map],field,proposalTitle:'Velaire Hotel'});
     let signedBlocked=false,badBlocked=false;
     try{await make(sample,signed);}catch(e){signedBlocked=/signed/.test(e.message);}
     try{await make(sample,new Uint8Array([22]));}catch(e){badBlocked=/PDF/.test(e.message);}
     const hero=await make(sample);
     const firstViews=[...views];
     const merged=await make([sample,large],unsigned);
     const field=await make(large,null,true);
     const close=await make({...sample,pins:[sample.pins[0],{...sample.pins[1],x:6.1},sample.pins[4]]});
     const multi=await make({...sample,area:'Reception 東京',pins:[],scope:'Café, réception, accueil • 待合室'});
     const mergedDoc=await PDFLib.PDFDocument.load(merged);
     return {close:to64(close),signedBlocked,badBlocked,firstViews,firstSize:mergedDoc.getPage(0).getSize(),hero:to64(hero),merged:to64(merged),field:to64(field),multi:to64(multi)};
   });
   assert.ok(browserData.signedBlocked&&browserData.badBlocked);
   assert.deepEqual(browserData.firstViews,['hero','plan','reverse']);
   assert.deepEqual(browserData.firstSize,{width:421,height:645});
   const files=Object.fromEntries(['hero','merged','field','multi','close'].map(key=>[key,save(key,browserData[key])]));
   const hero=extract(files.hero),merged=extract(files.merged),field=extract(files.field),multi=extract(files.multi);
   assert.match(hero,/Behind the bar, position 6/);
   assert.match(merged,/OVERHEAD DETAILS/);
   assert.match(field,/From top left/);
   const close=extract(files.close);
   assert.match(close,/2 POINTS/);assert.equal(close.split('\f').filter(s=>s.trim()).length,3);
   assert.equal(hero.split('\f').filter(s=>s.trim()).length,2);
   assert.match(merged,/Original proposal page/);assert.match(merged,/Location 80/);assert.match(merged,/END_SCOPE/);assert.match(merged,/END_PLACEMENT/);
   assert.doesNotMatch(merged,/SECRET|END_INTERNAL|Group B|Private/);
   assert.match(field,/SECRET note 80/);assert.match(field,/END_INTERNAL/);assert.match(field,/Group B/);
   assert.doesNotMatch(field,/SECRET assumptions|SECRET image/);
   assert.match(multi,/Layout only/);assert.match(multi,/東京/);assert.match(multi,/待合室/);
   console.log('Map PDF checks passed. '+out);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
