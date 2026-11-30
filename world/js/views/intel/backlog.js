// Backlog: every action raised on the project, open and closed, in one register.
// Who owes it, when it was due (lateness worked out today in the browser), where it comes from,
// and which places of the world it concerns. Sorted like the workspace: late first, then the
// most days late, then priority. The board is summarised as figures, not as a kanban.
//
// This file also exports the small helpers the other "Meetings" and "Control" registers of this
// set share (mom, checklists, risks, decisions): lateness, party names, places in the world,
// the status scale, focus of a row.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { pageHead, section, kpis, table, status, party, out, bars, fmtDate, today, toDate, DATA_REQUIRED } from './kit.js';

/* ---------------------------------------------------------------- shared helpers */

export const CODES = ['G', 'A', 'S', 'O'];
export const PRI = { P1: 'High', P2: 'Medium', P3: 'Low' };
const PRI_N = { P1: 1, P2: 2, P3: 3 };
const STATUS_N = { 'To Do': 1, 'In Progress': 2, Waiting: 3, Done: 4, Cancelled: 5 };
// Names of the places of the world, used only when the area file itself is not loaded yet.
const AREA_NAME = { rooms: 'Guest rooms', restaurant: 'Restaurant', kitchen: 'Kitchen', rooftop: 'Rooftop bar', pool: 'Swimming pool', landscape: 'Landscape', spa: 'Spa', staff: 'Staff accommodation', site: 'Site works', utilities: 'Utilities' };
export const AREA_ORDER = Object.keys(AREA_NAME);

/** "As recorded" line under every head: the build date of the record, and the day lateness is counted to. */
export function asOfLine(project) {
  const gen = project?.generated;
  const t = today();
  return [gen ? `As recorded ${fmtDate(gen)}` : 'Record date not available', `lateness counted to ${fmtDate(t)}`].join(' · ');
}

/** Action lateness, exactly as the workspace computes it. */
export const lateDays = a => (a?.dueISO ? Math.max(0, Math.round((today() - toDate(a.dueISO)) / 864e5)) : 0);
export const isLate = a => lateDays(a) > 0 || !!a?.forcedLate;
export const actionCmp = (a, b) => (isLate(b) - isLate(a)) || (lateDays(b) - lateDays(a)) || ((PRI_N[a.priority] || 9) - (PRI_N[b.priority] || 9));
/** Client action item: shown status ("Overdue" is never stored, it is computed). */
export const caShown = r => (r.status === 'Open' && r.dueISO && toDate(r.dueISO) < today() ? 'Overdue' : r.status);
export const caDone = s => /Delivered|Decided|Closed/.test(s || '');
const CA_ORDER = { Overdue: 0, Open: 1, Partly: 2, Waiting: 3 };
export const caCmp = (a, b) => (CA_ORDER[caShown(a)] ?? 9) - (CA_ORDER[caShown(b)] ?? 9);

/** Due cell / line of an action: lateness in days, or the record's own due text. */
export function dueNode(a, { compact = false } = {}) {
  const n = lateDays(a);
  if (isLate(a)) {
    return h('span.ic-due.ic-due--late', h('span.ic-due-l', n ? [h('b.num', String(n)), n === 1 ? ' day late' : ' days late'] : 'Overdue'),
      !compact && (a.dueISO || a.dueText) ? h('small', a.dueISO ? 'due ' + fmtDate(a.dueISO, 'short') : a.dueText) : null);
  }
  const txt = a.dueText && a.dueText !== '—' ? a.dueText : '';
  if (!txt && !a.dueISO) return h('span.ic-due.na', 'No due date');
  return h('span.ic-due', txt || fmtDate(a.dueISO, 'short'), !compact && a.dueISO && txt && !txt.includes(fmtDate(a.dueISO, 'short')) ? h('small', fmtDate(a.dueISO, 'short')) : null);
}

