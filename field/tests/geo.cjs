/* The map in a real browser. Network responses are made up. Also checks the pictures of Detroit that come with the app. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const src=n=>path.join(__dirname,'../src/'+n+'.js');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
 try{
  const page=await b.newPage({viewport:{width:960,height:800},hasTouch:true});
  page.setDefaultTimeout(4500);
  let fail=false;
  const requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,async route=>{
   const req=route.request();requests.push({url:req.url(),referer:req.headers().referer});
   if(fail)return route.abort();
   return route.fulfill({status:200,contentType:'image/svg+xml',headers:{'access-control-allow-origin':'*'},body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#cddead"/><path d="M0 0L256 256M0 256L256 0" stroke="#379eb7" stroke-width="4"/></svg>'});
  });
  await page.setContent('<main style="position:relative;width:750px;height:520px;overflow:hidden"></main>');
  for(const n of ['tiles','marks','geo'])await page.addScriptTag({path:src(n)});
  const mount=opts=>page.evaluate(args=>{
   window.map?.();window.chosen=[];window.groups=[];
   window.map=Geo.mount(document.querySelector('main'),{...args,onSelect:id=>window.chosen.push(id),onGroup:g=>window.groups.push(g.length)});
  },opts);
  const rest=()=>page.waitForFunction(()=>window.map.settled());
  const left=n=>page.evaluate(n=>document.querySelector('.psGeoPin[data-uid="'+n+'"]')?.getBoundingClientRect().left??null,n);
  const zoom=()=>page.evaluate(()=>window.map.view().z);

  // Nothing with a position: no map picture is asked for.
  await mount({items:[{id:'1',name:'No address'},{id:'2',lat:null,lon:null},{id:'3',lat:123,lon:100},{id:'4',lat:0,lon:0}]});
  await page.getByText('No mapped address').waitFor();
  assert.equal(requests.length,0);

  const a={id:'a',lat:42.45,lon:-83.1,name:'Fictional Plant A',address:'Hidden street 123'},c={id:'b',lat:42.31,lon:-83.23,name:'Fictional Plant B'};
  await mount({items:[a,c,{id:'missing'}],selected:'a'});await rest();
  await page.waitForFunction(()=>document.querySelector('.psGeoCanvas').hasAttribute('data-ready')&&document.querySelector('.psGeoState').textContent==='');
  assert.equal(await page.evaluate(()=>window.map.mapped()),2);
  const button=page.getByRole('button',{name:'Fictional Plant B'});
  await button.tap();await rest();
  assert.deepEqual(await page.evaluate(()=>window.chosen),['b']);assert.equal(await button.getAttribute('aria-pressed'),'true');
  assert(requests.length&&requests.every(r=>r.url.includes('USGSTopo/MapServer/tile/')));

  // Drag, and everything back.
  await rest();const start=await left('b');
  await page.mouse.move(300,282);await page.mouse.down();await page.mouse.move(361,282,{steps:5});await page.waitForTimeout(120);await page.mouse.up();await rest();
  assert((await left('b'))>start+50);assert.deepEqual(await page.evaluate(()=>window.chosen),['b'],'A drag is not a choice');
  await page.getByTitle('Show all locations').click();await rest();
  assert(Math.abs(await left('b')-start)<1.5);
  // Closer keeps the middle where it is.
  const before=await zoom();await page.getByTitle('Zoom in').click();await rest();assert(Math.abs(await zoom()-before-1)<.02);
  // The keyboard: arrows move, Home shows everything, arrows on a symbol go to the next one.
  await page.locator('.psGeo').focus();await page.keyboard.press('Home');await rest();const home=await left('b');await page.keyboard.press('ArrowLeft');await rest();assert((await left('b'))>home+60);
  await page.keyboard.press('Home');await rest();await page.locator('.psGeoPin[data-uid=b]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.uid),'a');await page.keyboard.press('Enter');await rest();
  assert.deepEqual(await page.evaluate(()=>window.chosen),['b','a']);

  // Close together they become one group with a number. It opens when it is tapped, and the chosen one is never hidden in it.
  const crowd=Array.from({length:9},(_,i)=>({id:'n'+i,name:'Fictional Shop '+i,lat:42.35+i*.0004,lon:-83.05+i*.0005,rank:90-i*6}));
  await mount({items:[a,c,...crowd],selected:'n4'});await rest();
  assert.equal(await page.locator('.psGeoPin[data-uid=n4]').getAttribute('aria-pressed'),'true');
  const group=page.getByRole('button',{name:/8 opportunities around Fictional Shop 0/});assert.equal(await group.count(),1);
  const far=await zoom();await group.click();await rest();assert(await zoom()>far+2);assert(await page.locator('.psGeoPin').count()>4);
  // Several at one address can't be pulled apart by coming closer. Then the app is asked to offer the choice, or they fan out.
  const same=[0,1,2].map(i=>({id:'s'+i,name:'Tenant '+i,address:'5 Same St',lat:42.36,lon:-83.07,rank:50}));
  await mount({items:same,start:{x:(180-83.07)/360,y:.3696,z:16}});await rest();await page.evaluate(()=>window.map.closer([{lat:42.36,lon:-83.07}]));await rest();
  assert.equal(await page.locator('.psGeoPin').count(),3);
  const spots=await page.evaluate(()=>[...document.querySelectorAll('.psGeoPin')].map(n=>n.getBoundingClientRect()).map(r=>[r.left,r.top]));
  for(let i=0;i<3;i++)for(let j=0;j<i;j++)assert(Math.hypot(spots[i][0]-spots[j][0],spots[i][1]-spots[j][1])>15);

  // New results keep the view. Asked to, the map goes to them.
  await mount({items:[a,c],selected:'a'});await rest();const view=await page.evaluate(()=>window.map.view());
  await page.evaluate(x=>window.map.items([x],{selected:'b'}),c);await rest();assert.deepEqual(await page.evaluate(()=>window.map.view()),view);
  await page.evaluate(x=>window.map.items([x],{selected:'b',show:true}),c);await rest();assert(await zoom()>view.z+1);

  // Without a connection: what came with the app stands in, enlarged. Elsewhere the map says that it has no picture.
  fail=true;
  await page.addScriptTag({path:src('terrain')});
  const greenfield={id:'g',lat:42.351833831,lon:-83.197662445,name:'8101 Greenfield'};
  await mount({items:[greenfield],selected:'g'});await page.getByText('Enlarged map').waitFor();
  await mount({items:[{id:'outside',lat:41.88,lon:-87.63,name:'Elsewhere'}],selected:'outside'});
  await page.getByText('Map pictures unavailable').waitFor();
  // It takes nothing when it stands still, and leaves nothing behind.
  await rest();const idle=await page.evaluate(async()=>{let n=0;const real=window.requestAnimationFrame;window.requestAnimationFrame=f=>{n++;return real(f)};await new Promise(r=>setTimeout(r,500));window.requestAnimationFrame=real;return n});assert.equal(idle,0);
  await page.evaluate(()=>window.map());assert.equal(await page.locator('.psGeo').count(),0);

  // The tile under a place is the one its coordinates belong to.
  const n=2**12,row=Math.floor((.5-Math.asinh(Math.tan(greenfield.lat*Math.PI/180))/(Math.PI*2))*n),col=Math.floor((greenfield.lon+180)*n/360);
  assert(await page.evaluate(k=>!!window.Terrain[k],'12/'+row+'/'+col));
  assert(requests.every(r=>/^https:\/\/basemap\.nationalmap\.gov\/arcgis\/rest\/services\/USGS(Topo|ImageryOnly)\/MapServer\/tile\/\d+\/\d+\/\d+\?blankTile=false$/.test(r.url)&&!r.referer));
  assert.deepEqual(errors,[]);
  console.log('PASS map: unmapped records, choice, drag, zoom, keyboard, groups, one address, new results, no connection, attribution host, teardown');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
