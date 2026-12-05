// Technical · MEP & Electrical. The building services of the project as one environment: a system
// diagram (every system a line of equal weight into the places it serves), a layer manager on the
// master plan and the satellite image, and a sheet for each system with its record: status in the
// record's own words, items and figures with sources, studies side by side, cost, open points with
// live lateness, drawings that exist and drawings not issued yet, and the linked records.
//
// Routes: #/technical            the systems and the places they serve
//         #/technical/<system>   the system sheet
//         #/technical/<system>/<item>   the sheet, focused on one item
// Data: world/data/technical.json (authored from the record), project.json (registers, live dates).
import { h, set, icon, img, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { badge, credit, PROVENANCE } from '../core/labels.js';
import { fmtDate, statusTone, today, toDate, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityRow, entityTitle, collectionLabel } from '../core/entity.js';
import { pickSrc } from '../engine/stage.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const LEVELS = { zoneb: { asset: 'plan-masterplan', tab: 'Master plan', title: 'Zone B · Studio Five master plan Rev 01' }, site: { asset: 'sat-layout', tab: 'Site', title: 'The site from above' } };
const PARTY = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator' };
const svg = (tag, attrs = {}) => { const el = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v); return el; };
const phone = () => matchMedia('(max-width: 819px)').matches;
const DAY = 864e5;

/* ---------- small vocabulary ---------- */
const na = (t = DATA_REQUIRED) => h('span.na', t);
const src = t => (t ? h('p.src', t) : null);
const status = t => (t ? h('span.status.wrap-ok.status--' + statusTone(t), String(t)) : null);
const val = v => (v == null || v === '' || v === DATA_REQUIRED ? na() : v === NOT_AVAILABLE ? na(NOT_AVAILABLE) : String(v));
const fmtM = v => (v == null ? null : (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 }) + 'M');
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtM(Math.abs(v));

/** Live lateness of a register row (formulas of SCHEMA.md, computed from today). */
function live(e) {
  if (!e) return null;
  const t = today();
  if (e._coll === 'actions') {
    const days = e.dueISO ? Math.max(0, Math.round((t - toDate(e.dueISO)) / DAY)) : 0;
    const late = days > 0 || !!e.forcedLate;
    return { open: true, late, due: late ? (days ? `${days} d late` : 'Overdue') : (e.dueText || (e.dueISO ? fmtDate(e.dueISO, 'short') : '')), status: e.status, who: PARTY[e.partyCode] || e.party, title: e.shortTitle || e.task, id: e.id };
  }
  if (e._coll === 'clientActions') {
    const late = e.status === 'Open' && !!e.dueISO && toDate(e.dueISO) < t;
    return { open: !/Delivered|Decided|Closed/.test(e.status), late, due: e.dueISO ? fmtDate(e.dueISO, 'short') : '', status: late ? 'Overdue' : e.status, who: e.owner, title: e.item, id: e.source };
  }
  if (e._coll === 'forwardingCheck') return { open: /Not yet|Partly/.test(e.status), late: false, due: e.dateISO ? 'Received ' + fmtDate(e.dateISO, 'short') : '', status: e.status, who: PARTY[e.fromCode] || e.from, title: e.item, id: 'Input' };
  if (e._coll === 'risks') return { open: e.status === 'Open', late: false, due: `Score ${e.score}`, status: `${e.rating} · ${e.status}`, who: e.owner, title: e.risk, id: e.id };
  return { open: true, late: false, due: '', status: '', who: '', title: entityTitle(e._ref), id: e.id };
}

/** Cost line: GCC vs Studio Five with the variance computed from the two figures (SCHEMA.md rule). */
function variance(c) {
  if (c.gccEGP == null || c.sfEGP == null) return { v: null, pct: null, status: 'Not comparable' };
  const v = c.sfEGP - c.gccEGP, pct = v / c.gccEGP * 100, a = Math.abs(pct);
  return { v, pct, status: a <= 10 ? 'Within ±10%' : a <= 25 ? 'Review' : 'Reconcile' };
}

