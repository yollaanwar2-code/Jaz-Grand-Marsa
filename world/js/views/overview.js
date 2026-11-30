// Project Overview (#/overview): the project answered in nine numbered chapters, the way a monograph
// opens with its contents. Each chapter has its answer, its sourced points (each opens its record or
// its place in the world) and one element worked out from the registers on the day it is read:
// the phase against today, the estimate by package, the stage of every zone, the TP01 tender steps,
// the planned construction starts, open and overdue actions by party, the next dated items and what
// awaits a decision. Words come from world/data/overview.json; every figure the page computes comes
// from world/data/project.json, so nothing that changes daily is typed.
import { h, set, icon, img, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { badge } from '../core/labels.js';
import { fmtDate, statusTone, today, toDate, dayDiff, phaseOf, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityTitle, collectionLabel } from '../core/entity.js';
import { pickSrc } from '../engine/stage.js';

const DAY = 864e5;
const PARTY_ORDER = ['G', 'A', 'S', 'O'];
const PARTY_NAME = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator (JAZ)' };
const SHORT = { building: 'Building', where: 'Where', done: 'Done', designed: 'Designed', procured: 'Procured', construction: 'On site', pending: 'Pending', next: 'Next', decision: 'Decisions' };
// What stands on site today: real photographs only, each with the area it belongs to.
// Project zones and the area of the world each belongs to, when the project graph does not say.
const ZONE_AREA = { P0: 'rooms', G: 'rooms', R: 'restaurant', PL: 'pool', L: 'landscape', U: 'utilities', S: 'staff', SU: 'staff', SP: 'spa' };
const ON_SITE = [['site-now-blocks', 'rooms', 'Guest room blocks'], ['site-now-pool', 'pool', 'The existing pool'], ['site-now-staff', 'staff', 'Staff buildings'], ['site-now-found', 'spa', 'Foundations on the spa plot']];
const DOORS = [
  ['map', 'Master Plan', 'The world map', 'Every zone of the project on the Studio Five master plan and on the site as it stands.'],
  ['journey', 'Journey', 'Construction journey', 'From commencement to today, phase by phase, and what follows.'],
  ['rooms', 'Rooms', 'Guest rooms', 'The family and standard rooms: 360°, plans, bathroom, terrace.'],
  ['technical', 'Technical', 'Building services', 'MEP and electrical systems, the studies and where they sit.'],
  ['intel', 'Intelligence', 'Project intelligence', 'Programme, cost, procurement, MOM, RFI, risks and decisions.'],
];

const n2 = i => String(i).padStart(2, '0');
const mEGP = v => (v == null || isNaN(v) ? DATA_REQUIRED : 'EGP ' + (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 }) + 'M');
const fullEGP = v => (v == null || isNaN(v) ? DATA_REQUIRED : 'EGP ' + Math.round(v).toLocaleString('en-US'));
const na = (t = DATA_REQUIRED) => h('span.na', t);
const statusEl = t => (t ? h('span.status.wrap-ok.status--' + statusTone(t), String(t)) : null);
const daysWord = n => `${n} ${Math.abs(n) === 1 ? 'day' : 'days'}`;
const dIso = iso => (iso ? new Date(iso + 'T00:00:00') : null);

