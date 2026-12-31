/* Dated copies of public agency files that answer no browser. The app publishes them with itself.
   node scripts/field/copies.mjs                     into public/field-data. Copies younger than 12 hours are kept.
   node scripts/field/copies.mjs --force             fetches them in any case
   node scripts/field/copies.mjs --out FOLDER        into another folder
   node scripts/field/copies.mjs --only notices      one of them: care, notices, homes, contracts
   When a source doesn't answer, it is asked again for a minute and a half. Then the copy that is published now stays, with
   its own date, or the one in field/snapshots, which is always there. This never stops a build. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCsv } from './csv.mjs';
import { care } from './care.mjs';
import { contracts } from './contracts.mjs';
import { homes } from './homes.mjs';
import { collector, COLUMNS } from './notices.mjs';

const HOME = 'https://fitforever96.github.io/Aa/field-data/';
const DAILY = 'https://falextracts.s3.amazonaws.com/Contract%20Opportunities/datagov/ContractOpportunitiesFullCSV.csv';
const HOUR = 3600000;
/** Goes up when a copy changes its shape. One of another shape is no use to the app and is never taken over. */
const FORM = 1;

async function notices({ now }) {
  const r = await fetch(DAILY, { signal: AbortSignal.timeout(100000) });
  if (!r.ok) throw new Error('SAM.gov answered ' + r.status);
  const date = new Date(r.headers.get('last-modified') ?? NaN);
  if (!Number.isFinite(date.getTime())) throw new Error('The daily file has no date');
  const found = collector({ now });
  const { rows, bytes } = await readCsv(r, found.row, { encoding: 'windows-1252', columns: COLUMNS });
  const { newest, notices: list } = found.result();
  // Today's file holds about 70,000 notices. Far fewer means that something is wrong with it, not that there are no bids.
  if (rows < 20000 || !list.length) throw new Error('Only ' + rows + ' rows and ' + list.length + ' notices came back');
  return {
    date: date.toISOString().slice(0, 10), newest, source: { title: 'SAM.gov · Contract Opportunities, public daily file', url: 'https://sam.gov/data-services/Contract%20Opportunities/datagov' },
    covers: 'Federal notices in the United States filed under pest control (NAICS 561710 or service code S207) or naming a pest control service',
    counts: { read: rows, notices: list.length }, megabytes: Math.round(bytes / 1e6), rows: list,
  };
}

const COPIES = {
  care: { file: 'care-mi.json', make: care, enough: (d) => d.counts?.nursing > 300 && d.counts?.hospitals > 100 },
  notices: { file: 'notices.json', make: notices, enough: (d) => d.rows?.length > 0 },
  homes: { file: 'homes-mi.json', make: homes, enough: (d) => d.rows?.length > 500 },
  contracts: { file: 'contracts-mi.json', make: contracts, enough: (d) => d.counts?.read > 20 },
};

const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const KEPT = fileURLToPath(new URL('../../field/snapshots/', import.meta.url));
/** What is published now, or the copy that comes with the source, whichever is newer. */
async function published(name) {
  const { file } = COPIES[name];
  const online = await fetch(HOME + file, { signal: AbortSignal.timeout(30000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const own = await read(path.join(KEPT, file)).catch(() => null);
  const newest = [online, own].filter((d) => d?.form === FORM && COPIES[name].enough(d)).sort((a, b) => String(b.retrieved).localeCompare(String(a.retrieved)))[0];
  if (!newest) throw new Error('no published copy');
  return newest;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function makeCopies({ out, force = false, only, now = Date.now(), log = console.log, copies = COPIES, keep = published, waits = [0] } = {}) {
  await fs.mkdir(out, { recursive: true });
  const found = {};
  // All at once: one agency that hangs then costs its own time only.
  await Promise.all(Object.entries(copies).map(async ([name, { file, make, enough }]) => {
    const target = path.join(out, file), started = Date.now();
    const whole = (d) => (d && d.form === FORM && /^\d{4}-\d\d-\d\d$/.test(d.date) && enough(d) ? d : null);
    const old = whole(await read(target).catch(() => null));
    let data = !force && old && now - Date.parse(old.retrieved) < 12 * HOUR ? old : null, how = 'kept, it is new enough';
    if (!data && (!only || only.includes(name))) {
      for (let attempt = 1; attempt <= waits.length + 1 && !data; attempt++) {
        try {
          data = whole({ form: FORM, ...(await make({ now, last: old ?? (await read(path.join(KEPT, file)).catch(() => undefined)) })), retrieved: new Date(now).toISOString() });
          if (!data) throw new Error('the answer is incomplete');
          how = 'fetched';
        } catch (e) {
          data = null;
          log(name + ': ' + e.message + (attempt <= waits.length ? '. Trying once more.' : '.'));
          if (attempt <= waits.length) await pause(waits[attempt - 1]);
        }
      }
    }
    if (!data) {
      data = old ?? await keep(name).then((d) => whole(d) ?? Promise.reject(new Error('the published copy is incomplete')), (e) => Promise.reject(e)).catch((e) => void log(name + ': ' + e.message));
      how = 'not fetched. The copy of ' + data?.date + ' stays';
    }
    if (!data) return log(name + ': no copy. The app will say that this source is missing.');
    await fs.writeFile(target, JSON.stringify(data));
    const { date, retrieved, state, counts, source, covers } = data;
    found[name] = { file, date, retrieved, ...(state ? { state } : {}), counts, source, covers };
    log(name + ': ' + how + '. ' + JSON.stringify(counts) + ', ' + Math.round(JSON.stringify(data).length / 1024) + ' KB, ' + Math.round((Date.now() - started) / 100) / 10 + ' s');
  }));
  const index = { made: new Date(now).toISOString(), files: Object.fromEntries(Object.keys(copies).filter((n) => found[n]).map((n) => [n, found[n]])) };
  // What no longer belongs here goes, so that the folder holds exactly what its list names.
  const listed = Object.values(index.files).map((x) => x.file);
  for (const f of await fs.readdir(out)) if (f.endsWith('.json') && !listed.includes(f)) await fs.rm(path.join(out, f));
  await fs.writeFile(path.join(out, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  return index;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf('--' + name); return i < 0 ? undefined : process.argv[i + 1]; };
  const out = path.resolve(arg('out') ?? fileURLToPath(new URL('../../public/field-data', import.meta.url)));
  await makeCopies({ out, force: process.argv.includes('--force'), only: arg('only')?.split(','), waits: [4000, 12000, 25000, 45000] }).catch((e) => console.log('Copies: ' + e.message));
}
