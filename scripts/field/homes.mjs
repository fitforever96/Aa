/* Michigan's licensed homes for the aged and larger care homes, from the text file the state updates every day.
   Homes for up to 12 people are left out: most of them are family houses, and the file names the families. Of the
   license holder only a company's name is kept, never an address or a phone of its own. */
const FILE = 'https://documents.apps.lara.state.mi.us/bchs/afc_sw.txt';
const PAGE = 'https://www.michigan.gov/lara/bureau-list/bchs/adult/online-lookups/statewide-text-file-of-adult-foster-care-homes-for-the-aged-facilities';
import { CsvReader } from './csv.mjs';

// XH is in the file but not in its description: homes the state freed from the license. Only those for more than 20 count.
const KINDS = new Set(['AH', 'AG', 'AI', 'AL', 'XH']);
const counties = 'Alcona,Alger,Allegan,Alpena,Antrim,Arenac,Baraga,Barry,Bay,Benzie,Berrien,Branch,Calhoun,Cass,Charlevoix,Cheboygan,Chippewa,Clare,Clinton,Crawford,Delta,Dickinson,Eaton,Emmet,Genesee,Gladwin,Gogebic,Grand Traverse,Gratiot,Hillsdale,Houghton,Huron,Ingham,Ionia,Iosco,Iron,Isabella,Jackson,Kalamazoo,Kalkaska,Kent,Keweenaw,Lake,Lapeer,Leelanau,Lenawee,Livingston,Luce,Mackinac,Macomb,Manistee,Marquette,Mason,Mecosta,Menominee,Midland,Missaukee,Monroe,Montcalm,Montmorency,Muskegon,Newaygo,Oakland,Oceana,Ogemaw,Ontonagon,Osceola,Oscoda,Otsego,Ottawa,Presque Isle,Roscommon,Saginaw,Saint Clair,Saint Joseph,Sanilac,Schoolcraft,Shiawassee,Tuscola,Van Buren,Washtenaw,Wayne,Wexford'.split(',');
const company = /\b(?:LLC|L\.?L\.?C\.?|INC\.?|INCORPORATED|CORP\.?|CORPORATION|COMPANY|LP|L\.P\.|LLP|PLLC|LTD\.?|LIMITED|PARTNERSHIP|ASSOCIATION|FOUNDATION|COUNTY|HOSPITAL|HEALTH|SERVICES|CHURCH|MINISTRIES|SOCIETY|COMMUNIT(?:Y|IES)|GROUP|MANAGEMENT|BOARD)\b/i;
const day = (s) => (/^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6) : '');
export const COLUMNS = ['license', 'name', 'extra', 'street', 'city', 'zip', 'phone', 'capacity', 'from', 'to', 'status', 'violation', 'holder', 'county'];

/** One line of the file, in the order the state describes. Undefined when it isn't one of these homes. */
export function homeRow(line) {
  const c = line.map((v) => v.replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim());
  const capacity = Number(c[10]);
  if (c.length !== 31 || !KINDS.has(c[1]) || !/^[A-Z]{2}\d{6,12}$/.test(c[2]) || !c[3] || !c[6] || c[7] !== 'MI' || !/^\d{5}/.test(c[8]) || !(capacity > 0) || (c[1] === 'XH' && capacity < 21)) return;
  const [extra, street] = c[5] ? [c[4], c[5]] : ['', c[4]];
  return [c[2], c[3], extra, street, c[6], c[8].slice(0, 5), /^\d{10}$/.test(c[9]) ? c[9] : '', capacity, day(c[11]), day(c[12]), c[13], c[23] === 'YES' ? 1 : 0, company.test(c[22]) ? c[22] : '', counties[Number(c[0]) - 1] ?? ''];
}

export async function homes() {
  const r = await fetch(FILE, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'public-records-lookup/1.0' } });
  if (!r.ok) throw new Error('The state answered ' + r.status);
  const date = new Date(r.headers.get('last-modified') ?? NaN);
  if (!Number.isFinite(date.getTime())) throw new Error('The license file has no date');
  const rows = [];
  let lines = 0;
  const reader = new CsvReader((cells) => { lines++; const row = homeRow(cells); if (row) rows.push(row); });
  reader.push(new TextDecoder('windows-1252').decode(await r.arrayBuffer()));
  reader.end();
  const n = (kind) => rows.filter((x) => x[0].startsWith(kind)).length;
  return {
    state: 'MI', date: date.toISOString().slice(0, 10), source: { title: 'Michigan LARA · Adult foster care and homes for the aged, daily file', url: PAGE },
    covers: 'Homes for the aged, care homes for 13 and more, and exempt senior living for more than 20. Smaller homes are left out.',
    counts: { read: lines, homes: rows.length, aged: n('AH'), exempt: n('XH'), violations: rows.filter((x) => x[11]).length }, columns: COLUMNS, rows,
  };
}
