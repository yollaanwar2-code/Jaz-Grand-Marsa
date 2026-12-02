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
import { walkSection } from './walk.js';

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
  id: 'index', title: 'Project Intelligence', css: ['world/css/intel-home.css'],

  // The control room, kept calm: where the project stands, and four doors. Nothing else on this page.
  async render(root, route, app) {
    const project = await data.project();
    const C = async n => data.collection(n).catch(() => []);
    const [phases, actions, rfis, subs, risks, decisions, tms] = await Promise.all(
      ['programmePhases', 'actions', 'rfis', 'submittals', 'risks', 'decisions', 'timelineMilestones'].map(C));
    if (!app.day) await data.loadOptional('journey');           // the shell sets app.day from it
    const now = new Date(), t = today();
    const gcc = phases.filter(p => p.party === 'gcc').sort((a, b) => a.order - b.order);
    const lead = gcc.find(p => phaseState(p, now).key === 'now' && !/mock-up/i.test(p.phase));
    const constr = gcc.filter(p => /construction/i.test(p.phase)).sort((a, b) => a.startISO.localeCompare(b.startISO))[0];
    const nextTm = tms.filter(m => m.dateISO && toDate(m.dateISO) >= t).sort((a, b) => a.dateISO.localeCompare(b.dateISO))[0];
    const late = actions.filter(isLate);
    const openRfi = rfis.filter(r => r.status !== 'Closed');
    const review = subs.filter(s => s.status === 'Under review');
    const high = risks.filter(r => r.rating === 'High');
    const openDec = decisions.filter(d => d.status !== 'Closed');
    const day = app.day && app.day.n > 0 ? app.day : null;

    root.classList.add('ih');
    const num = (v, fallback = DATA_REQUIRED) => (v == null || v === '') ? h('b.na', fallback) : h('b.num', String(v));
    const cell = (kicker, value, note, href, go) => h('a.ih-cell', { href }, h('span.kicker', kicker), value, h('p', note), h('span.ih-go', go + ' →'));

    root.append(h('div.ih-wrap',
      h('header.ih-head',
        h('span.kicker', 'Project intelligence'),
        h('h1.ih-title', 'The project today'),
        h('p.ih-date', asOfLine(project))),
      h('div.ih-strip',
        h('a.ih-s', { href: app.href('journey') }, h('span.kicker', 'Project day'),
          num(day ? String(day.n).padStart(3, '0') : null), h('p', day ? `Since ${fmtDate(day.zero)}` : 'Needs the journey record')),
        h('a.ih-s.ih-s--wide', { href: app.href('intel/programme') }, h('span.kicker', 'Stage now'),
          h('b.ih-stage', lead ? lead.phase : DATA_REQUIRED),
          h('p', lead ? `Day ${dayDiff(t, lead.startISO) + 1} of ${phaseDays(lead)}, to ${fmtDate(lead.endISO)}` : 'No GCC phase runs today')),
        h('a.ih-s', { href: app.href('timeline') }, h('span.kicker', 'Next on record'),
          num(nextTm ? (dayDiff(nextTm.dateISO, t) === 0 ? 'Today' : fmtDate(nextTm.dateISO, 'short')) : null, NOT_AVAILABLE),
          h('p', nextTm ? nextTm.label : 'Not in the record'))),
      h('div.ih-grid',
        cell('Time', num(constr ? daysUntil(constr.startISO) : null),
          constr ? `days to construction start, ${fmtDate(constr.startISO)}` : 'Construction date is not in the record', app.href('intel/programme'), 'Programme'),
        cell('Actions', num(actions.length),
          late.length ? `open actions, ${late.length} late` : 'open actions, nothing late', app.href('intel/backlog'), 'Backlog'),
        cell('Design', num(openRfi.length),
          `RFIs not closed · ${review.length} submittals under review`, app.href('intel/rfi'), 'RFIs'),
        cell('Control', num(high.length),
          `high risks · ${openDec.length} decisions open`, app.href('intel/risks'), 'Risks & decisions')),
      h('p.ih-foot', 'Every figure is counted from the project record. Select a card to open its register.')));
    walkSection().then(el => { if (el) root.append(el); }).catch(() => {});
  },
};
