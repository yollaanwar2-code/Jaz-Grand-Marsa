// Task tracker page (tracker.html). Reads world/data/tracker.json, which tools/build-tracker.js writes from
// TASK-TRACKER.md. The hash picks the page: #overview (also used for an empty or unknown hash), #waiting,
// and #s1 to #s14, one per section. Every value is put on the page with textContent or as a DOM node,
// never as HTML text. The data is shown as recorded: only a status of exactly "Completed" counts as done,
// and nothing on this page changes a status.

// Left navigation, in three groups. Each item has its route key, its label and, for sections, its number.
// The count beside each item is computed from the data (see buildPages).
const GROUPS = [
  { name: 'Overview', items: [{ key: 'overview', label: 'Overview' }, { key: 'waiting', label: 'Waiting' }] },
  {
    name: 'Project',
    items: [[1, 'Resources'], [2, 'Masterplan'], [3, 'Rooms'], [4, 'Restaurant'], [5, 'Water'], [6, 'Audio'],
      [7, 'Experience'], [8, 'Construction'], [9, 'Studio Five'], [10, 'Website'], [11, 'Process']]
      .map(([n, label]) => ({ key: 's' + n, n, label })),
  },
  {
    name: 'Review',
    items: [[12, 'Gaps'], [13, 'Decisions'], [14, 'References']].map(([n, label]) => ({ key: 's' + n, n, label })),
  },
];

// Each status has a fixed class name. Matching is exact, so only the text "Completed" gets the green mark.
const STATUS_CLASS = {
  'Not Started': 's-not-started',
  'In Progress': 's-in-progress',
  'Under Review': 's-under-review',
  'Testing': 's-testing',
  'Completed': 's-completed',
  'Blocked': 's-blocked',
};
const statusClass = s => STATUS_CLASS[s] || 's-unknown';

const els = {
  side: document.getElementById('side'),
  menu: document.getElementById('menu'),
  nav: document.getElementById('nav'),
  crumb: document.getElementById('crumb'),
  title: document.getElementById('title'),
  updated: document.getElementById('updated'),
  search: document.getElementById('search'),
  q: document.getElementById('q'),
  main: document.getElementById('main'),
  foot: document.getElementById('foot'),
};

let D = null;             // the tracker data, once loaded
let PAGES = new Map();    // route key -> page
let statusFilter = 'All'; // the status filter on the current page
let query = '';           // the search text on the current page

// ---- DOM helpers: attributes and text only, never innerHTML ----
// h(tag, attrs, ...children): attrs with a null, undefined or false value are left out; true becomes a bare attribute.
function h(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') node.textContent = String(v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

// SVG helpers for the status marks, the chevron and the menu glyph.
const SVG = 'http://www.w3.org/2000/svg';
function shape(tag, attrs) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}
function icon(cls, parts) {
  const node = shape('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true', focusable: 'false', class: cls });
  node.append(...parts);
  return node;
}

// The status marks. One ink hue: fill, ring and shape tell the states apart. Completed is the only green mark.
//   Not Started: hollow ring. In Progress: ring with a small centre dot. Under Review: ring, right half filled.
//   Testing: ring with a horizontal bar across the centre. Completed: solid green dot. Blocked: solid square.
function mark(status) {
  const ring = () => shape('circle', { cx: 6, cy: 6, r: 4.4, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2 });
  let parts;
  switch (status) {
    case 'Completed':
      parts = [shape('circle', { cx: 6, cy: 6, r: 5, fill: 'currentColor' })];
      break;
    case 'Blocked':
      parts = [shape('rect', { x: 1, y: 1, width: 10, height: 10, fill: 'currentColor' })];
      break;
    case 'In Progress':
      parts = [ring(), shape('circle', { cx: 6, cy: 6, r: 1.6, fill: 'currentColor' })];
      break;
    case 'Under Review':
      parts = [ring(), shape('path', { d: 'M6 1.6A4.4 4.4 0 0 1 6 10.4Z', fill: 'currentColor' })];
      break;
    case 'Testing':
      parts = [ring(), shape('rect', { x: 3.4, y: 5.4, width: 5.2, height: 1.2, fill: 'currentColor' })];
      break;
    default:
      parts = [ring()];
  }
  return icon('mark', parts);
}

