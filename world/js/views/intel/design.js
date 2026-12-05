// Design management: the design team by discipline (stages, items past their due date, items still
// to submit, submittals), where each project zone stands in its design stages, and the Studio Five
// documents and presentations GCC holds. Lateness and the share of stages done are worked out here
// from the dates and statuses of the record (SCHEMA.md, "Discipline progress", "Discipline late item").
// Data: project.json (disciplines, zones, sfDocuments, submittals, rfis, meetings), record.json (ds, rn).
import { h } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, statusTone, toDate, today, NOT_AVAILABLE, DATA_REQUIRED } from '../../core/format.js';
import * as K from './kit.js';
import { loadProject, rows, recordView, viewBlocks, asOfLine, worldLinks, focusEl, focusSection, safe, sec, contents, pickAfter, firstOf, cellText, cellLinks, recordBlocks, linkNode, stack, tally, fmtM, parseDay } from './documents.js';

const pct = d => (d.stages?.length ? Math.round(d.stages.filter(s => s.status === 'Done').length / d.stages.length * 100) : null);
/** Days past a due date, as the workspace counts them (0 or less: not late). */
const daysLate = iso => (iso ? Math.round((today() - toDate(iso)) / 864e5) : 0);
/** "7-3.1-2" is item 3.1-2 of MOM-07; "6-4-1" of MOM-06 (SCHEMA.md, actions.meetingIds). */
const meetingOf = ref => { const m = /^(\d{1,2})-\d/.exec(String(ref || '')); return m ? 'meetings:MOM-' + m[1].padStart(2, '0') : null; };

