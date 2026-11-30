// Cost control: the GCC Order of Cost Estimate (OCE Rev.00) built up from its packages to the grand
// total, the Studio Five MEP estimate checked line by line against it, and the construction cash
// flow forecast that follows from it. Every figure comes from project.json / record.json; shares,
// subtotals, variances and running totals are worked out here with the formulas of SCHEMA.md.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, statusTone } from '../../core/format.js';
import * as K from './kit.js';
import { loadProject, rows, recordView, viewBlocks, asOfLine, fmtM, fmtEGP, na, worldLinks, openSheet, focusEl, focusSection, safe, sec, contents, pickAfter, firstOf, cellText, recordBlocks, linkNode, stack, tally } from './documents.js';

const VAR_TONE = { 'Within ±10%': 'done', Review: 'next', Reconcile: 'alert', 'Not comparable': 'wait' };
const varStatus = t => (t ? h('span.status.wrap-ok.status--' + (VAR_TONE[t] || statusTone(t)), t) : na());
/** SCHEMA.md "Cost variance": null when a side is not priced. */
function variance(gcc, sf) {
  if (gcc == null || sf == null) return { v: null, pct: null, status: 'Not comparable' };
  const v = sf - gcc, pct = gcc ? v / gcc * 100 : null;
  return { v, pct, status: pct == null ? 'Not comparable' : Math.abs(pct) <= 10 ? 'Within ±10%' : Math.abs(pct) <= 25 ? 'Review' : 'Reconcile' };
}
const pctText = p => (p == null ? '' : (p < 0 ? '−' : p > 0 ? '+' : '') + Math.round(Math.abs(p)) + '%'); // half away from zero, as the record prints it
const share = (v, of) => (of ? (v / of * 100).toFixed(1) + '%' : '');
const m1 = v => (v ? v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–');

export default {
  id: 'cost', title: 'Cost', css: ['world/css/intel-b.css'],
  async render(root, { id, query }, app) {
    const p = await loadProject();
    const [pk, cs, lines, cf, srcs, legR, legS, vCe, vBq] = await Promise.all([
      rows('estimatePackages'), rows('costSummary'), rows('costLines'), rows('cashFlow'), rows('comparisonSources'),
      rows('legacyResortMepCost'), rows('legacyStaffMepCost'), recordView('ce'), recordView('bq')]);
    root.classList.add('ib', 'ib-cost');
    const ce = viewBlocks(vCe);
    const fig = idk => cs.find(r => r.id === idk) || null;
    const amount = (...ids) => { for (const k of ids) { const r = fig(k); if (r?.amountEGP != null) return r.amountEGP; } return null; };
    const gccSrc = srcs.find(s => s.partyKey === 'gcc' && s.topic === 'cost');
    const sfSrc = srcs.find(s => s.partyKey === 'sf' && s.topic === 'cost');

    // the build-up
    const base = pk.reduce((a, r) => a + (r.amountEGP || 0), 0);
    const cont = amount('cs-contingency-25', 'cs-m-contingency-25'), esc = amount('cs-escalation-15', 'cs-m-escalation-15');
    const total = amount('cs-total-budget', 'cs-m-total-excluding-vat', 'cs-m-gcc-with-25-contingency-and-15-escalation');
    const optional = amount('cs-m-optional-items-priced-separately');
    const grand = total != null && optional != null ? total + optional : null;
    const grandText = fig('cs-ce-grand-total')?.valueText || (grand != null ? fmtM(grand) : null);
    const sfResort = amount('cs-m-sf-mep-resort'), sfStaff = amount('cs-m-sf-mep-staff-accommodation');

    // MEP comparison
    const groups = [...new Set(lines.map(l => l.group))];
    const sub = g => { const both = lines.filter(l => (!g || l.group === g) && l.gccEGP != null && l.sfEGP != null); const a = both.reduce((s, l) => s + l.gccEGP, 0), b = both.reduce((s, l) => s + l.sfEGP, 0); return { gcc: a, sf: b, n: both.length, ...variance(a, b) }; };
    const all = sub(null);

    root.append(
      K.pageHead({ kicker: 'Money · Cost control', title: 'Cost',
        lead: 'The GCC Order of Cost Estimate built up from its packages, the Studio Five MEP estimate checked line by line against it, and the funding forecast that follows from it.',
        asOf: asOfLine(p, gccSrc ? `${gccSrc.title}, ${String(gccSrc.note || '').replace(/,\s*same email.*$/i, '').replace(/^Issued/, 'issued')}` : null, 'EGP excluding VAT') }),
      K.kpis([
        { label: 'Base cost', value: fmtM(base), note: `${fmtEGP(base)} · P0 + P1 + P2` },
        { label: 'Budget excl. VAT', value: total != null ? fmtM(total) : null, note: 'With 25% contingency and 15% escalation' },
        { label: 'Grand total', value: grandText, note: optional != null ? `With optional items, ${fmtM(optional)}` : null },
        { label: 'MEP, Studio Five against GCC', value: all.n ? fmtM(all.v, { sign: true }) : null, note: all.n ? `${pctText(all.pct)} on the ${all.n} lines both have priced · ${all.status}` : null, tone: all.status === 'Reconcile' ? 'alert' : null },
      ]),
      contents([['estimate', 'The estimate'], ['mep', 'MEP comparison'], ['cashflow', 'Cash flow'], ['sources', 'Sources']]),
    );

    /* ---------- 1. the estimate, built up ---------- */
    root.append(safe('The estimate, built up', () => {
      const comp = firstOf(pickAfter(ce, /^Budget composition/), 'table');
      const compLabel = amt => (comp?.rows || []).map(r => cellText(r[0])).find((_, i) => cellText(comp.rows[i][1]) === fmtM(amt)) || null;
      const zoneOf = r => data.related('estimatePackages:' + r.id).map(x => data.entity(x.ref)).find(e => e?._coll === 'zones') || null;
      const grp = new Map();
      for (const r of pk) { const z = zoneOf(r); const key = z?.package || 'Other'; if (!grp.has(key)) grp.set(key, { key, zone: z, items: [] }); grp.get(key).items.push(r); }
      const G = [...grp.values()].map(g => { const sum = g.items.reduce((a, r) => a + r.amountEGP, 0); return { ...g, sum, label: compLabel(sum) || g.key }; });

      const order = g => { const i = (comp?.rows || []).findIndex(r => cellText(r[0]) === g.label); return i < 0 ? 99 : i; };
      const parts = [...[...G].sort((a, b) => order(a) - order(b)).map((g, i) => ({ label: g.label, value: g.sum, cls: 'ib-seg--' + ['a', 'b', 'c', 'd'][i % 4] })),
        cont != null ? { label: 'Contingency (25%)', value: cont, cls: 'ib-seg--cont' } : null, esc != null ? { label: 'Escalation (15%)', value: esc, cls: 'ib-seg--esc' } : null].filter(Boolean);
      const span = grand || total || base;
      const x = v => (v / span * 100).toFixed(3) + '%';
      const band = h('figure.ib-band', { 'aria-label': 'Composition of the GCC estimate' },
        h('div.ib-dims',
          h('div.ib-dim', { style: `left:0;width:${x(base)}` }, h('span', 'Base cost ', h('b.num', fmtM(base))))),
        h('div.ib-band-bar', parts.map(s => h('i', { class: s.cls, style: `flex:${s.value} 0 0`, title: `${s.label}: ${fmtM(s.value)}` })), optional != null ? h('i.ib-seg--opt', { style: `flex:${optional} 0 0`, title: `Optional items: ${fmtM(optional)}` }) : null),
        h('div.ib-dims.ib-dims--b',
          total != null ? h('div.ib-dim', { style: `left:0;width:${x(total)}` }, h('span', 'Budget excl. VAT ', h('b.num', fmtM(total)))) : null,
          grand != null ? h('div.ib-dim.ib-dim--g', { style: `left:0;width:100%` }, h('span', 'Grand total ', h('b.num', grandText))) : null),
        h('figcaption.ib-band-leg', [...parts, optional != null ? { label: 'Optional items, priced separately', value: optional, cls: 'ib-seg--opt' } : null].filter(Boolean).map(s =>
          h('span', h('i', { class: s.cls }), h('em', s.label), h('b.num', fmtM(s.value)), h('small', s.cls === 'ib-seg--opt' ? '' : share(s.value, total) + ' of budget')))));

      const ledger = h('div.ib-ledger', { role: 'table', 'aria-label': 'Cost statement' },
        h('div.ib-lg-head', { role: 'row' }, h('span', { role: 'columnheader' }, 'Element'), h('span', { role: 'columnheader' }, 'EGP excl. VAT'), h('span', { role: 'columnheader', title: 'Share of the base cost' }, 'Share')),
        G.map(g => [
          h('div.ib-lg-grp', { role: 'row' }, h('span', { role: 'rowheader' }, g.label, g.label !== g.key ? h('small', g.key) : null), h('span.num', { role: 'cell' }, g.items.length > 1 ? Math.round(g.sum).toLocaleString('en-US') : ''), h('span', { role: 'cell' }, g.items.length > 1 ? share(g.sum, base) : '')),
          g.items.map(r => h('div.ib-lg-row', { role: 'row', dataset: { ref: 'estimatePackages:' + r.id } },
            h('span.ib-lg-l', { role: 'rowheader' }, h('button', { type: 'button', onclick: () => app.openEntity('estimatePackages:' + r.id) }, r.name), worldLinks('estimatePackages:' + r.id, app, { label: null })),
            h('span.num', { role: 'cell' }, Math.round(r.amountEGP).toLocaleString('en-US')), h('span', { role: 'cell' }, share(r.amountEGP, base))))]),
        h('div.ib-lg-tot', { role: 'row' }, h('span', { role: 'rowheader' }, 'Base cost'), h('span.num', { role: 'cell' }, Math.round(base).toLocaleString('en-US')), h('span', { role: 'cell' }, '100%')),
        cont != null ? h('div.ib-lg-add', { role: 'row' }, h('span', { role: 'rowheader' }, 'Contingency (25%)'), h('span.num', { role: 'cell' }, Math.round(cont).toLocaleString('en-US')), h('span', { role: 'cell' }, '')) : null,
        esc != null ? h('div.ib-lg-add', { role: 'row' }, h('span', { role: 'rowheader' }, 'Escalation (15%)'), h('span.num', { role: 'cell' }, Math.round(esc).toLocaleString('en-US')), h('span', { role: 'cell' }, '')) : null,
        total != null ? h('div.ib-lg-tot.ib-lg-tot--strong', { role: 'row' }, h('span', { role: 'rowheader' }, 'Total budget excl. VAT'), h('span.num', { role: 'cell' }, Math.round(total).toLocaleString('en-US')), h('span', { role: 'cell' }, '')) : null,
        optional != null ? h('div.ib-lg-add', { role: 'row' }, h('span', { role: 'rowheader' }, 'Optional items, priced separately'), h('span.num', { role: 'cell' }, Math.round(optional).toLocaleString('en-US')), h('span', { role: 'cell' }, '')) : null,
        grand != null ? h('div.ib-lg-tot', { role: 'row' }, h('span', { role: 'rowheader' }, 'Grand total'), h('span.num', { role: 'cell' }, Math.round(grand).toLocaleString('en-US')), h('span', { role: 'cell' }, '')) : null);

      const bqNote = viewBlocks(vBq).find(b => b.type === 'text' && /working estimate sheet/i.test(b.text || ''));
      return sec('estimate', 'The estimate, built up', 'GCC Order of Cost Estimate, element by element, then contingency, escalation and the optional items.',
        band, ledger,
        h('p.src', gccSrc ? `${gccSrc.title}, summary page` : 'GCC Order of Cost Estimate', gccSrc?.emailLink ? linkNode({ href: gccSrc.emailLink, label: 'Email with the file' }, app) : null),
        bqNote ? h('p.small.ib-note', bqNote.text) : null);
    }));

    /* ---------- 2. MEP: GCC budget against the Studio Five estimate ---------- */
    root.append(safe('MEP comparison', () => {
      const basis = ce.find(b => b.type === 'text' && /^PMC basis/i.test(b.text || ''));
      const sfTotal = { [groups[0]]: sfResort, [groups[1]]: sfStaff };
      const charts = groups.map(g => { const s = sub(g);
        return h('div.ib-mep-g', h('h3.ib-grp', h('span', g), h('b.num', String(lines.filter(l => l.group === g).length))),
          K.pairBars(lines.filter(l => l.group === g).map(l => { const v = variance(l.gccEGP, l.sfEGP); return { label: l.item, a: l.gccEGP, b: l.sfEGP, ref: 'costLines:' + l.id, note: v.v == null ? (l.pageVariance?.status || v.status) : `${fmtM(v.v, { sign: true })} (${pctText(v.pct)}) · ${l.pageVariance?.status || v.status}` }; }),
            { a: 'GCC budget · OCE Rev.00', b: 'Studio Five estimate', fmt: v => fmtM(v), app }),
          h('dl.ib-mep-sum',
            h('dt', 'Lines priced by both'), h('dd', `GCC ${fmtM(s.gcc)} · Studio Five ${fmtM(s.sf)}`),
            h('dt', 'Variance'), h('dd', h('b.num', fmtM(s.v, { sign: true })), ` ${pctText(s.pct)} `, varStatus(s.status)),
            sfTotal[g] != null ? [h('dt', "Studio Five's own total"), h('dd', fmtM(sfTotal[g]))] : null));
      });
      const table = stack(K.table({ columns: [
        { key: 'item', label: 'Item', cls: 'ib-c-main', render: l => [h('b.ib-cell-t', l.item), h('span.ib-cell-s', l.group)], text: l => l.item + ' ' + l.group, sort: l => l.item },
        { key: 'gcc', label: 'GCC budget', align: 'r', sort: l => l.gccEGP, render: l => [l.gccEGP != null ? h('b.num.ib-amt', fmtM(l.gccEGP)) : h('span.na', 'Not priced'), h('span.ib-cell-s.ib-ref', 'OCE Rev.00 · ' + l.gccRef)], text: l => l.gccRef },
        { key: 'sf', label: 'Studio Five', align: 'r', sort: l => l.sfEGP, render: l => [l.sfEGP != null ? h('b.num.ib-amt', fmtM(l.sfEGP)) : h('span.na', 'Not priced'), h('span.ib-cell-s.ib-ref', l.sfRef)], text: l => l.sfRef },
        { key: 'var', label: 'Variance', align: 'r', sort: l => variance(l.gccEGP, l.sfEGP).v, render: l => { const v = variance(l.gccEGP, l.sfEGP); return v.v == null ? h('span.small', 'n/a') : h('span.num.ib-amt', fmtM(v.v, { sign: true })); } },
        { key: 'pct', label: '%', align: 'r', sort: l => variance(l.gccEGP, l.sfEGP).pct, render: l => pctText(variance(l.gccEGP, l.sfEGP).pct) },
        { key: 'status', label: 'Status', render: l => varStatus(l.pageVariance?.status || variance(l.gccEGP, l.sfEGP).status), text: l => l.pageVariance?.status },
        { key: 'note', label: 'Comment', cls: 'ib-c-full', render: l => l.note ? h('span.ib-cell-s', l.note) : null },
        { key: 'world', label: 'In the world', sort: false, render: l => worldLinks('costLines:' + l.id, app, { label: null }) },
      ], rows: lines, refOf: l => 'costLines:' + l.id, app,
      filters: [
        { key: 'group', label: 'Group', options: groups.map(g => [g, g.replace(/\s*\(.*\)$/, '')]), test: (l, v) => l.group === v },
        { key: 'status', label: 'Status', options: Object.keys(VAR_TONE).filter(k => lines.some(l => (l.pageVariance?.status || variance(l.gccEGP, l.sfEGP).status) === k)), test: (l, v) => (l.pageVariance?.status || variance(l.gccEGP, l.sfEGP).status) === v },
      ] }));
      return sec('mep', 'MEP: GCC budget against the Studio Five estimate', basis ? basis.text : null,
        h('div.ix-two', charts),
        h('p.ib-mep-total', h('span.kicker', 'MEP total, lines priced by both'), h('span', `GCC ${fmtM(all.gcc)}`), h('span', `Studio Five ${fmtM(all.sf)}`), h('b.num', fmtM(all.v, { sign: true })), h('span', pctText(all.pct)), varStatus(all.status)),
        h('div.ib-sub', h('h3.h4', 'Variance report, line by line'), h('p.small', 'Each value carries the line of the document it comes from. A row opens the cost line with its connections.'), table),
        h('div.ix-two.ib-sub',
          h('div', h('h3.h4.ib-h4b', 'PMC recommended actions'), recordBlocks(pickAfter(ce, /^PMC recommended actions/), app)),
          h('div', h('h3.h4.ib-h4b', 'What the comparison shows'), recordBlocks(pickAfter(ce, /^What the comparison shows/), app))),
        legacy(legR, legS));
    }));

    /* ---------- 3. cash flow ---------- */
    root.append(safe('Cash flow', () => {
      const months = cf.map(r => r.month), tot = cf.map(r => (r.p0 || 0) + (r.p1 || 0) + (r.p2 || 0));
      const grandCf = tot.reduce((a, v) => a + v, 0); let run = 0;
      const rowsCf = cf.map((r, i) => ({ ...r, total: tot[i], cum: (run += tot[i]) }));
      const peak = rowsCf.reduce((m, r) => (r.total > (m?.total ?? -1) ? r : m), null);
      const peaks = rowsCf.filter(r => peak && Math.abs(r.total - peak.total) < 1e-9).map(r => r.month);
      const how = ce.find(b => b.type === 'text' && /^How it is built/i.test(b.text || ''));
      const fmt0 = v => Math.round(v).toLocaleString('en-US') + 'M'; // axis ticks only
      return sec('cashflow', 'Construction cash flow forecast', 'Indicative monthly spend in EGP million, including the 25% contingency and the 15% escalation. A GCC planning forecast for funding, not a contractor payment schedule.',
        tally([[m1(grandCf) + 'M', 'over ' + months.length + ' months'], peak ? [m1(peak.total) + 'M', 'a month at the peak, ' + peaks.join(' and ')] : null]),
        h('div.ib-cf',
          h('div.ib-chart', h('p.kicker.ib-figk', 'Monthly spend by package, EGP million'), h('div.ib-chart-in', K.columns(months, [
            { name: 'P1 Resort components', values: cf.map(r => r.p1 || 0), tone: 'ink' },
            { name: 'P2 Staff accommodation', values: cf.map(r => r.p2 || 0), tone: 'gcc' },
            { name: 'P0 Mock-up rooms', values: cf.map(r => r.p0 || 0), tone: 'var(--brass)' }], { stacked: true, fmt: fmt0, height: 250 }))),
          h('div.ib-chart', h('p.kicker.ib-figk', 'Cumulative spend, EGP million'), h('div.ib-chart-in', K.curve(months, tot, { fmt: fmt0, height: 200, label: 'Running total, EGP million' })))),
        stack(K.table({ columns: [
          { key: 'month', label: 'Month', cls: 'ib-c-main', render: r => h('b.ib-cell-t', r.month), sort: r => r.order },
          { key: 'p1', label: 'P1 Resort', align: 'r', render: r => h('span.num.ib-amt', m1(r.p1)) },
          { key: 'p2', label: 'P2 Staff', align: 'r', render: r => h('span.num.ib-amt', m1(r.p2)) },
          { key: 'p0', label: 'P0 Mock-up', align: 'r', render: r => h('span.num.ib-amt', m1(r.p0)) },
          { key: 'total', label: 'Month total', align: 'r', render: r => h('b.num.ib-amt', m1(r.total)) },
          { key: 'cum', label: 'Running total', align: 'r', render: r => h('span.num.ib-amt', m1(r.cum)) },
          { key: 'pc', label: 'Of total', align: 'r', sort: r => r.cum, render: r => (grandCf ? Math.round(r.cum / grandCf * 100) + '%' : '') },
        ], rows: rowsCf, onRow: r => openMonth(r, grandCf, how, app), sort: { key: 'month', dir: 1 } })),
        h('p.ib-tally.ib-cf-tot', h('span.kicker', 'Totals, EGP million'), ...[['P1', 'p1'], ['P2', 'p2'], ['P0', 'p0']].map(([l, k]) => h('span', l + ' ', h('b.num', m1(cf.reduce((a, r) => a + (r[k] || 0), 0))))), h('span', 'All ', h('b.num', m1(grandCf)))),
        how ? h('p.small.ib-note', how.text) : null);
    }));

    /* ---------- 4. sources ---------- */
    root.append(safe('Sources', () => sec('sources', 'Source documents', 'The documents the estimate and the comparison are built on.',
      h('div.ib-srcdocs', [gccSrc, sfSrc].filter(Boolean).map(s => h('article.ib-srcdoc',
        h('span.kicker', s.partyName), h('h3', s.title), h('p.ib-file', s.file), h('p.small', s.note),
        s.emailLink ? linkNode({ href: s.emailLink, label: 'Open the email with the file' }, app) : null))),
      h('p.small', 'Email links open for people with access to the GCC project mailbox.'))));

    if (id) {
      const ref = ['estimatePackages', 'costLines', 'cashFlow'].map(c => c + ':' + id).find(r => data.entity(r));
      if (ref?.startsWith('cashFlow')) { focusEl(root.querySelector('#ib-cashflow')); const r = cf.find(x => x.id === id); if (r) openMonth({ ...r, total: (r.p0 || 0) + (r.p1 || 0) + (r.p2 || 0) }, null, null, app); }
      else if (ref) { focusEl(root.querySelector(`[data-ref="${CSS.escape(ref)}"]`), { block: 'center' }); app.openEntity(ref); }
      else app.toast('This cost record is not in the project data');
    } else focusSection(root, query);
  },
};

function openMonth(r, grandCf, how, app) {
  openSheet(app, { ref: 'cashFlow:' + r.id, kicker: 'Cash flow forecast · EGP million', title: r.month,
    fields: [['P1 Resort components', m1(r.p1)], ['P2 Staff accommodation', m1(r.p2)], ['P0 Mock-up rooms', m1(r.p0)], ['Month total', m1(r.total)],
      r.cum != null ? ['Running total', `${m1(r.cum)}${grandCf ? ` (${Math.round(r.cum / grandCf * 100)}% of ${m1(grandCf)})` : ''}`] : null].filter(Boolean),
    after: how ? [h('section', h('h3', 'How the forecast is built'), h('p', how.text))] : [] });
}

/** The earlier comparison, kept for the notes that say what some GCC lines contain. */
function legacy(r, s) {
  if (!r.length && !s.length) return null;
  const tbl = (title, list) => h('div.blk-table', h('h4.blk-h4', title), h('div.reg-scroll', h('table.reg.ib-rt.ib-rt--lab',
    h('thead', h('tr', ['Item', 'GCC', 'Studio Five', 'Note'].map(x => h('th', x)))),
    h('tbody', list.map(x => h('tr', h('td', x.item), h('td.nowrap', { dataset: { label: 'GCC' } }, h('span.ib-tdv', x.gccEGP != null ? fmtM(x.gccEGP) : 'Not priced')), h('td.nowrap', { dataset: { label: 'Studio Five' } }, h('span.ib-tdv', x.sfEGP != null ? fmtM(x.sfEGP) : 'Not priced')), h('td', { dataset: { label: 'Note' }, class: x.note ? null : 'ib-empty' }, h('span.ib-tdv', x.note || ''))))))));
  return h('details.blk-details.ib-sub', h('summary', 'Earlier comparison, superseded'),
    h('div.blk', h('p.small', 'An earlier line-up of the same MEP lines, superseded by the variance report above. Kept because its notes say what some GCC lines contain.'),
      r.length ? tbl('Resort MEP', r) : null, s.length ? tbl('Staff accommodation MEP', s) : null));
}