// The breadcrumb separator: a simple chevron.
function chevron() {
  return icon('chev', [shape('path', {
    d: 'M4.5 2.5 7.5 6 4.5 9.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  })]);
}

// The status cell: the mark beside the status text exactly as recorded.
const statusCell = s => h('span', { class: 'st ' + statusClass(s) }, mark(s), h('span', { text: s }));
// Phone: a blank Priority or Depends on is hidden. The line above the table already says it is not recorded.
const blankClass = v => (v ? '' : ' blank');
// The line shown when a search or filter leaves nothing. applyFilters shows it only when no item is visible.
const emptyNote = text => h('p', { class: 'empty', 'data-empty': '', hidden: true, text });

// ---- Data helpers ----
const sectionFor = n => D.sections.find(s => s.n === n)
  || { n, title: '', ref: '', rows: [], gaps: [], decisions: [] };
const countOf = (rows, status) => rows.filter(r => r.status === status).length;
const allRows = () => D.sections.flatMap(s => s.rows);
// Sections that hold tasks. Gaps and decisions are not tasks, so they stay out of the By section table.
const taskSections = () => D.sections.filter(s => s.rows.length);
// Rows waiting on something: blocked, or under review. Each keeps the title of its section.
const waitingEntries = () => D.sections.flatMap(s => s.rows
  .filter(r => r.status === 'Blocked' || r.status === 'Under Review')
  .map(r => ({ r, label: s.title })));

// ---- Table and list builders ----
// entries: [{ r, label }]. The Section column is shown only when opts.section is set (the Waiting page).
// Priority and Depends on are always shown as columns. A blank cell stays blank; unrecordedNote says why.
function taskTable(entries, opts = {}) {
  const heads = [h('th', { scope: 'col', text: 'ID' }), h('th', { scope: 'col', text: 'Task' })];
  if (opts.section) heads.push(h('th', { scope: 'col', text: 'Section' }));
  heads.push(
    h('th', { scope: 'col', text: 'Priority' }),
    h('th', { scope: 'col', text: 'Depends on' }),
    h('th', { scope: 'col', text: 'Status' }));

  const body = entries.map(({ r, label }) => {
    const q = [r.id, r.title, r.status, r.evidence, r.access].filter(Boolean).join(' ').toLowerCase();
    // The access and the evidence (or what remains) sit under the task text and wrap there.
    // The evidence of a Completed task is its proof, so it is labelled as evidence.
    const evidenceLabel = r.status === 'Completed' ? 'Evidence: ' : 'Evidence / remaining: ';
    const task = h('td', { class: 'task', 'data-label': 'Task' },
      h('span', { class: 't', text: r.title }),
      r.access ? h('span', { class: 'sub', text: 'Access: ' + r.access }) : null,
      r.evidence ? h('span', { class: 'sub', text: evidenceLabel + r.evidence }) : null);
    const cells = [h('td', { class: 'id', 'data-label': 'ID', text: r.id }), task];
    if (opts.section) cells.push(h('td', { class: 'meta', 'data-label': 'Section', text: label }));
    cells.push(
      h('td', { class: 'meta' + blankClass(r.priority), 'data-label': 'Priority', text: r.priority || '' }),
      h('td', { class: 'meta' + blankClass(r.depends), 'data-label': 'Depends on', text: r.depends || '' }),
      h('td', { class: 'stc', 'data-label': 'Status' }, statusCell(r.status)));
    return h('tr', { 'data-item': '', 'data-status': r.status, 'data-q': q }, cells);
  });

  return h('table', { class: 'tbl tasks', 'aria-label': opts.caption || 'Tasks' },
    h('thead', {}, h('tr', {}, heads)),
    h('tbody', {}, body));
}

// Priority and Depends on are often blank in TASK-TRACKER.md. When no row in a table records one, a line above
// the table says so once. Returns null when both columns have at least one value.
function unrecordedNote(rows) {
  const missing = [];
  if (!rows.some(r => r.priority)) missing.push('Priority');
  if (!rows.some(r => r.depends)) missing.push('Depends on');
  if (!missing.length) return null;
  const text = missing.length === 2
    ? 'Priority and Depends on are not recorded for these tasks.'
    : `${missing[0]} is not recorded for these tasks.`;
  return h('p', { class: 'ref', text });
}

// The status filter: text links with counts, one for All and one for each status that has rows.
function statusFilters(rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.status, (counts.get(r.status) || 0) + 1);
  const options = [['All', rows.length], ...D.statuses.filter(s => counts.get(s)).map(s => [s, counts.get(s)])];

  const group = h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter by status' });
  for (const [label, n] of options) {
    const b = h('button', { type: 'button', 'data-filter': label, 'aria-pressed': String(label === statusFilter) },
      label, h('span', { class: 'n', text: String(n) }));
    b.addEventListener('click', () => {
      statusFilter = label;
      for (const x of group.children) x.setAttribute('aria-pressed', String(x.dataset.filter === label));
      applyFilters();
    });
    group.append(b);
  }
  return group;
}

// The gaps page: a numbered table.
function gapTable(s) {
  return h('table', { class: 'tbl gaps', 'aria-label': s.title || 'Gaps' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'No.' }), h('th', { scope: 'col', text: 'Gap' }))),
    h('tbody', {}, s.gaps.map(g => h('tr', { 'data-item': '', 'data-q': g.text.toLowerCase() },
      h('th', { scope: 'row', class: 'id', 'data-label': 'No.', text: String(g.n) }),
      h('td', { 'data-label': 'Gap', text: g.text })))));
}

