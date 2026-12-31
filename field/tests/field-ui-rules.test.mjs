// The rules of Reports & bids: what counts as a repeat, what comes first, when a deadline counts. Made-up records, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

/** The desk's own scripts in a page of their own, with a shelf that can fail. */
function desk({ shelf = new Map(), broken = false } = {}) {
  const box = createContext({ URL, TextEncoder, AbortController, console, localStorage: { getItem: k => shelf.get(k) ?? null, setItem: (k, v) => shelf.set(k, v) } });
  box.window = box;
  box.IntelBridge = { request: async (action, { op, key, value }) => { if (broken) throw Error('no shelf'); if (op === 'set') { shelf.set(key, value); return true; } return shelf.get(key) ?? null; } };
  for (const f of ['views', 'signals', 'field-capture', 'desk-bids', 'desk-keep', 'desk-parts', 'desk-rank', 'desk-tour']) runInContext(readFileSync(new URL('../src/' + f + '.js', import.meta.url), 'utf8'), box, { filename: f });
  return { S: box.Signals, B: box.DeskBids, R: box.DeskRank, K: box.DeskKeep, P: box.DeskParts, T: box.DeskTour, captured: box.FieldCapture, shelf };
}
const { S, B, R, P, T, captured } = desk();
const same = (a, b, text) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, text);
const NOW = Date.parse('2026-12-31T17:00:00Z'), DAY = 86400000;
const ago = n => new Date(NOW - n * DAY).toISOString().slice(0, 10);
const row = (date, title = 'Garbage and refuse', more = {}) => ({ id: date + title + Math.random(), type: 'inspection', date, title, relevance: 'related', status: 'No correction shown on this record', source: { title: 'Record', url: 'https://example.gov/r' }, ...more });
const diner = (records, more = {}) => ({ id: 'd1', name: 'Birch Street Diner', address: '120 Birch St, Detroit, MI 48201', city: 'Detroit', state: 'MI', zip: '48201', source: { title: 'List', url: 'https://example.gov' }, records, ...more });
const site = r => ({ type: 'site', key: 'site:' + (r.ccn || r.id), r });

test('A repeat needs the same topic on two report dates at one place', () => {
  assert.equal(S.profile(diner([row(ago(9)), row(ago(9), 'Refuse area cleanliness')])).repeatSanitation, false, 'two rows of one day');
  assert.equal(S.profile(diner([row(ago(9)), row(ago(60), 'Food storage')])).repeatSanitation, false, 'two topics');
  const p = S.profile(diner([row(ago(9)), row(ago(60)), row(ago(90))]));
  assert.equal(p.repeatSanitation, true); assert.equal(p.topics[0].count, 3); assert.equal(p.sanitation, 3);
  const doors = S.profile(diner([row(ago(9), 'Exterior openings'), row(ago(60), 'Exterior openings')]));
  assert.equal(doors.repeat, true); assert.equal(doors.repeatSanitation, false, 'entry points are not sanitation');
});

test('Corrections, appeals, copies and amendments of one event never become a second date', () => {
  const first = row(ago(60), 'Garbage and refuse', { id: 'a', code: '5-501.115', correctedDate: ago(40), status: 'Corrected ' + ago(40) });
  for (const [name, extra] of Object.entries({
    copy: { ...first }, 'correction visit': row(ago(40), 'Garbage and refuse', { code: '5-501.115' }), appeal: row(ago(30), 'Garbage and refuse', { event: 'appeal' }),
    'follow-up of it': row(ago(30), 'Garbage and refuse', { of: 'a' }), 'withdrawn finding': row(ago(20), 'Garbage and refuse', { status: 'Citation withdrawn' }), 'dismissed ticket': row(ago(20), 'City ticket \u00b7 Waste on the property', { dismissed: true, status: 'Dismissed. Nothing is owed.' })
  })) assert.equal(S.profile(diner([first, extra])).repeat, false, name);
  const amended = S.profile(diner([first, row(ago(35), 'Garbage and refuse', { amends: 'a' })]));
  assert.equal(amended.topics[0].count, 1); assert.equal(amended.latest, ago(35), 'the amendment stands for the first version');
  assert.equal(S.profile(diner([first, row(ago(40), 'Garbage and refuse', { code: '5-501.115', correctedDate: ago(20) })])).repeat, true, 'cited again on that day and corrected later is a new report');
});

