// Document control: the document library (received and issued, by party and date), the
// transmittals GCC has issued, the correspondence log since the RFP, what each party has
// submitted, the library by source, the registers, templates, folders and procedures.
//
// This file also exports the few helpers the six registers of this group share (cost,
// procurement, design, submittals, rfi, documents): the record renderer with live links,
// "in the world" links, the record sheet for registers that core/entity.js does not describe,
// stepped timelines, lateness and focusing a record named in the route.
import { h, set, reducedMotion } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { relatedBlocks } from '../../core/entity.js';
import { fmtDate, statusTone, today, toDate, iso, dayDiff, DATA_REQUIRED } from '../../core/format.js';
import * as K from './kit.js';

/* ======================================================================================
   Shared helpers
   ====================================================================================== */

export const PARTY = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator (Jaz)' };
export const PARTY_CODES = ['G', 'A', 'S', 'O'];
const AREA_FALLBACK = { rooms: 'Guest Rooms', restaurant: 'Restaurant', kitchen: 'Kitchen', rooftop: 'Rooftop Bar', pool: 'Swimming Pool', landscape: 'Landscape', spa: 'Spa', staff: 'Staff Accommodation', site: 'Site Works', utilities: 'Utilities' };

/** Workspace view key -> [route in this site, section of that register]. */
export const VIEW_ROUTE = {
  hm: ['overview'], gs: ['overview'], sk: ['overview'], pn: ['intel/reports'], sv: ['map'], mp: ['map'],
  b: ['intel/backlog'], l: ['intel/backlog'], t: ['intel/backlog'], bl: ['intel/backlog'], x: ['intel/backlog'], c: ['intel/checklists'],
  la: ['intel/lookahead'], pg: ['intel/programme'], p6: ['intel/programme'], rk: ['intel/risks'], rr: ['intel/risks'], rm: ['intel/risks'], ri: ['intel/risks'],
  ca: ['intel/mom'], fw: ['intel/mom'], dl: ['intel/decisions'],
  ce: ['intel/cost'], bq: ['intel/procurement', 'boq'], tn: ['intel/procurement', 'tp01'], ra: ['intel/procurement', 'consultant'], rp: ['intel/procurement', 'consultant'], ct: ['intel/procurement', 'contract'],
  ds: ['intel/design', 'disciplines'], rn: ['intel/design', 'presentations'], su: ['intel/submittals'], rf: ['intel/rfi'],
  d: ['intel/documents', 'library'], tx: ['intel/documents', 'transmittals'], r: ['intel/documents', 'correspondence'], sd: ['intel/documents', 'submitted'],
  lb: ['intel/documents', 'by-source'], rg: ['intel/documents', 'registers'], tp: ['intel/documents', 'templates'], fd: ['intel/documents', 'folders'], pp: ['intel/documents', 'plans'],
};

export async function loadProject() { try { return await data.project(); } catch (e) { console.warn('[intel] project data', e); return null; } }
export async function rows(name) { try { return (await data.collection(name)) || []; } catch (e) { return []; } }
export async function recordView(key) { const r = await data.loadOptional('record'); return r?.views?.[key] || null; }
export const viewBlocks = (v, party = 'vs') => v?.parties?.[party] || v?.parties?.vs || [];

/** "As recorded 30 Nov 2026 · …" */
export const asOfLine = (p, ...extra) => [p?.generated ? 'As recorded ' + fmtDate(p.generated) : null, ...extra].filter(Boolean).join(' · ');

/** EGP in millions, at most two decimals, as the record prints it: 858.96M, −28.65M, +7.98M */
export function fmtM(v, { sign = false } = {}) {
  if (v == null || isNaN(v)) return null;
  const s = v < 0 ? '−' : sign && v > 0 ? '+' : '';
  return s + Math.abs(v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 }) + 'M';
}
export const fmtEGP = v => (v == null || isNaN(v) ? null : 'EGP ' + Math.round(v).toLocaleString('en-US'));
export const na = (t = DATA_REQUIRED) => h('span.na', t);

/** Dates the record keeps as words ("15 Nov 2026") -> ISO, or null when the text is anything else. */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
export function parseDay(t) {
  const m = /^(\d{1,2}) ([A-Za-z]{3,4})\.? (\d{4})$/.exec(String(t || '').trim());
  if (!m || !(m[2].toLowerCase() in MON)) return null;
  return iso(new Date(+m[3], MON[m[2].toLowerCase()], +m[1]));
}
/** Lateness against today, computed in the browser. Done items are never late. */
export function lateness(dueISO, status) {
  if (!dueISO || statusTone(status) === 'done') return null;
  const n = dayDiff(today(), dueISO);
  return n > 0 ? { n, text: `${n} d late` } : n === 0 ? { n: 0, text: 'Due today' } : null;
}
export const linkWord = kind => ({ outlook: 'Email', sharepoint: 'SharePoint', drive: 'Drive' }[kind] || 'Open');

