/* Chromium contract for web maps. Network responses are intercepted. Also verifies bundled Detroit map tiles. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
  try{
    const page=await b.newPage({viewport:{width:960,height:800},hasTouch:true});
    page.setDefaultTimeout(3500);
    let fail=false;
    const requests=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const req=route.request();
      requests.push({url:req.url(),referer:req.headers().referer});
      if(fail)return route.abort();
      return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#cddead"/><path d="M0 0L256 256M0 256L256 0" stroke="#379eb7" stroke-width="4"/></svg>'});
    });
    await page.setContent('<main style="position:relative;width:750px;height:520px;overflow:hidden"></main>');
    await page.addScriptTag({path:path.join(__dirname,'../src/geo.js')});
    const mount=async opts=>page.evaluate(args=>{
      window.dispose?.();
      window.chosen=[];
      window.dispose=Geo.mount(document.querySelector('main'),{...args,onSelect:id=>window.chosen.push(id)});
    },opts);
    await mount({items:[{id:'1',name:'No address'},{id:'2',lat:null,lon:null},{id:'3',lat:123,lon:100},{id:'4',lat:0,lon:0}]});
    await page.getByText('No mapped address').waitFor();
    assert.equal(requests.length,0);
    const a={id:'a',lat:42.45,lon:-83.1,name:'Fictional Plant A',address:'Hidden street 123'},c={id:'b',lat:42.31,lon:-83.23,name:'Fictional Plant B'};
    await mount({items:[a,c,{id:'missing'}],selected:'a'});
    await page.waitForFunction(()=>document.querySelector('.psGeoTile')&&document.querySelector('.psGeoState').textContent==='');
    const button=page.getByRole('button',{name:'Fictional Plant B'});
    await button.tap();
    assert.deepEqual(await page.evaluate(()=>window.chosen),['b']);assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert(requests.every(r=>r.url.includes('USGSTopo/MapServer/tile/')));
    const start=await button.boundingBox();
    await page.mouse.move(300,282);await page.mouse.down();await page.mouse.move(361,282,{steps:5});await page.mouse.up();
    await page.waitForFunction(x=>document.querySelectorAll('.psGeoPin')[1].getBoundingClientRect().left>x+50,start.x);
    await page.getByTitle('Fit all locations').click();
    await page.waitForFunction(x=>Math.abs(document.querySelectorAll('.psGeoPin')[1].getBoundingClientRect().left-x)<1,start.x);
    await page.getByTitle('Zoom in').click();await page.waitForFunction(()=>document.querySelector('.psGeoPin').getBoundingClientRect().top<100);
    await mount({items:[a],site:true,selected:'a'});
    await page.getByText('Verify current conditions on site').waitFor();
    assert.equal(await page.getByTitle('Zoom in').isDisabled(),false);
    const n=65536,row=Math.floor((.5-Math.asinh(Math.tan(a.lat*Math.PI/180))/(Math.PI*2))*n),col=Math.floor((a.lon+180)*n/360);
    assert(requests.some(r=>r.url.includes('USGSImageryOnly/MapServer/tile/16/'+row+'/'+col+'?blankTile=false')));
    if(process.env.GEO_CHECK_DIR)await page.screenshot({path:path.join(process.env.GEO_CHECK_DIR,'aerial.png')});
    fail=true;
    await mount({items:[a,c,{id:'m',name:'No fix'}],selected:'m'});
    await page.getByText('Map unavailable',{exact:false}).waitFor();
    await page.getByText('Selected address unmapped',{exact:false}).waitFor();
    await page.getByText('Fictional Plant A').waitFor();
    if(process.env.GEO_CHECK_DIR)await page.screenshot({path:path.join(process.env.GEO_CHECK_DIR,'fallback.png')});
    await page.evaluate(()=>document.querySelector('main').style.width='340px');
    await page.locator('.psGeoCompact').waitFor();
    await page.evaluate(()=>window.dispose());
    assert.equal(await page.locator('.psGeo').count(),0);
    // A single filtered address opens at zoom 13. The Detroit cache ends
    // at zoom 12, so each failed foreground tile needs its own parent crop.
    await page.evaluate(()=>document.querySelector('main').style.width='750px');
    await page.addScriptTag({path:path.join(__dirname,'../src/terrain.js')});
    const greenfield={id:'g',lat:42.351833831,lon:-83.197662445,name:'8101 Greenfield'};
    await mount({items:[greenfield],selected:'g'});
    await page.getByText('Enlarged map · Approximate locations').waitFor();
    assert.equal(await page.locator('.psGeoTiles').getAttribute('data-z'),'13');
    assert(await page.evaluate(pt=>{
      const x=(pt.lon+180)/360*8192,y=(.5-Math.asinh(Math.tan(pt.lat*Math.PI/180))/(Math.PI*2))*8192;
      const tiles=Array.from(document.querySelectorAll('.psGeoTile'));
      return tiles.length>1&&tiles.every(t=>{
        const col=Math.round((t.offsetLeft-375)/256+x),row=Math.round((t.offsetTop-260)/256+y);
        return t.dataset.parent==='1'&&t.dataset.state==='ok'&&t.width===512&&t.style.clipPath&&
          t.src===window.Terrain['12/'+Math.floor(row/2)+'/'+Math.floor(col/2)]&&
          t.style.transform==='translate('+(-256*(col%2))+'px, '+(-256*(row%2))+'px)';
      });
    },greenfield));
    await page.getByTitle('Zoom out').click();
    await page.waitForFunction(()=>document.querySelector('.psGeoTiles').dataset.z==='12'&&document.querySelector('.psGeoState').textContent==='');
    assert.equal(await page.locator('.psGeoTile[data-parent]').count(),0);
    await mount({items:[{id:'outside',lat:41.88,lon:-87.63}],selected:'outside'});
    await page.getByText('Map unavailable',{exact:false}).waitFor();
    assert.equal(await page.locator('.psGeoTile[data-parent]').count(),0);
    await page.evaluate(()=>window.dispose());
    assert(requests.every(r=>/^https:\/\/basemap\.nationalmap\.gov\/arcgis\/rest\/services\/USGS(Topo|ImageryOnly)\/MapServer\/tile\/\d+\/\d+\/\d+\?blankTile=false$/.test(r.url)&&!r.referer));
    assert.deepEqual(errors,[]);
    console.log('PASS map tile geometry, unmapped records, touch select, viewport, zoom, attribution host, failure fallback and teardown');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
