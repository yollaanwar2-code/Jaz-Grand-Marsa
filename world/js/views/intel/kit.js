// The kit every Project Intelligence register is built from, so they all read as one drawing set:
// hairline tables, serif numerals, quiet bars and a Gantt drawn like a programme on paper.
// Nothing here knows about a particular register; modules compose these pieces.
//
//   pageHead({kicker, title, lead, asOf})            section(title, ...children, {id, note})
//   kpis([{label, value, note, tone, href}])          status(text)     party(codeOrKey)
//   table({columns, rows, refOf, onRow, search, filters, sort, limit, empty})
//   bars(items, {fmt, tone})                          pairBars(items, {a, b, fmt})
//   gantt(rows, {from, to, groups})                   columns(cats, series, {fmt, stacked, height})
//   curve(cats, values, {fmt})                        donut(parts, {centre})
//   narrative(viewKey, app, {party, pick})            sourceLine(text)   out(href, label)
import { h, set, icon, esc, clamp } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { renderBlocks } from '../../core/blocks.js';
import { fmtDate, fmtMoney, statusTone, today, toDate, DATA_REQUIRED, NOT_AVAILABLE } from '../../core/format.js';

export { fmtDate, fmtMoney, statusTone, today, toDate, DATA_REQUIRED, NOT_AVAILABLE };
const SVG = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v); for (const k of kids.flat()) if (k != null) el.append(k instanceof Node ? k : document.createTextNode(k)); return el; };
export const TONE = { done: 'var(--gcc)', now: 'var(--sea)', next: 'var(--brass)', wait: 'var(--mut2)', alert: 'var(--brick)', none: 'var(--ink)', gcc: 'var(--gcc)', sf: 'var(--sea)', ink: 'var(--ink)' };
const PARTY = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator (Jaz)', gcc: 'GCC', aicht: 'AICHT', 'studio-five': 'Studio Five', sf: 'Studio Five', operator: 'Operator (Jaz)' };
export const party = k => PARTY[k] || k || '';
export const status = text => (text ? h('span.status.wrap-ok.status--' + statusTone(text), String(text)) : h('span.na', DATA_REQUIRED));
export const sourceLine = text => h('p.src', text);
export const out = (href, label = 'Source') => (href ? h('a.blk-link', { href, target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, label, ' ↗') : null);
export const na = (t = DATA_REQUIRED) => h('span.na', t);

export function pageHead({ kicker, title, lead, asOf, actions }) {
  return h('header.ix-head', h('span.kicker', kicker || 'Project Intelligence'), h('h1.h1', title), lead ? h('p.lead', lead) : null,
    asOf ? h('p.small', asOf) : null, actions ? h('div.chips', actions) : null);
}
export function section(title, ...kids) {
  const last = kids[kids.length - 1]; const o = last && !(last instanceof Node) && !Array.isArray(last) && typeof last === 'object' ? kids.pop() : {};
  return h('section.ix-sec', { id: o.id || null }, h('div.ix-sec-head', h('h2.h3', title), o.note ? h('p.small', o.note) : null), kids);
}
export function kpis(items) {
  return h('div.facts.ix-kpis', { class: items.length === 3 ? 'facts--3' : items.length >= 5 ? 'facts--5' : '' }, items.map(k => h(k.href ? 'a' : 'div', { href: k.href || null, class: k.tone ? 'ix-kpi--' + k.tone : '' },
    h('b.num', k.value == null || k.value === '' ? na() : String(k.value)), h('span.kicker', k.label), k.note ? h('span.small', k.note) : null)));
}

/** Register table. columns: [{key, label, render(row) -> Node|string, align:'r', sort: row => value | false, cls}] */
export function table({ columns, rows, refOf, onRow, app, search = false, filters = [], sort = null, limit = 0, empty = 'Nothing on record.' }) {
  const state = { q: '', f: {}, sort: sort?.key || null, dir: sort?.dir || 1, all: !limit };
  const wrap = h('div.ix-table');
  const tools = h('div.ix-table-tools'); const holder = h('div.reg-scroll'); const more = h('div.ix-table-more');
  const text = r => columns.map(c => { const v = c.text ? c.text(r) : r[c.key]; return v == null || typeof v === 'object' ? '' : String(v); }).join(' ').toLowerCase();
  function draw() {
    let list = rows.filter(r => (!state.q || text(r).includes(state.q)) && filters.every(f => !state.f[f.key] || f.test(r, state.f[f.key])));
    if (state.sort) { const c = columns.find(x => x.key === state.sort); const val = c.sort || (r => r[c.key]); list = [...list].sort((a, b) => { const x = val(a), y = val(b); return (x == null ? 1 : y == null ? -1 : x < y ? -1 : x > y ? 1 : 0) * state.dir; }); }
    const shown = state.all ? list : list.slice(0, limit);
    set(holder, h('table.reg',
      h('thead', h('tr', columns.map(c => h('th', { class: (c.align === 'r' ? 'r ' : '') + (c.sort !== false ? 'is-sortable' : ''), 'aria-sort': state.sort === c.key ? (state.dir > 0 ? 'ascending' : 'descending') : null,
        onclick: c.sort === false ? null : () => { state.dir = state.sort === c.key ? -state.dir : 1; state.sort = c.key; draw(); } }, c.label, state.sort === c.key ? (state.dir > 0 ? ' ↑' : ' ↓') : '')))),
      h('tbody', shown.length ? shown.map(r => { const ref = refOf?.(r); const go = ref && app ? () => app.openEntity(ref) : onRow ? () => onRow(r) : null;
        return h('tr', go ? { tabindex: '0', dataset: ref ? { ref } : null, onclick: go, onkeydown: e => { if (e.key === 'Enter') go(); } } : null,
          columns.map(c => { const v = c.render ? c.render(r) : r[c.key]; return h('td', { class: [c.align === 'r' ? 'r' : '', c.cls || ''].join(' ').trim() || null }, v == null || v === '' ? h('span.na', '') : v); })); })
        : h('tr', h('td', { colspan: columns.length }, h('span.small', empty))))));
    set(more, !state.all && list.length > limit ? h('button.more', { type: 'button', onclick: () => { state.all = true; draw(); } }, `Show all ${list.length}`) : h('span.small', `${list.length} of ${rows.length}`));
  }
  if (search) tools.append(h('label.ix-search', icon('search', 15), h('input', { type: 'search', placeholder: typeof search === 'string' ? search : 'Search this register', 'aria-label': 'Search', oninput: e => { state.q = e.target.value.trim().toLowerCase(); draw(); } })));
  for (const f of filters) tools.append(h('div.chips', { role: 'group', 'aria-label': f.label }, [['', 'All'], ...f.options.map(o => (Array.isArray(o) ? o : [o, o]))].map(([v, l]) => {
    const b = h('button.chip', { type: 'button', 'aria-pressed': String(v === ''), onclick: () => { state.f[f.key] = v; [...b.parentNode.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); } }, l); return b; })));
  wrap.append(tools.children.length ? tools : '', holder, more); draw();
  return wrap;
}

/** Horizontal bars: [{label, value, note, tone, ref}] */
export function bars(items, { fmt = v => String(v), tone = 'ink', app } = {}) {
  const max = Math.max(...items.map(i => Math.abs(i.value) || 0), 1);
  return h('div.ix-bars', items.map(i => h(i.ref && app ? 'button' : 'div', { class: 'ix-bar', type: i.ref && app ? 'button' : null, onclick: i.ref && app ? () => app.openEntity(i.ref) : null },
    h('span.ix-bar-l', i.label), h('span.ix-bar-t', h('i', { style: { width: (Math.abs(i.value || 0) / max * 100).toFixed(2) + '%', background: TONE[i.tone || tone] || tone } })),
    h('span.ix-bar-v.num', i.value == null ? na() : fmt(i.value)), i.note ? h('span.ix-bar-n.small', i.note) : null)));
}
/** Two values per row compared (e.g. GCC vs Studio Five): [{label, a, b, note, ref}] */
export function pairBars(items, { a = 'GCC', b = 'Studio Five', fmt = v => String(v), app } = {}) {
  const max = Math.max(...items.flatMap(i => [i.a || 0, i.b || 0]), 1);
  const row = (v, tone) => h('span.ix-bar-t', h('i', { style: { width: ((v || 0) / max * 100).toFixed(2) + '%', background: TONE[tone] } }), h('em.num', v == null ? 'not priced' : fmt(v)));
  return h('div.ix-pairs', h('div.ix-legend', h('span', h('i', { style: { background: TONE.gcc } }), a), h('span', h('i', { style: { background: TONE.sf } }), b)),
    items.map(i => h(i.ref && app ? 'button' : 'div', { class: 'ix-pair', type: i.ref && app ? 'button' : null, onclick: i.ref && app ? () => app.openEntity(i.ref) : null },
      h('span.ix-bar-l', i.label, i.note ? h('small', i.note) : null), h('span.ix-pair-b', row(i.a, 'gcc'), row(i.b, 'sf')))));
}

/** Programme drawn as a Gantt. rows: [{label, start, end, group, tone, ref, note, milestone:true}] dates ISO. */
export function gantt(rows, { from, to, app, todayLine = true, compact = false } = {}) {
  rows = rows.filter(r => r.start || r.end);
  const t0 = toDate(from || rows.reduce((m, r) => (r.start && r.start < m ? r.start : m), '9999')), t1 = toDate(to || rows.reduce((m, r) => ((r.end || r.start) > m ? (r.end || r.start) : m), '0000'));
  const span = Math.max(1, t1 - t0), x = d => clamp((toDate(d) - t0) / span * 100, 0, 100);
  const months = []; const c = new Date(t0.getFullYear(), t0.getMonth(), 1); while (c <= t1) { months.push(new Date(c)); c.setMonth(c.getMonth() + 1); }
  const now = today(), nowX = now >= t0 && now <= t1 ? x(now) : null;
  // A first month that is only a few days wide has no room for its name: start the labels at the next one.
  const skipFirst = months.length > 1 && x(months[1]) < 9.5, yearAt = skipFirst ? 1 : 0;
  const head = h('div.ix-g-months', { class: months.length > 9 ? 'ix-g-months--long' : '' }, months.map((m, i) => (i === 0 && skipFirst ? null : h('span', { class: m.getMonth() % 3 === 0 || i === yearAt ? 'is-q' : null, style: { left: x(m < t0 ? t0 : m) + '%' } },
    m.toLocaleDateString('en-GB', { month: 'short' }), m.getMonth() === 0 || i === yearAt ? h('em', String(m.getFullYear())) : null))));
  let lastGroup = null;
  const body = rows.flatMap(r => {
    const out = [];
    if (r.group && r.group !== lastGroup) { lastGroup = r.group; out.push(h('div.ix-g-group', h('span.kicker', r.group))); }
    const a = x(r.start || r.end), b = x(r.end || r.start), st = r.milestone ? 'ms' : toDate(r.end || r.start) < now ? 'past' : toDate(r.start || r.end) > now ? 'next' : 'now';
    const go = r.ref && app ? () => app.openEntity(r.ref) : null;
    out.push(h(go ? 'button' : 'div', { class: `ix-g-row ix-g--${st}${r.tone ? ' ix-g-t--' + r.tone : ''}`, type: go ? 'button' : null, onclick: go, title: `${r.label}: ${fmtDate(r.start || r.end)}${r.end && r.end !== r.start ? ' – ' + fmtDate(r.end) : ''}` },
      h('span.ix-g-l', r.label, r.note ? h('small', r.note) : null),
      h('span.ix-g-t', r.milestone ? h('i.ix-g-ms', { style: { left: a + '%' } }) : h('i.ix-g-bar', { style: { left: a + '%', width: Math.max(b - a, 0.6) + '%' } })),
      h('span.ix-g-d.small', r.milestone ? fmtDate(r.start || r.end, 'short') : `${fmtDate(r.start, 'short')} – ${fmtDate(r.end, 'short')}`)));
    return out;
  });
  const grid = h('div.ix-g-grid', months.map(m => h('i', { style: { left: x(m < t0 ? t0 : m) + '%' } })), todayLine && nowX != null ? h('i.ix-g-today', { style: { left: nowX + '%' } }, h('span', 'Today')) : null);
  return h('div.ix-gantt', { class: compact ? 'ix-gantt--compact' : '' }, h('div.ix-g-head', h('span'), h('div.ix-g-scale', head), h('span')), h('div.ix-g-body', h('div.ix-g-gridwrap', h('span'), grid, h('span')), body));
}

/** Column chart. series: [{name, values:[], tone}] */
export function columns(cats, series, { fmt = v => String(v), stacked = false, height = 220 } = {}) {
  const W = 800, H = height, pad = { l: 46, r: 10, t: 14, b: 30 };
  const tot = cats.map((_, i) => (stacked ? series.reduce((a, se) => a + (se.values[i] || 0), 0) : Math.max(...series.map(se => se.values[i] || 0))));
  const max = Math.max(...tot, 1) * 1.1, gw = (W - pad.l - pad.r) / cats.length, y = v => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ix-chart', role: 'img', 'aria-label': 'Chart: ' + series.map(x => x.name).join(', ') });
  for (const k of [0, 0.25, 0.5, 0.75, 1]) { const v = max * k / 1.1; svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'ix-chart-grid' }), s('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'ix-chart-tick' }, fmt(v))); }
  cats.forEach((cname, i) => {
    let base = 0; const bw = stacked ? gw * 0.56 : gw * 0.7 / series.length;
    series.forEach((se, k) => { const v = se.values[i] || 0; const x0 = pad.l + i * gw + (stacked ? gw * 0.22 : gw * 0.15 + k * bw); const y1 = y(base + v), y0 = y(base);
      if (v > 0) svg.append(s('rect', { x: x0, y: y1, width: Math.max(1, bw - 2), height: Math.max(0.5, y0 - y1), fill: TONE[se.tone] || se.tone || TONE.ink }, s('title', {}, `${se.name} · ${cname}: ${fmt(v)}`))); if (stacked) base += v; });
    svg.append(s('text', { x: pad.l + i * gw + gw / 2, y: H - 9, 'text-anchor': 'middle', class: 'ix-chart-tick' }, cname));
  });
  return h('figure.ix-fig', svg, h('figcaption.ix-legend', series.map(se => h('span', h('i', { style: { background: TONE[se.tone] || se.tone || TONE.ink } }), se.name))));
}
/** Cumulative curve of values over categories. */
export function curve(cats, values, { fmt = v => String(v), height = 220, label = 'Cumulative' } = {}) {
  const W = 800, H = height, pad = { l: 52, r: 16, t: 14, b: 30 }; const cum = []; values.reduce((a, v, i) => (cum[i] = a + (v || 0)), 0);
  const max = (cum[cum.length - 1] || 1) * 1.08, px = i => pad.l + i * (W - pad.l - pad.r) / Math.max(1, cats.length - 1), y = v => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ix-chart', role: 'img', 'aria-label': label });
  for (const k of [0, 0.5, 1]) { const v = max * k / 1.08; svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'ix-chart-grid' }), s('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'ix-chart-tick' }, fmt(v))); }
  svg.append(s('path', { d: cum.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), class: 'ix-chart-line' }));
  cum.forEach((v, i) => svg.append(s('circle', { cx: px(i), cy: y(v), r: 3.2, class: 'ix-chart-dot' }, s('title', {}, `${cats[i]}: ${fmt(v)}`)), s('text', { x: px(i), y: H - 9, 'text-anchor': 'middle', class: 'ix-chart-tick' }, cats[i])));
  return h('figure.ix-fig', svg, h('figcaption.ix-legend', h('span', h('i', { style: { background: TONE.ink } }), label)));
}
/** Share ring. parts: [{label, value, tone}] */
export function donut(parts, { centre = '', fmt = v => String(v) } = {}) {
  const total = parts.reduce((a, p) => a + (p.value || 0), 0) || 1, R = 80, r = 56; let acc = 0;
  // seven different values, dark and light in turn, so neighbouring slices never read as one (black, greys, one green)
  const pal = ['var(--ink)', 'var(--land)', 'var(--gcc)', 'var(--line2)', 'var(--sea)', 'var(--mut2)', 'var(--brass)'];
  const arc = (p0, p1) => { const A = p0 * 2 * Math.PI - Math.PI / 2, B = p1 * 2 * Math.PI - Math.PI / 2, lg = p1 - p0 > 0.5 ? 1 : 0; const P = (ang, rad) => `${(100 + rad * Math.cos(ang)).toFixed(2)},${(100 + rad * Math.sin(ang)).toFixed(2)}`; return `M${P(A, R)} A${R},${R} 0 ${lg} 1 ${P(B, R)} L${P(B, r)} A${r},${r} 0 ${lg} 0 ${P(A, r)} Z`; };
  const svg = s('svg', { viewBox: '0 0 200 200', class: 'ix-donut', role: 'img', 'aria-label': 'Shares' });
  parts.forEach((p, i) => { const a0 = acc / total; acc += p.value || 0; const a1 = Math.min(acc / total, a0 + 0.9999); svg.append(s('path', { d: arc(a0, a1), fill: TONE[p.tone] || pal[i % pal.length] }, s('title', {}, `${p.label}: ${fmt(p.value)} (${(p.value / total * 100).toFixed(1)}%)`))); });
  if (centre) svg.append(s('text', { x: 100, y: 106, 'text-anchor': 'middle', class: 'ix-donut-c' }, centre));
  return h('div.ix-donutwrap', svg, h('ul.ix-donut-leg', parts.map((p, i) => h('li', h('i', { style: { background: TONE[p.tone] || pal[i % pal.length] } }), h('span', p.label), h('b.num', fmt(p.value)), h('em', (p.value / total * 100).toFixed(0) + '%')))));
}

/** The narrative the workspace holds for a view (record.json), rendered with the shared block renderer.
 *  pick: optional filter (blocks) => blocks to show only part of it. */
export async function narrative(viewKey, app, { party: p = 'vs', pick } = {}) {
  const rec = await data.loadOptional('record'); const v = rec?.views?.[viewKey];
  let blocks = v?.parties?.[p] || v?.parties?.vs || v?.blocks || [];
  if (pick) blocks = pick(blocks);
  if (!blocks.length) return h('p.small', 'No narrative on record for this section.');
  return renderBlocks(blocks, app, 'blk ix-narr');
}