/** Areas of the world a record concerns (graph relations "area:<id>"). */
export function areasOf(ref) {
  const ids = [...new Set((Array.isArray(ref) ? ref : [ref]).flatMap(r => data.related(r)).filter(r => r.ref.startsWith('area:')).map(r => r.ref.slice(5)))];
  return ids.map(id => { const a = data.area(id); return { id, name: a?.short || a?.name || AREA_FALLBACK[id] || id, route: a?.route || 'area/' + id }; });
}
/** "In the world · Guest Rooms · Utilities": links into the places a record concerns. */
export function worldLinks(ref, app, { label = 'In the world' } = {}) {
  const list = areasOf(ref);
  if (!list.length) return null;
  return h('span.ib-world', label ? h('span.ib-world-l', label) : null,
    list.map(a => h('a.ib-world-a', { href: app.href(a.route), onclick: e => e.stopPropagation(), 'aria-label': `${a.name}, in the project world` }, a.name)));
}

/** A record of a register that core/entity.js has no sheet for: same panel, same connections. */
export function openSheet(app, { ref, kicker, title, status, fields = [], links = [], before = [], after = [] }) {
  const fs = fields.filter(([, v]) => v != null && v !== '' && v !== '—' && v !== '–');
  const ls = links.filter(l => l && l.url);
  return app.panel.open({
    kicker, title,
    body: [
      status ? h('p', K.status(status)) : null, ...before,
      fs.length ? h('dl.dl', fs.flatMap(([k, v]) => [h('dt', k), h('dd', v instanceof Node || Array.isArray(v) ? v : String(v))])) : null,
      ls.length ? h('section', h('h3', 'Source'), h('div.rel', ls.map(l => h('a', { href: l.url, target: '_blank', rel: 'noopener' }, h('span.t', l.kind || 'Record'), h('span', l.label || 'Open'), h('span.go', '↗')))),
        h('p.small', 'Source links open for people with access to the GCC project mailbox and SharePoint.')) : null,
      ...after,
      ...(ref && data.entity(ref) ? relatedBlocks(ref, app) : []),
    ],
    foot: ref ? [h('a.btn.btn--sm', { href: app.href('graph/' + encodeURIComponent(ref)), onclick: () => app.panel.close() }, 'See in the project graph')] : null,
  });
}

/** Scroll a record or section into view and mark it briefly. */
export function focusEl(el, { block = 'start' } = {}) {
  if (!el) return;
  const go = () => { el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block }); el.classList.add('ib-flash'); setTimeout(() => el.classList.remove('ib-flash'), 2600); };
  requestAnimationFrame(() => setTimeout(go, 60));
}
/** The section named in the query (?s=<id>) of a register. */
export function focusSection(root, query) { if (query?.s) focusEl(root.querySelector('#ib-' + CSS.escape(query.s))); }

/** One section that cannot be drawn must not blank the register. */
export function safe(title, fn) {
  try { return fn(); } catch (e) {
    console.error('[intel]', title, e);
    return h('section.ix-sec', h('div.ix-sec-head', h('h2.h3', title)), h('p.small', 'This part of the register could not be drawn from the record. The rest of the page is unaffected.'));
  }
}
/** Section with an id the route and the in-page index can point at. */
export const sec = (id, title, note, ...kids) => K.section(title, ...kids, { id: 'ib-' + id, note });

/** In-page index of a long register (buttons: hash routes stay intact). */
export function contents(items) {
  return h('nav.ib-toc', { 'aria-label': 'On this page' }, h('span.kicker', 'On this page'),
    h('div.ib-toc-l', items.map(([id, label]) => h('button', { type: 'button', onclick: () => focusEl(document.getElementById('ib-' + id)) }, label))));
}

/** Blocks under the heading that matches re, up to the next heading of the same level (searches inside details). */
export function pickAfter(blocks, re, { withHeading = false } = {}) {
  blocks = blocks || [];
  const i = blocks.findIndex(b => b.type === 'heading' && re.test(b.text || ''));
  if (i < 0) { for (const b of blocks) if (b.type === 'details') { const r = pickAfter(b.blocks, re, { withHeading }); if (r.length) return r; } return []; }
  const lvl = blocks[i].level || 3; let j = i + 1;
  while (j < blocks.length && !(blocks[j].type === 'heading' && (blocks[j].level || 3) <= lvl)) j++;
  return blocks.slice(withHeading ? i : i + 1, j);
}
export const firstOf = (blocks, type, pred = () => true) => (blocks || []).find(b => b.type === type && pred(b)) || null;
/** Plain text of a record cell. */
export const cellText = c => (c == null ? '' : typeof c === 'object' ? String(c.text ?? '') : String(c));
export const cellLinks = c => (c && typeof c === 'object' ? c.links || [] : []);

