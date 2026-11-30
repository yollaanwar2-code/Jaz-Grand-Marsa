// Look-ahead: GCC's plan for the coming working days as a calm day-by-day agenda. Each day carries
// its tag, a drawing of how the day is filled, and its time slots: what to do, what kind of step it
// is (the record's own word: Send, Meeting, Chase, Review), the action behind it with its status
// worked out today, the client inputs it forwards, its source emails and the places it concerns.
// Days are dated from their own text ("Sun 29 Nov", "6 to 10 Dec") in the year of the record.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, today, toDate, dayDiff, DATA_REQUIRED } from '../../core/format.js';
import { pageHead, section, kpis, narrative, status, out } from './kit.js';
import { areasOf, places, isLate, lateDays, safe, asOfLine, scrollToEl, areaHref, areaName } from './index.js';

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const KINDS = ['Send', 'Meeting', 'Chase', 'Review'];
const kindKey = k => String(k || '').toLowerCase().replace(/[^a-z]/g, '') || 'other';

/** A day and month read from the record, placed in the year that is nearest to the record's date. */
function inYear(d, mon, ref) {
  let dt = new Date(ref.getFullYear(), mon, d);
  if (dt - ref > 183 * 864e5) dt = new Date(ref.getFullYear() - 1, mon, d);
  else if (ref - dt > 183 * 864e5) dt = new Date(ref.getFullYear() + 1, mon, d);
  return dt;
}
/** "Sun 29 Nov" -> [29 Nov, 29 Nov]; "6 to 10 Dec" -> [6 Dec, 10 Dec]; anything else -> null. */
function dayRange(text, ref) {
  const s = String(text || '');
  let m = /(\d{1,2})\s*(?:to|–|-)\s*(\d{1,2})\s+([A-Za-z]{3})/.exec(s);
  if (m && MONTHS[m[3].toLowerCase()] != null) return [inYear(+m[1], MONTHS[m[3].toLowerCase()], ref), inYear(+m[2], MONTHS[m[3].toLowerCase()], ref)];
  m = /(\d{1,2})\s+([A-Za-z]{3})/.exec(s);
  if (m && MONTHS[m[2].toLowerCase()] != null) { const d = inYear(+m[1], MONTHS[m[2].toLowerCase()], ref); return [d, d]; }
  return null;
}
const timeRange = s => { const m = /(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]] : null; };
const wd = d => d.toLocaleDateString('en-GB', { weekday: 'short' });
const mon = d => d.toLocaleDateString('en-GB', { month: 'short' });

