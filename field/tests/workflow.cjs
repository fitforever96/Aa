/* Offline regression of the actual distribution, including browser download and print markup.
   Requires Playwright and Chromium. Run CHROMIUM_BIN=/path/to/chromium node tests/workflow.cjs */
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs/promises');
const url = pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href;

async function run(browser, mobile) {
  const label = mobile ? 'phone' : 'desktop';
  const ctx = await browser.newContext({
    viewport: mobile ? {width:390,height:844} : {width:1440,height:900},
    hasTouch:mobile, isMobile:mobile, reducedMotion:'reduce', acceptDownloads:true,
    serviceWorkers:'block', offline:true
  });
  try {
    const failed = [], external = new Set();
    await ctx.route(/^https?:/, route => {
      external.add(new URL(route.request().url()).hostname);
      return route.abort('internetdisconnected');
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror', err => failed.push(err.message));
    await p.addInitScript(() => {
      window.printCount = 0;
      window.print = () => { window.printCount++; };
    });
    const loc = selector => p.locator(selector);
    const activate = target => {
      const node = typeof target === 'string' ? loc(target) : target;
      return mobile ? node.tap() : node.click();
    };
    async function fits(step) {
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(overflow <= 1, label+' page overflows by '+overflow+'px on '+step);
    }
    async function checkSources(where) {
      const links = await loc(where+' .sources a').evaluateAll(nodes =>
        nodes.map(n => [n.href, n.target, n.rel]));
      assert(links.length > 0, where+' has no cited record');
      for (const [href,target,rel] of links) {
        assert.equal(new URL(href).protocol, 'https:');
        assert.equal(target,'_blank');
        assert.match(rel,/noreferrer/);
        assert.match(rel,/noopener/);
      }
      return links.map(([href])=>href);
    }
    await p.goto(url);
    await loc('#detail h2').waitFor();
    assert.equal(await loc('#app h1').innerText(), 'Opportunity Radar');
    const total = await loc('#leads .lead').count();
    assert(total > 2);
    assert.equal(Number(await loc('#cnt').innerText()),total);
    await fits('radar');
    await activate('[data-a=guide]');
    assert.match(await loc('#modal').innerText(),/Map key/);
    await activate(loc('#modal [data-a=startTour]').first());
    for(let i=1;i<=7;i++){
      assert.match((await loc('.touring .caps').innerText()).toLowerCase(),new RegExp(i+' of 7'));
      const bounds=await loc('.touring').boundingBox();
      const viewport=p.viewportSize();
      assert.ok(bounds&&bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1);
      assert.equal(await loc('.tourTarget').count(),1);
      if(i<7)await activate('#modal [data-a=nextTour]');
    }
    await activate('#modal .primary');
    assert.equal(await loc('#leads .lead').count(),total);

    // Pick a different real record with embedded municipal geometry, without any remote lookup.
    const choice = await p.evaluate(() => {
      const inputs = [...document.querySelectorAll('#leads [data-a=choose]')];
      const ids = new Map(Domain.group(Records.leads,Domain.stamp,90).map(l=>[l.id,l]));
      return inputs.slice(1).map(n=>ids.get(n.dataset.v))
        .find(l=>l?.address && Cadastre[l.id]?.parcel?.length && l.category==='construction');
    });
    assert(choice, 'Need at least one additional mapped property in the captured Detroit records');
    const row = loc('#leads [data-a=choose][data-v="'+choice.id+'"]');
    await activate(row);
    const name = (await row.locator('b').last().textContent()).trim();
    assert.equal((await loc('#detail h2').textContent()).trim(),name);
    assert.equal(await loc('.lead.on [data-a=choose]').getAttribute('data-v'),choice.id);
    assert((await loc('#detail .where').textContent()).includes(choice.address));
    await activate('.lead.on [data-a=pin]');
    await activate('[data-a=tab][data-v=saved]');
    assert.equal(await loc('#leads .lead').count(),1);
    assert.equal(await row.count(),1);
    await activate('[data-a=tab][data-v=all]');
    await activate('.feedTop [data-a=filters]');
    await loc('#kind').selectOption('acquisition');
    await loc('#sort').selectOption('date');
    await activate('#filters [type=submit]');
    const filtered = await loc('#leads .mtype').allTextContents();
    assert(filtered.length > 0 && filtered.length < total);
    assert(filtered.every(v=>v==='Property sales'));
    await activate('.feedTop [data-a=filters]');
    await activate('#filters [data-a=clear]');
    assert.equal(await loc('#leads .lead').count(),total);
    await loc('#filter').fill(name);
    assert.equal(await loc('#leads .lead').count(),1);
    assert.equal(await row.count(),1);
    const [download] = await Promise.all([p.waitForEvent('download'),activate('[data-a=csv]')]);
    assert.match(download.suggestedFilename(),/^Opportunities-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = (await fs.readFile(await download.path(),'utf8')).replace(/^\uFEFF/,'');
    const [header,line,...extra] = csv.split('\r\n');
    assert.match(header,/^"Rank","Opportunity","Category"/);
    assert.equal(extra.length,0,'Export must honor the active filter');
    for (const field of [name,choice.address,choice.sources[0].url]) assert(line.includes(field),field+' missing from CSV');
    await download.delete();
    await activate('#detail [data-a=call]');
    assert.equal(await loc('#dialogTitle').textContent(),'Call plan');
    assert.equal(await loc('#modal h3').first().textContent(),name);
    assert((await loc('#modal .quote').textContent()).includes(choice.opener));
    assert((await loc('#modal').textContent()).includes(choice.reason));
    await activate('#modal [data-a=close]');
    await activate('#detail .ia [data-a=record]');
    assert((await checkSources('#modal')).includes(new URL(choice.sources[0].url).href));
    await activate('#modal [data-a=close]');
    await activate('#detail [data-a=brief]');
    assert.equal(await loc('.siteOverview h2').textContent(),name);
    assert.equal(await loc('#address').inputValue(),choice.address);
    assert.equal(await loc('#facts details').count(),10);
    await fits('site');
    assert.equal(await loc('.siteHead h1').innerText(),'Autonomous Site Intelligence');
    if(choice.id==='det-permit-BLD2026-01936'){
      assert.match(await loc('.glance').innerText(),/75,482 sq ft/);
      await activate('.glance [data-a=areas]');
      assert.match(await loc('#modal').innerText(),/75,482 sq ft/);
      await activate('#modal [data-a=close]');
      await activate('#siteTabs [data-v=contacts]');
      assert.equal(await loc('.contactGroup a[href^="tel:"]').first().getAttribute('href'),'tel:+13135844040');
      assert.match(await loc('#facts').innerText(),/Tom Angott/);
      await fits('contacts');
      await activate('#siteTabs [data-v=facts]');
    }

    const can = loc('#stage .psiCad canvas');
    await can.waitFor();
    assert(await can.evaluate(c => c.width>200 && c.height>130));
    // One picture, three ways to look at it. The buttons say which one is on.
    await activate('.switch [title="North up"]');
    assert.equal(await loc('.switch [title="North up"]').getAttribute('aria-pressed'),'true');
    for(const mode of ['aerial','orbit']){
      await activate('[data-a=scene][data-v='+mode+']');
      await p.waitForFunction(m=>document.querySelector('#stage .psiCad canvas')?.dataset.mode===m,mode);
      assert.equal(await loc('[data-a=scene][data-v='+mode+']').getAttribute('aria-pressed'),'true');
    }
    await activate('#siteTabs [data-v=sources]');
    const sources = await checkSources('#facts');
    assert(sources.includes(new URL(choice.sources[0].url).href));
    await activate('.summary [data-a=walk]');
    const checks = loc('#facts input[data-step]');
    const steps = await checks.count();
    assert(steps>=2);
    await activate(checks.first());
    assert.equal(await loc('#done').textContent(),'1 of '+steps+' complete');
    const note = 'Verify access & service limits.\n<review> Confirm scope before quoting.';
    await loc('#observations').fill(note);
    await activate('[data-a=guide]');
    await activate(loc('#modal [data-a=startTour]').first());
    await p.keyboard.press('Escape');
    await loc('#observations').waitFor();
    assert.equal(await loc('#observations').inputValue(),note);

    await activate('#siteTabs [data-v=facts]');
    await activate('#siteTabs [data-v=walk]');
    assert(await checks.first().isChecked());
    assert.equal(await loc('#observations').inputValue(),note);
    await fits('checklist');
    await activate('#facts [data-a=print]');
    assert.equal(await p.evaluate(()=>window.printCount),1);
    assert.equal(await loc('#paper h1').textContent(),name);
    assert.equal(await loc('#paper pre').textContent(),note);
    assert.equal(await loc('#paper review').count(),0);
    assert((await loc('#paper').textContent()).includes('[x]'));
    assert.deepEqual(await checkSources('#paper'),sources);
    await loc('#paper img.outline').evaluate(img=>img.decode());
    await p.emulateMedia({media:'print'});
    assert(await loc('#paper').isVisible());
    assert(!(await loc('#app').isVisible()));
    await p.emulateMedia({media:'screen'});
    assert(!(await loc('#paper').isVisible()));
    // The notes and the checkmark are still there after the page was closed and opened again.
    await p.reload();await loc('#detail h2').waitFor();
    await activate(row);await activate('#detail [data-a=brief]');await activate('.summary [data-a=walk]');
    assert(await checks.first().isChecked());assert.equal(await loc('#observations').inputValue(),note);
    await activate('.summary [data-a=header][data-v=radar]');
    await loc('#detail h2').waitFor();
    assert.equal((await loc('#detail h2').textContent()).trim(),name);
    await activate('[data-a=tab][data-v=saved]');
    await activate('.lead.on [data-a=pin]');
    assert.equal(await loc('#leads .lead').count(),0);
    assert.deepEqual(failed,[]);
    assert([...external].every(host=>['basemap.nationalmap.gov','imagery.nationalmap.gov'].includes(host)), 'Unexpected request attempted while reviewing captured data: '+[...external]);
    console.log('PASS',label,total,'captured leads · select · pin/unpin · filter · CSV · call plan · sources · parcel and aerial · checklist · escaped notes · print');
  } finally {await ctx.close();}
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
  try {for (const mobile of [false,true]) await run(browser,mobile);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
