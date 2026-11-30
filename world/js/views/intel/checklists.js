// Checklists: what each party owes, read as a printed tick-list. One sheet per party: its open
// actions (lateness counted today), then the client action items of the minutes it owns, open
// first, delivered or decided struck through. A last sheet holds the closed and cancelled actions.
// Nothing can be ticked here: the ticks are the record's own.
//
// #/intel/checklists/<G|A|S|O|closed> shows one sheet; #/intel/checklists/<action id> finds a line.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { pageHead, kpis, status, party, fmtDate, today, toDate } from './kit.js';
import { CODES, PRI, asOfLine, actionCmp, isLate, lateDays, dueNode, caShown, caDone, caCmp, places, focusRow, titleParts } from './backlog.js';

const OWNS = { G: /GCC/, A: /AICHT/, S: /Studio Five/, O: /Operator/ };

function caDue(r) {
  const shown = caShown(r);
  if (shown === 'Overdue') { const n = Math.max(0, Math.round((today() - toDate(r.dueISO)) / 864e5)); return h('span.ic-due.ic-due--late', h('span.ic-due-l', n ? [h('b.num', String(n)), n === 1 ? ' day late' : ' days late'] : 'Overdue'), h('small', 'due ' + fmtDate(r.dueISO, 'short'))); }
  if (r.dueISO) return h('span.ic-due', (caDone(r.status) ? 'was due ' : 'due ') + fmtDate(r.dueISO, 'short'));
  return h('span.ic-due.na', 'No due date');
}

function line(o, app) {
  return h('li.ic-ck-li', { class: o.done ? 'is-done' : o.late ? 'is-late' : '' },
    h('button.ic-ck-line', { type: 'button', dataset: { ref: o.ref }, onclick: () => app.openEntity(o.ref), 'aria-label': `${o.id}: ${o.title}. ${o.statusText}. Open the record` },
      h('span.ic-ck-box', { 'aria-hidden': 'true' }),
      h('span.ic-ck-id', o.id, o.tag ? h('small', o.tag) : null),
      h('span.ic-ck-t', h('b', o.title), o.detail ? h('small', o.detail) : null),
      h('span.ic-ck-due', o.due),
      h('span.ic-ck-st', status(o.statusText))),
    o.places ? h('div.ic-ck-pl', o.places) : null);
}

