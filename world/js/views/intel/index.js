// Project Intelligence · the control room. One calm sheet for the whole project: the stage it is in
// (GCC master schedule against today), what each party owes and what is late, what waits on the
// client side, the registers in brief, the latest items on record, where in the world the work is,
// and a door to every register. Every figure is counted from world/data in the browser.
//
// This file also exports the small helpers the other registers of this set use (programme,
// look-ahead, reporting): lateness, the phase rule, places in the world, the party sheet.
import { h, set, reducedMotion } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, fmtMoney, statusTone, today, toDate, dayDiff, DATA_REQUIRED, NOT_AVAILABLE } from '../../core/format.js';
import { entityRow, collectionLabel } from '../../core/entity.js';
import { pageHead, section, kpis, status, na } from './kit.js';
import { MODULES } from '../intel.js';

/* ======================================================================================
   shared helpers (exported for programme.js, lookahead.js, reports.js)
   ====================================================================================== */

/** Area ids of the world, in the order of the Master Plan (README, "Area"). */
export const AREA_ORDER = ['rooms', 'restaurant', 'kitchen', 'rooftop', 'pool', 'landscape', 'spa', 'staff', 'site', 'utilities'];
// The shell's own navigation names (app.js menu), used only while an area file is not loaded.
const AREA_LABEL = { rooms: 'Guest Rooms', restaurant: 'Restaurant', kitchen: 'Kitchen', rooftop: 'Rooftop Bar', pool: 'Swimming Pool', landscape: 'Landscape', spa: 'Spa', staff: 'Staff Accommodation', site: 'Site Works', utilities: 'Utilities' };
export const areaName = id => data.area(id)?.name || AREA_LABEL[id] || id;
export const areaShort = id => data.area(id)?.short || AREA_LABEL[id] || id;
export const areaHref = (app, id) => app.href(data.area(id)?.route || 'area/' + id);
const areaIdx = id => { const i = AREA_ORDER.indexOf(id); return i < 0 ? 99 : i; };

/** Areas of the world a set of records concerns (graph links to "area:<id>"), in Master Plan order. */
export function areasOf(refs) {
  const out = new Set();
  for (const ref of [].concat(refs).filter(Boolean)) for (const r of data.related(ref)) if (r.ref.startsWith('area:')) out.add(r.ref.slice(5));
  return [...out].sort((a, b) => areaIdx(a) - areaIdx(b));
}
/** "In the world: Guest Rooms · Rooftop Bar" — real links into the places. */
export function places(app, ids, { label = 'In the world', max = 4 } = {}) {
  if (!ids || !ids.length) return null;
  return h('span.ia-places', h('span.ia-places-l', label),
    ids.slice(0, max).map(id => h('a', { href: areaHref(app, id), onclick: e => e.stopPropagation() }, areaShort(id))),
    ids.length > max ? h('span.ia-places-more', `+${ids.length - max}`) : null);
}

/** Action lateness, exactly as the workspace computes it (SCHEMA.md, "Derived values"). */
export const lateDays = a => (a?.dueISO ? Math.max(0, dayDiff(today(), a.dueISO)) : 0);
export const isLate = a => lateDays(a) > 0 || !!a?.forcedLate;
export const PRIORITY = { P1: 'High', P2: 'Medium', P3: 'Low' };
/** Sort: late first, then more days late, then priority P1, P2, P3. */
export const byUrgency = (a, b) => (Number(isLate(b)) - Number(isLate(a))) || (lateDays(b) - lateDays(a)) || String(a.priority || 'P9').localeCompare(String(b.priority || 'P9'));
/** A date as a row lead: the day large, the month (and the year when it is not this year) small. */
export function dateLead(iso) {
  const d = toDate(iso); if (!d || isNaN(d)) return { lead: '', leadNote: 'no date' };
  return { lead: String(d.getDate()), leadNote: d.toLocaleDateString('en-GB', { month: 'short' }) + (d.getFullYear() !== today().getFullYear() ? ' ' + d.getFullYear() : '') };
}
export const lateText = a => (lateDays(a) ? `${lateDays(a)} d late` : 'Overdue');
/** Client action shown status: "Overdue" is never stored, it is worked out. */
export const clientShown = r => (r.status === 'Open' && r.dueISO && toDate(r.dueISO) < today() ? 'Overdue' : r.status);
export const clientOpen = r => !/^(Delivered|Decided|Closed)$/.test(String(r.status || ''));