/* ---------- the record renderer: the narrative of record.json with its links working ---------- */
const cleanLabel = s => String(s || '').replace(/\s*[↗→]\s*$/, '').trim() || 'Open';
const withBreaks = s => { const p = String(s).split('\n'); return p.flatMap((x, i) => (i ? [h('br'), x] : [x])); };

/** A link of the record: outside links open in a new tab, workspace views open the matching register of this site. */
export function linkNode(l, app, label) {
  let href = l.href || l.url || null, route = null, section = null;
  if (!href && l.template) href = app.href('intel/documents/' + encodeURIComponent(l.template));
  if (!href && l.view && VIEW_ROUTE[l.view]) { [route, section] = VIEW_ROUTE[l.view]; href = app.href(route, section ? { s: section } : null); }
  const text = cleanLabel(label || l.label);
  if (!href) return h('span.ib-nolink', text);
  const ext = /^https?:/.test(href);
  return h('a.blk-link', {
    href, target: ext ? '_blank' : null, rel: ext ? 'noopener' : null,
    onclick: e => {
      e.stopPropagation();
      if (route && section && location.hash.split('?')[0] === app.href(route)) { const el = document.getElementById('ib-' + section); if (el) { e.preventDefault(); focusEl(el); } }
    },
  }, text, ext ? ' ↗' : ' →');
}
function runNode(r, app) {
  if (r.href || r.view || r.template) return linkNode({ href: r.href, view: r.view, template: r.template, label: r.text }, app);
  if (r.pill) return K.status(r.text);
  if (r.b) return h('b', withBreaks(r.text));
  if (r.tone) return h('span', { class: 'ib-tone--' + r.tone }, withBreaks(r.text));
  return withBreaks(r.text);
}
export function inline(x, app) {
  if (x == null || x === '') return null;
  if (typeof x !== 'object') return withBreaks(x);
  if (x.runs?.length) return x.runs.map(r => runNode(r, app));
  const out = [];
  if (x.status) out.push(K.status(x.status));
  let text = x.linkOnly ? '' : String(x.text ?? '');
  if (x.status && text === x.status) text = '';
  for (const l of x.links || []) text = text.replace(l.label || '', '').trim();
  if (text) out.push(x.b ? h('b', withBreaks(text)) : x.tone && !x.status ? h('span', { class: 'ib-tone--' + x.tone }, withBreaks(text)) : withBreaks(text));
  for (const l of x.links || []) out.push(linkNode(l, app));
  return out;
}
function recTable(b, app) {
  const rowsB = b.rows || [], width = Math.max(b.head?.length || 0, ...rowsB.map(r => r.length));
  const head = b.head?.length ? h('thead', h('tr', b.head.map(x => h('th', x)))) : null;
  const lab = head && width >= 3; // on phones each row becomes a small labelled sheet
  const cls = [head ? '' : 'ib-rt--nohead', width >= 5 ? 'ib-rt--wide' : '', lab ? 'ib-rt--lab' : ''].join(' ').replace(/\s+/g, ' ').trim();
  return h('div.blk-table', h('div.reg-scroll', h('table.reg.ib-rt', { class: cls || null }, head,
    h('tbody', rowsB.map(r => h('tr', { class: r.length === 1 && r[0]?.colspan ? 'ib-rt-sec' : null }, r.map((c, i) => {
      const t = cellText(c), date = parseDay(t) || /^(Due )?\d{1,2} [A-Z][a-z]{2,3} \d{4}$/.test(t);
      const v = inline(c, app);
      return h(c?.header ? 'th' : 'td', { colspan: c?.colspan || null, dataset: lab && b.head[i] ? { label: b.head[i] } : null, class: [c?.b ? 'ib-b' : '', date ? 'nowrap' : '', v == null || (Array.isArray(v) && !v.length) ? 'ib-empty' : ''].join(' ').trim() || null },
        lab ? h('span.ib-tdv', v) : v);
    }))))))));
}
/** Mark a kit table so that on phones each row reads as a short entry (columns carry cls ib-c-k / ib-c-main / ib-c-x). */
export const stack = el => { el.classList.add('ib-stack'); return el; };
function recBlock(b, app) {
  if (!b) return null;
  switch (b.type) {
    case 'heading': {
      const t = [b.index ? b.index + ' ' : '', b.text];
      if ((b.level || 3) <= 3) return h('h3.blk-h.ib-h', b.label ? h('span.ib-hl', b.label) : null, t, b.sub ? h('small', b.sub) : null);
      return h('h4.blk-h4.ib-h4', h('span', t), b.sub ? h('small', b.sub) : null, b.count ? h('b.num', b.count) : null);
    }
    case 'text': return b.role === 'title-attr' ? null : h(b.cls === 'nt' ? 'p.small.blk-note' : 'p.blk-p', inline(b, app));
    case 'list': {
      if (['chart', 'legend', 'labels'].includes(b.role)) return null;
      const items = (b.items || []).map(it => h('li', inline(it, app), it?.items?.length ? h('ul.bullets', it.items.map(x => h('li', inline(x, app)))) : null));
      return b.role === 'chips' ? h('ul.ib-names', items) : h(b.ordered ? 'ol.ib-ol' : 'ul.bullets', items);
    }
    case 'table': return recTable(b, app);
    case 'kpis': return h('div.facts.ib-rk', { class: (b.items || []).length === 3 ? 'facts--3' : null }, (b.items || []).map(k => {
      const link = k.href ? { href: k.href } : k.view ? { view: k.view } : null;
      return h('div', h('b.num', k.value ? withBreaks(k.value) : na()), h('span.kicker', k.label || ''), k.note ? h('span.small.ib-pre', k.note) : null, link ? linkNode(link, app, 'Open') : null);
    }));
    case 'details': return h('details.blk-details', { open: b.open || null }, h('summary', b.summary || 'More'), recordBlocks(b.blocks, app));
    case 'note': case 'figure': return null; // charts are redrawn from the data by the register; images need the asset registry
    default: return b.text ? h('p.blk-p', withBreaks(b.text)) : null;
  }
}
/** Render record blocks (record.json) with links that work in this site. */
export function recordBlocks(blocks, app, cls = '') {
  const kids = (blocks || []).map(b => recBlock(b, app)).filter(Boolean);
  return kids.length ? h('div.blk.ib-rec', { class: cls || null }, kids) : h('p.small', 'Nothing on record for this part yet.');
}

