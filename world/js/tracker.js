// Task tracker page (tracker.html). Reads world/data/tracker.json, which tools/build-tracker.js writes
// from TASK-TRACKER.md. One page at a time, chosen by the hash: #overview (counts only), #waiting
// (blocked or under review), then #s1 … #s14, one page per section. Text only; no charts or images.
// The data is shown as recorded. Nothing here changes a status.

const SHORT = {
  1: 'Resources', 2: 'Masterplan', 3: 'Rooms', 4: 'Restaurant', 5: 'Water', 6: 'Audio', 7: 'Experience',
  8: 'Construction', 9: 'Studio Five', 10: 'Website', 11: 'Process', 12: 'Gaps', 13: 'Decisions', 14: 'References',
};

const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
const updated = document.getElementById('updated');

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

const statusClass = s => 's-' + String(s).toLowerCase().replace(/\s+/g, '-');
const refLabel = ref => (ref || '').replace(/^directive/, 'Directive');

function row(r, label) {
  const meta = [label, r.priority, r.access, r.depends && r.depends !== '—' ? 'depends on ' + r.depends : '']
    .filter(Boolean).join('  ·  ');
  return el('div', { class: 'row' },
    el('div', { class: 'id', text: meta ? r.id + '  ·  ' + meta : r.id }),
    el('div', { class: 't', text: r.title }),
    el('div', { class: 'st ' + statusClass(r.status), text: r.status }),
    r.evidence ? el('p', { class: 'ev', text: r.evidence }) : null);
}

function overviewNodes(d) {
  return [
    el('h1', { text: 'Overview' }),
    el('p', { class: 'lead', text: `${d.total} tasks in ${d.sections.length} sections. A task is Completed only when it has been implemented and tested, with its evidence written in the tracker.` }),
    ...d.statuses.map(s => el('div', { class: 'count' },
      el('span', { text: s }),
      el('span', { class: 'num', text: String(d.counts[s] || 0) }))),
  ];
}

function waitingNodes(d) {
  const items = d.sections.flatMap(s => s.rows
    .filter(r => r.status === 'Blocked' || r.status === 'Under Review')
    .map(r => ({ r, label: s.title })));
  const out = [
    el('h1', { text: 'Waiting' }),
    el('p', { class: 'lead', text: 'Blocked, or waiting on a decision or a source. Each is named in its section.' }),
  ];
  if (!items.length) out.push(el('p', { class: 'muted', text: 'Nothing is waiting.' }));
  for (const { r, label } of items) out.push(row(r, label));
  return out;
}

function sectionNodes(s) {
  const out = [el('h1', { text: s.title }), el('p', { class: 'ref', text: refLabel(s.ref) })];
  for (const r of s.rows) out.push(row(r));
  for (const g of s.gaps) out.push(el('div', { class: 'gap' }, el('span', { class: 'n', text: String(g.n) }), el('span', { text: g.text })));
  for (const x of s.decisions) out.push(el('div', { class: 'dec' }, el('div', { text: x.title }), el('p', { text: x.text })));
  return out;
}

function pagesOf(d) {
  const pages = [
    { key: 'overview', label: 'Overview', title: 'Overview', build: () => overviewNodes(d) },
    { key: 'waiting', label: 'Waiting', title: 'Waiting', build: () => waitingNodes(d) },
  ];
  for (const s of d.sections) {
    pages.push({ key: 's' + s.n, label: SHORT[s.n] || s.title, title: s.title, build: () => sectionNodes(s) });
  }
  return pages;
}

function render(d) {
  const key = (location.hash || '#overview').slice(1);
  const pages = pagesOf(d);
  const page = pages.find(p => p.key === key) || pages[0];
  if (!tabs.childElementCount) {
    tabs.replaceChildren(...pages.map(p => el('a', { href: '#' + p.key, 'data-key': p.key, text: p.label })));
  }
  for (const a of tabs.querySelectorAll('a')) {
    if (a.dataset.key === page.key) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  main.replaceChildren(...page.build());
  document.title = page.title + ' · JGM Task Tracker';
  window.scrollTo(0, 0);
}

(async function start() {
  try {
    const res = await fetch('world/data/tracker.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    updated.textContent = d.updated ? 'Updated ' + d.updated : '';
    addEventListener('hashchange', () => render(d));
    render(d);
  } catch (e) {
    console.warn('[tracker]', e);
    main.replaceChildren(
      el('h1', { text: 'Tracker' }),
      el('p', { class: 'lead', text: 'The tracker data could not be loaded. The same list is in TASK-TRACKER.md in the repository.' }));
  }
})();