// The decisions page: a list of title and text.
function decisionList(s) {
  return h('dl', { class: 'decs' }, s.decisions.map(x => h('div', {
    class: 'dec', 'data-item': '', 'data-q': (x.title + ' ' + x.text).toLowerCase(),
  }, h('dt', { text: x.title }), h('dd', { text: x.text }))));
}

// ---- Pages. Each build returns the placeholder of its search field, the line for an empty result and its nodes. ----
function buildOverview() {
  const sections = taskSections();

  // Summary row: Total and the six statuses, from the data.
  const figs = h('dl', { class: 'figs' }, [['Total', D.total], ...D.statuses.map(s => [s, D.counts[s] || 0])]
    .map(([k, v]) => h('div', { class: 'fig' }, h('dt', { text: k }), h('dd', { text: String(v) }))));

  // The legend is the key for the marks. The counts are in the summary row above, so they are not repeated here.
  const legend = h('ul', { class: 'legend' }, D.statuses.map(s => h('li', { class: statusClass(s) },
    mark(s), h('span', { text: s }))));

  // By section: one row per section that holds tasks. Gaps and decisions are not tasks; they are listed under
  // Review. Every status has its own column, so each row's status counts add up to its Tasks.
  const sectionRows = sections.map(s => h('tr', { 'data-item': '', 'data-q': s.title.toLowerCase() },
    h('th', { scope: 'row' }, h('a', { href: '#s' + s.n }, h('span', { class: 'pre', text: String(s.n) }), s.title)),
    h('td', { class: 'rt', text: String(s.rows.length) }),
    ...D.statuses.map(st => h('td', { class: 'rt', text: String(countOf(s.rows, st)) }))));
  const all = allRows();
  const totals = h('tfoot', {}, h('tr', {},
    h('th', { scope: 'row', text: 'All sections' }),
    h('td', { class: 'rt', text: String(all.length) }),
    ...D.statuses.map(st => h('td', { class: 'rt', text: String(countOf(all, st)) }))));
  const head = h('thead', {}, h('tr', {},
    h('th', { scope: 'col', text: 'Section' }),
    h('th', { scope: 'col', class: 'rt', text: 'Tasks' }),
    ...D.statuses.map(st => h('th', { scope: 'col', class: 'rt', text: st }))));

  return {
    placeholder: 'Search sections',
    emptyText: 'No matching sections',
    nodes: [
      h('p', { class: 'lead', text: `Tasks are grouped in ${sections.length} sections. Gaps and decisions are under Review. Only a status of Completed counts as done.` }),
      figs,
      legend,
      h('h2', { text: 'By section' }),
      h('div', { class: 'tblwrap' },
        h('table', { class: 'tbl sum', 'aria-label': 'Tasks by section' }, head, h('tbody', {}, sectionRows), totals)),
    ],
  };
}