test('Findings stay with their operator, license, suite and address', () => {
  const mine = row(ago(9));
  for (const [name, other] of Object.entries({
    operator: { operator: 'Lakeside Grill' }, license: { establishmentId: '77' }, 'suite next door': { address: '120 Birch St, Suite 2, Detroit, MI 48201' }, 'sister site': { address: '14 Commons Way, Detroit, MI 48201' }
  })) {
    const p = S.profile(diner([mine, row(ago(60), 'Garbage and refuse', other), { type: 'fine', date: ago(60), amount: 500, ...other }], { establishmentId: '9001' }));
    assert.equal(p.repeat, false, name); assert.equal(p.actions.length, 0, name + ': fine');
  }
  assert.equal(S.profile({ ...diner([mine, row(ago(60), 'Garbage and refuse', { ccn: '990002' })]), ccn: '990001' }).repeat, false, 'another provider number');
  assert.equal(S.profile(diner([mine, row(ago(60), 'Garbage and refuse', { operator: 'BIRCH STREET DINER', address: '120 Birch St, Detroit, MI 48201' })])).repeat, true, 'the same place written another way');
});

test('The dated records keep their repeat sanitation numbers', () => {
  const again = captured.filter(f => S.profile(f).repeatSanitation);
  assert.equal(again.length, 15); assert.equal(again.filter(f => !S.profile(f).pest).length, 13);
});

test('The record alone says what became of a finding', () => {
  const cases = [
    [{ status: 'Corrected 2026-12-02', correctedDate: '2026-12-02' }, 'corrected', /^Corrected Dec 2, 2026$/],
    [{ status: 'Deficient, Provider has date of correction \u00b7 Correction date 2026-08-21', correctionDate: '2026-08-21' }, 'corrected', /Aug 21/],
    [{ status: 'Marked corrected. Date unavailable.' }, 'corrected', /no date/],
    [{ status: 'Deficient, Provider has date of correction', correctionDate: '2026-08-21', disputed: true }, 'disputed', /^Dispute pending/],
    [{ status: 'Order appealed' }, 'disputed', /Dispute pending/], [{ status: 'Order rescinded' }, 'withdrawn', /Withdrawn/],
    [{ status: 'Superseded by amendment 2' }, 'superseded', /later version/], [{ status: 'Deficient, Provider has plan of correction' }, 'planned', /plan filed/],
    [{ status: 'Deficient, Provider has no plan of correction' }, 'open', /No correction/], [{ status: 'No correction shown on this record' }, 'open', /No correction/],
    [{ status: 'Conflicting correction data. Verify the report.' }, 'unknown', /conflict/], [{ status: '' }, 'unknown', /unknown/],
    [{ title: 'City ticket \u00b7 Rodent harborage', status: 'Paid in full. Responsibility was admitted. Fine $200.', paid: true }, 'paid', /paid/], [{ title: 'City ticket \u00b7 Rodent harborage', status: 'No decision yet. The hearing is on 2027-01-20.' }, 'planned', /No decision/]
  ];
  for (const [r, key, label] of cases) { const d = S.disposition(r); assert.equal(d.key, key, r.status); assert.match(d.label, label); }
});

test('The latest report comes with everything that is on record after it', () => {
  const l = S.latest(diner([row(ago(9)), row(ago(9), 'Food storage', { status: 'Corrected ' + ago(3), correctedDate: ago(3) }), row(ago(200)), { type: 'inspection', relevance: 'context', date: ago(2), title: 'Inspection 7', status: 'Inspection marked in compliance' }]));
  assert.equal(l.date, ago(9)); assert.equal(l.items.length, 2); assert.equal(l.later.date, ago(2));
  same(l.items.map(x => x.state.key).sort(), ['corrected', 'open']);
});

test('One short sentence, never a claim about today', () => {
  for (const f of captured) {
    for (const text of [S.why(f), S.brief(f), S.profile(f).question]) assert.doesNotMatch(text, /infest|outbreak|filthy|currently|\b(?:undefined|NaN|null)\b/i, f.name);
    assert(S.why(f).length < 190, S.why(f)); assert.doesNotMatch(S.profile(f).question, /cited|citation|report|fine/i);
  }
  assert.equal(S.why(diner([row('2026-12-10'), row('2026-10-02')])), 'Waste handling was cited on 2 separate report dates, last on Dec 10, 2026.');
  assert.match(S.why(diner([row('2026-12-10', 'Plumbing maintenance')])), /^Plumbing was cited/, 'a plumbing code names no leak');
  assert.match(S.why({ ...diner([]), kind: 'housing', score: 54, scoreDate: '2026-06-24' }), /54 of 100 points on Jun 24, 2026\. 60 is needed to pass/);
  assert.match(S.why({ ...diner([]), kind: 'assisted', ruleViolation: true }), /doesn\u2019t say which rule/);
  assert.match(S.why({ ...diner([row('2026-11-28', 'City ticket \u00b7 Rodent harborage', { relevance: 'direct', paid: true, status: 'Paid in full. Fine $250.' })]), kind: 'tickets' }), /^The city wrote a ticket on Nov 28, 2026 for rodent harborage\. The fine is paid\.$/);
});

