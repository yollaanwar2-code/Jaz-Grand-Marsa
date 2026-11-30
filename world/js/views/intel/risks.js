// Risks and issues: every risk scored likelihood × impact, drawn on a 5 × 5 matrix in the
// project's quiet palette (ivory to brick, with contour lines at the High and Medium thresholds
// like contours on a site plan), the register sorted by score, who owns what by category, the
// mitigation plan grouped by response, and the issues: risks that have already happened.
//
// #/intel/risks/<R-nn | I-nn> focuses one risk or issue: its cell, its row, its record.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { pageHead, section, kpis, table, status, out, na, DATA_REQUIRED } from './kit.js';
import { asOfLine, places, placeTally, labelFilters, pressFilter, focusRow, jumps, areasOf, areaName } from './backlog.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v); for (const k of kids.flat()) if (k != null) el.append(k instanceof Node ? k : document.createTextNode(String(k))); return el; };
const L_WORD = { 1: 'Rare', 2: 'Unlikely', 3: 'Possible', 4: 'Likely', 5: 'Almost certain' };
const I_WORD = { 1: 'Negligible', 2: 'Minor', 3: 'Moderate', 4: 'Major', 5: 'Severe' };
const TREND = { '↔': 'Steady', '↑': 'Rising', '↓': 'Falling', New: 'New' };
const trendText = t => (t === 'New' ? 'New' : `${t} ${TREND[t] || ''}`.trim());
const rateOf = sc => (sc >= 15 ? 'High' : sc >= 8 ? 'Medium' : 'Low');
const ownerGroup = o => { const g = /GCC/.test(o || ''), f = /Studio Five/.test(o || ''); return g && f ? 'Shared' : g ? 'GCC' : f ? 'Studio Five' : 'Others'; };
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The 5 × 5 matrix. onPick(L, I) when a cell with risks is chosen. */
function matrix(risks, onPick) {
  const LX = 76, TY = 26, CW = 68, CH = 60, W = LX + CW * 5 + 6, H = TY + CH * 5 + 62;
  const at = (L, I) => risks.filter(r => r.likelihood === L && r.impact === I);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ic-rk-svg', role: 'group', 'aria-label': 'Risk matrix: rows are likelihood, columns are impact. Each cell lists the risk ids; choose a cell to read its risks.' });
  svg.append(s('text', { x: LX - 12, y: 14, 'text-anchor': 'end', class: 'ic-rk-ax' }, 'Likelihood'), s('text', { x: W - 6, y: H - 6, 'text-anchor': 'end', class: 'ic-rk-ax' }, 'Impact →'));
  const cells = new Map();
  for (let L = 5; L >= 1; L--) {
    const y = TY + (5 - L) * CH;
    const words = L_WORD[L].split(' ');
    svg.append(s('text', { x: LX - 10, y: y + CH / 2 - (words.length > 1 ? 7 : 2), 'text-anchor': 'end', class: 'ic-rk-n' }, String(L)),
      words.map((w, k) => s('text', { x: LX - 10, y: y + CH / 2 + 12 + k * 11 - (words.length > 1 ? 5 : 0), 'text-anchor': 'end', class: 'ic-rk-w' }, w)));
    for (let I = 1; I <= 5; I++) {
      const x = LX + (I - 1) * CW, sc = L * I, list = at(L, I), p = Math.round(4 + (sc / 25) * 50);
      const g = s('g', list.length ? { class: 'ic-rk-cell has-risks', tabindex: '0', role: 'button', 'aria-pressed': 'false', 'aria-label': `Likelihood ${L} ${L_WORD[L]}, impact ${I} ${I_WORD[I]}, score ${sc}: ${list.map(r => r.id).join(', ')}` } : { class: 'ic-rk-cell', 'aria-hidden': 'true' },
        s('rect', { x: x + 0.5, y: y + 0.5, width: CW - 1, height: CH - 1, style: `fill:color-mix(in srgb,var(--brick) ${p}%,var(--paper))`, class: 'ic-rk-rect' }),
        s('text', { x: x + CW - 6, y: y + 13, 'text-anchor': 'end', class: 'ic-rk-sc' }, String(sc)),
        list.map((r, k) => s('text', { x: x + 7 + (k % 2) * 30, y: y + 29 + Math.floor(k / 2) * 13.5, class: 'ic-rk-id' + (p > 40 ? ' on-dark' : '') }, r.id)));
      if (list.length) { const go = () => onPick(L, I); g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); }
      cells.set(`${L}-${I}`, g); svg.append(g);
    }
  }
  for (let I = 1; I <= 5; I++) { const x = LX + (I - 1) * CW + CW / 2; svg.append(s('text', { x, y: TY + CH * 5 + 20, 'text-anchor': 'middle', class: 'ic-rk-n' }, String(I)), s('text', { x, y: TY + CH * 5 + 35, 'text-anchor': 'middle', class: 'ic-rk-w' }, I_WORD[I])); }
  // contour lines at the thresholds (score 15: High, score 8: Medium)
  for (const [T, cls] of [[15, 'ic-rk-c15'], [8, 'ic-rk-c8']]) {
    const seg = [];
    for (let L = 1; L <= 5; L++) for (let I = 1; I <= 5; I++) {
      const x = LX + (I - 1) * CW, y = TY + (5 - L) * CH, hi = L * I >= T;
      if (I < 5 && hi !== (L * (I + 1) >= T)) seg.push(`M${x + CW},${y}V${y + CH}`);
      if (L < 5 && hi !== ((L + 1) * I >= T)) seg.push(`M${x},${y}H${x + CW}`);
    }
    svg.append(s('path', { d: seg.join(''), class: cls, 'aria-hidden': 'true' }));
  }
  svg.append(s('rect', { x: LX + 0.5, y: TY + 0.5, width: CW * 5 - 1, height: CH * 5 - 1, class: 'ic-rk-frame', 'aria-hidden': 'true' }));
  return { svg, cells };
}

