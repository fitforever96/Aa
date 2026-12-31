// End-to-end creation and edits using keyboard only, then touch-only corrections on a laptop-sized viewport.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),path=require('node:path'),{pathToFileURL}=require('node:url'),os=require('node:os'),fs=require('node:fs');
(async()=>{
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typed-map-'));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,deviceScaleFactor:1.5});
 page.setDefaultTimeout(3500);
 const errors=[];page.on('pageerror',err=>{errors.push(err);console.error(err.message.slice(0,100))});
 await page.goto(pathToFileURL(path.join(__dirname,'../dist/index.html')).href);
 const key=k=>page.keyboard.press(k),text=t=>page.keyboard.insertText(t),ctrl=()=>key('Control+Enter');
 const state=()=>page.evaluate(()=>{const all=JSON.parse(localStorage.getItem('ps3d.v1'));return all.all.find(o=>o.id===all.current)});
 const snap=id=>page.screenshot({path:path.join(dir,id+'.png'),scale:'css'});
 await key('n');await page.locator('#brief').waitFor();assert.equal(await page.evaluate(()=>document.activeElement.id),'brief');
 await text('Blank site 90 x 55 feet');await ctrl();await page.locator('#modal').waitFor({state:'hidden'});
 assert.equal((await state()).width,90);assert.equal((await state()).objects.length,0);
 await key('e');await text('outline 1,1 89,1 89,34 58,34 58,54 1,54\nadd room Reception at 20,22 size 16x10\nadd counter at 35,22 size 6x3\nrow of 5 monitors from 5,2 to 40,2\nadd custom sensor at 60,19');
 await ctrl();await page.locator('#afterEdit').waitFor();assert.equal((await state()).pins.length,0);await snap('beforeApply');
 await ctrl();assert.equal((await state()).pins.length,6);assert.equal((await state()).objects.length,8);
 await key('e');await text('move device 3 left 2 ft\nlabel device 3 Left of reception');await ctrl();await ctrl();
 assert.equal((await state()).pins[2].x,20.5);assert.equal((await state()).pins[2].where,'Left of reception');
 await key('Control+z');assert.equal((await state()).pins[2].x,22.5);await key('Control+Shift+z');assert.equal((await state()).pins[2].x,20.5);
 await key('e');await text('move 3 to 999,5');await ctrl();await page.locator('#err').waitFor();assert.equal((await state()).pins[2].x,20.5);await key('Escape');
 await key('3');await page.waitForTimeout(570);await snap('3d');await key('d');await page.locator('#destination').waitFor();
 // Reach an earlier proposal with Tab, select it and attach.
 const tabTo=async sel=>{for(let i=0;i<18;i++){if(await page.evaluate(css=>document.activeElement.matches(css),sel))return;await key('Tab')}throw Error('Keyboard could not reach '+sel)};
 await tabTo('#destination');await key('ArrowDown');await tabTo('[data-a=attach]');await key('Enter');
 await page.locator('#modal [data-a=bundle]').waitFor();await key('Escape');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ps3d.v1')).proposals[0].title),'Meridian Works');
 await page.locator('[data-a=pickPin]').nth(2).tap();await page.locator('[data-a=relocate]').tap();await page.waitForTimeout(200);
 const b=await page.locator('#view').boundingBox();await page.touchscreen.tap(b.x+b.width*.51,b.y+b.height*.53);
 assert.ok((await state()).pins[2].x>40);assert.equal((await state()).pins.length,6);await snap('touch');
 await page.locator('[data-a=clear]').tap();await page.locator('[data-a=textEdit]').tap();await page.locator('#directions').fill('move device 6 right 2 feet');await page.locator('[data-a=previewEdit]').tap();await page.locator('[data-a=applyEdit]').tap();assert.equal((await state()).pins[5].x,62);
 for(const width of [1512,1290,1160,1024,900,864,820,414,393,375,320]){
  await page.setViewportSize({width,height:844});
  const overflow=await page.evaluate(()=>['header','#toolstrip'].filter(s=>{const a=document.querySelector(s);return a.scrollWidth>a.clientWidth+2}));
  assert.deepEqual(overflow,[],width+' px overflow in '+overflow);
 }
 await key('n');await page.locator('#brief').focus();await text('Blank 60 by 40 ft\noutline 1,1 59,1 59,39 1,39\nrow of 4 monitors from 5,3 to 40,3');await ctrl();await page.locator('#modal').waitFor({state:'hidden'});assert.equal((await state()).width,60);assert.equal((await state()).objects.length,4);assert.equal((await state()).pins.length,4);
 assert.deepEqual(errors,[]);console.log('PASS keyboard-only blank site, concave polygon, objects, custom sensors, move and label, undo, invalid edit, attach by keyboard, touch laptop, viewport checks',dir);
}catch(e){for(const page of browser.contexts().flatMap(c=>c.pages()))console.log((await page.locator('body').innerText()).slice(-650));throw e}
finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
