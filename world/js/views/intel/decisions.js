// Decisions: the decision log as a dated chronology (with the meetings drawn on the same line),
// the points the minutes record as decided or settled, and what is still waiting on the Owner
// (AICHT) or the Operator: client action items not yet delivered, the actions each owes, and the
// actions of others whose next step names them. Every line opens its record and its places.
//
// #/intel/decisions/<D-nn | client item | action id> focuses one record.
import { h, clamp } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { pageHead, section, kpis, status, party, out, na, fmtDate, today, toDate } from './kit.js';
import { asOfLine, actionCmp, isLate, dueNode, caShown, caDone, caCmp, caDue, places, placeTally, focusRow, jumps, titleParts, tickLine } from './backlog.js';

export default {
  id: 'decisions', title: 'Decisions', css: ['world/css/intel-c.css'],
  async render(root, { id }, app) {
    const project = await data.project();
    const [decisions, client, actions, meetings] = await Promise.all(['decisions', 'clientActions', 'actions', 'meetings'].map(c => data.collection(c)));
    const rec = await data.loadOptional('record');
    const now = today();
    const intro = rec?.views?.dl?.parties?.vs?.find(b => b.type === 'text')?.text || '';

    const dated = decisions.filter(d => d.dateISO).sort((a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id));
    const undated = decisions.filter(d => !d.dateISO);
    const settled = client.filter(r => /Decided|Closed/.test(r.status));

    /* who is waited on */
    const WHO = {
      A: { name: 'AICHT', role: 'Owner', owns: /AICHT/, names: /\bAICHT\b/ },
      O: { name: party('O'), role: 'Operator', owns: /Operator/, names: /operator|\bGM\b/i },
    };
    const wait = Object.fromEntries(Object.entries(WHO).map(([c, w]) => {
      const items = client.filter(r => !caDone(r.status) && w.owns.test(r.owner || '')).sort(caCmp);
      const owes = actions.filter(a => a.partyCode === c).sort(actionCmp);
      const waiting = actions.filter(a => a.partyCode !== c && w.names.test(a.waitingOn || '')).sort(actionCmp);
      const late = items.filter(r => caShown(r) === 'Overdue').length + owes.filter(isLate).length + waiting.filter(isLate).length;
      return [c, { ...w, items, owes, waiting, late, total: items.length + owes.length + waiting.length }];
    }));

    const head = pageHead({ kicker: 'Control · Decisions', title: 'Decisions',
      lead: 'What has been decided on the project, by whom and on what record; and what is still waiting on the Owner or the Operator to give or to decide.',
      asOf: asOfLine(project) });
    const figs = kpis([
      { label: 'Decisions on record', value: decisions.length, note: dated.length ? `Latest ${fmtDate(dated[0].dateISO, 'short')}${undated.length ? ` · ${undated.length} not dated` : ''}` : 'None dated' },
      { label: 'Settled in the minutes', value: settled.length, note: 'Client points decided or closed' },
      { label: 'Waiting on AICHT', value: wait.A.total, note: `${wait.A.late} overdue today`, tone: wait.A.late ? 'alert' : null },
      { label: 'Waiting on the Operator', value: wait.O.total, note: `${wait.O.late} overdue today`, tone: wait.O.late ? 'alert' : null },
    ]);

    /* ---------- chronology: decisions above the line, meetings below ---------- */
    const dates = [...decisions.map(d => d.dateISO), ...meetings.map(m => m.meetingDateISO)].filter(Boolean).sort();
    let chrono = null;
    if (dates.length) {
      const t0 = toDate(dates[0]); t0.setDate(t0.getDate() - 4);
      const last = toDate(dates[dates.length - 1]) > now ? toDate(dates[dates.length - 1]) : now; const t1 = new Date(last); t1.setDate(t1.getDate() + 6);
      const x = d => clamp((toDate(d) - t0) / (t1 - t0) * 100, 0, 100);
      const months = []; const c = new Date(t0.getFullYear(), t0.getMonth() + 1, 1); while (c < t1) { months.push(new Date(c)); c.setMonth(c.getMonth() + 1); }
      // one mark per date; marks whose labels would touch are lifted onto a higher level (measured in pixels)
      const W = Math.max(280, root.clientWidth || innerWidth - 36);
      const byDate = new Map(); for (const d of [...dated].sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.id.localeCompare(b.id))) (byDate.get(d.dateISO) || byDate.set(d.dateISO, []).get(d.dateISO)).push(d);
      const placed = [];
      const marks = [...byDate].map(([iso, list]) => {
        const pct = x(iso), px = pct / 100 * W, half = list.length * 23 + 4; let lvl = 0;
        while (placed.some(p => p.lvl === lvl && px - half < p.px + p.half && px + half > p.px - p.half)) lvl++;
        placed.push({ px, half, lvl });
        const edge = pct > 88 ? ' is-end' : pct < 6 ? ' is-start' : '';
        return { lvl, el: h('div.ic-dc-mk' + edge, { style: { left: pct + '%' } },
          h('span.ic-dc-lbls', list.map(d => h('button', { type: 'button', onclick: () => app.openEntity('decisions:' + d.id), 'aria-label': `${d.id}, ${fmtDate(d.dateISO)}: ${d.decision}. Open the record` }, d.id))),
          h('i.ic-dc-stem', { style: { height: (12 + lvl * 30) + 'px' } }), h('i.ic-dc-dia', { title: fmtDate(iso) })) };
      }).sort((a, b) => b.lvl - a.lvl).map(m => m.el); // higher marks first, so lower labels paint over their leader lines
      const ticks = meetings.filter(m => m.meetingDateISO).map(m => h('button.ic-dc-mt', { type: 'button', class: toDate(m.meetingDateISO) > now ? 'is-next' : '', style: { left: x(m.meetingDateISO) + '%' }, onclick: () => app.go('intel/mom/' + m.id), 'aria-label': `${m.id}, ${fmtDate(m.meetingDateISO)}. Open the meeting` }, h('i'), h('span', m.id.replace(/^MOM-0?/, ''))));
      const height = 156 + Math.max(0, ...placed.map(p => p.lvl)) * 30;
      chrono = h('figure.ic-dc-chrono', { style: { height: height + 'px' }, 'aria-label': 'Chronology of decisions and meetings' },
        h('div.ic-dc-axis'),
        [t0, ...months].map((m, k) => { const p = k ? x(m) : 0; return h('span.ic-dc-month', { class: p > 86 ? 'is-end' : null, style: { left: p + '%' } }, m.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })); }),
        now >= t0 && now <= t1 ? h('span.ic-dc-today', { class: x(now) > 80 ? 'is-end' : null, style: { left: x(now) + '%' } }, h('em', 'Today')) : null,
        marks, ticks,
        h('figcaption.ic-dc-cap', h('span', h('i.d'), 'Decision'), h('span', h('i.m'), 'Weekly meeting (number)'), undated.length ? h('span', `Not dated in the record: ${undated.map(d => d.id).join(', ')}`) : null));
    }

    /* ---------- the log ---------- */
    const meetingOf = ref => data.related(ref).filter(r => r.ref.startsWith('meetings:')).map(r => r.ref.slice(9));
    const entry = d => h('article.ic-dc-e', { dataset: { ref: 'decisions:' + d.id } },
      h('div.ic-dc-date', d.dateISO ? [h('b.num', String(toDate(d.dateISO).getDate())), h('span', fmtDate(d.dateISO, 'month'))] : [na('Date not on record'), d.dateText ? h('span', d.dateText) : null]),
      h('div.ic-dc-body',
        h('span.kicker', `${d.id} · decided by ${d.by || '—'}`),
        h('h3.ic-dc-t', h('button', { type: 'button', onclick: () => app.openEntity('decisions:' + d.id) }, d.decision)),
        h('div.ic-dc-meta', status(d.status), out(d.recordLink, 'Record (email)') || h('span.small', 'No record link on file'),
          meetingOf('decisions:' + d.id).map(mid => h('button.ic-ref', { type: 'button', onclick: () => app.go('intel/mom/' + mid), 'aria-label': `Open meeting ${mid}` }, mid))),
        places('decisions:' + d.id, app)));
    const logSec = section('The decision log', h('div.ic-dc-log', [...dated, ...undated].map(entry)),
      { id: 'ic-dc-log', note: intro || 'Decisions agreed on the project, with who made them and the record.' });

    /* ---------- settled in the minutes ---------- */
    const settledSec = settled.length ? section('Settled in the minutes', h('ol.ic-ck-list.ic-dc-set', settled.map(r => tickLine({ ref: 'clientActions:' + r.id, id: r.source, tag: r.sourceDateText, title: r.item, detail: r.evidence, due: h('span.ic-due.ic-due--ev', r.owner), statusText: r.status, done: true, places: places('clientActions:' + r.id, app) }, app))),
      { id: 'ic-dc-set', note: 'Client points the record marks as decided or closed, with the outcome as written.' }) : null;

    /* ---------- waiting on the Owner and the Operator ---------- */
    const aLine = a => { const t = titleParts(a.shortTitle, a.task); return tickLine({ ref: 'actions:' + a.id, id: a.id, tag: party(a.partyCode), ...t, detail: a.waitingOn && a.waitingOn !== '—' ? `Waiting on / next: ${a.waitingOn}` : t.detail, due: dueNode(a), statusText: a.status, late: isLate(a), places: places('actions:' + a.id, app) }, app); };
    const group = (title, note, list, fn) => (list.length ? [h('h4.ic-ck-h', title, h('span', String(list.length))), note ? h('p.small.ic-ck-hn', note) : null, h('ol.ic-ck-list', list.map(fn))] : null);
    const col = c => { const w = wait[c];
      return h('section.ic-dc-col', { 'aria-label': `Waiting on ${w.name}` },
        h('header.ic-dc-ch', h('span.kicker', w.role), h('h3', w.name), h('p.ic-ck-sum', h('b.num', String(w.total)), ' open', w.late ? [' · ', h('b.num.ic-alert', String(w.late)), ' overdue'] : ' · none overdue')),
        group('Client items to give', 'From the minutes: not yet delivered or decided.', w.items, r => tickLine({ ref: 'clientActions:' + r.id, id: r.source, tag: r.sourceDateText, title: r.item, detail: r.evidence, due: caDue(r), statusText: caShown(r), late: caShown(r) === 'Overdue', places: places('clientActions:' + r.id, app) }, app)),
        group(`Actions ${w.name} owes`, null, w.owes, aLine),
        group(`Actions of others waiting on ${w.name}`, 'Their “waiting on / next” names this party.', w.waiting, aLine),
        w.total ? null : h('p.ic-empty', 'Nothing on record waits on this party.'));
    };
    const allWait = [...new Set(Object.values(wait).flatMap(w => [...w.items.map(r => 'clientActions:' + r.id), ...w.owes.map(a => 'actions:' + a.id), ...w.waiting.map(a => 'actions:' + a.id)]))];
    const waitSec = section('Waiting on the Owner and the Operator', h('div.ic-dc-await', col('A'), col('O')),
      placeTally(allWait, app, { title: 'Places these open points concern' }),
      { id: 'ic-dc-wait', note: 'What the record shows as open with AICHT or the Operator. An item that names both parties appears in both columns. Overdue is counted today.' });

    root.append(h('div.ic.ic-dc', head, figs,
      jumps([['Chronology', 'ic-dc-chrono'], ['Decision log', 'ic-dc-log'], ...(settledSec ? [['Settled in the minutes', 'ic-dc-set']] : []), ['Waiting on the client side', 'ic-dc-wait']]),
      chrono ? section('Chronology', chrono, { id: 'ic-dc-chrono', note: 'Decisions on the date the record gives them, above the line; the weekly meetings with a confirmed date below it. Select a mark to open it.' }) : null,
      logSec, settledSec, waitSec));

    if (id) {
      const ref = ['decisions', 'clientActions', 'actions'].map(c => `${c}:${id}`).find(r => data.entity(r));
      if (ref) focusRow(root, ref, app); else app.toast(`${id} is not in the decisions record`);
    }
  },
};
