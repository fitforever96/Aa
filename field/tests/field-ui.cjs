// Run in the host test environment after building. No live calls.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
async function check(browser,mobile){
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',offline:true,serviceWorkers:'block'});
 try{
  const p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const loc=s=>p.locator(s);
  const click=async s=>mobile?loc(s).tap():loc(s).click();
  const overflow=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.goto(pathToFileURL(path.join(__dirname,'../dist/index.html')).href+'#reports');
  await loc('#fdList .fdItem').first().waitFor();
  await overflow();
  await click('[data-fd=filter][data-n=repeatSanitation]');
  assert.match(await loc('#fdCue').innerText(),/13 of 15 sites/);
  const name=await loc('#fdRight h2').innerText();
  assert(await loc('#fdRight .fdPriority').count()>0);
  const topic=await loc('#fdRight .fdPriority b').first().innerText();
  await click('[data-a=fdBrief]');
  assert.equal((await loc('.siteOverview h2').innerText()).toLowerCase(),name.toLowerCase());
  await click('[data-a=walk]');
  assert((await loc('#app').innerText()).toLowerCase().includes(topic.toLowerCase()));
  await click('.summary [data-a=agency][data-v=field]');
  assert.match(await loc('#fdCue').innerText(),/13 of 15 sites/);
  assert.equal(await loc('#fdRight h2').innerText(),name);
  await click('[data-fd=filter][data-n=actions]');
  assert.match(await loc('#fdRight').innerText(),/cause is unconfirmed/);
  assert(await loc('[data-a=fdID]').count()===1);
  await click('[data-fd=mode][data-n=bids]');
  assert(await loc('#fdForm button').isDisabled());
  await click('[data-a=fdTenders]');
  assert.equal(await loc('[name=topic]').inputValue(),'tender');
  assert.equal(await loc('[name=where]').inputValue(),'MI');
  assert(await loc('#fdForm button').isDisabled());
  await overflow();
  await click('[data-fd=mode][data-n=health]');
  await loc('[name=kind]').selectOption('hospital');
  assert.equal(await loc('[name=mode]').count(),0);
  await overflow();
  assert.deepEqual(errors,[]);
  console.log('PASS reports and bids',mobile?'phone':'desktop');
 }finally{await ctx.close()}
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
 try{for(const mobile of [false,true])await check(b,mobile)}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
