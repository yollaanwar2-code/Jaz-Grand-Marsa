// Procurement and tendering: the contractor tender TP01 for the mock-up rooms (its steps as a
// stepped timeline), the bills of quantities it rests on (an issue matrix and the BOQ tracker), the
// design consultant tender that appointed Studio Five (every tender email drawn as a score over the
// tender stages), and the consultancy contract. Rows of project.json open their records; the
// narrative of the workspace views tn, bq, ra, rp and ct comes from record.json.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { entityRow } from '../../core/entity.js';
import { fmtDate, statusTone, toDate, dayDiff } from '../../core/format.js';
import * as K from './kit.js';
import { loadProject, rows, recordView, viewBlocks, asOfLine, worldLinks, openSheet, focusEl, focusSection, safe, sec, contents, pickAfter, firstOf, cellText, cellLinks, recordBlocks, linkNode, steps, lateness, parseDay, stack, tally, PARTY } from './documents.js';

const col = (b, name) => (b?.head || []).findIndex(x => x.toLowerCase() === name.toLowerCase());
const cell = (row, i) => (i >= 0 ? row[i] : null);

export default {
  id: 'procurement', title: 'Procurement', css: ['world/css/intel-b.css'],
  async render(root, { id, query }, app) {
    const p = await loadProject();
    const [boq, bidders, gtr, risks, issues, decisions, vTn, vBq, vRa, vRp, vCt] = await Promise.all([
      rows('boqTracker'), rows('bidders'), rows('tenderCorrespondence'), rows('risks'), rows('issues'), rows('decisions'),
      ...['tn', 'bq', 'ra', 'rp', 'ct'].map(recordView)]);
    root.classList.add('ib', 'ib-proc');
    const tn = viewBlocks(vTn), bq = viewBlocks(vBq), ra = viewBlocks(vRa), rp = viewBlocks(vRp), ct = viewBlocks(vCt);

    // TP01 steps, read from the record table by its column names
    const stT = firstOf(pickAfter(tn, /^Tender steps/), 'table');
    const ix = n => col(stT, n);
    const stRows = (stT?.rows || []).map(r => ({ n: cellText(cell(r, ix('#'))), title: cellText(cell(r, ix('Step'))), by: cellText(cell(r, ix('By'))), date: cellText(cell(r, ix('Date'))), status: cellText(cell(r, ix('Status'))), note: cellText(cell(r, ix('Notes'))), links: cellLinks(cell(r, ix('Source'))) }));
    const done = stRows.filter(s => statusTone(s.status) === 'done').length;
    const tnK = firstOf(tn, 'kpis')?.items || [];
    const kp = label => tnK.find(k => k.label === label) || null;
    const sfBoq = boq.filter(b => b.sfStatus === 'Received').length;
    const award = bidders.find(b => /^Awarded/i.test(b.outcome));
    const ctK = firstOf(ct, 'kpis')?.items || [];

    root.append(
      K.pageHead({ kicker: 'Money · Procurement and tendering', title: 'Procurement',
        lead: 'How the project is bought: the mock-up rooms contractor tender TP01, the bills of quantities it rests on, and the design consultant tender that appointed Studio Five.',
        asOf: asOfLine(p, 'TP01 tender log, BOQ tracker, consultant tender correspondence') }),
      K.kpis([
        { label: 'TP01 tender steps done', value: stRows.length ? `${done} of ${stRows.length}` : null, note: [kp('Status')?.value, kp('Progress')?.note].filter(Boolean).join(' · ') || null, href: app.href('intel/procurement', { s: 'tp01' }) },
        { label: kp('Target')?.label ? 'Mock-up rooms complete' : 'Target', value: kp('Target')?.value || null, note: kp('Target')?.note?.replace(/^Mock-up rooms complete\s*/i, '').replace(/^\((.*)\)$/, '$1') || null },
        { label: 'Studio Five BOQs received', value: boq.length ? `${sfBoq} of ${boq.length - 1}` : null, note: `${boq.filter(b => b.sfStatus === 'Partial').length} partial (estimate only) · ${boq.filter(b => b.sfStatus === 'Not submitted').length} not submitted`, href: app.href('intel/procurement', { s: 'boq' }) },
        { label: 'Design firms invited', value: bidders.length || null, note: [award ? `${award.firm} awarded` : null, ctK[0] ? `contract: ${ctK[0].value} (${String(ctK[0].label).replace(/^Consultancy contract status on\s*/i, '')})` : null].filter(Boolean).join(' · '), href: app.href('intel/procurement', { s: 'consultant' }) },
      ]),
      contents([['tp01', 'TP01 tender'], ['boq', 'Bills of quantities'], ['consultant', 'Consultant tender'], ['contract', 'Contract']]),
    );

    /* ---------- 1. TP01 ---------- */
    root.append(safe('TP01', () => {
      const pkg = kp('Package');
      const wp = tn.find(b => b.type === 'text' && /^Work Package/i.test(b.text || ''));
      const items = stRows.map(s => { const due = parseDay(s.date); const late = lateness(due, s.status);
        return { n: s.n, title: s.title, meta: [s.by, s.date].filter(Boolean).join(' · '), status: s.status, note: s.note, links: s.links, flag: late ? late.text : null }; });
      const nextIdx = stRows.findIndex(s => statusTone(s.status) !== 'done');
      const conn = [
        ...p ? ['zones:P0'].filter(r => data.entity(r)) : [],
        ...decisions.filter(d => /TP01|mock-up/i.test(d.decision)).map(d => 'decisions:' + d.id),
        ...risks.filter(r => /mock-up/i.test(r.risk)).map(r => 'risks:' + r.id),
      ];
      const log = firstOf(pickAfter(tn, /correspondence log/i), 'table');
      const lc = n => col(log, n);
      const bid = pickAfter(tn, /^Bid comparison/);
      const bidNote = firstOf(bid, 'text'), bidHead = firstOf(bid, 'table')?.head || [];
      return sec('tp01', 'TP01 · Mock-up rooms contractor tender', [pkg ? `${pkg.value}: ${pkg.note}.` : null, wp?.text].filter(Boolean).join(' '),
        h('div.ib-prog', { role: 'img', 'aria-label': `${done} of ${stRows.length} tender steps done` },
          h('div.ib-prog-t', stRows.map((s, i) => h('i', { class: statusTone(s.status) === 'done' ? 'is-done' : i === nextIdx ? 'is-next' : '' }))),
          h('p.ib-prog-l', h('b.num', `${done} of ${stRows.length}`), ' steps done', kp('Progress')?.note ? h('span', ' · ' + kp('Progress').note) : null, kp('Status') ? h('span', ' · ', K.status(kp('Status').value)) : null)),
        h('div.ib-split',
          h('div', steps(items, app)),
          h('aside.ib-aside',
            h('h3.ib-grp', h('span', 'In the world')), worldLinks('zones:P0', app, { label: null }) || h('p.small', 'Not linked to a place yet.'),
            conn.length ? [h('h3.ib-grp', h('span', 'Connected in the record'), h('b.num', String(conn.length))), h('div.rel', conn.map(r => entityRow(r, app)).filter(Boolean))] : null,
            h('h3.ib-grp', h('span', 'Proposed contractors'), h('small', 'preliminary list, for AICHT approval')),
            recordBlocks(pickAfter(tn, /^Proposed contractors/).filter(b => b.type === 'list'), app))),
        h('div.ib-sub', h('h3.h4', 'Tender documents'), recordBlocks([firstOf(pickAfter(tn, /^Tender documents/), 'table')].filter(Boolean), app)),
        log ? h('div.ib-sub', h('h3.h4', 'TP01 correspondence log'), h('ol.ib-tl.ib-tl--plain', log.rows.map(r => h('li',
          h('div.ib-tl-row.ib-tl-row--static', h('span.ib-tl-d.num', fmtDate(parseDay(cellText(cell(r, lc('Date')))), 'short') || cellText(cell(r, lc('Date')))), h('span.ib-tl-p', cellText(cell(r, lc('From → To')))), h('span.ib-tl-e', cellText(cell(r, lc('Subject'))))),
          cellLinks(cell(r, lc('Source')))[0] ? linkNode(cellLinks(cell(r, lc('Source')))[0], app) : null)))) : null,
        h('div.ix-two.ib-sub',
          h('div', h('h3.h4.ib-h4b', 'Bid comparison'), h('p', h('span.na', 'Not available yet')), bidNote ? h('p.small', bidNote.text.replace(/\s*Cells are editable\.?/i, '')) : null,
            bidHead.length ? h('p.small', 'It will compare: ', bidHead.slice(1).join(' · '), '.') : null),
          h('div', h('h3.h4.ib-h4b', 'Next tender packages'), recordBlocks(pickAfter(tn, /^Next tender packages/), app))));
    }));

    /* ---------- 2. BOQ ---------- */
    root.append(safe('Bills of quantities', () => {
      const num = new Map(boq.map((b, i) => [b.id, String(i + 1).padStart(2, '0')]));
      const note = bq.find(b => b.type === 'text' && /submission dates/i.test(b.text || ''));
      const table = stack(K.table({ columns: [
        { key: 'n', label: '#', cls: 'ib-c-k', render: b => h('span.num.ib-n', num.get(b.id)), sort: b => b.id },
        { key: 'package', label: 'Package', cls: 'ib-c-k' },
        { key: 'item', label: 'Item', cls: 'ib-c-main', render: b => h('b.ib-cell-t', b.item) },
        { key: 'sf', label: 'Studio Five', render: b => K.status(b.sfStatus), text: b => b.sfStatus, sort: b => b.sfStatus },
        { key: 'sfSubmitted', label: 'What was submitted', render: b => [b.sfSubmitted && b.sfSubmitted !== '–' ? b.sfSubmitted : null, b.sfSubmittedDateText ? h('span.ib-cell-s', b.sfSubmittedDateText) : null] },
        { key: 'sfDueText', label: 'Submission due', render: b => { const due = parseDay(b.sfDueText); const l = lateness(due, b.sfStatus); return [b.sfDueText || null, l ? h('span.ib-flag', ' ' + l.text) : null]; } },
        { key: 'gcc', label: 'GCC', render: b => K.status(b.gccStatus), text: b => b.gccStatus, sort: b => b.gccStatus },
        { key: 'gccLevelOfDetail', label: 'GCC level of detail' },
        { key: 'src', label: 'Source', sort: false, render: b => [b.sfSourceLink ? K.out(b.sfSourceLink, 'Studio Five') : null, b.gccSourceLink ? K.out(b.gccSourceLink, 'GCC') : null] },
        { key: 'world', label: 'In the world', sort: false, render: b => worldLinks('boqTracker:' + b.id, app, { label: null }) },
      ], rows: boq, refOf: b => 'boqTracker:' + b.id, app,
      filters: [{ key: 'pkg', label: 'Package', options: [...new Set(boq.map(b => b.package))].map(x => [x, x.split(' ')[0]]), test: (b, v) => b.package === v }] }));
      return sec('boq', 'Bills of quantities', note ? note.text : 'For each package and trade: what Studio Five has submitted, what is due, and whether GCC has priced it.',
        issueMatrix(boq, num, app),
        h('div.ib-sub', h('h3.h4', 'BOQ tracker'), table),
        h('div.ib-sub', h('h3.h4', 'BOQ status'), recordBlocks(pickAfter(bq, /^BOQ status/), app)),
        h('p.small', 'The GCC priced summary by element is in ', h('a.blk-link', { href: app.href('intel/cost', { s: 'estimate' }), style: 'margin-left:0' }, 'Cost →'), '.'));
    }));

    /* ---------- 3. consultant tender ---------- */
    root.append(safe('Consultant tender', () => {
      const lead = rp.find(b => b.type === 'text');
      const raNote = ra.find(b => b.type === 'text' && /dash means/i.test(b.text || ''));
      const types = [...new Set(gtr.map(g => g.type))];
      const bidT = stack(K.table({ columns: [
        { key: 'firm', label: 'Firm', cls: 'ib-c-main', render: b => h('b.ib-cell-t', b.firm) },
        ...[['invited', 'Invited'], ['replied', 'Replied'], ['proposalEmailInOutlook', 'Proposal email in Outlook'], ['bafo', 'BAFO']].map(([k, l]) => ({ key: k, label: l, render: b => h('span.ib-tick', { class: b[k] ? 'is-y' : '', 'aria-label': `${l}: ${b[k] ? 'yes' : 'not in GCC Outlook'}` }, b[k] ? '✓' : '–'), text: b => (b[k] ? l : ''), sort: b => (b[k] ? 0 : 1) })),
        { key: 'outcome', label: 'Outcome', render: b => K.status(b.outcome) },
        { key: 'n', label: 'Emails', align: 'r', sort: b => (b.correspondenceIds || []).length, render: b => h('span.num.ib-amt', String((b.correspondenceIds || []).length)) },
      ], rows: bidders, onRow: b => openBidder(b, gtr, app) }));
      const gtrT = stack(K.table({ columns: [
        { key: 'dateTime', label: 'Date', cls: 'ib-c-k', render: g => h('span.nowrap', `${fmtDate(g.dateISO)} ${g.time}`), text: g => fmtDate(g.dateISO) },
        { key: 'flow', label: 'From → To', cls: 'ib-c-k', sort: g => g.from + g.to, render: g => h('span', `${g.from} → ${g.to}`), text: g => g.from + ' ' + g.to },
        { key: 'description', label: 'Description', cls: 'ib-c-main' },
        { key: 'type', label: 'Type' },
        { key: 'link', label: '', sort: false, render: g => K.out(g.link, 'Email') },
      ], rows: gtr, onRow: g => openEmail(g, app), search: 'Search the tender emails', filters: [{ key: 'type', label: 'Type', options: types, test: (g, v) => g.type === v }], sort: { key: 'dateTime', dir: 1 }, limit: 12 }));
      return sec('consultant', 'Design consultant tender', lead ? lead.text : null,
        tenderScore(gtr, bidders, firstOf(pickAfter(rp, /^Tender stages/), 'table'), app),
        h('div.ib-sub', h('h3.h4', 'Bidders at a glance'), raNote ? h('p.small.ib-note', raNote.text) : null, bidT),
        h('div.ib-sub', h('h3.h4', 'Every tender email'), gtrT),
        h('div.ib-sub', h('h3.h4', 'RFP and tender documents'), recordBlocks(pickAfter(rp, /^RFP and tender documents/), app)),
        h('div.ib-sub', h('h3.h4', 'Studio Five tender submission'), recordBlocks(pickAfter(rp, /^Studio Five tender submission/), app)),
        h('div.ib-sub', h('h3.h4', 'RFP folders on SharePoint'), recordBlocks(pickAfter(rp, /^RFP folders/), app)));
    }));

    /* ---------- 4. contract ---------- */
    root.append(safe('Contract', () => {
      const conn = [...risks.filter(r => /contract/i.test(r.category)).map(r => 'risks:' + r.id), ...issues.filter(i => /contract/i.test(i.category)).map(i => 'issues:' + i.id)];
      return sec('contract', 'Consultancy contract, Letter of Award and legal documents', 'The Studio Five appointment: the contract and its annexes, the AICHT legal comments, the Letter of Award and the legal documents on file.',
        recordBlocks(ct, app, 'ib-ct'),
        conn.length ? h('div.ib-sub', h('h3.h4', 'Connected risks and issues'), h('div.rel', conn.map(r => entityRow(r, app)).filter(Boolean))) : null);
    }));

    if (id) {
      const ref = ['boqTracker'].map(c => c + ':' + id).find(r => data.entity(r));
      const g = gtr.find(x => x.id === id), b = bidders.find(x => x.id === id);
      if (ref) { focusEl(root.querySelector(`[data-ref="${CSS.escape(ref)}"]`) || root.querySelector('#ib-boq'), { block: 'center' }); app.openEntity(ref); }
      else if (g) { focusEl(root.querySelector('#ib-consultant')); openEmail(g, app); }
      else if (b) { focusEl(root.querySelector('#ib-consultant')); openBidder(b, gtr, app); }
      else app.toast('This record is not in the procurement registers');
    } else focusSection(root, query);
  },
};

