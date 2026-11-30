// Project calendar: day / week / month. Static data from data/calendar.json.
(function () {
  const $ = id => document.getElementById(id);
  // ---- header + menu (same as site) ----
  const sheet = $('sheet'), mb = $('menuBtn');
  const open = v => { sheet.classList.toggle('open', v); mb.setAttribute('aria-expanded', v); document.body.style.overflow = v ? 'hidden' : ''; };
  mb.addEventListener('click', () => open(true)); $('menuClose').addEventListener('click', () => open(false));

  // ---- dates (local, ISO yyyy-mm-dd strings) ----
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const startOfWeek = d => addDays(d, -d.getDay()); // Sunday
  const TODAY = iso(new Date());
  const fmt = (d, o) => d.toLocaleDateString('en-GB', o);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- state ----
  const TYPES = [['stage', 'Stages'], ['milestone', 'Milestones'], ['meeting', 'Meetings'], ['action', 'Actions']];
  const PARTIES = ['GCC', 'AICHT', 'Studio Five', 'Operator (Jaz)'];
  const st = { view: innerWidth < 700 ? 'day' : 'week', date: TODAY, types: new Set(TYPES.map(t => t[0])), parties: new Set(PARTIES) };
  const m = location.hash.match(/^#(day|week|month)\/(\d{4}-\d{2}-\d{2})$/);
  if (m) { st.view = m[1]; st.date = m[2]; }

  let EV = [];
  const isLate = e => e.type === 'action' && e.date < TODAY && e.status !== 'Done';
  const visible = e => st.types.has(e.type) && (e.type !== 'action' || st.parties.has(e.party));
  const onDay = d => EV.filter(e => e.date === d && visible(e));
  const stagesOn = d => EV.filter(e => e.type === 'stage' && st.types.has('stage') && e.start <= d && e.end >= d);
  const mk = e => `<span class="mk ${e.type}${e.prio === 'P1' ? ' p1' : ''}${isLate(e) ? ' late' : ''}"></span>`;
  const typeName = e => e.type === 'action' ? 'Action' : e.type[0].toUpperCase() + e.type.slice(1);

  // ---- filters ----
  function renderFilters() {
    $('filters').innerHTML =
      `<div class="grp">${TYPES.map(([k, l]) => `<button class="chip" data-t="${k}" aria-pressed="${st.types.has(k)}"><span class="mk ${k}"></span>${l}</button>`).join('')}</div>` +
      `<div class="grp">${PARTIES.map(p => `<button class="chip" data-p="${esc(p)}" aria-pressed="${st.parties.has(p)}">${esc(p.replace(' (Jaz)', ''))}</button>`).join('')}</div>`;
    $('filters').querySelectorAll('.chip').forEach(b => b.onclick = () => {
      const t = b.dataset.t, p = b.dataset.p, set = t ? st.types : st.parties, k = t || p;
      set.has(k) ? set.delete(k) : set.add(k); render();
    });
  }

  // ---- views ----
  function evItem(e) {
    const meta = [];
    if (e.type === 'action') {
      meta.push(`<b>${esc(e.id)}</b>`, esc(e.party), e.owner && e.owner !== e.party ? `Owner: ${esc(e.owner)}` : '', esc(e.status), e.prio === 'P1' ? 'High priority' : '');
      if (isLate(e)) meta.push(`<span class="due">Due ${fmt(parse(e.date), { day: 'numeric', month: 'short' })} · overdue</span>`);
      if (e.waiting) meta.push(`Waiting: ${esc(e.waiting)}`);
    } else { meta.push(typeName(e), esc(e.source || '')); }
    if (e.ref) meta.push(`Ref: ${esc(e.ref)}`);
    return `<li class="ev${isLate(e) ? ' late' : ''}${e.prio === 'P1' ? ' p1' : ''}">${mk(e)}<span class="t">${esc(e.title)}</span><span class="meta">${meta.filter(Boolean).map(x => `<span>${x}</span>`).join('')}</span></li>`;
  }
  function stageList(d) {
    const s = stagesOn(d);
    if (!s.length) return '';
    return `<div class="blk"><span class="label">Stages in progress</span><ul class="stages">${s.map(x => {
      const a = parse(x.start), b = parse(x.end), t = parse(d), p = Math.max(0, Math.min(1, (t - a) / Math.max(1, b - a)));
      return `<li><b>${esc(x.title)}</b><span class="small">${esc(x.source)} · ${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}</span><span class="bar"><i style="width:${(p * 100).toFixed(1)}%"></i></span></li>`;
    }).join('')}</ul></div>`;
  }
  function dayView() {
    const d = parse(st.date), list = onDay(st.date).filter(e => e.type !== 'stage');
    const late = st.date === TODAY && st.types.has('action') ? EV.filter(e => isLate(e) && st.parties.has(e.party)) : [];
    $('title').textContent = fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    let h = `<div class="day-h"><span class="n">${d.getDate()}</span><span class="w">${fmt(d, { weekday: 'long' })}<br><span class="small" style="font-family:var(--sans)">${fmt(d, { month: 'long', year: 'numeric' })}</span></span>${st.date === TODAY ? '<span class="tag">Today</span>' : ''}</div>`;
    h += `<div class="blk"><span class="label">This day</span>${list.length ? `<ul class="evs">${list.map(evItem).join('')}</ul>` : '<div class="empty">Nothing scheduled for this day.</div>'}</div>`;
    if (late.length) h += `<div class="blk"><span class="label">Overdue actions · ${late.length}</span><ul class="evs">${late.map(evItem).join('')}</ul></div>`;
    h += stageList(st.date);
    return h;
  }
  function weekView() {
    const s = startOfWeek(parse(st.date)), e = addDays(s, 6);
    $('title').textContent = `${fmt(s, { day: 'numeric', month: 'short' })} – ${fmt(e, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const stg = [...new Map(Array.from({ length: 7 }, (_, i) => stagesOn(iso(addDays(s, i)))).flat().map(x => [x.title + x.source, x])).values()];
    let h = stg.length ? `<div class="wk-stages">${stg.map(x => `<span><span class="mk stage"></span>${esc(x.title)} <span class="small">(${x.source === 'GCC master schedule' ? 'GCC' : 'Studio Five'})</span></span>`).join('')}</div>` : '';
    h += '<div class="wk">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(s, i), k = iso(d), it = onDay(k).filter(x => x.type !== 'stage');
      const wkend = d.getDay() === 5 || d.getDay() === 6;
      h += `<div class="col${k === TODAY ? ' today' : ''}" data-d="${k}" style="${wkend ? 'background:var(--soft)' : ''}"><div class="dh"><span class="n">${d.getDate()}</span><span class="w">${fmt(d, { weekday: 'short' })}</span></div>` +
        (it.length ? it.slice(0, 6).map(x => `<div class="it${isLate(x) ? ' late' : ''}">${mk(x)}<span>${esc(x.title.length > 80 ? x.title.slice(0, 78) + '…' : x.title)}</span></div>`).join('') + (it.length > 6 ? `<div class="more2">+ ${it.length - 6} more</div>` : '') : '<div class="none">—</div>') + '</div>';
    }
    return h + '</div>';
  }
  function monthView() {
    const d = parse(st.date), first = new Date(d.getFullYear(), d.getMonth(), 1), s = startOfWeek(first);
    $('title').textContent = fmt(first, { month: 'long', year: 'numeric' });
    let h = '<div class="mo">' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(w => `<div class="wd">${w}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const c = addDays(s, i), k = iso(c), it = onDay(k).filter(x => x.type !== 'stage'), out = c.getMonth() !== d.getMonth();
      if (i >= 35 && out && c.getDay() === 0) break;
      const wk = (c.getDay() === 5 || c.getDay() === 6) && !out;
      h += `<div class="c${out ? ' out' : ''}${k === TODAY ? ' today' : ''}" data-d="${k}" style="${wk ? 'background:#fbfaf8' : ''}"><span class="n">${c.getDate()}</span>` +
        `<span class="lines">${it.slice(0, 3).map(x => `<span>${mk(x)}${esc(x.title)}</span>`).join('')}${it.length > 3 ? `<em>+${it.length - 3} more</em>` : ''}</span>` +
        `<span class="dots">${it.slice(0, 6).map(mk).join('')}</span>${stagesOn(k).length ? '<span class="stg on"></span>' : ''}</div>`;
    }
    return h + '</div>';
  }

  function render() {
    location.replace(`#${st.view}/${st.date}`);
    document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === st.view));
    renderFilters();
    $('view').innerHTML = st.view === 'day' ? dayView() : st.view === 'week' ? weekView() : monthView();
    $('view').querySelectorAll('[data-d]').forEach(c => c.onclick = () => { st.date = c.dataset.d; st.view = 'day'; render(); scrollTo({ top: 0 }); });
  }
  const step = n => {
    const d = parse(st.date);
    st.date = iso(st.view === 'day' ? addDays(d, n) : st.view === 'week' ? addDays(d, 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1));
    render();
  };
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
  $('today').onclick = () => { st.date = TODAY; render(); };
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { st.view = b.dataset.v; render(); });
  addEventListener('keydown', e => { if (e.target.closest('input,textarea')) return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); if (e.key === 't') $('today').click(); });

  fetch('data/calendar.json').then(r => r.json()).then(d => {
    EV = d.events;
    $('note').textContent = `${EV.length} entries · data updated ${fmt(parse(d.generated), { day: 'numeric', month: 'long', year: 'numeric' })}. Use ← → to move, T for today.`;
    render();
  }).catch(() => { $('view').innerHTML = '<div class="empty">The calendar data could not be loaded.</div>'; });
})();