export default {
  id: 'risks', title: 'Risks & issues', css: ['world/css/intel-c.css'],
  async render(root, { id, query = {} }, app) {
    const project = await data.project();
    const [risksRaw, issues] = await Promise.all([data.collection('risks'), data.collection('issues')]);
    const rec = await data.loadOptional('record');
    const risks = risksRaw.map(r => ({ ...r, score: r.score ?? r.likelihood * r.impact, rating: r.rating || rateOf(r.likelihood * r.impact) }));
    const sorted = risks.map((r, i) => ({ r, i })).sort((a, b) => b.r.score - a.r.score || a.i - b.i).map(x => x.r);
    const issueById = new Map(issues.map(i => [i.id, i]));
    const n = rt => risks.filter(r => r.rating === rt).length;
    const rkNote = label => (rec?.views?.rk?.parties?.vs || []).filter(b => b.type === 'kpis').flatMap(b => b.items).find(i => i.label === label)?.note || '';
    const intro = (rec?.views?.rk?.parties?.vs || []).find(b => b.type === 'text' && /Score =/.test(b.text))?.text || '';

    const head = pageHead({ kicker: 'Control · Risks and issues', title: 'Risks and issues',
      lead: 'Every project risk scored likelihood × impact, how each is answered and by whom, and the issues that have already happened.',
      asOf: asOfLine(project) });
    const figs = kpis([
      { label: 'Open risks', value: risks.filter(r => !/closed/i.test(r.status)).length, note: rkNote('Open risks') || `${risks.length} on the register` },
      { label: 'High', value: n('High'), note: rkNote('High') || 'Score 15 or more', tone: n('High') ? 'alert' : null },
      { label: 'Medium', value: n('Medium'), note: [rkNote('Medium'), `Low: ${n('Low')}`].filter(Boolean).join(' · ') },
      { label: 'Issues', value: issues.length, note: `${issues.filter(i => i.priority === 'High').length} high priority · risks that have happened` },
    ]);

    /* ---------- the matrix and its reading ---------- */
    const read = h('div.ic-rk-read', { 'aria-live': 'polite' });
    let cur = null;
    const { svg, cells } = matrix(risks, (L, I) => pick(L, I, true));
    function pick(L, I, user) {
      cur = `${L}-${I}`;
      cells.forEach((g, k) => { if (g.classList.contains('has-risks')) { g.classList.toggle('is-on', k === cur); g.setAttribute('aria-pressed', String(k === cur)); } });
      const list = sorted.filter(r => r.likelihood === L && r.impact === I), sc = L * I;
      set(read,
        h('div.ic-rk-rh', h('span.kicker', `Likelihood ${L} · ${L_WORD[L]}  ×  Impact ${I} · ${I_WORD[I]}`),
          h('div.ic-rk-score', h('b.num', String(sc)), status(rateOf(sc)), h('span.small', `${list.length} ${list.length === 1 ? 'risk' : 'risks'} in this cell`))),
        h('ol.ic-rk-list', list.map(r => h('li',
          h('button.ic-rk-item', { type: 'button', dataset: { ref: 'risks:' + r.id }, onclick: () => app.openEntity('risks:' + r.id) },
            h('span.id', r.id), h('span.ic-rk-it', h('b', r.risk), h('small', [r.category, r.owner, trendText(r.trend), r.status].filter(Boolean).join(' · ')))),
          h('div.ic-rk-more', h('p.small', h('span.kicker', r.response), ' ', r.action),
            (r.issueIds || []).map(iid => issueById.get(iid)).filter(Boolean).map(is => h('button.ic-ref.is-late', { type: 'button', onclick: () => app.openEntity('issues:' + is.id), 'aria-label': `Issue ${is.id}: ${is.issue}` }, `${is.id} · happened`)),
            places('risks:' + r.id, app))))));
      if (user && innerWidth < 960) read.scrollIntoView({ block: 'nearest', behavior: reduce() ? 'auto' : 'smooth' });
    }
    const legend = h('div.ic-rk-leg', { 'aria-hidden': 'true' },
      h('span', h('i.c15'), 'High · score 15 or more'), h('span', h('i.c8'), 'Medium · 8 to 14'), h('span', h('i.lo'), 'Low · under 8'));
    const matrixSec = section('The matrix', h('div.ic-rk-grid', h('figure.ic-rk-fig', svg, legend), read),
      { id: 'ic-rk-matrix', note: intro || 'Rows are likelihood, columns are impact. Each cell lists the risk ids.' });

    /* ---------- the register ---------- */
    const cats = [...new Set(risks.map(r => r.category))];
    const reg = labelFilters(table({
      app, refOf: r => 'risks:' + r.id, search: 'Search risks, actions, owners',
      columns: [
        { key: 'id', label: 'ID', cls: 'ic-col-key', render: r => h('span.id', r.id), sort: r => r.id },
        { key: 'risk', label: 'Risk and place', cls: 'ic-col-act', render: r => h('span.ic-act', h('b', r.risk), h('small', r.category), places('risks:' + r.id, app)), text: r => `${r.risk} ${r.category} ${r.action} ${areasOf('risks:' + r.id).map(areaName).join(' ')}` },
        { key: 'li', label: 'L × I', render: r => h('span.ic-rk-li', `${r.likelihood} × ${r.impact}`), sort: r => -(r.likelihood * 10 + r.impact), text: r => `${r.likelihood} ${r.impact}` },
        { key: 'score', label: 'Score', align: 'r', render: r => h('b.ic-rk-num.num', String(r.score)), sort: r => -r.score },
        { key: 'rating', label: 'Rating', render: r => status(r.rating), sort: r => -r.score },
        { key: 'owner', label: 'Owner', render: r => h('span.ic-who', r.owner) },
        { key: 'trend', label: 'Trend', render: r => h('span.ic-rk-tr', { class: r.trend === '↑' ? 'is-up' : r.trend === 'New' ? 'is-new' : '' }, trendText(r.trend)), text: r => trendText(r.trend) },
        { key: 'status', label: 'Status', render: r => status(r.status) },
      ],
      rows: sorted,
      filters: [
        { key: 'rating', label: 'Rating', options: ['High', 'Medium', 'Low'], test: (r, v) => r.rating === v },
        { key: 'own', label: 'Owner', options: ['GCC', 'Studio Five', 'Shared', 'Others'], test: (r, v) => (v === 'GCC' ? /GCC/.test(r.owner) : v === 'Studio Five' ? /Studio Five/.test(r.owner) : ownerGroup(r.owner) === v) },
        { key: 'cat', label: 'Category', options: cats, test: (r, v) => r.category === v },
      ],
      empty: 'No risk matches these filters.',
    }));
    reg.classList.add('ic-stack', 'ic-stack--rk', 'ic-rk-reg');
    const regSec = section('The register', reg, { id: 'ic-rk-register', note: 'Highest score first. Score = likelihood × impact; High at 15 or more, Medium 8 to 14, Low under 8.' });

    /* ---------- who owns what, by category ---------- */
    const own = g => risks.filter(r => (g === 'GCC' ? /GCC/.test(r.owner) : g === 'Studio Five' ? /Studio Five/.test(r.owner) : ownerGroup(r.owner) === g));
    const ownFigs = h('div.ic-rk-own', [['GCC', 'GCC'], ['Studio Five', 'Studio Five'], ['Shared', 'Both'], ['Others', 'Others']].map(([g, label]) => {
      const l = own(g), hi = l.filter(r => r.rating === 'High').length;
      return h('button.ic-rk-ownk', { type: 'button', onclick: () => { pressFilter(reg, 'Owner', g); document.getElementById('ic-rk-register')?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth' }); }, 'aria-label': `${label}: ${l.length} risks, ${hi} high. Show them in the register` },
        h('span.kicker', label), h('b.num', String(l.length)), h('span.small', g === 'Shared' ? 'GCC with Studio Five' : g === 'Others' ? (l.map(r => r.owner).join(', ') || 'None') : `owns · ${hi} high`));
    }));
    const highest = l => (l.some(r => r.rating === 'High') ? 'High' : l.some(r => r.rating === 'Medium') ? 'Medium' : l.length ? 'Low' : '');
    const catRows = cats.map(c => { const l = risks.filter(r => r.category === c); const g = l.filter(r => /GCC/.test(r.owner)), f = l.filter(r => /Studio Five/.test(r.owner)); return { c, l, g, f }; });
    const catTable = h('div.reg-scroll.ic-rk-cat', h('table.reg',
      h('thead', h('tr', ['Category', 'Risks', 'Highest', 'GCC', 'Studio Five'].map((t, i) => h('th', { class: i && i !== 2 ? 'r' : null }, t)))),
      h('tbody', catRows.map(x => h('tr', { tabindex: '0', onclick: () => { pressFilter(reg, 'Category', x.c); document.getElementById('ic-rk-register')?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth' }); }, onkeydown: e => { if (e.key === 'Enter') e.currentTarget.click(); }, 'aria-label': `${x.c}: ${x.l.length} risks. Show them in the register` },
        h('td', x.c), h('td.r', h('b.num', String(x.l.length))), h('td', status(highest(x.l))),
        h('td.r', x.g.length ? `${x.g.length} · ${highest(x.g)}` : '–'), h('td.r', x.f.length ? `${x.f.length} · ${highest(x.f)}` : '–'))))));
    const tally = placeTally(sorted.map(r => 'risks:' + r.id).concat(issues.map(i => 'issues:' + i.id)), app, { title: 'Places the risks and issues concern' });
    const ownSec = section('Who owns what', h('div.ix-two.ic-rk-ownw', h('div.ic-rk-ownl', ownFigs, tally), catTable), { id: 'ic-rk-own', note: 'GCC owns a risk when its owner names GCC, Studio Five when it names Studio Five; shared when both. Select a figure or a category to filter the register.' });

    /* ---------- mitigation plan ---------- */
    const responses = [...new Set(sorted.map(r => r.response))];
    const planSec = section('Mitigation plan', h('div.ic-rk-plan', responses.map(rs => {
      const l = sorted.filter(r => r.response === rs);
      return h('section.ic-rk-resp', h('h3.ic-ck-h', rs, h('span', `${l.length} ${l.length === 1 ? 'risk' : 'risks'}`)),
        h('ol.ic-rk-pl', l.map(r => h('li', h('button.ic-rk-pi', { type: 'button', dataset: { ref: 'risks:' + r.id }, onclick: () => app.openEntity('risks:' + r.id) },
          h('span.ic-key', h('span.id', r.id), h('span.ic-pri', r.rating)),
          h('span.ic-act', h('b', r.action || DATA_REQUIRED), h('small', r.risk)),
          h('span.ic-who', r.owner))))));
    })), h('p.ic-note', 'Target date and progress: ', na(DATA_REQUIRED), '. The workspace leaves both to be filled in at the weekly review; neither is on record yet.'),
    { id: 'ic-rk-plan', note: 'Response and action for each risk, grouped by response, highest score first.' });

    /* ---------- issues ---------- */
    const issTable = labelFilters(table({
      app, refOf: r => 'issues:' + r.id,
      columns: [
        { key: 'id', label: 'ID', cls: 'ic-col-key', render: r => h('span.id', r.id) },
        { key: 'issue', label: 'Issue and place', cls: 'ic-col-act', render: r => h('span.ic-act', h('b', r.issue), h('small', r.category), places('issues:' + r.id, app)), text: r => `${r.issue} ${r.category}` },
        { key: 'priority', label: 'Priority', render: r => status(r.priority), sort: r => ({ High: 0, Medium: 1, Low: 2 }[r.priority] ?? 3) },
        { key: 'owner', label: 'Owner', render: r => h('span.ic-who', r.owner) },
        { key: 'linkedRiskId', label: 'Linked risk', render: r => (r.linkedRiskId && data.entity('risks:' + r.linkedRiskId) ? h('button.ic-ref', { type: 'button', onclick: e => { e.stopPropagation(); app.openEntity('risks:' + r.linkedRiskId); }, 'aria-label': `Open risk ${r.linkedRiskId}` }, r.linkedRiskId, ' · ', String(risks.find(x => x.id === r.linkedRiskId)?.score ?? '')) : r.linkedRiskId || null) },
        { key: 'src', label: 'Source', sort: false, render: r => out(r.sourceLink, 'Email') || h('span.small', 'No source link on record') },
      ],
      rows: issues,
      empty: 'No issue on record.',
    }));
    issTable.classList.add('ic-stack', 'ic-stack--is');
    const issSec = section('Issues log', issTable, { id: 'ic-rk-issues', note: 'Risks that have already happened and need action now, each with the risk it came from.' });

    root.append(h('div.ic.ic-rk', head, figs,
      jumps([['The matrix', 'ic-rk-matrix'], ['Register', 'ic-rk-register'], ['Who owns what', 'ic-rk-own'], ['Mitigation plan', 'ic-rk-plan'], ['Issues', 'ic-rk-issues']]),
      matrixSec, regSec,
      ownSec,
      planSec, issSec));

    /* ---------- focus ---------- */
    const top = sorted[0];
    const want = id && (risks.find(r => r.id.toLowerCase() === String(id).toLowerCase()) || null);
    const wantIssue = id && !want ? issues.find(i => i.id.toLowerCase() === String(id).toLowerCase()) : null;
    if (want) { pick(want.likelihood, want.impact); focusRow(reg, 'risks:' + want.id, app); }
    else {
      if (top) pick(top.likelihood, top.impact);
      if (wantIssue) focusRow(issTable, 'issues:' + wantIssue.id, app);
      else if (id) app.toast(`${id} is not on the risk register`);
    }
    if (query.rating) pressFilter(reg, 'Rating', query.rating);
  },
};
