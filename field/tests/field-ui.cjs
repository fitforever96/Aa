/* Reports & bids in a browser, on a computer and on a phone. Build first: node field/build.mjs. Then: node field/tests/field-ui.cjs
   Part one opens the page by itself with its dated records. Part two puts it into a small app of made-up answers. No network, nothing paid. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

const page = join(__dirname, '../dist/index.html');
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const src = (title, url = 'https://example.gov/record') => ({ title, url });

/* ---------- made-up answers ---------- */
const cite = (n, title, date, fixed) => ({ id: 'c' + n, type: 'inspection', title, code: '6-501.12', date, relevance: 'related', status: fixed ? 'Corrected ' + fixed : 'No correction shown on this record', ...(fixed ? { correctedDate: fixed } : {}), source: src('Citation ' + n) });
const diner = { id: 'det-food-9001', establishmentId: '9001', name: 'Birch Street Diner', address: '120 Birch St, Detroit, MI 48201', city: 'Detroit', state: 'MI', zip: '48201', listedStatus: 'Open', source: src('Establishment 9001'), repeated: { topic: 'cleaning', days: 3, last: day(-9) }, records: [cite(1, 'Cleaning premises', day(-9)), cite(2, 'Cleaning premises', day(-80), day(-70)), cite(3, 'Cleaning premises', day(-200))] };
const home = { kind: 'nursing', ccn: '990001', name: 'HARBOR VIEW CARE CENTER', street: '88 Harbor Road', address: '88 Harbor Road, Detroit, MI 48207', city: 'Detroit', state: 'MI', zip: '48207', certifiedBeds: 142, occupancy: 118.4, source: { ...src('CMS'), date: day(-60) }, records: [{ id: 'f1', ccn: '990001', type: 'fine', title: 'CMS fine #12', date: day(-300), status: 'Reported by CMS', amounts: [{ stage: 'proposed', amount: 21000 }, { stage: 'reduced', amount: 14250 }], relevance: 'context', source: src('CMS fine') }] };
const notice = { id: 'a1'.repeat(16), number: 'MW-27-Q-0014', title: 'Integrated pest management, Lakes Depot', agency: 'Department of Meridian Works', office: '12-LAKES CONTRACTING OFFICE', city: 'Detroit', state: 'MI', address: '1200 Birch Street, Detroit, MI 48201', posted: day(-9), deadline: day(20) + 'T14:00:00-05:00', stage: 'Solicitation', status: 'Open', open: true, setAside: '', scope: 'NAICS 561710', nextStep: 'Check the notice.', url: 'https://sam.gov/opp/' + 'a1'.repeat(16) + '/view', facts: [{ kind: 'visit', text: 'A mandatory site visit will be held at 10:00 AM.' }] };
const visit = { ...notice, id: 'b2'.repeat(16), number: 'MW-27-Q-0021', title: 'Rodent control, Harbor Annex', address: '', deadline: day(25) + 'T14:00:00-05:00', url: 'https://sam.gov/opp/' + 'b2'.repeat(16) + '/view', facts: [{ kind: 'visit', text: 'A site visit will be held on ' + new Date(Date.now() + 6 * 864e5).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + ' at 10:00am Central.' }] };
const canceled = { ...notice, id: 'c3'.repeat(16), number: 'MW-27-Q-0030', title: 'Bird control, North Pier', status: 'Canceled', open: false, stage: 'Canceled', facts: [], url: 'https://sam.gov/opp/' + 'c3'.repeat(16) + '/view' };
const contract = (id, end, more = {}) => ({ id, level: 'city', number: '600' + id, agency: 'City of Meridian', incumbent: 'NORTHGATE PEST SERVICES', scope: 'Pest control services', end: day(end), city: 'Detroit', state: 'MI', match: 'words', complete: true, notes: [], source: src('City contract list'), ...more });
const answers = {
  food: () => ({ from: 'live', found: 132, of: 752, warnings: [], facilities: [diner] }), health: () => ({ from: 'copy', asOf: day(-60), warnings: [], facilities: [home], records: [] }),
  bids: () => ({ from: 'copy', asOf: day(-1), warnings: ['Federal notices only.'], notices: [notice, visit, canceled], elsewhere: [] }), property: () => ({ from: 'live', warnings: [], found: 1, facilities: [{ kind: 'housing', id: 'hud-1', name: 'Harbor Terrace', address: '5 Harbor Ter, Detroit, MI 48207', city: 'Detroit', state: 'MI', zip: '48207', units: 214, score: 54, scoreDate: day(-90), manager: { name: 'Meridian Management', phone: '313-555-0190', sites: 6 }, source: src('HUD'), records: [] }] }),
  renewals: () => ({ from: 'live', warnings: [], contracts: [contract('1', 19, { notes: ['The city writes that this contract was extended.'] }), contract('2', 150), contract('3', 170, { incumbent: 'ORKIN LLC', level: 'state', agency: 'State of Meridian' })], ended: [contract('4', -40)] }),
  discover: input => ({ warnings: [], documents: [{ source: src('Survey report', 'https://example.gov/survey'), gov: true, cues: ['142 licensed beds'], topic: input.topic }] })
};
const setup = { view: 'field', field: true, configured: true, ai: 'Claude', research: 'ask', public: true, us: true, sam: true, renewals: true, handoff: true, companion: false, copies: { bids: { date: day(-1) }, health: { state: 'MI', date: day(-60) } } };
/** The app around the page: answers, shelves, and a list of everything it was asked. */
const app = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><script>
window.asked=[];const shelves=JSON.parse(sessionStorage.shelves||'{}'),f=document.createElement('iframe');f.src='/page?ps=1';f.style.cssText='border:0;width:100%;height:100vh;display:block';
const tell=d=>f.contentWindow.postMessage({channel:'intel:1',...d},location.origin);
addEventListener('message',async e=>{const m=e.data;if(e.source!==f.contentWindow||!m||m.channel!=='intel:1')return;
 if(m.action==='ready')return tell({action:'configure',...${JSON.stringify(setup)}});
 if(m.action==='store'){const {op,key,value}=m.input;if(op==='set'){shelves[key]=value;sessionStorage.shelves=JSON.stringify(shelves)}return tell({action:'result',id:m.id,result:op==='get'?shelves[key]??null:true})}
 if(!m.input||m.action!=='field')return;
 asked.push(m.input);const r=await fetch('/answer',{method:'POST',body:JSON.stringify(m.input)});const b=await r.json();tell({action:'result',id:m.id,...(b.error?{error:b.error}:{result:b})})});