/** Places of the world a record concerns (graph links to area:<id>). */
export const areaName = id => data.area(id)?.short || data.area(id)?.name || AREA_NAME[id] || id;
export const areaHref = (id, app) => { const a = data.area(id); return app.href(a?.route || 'area/' + id); };
export const areasOf = ref => [...new Set(data.related(ref).filter(r => r.ref.startsWith('area:')).map(r => r.ref.slice(5)))].sort((a, b) => AREA_ORDER.indexOf(a) - AREA_ORDER.indexOf(b));
export function placeLink(id, app, label) {
  return h('a.ic-place', { href: areaHref(id, app), onclick: e => e.stopPropagation(), 'aria-label': `${areaName(id)}: go to this place in the world` }, label || areaName(id));
}
export function places(ref, app) {
  const ids = areasOf(ref);
  return ids.length ? h('span.ic-places', ids.map(id => placeLink(id, app))) : null;
}
/** Places shared by a set of records, with how many of them concern each one. */
export function placeTally(refs, app, { title = 'In the world' } = {}) {
  const n = {};
  for (const r of refs) for (const id of areasOf(r)) n[id] = (n[id] || 0) + 1;
  const ids = Object.keys(n).sort((a, b) => n[b] - n[a] || AREA_ORDER.indexOf(a) - AREA_ORDER.indexOf(b));
  if (!ids.length) return null;
  return h('div.ic-tally', h('span.kicker', title),
    h('div.ic-tally-list', ids.map(id => h('a.ic-tally-k', { href: areaHref(id, app), 'aria-label': `${areaName(id)}: ${n[id]} records. Go to this place in the world` }, h('span', areaName(id)), h('b.num', String(n[id]))))));
}

/** Proportional strip with a legend of figures: [{key, label, value, tone, note}] */
export function scale(items, { onPick, label = 'Counts', active } = {}) {
  const shown = items.filter(i => i.value > 0);
  return h('div.ic-scale',
    h('div.ic-scale-bar', { role: 'img', 'aria-label': `${label}: ` + items.map(i => `${i.label} ${i.value}`).join(', ') },
      shown.map(i => h('i', { class: 'ic-t--' + (i.tone || 'none'), style: { flexGrow: String(i.value) }, title: `${i.label}: ${i.value}` }))),
    legendOf(items.length, items.map(i => h(onPick ? 'button' : 'div', {
      class: 'ic-scale-k' + (active && active === i.key ? ' is-on' : ''), type: onPick ? 'button' : null,
      'aria-label': onPick ? `${i.label}: ${i.value}. Show these in the register` : null, onclick: onPick ? () => onPick(i) : null },
      h('span.ic-scale-key', h('i', { class: 'ic-t--' + (i.tone || 'none') }), h('span.kicker', i.label)),
      h('b.num', String(i.value)), i.note ? h('span.small', i.note) : null))));
}
function legendOf(n, kids) { const el = h('div.ic-scale-leg', kids); el.style.setProperty('--n', String(n)); return el; }

/** Title and detail of an action, from its short title and its full text: the full text when it reads as one
 *  sentence of moderate length; else the short title, with what the full text adds after it as the detail. */
export function titleParts(short, full) {
  short = (short || '').trim(); full = (full || '').trim();
  if (!full || full === short) return { title: short || full, detail: '' };
  if (!short) return { title: full, detail: '' };
  const head = short.replace(/…$/, '');
  if (!short.endsWith('…') && full.startsWith(head)) {
    const m = full.slice(head.length).match(/^\s*[.;:]\s+(.+)$/s);
    if (m) return { title: short, detail: m[1].charAt(0).toUpperCase() + m[1].slice(1) };
  }
  return full.length <= 160 ? { title: full, detail: '' } : { title: short, detail: full };
}