export default {
  id: 'design', title: 'Design management', css: ['world/css/intel-b.css'],
  async render(root, { id, query }, app) {
    const p = await loadProject();
    const [disc, zones, sfd, subs, rfis, vDs, vRn] = await Promise.all([
      rows('disciplines'), rows('zones'), rows('sfDocuments'), rows('submittals'), rows('rfis'), recordView('ds'), recordView('rn')]);
    root.classList.add('ib', 'ib-dm');
    const ds = viewBlocks(vDs), rn = viewBlocks(vRn);

    // presentations register of the record, joined to the SharePoint documents by their file link
    const rnT = firstOf(pickAfter(rn, /presentations/i), 'table') || firstOf(rn, 'table');
    const ci = n => (rnT?.head || []).findIndex(x => x.toLowerCase() === n);
    const norm = u => { try { return decodeURIComponent(String(u || '')); } catch (e) { return String(u || ''); } };
    const pres = (rnT?.rows || []).map(r => {
      const href = cellLinks(r[ci('file')])[0]?.href || null;
      const doc = sfd.find(d => d.url && href && norm(d.url) === norm(href)) || null;
      return { title: cellText(r[ci('presentation')]), dateText: cellText(r[ci('date')]), dateISO: parseDay(cellText(r[ci('date')])), contents: cellText(r[ci('contents')]), status: cellText(r[ci('status')]), href, doc };
    });
    const docsRows = [...pres.filter(x => x.doc), ...sfd.filter(d => !pres.some(x => x.doc?.id === d.id)).map(d => ({ title: (d.path || '').split('/').pop().replace(/\.pdf$/i, ''), dateText: '', dateISO: null, contents: '', status: '', href: d.url, doc: d }))];

    const late = disc.flatMap(d => (d.lateItems || []).map(x => ({ ...x, d }))).filter(x => daysLate(x.dueISO) > 0);
    const next = disc.flatMap(d => (d.nextItems || []).map(x => ({ ...x, d })));
    const nextLate = next.filter(x => daysLate(x.dueISO) > 0);
    const subAcc = subs.filter(s => /Approved|Accepted/.test(s.status)).length;
    const current = pres.filter(x => /^current$/i.test(x.status)).length;
    const openRfi = rfis.filter(r => !/^closed/i.test(r.status));
    const dsNote = firstOf(ds, 'text');

    root.append(
      K.pageHead({ kicker: 'Design · Design management', title: 'Design management',
        lead: 'The design team by discipline, where each part of the project stands in its design stages, and the Studio Five documents GCC holds. Studio Five leads and answers for its sub-consultants.',
        asOf: asOfLine(p, 'Late and due are counted from today against the dates in the record') }),
      K.kpis([
        { label: 'Items past due', value: late.length + nextLate.length, tone: late.length + nextLate.length ? 'alert' : null, note: `${late.length} listed late in the record, ${nextLate.length} still to submit past their date`, href: app.href('intel/design', { s: 'disciplines' }) },
        { label: 'Still to submit', value: next.length, note: next.filter(x => !x.dueISO).length ? `${next.filter(x => !x.dueISO).length} without a date (${[...new Set(next.filter(x => !x.dueISO).map(x => x.dueText).filter(Boolean))].join(', ') || 'none given'})` : 'Every item has a date' },
        { label: 'Submittals', value: subs.length, note: `${subAcc} approved or accepted · ${subs.filter(s => s.status === 'Under review').length} under GCC review`, href: app.href('intel/submittals') },
        { label: 'RFIs not closed', value: openRfi.length, note: openRfi.map(r => r.status).join(' · ') || 'All closed', href: app.href('intel/rfi') },
        { label: 'Presentations current', value: pres.length ? `${current} of ${pres.length}` : null, note: 'Studio Five issues, status as recorded', href: app.href('design/presentations') },
      ]),
      contents([['disciplines', 'Disciplines'], ['zones', 'Design status by zone'], ['documents', 'Studio Five documents'], ['onward', 'The design itself']]),
    );

    /* ---------- 1. disciplines ---------- */
    root.append(safe('Disciplines', () => sec('disciplines', 'Disciplines', dsNote ? dsNote.text : null,
      h('div.ib-dsc', disc.map(d => {
        const ref = 'disciplines:' + d.id, share = pct(d), done = (d.stages || []).filter(s => s.status === 'Done').length;
        const subsD = subs.filter(s => (d.submittalIds || []).includes(s.id));
        return h('article.ib-dsc-c', { dataset: { ref } },
          h('header.ib-dsc-h',
            h('span.kicker', d.firm),
            h('button.ib-dsc-t', { type: 'button', onclick: () => app.openEntity(ref) }, d.name),
            h('p.ib-dsc-p', h('b.num', share == null ? '–' : share + '%'), h('span', `of stages done · ${done} of ${(d.stages || []).length}`))),
          h('ol.ib-dsc-st', (d.stages || []).map(s => h('li', { class: 'ib-dsc-st--' + statusTone(s.status) }, h('i'), h('span.ib-dsc-sn', s.name), h('span.ib-dsc-sd', s.dateISO ? fmtDate(s.dateISO, 'short') : h('span.na', NOT_AVAILABLE)), K.status(s.status)))),
          itemList('Past due', (d.lateItems || []).map(x => ({ ...x, kind: 'late' })), app),
          itemList('Still to submit', (d.nextItems || []).map(x => ({ ...x, kind: 'next' })), app),
          h('footer.ib-dsc-f',
            h('a.blk-link', { href: app.href('intel/submittals', { d: d.id }) }, `${subsD.length} submittal${subsD.length === 1 ? '' : 's'}`, ' →'),
            worldLinks(ref, app)));
      })),
      h('p.small.ib-note', 'Item references such as 7-3.1-2 are items of the weekly minutes (here MOM-07, item 3.1-2); selecting one opens that meeting.'))));

    /* ---------- 2. design status by zone ---------- */
    root.append(safe('Design status by zone', () => {
      const inDesign = zones.filter(z => (z.stages || []).some(s => s.state === 'active') && z.id !== 'P0').length;
      return sec('zones', 'Design status by zone', 'Each zone of the project and its stages, from the Project now view of the record. A zone opens its record with the cost package, the Studio Five document and the place in the world.',
        tally([[zones.length, 'zones'], [inDesign, 'in a design stage'], zones.some(z => z.id === 'P0') ? ['P0', 'early package running'] : null]),
        h('ol.ib-zn', zones.map(z => {
          const ref = 'zones:' + z.id, act = (z.stages || []).find(s => s.state === 'active');
          const after = z.after?.sfDocumentId ? 'sfDocuments:' + z.after.sfDocumentId : null;
          return h('li.ib-zn-r', { dataset: { ref } },
            h('div.ib-zn-n', h('span.ib-code', z.id), h('button.ib-zn-t', { type: 'button', onclick: () => app.openEntity(ref) }, z.name), h('span.ib-cell-s', z.package)),
            h('div.ib-zn-s',
              h('ol.ib-zn-strip', { 'aria-label': `Stages of ${z.name}` }, (z.stages || []).map(s => h('li', { class: 'is-' + s.state, title: `${s.name}: ${s.state === 'done' ? 'done' : s.state === 'active' ? 'current' : 'not started'}` }, h('i'), h('span', s.name)))),
              h('p.ib-zn-now', h('span.kicker', act ? 'Now · ' + act.name : 'Not started'), z.now)),
            h('div.ib-zn-m',
              z.budgetEGP ? h('p', h('span.kicker', 'GCC estimate · EGP'), h('b.num', fmtM(z.budgetEGP))) : null,
              after && data.entity(after) ? h('button.ib-zn-doc', { type: 'button', onclick: () => app.openEntity(after) }, h('span.kicker', 'Studio Five'), h('span', z.after.title), z.after.note ? h('small', z.after.note) : null) : null,
              worldLinks(ref, app, { label: null })));
        })));
    }));

    /* ---------- 3. Studio Five documents ---------- */
    root.append(safe('Studio Five documents', () => {
      const rnNote = firstOf(rn, 'text');
      const folder = rn.find(b => b.type === 'text' && b.links?.length);
      return sec('documents', 'Studio Five documents and presentations', rnNote ? rnNote.text : null,
        stack(K.table({ columns: [
          { key: 'date', label: 'Date', cls: 'ib-c-k', sort: r => r.dateISO || '', render: r => (r.dateISO ? h('span.nowrap', fmtDate(r.dateISO)) : h('span.na', NOT_AVAILABLE)), text: r => r.dateText },
          { key: 'title', label: 'Presentation', cls: 'ib-c-main', sort: r => r.title, render: r => [h('b.ib-cell-t', r.title), r.contents ? h('span.ib-cell-s', r.contents) : null], text: r => r.title + ' ' + r.contents },
          { key: 'status', label: 'Status', sort: r => r.status, render: r => (r.status ? K.status(r.status) : h('span.na', NOT_AVAILABLE)) },
          { key: 'folder', label: 'Folder on SharePoint', cls: 'ib-c-x', sort: false, render: r => h('span.ib-cell-s', (r.doc?.path || '').split('/').slice(0, -1).join(' / ')) },
          { key: 'file', label: '', sort: false, render: r => K.out(r.href, 'SharePoint') },
          { key: 'world', label: 'In the world', sort: false, render: r => (r.doc ? worldLinks('sfDocuments:' + r.doc.id, app, { label: null }) : null) },
        ], rows: docsRows, refOf: r => (r.doc ? 'sfDocuments:' + r.doc.id : null), app, sort: { key: 'date', dir: -1 } })),
        h('p.ib-dm-links', h('a.blk-link', { href: app.href('design/presentations') }, 'The presentations in Design · Studio Five', ' →'), folder ? folder.links.map(l => linkNode(l, app)) : null),
        h('p.small', 'Files open on SharePoint for people with access to the GCC Technical Office site.'));
    }));

    /* ---------- 4. onward: the design itself ---------- */
    root.append(safe('The design itself', () => sec('onward', 'The design itself', 'What Studio Five has proposed, and the drawings it rests on.',
      h('div.ib-onward',
        h('a.tile', { href: app.href('design') }, h('span.kicker', 'Design · Studio Five'), h('b', 'The proposed design, as submitted'), h('p', 'Presentations, master plan, spaces, guest rooms, bathroom, palette, 360° views.')),
        h('a.tile', { href: app.href('drawings') }, h('span.kicker', 'Drawings'), h('b', 'Plans in context'), h('p', 'The master plan, the restaurant and the five room layouts, with their tags.')),
        h('a.tile', { href: app.href('intel/submittals') }, h('span.kicker', 'Register'), h('b', 'Submittals'), h('p', 'Every design submittal, its revision and review status.')),
        h('a.tile', { href: app.href('intel/rfi') }, h('span.kicker', 'Register'), h('b', 'Requests for information'), h('p', 'Every RFI as a sheet, with its answer and its connections.'))),
      ds.length ? h('details.blk-details.ib-sub', h('summary', 'Discipline status as the workspace prints it'), recordBlocks(ds, app)) : null)));

    if (id) {
      const ref = ['disciplines', 'zones', 'sfDocuments'].map(c => c + ':' + id).find(r => data.entity(r));
      if (ref) { focusEl(root.querySelector(`[data-ref="${CSS.escape(ref)}"]`), { block: 'center' }); app.openEntity(ref); }
      else app.toast('This design record is not in the project data');
    } else focusSection(root, query);
  },
};

/** Items of a discipline: reference, item, due date or due text, and how late it is today. */
function itemList(title, items, app) {
  if (!items.length) return h('section.ib-dsc-l', h('h4.ib-grp', h('span', title), h('b.num', '0')), h('p.small', 'Nothing listed.'));
  return h('section.ib-dsc-l', h('h4.ib-grp', h('span', title), h('b.num', String(items.length))),
    h('ul', items.map(x => {
      const n = daysLate(x.dueISO), mtg = meetingOf(x.ref);
      return h('li',
        mtg && data.entity(mtg) ? h('button.ib-dsc-ref', { type: 'button', onclick: () => app.openEntity(mtg), title: 'Open ' + mtg.split(':')[1] }, x.ref) : h('span.ib-dsc-ref', x.ref),
        h('span.ib-dsc-i', x.item),
        h('span.ib-dsc-due', x.dueISO ? fmtDate(x.dueISO, 'short') : x.dueText ? x.dueText : h('span.na', DATA_REQUIRED),
          n > 0 ? h('em.ib-flag', `${n} d late`) : x.dueISO && n === 0 ? h('em.ib-flag.ib-flag--soft', 'Due today') : null));
    })));
}