document.body.append(f)</script>`;
function serve() {
  return new Promise(ok => { const s = http.createServer(async (q, r) => {
    if (q.url === '/answer') { let b = ''; for await (const c of q) b += c; const { action, input } = JSON.parse(b); r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify(serve.silent ? { error: 'The source isn\u2019t answering right now.' } : { checkedAt: new Date().toISOString(), ...answers[action](input) })); }
    r.setHeader('content-type', 'text/html'); r.end(q.url.startsWith('/page') ? readFileSync(page) : app);
  }).listen(0, '127.0.0.1', () => ok(s)); });
}

/* ---------- what every screen has to keep ---------- */
const sizes = { computer: { width: 1440, height: 900 }, laptop: { width: 1366, height: 768 }, tablet: { width: 820, height: 1180 }, phone: { width: 390, height: 844 }, small: { width: 320, height: 640 } };
const touch = n => ['tablet', 'phone', 'small'].includes(n);
async function open(browser, size) {
  const c = await browser.newContext({ viewport: sizes[size], hasTouch: touch(size), isMobile: touch(size), reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  return { c, p, errors };
}
/** Nothing wider than the screen, and on a touch screen nothing to hit that is smaller than 44 px. Dots of a chart and words inside a text are exempt. */
async function fits(frame, name, size) {
  const bad = await frame.evaluate(finger => {
    const w = document.documentElement.clientWidth, out = [];
    if (document.documentElement.scrollWidth > w + 1) out.push('page ' + document.documentElement.scrollWidth);
    for (const x of document.querySelectorAll('.fd *')) {
      const r = x.getBoundingClientRect();
      if (!r.width || !x.checkVisibility({ visibilityProperty: true })) continue;
      if (r.right > w + 1 && !x.closest('.fdTabs,.fdFilters,.fdMiniLine,.fdSource details')) out.push('wide ' + x.className);
      if (finger && x.matches('button,a.button,select,input:not([type=checkbox]):not([type=radio])') && !x.closest('.fdTabs,.fdFilters,.fdSince,.fdActive,.fdLane,.fdNear,.fdNameTop') && r.height < 43.5) out.push('small ' + (x.className || x.name) + ' ' + Math.round(r.height));
    }
    return out.slice(0, 5);
  }, touch(size));
  assert.deepEqual(bad, [], name + ' at ' + size);
}

/* ---------- part one: the dated records alone ---------- */
async function alone(browser, size) {
  const { c, p, errors } = await open(browser, size), press = s => touch(size) ? p.locator(s).first().tap() : p.locator(s).first().click();
  await c.setOffline(true);
  await p.goto(pathToFileURL(page).href + '#reports'); await p.locator('#fdList .fdItem').first().waitFor();
  await fits(p, 'dated records', size);
  assert.match(await p.locator('.fdLeadLine').innerText(), /15\s+of 84 dated places were cited for the same sanitation topic/);
  await press('[data-fd=filter][data-n=repeatSanitation]');
  assert.match(await p.locator('#fdCue').innerText(), /13 of 15 places have no pest code/); assert.equal(await p.locator('#fdList .fdItem').count(), 15);
  const heights = await p.locator('#fdList .fdItem').evaluateAll(a => a.map(x => x.getBoundingClientRect().height)); assert(Math.max(...heights) < 160, 'rows keep their own height');
  // one place, and back to the same spot
  await p.locator('#fdList .fdItem').nth(8).scrollIntoViewIfNeeded(); await press('#fdList .fdItem >> nth=8');
  const y = await p.evaluate(() => scrollY), name = await p.locator('#fdRight h2').innerText();
  assert(await p.locator('#fdStrip .fdLane').count() > 0); assert(await p.locator('#fdRight .fdPriority').count() > 0); await fits(p, 'one place', size);
  if (touch(size)) {
    assert.equal(await p.locator('#fdList').isVisible(), false); await press('.fdBack'); assert.equal(await p.locator('#fdList').isVisible(), true);
    assert(await p.evaluate(() => scrollY) > 0 && y === 0, 'the list is where it was'); await press('#fdList .fdItem[aria-pressed=true]');
  }
  await press('[data-fd=brief]'); await p.locator('.fd').waitFor({ state: 'detached' });
  assert((await p.locator('#app').innerText()).toLowerCase().includes(name.toLowerCase()), 'the brief is about the same place');
  await p.locator('[data-a=agency],[data-a=header][data-v=field]').first().click(); await p.locator('#fdRight h2').first().waitFor({ state: 'attached' });
  assert.equal(await p.locator('#fdRight h2').textContent(), name, 'back at the same place');
  if (touch(size) && await p.locator('.fdBack').isVisible()) await press('.fdBack');
  assert.equal(await p.locator('[data-fd=filter][data-n=repeatSanitation]').getAttribute('aria-pressed'), 'true');
  // filters: counted, removable, all gone with one tap
  await press('[data-fd=more]'); await p.locator('#fdMore [value=waste]').check({ force: true }); await p.locator('#fdMore [name=place]').fill('48214'); await fits(p, 'filters', size); await press('.fdSheetFoot .primary');
  assert.match(await p.locator('#fdMoreBtn').getAttribute('aria-label'), /2 active/); assert.equal(await p.locator('#fdList .fdItem').count(), 1);
  await press('.fdActive [data-fd=clear]'); assert.equal(await p.locator('#fdMoreBtn').getAttribute('aria-label'), 'More filters');
  await p.locator('#fdNoCorrected').check({ force: true }); assert(await p.locator('#fdList .fdItem').count() < 84); await p.locator('#fdNoCorrected').uncheck({ force: true });
  // what isn't connected can't be pressed
  await press('[data-fd=mode][data-n=bids]'); assert(await p.locator('#fdForm button[type=submit]').isDisabled()); await press('[data-fd=bidview][data-n=portals]');
  assert(await p.locator('#fdForm button[type=submit]').isDisabled()); assert(await p.locator('.fdPortals article').count() >= 8); await fits(p, 'portals', size);
  // the walkthrough: five steps, back, the arrow keys, and everything as it was
  await press('[data-fd=mode][data-n=local]'); await p.locator('#fdFilter').fill('riverview'); const before = await p.locator('#fdList .fdItem').count();
  await press(touch(size) ? '[data-fd=menu]' : '.fdTools [data-fd=tour]'); if (touch(size)) await press('.fdRows [data-fd=tour]');
  for (let i = 1; i <= 5; i++) { assert.match(await p.locator('.fdTour').innerText(), new RegExp(i + ' of 5')); await fits(p, 'walkthrough ' + i, size); if (i < 5) await p.keyboard.press('ArrowRight'); }
  await p.keyboard.press('ArrowLeft'); assert.match(await p.locator('.fdTour').innerText(), /4 of 5/); await p.keyboard.press('Escape');
  assert.equal(await p.locator('.fdTour').count(), 0); assert.equal(await p.locator('#fdFilter').inputValue(), 'riverview'); assert.equal(await p.locator('#fdList .fdItem').count(), before);
  assert.deepEqual(errors, []); await c.close(); console.log('PASS dated records', size);
}

/* ---------- part two: inside the app ---------- */
async function inside(browser, size, base) {
  const { c, p, errors } = await open(browser, size); await p.goto(base + '/');
  const ui = p.frameLocator('iframe'), press = (s, n = 0) => touch(size) ? ui.locator(s).nth(n).tap() : ui.locator(s).nth(n).click(), frame = () => p.frames()[1], asked = () => p.evaluate(() => window.asked.map(x => x.action + (x.input.signal ? ' ' + x.input.signal : '')));
  // the free sources come by themselves, the paid one never
  await ui.locator('.fdUrgent:not(.calm)').waitFor(); await ui.locator('#fdFrom', { hasText: 'Detroit as of' }).waitFor();
  assert.deepEqual((await asked()).slice(0, 2), ['food repeat', 'renewals'], 'both at the same moment'); assert.deepEqual((await asked()).sort(), ['bids', 'food repeat', 'health', 'renewals']);
  assert.match(await ui.locator('.fdUrgent').innerText(), /ENDS IN 1[89] DAYS[^]*City of Meridian: pest control contract[^]*It was extended/i); assert.match(await ui.locator('.fdLeadLine').innerText(), /132\s+places in Detroit were cited for the same sanitation topic on two or more dates/);
  assert.match(await ui.locator('#fdList').innerText(), /OPEN FOR A RESPONSE[^]*Lakes Depot[^]*PLACES TO REVIEW[^]*Birch Street Diner/i); await fits(frame(), 'review list', size);
  // an open notice always says that it comes from a dated copy, and a site visit in its text comes before the response date
  const copy = /SAM\.gov copy \w+ \d+, 20\d\d/; assert.match(await ui.locator('#fdFrom').textContent(), copy); assert.match(await ui.locator('.fdCells').innerText(), copy); await press('#fdList .fdItem.is-notice', 1);
  assert.match(await ui.locator('.fdName').innerText(), copy); assert.match(await ui.locator('.fdControl').innerText(), /[56]\s+days?[^]*Site visit[^]*From the notice.s text\. Confirm it\.[^]*Then: Response due/i); if (touch(size)) await press('.fdBack');
  // contracts: what can't wait, later, ours, ended; review dates
  await press('[data-fd=contract]'); await ui.locator('.fdEnds').waitFor(); assert.match(await ui.locator('.fdEnds').innerText(), /An end date isn.t a solicitation/); await fits(frame(), 'contract', size);
  if (touch(size)) await press('.fdBack'); assert.match(await ui.locator('#fdList').innerText(), /CAN.T WAIT[^]*ENDS WITHIN 180 DAYS[^]*YOURS TO DEFEND[^]*JUST ENDED/i);
  await press('#fdList .fdItem', 1); await press('[data-fd=watch]'); await ui.locator('.fdMarks').waitFor(); assert.equal(await ui.locator('.fdMarks button').count(), 4); assert.match(await ui.locator('#fdWatch').innerText(), /can.t remind you while it is closed/); await press('.fdMarks button', 3); assert.equal(await ui.locator('.fdMarks button').nth(3).getAttribute('aria-pressed'), 'false');
  if (touch(size)) await press('.fdBack');
  // bid review: the notice's own sentence, a missed walk, a decision, all kept
  await press('[data-fd=bidview][data-n=bids]'); await ui.locator('#fdList .fdItem').first().waitFor(); assert.match(await ui.locator('.fdSource').innerText(), /Copy from/); if (touch(size)) await press('#fdList .fdItem');
  assert.match(await ui.locator('.fdControl').innerText(), /The notice names a site visit before this\. Read it below\./);
  await press('[data-fd=review]'); assert.match(await ui.locator('.fdSheet').innerText(), /A mandatory site visit will be held/); await press('[data-fd=closesheet]'); await ui.locator('[data-fd=watch]').waitFor(); assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.shelves).watch.items.length), 1, 'looking at it saves nothing'); await press('[data-fd=review]'); await press('[data-n="walk|set"]'); await ui.locator('[data-fact=walk] [name=at]').fill(day(-3) + 'T10:00'); await ui.locator('[data-fact=walk] [name=mandatory]').check({ force: true });
  assert.match(await ui.locator('#fdControl').innerText(), /mandatory site walk was on/); await press('[data-n="insurance|none"]'); await press('[data-fd=call][data-n=pass]'); await ui.locator('.fdSheet [name=note]').fill('Walk missed'); await fits(frame(), 'bid review', size); await press('[data-fd=closesheet]');
  await ui.locator('.fdSaid', { hasText: 'Your note' }).waitFor(); assert.match(await ui.locator('.fdSaid').innerText(), /No requirement\s+Your note/); if (touch(size)) await press('.fdBack');
  await press('[data-fd=mode][data-n=watch]'); assert.equal(await ui.locator('#fdList .fdItem').count(), 2); await fits(frame(), 'watchlist', size);
  // a canceled notice: no countdown, no calendar file, also when it is saved
  await press('[data-fd=mode][data-n=bids]'); await press('[data-fd=bidview][data-n=bids]'); await press('[data-fd=filter][data-n=past]'); if (touch(size)) await press('#fdList .fdItem'); assert.match(await ui.locator('.fdControl').innerText(), /^\s*Canceled\. Nothing is due\./); await press('[data-fd=watch]'); await ui.locator('#fdWatch').waitFor();
  assert.equal(await ui.locator('#fdWatch [data-fd=ics]').count(), 0); assert.doesNotMatch(await ui.locator('.fdControl').innerText(), /days/); await press('[data-fd=unwatch]'); if (touch(size) && await ui.locator('.fdBack').isVisible()) await press('.fdBack');
  // places with a score, and fines in their stages
  await press('[data-fd=mode][data-n=property]'); await ui.locator('#fdList .fdItem').first().waitFor(); if (touch(size)) await press('#fdList .fdItem'); assert.match(await ui.locator('#fdScore').innerText(), /54[^]*60 passes/); await fits(frame(), 'housing', size); if (touch(size)) await press('.fdBack');
  await press('[data-fd=mode][data-n=health]'); await ui.locator('#fdList .fdItem').first().waitFor(); if (touch(size)) await press('#fdList .fdItem'); assert.match(await ui.locator('#fdFines').innerText(), /\$21,000[^]*\$14,250[^]*cause is unconfirmed/); if (touch(size)) await press('.fdBack');
  // the paid search only runs when it is pressed, once, and its results are pages to check
  await press('[data-fd=mode][data-n=discover]'); assert.match(await ui.locator('.fdHint').innerText(), /Paid/); await ui.locator('[name=query]').fill('Harbor View Care Center'); assert(!(await asked()).includes('discover'));
  await press('#fdForm button[type=submit]'); await ui.locator('#fdList .fdItem').first().waitFor(); assert.equal((await asked()).filter(x => x === 'discover').length, 1); if (touch(size)) await press('#fdList .fdItem'); await press('[data-fd=doc][data-n=checked]'); assert.match(await ui.locator('#fdRight').innerText(), /never an open bid/); await fits(frame(), 'documents', size);
  // the next opening has the last answers at once and what was kept
  await p.reload(); await ui.locator('.fdUrgent:not(.calm)').waitFor(); assert.match(await ui.locator('.fdLeadLine').innerText(), /132/); assert.equal((await asked()).includes('food repeat'), false, 'an answer of a minute ago is not asked again');
  await press('[data-fd=mode][data-n=watch]'); assert.equal(await ui.locator('#fdList .fdItem').count(), 2);
  // answers of another day, and the sources are silent: the old ones stay and say so
  const old = await p.evaluate(() => { const at = new Date(Date.now() - 20 * 864e5), s = JSON.parse(sessionStorage.shelves); for (const k of ['city', 'renewals']) s.seen.last[k].result.checkedAt = at.toISOString(); sessionStorage.shelves = JSON.stringify(s); return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); });
  serve.silent = true; await p.reload(); await ui.locator('.fdLeadLine .fdLate').waitFor(); assert.match(await ui.locator('.fdLeadLine').innerText(), new RegExp('132[^]*Detroit didn.t answer just now\\. This is the answer of ' + old)); await ui.locator('.fdUrgent .fdLate').waitFor(); assert.match(await ui.locator('.fdUrgent').innerText(), new RegExp('list of ' + old + '[^]*The contract lists didn.t answer just now', 'i')); await fits(frame(), 'silent sources', size);
  await press('[data-fd=contract]'); if (touch(size)) await press('.fdBack'); assert.match(await ui.locator('#fdNotice').innerText(), new RegExp('didn.t answer just now\\. This is the answer of ' + old)); serve.silent = false;
  await press('[data-fd=mode][data-n=local]'); await press('.fdLeadLine [data-fd=again]'); await ui.locator('.fdLate').first().waitFor({ state: 'detached' }); assert.deepEqual(errors, []); await c.close(); console.log('PASS inside the app', size);
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined }), s = await serve(), base = 'http://127.0.0.1:' + s.address().port, only = process.argv[2];
  try { for (const size of Object.keys(sizes)) if (!only || only === size) { await alone(b, size); await inside(b, size, base); } }
  finally { await b.close(); s.close(); s.closeAllConnections(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
