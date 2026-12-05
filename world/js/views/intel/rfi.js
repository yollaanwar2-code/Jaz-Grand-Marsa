// RFI: every request for information Studio Five has raised, each set out as a sheet: the question,
// when it was raised and answered, how many days that took (worked out here from the two dates), its
// status in the record's words, the note of the log, and what it connects to (actions, transmittals,
// documents, client inputs, meetings) and where it sits in the world. Where an area of the world
// carries a sheet on an RFI (the rooftop bar for RFI-004), that sheet is set out in full under it,
// with the summaries the project overview of the record gives of the same exchange.
// Routes: #/intel/rfi  ·  #/intel/rfi/<id> focuses one RFI (e.g. #/intel/rfi/JGM-SF-RFI-004).
// Data: project.json (rfis and the records the graph links to them), record.json (rf, hm), areas (sheets).
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { entityRow, collectionPlural } from '../../core/entity.js';
import { renderBlock, openSheet } from '../../core/blocks.js';
import { fmtDate, toDate, DATA_REQUIRED } from '../../core/format.js';
import * as K from './kit.js';
import { loadProject, rows, recordView, viewBlocks, asOfLine, worldLinks, focusEl, safe, sec, contents, firstOf, cellText, recordBlocks, linkWord, PARTY } from './documents.js';

/** SCHEMA.md "RFI days to answer". */
const daysOf = r => (r.answeredISO && r.raisedISO ? Math.round((toDate(r.answeredISO) - toDate(r.raisedISO)) / 864e5) : null);
const tokenOf = id => (/RFI-\d+/.exec(String(id)) || [null])[0];
const GROUPS = ['actions', 'closedActions', 'clientActions', 'transmittals', 'documents', 'forwardingCheck', 'meetings', 'rfis', 'disciplines', 'timelineMilestones', 'lookAhead'];