export default {
  id: 'overview', title: 'Project Overview', css: ['world/css/overview.css'], theme: 'light', immersive: false,

  async mount(root, route, app) {
    app.setCrumbs([{ label: 'Project Overview' }]);
    app.setAudioZone('none');
    const [ov, journey] = await Promise.all([data.loadOptional('overview', null), data.loadOptional('journey', null)]);
    let P = null;
    try { P = await data.project(); } catch (e) { console.warn('[overview] project data', e); }
    const C = name => (P ? (P.collections || P)[name] || [] : []);
    const has = ref => !!(P && data.entity(ref));
    const now = today();
    const nowTime = new Date();

    // area <- record links from the project graph, to put records back in their place
    const areasOf = {};
    for (const [aid, refs] of Object.entries(data.graph?.areas || {})) for (const r of refs || []) (areasOf[r] ||= []).push(aid);

    /* ---------- derived values (formulas from data/SCHEMA.md) ---------- */
    const actions = C('actions');
    const lateDays = a => (a.dueISO ? Math.max(0, Math.round((now - dIso(a.dueISO)) / DAY)) : 0);
    const isLate = a => lateDays(a) > 0 || !!a.forcedLate;
    const clientShown = c => (c.status === 'Open' && c.dueISO && dIso(c.dueISO) < now ? 'Overdue' : c.status);
    const gcc = C('programmePhases').filter(p => p.party === 'gcc').sort((a, b) => a.order - b.order);
    const seq = gcc.filter(p => !/mock-up/i.test(p.phase));
    const ci = seq.findIndex(p => nowTime <= new Date(p.endISO + 'T23:59'));
    const allPast = seq.length > 0 && ci < 0;
    const current = ci >= 0 ? seq.filter(p => p.startISO === seq[ci].startISO && p.endISO === seq[ci].endISO) : [];
    const day = app.day || (journey?.dayZero?.date ? { n: dayDiff(now, journey.dayZero.date) + 1, zero: journey.dayZero.date, label: journey.dayZero.label || 'Day zero' } : null);
    const ctx = {
      open: P ? String(actions.length) : null,
      overdue: P ? String(actions.filter(isLate).length) : null,
      notForwarded: P ? String(C('forwardingCheck').filter(f => f.status === 'Not yet sent').length) : null,
    };
    const fill = s => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (ctx[k] != null ? ctx[k] : DATA_REQUIRED));

    /* ---------- small builders ---------- */
    const openRef = ref => () => app.openEntity(ref);
    const placeLink = (aid, label) => { const a = data.area(aid); return a ? h('a.ov-place', { href: app.href(a.route || 'area/' + a.id) }, icon('pin', 14), label || a.short || a.name) : null; };
    function refLabel(ref) {
      const e = data.entity(ref); if (!e) return ref;
      const id = String(e.id), label = collectionLabel(e._coll);
      if (/\d/.test(id) && id.length >= 4 && id.length <= 16 && !/^[a-z]{2,4}-/.test(id)) return `${label} ${id}`;
      const t = entityTitle(ref).replace(/^\d+ · /, '');
      return `${label} · ${t.length > 34 ? t.slice(0, 32).replace(/[\s,;:.(]+\S*$/, '') + '…' : t}`;
    }
    function point(pt) {
      const refs = (pt.refs || []).filter(has);
      const area = pt.area && data.area(pt.area) ? pt.area : null;
      const go = refs[0] ? openRef(refs[0]) : area ? () => app.go('area/' + area) : pt.route ? () => app.go(pt.route) : null;
      const txt = fill(pt.text);
      return h('li.ov-pt',
        go ? h('button.ov-pt-t', { type: 'button', onclick: go }, txt) : h('p.ov-pt-t', txt),
        pt.src ? h('p.src', pt.src) : null,
        refs.length || area || pt.route ? h('div.ov-pt-links',
          refs.map(r => h('button.ov-ref', { type: 'button', onclick: openRef(r), 'aria-label': 'Open the record: ' + entityTitle(r) }, refLabel(r))),
          pt.route && !refs.length ? h('a.ov-ref', { href: app.href(pt.route) }, 'Open the register') : null,
          area ? placeLink(area) : null) : null);
    }
    const liveHead = (title, note) => h('header.ov-live-head', h('span.kicker', 'From the registers · ' + fmtDate(now)), h('h3.ov-live-t', title), note ? h('p.small', note) : null);
    const noData = what => h('p.ov-nodata', na(), ' ', what || 'The project registers could not be loaded here; the record itself is unchanged.');

    /* ---------- live elements ---------- */
    function liveEstimate() {
      const pk = C('estimatePackages').slice().sort((a, b) => a.order - b.order);
      if (!pk.length) return noData();
      const base = pk.reduce((s, p) => s + (p.amountEGP || 0), 0);
      const cs = id => C('costSummary').find(r => r.id === id)?.amountEGP ?? null;
      const max = Math.max(...pk.map(p => p.amountEGP || 0), 1);
      return [liveHead('GCC estimate by package', 'Order of Cost Estimate GCC-JGM-COST-OCE-001 Rev.00, issued to AICHT on 22 Nov 2026. EGP, excluding VAT. Share of the base cost.'),
        h('div.ov-bars', pk.map(p => h('button.ov-bar', { type: 'button', onclick: openRef('estimatePackages:' + p.id), title: fullEGP(p.amountEGP) },
          h('span.ov-bar-l', p.name),
          h('span.ov-bar-t', { 'aria-hidden': 'true' }, h('i', { style: { width: ((p.amountEGP || 0) / max * 100).toFixed(2) + '%' } })),
          h('span.ov-bar-v.num', mEGP(p.amountEGP)),
          h('span.ov-bar-s', base ? ((p.amountEGP || 0) / base * 100).toFixed(1) + '%' : '')))),
        h('dl.ov-sum',
          h('div', h('dt', 'Base cost'), h('dd.num', fullEGP(base))),
          h('div', h('dt', 'Contingency (25%)'), h('dd.num', fullEGP(cs('cs-contingency-25')))),
          h('div', h('dt', 'Escalation (15%)'), h('dd.num', fullEGP(cs('cs-escalation-15')))),
          h('div.ov-sum-tot', h('dt', 'Total budget'), h('dd.num', fullEGP(cs('cs-total-budget'))))),
        h('p.ov-live-foot', h('a.more', { href: app.href('intel/cost') }, 'Cost in detail'))];
    }

    function livePhase() {
      if (!seq.length) return noData();
      const all = gcc.slice();
      const t0 = dIso(all.reduce((m, p) => (p.startISO < m ? p.startISO : m), '9999'));
      const t1 = dIso(all.reduce((m, p) => (p.endISO > m ? p.endISO : m), '0000'));
      const span = Math.max(1, t1 - t0), x = d => Math.min(100, Math.max(0, (d - t0) / span * 100));
      // one segment per distinct date range; rows with the same dates share a key number
      const groups = [];
      for (const p of seq) { const g = groups.find(q => q.s === p.startISO && q.e === p.endISO); if (g) g.rows.push(p); else groups.push({ s: p.startISO, e: p.endISO, rows: [p] }); }
      const gi = p => groups.findIndex(g => g.rows.includes(p));
      const stateOf = p => { if (allPast) return 'past'; const i = seq.indexOf(p); const k = gi(p), kc = gi(seq[ci]); return k < kc ? 'past' : k === kc ? 'now' : 'next'; };
      const mock = gcc.filter(p => /mock-up/i.test(p.phase));
      const months = []; const c = new Date(t0.getFullYear(), t0.getMonth() + 1, 1); while (c <= t1) { months.push(new Date(c)); c.setMonth(c.getMonth() + 1); }
      const nowX = now >= t0 && now <= t1 ? x(now) : null;
      const strip = h('div.ov-strip', { role: 'img', 'aria-label': `GCC master schedule from ${fmtDate(t0)} to ${fmtDate(t1)}. ${current.length ? 'Current phase: ' + current.map(p => p.phase).join(' and ') + '.' : ''}` },
        h('div.ov-strip-grid', { 'aria-hidden': 'true' }, months.map(m => h('i', { class: m.getMonth() % 3 === 0 ? 'q' : '', style: { left: x(m) + '%' } }, m.getMonth() % 3 === 0 ? h('span', m.toLocaleDateString('en-GB', { month: 'short' }) + ' ' + String(m.getFullYear()).slice(2)) : null))),
        h('div.ov-track', groups.map((g, k) => { const p = g.rows[0]; return h('span.ov-seg', { class: 'ov-seg--' + stateOf(p), style: { left: x(dIso(g.s)) + '%', width: Math.max(0.8, x(dIso(g.e)) - x(dIso(g.s))) + '%' }, title: `${k + 1}. ${g.rows.map(r => r.phase).join(' / ')}: ${fmtDate(g.s)} – ${fmtDate(g.e)}` }, h('b', String(k + 1))); })),
        mock.length ? h('div.ov-track.ov-track--thin', mock.map(p => h('span.ov-seg', { class: 'ov-seg--' + ({ past: 'past', current: 'now', next: 'next' }[phaseOf(p.startISO, p.endISO, now)]), style: { left: x(dIso(p.startISO)) + '%', width: Math.max(0.8, x(dIso(p.endISO)) - x(dIso(p.startISO))) + '%' }, title: `M. ${p.phase}: ${fmtDate(p.startISO)} – ${fmtDate(p.endISO)}` }, h('b', 'M')))) : null,
        nowX != null ? h('div.ov-today', { class: nowX > 70 ? 'ov-today--r' : null, style: { left: nowX + '%' }, 'aria-hidden': 'true' }, h('span', 'Today · ' + fmtDate(now, 'short'))) : null);
      const row = (p, key, st) => {
        const s = dIso(p.startISO), e = dIso(p.endISO), len = dayDiff(e, s);
        const word = st === 'past' ? 'Completed' : st === 'now' ? 'Current' : 'Planned';
        const note = st === 'past' ? `ended ${fmtDate(e)}` : st === 'now' ? (dayDiff(e, now) > 0 ? `day ${dayDiff(now, s) + 1} of ${len + 1} · ends in ${daysWord(dayDiff(e, now))}` : `day ${dayDiff(now, s) + 1} of ${len + 1} · last day`) : (dayDiff(s, now) === 0 ? 'starts today' : `starts in ${daysWord(dayDiff(s, now))}`);
        return h('button.ov-ph', { type: 'button', class: 'ov-ph--' + st, onclick: openRef('programmePhases:' + p.id) },
          h('span.ov-ph-k', key), h('span.ov-ph-n', p.phase, h('small', `${fmtDate(p.startISO, 'short')} – ${fmtDate(p.endISO)} · ${p.activityRef}`)),
          h('span.ov-ph-s', h('span.status.status--' + (st === 'past' ? 'done' : st === 'now' ? 'now' : 'next'), word), h('small', note)));
      };
      return [liveHead('Where today falls in the GCC master schedule', allPast ? 'Every phase of the GCC master schedule has passed its end date.' : `Current phase: ${current.map(p => p.phase).join(' and ')}. A phase is current until the end of its last day.`),
        h('div.ov-phase', strip,
          h('div.ov-phases', seq.map(p => row(p, String(gi(p) + 1), stateOf(p))), mock.map(p => row(p, 'M', { past: 'past', current: 'now', next: 'next' }[phaseOf(p.startISO, p.endISO, now)])))),
        h('p.ov-live-foot', h('span.small', 'Studio Five Baseline Programme Rev 02 is under GCC review and runs earlier dates. '), h('a.more', { href: app.href('intel/programme') }, 'Both programmes'))];
    }

    function liveDone() {
      if (!P) return noData();
      const closed = C('closedActions').filter(r => /^DONE/.test(r.id));
      const k = [
        [closed.length, 'Actions closed', 'intel/backlog'],
        [C('transmittals').filter(t => t.status === 'Sent').length, 'Transmittals issued by GCC', 'intel/documents'],
        [C('submittals').length, 'Submittals from Studio Five', 'intel/submittals'],
        [C('rfis').filter(r => r.answeredISO).length + ' of ' + C('rfis').length, 'RFIs answered', 'intel/rfi'],
      ];
      const recent = closed.slice(-6).reverse();
      return [liveHead('What the registers hold as done', 'Counted from the action register, the transmittal and submittal registers and the RFI log.'),
        h('div.ov-kpis', k.map(([v, l, r]) => h('a.ov-kpi', { href: app.href(r) }, h('b.num', String(v)), h('span.kicker', l)))),
        h('div.ov-list', h('h4.ov-list-h', 'Most recently closed'), recent.map(r => h('button.ov-row', { type: 'button', onclick: openRef('closedActions:' + r.id) },
          h('span.ov-row-id', r.id), h('span.ov-row-t', r.shortTitle || r.summary), h('span.ov-row-r', r.evidence))))];
    }

    function liveDesign() {
      const zones = C('zones').slice().sort((a, b) => a.order - b.order);
      if (!zones.length) return noData();
      return [liveHead('Every zone, stage by stage', 'Project zones of the workspace: stages done, the stage in hand, stages not started. A row opens the zone; the pin goes to its place.'),
        h('div.ov-zones', zones.map(z => {
          const act = (z.stages || []).find(s => s.state === 'active');
          const done = (z.stages || []).filter(s => s.state === 'done').length;
          const aid = (areasOf['zones:' + z.id] || [])[0] || ZONE_AREA[z.id];
          return h('div.ov-zone',
            h('button.ov-zone-b', { type: 'button', onclick: openRef('zones:' + z.id) },
              h('span.ov-zone-n', z.name, h('small', z.package)),
              h('span.ov-cells', { role: 'img', 'aria-label': (z.stages || []).map(s => `${s.name}: ${s.state === 'done' ? 'done' : s.state === 'active' ? 'in hand' : 'not started'}`).join('; ') },
                (z.stages || []).map(s => h('i', { class: 'ov-cell--' + s.state, title: s.name }))),
              h('span.ov-zone-s', act ? act.name : done && done === z.stages.length ? 'All stages done' : 'Not started', h('small', `${done} of ${(z.stages || []).length} stages done`))),
            h('span.ov-zone-p', aid ? placeLink(aid) : null));
        })),
        h('div.ov-legend', h('span', h('i.ov-cell--done'), 'Done'), h('span', h('i.ov-cell--active'), 'In hand'), h('span', h('i.ov-cell--notStarted'), 'Not started')),
        h('p.ov-live-foot', h('a.more', { href: app.href('intel/design') }, 'Design management'))];
    }

    function liveTender() {
      const tn = C('viewContent').find(v => v.id === 'tn');
      const tb = tn?.blocks?.find(b => b.type === 'table' && (b.headers || []).includes('Step'));
      if (!tb || !tb.rows?.length) return noData('The TP01 tender steps are not in the data.');
      const H = tb.headers, col = n => H.indexOf(n);
      const steps = tb.rows.map(r => ({ n: r.cells[col('#')], step: r.cells[col('Step')], by: r.cells[col('By')], date: r.cells[col('Date')], status: r.cells[col('Status')], note: r.cells[col('Notes')] }));
      const done = steps.filter(s => /^done$/i.test(s.status)).length;
      const nextI = steps.findIndex(s => !/^done$/i.test(s.status));
      return [liveHead('Tender TP01 · mock-up rooms', `${done} of ${steps.length} steps done. The steps and their status are the tender register's own.`),
        h('ol.ov-steps-line', { 'aria-hidden': 'true' }, steps.map((s, i) => h('li', { class: /^done$/i.test(s.status) ? 'is-done' : i === nextI ? 'is-next' : '' }, h('i'), h('span', s.n)))),
        h('div.ov-steps', [steps.slice(0, Math.ceil(steps.length / 2)), steps.slice(Math.ceil(steps.length / 2))].map((part, k) => h('ol', part.map((s, j) => { const i = j + (k ? Math.ceil(steps.length / 2) : 0); const cls = /^done$/i.test(s.status) ? 'is-done' : i === nextI ? 'is-next' : '';
          return h('li', h('a.ov-step', { href: app.href('intel/procurement'), class: cls || null },
            h('span.ov-step-n.num', s.n),
            h('span.ov-step-t', s.step, h('small', [s.by, s.date].filter(Boolean).join(' · ') || ' ')),
            h('span.ov-step-s', statusEl(s.status) || na()))); })))),
        h('p.ov-live-foot', h('a.more', { href: app.href('intel/procurement') }, 'Procurement register'))];
    }

    function liveConstruction() {
      if (!P) return noData();
      const ph = C('programmePhases').filter(p => /^construction/i.test(p.phase));
      const startOf = party => ph.filter(p => p.party === party).reduce((m, p) => (!m || p.startISO < m ? p.startISO : m), null);
      const mock = C('p6Gcc').find(r => r.id === 'A2650');
      const items = [
        mock && { iso: mock.startISO, label: 'Mock-up rooms, construction works', src: 'GCC master schedule, A2650', ref: 'p6Gcc:A2650' },
        startOf('sf') && { iso: startOf('sf'), label: 'Construction start, resort and staff accommodation', src: 'Studio Five Programme Rev 02', ref: 'programmePhases:' + ph.find(p => p.party === 'sf' && p.startISO === startOf('sf'))?.id },
        startOf('gcc') && { iso: startOf('gcc'), label: 'Construction start, resort and staff accommodation', src: 'GCC master schedule', ref: 'programmePhases:' + ph.find(p => p.party === 'gcc' && p.startISO === startOf('gcc'))?.id },
      ].filter(Boolean).sort((a, b) => a.iso.localeCompare(b.iso));
      const anyPassed = items.some(i => dIso(i.iso) <= now);
      return [liveHead('Planned construction starts', 'Day counts from today. Construction starts are planned dates; no actual start is in the record.'),
        h('p.ov-state', anyPassed ? 'A planned construction start has passed; the record holds no actual start.' : 'Nothing is under construction yet.'),
        h('div.ov-count', items.map(i => { const d = dayDiff(dIso(i.iso), now);
          return h('button.ov-count-i', { type: 'button', onclick: has(i.ref) ? openRef(i.ref) : null, disabled: !has(i.ref) },
            h('b.num', d > 0 ? String(d) : '0'), h('span.kicker', d > 0 ? (d === 1 ? 'day to go' : 'days to go') : 'planned start passed'),
            h('span.ov-count-t', i.label), h('small', `${fmtDate(i.iso)} · ${i.src}`)); })),
        h('div.ov-site', ON_SITE.map(([aid, area, label]) => { const a = data.asset(aid); if (!a) return null; const ar = data.area(area);
          return h(ar ? 'a' : 'figure', { class: 'ov-fig card-img', href: ar ? app.href(ar.route || 'area/' + ar.id) : null },
            img(pickSrc(a, 520) || a.thumb, label), badge(a, { compact: true }), h('span.ov-fig-c', h('b', label), h('small', a.approval || ''))); }))];
    }

    function livePending() {
      if (!P) return noData();
      const parties = PARTY_ORDER.map(code => { const list = actions.filter(a => a.partyCode === code); return { code, open: list.length, late: list.filter(isLate).length, p1: list.filter(a => a.priority === 'P1').length }; });
      const max = Math.max(...parties.map(p => p.open), 1);
      const role = code => C('parties').find(p => p.code === code)?.role || '';
      const ca = C('clientActions'), fw = C('forwardingCheck');
      return [liveHead('Open and overdue actions, by party', 'An action is overdue when its due date has passed, or when the register marks it overdue.'),
        h('div.ov-kpis',
          h('a.ov-kpi', { href: app.href('intel/backlog') }, h('b.num', ctx.open), h('span.kicker', 'Open actions')),
          h('a.ov-kpi.ov-kpi--alert', { href: app.href('intel/backlog') }, h('b.num', ctx.overdue), h('span.kicker', 'Overdue')),
          h('a.ov-kpi', { href: app.href('intel/mom') }, h('b.num', String(ca.filter(c => clientShown(c) === 'Overdue').length)), h('span.kicker', 'Client items overdue')),
          h('a.ov-kpi', { href: app.href('intel/mom') }, h('b.num', String(fw.filter(f => f.status === 'Not yet sent').length)), h('span.kicker', 'Inputs not yet sent to Studio Five'))),
        h('div.ov-party', parties.map(p => h('a.ov-party-r', { href: app.href('intel/checklists') },
          h('span.ov-party-n', PARTY_NAME[p.code], h('small', role(p.code))),
          h('span.ov-party-t', { 'aria-hidden': 'true' }, h('i', { style: { width: (p.open / max * 100).toFixed(2) + '%' } }, h('em', { style: { width: (p.open ? p.late / p.open * 100 : 0).toFixed(2) + '%' } }))),
          h('span.ov-party-v', h('b.num', String(p.open)), ' open', h('small', `${p.late} overdue · ${p.p1} high priority`))))),
        h('div.ov-legend', h('span', h('i.ov-k-open'), 'Open'), h('span', h('i.ov-k-late'), 'Of which overdue')),
        h('p.ov-live-foot', h('a.more', { href: app.href('intel/backlog') }, 'Every action'))];
    }

    function liveNext() {
      if (!P) return noData();
      const fut = iso => iso && dIso(iso) >= now;
      const items = [];
      for (const m of C('programmeMilestones')) {
        const dates = [m.gccDateISO, m.sfDateISO].filter(fut).sort();
        if (!dates.length) continue;
        items.push({ iso: dates[0], label: m.milestone, sub: [m.sfDateISO && `Studio Five ${fmtDate(m.sfDateISO)}`, m.gccDateISO ? `GCC ${fmtDate(m.gccDateISO)}` : 'not a step in the GCC schedule'].filter(Boolean).join(' · '), ref: 'programmeMilestones:' + m.id });
      }
      for (const t of C('timelineMilestones')) if (fut(t.dateISO)) items.push({ iso: t.dateISO, label: t.label, sub: [t.ref, t.status].filter(Boolean).join(' · '), ref: 'timelineMilestones:' + t.id, status: t.status });
      items.sort((a, b) => a.iso.localeCompare(b.iso));
      const list = items.slice(0, 8);
      if (!list.length) return [liveHead('The next dated items'), h('p.ov-nodata', na(NOT_AVAILABLE), ' No future dates remain in the milestone registers.')];
      return [liveHead('The next dated items', 'From the milestone comparison (Studio Five Rev 02 against the GCC master schedule) and the dated items of the timeline. Earliest date first.'),
        h('ol.ov-next', list.map(i => { const d = dayDiff(dIso(i.iso), now);
          return h('li', h('button.ov-next-i', { type: 'button', onclick: openRef(i.ref) },
            h('span.ov-next-d', h('b.num', fmtDate(i.iso, 'short')), h('small', String(dIso(i.iso).getFullYear()))),
            h('span.ov-next-t', i.label, h('small', i.sub)),
            h('span.ov-next-c', d === 0 ? 'Today' : 'in ' + daysWord(d)))); })),
        h('p.ov-live-foot', h('a.more', { href: app.href('timeline') }, 'The project timeline'))];
    }

    function liveDecisions() {
      if (!P) return noData();
      const rank = { Overdue: 0, Open: 1, Partly: 2, Waiting: 3 };
      const waiting = C('clientActions').map(c => ({ c, s: clientShown(c) })).filter(x => !/delivered|decided|closed/i.test(x.s)).sort((a, b) => (rank[a.s] ?? 9) - (rank[b.s] ?? 9));
      const dec = C('decisions');
      return [liveHead('What awaits the client side, and the decision log', 'Client items not yet delivered or decided, overdue first; a client item is overdue when it is open past its due date.'),
        h('div.ov-two',
          h('div.ov-list', h('h4.ov-list-h', `Awaiting AICHT or the Operator · ${waiting.length}`),
            waiting.map(({ c, s }) => h('button.ov-row.ov-row--3', { type: 'button', onclick: openRef('clientActions:' + c.id) },
              h('span.ov-row-t', c.item, h('small', [c.owner, c.dueISO && 'due ' + fmtDate(c.dueISO), c.source].filter(Boolean).join(' · '))),
              h('span.ov-row-r', statusEl(s))))),
          h('div.ov-list', h('h4.ov-list-h', `Decision log · ${dec.length}`),
            dec.map(d => h('button.ov-row.ov-row--3', { type: 'button', onclick: openRef('decisions:' + d.id) },
              h('span.ov-row-id', d.id),
              h('span.ov-row-t', d.decision, h('small', [d.by, d.dateText].filter(Boolean).join(' · '))),
              h('span.ov-row-r', statusEl(d.status)))))),
        h('p.ov-live-foot', h('a.more', { href: app.href('intel/decisions') }, 'Decisions register'))];
    }

    const LIVE = { estimate: liveEstimate, phase: livePhase, done: liveDone, design: liveDesign, tender: liveTender, construction: liveConstruction, pending: livePending, next: liveNext, decisions: liveDecisions };
    const safeLive = key => { try { return LIVE[key] ? LIVE[key]() : null; } catch (e) { console.error('[overview] live', key, e); return noData(); } };

    /* ---------- the opening: project identity ---------- */
    const idn = ov?.identity || {};
    const hl = ov?.headline || {};
    const qs = ov?.questions || [];
    const plan = data.asset('plan-masterplan');
    const cell = (label, value, note) => h('div.ov-id-c', h('dt.kicker', label), h('dd', value instanceof Node ? value : value != null && value !== '' ? h('b', value) : na(), note ? h('small', note) : null));
    const phaseText = allPast ? 'All phases past' : current.length ? current.map(p => p.phase).join(' · ') : null;
    const opening = h('header.ov-open',
      h('div.wrap.ov-open-in',
        h('div.ov-open-t',
          h('span.kicker', 'Project overview · ' + (idn.code || 'JGM')),
          h('h1.ov-title', idn.name || 'JAZ Grand Marsa'),
          h('p.ov-sub', 'The project in nine questions'),
          hl.lead ? h('p.lead.ov-lead', hl.lead) : null,
          hl.text ? h('p.ov-text', hl.text) : null),
        plan ? h('a.ov-front', { href: app.href('map'), 'aria-label': 'Open the Master Plan' },
          h('figure', h('div.ov-front-img', img(pickSrc(plan, 900), plan.title || 'Master plan'), badge(plan, { compact: true })),
            h('figcaption', h('span', plan.title), h('span.ov-front-go', 'Open the Master Plan', icon('arrow', 14))))) : null),
      h('div.wrap',
        h('dl.ov-id',
          cell('Project', idn.code || 'JGM', idn.name),
          cell('Location', 'Marsa Alam', idn.location),
          (idn.parties || []).map(p => cell(p.role, p.name, p.full)),
          cell('Project day', day && day.n > 0 ? String(day.n).padStart(3, '0') : h('span.na', NOT_AVAILABLE), [fmtDate(now, 'long'), day && day.n > 0 ? `since ${String(day.label || '').toLowerCase()}, ${fmtDate(day.zero)}` : null].filter(Boolean).join(' · ')),
          cell('Phase', phaseText, current.length ? `GCC master schedule · to ${fmtDate(current[0].endISO)}` : seq.length ? '' : DATA_REQUIRED)),
        (hl.facts || []).length ? h('div.ov-facts', hl.facts.map(f => h('div.ov-fact', h('b.num', f.value || ''), h('span.kicker', f.label), f.src ? h('p.src', f.src) : null))) : null,
        ov?.recordNote ? h('p.ov-note', ov.recordNote) : null,
        qs.length ? h('nav.ov-toc', { 'aria-label': 'The nine questions' },
          h('h2.kicker', 'Contents'),
          h('ol', qs.map((q, i) => h('li', h('button', { type: 'button', onclick: () => jump(q.id) }, h('span.num', n2(i + 1)), h('span', q.q)))))) : null));

    /* ---------- the chapters ---------- */
    const chapterBar = h('nav.ov-nav', { 'aria-label': 'Chapters' },
      h('div.wrap.ov-nav-in', qs.map((q, i) => h('button', { type: 'button', dataset: { q: q.id }, onclick: () => jump(q.id), 'aria-label': `${n2(i + 1)} ${q.q}` }, h('span.num', n2(i + 1)), h('span.ov-nav-l', q.short || SHORT[q.id] || '')))));
    const chapters = qs.map((q, i) => h('section.ov-ch', { id: 'ov-' + q.id, 'aria-labelledby': 'ov-h-' + q.id },
      h('div.wrap',
        h('div.ov-ch-grid',
          h('div.ov-ch-n.num', { 'aria-hidden': 'true' }, n2(i + 1)),
          h('div.ov-ch-main',
            h('span.kicker', `Question ${n2(i + 1)} of ${n2(qs.length)}`),
            h('h2.ov-ch-q', { id: 'ov-h-' + q.id }, q.q),
            q.answer ? h('p.ov-ch-a', fill(q.answer)) : null),
          (q.points || []).length ? h('ol.ov-pts', q.points.map(point)) : null),
        q.live ? h('div.ov-live', { class: 'ov-live--' + q.live }, safeLive(q.live)) : null)));

    /* ---------- the way on ---------- */
    const doors = h('section.ov-doors.sec--night',
      h('div.wrap',
        h('div.ov-doors-head', h('span.kicker', 'Into the world'), h('h2.ov-doors-t', 'Every answer has a place.', h('br'), h('em', 'Go and look at it.'))),
        h('div.ov-doors-grid', DOORS.map(([path, k, title, text]) => h('a.ov-door', { href: app.href(path) }, h('span.kicker', k), h('b', title), h('p', text), h('span.ov-door-go', icon('arrow', 16))))),
        h('div.ov-doors-foot',
          h('a.btn.btn--solid', { href: app.href('map') }, icon('compass', 16), 'Back to the Master Plan'),
          h('a.btn', { href: 'workspace.html' }, 'Document workspace'))));

    const body = h('div.ov-body', chapterBar, chapters);
    set(root, h('div.ov', opening, qs.length ? body : h('div.wrap', h('p.ov-nodata', na(NOT_AVAILABLE), ' The overview text is not available. The registers and the world are unaffected.')), doors));

    /* ---------- behaviour ---------- */
    function jump(id) {
      const el = root.querySelector('#ov-' + id);
      if (!el) return;
      el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      const hd = el.querySelector('.ov-ch-q'); if (hd) { hd.setAttribute('tabindex', '-1'); setTimeout(() => hd.focus({ preventScroll: true }), reducedMotion() ? 0 : 600); }
    }
    const spy = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) {
        const id = e.target.id.slice(3);
        const bar = chapterBar.firstElementChild;
        chapterBar.querySelectorAll('button').forEach(b => { const on = b.dataset.q === id; b.toggleAttribute('aria-current', on); if (on && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: b.offsetLeft - bar.clientWidth / 2 + b.clientWidth / 2, behavior: reducedMotion() ? 'auto' : 'smooth' }); });
      }
    }, { rootMargin: '-35% 0px -60% 0px' });
    chapters.forEach(c => spy.observe(c));
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.08 });
    root.querySelectorAll('.ov-ch-grid, .ov-live, .ov-door, .ov-fact').forEach((el, i) => { el.classList.add('rv'); io.observe(el); });
    return { unmount() { spy.disconnect(); io.disconnect(); } };
  },
};