/** Studio Five / GCC × BOQ items: an issue sheet as on a drawing register. */
function issueMatrix(boq, num, app) {
  const GLYPH = { Received: 'full', Priced: 'full', Partial: 'half', Pending: 'ring', 'Not submitted': 'empty', 'Not priced': 'empty', 'N/A': 'dash', 'Not required': 'dash' };
  const pk = [...new Set(boq.map(b => b.package))];
  const glyph = (st, b, who) => h('button.ib-mx-c', { type: 'button', onclick: () => app.openEntity('boqTracker:' + b.id), title: `${num.get(b.id)} ${b.item} · ${who}: ${st}`, 'aria-label': `${b.package}, ${b.item}. ${who}: ${st}` }, h('i', { class: 'ib-g--' + (GLYPH[st] || 'empty') }));
  const legend = [...new Set([...boq.map(b => b.sfStatus), ...boq.map(b => b.gccStatus)])];
  return h('figure.ib-mx', { 'aria-label': 'What exists, by package and party' },
    h('div.ib-mx-scroll', h('div.ib-mx-g', { style: `--cols:${boq.length}` },
      h('span.ib-mx-h'), pk.map(x => h('span.ib-mx-pk', { style: `grid-column:span ${boq.filter(b => b.package === x).length}` }, x)),
      h('span.ib-mx-h'), boq.map(b => h('span.ib-mx-n.num', num.get(b.id))),
      h('span.ib-mx-rh', 'Studio Five'), boq.map(b => glyph(b.sfStatus, b, 'Studio Five')),
      h('span.ib-mx-rh', 'GCC'), boq.map(b => glyph(b.gccStatus, b, 'GCC')))),
    h('figcaption.ib-mx-leg', legend.map(st => h('span', h('i', { class: 'ib-g--' + (GLYPH[st] || 'empty') }), st)), h('span.small', 'Numbers refer to the BOQ tracker below; a mark opens the item.')));
}