function buildWaiting() {
  const entries = waitingEntries();
  const blocked = entries.filter(e => e.r.status === 'Blocked').length;
  const review = entries.length - blocked;
  const sectionCount = new Set(entries.map(e => e.label)).size;
  const nodes = [h('p', { class: 'lead', text: `${blocked} blocked and ${review} under review, in ${sectionCount} sections.` })];
  if (entries.length) {
    nodes.push(unrecordedNote(entries.map(e => e.r)), taskTable(entries, { section: true, caption: 'Waiting tasks' }));
  } else {
    nodes.push(h('p', { class: 'muted', text: 'Nothing is waiting.' }));
  }
  return { placeholder: 'ID, task, status or evidence', emptyText: 'No matching tasks', nodes };
}

// A section page: its reference line, then its tasks (with the status filter), its gaps and its decisions.
// A section holds one kind in practice, but each part is drawn when present so none is left out.
function buildSection(s) {
  const nodes = [];
  if (s.ref) nodes.push(h('p', { class: 'ref', text: s.ref.replace(/^directive/, 'Directive') }));
  if (s.rows.length) {
    nodes.push(statusFilters(s.rows), unrecordedNote(s.rows), taskTable(s.rows.map(r => ({ r })), { caption: s.title }));
  }
  if (s.gaps.length) nodes.push(gapTable(s));
  if (s.decisions.length) nodes.push(decisionList(s));
  if (!nodes.length) nodes.push(h('p', { class: 'muted', text: 'Nothing is recorded for this section.' }));

  return {
    placeholder: s.rows.length ? 'ID, task, status or evidence' : s.gaps.length ? 'Search gaps' : 'Search decisions',
    emptyText: s.rows.length ? 'No matching tasks' : 'No matching items',
    nodes,
  };
}

// Pages in nav order. The count is what the nav shows beside each item; null means no count (the overview,
// whose total is already in the summary row).
function buildPages() {
  const pages = new Map();
  const waitingCount = waitingEntries().length;
  for (const g of GROUPS) for (const it of g.items) {
    if (it.key === 'overview') {
      pages.set(it.key, { key: it.key, label: it.label, group: g.name, title: it.label, count: null, build: buildOverview });
    } else if (it.key === 'waiting') {
      pages.set(it.key, { key: it.key, label: it.label, group: g.name, title: it.label, count: waitingCount, build: buildWaiting });
    } else {
      const s = sectionFor(it.n);
      pages.set(it.key, {
        key: it.key, label: it.label, group: g.name, title: s.title || it.label,
        count: s.rows.length + s.gaps.length + s.decisions.length,
        build: () => buildSection(s),
      });
    }
  }
  return pages;
}