/** Stepped timeline. items: [{n, title, meta, status, flag, note, links:[{href,label}|{view}], ref, onOpen}] */
export function steps(items, app, { cls = '' } = {}) {
  return h('ol.ib-steps', { class: cls || null }, items.map(it => {
    const tone = statusTone(it.status);
    const open = it.ref ? () => app.openEntity(it.ref) : it.onOpen || null;
    return h('li.ib-step', { class: 'ib-step--' + tone, dataset: it.id ? { id: it.id } : null },
      h('span.ib-step-n.num', it.n ?? ''), h('i.ib-step-m', { 'aria-hidden': 'true' }),
      h('div.ib-step-b',
        open ? h('button.ib-step-t', { type: 'button', onclick: open }, it.title) : h('p.ib-step-t', it.title),
        it.meta ? h('p.ib-step-meta', it.meta) : null,
        it.note ? h('p.ib-step-note', it.note) : null,
        (it.links || []).length ? h('p.ib-step-links', it.links.map(l => linkNode(l, app))) : null),
      h('div.ib-step-s', it.status ? K.status(it.status) : null, it.flag ? h('span.ib-flag', it.flag) : null));
  }));
}

/** Small inline counters under a section heading: [[value, label]] */
export const tally = items => h('p.ib-tally', items.filter(Boolean).map(([v, l]) => h('span', h('b.num', String(v)), ' ', l)));

/* ======================================================================================
   The register: Document control
   ====================================================================================== */