/* ---------- the consultant tender as a score: firms down, days across, every email a mark ---------- */
const MARK = { Tender: 'cross', Invitation: 'o', Reply: 'dot', Query: 'tri', Submission: 'sq', Clarification: 'sqo', BAFO: 'dia', Evaluation: 'diao', Award: 'ring2' };
const RANGE = /^(\d{1,2})(?: ([A-Za-z]{3,4}))?(?: to (\d{1,2}) ([A-Za-z]{3,4}))? (\d{4})$/;
function stageSpan(text) {
  const m = RANGE.exec(String(text || '').trim()); if (!m) return null;
  const [, d1, mo1, d2, mo2, y] = m; const a = parseDay(`${d1} ${mo1 || mo2} ${y}`), b = d2 ? parseDay(`${d2} ${mo2} ${y}`) : a;
  return a && b ? { a, b } : null;
}
function tenderScore(gtr, bidders, stagesT, app) {
  if (!gtr.length) return null;
  const dates = gtr.map(g => g.dateISO).sort();
  const t0 = toDate(dates[0]), days = Math.max(1, dayDiff(dates[dates.length - 1], dates[0]) + 1);
  const x = iso => ((dayDiff(iso, dates[0]) + 0.5) / days * 100);
  const firms = bidders.map(b => b.firm);
  const lanes = [...firms.map(f => ({ key: f, label: f, awarded: bidders.find(b => b.firm === f && /^Awarded/i.test(b.outcome)) })), { key: 'AICHT', label: 'AICHT' }, { key: 'Bidders', label: 'All bidders' }];
  const laneOf = g => (g.from === 'GCC' ? g.to : g.from);
  // stages, from the record's tender stage table, stacked on as few lines as they need
  const sc = n => col(stagesT, n);
  const stages = (stagesT?.rows || []).map(r => ({ name: cellText(cell(r, sc('Stage'))), between: cellText(cell(r, sc('Between'))), emails: cellText(cell(r, sc('Emails'))), dates: cellText(cell(r, sc('Dates'))), span: stageSpan(cellText(cell(r, sc('Dates')))) })).filter(s => s.span);
  const rowsS = []; for (const s of stages) { let i = rowsS.findIndex(rw => rw.every(o => o.span.b < s.span.a || o.span.a > s.span.b)); if (i < 0) { rowsS.push([]); i = rowsS.length - 1; } rowsS[i].push(s); }
  // month and week marks
  const ticks = []; for (let i = 0; i < days; i++) { const d = new Date(t0); d.setDate(d.getDate() + i); if (d.getDate() === 1 || i === 0 || d.getDay() === 0) ticks.push({ iso: d, label: d.getDate() === 1 || i === 0 ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : String(d.getDate()), month: d.getDate() === 1 || i === 0 }); }
  const pos = iso => { const d = toDate(iso); return ((Math.round((d - t0) / 864e5) + 0.5) / days * 100).toFixed(3) + '%'; };
  return h('figure.ib-score', { 'aria-label': 'Every email of the design consultant tender, by firm and date' },
    h('div.ib-score-scroll', h('div.ib-score-in',
      h('div.ib-score-r.ib-score-ax', h('span.ib-score-l'), h('div.ib-score-t', ticks.map(t => h('span', { class: t.month ? 'is-m' : '', style: `left:${pos(t.iso)}` }, t.label)))),
      rowsS.map(rw => h('div.ib-score-r.ib-score-st', h('span.ib-score-l', rowsS[0] === rw ? 'Stages' : ''), h('div.ib-score-t', rw.map(s => h('span.ib-stage', { style: `left:${(x(s.span.a) - 0.5 / days * 100).toFixed(3)}%;width:${((dayDiff(s.span.b, s.span.a) + 1) / days * 100).toFixed(3)}%`, title: `${s.name} · ${s.dates} · ${s.between} · ${s.emails} emails` }, h('em', s.name)))))),
      lanes.map(l => { const mine = gtr.filter(g => laneOf(g) === l.key); const seen = {};
        return h('div.ib-score-r', { class: l.awarded ? 'is-award' : '' }, h('span.ib-score-l', l.label, l.awarded ? h('small', 'Awarded') : null),
          h('div.ib-score-t', mine.map(g => { const k = g.dateISO; const n = (seen[k] = (seen[k] || 0) + 1) - 1;
            return h('button.ib-mark', { type: 'button', class: (g.from === 'GCC' ? 'is-out' : 'is-in') + ' ib-m--' + (MARK[g.type] || 'dot'), style: `left:calc(${pos(g.dateISO)} + ${n * 9}px)`, title: `${fmtDate(g.dateISO)} ${g.time} · ${g.from} → ${g.to} · ${g.type}: ${g.description}`, 'aria-label': `${fmtDate(g.dateISO)}, ${g.from} to ${g.to}, ${g.type}: ${g.description}`, onclick: () => openEmail(g, app) }, h('i')); }))); }))),
    h('figcaption.ib-score-leg', h('span.ib-score-dir', h('i.is-out'), 'Sent by GCC'), h('span.ib-score-dir', h('i.is-in'), 'Received by GCC'),
      [...new Set(gtr.map(g => g.type))].map(t => h('span', h('b.ib-mark.ib-m--' + (MARK[t] || 'dot'), h('i')), t)),
      h('span.small', 'A mark opens the email record. Stages from the consultant RFP view of the record.')));
}

