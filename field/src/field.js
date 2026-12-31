// Reports & bids. Independent of pricing, customer files and provider selection.
// Logic: signals.js (records), desk-rank.js (order, filters), desk-bids.js (deadlines, versions), desk-keep.js (watchlist, last look).
window.FieldDesk = (() => {
  'use strict';
  const { esc: e, ic } = V, S = Signals, R = DeskRank, B = DeskBids, K = DeskKeep, P = DeskParts;
  const { act, icon, cap, link, tag } = P;

  /* ---------- fixed texts ---------- */
  const portals = {
    'State surveys and licenses': [
      ['Michigan LARA: survey reports and correction plans', 'https://www.michigan.gov/lara/bureau-list/bchs/resources', 'State surveys, complaint results and plans of correction for licensed health facilities.'],
      ['Michigan: hospitals, homes for the aged and licensed providers', 'https://www.michigan.gov/en/lara/bureau-list/bchs/verify-lic', 'Checks one license: who holds it, for which address, and its status.'],
      ['Michigan: bed inventory', 'https://www.michigan.gov/en/mdhhs/doing-business/providers/certificateofneed/reports/bed-inventories', 'Planning figures only. They are not the beds in use.'],
      ['CMS: nursing health surveys', 'https://data.cms.gov/provider-data/dataset/r5ix-sfxw', 'Federal citations with their correction dates. Search by the CMS number.'],
      ['CMS: nursing facility penalties', 'https://data.cms.gov/provider-data/dataset/g6vv-u9sr', 'Fines and payment denials of a facility. The cause is not part of the list.']],
    'Health departments and food audits': [
      ['Detroit: food safety', 'https://detroitmi.gov/departments/detroit-health-department/programs-and-services/food-safety', 'Restaurants and shared kitchens in the city. The Restaurants tab reads the same records.'],
      ['Michigan MDARD: food inspections and records', 'https://www.michigan.gov/mdard/about/foia', 'Grocery stores, food plants and warehouses. Some reports need a request.'],
      ['Oakland County: food safety', 'https://www.oakgov.com/community/health/public-health-services/environmental-health/food-safety', 'Licensing and inspection results of the county.'],
      ['Wayne County: environmental health', 'https://www.waynecountymi.gov/Government/Departments/Health-Human-Veterans-Services/Public-Health/Environmental-Health', 'Food service inspections outside Detroit.'],
      ['Macomb County: restaurant inspections', 'https://www.macombgov.org/departments/health-department/environmental-health-services/food-safety-program/food-3', 'Recent routine inspections by ZIP.'],
      ['Washtenaw County: restaurant inspections', 'https://www.washtenaw.org/restaurant-inspection-reports', 'County, university and state food reports, listed apart.'],
      ['FDA: inspection citations', 'https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/inspection-references/inspection-citation', 'Federal citations of food plants and warehouses.']],
    'State of Michigan': [
      ['SIGMA vendor self service', 'https://www.michigan.gov/en/dtmb/procurement/contractconnect/how-to-register', 'All state bids. You answer them there.', 'Registration'],
      ['Vendor opportunity dashboard', 'https://www.michigan.gov/dtmb/procurement/contractconnect/vendor-opportunity-dashboard', 'What the state plans to buy, and what is running now.'],
      ['Contract list', 'https://www.michigan.gov/dtmb/procurement/contractconnect/contract-list', 'Active state contracts with provider, term and extensions.']],
    'City and county': [
      ['City of Detroit: supplier support', 'https://detroitmi.gov/departments/office-chief-financial-officer/ocfo-divisions/office-contracting-and-procurement/supplier-support', 'City bids, with the link to the current bid portal.', 'Registration'],
      ['Detroit Building Authority', 'https://detroitmi.gov/departments/detroit-building-authority', 'Building and facilities projects of the city.'],
      ['Wayne County: procurement', 'https://www.waynecountymi.gov/Government/Departments/Management-Budget/Procurement', 'County bids and how to become a vendor.', 'Registration']],
    'Schools and housing': [
      ['Detroit Public Schools Community District', 'https://www.detroitk12.org/services-and-supports/services/procurement', 'School bids. The page links to DemandStar.', 'Registration'],
      ['Detroit Housing Commission', 'https://dhcmi.org/doing-business/open-solicitations', 'Open housing bids and the link to MITN.', 'Registration']],
    Federal: [['SAM.gov', 'https://sam.gov/', 'Every federal notice with its attachments and amendments.', 'Registration to bid']]
  };
  const buying = ['State of Michigan', 'City and county', 'Schools and housing', 'Federal'];
  const topics = { sanitation: 'Health inspections and sanitation', surveys: 'State surveys and correction plans', enforcement: 'Fines and enforcement orders', capacity: 'Bed, room and unit counts', audits: 'Audits, housing and food safety', tender: 'State and local bids', awards: 'Awards, renewals and contracts' };
  const topicHelp = {
    tender: 'Confirm the latest addendum, the site walk, the question cutoff, the closing time with its zone and the official way to respond.',
    awards: 'Check the term and which options were used. An end date alone doesn\u2019t mean a new bid.',
    capacity: 'Keep rooms and beds apart, and compare this property with the total of a campus.',
    enforcement: 'Read the whole order. Proposed, imposed, appealed, reduced and final amounts are different things.'
  };
  const modes = { local: 'Review list', food: 'Restaurants', health: 'Health care', property: 'Housing & property', bids: 'Bid desk', discover: 'Documents', watch: 'Watchlist' };
  const bidViews = { bids: 'Open federal notices', renewals: 'Contract renewals', portals: 'State and local' };
  const docStates = { review: 'Needs review', checked: 'Checked', other: 'Not this site' };
  const usStates = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico', VI: 'Virgin Islands', GU: 'Guam', AS: 'American Samoa', MP: 'Northern Mariana Islands' };
  const healthKinds = { nursing: 'Nursing facilities', assisted: 'Assisted living', hospital: 'Hospitals' }, propertyKinds = { housing: 'Apartment communities', tickets: 'Buildings with a city ticket' };
  const backs = { 30: '30 days', 90: '90 days', 180: '180 days', 365: '12 months' };
  const withins = { 30: '30 days', 90: '90 days', 120: '120 days', 180: '180 days', 365: '12 months' };
  const sign = (cls, head, body) => '<div class="fdLegend"><i class="fdK' + (cls ? ' is-' + cls : '') + '"></i><p><b>' + head + '</b> ' + body + '</p></div>';
  const boxHelp = '<div class="fdHelpText"><h3>Report dates</h3>' + sign('', 'Filled dot.', 'A finding without a correction on this record. That doesn\u2019t prove it continues.') + sign('ok', 'Ring.', 'The agency recorded a correction.') + sign('line', 'Line.', 'The same topic was cited on two or more dates at this one facility. A correction, an appeal or a copy of the same report never counts as a second date.') +
    '<h3>What the words mean</h3><p><b>Sanitation</b> covers cleaning, waste, storage and moisture. These are reasons to look closer even when no pest code appears. <b>Pest program codes</b> can be about paperwork or a device. Neither says what the place is like today.</p><p><b>Corrected</b>, <b>dispute pending</b>, <b>withdrawn</b> and <b>replaced</b> come from the record. <b>Follow-up unknown</b> means the record says nothing. Look at later visits and ask.</p><p><b>Fines</b> stay in their own panel. The lists don\u2019t say which finding a fine belongs to.</p><p><b>Beds, rooms and residents</b> are different counts. Every number says what it is, where it comes from and from when.</p>' +
    '<h3>Bids</h3><p><b>Open</b> means the deadline has a time and a time zone and is still ahead. Everything else says <b>check status</b>. Read the official notice, its addenda, the site walk and the question cutoff before you act.</p><p>A <b>contract end</b> is a date to look into. The agency can use an option, extend, or buy in another way.</p>' +
    '<h3>Copies and live records</h3><p>Some agency lists can\u2019t be read from a browser. Those come as a dated copy, and every screen says its date.</p>' + act('tour', 'Take the short walkthrough', 'CirclePlay', 'stretch') + '</div>';

  /* ---------- state: it stays while the rep moves between the tools ---------- */
  const make = (form, view = 'all') => ({ form, view, result: null, term: '', narrow: R.empty(), key: '', step: 'list', edit: false, err: '', scope: '', since: '', marks: new Map(), only: '', listY: 0, pageY: 0 });
  const states = {
    local: make({}), city: make({ query: '', days: '365', signal: 'repeat' }), care: make({ kind: 'nursing', state: 'MI', city: 'Detroit', mode: 'sanitation', name: '', zip: '' }),
    food: make({ query: '', days: '365', signal: 'repeat' }), health: make({ kind: 'nursing', state: 'MI', city: 'Detroit', mode: 'sanitation', name: '', zip: '' }), property: make({ kind: 'housing', state: 'MI', city: 'Detroit', name: '', zip: '', days: '90' }),
    bids: make({ state: 'MI', city: '', days: '90' }), renewals: make({ state: 'MI', city: '', within: '365' }), portals: make({ topic: 'tender', query: 'pest control', where: 'Detroit, MI' }),
    discover: make({ topic: 'surveys', query: '', where: 'Detroit, MI' }), watch: make({})
  };
  states.local.result = { facilities: FieldCapture };
  const captured = '2026-12-31';
  let mode = 'local', bidView = 'bids', host = null, wrap = null, listener = null, kept = false;
  // live: the review list shows what the city's own records say today. touched: the rep has started to work with the list, so it isn't exchanged any more.
  let live = false, touched = false;
  const jobs = new Map(), fresh = new Map(), itemsOf = new WeakMap();
  const now = () => Date.now(), today = () => B.dayIn(now(), B.homeZone());
  const $ = s => wrap?.querySelector(s), caps = () => host?.cap || {};
  const fit = () => states[mode], isBid = m => m in bidViews, isDoc = m => m === 'discover' || m === 'portals', isSite = m => ['local', 'food', 'health', 'property'].includes(m);
  const small = () => innerWidth <= 900;
  const stamp = iso => iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const clock = iso => new Date(iso).toLocaleString('en-US', B.dayIn(Date.parse(iso), B.homeZone()) === today() ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' });
  const can = {
    food: () => caps().field === true, city: () => caps().field === true, care: () => caps().field === true && !!caps().copies?.health, health: () => caps().field === true, property: () => caps().field === true,
    bids: () => caps().field === true && caps().sam === true, renewals: () => caps().field === true && caps().renewals === true,
    discover: () => caps().field === true && caps().configured === true, portals: () => caps().field === true && caps().configured === true
  };
  const aiName = () => caps().ai || 'your AI';

  /* ---------- records ---------- */
  const siteKey = f => 'site:' + (f.ccn || f.id || f.name + '|' + f.address);
  /** When an answer is from: the day of the agency's own file for a copy, the moment of asking for a live one. */
  const readAt = r => r.from === 'copy' && S.isDay(String(r.asOf || '').slice(0, 10)) ? String(r.asOf).slice(0, 10) + 'T12:00:00.000Z' : r.checkedAt || new Date(now()).toISOString();
  function listOf(result) {
    if (!result) return [];
    const size = ['facilities', 'notices', 'unplaced', 'contracts', 'ended', 'documents'].reduce((n, k) => n + (result[k]?.length || 0), 0);
    // The dated records are filled into the same array a moment after the page starts, so the count is part of the key.
    if (itemsOf.get(result)?.size !== size) {
      const list = [...(result.facilities || []).map(r => ({ type: 'site', key: siteKey(r), r })), ...(result.notices || []).map(r => ({ type: 'notice', key: 'notice:' + r.id, r, checkedAt: readAt(result) })), ...(result.unplaced || []).map(r => ({ type: 'notice', key: 'notice:' + r.id, r, checkedAt: readAt(result), unplaced: true })), ...[...(result.contracts || []), ...(result.ended || [])].map(r => ({ type: 'contract', key: 'contract:' + r.id, r, checkedAt: result.checkedAt })), ...(result.documents || []).map(r => ({ type: 'doc', key: 'doc:' + r.source.url, r }))];
      itemsOf.set(result, { size, list: [...new Map(list.map(i => [i.key, i])).values()] });
    }
    return itemsOf.get(result).list.map(i => fresh.has(i.key) ? fresh.get(i.key).item : i);
  }
  const openNotices = () => listOf(states.bids.result).filter(i => !i.unplaced && B.status(i.r, now()) === 'Open');
  /** The contracts that can't wait, the first to end on top. Our own are not among them: they have their own place. */
  const urgentContracts = () => listOf(states.renewals.result).filter(i => B.urgent(i.r, today()) && !B.ours(i.r)).sort((x, y) => x.r.end.localeCompare(y.r.end));
  function items(m = mode) {
    if (m === 'watch') return K.get('watch').items.map(x => ({ type: x.type, key: x.key, r: x.record, x, checkedAt: x.checked }));
    return m === 'local' ? [...openNotices(), ...places()] : listOf(states[m].result);
  }
  /** Repeated sanitation in Detroit as of today and in the nursing facilities of the CMS copy. Until that is here, or without a connection, the dated records. */
  function places() {
    if (!live) return listOf(states.local.result);
    return [...listOf(states.city.result), ...listOf(states.care.result).filter(i => S.profile(i.r).repeatSanitation)];
  }
  /** "132 of 752": the search counts every place in the city and shows the 24 with the most days. */
  function repeats() {
    const r = states.city.result, list = listOf(r);
    if (!list.length) return null;
    return { all: r.found || list.length, shown: list.length, clean: list.filter(i => !S.profile(i.r).pest).length };
  }
  /** What is marked as new or changed, wherever the record came from. */
  const marksOf = m => m === 'local' ? new Map([...(live ? [...states.city.marks, ...states.care.marks] : []), ...states.bids.marks]) : states[m].marks;
  const markOf = item => marksOf(mode).get(item.key);
  const docState = r => K.get('seen').docs[r.source.url]?.s || 'review';
  const daysTo = day => day ? B.between(today(), day) : null;
  /** The choices on the first row of each view, with how each one tests a record. */
  const rowViews = {
    bids: { all: ['All', () => true], Open: ['Open', i => !i.unplaced && B.status(i.r, now()) === 'Open'], Watch: ['Early signals', i => B.status(i.r, now()) === 'Watch'], Verify: ['Check status', i => B.status(i.r, now()) === 'Verify'], past: ['Past', i => ['Awarded', 'Closed', 'Canceled'].includes(B.status(i.r, now()))] },
    renewals: { all: ['All', () => true], d90: ['Within 90 days', i => inDays(i, 90)], d180: ['Within 180 days', i => inDays(i, 180)], options: ['Options left', i => i.r.endWithOptions > i.r.end], ours: ['Yours to defend', i => B.ours(i.r)], ended: ['Just ended', i => daysTo(i.r.end) < 0] },
    discover: { all: ['All', () => true], review: ['Needs review', i => docState(i.r) === 'review'], checked: ['Checked', i => docState(i.r) === 'checked'], other: ['Not this site', i => docState(i.r) === 'other'], gov: ['Government pages', i => i.r.gov] },
    watch: { all: ['All', () => true], due: ['At a review date', i => K.due(i.x, now()).now], contract: ['Contracts', i => i.type === 'contract'], notice: ['Notices', i => i.type === 'notice'], stale: ['Check again', i => K.stale(i.x, now())] }
  };
  function inDays(i, n) { const d = daysTo(i.r.end); return d >= 0 && d <= n; }
  rowViews.portals = rowViews.discover;
  const viewsOf = m => rowViews[m] ? Object.entries(rowViews[m]).map(([k, [label]]) => [k, label]) : Object.entries(R.views(items(m), m));
  function fits(item, view, m = mode) {
    const a = states[m];
    if (a.only && marksOf(m).get(item.key)?.kind !== a.only) return false;
    if (rowViews[m]) return rowViews[m][view][1](item) && R.match(item, a.term, 'all', R.empty(), now());
    return R.match(item, a.term, view, a.narrow, now());
  }
  function shown(m = mode) {
    const a = states[m], list = items(m).filter(i => fits(i, a.view, m));
    if (isDoc(m)) return list;
    if (m === 'renewals') return list.sort((x, y) => shelf(x) - shelf(y) || (shelf(x) === 4 ? y.r.end.localeCompare(x.r.end) : String(x.r.end).localeCompare(String(y.r.end))));
    if (m === 'bids') {
      const place = { Open: 0, Verify: 1, Watch: 2, Awarded: 3, Closed: 4, Canceled: 5 }, st = i => i.unplaced ? 2.5 : place[B.status(i.r, now())];
      return list.sort((x, y) => st(x) - st(y) || (st(x) === 0 ? B.moment(x.r.deadline).at - B.moment(y.r.deadline).at : String(y.r.posted).localeCompare(String(x.r.posted))));
    }
    if (m === 'watch') return list.sort((x, y) => { const p = K.due(x.x, now()), q = K.due(y.x, now()); return q.now - p.now || String(p.next?.date || '9').localeCompare(String(q.next?.date || '9')); });
    // Apartments have one number that says more than the points: the lowest federal score first, then the larger community.
    if (m === 'property' && a.narrow.sort === 'review' && list[0]?.r.kind === 'housing') return list.sort((x, y) => (x.r.score ?? 101) - (y.r.score ?? 101) || (y.r.units || 0) - (x.r.units || 0));
    return R.order(list, now(), a.narrow.sort);
  }
  /** The groups of the contract list: what can't wait, the next half year, later, our own, and what just ended. */
  const shelf = i => { const d = daysTo(i.r.end); return d < 0 ? 4 : B.ours(i.r) ? 3 : B.urgent(i.r, today()) ? 0 : d <= 180 ? 1 : 2; };
  function current() { return items().find(i => i.key === fit().key); }

  /* ---------- screen: head, forms, toolbar ---------- */
  const input = (title, name, value = '', hint = '', length = 94, more = '') => '<label>' + e(title) + '<input name="' + name + '" maxlength="' + length + '" value="' + e(value) + '" placeholder="' + e(hint) + '" autocomplete="off" ' + more + '></label>';
  const select = (title, name, options, chosen) => '<label>' + e(title) + '<span class="fdSelect"><select name="' + name + '">' + Object.entries(options).map(([k, v]) => '<option value="' + e(k) + '"' + (k === String(chosen) ? ' selected' : '') + '>' + e(v) + '</option>').join('') + '</select>' + ic('ChevronDown', 15) + '</span></label>';
  function head() {
    const saved = K.get('watch').items, due = saved.some(x => K.due(x, now()).now), tab = isBid(mode) ? 'bids' : mode;
    return '<div class="fdHead"><h1>Reports &amp; bids</h1><nav class="fdTabs" aria-label="Reports and bids">' + Object.entries(modes).map(([k, v]) => '<button type="button" data-fd="mode" data-n="' + k + '" aria-pressed="' + (tab === k) + '">' + v + (k === 'watch' && saved.length ? ' <b class="num' + (due ? ' hot' : '') + '">' + saved.length + '</b>' : '') + '</button>').join('') + '</nav>' +
      '<div class="fdTools">' + icon('help', 'Reading reports', 'Info', 'quiet') + icon('tour', 'Short walkthrough', 'CirclePlay', 'quiet') + icon('links', 'Agency links', 'Layers', 'quiet') + '</div>' + icon('menu', 'Help and agency links', 'Ellipsis', 'quiet fdMenu') + '</div>';
  }
  const submit = (label, ok, busy) => busy ? '<button type="button" class="fdBusy" data-fd="cancel" data-n="' + mode + '">' + ic('X', 16) + '<span>Cancel</span></button>' : '<button class="primary" type="submit"' + (ok ? '' : ' disabled') + '>' + ic('Search', 16) + '<span>' + label + '</span></button>';
  function summary() {
    const x = fit().form, st = usStates[String(x.state || '').toUpperCase()] || x.state;
    if (mode === 'food') return (x.query || 'All of Detroit') + ', ' + ({ repeat: 'repeated sanitation', sanitation: 'sanitation and waste', prevention: 'storage, plumbing and entry', pest: 'pest codes' })[x.signal] + ', ' + backs[x.days];
    if (mode === 'health') return [healthKinds[x.kind], x.name, x.city, st, x.zip].filter(Boolean).join(', ');
    if (mode === 'property') return [propertyKinds[x.kind], x.name, x.kind === 'tickets' ? 'Detroit' : x.city, x.kind === 'tickets' ? '' : st, x.zip].filter(Boolean).join(', ');
    if (mode === 'bids') return [x.city, st].filter(Boolean).join(', ') + ', posted in the last ' + backs[x.days];
    if (mode === 'renewals') return [x.city, st].filter(Boolean).join(', ') + ', ends within ' + withins[x.within];
    return [topics[x.topic], x.query, x.where].filter(Boolean).join(', ');
  }
  function form() {
    if (mode === 'local' || mode === 'watch') return '';
    const a = fit(), x = a.form, ok = can[mode](), busy = jobs.has(mode);
    if (a.result && !a.edit && small() && !busy) return '<button type="button" class="fdAgain" data-fd="edit">' + ic('Search', 16) + '<span>' + e(summary()) + '</span><b>Change</b></button>';
    const where = select('State', 'state', usStates, String(x.state).toUpperCase()) + input('City, if any', 'city', x.city, 'Whole state', 78);
    let fields = '', note = '', label = 'Search';
    if (mode === 'food') {
      fields = input('Name, street or ZIP', 'query', x.query, 'Blank looks across Detroit', 120, 'data-wide') + select('Look for', 'signal', { repeat: 'Repeated sanitation', sanitation: 'Latest sanitation and waste', prevention: 'Latest storage, plumbing, entry', pest: 'Latest pest codes' }, x.signal) + select('Reports from the last', 'days', backs, x.days);
      note = 'Reads the public records of the Detroit Health Department. Repeated means the same topic on two or more dates. The single findings can differ.'; label = 'Check inspections';
    } else if (mode === 'health') {
      fields = select('Facilities', 'kind', healthKinds, x.kind) + where + input('Name or chain', 'name', x.name, 'Any') + input('ZIP', 'zip', x.zip, 'Any', 5, 'inputmode="numeric"') + (x.kind === 'nursing' ? select('Survey history', 'mode', { all: 'Any', sanitation: 'Food sanitation (F812)', pest: 'Pest program (F925)' }, x.mode) : '');
      note = x.kind === 'assisted' ? 'Reads the dated copy of Michigan\u2019s license list. Homes for 13 people and more.' : caps().copies?.health ? 'Reads the CMS copy from ' + S.say(caps().copies.health.date) + '.' : 'Reads the public CMS records.'; label = 'Find facilities';
    } else if (mode === 'property') {
      const city = x.kind === 'tickets';
      fields = select('Buildings', 'kind', propertyKinds, x.kind) + (city ? '' : where) + input(city ? 'Street or address' : 'Name, street or manager', 'name', x.name, 'Any', 94, 'data-wide') + input('ZIP', 'zip', x.zip, 'Any', 5, 'inputmode="numeric"') + (city ? select('Tickets from the last', 'days', backs, x.days) : '');
      note = city ? 'Reads Detroit\u2019s ticket list: waste, rodent harborage and unclean interiors in commercial buildings. No names.' : 'Reads HUD\u2019s list of assisted apartments with units, inspection score and manager.'; label = city ? 'Find buildings' : 'Find communities';
    } else if (mode === 'bids') {
      fields = where + select('Posted in the last', 'days', backs, x.days);
      note = (caps().copies?.bids && caps().companion !== true ? 'Reads the dated copy of the official SAM.gov list.' : 'Reads SAM.gov.') + ' Pest control is found by its class and by its words.'; label = 'Show notices';
    } else if (mode === 'renewals') {
      fields = where + select('Period ends within', 'within', withins, x.within);
      note = 'Reads federal contracts on USAspending.gov. In Michigan also those of the City of Detroit and the state.'; label = 'Find contracts';
    } else {
      const list = mode === 'portals' ? { tender: topics.tender, awards: topics.awards } : Object.fromEntries(Object.entries(topics).filter(([k]) => !['tender', 'awards'].includes(k)));
      fields = select('What to look for', 'topic', list, x.topic) + input(mode === 'portals' ? 'Words' : 'Site, address or industry', 'query', x.query, mode === 'portals' ? 'Pest control, bird control' : 'Facility name or address', 150, 'data-wide') + input('Where', 'where', x.where, 'City and state');
      note = (caps().cost?.documents || 'Web search with ' + aiName() + ' on your own account.') + ' Only these words are sent.'; label = 'Search the web';
    }
    const off = ok ? '' : isDoc(mode) ? 'Connect your AI in the settings of the app to use this.' : mode === 'renewals' ? 'Contract records aren\u2019t connected here.' : mode === 'bids' ? 'Federal notices aren\u2019t connected here.' : 'Open this in Proposal Studio, or start the local server, to search.';
    return (mode === 'portals' ? '<h2 class="fdHalf">Search further with ' + e(aiName()) + '</h2>' : '') + '<form class="fdForm" id="fdForm" novalidate>' + fields + submit(label, ok, busy) + '</form>' + (ok && a.result && !isDoc(mode) ? '' : '<p class="fdHint">' + (off ? '<b>' + e(off) + '</b>' + (mode === 'bids' ? link({ url: 'https://sam.gov/search/?index=opp' }, 'Open SAM.gov') : mode === 'renewals' ? link({ url: 'https://www.usaspending.gov/search' }, 'Open USAspending') : '') : '<i class="' + (isDoc(mode) ? 'fdPaid">Paid' : 'fdFree">Free') + '</i><span>' + e(note) + '</span>') + '</p>');
  }
  /** The day of a copy, or nothing for a live answer. */
  function copyDay(m) {
    const r = states[m].result, c = caps().copies || {};
    if (!r || !['bids', 'health', 'care', 'property'].includes(m)) return '';
    return String((r.from === 'copy' || !r.from && ['health', 'care'].includes(m) && c.health) ? r.asOf || c[m === 'care' ? 'health' : m]?.date || '' : '').slice(0, 10);
  }
  /** "SAM.gov copy Dec 31, 2026", or when a live answer was read. For the notice's own page and every line that counts open ones. */
  function noticeFrom(item) {
    const mine = item?.x || !item?.checkedAt ? '' : copyDay('bids'), day = mine || (item?.r.copy && item.checkedAt ? B.dayIn(Date.parse(item.checkedAt), B.homeZone()) : '');
    return day ? 'SAM.gov copy ' + S.say(day) : item?.checkedAt ? 'SAM.gov, checked ' + stamp(item.checkedAt) : '';
  }
  /** Where the results come from and from when. A copy is never called live. */
  function sourceLine() {
    const a = fit(), r = a.result;
    if (!r || mode === 'local') return '';
    const copy = copyDay(mode), kind = listOf(r)[0]?.r.kind, name = { food: 'Detroit Health Department', health: kind === 'assisted' ? 'Michigan LARA' : 'CMS', property: kind === 'tickets' ? 'City of Detroit' : 'HUD', bids: 'SAM.gov', renewals: 'USAspending.gov and local lists', discover: 'Web pages', portals: 'Web pages' }[mode];
    return '<div class="fdSource"><span class="fdWhen ' + (copy ? 'copy' : '') + '">' + (copy ? 'Copy from ' + S.say(copy) : 'Checked ' + stamp(r.checkedAt)) + '</span>' + (r.partial ? '<span class="fdWhen part">Partial</span>' : '') + '<span>' + e(name + (a.scope ? ', ' + a.scope : '')) + (copy ? '. Not live: confirm on the official page.' : '') + '</span>' + (r.found > listOf(r).length ? '<span class="fdWhen part">' + listOf(r).length + ' of ' + r.found.toLocaleString('en-US') + ' shown</span>' : '') +
      (r.warnings?.length ? '<details><summary>What this covers' + ic('ChevronDown', 14) + '</summary><div>' + r.warnings.map(t => '<p>' + e(t) + '</p>').join('') + '</div></details>' : '') + '</div>';
  }
  /** The first line of the desk: repeated sanitation in the city, then the purchasing window. Free, so it loads by itself. */
  function todayBar() {
    if (mode !== 'local') return '';
    const n = states.bids.result, c = states.renewals.result, r = repeats(), st = usStates[states.bids.form.state] || states.bids.form.state;
    const open = openNotices().sort((x, y) => B.moment(x.r.deadline).at - B.moment(y.r.deadline).at), all = listOf(c), ends = all.filter(i => !B.ours(i.r) && inDays(i, 180)), mine = all.filter(i => B.ours(i.r) && daysTo(i.r.end) >= 0);
    const cell = (name, key_, value, tone, text, title, from = '') => '<button type="button" data-fd="' + name + '" data-n="' + key_ + '" title="' + e(title) + '"><b class="num ' + (value ? tone : '') + '">' + value + '</b><small>' + text + (from ? '<i>' + e(from) + '</i>' : '') + '</small></button>';
    const at = m => states[m].place && states[m].place !== 'MI' ? ', ' + states[m].place : '';
    const wait = (m, text) => '<span class="fdCell' + (jobs.has(m) || !states[m].err ? ' is-wait' : '') + '"><b class="num">\u2013</b><small>' + text + '</small></span>';
    const lead = r ? '<div class="fdLeadLine"><b class="num">' + r.all.toLocaleString('en-US') + '</b><p>places in Detroit were cited for the same sanitation topic on two or more dates.<small>' + r.clean + ' of the ' + r.shown + ' with the most dates have no pest code. Last 12 months.</small>' + (states.city.failed ? '<small class="fdLate">' + e(states.city.err || stale('city')) + '</small>' : '') + '</p>' + (states.city.failed ? act('again', 'Try again', 'RefreshCcw', 'sm') : '') + ((!live || states.city.next) && !DeskTour.running() ? act('live', live ? 'Show the newest' : 'Show them', '', 'sm') : '') + '</div>'
      : can.city() && !states.city.err ? '<div class="fdLeadLine is-wait"><b class="num">\u2013</b><p>Looking across Detroit for repeated sanitation<small>Until then you see the dated records of ' + S.say(captured) + '.</small></p></div>'
      : '<div class="fdLeadLine"><b class="num">' + datedRepeats() + '</b><p>of ' + FieldCapture.length + ' dated places were cited for the same sanitation topic on two or more dates.<small>' + (states.city.err ? 'Detroit\u2019s records didn\u2019t answer. ' : '') + 'Records of ' + S.say(captured) + '.</small></p>' + (states.city.err ? act('again', 'Try again', 'RefreshCcw', 'sm') : '') + '</div>';
    const bids = !can.bids() && !can.renewals() ? '' : '<div class="fdCells" role="group" aria-label="Purchasing window, ' + e(st) + '">' + (can.bids() ? n ? cell('mode', 'bids', open.length, 'hot', (open.length === 1 ? 'open notice' : 'open notices') + at('bids'), 'Federal notices with a confirmed deadline', copyDay('bids') ? 'SAM.gov copy ' + S.say(copyDay('bids')) : '') : wait('bids', 'open notices') : '') + (can.renewals() ? c ? cell('bidview', 'renewals', ends.length, 'warm', (ends.length === 1 ? 'contract ends in 180 days' : 'contracts end in 180 days') + at('renewals'), 'Pest control contracts in ' + st, c.partial ? 'one list didn\u2019t answer' : '') : wait('renewals', 'contracts end in 180 days') : '') + (mine.length ? cell('ours', '', mine.length, '', mine.length === 1 ? 'is ours to defend' : 'are ours to defend', 'Contracts Orkin holds today') : '') + '</div>';
    return '<section class="fdToday" aria-label="Today">' + lead + bids + '</section>';
  }
  const datedRepeats = () => listOf(states.local.result).filter(i => S.profile(i.r).repeatSanitation).length;
  const cityPortal = portals['City and county'][0][1], statePortal = portals['State of Michigan'][0][1];
  /** Where the next solicitation will show up. */
  const portalFor = c => c.level === 'city' && /\bdetroit\b/i.test(c.agency) ? [cityPortal, 'Open city portal'] : c.level === 'state' && /\bmichigan\b/i.test(c.agency) ? [statePortal, 'Open state portal'] : ['city', 'state'].includes(c.level) && P.safeUrl(c.source?.url) ? [c.source.url, 'Open its list'] : null;
  /** Which list is missing from the contracts, in the words of the search. */
  const missingFrom = () => (states.renewals.result?.warnings || []).filter(w => /didn\u2019t answer|may be missing/.test(w)).map(w => w.replace(/ Search again to complete the list\.$/, '')).join(' ') || 'One of the lists didn\u2019t answer.';
  const lateNote = () => states.renewals.failed ? '<small class="fdLate">' + e(states.renewals.err || stale('renewals')) + '</small>' : '';
  /** A contract that ends in days comes before everything else on the desk. Its place is there from the start, so nothing moves when it arrives. */
  function urgentCard() {
    if (mode !== 'local' || !can.renewals()) return '';
    const st = usStates[states.renewals.form.state] || '', list = urgentContracts(), i = list[0], next = listOf(states.renewals.result).filter(x => !B.ours(x.r) && daysTo(x.r.end) >= 0).sort((x, y) => x.r.end.localeCompare(y.r.end))[0];
    if (!states.renewals.result) return '<section class="fdUrgent calm' + (states.renewals.err ? '' : ' is-wait') + '">' + (states.renewals.err ? P.days(null) + '<div class="fdUrgentText"><h2>Contracts that end soon</h2><p>' + e(states.renewals.err) + '</p></div><div class="actions">' + act('again', 'Try again', 'RefreshCcw') + '</div>' : '<span class="fdDays word">' + ic('Clock3', 20) + '</span><div class="fdUrgentText"><h2>Checking which contracts end soon</h2><p>Federal, city and state pest control contracts in ' + e(st) + '.</p></div>') + '</section>';
    // Half an answer is never an all-clear.
    const half = states.renewals.result.partial;
    if (!i) return '<section class="fdUrgent calm">' + (next ? P.days(daysTo(next.r.end)) : P.days(null)) + '<div class="fdUrgentText"><h2>' + (half ? 'A contract that ends soon may be missing' : 'No contract is about to run out') + '</h2><p>' + (half ? e(missingFrom()) + ' ' : '') + (next ? 'The next one: ' + e(B.holder(next.r).name) + ', until ' + S.say(next.r.end) + '.' : 'None ends within ' + withins[states.renewals.form.within] + ' in this search.') + '</p>' + lateNote() + '</div>' + (next ? '<div class="actions">' + act('contract', 'See contract', 'FileText', '', next.key) + (half ? act('again', 'Try again', 'RefreshCcw') : '') + '</div>' : half ? '<div class="actions">' + act('again', 'Try again', 'RefreshCcw') + '</div>' : '') + '</section>';
    const c = i.r, n = daysTo(c.end), portal = portalFor(c);
    return '<section class="fdUrgent" aria-label="Most urgent">' + P.days(n, 'hot') + '<div class="fdUrgentText">' + cap((n === 0 ? 'Ends today' : 'Ends in ' + plural(n, 'day')) + ', list of ' + S.say(c.asOf || B.dayIn(Date.parse(states.renewals.result.checkedAt), B.homeZone()))) + '<h2>' + e(B.brief(c.agency)) + ': pest control contract</h2><p>' + e(B.title(c.incumbent)) + ' holds it until ' + S.say(c.end) + '. ' + (B.stretched(c) ? e(B.stretch(c)) + ' ' : '') + '<span>' + e(B.steps(c, today())[0]) + (list.length > 1 ? ' ' + (list.length - 1) + (list.length === 2 ? ' more ends soon.' : ' more end soon.') : '') + '</span></p>' + lateNote() + '</div><div class="actions">' + (portal ? '<a class="button primary" data-portal="' + e(portal[0]) + '" target="_blank" rel="noreferrer noopener" href="' + e(portal[0]) + '">' + ic('ArrowUpRight', 16) + '<span>' + portal[1] + '</span></a>' : act('findnotice', 'Look for a notice', 'Search', 'primary', i.key)) + act('contract', 'See contract', 'FileText', '', i.key) + '</div></section>';
  }
  function bidSwitch() {
    if (!isBid(mode)) return '';
    const open = openNotices().length, ends = listOf(states.renewals.result).length, day = copyDay('bids');
    const sub = { bids: states.bids.result ? open + ' open' + (day ? ', copy from ' + P.short(day) : '') : 'Bids you can answer now', renewals: states.renewals.result ? ends + (ends === 1 ? ' contract' : ' contracts') + (urgentContracts().length ? ', ' + urgentContracts().length + ' can\u2019t wait' : '') : 'Who has the work, and until when', portals: buying.flatMap(k => portals[k]).length + ' official portals' };
    return '<div class="fdBidSwitch" role="group" aria-label="Bid desk views">' + Object.entries(bidViews).map(([k, v]) => '<button type="button" data-fd="bidview" data-n="' + k + '" aria-pressed="' + (mode === k) + '"><b>' + v + '</b><small>' + e(sub[k]) + '</small></button>').join('') + '</div>';
  }
  function toolbar() {
    const a = fit();
    return '<div class="fdBar"><label class="fdFind">' + ic('Search', 17) + '<input type="search" id="fdFilter" placeholder="' + (isSite(mode) ? 'Name, street or ZIP' : isDoc(mode) ? 'Filter these pages' : 'Buyer or place') + '" aria-label="Filter these results" title="' + (isSite(mode) ? 'Finds a name, street, ZIP, chain or ID' : isDoc(mode) ? '' : 'Finds a buyer, a place or a number') + '" value="' + e(a.term) + '"></label><div id="fdFilters" class="fdFilters" role="group" aria-label="Show"></div>' + (isSite(mode) ? '<button type="button" class="fdMoreBtn" data-fd="more" id="fdMoreBtn"></button>' : '') + '</div>';
  }

  /* ---------- screen: rows ---------- */
  const street = r => B.title(String(r.address || '').split(',')[0]);
  const hostOf = r => { try { return new URL(r.source.url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function sizeOf(r) {
    const m = S.measures(r).filter(x => !/residents/.test(x[1]))[0];
    return m ? '<span class="fdSize"><b class="num">' + m[0].toLocaleString('en-US') + '</b><small>' + (/room/i.test(m[1]) ? 'rooms' : /apartment/i.test(m[1]) ? 'homes' : /capacity/i.test(m[1]) ? 'licensed' : /floor/i.test(m[1]) ? 'sq ft' : 'beds') + '</small></span>' : '';
  }
  function watchTag(x) {
    const d = K.due(x, now());
    return '<span class="fdDoc' + (d.now ? ' is-due' : '') + '">' + e(d.over ? B.statusText[d.over] : d.control?.eligibility ? 'Walk missed' : x.type === 'contract' ? d.now ? 'Review now' : d.next ? 'Review ' + P.short(d.next.date) : (d.left < 0 ? 'Ended ' : 'Ends ') + P.short(x.record.end) : d.next ? d.next.label : 'No date ahead') + '</span>';
  }
  function row(item, i, on) {
    const r = item.r, m = markOf(item);
    let left, title, sub, text, side = '';
    if (item.type === 'site') {
      left = '<span class="fdNo num">' + String(i + 1).padStart(2, '0') + '</span>'; title = B.title(r.name);
      sub = (r.kind === 'tickets' ? r.facilityType || 'Building' : P.kinds[S.profile(r).kind]) + ' · ' + street(r) + (r.city && !/^detroit$/i.test(r.city) ? ', ' + B.title(r.city) : ''); text = S.brief(r); side = P.mini(r, today()) || (Number.isFinite(r.score) ? P.score(r.score, true) : '') || sizeOf(r);
    } else if (item.type === 'notice') {
      const s = B.status(r, now()), d = B.moment(r.deadline);
      left = s === 'Open' ? P.days(B.daysLeft(d, now())) : '<span class="fdDays word ' + s.toLowerCase() + '">' + ic({ Watch: 'Eye', Verify: 'CircleAlert', Awarded: 'CheckCheck', Canceled: 'CircleX' }[s] || 'Clock3', 18) + '</span>';
      title = r.title; sub = [B.buyer(r.agency, r.office).office, B.place(r)].filter(Boolean).join(' · ');
      text = s === 'Open' ? 'Due ' + B.spell(d).main.replace(/^\w+, /, '') + (c => c?.fromText ? '. ' + c.label + ' ' + B.daysText(c.days) : '')(B.controlling(r, item.x?.review, now()).next) : B.statusText[s] + (r.posted ? ', posted ' + S.say(r.posted) : ''); side = item.x ? watchTag(item.x) : '';
    } else if (item.type === 'contract') {
      left = P.days(daysTo(r.end), B.urgent(r, today()) ? 'hot' : ''); title = B.holder(r).name; sub = [B.scope(r.scope), B.place(r)].filter(Boolean).join(' · ');
      text = B.title(r.incumbent) + (daysTo(r.end) < 0 ? ', ended ' : ', until ') + S.say(r.end); side = item.x ? watchTag(item.x) : B.ours(r) ? '<span class="fdDoc is-ours">Defend</span>' : P.track(r, today(), true);
    } else {
      const st = docState(r);
      left = '<span class="fdDays word doc">' + ic(r.gov ? 'ShieldCheck' : 'FileText', 18) + '</span>'; title = r.source.title; sub = hostOf(r) + (r.gov ? ' · Government page' : ''); text = r.cues[0] || 'No number, date or topic word in the result'; side = '<span class="fdDoc is-' + st + '">' + docStates[st] + '</span>';
    }
    return '<button type="button" data-fd="choose" data-n="' + e(item.key) + '" aria-pressed="' + on + '" class="fdItem is-' + item.type + '">' + left + '<span class="fdMain"><strong>' + e(title) + '</strong><small>' + e(sub) + '</small><em>' + P.mark(m) + e(text) + '</em></span>' + (side ? '<span class="fdSide">' + side + '</span>' : '') + '</button>';
  }

  /* ---------- screen: one place ---------- */
  const panel = (id, title, body, cls = '', right = '') => '<section class="fdPanel ' + cls + '"' + (id ? ' id="' + id + '"' : '') + '><div class="fdPanelHead">' + cap(title) + right + '</div>' + body + '</section>';
  const first = s => String(s).split(/(?<=[.?!])\s/)[0];
  const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
  const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
  function siteHead(item) {
    const r = item.r, p = S.profile(r), id = r.ccn ? 'CMS ' + r.ccn : r.establishmentId ? 'Detroit ID ' + r.establishmentId : r.license ? 'License ' + r.license : r.parcelId ? 'Parcel ' + r.parcelId : r.kind === 'housing' ? 'HUD ' + String(r.id).replace(/^hud-/, '') : '';
    return '<header class="fdName"><div class="fdNameTop">' + cap(P.kinds[p.kind]) + (id ? act('id', e(id), 'Copy', 'fdId', '', 'title="Copy the agency\u2019s number"') : '<small>Operator page</small>') + P.mark(markOf(item)) + '</div><h2>' + e(B.title(r.name)) + '</h2><p class="fdWhere">' + ic('MapPin', 15) + '<span>' + e(r.address) + '</span></p>' +
      '<div class="actions">' + act('brief', 'Open site brief', 'Scan', 'primary') + (r.ccn && ['nursing', 'hospital'].includes(p.kind) ? act('records', jobs.has('detail') ? 'Loading' : p.kind === 'hospital' ? 'Check beds' : 'Surveys and fines', 'ClipboardList', '', '', can.health() && !jobs.has('detail') ? '' : 'disabled') : '') + act('research', 'Find documents', 'Search') + '</div></header>';
  }
  function whyCard(item) {
    const r = item.r, p = S.profile(r);
    const tags = [p.findings.length && !p.pest ? tag('No pest code in these records', 'good') : '', p.disputed ? tag('Dispute pending', 'wait') : '', r.listedStatus && !/^(?:Open|Regular license)$/.test(r.listedStatus) ? tag(r.kind === 'assisted' ? r.listedStatus : 'Listed as ' + r.listedStatus.toLowerCase() + ': check before you go', 'wait') : ''].join('');
    return '<section class="fdWhyCard"><i class="tl"></i><i class="br"></i>' + cap('Why review this site') + '<p>' + e(S.why(r)) + '</p>' + (tags ? '<div class="fdTags">' + tags + '</div>' : '') + '<div class="fdWhyFoot">' + P.bars(R.rank(item, now())) + act('order', 'Why this order', 'Info', 'miniLink') + '</div></section>';
  }
  /** The latest report and its follow-up, side by side. */
  function latestPair(r) {
    const l = S.latest(r);
    if (!l.date) return '';
    const states_ = [...new Map(l.items.map(x => [x.state.label, x.state])).values()].map(P.state).join('');
    return '<section class="fdPanel fdPair"><div><div class="fdPanelHead">' + cap(r.kind === 'tickets' ? 'Latest city ticket' : l.items.length ? 'Latest report with a finding' : 'Latest inspection') + '</div><h3 class="num">' + S.say(l.date) + '</h3>' + (l.items.length ? '<ul>' + [...l.items.reduce((m, x) => m.set(x.record.title, { ...x, n: (m.get(x.record.title)?.n || 0) + 1 }), new Map()).values()].map(x => '<li>' + e(x.record.title.replace(/^City ticket · /, '')) + (x.n > 1 ? ', ' + x.n + ' entries' : '') + (x.key === 'pest' && r.kind !== 'tickets' ? '<small>Can be about paperwork or a device.</small>' : '') + '</li>').join('') + '</ul>' : '<p>' + e(l.visit?.status || '') + '</p>') + '</div>' +
      '<div><div class="fdPanelHead">' + cap('Follow-up on record') + '</div>' + (states_ || '<p>No finding to follow up.</p>') + (l.later ? '<p>Later visit on ' + S.say(l.later.date) + ', ' + e(lower(l.later.status.replace(/^Inspection /, ''))) + '.</p>' : '') + (l.items.some(x => ['open', 'unknown'].includes(x.state.key)) ? '<small>' + (r.kind === 'tickets' ? 'A ticket says nothing about today. Look first, then ask.' : 'A missing correction doesn\u2019t prove that it continues. Ask.') + '</small>' : '') + '</div></section>';
  }
  /** Withdrawn, replaced and folded rows stay visible, with the reason why they don't count. */
  function dropped(r) {
    const used = new Set(S.profile(r).findings.map(x => x.record));
    return (r.records || []).filter(x => !used.has(x) && (S.topic(x) || x.dismissed) && S.isDay(x.date)).map(x => { const d = S.disposition(x), out = ['withdrawn', 'superseded'].includes(d.key); return { date: x.date, title: x.title, src: x.source, cms: !!x.ccn, state: P.state({ key: d.key, label: out ? d.label + '. Not counted.' : 'Same event as an earlier report. Not counted again.' }) }; });
  }
  /** A city ticket: the decision comes first, then the money, as the city publishes it. */
  const rest = x => /^City ticket/.test(x.title || '') ? '<small>' + e(String(x.status).split('. ').slice(1).join('. ')) + '</small>' : '';
  function reportList(r) {
    const p = S.profile(r), days = new Map();
    const visits = (r.records || []).filter(x => x.type === 'inspection' && x.relevance === 'context' && !x.dismissed && S.isDay(x.date)).map(x => ({ date: x.date, title: x.title, src: x.source, state: P.state({ key: 'unknown', label: x.status }) }));
    for (const x of [...p.findings.map(x => ({ date: x.date, title: x.record.title, state: P.state(x.state) + rest(x.record), src: x.record.source, cms: !!x.record.ccn })), ...dropped(r), ...visits]) days.set(x.date, [...(days.get(x.date) || []), x]);
    const dates = [...days.keys()].sort().reverse();
    if (!dates.length) return panel('fdHistory', 'All reports', '<p>No report is loaded here. ' + (r.ccn && p.kind === 'nursing' ? 'Tap Surveys and fines, or use the agency links.' : 'Use the agency links, or find documents.') + '</p>' + act('links', 'Agency links', 'Layers', 'sm'));
    return panel('fdHistory', 'All reports', dates.map((d, i) => '<details class="fdDay" data-day="' + d + '"' + (i < 2 ? ' open' : '') + '><summary><b class="num">' + S.say(d) + '</b><small>' + plural(days.get(d).length, 'entry', 'entries') + '</small>' + ic('ChevronDown', 15) + '</summary>' + days.get(d).map(x => '<article class="fdEvent"><span><b>' + e(x.title) + '</b>' + x.state + '</span>' + link(x.src, x.cms ? 'CMS list' : 'Record') + '</article>').join('') + '</details>').join('') + (r.ccn ? '<small>In the CMS list, search for ' + e(r.ccn) + '.</small>' : ''), '', '<small>' + plural(dates.length, 'date') + '</small>');
  }
  /** What only some kinds of places have: a federal score, a license, a company that runs several of them. */
  function extras(r) {
    const score = Number.isFinite(r.score) ? panel('fdScore', 'Last federal inspection', P.score(r.score) + '<p>' + (r.score < 60 ? 'Below the 60 points it takes to pass. ' : 'It passed. ') + 'The score covers apartments, shared areas, building systems and the grounds. It doesn\u2019t say what was found. Ask the manager for the report.</p>', '', S.isDay(r.scoreDate) ? '<small>' + S.say(r.scoreDate) + '</small>' : '') : '';
    const m = r.manager, runs = m ? panel('fdManager', 'Who runs it', '<div class="fdWho"><b>' + e(m.name) + '</b>' + (m.phone ? '<a class="fdLink" href="tel:+1' + m.phone.replace(/\D/g, '') + '">' + ic('Smartphone', 14) + e(m.phone) + '</a>' : '') + '</div>' + (m.sites > 1 ? '<p>This company runs ' + m.sites + ' listed communities in this state. One conversation can open several sites. Ask who buys pest control for all of them.</p>' : '<p>Ask who buys pest control and trash service for this community.</p>') + '<small>A company\u2019s main number, not a person\u2019s.</small>') : '';
    const license = r.kind === 'assisted' ? panel('fdLicense', 'License', P.facts([P.row('Rule violation within a year', r.ruleViolation ? '<b>Yes</b><small>The list doesn\u2019t say which rule. The state\u2019s report does.</small>' : 'None noted'), P.row('Status', e(r.listedStatus)), P.row('Runs', [S.isDay(r.licenseFrom) ? 'from ' + S.say(r.licenseFrom) : '', S.isDay(r.licenseTo) ? 'until ' + S.say(r.licenseTo) : ''].filter(Boolean).join(' ') || 'Not stated'), P.row('Kind', e(r.facilityType)), P.row('Number', e(r.license))]) + '<div class="fdGap">' + link(r.source, 'Inspection reports of the state') + '</div>') : '';
    return score + license + runs;
  }
  function siteView(item) {
    const r = item.r, p = S.profile(r), f = fresh.get(item.key), size = S.measures(r);
    const ask = panel('fdAsk', 'Ask the ' + lower(p.role), '<p class="fdQuestion">' + e(p.question) + '</p><div class="fdAskFoot">' + act('copy', 'Copy question', 'Copy', 'sm') + '<small>Keep the citation to yourself. Ask how the work is checked.</small></div>', 'fdAsk');
    const walk = panel('fdWalk', 'Walk it in this order', '<ol class="fdSteps">' + S.strategy(r).slice(0, 5).map(s => '<li class="fdPriority"><b>' + e(s.title) + '</b><p>' + e(first(s.detail)) + '</p></li>').join('') + '</ol>' + act('plan', 'Open the inspection plan', 'ListChecks', 'sm'));
    const capacity = size.length ? panel('fdSize', 'Size on record', '<div class="fdMetrics">' + size.map(([n, label, src, means, at]) => '<div><strong class="num">' + n.toLocaleString('en-US') + '</strong><b>' + e(label.split(' · ')[0]) + '</b><small>' + e(means) + '</small><span><small>' + (at ? 'As of ' + S.say(at) : 'No date given') + '</small>' + link(src, 'Source') + '</span></div>').join('') + '</div>') : '';
    const about = [['Main number', r.phone], ['Chain', r.chain && B.title(r.chain)], [r.kind === 'assisted' ? 'License holder' : 'Legal name', r.legalName && B.title(r.legalName)], ['Type', r.kind === 'assisted' ? '' : r.facilityType], ['Ownership', r.ownership], ['County', r.county]].filter(([, v]) => v);
    const notes = [f ? 'Loaded ' + stamp(f.when) + '.' : '', ...(f?.warnings || r.scopeNotes || []), 'Records can be late or incomplete. Confirm the operator and the address.'].filter(Boolean).join(' ');
    return siteHead(item) + '<div class="fdBody">' + whyCard(item) + P.strip(r, today()) + (p.findings.length || !Number.isFinite(r.score) ? latestPair(r) : '') + extras(r) + ask + walk + capacity + P.fines(r) + reportList(r) + (about.length ? panel('', 'About the facility', P.facts(about.map(([a, b]) => P.row(a, e(b))))) : '') + '<div class="fdLimits"><small>' + e(notes) + '</small>' + link(r.source, 'Facility record') + '</div></div>';
  }

  /* ---------- screen: notices, contracts, documents ---------- */
  const overText = { Canceled: ['Canceled. Nothing is due.', 'Look for a new notice of the same office before you put it away.'], Awarded: ['Awarded. Nothing is due.', 'The award shows who has the work. It is useful for the next round.'], Closed: ['Closed. Nothing is due.', 'The response time has passed.'] };
  /** The next date that decides. Dates out of the notice's own sentences are marked as such, and nothing is due under a notice that is over. */
  function control(r, x) {
    const c = B.controlling(r, x?.review, now()), n = c.next, box = (cls, left, body) => '<div class="fdControl' + cls + '">' + left + '<div>' + body + '</div></div>';
    if (c.over) return box(' none', '<span class="fdDays word">' + ic({ Awarded: 'CheckCheck', Canceled: 'CircleX' }[c.over] || 'Clock3', 24) + '</span>', '<b>' + overText[c.over][0] + '</b><small>' + overText[c.over][1] + '</small>');
    const missed = c.missed.map(m => '<div class="fdAlert">' + ic('AlertTriangle', 17) + '<p><b>The mandatory site walk was on ' + e(m.days ? B.daysText(m.days) : B.longDay(m.m.day)) + '.</b> ' + (m.fromText ? 'That is what the notice says. ' : '') + 'Ask the contracting office whether you can still bid before you spend more time on it.</p></div>').join('');
    const unread = c.unread.length ? '<p class="fdBefore">' + ic('CircleAlert', 15) + '<span>The notice names a ' + c.unread.join(' and a ') + ' before this. Read ' + (c.unread.length > 1 ? 'them' : 'it') + ' below.</span></p>' : '';
    const gone = c.list.filter(d => d.fromText && d.over && !d.mandatory).map(d => (d.kind === 'questions' ? 'Questions were due ' : 'The site visit was on ') + B.daysText(d.days) + ', from the notice\u2019s text.').join(' ');
    if (!n) return missed + box(' none', P.days(null), cap('Next controlling deadline') + '<b>No confirmed date ahead</b><small>Open the official notice and check its latest version.' + (gone ? ' ' + e(gone) : '') + '</small>' + unread);
    const t = n.fromText ? { main: B.daysText(n.days), note: 'From the notice\u2019s text. Confirm it.' } : B.spell(n.m), later = c.list.filter(d => d !== n && !d.over).map(d => d.label + ' ' + (d.fromText ? B.daysText(d.days) : B.spell(d.m).main)).join('. ');
    return missed + box('', P.days(n.left), cap('Next controlling deadline') + '<b>' + e(n.label) + '</b><span class="num">' + e(t.main) + '</span>' + (t.note ? '<small>' + e(t.note) + '</small>' : '') + (later ? '<small>Then: ' + e(later) + '.</small>' : '') + (gone ? '<small>' + e(gone) + '</small>' : '') + unread);
  }
  const callNames = { pursue: 'Pursue', review: 'Review first', pass: 'Pass' };
  function watchPanel(item) {
    const x = K.watched(item.key);
    if (!x) return '';
    const rows_ = item.type === 'contract' ? B.reviewDates(x.record.end, today(), B.MARKS, x.done, K.savedOn(x)) : [], old = K.stale(x, now()), diff = x.before ? B.compare(x.before, x.record) : [];
    const mark = m => { const off = !x.marks.includes(m.days); return '<button type="button" data-fd="mark" data-n="' + m.days + '" class="is-' + (off ? 'skip' : m.state) + '" aria-pressed="' + !off + '" title="' + (off ? 'Turn this review date on' : 'Turn this review date off') + '"><b class="num">' + m.days + '</b><small>' + P.short(m.date) + '</small><em>' + (off ? 'Off' : m.state === 'passed' ? 'Passed' : m.state === 'done' ? 'Done' : m.state === 'due' ? 'Review now' : B.left(m.left)) + '</em></button>'; };
    return panel('fdWatch', 'On your watchlist', (x.call ? '<div class="fdCall ' + x.call + '"><b>' + callNames[x.call] + '</b><p>' + e([...x.why, x.note].filter(Boolean).join('. ')) + '</p></div>' : '') +
      (rows_.length ? '<div class="fdMarks">' + rows_.map(mark).join('') + '</div>' + (K.due(x, now()).now ? act('markdone', 'Reviewed today', 'Check', 'sm') : '') : '') +
      '<p class="fdNote' + (old ? ' old' : '') + '">Last checked ' + S.say(x.checked.slice(0, 10)) + '. ' + (old ? 'That is over ' + K.STALE + ' days ago: check it again before you rely on it. ' : '') + '' + (calendarFile(x) ? 'The app shows these dates when it is open. It can\u2019t remind you while it is closed. A calendar file is a copy: it doesn\u2019t follow later changes.' : 'No date is ahead.') + '</p>' +
      '<div class="actions">' + act('recheck', jobs.has('recheck') ? 'Checking' : 'Check again', 'RefreshCcw', 'sm', '', jobs.has('recheck') ? 'disabled' : '') + (calendarFile(x) ? act('ics', 'Calendar file', 'CalendarDays', 'sm') : '') + act('unwatch', 'Remove', 'Trash2', 'sm quiet') + '</div>') + P.changes(diff, x.before ? S.say(String(x.before.at).slice(0, 10)) : '');
  }
  const watchButton = (item, label = 'Watch', cls = '') => K.watched(item.key) ? act('towatch', 'On your watchlist', 'Check', 'on') : act('watch', label, 'Eye', cls, '', K.ready('watch') ? '' : 'disabled');
  const outside = (url, label, cls = 'button') => P.safeUrl(url) ? '<a class="' + cls + '" target="_blank" rel="noreferrer noopener" href="' + e(P.safeUrl(url)) + '">' + ic('ArrowUpRight', 16) + '<span>' + label + '</span></a>' : '';
  const classText = s => String(s || '').replace('NAICS 561710', 'Pest control services (NAICS 561710)').replace('PSC S207', 'Insect and rodent control (PSC S207)');
  const kindsOfFact = { walk: 'visit', questions: 'questions', term: 'term', licenses: 'license', insurance: 'insurance', eligibility: 'eligibility', incumbent: 'incumbent' };
  const sentence = (r, name) => (r.facts || []).filter(f => f.kind === kindsOfFact[name]).map(f => f.text).join(' ');
  /** The sentences of the notice that decide whether a bid is worth it. A missing one is a question, not a "no". */
  function noticeWords(r, x) {
    const line_ = f => {
      const v = x?.review?.[f.key], said = sentence(r, f.key), own = v?.state === 'none' ? f.none : v?.state === 'set' ? (f.date ? B.spell(B.entered(v) || {}).main || 'Noted, without a date' : v.text) : '';
      return '<div><dt>' + e(f.label) + '</dt><dd' + (own || said || f.key === 'eligibility' && r.setAside ? '' : ' class="no"') + '>' + (own ? e(own) + ' <small>Your note</small>' : said ? e(said) : f.key === 'eligibility' && r.setAside ? e(r.setAside) : 'Not stated in this record') + '</dd></div>';
    };
    return panel('', 'What decides a bid', '<dl class="fdSaid">' + B.facts.filter(f => f.key !== 'sites').map(line_).join('') + '</dl><p class="fdNote">' + (r.facts?.length ? 'Sentences come from the notice itself. ' : '') + 'Not stated doesn\u2019t mean there is no requirement. Read the notice and its attachments, then complete the bid review.</p>') + (r.text && !/^amendment/i.test(r.text) ? panel('', 'Scope in the notice\u2019s words', '<p>' + e(r.text) + '</p>') : '');
  }
  /** Every version the issuer posted under this number, with what moved from one to the next. */
  function versions(r) {
    const v = r.versions || [];
    if (v.length < 2 && !r.award) return '';
    const line_ = (x, i) => { const was = v[i - 1], moved = was && B.compare({ deadline: was.deadline }, { deadline: x.deadline })[0]; return '<li><b class="num">' + S.say(x.posted) + '</b><span>' + e(x.type) + '</span><small>' + e(x.deadline ? 'Due ' + B.spell(x.deadline).main : 'No deadline') + '</small>' + (moved ? tag(moved.label, moved.kind === 'earlier' ? 'wait' : 'early') : '') + '</li>'; };
    const award = r.award ? '<li><b class="num">' + S.say(r.award.date) + '</b><span>Awarded to ' + e(B.title(r.award.awardee)) + '</span><small>' + e([r.award.number, r.award.amount > 0 ? B.money(r.award.amount) : ''].filter(Boolean).join(', ')) + '</small></li>' : '';
    return panel('', 'Versions of this notice', '<ol class="fdVersions">' + v.map(line_).join('') + award + '</ol>', '', r.actions > 1 ? '<small>' + r.actions + ' postings</small>' : '');
  }
  function noticeView(item) {
    const r = item.r, s = B.status(r, now()), x = K.watched(item.key), who = B.buyer(r.agency, r.office), m = markOf(item);
    const begun = Object.values(x?.review || {}).some(v => v?.state) || x?.papers.length || x?.call;
    return '<header class="fdName"><div class="fdNameTop">' + tag(B.statusText[s], { Open: 'open', Watch: 'early', Verify: 'wait' }[s] || '') + (r.number ? act('id', e(r.number), 'Copy', 'fdId', '', 'title="Copy the solicitation number"') : '') + '<span class="fdWhen copy">' + e(noticeFrom(item)) + '</span>' + P.mark(m) + '</div><h2>' + e(r.title) + '</h2><p class="fdWhere">' + ic('Building2', 15) + '<span>' + e([who.office, who.top].filter(Boolean).join(', ')) + '</span></p><div class="actions">' + act('review', begun ? 'Continue the review' : 'Review bid', 'ClipboardCheck', 'primary', '', K.ready('watch') ? '' : 'disabled') + watchButton(item) + outside(r.url || 'https://sam.gov/', 'Official notice') + '</div></header>' +
      '<div class="fdBody">' + control(r, x) + (m?.was ? P.changes(B.compare(m.was, r), 'your last look') : '') + watchPanel(item) +
      panel('', 'What the list says', P.facts([P.row('Notice type', e(r.stage)), P.row('Service site', e(r.address || B.place(r)) || 'Not stated'), P.row('Response due', e(B.spell(r.deadline).main) || 'Not stated'), P.row('Posted', S.isDay(r.posted) ? S.say(r.posted) : ''), P.row('Set-aside', e(r.setAside) || 'Not stated'), P.row('Class', e(classText(r.scope))), P.row('Found by', { code: 'Filed as pest control', title: 'Pest work in the title', text: 'Pest work is one part of a larger package' }[r.match]), P.row('Buyer', e([who.office, who.top].filter(Boolean).join(', ')))])) +
      noticeWords(r, x) + versions(r) +
      '<div class="fdLimits"><small>' + e(B.statusHelp[s] + ' ' + (s === r.status ? r.nextStep || '' : 'Check the latest version on SAM.gov.')) + '</small>' + (S.officialDeadline(r, now()) ? act('due', 'Deadline as calendar file', 'CalendarDays', 'miniLink') + '<small>A calendar file is a copy. It doesn\u2019t change when the issuer moves the date.</small>' : '') + '</div></div>';
  }
  const contractQuestion = r => 'Is a new solicitation planned for contract ' + (r.number || '') + ', and where will it be posted?';
  /** Plain dates inside a note of the reader become dates a person reads. */
  const dated = t => String(t).replace(/\b20\d\d-\d\d-\d\d\b/g, d => S.say(d));
  function contractView(item) {
    const r = item.r, n = daysTo(r.end), h = B.holder(r), m = markOf(item), ours = B.ours(r), hot = !ours && B.urgent(r, today()), portal = portalFor(r);
    const name = n === null ? ['No end date', ''] : n < 0 ? ['Just ended', 'wait'] : ours ? ['Yours to defend', 'early'] : hot ? ['Can\u2019t wait', 'open'] : ['Contract ends', n <= 180 ? 'wait' : ''];
    const under = [h.office && !h.name.includes(h.office) ? h.office : '', h.branch, h.agency !== h.name ? h.agency : ''].filter(Boolean).join(', ');
    const go = portal ? outside(portal[0], portal[1], 'button' + (hot ? ' primary' : '')).replace('<a ', '<a data-portal="' + e(portal[0]) + '" ') : act('findnotice', 'Look for a notice', 'Search', hot ? 'primary' : '');
    const next = '<ol class="fdSteps">' + B.steps(r, today()).map(t => '<li><p>' + e(t) + '</p></li>').join('') + '</ol>';
    const money = r.amount > 0 ? e(B.money(r.amount)) + '<small>' + (r.level === 'federal' ? 'Committed so far. Not a yearly price.' : 'As the list states it. Not a yearly price.') + '</small>' : '';
    const notes = (r.notes || []).filter(t => !/renewal to defend/i.test(t));
    return '<header class="fdName"><div class="fdNameTop">' + tag(...name) + (r.number ? act('id', e(r.number), 'Copy', 'fdId', '', 'title="Copy the contract number"') : '') + P.mark(m) + '</div><h2>' + e(h.name) + '</h2><p class="fdWhere">' + ic('Building2', 15) + '<span>' + e(under || h.agency) + '</span></p><div class="actions">' + (hot ? go : '') + watchButton(item, 'Watch this contract', hot ? '' : 'primary') + (hot ? '' : go) + '</div></header>' +
      '<div class="fdBody"><section class="fdPanel fdEnds' + (hot ? ' hot' : '') + '"><div class="fdEndsTop">' + P.days(n, hot ? 'hot' : n > 180 ? 'calm' : '') + '<div>' + cap(n < 0 ? 'The period ended' : 'Current period ends') + '<b class="num">' + e(r.end ? B.longDay(r.end) : 'Not on record') + '</b><small>' + (r.endWithOptions > r.end ? 'With every option used: ' + S.say(r.endWithOptions) + '. An option year isn\u2019t an extension until the agency uses it.' : B.stretched(r) ? B.stretch(r) : 'No later end with options on this record.') + '</small></div></div>' + (n >= 0 ? P.track(r, today(), false, K.watched(item.key)?.marks) : '') + '<p class="fdNote">An end date isn\u2019t a solicitation. The agency can use an option, extend, or buy in another way.</p></section>' +
      panel('', ours ? 'Keep this one' : 'What to do next', next + (ours ? '' : '<div class="fdAskFoot">' + act('copy', 'Copy question for the buyer', 'Copy', 'sm') + '<small>' + e(contractQuestion(r)) + '</small></div>'), 'fdAsk') +
      (m?.was ? P.changes(B.compare(m.was, r), 'your last look') : '') + watchPanel(item) +
      panel('', 'What the record says', P.facts([P.row('Work', e(B.scope(r.scope))), P.row('Current provider', e(B.title(r.incumbent))), P.row('Service place', e([B.place(r), r.zip].filter(Boolean).join(' '))), P.row('Start', S.isDay(r.start) ? S.say(r.start) : ''), P.row('Amount on record', money), P.row('With every option', r.amountWithOptions > (r.amount || 0) ? e(B.money(r.amountWithOptions)) : ''), P.row('Offers received', Number.isFinite(r.offers) ? String(r.offers) : ''), P.row('How it was bid', r.competed ? e(B.scope(r.competed)) : ''), P.row('Reserved for', r.level === 'state' || r.level === 'city' ? '' : e(r.setAside) || 'Not stated'), P.row('Last bid number', e(r.solicitation)), P.row('Listed as', e(/^open$/i.test(r.status || '') ? 'Open, the city\u2019s word for a running contract' : r.status))])) +
      (notes.length ? panel('', 'Worth knowing', '<ul class="fdCues">' + notes.map(t => '<li>' + e(dated(t)) + '</li>').join('') + '</ul>') : '') +
      '<div class="fdLimits">' + link(r.source, r.source?.title || 'Official record') + (r.document ? link(r.document, r.document.title || 'The contract') : '') + (S.isDay(r.source?.date) ? '<small>Record from ' + S.say(r.source.date) + '</small>' : '') + '</div></div>';
  }
  function docView(item) {
    const r = item.r, st = docState(r);
    return '<header class="fdName"><div class="fdNameTop">' + cap(topics[r.topic] || 'Public document') + '</div><h2>' + e(r.source.title) + '</h2><p class="fdWhere">' + ic(r.gov ? 'ShieldCheck' : 'FileText', 15) + '<span>' + e(hostOf(r) + (r.gov ? ', a government page' : ', check who publishes it')) + '</span></p><div class="actions">' + outside(r.source.url, 'Open the original', 'button primary') + '</div></header>' +
      '<div class="fdBody">' + panel('', 'Your check', '<div class="fdSeg" role="group" aria-label="Your check">' + Object.entries(docStates).map(([k, v]) => '<button type="button" data-fd="doc" data-n="' + k + '" aria-pressed="' + (st === k) + '">' + v + '</button>').join('') + '</div><p class="fdNote">A search result leads to a page. It is not a finding and never an open bid. Check the organization, the address and the date on the original.</p>') +
      panel('', 'Words found on the page', r.cues.length ? '<ul class="fdCues">' + r.cues.map(c => '<li>' + e(c) + '</li>').join('') + '</ul><small>Copied from the result. They are not assigned to a site.</small>' : '<p>The result shows no number, date or topic word.</p>') +
      panel('', 'What to check', '<p>' + e(topicHelp[r.topic] || 'Check the cited code, the correction plan, later visits and any dispute before you prepare a question.') + '</p>' + (S.isDay(r.source.date) ? '<small>Page date ' + S.say(r.source.date) + '. It can be the date of an update.</small>' : '')) + '</div>';
  }

  /* ---------- screen: put together ---------- */
  function portalView() {
    if (mode !== 'portals') return '';
    const at = K.get('seen').portals;
    return '<div class="fdPortals">' + buying.map(g => '<section><h3>' + g + '</h3>' + portals[g].map(([t, u, d, reg]) => '<article><div><b>' + e(t) + '</b>' + (reg ? tag(reg) : '') + '<p>' + e(d) + '</p>' + (at[u] ? '<small>You opened it on ' + S.say(at[u].slice(0, 10)) + '</small>' : '') + '</div><a class="button" data-portal="' + e(u) + '" target="_blank" rel="noreferrer noopener" href="' + e(u) + '" aria-label="Open ' + e(t) + '"><span>Open</span>' + ic('ArrowUpRight', 15) + '</a></article>').join('') + '</section>').join('') + '<p class="fdNote">Official pages to open and read yourself. The desk doesn\u2019t search them, and it doesn\u2019t know what they show today.</p></div>';
  }
  function directory(index = -1) {
    return '<div class="fdLinks"><small>Official pages to open yourself. The desk doesn\u2019t read them.</small>' + Object.entries(portals).map(([title, list], i) => '<details ' + (index === i ? 'open' : '') + '><summary>' + title + ic('ChevronDown', 15) + '</summary>' + list.map(([t, u, d, reg]) => '<a href="' + e(u) + '" target="_blank" rel="noreferrer noopener"><span><b>' + e(t) + '</b><small>' + e(d) + (reg ? ' ' + e(reg) + '.' : '') + '</small></span>' + ic('ArrowUpRight', 15) + '</a>').join('') + '</details>').join('') + '</div>';
  }
  const launch = {
    food: ['Look across Detroit, or at one place', 'Leave the name blank to see the places cited for the same sanitation topic on two or more dates. A name or a street shows the whole history of that place.'],
    health: ['Find a facility, then load its history', 'Nursing facilities with surveys and fines, assisted living with licensed capacity, hospitals with beds. Every number says what it counts.'],
    property: ['Apartments and buildings with a record', 'Apartment communities with their federal inspection score and the company that runs them, or Detroit buildings with a city ticket for waste or rodent harborage.'],
    bids: ['Federal pest control notices by state', 'Open means a confirmed deadline with its time zone. Early signals and unclear ones are listed apart.'],
    renewals: ['Contracts that end soon', 'See who has the work today and when the period ends, early enough to prepare.'],
    discover: ['Reports that no list carries', 'State surveys, correction plans, orders, audits and capacity pages. Every result is a page for you to check.'],
    watch: ['Nothing on your watchlist yet', 'Save a contract that ends or a notice from the Bid desk. You get review dates at 180, 120, 90 and 30 days before the end.']
  };
  /** The next contracts to end, ready to be saved, for a watchlist that is still empty. */
  function soonest() {
    const list = listOf(states.renewals.result).filter(i => daysTo(i.r.end) >= 0).sort((x, y) => x.r.end.localeCompare(y.r.end)).slice(0, 6);
    return list.length ? '<section class="fdSoon"><h3>These end soonest</h3>' + (states.renewals.result?.partial ? '<p class="fdLate">' + e(missingFrom()) + '</p>' : '') + list.map(i => '<article>' + P.days(daysTo(i.r.end), B.urgent(i.r, today()) ? 'hot' : '') + '<span><b>' + e(B.holder(i.r).name) + '</b><small>' + e(B.title(i.r.incumbent) + ', until ' + S.say(i.r.end)) + '</small></span>' + act('save', 'Watch', 'Eye', 'sm', i.key, 'aria-label="Watch ' + e(B.holder(i.r).name) + '"' + (K.ready('watch') ? '' : ' disabled')) + '</article>').join('') + '</section>' : '';
  }
  function split() {
    const a = fit();
    if (mode === 'watch' ? !items().length : !a.result) {
      if (mode === 'portals') return '';
      if (jobs.has(mode) && !isDoc(mode)) return '<div class="fdSplit" aria-hidden="true"><section class="fdList fdGhost"><i></i><i></i><i></i><i></i></section><section class="fdDetail fdGhost"><i></i><i></i></section></div>';
      const [t, p] = launch[mode];
      return '<div class="fdLaunch"><i class="tl"></i><i class="br"></i><h2>' + t + '</h2><p>' + p + '</p>' + (mode === 'watch' ? act('mode', 'Open the Bid desk', 'FileCheck2', 'primary', 'bids') : '') + '</div>' + (mode === 'watch' ? soonest() : '');
    }
    return '<div class="fdSplit"><section class="fdList" aria-label="Results"><div class="fdListHead"><div><span id="fdCount" role="status"></span>' + (mode === 'local' ? '<small id="fdFrom"></small>' : '') + '</div>' + (isSite(mode) ? '<label class="fdSwitch"><input type="checkbox" id="fdNoCorrected"' + (a.narrow.noCorrected ? ' checked' : '') + '><i></i><span>Hide corrected</span></label>' : '') + '</div><div id="fdSince"></div><div id="fdActive"></div><div id="fdCue" role="status" hidden></div><div id="fdList"></div></section><section class="fdDetail" id="fdRight" aria-label="Selected record" tabindex="-1"></section></div>';
  }
  function chips() {
    const a = fit(), list = items();
    return viewsOf(mode).map(([k, label]) => {
      const n = list.filter(i => fits(i, k)).length, unknown = k === 'deadline' && !states.bids.result;
      return '<button type="button" data-fd="filter" data-n="' + k + '" aria-pressed="' + (a.view === k) + '"' + (!n && !unknown && a.view !== k ? ' class="zero"' : '') + '>' + label + (unknown ? '' : '<b class="num">' + n + '</b>') + '</button>';
    }).join('');
  }
  function activeChips() {
    if (!isSite(mode)) return '';
    const n = fit().narrow, out = [...n.topics.map(k => ['topics', k, R.topics[k]]), ...n.kinds.map(k => ['kinds', k, R.kinds[k]]), ...n.sources.map(k => ['sources', k, R.sources[k]])];
    if (n.place.trim()) out.push(['place', '', n.place]);
    if (+n.within) out.push(['within', '', R.times[n.within]]);
    if (n.sort !== 'review') out.push(['sort', '', R.sorts[n.sort]]);
    return out.length ? '<div class="fdActive">' + out.map(([g, k, label]) => '<button type="button" data-fd="drop" data-n="' + e(g + '|' + k) + '" aria-label="Remove ' + e(label) + '">' + e(label) + ic('X', 13) + '</button>').join('') + act('clear', 'Clear all', '', 'miniLink') + '</div>' : '';
  }
  function sinceBar() {
    const a = fit(), marks = marksOf(mode), keys = new Set(items().map(i => i.key)), here = [...marks].filter(([k]) => keys.has(k)), since = a.since || states.city.since || states.bids.since;
    if (!here.length || !since) return '';
    const count = Object.keys(P.marks).map(k => [k, here.filter(([, m]) => m.kind === k).length]).filter(([, n]) => n);
    return '<div class="fdSince"><span>Since ' + e(P.short(B.dayIn(Date.parse(since), B.homeZone()))) + '</span>' + count.map(([k, n]) => '<button type="button" data-fd="only" data-n="' + k + '" aria-pressed="' + (a.only === k) + '" class="' + k + '"><b class="num">' + n + '</b> ' + P.marks[k].toLowerCase() + '</button>').join('') + act('seen', 'Mark as seen', '', 'miniLink') + '</div>';
  }
  const unit = { bids: ['notice'], renewals: ['contract'], discover: ['page'], portals: ['page'], watch: ['saved', 'saved'] };
  function updateList(keepDetail = false) {
    const a = fit(), box = $('#fdList');
    if (!box) return;
    const list = shown();
    if (!list.some(i => i.key === a.key) || mode === 'local' && !touched) { a.key = (mode === 'local' && a.view !== 'deadline' && list.find(i => i.type === 'site') || list[0])?.key || ''; keepDetail = false; }
    // Nothing came back at all: one wide answer instead of an empty half.
    wrap.classList.toggle('fdEmpty', !items().length);
    $('#fdFilters').innerHTML = chips();
    const more = $('#fdMoreBtn'), n = R.active(a.narrow);
    if (more) { more.innerHTML = ic('SlidersHorizontal', 16) + '<span>More filters</span>' + (n ? '<b class="num">' + n + '</b>' : ''); more.setAttribute('aria-label', 'More filters' + (n ? ', ' + n + ' active' : '')); more.classList.toggle('on', n > 0); }
    $('#fdCount').textContent = plural(list.length, ...(unit[mode] || (list.some(i => i.type !== 'site') ? ['result'] : ['place'])));
    if ($('#fdFrom')) $('#fdFrom').textContent = live ? 'Detroit as of ' + clock(states.city.result.checkedAt) + (listOf(states.care.result).length ? ', CMS copy ' + S.say(copyDay('care')) : '') : 'Dated records, ' + S.say(captured);
    if ($('#fdFrom') && copyDay('bids') && openNotices().length) $('#fdFrom').textContent += ', SAM.gov copy ' + S.say(copyDay('bids'));
    $('#fdActive').innerHTML = activeChips(); $('#fdSince').innerHTML = sinceBar();
    box.innerHTML = groups(list) || nothing();
    const cue = $('#fdCue'), places = list.filter(i => i.type === 'site'), clean = places.filter(i => !S.profile(i.r).pest).length;
    cue.hidden = !(isSite(mode) && ['sanitation', 'repeatSanitation'].includes(a.view) && places.length);
    if (mode === 'bids' && !list.some(i => !i.unplaced && B.status(i.r, now()) === 'Open') && elsewhere()) { cue.hidden = false; cue.innerHTML = elsewhere(); }
    else cue.innerHTML = cue.hidden ? '' : '<b class="num">' + clean + ' of ' + places.length + '</b> places have no pest code in these records. A search for pest codes alone would miss them.';
    if (!keepDetail) detail();
  }
  /** Nothing open here: where pest control is asked for today. */
  function elsewhere() {
    const near = (states.bids.result?.elsewhere || []).filter(x => x.open && x.state !== states.bids.form.state).slice(0, 7), st = usStates[states.bids.form.state] || 'this state';
    return near.length ? '<b>None is open in ' + e(st) + ' today.</b> Open in other states:<span class="fdNear">' + near.map(x => '<button type="button" data-fd="state" data-n="' + e(x.state) + '">' + e(usStates[x.state] || x.state) + '<b class="num">' + x.open + '</b></button>').join('') + '</span>' : '';
  }
  function groups(list) {
    let last = '', i = 0;
    const title = item => mode === 'renewals' ? ['Can\u2019t wait', 'Ends within 180 days', 'Ends later', 'Yours to defend', 'Just ended, no newer contract found'][shelf(item)] : item.unplaced ? 'The notice names no place' : mode === 'bids' ? { Open: 'Deadline confirmed', Verify: 'Check the status first', Watch: 'Early signals, no bid yet' }[B.status(item.r, now())] || 'Past notices' : mode !== 'local' ? '' : item.type === 'notice' ? 'Open for a response' : last ? 'Places to review' : '';
    return list.map(item => { const t = title(item), h = t && t !== last ? '<h3 class="fdGroup">' + t + '</h3>' : ''; if (t) last = t; return h + row(item, item.type === 'site' ? i++ : i, item.key === fit().key); }).join('');
  }
  function nothing() {
    const a = fit();
    if (a.view === 'deadline' && !states.bids.result) return '<div class="fdNone"><b>Federal notices haven\u2019t been checked yet</b><p>' + (can.bids() ? 'It is free and takes a moment.' : 'They aren\u2019t connected here.') + '</p>' + (can.bids() ? act('again', 'Check now', 'Search', 'primary') : '') + '</div>';
    const filtered = a.term || a.view !== 'all' || a.only || R.active(a.narrow) || a.narrow.noCorrected;
    if (mode === 'bids' && !filtered) return '<div class="fdNone"><b>No pest control notice here right now</b><p>Look at a longer period or the state and local portals. Contracts that end soon show what may come next.</p></div>';
    if (['food', 'health'].includes(mode) && !filtered && (a.form.query || a.form.name)) return '<div class="fdNone"><b>No record under this ' + (mode === 'food' ? 'name or address' : 'name') + '</b><p>That doesn\u2019t mean a clean history. ' + (mode === 'food' ? 'The city\u2019s list holds restaurants and shared kitchens only.' : 'The name can be written differently in the agency\u2019s list.') + '</p><div class="actions">' + (mode === 'food' ? act('tickets', 'Look for city tickets here', 'Search') : '') + act('papers', 'Find documents', 'FileText') + '</div></div>';
    return '<div class="fdNone"><b>Nothing matches</b><p>' + (filtered ? 'Take a filter away to see more.' : 'Missing records don\u2019t mean a clean history. Try a longer period or a wider area.') + '</p>' + (filtered ? act('clear', 'Clear all filters', 'RotateCcw') : '') + '</div>';
  }
  function detail() {
    const box = $('#fdRight'), item = current(), list = shown(), at = list.findIndex(i => i.key === fit().key);
    if (!box) return;
    const go = (n, label, i, off) => '<button type="button" class="icon quiet" data-fd="step" data-n="' + n + '" aria-label="' + label + '" title="' + label + '"' + (off ? ' disabled' : '') + '>' + ic(i, 17) + '</button>';
    const nav = '<div class="fdNav"><button type="button" class="fdBack" data-fd="back">' + ic('ArrowLeft', 17) + '<span>Back to the list</span></button><span class="num">' + (at + 1) + ' of ' + list.length + '</span>' + go(-1, 'Previous', 'ArrowLeft', at < 1) + go(1, 'Next', 'ArrowRight', at >= list.length - 1) + '</div>';
    box.innerHTML = item ? nav + '<div class="fdIn">' + ({ site: siteView, notice: noticeView, contract: contractView, doc: docView })[item.type](item) + '</div>' : '<div class="fdNone"><b>Nothing selected</b></div>';
    box.scrollTop = 0;
  }
  function status() {
    const box = $('#fdNotice');
    if (box) box.innerHTML = [...jobs].map(([m, j]) => j.quiet ? '' : '<div class="fdNotice busy"><i class="fdPulse"></i><span>' + e(j.text) + '</span>' + (m === mode && $('.fdBusy') ? '' : act('cancel', 'Cancel', '', 'sm', m)) + '</div>').join('') + (fit().err ? '<div class="fdNotice">' + ic('CircleAlert', 17) + '<span>' + e(fit().err) + '</span>' + icon('dismiss', 'Close this message', 'X', 'quiet') + '</div>' : '');
  }
  function paint() {
    if (!wrap) return;
    const focus = where(), a = fit();
    wrap.dataset.step = a.step; wrap.dataset.mode = mode;
    const results = mode === 'watch' ? items().length : a.result;
    wrap.innerHTML = '<div class="fdTop">' + head() + bidSwitch() + (mode === 'portals' ? portalView() : '') + form() + '<div role="status" class="fdNotices" id="fdNotice"></div>' + '<div id="fdUrgentBox">' + urgentCard() + '</div><div id="fdTodayBox">' + todayBar() + '</div>' + (results ? sourceLine() + toolbar() : '') + '</div>' + split() + '<dialog class="fdSheet" id="fdSheet" aria-labelledby="fdSheetTitle"></dialog>';
    status(); updateList();
    const list = $('#fdList'), tab = $('.fdTabs [aria-pressed=true]'), row_ = $('.fdTabs');
    if (list) list.scrollTop = a.listY;
    if (tab) row_.scrollLeft = tab.offsetLeft - (row_.clientWidth - tab.offsetWidth) / 2;
    back(focus);
  }
  /** Keeps the keyboard where it was when a part of the page is drawn again. */
  function where() {
    const el = document.activeElement;
    if (!el || !wrap?.contains(el)) return '';
    return el.id ? '#' + el.id : el.dataset?.fd ? '[data-fd="' + el.dataset.fd + '"]' + (el.dataset.n ? '[data-n="' + CSS.escape(el.dataset.n) + '"]' : '') : el.name ? '[name="' + el.name + '"]' : '';
  }
  function back(sel) { if (sel) $(sel)?.focus({ preventScroll: true }); }
  /** Redraws without throwing the reader out of the detail. */
  function redraw() {
    if (!wrap) return;
    if ($('#fdSheet')?.open) return status();
    const y = $('#fdRight')?.scrollTop || 0, page = scrollY, key = fit().key;
    store(); paint();
    if ($('#fdRight') && fit().key === key) $('#fdRight').scrollTop = y;
    scrollTo(0, page);
  }

  /* ---------- sheets ---------- */
  let opener = '', begun = null;
  /** The saved entry of a notice, or one that is only being looked at. */
  const entry = item => K.watched(item.key) || (begun?.key === item.key ? begun : begun = K.draft(item, now()));
  function sheet(title, html, cls = '') {
    const d = $('#fdSheet');
    if (!d.open) opener = where();
    d.className = 'fdSheet ' + cls;
    d.innerHTML = '<div class="fdSheetHead"><h2 id="fdSheetTitle">' + e(title) + '</h2>' + icon('closesheet', 'Close', 'X', 'quiet') + '</div><div class="fdSheetBody">' + html + '</div>';
    if (!d.open) d.showModal();
  }
  function closeSheet() { const d = $('#fdSheet'); if (d?.open) d.close(); }
  function filterSheet() {
    const n = fit().narrow, list = items(), count = (g, k) => list.filter(i => g === 'topics' ? R.has(i, k, now()) : g === 'kinds' ? R.kindOf(i) === k : R.sourceOf(i) === k).length;
    const boxes = (g, set) => '<div class="fdChecks">' + Object.entries(set).map(([k, label]) => { const c = count(g, k); return '<label' + (c ? '' : ' class="zero"') + '><input type="checkbox" name="' + g + '" value="' + k + '"' + (n[g].includes(k) ? ' checked' : '') + '><span>' + e(label) + '</span><b class="num">' + c + '</b></label>'; }).join('') + '</div>';
    const pick = (name, set, chosen) => '<div class="fdSeg wrap" role="group">' + Object.entries(set).map(([k, label]) => '<label><input type="radio" name="' + name + '" value="' + k + '"' + (String(chosen) === k ? ' checked' : '') + '><span>' + e(label) + '</span></label>').join('') + '</div>';
    sheet('More filters', '<form id="fdMore"><fieldset><legend>Topic</legend>' + boxes('topics', R.topics) + '</fieldset><fieldset><legend>Corrected histories</legend><label class="fdSwitch"><input type="checkbox" name="noCorrected"' + (n.noCorrected ? ' checked' : '') + '><i></i><span>Leave out places where every finding was corrected</span></label></fieldset><fieldset><legend>Place</legend><input name="place" maxlength="60" placeholder="City, street or ZIP" value="' + e(n.place) + '" aria-label="City, street or ZIP" autocomplete="off"></fieldset><fieldset><legend>Newest report</legend>' + pick('within', R.times, n.within) + '</fieldset><fieldset><legend>Industry</legend>' + boxes('kinds', R.kinds) + '</fieldset><fieldset><legend>Source</legend>' + boxes('sources', R.sources) + '</fieldset><fieldset><legend>Sort by</legend>' + pick('sort', R.sorts, n.sort) + '</fieldset></form><div class="fdSheetFoot">' + act('clear', 'Clear all', 'RotateCcw', 'quiet') + act('closesheet', 'Show ' + plural(shown().length, 'result'), '', 'primary') + '</div>', 'side');
  }
  function readFilters(formEl) {
    const data = new FormData(formEl), n = fit().narrow, sw = $('#fdNoCorrected');
    for (const g of ['topics', 'kinds', 'sources']) n[g] = data.getAll(g);
    Object.assign(n, { place: String(data.get('place') || ''), within: +data.get('within') || 0, sort: data.get('sort') || 'review', noCorrected: data.get('noCorrected') !== null });
    if (sw) sw.checked = n.noCorrected;
    updateList();
    const done = $('#fdSheet .fdSheetFoot .primary span'); if (done) done.textContent = 'Show ' + plural(shown().length, 'result');
  }
  /** The zone the rep most likely reads in a local notice. Eastern when the device's own zone has no plain name. */
  const zoneOf = () => B.homeZone() in B.zones ? B.homeZone() : 'America/New_York';
  /** What the rep copies from the official notice. "Not stated" and "no requirement" are two different answers. */
  function reviewSheet() {
    const item = current();
    if (item?.type !== 'notice') return;
    const x = entry(item), r = item.r;
    const dateField = (f, c) => '<div class="fdWhen2"><label>Date and time<input type="datetime-local" name="at" value="' + e(c.at || '') + '" aria-label="' + e(f.label) + ', date and time"></label><label>Time zone<span class="fdSelect"><select name="zone" aria-label="Time zone">' + Object.entries(B.zones).map(([k, t]) => '<option value="' + k + '"' + ((c.zone || zoneOf()) === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' + ic('ChevronDown', 14) + '</span></label></div>' + (f.key === 'walk' ? '<div class="fdTwo">' + [['mandatory', 'Attendance is mandatory'], ['attended', 'We attended']].map(([k, t]) => '<label class="fdSwitch"><input type="checkbox" name="' + k + '"' + (c[k] ? ' checked' : '') + '><i></i><span>' + t + '</span></label>').join('') + '</div>' : '');
    const field = f => {
      const c = x.review[f.key] || {}, options = [['', 'Not stated'], ...(f.none ? [['none', f.none]] : []), ['set', f.date ? 'Date' : 'Stated']];
      return '<div class="fdAskRow" data-fact="' + f.key + '"><div class="fdAskTop"><b>' + e(f.label) + '</b><div class="fdSeg small" role="group" aria-label="' + e(f.label) + '">' + options.map(([k, t]) => '<button type="button" data-fd="fact" data-n="' + f.key + '|' + k + '" aria-pressed="' + ((c.state || '') === k) + '">' + e(t) + '</button>').join('') + '</div></div>' + (sentence(r, f.key) ? '<p class="fdQuote"><b>In the notice</b>' + e(sentence(r, f.key)) + '</p>' : '<small>' + e(f.ask) + '</small>') + (c.state !== 'set' ? '' : f.date ? dateField(f, c) : '<textarea name="text" rows="2" maxlength="600" aria-label="' + e(f.label) + '" placeholder="As the notice says it">' + e(c.text || '') + '</textarea>') + '</div>';
    };
    sheet('Review bid', '<div id="fdControl">' + control(r, x) + '</div><section><h3>From the list</h3>' + P.facts([P.row('Agency', e([B.buyer(r.agency, r.office).office, B.buyer(r.agency, r.office).top].filter(Boolean).join(', '))), P.row('Scope', e(r.title)), P.row('Service site', e(r.address || B.place(r)) || 'Not stated'), P.row('Response due', e(B.spell(r.deadline).main) || 'Not stated'), P.row('Set-aside', e(r.setAside) || 'Not stated')]) + link({ url: r.url }, 'Open the official notice') + '</section><section><h3>From the notice itself</h3><p class="fdNote">Copy what the notice and its addenda say. Leave \u201cNot stated\u201d when you didn\u2019t find it. That is not the same as no requirement.</p>' + B.facts.map(field).join('') + '</section>' +
      '<section><h3>Documents</h3><div class="fdChecks">' + B.papers.map(p => '<label><input type="checkbox" name="paper" value="' + e(p) + '"' + (x.papers.includes(p) ? ' checked' : '') + '><span>' + e(p) + '</span></label>').join('') + '</div></section>' +
      '<section><h3>Our decision</h3><div class="fdSeg" role="group" aria-label="Our decision">' + Object.entries(callNames).map(([k, t]) => '<button type="button" data-fd="call" data-n="' + k + '" aria-pressed="' + (x.call === k) + '" class="' + k + '">' + t + '</button>').join('') + '</div>' + (x.call ? '<div class="fdReasons">' + B.reasons[x.call].map(t => '<button type="button" data-fd="reason" data-n="' + e(t) + '" aria-pressed="' + x.why.includes(t) + '">' + e(t) + '</button>').join('') + '</div>' : '') + '<textarea name="note" rows="2" maxlength="600" aria-label="Short note" placeholder="One line on why">' + e(x.note) + '</textarea></section><p class="fdNote">Kept with your watchlist on this device. For you only: nothing is sent to anyone, and nothing goes into a proposal.</p>', 'side review');
  }
  function refreshReview(again = false) {
    const item = current(), x = item && K.put(entry(item));
    if (!x) return;
    keep('watch');
    if (again) { const y = $('.fdSheetBody').scrollTop, sel = where(); reviewSheet(); $('.fdSheetBody').scrollTop = y; back(sel); }
    else if ($('#fdControl')) $('#fdControl').innerHTML = control(item.r, x);
  }
  async function keep(shelf) { if (!await K.save(shelf)) tell('This couldn\u2019t be saved on the device. Copy what you need before you leave.'); }
  function tell(text) { fit().err = text; status(); }

  /* ---------- searches ---------- */
  function store() {
    const f = $('#fdForm'), l = $('#fdList');
    if (f) { fit().form = { ...fit().form, ...Object.fromEntries(new FormData(f)) }; if (mode === 'bids' || mode === 'renewals') for (const m of ['bids', 'renewals']) Object.assign(states[m].form, { state: fit().form.state, city: fit().form.city }); }
    if (l) fit().listY = l.scrollTop;
  }
  function questionFor(m) {
    const x = states[m].form, t = k => String(x[k] || '').trim(), city = t('city') ? { city: t('city') } : {};
    if (m === 'food' || m === 'city') return ['food', { query: t('query'), days: +x.days, signal: x.signal }];
    if (m === 'health' || m === 'care') return ['health', { kind: x.kind, state: t('state').toUpperCase(), ...city, ...(t('zip') ? { zip: t('zip') } : {}), ...(t('name') ? { name: t('name') } : {}), ...(x.kind === 'nursing' && x.mode !== 'all' ? { [x.mode === 'pest' ? 'pestOnly' : 'sanitationOnly']: true } : {}) }];
    if (m === 'property') return ['property', { kind: x.kind, state: x.kind === 'tickets' ? 'MI' : t('state').toUpperCase(), ...(x.kind === 'tickets' ? { city: 'Detroit', days: +x.days } : city), ...(t('zip') ? { zip: t('zip') } : {}), ...(t('name') ? { name: t('name') } : {}) }];
    if (m === 'bids') return ['bids', { state: t('state').toUpperCase(), ...city, days: +x.days }];
    if (m === 'renewals') return ['renewals', { state: t('state').toUpperCase(), ...city, within: +x.within }];
    return ['discover', { topic: x.topic, query: t('query'), where: t('where') }];
  }
  function problemWith(m, action, q) {
    if (q.state !== undefined && !(q.state in usStates)) return 'Choose a state.';
    if (action === 'discover' && (q.where.length < 2 || m === 'discover' && q.query.length < 2)) return 'Enter a facility, an address or an industry, and a place.';
    return q.zip && !/^\d{5}$/.test(q.zip) ? 'Enter a ZIP with five digits.' : '';
  }
  const busyText = { city: 'Looking across Detroit', care: 'Reading the CMS copy', food: 'Reading the Detroit inspection records', health: 'Reading the facility records', property: 'Reading the building records', bids: 'Reading the federal notices', renewals: 'Reading the federal contracts', discover: 'Searching public pages', portals: 'Searching public pages' };
  const listName = { food: 'facilities', health: 'facilities', property: 'facilities', bids: 'notices', renewals: 'contracts', discover: 'documents' };
  // Two of these at a time. If the app is busy with another tool's request, it says so and the question waits its turn. A second tap joins the running one.
  let free = 2; const queue = [];
  const turn = () => free > 0 ? (free--, Promise.resolve()) : new Promise(ok => queue.push(ok)), over = () => { const next = queue.shift(); if (next) next(); else free++; };
  const pause = ms => new Promise(ok => setTimeout(ok, ms)), busyThere = err => /^Please wait for the previous request/.test(err?.message || '');
  function ask(id, action, input_, { quiet = false, text }) {
    if (jobs.has(id)) return jobs.get(id).promise;
    const controller = new AbortController(), job = { controller, text, quiet, late: false, since: Date.now() };
    const timer = setTimeout(() => { job.late = true; controller.abort(); }, action === 'discover' ? 300000 : action === 'property' ? 110000 : 60000);
    const once = () => IntelBridge.request('field', { action, input: input_ }, controller.signal, say => { job.text = String(say).slice(0, 160); status(); });
    const work = async () => {
      await turn();
      try {
        for (;;) {
          controller.signal.throwIfAborted();
          try {
            const r = await once();
            controller.signal.throwIfAborted();
            if (!Array.isArray(r?.[listName[action]])) throw Error('The records came back incomplete. Try again.');
            return r;
          } catch (err) { if (!busyThere(err) || controller.signal.aborted) throw err; await pause(250); }
        }
      } finally { over(); }
    };
    job.promise = work().finally(() => { clearTimeout(timer); if (jobs.get(id) === job) jobs.delete(id); });
    job.promise.catch(() => {});
    jobs.set(id, job);
    return job.promise;
  }
  const failed = (job, err, had) => job.controller.signal.aborted && !job.late ? 'Search canceled.' : (job.late ? 'This took too long. Try again.' : err?.message || 'The search failed. Try again.') + (had ? ' Your earlier results are still here.' : '');
  async function run(m, { quiet = false } = {}) {
    if (jobs.has(m)) return;
    const a = states[m], [action, q] = questionFor(m);
    a.err = problemWith(m, action, q);
    if (a.err) return status();
    const promise = ask(m, action, q, { quiet, text: busyText[m] }), job = jobs.get(m), kept_ = a.old ? a.result : null;
    quiet && kept_ ? status() : quiet ? refresh() : redraw();
    try {
      const r = await promise;
      if (kept_ && touched && mode === 'local' && m === 'city' && news(kept_, r)) { a.next = r; K.keepLast(m, q, r); K.save('seen'); return; }
      if (lasting.includes(m) && listOf(r).length && K.ready('seen')) K.keepLast(m, q, r);
      Object.assign(a, { result: r, old: false, failed: false, next: null, term: '', view: 'all', only: '', key: '', listY: 0, edit: false, step: 'list', scope: scopeText(m, q), place: q.state || '', marks: new Map(), since: '', narrow: { ...R.empty(), noCorrected: a.narrow.noCorrected } });
      if (['bids', 'renewals'].includes(m)) { const list = listOf(r); if (K.refresh(list, readAt(r)).length || list.some(i => K.watched(i.key))) keep('watch'); }
      remember(m, q);
      if (m === 'city') arrived();
      if (m === 'care' && !states.health.result && states.health.form.mode === 'sanitation') Object.assign(states.health, { result: r, scope: a.scope, place: a.place, marks: a.marks, since: a.since });
    } catch (err) {
      const left = job.controller.signal.aborted && !job.late;
      // The rep left before the answer came: nothing failed, it is asked again next time.
      if (kept_ && !left) { a.old = false; a.failed = true; a.err = stale(m); if (m === 'city' && states.food.result === kept_) states.food.err = a.err; }
      else if (kept_) a.old = true;
      else if (!quiet || ['city', 'renewals', 'bids'].includes(m)) a.err = failed(job, err, a.result);
    }
    finally { behind(m) ? refresh() : m === mode || isBid(m) && isBid(mode) ? redraw() : status(); }
  }
  /** The answer on the screen is an earlier one, because the source didn't answer this time. */
  const stale = m => ({ city: 'Detroit', renewals: 'The contract lists' })[m] + ' didn\u2019t answer just now. This is the answer of ' + S.say(B.dayIn(Date.parse(states[m].result.checkedAt), B.homeZone())) + '.';
  const lasting = ['city', 'renewals'], FRESH = 10 * 60000;
  /** The answers of the last visit are there at once, with their time. What is older than some minutes is asked again quietly. */
  function recall() {
    for (const m of lasting) {
      const [, q] = questionFor(m), r = !states[m].result && can[m]() && K.last(m, q);
      if (r) Object.assign(states[m], { result: r, scope: scopeText(m, q), place: q.state || '', old: now() - Date.parse(r.checkedAt) > FRESH });
    }
    if (listOf(states.city.result).length) live = true;
  }
  const behind = m => mode === 'local' && ['city', 'care', 'bids', 'renewals'].includes(m);
  /** The live list takes the place of the dated one, unless the rep is already working with it. Then it is offered. */
  function arrived() {
    if (!listOf(states.city.result).length) return;
    if (!states.food.result) Object.assign(states.food, { result: states.city.result, scope: scopeText('food', questionFor('city')[1]), marks: states.city.marks, since: states.city.since });
    if (!touched) goLive();
  }
  /** Did the city's list change since the kept answer? The time alone is no news. */
  const news = (was, is) => { const key_ = r => listOf(r).map(i => i.key + (i.r.records || []).length + S.profile(i.r).latest + S.profile(i.r).corrected).join(); return key_(was) !== key_(is); };
  function goLive() { if (states.city.next) { const r = states.city.next, q = questionFor('city')[1]; Object.assign(states.city, { result: r, next: null, old: false }); remember('city', q); } live = true; Object.assign(states.local, { key: '', listY: 0, only: '' }); }
  /** An answer behind the review list: everything again while nobody touched it, only the top once somebody did. */
  function refresh() {
    if (!wrap) return;
    if (!touched) return redraw();
    // On the phone the list stands below these cards. It stays where the rep is reading.
    const list = $('.fdSplit'), top = list?.getBoundingClientRect().top;
    $('#fdUrgentBox').innerHTML = urgentCard(); $('#fdTodayBox').innerHTML = todayBar(); status();
    if (small() && scrollY > 40 && list) scrollBy(0, list.getBoundingClientRect().top - top);
  }
  function scopeText(m, q) {
    const st = usStates[q.state];
    if (m === 'food' || m === 'city') return (q.query || 'all of Detroit') + (q.signal === 'repeat' && !q.query ? ', repeated sanitation' : '') + ', last ' + backs[q.days];
    if (m === 'health' || m === 'care') return [healthKinds[q.kind].toLowerCase() + (q.sanitationOnly ? ' cited for food sanitation' : q.pestOnly ? ' cited for the pest program' : ''), q.name, q.city, st, q.zip].filter(Boolean).join(', ');
    if (m === 'property') return [propertyKinds[q.kind].toLowerCase(), q.name, q.city, q.kind === 'tickets' ? 'last ' + backs[q.days] : st, q.zip].filter(Boolean).join(', ');
    if (m === 'bids') return [q.city, st].filter(Boolean).join(', ') + ', posted in the last ' + backs[q.days];
    if (m === 'renewals') return 'pest control, ' + [q.city, st].filter(Boolean).join(', ') + ', ending within ' + withins[q.within];
    return [topics[q.topic].toLowerCase(), q.query, q.where].filter(Boolean).join(', ');
  }
  const scopeKey = (m, q) => m + '|' + JSON.stringify(q);
  /** Compares with the last look at the same search and keeps this one for the next time. */
  function remember(m, q) {
    if (!K.ready('seen') || isDoc(m)) return;
    const l = K.look(scopeKey(m === 'food' && q.signal === 'repeat' && !q.query ? 'city' : m, q), listOf(states[m].result), now()), seen = K.get('seen');
    states[m].marks = l.marks; states[m].since = l.since;
    if (q?.state && m !== 'care') seen.prefs = { ...seen.prefs, state: q.state, city: q.city || '' };
    K.save('seen');
  }
  async function loadHistory() {
    const item = current();
    if (item?.type !== 'site' || !item.r.ccn || jobs.has('detail')) return;
    const m = mode, was = item.r;
    states[m].err = '';
    const promise = ask('detail', 'health', { kind: was.kind, state: was.state, ccn: was.ccn }, { text: 'Reading the CMS records of ' + B.title(was.name) }), job = jobs.get('detail');
    redraw();
    try {
      const r = await promise, f = r.facilities.find(x => x.ccn === was.ccn && x.name === was.name && x.address === was.address);
      if (!f) throw Error('The operator or the address changed in the CMS list. Search for the facility again and compare.');
      // The capture stays as it was. A statement of the operator is the only thing carried over.
      const next = { ...f, ...(was.operatorBeds && was.operatorSource ? { operatorBeds: was.operatorBeds, operatorSource: was.operatorSource } : {}) };
      fresh.set(item.key, { item: { ...item, r: next }, when: r.checkedAt || new Date(now()).toISOString(), warnings: r.warnings || [] });
    } catch (err) { states[m].err = failed(job, err, true).replace('Search canceled.', 'Loading canceled.').replace('results are', 'record is'); }
    finally { redraw(); }
  }
  /** Repeated sanitation in the city, notices and contracts: all free, so the desk asks for them when it opens, one after the other. */
  async function loadFree() {
    const go = async list => { for (const m of list) if (wrap && can[m]() && (!states[m].result || states[m].old) && !jobs.has(m)) await run(m, { quiet: true }); };
    await Promise.all([go(['city', 'bids', 'care']), go(['renewals'])]);
  }
  /** One saved record again, from its own source and place. */
  async function recheck() {
    const item = current(), x = item && K.watched(item.key), a = fit();
    if (!x || jobs.has('recheck')) return;
    const bid = x.type === 'notice', at = { state: x.record.state || 'MI' };
    if (!can[bid ? 'bids' : 'renewals']()) return tell(bid ? 'Federal notices aren\u2019t connected here. Open the official notice.' : 'Contract records aren\u2019t connected here. Open the official record.');
    const promise = ask('recheck', bid ? 'bids' : 'renewals', bid ? { ...at, days: 365 } : { ...at, within: 365 }, { text: 'Checking ' + (x.record.number || 'the record') + ' again' }), job = jobs.get('recheck');
    a.err = ''; redraw();
    try {
      const r = await promise, list = listOf(r), found = list.some(i => i.key === x.key || B.same(x.record, i.r)), changed = K.refresh(list, readAt(r));
      keep('watch');
      a.err = !found ? 'It isn\u2019t in the list any more. Open the official record: it may be changed, canceled or finished.' : changed.some(t => t.x === x) ? 'Changed since the last check. The differences are shown in the record.' : 'Checked. Nothing changed.';
    } catch (err) { a.err = failed(job, err, false).replace('Search canceled.', 'Check canceled.'); }
    finally { redraw(); }
  }

  /* ---------- moving around ---------- */
  function change(m) {
    closeSheet(); store();
    if (fit().step === 'list') fit().pageY = scrollY;
    if (m === 'bids' && !isBid(mode)) m = bidView;
    if (isBid(m)) bidView = m;
    mode = m; fit().step = 'list'; paint(); scrollTo(0, 0);
    // Free and quick: the list is there without a tap. Documents are a paid search and wait for one.
    if (['food', 'health', 'property', 'bids', 'renewals'].includes(m) && !fit().result && !fit().err && can[m]()) run(m);
  }
  const press = key => { for (const b of $('#fdList').querySelectorAll('.fdItem')) b.setAttribute('aria-pressed', String(b.dataset.n === key)); };
  function choose(key, viaKeys = false) {
    const a = fit();
    a.key = key; a.listY = $('#fdList').scrollTop; press(key); detail();
    if (small() && !viaKeys) { a.pageY = scrollY; a.step = wrap.dataset.step = 'detail'; scrollTo(0, 0); $('#fdRight').focus({ preventScroll: true }); }
  }
  /** One record, wherever the list stands. On the phone it opens as the second step. */
  function openRecord(k) {
    const a = fit();
    if (!shown().some(i => i.key === k)) Object.assign(a, { term: '', view: 'all', only: '' });
    a.key = k; updateList(); if (small()) { a.step = wrap.dataset.step = 'detail'; scrollTo(0, 0); }
    $('#fdRight')?.focus({ preventScroll: true });
  }
  function goBack() {
    fit().step = wrap.dataset.step = 'list';
    scrollTo(0, fit().pageY); $('#fdList .fdItem[aria-pressed=true]')?.focus({ preventScroll: true });
  }
  function stepBy(n) {
    const list = shown(), to = list[list.findIndex(x => x.key === fit().key) + n];
    if (!to) return;
    fit().key = to.key; press(to.key); detail();
    if (small()) scrollTo(0, 0); else $('#fdList .fdItem[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
    ($('[data-fd=step][data-n="' + n + '"]:not(:disabled)') || $('#fdRight')).focus({ preventScroll: true });
  }
  function research(topic, f) {
    store(); mode = ['tender', 'awards'].includes(topic) ? 'portals' : 'discover';
    if (isBid(mode)) bidView = mode;
    const a = fit();
    Object.assign(a, { form: { topic, query: f?.name ? B.title(f.name) : a.form.query, where: f?.address || a.form.where }, err: '', edit: true, step: 'list' });
    paint(); scrollTo(0, 0); $('#fdForm [name=query]')?.focus({ preventScroll: true });
  }
  function save(name, text) {
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function calendarFile(x) {
    const r = x.record;
    if (x.type === 'notice') return B.calendar(B.controlling(r, x.review, now()).list.filter(d => !d.over).map(d => ({ id: r.id + '-' + d.kind, date: d.m.at !== null ? B.dayIn(d.m.at, B.homeZone()) : d.m.day, title: d.label + ': ' + (r.number || r.title), text: (d.fromText ? B.daysText(d.days) + ', from the notice\u2019s text. Confirm it' : B.spell(d.m).main) + '. Check the latest version of the notice.', url: r.url })), now());
    return B.calendar(B.reviewDates(r.end, today(), x.marks, x.done, K.savedOn(x)).filter(m => !['done', 'passed'].includes(m.state)).map(m => ({ id: r.id + '-' + m.days, date: m.date < today() ? today() : m.date, title: 'Contract review, ' + m.days + ' days before the end: ' + (r.number || ''), text: B.title(r.incumbent) + ', ' + B.buyer(r.office || r.agency).office + '. Period ends ' + S.say(r.end) + '. An end date is not a solicitation.', url: r.source?.url })), now());
  }
  function clearAll() {
    const sw = $('#fdNoCorrected'), find = $('#fdFilter');
    Object.assign(fit(), { term: '', view: 'all', only: '', narrow: R.empty() });
    if (find) find.value = '';
    if (sw) sw.checked = false;
    updateList();
    if ($('#fdSheet').open) filterSheet();
  }
  function brief(item) {
    store(); if (fit().step === 'list') fit().pageY = scrollY;
    const from = mode !== 'local' ? mode : !live ? '' : listOf(states.city.result).some(i => i.key === item.key) ? 'city' : 'care', copy = from && copyDay(from);
    host.open(item.r, fresh.has(item.key) ? 'Checked ' + stamp(fresh.get(item.key).when) : !from ? 'Selected public records captured ' + S.say(captured) : copy ? 'Agency copy from ' + S.say(copy) : 'Checked ' + stamp(states[from].result?.checkedAt));
  }
  function jump(day) {
    const d = $('.fdDay[data-day="' + day + '"]');
    if (!d) return;
    d.open = true; d.scrollIntoView({ block: 'center' }); d.classList.add('lit'); setTimeout(() => d.classList.remove('lit'), 900);
  }

  function click(name, n, el) {
    const a = fit(), item = current(), r = item?.r, x = item && (item.type === 'notice' && $('.fdSheet.review[open]') ? entry(item) : K.watched(item.key));
    switch (name) {
      case 'mode': case 'bidview': return change(n);
      case 'menu': return sheet('Help and links', '<div class="fdRows">' + [['help', 'Info', 'Reading reports', 'What the dots, words and numbers mean'], ['tour', 'CirclePlay', 'Short walkthrough', 'Five steps with the dated records'], ['links', 'Layers', 'Agency links', 'Official pages to open yourself']].map(([k, i, t, d]) => '<button type="button" data-fd="' + k + '">' + ic(i, 19) + '<span>' + t + '<small>' + d + '</small></span></button>').join('') + '</div>');
      case 'help': closeSheet(); return host.box('Reading reports', boxHelp);
      case 'links': closeSheet(); return host.box('Agency links', directory(isBid(mode) ? 2 : mode === 'food' || r?.kind === undefined && item ? 1 : 0));
      case 'tour': return startTour();
      case 'edit': a.edit = true; paint(); return $('#fdForm input, #fdForm select')?.focus();
      // The button that started the search is Cancel now. The second of two quick taps doesn't mean that.
      case 'cancel': { const job = jobs.get(n); return job && Date.now() - job.since > 600 ? job.controller.abort() : undefined; }
      case 'dismiss': a.err = ''; return status();
      case 'again': for (const m of ['city', 'bids', 'renewals']) { states[m].err = ''; if (states[m].failed || (m === 'renewals' && states[m].result?.partial)) Object.assign(states[m], { failed: false, old: true }); } if (states.food.result === states.city.result) states.food.err = ''; $('#fdUrgentBox').innerHTML = urgentCard(); $('#fdTodayBox').innerHTML = todayBar(); return loadFree();
      case 'live': goLive(); touched = false; paint(); return $('#fdList')?.scrollTo(0, 0);
      case 'tickets': { const street_ = String(a.form.query).split(',')[0]; Object.assign(states.property.form, { kind: 'tickets', name: street_, zip: '', days: '365' }); states.property.result = null; return change('property'); }
      case 'papers': return research(mode === 'food' ? 'sanitation' : 'surveys', { name: a.form.query || a.form.name, address: [a.form.city || 'Detroit', a.form.state || 'MI'].join(', ') });
      case 'save': { const i = listOf(states.renewals.result).find(x => x.key === n); if (i) { K.add(i, now()); keep('watch'); redraw(); } return; }
      case 'contract': change('renewals'); return openRecord(n);
      case 'ours': change('renewals'); fit().view = 'ours'; return updateList();
      case 'state': Object.assign(states.bids.form, { state: n, city: '' }); Object.assign(states.renewals.form, { state: n, city: '' }); states.renewals.result = null; paint(); return run('bids');
      case 'filter': a.view = n; updateList(); return back('[data-fd=filter][data-n="' + n + '"]');
      case 'only': a.only = a.only === n ? '' : n; updateList(); return back('[data-fd=only][data-n="' + n + '"]');
      case 'seen': a.only = ''; for (const m of mode === 'local' ? ['city', 'care', 'bids'] : [mode]) if (states[m].result) { states[m].marks = new Map(); K.lookedAt(scopeKey(m, questionFor(m)[1]), now()); } K.save('seen'); return updateList(true);
      case 'more': return filterSheet();
      case 'drop': { const [g, k] = n.split('|'); a.narrow[g] = Array.isArray(a.narrow[g]) ? a.narrow[g].filter(v => v !== k) : R.empty()[g]; updateList(); return $('#fdMoreBtn')?.focus(); }
      case 'clear': return clearAll();
      case 'closesheet': return closeSheet();
      case 'choose': return choose(n);
      case 'back': return goBack();
      case 'step': return stepBy(+n);
      case 'order': return sheet('Why this order', (r?.kind === 'housing' && mode === 'property' ? '<p class="fdLead"><b>Apartment communities are listed by their federal score, the lowest first, then by size.</b></p>' : '') + P.whyOrder(item && item.type !== 'doc' ? R.rank(item, now()) : null, item ? B.title(r.name || r.title || '') : ''));
    }
    if (!item) return;
    switch (name) {
      case 'jump': return jump(n);
      case 'id': return host.copy(r.ccn || r.establishmentId || r.license || r.parcelId || r.number || String(r.id || '').replace(/^hud-/, ''));
      case 'copy': return host.copy(item.type === 'site' ? S.profile(r).question : contractQuestion(r));
      case 'brief': return brief(item);
      case 'plan': brief(item); return document.querySelector('[data-a="walk"]')?.click();
      case 'records': return loadHistory();
      case 'research': return research(r.kind === 'lodging' ? 'capacity' : r.kind && r.kind !== 'food' ? 'surveys' : 'sanitation', r);
      case 'findnotice': store(); Object.assign(states.bids.form, { state: r.state || states.bids.form.state, city: '' }); Object.assign(states.bids, { step: 'list', term: '', view: 'all' }); mode = bidView = 'bids'; paint(); scrollTo(0, 0); return !states.bids.result && can.bids() ? run('bids') : undefined;
      case 'review': return reviewSheet();
      case 'watch': K.add(item, now()); keep('watch'); return redraw();
      case 'towatch': return $('#fdWatch')?.scrollIntoView({ block: 'center' });
      case 'unwatch': K.drop(item.key); keep('watch'); if (mode === 'watch') Object.assign(a, { key: '', step: 'list' }); return redraw();
      case 'mark': x.marks = x.marks.includes(+n) ? x.marks.filter(v => v !== +n) : [...x.marks, +n]; keep('watch'); return redraw();
      case 'markdone': x.done = [...new Set([...x.done, ...B.reviewDates(x.record.end, today(), x.marks, x.done, K.savedOn(x)).filter(m => m.state === 'due').map(m => m.days), ...(daysTo(x.record.end) <= 30 ? [0] : [])])]; keep('watch'); return redraw();
      case 'recheck': return recheck();
      case 'ics': return save('Review-dates.ics', calendarFile(x));
      case 'due': return save('SAM-response-deadline.ics', S.calendar(r, now()));
      case 'doc': { const docs = K.get('seen').docs; if (n === 'review') delete docs[r.source.url]; else docs[r.source.url] = { s: n, at: new Date(now()).toISOString() }; keep('seen'); updateList(true); detail(); return back('[data-fd=doc][data-n="' + n + '"]'); }
      case 'fact': { const [k, st] = n.split('|'), was = x.review[k] || {}; if ((was.state || '') === st) return; x.review[k] = { ...was, state: st, ...(st === 'set' && !was.zone ? { zone: zoneOf() } : {}) }; return refreshReview(true); }
      case 'call': x.call = x.call === n ? '' : n; x.why = []; return refreshReview(true);
      case 'reason': x.why = x.why.includes(n) ? x.why.filter(v => v !== n) : [...x.why, n]; el.setAttribute('aria-pressed', String(x.why.includes(n))); return refreshReview();
    }
  }
  /** Typing and switches, in the list and in the sheets. */
  function typed(el) {
    if (el.id === 'fdFilter') { fit().term = el.value; return updateList(); }
    if (el.id === 'fdNoCorrected') { fit().narrow.noCorrected = el.checked; return updateList(); }
    if (el.closest('#fdMore')) return readFilters(el.closest('#fdMore'));
    const item = current();
    if (!item || !el.closest('.fdSheet.review')) return;
    const x = entry(item);
    const fact = el.closest('[data-fact]')?.dataset.fact;
    if (fact) x.review[fact] = { ...x.review[fact], [el.name]: el.type === 'checkbox' ? el.checked : el.value };
    else if (el.name === 'paper') x.papers = el.checked ? [...new Set([...x.papers, el.value])] : x.papers.filter(v => v !== el.value);
    else if (el.name === 'note') x.note = el.value;
    refreshReview();
  }

  /* ---------- the short walkthrough ---------- */
  function startTour() {
    document.querySelector('#modal[open]')?.close();
    closeSheet(); store();
    const before = { live, mode, bidView, page: scrollY, local: { ...states.local }, bids: { ...states.bids } };
    DeskTour.start({
      wrap,
      show(step) {
        live = false; mode = step.mode; if (isBid(mode)) bidView = mode;
        Object.assign(states.local, { term: '', view: step.view || 'all', only: '', narrow: R.empty(), key: '', step: step.detail && small() ? 'detail' : 'list', listY: 0 });
        states.bids.step = 'list'; paint();
      },
      end() {
        ({ live, mode, bidView } = before);
        for (const m of ['local', 'bids']) { const { result, marks, since } = states[m]; Object.assign(states[m], before[m], { result, marks, since }); }
        paint(); scrollTo(0, before.page); $('.fdTools [data-fd=tour]')?.focus({ preventScroll: true });
      }
    });
  }

  /* ---------- life of the page ---------- */
  const plain = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  /** A site from the map or from a brief: its own record if one is loaded, otherwise the right search, filled in but not started. */
  function seeded(seed) {
    const want = seed.fieldRecord, named = seed.name && seed.name !== 'Commercial site' ? seed.name : '', has = (m, k) => items(m).some(i => i.key === k);
    const direct = !want && named && listOf(states.local.result).find(i => plain(i.r.name) === plain(named) && plain(i.r.address) === plain(seed.address));
    const k = want ? siteKey(want) : direct ? direct.key : '', place = k && [mode, 'local', 'food', 'health', 'property'].find(m => isSite(m) && has(m, k));
    if (place) {
      const again = place === mode && fit().key === k;
      mode = place;
      if (!shown().some(i => i.key === k)) Object.assign(fit(), { term: '', view: 'all', only: '', narrow: R.empty() });
      fit().key = k; if (small() && !again) fit().step = 'detail';
      return false;
    }
    const address = String(seed.address || ''), line1 = address.split(',')[0], [, city = '', state = ''] = /,\s*([^,]+),\s*([A-Z]{2})\b/.exec(address) || [];
    const care = /hospital|medical center/i.test(named) ? 'hospital' : /assisted|senior living|\bmanor\b/i.test(named) ? 'assisted' : /nursing|rehab|care center|health ?care/i.test(named) ? 'nursing' : '', form = {};
    if (care && state === 'MI') { mode = 'health'; Object.assign(form, { kind: care, state, city, name: named, zip: '', mode: 'all' }); }
    else if (/^detroit$/i.test(city.trim())) { mode = 'food'; Object.assign(form, { query: line1, days: '365', signal: 'repeat' }); }
    else { mode = 'discover'; Object.assign(form, { query: named || line1, topic: 'surveys', where: [city, state].filter(Boolean).join(', ') || 'MI' }); }
    Object.assign(fit(), { result: null, err: '', step: 'list', edit: true, view: 'all', term: '', only: '', form });
    return mode !== 'discover';
  }
  function render(root, callbacks, seed) {
    host = callbacks; touched ||= !!seed;
    const search = seed ? seeded(seed) : false;
    root.innerHTML = '<div class="fd"></div>'; wrap = root.firstElementChild;
    if (!small()) fit().step = 'list';
    if (!kept) { wrap.classList.add('fdHold'); setTimeout(() => wrap?.classList.remove('fdHold'), 450); }
    paint();
    // The page scrolls to the top after this call. The rep's place comes back right after it.
    const page = fit().pageY; if (page && fit().step === 'list') requestAnimationFrame(() => wrap && scrollTo(0, page));
    if (!kept) K.load(host.cap).then(({ ok }) => {
      kept = ok;
      if (!wrap) return;
      wrap.classList.remove('fdHold');
      const p = K.get('seen').prefs || {};
      if (p.state in usStates) for (const m of ['bids', 'renewals']) Object.assign(states[m].form, { state: p.state, city: p.city || '' });
      recall(); redraw();
      loadFree();
    });
    else loadFree();
    if (search && can[mode]()) run(mode);
    listener = new AbortController(); const on = { signal: listener.signal };
    wrap.addEventListener('submit', ev => { ev.preventDefault(); ev.stopPropagation(); if (ev.target.id === 'fdForm') { store(); run(mode); } }, on);
    wrap.addEventListener('input', ev => { if (!['checkbox', 'radio'].includes(ev.target.type)) typed(ev.target); }, on);
    wrap.addEventListener('change', ev => {
      if (ev.target.name === 'kind') { store(); fit().form.mode = 'all'; paint(); back('[name=kind]'); }
      else if (['checkbox', 'radio'].includes(ev.target.type)) typed(ev.target);
    }, on);
    for (const kind of ['pointerdown', 'keydown', 'wheel', 'touchmove']) wrap.addEventListener(kind, ev => { if (ev.target.closest?.('.fdSplit, .fdBar') && !ev.target.closest('[data-fd=live]')) touched = true; }, { ...on, passive: true });
    wrap.addEventListener('click', ev => {
      const portal = ev.target.closest('[data-portal]');
      if (portal) { if (K.ready('seen')) { K.get('seen').portals[portal.dataset.portal] = new Date(now()).toISOString(); K.save('seen'); } return; }
      if (ev.target.id === 'fdSheet') return closeSheet();
      const b = ev.target.closest('[data-fd]');
      if (b) { ev.stopPropagation(); click(b.dataset.fd, b.dataset.n, b); }
    }, on);
    wrap.addEventListener('close', ev => { if (ev.target.id === 'fdSheet') { const s = opener; opener = ''; if (ev.target.classList.contains('review')) redraw(); back(s); } }, { ...on, capture: true });
    wrap.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && fit().step === 'detail' && !document.querySelector('dialog[open]')) { ev.preventDefault(); return goBack(); }
      if (!ev.target.closest?.('#fdList .fdItem') || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ev.key)) return;
      ev.preventDefault();
      const all = [...$('#fdList').querySelectorAll('.fdItem')], i = all.indexOf(ev.target), to = all[ev.key === 'Home' ? 0 : ev.key === 'End' ? all.length - 1 : i + (ev.key === 'ArrowDown' ? 1 : -1)];
      if (to) { choose(to.dataset.n, true); to.focus(); }
    }, on);
    // A paid search keeps running when the rep looks at another tool. The free ones stop.
    return () => { store(); if (fit().step === 'list') fit().pageY = scrollY; DeskTour.stop(); for (const [m, j] of jobs) if (!isDoc(m)) j.controller.abort(); listener.abort(); wrap = null; };
  }
  /** "Take the short walkthrough" also stands in the guide of the other tools. Then the desk opens first. */
  document.addEventListener('click', ev => {
    if (!ev.target.closest?.('#modal [data-fd=tour]')) return;
    const shut = document.querySelector('#modal [data-a=close]'); shut ? shut.click() : document.querySelector('#modal[open]')?.close();
    if (!wrap) document.querySelector('[data-a=header][data-v=field]')?.click();
    let tries = 0; const wait = setInterval(() => { if (wrap && $('.fdFind')) { clearInterval(wait); startTour(); } else if (++tries > 80) clearInterval(wait); }, 50);
  });
  /** For the map: the places of the review list and of the searches, each record once. A tap hands its record back as `fieldRecord`. */
  function layer() {
    const all = [...places(), ...['food', 'health', 'property'].flatMap(m => listOf(states[m].result))];
    return { facilities: [...new Map(all.map(i => [i.key, i.r])).values()], live, checkedAt: live ? states.city.result.checkedAt : '' };
  }
  return { render, boxHelp, directory: index => directory(index ?? (isBid(mode) ? 2 : 0)), profiles: S.profile, layer, portals, topics };
})();
