/* The short walkthrough of Reports & bids. It uses the dated records, starts no search, and leaves everything as it was. */
window.DeskTour = (() => {
  'use strict';
  const { esc: e, ic } = V;
  const steps = [
    { mode: 'local', at: '.fdFind', title: 'Find a place', text: 'Type a name, street, ZIP, chain or agency ID. The list is in order of review: what fits, how recent it is, and the size on record.' },
    { mode: 'local', view: 'repeatSanitation', at: '#fdFilters', title: 'Look for repeat sanitation', text: 'These places were cited for the same sanitation topic on two or more dates. Most have no pest code, so a search for pest codes alone would miss them.' },
    { mode: 'local', view: 'repeatSanitation', detail: true, at: '#fdStrip', title: 'Read the evidence', text: 'Each dot is one report. A ring was corrected. Below it you see the latest report with its follow-up, and the source of every entry.' },
    { mode: 'local', view: 'repeatSanitation', detail: true, at: '#fdWalk', title: 'Plan the walk', text: 'Copy the question above, then open the inspection plan. Your notes and checkmarks live there. Write down only what you see yourself.' },
    { mode: 'bids', at: '.fdBidSwitch', title: 'Watch the purchasing window', text: 'Open notices have a confirmed deadline. Contract renewals show who has the work and until when. Save one and you get review dates before the end.' }
  ];
  let run = null;
  const card = i => '<div class="fdTourTop"><span class="num">' + (i + 1) + ' of ' + steps.length + '</span><button type="button" class="icon quiet" data-t="end" aria-label="Close the walkthrough" title="Close">' + ic('X', 17) + '</button></div><div class="fdTourTicks" aria-hidden="true">' + steps.map((_, j) => '<i class="' + (j <= i ? 'on' : '') + '"></i>').join('') + '</div><h2 id="fdTourTitle">' + e(steps[i].title) + '</h2><p>' + e(steps[i].text) + '</p><div class="fdTourFoot"><button type="button" class="quiet" data-t="' + (i ? 'back' : 'end') + '">' + (i ? 'Back' : 'Skip') + '</button><button type="button" class="primary" data-t="' + (i === steps.length - 1 ? 'end' : 'next') + '">' + (i === steps.length - 1 ? 'Done' : 'Next') + '</button></div>';
  function place() {
    if (!run) return;
    const t = run.wrap.querySelector('.fdLit'), c = run.card;
    if (!t) return;
    const r = t.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight, gap = 14;
    let left = Math.min(innerWidth - w - 12, Math.max(12, r.left)), top = r.bottom + gap;
    if (innerWidth > 900 && r.left - w - gap > 12) { left = r.left - w - gap; top = r.top; }
    else if (top + h > innerHeight - 12) top = r.top - h - gap >= 12 ? r.top - h - gap : innerHeight - h - 12;
    c.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(Math.max(12, Math.min(innerHeight - h - 12, top))) + 'px)';
  }
  function go(i) {
    if (!run || i < 0) return;
    if (i >= steps.length) return stop();
    run.i = i; run.show(steps[i]);
    const target = run.wrap.querySelector(steps[i].at) || run.wrap.querySelector('.fdHead');
    target.classList.add('fdLit'); target.scrollIntoView({ block: innerWidth > 900 ? 'nearest' : 'start', behavior: 'instant' });
    if (innerWidth <= 900) scrollBy(0, -76);
    run.card.innerHTML = card(i); place(); requestAnimationFrame(place);
    run.card.querySelector('.primary').focus({ preventScroll: true });
  }
  function stop() {
    if (!run) return;
    const { end, card: c, off } = run;
    run = null; off.abort(); c.remove(); end();
  }
  function start(api) {
    if (run) return;
    const c = document.createElement('div'), off = new AbortController();
    c.className = 'fd fdTour'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-labelledby', 'fdTourTitle');
    document.body.append(c); run = { ...api, card: c, off, i: 0 };
    c.addEventListener('click', ev => { const b = ev.target.closest('[data-t]'); if (!b) return; ev.stopPropagation(); b.dataset.t === 'end' ? stop() : go(run.i + (b.dataset.t === 'next' ? 1 : -1)); }, { signal: off.signal });
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stop(); }
      else if (ev.key === 'ArrowRight' && run.i < steps.length - 1 || ev.key === 'ArrowLeft' && run.i) { ev.preventDefault(); go(run.i + (ev.key === 'ArrowRight' ? 1 : -1)); }
      else if (ev.key === 'Tab') { const all = [...c.querySelectorAll('button')], i = all.indexOf(document.activeElement); ev.preventDefault(); all[(i + (ev.shiftKey ? all.length - 1 : 1)) % all.length].focus(); }
    }, { signal: off.signal, capture: true });
    addEventListener('resize', place, { signal: off.signal }); addEventListener('scroll', place, { signal: off.signal, passive: true });
    go(0);
  }
  return { start, stop, steps, running: () => !!run };
})();
