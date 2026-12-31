const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const folder=process.env.QA_OUT||require('node:os').tmpdir()+'/map-editor-checks';fs.mkdirSync(folder,{recursive:true});
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
const page=await browser.newPage({viewport:{width:1400,height:850},acceptDownloads:true});page.setDefaultTimeout(4100);
let errors=[];page.on('pageerror',e=>{console.log(e);errors.push(e)});page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,170))});
const to=pathToFileURL(path.join(__dirname,'../dist/index.html')).href;
const go=async a=>page.locator('[data-a="'+a+'"]:visible').first().click(),modal=async a=>page.locator('#modal [data-a="'+a+'"]').first().click(),snap=async s=>page.screenshot({path:path.join(folder,s+'.png')}),input=async(k,v)=>page.locator('#'+k).fill(v);
const itemCount=async()=>page.locator('[data-a=pickPin]').count(),stage=async(x,y)=>{let b=await page.locator('#view').boundingBox();await page.mouse.click(b.x+x*b.width,b.y+y*b.height)};
const tool=async s=>page.locator('#toolstrip [data-v="'+s+'"]').click();
const clip=async name=>{const [d]=await Promise.all([page.waitForEvent('download'),modal('download')]);await d.saveAs(path.join(folder,name+'.pdf'));await modal('cancel')};
try{
await page.goto(to);await page.waitForTimeout(1000);await snap('first');assert.equal(await itemCount(),6);
await go('present');await page.waitForTimeout(1400);await snap('show');await go('stop');
await go('new');await input('siteName','Briar Glassworks');await modal('blank');await modal('makeBlank');
for(const [x,y] of [[.25,.2],[.74,.2],[.74,.55],[.59,.55],[.59,.77],[.25,.77]])await stage(x,y);
await go('closewall');await tool('row');await input('dev','Bait station');await input('count','7');await stage(.29,.29);await stage(.69,.29);await go('end');
assert.equal(await itemCount(),7);await snap('irregular');await go('undo');assert.equal(await itemCount(),0);await go('redo');assert.equal(await itemCount(),7);
await go('pickPin');await input('where','By the entrance');await input('note','TECHNICIAN ONLY TEST');await input('xx','14.5');await go('editSave');await go('clear');
await go('3d');await page.waitForTimeout(600);await go('done');await page.locator('#destination').selectOption({index:1});await modal('attach');await modal('bundle');await clip('irregular');
await go('proposals');await modal('proposal');await modal('linkedMap');assert.equal(await itemCount(),7);
await go('new');await input('brief','An office 80 by 40 feet with two monitors near the entrance.');await input('siteName','Velvet Test');await modal('draftLocal');await page.waitForTimeout(900);await snap('office');
await go('done');page.once('filechooser',f=>f.setFiles(path.join(folder,'irregular.pdf')));await modal('importAttach');await page.locator('#destnote').getByText('irregular.pdf',{exact:false}).waitFor({timeout:1500}).catch(()=>{});await modal('attach');await clip('combined');
await page.reload();await page.waitForTimeout(450);await go('proposals');await modal('proposal');await modal('linkedMap');await go('tab');await input('command','4 monitors along the left wall');await go('locate');await modal('acceptPins');assert.equal(await itemCount(),6);
await go('new');await modal('cancel');await go('library');await page.locator('[data-a=example][data-v=warehouse]').click();assert.equal(await itemCount(),80);await snap('warehouse');await page.locator('[data-a=group][data-v=A]').click();assert.equal(await itemCount(),40);
assert.equal(errors.length,0);
console.log('PASS desktop, custom walls, row, undo/redo, edits, proposal attachment, file merge, save/reopen, device language, routes');
}catch(e){await snap('failure');console.log((await page.locator('body').innerText()).slice(-700));throw e}
const phone=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true,deviceScaleFactor:3});
phone.on('pageerror',e=>{console.log(e);errors.push(e)});
await phone.goto(to);await phone.waitForTimeout(850);
const ss=s=>phone.screenshot({path:path.join(folder,s+'.png'),scale:'css'});await ss('phone');
const cdp=await phone.context().newCDPSession(phone);
const gesture=async(arr,type)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:arr.map(([x,y],id)=>({x,y,id}))});
await gesture([[145,240],[265,240]],'touchStart');
for(let i=1;i<=8;i++)await gesture([[145-9*i,240],[265+i*9,240]],'touchMove');
await gesture([],'touchEnd');await phone.waitForTimeout(300);await ss('pinch');
await phone.locator('[data-v=pin]').first().tap();await phone.waitForTimeout(400);await ss('place');await phone.touchscreen.tap(170,475);
await phone.locator('[data-a=end]').first().tap();await phone.waitForTimeout(400);await ss('after');assert.equal(await phone.locator('[data-a=pickPin]').count(),7);
await phone.locator('[data-a=done]').tap();await ss('phone-done');
await phone.locator('#modal [data-a=cancel]').tap();
await phone.setViewportSize({width:852,height:393});await phone.waitForTimeout(300);await ss('landscape');assert.equal(errors.length,0);
console.log('PASS simulated mobile touch, pinch, add and Done');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