test('A fine keeps its stages and stays apart from citations and from the order', () => {
  const plain_ = diner([row(ago(60))]), fined = diner([row(ago(60)), { id: 'f', type: 'fine', date: ago(60), title: 'Fine 12', amount: 9000, amounts: [{ stage: 'proposed', amount: 12000, date: ago(60) }, { stage: 'reduced', amount: 9000, date: ago(20) }, { stage: 'paid', amount: 1 }], source: { url: 'https://example.gov/f' } }, { id: 'g', type: 'fine', date: ago(300), title: 'Fine 13', amount: 500, source: {} }]);
  const [a, b] = S.fines(fined);
  same(Object.keys(a.steps), ['proposed', 'reduced']); assert.equal(a.loose, undefined); assert.equal(b.loose, 500, 'an amount without a stage says so');
  same(R.rank(site(fined), NOW), JSON.parse(JSON.stringify(R.rank(site(plain_), NOW))));
  const html = P.fines(fined); assert.match(html, /cause is unconfirmed/); assert.match(html, /Not stated/); assert.doesNotMatch(html, /Garbage/);
});

test('Beds, rooms, capacity and residents are different numbers with a meaning and a date', () => {
  const src = { title: 'x', url: 'https://example.gov', date: '2026-11-01' };
  const m = S.measures({ kind: 'nursing', source: src, certifiedBeds: 120, occupancy: 97.5, rooms: 60, licensedCapacity: 130 });
  same(m.map(x => x[1]), ['Certified beds', 'Licensed capacity', 'Guest rooms', 'Avg. residents / day']);
  assert(m.every(x => x[3].length > 20 && x[4] === '2026-11-01'));
  assert.equal(R.rank(site({ ...diner([]), kind: 'nursing', occupancy: 400 }), NOW).scale.level, 0, 'residents are no size');
  assert.equal(S.measures({ kind: 'hospital', hospitalBeds: 200, bedPeriodEnd: '2024-12-31', bedSource: { url: 'https://example.gov' } })[0][4], '2024-12-31');
});

test('Order of review: an open solicitation first, then sanitation that came up again, a pest code adds little', () => {
  const notice = (deadline, status = 'Open') => ({ type: 'notice', key: 'n' + deadline, r: { id: 'n' + deadline, title: 'Pest control', status, open: status === 'Open', deadline, posted: ago(3), scope: '' } });
  const old = site(diner([row(ago(700)), row(ago(800))], { id: 'old', name: 'Old' })), again = site(diner([row(ago(9)), row(ago(60))], { id: 'again', name: 'Again' }));
  const pest = site(diner([row(ago(2), 'Pest control', { relevance: 'direct' })], { id: 'pest', name: 'Pest' })), fixed = site(diner([row(ago(9), 'Garbage and refuse', { status: 'Corrected ' + ago(2), correctedDate: ago(2) }), row(ago(60), 'Garbage and refuse', { status: 'Corrected ' + ago(50), correctedDate: ago(50) })], { id: 'fixed', name: 'Fixed' }));
  const late = notice('2027-02-01T14:00:00-05:00'), soon = notice('2027-01-10T14:00:00-05:00'), closed = notice('2026-12-01T14:00:00-05:00'), dateOnly = notice('2027-01-10');
  same(R.order([old, pest, late, fixed, closed, again, soon, dateOnly], NOW).map(i => i.r.name || i.key).slice(0, 3), [soon.key, late.key, 'Again']);
  const x = R.rank(site(diner([row(ago(9))], { id: 'x1' })), NOW).points, y = R.rank(site(diner([row(ago(9)), row(ago(9), 'Pest control', { relevance: 'direct' })], { id: 'x2' })), NOW).points;
  assert.equal(y - x, 1); assert(R.rank(again, NOW).points > R.rank(pest, NOW).points);
  const more = R.rank(site(diner([9, 60, 90, 120].map(n => row(ago(n))), { id: 'x3' })), NOW).points; assert(more > R.rank(again, NOW).points, 'every further date counts');
  assert(R.rank(fixed, NOW).timing.level < R.rank(again, NOW).timing.level); assert.match(R.rank(fixed, NOW).timing.text, /lowers the urgency/);
  const text = P.whyOrder(R.rank(again, NOW), 'Again'); assert.match(text, /never a chance of winning/); assert.match(text, /Sanitation leads/); assert.doesNotMatch(text, /probab|likel/i);
});