export default {
  id: 'lookahead', title: 'Look-ahead', css: ['world/css/intel-a.css'],

  async render(root, { id, query }, app) {
    const project = await data.project();
    const C = n => data.collection(n).catch(() => []);
    const [look, actions, fw, parties] = await Promise.all(['lookAhead', 'actions', 'forwardingCheck', 'parties'].map(C));
    const rec = await data.loadOptional('record');
    const ref = toDate(project.generated) || today(), t = today();
    const A = new Map(actions.map(a => [a.id, a])), F = new Map(fw.map(f => [f.id, f]));

    // days, in the record's order, each dated from its own heading
    const days = [...new Set(look.map(l => l.dayOrder))].sort((a, b) => a - b).map(n => {
      const slots = look.filter(l => l.dayOrder === n).sort((a, b) => a.slotOrder - b.slotOrder);
      const r = dayRange(slots[0].day, ref);
      const state = !r ? 'none' : r[1] < t ? 'past' : r[0] <= t ? 'now' : 'next';
      return { n, text: slots[0].day, tag: slots[0].dayTag, slots, range: r, state };
    });
    const timed = look.map(l => timeRange(l.time)).filter(Boolean);
    const H0 = timed.length ? Math.floor(Math.min(...timed.map(x => x[0])) / 60) * 60 : 9 * 60, H1 = timed.length ? Math.ceil(Math.max(...timed.map(x => x[1])) / 60) * 60 : 16 * 60;

    root.classList.add('ia', 'ia-l');
    const intro = rec?.views?.la?.parties?.vs?.find(b => b.type === 'text')?.text || '';
    root.append(pageHead({
      kicker: 'Time · Look-ahead',
      title: 'Look-ahead',
      lead: (intro.match(/^[^.]*\./) || [])[0] || 'GCC’s plan for the coming working days, a time slot for each action.',
      asOf: asOfLine(project),
    }));

    const filter = { kind: '' };
    const agenda = h('div.ia-l-agenda');
    root.append(safe('Look-ahead figures', () => figures()), safe('The days', () => week()), safe('Agenda', () => section('Day by day', kindChips(), agenda, { id: 'ia-l-agenda', note: 'Select a step for its action and source; the links open the source emails. Days already past are folded.' })));
    drawAgenda();
    root.append(safe('In the world', () => world()));

    /* ---------- figures ---------- */
    function figures() {
      const todayDay = days.find(d => d.state === 'now');
      const acts = [...new Set(look.map(l => l.actionId).filter(Boolean))].map(i => A.get(i)).filter(Boolean);
      const fwIds = [...new Set(look.flatMap(l => l.forwardingIds || []))].map(i => F.get(i)).filter(Boolean);
      const notSent = fwIds.filter(f => f.status === 'Not yet sent');
      const first = days.find(d => d.range), last = [...days].reverse().find(d => d.range);
      return kpis([
        { label: 'Time slots', value: look.length, note: first && last ? `${days.length} days in the plan, ${fmtDate(first.range[0], 'short')} to ${fmtDate(last.range[1])}` : `${days.length} days in the plan` },
        { label: todayDay ? `Today · ${todayDay.text}` : 'Today', value: todayDay ? todayDay.slots.length : 0, note: todayDay ? `slots · ${todayDay.tag}` : 'No slot is planned for today', tone: todayDay ? 'now' : '' },
        { label: 'Actions in the plan, late', value: acts.filter(isLate).length, note: `of ${acts.length} open actions the plan works on`, tone: acts.some(isLate) ? 'alert' : '' },
        { label: 'Client inputs to forward', value: notSent.length, note: `of ${fwIds.length} received from AICHT or the Operator, not yet sent to Studio Five` },
      ]);
    }

    /* ---------- the week strip ---------- */
    function week() {
      return h('nav.ia-l-week', { 'aria-label': 'Days in the plan' }, days.map(d => {
        const r = d.range;
        const num = r ? (r[0].getTime() === r[1].getTime() ? String(r[0].getDate()) : `${r[0].getDate()}–${r[1].getDate()}`) : '';
        return h('button.ia-l-wd', { type: 'button', class: 'is-' + d.state, 'aria-label': `${d.text}, ${d.tag}, ${d.slots.length} slots`, onclick: () => { openDay(d.n); scrollToEl(root.querySelector('#ia-l-day-' + d.n)); } },
          h('span.ia-l-wd-w', r ? (r[0].getTime() === r[1].getTime() ? wd(r[0]) : `${wd(r[0])}–${wd(r[1])}`) : d.text),
          h('b.num', num || '·'), h('span.ia-l-wd-m', r ? mon(r[0]) : ''),
          h('small', d.state === 'now' ? (r && r[0].getTime() === r[1].getTime() ? 'Today' : 'This week') : `${d.slots.length} slots`),
          h('span.ia-l-wd-t', d.tag));
      }));
    }

    /* ---------- kind filter ---------- */
    function kindChips() {
      const present = KINDS.filter(k => look.some(l => l.kind === k)).concat([...new Set(look.map(l => l.kind))].filter(k => k && !KINDS.includes(k)));
      const box = h('div.ia-l-tools',
        h('div.chips', { role: 'group', 'aria-label': 'Kind of step' }, [['', 'All steps'], ...present.map(k => [k, `${k} · ${look.filter(l => l.kind === k).length}`])].map(([k, l]) => {
          const b = h('button.chip', { type: 'button', 'aria-pressed': String(k === filter.kind), onclick: () => { filter.kind = k; [...b.parentNode.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawAgenda(); } }, k ? h('i.ia-l-k', { class: 'is-' + kindKey(k) }) : null, l);
          return b; })));
      return box;
    }

    /* ---------- the agenda ---------- */
    const opened = new Set(days.filter(d => d.state !== 'past').map(d => d.n));
    function openDay(n) { if (!opened.has(n)) { opened.add(n); drawAgenda(); } }
    function drawAgenda() {
      set(agenda, days.map(d => {
        const r = d.range, single = r && r[0].getTime() === r[1].getTime();
        const shown = d.slots.filter(l => !filter.kind || l.kind === filter.kind);
        const isOpen = opened.has(d.n);
        const when = d.state === 'past' ? 'Past' : d.state === 'now' ? (single ? 'Today' : 'This week') : r ? `In ${dayDiff(r[0], t)} day${dayDiff(r[0], t) === 1 ? '' : 's'}` : '';
        const dayAreas = areasOf(d.slots.flatMap(l => ['lookAhead:' + l.id, l.actionId && 'actions:' + l.actionId]));
        return h('section.ia-l-day', { id: 'ia-l-day-' + d.n, class: 'is-' + d.state },
          h('header.ia-l-dh',
            h('div.ia-l-date', h('span.ia-l-date-w', r ? (single ? r[0].toLocaleDateString('en-GB', { weekday: 'long' }) : `${wd(r[0])} to ${wd(r[1])}`) : ''),
              h('b.num', r ? (single ? String(r[0].getDate()) : `${r[0].getDate()}–${r[1].getDate()}`) : d.text), h('span.ia-l-date-m', r ? r[0].toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '')),
            h('div.ia-l-dmeta', h('span.kicker', when), h('b.ia-l-tag', d.tag), h('span.small', `${d.slots.length} slot${d.slots.length === 1 ? '' : 's'} · ${[...new Set(d.slots.map(l => l.kind))].join(', ')}`),
              places(app, dayAreas, { label: 'In the world', max: 5 }),
              d.state === 'past' ? h('button.more.ia-l-fold', { type: 'button', 'aria-expanded': String(isOpen), onclick: () => { if (opened.has(d.n)) opened.delete(d.n); else opened.add(d.n); drawAgenda(); } }, isOpen ? 'Fold this day' : 'Show this day') : null)),
          isOpen ? h('div.ia-l-dbody', ruler(d), shown.length ? h('ol.ia-l-slots', shown.map(slot)) : h('p.small.ia-empty', `No ${filter.kind ? filter.kind.toLowerCase() + ' step' : 'step'} on this day.`)) : null);
      }));
    }

    /** How the day is filled: each timed slot on a line from the first to the last hour of the plan. */
    function ruler(d) {
      const ts = d.slots.map(l => ({ l, r: timeRange(l.time) })).filter(x => x.r);
      if (!ts.length) return null;
      const x = m => ((m - H0) / (H1 - H0)) * 100;
      const hours = []; for (let m = H0; m <= H1; m += 60) hours.push(m);
      return h('div.ia-l-ruler', { 'aria-hidden': 'true' },
        h('div.ia-l-ruler-in', hours.map(m => h('i', { style: { left: x(m) + '%' } }, h('span', String(m / 60).padStart(2, '0')))),
          ts.map(({ l, r }) => h('span.ia-l-block', { class: ['is-' + kindKey(l.kind), filter.kind && l.kind !== filter.kind ? 'is-dim' : ''].join(' '), style: { left: x(r[0]) + '%', width: Math.max(0.6, x(r[1]) - x(r[0])) + '%' }, title: `${l.time} · ${l.kind} · ${l.title}` }))));
    }

    function slot(l) {
      const a = l.actionId ? A.get(l.actionId) : null;
      const recRef = a ? 'actions:' + a.id : 'lookAhead:' + l.id;
      const inputs = (l.forwardingIds || []).map(i => F.get(i)).filter(Boolean);
      const links = [...(a?.refLinks || []), ...inputs.filter(f => f.link).map(f => ({ label: f.shortLabel || 'Source email', url: f.link }))];
      const seen = new Set(); const uniq = links.filter(k => k?.url && !seen.has(k.url) && seen.add(k.url));
      const ast = a ? (isLate(a) ? (lateDays(a) ? `Overdue · ${lateDays(a)} d late` : 'Overdue') : a.status) : null;
      return h('li.ia-l-slot', { id: 'ia-l-slot-' + l.id, dataset: { ref: recRef } },
        h('div.ia-l-time', h('b', l.time || ''), h('span.ia-l-kind', h('i.ia-l-k', { class: 'is-' + kindKey(l.kind) }), l.kind || '')),
        h('div.ia-l-main',
          h('button.ia-l-title', { type: 'button', onclick: () => app.openEntity(recRef) }, l.title),
          l.note ? h('p.ia-l-note', l.note) : null,
          h('div.ia-l-links',
            a ? h('button.ia-l-act', { type: 'button', onclick: () => app.openEntity('actions:' + a.id) }, h('span.ia-l-id', a.id), status(ast)) : h('span.ia-l-act.is-local', h('span.ia-l-id', l.itemRef || ''), h('span.small', 'Not an action in the register')),
            inputs.map(f => h('button.ia-l-in', { type: 'button', onclick: () => app.openEntity('forwardingCheck:' + f.id) }, h('span', f.shortLabel || f.item), status(f.status))),
            uniq.map(k => out(k.url, String(k.label || 'Email').replace(/\s*↗\s*$/, '')))),
          places(app, areasOf(['lookAhead:' + l.id, a && 'actions:' + a.id]))));
    }

    /* ---------- in the world ---------- */
    function world() {
      const counts = new Map();
      for (const l of look) for (const aid of areasOf(['lookAhead:' + l.id, l.actionId && 'actions:' + l.actionId])) counts.set(aid, (counts.get(aid) || 0) + 1);
      const list = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      if (!list.length) return null;
      return section('Where the plan touches the world',
        h('div.ia-l-world', list.map(([aid, n]) => h('a.ia-l-place', { href: areaHref(app, aid) }, h('b', areaName(aid)), h('span', h('b.num', String(n)), h('small', n === 1 ? 'slot' : 'slots'))))),
        { note: 'The places the planned steps concern, from the project graph. Select one to enter it.' });
    }

    /* ---------- focus: #/intel/lookahead/<slot id or action id> ---------- */
    if (id) {
      const target = look.find(l => l.id === id) || look.find(l => l.actionId === id);
      if (target) {
        openDay(target.dayOrder);
        setTimeout(() => { const el = root.querySelector('#ia-l-slot-' + CSS.escape(target.id)); if (el) { el.classList.add('is-focus'); scrollToEl(el); } }, 80);
        app.openEntity(target.actionId ? 'actions:' + target.actionId : 'lookAhead:' + target.id);
      }
    } else {
      const now = days.find(d => d.state === 'now');
      if (now && days.indexOf(now) > 0 && query?.today !== '0') { /* the first day ahead stays where it is: the page opens at the top */ }
    }
  },
};