const MONTH = d => toDate(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export default {
  id: 'documents', title: 'Document control', css: ['world/css/intel-b.css'],
  async render(root, { id, query }, app) {
    const p = await loadProject();
    const [docs, tx, tr, tpls, vD, vTx, vR, vLb, vSd, vFd, vRg, vTp, vPp] = await Promise.all([
      rows('documents'), rows('transmittals'), rows('trackRecord'), rows('templates'),
      ...['d', 'tx', 'r', 'lb', 'sd', 'fd', 'rg', 'tp', 'pp'].map(recordView)]);
    root.classList.add('ib', 'ib-docs');

    const byStatus = s => docs.filter(d => d.status === s).length;
    const missing = docs.filter(d => d.status === 'Missing').sort((a, b) => String(b.dateISO).localeCompare(a.dateISO));
    const first = tr.map(t => t.dateISO).filter(Boolean).sort()[0];

    root.append(
      K.pageHead({ kicker: 'Design · Document control', title: 'Document control',
        lead: 'Every document received and issued on the project, every transmittal, the correspondence since the request for proposal, and the registers and forms the project runs on.',
        asOf: asOfLine(p, 'Official documents from project emails, links, zip files, the AICHT Drive folder and Teams') }),
      K.kpis([
        { label: 'Documents on record', value: docs.length, note: `${byStatus('Received')} received · ${byStatus('Issued')} issued · ${byStatus('Reference')} for reference` },
        { label: 'Transmittals', value: tx.length, note: `${tx.filter(t => t.status === 'Sent').length} issued · ${tx.filter(t => t.status !== 'Sent').length} draft, not issued` },
        { label: 'Correspondence log', value: tr.length, note: first ? `Dated events since ${fmtDate(first)}` : null },
        { label: 'Missing', value: missing.length, tone: missing.length ? 'alert' : null, note: missing[0] ? missing[0].title : 'Nothing marked missing', href: missing[0] ? app.href('intel/documents/' + missing[0].id) : null },
      ]),
      contents([['library', 'Library'], ['transmittals', 'Transmittals'], ['correspondence', 'Correspondence'], ['submitted', 'Submitted'], ['by-source', 'By source'], ['registers', 'Registers'], ['templates', 'Templates'], ['folders', 'Folders'], ['plans', 'Plans']]),
    );

    /* ---------- library: who sends what to whom, then every document ---------- */
    root.append(safe('Document library', () => {
      const holder = h('div.ib-lib');
      const cols = [
        { key: 'date', label: 'Date', cls: 'ib-c-k', sort: r => r.dateISO || '', render: r => h('span.nowrap', fmtDate(r.dateISO)), text: r => fmtDate(r.dateISO) },
        { key: 'title', label: 'Document', cls: 'ib-c-main', sort: r => r.title, render: r => [h('b.ib-cell-t', r.title), r.ref ? h('span.ib-cell-s', r.ref) : null], text: r => r.title + ' ' + r.ref },
        { key: 'flow', label: 'From → To', cls: 'ib-c-k', sort: r => r.fromCode + r.toCode, render: r => h('span.nowrap', `${PARTY[r.fromCode] || r.from} → ${PARTY[r.toCode] || r.to}`), text: r => `${PARTY[r.fromCode]} ${PARTY[r.toCode]}` },
        { key: 'source', label: 'Held in' },
        { key: 'status', label: 'Status', render: r => K.status(r.status) },
        { key: 'link', label: '', sort: false, render: r => K.out(r.link, linkWord(r.linkKind)) },
        { key: 'world', label: 'In the world', sort: false, render: r => worldLinks('documents:' + r.id, app, { label: null }) },
      ];
      const draw = (pick, label) => set(holder,
        label ? h('p.ib-pick', h('span', label), h('button.chip', { type: 'button', onclick: () => draw(null) }, 'Show every document')) : null,
        stack(K.table({ columns: cols, rows: pick ? docs.filter(pick) : docs, refOf: r => 'documents:' + r.id, app, search: 'Search documents, references, parties',
          filters: [
            { key: 'party', label: 'Party', options: PARTY_CODES.map(c => [c, PARTY[c]]), test: (r, v) => r.fromCode === v || r.toCode === v },
            { key: 'source', label: 'Held in', options: p?.enums?.documentSources || [...new Set(docs.map(d => d.source))], test: (r, v) => r.source === v },
          ],
          sort: { key: 'date', dir: -1 }, limit: pick ? 0 : 18 })));
      draw(null);
      return sec('library', 'Document library', 'Newest first. Select a cell of the flow to list what one party sent to another; a row opens the document with its connections.',
        flowMatrix(docs, (f, t, n) => { draw(d => d.fromCode === f && d.toCode === t, `${n} document${n === 1 ? '' : 's'} from ${PARTY[f]} to ${PARTY[t]}`); focusEl(holder); }),
        firstOf(viewBlocks(vD), 'text') ? h('p.small.ib-note', firstOf(viewBlocks(vD), 'text').text) : null,
        holder);
    }));

    /* ---------- transmittals ---------- */
    root.append(safe('Transmittals', () => {
      const note = firstOf(viewBlocks(vTx), 'text');
      return sec('transmittals', 'Transmittals', 'Everything GCC has issued, with recipient, method and status.',
        tally([[tx.filter(t => t.status === 'Sent').length, 'issued'], [tx.filter(t => t.toCode === 'S').length, 'to Studio Five'], [tx.filter(t => t.toCode === 'A').length, 'to AICHT'], [tx.filter(t => t.toCode === 'O').length, 'to the Operator'], [tx.filter(t => t.status !== 'Sent').length, 'draft, not issued']]),
        note ? h('p.blk-p.ib-note', note.text) : null,
        stack(K.table({ columns: [
          { key: 'date', label: 'Date', cls: 'ib-c-k', sort: r => r.dateISO || '', render: r => h('span.nowrap', fmtDate(r.dateISO)), text: r => fmtDate(r.dateISO) },
          { key: 'ref', label: 'Reference', cls: 'ib-c-k', render: r => h('span.ib-code', r.ref) },
          { key: 'description', label: 'Description', cls: 'ib-c-main' },
          { key: 'to', label: 'To', sort: r => r.toCode, render: r => PARTY[r.toCode] || r.to, text: r => PARTY[r.toCode] },
          { key: 'method', label: 'Method' },
          { key: 'status', label: 'Status', render: r => K.status(r.status) },
          { key: 'link', label: '', sort: false, render: r => (r.link ? K.out(r.link, linkWord(r.linkKind)) : h('span.small', 'Not found in Outlook')) },
        ], rows: tx, refOf: r => 'transmittals:' + r.id, app, search: 'Search transmittals',
        filters: [{ key: 'to', label: 'To', options: ['S', 'A', 'O'].map(c => [c, PARTY[c]]), test: (r, v) => r.toCode === v }],
        sort: { key: 'date', dir: -1 }, limit: 12 })));
    }));

    /* ---------- correspondence log ---------- */
    root.append(safe('Correspondence log', () => {
      const list = h('div.ib-tl-wrap');
      const draw = code => {
        const pick = tr.filter(t => !code || t.partyCode === code);
        const months = [...new Set(pick.map(t => t.dateISO.slice(0, 7)))];
        set(list, months.length ? months.map(m => h('section.ib-tl-m', h('h3.ib-tl-mh', MONTH(m + '-01')),
          h('ol.ib-tl', pick.filter(t => t.dateISO.startsWith(m)).map(t => h('li', { dataset: { id: t.id } },
            h('button.ib-tl-row', { type: 'button', onclick: () => openTrack(t, app) },
              h('span.ib-tl-d.num', fmtDate(t.dateISO, 'short')), h('span.ib-tl-p', PARTY[t.partyCode] || t.party), h('span.ib-tl-e', t.event), h('span.ib-tl-k', t.type)),
            t.link ? K.out(t.link, linkWord(t.linkKind)) : null))))) : h('p.small', 'Nothing on record for this party.'));
      };
      const chips = h('div.chips', { role: 'group', 'aria-label': 'Party' }, [['', 'All'], ...PARTY_CODES.filter(c => tr.some(t => t.partyCode === c)).map(c => [c, PARTY[c]])].map(([c, l]) => {
        const b = h('button.chip', { type: 'button', 'aria-pressed': String(!c), onclick: () => { [...chips.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(c); } }, l); return b; }));
      draw('');
      const lead = firstOf(viewBlocks(vR), 'text');
      return sec('correspondence', 'Correspondence log', lead ? lead.text : 'Dated project events, with who acted.', chips, list);
    }));

    /* ---------- submitted documents ---------- */
    root.append(safe('Submitted documents', () => {
      const bl = viewBlocks(vSd);
      return sec('submitted', 'Submitted documents', firstOf(bl, 'text')?.text, recordBlocks(bl.filter(b => b !== firstOf(bl, 'text')), app, 'ib-two-tables'));
    }));

    /* ---------- library by source ---------- */
    root.append(safe('By source', () => {
      const bl = viewBlocks(vLb);
      return sec('by-source', 'The library by source', firstOf(bl, 'text')?.text, sourceTiles(bl, app),
        h('div.ib-sub', h('h3.h4', 'Completeness check before the client presentation'), recordBlocks(pickAfter(bl, /^Completeness check/), app)));
    }));

    /* ---------- registers ---------- */
    root.append(safe('Registers', () => registers(viewBlocks(vRg), p, tpls, app)));

    /* ---------- templates and forms ---------- */
    root.append(safe('Templates and forms', () => {
      const lead = firstOf(viewBlocks(vTp), 'text')?.text || '';
      const intro = lead.split(/(?<=\.)\s+/).filter(x => !/^Open a form/i.test(x)).join(' ');
      const groups = [...new Set(tpls.map(t => t.group))];
      return sec('templates', 'Templates and forms', intro || null,
        h('p.small.ib-note', 'The forms can be filled in on screen and printed in the ', h('a.blk-link', { href: 'workspace.html', style: 'margin-left:0' }, 'document workspace'), ', under Templates.'),
        h('div.ib-tplgs', groups.map(g => { const list = tpls.filter(t => t.group === g);
          return h('div.ib-tplg', { style: '--n:' + Math.min(4, list.length) }, h('h3.ib-grp', h('span', g), h('b.num', String(list.length))),
            h('div.ib-tpls', list.map(t => h('button.ib-tpl', { type: 'button', dataset: { id: t.id }, onclick: () => openTemplate(t, app, viewBlocks(vRg)) },
              h('b.ib-tpl-c', t.id), h('span.ib-tpl-n', t.name), h('span.ib-tpl-p', t.purpose))))); })));
    }));

    /* ---------- folders and procedures ---------- */
    root.append(safe('Folders', () => { const bl = viewBlocks(vFd); return sec('folders', 'Project folders on SharePoint', firstOf(bl, 'text')?.text, recordBlocks(bl.slice(1), app, 'ib-two-tables')); }));
    root.append(safe('Plans and procedures', () => { const bl = viewBlocks(vPp); return sec('plans', 'Management plans and procedures', firstOf(bl, 'text')?.text, recordBlocks(bl.slice(1), app, 'ib-two-tables')); }));

    /* ---------- a record named in the route ---------- */
    if (id) {
      const tpl = tpls.find(t => t.id === id), t = tr.find(x => x.id === id);
      if (tpl) { focusEl(root.querySelector(`.ib-tpl[data-id="${CSS.escape(id)}"]`), { block: 'center' }); openTemplate(tpl, app, viewBlocks(vRg)); }
      else if (t) { focusEl(root.querySelector(`.ib-tl [data-id="${CSS.escape(id)}"]`), { block: 'center' }); openTrack(t, app); }
      else if (data.entity('documents:' + id)) { focusEl(root.querySelector('#ib-library')); app.openEntity('documents:' + id); }
      else if (data.entity('transmittals:' + id)) { focusEl(root.querySelector('#ib-transmittals')); app.openEntity('transmittals:' + id); }
      else app.toast('This record is not in the document register');
    } else focusSection(root, query);
  },
};

/** From × To: who sent what to whom. A cell lists those documents. */
function flowMatrix(docs, onPick) {
  const n = (f, t) => docs.filter(d => d.fromCode === f && d.toCode === t).length;
  const max = Math.max(1, ...PARTY_CODES.flatMap(f => PARTY_CODES.map(t => n(f, t))));
  const short = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator' };
  return h('figure.ib-flow', { 'aria-label': 'Documents by sender and recipient' },
    h('div.ib-flow-g', { role: 'table' },
      h('div.ib-flow-r.ib-flow-hd', { role: 'row' }, h('span.ib-flow-c', { role: 'columnheader' }, h('em', 'From'), ' / ', h('em', 'To')), PARTY_CODES.map(t => h('span.ib-flow-c.kicker', { role: 'columnheader' }, short[t])), h('span.ib-flow-c.kicker', { role: 'columnheader' }, 'Sent')),
      PARTY_CODES.map(f => h('div.ib-flow-r', { role: 'row' },
        h('span.ib-flow-c.ib-flow-rh', { role: 'rowheader' }, short[f]),
        PARTY_CODES.map(t => { const c = n(f, t);
          return h('span.ib-flow-c', { role: 'cell' }, c ? h('button.ib-flow-b', { type: 'button', onclick: () => onPick(f, t, c), 'aria-label': `${c} documents from ${PARTY[f]} to ${PARTY[t]}` },
            h('i', { style: '--s:' + Math.sqrt(c / max).toFixed(3) }), h('b.num', String(c))) : h('span.ib-flow-0', '–')); }),
        h('span.ib-flow-c.ib-flow-t.num', { role: 'cell' }, String(docs.filter(d => d.fromCode === f).length)))),
      h('div.ib-flow-r.ib-flow-ft', { role: 'row' }, h('span.ib-flow-c.kicker', { role: 'rowheader' }, 'Received'), PARTY_CODES.map(t => h('span.ib-flow-c.ib-flow-t.num', { role: 'cell' }, String(docs.filter(d => d.toCode === t).length))), h('span.ib-flow-c.ib-flow-t.num', { role: 'cell' }, String(docs.length)))),
    h('figcaption', h('span', 'Read across for the sender, down for the recipient. Select a figure to list those documents.')));
}

function openTrack(t, app) {
  openSheet(app, { ref: 'trackRecord:' + t.id, kicker: `Correspondence · ${fmtDate(t.dateISO)}`, title: t.event, status: null,
    fields: [['Date', fmtDate(t.dateISO)], ['Party that acted', PARTY[t.partyCode] || t.party], ['Type', t.type]],
    links: [t.link && { url: t.link, label: 'Source ' + linkWord(t.linkKind).toLowerCase(), kind: linkWord(t.linkKind) }] });
}

function openTemplate(t, app, rgBlocks) {
  const later = firstOf(pickAfter(rgBlocks, /later stages/i), 'table');
  const uses = (later?.rows || []).filter(r => r.some(c => cellLinks(c).some(l => l.template === t.id))).map(r => cellText(r[0]));
  openSheet(app, { ref: 'templates:' + t.id, kicker: `Template · ${t.id}`, title: t.name,
    fields: [['Code', t.id], ['Group', t.group], ['Purpose', t.purpose], ['Original form', t.formFile], ['Register it starts', uses.join(' · ')]],
    links: [t.formUrl && { url: t.formUrl, label: 'Original GCC form', kind: 'SharePoint' }] });
}

/** The project library, one tile per source (Operator by email, AICHT by email, Drive, site visit pack …). */
function sourceTiles(blocks, app) {
  const groups = []; let g = null, tile = null;
  for (const b of blocks) {
    if (b.type === 'heading' && (b.level || 3) <= 3) { if (/^Completeness/i.test(b.text)) break; g = { title: b.text, tiles: [] }; groups.push(g); tile = null; }
    else if (b.type === 'heading' && g) { tile = { title: b.text, sub: b.sub, count: b.count, lists: [], links: [] }; g.tiles.push(tile); }
    else if (tile && b.type === 'list') tile.lists.push(b);
    else if (tile && b.type === 'text' && (b.links || b.runs)) tile.links.push(b);
  }
  return groups.map(gr => h('div.ib-srcg', h('h3.ib-grp', h('span', gr.title), h('b.num', String(gr.tiles.length))),
    h('div.ib-srcs', gr.tiles.map(t => h('article.ib-src',
      h('header', h('span.kicker', t.sub || ''), h('h4', t.title), t.count ? h('b.num.ib-src-n', t.count) : null),
      t.lists.map(l => h('ul.bullets', (l.items || []).map(it => h('li', inline(it, app))))),
      t.links.length ? h('p.ib-src-l', t.links.map(l => inline(l, app))) : null)))));
}

/** Live registers (with their live counts where this site holds the rows) and the registers set up for later stages. */
function registers(bl, p, tpls, app) {
  const live = firstOf(pickAfter(bl, /^Live registers/i), 'kpis');
  const later = firstOf(pickAfter(bl, /later stages/i), 'table');
  const COUNT = { l: ['actions'], d: ['documents'], tx: ['transmittals'], su: ['submittals'], rf: ['rfis', 'meetings'], r: ['trackRecord'], ra: ['tenderCorrespondence'], fw: ['forwardingCheck'], dl: ['decisions'], rr: ['risks'], ri: ['issues'] };
  const count = k => { const cs = COUNT[k.view]; if (cs && p) return cs.reduce((a, c) => a + ((p.collections || p)[c] || []).length, 0); const m = /(\d+) entries/.exec(k.note || ''); return m ? +m[1] : null; };
  const sectionOf = k => String(k.note || '').split('\n')[0].split(' · ')[0];
  const liveRows = (live?.items || []).map(k => ({ ...k, n: count(k), section: sectionOf(k), route: VIEW_ROUTE[k.view] }));
  return sec('registers', 'Project registers', firstOf(bl, 'text')?.text,
    h('div.ib-regs', liveRows.map(r => h('a.ib-reg', { href: r.route ? app.href(r.route[0], r.route[1] ? { s: r.route[1] } : null) : null, onclick: e => {
      if (r.route && location.hash.split('?')[0] === app.href(r.route[0]) && r.route[1]) { const el = document.getElementById('ib-' + r.route[1]); if (el) { e.preventDefault(); focusEl(el); } } } },
      h('span.ib-reg-c', r.label), h('span.ib-reg-n', r.value), h('span.ib-reg-s', r.section), h('b.num.ib-reg-k', r.n == null ? '' : String(r.n)), h('span.ib-reg-st', K.status(r.status || ''))))),
    later ? h('div.ib-sub', h('h3.h4', 'Registers ready for later stages'), h('p.small', 'Set up with their template; each starts when its stage begins.'),
      stack(K.table({ columns: [
        { key: 'reg', label: 'Register', cls: 'ib-c-main', render: r => h('b.ib-cell-t', cellText(r[0])), text: r => cellText(r[0]), sort: r => cellText(r[0]) },
        { key: 'sec', label: 'Section', cls: 'ib-c-k', render: r => cellText(r[1]), text: r => cellText(r[1]), sort: r => cellText(r[1]) },
        { key: 'when', label: 'When it starts', render: r => cellText(r[2]), text: r => cellText(r[2]), sort: false },
        { key: 'tpl', label: 'Template', sort: false, render: r => { const l = cellLinks(r[3])[0]; return l?.template ? h('span.ib-code', l.template, ' · ', tpls.find(t => t.id === l.template)?.name || '') : cellText(r[3]); } },
      ], rows: later.rows, onRow: r => { const l = cellLinks(r[3])[0]; const t = l?.template && tpls.find(x => x.id === l.template); if (t) openTemplate(t, app, bl); else app.toast(`${cellText(r[0])} · template: ${cellText(r[3])}`); } }))) : null);
}