export default {
  id: 'checklists', title: 'Checklists', css: ['world/css/intel-c.css'],
  async render(root, { id, query = {} }, app) {
    const project = await data.project();
    const [actions, closed, client, parties] = await Promise.all(['actions', 'closedActions', 'clientActions', 'parties'].map(c => data.collection(c)));
    const role = c => parties.find(p => p.code === c)?.role || '';

    const sheets = CODES.map(c => {
      const acts = actions.filter(a => a.partyCode === c).sort(actionCmp);
      const items = client.filter(r => OWNS[c].test(r.owner || ''));
      const openItems = items.filter(r => !caDone(r.status)).sort(caCmp), doneItems = items.filter(r => caDone(r.status));
      return { key: c, name: party(c), role: role(c), acts, openItems, doneItems,
        late: acts.filter(isLate).length, itemsLate: openItems.filter(r => caShown(r) === 'Overdue').length };
    });
    const doneN = closed.filter(x => x.status === 'Done').length;

    const head = pageHead({ kicker: 'Meetings · Checklists', title: 'Checklists',
      lead: 'What each party owes, read as a list: open actions with their due dates and lateness, then the client items of the minutes, with those delivered or decided struck through.',
      asOf: asOfLine(project) });
    const figs = kpis(sheets.map(s => ({ label: s.name, value: s.acts.length, tone: s.late ? null : null, href: app.href('intel/checklists/' + s.key),
      note: [`${s.late} overdue`, s.openItems.length ? `${s.openItems.length} open from the minutes` : null].filter(Boolean).join(' · ') })));

    /* one sheet per party, then the closed sheet */
    const total = sheets.length + 1;
    const titleBlock = (n, name, sub) => h('header.ic-ck-tb',
      h('div', h('span.kicker', 'Checklist'), h('h2.ic-ck-name', name), sub ? h('p.small', sub) : null),
      h('dl.ic-ck-meta', h('dt', 'Sheet'), h('dd.num', `${String(n).padStart(2, '0')} / ${String(total).padStart(2, '0')}`), h('dt', 'As recorded'), h('dd', fmtDate(project.generated))));

    const sheetEls = sheets.map((s, i) => h('section.ic-ck-sheet', { id: 'ic-ck-' + s.key, dataset: { key: s.key }, 'aria-label': `Checklist: ${s.name}` },
      titleBlock(i + 1, s.name, s.role),
      h('p.ic-ck-sum', h('b.num', String(s.acts.length)), ' open actions', s.late ? [' · ', h('b.num.ic-alert', String(s.late)), ' overdue'] : ' · none overdue',
        s.openItems.length || s.doneItems.length ? [' · ', h('b.num', String(s.openItems.length)), ' of ', String(s.openItems.length + s.doneItems.length), ' items from the minutes still open'] : null),
      h('h3.ic-ck-h', 'Actions', h('span', String(s.acts.length))),
      s.acts.length ? h('ol.ic-ck-list', s.acts.map(a => { const t = titleParts(a.shortTitle, a.task); return line({ ref: 'actions:' + a.id, id: a.id, tag: PRI[a.priority], ...t, due: dueNode(a), statusText: a.status, late: isLate(a), places: places('actions:' + a.id, app) }, app); }))
        : h('p.ic-empty', 'No open action on record.'),
      s.openItems.length + s.doneItems.length ? [
        h('h3.ic-ck-h', 'From the minutes', h('span', `${s.openItems.length} open · ${s.doneItems.length} done`)),
        h('p.small.ic-ck-hn', s.key === 'G' ? 'Client action items GCC collects for the client, as the record lists them.' : 'Client action items this party must give, from the minutes, the site visit report and the latest emails.'),
        h('ol.ic-ck-list', [...s.openItems, ...s.doneItems].map(r => { const sh = caShown(r), done = caDone(r.status);
          return line({ ref: 'clientActions:' + r.id, id: r.source, tag: r.sourceDateText, title: r.item, detail: [r.owner !== s.name ? r.owner : '', r.evidence].filter(Boolean).join(' · '), due: caDue(r), statusText: sh, done, late: sh === 'Overdue', places: places('clientActions:' + r.id, app) }, app); })),
      ] : null));
    const closedSheet = h('section.ic-ck-sheet.ic-ck-sheet--closed', { id: 'ic-ck-closed', dataset: { key: 'closed' }, 'aria-label': 'Checklist: closed and cancelled' },
      titleBlock(total, 'Closed and cancelled', 'Actions closed with evidence, and those withdrawn. The record does not say which party closed each one.'),
      h('p.ic-ck-sum', h('b.num', String(doneN)), ' done · ', h('b.num', String(closed.length - doneN)), ' cancelled'),
      h('ol.ic-ck-list', closed.map(c => { const t = titleParts(c.shortTitle, c.summary); return line({ ref: 'closedActions:' + c.id, id: c.id, ...t, detail: [t.detail, c.ref ? 'Ref. ' + c.ref : ''].filter(Boolean).join(' · '), due: h('span.ic-due.ic-due--ev', c.evidence || ''), statusText: c.status, done: true, places: places('closedActions:' + c.id, app) }, app); })));

    /* which sheets to show */
    const keys = [...CODES, 'closed'];
    const label = k => (k === 'closed' ? 'Closed' : party(k));
    const seg = h('div.seg.ic-ck-seg', { role: 'group', 'aria-label': 'Show the checklist of' });
    const all = [...sheetEls, closedSheet];
    function show(k) {
      set(seg, [['all', 'All parties'], ...keys.map(x => [x, label(x)])].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(v === k), onclick: () => show(v) }, l)));
      all.forEach(el => { el.hidden = k !== 'all' && el.dataset.key !== k; });
    }
    const tools = h('div.ic-ck-tools', seg, h('button.btn.btn--sm.btn--quiet', { type: 'button', onclick: () => print() }, 'Print'));

    root.append(h('div.ic.ic-ck', head, figs, tools, h('div.ic-ck-sheets', all),
      h('p.small.ic-ck-foot', 'The ticks are the record’s: an item is struck through only when the record says it is delivered, decided, closed or done. Select a line to open its record, its source and its connections.')));

    const want = id && (keys.includes(id) ? id : keys.find(k => k.toLowerCase() === String(id).toLowerCase()));
    show(want || (query.party && keys.includes(query.party) ? query.party : 'all'));
    if (want) requestAnimationFrame(() => tools.scrollIntoView({ block: 'start' }));
    else if (id) {
      const ref = ['actions', 'clientActions', 'closedActions'].map(c => `${c}:${id}`).find(r => data.entity(r));
      if (ref) focusRow(root, ref, app); else app.toast(`${id} is not on a checklist`);
    }
  },
};