/** Programme phase state against the current time (the rule of the per-party programme in the workspace). */
export function phaseState(p, now = new Date()) {
  if (!p?.startISO || !p?.endISO) return { key: 'none', word: DATA_REQUIRED };
  if (toDate(p.endISO) < now) return { key: 'done', word: 'Done' };
  if (toDate(p.startISO) <= now) return { key: 'now', word: 'In progress' };
  return { key: 'next', word: 'Planned' };
}
export const phaseDays = p => dayDiff(p.endISO, p.startISO);
/** Days from now to a date, rounded up, never below 0 (the workspace's "days to construction start"). */
export const daysUntil = iso => Math.max(0, Math.ceil((toDate(iso) - new Date()) / 864e5));

/** A clickable register row: a lead figure, a title, a line of meta, and places in the world. */
export function row(app, { ref, onClick, lead, leadNote, tone, title, meta, areas }) {
  const go = onClick || (ref ? () => app.openEntity(ref) : null);
  const empty = lead == null || lead === '';
  const inner = [
    h('span.ia-row-lead', { class: tone ? 'is-' + tone : '' }, empty ? h('b.ia-row-word', leadNote || '') : h('b.num', String(lead)), !empty && leadNote ? h('small', leadNote) : null),
    h('span.ia-row-main', h('span.ia-row-t', title), meta ? h('span.ia-row-m', meta) : null),
  ];
  return h('div.ia-row', go ? h('button.ia-row-btn', { type: 'button', dataset: ref ? { ref } : null, onclick: go }, inner) : h('div.ia-row-btn', inner),
    areas?.length ? places(app, areas) : null);
}
/** A list that shows `limit` rows and a quiet "Show all n" (no dead ends, no endless pages). */
export function rowList(items, render, { limit = 6, empty = 'Nothing on record.' } = {}) {
  const list = h('div.ia-rows');
  const draw = all => set(list, items.length ? items.slice(0, all ? items.length : limit).map(render) : h('p.small.ia-empty', empty),
    !all && items.length > limit ? h('button.more.ia-showall', { type: 'button', onclick: () => draw(true) }, `Show all ${items.length}`) : null);
  draw(false);
  return list;
}
/** Guard: one part of a page that fails must not blank the rest. */
export function safe(title, fn) {
  try { return fn(); } catch (e) { console.error('[intel]', title, e); return h('p.small.ia-empty', `${title}: this part could not be drawn from the record.`); }
}
/** Pick the right image size from an asset's srcset (same rule as the stage). */
export function srcOf(asset, cssWidth = 800) {
  if (!asset) return '';
  const want = cssWidth * Math.min(devicePixelRatio || 1, 2);
  for (const [w, f] of Object.entries(asset.srcset || {}).map(([w, f]) => [+w, f]).sort((a, b) => a[0] - b[0])) if (w >= want * 0.85) return f;
  return asset.src;
}
export const asOfLine = project => `Project record as of ${fmtDate(project?.generated) || DATA_REQUIRED} · read ${fmtDate(today(), 'long')}`;
/** Smooth scroll that respects reduced motion. */
export const scrollToEl = el => el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });

/** The party sheet: everything one party owes, late first, beside the page. */
export async function openParty(app, code) {
  const [actions, parties, client] = await Promise.all([data.collection('actions'), data.collection('parties'), data.collection('clientActions')]);
  const p = parties.find(x => x.code === code) || { name: code, role: '' };
  const mine = actions.filter(a => a.partyCode === code).sort(byUrgency);
  const late = mine.filter(isLate), rest = mine.filter(a => !isLate(a));
  const key = code === 'A' ? /AICHT/ : code === 'O' ? /Operator/ : null;
  const items = key ? client.filter(r => key.test(r.owner || '') && clientOpen(r)) : [];
  const rowsOf = refs => h('div.rel', refs.map(r => entityRow(r, app, { showType: false })).filter(Boolean));
  app.panel.open({
    kicker: `Open actions · ${p.role || 'Party'}`, title: p.name,
    body: [
      h('p', `${mine.length} open actions in the register: ${late.length} late, ${mine.filter(a => a.status === 'Waiting').length} waiting. Lateness is worked out from each due date today.`),
      late.length ? h('section', h('h3', `Late · ${late.length}`), rowsOf(late.map(a => 'actions:' + a.id))) : null,
      rest.length ? h('section', h('h3', `Not late · ${rest.length}`), rowsOf(rest.map(a => 'actions:' + a.id))) : null,
      items.length ? h('section', h('h3', `Client items still to give · ${items.length}`), rowsOf(items.map(r => 'clientActions:' + r.id))) : null,
    ],
    foot: [h('a.btn.btn--sm', { href: app.href('intel/backlog'), onclick: () => app.panel.close() }, 'Open the backlog'),
      h('a.btn.btn--sm', { href: app.href('intel/reports'), onclick: () => app.panel.close() }, 'Status by party')],
  });
}

/* ======================================================================================
   the control room
   ====================================================================================== */

const MONTH = (d, o) => d.toLocaleDateString('en-GB', o);