export default {
  id: 'rfi', title: 'RFI', css: ['world/css/intel-b.css'],
  async render(root, { id }, app) {
    const p = await loadProject();
    const [rfis, vRf, rec] = await Promise.all([rows('rfis'), recordView('rf'), data.loadOptional('record')]);
    root.classList.add('ib', 'ib-rfi');
    const rf = viewBlocks(vRf), hm = rec?.views?.hm?.parties?.vs || [];
    const list = [...rfis].sort((a, b) => (b.raisedISO || b.answeredISO || '').localeCompare(a.raisedISO || a.answeredISO || ''));
    const tokens = Object.fromEntries(rfis.map(r => [r.id, tokenOf(r.id)]));
    const unique = t => !!t && Object.values(tokens).filter(x => x === t).length === 1;
    const closed = rfis.filter(r => /^closed/i.test(r.status)), open = rfis.filter(r => !/^closed/i.test(r.status));
    const ds = rfis.map(daysOf).filter(v => v != null);
    const last = rfis.filter(r => r.answeredISO).sort((a, b) => b.answeredISO.localeCompare(a.answeredISO))[0];
    const logNote = firstOf(rf, 'text');

    root.append(
      K.pageHead({ kicker: 'Design · Requests for information', title: 'RFI',
        lead: 'Every request for information Studio Five has raised, one sheet each: the question, when it was answered, its status in the record\'s words, and what it connects to in the record and in the world.',
        asOf: asOfLine(p, 'Days to answer counted from the raised and answered dates of the log') }),
      K.kpis([
        { label: 'RFIs on record', value: rfis.length, note: `${closed.length} closed` },
        { label: 'Not closed', value: open.length, tone: open.length ? 'now' : null, note: open.map(r => `${r.id}: ${r.status}`).join(' · ') || 'All closed' },
        { label: 'Days to answer', value: ds.length ? (Math.min(...ds) === Math.max(...ds) ? String(ds[0]) : `${Math.min(...ds)}–${Math.max(...ds)}`) : null, note: ds.length ? `For the ${ds.length} RFIs with both dates in the log` : null },
        { label: 'Latest answer', value: last ? fmtDate(last.answeredISO, 'short') : null, note: last ? `${last.id} · ${last.subject}` : null, href: last ? app.href('intel/rfi/' + encodeURIComponent(last.id)) : null },
      ]),
      contents([['log', 'Log'], ...list.map(r => ['rfi-' + r.id, r.id])]),
    );

    const sheetEl = rid => root.querySelector('#ib-rfi-' + CSS.escape(rid));
    const show = rid => { history.replaceState(history.state, '', app.href('intel/rfi/' + encodeURIComponent(rid))); focusEl(sheetEl(rid)); };

    /* ---------- 1. the log ---------- */
    root.append(safe('Log', () => sec('log', 'RFI log', logNote ? logNote.text + ' A row takes you to its sheet.' : 'A row takes you to its sheet.',
      K.table({ columns: [
        { key: 'id', label: 'RFI', cls: 'ib-c-k', sort: r => r.id, render: r => h('span.ib-code', r.no) },
        { key: 'subject', label: 'Subject', cls: 'ib-c-main', sort: r => r.subject, render: r => h('b.ib-cell-t', r.subject) },
        { key: 'disc', label: 'Discipline', cls: 'ib-c-x', sort: r => r.discipline, render: r => r.discipline },
        { key: 'raised', label: 'Raised', sort: r => r.raisedISO || '', render: r => (r.raisedISO ? h('span.nowrap', fmtDate(r.raisedISO)) : h('span.na', DATA_REQUIRED)) },
        { key: 'answered', label: 'Answered', sort: r => r.answeredISO || '', render: r => (r.answeredISO ? h('span.nowrap', fmtDate(r.answeredISO)) : h('span.na', DATA_REQUIRED)) },
        { key: 'days', label: 'Days', align: 'r', sort: r => daysOf(r), render: r => (daysOf(r) == null ? h('span.small', '–') : h('span.num.ib-amt', String(daysOf(r)))) },
        { key: 'status', label: 'Status', sort: r => r.status, render: r => K.status(r.status) },
      ], rows: list, onRow: r => show(r.id), sort: { key: 'raised', dir: -1 } }),
      h('p.small', 'The meetings log that the workspace prints beside the RFIs is in ', h('a.blk-link', { href: app.href('intel/mom') }, 'MOM', ' →'), '.'))));

    /* ---------- 2. one sheet per RFI ---------- */
    for (const r of list) root.append(safe(r.id, () => sheet(r)));

    function sheet(r) {
      const ref = 'rfis:' + r.id, t = tokens[r.id], d = daysOf(r);
      const rel = data.related(ref).filter(x => !x.ref.startsWith('area:'));
      const groups = {};
      for (const x of rel) { const e = data.entity(x.ref); if (!e) continue; (groups[e._coll] ||= []).push(x.ref); }
      const order = [...GROUPS.filter(g => groups[g]), ...Object.keys(groups).filter(g => !GROUPS.includes(g))];
      // sheets of the world that cite this RFI
      const cited = [];
      for (const a of data.areas) for (const s of a.sheets || []) if (JSON.stringify(s.blocks || []).includes('"' + ref + '"')) cited.push({ a, s });
      const inline = cited.filter(({ a, s }) => (t && unique(t) && String(s.label || s.title || '').includes(t)) ||
        ((a.links?.rfis || []).length === 1 && a.links.rfis[0] === r.id && (s.blocks || []).some(b => b.type === 'table' && (b.head || []).some(x => /^date$/i.test(x)))));
      const elsewhere = cited.filter(c => !inline.includes(c));
      const overview = unique(t) ? overviewOf(hm, t) : [];

      const total = order.reduce((n, g) => n + groups[g].length, 0);
      const conn = h('section.ib-rfi-conn', { id: 'ib-rfi-conn-' + r.id },
        h('h3.ib-grp', h('span', 'Connected in the record'), h('b.num', String(total))),
        order.length ? h('div.ib-rfi-gs', order.map(g => group(collectionPlural(g), groups[g]))) : h('p.small', 'No other record is linked to this RFI.'));
      return h('article.ib-rfi-s', { id: 'ib-rfi-' + r.id, dataset: { ref } },
        h('div.ib-rfi-main',
          h('header.ib-rfi-h',
            h('span.kicker', `RFI · ${r.discipline} · raised by ${PARTY[r.raisedByCode] || r.raisedBy}`),
            h('h2.ib-rfi-no', r.no),
            h('p.ib-rfi-sub', r.subject),
            K.status(r.status)),
          h('dl.ib-rfi-tb',
            h('div', h('dt', 'Raised'), h('dd', r.raisedISO ? fmtDate(r.raisedISO) : h('span.na', DATA_REQUIRED))),
            h('div', h('dt', 'Answered'), h('dd', r.answeredISO ? fmtDate(r.answeredISO) : h('span.na', DATA_REQUIRED))),
            h('div', h('dt', 'Days to answer'), h('dd', d == null ? h('span.small', 'Needs both dates') : h('b.num', String(d)))),
            h('div', h('dt', 'Source'), h('dd', r.link ? K.out(r.link, linkWord('outlook')) : h('span.ib-nolink.small', 'Not found in Outlook')))),
          r.note ? h('p.ib-rfi-note', h('span.kicker', 'Note in the log'), r.note) : null),
        h('aside.ib-rfi-aside',
          h('div.ib-rfi-acts',
            h('button.btn.btn--sm', { type: 'button', onclick: () => app.openEntity(ref) }, 'Open the record'),
            h('a.btn.btn--sm.btn--quiet', { href: app.href('graph/' + encodeURIComponent(ref)) }, 'Project graph')),
          worldLinks(ref, app),
          total ? h('div.ib-rfi-sum', h('span.kicker', 'Connected in the record'),
            h('ul', order.map(g => h('li', h('b.num', String(groups[g].length)), h('span', collectionPlural(g))))),
            h('button.blk-link', { type: 'button', onclick: () => focusEl(conn) }, 'See the connections', ' ↓')) : null,
          elsewhere.length ? h('div.ib-rfi-also', h('span.kicker', 'Also on record in the world'),
            elsewhere.map(({ a, s }) => h('button.chip', { type: 'button', onclick: () => openSheet(s, app, a.name) }, `${a.short || a.name} · ${s.label || s.title}`))) : null),
        inline.length || overview.length ? h('div.ib-rfi-more',
          inline.map(({ a, s }) => cite(a, s, r)),
          overview.length ? h('section.ib-rfi-x', h('h3.ib-grp', h('span', 'In the project overview'), h('small', 'how the record summarises this exchange')),
            overview.map(o => h('div.ib-rfi-ov', h('p.ib-rfi-ovh', o.label ? h('span.ib-hl', o.label) : null, h('b', o.text)), recordBlocks(o.blocks, app)))) : null) : null,
        conn);
    }

    function group(title, refs) {
      const box = h('div.rel');
      const draw = all => set(box, refs.slice(0, all ? refs.length : 4).map(x => entityRow(x, app, { showType: false })).filter(Boolean),
        !all && refs.length > 4 ? h('button.ib-more', { type: 'button', onclick: () => draw(true) }, h('span.t', ''), h('span', `Show all ${refs.length}`), h('span.go', '+')) : null);
      draw(false);
      return h('section.ib-rfi-g', h('h3.ib-grp', h('span', title), h('b.num', String(refs.length))), box);
    }

    /** An area sheet set out under the RFI it concerns. */
    function cite(area, s, r) {
      return h('section.ib-rfi-x',
        h('h3.ib-grp', h('span', s.title || s.label), h('a.ib-world-a', { href: app.href(area.route || 'area/' + area.id), 'aria-label': `${area.name}, in the project world` }, area.name)),
        s.kicker ? h('p.small', s.kicker) : null,
        (s.blocks || []).map(b => sheetBlock(b, r)));
    }
    function sheetBlock(b, r) {
      if (!b) return null;
      if (b.type === 'table') {
        const head = b.head || [], rowsB = b.rows || [];
        const qa = head.length === 3 && rowsB.length && rowsB.every(x => x.length === 3 && x[0] && typeof x[0] === 'object' && x[0].b);
        if (qa) return qaTable(b);
        const di = head.findIndex(x => /^date$/i.test(x));
        if (di >= 0) return chrono(b, di);
        return renderBlock(b, app);
      }
      if (b.type === 'records') {
        const refs = (b.refs || []).filter(x => x !== 'rfis:' + r.id && data.entity(x));
        return refs.length ? h('div.ib-rfi-rec', h('h4.ib-h4b.kicker', b.title || 'In the record'), h('div.rel', refs.map(x => entityRow(x, app)))) : null;
      }
      if (b.type === 'kpis' || b.type === 'list' || b.type === 'text') return recordBlocks([b], app);
      if (b.type === 'heading') return h('h4.ib-rfi-h4', b.text);
      return renderBlock(b, app);
    }
    function qaTable(b) {
      const [, ha, hb] = b.head;
      return h('div.ib-qa', b.title ? h('h4.ib-rfi-h4', b.title) : null,
        h('div.ib-qa-hd', { 'aria-hidden': 'true' }, h('span', 'Question'), h('span', ha), h('span', hb)),
        h('ol', b.rows.map(row => {
          const q = cellText(row[0]); const m = /^(.+?)\.\s+(.+)$/.exec(q);
          return h('li.ib-qa-r',
            h('div.ib-qa-q', h('b', m ? m[1] : q), m ? h('span', m[2]) : null),
            h('div.ib-qa-a', h('span.ib-qa-l', ha), cellText(row[1]) || h('span.na', DATA_REQUIRED)),
            h('div.ib-qa-a.ib-qa-a--b', h('span.ib-qa-l', hb), cellText(row[2]) || h('span.na', DATA_REQUIRED)));
        })));
    }
    function chrono(b, di) {
      const head = b.head || [];
      const ix = re => head.findIndex(x => re.test(x));
      const wi = ix(/^(who|from|by)$/i), ti = ix(/^(what|event|subject)$/i), ri = ix(/^(record|status|source)$/i);
      return h('div.ib-chrono-wrap', b.title ? h('h4.ib-rfi-h4', b.title) : null, h('ol.ib-chrono', b.rows.map(row => {
        const rc = ri >= 0 ? row[ri] : null, refX = rc && typeof rc === 'object' ? rc.ref : null, st = rc && typeof rc === 'object' ? rc.status : cellText(rc);
        const body = [h('span.ib-chrono-d.num', cellText(row[di])), h('span.ib-chrono-b', wi >= 0 ? h('span.ib-chrono-w', cellText(row[wi])) : null, h('span.ib-chrono-t', cellText(row[ti >= 0 ? ti : 1]))), h('span.ib-chrono-s', st ? K.status(st) : null)];
        return h('li', refX && data.entity(refX) ? h('button.ib-chrono-r', { type: 'button', onclick: () => app.openEntity(refX), title: 'Open the record' }, body) : h('div.ib-chrono-r', body));
      })));
    }

    if (id) {
      const rid = decodeURIComponent(id);
      const el = sheetEl(rid);
      if (el) { focusEl(el); el.classList.add('is-focus'); }
      else app.toast('This RFI is not in the log');
    }
  },
};

/** Sections of the project overview (record view hm) whose heading names the RFI: [{label, text, blocks}]. */
function overviewOf(blocks, token) {
  const out = [];
  const walk = bl => {
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.type === 'details') { walk(b.blocks || []); continue; }
      if (b.type !== 'heading' || !String(b.text || '').includes(token)) continue;
      const lvl = b.level || 3, body = [];
      for (let j = i + 1; j < bl.length && !(bl[j].type === 'heading' && (bl[j].level || 3) <= lvl); j++) body.push(bl[j]);
      if (body.length) out.push({ label: b.label || '', text: b.text, blocks: body });
    }
  };
  walk(blocks || []);
  return out;
}