/** Put a visible label in front of each filter group of a kit table, and make the groups scroll on phones. */
export function labelFilters(tableEl) {
  for (const g of tableEl.querySelectorAll('.ix-table-tools > .chips')) {
    const w = h('div.ic-filter', h('span.kicker', g.getAttribute('aria-label') || ''));
    g.replaceWith(w); w.append(g);
  }
  return tableEl;
}
/** Press a filter chip of a kit table by group label and chip label. */
export function pressFilter(tableEl, groupLabel, chipLabel) {
  const g = [...tableEl.querySelectorAll('.ix-table-tools .chips')].find(x => x.getAttribute('aria-label') === groupLabel);
  const b = g && [...g.querySelectorAll('button')].find(x => x.dataset.v === chipLabel || x.textContent.trim().replace(/\s+\d+$/, '') === chipLabel);
  if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
  return !!b;
}
/** Scroll a register row into view, mark it, and open its record. */
export function focusRow(root, ref, app, { open = true } = {}) {
  const tr = root.querySelector(`[data-ref="${CSS.escape(ref)}"]`);
  if (!tr) return false;
  root.querySelectorAll('.ic-focus').forEach(x => x.classList.remove('ic-focus'));
  tr.classList.add('ic-focus');
  requestAnimationFrame(() => tr.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  if (open) app.openEntity(ref);
  return true;
}
/** Jump to a section of the page (buttons, not hash anchors: the hash is the route). */
export function jumps(list) {
  return h('nav.ic-jumps', { 'aria-label': 'On this page' }, list.map(([label, id]) => h('button', { type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }) }, label)));
}
/** Source cell of an action: the reference as typed and its links. */
export function sourceNode(r) {
  const links = (r.refLinks || []).filter(l => l && l.url);
  return h('span.ic-src', r.ref ? h('span', r.ref) : null, links.map(l => out(l.url, l.label || 'Email')), !links.length && r.refNote ? h('small', r.refNote) : null);
}

/** Due cell of a client action item: lateness only when the record's status is Open (the workspace rule). */
export function caDue(r) {
  const shown = caShown(r);
  if (shown === 'Overdue') { const n = Math.max(0, Math.round((today() - toDate(r.dueISO)) / 864e5)); return h('span.ic-due.ic-due--late', h('span.ic-due-l', n ? [h('b.num', String(n)), n === 1 ? ' day late' : ' days late'] : 'Overdue'), h('small', 'due ' + fmtDate(r.dueISO, 'short'))); }
  if (r.dueISO) return h('span.ic-due', (caDone(r.status) ? 'was due ' : 'due ') + fmtDate(r.dueISO, 'short'));
  return h('span.ic-due.na', 'No due date');
}

/** One line of a tick-list: box, key, text, due, status; places below. The tick is the record's own. */
export function tickLine(o, app) {
  return h('li.ic-ck-li', { class: o.done ? 'is-done' : o.late ? 'is-late' : '' },
    h('button.ic-ck-line', { type: 'button', dataset: { ref: o.ref }, onclick: () => app.openEntity(o.ref), 'aria-label': `${o.id}: ${o.title}. ${o.statusText}. Open the record` },
      h('span.ic-ck-box', { 'aria-hidden': 'true' }),
      h('span.ic-ck-id', o.id, o.tag ? h('small', o.tag) : null),
      h('span.ic-ck-t', h('b', o.title), o.detail ? h('small', o.detail) : null),
      h('span.ic-ck-due', o.due),
      h('span.ic-ck-st', status(o.statusText))),
    o.places ? h('div.ic-ck-pl', o.places) : null);
}

/* ---------------------------------------------------------------- the register */