test('A deadline counts only with its time and its zone, and is shown as published', () => {
  const m = B.moment('2027-01-14T14:00:00-05:00');
  assert.equal(m.exact, true); assert.equal(m.at, Date.parse('2027-01-14T19:00:00Z'));
  same(B.spell(m, 'America/Chicago'), { main: 'Thu, Jan 14, 2027, 2:00 PM (UTC\u22125)', note: 'Thu, Jan 14, 1:00 PM your time' });
  assert.equal(B.spell(m, 'America/Detroit').note, '');
  assert.equal(B.moment('2027-01-14').exact, false); assert.match(B.spell('2027-01-14').note, /No time published/);
  assert.equal(B.moment('2027-01-14T14:00').at, null); assert.match(B.spell('2027-01-14T14:00').note, /No time zone/);
  assert.equal(B.moment('2027-02-30T10:00:00Z').day, ''); assert.equal(B.moment('tomorrow').day, ''); assert.equal(B.moment('2027-01-14T14:00:00+0530').zone, 'UTC+5:30');
  const n = { status: 'Open', open: true, deadline: '2027-01-14T14:00:00-05:00' };
  assert.equal(B.status(n, m.at - 1), 'Open'); assert.equal(B.status(n, m.at), 'Closed', 'the same instant is closed'); assert.equal(B.status({ ...n, deadline: '2027-01-14' }, NOW), 'Verify'); assert.equal(B.status({ ...n, open: false }, NOW), 'Verify'); assert.equal(B.status({ ...n, status: 'Watch' }, NOW), 'Watch');
  assert.equal(B.daysLeft('2027-01-01T02:00:00Z', NOW, 'America/Detroit'), 0, 'still today in Detroit'); assert.equal(B.daysLeft('2027-01-01T02:00:00Z', NOW, 'UTC'), 1);
  assert.equal(new Date(B.zoned('2027-01-14T10:00', 'America/New_York')).toISOString(), '2027-01-14T15:00:00.000Z'); assert.equal(new Date(B.zoned('2027-07-14T10:00', 'America/New_York')).toISOString(), '2027-07-14T14:00:00.000Z');
  assert.equal(B.zoned('2027-03-14T02:30', 'America/New_York'), null, 'the clock skips this hour');
});

test('The next controlling deadline, and what a missed mandatory walk means', () => {
  const n = { deadline: '2027-01-14T14:00:00-05:00' }, at = (day, more = {}) => ({ state: 'set', at: day + 'T10:00', zone: 'America/New_York', ...more });
  assert.equal(B.controlling(n, {}, NOW).next.kind, 'due');
  assert.equal(B.controlling(n, { questions: at('2027-01-05'), walk: at('2027-01-04') }, NOW).next.kind, 'questions', 'an optional walk decides nothing');
  assert.equal(B.controlling(n, { questions: at('2027-01-05'), walk: at('2027-01-04', { mandatory: true }) }, NOW).next.kind, 'walk');
  const missed = B.controlling(n, { walk: at('2026-12-29', { mandatory: true }) }, NOW);
  assert.equal(missed.eligibility, true); assert.equal(missed.next.kind, 'due');
  assert.equal(B.controlling(n, { walk: at('2026-12-29', { mandatory: true, attended: true }) }, NOW).eligibility, false);
  assert.equal(B.controlling(n, { walk: { state: 'none' }, questions: { state: '' } }, NOW).list.length, 1); assert.equal(B.controlling({ deadline: '' }, {}, NOW).next, null);
  assert(B.facts.filter(f => f.key !== 'channel').every(f => f.none), '"no requirement" is an answer of its own');
});

