// Programme: the GCC Project Master Schedule and the Studio Five Baseline Programme Rev 02 on one
// scale, against today and against the Owner's end-of-January design target (MOM-07); the
// milestones side by side with the difference in days; what comes next; and both Primavera P6
// activity lists as a collapsible WBS tree with a Gantt for the selected branch.
// Every date comes from world/data/project.json; differences and states are worked out here.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, today, toDate, dayDiff, DATA_REQUIRED, NOT_AVAILABLE } from '../../core/format.js';
import { pageHead, section, kpis, table, gantt, narrative, na, out } from './kit.js';
import { areasOf, places, phaseState, phaseDays, daysUntil, safe, asOfLine, scrollToEl, row, rowList, dateLead } from './index.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Primavera's own date style: 06-Oct-26, with " A" for an actual date. */
const p6Date = (iso, actual) => { const d = toDate(iso); return d && !isNaN(d) ? `${String(d.getDate()).padStart(2, '0')}-${MON[d.getMonth()]}-${String(d.getFullYear()).slice(2)}${actual ? ' A' : ''}` : ''; };
const days = n => `${n} day${Math.abs(n) === 1 ? '' : 's'}`;
/** Milestone difference, the workspace rule: GCC date minus Studio Five date, in days. */
const msDiff = m => (m.gccDateISO && m.sfDateISO ? dayDiff(m.gccDateISO, m.sfDateISO) : null);
const msDiffText = d => (d == null ? 'n/a' : d === 0 ? 'Same day' : d > 0 ? `SF ${days(d)} earlier` : `SF ${days(-d)} later`);
const monthStart = d => new Date(d.getFullYear(), d.getMonth(), 1);
const monthAfter = d => new Date(d.getFullYear(), d.getMonth() + 1, 1);

