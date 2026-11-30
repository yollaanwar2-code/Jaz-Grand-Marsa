// Generic content blocks. One renderer for (a) the narrative record generated from the workspace
// (world/data/record.json, see SCHEMA-RECORD.md) and (b) the "sheets" an area or a place carries
// (world/data/areas/*.json and scenes: unit schedules, operator briefs, building lists ...).
//
// Block types:
//   {type:'heading', level, text}            {type:'text', text}            {type:'note', text}
//   {type:'list', items:[text | {text, items}]}
//   {type:'facts', items:[{label, value, src}]}            (definition rows)
//   {type:'kpis', items:[{label, value, note}]}             (big numbers)
//   {type:'table', title?, head:[..], rows:[[cell,..]], src?}   cell = text | {text, status?, links?:[{label,href}], ref?}
//   {type:'figure', asset | src, caption}     (asset = registry id: gets its provenance badge)
//   {type:'records', title, refs:['rfis:JGM-SF-RFI-004', ...]}     (project records, clickable)
//   {type:'details', summary, blocks:[...]}  {type:'source', text}
import { h, img } from './dom.js';
import { data } from './data.js';
import { badge, credit } from './labels.js';
import { statusTone, DATA_REQUIRED } from './format.js';
import { entityRow } from './entity.js';

const cellNode = c => {
  if (c == null || c === '') return h('span.na', DATA_REQUIRED);
  if (typeof c !== 'object') return String(c);
  const kids = [];
  if (c.status) kids.push(h('span.status.wrap-ok.status--' + statusTone(c.status), c.status));
  if (c.text && c.text !== c.status && !c.linkOnly) kids.push(h(c.b ? 'b' : 'span', c.text));
  for (const l of c.links || []) if (l.href) kids.push(h('a.blk-link', { href: l.href, target: /^https?:/.test(l.href) ? '_blank' : null, rel: 'noopener' }, String(l.label || 'Open').replace(/\s*↗\s*$/, ''), ' ↗'));
  return kids.length ? kids : '';
};

export function renderBlock(b, app) {
  if (!b) return null;
  switch (b.type) {
    case 'heading': return h(b.level <= 2 ? 'h3.blk-h' : 'h4.blk-h4', b.text);
    case 'text': return h('p.blk-p', b.text);
    case 'note': return h('p.small.blk-note', b.text);
    case 'source': return h('p.src', b.text);
    case 'list': return h('ul.bullets', (b.items || []).map(it => (typeof it === 'string' ? h('li', it) : h('li', it.text, it.items ? h('ul.bullets', it.items.map(x => h('li', typeof x === 'string' ? x : x.text))) : null))));
    case 'facts': return h('dl.dl', (b.items || []).flatMap(f => [h('dt', f.label), h('dd', f.value == null || f.value === '' ? h('span.na', DATA_REQUIRED) : String(f.value), f.src ? h('div.src', f.src) : null)]));
    case 'kpis': return h('div.facts.blk-kpis', (b.items || []).map(k => h('div', h('b.num', k.value == null || k.value === '' ? h('span.na', DATA_REQUIRED) : String(k.value)), h('span.kicker', k.label), k.note ? h('span.small', k.note) : null)));
    case 'table': {
      const t = h('table.reg', b.head?.length ? h('thead', h('tr', b.head.map(x => h('th', x)))) : null,
        h('tbody', (b.rows || []).map(r => { const ref = r.find?.(c => c && typeof c === 'object' && c.ref)?.ref; return h('tr', ref && app ? { tabindex: '0', dataset: { ref }, onclick: () => app.openEntity(ref), onkeydown: e => { if (e.key === 'Enter') app.openEntity(ref); } } : null, r.map(c => h('td', cellNode(c)))); })));
      return h('div.blk-table', b.title ? h('h4.blk-h4', b.title) : null, h('div.reg-scroll', t), b.src ? h('p.src', b.src) : null);
    }
    case 'figure': {
      const a = b.asset && data.asset(b.asset);
      const src = a ? (a.srcset?.[1600] || a.src) : b.src;
      if (!src) return null;
      return h('figure.blk-fig', h('div', { style: { position: 'relative' } }, img(src, b.caption || a?.title || ''), a ? badge(a, { compact: true }) : null), h('figcaption', h('span', b.caption || a?.title || ''), a ? h('span', credit(a)) : null));
    }
    case 'records': {
      const rows = (b.refs || []).map(r => (app ? entityRow(r, app) : null)).filter(Boolean);
      return rows.length ? h('div', b.title ? h('h4.blk-h4', b.title) : null, h('div.rel', rows)) : null;
    }
    case 'details': return h('details.blk-details', h('summary', b.summary || 'More'), renderBlocks(b.blocks || [], app));
    default: return b.text ? h('p.blk-p', b.text) : null;
  }
}
/** Render a list of blocks into a container element (returned). */
export function renderBlocks(blocks, app, cls = 'blk') { return h('div.' + cls, (blocks || []).map(b => renderBlock(b, app))); }

/** Open a sheet ({id, label, kicker, title, blocks}) in the panel. */
export async function openSheet(sheet, app, context = '') {
  await data.project().catch(() => null);
  app.panel.open({ kicker: [context, sheet.kicker].filter(Boolean).join(' · '), title: sheet.title || sheet.label, wide: true, body: [renderBlocks(sheet.blocks, app)] });
}