test('The notice\u2019s own sentences: a site visit or a question cutoff before the response date comes first', () => {
  const n = (facts, more = {}) => ({ status: 'Open', open: true, posted: '2026-12-20', deadline: '2027-01-18T14:00:00-06:00', facts: facts.map(([kind, text]) => ({ kind, text })), ...more }), next = (...facts) => { const c = B.controlling(n(facts), {}, NOW); return [c.next.label, c.next.fromText ? B.daysText(c.next.days) : 'published', c.next.left, ...c.unread]; };
  same(next(['visit', 'A site visit is scheduled for 05 January 2027 with a quote due date on 18 January 2027.']), ['Site visit', 'Jan 5, 2027', 5]);
  same(next(['visit', 'SITE VISIT: A site visit will be held on January 5th and 6th, 2027, at 10:00am Central.']), ['Site visit', 'Jan 5 and 6, 2027', 5]);
  same(next(['visit', 'A mandatory site visit will be held January 7 at 9:00 AM.']), ['Mandatory site visit', 'Jan 7, 2027', 7], 'the year follows from the response date');
  same(next(['visit', 'A site visit on 1/6/2027 is encouraged but not mandatory.']), ['Optional site visit', 'Jan 6, 2027', 6]);
  same(next(['questions', 'Questions shall be submitted in writing no later than January 4, 2027, 12:00am CST.'], ['visit', 'Site visit: January 8, 2027.']), ['Questions due', 'Jan 4, 2027', 4]);
  // named, but not safe to read: said so, never guessed
  for (const [kind, text, named] of [['visit', 'Site visit information is on pages 35-36 of the solicitation.', 'site visit'], ['visit', 'The deadline moved from 11/4/26 to 11/12/26 to accommodate questions from the 2nd site visit.', 'site visit'], ['visit', 'Offers are due January 9, 2027 after the site visit.', 'site visit'], ['visit', 'The site visit was moved to March 3, 2027.', 'site visit'], ['questions', 'Questions must be received five business days before the closing date.', 'question cutoff']]) same(next([kind, text]), ['Response due', 'published', 18, named], text);
  // no visit, and the day the answers come, are neither
  for (const f of [['visit', 'Site visit: Not scheduled at this time.'], ['questions', 'Answers to questions submitted will be provided no later than Monday, January 11, 2027.']]) same(next(f), ['Response due', 'published', 18], f[1]);
  const past = B.controlling(n([['questions', 'The question deadline is 12/18/2026, 17:00 Central Time.'], ['visit', 'A mandatory site visit was held on December 20, 2026.']]), {}, NOW); assert.equal(past.next.kind, 'due'); assert.equal(past.eligibility, true, 'a missed mandatory visit counts from the text too'); assert.equal(past.list.filter(x => x.over).length, 2);
  // what the rep enters replaces the sentence, an empty field doesn't
  const f = n([['visit', 'Site visit: January 8, 2027.']]); assert.equal(B.controlling(f, { walk: { state: 'none' } }, NOW).next.kind, 'due'); assert.equal(B.controlling(f, { walk: { state: 'set' } }, NOW).next.kind, 'walk'); assert.equal(B.controlling(f, { walk: { state: 'set', at: '2027-01-05T10:00', zone: 'America/New_York', mandatory: true } }, NOW).next.m.day, '2027-01-05');
});

test('Nothing counts down under a notice that was canceled, awarded or closed', async () => {
  const { K } = desk(); await K.load({});
  for (const [status, extra] of [['Canceled', {}], ['Awarded', {}], ['Closed', {}], ['Open', { deadline: '2026-12-30T10:00:00-05:00' }]]) {
    const r = { id: status + 1, number: 'A', agency: 'M', title: 'Pest', status, open: status === 'Open', deadline: '2027-01-09T10:00:00-05:00', facts: [{ kind: 'visit', text: 'A mandatory site visit will be held January 5, 2027.' }], ...extra }, c = B.controlling(r, { walk: { state: 'set', at: '2026-12-20T10:00', mandatory: true } }, NOW);
    assert.equal(c.next, null, status); assert.equal(c.list.length, 0); assert.equal(c.eligibility, false); assert.equal(c.over, status === 'Open' ? 'Closed' : status);
    const x = K.add({ type: 'notice', key: 'notice:' + r.id, r }, NOW), d = K.due(x, NOW); assert.equal(d.now, false); assert.equal(d.next, null); assert.equal(d.over, c.over);
  }
});

test('A bid review joins the watchlist with the first thing entered, not when it is opened', async () => {
  const { K } = desk(); await K.load({}); const item = { type: 'notice', key: 'notice:n1', r: { id: 'n1', number: 'A', agency: 'M', title: 'Pest', status: 'Open' } };
  const x = K.draft(item, NOW); assert.equal(K.get('watch').items.length, 0); x.review.walk = { state: 'none' }; assert.equal(K.put(x), x); assert.equal(K.put(x), x); assert.equal(K.get('watch').items.length, 1); assert.equal(K.watched('notice:n1').review.walk.state, 'none');
});