export default {
  id: 'backlog', title: 'Backlog', css: ['world/css/intel-c.css'],
  async render(root, { id, query = {} }, app) {
    const project = await data.project();
    const [actions, closed] = await Promise.all([data.collection('actions'), data.collection('closedActions')]);

    const open = [...actions].sort(actionCmp);
    const rows = [
      ...open.map(a => ({ eref: 'actions:' + a.id, rec: a, id: a.id, open: true, ...titleParts(a.shortTitle, a.task), code: a.partyCode, owner: a.owner, pri: a.priority, status: a.status, late: isLate(a), days: lateDays(a) })),
      ...closed.map(c => ({ eref: 'closedActions:' + c.id, rec: c, id: c.id, open: false, ...titleParts(c.shortTitle, c.summary), code: '', owner: '', pri: '', status: c.status, late: false, days: 0 })),
    ];
    const lateN = open.filter(isLate).length;
    const doneN = closed.filter(c => c.status === 'Done').length, cancN = closed.filter(c => c.status === 'Cancelled').length;
    const by = (list, f) => list.filter(f).length;

    /* head and figures */
    const head = pageHead({ kicker: 'Meetings · Backlog', title: 'Backlog',
      lead: 'Every action raised on the project, open and closed, in one register: who owes it, when it was due, where it comes from and which place it concerns.',
      asOf: asOfLine(project) });
    const figs = kpis([
      { label: 'All items', value: rows.length, note: 'Open and closed' },
      { label: 'Open', value: open.length, note: `${by(open, a => a.priority === 'P1')} high priority` },
      { label: 'Overdue', value: lateN, note: 'Past the due date today', tone: lateN ? 'alert' : null },
      { label: 'Closed', value: closed.length, note: `${doneN} done · ${cancN} cancelled`, tone: 'done' },
    ]);

    /* the register (built first: the summaries above it filter it) */
    const pOpts = CODES.map(c => [c, party(c)]);
    const reg = labelFilters(table({
      app, refOf: r => r.eref, search: 'Search key, action, owner or source',
      columns: [
        { key: 'id', label: 'Key', cls: 'ic-col-key', render: r => h('span.ic-key', h('span.id', r.id), r.pri ? h('span.ic-pri', { class: 'ic-pri--' + r.pri }, PRI[r.pri] || r.pri) : null), text: r => `${r.id} ${PRI[r.pri] || ''}`, sort: r => r.id.replace(/\d+/, d => d.padStart(3, '0')) },
        { key: 'title', label: 'Action and place', cls: 'ic-col-act', render: r => h('span.ic-act', h('b', r.title), r.detail ? h('small', r.detail) : null, places(r.eref, app)), text: r => `${r.title} ${r.detail} ${areasOf(r.eref).map(areaName).join(' ')}` },
        { key: 'code', label: 'Responsible', render: r => (r.code ? h('span.ic-who', party(r.code), r.owner && r.owner !== party(r.code) ? h('small', r.owner) : null) : null), text: r => `${party(r.code)} ${r.owner}`, sort: r => CODES.indexOf(r.code) + 1 || 9 },
        { key: 'due', label: 'Due / closed', cls: 'ic-col-due', render: r => (r.open ? dueNode(r.rec) : h('span.ic-due.ic-due--ev', r.rec.evidence || '')), text: r => (r.open ? `${r.rec.dueText} ${r.days ? r.days + ' days late' : ''}` : r.rec.evidence), sort: r => (r.open ? -(r.days * 1000) + (r.rec.dueISO ? (toDate(r.rec.dueISO) - today()) / 864e5 : 500) : 99999) },
        { key: 'status', label: 'Status', cls: 'ic-col-st', render: r => status(r.status), sort: r => STATUS_N[r.status] || 9 },
        { key: 'src', label: 'Source', cls: 'ic-col-src', render: r => sourceNode(r.rec), text: r => r.rec.ref || '', sort: false },
      ],
      rows,
      filters: [
        { key: 'party', label: 'Party', options: pOpts, test: (r, v) => r.code === v },
        { key: 'status', label: 'Status', options: ['To Do', 'In Progress', 'Waiting', 'Done', 'Cancelled'], test: (r, v) => r.status === v },
        { key: 'pri', label: 'Priority', options: [['P1', 'High'], ['P2', 'Medium'], ['P3', 'Low']], test: (r, v) => r.pri === v },
        { key: 'late', label: 'Lateness', options: [['late', 'Overdue'], ['week', 'Due in 7 days'], ['undated', 'No due date']],
          test: (r, v) => (v === 'late' ? r.late : v === 'week' ? r.open && !r.late && r.rec.dueISO && (toDate(r.rec.dueISO) - today()) / 864e5 <= 7 : r.open && !r.rec.dueISO && !r.late) },
      ],
      empty: 'No action matches these filters.',
    }));
    reg.classList.add('ic-stack', 'ic-stack--bl');
    const regSec = section('The register', reg, { id: 'ic-bl-register', note: 'Open actions first, the most days late at the top, then by priority; closed and cancelled items follow with their evidence. Select a row to open its record and its connections.' });
    const goReg = () => document.getElementById('ic-bl-register')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    const filterBy = (group, label) => { pressFilter(reg, group, label); goReg(); };

    /* board summary as figures */
    const st = s => open.filter(a => a.status === s);
    const boardItems = [
      { key: 'To Do', label: 'To do', value: st('To Do').length, tone: 'next', note: `${st('To Do').filter(isLate).length} overdue` },
      { key: 'In Progress', label: 'In progress', value: st('In Progress').length, tone: 'now', note: `${st('In Progress').filter(isLate).length} overdue` },
      { key: 'Waiting', label: 'Waiting', value: st('Waiting').length, tone: 'wait', note: `${st('Waiting').filter(isLate).length} overdue` },
      { key: 'Done', label: 'Done', value: doneN, tone: 'done', note: cancN ? `and ${cancN} cancelled` : 'Closed with evidence' },
    ];
    const board = scale(boardItems, { label: 'Actions by status', onPick: i => filterBy('Status', i.key) });

    /* by party: one line per party */
    const parties = (await data.collection('parties')).slice().sort((a, b) => a.order - b.order);
    const roleOf = c => parties.find(p => p.code === c)?.role || '';
    const partyRows = CODES.map(c => { const l = open.filter(a => a.partyCode === c); return { c, l, late: l.filter(isLate), p1: l.filter(a => a.priority === 'P1'), wait: l.filter(a => a.status === 'Waiting'), oldest: Math.max(0, ...l.map(lateDays)) }; });
    const byParty = h('div.ic-pt',
      h('div.ic-pt-row.ic-pt-head', { 'aria-hidden': 'true' }, ['Party', 'Open', 'Overdue', 'High priority', 'Waiting', 'Most days late'].map(t => h('span.kicker', t))),
      partyRows.map(r => h('button.ic-pt-row', { type: 'button', onclick: () => filterBy('Party', party(r.c)), 'aria-label': `${party(r.c)}: ${r.l.length} open, ${r.late.length} overdue, ${r.p1.length} high priority, ${r.wait.length} waiting. Show in the register` },
        h('span.ic-pt-name', h('b', party(r.c)), h('small', roleOf(r.c))),
        h('b.num', { 'data-l': 'Open' }, String(r.l.length)),
        h('b.num', { 'data-l': 'Overdue', class: r.late.length ? 'ic-alert' : '' }, String(r.late.length)),
        h('b.num', { 'data-l': 'High' }, String(r.p1.length)),
        h('b.num', { 'data-l': 'Waiting' }, String(r.wait.length)),
        h('b.num', { 'data-l': 'Most late' }, r.oldest ? `${r.oldest} d` : '—'))),
      h('p.small.ic-pt-foot', 'Select a party to show its actions in the register, or ', h('a', { href: app.href('intel/checklists') }, 'open the checklists'), ' to read what each party owes as a list.'));

    /* the longest overdue */
    const oldest = open.filter(isLate).sort(actionCmp).slice(0, 8);
    const longest = oldest.length ? bars(oldest.map(a => ({ label: `${a.id} · ${a.shortTitle || a.task}`, value: lateDays(a), tone: 'alert', ref: 'actions:' + a.id, note: `${party(a.partyCode)} · ${a.status}` })), { app, fmt: v => `${v} d` }) : h('p.small', 'No action is overdue today.');

    root.append(h('div.ic.ic-bl', head, figs,
      section('The board in figures', board, { note: 'Open actions by status, with the overdue share of each, then the closed items. Select a figure to filter the register.' }),
      h('div.ix-two.ic-bl-top',
        section('By party', byParty, { note: 'Open actions only. Closed items carry no party in the record.' }),
        section('Longest overdue', h('div.ic-bl-long', longest), { note: 'Days past the due date, counted today.' })),
      regSec));

    // presets from the query (?party=G&status=Waiting&due=late) and the focused record
    if (query.party && CODES.includes(query.party)) pressFilter(reg, 'Party', party(query.party));
    if (query.status) pressFilter(reg, 'Status', query.status);
    if (query.priority) pressFilter(reg, 'Priority', PRI[query.priority] || query.priority);
    if (query.due) pressFilter(reg, 'Lateness', { late: 'Overdue', week: 'Due in 7 days', undated: 'No due date' }[query.due] || query.due);
    if (id) {
      const ref = data.entity('actions:' + id) ? 'actions:' + id : data.entity('closedActions:' + id) ? 'closedActions:' + id : null;
      if (ref) focusRow(root, ref, app); else app.toast(`${id} is not in the action register`);
    } else if (query.party || query.status || query.priority || query.due) requestAnimationFrame(goReg);
  },
};