export default {
  id: 'programme', title: 'Programme', css: ['world/css/intel-a.css'],

  async render(root, { id, query }, app) {
    const project = await data.project();
    const C = n => data.collection(n).catch(() => []);
    const [phases, ms, tms, srcs, p6g, p6s] = await Promise.all(['programmePhases', 'programmeMilestones', 'timelineMilestones', 'comparisonSources', 'p6Gcc', 'p6Sf'].map(C));
    const now = new Date(), t = today();
    const byOrder = (a, b) => a.order - b.order;
    const G = phases.filter(p => p.party === 'gcc').sort(byOrder), S = phases.filter(p => p.party === 'sf').sort(byOrder);
    const pairs = [...G.map(g => ({ phase: g.phase, g, s: S.find(x => x.phase === g.phase) || null })), ...S.filter(s => !G.some(g => g.phase === s.phase)).map(s => ({ phase: s.phase, g: null, s }))];
    // The Owner's design target and the design-finish milestones, found by id, else by their wording.
    const target = tms.find(m => m.id === 'ms-2027-01-31-01') || tms.find(m => /end of january/i.test(m.label || ''));
    const align = tms.find(m => m.id === 'ms-2027-02-11-01') || tms.find(m => /design finish/i.test(m.label || '') && /GCC master schedule/i.test(m.label || ''));
    const ddi = ms.find(m => m.id === 'tk-detailed-design-and-ift-issued') || ms.find(m => /detailed design/i.test(m.milestone || ''));
    const src = k => srcs.find(s => s.topic === 'programme' && s.partyKey === k);
    const curOf = list => list.filter(p => phaseState(p, now).key === 'now');

    root.classList.add('ia', 'ia-p');
    root.append(pageHead({
      kicker: 'Time · Programme',
      title: 'Programme',
      lead: 'The GCC Project Master Schedule and the Studio Five Baseline Programme Rev 02, phase by phase and activity by activity, measured against today and against the Owner’s end-of-January design target.',
      asOf: asOfLine(project),
    }));
    root.append(safe('Programme figures', () => figures()));

    const p6 = { el: null, focus: null };
    root.append(
      safe('Two schedules on one scale', () => compare()),
      safe('The Owner’s design target', () => targetSection()),
      safe('Coming up', () => comingUp()),
      safe('Milestones', () => milestones()),
      safe('Primavera P6', () => p6Section()),
      safe('Sources', () => sources()),
    );
    // narrative blocks load after the page is drawn, into their own slots
    fillNarrative();

    /* ---------- figures ---------- */
    function figures() {
      const gc = curOf(G).filter(p => !/mock-up/i.test(p.phase)), sc = curOf(S).filter(p => !/mock-up/i.test(p.phase));
      const firstOf = (list, re) => list.filter(p => re.test(p.phase)).sort((a, b) => a.startISO.localeCompare(b.startISO))[0];
      const gCon = firstOf(G, /construction/i), sCon = firstOf(S, /construction/i);
      const lastOf = list => list.filter(p => /construction/i.test(p.phase)).sort((a, b) => b.endISO.localeCompare(a.endISO))[0];
      const gEnd = lastOf(G), sEnd = lastOf(S);
      const tgtNote = target && ddi ? [ddi.sfDateISO ? `Studio Five ${rel(dayDiff(target.dateISO, ddi.sfDateISO))}` : null, ddi.gccDateISO ? `GCC ${rel(dayDiff(target.dateISO, ddi.gccDateISO))}` : null].filter(Boolean).join(', ') + ' (detailed design and IFT issued)' : DATA_REQUIRED;
      return kpis([
        { label: 'Stage now · GCC', value: gc.length ? gc.map(p => p.phase).join(' · ') : null, note: sc.length ? `Studio Five programme: ${sc.map(p => `${p.phase}, day ${dayDiff(t, p.startISO) + 1} of ${phaseDays(p)}`).join(' · ')}` : 'No Studio Five phase runs today', tone: 'now' },
        { label: 'Owner’s design target', value: target ? fmtDate(target.dateISO) : null, note: tgtNote },
        { label: 'Construction start · GCC', value: gCon ? String(daysUntil(gCon.startISO)) : null, note: gCon ? `days to ${fmtDate(gCon.startISO)}${sCon ? ` · Studio Five ${fmtDate(sCon.startISO)}` : ''}` : DATA_REQUIRED },
        { label: 'Completion · GCC', value: gEnd ? fmtDate(gEnd.endISO) : null, note: sEnd ? `Studio Five: ${S.filter(p => /construction/i.test(p.phase)).map(p => `${p.phase.replace(/^construction,\s*/i, '')} ${fmtDate(p.endISO, 'short')}`).join(', ')} ${toDate(sEnd.endISO).getFullYear()}` : DATA_REQUIRED },
      ]);
      function rel(d) { return d === 0 ? 'on the day' : d > 0 ? `${days(d)} before` : `${days(-d)} after`; }
    }

    /* ---------- the comparison Gantt ---------- */
    function compare() {
      const dates = [...phases.flatMap(p => [p.startISO, p.endISO]), target?.dateISO].filter(Boolean).sort();
      if (!dates.length) return section('Two schedules on one scale', na());
      const t0 = monthStart(toDate(dates[0])), t1 = monthAfter(toDate(dates[dates.length - 1]));
      const x = d => ((toDate(d) - t0) / (t1 - t0)) * 100;
      const months = []; for (const c = new Date(t0); c < t1; c.setMonth(c.getMonth() + 1)) months.push(new Date(c));
      const nowX = now >= t0 && now <= t1 ? x(now) : null, tgtX = target ? x(target.dateISO) : null;
      const lines = () => [months.map(m => h('i.ia-p-m', { style: { left: x(m) + '%' }, class: m.getMonth() === 0 ? 'is-year' : null })),
        tgtX != null ? h('i.ia-p-tgt', { style: { left: tgtX + '%' } }) : null, nowX != null ? h('i.ia-p-now', { style: { left: nowX + '%' } }) : null];
      const bar = (p, k) => { if (!p) return null; const st = phaseState(p, now); const a = x(p.startISO), b = x(p.endISO);
        const done = Math.max(0, Math.min(1, (now - toDate(p.startISO)) / Math.max(1, toDate(p.endISO) - toDate(p.startISO))));
        return h('button.ia-p-bar', { type: 'button', class: `is-${k} is-${st.key}`, style: { left: a + '%', width: Math.max(0.7, b - a) + '%' }, title: `${p.partyName} · ${p.phase}: ${fmtDate(p.startISO)} – ${fmtDate(p.endISO)} · ${st.word}`,
          'aria-label': `${k === 'gcc' ? 'GCC master schedule' : 'Studio Five programme'}: ${p.phase}, ${fmtDate(p.startISO)} to ${fmtDate(p.endISO)}, ${st.word}. Open the record.`, onclick: () => app.openEntity('programmePhases:' + p.id) },
          h('i', { style: { width: (done * 100).toFixed(2) + '%' } })); };
      const dateBtn = (p, k) => p ? h('button.ia-p-db', { type: 'button', class: 'is-' + k, onclick: () => app.openEntity('programmePhases:' + p.id) }, h('i'), h('span', `${fmtDate(p.startISO, 'short')} – ${fmtDate(p.endISO)}`))
        : h('span.ia-p-db.is-none', h('i'), na('Not in this schedule'));
      const rows = pairs.map(pr => {
        const d = pr.g && pr.s ? dayDiff(pr.g.endISO, pr.s.endISO) : null;
        const diff = d == null ? null : d === 0 ? 'Same finish in both' : d > 0 ? `Studio Five finishes ${days(d)} earlier` : `Studio Five finishes ${days(-d)} later`;
        const st = phaseState(pr.g || pr.s, now);
        return h('div.ia-p-cg-row', { class: 'is-' + st.key },
          h('div.ia-p-cg-lab', h('b', pr.phase), diff ? h('small', diff) : null),
          h('div.ia-p-cg-track', lines(), bar(pr.g, 'gcc'), bar(pr.s, 'sf')),
          h('div.ia-p-cg-dates', dateBtn(pr.g, 'gcc'), dateBtn(pr.s, 'sf')));
      });
      const head = h('div.ia-p-cg-head', h('span'),
        h('div.ia-p-cg-scale', months.map((m, i) => h('span.ia-p-mo', { style: { left: x(m) + '%' }, class: [m.getMonth() === 0 || i === 0 ? 'is-year' : '', m.getMonth() % 3 === 0 || i === 0 ? 'is-q' : ''].join(' ').trim() || null },
          MON[m.getMonth()], m.getMonth() === 0 || i === 0 ? h('em', String(m.getFullYear()).slice(2)) : null)),
          nowX != null ? h('span.ia-p-flag.is-now', { style: { left: nowX + '%' } }, 'Today') : null,
          tgtX != null ? h('span.ia-p-flag.is-tgt', { style: { left: tgtX + '%' } }, 'Target') : null),
        h('span'));
      return section('Two schedules on one scale',
        h('div.ia-legend-line.ia-p-legend',
          h('span', h('i.ia-p-key.is-gcc'), 'GCC Project Master Schedule'), h('span', h('i.ia-p-key.is-sf'), 'Studio Five Baseline Programme Rev 02'),
          h('span', h('i.ia-p-key.is-now'), 'Today'), target ? h('span', h('i.ia-p-key.is-tgt'), `${target.label} · ${fmtDate(target.dateISO)}`) : null),
        h('div.ia-p-cg', { role: 'group', 'aria-label': 'Programme phases, GCC and Studio Five on one time scale' }, head, rows),
        h('p.small', 'Each bar is drawn solid up to today and light beyond it. Select a bar or its dates to open the phase with its activity references.'),
        { note: 'The same phases in both schedules, on one time scale, so the difference can be read directly.' });
    }

    /* ---------- the Owner's target ---------- */
    function targetSection() {
      if (!target) return section('The Owner’s design target', na(), { note: 'The end-of-January target is not in the record.' });
      const review = ms.find(m => m.id === 'tk-design-review-complete') || ms.find(m => /design review/i.test(m.milestone || ''));
      const pts = [
        ddi?.sfDateISO && { k: 'sf', short: 'Studio Five', date: ddi.sfDateISO, text: `Studio Five · ${ddi.milestone}`, ref: 'programmeMilestones:' + ddi.id, src: `SF-JGM-PLN-001 Rev02 · ${ddi.sfRef}` },
        review?.sfDateISO && { k: 'sf2', short: 'SF review', date: review.sfDateISO, text: `Studio Five · ${review.milestone}`, ref: 'programmeMilestones:' + review.id, src: `SF-JGM-PLN-001 Rev02 · ${review.sfRef}` },
        { k: 'tgt', short: 'Target', date: target.dateISO, text: target.label, ref: 'timelineMilestones:' + target.id, src: target.ref, status: target.status },
        ddi?.gccDateISO && { k: 'gcc', short: 'GCC', date: ddi.gccDateISO, text: `GCC · ${ddi.milestone}`, ref: 'programmeMilestones:' + ddi.id, src: `Master Schedule · ${ddi.gccRef}` },
        align?.dateISO && { k: 'gcc2', short: 'GCC review', date: align.dateISO, text: align.label, ref: 'timelineMilestones:' + align.id, src: align.ref, status: align.status },
      ].filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
      const lo = new Date(toDate(pts[0].date)), hi = new Date(toDate(pts[pts.length - 1].date));
      lo.setDate(lo.getDate() - 6); hi.setDate(hi.getDate() + 6);
      const x = d => ((toDate(d) - lo) / (hi - lo)) * 100;
      const weeks = []; for (const c = new Date(lo); c <= hi; c.setDate(c.getDate() + 7)) weeks.push(new Date(c));
      const months = [new Date(lo)]; for (const c = monthAfter(lo); c <= hi; c.setMonth(c.getMonth() + 1)) months.push(new Date(c));
      const draw = h('div.ia-p-tr', { role: 'img', 'aria-label': pts.map(p => `${p.short} ${fmtDate(p.date)}`).join(', ') },
        h('div.ia-p-tr-axis', weeks.map(w => h('i', { style: { left: x(w) + '%' } })), months.map(m => h('span.ia-p-tr-mo', { style: { left: x(m) + '%' } }, m.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })))),
        pts.map((p, i) => h('span.ia-p-tr-pt', { class: `is-${p.k} ${i % 2 ? 'is-low' : 'is-high'}`, style: { left: x(p.date) + '%' } }, h('i'), h('b', p.short), h('small', fmtDate(p.date, 'short')))));
      const verdict = pts.filter(p => p.k !== 'tgt').map(p => { const d = dayDiff(target.dateISO, p.date);
        return row(app, { ref: p.ref, ...dateLead(p.date), tone: d < 0 ? 'alert' : '', title: p.text, meta: [d === 0 ? 'On the target day' : d > 0 ? `${days(d)} before the target` : `${days(-d)} after the target`, p.src, p.status].filter(Boolean).join(' · ') }); });
      return section('The Owner’s design target', draw,
        h('div.ix-two',
          h('div', h('h3.ia-sub', h('span', `${target.label}`), h('small', `${fmtDate(target.dateISO, 'long')} · ${target.status} · ${target.ref}`)), h('div.ia-rows', verdict)),
          h('div.ia-p-narr', { dataset: { narr: 'pg-shows' } }, h('h3.ia-sub', h('span', 'What the comparison shows'), h('small', 'From the programme register'))),
        ),
        { note: 'Where design finishes in each schedule, against the end-of-January target agreed in MOM-07.' });
    }

    /* ---------- coming up ---------- */
    function comingUp() {
      const items = [
        ...tms.filter(m => m.dateISO && toDate(m.dateISO) >= t).map(m => ({ date: m.dateISO, title: m.label, who: 'Dated item', meta: [m.ref, m.status], ref: 'timelineMilestones:' + m.id })),
        ...ms.flatMap(m => [
          m.gccDateISO && { date: m.gccDateISO, title: m.milestone, who: 'GCC master schedule', meta: [m.gccRef], ref: 'programmeMilestones:' + m.id },
          m.sfDateISO && { date: m.sfDateISO, title: m.milestone, who: 'Studio Five Rev 02', meta: [m.sfRef], ref: 'programmeMilestones:' + m.id }]).filter(i => i && toDate(i.date) >= t),
      ].sort((a, b) => a.date.localeCompare(b.date) || a.who.localeCompare(b.who));
      return section('Coming up',
        rowList(items, i => { const n = dayDiff(i.date, t);
          return row(app, { ref: i.ref, ...dateLead(i.date), tone: n === 0 ? 'now' : '', title: i.title, meta: [n === 0 ? 'Today' : `In ${days(n)}`, i.who, ...i.meta].filter(Boolean).join(' · '), areas: areasOf(i.ref) }); }, { limit: 8, empty: 'No dated item lies ahead in the record.' }),
        { note: 'The next dates in both schedules and in the record, soonest first.' });
    }

    /* ---------- milestones side by side ---------- */
    function milestones() {
      const maxD = Math.max(1, ...ms.map(m => Math.abs(msDiff(m) ?? 0)));
      const dcell = (iso, ref) => h('div.ia-p-dc', { class: iso && toDate(iso) < t ? 'is-past' : null }, h('b', fmtDate(iso)), ref ? h('small', ref) : null);
      const groups = [...new Set(ms.map(m => m.group).filter(Boolean))];
      return section('Milestones, side by side',
        table({
          app, refOf: m => 'programmeMilestones:' + m.id, search: 'Search milestones',
          filters: groups.length > 1 ? [{ key: 'group', label: 'Group', options: groups.map(g => [g, g.replace(/\s*\(.*\)$/, '')]), test: (m, v) => m.group === v }] : [],
          columns: [
            { key: 'milestone', label: 'Milestone', render: m => h('div.ia-p-msn', h('b', m.milestone), h('small', m.group)), sort: m => ms.indexOf(m) },
            { key: 'sf', label: 'Studio Five proposes', render: m => (m.sfDateISO ? dcell(m.sfDateISO, `SF-JGM-PLN-001 Rev02 · ${m.sfRef}`) : na(m.sfRef || 'Not shown')), sort: m => m.sfDateISO || '9', text: m => `${fmtDate(m.sfDateISO)} ${m.sfRef}` },
            { key: 'gcc', label: 'GCC set', render: m => (m.gccDateISO ? dcell(m.gccDateISO, `Master Schedule · ${m.gccRef}`) : h('div.ia-p-dc', h('span.na', 'Not shown'), h('small', m.gccRef))), sort: m => m.gccDateISO || '9', text: m => `${fmtDate(m.gccDateISO)} ${m.gccRef}` },
            { key: 'diff', label: 'Difference', render: m => { const d = msDiff(m);
              return h('div.ia-p-diff', h('span.ia-p-diff-bar', { 'aria-hidden': 'true' }, d ? h('i', { class: d > 0 ? 'is-early' : 'is-later', style: { width: (Math.abs(d) / maxD * 50).toFixed(2) + '%', [d > 0 ? 'right' : 'left']: '50%' } }) : null),
                h('span', { class: d == null ? 'na' : '' }, msDiffText(d))); }, sort: m => msDiff(m) ?? -9999, text: m => msDiffText(msDiff(m)) },
            { key: 'note', label: 'Note', render: m => (m.note ? h('span.small', m.note) : ''), sort: false, cls: 'ia-p-nt' },
          ],
          rows: ms,
        }),
        h('p.small', 'Difference = GCC date minus Studio Five date. A bar to the left means Studio Five is earlier, to the right later. Dates already past are shown lighter. Select a milestone for its references.'),
        { note: 'Each milestone as Studio Five proposes it and as the GCC master schedule sets it, with the activity ID or page it comes from.' });
    }

    /* ---------- Primavera P6 ---------- */
    function p6Section() {
      const SETS = {
        gcc: { key: 'gcc', rows: p6g, coll: 'p6Gcc', name: 'GCC Project Master Schedule (Detailed)', tab: 'GCC master schedule', prefix: 'GCC.', src: src('gcc') },
        sf: { key: 'sf', rows: p6s, coll: 'p6Sf', name: 'Studio Five Baseline Programme Rev 02 (P6 Project SF)', tab: 'Studio Five Rev 02', prefix: 'SF-JGM-DES.', src: src('sf') },
      };
      const state = { set: query?.p6 === 'sf' ? 'sf' : 'gcc', q: '', f: 'all', open: {}, branch: {} };
      const wrap = h('div.ia-p-p6', { dataset: { set: 'gcc' } });
      const seg = h('div.seg.ia-p-seg', { role: 'group', 'aria-label': 'Schedule' });
      const summary = h('p.small.ia-p-sum'), branchBox = h('div.ia-p-branch'), treeBox = h('div.ia-p-tree'), noteBox = h('div.ia-p-p6note');
      const search = h('label.ix-search', h('input', { type: 'search', placeholder: 'Search activity ID or name', 'aria-label': 'Search the schedule', oninput: e => { state.q = e.target.value.trim().toLowerCase(); drawTree(); } }));
      const FILTERS = [['all', 'All'], ['now', 'Running today'], ['crit', 'Zero float'], ['ms', 'Milestones']];
      const chips = h('div.chips', { role: 'group', 'aria-label': 'Show' }, FILTERS.map(([k, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(k === state.f), dataset: { f: k }, onclick: e => { state.f = k; [...chips.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === k))); drawTree(); } }, l)));
      wrap.append(h('div.ia-p-p6bar', seg, summary), branchBox, h('div.ix-table-tools.ia-p-tools', search, chips,
        h('span.ia-p-xall', h('button.chip', { type: 'button', onclick: () => expandAll(true) }, 'Expand all'), h('button.chip', { type: 'button', onclick: () => expandAll(false) }, 'Collapse'))), treeBox, noteBox);

      const idx = {};
      function index(k) {
        if (idx[k]) return idx[k];
        const S0 = SETS[k], rows = S0.rows.slice().sort(byOrder), parent = new Map(), kids = new Map(), stack = [];
        for (const r of rows) {
          while (stack.length && stack[stack.length - 1].level >= r.level) stack.pop();
          const p = stack[stack.length - 1] || null; parent.set(r.id, p ? p.id : null);
          if (p) { if (!kids.has(p.id)) kids.set(p.id, []); kids.get(p.id).push(r); }
          if (r.type === 'W') stack.push(r);
        }
        const desc = id0 => { const out = []; const walk = id1 => (kids.get(id1) || []).forEach(c => { out.push(c); walk(c.id); }); walk(id0); return out; };
        const isNow = r => r.type !== 'W' && r.startISO && toDate(r.startISO) <= t && toDate(r.finishISO || r.startISO) >= t;
        const lo = rows.reduce((m, r) => (r.startISO && r.startISO < m ? r.startISO : m), '9999'), hi = rows.reduce((m, r) => ((r.finishISO || r.startISO || '') > m ? (r.finishISO || r.startISO) : m), '0000');
        // default expansion: every top-level WBS, and deeper WBS whose span holds today
        const open = {}; for (const r of rows) if (r.type === 'W' && (r.level === 1 || (toDate(r.startISO) <= t && toDate(r.finishISO) >= t))) open[r.id] = true;
        // default branch: the WBS with most work running today, small enough to read
        const cand = rows.filter(r => r.type === 'W').map(r => { const d = desc(r.id); return { r, n: d.filter(isNow).length, size: d.length }; }).filter(c => c.n > 0 && c.size <= 40);
        cand.sort((a, b) => b.n - a.n || b.size - a.size);
        const first = cand[0]?.r || rows.find(r => r.type === 'W');
        return (idx[k] = { rows, parent, kids, desc, isNow, lo, hi, open, defBranch: first?.id || null });
      }
      const ancestors = (I, id0) => { const out = []; let p = I.parent.get(id0); while (p) { out.push(p); p = I.parent.get(p); } return out; };
      const shortId = (r, S0) => (r.type === 'W' ? r.id.replace(S0.prefix, '') : r.id);
      const crit = r => r.totalFloat === '0' && r.type !== 'W';

      function drawAll() {
        const S0 = SETS[state.set], I = index(state.set);
        state.open[state.set] ||= { ...I.open };
        state.branch[state.set] ||= I.defBranch;
        wrap.dataset.set = state.set;
        set(seg, Object.values(SETS).map(s => h('button', { type: 'button', 'aria-pressed': String(s.key === state.set), onclick: () => { if (state.set !== s.key) { state.set = s.key; drawAll(); } } }, s.tab)));
        const W = I.rows.filter(r => r.type === 'W').length, A = I.rows.filter(r => r.type !== 'W').length, M = I.rows.filter(r => r.type === 'M').length;
        set(summary, h('b', S0.name), ` · ${W} WBS elements · ${A} activities (${M} milestones) · ${p6Date(I.lo)} to ${p6Date(I.hi)}`, S0.src ? out(S0.src.emailLink, 'Open the email with the PDF') : null);
        drawBranch(); drawTree(); drawNote();
      }

      function drawBranch() {
        const S0 = SETS[state.set], I = index(state.set), bid = state.branch[state.set];
        const b = I.rows.find(r => r.id === bid);
        const select = h('select.ia-p-select', { 'aria-label': 'WBS branch to draw', onchange: e => { state.branch[state.set] = e.target.value; drawBranch(); } },
          I.rows.filter(r => r.type === 'W').map(r => h('option', { value: r.id, selected: r.id === bid ? true : null }, '  '.repeat(r.level - 1) + `${shortId(r, S0)} · ${r.name}`)));
        if (!b) { set(branchBox, select, na()); return; }
        const rows = I.desc(b.id).filter(r => r.type !== 'W').map(r => {
          const par = I.rows.find(x => x.id === I.parent.get(r.id));
          return { label: r.name, note: `${r.id} · ${r.originalDuration ?? ''} d${r.totalFloat != null ? ' · float ' + r.totalFloat : ''}`, start: r.startISO, end: r.type === 'M' ? r.startISO : r.finishISO, milestone: r.type === 'M',
            group: par && par.id !== b.id ? par.name : null, ref: `${S0.coll}:${r.id}`, tone: crit(r) ? 'crit' : null };
        });
        set(branchBox,
          h('div.ia-p-bhead', h('div', h('span.kicker', 'Gantt of the selected WBS branch'), h('h3.ia-sub', h('span', b.name), h('small', `${shortId(b, S0)} · ${p6Date(b.startISO, b.startActual)} to ${p6Date(b.finishISO, b.finishActual)} · ${b.originalDuration} working days · total float ${b.totalFloat ?? '—'}`))),
            h('label.ia-p-sel', h('span.kicker', 'Branch'), select)),
          places(app, areasOf([`${S0.coll}:${b.id}`, ...ancestors(I, b.id).map(a => `${S0.coll}:${a}`), ...I.desc(b.id).map(r => `${S0.coll}:${r.id}`)]), { label: 'In the world' }),
          rows.length ? gantt(rows, { app, compact: rows.length > 24 }) : h('p.small.ia-empty', 'This WBS element holds no activity.'),
          h('p.small.ia-p-gkey', h('span', h('i.ia-p-key.is-done'), 'Finished'), h('span', h('i.ia-p-key.is-sfnow'), 'Running today'), h('span', h('i.ia-p-key.is-plan'), 'Planned'),
            h('span', h('i.ia-p-key.is-crit'), h('i.ia-p-key.is-ms.is-crit'), 'Zero total float'), h('span', h('i.ia-p-key.is-ms'), 'Milestone'), h('span', h('i.ia-p-key.is-wbs'), 'WBS summary')));
      }

      function drawTree() {
        const S0 = SETS[state.set], I = index(state.set), open = state.open[state.set];
        const tests = { all: () => true, now: r => I.isNow(r), crit: r => crit(r), ms: r => r.type === 'M' };
        const filtering = !!state.q || state.f !== 'all';
        let visible;
        if (filtering) {
          const hit = new Set(I.rows.filter(r => (!state.q || `${r.id} ${r.name}`.toLowerCase().includes(state.q)) && tests[state.f](r) && (state.f === 'all' || r.type !== 'W')).map(r => r.id));
          for (const id0 of [...hit]) ancestors(I, id0).forEach(a => hit.add(a));
          visible = I.rows.filter(r => hit.has(r.id));
        } else visible = I.rows.filter(r => ancestors(I, r.id).every(a => open[a]));
        const lo = toDate(I.lo), hi = toDate(I.hi), span = Math.max(1, hi - lo), x = d => ((toDate(d) - lo) / span) * 100;
        const nowX = t >= lo && t <= hi ? x(t) : null;
        const quarters = []; for (const c = monthStart(lo); c <= hi; c.setMonth(c.getMonth() + 3)) quarters.push(new Date(c));
        const barCell = r => h('td.ia-p-gc', h('span.ia-p-gcw',
          quarters.map(q => h('i.ia-p-gq', { style: { left: x(q < lo ? lo : q) + '%' } })),
          nowX != null ? h('i.ia-p-gnow', { style: { left: nowX + '%' } }) : null,
          r.type === 'M' ? h('i.ia-p-gms', { class: crit(r) ? 'is-crit' : null, style: { left: x(r.startISO) + '%' } })
            : h('i.ia-p-gb', { class: r.type === 'W' ? 'is-wbs' : crit(r) ? 'is-crit' : toDate(r.finishISO) < t ? 'is-past' : I.isNow(r) ? 'is-now' : '', style: { left: x(r.startISO) + '%', width: Math.max(0.5, x(r.finishISO) - x(r.startISO)) + '%' } })));
        const tr = r => {
          const isW = r.type === 'W', kids = (I.kids.get(r.id) || []).length, ref = `${S0.coll}:${r.id}`;
          const name = isW
            ? h('span.ia-p-nm', { style: { paddingLeft: (r.level - 1) * 16 + 'px' } },
              kids && !filtering ? h('button.ia-p-tog', { type: 'button', 'aria-expanded': String(!!open[r.id]), 'aria-label': (open[r.id] ? 'Collapse ' : 'Expand ') + r.name, onclick: e => { e.stopPropagation(); open[r.id] = !open[r.id]; drawTree(); } }) : h('span.ia-p-tog.is-leaf'),
              h('button.ia-p-wb', { type: 'button', title: 'Draw this branch as a Gantt', onclick: e => { e.stopPropagation(); state.branch[state.set] = r.id; drawBranch(); scrollToEl(branchBox); } }, r.name))
            : h('span.ia-p-nm', { style: { paddingLeft: (r.level - 1) * 16 + 22 + 'px' } }, h('button.ia-p-ab', { type: 'button', onclick: e => { e.stopPropagation(); app.openEntity(ref); } }, r.type === 'M' ? (crit(r) ? '◆ ' : '◇ ') : '', r.name, h('span.ia-p-nid', r.id)));
          return h('tr', { class: [isW ? 'is-wbs is-l' + r.level : '', I.isNow(r) ? 'is-now' : '', crit(r) ? 'is-crit' : ''].join(' ').trim() || null, dataset: { id: r.id } },
            h('td.id', shortId(r, S0)), h('td.ia-p-name', name), h('td.r', String(r.originalDuration ?? '')),
            h('td.ia-p-dt', p6Date(r.startISO, r.startActual)), h('td.ia-p-dt', r.type === 'M' ? '' : p6Date(r.finishISO, r.finishActual)),
            h('td.r.ia-p-fl', r.totalFloat ?? ''), barCell(r));
        };
        const yearsHead = h('span.ia-p-gcw.is-head', quarters.filter(q => x(q < lo ? lo : q) <= 86).map(q => h('span', { style: { left: x(q < lo ? lo : q) + '%' } }, `${MON[q.getMonth()]} ${String(q.getFullYear()).slice(2)}`)));
        set(treeBox,
          h('div.reg-scroll', h('table.reg.ia-p-reg',
            h('thead', h('tr', h('th', 'Activity ID'), h('th', 'Activity name / WBS'), h('th.r', 'Orig dur'), h('th', 'Start'), h('th', 'Finish'), h('th.r', 'Total float'), h('th.ia-p-gc', yearsHead))),
            h('tbody', visible.length ? visible.map(tr) : h('tr', h('td', { colspan: 7 }, h('span.small', 'Nothing in this schedule matches.')))))),
          h('div.ix-table-more', h('span.small', filtering ? `${visible.filter(r => r.type !== 'W').length} activities shown with their WBS` : `${visible.length} of ${I.rows.length} rows shown · open a WBS element to see its activities`)));
        if (p6.focus) { const el = treeBox.querySelector(`tr[data-id="${CSS.escape(p6.focus)}"]`); if (el) { el.classList.add('is-focus'); setTimeout(() => el.scrollIntoView({ block: 'center' }), 60); } p6.focus = null; }
      }
      function expandAll(on) { const I = index(state.set); const o = state.open[state.set]; for (const r of I.rows) if (r.type === 'W') o[r.id] = on || r.level === 1; drawTree(); }
      async function drawNote() {
        // The record's note also holds the colour key of the workspace drawing; this page draws its own key above the table.
        const k = state.set; const n = await narrative('p6', app, { party: k, pick: b => b.filter(x => x.type === 'text' && x.cls === 'nt').map(x => ({ ...x, text: String(x.text || '').replace(/\s*Bars:[^.]*\./, '') })) });
        if (state.set === k) set(noteBox, n);
      }
      p6.el = wrap;
      p6.focusRow = (k, rid) => { state.set = k; const I = index(k); state.open[k] ||= { ...I.open }; ancestors(I, rid).forEach(a => (state.open[k][a] = true)); p6.focus = rid; drawAll(); };
      drawAll();
      return section('Primavera P6 schedules', wrap, { id: 'ia-p6', note: 'Both schedules as issued, rebuilt from their PDFs: WBS elements, activities and milestones with original duration, dates and total float. Durations are in working days; "A" marks an actual date.' });
    }

    /* ---------- sources and the world ---------- */
    function sources() {
      const list = srcs.filter(s => s.topic === 'programme');
      const refs = [...phases.map(p => 'programmePhases:' + p.id), ...ms.map(m => 'programmeMilestones:' + m.id), ...tms.map(m => 'timelineMilestones:' + m.id),
        ...p6g.filter(r => r.type === 'W').map(r => 'p6Gcc:' + r.id), ...p6s.filter(r => r.type === 'W').map(r => 'p6Sf:' + r.id)];
      return section('Sources',
        h('div.cols-2.ia-p-srcs', list.length ? list.map(s => h('div.ia-p-src', h('span.kicker', s.partyName), h('b', s.title), h('span.small', s.file), h('span.small', s.note), out(s.emailLink, 'Open the email with the file'))) : na()),
        places(app, areasOf(refs), { label: 'Where the programme touches the world', max: 10 }),
        h('p.small', 'Email links open only for people with access to the GCC project mailbox.'));
    }

    async function fillNarrative() {
      const slot = root.querySelector('[data-narr="pg-shows"]'); if (!slot) return;
      const n = await narrative('pg', app, { pick: b => { const i = b.findIndex(x => x.type === 'heading' && /what the comparison shows/i.test(x.text || '')); if (i < 0) return []; const j = b.findIndex((x, k) => k > i && x.type === 'heading'); return b.slice(i + 1, j < 0 ? undefined : j); } });
      slot.append(n);
    }

    /* ---------- focus a record: #/intel/programme/<id> ---------- */
    if (id) {
      await data.project();
      const ref = ['programmePhases', 'programmeMilestones', 'timelineMilestones', 'p6Gcc', 'p6Sf'].map(c => `${c}:${id}`).find(r => data.entity(r));
      if (ref) {
        const coll = ref.split(':')[0];
        if (coll === 'p6Gcc' || coll === 'p6Sf') { p6.focusRow?.(coll === 'p6Sf' ? 'sf' : 'gcc', id); }
        else setTimeout(() => scrollToEl(root.querySelector(coll === 'programmeMilestones' ? '.ia-p .ix-table' : '.ia-p-cg')), 80);
        app.openEntity(ref);
      }
    }
  },
};
