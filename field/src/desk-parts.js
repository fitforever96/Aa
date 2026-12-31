/* The drawn pieces of Reports & bids: report strips, the contract line, countdowns, tags and small panels. Every text is escaped here. */
window.DeskParts = (() => {
  'use strict';
  const { esc: e, ic } = V, S = Signals, B = DeskBids;
  const DAY = 86400000;
  const kinds = { nursing: 'Nursing facility', assisted: 'Assisted living', hospital: 'Hospital', food: 'Food service', lodging: 'Hotel', housing: 'Apartments', tickets: 'Commercial building' };
  const short = day => S.isDay(day) ? new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
  const act = (name, label, icon = '', cls = '', n = '', more = '') => '<button type="button" data-fd="' + name + '" data-n="' + e(n) + '" class="' + cls + '" ' + more + '>' + (icon ? ic(icon, 16) : '') + (label ? '<span>' + label + '</span>' : '') + '</button>';
  const icon = (name, label, i, cls = '', n = '') => '<button type="button" data-fd="' + name + '" data-n="' + e(n) + '" class="icon ' + cls + '" title="' + e(label) + '" aria-label="' + e(label) + '">' + ic(i, 18) + '</button>';
  const cap = t => '<div class="fdCap">' + e(t) + '</div>';
  const safeUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password ? x.href : ''; } catch { return ''; } };
  const link = (src, label) => { const href = safeUrl(src?.url); return href ? '<a class="fdLink" target="_blank" rel="noreferrer noopener" href="' + e(href) + '">' + e(label || src.title || 'Source') + ic('ArrowUpRight', 13) + '</a>' : ''; };
  const tag = (t, cls = '') => '<span class="fdTag' + (cls ? ' is-' + cls : '') + '">' + e(t) + '</span>';
  const marks = { new: 'New', changed: 'Changed', corrected: 'Corrected', soon: 'Ending soon' };
  const mark = m => m ? '<span class="fdMark is-' + m.kind + '">' + marks[m.kind] + '</span>' : '';
  const stateClass = k => ({ corrected: 'ok', paid: 'ok', disputed: 'wait', planned: 'wait' })[k] || 'none';
  const state = d => '<span class="fdState is-' + stateClass(d.key) + '"><i></i>' + e(d.label) + '</span>';

  /* ---------- report dates ---------- */
  /** The window of a strip: one, two, three or four years back, whatever holds every report of this place. */
  function span(topics, today) {
    const first = topics.flatMap(t => t.dates.map(d => d.date)).sort()[0] || today, back = B.between(first, today);
    const years = [1, 2, 3, 4].find(n => back <= n * 365 + 1) || Math.ceil(back / 365);
    return { years, from: B.addDays(today, -years * 365 - 1), to: today };
  }
  const x = (day, w) => Math.max(0, Math.min(100, B.between(w.from, day) / B.between(w.from, w.to) * 100));
  function mini(f, today) {
    const p = S.profile(f);
    if (!p.topics.length) return '';
    const w = span(p.topics, today), hot = p.topics.find(t => t.count > 1), dots = new Map();
    for (const t of p.topics) for (const d of t.dates) { const was = dots.get(d.date); dots.set(d.date, { hot: (was?.hot || false) || t === hot, ok: (was?.ok ?? true) && d.corrected }); }
    const line = hot ? [x(hot.dates[0].date, w), x(hot.last, w)] : null;
    return '<span class="fdMini" aria-hidden="true"><span class="fdMiniLine">' + (line ? '<b style="left:' + line[0].toFixed(1) + '%;width:' + (line[1] - line[0]).toFixed(1) + '%"></b>' : '') + [...dots].map(([day, d]) => '<i class="' + (d.hot ? 'hot ' : '') + (d.ok ? 'ok' : '') + '" style="left:' + x(day, w).toFixed(1) + '%"></i>').join('') + '</span><small><span>' + w.years + ' yr</span><span>' + short(p.latest) + '</span></small></span>';
  }
  /** One lane per topic. A filled dot has no correction on record, a ring was corrected. A line joins dates of the same topic. */
  function strip(f, today) {
    const p = S.profile(f);
    if (!p.topics.length) return '';
    const w = span(p.topics, today), years = [], ticket = p.kind === 'tickets', closed = ticket ? 'fine paid' : 'corrected', named = t => ticket && t.key === 'pest' ? 'Rodents and pests' : t.label;
    for (let y = +w.from.slice(0, 4) + 1; y <= +w.to.slice(0, 4); y++) years.push([y, x(y + '-01-01', w)]);
    const grid = years.map(([, at]) => '<u style="left:' + at.toFixed(2) + '%"></u>').join('');
    const said = t => named(t) + ': ' + t.dates.map(d => S.say(d.date) + (d.corrected ? ', ' + closed : '')).join('; ');
    const lane = t => '<div class="fdLane ' + (t.count > 1 ? 'hot' : '') + '"><span class="fdLaneName">' + e(named(t)) + '</span><span class="fdLaneTrack">' + grid + (t.count > 1 ? '<b style="left:' + x(t.dates[0].date, w).toFixed(2) + '%;width:' + (x(t.last, w) - x(t.dates[0].date, w)).toFixed(2) + '%"></b>' : '') +
      t.dates.map(d => '<button type="button" class="fdDot ' + (d.corrected ? 'ok' : '') + '" data-fd="jump" data-n="' + d.date + '" style="left:' + x(d.date, w).toFixed(2) + '%" title="' + e(S.say(d.date) + (d.corrected ? ', ' + closed : ticket ? ', not settled' : ', no correction on this record')) + '" aria-label="' + e(named(t) + ', ' + S.say(d.date) + (d.corrected ? ', ' + closed : '')) + '"><i></i></button>').join('') + '</span><span class="fdLaneCount">' + t.count + (t.count === 1 ? ' date' : ' dates') + '</span></div>';
    return '<section class="fdPanel fdStrip" id="fdStrip" role="group" aria-label="' + e('Report dates by topic. ' + p.topics.map(said).join('. ')) + '"><div class="fdPanelHead">' + cap('Report dates by topic') + '<small>Last ' + (w.years === 1 ? '12 months' : w.years + ' years') + '</small></div>' + p.topics.map(lane).join('') +
      '<div class="fdAxis"><span></span><span class="fdAxisTrack">' + years.map(([y, at]) => at > 4 && at < 93 ? '<small style="left:' + at.toFixed(2) + '%">' + y + '</small>' : '').join('') + '<small class="end">Today</small></span><span></span></div>' +
      '<div class="fdKey"><span><i class="fdK"></i>' + (ticket ? 'Not settled' : 'No correction on record') + '</span><span><i class="fdK is-ok"></i>' + (ticket ? 'Fine paid' : 'Corrected') + '</span>' + (p.repeat ? '<span><i class="fdK is-line"></i>Same topic, another date</span>' : '') + '</div></section>';
  }

  /** A federal score on its scale of 100. The mark at 60 is what it takes to pass. */
  function score(n, small = false) {
    const low = n < 60;
    if (small) return '<span class="fdSize' + (low ? ' low' : '') + '"><b class="num">' + n + '</b><small>of 100</small></span>';
    return '<div class="fdGauge' + (low ? ' low' : '') + '" role="img" aria-label="' + n + ' of 100 points. 60 passes."><b class="num">' + n + '</b><div><span><i style="width:' + n + '%"></i><u></u></span><small><em>0</em><em class="pass">60 passes</em><em>100</em></small></div></div>';
  }

  /* ---------- order of review ---------- */
  const names = { timing: ['Timing', 4], fit: ['Fit', 4], scale: ['Size on record', 3] };
  const bars = r => '<div class="fdFactors">' + Object.entries(names).map(([k, [label, max]]) => '<div><span>' + label + '</span><span class="fdLevel" role="img" aria-label="' + r[k].level + ' of ' + max + '">' + Array.from({ length: max }, (_, i) => '<i class="' + (i < r[k].level ? 'on' : '') + '"></i>').join('') + '</span></div>').join('') + '</div>';
  function whyOrder(r, name) {
    return (name ? '<p class="fdLead"><b>' + e(name) + '</b></p>' : '') +
      (r ? '<div class="fdWhy">' + Object.entries(names).map(([k, [label, max]]) => '<div><div class="fdWhyTop"><b>' + label + '</b><span class="num">' + r[k].level + ' of ' + max + '</span></div><span class="fdLevel is-wide" aria-hidden="true">' + Array.from({ length: max }, (_, i) => '<i class="' + (i < r[k].level ? 'on' : '') + '"></i>').join('') + '</span><p>' + e(r[k].text) + '</p></div>').join('') + '<div class="apart"><div class="fdWhyTop"><b>Source</b><span>Beside the order</span></div><p>' + e(r.source.text) + '</p></div></div>' : '') +
      '<h3>How the list is sorted</h3><ol class="fdPlain"><li>An open solicitation with a confirmed deadline stands first, the nearest deadline on top.</li><li>Then fit, which counts twice as much as the other two. Sanitation leads, also without any pest code. The same sanitation topic on two dates counts most, and every further date adds to it. A pest program code alone counts less, because it can be about paperwork. Next to a sanitation topic it adds a single point.</li><li>Timing: how recent the report is. A corrected, paid or old finding loses urgency.</li><li>Size on record: beds, rooms, apartments or floor area that a source states. Residents per day don\u2019t count.</li></ol>' +
      '<p class="fdNote">The source stands apart: it says how sure the record is, not how good the lead is. Fines, patient numbers and guesses play no part. This is an order for looking, never a chance of winning.</p>';
  }

  /* ---------- deadlines and contracts ---------- */
  function days(n, kind = '') {
    if (n === null || n === undefined) return '<span class="fdDays off"><b>–</b><small>no date</small></span>';
    const past = n < 0;
    return '<span class="fdDays ' + (past ? 'off' : kind || (n <= 7 ? 'hot' : n <= 30 ? 'warm' : '')) + '"><b class="num">' + Math.abs(n) + '</b><small>' + (past ? (n === -1 ? 'day ago' : 'days ago') : n === 1 ? 'day' : 'days') + '</small></span>';
  }
  /** The line of one contract: today, the four review marks, the end of the period and the options after it. */
  function track(c, today, small = false, marks = B.MARKS) {
    const t = B.track(c, today);
    if (!t) return '';
    const pc = v => (v * 100).toFixed(1) + '%', done = Math.min(t.today, t.end);
    if (small) return '<span class="fdTrack small" aria-hidden="true"><span class="fdRail"><b style="width:' + pc(done) + '"></b>' + (t.options !== null ? '<em style="left:' + pc(t.end) + ';right:0"></em>' : '') + t.marks.map(m => '<u style="left:' + pc(m.x) + '"></u>').join('') + '<i style="left:' + pc(t.end) + '"></i></span></span>';
    return '<div class="fdTrack" role="img" aria-label="' + e('Current period ends ' + S.say(c.end) + (t.options !== null ? ', with every option ' + S.say(c.endWithOptions) : '') + '. Review marks 180, 120, 90 and 30 days before.') + '"><div class="fdRail"><b style="width:' + pc(done) + '"></b>' + (t.options !== null ? '<em style="left:' + pc(t.end) + ';right:0"></em>' : '') +
      t.marks.map(m => '<u class="' + (m.date <= today ? 'past ' : '') + (marks.includes(m.days) ? '' : 'off') + '" style="left:' + pc(m.x) + '"><small>' + m.days + '</small></u>').join('') + '<i style="left:' + pc(t.end) + '"></i><s style="left:' + pc(t.today) + '"></s></div>' +
      '<div class="fdTrackText"><span class="now" style="left:' + pc(Math.min(.86, t.today)) + '">Today</span></div></div>';
  }
  const row = (k, v, cls = '') => v ? '<div class="fdFact ' + cls + '"><dt>' + e(k) + '</dt><dd>' + v + '</dd></div>' : '';
  const facts = rows => '<dl class="fdFacts">' + rows.filter(Boolean).join('') + '</dl>';
  const changes = (list, since) => list.length ? '<section class="fdPanel fdDiff"><div class="fdPanelHead">' + cap('Changed since ' + since) + '</div>' + list.map(c => '<div class="fdDiffRow ' + c.kind + '"><b>' + e(c.label) + '</b><p><s>' + e(c.was) + '</s>' + ic('ArrowRight', 14) + '<span>' + e(c.is) + '</span></p></div>').join('') + '</section>' : '';

  /* ---------- fines and orders ---------- */
  const stageNames = { proposed: 'Proposed', imposed: 'Imposed', appealed: 'Appealed', reduced: 'Reduced', final: 'Final' };
  function fines(f) {
    const list = S.fines(f);
    if (!list.length) return '';
    return '<section class="fdPanel fdFines" id="fdFines"><div class="fdPanelHead">' + cap('Fines and orders') + '<small>' + list.length + ' on record</small></div>' + list.map(x => '<article><div class="fdFineTop"><b class="num">' + e(x.loose !== undefined ? B.money(x.loose) : x.kind === 'fine' ? 'Fine' : 'Order') + '</b><span>' + e(x.title) + '<small>' + e(S.say(x.date)) + '</small></span>' + link(x.source, 'Source') + '</div>' +
      (x.withdrawn ? '<p>Withdrawn. It has no effect any more.</p>' : '') +
      '<div class="fdStages">' + S.stages.map(k => { const s = x.steps[k]; return '<div class="' + (s ? 'on' : '') + '"><small>' + stageNames[k] + '</small><b class="num">' + (s ? e(B.money(s.amount)) : 'Not stated') + '</b>' + (s?.date ? '<small>' + e(short(s.date)) + ', ' + s.date.slice(0, 4) + '</small>' : '') + '</div>'; }).join('') + '</div>' +
      (x.loose !== undefined ? '<p>The record gives this amount without saying which stage it is. Open the order before you mention it.</p>' : '') + '</article>').join('') +
      '<p class="fdNote">The cause is unconfirmed here. A fine belongs to the facility, not to a report on this page, even when the dates match.</p></section>';
  }
  return { score, act, icon, cap, link, tag, mark, marks, state, kinds, short, mini, strip, bars, whyOrder, days, track, facts, row, changes, fines, safeUrl };
})();