export default {
  id: 'technical', css: ['world/css/technical.css'], theme: 'light', immersive: false,
  title: r => { const s = r?.params?.system; return s ? (TECH?.systems.find(x => x.id === s)?.name || 'System') + ' · Technical' : 'Technical · MEP & Electrical'; },

  async mount(root, route, app) {
    app.setAudioZone('technical');
    const [T] = await Promise.all([data.loadOptional('technical', null), data.project().catch(() => null)]);
    TECH = T;
    if (!T || !Array.isArray(T.systems)) {
      set(root, h('section.page-msg', h('span.kicker', 'Technical · MEP & Electrical'), h('h1', NOT_AVAILABLE),
        h('p', 'The building services data could not be loaded. The rest of the project world is intact.'), h('a.btn', { href: app.href('map') }, 'Back to the Master Plan')));
      app.setCrumbs([{ label: 'Technical' }]);
      return {};
    }
    const sysById = Object.fromEntries(T.systems.map(s => [s.id, s]));
    const placeById = Object.fromEntries((T.places || []).map(p => [p.id, p]));
    const areaHref = p => { const a = data.area(p?.area); return app.href(a?.route ? a.route : 'area/' + (p?.area || '')); };
    const areaName = p => data.area(p?.area)?.name || p?.label || '';
    const ent = ref => data.entity(ref);
    let cleanups = [], current = '';

    function show({ params }) {
      const key = (params.system || '') + '/' + (params.item || '');
      const sys = params.system ? sysById[params.system] : null;
      const sameSheet = current.split('/')[0] === (params.system || '') && current !== '' && sys;
      if (sameSheet) { current = key; focusItem(sys, params.item); crumbsFor(sys, params.item); return; }
      cleanups.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); cleanups = [];
      current = key;
      if (params.system && !sys) { renderMissing(params.system); return; }
      if (sys) renderSystem(sys, params.item); else renderOverview();
      if (!params.item) scrollTo(0, 0);
    }

    function crumbsFor(sys, itemId) {
      if (!sys) return app.setCrumbs([{ label: 'Technical · MEP & Electrical' }]);
      const it = itemId && (sys.items || []).find(i => i.id === itemId);
      app.setCrumbs([{ label: 'Technical', href: app.href('technical') }, { label: sys.name, href: it ? app.href('technical/' + sys.id) : null }, it ? { label: it.name } : null].filter(Boolean));
      document.title = `${it ? it.name + ' · ' : ''}${sys.name} · Technical · JAZ Grand Marsa`;
    }

    function renderMissing(id) {
      app.setCrumbs([{ label: 'Technical', href: app.href('technical') }, { label: 'Not on record' }]);
      set(root, h('section.page-msg', h('span.kicker', 'Technical · MEP & Electrical'), h('h1', 'This system is not on record'),
        h('p', `There is no system "${id}" in the building services record.`), h('a.btn', { href: app.href('technical') }, 'All systems')));
    }

    /* =====================================================================  OVERVIEW  */
    function renderOverview() {
      crumbsFor(null);
      const openRefs = uniq(T.systems.flatMap(s => (s.openPoints || []).map(o => o.ref).filter(Boolean)));
      const openLive = openRefs.map(r => live(ent(r))).filter(x => x && x.open);
      const lateN = openLive.filter(x => x.late).length;
      const lines = uniq(T.systems.flatMap(s => (s.cost || []).map(c => c.ref))).map(ent).filter(Boolean);
      const both = lines.filter(c => c.gccEGP != null && c.sfEGP != null);
      const g = both.reduce((a, c) => a + c.gccEGP, 0), sf = both.reduce((a, c) => a + c.sfEGP, 0);
      const pct = g ? (sf - g) / g * 100 : null;
      const demand = sysById.electrical?.chain?.total;
      const awaitedLate = (T.awaited || []).map(a => live(ent(a.ref))).filter(x => x && x.late).length;

      const head = h('header.tech-head.wrap',
        h('span.kicker', 'Technical · MEP & Electrical'),
        h('h1.h1', 'Building services'),
        h('p.lead', 'The engineering of the project as the record holds it: which systems are decided, which are still under study, and where each one serves, from the guest rooms to the staff complex.'),
        h('p.tech-checked', T.checked),
        h('div.tech-head-act',
          h('a.btn.btn--sm', { href: app.href('map/site', { area: 'utilities' }) }, icon('map', 14), 'The infrastructure layer on the map'),
          h('button.btn.btn--sm.btn--quiet', { type: 'button', onclick: () => app.openEntity('area:utilities') }, 'Project control')));

      const kp = h('div.wrap', h('div.facts.tech-kpis',
        kpi(openLive.length, 'Open points', lateN ? `${lateN} past their due date today` : 'None past due today', lateN ? 'alert' : ''),
        kpi(`${(T.received || []).length} · ${(T.awaited || []).length}`, 'Studies received · awaited', `Received 29 Nov, not yet reviewed by GCC${awaitedLate ? ` · ${awaitedLate} awaited items past due` : ''}`),
        kpi(pct == null ? null : (pct > 0 ? '+' : '−') + Math.abs(Math.round(pct)) + '%', 'MEP cost, Studio Five vs GCC', pct == null ? '' : `EGP ${fmtM(sf)} vs ${fmtM(g)}, lines priced by both`),
        kpi(demand?.value || null, 'Staff complex demand load', 'Studio Five BODR Rev 01, not yet reviewed')));

      // the system diagram and the plan inset with the layer manager
      const card = h('div.tech-card', { 'aria-live': 'polite' });
      const inset = planInset({ systems: T.systems.map(s => s.id), manager: true, onPick: pickPlace });
      const dia = diagram({ onSystem: selectSystem, onPlace: pickPlace });
      const diaSec = h('section.tech-sec.wrap', { id: 'tech-systems' },
        secHead('Systems and the places they serve', 'Every system is drawn as a line of equal weight into each place the record says it serves. Select a system to light its lines and its layer on the plan; select a place to see what each system does there.'),
        h('div.tech-dia-grid', h('div.tech-dia-col', dia.el, card), h('aside.tech-inset-col', inset.el)));

      let selSys = null;
      function selectSystem(id) {
        selSys = selSys === id ? null : id;
        dia.select(selSys); inset.only(selSys);
        drawCard(selSys ? { sys: sysById[selSys] } : null);
      }
      function pickPlace(placeId, fromInset) {
        const id = fromInset ? placeId : (dia.current() === placeId ? null : placeId);
        if (id) selSys = null;
        dia.place(id); inset.highlight(id);
        drawCard(id ? { place: placeById[id], systems: fromInset ? inset.active() : null } : (selSys ? { sys: sysById[selSys] } : null));
        if (fromInset && phone()) card.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
      }
      function drawCard(sel) {
        if (!sel) { set(card, h('p.tech-card-hint', 'Select a system or a place.')); return; }
        if (sel.sys) {
          const s = sel.sys, n = (s.openPoints || []).map(o => o.ref && live(ent(o.ref))).filter(x => x && x.open);
          set(card,
            h('div.tech-card-head', h('span.tech-swatch', { style: { background: s.colour } }), h('div', h('span.kicker', s.group + (s.short && s.short !== s.name ? ' · ' + s.short : '')), h('h3', s.name))),
            h('p.tech-card-status', status(s.status?.label), h('span', s.status?.text)), src(s.status?.src),
            h('ul.tech-card-list', (s.serves || []).map(sv => h('li', h('a', { href: areaHref(placeById[sv.place]) }, placeById[sv.place]?.label || sv.place, icon('arrow', 13)), h('p', sv.what)))),
            h('div.tech-card-act', h('a.btn.btn--sm.btn--solid', { href: app.href('technical/' + s.id) }, 'Open the system sheet', icon('arrow', 14)),
              n.length ? h('span.small', `${n.length} open point${n.length > 1 ? 's' : ''}${n.filter(x => x.late).length ? ` · ${n.filter(x => x.late).length} late` : ''}`) : null));
          return;
        }
        const p = sel.place, list = T.systems.filter(s => (!sel.systems || sel.systems.includes(s.id)) && (s.serves || []).some(v => v.place === p.id));
        set(card,
          h('div.tech-card-head', h('span.tech-swatch.tech-swatch--place'), h('div', h('span.kicker', (T.blocks || []).find(b => b.id === p.block)?.name || ''), h('h3', p.label))),
          p.note ? h('p.small', p.note) : null,
          list.length ? h('ul.tech-card-list', list.map(s => { const sv = s.serves.find(v => v.place === p.id);
            return h('li', h('a', { href: app.href('technical/' + s.id) }, h('i.tech-dot', { style: { background: s.colour } }), s.name, icon('arrow', 13)), h('p', sv.what), src(sv.src)); }))
            : h('p.small', 'No system on the active layers serves this place.'),
          h('div.tech-card-act', h('a.btn.btn--sm.btn--solid', { href: areaHref(p) }, (p.area === 'utilities' ? 'Open ' : 'Go to ') + areaName(p), icon('arrow', 14))));
      }
      drawCard(null);

      // schedule of systems (the register of this module)
      const sched = h('section.tech-sec.wrap', { id: 'tech-schedule' }, secHead('Schedule of systems', 'One line per system. The status is the record’s own wording; open points and lateness are worked out today from the due dates.'),
        h('div.reg-scroll', h('table.reg.tech-sched',
          h('thead', h('tr', h('th', 'System'), h('th', 'Status on record'), h('th', 'Serves'), h('th.r', 'Open points'), h('th.r', 'Cost lines'))),
          h('tbody', groupsOf().flatMap(([gid, gname, list]) => [
            h('tr.tech-sched-g', h('td', { colspan: 5 }, h('span.kicker', gname))),
            ...list.map(s => { const op = (s.openPoints || []).map(o => o.ref && live(ent(o.ref))).filter(x => x && x.open); const lt = op.filter(x => x.late).length;
              return h('tr', { tabindex: '0', dataset: { sys: s.id }, onclick: () => app.go('technical/' + s.id), onkeydown: e => { if (e.key === 'Enter') app.go('technical/' + s.id); } },
                h('td', h('span.tech-sched-n', h('i.tech-dot', { style: { background: s.colour } }), h('b', s.name))),
                h('td', status(s.status?.label)),
                h('td.tech-sched-serves', uniq((s.serves || []).map(v => placeById[v.place]?.label)).join(' · ')),
                h('td.r', op.length ? String(op.length) : '–', lt ? h('span.tech-late', ` · ${lt} late`) : null),
                h('td.r', (s.cost || []).length ? String(s.cost.length) : '–')); }),
          ])))));

      // studies received and awaited
      const studies = h('section.tech-sec.wrap', { id: 'tech-studies' }, secHead('Studies', 'What Studio Five has sent for the building services, and what it still owes.'),
        h('div.cols-2',
          h('div', h('h3.tech-sub', 'Received 29 Nov 2026 · not yet reviewed'),
            h('ul.tech-rows', (T.received || []).map(r => h('li', h('a', { href: app.href('technical/' + r.system), onclick: () => { pendingStudy = r.study; } },
              h('span.tech-rows-t', r.title), h('span.small', fmtDate(r.date)), icon('arrow', 14)), src(r.src))))),
          h('div', h('h3.tech-sub', 'Awaited from Studio Five'),
            h('ul.tech-rows', (T.awaited || []).map(a => { const L = live(ent(a.ref));
              return h('li', h('button', { type: 'button', onclick: () => app.openEntity(a.ref) }, h('span.tech-rows-t', a.title),
                L ? h('span', { class: 'small' + (L.late ? ' tech-late' : '') }, L.due) : null, icon('arrow', 14))); })))));

      const drw = drawingsSection(null);
      const req = (T.dataRequired || []).length ? h('section.tech-sec.wrap', { id: 'tech-required' }, secHead('Data required', 'Facts someone must still supply before these sheets can be complete.'),
        h('ul.tech-req', T.dataRequired.map(t => h('li', t)))) : null;
      const foot = footer(null);
      const band = h('nav.tech-band.wrap', { 'aria-label': 'On this page' }, h('div.tabs.tech-band-in',
        [['systems', 'Systems'], ['schedule', 'Schedule'], ['studies', 'Studies'], ['drawings', 'Drawings'], req ? ['required', 'Data required'] : null].filter(Boolean)
          .map(([id, label]) => h('button', { type: 'button', onclick: () => root.querySelector('#tech-' + id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }) }, label)),
        h('a.tech-band-map', { href: app.href('map/site', { area: 'utilities' }) }, 'On the map')));
      set(root, h('div.tech', head, kp, band, diaSec, sched, studies, drw, req, foot));
      requestAnimationFrame(() => dia.layout());
      cleanups.push(dia.destroy);
    }

    function kpi(value, label, note, tone = '') {
      return h('div', { class: tone ? 'tech-kpi--' + tone : '' }, h('b.num', value == null || value === '' ? na() : String(value)), h('span.kicker', label), note ? h('span.small', note) : null);
    }
    function secHead(title, note) { return h('div.tech-sec-head', h('h2.h3', title), note ? h('p.small', note) : null); }
    function groupsOf() { return (T.groups || []).map(g => [g.id, g.name, T.systems.filter(s => s.group === g.id)]).filter(x => x[2].length); }

    /* ---------- the system diagram ---------- */
    function diagram({ onSystem, onPlace }) {
      const lineSvg = svg('svg', { class: 'tech-dia-lines', 'aria-hidden': 'true' });
      const sysCol = h('div.tech-dia-sys', { role: 'group', 'aria-label': 'Systems' },
        groupsOf().map(([gid, gname, list]) => h('div.tech-dia-group', h('span.kicker', gname),
          list.map(s => h('button.tech-sys', { type: 'button', dataset: { sys: s.id }, 'aria-pressed': 'false', style: '--c:' + s.colour,
            onclick: () => (phone() ? app.go('technical/' + s.id) : onSystem(s.id)),
            onmouseenter: () => preview(s.id, true), onmouseleave: () => preview(s.id, false) },
            h('i.tech-sys-tick'), h('span.tech-sys-n', s.name), h('span.tech-sys-st', s.status?.label || ''),
            h('span.tech-sys-serves', uniq((s.serves || []).map(v => placeById[v.place]?.label)).join(' · ')), h('span.tech-sys-go', icon('arrow', 14)))))));
      const placeCol = h('div.tech-dia-places', { role: 'group', 'aria-label': 'Places' },
        (T.blocks || []).map(b => h('div.tech-block', { dataset: { block: b.id } },
          h('div.tech-block-head', h('span.kicker', b.kicker), h('b', b.name), h('span.small', b.note)),
          (T.places || []).filter(p => p.block === b.id).map(p => h('button.tech-node', { type: 'button', dataset: { place: p.id }, 'aria-pressed': 'false', onclick: () => onPlace(p.id) },
            h('span.tech-node-n', p.label), h('span.tech-node-c', String(T.systems.filter(s => (s.serves || []).some(v => v.place === p.id)).length)))))));
      const el = h('div.tech-dia', lineSvg, sysCol, h('div.tech-dia-gap'), placeCol);
      const paths = [];
      function layout() {
        set(lineSvg); paths.length = 0;
        if (!el.isConnected || getComputedStyle(lineSvg).display === 'none') return;
        const R = el.getBoundingClientRect(); lineSvg.setAttribute('viewBox', `0 0 ${R.width} ${R.height}`); lineSvg.setAttribute('width', R.width); lineSvg.setAttribute('height', R.height);
        for (const s of T.systems) {
          const b = sysCol.querySelector(`[data-sys="${s.id}"]`); if (!b) continue;
          const r1 = b.getBoundingClientRect(), x1 = r1.right - R.left, y1 = r1.top + r1.height / 2 - R.top;
          for (const pid of uniq((s.serves || []).map(v => v.place))) {
            const n = placeCol.querySelector(`[data-place="${pid}"]`); if (!n) continue;
            const r2 = n.getBoundingClientRect(), x2 = r2.left - R.left, y2 = r2.top + r2.height / 2 - R.top, dx = Math.max(30, (x2 - x1) * 0.5);
            const p = svg('path', { d: `M${x1.toFixed(1)},${y1.toFixed(1)} C${(x1 + dx).toFixed(1)},${y1.toFixed(1)} ${(x2 - dx).toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`, class: 'tech-line' }); p.style.setProperty('--c', s.colour);
            p.dataset.sys = s.id; p.dataset.place = pid; lineSvg.append(p); paths.push(p);
          }
        }
        paint();
      }
      let sel = null, pl = null, hov = null;
      function paint() {
        const sysOn = hov || sel;
        el.classList.toggle('has-sel', !!(sysOn || pl));
        for (const p of paths) p.classList.toggle('on', sysOn ? p.dataset.sys === sysOn : pl ? p.dataset.place === pl : false);
        const served = sysOn ? new Set((sysById[sysOn].serves || []).map(v => v.place)) : null;
        const serving = pl ? new Set(T.systems.filter(s => (s.serves || []).some(v => v.place === pl)).map(s => s.id)) : null;
        sysCol.querySelectorAll('.tech-sys').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.sys === sel)); b.classList.toggle('lit', sysOn ? b.dataset.sys === sysOn : !!serving?.has(b.dataset.sys)); });
        placeCol.querySelectorAll('.tech-node').forEach(n => { n.setAttribute('aria-pressed', String(n.dataset.place === pl)); n.classList.toggle('lit', served ? served.has(n.dataset.place) : n.dataset.place === pl); });
      }
      function preview(id, on) { if (phone()) return; hov = on ? id : null; paint(); }
      const ro = new ResizeObserver(() => layout()); ro.observe(el);
      document.fonts?.ready?.then(() => layout());
      return { el, layout, current: () => pl, select(id) { sel = id; pl = null; paint(); }, place(id) { pl = id || null; if (pl) sel = null; paint(); }, destroy() { ro.disconnect(); } };
    }

    /* ---------- the plan inset and the layer manager ---------- */
    function planInset({ systems, manager = false, onPick = null, fixedLevel = null }) {
      const layersOf = (lvl, ids) => (T.layers || []).filter(l => l.level === lvl && ids.includes(l.system));
      const levelsWith = ids => Object.keys(LEVELS).filter(lv => layersOf(lv, ids).length);
      const avail = levelsWith(systems);
      let level = fixedLevel || (avail.includes('zoneb') ? 'zoneb' : avail[0] || 'zoneb');
      let active = new Set(systems.filter(id => layersOf(level, [id]).length)), hi = null;
      const fig = h('figure.tech-plan');
      const chips = h('div.tech-chips', { role: 'group', 'aria-label': 'Layers' });
      const legend = h('ul.tech-legend');
      const seg = avail.length > 1 ? h('div.seg.tech-levels', { role: 'group', 'aria-label': 'Drawing' }, avail.map(lv => h('button', { type: 'button', dataset: { lv }, 'aria-pressed': String(lv === level), onclick: () => setLevel(lv) }, LEVELS[lv].tab))) : null;
      const capt = h('figcaption.tech-plan-cap');
      const el = h('div.tech-inset', h('div.tech-inset-head', h('span.kicker', manager ? 'Layer manager' : 'Where it serves'), seg), fig, capt, manager ? chips : null, legend);

      function setLevel(lv) {
        if (lv === level) return; level = lv;
        if (manager) { const sel = [...active]; active = new Set((sel.length === 1 ? sel : systems).filter(id => layersOf(level, [id]).length)); if (!active.size) active = new Set(systems.filter(id => layersOf(level, [id]).length)); }
        else active = new Set(systems.filter(id => layersOf(level, [id]).length));
        seg?.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lv === level)));
        draw();
      }
      function draw() {
        const a = data.asset(LEVELS[level].asset);
        const over = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'tech-plan-svg' });
        const pts = h('div.tech-plan-pts');
        const marks = new Map();
        const zones = new Map();
        for (const l of layersOf(level, [...active])) {
          const s = sysById[l.system]; if (!s) continue;
          for (const sh of l.shapes || []) {
            if (sh.kind === 'zone') {
              for (const poly of sh.polygons || (sh.points ? [sh.points] : [])) {
                const key = poly.map(p => p.join(',')).join(' ');
                const z = zones.get(key) || { key, place: sh.place, label: sh.label, outline: !!sh.outline, sys: [] };
                if (!z.sys.includes(s)) z.sys.push(s); zones.set(key, z);
              }
            } else {
              for (const [x, y] of sh.points || []) {
                const key = `${x},${y},${sh.label}`; const m = marks.get(key) || { x, y, label: sh.label, place: sh.place, kind: sh.kind, dir: sh.dir, sys: [] };
                if (!m.sys.includes(s)) m.sys.push(s); marks.set(key, m);
              }
            }
          }
        }
        let shared = false;
        for (const z of zones.values()) {
          const one = z.sys.length === 1, colour = one ? z.sys[0].colour : 'var(--ink)', names = z.sys.map(x => x.name).join(', ');
          if (!one) shared = true;
          const pg = svg('polygon', { points: z.key, class: 'tech-zone' + (one ? '' : ' tech-zone--shared') + (z.outline ? ' tech-zone--outline' : ''), fill: colour, stroke: colour, 'vector-effect': 'non-scaling-stroke', tabindex: '0', role: 'button', 'aria-label': `${z.label}: ${names}` });
          pg.dataset.place = z.place;
          const t = svg('title'); t.textContent = `${z.label} \u00b7 ${names}`; pg.append(t);
          pg.addEventListener('click', () => pick(z.place)); pg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(z.place); } });
          over.append(pg);
        }
        for (const m of marks.values()) {
          const names = m.sys.map(s => s.name).join(', ');
          pts.append(h('button', { type: 'button', class: 'tech-pt' + (m.kind === 'edge' ? ' tech-pt--edge' : ''), dataset: { place: m.place }, style: { left: m.x + '%', top: m.y + '%' }, title: `${m.label} · ${names}`, 'aria-label': `${m.label}: ${names}`, onclick: () => pick(m.place) },
            m.kind === 'edge' ? h('span.tech-pt-edge', h('i', '↖'), h('span', m.label)) : h('span.tech-pt-dots', m.sys.map(s => h('i', { style: { background: s.colour } })))));
        }
        const image = a ? img(pickSrc(a, 900), a.title || LEVELS[level].title, { class: 'tech-plan-img', loading: 'eager' }) : h('div.img-missing', h('span', NOT_AVAILABLE));
        set(fig, h('div.tech-plan-box', { style: a ? { aspectRatio: `${a.w} / ${a.h}` } : null }, image, over, pts), a ? badge(a, { compact: true }) : null);
        fig.dataset.level = level;
        set(capt, h('span.tech-plan-schem', h('i'), (PROVENANCE['gcc-diagram'] ? 'Schematic overlay' : '') + ' · where the system serves, from the record, not a design drawing'),
          a ? h('span.tech-plan-credit', [LEVELS[level].title, credit(a)].filter(Boolean).join(' · ')) : null);
        const onLevel = systems.filter(id => layersOf(level, [id]).length);
        if (manager) set(chips,
          h('button.chip.tech-chip-all', { type: 'button', onclick: () => { active = new Set(active.size === onLevel.length ? [] : onLevel); draw(); } }, active.size === onLevel.length ? 'Clear all' : 'Show all'),
          onLevel.map(id => { const s = sysById[id]; return h('button.chip.tech-chip', { type: 'button', 'aria-pressed': String(active.has(id)), style: '--c:' + s.colour, onclick: () => { active.has(id) ? active.delete(id) : active.add(id); draw(); } }, h('i'), s.short || s.name); }));
        set(legend, [...active].filter(id => layersOf(level, [id]).length).map(id => { const s = sysById[id]; return h('li', h('i', { style: { background: s.colour } }), s.name); }),
          shared ? h('li.tech-legend-shared', h('i'), 'Served by several of the systems shown') : null,
          !active.size ? h('li.small', 'No layer shown. Choose one or more systems above.') : null);
        mark();
      }
      function mark() {
        el.querySelectorAll('.tech-zone,.tech-pt').forEach(n => { n.classList.toggle('is-hi', !!hi && n.dataset.place === hi); n.classList.toggle('is-dim', !!hi && n.dataset.place !== hi); });
      }
      function pick(place) { hi = hi === place ? null : place; mark(); onPick?.(hi, true); }
      draw();
      return {
        el,
        active: () => [...active],
        only(id) { const want = id ? [id] : systems; const lv = id && !layersOf(level, [id]).length ? levelsWith([id])[0] : null; if (lv) { level = lv; seg?.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lv === level))); } active = new Set(want.filter(x => layersOf(level, [x]).length)); hi = null; draw(); },
        highlight(place) { hi = place || null; mark(); },
      };
    }

    /* =====================================================================  SYSTEM SHEET  */
    let pendingStudy = null;
    function renderSystem(s, itemId) {
      crumbsFor(s, itemId);
      const idx = T.systems.indexOf(s), prev = T.systems[(idx - 1 + T.systems.length) % T.systems.length], next = T.systems[(idx + 1) % T.systems.length];
      const nav = h('nav.tech-snav.wrap', { 'aria-label': 'Systems' }, h('a.tech-snav-all', { href: app.href('technical'), 'aria-label': 'All systems' }, icon('back', 14), h('span', 'All systems')),
        h('div.tabs.tech-tabs', T.systems.map(x => h('a', { href: app.href('technical/' + x.id), 'aria-current': x.id === s.id ? 'page' : null, style: '--c:' + x.colour }, x.short || x.name))));
      const head = h('header.tech-head.tech-head--sheet.wrap', { style: '--c:' + s.colour },
        h('span.kicker', `${(T.groups || []).find(g => g.id === s.group)?.name || s.group} · System sheet`),
        h('h1.h1', s.name),
        h('p.lead', s.summary),
        h('div.tech-status', h('div.tech-status-l', h('span.kicker', 'Status on record'), status(s.status?.label)),
          h('div.tech-status-t', h('p', s.status?.text), src(s.status?.src + (s.status?.asOf ? ' · as of ' + fmtDate(s.status.asOf) : '')))));

      const inset = planInset({ systems: [s.id], manager: false, onPick: place => { servesList.querySelectorAll('li').forEach(li => li.classList.toggle('is-hi', li.dataset.place === place)); } });
      const servesList = h('ul.tech-serves', (s.serves || []).map(sv => { const p = placeById[sv.place];
        return h('li', { dataset: { place: sv.place } },
          h('div.tech-serves-h', h('b', p?.label || sv.place), h('a.more', { href: areaHref(p) }, p?.area === 'staff' || p?.area === 'site' ? 'Open ' + areaName(p) : 'In the world')),
          h('p', sv.what), src(sv.src)); }));
      const where = h('section.tech-sec', { id: 'where' }, secHead('Where it serves', 'The places the record names for this system. Each one opens in the project world.'), servesList);

      const main = h('div.tech-main',
        where,
        s.chain ? powerChain(s.chain) : null,
        itemsSection(s),
        (s.studies || []).length ? studiesSection(s) : null,
        (s.cost || []).length ? costSection(s) : null,
        openSection(s),
        drawingsSection(s),
        recordsSection(s),
        (s.dataRequired || []).length ? h('section.tech-sec', secHead('Data required', null), h('ul.tech-req', s.dataRequired.map(t => h('li', t)))) : null);
      const aside = h('aside.tech-aside', inset.el);
      const body = h('div.tech-body.wrap', main, aside);
      const pager = h('nav.tech-pager.wrap', { 'aria-label': 'Previous and next system' },
        h('a', { href: app.href('technical/' + prev.id) }, h('span.kicker', 'Previous system'), h('b', prev.name)),
        h('a', { href: app.href('technical/' + next.id) }, h('span.kicker', 'Next system'), h('b', next.name)));
      set(root, h('div.tech.tech--sheet', { style: '--c:' + s.colour }, nav, head, body, pager, footer(s)));
      if (itemId) requestAnimationFrame(() => focusItem(s, itemId));
      else if (pendingStudy) { const id = pendingStudy; pendingStudy = null; requestAnimationFrame(() => root.querySelector(`#tech-study-${CSS.escape(id)}`)?.scrollIntoView({ block: 'start' })); }
      root.querySelector('.tech-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }

    function focusItem(s, itemId) {
      root.querySelectorAll('.tech-item.is-focus').forEach(n => n.classList.remove('is-focus'));
      if (!itemId) return;
      const n = root.querySelector(`#tech-item-${CSS.escape(itemId)}`);
      if (!n) { app.toast('This item is not on the sheet'); return; }
      n.classList.add('is-focus');
      n.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }

    function itemsSection(s) {
      return h('section.tech-sec', { id: 'items' }, secHead('What the record holds', 'Item by item, with the figures as the documents give them.'),
        h('div.tech-items', (s.items || []).map((it, i) => h('article.tech-item', { id: 'tech-item-' + it.id },
          h('header.tech-item-head', h('span.tech-item-n', String(i + 1).padStart(2, '0')),
            h('h3', h('a', { href: app.href(`technical/${s.id}/${it.id}`) }, it.name)), status(it.status)),
          (it.places || []).length ? h('div.tech-item-places', it.places.map(pid => { const p = placeById[pid]; return p ? h('a.chip', { href: areaHref(p) }, p.label) : null; })) : null,
          h('p.tech-item-text', it.text),
          (it.figures || []).length ? figs(it.figures, it.src) : null,
          src(it.src),
          (it.refs || []).length ? h('div.rel.tech-item-refs', it.refs.map(r => entityRow(r, app))) : null))));
    }

    /** Figures as definition rows. A source is printed once for a run of figures from the same document, and not at all when the item's own source line says it. */
    function figs(list, itemSrc = '') {
      return h('dl.tech-figs', list.flatMap((f, i) => {
        const nextSame = list[i + 1]?.src === f.src, show = f.src && f.src !== itemSrc && !nextSame;
        return [h('dt', f.label), h('dd', h('span.tech-fig-v', val(f.value)), show ? h('span.src', f.src) : null)];
      }));
    }

    function studiesSection(s) {
      return h('section.tech-sec', { id: 'studies' }, secHead('Studies', 'Figures exactly as the studies give them. Bars compare the options row by row; they make no recommendation.'),
        (s.studies || []).map(st => h('article.tech-study', { id: 'tech-study-' + st.id },
          h('header.tech-study-head', h('div', h('span.kicker', [st.by, st.date ? fmtDate(st.date) : null, st.answers].filter(Boolean).join(' · ')), h('h3', st.name)), status(st.status)),
          st.text ? h('p.tech-study-text', st.text) : null,
          st.compare ? compareTable(st.compare) : null,
          st.compare?.assumptions ? h('p.small.tech-study-ass', 'Assumptions on the sheet: ' + st.compare.assumptions) : null,
          st.compare?.note ? h('p.tech-note', st.compare.note) : null,
          src(st.src))));
    }

    function compareTable(c) {
      const tones = ['var(--ink)', 'var(--sea)', 'var(--brass)'];
      return h('div.tech-cmp', { style: '--n:' + c.columns.length },
        h('div.tech-cmp-row.tech-cmp-hd', h('span.tech-cmp-l', c.basis), c.columns.map((col, i) => h('span.tech-cmp-c', h('i', { style: { background: tones[i] } }), col))),
        c.rows.map(r => { const max = r.n ? Math.max(...r.n.map(Math.abs), 1) : 0;
          return h('div', { class: 'tech-cmp-row' + (r.key ? ' is-key' : '') }, h('span.tech-cmp-l', r.label),
            r.values.map((v, i) => h('span.tech-cmp-v', h('span.num', v), r.n ? h('i.tech-cmp-bar', h('i', { style: { width: (Math.abs(r.n[i]) / max * 100).toFixed(1) + '%', background: tones[i] } })) : null))); }));
    }

    function powerChain(ch) {
      const loads = ch.loads || [], sum = loads.reduce((a, l) => a + (l.value || 0), 0) || 1;
      const node = (k, v, note) => h('div.tech-pc-node', h('span.kicker', k), h('b.num', val(v)), note ? h('span.small', note) : null);
      const staff = h('div.tech-pc-col',
        h('h3.tech-sub', 'Staff complex'),
        h('div.tech-pc',
          h('div.tech-pc-stage', (ch.supply || []).map(f => node(f.label, f.value))),
          h('div.tech-pc-stage.tech-pc-stage--row', (ch.transformers || []).map(t => node(t.label + ' · ' + t.state, t.value)), ch.transformerType ? h('span.tech-pc-tag', ch.transformerType.value) : null),
          h('div.tech-pc-stage.tech-pc-stage--row', loads.filter(l => l.value).map(l => node(l.label, l.text, l.detail))),
          h('div.tech-pc-total', h('span.kicker', ch.total?.label), h('b.num', ch.total?.value))),
        h('div.tech-load', { role: 'img', 'aria-label': `${ch.total?.label}: ${ch.total?.value}` },
          h('div.tech-load-bar', loads.filter(l => l.value).map((l, i) => h('i', { style: { width: (l.value / sum * 100).toFixed(2) + '%' }, class: 'tech-load-' + i, title: `${l.label}: ${l.text}` }))),
          h('ul.tech-load-leg', loads.filter(l => l.value).map((l, i) => h('li', h('i', { class: 'tech-load-' + i }), l.label, h('b.num', l.text))))),
        h('div.tech-pc-standby', h('span.kicker', 'Standby'), figs(ch.standby || [])));
      const resort = ch.resort ? h('div.tech-pc-col',
        h('h3.tech-sub', 'Resort'),
        figs(ch.resort.rows),
        (ch.resort.refs || []).length ? h('div.rel', ch.resort.refs.map(r => entityRow(r, app))) : null) : null;
      return h('section.tech-sec.tech-power', { id: 'power' }, secHead('Power, from the supply to the loads', ch.title),
        h('div.tech-pc-grid', staff, resort),
        ch.differs ? h('div.tech-differs', h('span.kicker', 'The record differs'), h('p', ch.differs.text), src(ch.differs.src)) : null,
        h('p.tech-note', ch.note), src(ch.src));
    }

    function costSection(s) {
      const rows = (s.cost || []).map(c => ({ c, e: ent(c.ref) })).filter(x => x.e);
      const max = Math.max(1, ...rows.flatMap(x => [x.e.gccEGP || 0, x.e.sfEGP || 0]));
      const bar = (v, cls) => h('span.tech-cost-t', h('span.tech-cost-track', h('i', { class: cls, style: { width: ((v || 0) / max * 100).toFixed(2) + '%' } })), h('em.num', v == null ? 'Not priced' : 'EGP ' + fmtM(v)));
      return h('section.tech-sec', { id: 'cost' }, secHead('Cost: GCC budget vs Studio Five estimate', 'GCC Order of Cost Estimate Rev.00 against Studio Five’s preliminary estimates of 27 Nov 2026, EGP excluding VAT. The variance is worked out from the two figures.'),
        h('div.tech-cost-leg', h('span', h('i.tech-cost-g'), 'GCC budget'), h('span', h('i.tech-cost-s'), 'Studio Five estimate')),
        h('div.tech-cost', rows.map(({ c, e }) => { const V = variance(e);
          return h('button.tech-cost-row', { type: 'button', onclick: () => app.openEntity(c.ref) },
            h('span.tech-cost-l', h('b', c.label), h('small', [e.gccRef && 'GCC ' + e.gccRef, e.sfRef && 'SF ' + e.sfRef].filter(Boolean).join(' · '))),
            h('span.tech-cost-b', bar(e.gccEGP, 'tech-cost-g'), bar(e.sfEGP, 'tech-cost-s')),
            h('span.tech-cost-v', V.v == null ? null : h('b.num', signed(V.v)), V.pct == null ? null : h('span.small', (V.pct > 0 ? '+' : '−') + Math.abs(Math.round(V.pct)) + '%'), status(V.status)),
            e.note ? h('span.tech-cost-n.small', e.note) : null); })),
        src('Cost estimate view, GCC vs Studio Five (workspace); rule: within ±10% · up to 25% review · above 25% reconcile'));
    }

    function openSection(s) {
      const list = (s.openPoints || []).map(o => (o.ref ? { o, e: ent(o.ref) } : { o, e: null })).filter(x => x.o.text || x.e);
      if (!list.length) return null;
      const L = list.map(x => ({ ...x, L: x.e ? live(x.e) : null }));
      L.sort((a, b) => (b.L?.late ? 1 : 0) - (a.L?.late ? 1 : 0));
      return h('section.tech-sec', { id: 'open' }, secHead('Open points', `Lateness is worked out today, ${fmtDate(today())}, from the due dates in the registers.`),
        h('ul.tech-open', L.map(({ o, e, L }) => e
          ? h('li', h('button', { type: 'button', class: L?.late ? 'is-late' : '', onclick: () => app.openEntity(o.ref) },
            h('span.tech-open-id', L?.id || e.id), h('span.tech-open-t', h('b', L?.title || entityTitle(o.ref)), h('small', [collectionLabel(e._coll), L?.who].filter(Boolean).join(' · '))),
            h('span.tech-open-d', L?.due ? h('span', { class: L.late ? 'tech-late' : 'small' }, L.due) : null, status(L?.status))))
          : h('li', h('div.tech-open-x', h('span.tech-open-id', 'Record'), h('span.tech-open-t', h('b', o.text), o.src ? h('small', o.src) : null), h('span.tech-open-d', status(o.status)))))));
    }

    function drawingsSection(s) {
      const D = T.drawings || {}, f = list => (list || []).filter(d => !s || (d.systems || []).includes(s.id));
      const ex = f(D.existing), ny = f(D.notYet);
      if (!ex.length && !ny.length) return null;
      const row = (d, kind) => h('li', h('button', { type: 'button', onclick: () => (d.ref && ent(d.ref) ? app.openEntity(d.ref) : null), disabled: d.ref && ent(d.ref) ? null : true },
        h('span.tech-rows-t', d.title), h('span.small', kind === 'ex' ? d.what : d.why), d.ref && ent(d.ref) ? icon('arrow', 14) : null));
      const inner = h('div.cols-2',
        h('div', h('h3.tech-sub', 'On file'), ex.length ? h('ul.tech-rows', ex.map(d => row(d, 'ex'))) : h('p.small', 'No drawing for this system is on file.')),
        h('div', h('h3.tech-sub', 'Not issued yet'), ny.length ? h('ul.tech-rows.tech-rows--ny', ny.map(d => row(d, 'ny'))) : h('p.small', 'Nothing listed.')));
      return s ? h('section.tech-sec', { id: 'drawings' }, secHead('Drawings', 'Existing-condition drawings are on file; no MEP, electrical or utilities design drawing has been issued yet.'), inner)
        : h('section.tech-sec.wrap', { id: 'tech-drawings' }, secHead('Drawings', 'Existing-condition drawings are on file from the Owner’s folder. No MEP, electrical or utilities design drawing by Studio Five has been issued yet, and the master plan Rev 01 shows no plant.'), inner);
    }

    function recordsSection(s) {
      const refs = uniq([...(s.items || []).flatMap(i => i.refs || []), ...(s.cost || []).map(c => c.ref), ...(s.openPoints || []).map(o => o.ref).filter(Boolean), ...(s.records || [])]).filter(r => ent(r));
      if (!refs.length) return null;
      const groups = {}; for (const r of refs) (groups[ent(r)._coll] ||= []).push(r);
      return h('section.tech-sec', { id: 'records' }, secHead('Linked records', 'Every register entry this sheet rests on. Each opens with its own connections.'),
        h('div.tech-recs', Object.entries(groups).map(([coll, list]) => h('div', h('h3.tech-sub', `${collectionLabel(coll)} · ${list.length}`), h('div.rel', list.map(r => entityRow(r, app, { showType: false })))))));
    }

    function footer(s) {
      return h('footer.tech-foot.wrap',
        h('p.small', T.about),
        h('nav.tech-foot-nav', s ? h('a', { href: app.href('technical') }, 'All systems') : null,
          h('a', { href: app.href('map/site', { area: 'utilities' }) }, 'Infrastructure layer on the map'),
          h('a', { href: app.href('intel/cost') }, 'Cost register'), h('a', { href: app.href('intel/design') }, 'Design management'),
          h('a', { href: app.href('map') }, 'Master Plan')));
    }

    show(route);
    return { update: show, unmount() { cleanups.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); } };
  },
};

let TECH = null;
function uniq(a) { return [...new Set(a.filter(x => x != null && x !== ''))]; }