test('Two versions of one official record: what moved, and never by the number alone', () => {
  const a = { id: 'n1', number: 'MW-27-Q-1', agency: 'Meridian Works', status: 'Open', title: 'Pest control', deadline: '2027-01-14T14:00:00-05:00', city: 'Detroit', state: 'MI' };
  const kinds = b => JSON.parse(JSON.stringify(B.compare(a, { ...a, ...b }).map(x => x.kind + ' ' + x.label)));
  same(kinds({}), []); same(kinds({ deadline: '2027-01-14T19:00:00Z' }), [], 'the same instant in another zone');
  same(kinds({ deadline: '2027-01-21T14:00:00-05:00' }), ['extended Deadline extended']); same(kinds({ deadline: '2027-01-10T14:00:00-05:00' }), ['earlier Deadline moved up']);
  same(kinds({ status: 'Canceled' }), ['canceled Canceled']); same(kinds({ sites: ['14 Commons Way, Warren, MI', '9 Harbor Rd, Flint, MI'] }), ['sites 2 sites added']);
  same(B.compare({ end: '2027-03-31', incumbent: 'A' }, { end: '2027-06-30', incumbent: 'B' }).map(x => x.label), ['Period extended', 'Current provider']);
  assert.equal(B.same(a, { ...a, id: 'n2' }), true); assert.equal(B.same(a, { ...a, id: 'n2', agency: 'Harbor Office' }), false); assert.equal(B.same({ ...a, number: 'TBD' }, { ...a, id: 'n2', number: 'TBD' }), false);
});

test('Review dates before a contract ends', () => {
  const rows = B.reviewDates('2027-06-30', '2026-12-31'); same(rows.map(r => [r.days, r.date, r.state]), [[180, '2027-01-01', 'next'], [120, '2027-03-02', 'later'], [90, '2027-04-01', 'later'], [30, '2027-05-31', 'later']]);
  same(B.reviewDates('2027-03-31', '2026-12-31', [90, 30]).map(r => r.state), ['due', 'next']); same(B.reviewDates('2027-03-31', '2027-01-02', [90, 30], [90]).map(r => r.state), ['done', 'next']); same(B.reviewDates('no date', '2027-01-02'), []);
  const t = B.track({ end: '2027-03-31', endWithOptions: '2029-03-31' }, '2026-12-31'); assert(t.today < t.end && t.end < t.options); assert(t.marks.every((m, i) => !i || m.x > t.marks[i - 1].x));
  const ics = B.calendar([{ id: 'c1', date: '2027-01-01', title: 'Review, 90 days\r\nBEGIN:VALARM', text: 'x;y', url: 'https://example.gov/c1' }, { id: 'c1', date: 'soon', title: 'x', text: '' }], NOW);
  assert.match(ics, /DTSTART;VALUE=DATE:20270101/); assert.equal(ics.match(/BEGIN:VEVENT/g).length, 1); assert(!/\r\nBEGIN:VALARM/.test(ics)); assert.equal(B.calendar([], NOW), '');
});

test('What can\u2019t wait, what is ours, and only the purchasing channel', () => {
  const c = (end, more = {}) => ({ id: end, number: '600', level: 'city', agency: 'City of Meridian', incumbent: 'Northgate Pest', scope: 'Pest control', end, notes: [], ...more }), today = '2026-12-31';
  assert.equal(B.urgent(c('2027-01-19'), today), true); assert.equal(B.urgent(c('2027-02-20'), today), false); assert.equal(B.urgent(c('2027-02-20', { notes: ['The city writes that this contract was extended.'] }), today), true); assert.equal(B.urgent(c('2026-12-30'), today), false);
  assert.equal(B.ours(c('2027-08-01', { incumbent: 'ORKIN LLC' })), true); assert.equal(B.ours(c('2027-08-01')), false);
  for (const x of [c('2027-01-19'), c('2027-01-19', { level: 'state' }), c('2027-01-19', { level: 'federal', setAside: 'Small business', solicitation: 'Q-1' })]) { const s = B.steps(x, today).join(' '); assert.match(s, /only the purchasing office/); assert.doesNotMatch(s, /call the site|manager at/i); }
  assert.match(B.steps(c('2027-08-01', { incumbent: 'Orkin' }), today).join(' '), /service record/); assert.match(B.steps(c('2027-01-19', { successor: { number: 'N9' } }), today)[0], /N9/);
  assert.equal(B.holder({ level: 'federal', agency: 'Department of Veterans Affairs', site: '515-BATTLE CREEK', office: '250-NETWORK CONTRACT OFFICE 10 (36C250)' }).name, 'Veterans Affairs, Battle Creek');
  assert.equal(B.scope('PEST CONTROL SERVICES FOR THE CDS BUILDING'), 'Pest control services for the CDS building'); assert.equal(B.scope('100% Fund-AMEND 2- 90- day extension GSD -To provide pest control services in the city.'), 'Pest control services in the city');
  assert.equal(B.stretch({ scope: 'AMEND 2- 90- day extension' }), 'It was extended by 90 days.'); assert.equal(B.stretch({ scope: 'x' }), 'It was extended.'); assert.equal(B.title('LAKES VA CENTER, LLC'), 'Lakes VA Center, LLC'); assert.equal(B.title('8711 2Nd Ave'), '8711 2nd Ave'); assert.equal(B.title('19 WEST 10TH ST'), '19 West 10th St');
});

