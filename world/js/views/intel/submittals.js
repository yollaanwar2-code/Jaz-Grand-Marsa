// Submittals: everything Studio Five and its sub-consultants have submitted, with revision, status
// in the record's words and GCC's review note. Drawn first as a sequence over time, one lane per
// discipline, then as the register (filter by discipline and status, search), then as revision
// chains where a submittal was issued more than once. A row opens its record with its connections.
// Routes: #/intel/submittals  ·  ?d=A|S|M (discipline)  ·  #/intel/submittals/<id> (one submittal).
// Data: project.json (submittals, disciplines), record.json (su).
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, statusTone, toDate, today } from '../../core/format.js';
import * as K from './kit.js';
import { loadProject, rows, recordView, viewBlocks, asOfLine, worldLinks, focusEl, focusSection, safe, sec, contents, firstOf, stack, tally, linkWord } from './documents.js';

const ORDER = ['A', 'S', 'M'];

export default {
  id: 'submittals', title: 'Submittals', css: ['world/css/intel-b.css'],
  async render(root, { id, query }, app) {
    const p = await loadProject();
    const [subs, disc, vSu] = await Promise.all([rows('submittals'), rows('disciplines'), recordView('su')]);
    root.classList.add('ib', 'ib-subm');
    const su = viewBlocks(vSu);
    const names = p?.enums?.disciplineNames || Object.fromEntries(subs.map(s => [s.disciplineCode, s.discipline]));
    const codes = [...new Set([...ORDER.filter(c => subs.some(s => s.disciplineCode === c)), ...subs.map(s => s.disciplineCode)])];
    const firmOf = c => disc.find(d => d.id === c)?.firm || '';
    const count = re => subs.filter(s => re.test(s.status)).length;
    const missing = subs.filter(s => /Missing|Not found/.test(s.status));
    const noLink = subs.filter(s => !s.link).length;
    const newest = subs.map(s => s.submittedISO).filter(Boolean).sort().pop();

    root.append(
      K.pageHead({ kicker: 'Design · Submittals', title: 'Submittals',
        lead: 'Every design submittal received from Studio Five and its sub-consultants, with its revision, its status in the record\'s words and GCC\'s review note.',
        asOf: asOfLine(p, newest ? 'Latest submittal ' + fmtDate(newest) : null) }),
      K.kpis([
        { label: 'Submittals', value: subs.length, note: codes.map(c => `${subs.filter(s => s.disciplineCode === c).length} ${names[c] || c}`).join(' · ') },
        { label: 'Approved or accepted', value: count(/Approved|Accepted/), tone: 'done' },
        { label: 'Under GCC review', value: count(/^Under review$/), tone: 'now' },
        { label: 'Commented', value: count(/^Commented$/) },
        { label: 'Missing or not found', value: missing.length, tone: missing.length ? 'alert' : null, note: missing.map(s => s.ref).join(' · ') || null, href: missing[0] ? app.href('intel/submittals/' + missing[0].id) : null },
      ]),
      contents([['sequence', 'Sequence'], ['register', 'Register'], ['chains', 'Revisions']]),
    );

    /* ---------- 1. the sequence over time ---------- */
    root.append(safe('Sequence', () => {
      const dates = subs.map(s => s.submittedISO).filter(Boolean).sort();
      if (!dates.length) return null;
      const a = toDate(dates[0]); a.setDate(a.getDate() - 4);
      const b = toDate(dates[dates.length - 1]); b.setDate(b.getDate() + 5);
      const now = today(); if (now > b && (now - b) / 864e5 < 20) b.setTime(now.getTime() + 2 * 864e5);
      const span = b - a, x = d => ((toDate(d) - a) / span * 100).toFixed(3) + '%';
      const months = []; const m = new Date(a.getFullYear(), a.getMonth(), 1); while (m <= b) { if (m >= a) months.push(new Date(m)); m.setMonth(m.getMonth() + 1); }
      const weeks = []; const w = new Date(a); w.setDate(w.getDate() + ((8 - w.getDay()) % 7)); while (w <= b) { weeks.push(new Date(w)); w.setDate(w.getDate() + 7); }
      const scroller = h('div.ib-seq-scroll');
      requestAnimationFrame(() => { if (scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft = scroller.scrollWidth; });
      scroller.append(h('div.ib-seq-in',
        h('div.ib-seq-row.ib-seq-ax', h('span.ib-seq-l'), h('div.ib-seq-t',
          weeks.map(d => h('i.ib-seq-wk', { style: { left: x(d) } })),
          months.map(d => h('span.ib-seq-m', { style: { left: x(d) } }, d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }))),
          now >= a && now <= b ? h('span.ib-seq-now', { style: { left: x(now) } }, h('em', 'Today')) : null)),
        codes.map(c => {
          const list = subs.filter(s => s.disciplineCode === c && s.submittedISO).sort((p1, p2) => p1.submittedISO.localeCompare(p2.submittedISO));
          // stack marks that fall on the same day
          const seen = {};
          return h('div.ib-seq-row', h('span.ib-seq-l', h('b', names[c] || c), h('small', firmOf(c))), h('div.ib-seq-t',
            list.map(s => { const k = s.submittedISO; const lvl = seen[k] = (seen[k] ?? -1) + 1;
              return h('button.ib-seq-d', { type: 'button', class: 'ib-seq-d--' + statusTone(s.status), style: `left:${x(k)};--lvl:${lvl}`, dataset: { ref: 'submittals:' + s.id },
                title: `${fmtDate(k)} · ${s.title} · Rev ${s.rev} · ${s.status}`, 'aria-label': `${s.title}, ${fmtDate(k)}, revision ${s.rev}, ${s.status}`, onclick: () => app.openEntity('submittals:' + s.id) }, h('i')); })));
        })));
      return sec('sequence', 'Submissions over time', 'One mark per submittal, on the day it was submitted, coloured by its status. Select a mark to open the submittal.',
        h('figure.ib-seq', scroller,
          h('figcaption.ix-legend.ib-seq-leg', [['done', 'Approved, accepted, responded, received'], ['now', 'Under review'], ['none', 'Commented'], ['alert', 'Missing or not found']].map(([t, l]) => h('span', h('i', { class: 'ib-seq-k ib-seq-d--' + t }), l)))));
    }));

    /* ---------- 2. the register ---------- */
    root.append(safe('Register', () => {
      const holder = h('div.ib-reg-holder');
      let d = codes.includes(query?.d) ? query.d : '';
      const chips = h('div.chips.ib-dfilter', { role: 'group', 'aria-label': 'Discipline' });
      const drawChips = () => set(chips, [['', 'All disciplines', subs.length], ...codes.map(c => [c, names[c] || c, subs.filter(s => s.disciplineCode === c).length])].map(([v, l, n]) =>
        h('button.chip', { type: 'button', 'aria-pressed': String(d === v), onclick: () => { d = v; drawChips(); draw(); history.replaceState(history.state, '', app.href('intel/submittals', v ? { d: v } : null)); } }, l, h('b.num', String(n)))));
      const columns = [
        { key: 'date', label: 'Submitted', cls: 'ib-c-k', sort: s => s.submittedISO || '', render: s => h('span.nowrap', fmtDate(s.submittedISO)), text: s => fmtDate(s.submittedISO) },
        { key: 'title', label: 'Submittal', cls: 'ib-c-main', sort: s => s.title, render: s => [h('span.ib-sub-ref', `${s.ref} · ${s.discipline}`), h('b.ib-cell-t', s.title)], text: s => `${s.ref} ${s.discipline} ${s.title}` },
        { key: 'rev', label: 'Rev', sort: s => s.rev, render: s => h('span.num.ib-rev', s.rev) },
        { key: 'status', label: 'Status', sort: s => s.status, render: s => K.status(s.status) },
        { key: 'note', label: 'Review note', cls: 'ib-c-full', sort: false, render: s => (s.reviewNote ? h('span.ib-cell-s', s.reviewNote) : null), text: s => s.reviewNote },
        { key: 'link', label: 'Link', sort: false, render: s => (s.link ? K.out(s.link, linkWord(s.linkKind)) : h('span.ib-nolink.small', 'Not found in Outlook')) },
        { key: 'world', label: 'In the world', sort: false, render: s => worldLinks('submittals:' + s.id, app, { label: null }) },
      ];
      const statuses = [...new Set(subs.map(s => s.status))];
      function draw() {
        set(holder, stack(K.table({ columns, rows: d ? subs.filter(s => s.disciplineCode === d) : subs, refOf: s => 'submittals:' + s.id, app, search: 'Search titles, references, notes',
          filters: [{ key: 'status', label: 'Status', options: statuses, test: (s, v) => s.status === v }], sort: { key: 'date', dir: -1 } })));
        root.querySelectorAll('.ib-reg-holder tbody tr[data-ref]').forEach(tr => tr.setAttribute('aria-label', 'Open ' + (data.entity(tr.dataset.ref)?.title || 'submittal')));
      }
      drawChips(); draw();
      const note = firstOf(su, 'text');
      return sec('register', 'Register', note ? note.text + ' Newest first.' : 'Newest first.',
        chips, holder,
        h('p.small', `${noLink} of ${subs.length} rows have no email or file link in the record; the register prints “Not found in Outlook” for them. Links open for people with access to the GCC project mailbox.`));
    }));

    /* ---------- 3. revision chains ---------- */
    root.append(safe('Revisions', () => {
      const byRef = new Map();
      for (const s of subs) { if (!byRef.has(s.ref)) byRef.set(s.ref, []); byRef.get(s.ref).push(s); }
      const chains = [...byRef.entries()].filter(([, l]) => l.length > 1).map(([ref, l]) => [ref, l.sort((x1, x2) => (x1.submittedISO || '').localeCompare(x2.submittedISO || '') || String(x1.rev).localeCompare(String(x2.rev)))]);
      if (!chains.length) return sec('chains', 'Revisions', null, h('p.small', 'No submittal has been issued in more than one revision yet.'));
      return sec('chains', 'Revisions of the same submittal', 'Where a submittal was issued more than once, its revisions in order, each with the status and review note GCC recorded.',
        tally([[chains.length, 'submittals issued more than once'], [chains.reduce((n, [, l]) => n + l.length, 0), 'issues in these chains']]),
        h('div.ib-chains', chains.map(([ref, list]) => h('section.ib-chain',
          h('h3.ib-grp', h('span', ref), h('small', list[0].discipline)),
          h('ol.ib-chain-l', list.map(s => h('li', { class: 'ib-chain--' + statusTone(s.status) },
            h('button', { type: 'button', dataset: { ref: 'submittals:' + s.id }, onclick: () => app.openEntity('submittals:' + s.id) },
              h('span.ib-chain-rev', h('span.kicker', 'Rev'), h('b.num', s.rev)),
              h('span.ib-chain-b', h('span.ib-chain-t', s.title), h('span.ib-chain-m', fmtDate(s.submittedISO)), K.status(s.status), s.reviewNote ? h('span.ib-cell-s', s.reviewNote) : null)))))))),
        h('p.small.ib-note', 'Revision numbers are copied as Studio Five issued them.'));
    }));

    if (id) {
      const ref = 'submittals:' + id;
      if (data.entity(ref)) { focusEl(root.querySelector(`#ib-register tr[data-ref="${CSS.escape(ref)}"]`) || root.querySelector(`[data-ref="${CSS.escape(ref)}"]`), { block: 'center' }); app.openEntity(ref); }
      else app.toast('This submittal is not in the register');
    } else focusSection(root, query);
  },
};