function openEmail(g, app) {
  openSheet(app, { ref: 'tenderCorrespondence:' + g.id, kicker: `Consultant tender · ${g.type}`, title: g.description,
    fields: [['Date', `${fmtDate(g.dateISO)}, ${g.time}`], ['From', g.from], ['To', g.to], ['Type', g.type]],
    links: [g.link && { url: g.link, label: 'Tender email', kind: 'Email' }] });
}
function openBidder(b, gtr, app) {
  const mine = gtr.filter(g => (b.correspondenceIds || []).includes(g.id));
  openSheet(app, { ref: 'bidders:' + b.id, kicker: 'Design consultant tender · bidder', title: b.firm, status: b.outcome,
    fields: [['Invited', b.invited ? 'Yes' : 'No invitation email in GCC Outlook'], ['Replied', b.replied ? 'Yes' : 'No reply in GCC Outlook'], ['Proposal email in Outlook', b.proposalEmailInOutlook ? 'Yes' : 'Not in GCC Outlook'], ['Best and Final Offer', b.bafo ? 'Yes' : 'Not in GCC Outlook']],
    after: mine.length ? [h('section', h('h3', `Tender emails · ${mine.length}`), h('div.rel', mine.map(g => h('button', { type: 'button', onclick: () => openEmail(g, app) }, h('span.t', fmtDate(g.dateISO, 'short')), h('span', `${g.type}: ${g.description}`), h('span.go', '→')))))] : [] });
}