test('Filters: topics add up, the other groups narrow, and corrected histories leave with one switch', () => {
  const list = [
    site(diner([row(ago(9))], { id: 'waste' })), site(diner([row(ago(9), 'Food storage')], { id: 'storage', address: '9 Harbor Rd, Warren, MI 48092', city: 'Warren', zip: '48092' })), site(diner([row(ago(300), 'Garbage and refuse', { status: 'Corrected ' + ago(290), correctedDate: ago(290) })], { id: 'fixed' })),
    site(diner([row(ago(9), 'Pest control', { relevance: 'direct' })], { id: 'pest', kind: 'nursing', ccn: '990001' })), site(diner([], { id: 'home', kind: 'housing', units: 40, score: 40 })), { type: 'notice', key: 'n', r: { id: 'n', title: 'Pest control', status: 'Open', open: true, deadline: '2027-02-01T10:00:00-05:00', posted: ago(5) } }
  ];
  const n = more => ({ ...R.empty(), ...more }), ids = (more = {}, view = 'all', term = '') => list.filter(i => R.match(i, term, view, n(more), NOW)).map(i => i.r.id);
  same(ids(), ['waste', 'storage', 'fixed', 'pest', 'home', 'n']); same(ids({ topics: ['waste', 'storage'] }), ['waste', 'storage', 'fixed']); same(ids({ topics: ['waste', 'storage'], noCorrected: true }), ['waste', 'storage']);
  same(ids({ place: '48092' }), ['storage']); same(ids({ within: 30 }), ['waste', 'storage', 'pest', 'n']); same(ids({ kinds: ['nursing', 'housing'] }), ['pest', 'home']); same(ids({ sources: ['cms'] }), ['pest']); same(ids({}, 'deadline'), ['n']); same(ids({}, 'all', 'warren storage'), ['storage']); same(ids({}, 'below'), ['home']); same(ids({ topics: ['corrected'] }), ['fixed']);
  for (const k of ['pest', 'sanitation', 'repeatSanitation', 'storage', 'moisture', 'waste', 'envelope', 'environment', 'corrected', 'size', 'deadline']) assert(k in R.topics, k);
  assert.equal(R.active(n({ topics: ['waste', 'pest'], place: 'x', within: 30, sort: 'name' })), 5); assert.equal(R.active(n({ noCorrected: true })), 0, 'the switch shows itself');
});

test('New since the last look: a visit lasts some hours, the first one marks nothing', async () => {
  const { K } = desk(); await K.load({});
  const n = more => ({ type: 'notice', key: 'notice:n1', r: { id: 'n1', number: 'A', agency: 'M', title: 'Pest', status: 'Open', deadline: '2027-02-10T10:00:00-05:00', ...more } }), kinds = (items, at, scope = 'bids') => Object.fromEntries([...K.look(scope, items, at).marks].map(([k, v]) => [k, v.kind]));
  same(kinds([n()], NOW), {}); same(kinds([n(), { ...n(), key: 'notice:n2' }], NOW + 3600000), {}, 'the same visit');
  const later = NOW + 5 * DAY; same(kinds([n({ deadline: '2027-02-12T10:00:00-05:00' }), { ...n(), key: 'notice:n3' }], later), { 'notice:n1': 'changed', 'notice:n3': 'new' }); same(kinds([n({ deadline: '2027-02-12T10:00:00-05:00' }), { ...n(), key: 'notice:n3' }], later + 60000), { 'notice:n1': 'changed', 'notice:n3': 'new' }, 'opening it twice keeps the marks');
  same(kinds([n({ deadline: '2027-02-12T10:00:00-05:00' })], later + 20 * DAY), { 'notice:n1': 'soon' });
  const f = (...rows) => site(diner(rows)); K.look('city', [f(row(ago(9), 'Food storage', { id: 'r' }))], NOW);
  same(kinds([f(row(ago(9), 'Food storage', { id: 'r', status: 'Corrected ' + ago(1), correctedDate: ago(1) }))], NOW + DAY, 'city'), { 'site:d1': 'corrected' });
  K.lookedAt('city', NOW + DAY); same(kinds([f(row(ago(9), 'Food storage', { id: 'r', status: 'Corrected ' + ago(1), correctedDate: ago(1) }))], NOW + DAY + 60000, 'city'), {});
});

