/* Run with node tests/underlay.cjs. Set CHROMIUM_BIN for a custom browser. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright');
const project=path.resolve(__dirname,'..');
const scripts=['vendor/pdf-lib.js','vendor/plan-vendor.js','src/underlay.js']
  .map(p=>'<script>'+fs.readFileSync(path.join(project,p),'utf8')+'</script>').join('\n');
const html=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; img-src 'self' data: blob:; style-src 'unsafe-inline'; font-src data:; worker-src blob:; connect-src 'self' blob: data:; frame-src blob:; object-src blob:; base-uri 'none'; form-action 'none'">${scripts}`;
(async()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'map-underlay-'));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN});
 try{
  const page=await browser.newPage(),external=[];
  page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
  page.on('pageerror',e=>console.error(e));
  const file=path.join(out,'test.html');
  fs.writeFileSync(file,html);
  await page.goto(require('node:url').pathToFileURL(file).href);
  const data=await page.evaluate(async()=>{
    const pdf=await PDFLib.PDFDocument.create();
    pdf.addPage([600,300]).drawRectangle({x:0,y:0,width:600,height:300,color:PDFLib.rgb(.9,.1,0)});
    pdf.addPage([200,600]).drawRectangle({x:0,y:0,width:200,height:600,color:PDFLib.rgb(0,1,.1)});
    const file=new File([await pdf.save()],'site.pdf');
    async function check(src,n) {
      try{
        const {url,width,height,pages}=await PlanImage.read(src,n);
        const img=new Image();img.src=url;await img.decode();
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);
        return {width,height,pages,color:Array.from(ctx.getImageData(2,2,1,1).data)};
      }catch(e){return e.message;}
    }
    const c=document.createElement('canvas');c.width=3600;c.height=900;
    const png=await new Promise(resolve=>c.toBlob(resolve));
    const bad=new File(['<svg></svg>'],'malicious.png',{type:'image/png'});
    const result=[await check(png),await check(file),await check(file,2),await check(file,3),await check(file,-2),await check(bad),await check(png,2),await check(new Blob(['%PDF-1.6 corrupt']))];
    return result;
  });
  const [png,first,second,tooMany,invalid,bad,notPage,broken]=data;
  assert.deepEqual([png.width,png.height,png.pages,png.color[0]],[1800,450,1,255],JSON.stringify(data));
  assert.deepEqual([first.width,first.height,first.pages],[1800,900,2],JSON.stringify(data));
  assert.deepEqual([second.width,second.height,second.pages],[600,1800,2]);
  assert.ok(first.color[0]>200&&second.color[1]>240);
  assert.match(tooMany,/2 pages/);assert.match(invalid,/whole page/);
  assert.match(bad,/Choose/);assert.match(notPage,/one page/);assert.match(broken,/PDF/);
  assert.deepEqual(external,[]);
  console.log('Local PNG and multipage PDF passed, including scale, colors, invalid page, invalid input, and zero network calls.');
 } finally {await browser.close();fs.rmSync(out,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