export default {
  id: 'index', title: 'Project Intelligence', css: ['world/css/intel-a.css'],

  async render(root, route, app) {
    const project = await data.project();
    const C = async n => data.collection(n).catch(() => []);
    const [phases, actions, parties, client, rfis, subs, risks, decisions, tms, fw, docs, meetings, boq, disc, cs, look, zones] = await Promise.all(
      ['programmePhases', 'actions', 'parties', 'clientActions', 'rfis', 'submittals', 'risks', 'decisions', 'timelineMilestones', 'forwardingCheck', 'documents', 'meetings', 'boqTracker', 'disciplines', 'costSummary', 'lookAhead', 'zones'].map(C));
    if (!app.day) await data.loadOptional('journey');           // the shell sets app.day from it
    const updates = await data.loadOptional('updates');
    const now = new Date(), t = today();
    const gcc = phases.filter(p => p.party === 'gcc').sort((a, b) => a.order - b.order);
    const late = actions.filter(isLate).sort(byUrgency);

    root.classList.add('ia', 'ia-i');
    root.append(pageHead({
      kicker: 'Project Intelligence · control room',
      title: 'The project today',
      lead: 'The whole project on one sheet: the stage it is in, what each party owes and what is late, and every register behind it, counted from the record against today.',
      asOf: asOfLine(project),
    }));

    root.append(
      safe('Where the project stands', () => standing()),
      safe('Who owes what', () => owes()),
      safe('What needs attention', () => attention()),
      safe('Risks and decisions', () => risksDecisions()),
      safe('Latest on record', () => latest()),
      safe('Where the work is', () => work()),
      safe('Registers', () => registers()),
      safe('Elsewhere', () => doors()),
    );

    /* ---------- where the project stands ---------- */
    function standing() {
      const cur = gcc.filter(p => phaseState(p, now).key === 'now');
      const main = cur.filter(p => !/mock-up/i.test(p.phase)), side = cur.filter(p => /mock-up/i.test(p.phase));
      const lead = main[0] || side[0];
      const done = gcc.filter(p => phaseState(p, now).key === 'done' && !/mock-up/i.test(p.phase)).sort((a, b) => b.endISO.localeCompare(a.endISO))[0];
      const constr = gcc.filter(p => /construction/i.test(p.phase)).sort((a, b) => a.startISO.localeCompare(b.startISO))[0];
      const nextTm = tms.filter(m => m.dateISO && toDate(m.dateISO) >= t).sort((a, b) => a.dateISO.localeCompare(b.dateISO))[0];
      const day = app.day && app.day.n > 0 ? app.day : null;
      const cell = (href, label, value, note, wide) => h('a.ia-i-cell', { href, class: wide ? 'ia-i-cell--wide' : '' }, h('span.kicker', label),
        value ? h('b.num', value) : h('b.na', DATA_REQUIRED), h('small', note));
      const block = h('div.ia-i-block',
        cell(app.href('journey'), 'Project day', day ? String(day.n).padStart(3, '0') : null, day ? `Since ${String(day.label || '').toLowerCase()}, ${fmtDate(day.zero)}` : 'The project day count needs the journey record'),
        cell(app.href('intel/programme'), 'Stage now', lead ? main.map(p => p.phase).join(' · ') || lead.phase : null,
          lead ? [`Day ${dayDiff(t, lead.startISO) + 1} of ${phaseDays(lead)}, to ${fmtDate(lead.endISO)}`, done ? `${done.phase} finished ${fmtDate(done.endISO)}` : null, side.length ? `${side.map(p => p.phase).join(', ')} runs alongside` : null].filter(Boolean).join(' · ') + ' · GCC master schedule' : 'No GCC phase runs today', true),
        cell(app.href('timeline'), 'Next on record', nextTm ? (dayDiff(nextTm.dateISO, t) === 0 ? 'Today' : fmtDate(nextTm.dateISO, 'short')) : null, nextTm ? `${nextTm.label} · ${nextTm.status}` : NOT_AVAILABLE),
        cell(app.href('intel/programme'), 'Construction start', constr ? String(daysUntil(constr.startISO)) : null, constr ? `days to ${fmtDate(constr.startISO)} · ${constr.phase}, GCC master schedule` : DATA_REQUIRED));

      const openRfi = rfis.filter(r => r.status !== 'Closed');
      const review = subs.filter(s => s.status === 'Under review');
      const high = risks.filter(r => r.rating === 'High');
      const openDec = decisions.filter(d => d.status !== 'Closed');
      const notSent = fw.filter(f => f.status === 'Not yet sent');
      return section('Where the project stands', block, ruler(gcc),
        kpis([
          { label: 'Open actions', value: actions.length, note: `${late.length} late today`, tone: late.length ? 'alert' : '', href: app.href('intel/backlog') },
          { label: 'RFIs not closed', value: openRfi.length, note: openRfi.map(r => r.status).join(' · ') || 'All closed', href: app.href('intel/rfi') },
          { label: 'Submittals under review', value: review.length, note: `of ${subs.length} on the register`, href: app.href('intel/submittals') },
          { label: 'High risks', value: high.length, note: `score 15 or more, of ${risks.length}`, tone: high.length ? 'alert' : '', href: app.href('intel/risks') },
          { label: 'Decisions not closed', value: openDec.length, note: `of ${decisions.length} in the decision log`, href: app.href('intel/decisions') },
        ]),
        { note: 'The GCC master schedule against today, and the registers in brief. Select any figure to open its register.' });
    }

    /** The GCC phases on one ruler: sequential phases share a lane, parallel ones take the next. */
    function ruler(rows) {
      if (!rows.length) return h('p.small.ia-empty', 'The programme phases are not in the record.');
      const s0 = toDate(rows.reduce((m, p) => (p.startISO < m ? p.startISO : m), '9999')), s1 = toDate(rows.reduce((m, p) => (p.endISO > m ? p.endISO : m), '0000'));
      const t0 = new Date(s0.getFullYear(), s0.getMonth(), 1), t1 = new Date(s1.getFullYear(), s1.getMonth() + 1, 1);
      const x = d => ((toDate(d) - t0) / (t1 - t0)) * 100;
      const lanes = [];
      for (const p of rows.slice().sort((a, b) => a.startISO.localeCompare(b.startISO) || a.order - b.order)) {
        const li = lanes.findIndex(l => l[l.length - 1].endISO <= p.startISO);
        if (li < 0) lanes.push([p]); else lanes[li].push(p);
      }
      const months = []; for (const c = new Date(t0); c < t1; c.setMonth(c.getMonth() + 1)) months.push(new Date(c));
      const nowX = now >= t0 && now <= t1 ? x(now) : null;
      const no = p => String(p.order + 1).padStart(2, '0');
      const seg = p => { const st = phaseState(p, now);
        return h('button.ia-i-seg', { type: 'button', class: 'is-' + st.key, style: { left: x(p.startISO) + '%', width: Math.max(0.8, x(p.endISO) - x(p.startISO)) + '%' },
          'aria-label': `${p.phase}, ${fmtDate(p.startISO)} to ${fmtDate(p.endISO)}, ${st.word}`, onclick: () => app.openEntity('programmePhases:' + p.id) }, h('span', no(p))); };
      return h('figure.ia-i-ruler',
        h('div.ia-i-ruler-draw',
          h('div.ia-i-ruler-grid', { 'aria-hidden': 'true' }, months.map(m => h('i', { style: { left: x(m) + '%' } }))),
          lanes.map(l => h('div.ia-i-lane', l.map(seg))),
          nowX != null ? h('div.ia-i-today', { style: { left: nowX + '%' } }, h('span', 'Today')) : null,
          h('div.ia-i-months', { 'aria-hidden': 'true' }, months.map((m, i) => h('span', { style: { left: x(m) + '%' }, class: [m.getMonth() === 0 || i === 0 ? 'is-year' : '', m.getMonth() % 3 === 0 || i === 0 ? 'is-q' : ''].join(' ').trim() || null },
            MONTH(m, { month: 'short' }).slice(0, 3), m.getMonth() === 0 || i === 0 ? h('em', String(m.getFullYear())) : null)))),
        h('ol.ia-i-phases', rows.map(p => { const st = phaseState(p, now);
          return h('li', h('button', { type: 'button', onclick: () => app.openEntity('programmePhases:' + p.id) },
            h('span.ia-i-ph-n', no(p)), h('span.ia-i-ph-t', p.phase), h('span.ia-i-ph-d', h('span', `${fmtDate(p.startISO, 'short')} – ${fmtDate(p.endISO)}`), h('span.status.status--' + st.key, st.word)))); })),
        h('figcaption.small', 'GCC Project Master Schedule, phase by phase. Sequential phases share a line; the mock-up rooms and the second construction package run alongside.',
          ' ', h('a.more', { href: app.href('intel/programme') }, 'Both schedules')));
    }

    /* ---------- who owes what ---------- */
    function owes() {
      const P = parties.slice().sort((a, b) => a.order - b.order);
      const max = Math.max(1, ...P.map(p => actions.filter(a => a.partyCode === p.code).length));
      const cols = P.map(p => {
        const mine = actions.filter(a => a.partyCode === p.code);
        const l = mine.filter(isLate), w = mine.filter(a => a.status === 'Waiting' && !isLate(a));
        const worst = l.slice().sort(byUrgency)[0];
        const pct = n => (n / max * 100).toFixed(2) + '%';
        return h('button.ia-i-party', { type: 'button', onclick: () => openParty(app, p.code), 'aria-label': `${p.name}: ${mine.length} open actions, ${l.length} late. Open the list.` },
          h('span.kicker', p.role),
          h('b.ia-i-party-n', p.name),
          h('span.ia-i-figs',
            h('span', h('b.num', String(mine.length)), h('small', 'open')),
            h('span.is-alert', h('b.num', String(l.length)), h('small', 'late')),
            h('span', h('b.num', String(mine.filter(a => a.status === 'Waiting').length)), h('small', 'waiting'))),
          h('span.ia-stack', { 'aria-hidden': 'true' }, h('i.is-late', { style: { width: pct(l.length) } }), h('i.is-wait', { style: { width: pct(w.length) } }), h('i', { style: { width: pct(mine.length - l.length - w.length) } })),
          h('span.small.ia-i-worst', worst ? [h('span', 'Most overdue: '), worst.shortTitle || worst.task, ` · ${lateText(worst)}`] : 'Nothing late'));
      });
      return section('Who owes what', h('div.ia-i-parties', cols),
        h('div.ia-legend',
          h('p.ia-legend-line', h('span', h('i.ia-key.is-late'), 'Late'), h('span', h('i.ia-key.is-wait'), 'Waiting'), h('span', h('i.ia-key'), 'Other open actions')),
          h('p.small', 'Late means past the due date in the action register, worked out today.')),
        { note: 'Open actions in the register by the party that owes them. Select a party for its list.' });
    }

    /* ---------- what needs attention ---------- */
    function attention() {
      const P = Object.fromEntries(parties.map(p => [p.code, p]));
      const actRow = a => row(app, { ref: 'actions:' + a.id, ...(isLate(a) ? { lead: lateDays(a) || '', leadNote: lateDays(a) ? 'd late' : 'overdue' } : a.dueISO ? dateLead(a.dueISO) : { lead: '', leadNote: a.dueText || 'no date' }), tone: isLate(a) ? 'alert' : '',
        title: a.shortTitle || a.task, meta: [a.id, P[a.partyCode]?.short || a.party, a.dueISO ? 'due ' + fmtDate(a.dueISO) : a.dueText, PRIORITY[a.priority], a.status].filter(Boolean).join(' · '), areas: areasOf('actions:' + a.id) });
      const caRow = r => { const st = clientShown(r);
        return row(app, { ref: 'clientActions:' + r.id, ...dateLead(r.dueISO), tone: st === 'Overdue' ? 'alert' : '',
          title: r.item, meta: ['Client item', r.source, r.owner, st].filter(Boolean).join(' · '), areas: areasOf('clientActions:' + r.id) }); };
      const clientSide = code => {
        const p = P[code] || { name: code, role: '' };
        const mine = actions.filter(a => a.partyCode === code).sort(byUrgency);
        const key = code === 'A' ? /AICHT/ : /Operator/;
        const items = client.filter(r => key.test(r.owner || '') && clientOpen(r)).sort((a, b) => (Number(clientShown(b) === 'Overdue') - Number(clientShown(a) === 'Overdue')) || String(a.dueISO || '9').localeCompare(String(b.dueISO || '9')));
        return h('div.ia-i-side',
          h('h3.ia-sub', h('span', p.name), h('small', `${mine.length} actions, ${mine.filter(isLate).length} late · ${items.length} client items to give`)),
          rowList(mine, actRow, { limit: 3, empty: 'No open actions.' }),
          items.length ? rowList(items, caRow, { limit: 2 }) : null);
      };
      return section('What needs attention',
        h('div.ix-two',
          h('div', h('h3.ia-sub', h('span', 'Overdue'), h('small', `${late.length} actions past their due date, most days late first`)), rowList(late, actRow, { limit: 9, empty: 'No action is late today.' })),
          h('div', clientSide('A'), clientSide('O'))),
        { note: 'Every late action, and what the client and the Operator still have to give. Each line opens its record.' });
    }

    /* ---------- risks and decisions ---------- */
    function risksDecisions() {
      const top = risks.filter(r => r.rating === 'High').sort((a, b) => b.score - a.score);
      const openDec = decisions.filter(d => d.status !== 'Closed').sort((a, b) => String(b.dateISO || '').localeCompare(String(a.dateISO || '')));
      return section('Risks and decisions',
        h('div.ix-two',
          h('div', h('h3.ia-sub', h('span', 'Top risks'), h('small', 'Likelihood × impact of 15 or more')),
            rowList(top, r => row(app, { ref: 'risks:' + r.id, lead: r.score, leadNote: `${r.likelihood} × ${r.impact}`, tone: 'alert', title: r.risk,
              meta: [r.id, r.category, r.owner, r.status, r.trend].filter(Boolean).join(' · '), areas: areasOf('risks:' + r.id) }), { limit: 5 }),
            h('p', h('a.more', { href: app.href('intel/risks') }, 'Risk register'))),
          h('div', h('h3.ia-sub', h('span', 'Decisions not closed'), h('small', 'Status in the decision log’s own words')),
            rowList(openDec, d => row(app, { ref: 'decisions:' + d.id, ...dateLead(d.dateISO), title: d.decision,
              meta: [d.id, d.by, d.status].filter(Boolean).join(' · '), areas: areasOf('decisions:' + d.id) }), { limit: 5, empty: 'Every decision on record is closed.' }),
            h('p', h('a.more', { href: app.href('intel/decisions') }, 'Decision log')))));
    }

    /* ---------- latest on record ---------- */
    function latest() {
      const items = updates?.items || (Array.isArray(updates) ? updates : null);
      let rows;
      if (items?.length) {
        rows = items.slice().sort((a, b) => String(b.date || b.dateISO || '').localeCompare(String(a.date || a.dateISO || ''))).slice(0, 6).map(it => {
          const date = it.date || it.dateISO, ref = (it.refs || [])[0];
          return h('li.ia-i-news', h('span.ia-i-news-d', h('b.num', date ? fmtDate(date, 'short') : ''), h('small', date ? String(toDate(date).getFullYear()) : '')),
            h('div', h('b', it.title || ''), it.text ? h('p', it.text) : null,
              h('div.ia-i-news-f', it.kind ? h('span.status.status--' + (/written record/i.test(it.kind) ? 'done' : 'wait'), it.kind) : null,
                places(app, (it.areas || []).filter(Boolean), { label: 'In the world' }),
                ref && data.entity(ref) ? h('button.more', { type: 'button', onclick: () => app.openEntity(ref) }, 'Open the record') : null)));
        });
      } else {
        // the record's own dated items, newest first: timeline milestones up to today, documents, decisions
        const pool = [
          ...tms.filter(m => m.dateISO && toDate(m.dateISO) <= t).map(m => ({ ref: 'timelineMilestones:' + m.id, date: m.dateISO, title: m.label, st: m.status, meta: m.ref })),
          ...docs.filter(d => d.dateISO).map(d => ({ ref: 'documents:' + d.id, date: d.dateISO, title: d.title, st: d.status, meta: [d.ref, `${P(d.fromCode)} to ${P(d.toCode)}`].filter(Boolean).join(' · ') })),
          ...decisions.filter(d => d.dateISO).map(d => ({ ref: 'decisions:' + d.id, date: d.dateISO, title: d.decision, st: d.status, meta: `Decision ${d.id} · ${d.by}` })),
        ].sort((a, b) => b.date.localeCompare(a.date) || a.ref.localeCompare(b.ref)).slice(0, 8);
        rows = pool.map(it => { const e = data.entity(it.ref);
          return h('li.ia-i-news', h('span.ia-i-news-d', h('b.num', fmtDate(it.date, 'short')), h('small', String(toDate(it.date).getFullYear()))),
            h('div', h('button.ia-i-news-t', { type: 'button', onclick: () => app.openEntity(it.ref) }, it.title),
              h('div.ia-i-news-f', h('span.kicker', e ? collectionLabel(e._coll) : ''), it.st ? status(it.st) : null, it.meta ? h('span.small', it.meta) : null, places(app, areasOf(it.ref)))));
        });
      }
      return section('Latest on record', h('ol.ia-i-newslist', rows),
        h('p', h('a.more', { href: app.href('timeline') }, 'The project timeline')),
        { note: items?.length ? (updates.note || 'The latest written items found in the project record.') : 'The newest dated items in the registers: milestones reached, documents received and issued, decisions.' });
      function P(code) { return parties.find(p => p.code === code)?.short || code || ''; }
    }

    /* ---------- where the work is ---------- */
    function work() {
      const ids = new Set(actions.map(a => 'actions:' + a.id));
      const list = AREA_ORDER.map(id => {
        const refs = data.related('area:' + id).map(r => r.ref);
        const acts = refs.filter(r => ids.has(r)).map(r => data.entity(r)).filter(Boolean);
        return { id, open: acts.length, late: acts.filter(isLate).length, records: refs.length };
      }).filter(x => x.records > 0).sort((a, b) => b.open - a.open || b.records - a.records);
      if (!list.length) return section('Where the work is', h('p.small.ia-empty', 'The record links no action to a place yet.'));
      const max = Math.max(1, ...list.map(x => x.open));
      return section('Where the work is',
        h('div.ia-i-places', list.map(x => h('a.ia-i-place', { href: areaHref(app, x.id) },
          h('span.ia-i-place-n', areaName(x.id)),
          h('span.ia-stack', { 'aria-hidden': 'true' }, h('i.is-late', { style: { width: (x.late / max * 100).toFixed(2) + '%' } }), h('i', { style: { width: ((x.open - x.late) / max * 100).toFixed(2) + '%' } })),
          h('span.ia-i-place-v', h('b.num', String(x.open)), h('small', x.late ? `open, ${x.late} late` : 'open')),
          h('span.small.ia-i-place-r', `${x.records} records`)))),
        { note: 'Open actions by the place in the world they concern, from the project graph. Select a place to enter it.' });
    }

    /* ---------- the registers ---------- */
    function registers() {
      const fig = {
        programme: () => { const c = gcc.filter(p => /construction/i.test(p.phase)).sort((a, b) => a.startISO.localeCompare(b.startISO))[0]; return c ? [`${daysUntil(c.startISO)}`, 'days to construction start'] : null; },
        lookahead: () => [String(look.length), `time slots over ${new Set(look.map(l => l.dayOrder)).size} days`],
        cost: () => { const r = cs.find(x => x.id === 'cs-ce-gcc-estimate-excl-vat') || cs.find(x => /total budget/i.test(x.label)); return r ? [r.amountEGP ? fmtMoney(r.amountEGP) : 'EGP ' + r.valueText, r.label] : null; },
        procurement: () => boq.length ? [`${boq.filter(b => b.sfStatus === 'Received').length} of ${boq.length - 1}`, 'Studio Five BOQs received'] : null,
        design: () => disc.length ? [String(disc.reduce((n, d) => n + (d.lateItems || []).length, 0)), `late items across ${disc.length} disciplines`] : null,
        submittals: () => [String(subs.filter(s => s.status === 'Under review').length), `under review, of ${subs.length}`],
        rfi: () => [String(rfis.filter(r => r.status !== 'Closed').length), `not closed, of ${rfis.length}`],
        documents: () => [String(docs.length), 'documents on the register'],
        mom: () => { const m = meetings.filter(x => x.meetingDateISO && toDate(x.meetingDateISO) >= t).sort((a, b) => a.meetingDateISO.localeCompare(b.meetingDateISO))[0]; return m ? [m.id, `${fmtDate(m.meetingDateISO, 'short')} · ${m.status}`] : [String(meetings.length), 'meetings on record']; },
        backlog: () => [String(actions.length), `open actions, ${late.length} late`],
        checklists: () => { const o = client.filter(clientOpen); return [String(o.length), `client items open, ${o.filter(r => clientShown(r) === 'Overdue').length} overdue`]; },
        risks: () => [String(risks.filter(r => r.rating === 'High').length), `high risks, of ${risks.length}`],
        decisions: () => [String(decisions.filter(d => d.status !== 'Closed').length), `not closed, of ${decisions.length}`],
        reports: () => { const a = zones.filter(z => z.id !== 'P0' && (z.stages || []).some(s => s.code === 'a')).length; return zones.length ? [`${zones.length}`, `zones · ${a} in design`] : null; },
      };
      const groups = [...new Set(MODULES.map(m => m.group))];
      return section('Every register',
        h('div.ia-i-regs', groups.map(g => h('div.ia-i-reggroup', h('span.kicker.ia-i-regk', g),
          h('div.ia-i-tiles', MODULES.filter(m => m.group === g).map(m => { let f = null; try { f = fig[m.id]?.(); } catch (e) { f = null; }
            return h('a.tile.ia-i-tile', { href: app.href('intel/' + m.id) }, h('b', m.title), h('p', m.hint),
              h('span.ia-i-fig', f ? [h('b.num', f[0]), h('small', f[1])] : na(NOT_AVAILABLE))); }))))),
        { note: 'One live figure from each register. Each register opens with its full record, and every line in it opens its source.' });
    }

    /* ---------- doors ---------- */
    function doors() {
      const d = (href, kicker, title, text) => h('a.tile', { href }, h('span.kicker', kicker), h('b', title), h('p', text));
      return section('Elsewhere in the project',
        h('div.cols-4.ia-i-doors',
          d(app.href('graph'), 'Connections', 'Project Graph', 'How every action, RFI, decision and cost line connects to the places of the world.'),
          d(app.href('timeline'), 'Time', 'Project Timeline', 'What has happened, what is happening now, and what comes next.'),
          d(app.href('map'), 'The world', 'Master Plan', 'Every zone of the project as a place you can enter.'),
          d('workspace.html', 'Source', 'Document workspace', 'The working registers every figure on this site is generated from.')));
    }
  },
};
