/* Michigan's nursing homes and hospitals from the CMS provider catalog: the directory, the survey citations that concern
   food, waste, the building and pests, and the fines. CMS answers no browser, so this becomes a dated copy.
   The rows keep the names CMS gives them. The app reads them with the same code as a live answer. */
const ROOT = 'https://data.cms.gov/provider-data/';
const LIMIT = 1500;
// HEALTH.md: pest control program, food handling, refuse, living environment, physical environment.
export const TAGS = ['0925', '0812', '0814', '0584', '0921'];
const place = ['citytown', 'state', 'zip_code'];
export const SETS = {
  nursing: { id: '4pq5-n9py', columns: ['cms_certification_number_ccn', 'provider_name', 'provider_address', ...place, 'countyparish', 'telephone_number', 'number_of_certified_beds', 'average_number_of_residents_per_day', 'provider_type', 'ownership_type', 'legal_business_name', 'chain_name', 'processing_date'] },
  hospitals: { id: 'xubh-q36u', columns: ['facility_id', 'facility_name', 'address', ...place, 'countyparish', 'telephone_number', 'hospital_type', 'hospital_ownership'] },
  surveys: { id: 'r5ix-sfxw', columns: ['cms_certification_number_ccn', 'provider_name', 'provider_address', ...place, 'survey_date', 'deficiency_prefix', 'deficiency_tag_number', 'scope_severity_code', 'deficiency_corrected', 'correction_date', 'complaint_deficiency', 'citation_under_idr', 'citation_under_iidr', 'processing_date'] },
  penalties: { id: 'g6vv-u9sr', columns: ['cms_certification_number_ccn', 'provider_name', 'provider_address', ...place, 'penalty_date', 'penalty_type', 'fine_id', 'fine_amount', 'payment_denial_start_date', 'payment_denial_length_in_days', 'processing_date'] },
};

async function get(url) {
  // CMS refuses a program that doesn't say what it is.
  const r = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { accept: 'application/json', 'user-agent': 'public-records-lookup/1.0' } });
  if (!r.ok) throw new Error('CMS answered ' + r.status);
  return r.json();
}

async function table({ id, columns }, conditions) {
  const rows = [];
  for (;;) {
    const p = new URLSearchParams({ limit: String(LIMIT), offset: String(rows.length) });
    columns.forEach((c, i) => p.set(`properties[${i}]`, c));
    conditions.forEach(([property, value, operator], i) => {
      p.set(`conditions[${i}][property]`, property);
      p.set(`conditions[${i}][operator]`, operator);
      [value].flat().forEach((v, j) => p.set(`conditions[${i}][value]` + (Array.isArray(value) ? `[${j}]` : ''), v));
    });
    const d = await get(ROOT + 'api/1/datastore/query/' + id + '/0?' + p);
    if (!Array.isArray(d.results) || !Number.isInteger(d.count)) throw new Error('CMS answered in another form');
    rows.push(...d.results);
    if (rows.length >= d.count) return rows;
    if (!d.results.length || rows.length > 40000) throw new Error('CMS gave ' + rows.length + ' of ' + d.count + ' rows');
  }
}

/** One list of names and then only values. A history row repeats its home's name and address: an empty value stands for them. */
export function pack(rows, columns, homes) {
  return {
    columns, rows: rows.map((r) => {
      const home = homes?.get(r.cms_certification_number_ccn);
      return columns.map((c) => (home && ['provider_name', 'provider_address', ...place].includes(c) && r[c] === home[c] ? 0 : r[c] ?? ''));
    }),
  };
}

export async function care({ state = 'MI' } = {}) {
  const here = ['state', state, '='];
  const [nursing, hospitals, surveys, penalties, released] = await Promise.all([
    table(SETS.nursing, [here]), table(SETS.hospitals, [here]), table(SETS.surveys, [here, ['deficiency_tag_number', TAGS, 'in']]), table(SETS.penalties, [here]),
    get(ROOT + 'api/1/metastore/schemas/dataset/items/' + SETS.hospitals.id),
  ]);
  const dates = [...new Set(nursing.map((r) => r.processing_date))].sort();
  const date = dates.at(-1), hospitalDate = /^\d{4}-\d\d-\d\d/.test(released.modified) ? released.modified.slice(0, 10) : '';
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('CMS gave no processing date');
  const homes = new Map(nursing.map((r) => [r.cms_certification_number_ccn, r]));
  for (const r of hospitals) r.processing_date = hospitalDate;
  const surveyed = surveys.map((r) => r.survey_date).sort();
  return {
    state, date, hospitalDate, surveysFrom: surveyed[0], surveysTo: surveyed.at(-1),
    source: { title: 'CMS · Provider Data Catalog', url: ROOT },
    covers: 'Michigan nursing homes and hospitals, survey citations F925, F812, F814, F584 and F921, fines and payment denials',
    counts: { nursing: nursing.length, hospitals: hospitals.length, surveys: surveys.length, penalties: penalties.length },
    tags: TAGS,
    tables: {
      [SETS.nursing.id]: pack(nursing, SETS.nursing.columns), [SETS.hospitals.id]: pack(hospitals, [...SETS.hospitals.columns, 'processing_date']),
      [SETS.surveys.id]: pack(surveys, SETS.surveys.columns, homes), [SETS.penalties.id]: pack(penalties, SETS.penalties.columns, homes),
    },
  };
}
