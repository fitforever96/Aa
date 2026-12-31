/* Bid desk: deadlines, versions, review dates and checklists. Plain functions. None of them reads the clock, the page or the network. */
window.DeskBids = (() => {
  'use strict';
  const DAY = 86400000, MARKS = [180, 120, 90, 30];
  const isDay = s => /^\d{4}-\d\d-\d\d$/.test(String(s || '')) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
  const pad = n => String(n).padStart(2, '0');
  const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
  const dayIn = (ms, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(new Date(ms));
  const between = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
  const homeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const longDay = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const clock = (h, m) => (h % 12 || 12) + ':' + pad(m) + ' ' + (h < 12 ? 'AM' : 'PM');

  /**
   * A published date as it stands: day, time and offset. Without a time and an offset there is no instant,
   * because guessing one could turn a closed notice into an open one.
   */
  function moment(text) {
    const m = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?\s*(Z|[+-]\d\d:?\d\d)?)?$/i.exec(String(text || '').trim());
    if (!m || !isDay(m[1])) return { given: '', day: '', at: null, exact: false };
    const h = m[2] === undefined ? null : +m[2], min = +(m[3] || 0), off = m[4] ? (/^z$/i.test(m[4]) ? '+00:00' : m[4].replace(/(\d\d)(\d\d)$/, '$1:$2')) : '';
    const at = h !== null && off ? Date.parse(m[1] + 'T' + m[2] + ':' + m[3] + ':00' + off) : NaN;
    return { given: String(text), day: m[1], time: h === null ? '' : clock(h, min), zone: off ? (off === '+00:00' ? 'UTC' : 'UTC' + off.replace('-', '\u2212').replace(/:00$/, '').replace(/([\u2212+])0/, '$1')) : '', at: Number.isFinite(at) ? at : null, exact: Number.isFinite(at) };
  }
  /** What the screen says: the issuer's own day, time and zone first, then the same instant on the rep's clock if that differs. */
  function spell(text, tz = homeZone()) {
    const m = typeof text === 'object' && text ? text : moment(text);
    if (!m.day) return { main: '', note: '' };
    const main = longDay(m.day) + (m.time ? ', ' + m.time : '') + (m.zone ? ' (' + m.zone + ')' : '');
    if (!m.time) return { main, note: 'No time published. Confirm it with the issuer.' };
    if (!m.exact) return { main, note: 'No time zone published. Confirm it with the issuer.' };
    const mine = new Date(m.at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz });
    const theirs = new Date(m.day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + ', ' + m.time;
    return { main, note: mine.replace(/\u202f/g, ' ') === theirs ? '' : mine.replace(/\u202f/g, ' ') + ' your time' };
  }
  /** Whole days on the rep's calendar: 0 is today. A day alone counts from the same calendar day. */
  function daysLeft(m, now, tz = homeZone()) {
    if (typeof m === 'string') m = moment(m);
    if (!m.day) return null;
    return between(dayIn(now, tz), m.at === null ? m.day : dayIn(m.at, tz));
  }
  /** "2027-01-14T10:00" on the clock of a named zone. Used for dates the rep copies from the notice. */
  function zoned(local, tz) {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)$/.exec(String(local || ''));
    if (!m || !isDay(m[1])) return null;
    const wall = Date.parse(m[1] + 'T' + m[2] + ':' + m[3] + ':00Z');
    const shown = ms => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute); };
    try { let at = wall - (shown(wall) - wall); at -= shown(at) - wall; return shown(at) === wall ? at : null; } catch { return null; }
  }
  const zones = { 'America/New_York': 'Eastern', 'America/Chicago': 'Central', 'America/Denver': 'Mountain', 'America/Phoenix': 'Arizona', 'America/Los_Angeles': 'Pacific', 'America/Anchorage': 'Alaska', 'Pacific/Honolulu': 'Hawaii', UTC: 'UTC' };

  /** Open only while the exact time with its zone is still ahead. Everything else has to be checked first. */
  function status(notice, now) {
    if (notice.status !== 'Open') return notice.status || 'Verify';
    const m = moment(notice.deadline);
    if (notice.open === false || !m.exact) return 'Verify';
    return m.at > now ? 'Open' : 'Closed';
  }
  const statusText = { Open: 'Open', Verify: 'Check status', Watch: 'Early signal', Awarded: 'Awarded', Closed: 'Closed', Canceled: 'Canceled' };
  const statusHelp = {
    Open: 'The deadline is published with its time and zone and is still ahead.',
    Verify: 'The status, the deadline or a later change needs a look at the official notice first.',
    Watch: 'Market research or a planned solicitation. It is not an invitation to bid.',
    Awarded: 'Work that was given to someone. Useful for the next round.',
    Closed: 'The response time has passed.', Canceled: 'The issuer withdrew it.'
  };

  /* ---------- the review sheet: what the official notice says, copied by the rep ---------- */
  // state: "" = not stated so far, "none" = the notice says there is no requirement, "set" = the value is filled in
  const facts = [
    { key: 'walk', label: 'Site walk', date: true, ask: 'Is a site walk mandatory, and by when?', none: 'No site walk' },
    { key: 'questions', label: 'Questions due', date: true, ask: 'Until when can written questions go in?', none: 'No question period' },
    { key: 'addenda', label: 'Addenda', ask: 'How many addenda, and what did the last one change?', none: 'No addendum' },
    { key: 'sites', label: 'Service sites', ask: 'Every address in scope', none: 'No fixed site' },
    { key: 'eligibility', label: 'Eligibility', ask: 'Set-aside, size limit, registration', none: 'Open to everyone' },
    { key: 'insurance', label: 'Insurance', ask: 'Kinds and limits', none: 'No requirement' },
    { key: 'licenses', label: 'Licenses', ask: 'Business and applicator licenses', none: 'No requirement' },
    { key: 'incumbent', label: 'Current provider', ask: 'Who does the work today?', none: 'New work' },
    { key: 'term', label: 'Term', ask: 'Start and length of the base period', none: 'One-time work' },
    { key: 'options', label: 'Options', ask: 'Option years. They are not an extension until they are used.', none: 'No options' },
    { key: 'channel', label: 'How to respond', ask: 'The portal or address the notice names', none: '' }
  ];
  const papers = ['Latest addendum read and acknowledged', 'Scope and every service site', 'Site walk attended or not needed', 'Questions sent through the official channel', 'Insurance certificate', 'Pesticide business license', 'Applicator certifications', 'Registration and set-aside proof', 'Price schedule', 'Signatures and forms'];
  const reasons = {
    pursue: ['Fits our service', 'Sites in our area', 'Enough time', 'We know the site'],
    review: ['Scope unclear', 'Deadline unconfirmed', 'Eligibility unclear', 'Walk details missing'],
    pass: ['Set-aside excludes us', 'Too little time', 'Outside our area', 'Not pest work', 'Mandatory walk missed']
  };
  /** A date in the sheet: from the feed, or typed by the rep with a zone. */
  function entered(v) {
    if (!v || v.state !== 'set' || !v.at) return null;
    if (isDay(v.at)) return { day: v.at, time: '', at: null, zone: '', exact: false };
    const at = zoned(v.at, v.zone || 'America/New_York'), [h, m] = v.at.slice(11).split(':');
    return { day: v.at.slice(0, 10), time: clock(+h, +m), zone: zones[v.zone || 'America/New_York'] || v.zone, at, exact: at !== null };
  }
  /* ---------- dates in the notice's own sentences ---------- */
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const M_ = '(' + MONTHS.join('|') + '|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\b\\.?', D_ = '(\\d{1,2})(?![\\d:])(?:st|nd|rd|th)?', AND_ = '(?:\\s*(?:-|\u2013|and|&|to|through|or)\\s*' + D_ + ')?', Y_ = '(?:,?\\s+(20\\d\\d))?';
  /** Every date a sentence names, with its place in the sentence. Without a year only the months before the response date count. */
  function datesIn(text, near) {
    const out = [], put = (index, y, m, ...ds) => {
      const make = d => { const at = Y => Y + '-' + pad(m) + '-' + pad(d); if (y) return at(y); return [0, -1].map(k => at(+near.slice(0, 4) + k)).find(x => near && isDay(x) && x <= near && between(x, near) <= 180) || ''; };
      const days = ds.filter(Boolean).map(d => make(+d));
      if (days.length && days.every(isDay)) out.push({ index, days: days.sort() });
    };
    const month = w => MONTHS.findIndex(m => m.startsWith(w.toLowerCase().slice(0, 3))) + 1, verb = (w, y) => /^may$/i.test(w) && !(/^(?:May|MAY)$/.test(w) && y);
    for (const m of text.matchAll(new RegExp('\\b' + M_ + '\\s+' + D_ + AND_ + Y_, 'gi'))) if (!verb(m[1], m[4])) put(m.index, m[4], month(m[1]), m[2], m[3]);
    for (const m of text.matchAll(new RegExp('\\b' + D_ + AND_ + '\\s+' + M_ + Y_, 'gi'))) if (!verb(m[3], m[4]) && m[4]) put(m.index, m[4], month(m[3]), m[1], m[2]);
    for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d|\d\d)\b/g)) put(m.index, m[3].length === 2 ? '20' + m[3] : m[3], +m[1], m[2]);
    for (const m of text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) put(m.index, m[1], +m[2], m[3]);
    return out.sort((a, b) => a.index - b.index);
  }
  const VISIT = /\b(?:site|facility|job)[ -]?(?:visits?|walks?|walk[ -]?throughs?|tours?|inspections?)\b|\bwalk[ -]?throughs?\b|\bpre-?(?:bid|proposal|quote)\b[^.]{0,30}\b(?:conference|meeting|visit)\b/i;
  const NO_VISIT = /\bno site (?:visit|walk)|\b(?:visits?|walks?|tours?|walk[ -]?throughs?)\b[^.]{0,30}\b(?:not|isn.t|won.t)\b(?: be)? (?:scheduled|planned|offered|held|conducted|available|provided)|\bnot scheduled\b/i;
  const OPTIONAL = /\bnot (?:be )?(?:mandatory|required)\b|\boptional\b|\bencouraged\b|\bvoluntary\b/i;
  const ASK = /\b(?:questions?|inquir(?:y|ies))\b/i, LIMIT = /\b(?:due|deadline|cut-?off|(?:no|not) later than|on or before|by|until|prior to|before)\b/i;
  const ANSWERS = /\b(?:answers?|responses?)\b[^.]{0,90}\b(?:will be|provided|posted|published|issued)\b/i, OTHER = /\b(?:quot(?:e|ation)s?|offers?|proposals?|bids?|responses?|rfi)\b[^.]{0,25}\b(?:due|deadline|close)/i;
  /**
   * What the notice's own sentences say about the site visit and the question cutoff. A date counts only when it stands
   * right behind its subject and before the response date. Everything else is named as unread, never guessed.
   */
  function said(notice) {
    const due = moment(notice.deadline).day, near = due || (isDay(notice.posted) ? addDays(notice.posted, 120) : ''), out = {};
    const fits = days => days.every(d => !near || d <= near && between(d, near) <= 240);
    for (const f of notice.facts || []) {
      const text = String(f.text || ''), kind = { visit: 'walk', questions: 'questions' }[f.kind];
      if (!kind || out[kind]?.days) continue;
      const topic = (kind === 'walk' ? VISIT : ASK).exec(text), dates = datesIn(text, near);
      if (kind === 'walk' && NO_VISIT.test(text) || kind === 'questions' && ANSWERS.test(text)) continue;
      const from = topic ? topic.index : 0, first = topic && dates.find(d => d.index > from), between_ = first ? text.slice(from, first.index) : '';
      const lone = !first && topic && dates.length === 1 && !OTHER.test(text) ? dates[0] : null, hit = first && !OTHER.test(between_) ? first : lone;
      if (hit && fits(hit.days) && (kind === 'walk' || LIMIT.test(text))) out[kind] = { days: hit.days, mandatory: kind === 'walk' && !OPTIONAL.test(text) && /\bmandatory\b|\battendance is required\b|\bmust attend\b|\brequired to attend\b/i.test(text), optional: kind === 'walk' && OPTIONAL.test(text) };
      else out[kind] ||= { unread: true };
    }
    return out;
  }
  /** "Jan 5 and 6, 2027" */
  const daysText = days => { const say = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), [a, b] = [days[0], days.at(-1)]; return say(a) + (b === a ? '' : ' and ' + (a.slice(0, 7) === b.slice(0, 7) ? +b.slice(8) : say(b))) + ', ' + b.slice(0, 4); };

  /** Nothing is due any more under a notice that was canceled, awarded or closed. */
  const OVER = ['Canceled', 'Awarded', 'Closed'];
  /** The next date that decides whether the bid can go on, and anything mandatory that has already passed. */
  function controlling(notice, review = {}, now) {
    const tz = homeZone(), today = dayIn(now, tz), list = [], over = OVER.find(x => x === status(notice, now)) || '';
    if (over) return { list, next: null, missed: [], eligibility: false, unread: [], over };
    const add = (kind, label, m, extra = {}) => { if (m?.day) list.push({ kind, label, m, over: m.at !== null ? m.at <= now : m.day < today, left: daysLeft(m, now, tz), ...extra }); };
    const due = moment(notice.deadline), own = entered(review.due);
    add('due', 'Response due', own || due);
    add('walk', review.walk?.mandatory ? 'Mandatory site walk' : 'Site walk', entered(review.walk), { mandatory: review.walk?.mandatory === true, attended: review.walk?.attended === true });
    add('questions', 'Questions due', entered(review.questions));
    // What the rep has entered counts. Until then the notice's own sentences do, marked as such.
    const own_ = said(notice), settled = k => review[k]?.state === 'none' || review[k]?.state === 'set' && !!review[k].at, names = { walk: 'site visit', questions: 'question cutoff' }, unread = Object.keys(own_).filter(k => own_[k].unread && !settled(k)).map(k => names[k]);
    for (const [k, v] of Object.entries(own_)) if (v.days && !settled(k)) {
      const day = v.days.find(d => d >= today) || v.days.at(-1);
      add(k, k === 'questions' ? 'Questions due' : v.mandatory ? 'Mandatory site visit' : v.optional ? 'Optional site visit' : 'Site visit', { day, time: '', zone: '', at: null, exact: false }, { fromText: true, days: v.days, mandatory: v.mandatory, attended: false });
    }
    list.sort((a, b) => (a.m.at ?? Date.parse(a.m.day)) - (b.m.at ?? Date.parse(b.m.day)));
    const ahead = list.filter(x => !x.over && !(x.kind === 'walk' && x.attended));
    const missed = list.filter(x => x.over && x.mandatory && !x.attended);
    return { list, next: ahead.find(x => x.kind !== 'walk' || x.mandatory || x.fromText) || ahead[0] || null, missed, eligibility: missed.length > 0, unread, over: '' };
  }

  /* ---------- two versions of one official record ---------- */
  const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const sitesOf = n => [...new Map([...(Array.isArray(n.sites) ? n.sites : []), n.address || [n.city, n.state].filter(Boolean).join(', ')].filter(Boolean).map(s => [key(s), s])).values()];
  /** The same official record: its ID, or the issuer together with its number. A number alone could belong to another agency. */
  function same(a, b) {
    if (a.id && a.id === b.id) return true;
    return !!(a.number && b.number && a.agency && key(a.number) === key(b.number) && key(a.agency) === key(b.agency) && !/^(?:N A|NONE|TBD|UNKNOWN|PENDING)$/.test(key(a.number)));
  }
  function compare(before, after) {
    const out = [], put = (kind, label, was, is) => out.push({ kind, label, was: was || 'Not stated', is: is || 'Not stated' });
    if (after.status === 'Canceled' && before.status !== 'Canceled') put('canceled', 'Canceled', statusText[before.status], 'Canceled');
    else if ((before.status || '') !== (after.status || '')) put('status', 'Status', statusText[before.status] || before.status, statusText[after.status] || after.status);
    const a = moment(before.deadline), b = moment(after.deadline);
    if (a.given !== b.given && (a.at === null || a.at !== b.at)) {
      const x = a.at ?? Date.parse(a.day), y = b.at ?? Date.parse(b.day);
      const kind = !b.day ? 'removed' : !a.day ? 'added' : y > x ? 'extended' : y < x ? 'earlier' : 'changed';
      put(kind, { extended: 'Deadline extended', earlier: 'Deadline moved up', added: 'Deadline added', removed: 'Deadline removed', changed: 'Deadline detail changed' }[kind], spell(a).main, spell(b).main);
    }
    const was = sitesOf(before), is = sitesOf(after), more = is.filter(s => !was.some(t => key(t) === key(s))), less = was.filter(s => !is.some(t => key(t) === key(s)));
    if (more.length) put('sites', more.length === 1 ? 'Site added' : more.length + ' sites added', was.join(' | '), more.join(' | '));
    if (less.length) put('sites', less.length === 1 ? 'Site removed' : less.length + ' sites removed', less.join(' | '), is.join(' | '));
    for (const [k, label] of [['title', 'Title'], ['setAside', 'Set-aside'], ['stage', 'Notice type'], ['scope', 'Classification']]) if (key(before[k]) !== key(after[k])) put(k, label, before[k], after[k]);
    if (before.end !== after.end && (before.end || after.end)) put(after.end > before.end ? 'extended' : 'earlier', after.end > before.end ? 'Period extended' : 'Period shortened', before.end && longDay(before.end), after.end && longDay(after.end));
    if (before.endWithOptions !== after.endWithOptions && (before.endWithOptions || after.endWithOptions)) put('options', 'End with options', before.endWithOptions && longDay(before.endWithOptions), after.endWithOptions && longDay(after.endWithOptions));
    if (before.incumbent && after.incumbent && key(before.incumbent) !== key(after.incumbent)) put('incumbent', 'Current provider', before.incumbent, after.incumbent);
    return out;
  }

  /* ---------- contracts that end ---------- */
  /** The review dates before a contract ends: chosen marks only, each once, with where today stands. `saved`: the day it was put on the list. */
  function reviewDates(end, today, marks = MARKS, done = [], saved = '') {
    if (!isDay(end)) return [];
    const rows = [...new Set(marks)].sort((a, b) => b - a).map(days => ({ days, date: addDays(end, -days), done: done.includes(days) }));
    let next = false;
    return rows.map(r => { const left = between(today, r.date), state = saved && r.date < saved ? 'passed' : r.done ? 'done' : left <= 0 ? 'due' : !next ? (next = true, 'next') : 'later'; return { ...r, left, state }; });
  }
  /** Where the marks sit on the line from today (or the earliest mark ahead) to the last end. 0 to 1. */
  function track(contract, today) {
    if (!isDay(contract.end)) return null;
    const last = isDay(contract.endWithOptions) && contract.endWithOptions > contract.end ? contract.endWithOptions : contract.end;
    const start = [addDays(contract.end, -MARKS[0] - 15), today].sort()[0], stop = addDays(contract.end, 45) > last ? addDays(contract.end, 45) : last;
    // Option years can reach far. They get a fixed share of the line so that the last months before the end stay readable.
    const share = last > contract.end ? .74 : 1, first = share === 1 ? between(start, stop) : between(start, contract.end), rest = between(contract.end, stop) || 1;
    const at = day => share === 1 ? between(start, day) / first : day <= contract.end ? between(start, day) / first * share : share + between(contract.end, day) / rest * (1 - share);
    const clamp = x => Math.max(0, Math.min(1, x));
    return { today: clamp(at(today)), end: clamp(at(contract.end)), options: last > contract.end ? clamp(at(last)) : null, marks: MARKS.map(d => ({ days: d, date: addDays(contract.end, -d), x: clamp(at(addDays(contract.end, -d))) })) };
  }
  const left = n => n === null || n === undefined ? '' : n < -1 ? 'ended ' + -n + ' days ago' : n === -1 ? 'ended yesterday' : n === 0 ? 'today' : n === 1 ? '1 day left' : n + ' days left';

  /* ---------- names, places and the calendar file ---------- */
  const small = new Set('of the and for in at on to by a an or dba'.split(' '));
  const upper = new Set('VA US USA NAICS PSC GSA FAA DOD DHS HUD USDA CSA NCO VAMC HQ DLA TACOM IPM LLC LP II III IV AFC MI OH'.split(' '));
  const plainWords = new Set('service services control pest pests management maintenance custodial janitorial grounds land landscaping removal snow trash waste refuse facility facilities building buildings inspection inspections exterminating extermination treatment insect insects rodent rodents bird birds goose geese bed bug bugs termite termites mosquito wildlife integrated monthly annual routine general support cleaning with'.split(' '));
  // Without a vowel it is most likely an abbreviation. These are, but they are not written in capitals.
  const abbreviated = new Set('ST RD DR LN CT PL SQ FT MT JR SR MR MRS BLVD PKWY HWY MKT CTR SVCS SVC MFG BLDG'.split(' '));
  /** Readable case for names that a register keeps in capitals. Mixed case stays as it is. */
  const cased = (s, soft) => /[a-z]{2}/.test(String(s || '')) ? String(s) : String(s || '').replace(/,(?=\S)/g, ', ').replace(/[^\s\-/(),]+/g, (w, i) => { const l = w.toLowerCase(), bare = w.replace(/[.,']/g, ''); return upper.has(bare) || /\d/.test(w) || bare.length > 1 && !/[AEIOUY]/.test(bare) && !abbreviated.has(bare) ? w : i && (small.has(l) || soft && plainWords.has(l)) ? l : l.charAt(0).toUpperCase() + l.slice(1); });
  // "2nd" is no word: registers and readers turn it into "2Nd" or "2ND".
  const title = s => cased(s, false).replace(/\b(\d+)(ST|ND|RD|TH)\b/gi, (_, n, end) => n + end.toLowerCase());
  /** What an agency describes: a sentence, so the usual words stay small. */
  const scope = s => {
    // The city writes the fund, the amendment and the department first. The work starts at "To provide".
    const work = /\bto (?:provide|perform|furnish) (.{12,})$/i.exec(String(s || ''))?.[1] || String(s || '');
    return (t => t.charAt(0).toUpperCase() + t.slice(1))(cased(work, true).replace(/\.$/, ''));
  };
  /** "250-NETWORK CONTRACT OFFICE 10 (36C250)" is Network Contract Office 10. */
  const office = s => title(String(s || '').replace(/^\d{2,4}\s*-\s*/, '').replace(/\s*\([A-Z0-9]{4,8}\)\s*$/i, '').replace(/^(.*), (DEPARTMENT|DEPT) OF(?: THE)?$/i, '$2 OF $1').replace(/^(.*), THE$/i, '$1').trim());
  /** The feed writes the whole chain of offices with dots. The office that buys comes first, its department after it. */
  function buyer(agency, own = '') {
    const list = [...new Set([...String(agency || '').split('.').map(s => s.trim()).filter(Boolean), own].filter(Boolean).map(office))];
    return { office: list.at(-1) || 'Agency not provided', top: list.length > 1 ? list[0] : '' };
  }
  const brief = s => title(s).replace(/^(?:U\.?S\.? )?Department of (?:the )?/, '');
  /** Who has the work done and where: the hospital, base or park says more than the office that signs. */
  function holder(c) {
    const at = office(c.site) || (c.level === 'federal' ? '' : office(c.office)), who = brief(c.agency);
    return { name: at && at !== who ? who + ', ' + at : who, office: office(c.office), agency: title(c.agency), branch: title(c.branch) };
  }
  /** Contracts that can't wait: the period ends within 30 days, or it was only stretched and ends within 120. */
  const stretched = c => (c.notes || []).some(n => /\bextended\b/i.test(n)) || /\bextension\b/i.test(c.scope || '');
  /** What the record says about the extension, and no more. */
  const stretch = c => { const n = /\b(\d{1,3})\s*-?\s*day extension/i.exec(c.scope || '')?.[1]; return 'It was extended' + (n ? ' by ' + n + ' days.' : '.'); };
  function urgent(c, today) { const n = c.end ? between(today, c.end) : null; return n !== null && n >= 0 && (n <= 30 || stretched(c) && n <= 120); }
  /** Our own work today. It has to be kept, not won. */
  const ours = c => /\borkin\b/i.test(c.incumbent || '');
  /** What to do next with a contract that ends. Only the purchasing channel, never the people on site. */
  function steps(c, today) {
    const n = c.end ? between(today, c.end) : null, out = [], number = c.solicitation ? ' or the last bid number ' + c.solicitation : '';
    if (ours(c)) return ['Look through our service record and open items for this site first.', 'Ask the purchasing office whether it renews or bids again, and when.', n !== null && n > 90 ? 'Have the answer before the 90-day mark on ' + longDay(addDays(c.end, -90)) + '.' : 'It ends soon: ask this week.'];
    if (c.successor) out.push('Check first whether contract ' + c.successor.number + ' already replaces it.');
    if (n !== null && n < 0) out.push('Find out who does the work today, and under which contract.');
    else if (c.level === 'city') out.push('Look for a new bid on the city\u2019s portal' + (n <= 45 ? ' today' : '') + '.');
    else if (c.level === 'state') out.push('Look for a new bid in the state\u2019s bid system.');
    else out.push('Look on SAM.gov for a new notice of this office' + number + '.');
    if (c.setAside && !/^none$/i.test(c.setAside)) out.push('It was reserved last time (' + c.setAside + '). Check whether we may bid, or who we could work with.');
    if ((c.notes || []).some(x => /one part of a larger package/i.test(x))) out.push('Pest control is one part of it. The company that holds it may buy that part from us.');
    out.push('Use only the purchasing office named by the ' + (c.level === 'city' ? 'city' : 'agency') + '. People on site can\u2019t accept a bid.');
    return out;
  }
  const place = r => [title(r.city), r.state].filter(Boolean).join(', ');
  const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  /** Whole-day events for the dates the rep picked. The file is a copy: it doesn't follow a change by the issuer. */
  function calendar(events, now) {
    const safe = s => String(s || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/[\\;,]/g, m => '\\' + m), enc = new TextEncoder();
    const fold = line => { let out = '', n = 0; for (const c of line) { const w = enc.encode(c).length; if (n + w > 73) { out += '\r\n '; n = 1; } out += c; n += w; } return out; };
    const rows = events.filter(e => isDay(e.date)).flatMap(e => ['BEGIN:VEVENT', 'UID:' + safe(e.id) + '-' + e.date + '@field.proposalstudio', 'DTSTAMP:' + new Date(now).toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART;VALUE=DATE:' + e.date.replace(/-/g, ''), 'SUMMARY:' + safe(e.title), 'DESCRIPTION:' + safe(e.text), ...(/^https:\/\//.test(e.url || '') ? ['URL:' + safe(e.url)] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT']);
    return rows.length ? ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Proposal Studio//Contract review dates//EN', ...rows, 'END:VCALENDAR', ''].map(fold).join('\r\n') : '';
  }
  return { said, daysText, OVER, DAY, MARKS, isDay, addDays, dayIn, between, homeZone, longDay, moment, spell, daysLeft, zoned, zones, status, statusText, statusHelp, facts, papers, reasons, entered, controlling, same, compare, sitesOf, reviewDates, track, left, title, scope, office, buyer, brief, holder, stretched, stretch, urgent, ours, steps, place, money, calendar };
})();