test('The watchlist: passed marks are quiet, a new version is compared, and a shelf that can\u2019t be read is never overwritten', async () => {
  const shelf = new Map(), { K } = desk({ shelf }); await K.load({ embedded: true });
  const c = { type: 'contract', key: 'contract:c1', r: { id: 'c1', number: 'C-1', agency: 'Meridian Works', incumbent: 'Northgate', end: '2027-04-10', level: 'city', notes: ['It was extended.'], solicitation: 'Q-1' } };
  const x = K.add(c, NOW); same([x.record.level, x.record.notes, x.record.solicitation], ['city', ['It was extended.'], 'Q-1'], 'a saved contract advises like the one in the list'); same(x.done, []); same(B.reviewDates(x.record.end, '2026-12-31', x.marks, x.done, K.savedOn(x)).map(r => r.state), ['passed', 'passed', 'next', 'later'], 'nobody reviewed what had passed before'); assert.equal(K.add(c, NOW), x, 'saved once'); assert.equal(K.due(x, NOW).now, false); assert.equal(K.due(x, NOW + 12 * DAY).now, true); assert.equal(K.due(x, NOW + 12 * DAY).next.days, 90);
  assert.equal(K.due(x, NOW + 80 * DAY).now, true); x.done.push(90, 30); assert.equal(K.due(x, NOW + 80 * DAY).now, true, 'the last 30 days ask for a look of their own'); x.done.push(0); assert.equal(K.due(x, NOW + 80 * DAY).now, false);
  assert.equal(K.stale(x, NOW + 29 * DAY), false); assert.equal(K.stale(x, NOW + 30 * DAY), true);
  const [hit] = K.refresh([{ type: 'contract', key: 'contract:c1b', r: { ...c.r, id: 'c1b', end: '2028-04-10' } }], '2027-01-05T00:00:00Z'); assert.equal(hit.diff[0].label, 'Period extended'); same(x.done, [], 'a new end asks again'); assert.equal(x.before.end, '2027-04-10'); assert.equal(x.checked, '2027-01-05T00:00:00Z');
  assert.equal(K.refresh([{ type: 'contract', key: 'contract:z', r: { id: 'z', number: 'C-1', agency: 'Harbor Office', end: '2030-01-01' } }], '2027-01-06T00:00:00Z').length, 0, 'another issuer with the same number');
  assert.equal(await K.save('watch'), true); assert.equal(shelf.get('watch').items.length, 1);
  const other = desk({ shelf, broken: true }).K; same(await other.load({ embedded: true }), { ok: false }); assert.equal(other.ready('watch'), false); assert.equal(await other.save('watch'), false); assert.equal(shelf.get('watch').items.length, 1);
});

test('Drawn pieces escape what comes from outside, and every strip says its window', () => {
  const bad = '<img src=x onerror=alert(1)>', f = diner([row(ago(9), bad), row(ago(400), bad)]);
  for (const html of [P.strip(f, ago(0)), P.mini(f, ago(0)), P.link({ url: 'https://example.gov/"><b>', title: bad }), P.tag(bad), P.fines(diner([{ type: 'fine', date: ago(3), title: bad, amount: 5, source: { url: 'javascript:alert(1)' } }]))]) assert.doesNotMatch(html, /<img|javascript:|<b>"/);
  assert.equal(P.link({ url: 'http://example.gov' }), ''); assert.match(P.strip(f, ago(0)), /Last 2 years/); assert.equal((P.strip(f, ago(0)).match(/class="fdDot/g) || []).length, 2);
});

test('The walkthrough covers search, filters, evidence, plan and deadlines, and starts nothing', () => {
  assert.equal(T.steps.length, 5); same([...new Set(T.steps.map(s => s.mode))], ['local', 'bids']);
  const code = readFileSync(new URL('../src/desk-tour.js', import.meta.url), 'utf8'); assert.doesNotMatch(code, /IntelBridge|fetch\(|request\(/);
  for (const s of T.steps) assert(s.title && s.text.length < 230);
});

test('A repeat is told as a topic on several dates, never as the same finding', () => {
  // 132 places had the same topic twice, only some of them the same code. The desk has to say the first and not the second.
  for (const f of ['field', 'signals', 'desk-parts', 'desk-rank', 'desk-tour']) assert.doesNotMatch(readFileSync(new URL('../src/' + f + '.js', import.meta.url), 'utf8'), /(?:same|identical)(?: \w+)? (?:finding|violation|citation|code)s? (?:again|twice)|finding again/i, f);
});

test('Nothing of a proposal, a price or an account name is part of the desk', () => {
  for (const f of ['field', 'signals', 'desk-bids', 'desk-keep', 'desk-parts', 'desk-rank', 'desk-tour']) assert.doesNotMatch(readFileSync(new URL('../src/' + f + '.js', import.meta.url), 'utf8'), /sk-ant|api[_-]?key|\u2014|successfully|!'/i, f);
});
