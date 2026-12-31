/*
 * What Reports & bids keeps on the device: the watchlist (shelf "watch") and what was seen last time (shelf "seen").
 * In the app the shelves live in its database, so they are in the backup. Alone, the page uses the browser's own storage.
 */
window.DeskKeep = (() => {
  'use strict';
  const B = () => window.DeskBids, LIMIT = 480000, VISIT = 4 * 3600000, STALE = 30;
  const memory = { watch: null, seen: null }, writes = new Map();
  let embedded = false;
  const blank = { watch: () => ({ v: 1, items: [] }), seen: () => ({ v: 1, looks: {}, docs: {}, portals: {}, prefs: {}, last: {} }) };
  const local = shelf => 'field.' + shelf + '.v1';
  const whole = (shelf, v) => ({ ...blank[shelf](), ...(v && typeof v === 'object' && !Array.isArray(v) ? v : {}) });

  async function read(shelf) {
    if (embedded) {
      const r = await window.IntelBridge.request('store', { op: 'get', key: shelf }, new AbortController().signal);
      return r && typeof r === 'object' && 'value' in r ? r.value : r;
    }
    try { return JSON.parse(localStorage.getItem(local(shelf)) || 'null'); } catch { return null; }
  }
  async function write(shelf, value) {
    if (embedded) return window.IntelBridge.request('store', { op: 'set', key: shelf, value }, new AbortController().signal);
    localStorage.setItem(local(shelf), JSON.stringify(value));
  }
  /** Loads both shelves once. A failure leaves them unloaded, so that an empty list is never written over a full one. */
  async function load(cap) {
    embedded = cap?.embedded === true;
    const state = { ok: true };
    await Promise.all(['watch', 'seen'].map(async shelf => {
      if (memory[shelf]) return;
      try { memory[shelf] = whole(shelf, await read(shelf)); if (shelf === 'watch') memory.watch.items = tidy(memory.watch.items); } catch { state.ok = false; }
    }));
    return state;
  }
  /** A backup put back beside newer entries can bring a contract twice. The one that was checked last stays. */
  const tidy = list => [...new Map((Array.isArray(list) ? list : []).filter(x => x?.key && x.record).sort((a, b) => String(a.checked).localeCompare(String(b.checked))).map(x => [x.key, { marks: [], done: [], papers: [], why: [], review: {}, ...x }])).values()];
  const ready = shelf => !!memory[shelf];
  const get = shelf => memory[shelf] || blank[shelf]();
  /** One write at a time per shelf, always the newest state. */
  function save(shelf) {
    if (!memory[shelf]) return Promise.resolve(false);
    if (shelf === 'seen') trim(memory.seen);
    const run = (writes.get(shelf) || Promise.resolve()).catch(() => {}).then(() => write(shelf, JSON.parse(JSON.stringify(memory[shelf])))).then(() => true, () => false);
    writes.set(shelf, run);
    return run;
  }
  function trim(seen) {
    const oldest = (o, at) => Object.keys(o).sort((a, b) => String(at(o[a])).localeCompare(String(at(o[b]))));
    for (const k of oldest(seen.looks, x => x.at).slice(0, -30)) delete seen.looks[k];
    for (const k of oldest(seen.docs, x => x.at).slice(0, -500)) delete seen.docs[k];
    if (JSON.stringify(seen).length > LIMIT) seen.last = {};
    while (JSON.stringify(seen).length > LIMIT && Object.keys(seen.looks).length > 1) delete seen.looks[oldest(seen.looks, x => x.at)[0]];
  }

  /* ---------- what changed since the last look ---------- */
  /** The few facts of a record that tell a change. Kept instead of the record itself, notices and contracts whole enough to compare. */
  function mark(item) {
    const r = item.r;
    if (item.type === 'notice') return pick(r, ['id', 'number', 'agency', 'title', 'status', 'deadline', 'setAside', 'stage', 'scope', 'address', 'city', 'state', 'sites', 'posted']);
    if (item.type === 'contract') return pick(r, ['id', 'number', 'agency', 'incumbent', 'end', 'endWithOptions', 'city', 'state', 'scope']);
    const p = window.Signals.profile(r);
    return { n: p.findings.length, last: p.latest, c: p.corrected, d: p.disputed ? 1 : 0, a: p.actions.length };
  }
  const pick = (r, keys) => Object.fromEntries(keys.filter(k => r[k] !== undefined && r[k] !== '').map(k => [k, r[k]]));
  /**
   * Compares records with the last look at the same search. new: wasn't there. corrected: a finding got its correction.
   * changed: anything else moved. soon: a deadline or a contract end came within 30 days since then.
   */
  function changes(items, look, now) {
    const out = new Map();
    if (!look) return out;
    const B_ = B(), today = B_.dayIn(now, B_.homeZone()), then = B_.dayIn(Date.parse(look.at), B_.homeZone());
    for (const item of items) {
      const was = look.items[item.key], is = mark(item);
      let kind = '';
      if (!was) kind = 'new';
      else if (item.type === 'site') kind = is.c > was.c && is.n <= was.n ? 'corrected' : JSON.stringify(is) !== JSON.stringify(was) ? 'changed' : '';
      else if (B_.compare(was, item.r).length) kind = 'changed';
      const date = item.type === 'notice' ? B_.moment(item.r.deadline).day : item.type === 'contract' ? item.r.end : '';
      if (!kind && date && B_.between(today, date) >= 0 && B_.between(today, date) <= 30 && B_.between(then, date) > 30) kind = 'soon';
      if (kind) out.set(item.key, { kind, was: was && item.type !== 'site' ? was : undefined });
    }
    return out;
  }
  /**
   * A look is one visit. Within a few hours the comparison stays with the visit before, so marks don't vanish
   * because the screen was opened twice. The very first look marks nothing.
   */
  function look(scope, items, now) {
    const seen = get('seen'), e = seen.looks[scope], snapshot = () => ({ at: new Date(now).toISOString(), items: Object.fromEntries(items.slice(0, 400).map(i => [i.key, mark(i)])) });
    if (!e) { seen.looks[scope] = { at: snapshot().at, now: snapshot(), before: null }; return { since: '', marks: new Map() }; }
    if (now - Date.parse(e.now.at) > VISIT) e.before = e.now;
    const base = e.before, marks = changes(items, base, now);
    e.now = { ...snapshot(), at: now - Date.parse(e.now.at) > VISIT ? new Date(now).toISOString() : e.now.at };
    e.at = new Date(now).toISOString();
    return { since: base?.at || '', marks };
  }
  function lookedAt(scope, now) { const e = get('seen').looks[scope]; if (e) { e.before = { ...e.now, at: new Date(now).toISOString() }; e.now = e.before; e.at = e.before.at; } }

  /* ---------- the last answers, so that only the very first opening waits ---------- */
  function keepLast(name, question, result) { get('seen').last = { ...get('seen').last, [name]: { question: JSON.stringify(question), result } }; }
  /** The answer to the same question from an earlier visit. It carries its own time. */
  function last(name, question) { const x = get('seen').last?.[name]; return x && x.question === JSON.stringify(question) && x.result?.checkedAt ? x.result : null; }

  /* ---------- watchlist ---------- */
  const keyOf = item => item.key;
  const watched = key => get('watch').items.find(x => x.key === key);
  /** Everything the desk shows of a notice or a contract. A saved one has to look and advise like the one in the list. */
  const KEPT = ['id', 'number', 'agency', 'office', 'branch', 'site', 'level', 'title', 'incumbent', 'scope', 'status', 'open', 'stage', 'posted', 'deadline', 'setAside', 'address', 'city', 'state', 'zip', 'sites', 'start', 'end', 'endWithOptions', 'amount', 'amountWithOptions', 'offers', 'competed', 'solicitation', 'notes', 'successor', 'document', 'match', 'facts', 'versions', 'actions', 'award', 'text', 'copy', 'url', 'source', 'nextStep'];
  /** The day an entry was saved. Marks before it had passed already and don't ask for anything. */
  const savedOn = x => x.added ? B().dayIn(Date.parse(x.added), B().homeZone()) : '';
  function add(item, now) { return watched(item.key) || put(draft(item, now)); }
  function put(x) { if (!watched(x.key)) get('watch').items.push(x); return watched(x.key); }
  /** An entry that is not on the list yet: a bid review begins with it and joins the list with the first thing entered. */
  function draft(item, now) {
    const B_ = B(), r = item.r;
    const x = { id: item.key, key: item.key, type: item.type, record: pick(r, KEPT), added: new Date(now).toISOString(), checked: item.checkedAt || new Date(now).toISOString(), marks: [...B_.MARKS], done: [], review: {}, papers: [], call: '', why: [], note: '' };
    return x;
  }
  function drop(key) { const w = get('watch'); w.items = w.items.filter(x => x.key !== key); }
  const stale = (x, now) => Math.floor((now - Date.parse(x.checked)) / B().DAY) >= STALE;
  /** A fresh search result for a saved record: same ID, or same issuer and number. What moved is kept to show it. */
  function refresh(items, checkedAt) {
    const touched = [];
    for (const x of get('watch').items) {
      const hit = items.find(i => i.type === x.type && (i.key === x.key || B().same(x.record, i.r)));
      if (!hit) continue;
      const diff = B().compare(x.record, hit.r);
      if (diff.length) { x.before = { ...pick(x.record, ['id', 'number', 'agency', 'title', 'incumbent', 'scope', 'status', 'stage', 'deadline', 'setAside', 'address', 'city', 'state', 'sites', 'end', 'endWithOptions']), at: x.checked }; x.changed = checkedAt; if (hit.r.end && hit.r.end !== x.record.end) x.done = []; touched.push({ x, diff }); }
      x.record = pick(hit.r, KEPT);
      x.checked = checkedAt;
    }
    return touched;
  }
  /** The next date an entry asks for: a review mark, or the controlling deadline of a notice. */
  function due(x, now) {
    const B_ = B(), today = B_.dayIn(now, B_.homeZone());
    if (x.type === 'contract') {
      const rows = B_.reviewDates(x.record.end, today, x.marks, x.done, savedOn(x)), hot = rows.filter(r => r.state === 'due'), left = B_.isDay(x.record.end) ? B_.between(today, x.record.end) : -1;
      // In its last 30 days a contract asks for a look even when every mark had passed before it was saved. 0 stands for that look.
      return { rows, left, now: hot.length > 0 || left >= 0 && left <= 30 && !x.done.includes(0), next: hot.at(-1) || rows.find(r => r.state === 'next') || null };
    }
    const c = B_.controlling(x.record, x.review, now);
    if (c.over) return { rows: [], control: c, now: false, next: null, over: c.over };
    return { rows: [], control: c, now: c.eligibility || !!c.next && c.next.left <= 7, next: c.next && { date: c.next.m.day, left: c.next.left, label: c.next.label } };
  }
  return { load, ready, get, save, keepLast, last, look, lookedAt, changes, mark, add, put, draft, savedOn, drop, watched, stale, refresh, due, keyOf, STALE, VISIT, reset: () => { memory.watch = memory.seen = null; } };
})();
