/* Order of review and the filters of Reports & bids. The order says what to look at first. It is never a chance of winning. */
window.DeskRank = (() => {
  'use strict';
  const S = () => window.Signals, B = () => window.DeskBids;
  const age = (day, today) => day ? Math.round((Date.parse(today) - Date.parse(day)) / 86400000) : null;
  const ago = n => n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? n + ' days ago' : n < 700 ? Math.round(n / 30.4) + ' months ago' : 'over ' + Math.floor(n / 365) + ' years ago';
  const step = (n, limits) => { const i = limits.findIndex(x => n <= x); return i < 0 ? 0 : limits.length - i; };
  const weigh = { timing: 2, fit: 4, scale: 2 };

  /**
   * A place with agency records. Timing, fit and size on record make the order. Sanitation leads, with or without a pest code:
   * the same sanitation topic on two dates counts most, a pest program code alone adds little.
   * How sure the source is stands beside it and changes nothing.
   */
  function site(f, today) {
    const p = S().profile(f), open = p.findings.find(x => !['corrected', 'paid'].includes(x.state.key)), any = p.findings[0];
    let timing;
    if (open) timing = { level: step(age(open.date, today), [30, 90, 180, 365]), text: 'Reported ' + ago(age(open.date, today)) + '. ' + open.state.label + '.' };
    else if (any) timing = { level: Math.max(0, step(age(any.date, today), [30, 90, 180, 365]) - 2), text: 'Reported ' + ago(age(any.date, today)) + (any.state.key === 'paid' ? ', the fine is paid.' : ' and corrected since.') + ' That lowers the urgency.' };
    else if (Number.isFinite(f.score) && f.scoreDate) timing = { level: step(age(f.scoreDate, today), [90, 270, 540, 900]), text: 'Scored ' + ago(age(f.scoreDate, today)) + '.' };
    else if (f.ruleViolation) timing = { level: 2, text: 'Noted within the last year. The list has no day.' };
    else timing = { level: 0, text: 'No dated finding in these records.' };
    const top = p.topics.find(t => t.count > 1) || p.topics[0], many = p.topics.filter(t => t.key !== 'pest').length;
    const old = p.repeatSanitation && age(top.last, today) > 365;
    const fit = p.repeatSanitation ? { level: old ? 3 : 4, text: top.label + ' on ' + top.count + ' report dates' + (old ? ', the last one over a year ago.' : '.') }
      : p.sanitation ? { level: 3, text: many > 1 ? many + ' sanitation and upkeep topics.' : 'A sanitation topic.' }
      : Number.isFinite(f.score) && f.score < 60 ? { level: 3, text: 'A federal score of ' + f.score + '. It covers the whole property.' }
      : p.envelope || p.environment ? { level: 2, text: 'Entry points or environmental services.' }
      : p.pest ? { level: 2, text: 'A pest program code only. It can be about paperwork.' }
      : f.ruleViolation ? { level: 2, text: 'A rule violation. The list doesn\u2019t say which rule.' }
      : p.kind === 'food' || p.kind === 'tickets' ? { level: 0, text: 'No sanitation topic in these records.' }
      : { level: 1, text: 'A site with rooms, food or waste to look after. No finding loaded.' };
    // Residents per day and fines are never used as a stand-in for size or value.
    const m = S().measures(f).filter(([, label]) => !/residents/.test(label))[0], floor = m && /Floor area/.test(m[1]);
    const scale = m ? { level: m[0] >= (floor ? 50000 : 150) ? 3 : m[0] >= (floor ? 10000 : 60) ? 2 : 1, text: floor ? m[0].toLocaleString('en-US') + ' sq ft in the assessor\u2019s records.' : m[0].toLocaleString('en-US') + ' ' + m[1].split(' · ')[0].toLowerCase() + '.' } : { level: 0, text: 'No size on record.' };
    const source = f.kind === 'lodging' ? { text: 'Stated by the operator. No agency record.' } : f.ccn || f.id || f.establishmentId ? { text: 'Agency record, matched by its own number and the address.' } : { text: 'A public record without an agency number. Check the address.' };
    const r = done(1, timing, fit, scale, source);
    // Every further date of the same topic adds three points, a pest code next to it a single one.
    if (p.repeatSanitation) r.points += Math.min(12, 3 * (Math.max(...p.topics.filter(t => t.key !== 'pest').map(t => t.count)) - 2));
    if (p.pest && p.sanitation) r.points += 1;
    return r;
  }
  /** A federal notice. Only a published time with its zone that is still ahead puts it above the places. */
  function notice(n, now, today) {
    const s = B().status(n, now), left = B().daysLeft(n.deadline, now), posted = age(n.posted, today);
    const timing = s === 'Open' ? { level: left < 3 ? 2 : 4, text: 'Response due: ' + B().left(left) + '.' }
      : s === 'Watch' ? { level: step(posted ?? 999, [45, 120, 365]), text: 'Early signal, posted ' + ago(posted ?? 999) + '.' }
      : s === 'Verify' ? { level: 2, text: 'The deadline or the status needs a check first.' }
      : { level: 0, text: B().statusText[s] + '. History only.' };
    const direct = /\b(?:pest|rodent|termite|bed ?bug|insect|bird|wildlife|vermin|mosquito)/i.test(n.title) || /561710|S207/.test(n.scope || '');
    return done(s === 'Open' ? 3 : ['Watch', 'Verify'].includes(s) ? 1 : 0, timing, direct ? { level: 4, text: 'Pest work by its title or its class.' } : { level: 1, text: 'Read the scope. The title does not name pest work.' }, { level: 0, text: 'The notice carries no value.' }, { text: n.copy ? 'Copy of the official SAM.gov list.' : 'Official SAM.gov notice.' });
  }
  function contract(c, today) {
    const n = c.end ? -age(c.end, today) : null;
    const timing = n === null ? { level: 0, text: 'No end date.' } : n < 0 ? { level: 1, text: 'The period ended ' + ago(-n) + '. Look for an extension.' } : { level: n <= 30 ? 3 : n <= 180 ? 4 : 2, text: 'The current period ends in ' + n + ' days.' };
    const scale = c.amount > 0 ? { level: c.amount >= 100000 ? 3 : c.amount >= 25000 ? 2 : 1, text: B().money(c.amount) + ' on record for this contract.' } : { level: 0, text: 'No amount on record.' };
    return done(1, timing, { level: 4, text: 'A pest control contract.' }, scale, { text: { city: 'The city\u2019s own contract list.', state: 'The state\u2019s own contract list.' }[c.level] || 'Federal spending record.' });
  }
  function done(tier, timing, fit, scale, source) {
    return { tier, timing, fit, scale, source, points: timing.level * weigh.timing + fit.level * weigh.fit + scale.level * weigh.scale };
  }
  const memo = new WeakMap();
  function rank(item, now) {
    const today = B().dayIn(now, B().homeZone()), hit = memo.get(item.r);
    if (hit && hit.key === item.type + today + Math.floor(now / 60000)) return hit.value;
    const value = item.type === 'notice' ? notice(item.r, now, today) : item.type === 'contract' ? contract(item.r, today) : site(item.r, today);
    memo.set(item.r, { key: item.type + today + Math.floor(now / 60000), value });
    return value;
  }
  const lastDay = item => item.type === 'notice' ? item.r.posted || '' : item.type === 'contract' ? item.r.start || '' : S().profile(item.r).latest || S().latest(item.r).date || item.r.scoreDate || '';
  /** An open solicitation first, by its deadline. Then the points. Then the newer record, then the name. */
  function order(items, now, by = 'review') {
    const name = i => String(i.r.name || i.r.title || i.r.incumbent || '');
    if (by === 'name') return [...items].sort((a, b) => name(a).localeCompare(name(b)));
    if (by === 'date') return [...items].sort((a, b) => lastDay(b).localeCompare(lastDay(a)) || name(a).localeCompare(name(b)));
    return [...items].sort((a, b) => {
      const x = rank(a, now), y = rank(b, now);
      if (x.tier !== y.tier) return y.tier - x.tier;
      if (x.tier === 3) return B().moment(a.r.deadline).at - B().moment(b.r.deadline).at;
      return y.points - x.points || lastDay(b).localeCompare(lastDay(a)) || name(a).localeCompare(name(b));
    });
  }

  /* ---------- filters ---------- */
  const topics = { repeatSanitation: 'Repeat sanitation', sanitation: 'Any sanitation topic', cleaning: 'Cleaning', waste: 'Waste', storage: 'Storage', moisture: 'Moisture', envelope: 'Access and entry points', environment: 'Environmental services', pest: 'Direct pest program codes', repeat: 'Any topic on two dates', corrected: 'Corrected history', actions: 'Fines and orders', violation: 'Rule violation within a year', below: 'Federal score below 60', size: 'Capacity on record', deadline: 'Purchasing deadline' };
  const kinds = { food: 'Restaurants and food service', nursing: 'Nursing facilities', assisted: 'Assisted living', hospital: 'Hospitals', lodging: 'Hotels', housing: 'Apartment communities', tickets: 'Commercial buildings', bid: 'Public buyers' };
  const sources = { detroit: 'Detroit Health Department', city: 'City of Detroit tickets', cms: 'CMS surveys and directories', state: 'Michigan licenses', hud: 'HUD housing inspections', operator: 'Operator pages', sam: 'SAM.gov' };
  /** The first row: few choices, those that can apply to what is listed. */
  function views(items, mode) {
    const kind = items.find(i => i.type === 'site') ? new Set(items.filter(i => i.type === 'site').map(kindOf)) : new Set();
    if (mode === 'local') return { all: 'All', repeatSanitation: 'Repeat sanitation', sanitation: 'Sanitation', pest: 'Pest program codes', size: 'Capacity', deadline: 'Purchasing deadlines' };
    if (kind.has('housing')) return { all: 'All', below: 'Below 60', passed: '60 or more', unscored: 'No score' };
    if (kind.has('tickets')) return { all: 'All', sanitation: 'Waste and cleaning', pest: 'Rodents and pests', repeat: 'Two dates or more', unsettled: 'Not settled' };
    if (kind.has('assisted')) return { all: 'All', violation: 'Rule violation within a year', renews: 'License ends within 6 months' };
    if (kind.has('hospital')) return { all: 'All', size: 'Capacity' };
    if (kind.has('nursing')) return { all: 'All', repeatSanitation: 'Repeat sanitation', sanitation: 'Sanitation', pest: 'Pest program codes', actions: 'Fines and orders', size: 'Capacity' };
    return { all: 'All', repeatSanitation: 'Repeat sanitation', sanitation: 'Sanitation', pest: 'Pest program codes', envelope: 'Entry points' };
  }
  const times = { 0: 'Any time', 30: 'Last 30 days', 90: 'Last 90 days', 180: 'Last 180 days', 365: 'Last 12 months' };
  const sorts = { review: 'Order of review', date: 'Newest report first', name: 'Name' };
  const empty = () => ({ topics: [], kinds: [], sources: [], place: '', within: 0, noCorrected: false, sort: 'review' });
  /** What the sheet narrows. The view on the first row and the switch for corrected histories show themselves. */
  const active = n => n.topics.length + n.kinds.length + n.sources.length + (n.place.trim() ? 1 : 0) + (+n.within ? 1 : 0) + (n.sort !== 'review' ? 1 : 0);
  const sourceOf = item => item.type !== 'site' ? 'sam' : { assisted: 'state', housing: 'hud', tickets: 'city', lodging: 'operator', nursing: 'cms', hospital: 'cms' }[item.r.kind] || 'detroit';
  const kindOf = item => item.type !== 'site' ? 'bid' : item.r.kind || 'food';
  function has(item, key, now) {
    if (key === 'all') return true;
    if (key === 'deadline') return item.type === 'notice' && B().status(item.r, now) === 'Open';
    if (item.type !== 'site') return false;
    const r = item.r, p = S().profile(r);
    switch (key) {
      case 'size': return S().measures(r).length > 0;
      case 'actions': return p.actions.length > 0;
      case 'violation': return r.ruleViolation === true;
      case 'renews': { const d = r.licenseTo ? -age(r.licenseTo, B().dayIn(now, B().homeZone())) : null; return d !== null && d <= 183; }
      case 'below': return Number.isFinite(r.score) && r.score < 60;
      case 'passed': return Number.isFinite(r.score) && r.score >= 60;
      case 'unscored': return !Number.isFinite(r.score);
      case 'unsettled': return p.findings.length > 0 && !p.settled;
      default: return !!p[key];
    }
  }
  const haystack = new WeakMap();
  function text(item) {
    const r = item.r;
    if (!haystack.has(r)) haystack.set(r, [r.name, r.address, r.city, r.state, r.zip, r.ccn, r.license, r.establishmentId, r.chain, r.legalName, r.manager?.name, r.facilityType, r.phone, r.agency, r.title, r.number, r.incumbent, r.office, r.site, r.branch, r.scope, r.solicitation, r.source?.title, r.source?.url, ...(r.cues || []), kinds[kindOf(item)], ...(item.type === 'site' ? S().profile(r).topics.map(t => t.label) : []), ...(r.records || []).flatMap(x => [x.code, x.title, x.status])].filter(Boolean).join(' ').toLowerCase());
    return haystack.get(r);
  }
  const words = s => s.toLowerCase().split(/\s+/).filter(Boolean);
  function match(item, term, view, n, now) {
    const today = B().dayIn(now, B().homeZone());
    if (!words(term || '').every(w => text(item).includes(w)) || !has(item, view, now)) return false;
    if (n.topics.length && !n.topics.some(k => has(item, k, now))) return false;
    if (n.kinds.length && !n.kinds.includes(kindOf(item))) return false;
    if (n.sources.length && !n.sources.includes(sourceOf(item))) return false;
    if (n.place.trim() && !words(n.place).every(w => [item.r.address, item.r.city, item.r.state, item.r.zip].join(' ').toLowerCase().includes(w))) return false;
    if (+n.within) { const d = age(lastDay(item), today); if (d === null || d > +n.within) return false; }
    if (n.noCorrected && item.type === 'site' && S().profile(item.r).settled) return false;
    return true;
  }
  return { rank, order, weigh, views, topics, kinds, sources, times, sorts, empty, active, sourceOf, kindOf, has, match, lastDay, age, ago };
})();
