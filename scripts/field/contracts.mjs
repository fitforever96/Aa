import { cityRows, DETROIT } from '../../field/local-contracts.mjs';

/* Pest control contracts of the Michigan Department of Military and Veterans Affairs, from the table it publishes, and
   those of the City of Detroit, whose live list is slow on some days.
   The state's own contract list can't be copied: it is a viewer whose publisher switched exporting off. */
const PAGE = 'https://www.michigan.gov/dmva/state-operations/financial-services/current-contracts';
const HEAD = ['Contract ID', 'Contract description', 'Link to contract', 'Vendor name', 'Effective date', 'Expiration date'];
const service = /\b(?:pest|rodents?|exterminat\w*|vermin|insects?|bed ?bugs?|mosquito\w*|termites?|wildlife control)\b/i;
const entities = { amp: '&', lt: ' ', gt: ' ', quot: '"', '#39': "'", '#x27': "'", nbsp: ' ', '#160': ' ' };
const decode = (s) => s.replace(/&(#?\w+);/g, (all, name) => entities[name.toLowerCase()] ?? all);
const text = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const day = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); return m ? m[3] + '-' + m[1] + '-' + m[2] : ''; };
const list = (html, tag) => [...html.matchAll(new RegExp('<(?:' + tag + ')\\b[^>]*>([\\s\\S]*?)</(?:' + tag + ')>', 'gi'))].map((m) => m[1]);

/** The rows of the page's table. Throws when the table has other columns, so that a changed page never gives wrong dates. */
export function readTable(html) {
  const rows = list(html, 'tr').map((tr) => list(tr, 't[dh]'));
  const head = rows.findIndex((r) => HEAD.every((h, i) => text(r[i] ?? '') === h));
  if (head < 0) throw new Error('The page has no contract table in the known form');
  return rows.slice(head + 1).filter((r) => r.length === HEAD.length).map((r) => {
    const link = /href="([^"]+)"/.exec(r[2])?.[1];
    const url = link ? new URL(decode(link), PAGE) : undefined;
    return { number: text(r[0]), scope: text(r[1]), incumbent: text(r[3]), start: day(text(r[4])), end: day(text(r[5])), ...(url?.hostname === 'www.michigan.gov' && url.protocol === 'https:' ? { document: url.href } : {}) };
  });
}

/** The City of Detroit's contracts, as its list has them today. Two patient tries. */
async function city(now) {
  const from = new Date(now - 200 * 86400000).toISOString().slice(0, 10);
  const ask = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('The city answered ' + r.status); return r.json(); };
  const rows = await cityRows(ask, from).catch(() => cityRows(ask, from)).catch(() => null);
  return rows?.length ? { date: new Date(now).toISOString().slice(0, 10), source: DETROIT, rows } : undefined;
}

export async function contracts({ now, last }) {
  const r = await fetch(PAGE, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'public-records-lookup/1.0' } });
  if (!r.ok) throw new Error('The department answered ' + r.status);
  const all = readTable(await r.text());
  const rows = all.filter((x) => /^\d{9,15}$/.test(x.number) && x.end && x.incumbent && (service.test(x.scope) || service.test(x.incumbent)));
  // The page says no date of its own, so this is the day it was read.
  return {
    state: 'MI', date: new Date(now).toISOString().slice(0, 10), source: { title: 'Michigan Department of Military and Veterans Affairs · Current contracts', url: PAGE },
    covers: 'Pest control contracts of the Michigan Department of Military and Veterans Affairs', counts: { read: all.length, contracts: rows.length }, rows,
    // Without an answer the city's rows of the last copy stay, with their own day.
    city: (await city(now)) ?? last?.city,
  };
}
