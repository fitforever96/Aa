/* Asks every public source of Field Intelligence once and prints source, date, count and one example.
   node scripts/field/check-live.mjs                                          with the copies in public/field-data
   node scripts/field/check-live.mjs --site https://fitforever96.github.io/Aa   with the copies of a published site
   No key, no paid AI, about 40 requests. The examples are found in the answers, none is written down here.
   Ends with 1 when a source fails or an answer isn't what the app expects. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromCopy } from '../../field/bids.mjs';
import { fromCare } from '../../field/copy.mjs';
import { food } from '../../field/food.mjs';
import { health } from '../../field/health.mjs';
import { homes } from '../../field/homes.mjs';
import { national } from '../../field/national.mjs';
import { property } from '../../field/property.mjs';
import { renewals } from '../../field/renewals.mjs';

const at = process.argv.indexOf('--site'), site = at < 0 ? '' : process.argv[at + 1].replace(/\/+$/, '');
const folder = fileURLToPath(new URL('../../public/field-data/', import.meta.url));
const copy = async (file) => {
  if (!site) return JSON.parse(await fs.readFile(path.join(folder, file), 'utf8'));
  const r = await fetch(`${site}/field-data/${file}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${file} isn't on the site (${r.status})`);
  return r.json();
};
let requests = 0, failed = 0;
const fetchImpl = (...a) => { requests++; return fetch(...a); };
const opts = { fetchImpl };
const expect = (ok, what) => { if (!ok) throw new Error('unexpected: ' + what); };
const newest = (list) => list.filter(Boolean).sort().at(-1) ?? 'no date';
const short = (s, n = 110) => { const t = String(s ?? '').replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n) + '…' : t; };
const money = (n) => (n ? '$' + Math.round(n).toLocaleString('en-US') : 'amount not given');

async function check(what, source, run) {
  const start = Date.now();
  try {
    const r = await run();
    console.log(`ok    ${what}\n      ${source} · ${r.date} · ${r.count} · ${Math.round((Date.now() - start) / 100) / 10} s\n      ${r.example}`);
    return r.value;
  } catch (e) {
    failed++;
    console.log(`FAIL  ${what}\n      ${source} · ${e.message}`);
  }
}

console.log(`Field Intelligence, sources asked on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Copies from ${site || 'public/field-data'}.\n`);

// ───────── Restaurants ─────────
const DHD = 'Detroit Health Department, live';
const wide = await check('Sanitation across Detroit, without a pest code', DHD, async () => {
  const { facilities } = await food({ query: '', days: 90, signal: 'sanitation' }, opts), clean = facilities.filter((f) => !f.citationDays.pest);
  expect(clean.length, 'no location without a pest code');
  const f = clean[0], r = f.records.find((x) => x.topic === 'sanitation');
  return { date: 'newest finding ' + newest(facilities.flatMap((x) => x.records.map((y) => y.date))), count: `${facilities.length} locations, ${clean.length} without a pest code`, example: `${f.name}, ${f.address}: ${r.title}, ${r.date}, ${r.status}`, value: facilities };
});
const known = wide?.find((f) => f.records.length > 2) ?? wide?.[0];
if (known) await check('One restaurant by its name and by its address', DHD, async () => {
  const [byName, byAddress] = [await food({ query: known.name.replace(/[^\p{L}\d .,'&()#/-]/gu, ' '), days: 365 }, opts), await food({ query: known.address.split(',')[0], days: 365 }, opts)];
  const [a, b] = [byName, byAddress].map((r) => r.facilities.find((f) => f.establishmentId === known.establishmentId));
  expect(a && b, 'the same license was not found both ways');
  expect(a.records.length === b.records.length, 'the two histories differ');
  return { date: 'newest inspection ' + newest(a.records.map((r) => r.date)), count: `${a.records.length} records in 365 days, the same both ways`, example: `${a.name}, ${a.address}, Detroit license ${a.establishmentId}` };
});
const history = [];
for (const signal of ['pest', 'prevention']) history.push(...(await food({ query: '', days: 365, signal }, opts).catch(() => ({ facilities: [] }))).facilities);
history.push(...(wide ?? []));
await check('Findings with and without a recorded correction', DHD, async () => {
  const all = history.flatMap((f) => f.records.filter((r) => r.code).map((r) => ({ f, r }))), fixed = all.find((x) => x.r.correctedDate), open = all.find((x) => /^No correction/.test(x.r.status));
  expect(fixed && open, 'one of the two is missing');
  return { date: 'newest ' + newest(all.map((x) => x.r.date)), count: `${all.filter((x) => x.r.correctedDate).length} corrected, ${all.filter((x) => /^No correction/.test(x.r.status)).length} without a correction on record`, example: `${fixed.f.name}: ${fixed.r.title}, ${fixed.r.date}, ${fixed.r.status} / ${open.f.name}: ${open.r.title}, ${open.r.date}, ${open.r.status}` };
});
await check('Two findings on one day, and one topic on several days', DHD, async () => {
  const group = (f, by) => { const m = new Map(); for (const r of f.records.filter((x) => x.code)) m.set(by(r), [...(m.get(by(r)) ?? []), r]); return [...m.values()]; };
  const day = history.flatMap((f) => group(f, (r) => r.date).filter((g) => g.length > 1).map((g) => ({ f, g })))[0];
  const again = history.flatMap((f) => group(f, (r) => r.code).filter((g) => new Set(g.map((r) => r.date)).size > 1).map((g) => ({ f, g })))[0];
  expect(day && again, 'one of the two is missing');
  return { date: day.g[0].date, count: `${day.g.length} findings on one day, ${new Set(again.g.map((r) => r.date)).size} days for one code`, example: `${day.f.name}: ${day.g.map((r) => r.title).join(' + ')} on ${day.g[0].date} / ${again.f.name}: ${again.g[0].title} on ${[...new Set(again.g.map((r) => r.date))].join(', ')}` };
});
await check('The same sanitation topic on several days, across the city', DHD, async () => {
  const { facilities, warnings } = await food({ query: '', days: 365, signal: 'repeat' }, opts), f = facilities[0];
  expect(f?.repeated.days > 1, 'none');
  return { date: 'newest ' + newest(facilities.map((x) => x.repeated.last)), count: warnings.find((w) => w.includes('two or more days'))?.split('.')[0], example: `${f.name}, ${f.address}: ${f.repeated.topic} on ${f.repeated.days} days, last ${f.repeated.last}, pest codes on ${f.citationDays.pest} days` };
});
await check('An address with several licenses', DHD, async () => {
  const lines = new Map();
  for (const f of history) { const line = f.address.split(',')[0]; lines.set(line, new Set([...(lines.get(line) ?? []), f.establishmentId])); }
  // A few addresses are tried, those that already showed more than one license first.
  for (const line of [...lines].sort((a, b) => b[1].size - a[1].size).slice(0, 12).map(([l]) => l)) {
    const { facilities } = await food({ query: line, days: 365 }, opts);
    if (facilities.length > 1) return { date: 'newest inspection ' + newest(facilities.flatMap((f) => f.records.map((r) => r.date))), count: `${facilities.length} licenses at one address`, example: `${line}: ${facilities.slice(0, 4).map((f) => `${f.name} (${f.records.length} records)`).join(', ')}` };
  }
  throw new Error('no address with two licenses among twelve');
});

// ───────── Health care ─────────
const care = await copy('care-mi.json').catch(() => null), CMS = `CMS, copy of ${care?.date ?? 'none'}`;
await check('A nursing home with fines', CMS, async () => {
  const from = { fetchImpl: fromCare(care, fetchImpl) }, { facilities } = await health({ kind: 'nursing', state: 'MI', sanitationOnly: true }, from);
  for (const f of facilities) {
    const { facilities: [one] } = await health({ kind: 'nursing', state: 'MI', ccn: f.ccn }, from), fines = one.records.filter((r) => r.type === 'fine' && r.amount);
    if (fines.length) return { date: 'newest survey ' + newest(facilities.map((x) => x.records[0]?.date)), count: `${care.counts.nursing} homes, ${facilities.length === 100 ? 'at least 100' : facilities.length} with a food handling finding`, example: `${one.name}, ${one.city}, ${one.certifiedBeds} beds: ${one.records.filter((r) => r.type === 'survey').length} findings, ${fines.length} fines, latest ${money(fines[0].amount)} on ${fines[0].date}` };
  }
  throw new Error('no fine found');
});
await check('A hospital with its beds', 'CMS cost reports, live', async () => {
  const from = { fetchImpl: fromCare(care, fetchImpl) }, { facilities } = await health({ kind: 'hospital', state: 'MI' }, from);
  for (const f of facilities.slice(0, 15)) {
    const { facilities: [one] } = await health({ kind: 'hospital', state: 'MI', ccn: f.ccn }, from);
    if (one.hospitalBeds) return { date: 'period end ' + one.bedPeriodEnd, count: `${care.counts.hospitals} hospitals in the copy of ${care.hospitalDate}`, example: `${one.name}, ${one.city}: ${one.hospitalBeds} beds` };
  }
  throw new Error('no bed count among fifteen');
});
const license = await copy('homes-mi.json').catch(() => null);
const oakland = await check('Assisted living', `Michigan LARA, copy of ${license?.date ?? 'none'}`, async () => {
  const r = homes({ kind: 'assisted', state: 'MI' }, license), f = r.facilities.find((x) => x.ruleViolation);
  expect(r.found > 500 && f, 'too few homes');
  return { date: license.date, count: `${r.found} homes, ${license.counts.violations} with a noted violation`, example: `${f.name}, ${f.city}: licensed for ${f.licensedCapacity}, until ${f.licenseTo}`, value: license.rows.filter((x) => x[13] === 'Oakland' && /^\d+ [A-Z]/i.test(x[3]) && !/\b(?:suite|ste|unit)\b/i.test(x[3])) };
});

// ───────── Addresses ─────────
await check('An address in Oakland County', 'US Census, Oakland County, USA Structures, live', async () => {
  for (const home of (oakland ?? []).slice(0, 8)) {
    const { site: s, warnings } = await national({ address: `${home[3]}, ${home[4]}, MI ${home[5]}` }, opts);
    if (s?.parcel.length) return { date: 'answered now', count: `parcel ${s.parcelId ?? 'without a number'}, ${s.footprints.length} building outline${s.footprints.length === 1 ? '' : 's'}`, example: `${s.address}. ${short(warnings.join(' ') || 'No gaps.')}` };
  }
  throw new Error('no parcel among eight addresses');
});
await check('An address outside Michigan', 'US Census, USA Structures, live', async () => {
  const { site: s, warnings } = await national({ address: '350 5th Ave, New York, NY 10118' }, opts);
  expect(s && Number.isFinite(s.lat), warnings.join(' '));
  return { date: 'answered now', count: `${s.footprints.length} building outline${s.footprints.length === 1 ? '' : 's'}`, example: `${s.address} at ${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}. ${short(warnings.join(' '))}` };
});
await check('An address that does not exist', 'US Census, live', async () => {
  const { site: s, warnings } = await national({ address: '1 Nowhere At All St, Detroit, MI' }, opts);
  expect(s === null && /No unique/.test(warnings[0]), 'something was found');
  return { date: 'answered now', count: 'nothing, as it should be', example: warnings[0] };
});

// ───────── Contracts and notices ─────────
const table = await copy('contracts-mi.json').catch(() => undefined);
await check('Contracts that end within a year in Michigan', `USAspending.gov and City of Detroit, live, and the state's table, copy of ${table?.date ?? 'none'}`, async () => {
  const { contracts, ended, warnings, partial } = await renewals({ state: 'MI', within: 365 }, { ...opts, state: table });
  expect(contracts.length && !partial, warnings.join(' '));
  for (const c of contracts) console.log(`      ${c.end}  ${c.level.padEnd(7)} ${c.number.padEnd(18)} ${short(c.incumbent, 46).padEnd(47)} ${money(c.amount).padStart(17)}  ${short(c.site || c.office || c.agency, 44)}`);
  const n = (level) => contracts.filter((c) => c.level === level).length;
  return { date: 'first end ' + contracts[0].end, count: `${n('federal')} federal, ${n('city')} city, ${n('state')} state, ${ended.length} ended without a successor`, example: `${contracts[0].incumbent}: ${short(contracts[0].scope)}` };
});
const notices = await copy('notices.json').catch(() => null);
await check('Open federal notices', `SAM.gov public daily file, copy of ${notices?.date ?? 'none'}`, async () => {
  const mi = fromCopy({ state: 'MI', days: 90 }, notices), states = mi.elsewhere.filter((s) => s.open);
  const open = states.flatMap((s) => fromCopy({ state: s.state, days: 365 }, notices).notices.filter((n) => ['Open', 'Verify'].includes(n.status)));
  expect(open.length && open.every((n) => n.deadline), 'no notice with a deadline');
  const first = open.sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))[0];
  return { date: 'newest posting ' + notices.newest, count: `${notices.counts.read.toLocaleString('en-US')} read, ${notices.counts.notices} kept, ${open.length} open in ${states.length} states, ${mi.notices.length} in Michigan (${mi.notices.map((n) => n.status.toLowerCase()).join(', ') || 'none'})`, example: `${first.title}, ${first.city} ${first.state}, due ${first.deadline}` };
});

// ───────── Buildings ─────────
await check('Assisted apartments with their inspection score', 'HUD, live', async () => {
  const { facilities, found } = await property({ kind: 'housing', state: 'MI' }, opts), low = facilities.filter((f) => f.score < 60), f = low[0] ?? facilities[0];
  expect(found > 100 && f.score !== undefined, 'too few');
  return { date: 'listed ' + f.source.date, count: `${found} communities, ${low.length} below 60`, example: `${f.name}, ${f.city}: ${f.units} units, ${f.score} of 100 on ${f.scoreDate}, managed by ${f.manager?.name ?? 'not named'}${f.manager?.sites > 1 ? ', which runs ' + f.manager.sites : ''}` };
});
await check('Commercial buildings with a city ticket', 'City of Detroit, live', async () => {
  const { facilities, found } = await property({ kind: 'tickets', state: 'MI', days: 90 }, opts), f = facilities[0], r = f?.records.find((x) => !x.dismissed);
  expect(r, 'none');
  return { date: 'newest ticket ' + newest(facilities.flatMap((x) => x.records.map((y) => y.date))), count: `${found} buildings in 90 days`, example: `${f.name}: ${r.title}, ${r.date}. ${r.status}` };
});

console.log(`\n${requests} requests. ${failed ? failed + ' failed.' : 'Every source answered.'}`);
process.exitCode = failed ? 1 : 0;