// ---- Rendering ----
// The navigation: three groups with their labels; the current page is marked with aria-current.
function renderNav(page) {
  els.nav.replaceChildren(...GROUPS.map(g => h('div', { class: 'nav-group' },
    h('p', { class: 'nav-label', text: g.name }),
    h('ul', {}, g.items.map(it => {
      const p = PAGES.get(it.key);
      const a = h('a', { href: '#' + it.key, 'data-key': it.key },
        h('span', { class: 'num', text: it.n ? String(it.n) : '' }),
        h('span', { class: 'name', text: it.label }),
        h('span', { class: 'count', text: p.count === null ? '' : String(p.count) }));
      if (it.key === page.key) a.setAttribute('aria-current', 'page');
      return h('li', {}, a);
    })))));
}

// The breadcrumb: Tracker, then the group. The group is left out when it is the same as the page title.
function renderCrumb(page) {
  const crumbs = [h('a', { href: '#overview', text: 'Tracker' })];
  if (page.group !== page.title) crumbs.push(h('span', { text: page.group }));
  els.crumb.replaceChildren(h('ol', {}, crumbs.map((c, i) => h('li', {}, i ? [chevron(), c] : c))));
}

// Shows only the items that match both the status filter and the search text; the empty line follows them.
// Items without a status (gaps, decisions, section rows) are not hidden by the status filter.
function applyFilters() {
  const q = query.trim().toLowerCase();
  const items = els.main.querySelectorAll('[data-item]');
  let shown = 0;
  for (const it of items) {
    const okStatus = statusFilter === 'All' || !it.hasAttribute('data-status') || it.dataset.status === statusFilter;
    const okText = !q || (it.dataset.q || '').includes(q);
    it.hidden = !(okStatus && okText);
    if (!it.hidden) shown++;
  }
  const note = els.main.querySelector('[data-empty]');
  if (note) note.hidden = shown > 0 || items.length === 0;
}

// Draws the page named by the hash. A new page starts with no filter and an empty search.
function render() {
  const hash = location.hash.slice(1);
  const page = PAGES.get(PAGES.has(hash) ? hash : 'overview');
  statusFilter = 'All';
  query = '';
  els.q.value = '';
  renderNav(page);
  renderCrumb(page);
  els.title.textContent = page.title;
  document.title = page.title + ' · JGM Task Tracker';
  const out = page.build();
  els.main.replaceChildren(...out.nodes, emptyNote(out.emptyText));
  els.q.placeholder = out.placeholder;
  applyFilters();
}

// ---- Phone menu ----
function setMenu(open) {
  els.side.classList.toggle('open', open);
  els.menu.setAttribute('aria-expanded', String(open));
}
els.menu.addEventListener('click', () => setMenu(!els.side.classList.contains('open')));
els.nav.addEventListener('click', e => { if (e.target.closest && e.target.closest('a')) setMenu(false); });
// Escape closes the open menu and returns focus to its button.
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && els.side.classList.contains('open')) { setMenu(false); els.menu.focus(); }
});

// ---- Search ----
els.search.addEventListener('submit', e => e.preventDefault());
els.q.addEventListener('input', () => { query = els.q.value; applyFilters(); });

// The skip link moves focus to the page body. It must not change the hash, which would open the overview.
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); els.main.focus(); });

// ---- Start: load the data, then draw the page and follow the hash ----
async function start() {
  try {
    const res = await fetch('world/data/tracker.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    D = await res.json();
  } catch (err) {
    console.warn('[tracker]', err);
    els.title.textContent = 'JGM Task Tracker';
    els.main.replaceChildren(h('p', { class: 'lead', text: 'The tracker data could not be loaded. The same list is in TASK-TRACKER.md in the repository.' }));
    return;
  }
  els.updated.textContent = D.updated ? 'Updated ' + D.updated : '';
  els.foot.textContent = `Source: ${D.source}, shown as recorded in that file.`;
  PAGES = buildPages();
  render();
  addEventListener('hashchange', () => {
    render();
    els.main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
}
start();
