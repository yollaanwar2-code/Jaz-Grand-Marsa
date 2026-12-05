#!/usr/bin/env node
'use strict';
// build-world-record.js : the narrative record of the PM workspace, as generic blocks.
//
// Many facts of workspace.html are not in its data arrays but in the HTML its view functions
// build (project overview, MOM status, building services, tender, contract, cost notes ...).
// This script renders EVERY workspace view through tools/lib/workspace-vm.js, parses the HTML
// with a small tolerant tokenizer / tree builder (no dependencies) and writes
//
//   world/data/record.json        { generated, asOf, source, views:{ <key>:{ key, name, purpose, group, parties:{vs,gcc?,sf?}, variants? } } }
//   world/data/SCHEMA-RECORD.md   the block format, plus one line per view (name, purpose, group, block counts)
//
// Nothing is typed in here: every string in record.json is text, a link, a title/aria-label
// attribute, a form value or an image path that the workspace page itself renders. The only
// words this script adds are the "chart: " / "graphic: " prefix and the `source` of note blocks.
//
// How a view becomes blocks, in short:
//   - headings, paragraphs, lists, tables, <details>, figures map one to one;
//   - a group of small cards (label / value / note) becomes one `kpis` block;
//   - rows built from divs (board cards, checklist, timeline, Gantt rows) become a `table` with role "rows";
//   - bars and dots carry their value in a title attribute: those hover texts are kept, the geometry is not;
//   - buttons that only filter, select or scroll are dropped (their counters are kept);
//   - views that change with a selection on the page (zone, plan element, form) get one variant per choice.
//
//   node tools/build-world-record.js                      build both files, print a summary
//   node tools/build-world-record.js --verify             also print the quality report (blocks by type, text coverage)
//   node tools/build-world-record.js --compare <dir>      compare text length per view with <dir>/<key>[-gcc|-sf].txt
//   node tools/build-world-record.js --dump <dir>         also write each view as plain text (debugging aid)
//   node tools/build-world-record.js --no-write           do everything except writing the two files
//
// Run from the repo root. workspace.html is read only.

const fs = require('fs');
const path = require('path');
const { loadWorkspace } = require('./lib/workspace-vm');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'world', 'data');
const OUT_JSON = path.join(OUT_DIR, 'record.json');
const OUT_MD = path.join(OUT_DIR, 'SCHEMA-RECORD.md');

/* ======================================================================================
   1. Tolerant HTML tokenizer + tree builder
   ====================================================================================== */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style']);
const ENT = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•',
  rarr: '→', larr: '←', uarr: '↑', darr: '↓', harr: '↔', times: '×', divide: '÷', minus: '−', plusmn: '±', deg: '°', copy: '©',
  reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«',
  raquo: '»', lsaquo: '‹', rsaquo: '›', le: '≤', ge: '≥', ne: '≠', asymp: '≈', check: '✓', ensp: ' ', emsp: ' ',
  thinsp: ' ', zwnj: '‌', zwj: '‍', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', micro: 'µ',
  para: '¶', sect: '§', iexcl: '¡', iquest: '¿', shy: '­',
};
const ENT_NO_SEMI = new Set(['amp', 'lt', 'gt', 'quot', 'nbsp']);

function decodeEntities(s) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*)(;?)/g, (m, e, semi) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return m;
      try { return String.fromCodePoint(cp); } catch (_) { return m; }
    }
    if (Object.prototype.hasOwnProperty.call(ENT, e) && (semi || ENT_NO_SEMI.has(e))) return ENT[e];
    return m;
  });
}

// start tags that close an open <p>
const P_CLOSERS = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption', 'figure',
  'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul', 'summary']);
const SCOPE_STOP = new Set(['table', 'td', 'th', 'caption', 'button', 'svg', '#root']);
const FORMATTING = new Set(['a', 'b', 'i', 'em', 'strong', 'small', 'span', 'u', 's', 'code', 'label', 'font', 'sub', 'sup']);
const BLOCK_BARRIER = new Set(['td', 'th', 'tr', 'table', 'div', 'p', 'li', 'ul', 'ol', 'section', 'details', 'figure', 'header', 'nav', 'aside', 'button']);

function parseHTML(html) {
  const root = { type: 'el', tag: '#root', attrs: {}, children: [], parent: null, foreign: false };
  let cur = root;
  const n = html.length;
  let i = 0;

  const addText = raw => { if (raw) cur.children.push({ type: 'text', text: decodeEntities(raw), parent: cur }); };
  // close the nearest open <tag>, unless one of the stop tags is met first
  const closeIfOpen = (tag, stop) => {
    for (let x = cur; x && x !== root; x = x.parent) {
      if (x.tag === tag) { cur = x.parent; return true; }
      if (stop.has(x.tag)) return false;
    }
    return false;
  };
  const LIST_STOP = new Set(['ul', 'ol', 'table', 'td', 'th', 'button', '#root']);
  const DL_STOP = new Set(['dl', 'table', 'td', 'th', '#root']);
  const TABLE_STOP = new Set(['table', '#root']);
  const SELECT_STOP = new Set(['select', '#root']);

  const startTag = (tag, attrs, selfClose) => {
    const foreign = cur.foreign || cur.tag === 'svg';
    if (!foreign) {
      if (P_CLOSERS.has(tag)) closeIfOpen('p', SCOPE_STOP);
      if (tag === 'li') closeIfOpen('li', LIST_STOP);
      if (tag === 'dt' || tag === 'dd') { closeIfOpen('dt', DL_STOP); closeIfOpen('dd', DL_STOP); }
      if (tag === 'tr') closeIfOpen('tr', TABLE_STOP);
      if (tag === 'td' || tag === 'th') { closeIfOpen('td', new Set(['tr', 'table', '#root'])); closeIfOpen('th', new Set(['tr', 'table', '#root'])); }
      if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') for (const t of ['thead', 'tbody', 'tfoot']) closeIfOpen(t, TABLE_STOP);
      if (tag === 'option') closeIfOpen('option', SELECT_STOP);
      if (/^h[1-6]$/.test(tag) && /^h[1-6]$/.test(cur.tag)) cur = cur.parent;
    }
    const node = { type: 'el', tag, attrs, children: [], parent: cur, foreign: foreign && tag !== 'foreignobject' };
    cur.children.push(node);
    const isVoid = foreign ? selfClose : (VOID.has(tag) || (selfClose && tag === 'svg'));
    if (!isVoid) cur = node;
  };
  const endTag = tag => {
    for (let x = cur; x && x !== root; x = x.parent) {
      if (x.tag === tag) { cur = x.parent; return; }
      // a stray inline end tag must not close the block it sits in
      if (FORMATTING.has(tag) && BLOCK_BARRIER.has(x.tag)) return;
    }
  };

  const START = /<([a-zA-Z][^\s>\/]*)/y;
  const END = /<\/([a-zA-Z][^\s>\/]*)[^>]*>/y;
  const WS = /\s/;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { addText(html.slice(i)); break; }
    if (lt > i) addText(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
    const c1 = html[lt + 1];
    if (c1 === '!' || c1 === '?') { const e = html.indexOf('>', lt); i = e < 0 ? n : e + 1; continue; }
    if (c1 === '/') {
      END.lastIndex = lt; const m = END.exec(html);
      if (m) { endTag(m[1].toLowerCase()); i = END.lastIndex; continue; }
      addText('<'); i = lt + 1; continue;
    }
    START.lastIndex = lt; const m = START.exec(html);
    if (!m) { addText('<'); i = lt + 1; continue; }
    const tag = m[1].toLowerCase();
    let j = START.lastIndex; const attrs = {}; let selfClose = false;
    while (j < n) {
      while (j < n && WS.test(html[j])) j++;
      if (j >= n) break;
      if (html[j] === '>') { j++; break; }
      if (html[j] === '/') { if (html[j + 1] === '>') { selfClose = true; j += 2; break; } j++; continue; }
      let k = j; while (k < n && !/[\s=>]/.test(html[k]) && !(html[k] === '/' && html[k + 1] === '>')) k++;
      const name = html.slice(j, k).toLowerCase(); j = k;
      while (j < n && WS.test(html[j])) j++;
      let val = '';
      if (html[j] === '=') {
        j++; while (j < n && WS.test(html[j])) j++;
        const q = html[j];
        if (q === '"' || q === "'") { const e = html.indexOf(q, j + 1); val = html.slice(j + 1, e < 0 ? n : e); j = e < 0 ? n : e + 1; }
        else { let k2 = j; while (k2 < n && !/[\s>]/.test(html[k2])) k2++; val = html.slice(j, k2); j = k2; }
      }
      if (name && !(name in attrs)) attrs[name] = decodeEntities(val);
    }
    i = j;
    if (RAW_TEXT.has(tag)) { // skip the raw content
      const re = new RegExp('</' + tag + '\\s*>', 'i'); const rest = html.slice(i); const mm = re.exec(rest);
      i = mm ? i + mm.index + mm[0].length : n; continue;
    }
    startTag(tag, attrs, selfClose);
  }
  return root;
}

/* ======================================================================================
   2. Node helpers and classification
   ====================================================================================== */

const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'del', 'em', 'font', 'i', 'ins', 'kbd', 'mark', 'q', 's',
  'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'input', 'select', 'textarea']);
const DROP_TAGS = new Set(['script', 'style', 'template', 'noscript', 'input', 'select', 'textarea', 'option', 'datalist', 'canvas',
  'iframe', 'video', 'audio', 'hr', 'col', 'colgroup', 'link', 'meta', 'head']);
const HEAVY = new Set(['table', 'ul', 'ol', 'dl', 'details', 'figure', 'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote']);
// workspace classes that only style things and say nothing about the content
const NOISE_CLS = new Set(['sh3', 'nw', 'k', 'tx', 'on']);
// leaf blocks that the workspace styles as a heading of what follows (CSS: .la-h day, .tm month, .tl .grp group, .tpsec form section)
const CLASS_HEADING = { 'la-h': 4, tm: 4, grp: 4, tpsec: 4 };

const isEl = n => n && n.type === 'el';
const NON_TEXT_INPUT = new Set(['checkbox', 'radio', 'hidden', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color']);
// the value a form field shows when the page opens (templates are pre-filled with project names and numbers)
const fieldValue = el => el.tag === 'input' && !NON_TEXT_INPUT.has((el.attrs.type || 'text').toLowerCase()) ? norm(el.attrs.value || '') : el.tag === 'textarea' ? norm(rawText(el)) : '';
const classes = el => (el.attrs.class || '').split(/\s+/).filter(Boolean);
const hasCls = (el, c) => classes(el).includes(c);
const firstCls = el => classes(el).find(c => !NOISE_CLS.has(c)) || '';
const styleOf = el => el.attrs.style || '';
const norm = s => String(s == null ? '' : s).replace(/[\s ]+/g, ' ').trim();

function isIconSvg(el) { // small decorative svg (priority arrow, tile icon); a graphic carries text, titles or role=img
  if (el.tag !== 'svg') return false;
  if (hasCls(el, 'pri')) return true;
  if (el.attrs.role === 'img') return false;
  return !findAll(el, x => x.tag === 'text' || x.tag === 'title').length;
}
function findAll(el, pred, out) { out = out || []; for (const c of el.children) if (isEl(c)) { if (pred(c)) out.push(c); findAll(c, pred, out); } return out; }
function hasDesc(el, pred) { for (const c of el.children) if (isEl(c) && (pred(c) || hasDesc(c, pred))) return true; return false; }

function isControlButton(el) { // a button that only filters / selects / scrolls: a label and at most one counter
  if (el.tag !== 'button') return false;
  if (el._ctl !== undefined) return el._ctl;
  let withText = 0, block = false;
  for (const c of el.children) if (isEl(c)) { if (!INLINE.has(c.tag) && c.tag !== 'svg') block = true; if (norm(rawText(c))) withText++; }
  return (el._ctl = !block && withText <= 1);
}
function isDropped(el) {
  if (el._drop !== undefined) return el._drop;
  let r = false;
  if (fieldValue(el)) r = false;
  else if (DROP_TAGS.has(el.tag)) r = true;
  else if (hasCls(el, 'av')) r = true; // avatar initials; the party name always follows as text
  else if ('hidden' in el.attrs || /display\s*:\s*none/.test(styleOf(el))) r = true;
  else if (isControlButton(el)) r = true;
  else if (el.tag === 'title' && !el.foreign) r = true;
  return (el._drop = r);
}
function rawText(n) { if (n.type === 'text') return n.text; let s = ''; for (const c of n.children) s += rawText(c); return s; }
// text a reader sees (dropped nodes and graphics excluded; icon aria-labels included)
function visText(n) {
  if (n.type === 'text') return n.text;
  if (n._vt !== undefined) return n._vt;
  let s = '';
  if (isDropped(n)) s = '';
  else if (fieldValue(n)) s = fieldValue(n);
  else if (n.tag === 'svg') s = isIconSvg(n) && n.attrs['aria-label'] ? n.attrs['aria-label'] : '';
  else for (const c of n.children) s += visText(c);
  return (n._vt = s);
}
// an element that shows nothing readable: a bar, a dot, a swatch, a spacer
function isEmptyVisual(el) {
  if (el._ev !== undefined) return el._ev;
  let r = false;
if ((el.tag !== 'img' || !el.attrs.src) && el.tag !== 'svg' && el.tag !== 'br' && !norm(visText(el)) && !hasDesc(el, x => (x.tag === 'img' && x.attrs.src) || (x.tag === 'svg' && !isIconSvg(x)))) r = true;
  return (el._ev = r);
}
function isBlock(n) {
  if (!isEl(n)) return false;
  if (n._blk !== undefined) return n._blk;
  let r;
  if (isDropped(n) || n.tag === 'svg') r = false;
  else if (isEmptyVisual(n)) r = false;
  else if (!INLINE.has(n.tag)) r = true;
  else r = n.children.some(isBlock);
  return (n._blk = r);
}
// hover texts of a mark that shows no text itself (the bar may sit inside an empty wrapper)
function titlesIn(el, out) {
  out = out || [];
  if (el.attrs.title && norm(el.attrs.title)) out.push({ text: norm(el.attrs.title), cls: classes(el).join(' ') });
  for (const c of el.children) if (isEl(c) && !isDropped(c)) titlesIn(c, out);
  return out;
}
const isLeafBlock = el => isBlock(el) && !el.children.some(isBlock);

const HEX_TONE = {
  '#de350b': 'red', '#bf2600': 'red', '#ffebe6': 'red', '#ffd5d2': 'red', '#e5493a': 'red',
  '#1c5425': 'green', '#006644': 'green', '#008a17': 'green', '#e3fcef': 'green', '#00875a': 'green',
  '#fff0b3': 'amber', '#974f0c': 'amber', '#7a5a00': 'amber', '#ffab00': 'amber', '#ff8b00': 'amber', '#fff3d6': 'amber',
  '#deebff': 'blue', '#0747a6': 'blue',
  '#97a0af': 'grey', '#dfe1e6': 'grey', '#f4f5f7': 'grey', '#5e6c84': 'grey',
};
const styleProp = (el, prop) => { const m = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*([^;]+)', 'i').exec(styleOf(el)); return m ? m[1].trim() : ''; };
const isBoldStyle = el => /font-weight\s*:\s*(?:[6-9]00|bold)/.test(styleOf(el));
function isPill(el) {
  if (hasCls(el, 'loz')) return true;
  if (el.tag === 'small' && classes(el).some(c => /^[wgrn]$/.test(c))) return true; // .mepg small.w / .g / .n status chips
  const st = styleOf(el);
  return /border-radius/.test(st) && /background\s*:\s*#/.test(st) && /text-transform\s*:\s*uppercase/.test(st);
}
function toneOf(el) {
  const c = classes(el);
  if (c.includes('loz')) return c.includes('p') ? 'blue' : c.includes('w') ? 'amber' : c.includes('r') ? 'red' : (c.includes('d') || c.includes('g')) ? 'green' : 'grey';
  if (c.includes('pss')) return c.includes('d') ? 'green' : c.includes('a') ? 'amber' : 'grey';
  if (el.tag === 'small' && c.some(x => /^[wgrn]$/.test(x))) return c.includes('w') ? 'amber' : c.includes('g') ? 'green' : c.includes('r') ? 'red' : 'grey';
  if (c.includes('red')) return 'red';
  if (c.includes('grn')) return 'green';
  const bg = styleProp(el, 'background').toLowerCase().match(/#[0-9a-f]{6}/);
  if (bg && /border-radius/.test(styleOf(el)) && HEX_TONE[bg[0]]) return HEX_TONE[bg[0]];
  const col = styleProp(el, 'color').toLowerCase().match(/#[0-9a-f]{6}/);
  if (col && HEX_TONE[col[0]] && HEX_TONE[col[0]] !== 'grey') return HEX_TONE[col[0]];
  return '';
}
function swatchOf(el) { // an empty element that only shows a colour
  const m = /background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,8})\b/.exec(styleOf(el));
  return m ? m[1] : '';
}
function actionOf(el) {
  const m = /^\s*(pvOpen|zSel|mpSel|svSel)\('([^']*)'\)/.exec(el.attrs.onclick || '');
  return m ? { fn: m[1], arg: m[2] } : null;
}

/* ======================================================================================
   3. Inline serializer: nodes -> { text, runs, links, status, tone, ... }
   ====================================================================================== */

const NO_SPACE_BEFORE = /^[,.;:!?)\]}%'’”"…]/;
const NO_SPACE_AFTER = /[(\[{“‘"'\/]$/;

class Rich {
constructor() { this.segs = []; this.edge = false; this.titles = []; this.imgs = []; this.swatch = ''; this.actions = []; this.options = null; }
  last() { for (let i = this.segs.length - 1; i >= 0; i--) if (this.segs[i].t) return this.segs[i].t; return ''; }
  add(t, st) {
    t = t.replace(/[\s ]+/g, ' ');
    if (!t) return;
    const prev = this.last();
    if (t === ' ') { if (prev && !/[ \n]$/.test(prev)) this.segs.push({ t: ' ' }); this.edge = false; return; }
    // two pieces that touch only because the markup put no space between elements (the page separates them with CSS)
    if (this.edge && prev && !/[ \n]$/.test(prev) && t[0] !== ' ' && !NO_SPACE_BEFORE.test(t) && !NO_SPACE_AFTER.test(prev)) this.segs.push({ t: ' ' });
    this.edge = false;
    if (/[ \n]$/.test(prev) || !prev) t = t.replace(/^ /, '');
    if (!t) return;
    this.segs.push(Object.assign({ t }, st));
  }
  newline() { const prev = this.last(); if (prev && !/\n$/.test(prev)) { this.trimEnd(); this.segs.push({ t: '\n' }); } this.edge = false; }
  trimEnd() { while (this.segs.length) { const s = this.segs[this.segs.length - 1]; const t = s.t.replace(/ +$/, ''); if (t) { s.t = t; break; } this.segs.pop(); } }
  finish() {
    this.trimEnd();
    while (this.segs.length && !this.segs[this.segs.length - 1].t.trim()) this.segs.pop();
    while (this.segs.length && !this.segs[0].t.trim()) this.segs.shift();
    // merge neighbours with the same styling
const key = s => [s.b ? 1 : 0, s.href || '', s.view || '', s.template || '', s.pill ? 1 : 0, s.tone || '', s.title || '', s.icon ? 1 : 0, s.sm ? 1 : 0, s.id || 0, s.field ? 1 : 0].join('|');
    const segs = [];
    for (const s of this.segs) {
      const p = segs[segs.length - 1];
      if (p && key(p) === key(s)) p.t += s.t; else segs.push(Object.assign({}, s));
    }
    // whitespace between two styled runs belongs to neither
    const text = segs.map(s => s.t).join('');
    const res = { text };
    const links = [];
    for (const s of segs) if (s.href || s.view) { const l = { label: s.t.trim() }; if (s.href) l.href = s.href; if (s.view) l.view = s.view; if (s.template) l.template = s.template; links.push(l); }
    if (links.length) res.links = links;
    const pill = segs.find(s => s.pill);
    if (pill) { res.status = pill.t.trim(); if (pill.tone) res.tone = pill.tone; }
    const real = segs.filter(s => s.t.trim());
    const styled = s => s.b || s.href || s.view || s.pill || s.tone || s.title || s.icon || s.field;
    if (real.length === 1) {
      const s = real[0];
      if (s.b) res.b = true;
      if (s.tone && !res.tone) res.tone = s.tone;
      if (s.title && s.title !== text) res.title = s.title;
      if (links.length) res.linkOnly = true;
      if (s.field) res.field = true;
    } else if (real.some(styled)) {
      res.runs = segs.map(s => {
        const r = { text: s.t };
        if (s.b) r.b = true; if (s.href) r.href = s.href; if (s.view) r.view = s.view; if (s.template) r.template = s.template;
        if (s.pill) r.pill = true; if (s.tone) r.tone = s.tone; if (s.title && s.title !== s.t.trim()) r.title = s.title; if (s.icon) r.icon = true; if (s.field) r.field = true;
        return r;
      });
      if (real.every(s => s.href || s.view)) res.linkOnly = true;
    }
    if (this.titles.length) res.titles = this.titles;
    if (this.imgs.length) res.imgs = this.imgs;
    if (this.swatch) res.swatch = this.swatch;
    if (this.actions.length) res.action = this.actions[0];
    if (this.options) res.options = this.options.length === 1 ? this.options[0] : this.options;
    return res;
  }
}

let SEG_ID = 0;
function walkRich(node, st, R) {
  if (node.type === 'text') { R.add(node.text, st); return; }
  const tag = node.tag;
  if (tag === 'select') { const o = findAll(node, x => x.tag === 'option').map(x => norm(rawText(x))).filter(Boolean); if (o.length) R.options = (R.options || []).concat([o]); return; }
  if (isDropped(node)) return;
  if (fieldValue(node)) { R.edge = true; R.add(fieldValue(node), Object.assign({}, st, { field: true })); R.edge = true; return; }
  if (tag === 'svg') { if (isIconSvg(node) && node.attrs['aria-label']) { R.edge = true; R.add(node.attrs['aria-label'], Object.assign({}, st, { icon: true })); R.edge = true; } return; }
  if (tag === 'br') { R.newline(); return; }
  if (tag === 'img') { if (node.attrs.src) R.imgs.push(imgInfo(node)); return; }
  if (isEmptyVisual(node)) {
    const ts = titlesIn(node);
    if (ts.length) for (const t of ts) R.titles.push(t.text);
    else { const sw = swatchOf(node); if (sw && !R.swatch) R.swatch = sw; }
    return;
  }
  if (isBlock(node)) { // a block inside flowing content (a reference line in a cell, a paragraph in a list item)
    R.newline();
    const st2 = isBoldStyle(node) ? Object.assign({}, st, { b: true }) : st;
    for (const c of node.children) walkRich(c, st2, R);
    R.newline();
    return;
  }
  const s2 = Object.assign({}, st);
  if (tag === 'b' || tag === 'strong' || isBoldStyle(node)) s2.b = true;
  if (tag === 'a' && node.attrs.href) { s2.href = node.attrs.href; s2.id = ++SEG_ID; }
  if (node.attrs['data-v'] && tag !== 'button') { s2.view = node.attrs['data-v']; if (node.attrs['data-tpk']) s2.template = node.attrs['data-tpk']; s2.id = ++SEG_ID; }
  if (isPill(node)) { s2.pill = true; s2.tone = toneOf(node); s2.id = ++SEG_ID; }
  else { const t = toneOf(node); if (t) s2.tone = t; }
  if (node.attrs.title) s2.title = norm(node.attrs.title);
  if (tag === 'small') s2.sm = true;
  const act = actionOf(node); if (act) R.actions.push(act);
  R.edge = true;
  for (const c of node.children) walkRich(c, s2, R);
  R.edge = true;
}
function richOf(nodes, st) { const R = new Rich(); for (const n of nodes) walkRich(n, st || {}, R); return R.finish(); }

function imgInfo(el) {
  const o = { src: el.attrs.src || '' };
  if (el.attrs.alt) o.alt = norm(el.attrs.alt);
  const a = actionOf(el); if (a) o.action = a;
  return o;
}
// copy the optional rich fields onto a block / cell / item
function applyRich(target, r, opts) {
  opts = opts || {};
  if (r.links) target.links = r.links;
  if (r.linkOnly) target.linkOnly = true;
  if (r.status) target.status = r.status;
  if (r.tone) target.tone = r.tone;
  if (r.b) target.b = true;
  if (r.runs) target.runs = r.runs;
  if (r.title) target.title = r.title;
  if (r.titles && !target.title) target.title = r.titles.join('; ');
  if (r.swatch) target.swatch = r.swatch;
  if (r.action && !opts.noAction) target.action = r.action;
  if (r.imgs) target.imgs = r.imgs;
  if (r.field) target.field = true;
  if (r.options) target.options = r.options;
  return target;
}

/* ======================================================================================
   4. Blocks
   ====================================================================================== */

const isGlyph = t => !!t && !/[\p{L}\p{N}]/u.test(t); // an arrow, a dot, a tick: no letters, no digits
const sigKids = el => el.children.filter(c => c.type === 'text' ? norm(c.text) : (!isDropped(c) && (c.tag === 'svg' ? (isIconSvg(c) && c.attrs['aria-label']) : (!isEmptyVisual(c) || titlesIn(c).length || swatchOf(c)))));
const hasDirectText = el => el.children.some(c => c.type === 'text' && norm(c.text));

function roleOfPart(el, r) {
  if (isPill(el)) return 'status';
  const t = el.tag;
  if (t === 'b' || t === 'strong' || /^h[1-6]$/.test(t) || isBoldStyle(el) || (t === 'p' && hasCls(el, 't'))) return 'title';
  if (r && r.b) return 'title';
  if (t === 'small') return 'label';
  if (t === 'em') return 'index';
  if (t === 'i') return 'meta';
  if (t === 'a') return 'link';
  return 'text';
}
function mkPart(nodes, el, role) {
  const r = richOf(nodes);
  if (!r.text && !r.titles && !r.swatch) return null;
  const p = { role: role || (el ? roleOfPart(el, r) : 'text'), text: r.text, tag: el ? el.tag : '#text' };
  if (el) { const c = classes(el).filter(x => !NOISE_CLS.has(x)); if (c.length) p.cls = c.join(' '); p.c0 = classes(el)[0] || ''; }
  applyRich(p, r);
  delete p.b; delete p.linkOnly;
  if (isGlyph(p.text) && !p.links) p.role = 'glyph';
  return p;
}
// the separate pieces of a card, in reading order
function partsOf(el, out, card) {
  out = out || [];
  for (const c of el.children) {
    if (c.type === 'text') { if (norm(c.text)) { const p = mkPart([c], null, 'text'); if (p) out.push(p); } continue; }
    if (isDropped(c)) continue;
    if (c.tag === 'svg') { if (isIconSvg(c) && c.attrs['aria-label']) out.push({ role: 'icon', text: norm(c.attrs['aria-label']), tag: 'svg' }); continue; }
    if (c.tag === 'br') continue;
    if (isEmptyVisual(c)) {
      const ts = titlesIn(c);
      for (const t of ts) { const p = { role: 'datum', text: t.text, tag: c.tag }; if (t.cls) p.cls = t.cls; out.push(p); }
      if (!ts.length) { const sw = swatchOf(c); if (sw && card && !card.swatch && /^(i|span)$/.test(c.tag)) card.swatch = sw; }
      continue;
    }
    if (isBlock(c) && c.children.some(isBlock)) { partsOf(c, out, card); continue; } // a wrapper around blocks
    const kids = sigKids(c);
    const atomic = isPill(c) || c.tag === 'a' || /^h[1-6]$/.test(c.tag);
    if (!atomic && !hasDirectText(c) && kids.filter(isEl).length >= 2) { partsOf(c, out, card); continue; } // a wrapper around several pieces
if (!atomic && isBlock(c) && kids.filter(k => k.type === 'text').length === 1 && kids.length >= 2 && !kids.some(k => isEl(k) && (fieldValue(k) || k.tag === 'select' || k.tag === 'input'))) {
      // one sentence with chips before / after it (party, status pill, link): each is its own piece
      for (const k of kids) {
        if (k.type === 'text') { const p = mkPart([k], null, roleOfPart(c, null)); if (p) { const cc = classes(c).filter(x => !NOISE_CLS.has(x)); if (cc.length) p.cls = cc.join(' '); out.push(p); } }
        else if (k.tag === 'svg') out.push({ role: 'icon', text: norm(k.attrs['aria-label']), tag: 'svg' });
        else if (isEmptyVisual(k)) { for (const t of titlesIn(k)) out.push({ role: 'datum', text: t.text, tag: k.tag, cls: t.cls || undefined }); }
        else { const p = mkPart([k], k); if (p) out.push(p); }
      }
      continue;
    }
    const p = mkPart(isBlock(c) ? c.children : [c], c);
    if (p) out.push(p);
  }
  return out;
}

// A heading. `text` is the title itself; what the page puts around it goes to index / label / sub / count.
const SATELLITE = new Set(['span', 'small', 'em', 'i']);
function headingOf(el, level, extra) {
  const kids = sigKids(el);
  const lead = [], trail = []; let mid = kids.slice();
  if (kids.some(k => k.type === 'text')) {
    const sat = k => isEl(k) && SATELLITE.has(k.tag) && !k.attrs['data-v'];
    while (mid.length > 1 && sat(mid[0])) lead.push(mid.shift());
    while (mid.length > 1 && sat(mid[mid.length - 1])) trail.unshift(mid.pop());
  }
  const r = richOf(mid);
  const b = { type: 'heading', level, text: r.text };
  applyRich(b, r); delete b.b; delete b.linkOnly;
  const lt = lead.map(k => richOf([k]).text).filter(Boolean);
  if (lt.length) b.label = lt.join('\n');
  const subs = [];
  for (const k of trail) {
    const rk = richOf([k]); if (!rk.text) continue;
    if (/^\d+$/.test(rk.text) && !b.count) { b.count = rk.text; continue; }
    if (rk.status && !b.status) { b.status = rk.status; if (rk.tone) b.tone = rk.tone; }
    subs.push(rk.text);
  }
  if (subs.length) b.sub = subs.join('\n');
  const c = firstCls(el); if (c) b.cls = c;
  return Object.assign(b, extra || {});
}
// A heading built from the pieces of a card header (<header>, .la-h): title, ordinal, second line, counter
function headingFromParts(parts, level) {
  let ti = parts.findIndex(p => p.role === 'title');
  if (ti < 0) ti = parts.findIndex(p => p.role !== 'glyph' && p.text);
  if (ti < 0) return null;
  const title = parts[ti];
  const b = { type: 'heading', level, text: title.text };
  if (title.links) b.links = title.links;
  const before = parts.slice(0, ti), after = parts.slice(ti + 1);
  const glyph = parts.find(p => p.role === 'glyph'); if (glyph) b.icon = glyph.text;
  const labels = [];
  for (const p of before) { if (p.role === 'glyph' || !p.text) continue; if (p.text.length <= 3 && !b.index) b.index = p.text; else labels.push(p.text); }
  if (labels.length) b.label = labels.join('\n');
  const subs = [];
  for (const p of after) {
    if (p.role === 'glyph' || !p.text) continue;
    if (/^\d+$/.test(p.text) && !b.count) { b.count = p.text; continue; }
    if (p.role === 'status' && !b.status) { b.status = p.text; if (p.tone) b.tone = p.tone; }
    if (p.links) b.links = (b.links || []).concat(p.links);
    subs.push(p.text);
  }
  if (subs.length) b.sub = subs.join('\n');
  return b;
}
function slimPart(p) { const o = { role: p.role, text: p.text }; for (const k of ['cls', 'tone', 'status', 'links', 'title', 'swatch', 'runs']) if (p[k]) o[k] = p[k]; return o; }

function textBlock(r, el) {
  const b = { type: 'text', text: r.text };
  applyRich(b, r);
  if (el) { const c = firstCls(el); if (c) b.cls = c; }
  return b;
}

function listOf(el) {
  const b = { type: 'list', items: [] };
  if (el.tag === 'ol') b.ordered = true;
  const c = firstCls(el); if (c) b.cls = c;
  for (const li of el.children) {
    if (!isEl(li) || isDropped(li)) continue;
    if (li.tag !== 'li') { if (li.tag === 'ul' || li.tag === 'ol') { const sub = listOf(li); if (b.items.length && sub.items.length) { const last = b.items[b.items.length - 1]; const o = typeof last === 'string' ? { text: last } : last; o.items = (o.items || []).concat(sub.items); b.items[b.items.length - 1] = o; } } continue; }
    const item = liItem(li); if (item != null) b.items.push(item);
  }
  return b;
}
function liItem(li) {
  const nested = li.children.filter(c => isEl(c) && (c.tag === 'ul' || c.tag === 'ol'));
  const own = li.children.filter(c => !nested.includes(c));
  const r = richOf(own);
  const o = { text: r.text };
  applyRich(o, r); delete o.b;
  const fake = { children: own };
  if (!own.some(c => c.type === 'text' && norm(c.text)) && own.filter(c => isEl(c) && !isDropped(c)).length >= 2 && !own.some(isBlock)) {
    const card = {}; const parts = partsOf(fake, [], card);
    if (parts.length >= 2) o.parts = parts.map(slimPart);
    if (card.swatch) o.swatch = card.swatch;
  }
  const act = actionOf(li); if (act) o.action = act;
  const lc = classes(li).filter(x => !NOISE_CLS.has(x)); if (lc.length) o.cls = lc.join(' ');
  if (nested.length) { o.items = []; for (const n of nested) o.items.push(...listOf(n).items); }
  if (!o.text && !o.items && !o.imgs) return null;
  return Object.keys(o).length === 1 ? o.text : o;
}

function cellOf(td) {
  const r = richOf(td.children);
  const cell = { text: r.text };
  applyRich(cell, r, { noAction: true });
  if (td.tag === 'th') cell.header = true;
  const cs = parseInt(td.attrs.colspan, 10); if (cs > 1) cell.colspan = cs;
  const rs = parseInt(td.attrs.rowspan, 10); if (rs > 1) cell.rowspan = rs;
  const own = norm(td.attrs.title || ''); if (own && own !== cell.text) cell.title = own;
  const c = classes(td).filter(x => !NOISE_CLS.has(x)); if (c.length) cell.cls = c.join(' ');
  if (!cell.tone) { const t = toneOf(td); if (t) cell.tone = t; }
  return cell;
}
function tableOf(el) {
  const rowsOf = (node, section, acc) => {
    for (const c of node.children) {
      if (!isEl(c)) continue;
      if (c.tag === 'tr') acc.push({ tr: c, section });
      else if (c.tag === 'thead' || c.tag === 'tbody' || c.tag === 'tfoot') rowsOf(c, c.tag, acc);
    }
    return acc;
  };
  const all = rowsOf(el, 'tbody', []);
  const cellsOf = tr => tr.children.filter(c => isEl(c) && (c.tag === 'td' || c.tag === 'th'));
  let headRows = all.filter(x => x.section === 'thead');
  let body = all.filter(x => x.section !== 'thead');
  if (!headRows.length && body.length > 1 && cellsOf(body[0].tr).length && cellsOf(body[0].tr).every(c => c.tag === 'th')) { headRows = [body[0]]; body = body.slice(1); }
  const b = { type: 'table', head: [], rows: [] };
  if (headRows.length) {
    const hs = headRows.map(x => cellsOf(x.tr).map(c => richOf(c.children).text));
    b.head = hs[hs.length - 1];
    if (hs.length > 1) b.headRows = hs;
  }
  for (const x of body) {
const rowBold = isBoldStyle(x.tr);
    const cells = cellsOf(x.tr).map(c => { const cell = cellOf(c); if (x.section !== 'thead' && c.tag === 'th') cell.header = true; else delete cell.header; if (rowBold && cell.text && !cell.runs) cell.b = true; return cell; });
    if (cells.length) b.rows.push(cells);
  }
const ids = body.filter(x => cellsOf(x.tr).length).map(x => x.tr.attrs['data-id'] || ''); if (ids.some(Boolean)) b.rowIds = ids;
  const cap = el.children.find(c => isEl(c) && c.tag === 'caption'); if (cap) b.caption = richOf(cap.children).text;
  const c = firstCls(el); if (c) b.cls = c;
  return b;
}

function detailsOf(el, ctx) {
  const sum = el.children.find(c => isEl(c) && c.tag === 'summary');
  const b = { type: 'details', summary: sum ? richOf(sum.children).text : '' };
  if ('open' in el.attrs) b.open = true;
  const c = firstCls(el); if (c) b.cls = c;
  b.blocks = convertChildren({ children: el.children.filter(x => x !== sum), attrs: {}, tag: 'div' }, ctx);
  return b;
}

function svgLabels(svg) {
  const out = [];
  const walk = n => { for (const c of n.children) if (isEl(c)) { if (c.tag === 'title' || c.tag === 'text') { const t = norm(rawText(c)); if (t && out[out.length - 1] !== t) out.push(t); } else walk(c); } };
  walk(svg);
  return out;
}
function svgNote(svg, ctx) {
  const label = norm(svg.attrs['aria-label'] || '');
  const plan = hasCls(svg, 'geov') || hasCls(svg, 'mpsvg');
  const b = { type: 'note', role: plan ? 'graphic' : 'chart', text: (plan ? 'graphic: ' : 'chart: ') + (label || 'unlabelled drawing') };
  const labels = svgLabels(svg);
  if (labels.length) b.labels = labels;
  const src = chartSource(ctx, label); if (src) b.source = src;
  return b;
}
function figureOf(el, ctx) {
  const imgs = findAll(el, x => x.tag === 'img' && x.attrs.src);
  const cap = findAll(el, x => x.tag === 'figcaption')[0];
  const caption = cap ? richOf(cap.children) : { text: '' };
  const svgs = findAll(el, x => x.tag === 'svg' && !isIconSvg(x));
  const out = [];
  const base = () => { const o = {}; const c = firstCls(el); if (c) o.cls = c; return o; };
  if (!imgs.length) {
    for (const s of svgs) out.push(svgNote(s, ctx));
    if (caption.text) out.push(textBlock(caption, cap));
    return out;
  }
  imgs.forEach((im, idx) => {
    const info = imgInfo(im);
    const b = Object.assign({ type: 'figure', src: info.src, caption: idx === 0 ? caption.text : '' }, base());
    if (info.alt) b.alt = info.alt;
    if (info.action) b.action = info.action;
    if (idx === 0 && caption.links) b.links = caption.links;
    if (idx === 0 && svgs.length) { const labels = [].concat(...svgs.map(svgLabels)); if (labels.length) b.labels = labels; const al = norm(svgs[0].attrs['aria-label'] || ''); if (al) b.overlay = al; }
    checkAsset(b, ctx);
    out.push(b);
  });
  return out;
}
function checkAsset(b, ctx) {
  if (!b.src || /^(?:[a-z]+:)?\/\//i.test(b.src) || /^data:/.test(b.src)) return;
  const p = path.join(ROOT, decodeURIComponent(b.src.split(/[?#]/)[0]));
  if (!fs.existsSync(p)) { b.missing = true; if (ctx && ctx.stats) ctx.stats.missing.push(b.src); }
}

// a strip of cards: .stats (value over a label), built by hand in several views
function statsOf(el, ctx) {
  const items = [];
  for (const c of el.children) {
    if (!isEl(c) || isDropped(c)) continue;
    if (!norm(visText(c))) continue;
    const card = { parts: partsOf(c, [], {}), el: c };
    items.push(cardItem(card, true));
  }
  return { type: 'kpis', cls: firstCls(el) || 'stats', items };
}

// which pieces make the value / label / note of a card
function cardItem(card, forceKpi) {
  const parts = card.parts;
  const textual = parts.filter(p => p.text && p.role !== 'glyph');
  let m = textual.findIndex(p => p.role === 'title');
  if (m < 0) m = 0;
  const main = textual[m] || { text: '' };
  const before = textual.slice(0, m), after = textual.slice(m + 1);
  const item = { label: '', value: main.text, note: '' };
if (before.length) { item.label = before.map(p => p.text).join('\n'); item.note = after.map(p => p.text).join('\n'); }
  else if (after.length) { item.label = after[0].text; item.note = after.slice(1).map(p => p.text).join('\n'); }
  const pill = parts.find(p => p.role === 'status');
  if (pill) { item.status = pill.text; if (pill.tone) item.tone = pill.tone; }
  const links = [].concat(...parts.map(p => p.links || []));
  if (links.length) item.links = links;
  if (textual.length > 3 || before.length > 1 || parts.some(p => p.role === 'datum' || p.role === 'icon')) item.parts = parts.map(slimPart);
  decorateCard(item, card);
  return item;
}
function decorateCard(item, card) {
  const el = card.el;
  if (!el) return item;
  const c = classes(el).filter(x => !NOISE_CLS.has(x) && !['hmc', 'st', 'cd', 'tcard', 'hmt', 'rw', 'te', 'li', 'pnr', 'pnm', 'f'].includes(x));
  if (c.length) item.cls = c.join(' ');
  if (!item.tone) { const t = toneOf(el); if (t) item.tone = t; }
  if (el.tag === 'a' && el.attrs.href) item.href = el.attrs.href;
  if (el.attrs['data-v']) item.view = el.attrs['data-v'];
  if (el.attrs['data-h'] !== undefined && card.ctx && card.ctx.heads && card.ctx.heads[+el.attrs['data-h']]) { const h = card.ctx.heads[+el.attrs['data-h']]; item.group = h[0]; if (!item.view) item.view = h[1][0]; }
  if (el.attrs['data-tpk']) { item.template = el.attrs['data-tpk']; item.view = item.view || 'tp'; }
  if (el.attrs['data-id']) item.id = el.attrs['data-id'];
  const act = actionOf(el); if (act) item.action = act;
  if (card.swatch) item.swatch = card.swatch;
  const t = norm(el.attrs.title || ''); if (t && !card.parts.some(p => t.indexOf(p.text) === 0 || p.text === t) && t !== norm(visText(el))) item.title = t;
  return item;
}
function partCell(p) {
  const cell = { text: p.text };
  for (const k of ['links', 'tone', 'title', 'runs', 'cls']) if (p[k]) cell[k] = p[k];
  if (p.role === 'status') cell.status = p.text; else if (p.status) cell.status = p.status;
  if (p.role === 'datum') cell.fromTitle = true;
  if (p.role === 'icon') cell.icon = true;
  if (p.role === 'title') cell.b = true;
  return cell;
}

function cardKind(el) {
  const blockKids = el.children.filter(isBlock);
  if (!blockKids.length) {
    const sig = sigKids(el);
    if (!sig.length) return 'empty';
    if (hasDirectText(el)) return 'flow';
    const parts = partsOf(el, [], {});
    if (parts.length <= 1) return 'flow';
    if (parts.every(p => p.tag === 'a')) return 'flow';
// the same element repeated: a row of chips, a legend, an axis (two bare spans are not enough to call it that)
    if (parts.every(p => p.tag === parts[0].tag && (p.c0 || '') === (parts[0].c0 || '') && p.role !== 'datum') && (parts.length >= 3 || parts.every(p => p.swatch || p.tone || p.role === 'status'))) return 'chips';
    return 'card';
  }
  if (hasDesc(el, x => HEAVY.has(x.tag) || (x.tag === 'svg' && !isIconSvg(x)))) return 'container';
  if (!blockKids.every(k => !k.children.some(isBlock))) return 'container';
  if (blockKids.filter(k => k.tag === 'p').length >= 2) return 'container'; // paragraphs are prose, not the pieces of a card
  // several leaf children that are each a card of the same shape: this is a strip of cards, not one card
  const sigs = {};
  for (const k of blockKids) {
    if (hasDirectText(k)) continue;
    const ps = partsOf(k, [], {});
    if (ps.length < 2) continue;
    const s = k.tag + ':' + ps.map(p => p.tag).join(',');
    sigs[s] = (sigs[s] || 0) + 1;
  }
  if (Object.values(sigs).some(v => v >= 2)) return 'container';
  const parts = partsOf(el, [], {});
  if (parts.filter(p => p.role === 'datum').length >= 3 || parts.length > 12) return 'chart';
  if (parts.length <= 1) return blockKids.length === 1 && !el.children.some(c => !isBlock(c) && (c.type === 'text' ? norm(c.text) : !isDropped(c) && !isEmptyVisual(c))) ? 'container' : 'flow';
  return 'card';
}

function chartSource(ctx, hint) {
  if (!ctx || !ctx.key) return '';
  const h = (hint || '') + ' ' + (ctx.lastHeading || '');
  const k = ctx.key;
  if (k === 'ce') {
    if (/cash flow|Cumulative/i.test(h)) return 'workspace const CF';
    if (/Resort MEP/i.test(h)) return 'workspace const CK';
    if (/Budget composition|Base cost by element/i.test(h)) return 'figures written in costChartsT() of workspace.html (kept in this block)';
  }
  if ((k === 'pg' || k === 'p6') && /Programme diagram/i.test(h)) return 'workspace const GPH';
  if (k === 'pn' && /programme/i.test(h)) return 'workspace const GPH.gcc';
  return '';
}

function convertBlock(el, ctx) {
  const t = el.tag;
  if (/^h[1-6]$/.test(t)) { const h = headingOf(el, +t[1]); ctx.lastHeading = h.text; return [h]; }
  if (t === 'ul' || t === 'ol') return [listOf(el)];
  if (t === 'table') return [tableOf(el)];
  if (t === 'details') return [detailsOf(el, ctx)];
  if (t === 'figure') return figureOf(el, ctx);
  if (t === 'img') { if (!el.attrs.src) return []; const info = imgInfo(el); const b = { type: 'figure', src: info.src, caption: '' }; if (info.alt) b.alt = info.alt; if (info.action) b.action = info.action; checkAsset(b, ctx); return [b]; }
  if (t === 'p' || t === 'figcaption' || t === 'summary' || t === 'blockquote' || t === 'pre' || t === 'dt' || t === 'dd' || t === 'caption') {
    if (el.children.some(isBlock)) return withCls(convertChildren(el, ctx), el);
    const r = richOf(el.children);
    if (!r.text && !r.imgs) return [];
    return [textBlock(r, el)];
  }
  if (t === 'header') return headerOf(el, ctx);
  if (hasCls(el, 'stats')) return [statsOf(el, ctx)];
  const hl = classes(el).map(c => CLASS_HEADING[c]).find(Boolean);
  if (hl && isLeafBlock(el)) {
    const parts = partsOf(el, [], {});
    const h = (!hasDirectText(el) && parts.length > 1 && headingFromParts(parts, hl)) || headingOf(el, hl);
    const c = firstCls(el); if (c) h.cls = c;
    ctx.lastHeading = h.text;
    return [h];
  }
  const kind = cardKind(el);
  if (kind === 'empty') return [];
  if (kind === 'flow') return [flowBlock(el)];
  if (kind === 'chips') return [chipsList(el)];
if (kind === 'card') return [{ type: '_card', parts: partsOf(el, [], el._card = {}), el, swatch: el._card.swatch, ctx }];
  if (kind === 'chart') return chartOf(el, ctx);
  return withCls(convertChildren(el, ctx), el);
}

function flowBlock(el) {
  const kids = el.children.some(isBlock) ? el.children : el.children;
  const r = richOf(kids);
  // a short bold upper-case line is how the page writes a small group heading
  const st = styleOf(el);
  if (isBoldStyle(el) && /text-transform\s*:\s*uppercase/.test(st) && r.text.length <= 90) return { type: 'heading', level: 4, text: r.text };
  const b = textBlock(r, el);
  if (isBoldStyle(el) && !b.runs) b.b = true;
  // "<small>Where it stands now</small>Tender documents ..." : a label, then the sentence
  const sig = sigKids(el);
  if (sig.length > 1 && isEl(sig[0]) && sig[0].tag === 'small' && !isPill(sig[0])) {
    const lab = richOf([sig[0]]).text; const rest = richOf(sig.slice(1));
    if (lab && rest.text) { b.label = lab; b.body = rest.text; }
  }
  const act = actionOf(el); if (act) b.action = act;
  if (el.tag === 'a' && el.attrs.href) { b.links = (b.links || []).concat([{ label: r.text, href: el.attrs.href }]); }
  if (el.attrs['data-v']) b.links = (b.links || []).concat([{ label: r.text, view: el.attrs['data-v'] }]);
  return b;
}
function chipsList(el) {
  const card = {}; const parts = partsOf(el, [], card);
  const items = parts.map(p => { const o = { text: p.text }; if (p.tone) o.tone = p.tone; for (const k of ['links', 'swatch', 'title']) if (p[k]) o[k] = p[k]; return Object.keys(o).length === 1 ? o.text : o; });
  const b = { type: 'list', role: items.every(i => typeof i === 'object' && i.swatch) ? 'legend' : items.some(i => typeof i === 'object' && i.tone) ? 'chips' : 'labels', items };
  const c = firstCls(el); if (c) b.cls = c;
  return b;
}
function chartOf(el, ctx) {
  const parts = partsOf(el, [], {});
  const items = parts.filter(p => p.role === 'datum').map(p => p.text);
  const labels = parts.filter(p => p.role !== 'datum' && p.text).map(p => p.text);
  const out = [];
  if (items.length) {
    const note = { type: 'note', role: 'chart', text: 'chart: ' + (ctx.lastHeading || 'values read from the marks of the chart (title attributes)') };
    const src = chartSource(ctx, ''); if (src) note.source = src;
    out.push(note);
    const b = { type: 'list', role: 'chart', items };
    if (labels.length) b.labels = labels;
    out.push(b);
  } else if (labels.length) out.push({ type: 'list', role: 'labels', items: labels });
  return out;
}

// <header> of a card section: a title, with an ordinal before it and a second line / a counter after it
function headerOf(el, ctx) {
  const hEl = findAll(el, x => /^h[1-6]$/.test(x.tag))[0];
  const parts = partsOf(el, [], {});
  if (!parts.some(p => p.role === 'title')) return withCls(convertChildren(el, ctx), el);
  // a value with its own caption inside the header ("33%" + "of stages done") is a KPI of that section
  const ti = parts.findIndex(p => p.role === 'title');
  const extra = [];
  for (let i = ti + 1; i < parts.length; i++) if (parts[i].role === 'title' && parts[i + 1] && parts[i + 1].role !== 'title') { extra.push({ label: parts[i + 1].text, value: parts[i].text, note: '' }); parts.splice(i, 2); i--; }
  const b = headingFromParts(parts, hEl ? +hEl.tag[1] : 4);
  b.cls = 'header';
  ctx.lastHeading = b.text;
  return extra.length ? [b, { type: 'kpis', cls: 'header', items: extra }] : [b];
}

function withCls(blocks, el) {
  const c = firstCls(el);
  if (c && blocks.length === 1 && !blocks[0].cls && blocks[0].type !== '_card') blocks[0].cls = c;
  else if (c) for (const b of blocks) if (b.type === '_card' && !b.groupCls) b.groupCls = c;
  return blocks;
}

function chipOf(btn) { // a filter chip: its label, and the counter it shows
  const small = btn.children.find(c => isEl(c) && c.tag === 'small');
  const label = norm(btn.children.filter(c => c !== small).map(rawText).join(' '));
  const value = small ? norm(rawText(small)) : '';
  if (!label) return null;
  const o = { label, value, note: '' };
  if (btn.attrs['aria-pressed'] === 'true') o.active = true;
  return o;
}

function convertChildren(el, ctx) {
  const out = [];
  let run = [], chips = [];
  const flushRun = () => {
    if (!run.length) return;
    const nodes = run; run = [];
    const r = richOf(nodes);
    if (!r.text) { if (r.titles) for (const t of r.titles) out.push({ type: '_datum', text: t }); return; }
    if (isGlyph(r.text) && !r.links) return; // a separator arrow between cards
    const b = textBlock(r);
    const els = nodes.filter(isEl);
    if (els.length === 1 && !nodes.some(x => x.type === 'text' && norm(x.text))) {
      const e = els[0];
      if (e.tag === 'small') b.role = 'label';
      if ((e.tag === 'em' || hasCls(e, 'gsn')) && r.text.length <= 3) b._index = true;
      const c = firstCls(e); if (c) b.cls = c;
    }
    out.push(b);
  };
  const flushChips = () => {
    if (!chips.length) return;
    const cs = chips; chips = [];
    if (cs.some(c => c.value !== '')) out.push({ type: 'kpis', role: 'filter-counts', items: cs });
  };
  for (const ch of el.children) {
    if (ch.type === 'text') { if (norm(ch.text) || run.length) run.push(ch); continue; }
    if (ch.tag === 'button' && isControlButton(ch)) { const c = chipOf(ch); if (c) chips.push(c); continue; }
    if (isDropped(ch)) continue;
    if (ch.tag === 'svg') {
      if (isIconSvg(ch)) { if (ch.attrs['aria-label']) run.push(ch); }
      else { flushRun(); flushChips(); out.push(svgNote(ch, ctx)); }
      continue;
    }
    if (!isBlock(ch)) {
if (isEmptyVisual(ch)) {
        const ts = titlesIn(ch); if (ts.length) { flushRun(); for (const t of ts) out.push({ type: '_datum', text: t.text }); }
        // a bar that holds only filter buttons: keep their counters
        for (const btn of findAll(ch, x => x.tag === 'button' && isControlButton(x))) { const c = chipOf(btn); if (c) chips.push(c); }
        continue;
      }
      run.push(ch); continue;
    }
    flushRun(); flushChips();
    for (const b of convertBlock(ch, ctx)) out.push(b);
  }
  flushRun(); flushChips();
  return finalize(out, el, ctx);
}

function finalize(blocks, el, ctx) {
  let out = [];
  // 1. runs of cards -> one strip (kpis) or one table of rows
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type !== '_card') { out.push(b); continue; }
    const group = [b];
    while (blocks[i + 1] && blocks[i + 1].type === '_card') group.push(blocks[++i]);
    out.push(...cardGroup(group, el));
  }
  // 2. loose chart marks -> one list
  const dat = out.filter(b => b.type === '_datum');
  if (dat.length) {
    const others = out.filter(b => b.type !== '_datum');
    if (dat.length >= 2 && others.every(b => b.type === 'text' && !b.links && b.text.length <= 40)) {
      const note = { type: 'note', role: 'chart', text: 'chart: ' + (ctx.lastHeading || 'values read from the marks of the chart (title attributes)') };
      const src = chartSource(ctx, ''); if (src) note.source = src;
      const list = { type: 'list', role: 'chart', items: dat.map(d => d.text) };
      if (others.length) list.labels = others.map(o => o.text);
      out = [note, list];
    } else out = out.map(b => b.type === '_datum' ? { type: 'text', role: 'title-attr', text: b.text } : b);
  }
  // 3. "01" in front of a heading is the ordinal of that heading
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i]._index && out[i + 1].type === 'heading') { out[i + 1].index = out[i].text; out.splice(i, 1); i--; }
  }
  for (const b of out) delete b._index;
  return out;
}

function cardGroup(group, el) {
  const groupCls = group[0].groupCls || (el && el.attrs ? firstCls(el) : '');
  const textualOf = c => c.parts.filter(p => p.text && p.role !== 'glyph');
  const isAction = group.some(c => c.el.attrs['data-id']);
  const rowsTable = () => {
    const b = { type: 'table', head: [], role: 'rows', rows: group.map(c => c.parts.filter(p => p.role !== 'glyph').map(partCell)) };
    const k = groupCls || firstCls(group[0].el); if (k) b.cls = k;
    const ids = group.map(c => c.el.attrs['data-id'] || ''); if (ids.some(Boolean)) b.rowIds = ids;
    const rc = group.map(c => classes(c.el).filter(x => !NOISE_CLS.has(x) && x !== k).join(' ')); if (rc.some(Boolean)) b.rowCls = rc;
    return [b];
  };
const strip = () => { const b = { type: 'kpis', items: group.map(c => cardItem(c)) }; const k = group.length === 1 ? (firstCls(group[0].el) || groupCls) : (groupCls || firstCls(group[0].el)); if (k) b.cls = k; return [b]; };
  if (group.length === 1) {
    const c = group[0];
    const textual = textualOf(c);
    const hasTitle = c.parts.some(p => p.role === 'title');
    if (isAction) return rowsTable();
    if (c.parts.some(p => p.role === 'label') && hasTitle) return strip();
    if (hasTitle && textual.length >= 3 && (c.el.tag === 'a' || c.el.tag === 'button')) return strip();
if (textual.length <= 2 || (hasTitle && textual.length <= 3)) { // one loose line: keep it as text, the pieces stay available as parts
      const r = richOf(c.el.children);
      const b = textBlock(r, c.el);
      b.parts = c.parts.map(slimPart);
      const item = decorateCard({}, c); for (const k of ['href', 'view', 'template', 'action', 'title']) if (item[k]) b[k] = item[k];
      if (b.href) b.links = (b.links || []).concat([{ label: r.text, href: b.href }]);
      return [b];
    }
    if (textual.every(p => p.tag === textual[0].tag && !p.links && p.role !== 'status' && p.role !== 'datum')) {
      const b = { type: 'list', role: 'labels', items: textual.map(p => p.text) }; const k = firstCls(c.el); if (k) b.cls = k; return [b];
    }
    return rowsTable();
  }
  // cards (a few pieces, one of them emphasised) or rows (action items, or long rows of pieces)
  const emph = group.filter(c => c.parts.some(p => p.role === 'title' || p.role === 'label')).length;
  const sizes = group.map(c => textualOf(c).length).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  if (!isAction && emph >= group.length / 2 && median <= 4) return strip();
  return rowsTable();
}

// what a reader sees on the page, piece by piece (for the coverage check); text inside dropped controls is counted apart
function sourcePieces(n, out, stats) {
  if (n.type === 'text') { const t = norm(n.text); if (t) out.push(t); return out; }
  if (isDropped(n)) { stats.dropped += norm(rawText(n)).length; return out; }
  if (fieldValue(n)) { out.push(fieldValue(n)); return out; }
  if (n.tag === 'svg') { if (isIconSvg(n) && n.attrs['aria-label']) out.push(norm(n.attrs['aria-label'])); return out; }
  for (const c of n.children) sourcePieces(c, out, stats);
  return out;
}
function htmlToBlocks(html, ctx) {
  const root = parseHTML(html);
  ctx.stats.sourceText = sourcePieces(root, [], ctx.stats).join(' ');
  return convertChildren(root, ctx);
}

/* ======================================================================================
   5. Text of blocks (for verification and the plain-text dump)
   ====================================================================================== */

function blockText(b, out) {
  out = out || [];
  const push = s => { if (s) out.push(s); };
  switch (b.type) {
    case 'heading': push(b.index); push(b.label); push(b.text); push(b.sub); push(b.count); break;
    case 'text': push(b.text); break;
    case 'note': push(b.text); (b.labels || []).forEach(push); break;
    case 'list': {
      const it = x => { if (typeof x === 'string') push(x); else { push(x.text); (x.items || []).forEach(it); } };
      b.items.forEach(it); (b.labels || []).forEach(push); break;
    }
    case 'table': b.head.forEach(push); for (const r of b.rows) for (const c of r) { push(c.text); if (c.title && !c.text) push(c.title); } break;
    case 'kpis': for (const i of b.items) { push(i.label); push(i.value); push(i.note); } break;
    case 'figure': push(b.caption); (b.labels || []).forEach(push); break;
    case 'details': push(b.summary); for (const x of b.blocks) blockText(x, out); break;
  }
  return out;
}
const blocksText = blocks => { const out = []; for (const b of blocks) blockText(b, out); return out; };
function countTypes(blocks, acc) {
  acc = acc || {};
  for (const b of blocks) { acc[b.type] = (acc[b.type] || 0) + 1; if (b.type === 'details') countTypes(b.blocks, acc); }
  return acc;
}
const words = s => (s.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,'’][\p{L}\p{N}]+)*/gu) || []);
function coverage(sourceText, recText) { // share of the words a reader sees in the view that are in the record
  const have = new Map();
  for (const w of words(recText)) have.set(w, (have.get(w) || 0) + 1);
  let tot = 0, hit = 0; const miss = new Map();
  for (const w of words(sourceText)) { tot++; const n = have.get(w) || 0; if (n > 0) { hit++; have.set(w, n - 1); } else miss.set(w, (miss.get(w) || 0) + 1); }
  return { tot, hit, pct: tot ? hit / tot * 100 : 100, miss: [...miss.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w, n]) => w + (n > 1 ? '×' + n : '')) };
}

/* ======================================================================================
   6. Driver
   ====================================================================================== */

function main() {
  const args = process.argv.slice(2);
  const flag = f => args.includes(f);
  const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
  const VERIFY = flag('--verify'), NO_WRITE = flag('--no-write');
  const CMP = opt('--compare'), DUMP = opt('--dump');

  const ws = loadWorkspace();
  const NAMES = ws.get('NAMES'), PURP = ws.get('PURP') || {}, HEADS = ws.get('HEADS') || [], PTYV = ws.get('PTYV') || [];
  const SUBL = ws.get('SUBL') || {}, PTL = ws.get('PTL') || {}, GRP = ws.get('GRP') || {};
  const setState = js => ws.call('eval', js); // state of the page that has no setter function (plain variables in its script)

  const groupOf = k => { const h = HEADS.find(x => x[1].includes(k)); return h ? h[0] : ''; };
  const subgroupOf = k => { const hi = HEADS.findIndex(x => x[1].includes(k)); const g = GRP[hi]; if (!g) return ''; const s = g.find(x => x[1].includes(k)); return s ? s[0] : ''; };
  const order = [...new Set([].concat(...HEADS.map(h => h[1])).concat(Object.keys(NAMES)))];

  const record = { generated: new Date().toISOString(), asOf: localDate(new Date()), source: 'workspace.html', parties: Object.assign({}, PTL), groups: HEADS.map(h => ({ name: h[0], views: h[1] })), views: {}, skipped: [] };
  const report = {}, varReport = {};
  const render = (key, party, label) => {
    const html = ws.view(key, party);
const ctx = { key, party, heads: HEADS, stats: { dropped: 0, missing: [], sourceText: '' }, lastHeading: '' };
    const blocks = htmlToBlocks(html, ctx);
    return { html, blocks, ctx };
  };

  for (const key of order) {
    const parties = ['vs'].concat(PTYV.includes(key) ? ['gcc', 'sf'] : []);
    const v = { key, name: NAMES[key], label: SUBL[key] || NAMES[key], purpose: PURP[key] || '', group: groupOf(key) };
    const sg = subgroupOf(key); if (sg) v.subgroup = sg;
    if (PTYV.includes(key)) v.titles = { vs: NAMES[key], gcc: (SUBL[key] || NAMES[key]) + ': ' + PTL.gcc, sf: (SUBL[key] || NAMES[key]) + ': ' + PTL.sf };
    v.parties = {};
    let failed = null;
    for (const p of parties) {
      try {
        if (key === 'b') setState("showAll={'To Do':1,'In Progress':1,'Done':1}"); // the board shows 8 / 5 cards per column until "Show more" is pressed
        const r = render(key, p);
        if (key === 'b') setState('showAll={}');
        v.parties[p] = r.blocks;
        report[key + (p === 'vs' ? '' : '-' + p)] = { blocks: r.blocks, ctx: r.ctx, htmlLen: r.html.length };
      } catch (e) { failed = e; break; }
    }
if (failed) {
      // the page cannot open this view. If draw() names a function for it, keep what that function builds, apart from the views.
      const sk = { key, name: NAMES[key], reason: (groupOf(key) ? '' : 'not in the navigation of the page (const HEADS); ') + 'draw() throws for this key: ' + failed.message };
      const m = new RegExp("view==='" + key + "'\\)out\\.innerHTML=([A-Za-z_$][\\w$]*)\\(\\)").exec(ws.script);
      if (m) {
        try {
          const html = ws.call(m[1]);
          const ctx = { key, party: 'vs', heads: HEADS, stats: { dropped: 0, missing: [], sourceText: '' }, lastHeading: '' };
          sk.fn = m[1]; sk.blocks = htmlToBlocks(html, ctx);
          varReport[key + ' (' + m[1] + '(), not a page view)'] = { blocks: sk.blocks, ctx, htmlLen: html.length };
        } catch (e) { sk.reason += '; ' + m[1] + '() also throws: ' + e.message; }
      }
      record.skipped.push(sk);
      continue;
    }
    // views whose content depends on a selection made on the page: one variant per choice
try { const vars = variantsOf(key, ws, setState, render, (name, r) => { varReport[name] = { blocks: r.blocks, ctx: r.ctx, htmlLen: r.html.length }; }); if (vars.length) v.variants = vars; }
    catch (e) { v.variantsError = e.message; }
    record.views[key] = v;
  }

  // ---- write
  if (!NO_WRITE) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(OUT_JSON, serialize(record));
    fs.writeFileSync(OUT_MD, schemaDoc(record));
  }
  if (DUMP) {
    fs.mkdirSync(DUMP, { recursive: true });
    for (const [k, r] of Object.entries(report)) fs.writeFileSync(path.join(DUMP, k + '.txt'), dumpText(r.blocks));
    for (const v of Object.values(record.views)) for (const x of v.variants || []) fs.writeFileSync(path.join(DUMP, v.key + '@' + x.state + '=' + String(x.value).replace(/[^\w.-]+/g, '_') + '.txt'), dumpText(x.blocks));
  }

  // ---- summary
  const nViews = Object.keys(record.views).length;
  const nRenders = Object.keys(report).length;
  const nVar = Object.values(record.views).reduce((a, v) => a + (v.variants ? v.variants.length : 0), 0);
  const totals = {}; for (const r of Object.values(report)) countTypes(r.blocks, totals);
  console.log(`record: ${nViews} views, ${nRenders} party renders, ${nVar} selection variants` + (record.skipped.length ? `, ${record.skipped.length} skipped (${record.skipped.map(s => s.key).join(', ')})` : ''));
  console.log('blocks: ' + Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
  if (!NO_WRITE) console.log(`wrote ${path.relative(ROOT, OUT_JSON)} (${(fs.statSync(OUT_JSON).size / 1024).toFixed(0)} KB) and ${path.relative(ROOT, OUT_MD)}`);
const missing = [...new Set([].concat(...Object.values(report).concat(Object.values(varReport)).map(r => r.ctx.stats.missing)))];
  if (missing.length) console.log('image files not found in the repo: ' + missing.join(', '));

  // ---- quality
  let bad = 0;
  const rows = [];
  for (const [k, r] of Object.entries(report).concat(Object.entries(varReport))) {
    const rec = blocksText(r.blocks).join(' ');
    const cov = coverage(r.ctx.stats.sourceText, rec);
    const row = { k, src: r.ctx.stats.sourceText.length, rec: norm(rec).length, cov, dropped: r.ctx.stats.dropped };
    if (CMP) { const f = path.join(CMP, k + '.txt'); if (fs.existsSync(f)) { const t = fs.readFileSync(f, 'utf8').replace(/^VIEW [^\n]*\n/, ''); row.ref = norm(t).length; } }
    rows.push(row);
    if (cov.pct < 97) bad++;
  }
  if (VERIFY || CMP) {
    console.log('\nview        page text  record text  words kept' + (CMP ? '   ref txt   record/ref' : '') + '   dropped controls');
    for (const x of rows) {
if (x.k.includes('@') && x.cov.pct >= 99.95) continue; // selection variants: only the ones that lose words
      let line = `${x.k.padEnd(10)} ${String(x.src).padStart(9)}  ${String(x.rec).padStart(11)}  ${x.cov.pct.toFixed(1).padStart(9)}%`;
      if (CMP) line += x.ref ? `  ${String(x.ref).padStart(8)}  ${(x.rec / x.ref * 100).toFixed(0).padStart(9)}%` : '         –           –';
      line += `  ${String(x.dropped).padStart(8)}`;
      if (x.cov.pct < 99.5 && x.cov.miss.length) line += '   not in record: ' + x.cov.miss.join(' ');
      console.log(line);
    }
  }
  if (VERIFY) {
    for (const k of ['hm', 'pn', 'tn', 'ct', 'ce', 'pg', 'sk', 'gs']) {
      const r = report[k]; if (!r) continue;
      const t = countTypes(r.blocks);
      console.log(`\n== ${k} (${NAMES[k]}) : ${Object.entries(t).map(([a, n]) => `${a} ${n}`).join(', ')}`);
      console.log(norm(blocksText(r.blocks).join(' ')).slice(0, 400));
    }
  }
const worst = rows.reduce((a, x) => x.cov.pct < a.cov.pct ? x : a, rows[0]);
  console.log(bad ? `\n${bad} render(s) keep under 97% of the words a reader sees: run with --verify` : `\ntext check: ${rows.length} renders (views, parties, variants); lowest share of the page's words kept is ${worst.cov.pct.toFixed(1)}% (${worst.k})`);
  if (bad) process.exitCode = 1;
}

function localDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

// ---- selection states ---------------------------------------------------------------
function variantsOf(key, ws, setState, render, onRender) {
  const q = s => JSON.stringify(String(s));
  const defs = [];
  if (key === 'pn') {
    const ZN = ws.get('ZN') || {};
defs.push({ state: 'zone', values: Object.keys(ZN), label: k => ZN[k] && ZN[k].n, match: (oc, k) => oc.indexOf("zSel('" + k + "')") === 0, set: k => ws.call('zSel', k), reset: () => ws.call('zSel', 'P0'), def: 'P0' });
    defs.push({ state: 'mode', values: ['plan', '3d'], label: k => k, match: (oc, k) => oc.indexOf("pnv='" + k + "'") === 0, set: k => setState('pnv=' + q(k)), reset: () => setState("pnv='plan'"), def: 'plan' });
  }
  if (key === 'mp') { const MPE = ws.get('MPE') || {}; defs.push({ state: 'element', values: Object.keys(MPE).sort(), label: k => MPE[k] && (MPE[k].n || MPE[k][0]), match: (oc, k) => oc.indexOf("mpSel('" + k + "')") === 0, set: k => ws.call('mpSel', k), reset: () => ws.call('mpSel', '01'), def: '01' }); }
  if (key === 'sv') { const SVZ = ws.get('SVZ') || []; defs.push({ state: 'zone', values: SVZ.map(x => x[0]), label: k => (SVZ.find(x => x[0] === k) || [])[1], match: (oc, k) => oc.indexOf("svSel('" + k + "')") === 0, set: k => ws.call('svSel', k), reset: () => ws.call('svSel', 'gw'), def: 'gw' }); }
  if (key === 'tp') { const TPL = ws.get('TPL') || []; defs.push({ state: 'template', values: TPL.map(t => t[0]), label: k => (TPL.find(t => t[0] === k) || [])[1], set: k => setState('tpk=' + q(k)), reset: () => setState("tpk=''"), def: '', whole: true }); }
  const out = [];
  for (const d of defs) {
    const baseR = render(key, 'vs');
    const base = baseR.blocks;
    // the label the page itself prints on the selector button of each choice
    const btns = findAll(parseHTML(baseR.html), x => x.tag === 'button' && x.attrs.onclick);
    const pageLabel = val => { const b = btns.find(x => d.match(x.attrs.onclick, val)); return b ? norm(rawText(b)) : ''; };
    const rs = [];
for (const val of d.values) { d.set(val); const r = render(key, 'vs'); rs.push({ val, blocks: r.blocks }); if (onRender) onRender(key + '@' + d.state + '=' + val, r); }
    d.reset(); ws.view(key, 'vs');
    if (rs.length < 2 && !d.whole) continue;
    // keep only what changes with the selection: drop the blocks every variant shares at the start and at the end
    let pre = 0, suf = 0;
    if (!d.whole) {
      const ser = rs.map(r => r.blocks.map(b => JSON.stringify(b)));
      const minLen = Math.min(...ser.map(s => s.length));
      while (pre < minLen && ser.every(s => s[pre] === ser[0][pre])) pre++;
      while (suf < minLen - pre && ser.every(s => s[s.length - 1 - suf] === ser[0][ser[0].length - 1 - suf])) suf++;
    }
    for (const r of rs) {
      const blocks = r.blocks.slice(pre, r.blocks.length - suf);
const o = { state: d.state, value: r.val, label: (d.match && pageLabel(r.val)) || d.label(r.val) || String(r.val), party: 'vs' };
      if (r.val === d.def) o.default = true;
      o.at = pre; o.replace = d.whole ? base.length : base.length - pre - suf;
      o.blocks = blocks;
      out.push(o);
    }
  }
  return out;
}

// ---- output ---------------------------------------------------------------------------
function serialize(record) { // one view per line: small file, readable diffs
  const head = Object.assign({}, record); delete head.views;
  let s = JSON.stringify(head).slice(0, -1) + ',"views":{\n';
  s += Object.entries(record.views).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n');
  return s + '\n}}\n';
}
function dumpText(blocks, depth) {
  depth = depth || 0; const pad = '  '.repeat(depth); let s = '';
  for (const b of blocks) {
    if (b.type === 'heading') s += `${pad}${'#'.repeat(b.level)} ${b.text}${['index', 'label', 'sub', 'count', 'status'].filter(k => b[k]).map(k => '  [' + k + ' ' + b[k] + ']').join('')}\n`;
    else if (b.type === 'text') s += `${pad}${b.role ? '(' + b.role + ') ' : ''}${b.text.replace(/\n/g, ' / ')}${b.status ? '  [' + b.status + ']' : ''}${b.links ? '  {' + b.links.map(l => l.label + ' -> ' + (l.href ? l.href.slice(0, 40) : 'view ' + l.view)).join('; ') + '}' : ''}\n`;
    else if (b.type === 'note') s += `${pad}(note) ${b.text}${b.source ? '  <' + b.source + '>' : ''}${b.labels ? ' :: ' + b.labels.join(' | ') : ''}\n`;
    else if (b.type === 'list') { s += `${pad}LIST${b.role ? ' ' + b.role : ''}${b.cls ? ' .' + b.cls : ''}\n`; const it = (x, d) => { if (typeof x === 'string') s += `${'  '.repeat(d)}- ${x}\n`; else { s += `${'  '.repeat(d)}- ${x.text.replace(/\n/g, ' / ')}${x.status ? '  [' + x.status + ']' : ''}${x.links ? '  {' + x.links.length + ' link}' : ''}\n`; (x.items || []).forEach(y => it(y, d + 1)); } }; b.items.forEach(x => it(x, depth + 1)); if (b.labels) s += `${pad}  labels: ${b.labels.join(' | ')}\n`; }
    else if (b.type === 'table') { s += `${pad}TABLE${b.role ? ' ' + b.role : ''}${b.cls ? ' .' + b.cls : ''} [${b.head.join(' | ')}]\n`; for (const r of b.rows) s += `${pad}  ${r.map(c => c.text.replace(/\n/g, ' / ') + (c.status && c.status !== c.text ? ' [' + c.status + ']' : '') + (!c.text && c.title ? '«' + c.title + '»' : '') + (c.links && !c.linkOnly ? ' {' + c.links.length + ' link}' : '')).join(' | ')}\n`; }
    else if (b.type === 'kpis') { s += `${pad}KPIS${b.role ? ' ' + b.role : ''}${b.cls ? ' .' + b.cls : ''}\n`; for (const i of b.items) s += `${pad}  ${i.label} = ${i.value}${i.note ? '  (' + i.note.replace(/\n/g, ' / ') + ')' : ''}${i.status ? '  [' + i.status + ']' : ''}\n`; }
    else if (b.type === 'figure') s += `${pad}FIGURE ${b.src}${b.missing ? ' (MISSING)' : ''} :: ${b.caption}${b.labels ? ' :: ' + b.labels.join(' | ') : ''}\n`;
    else if (b.type === 'details') { s += `${pad}DETAILS ${b.summary}\n` + dumpText(b.blocks, depth + 1); }
  }
  return s;
}

function schemaDoc(record) {
  const L = [];
  const esc = s => String(s || '').replace(/\|/g, '\\|');
  L.push('# record.json : the narrative record of the PM workspace');
  L.push('');
  L.push('Generated by `node tools/build-world-record.js` (run from the repo root). Do not edit by hand: change `workspace.html`, then run the script again.');
  L.push('');
  L.push(`- Source: \`workspace.html\`, every view function rendered through \`tools/lib/workspace-vm.js\` exactly as the page renders it.`);
  L.push(`- Generated: ${record.generated} (the page computed "today" as ${record.asOf}; "overdue", "d late" and "stage now" values are relative to that date).`);
  L.push(`- ${Object.keys(record.views).length} views` + (record.skipped.length ? `; ${record.skipped.length} view key(s) of \`NAMES\` skipped, see the end of this file.` : '.'));
L.push('- Every string is text, a link, a `title` / `aria-label` attribute, a form value or an image path that the page itself renders. Nothing is rounded or reworded. The generator adds only: one space between elements the markup puts side by side, a line break between stacked pieces, and the wording of `note` blocks (`chart: ` / `graphic: ` before the name of a drawing, and its `source`).');
  L.push('');
  L.push('## File shape');
  L.push('');
  L.push('```');
  L.push('{ generated, asOf, source: "workspace.html",');
  L.push('  parties: { gcc, sf, vs },                 // labels of the three party renders (const PTL)');
  L.push('  groups:  [ { name, views:[key..] } ],      // navigation of the page (const HEADS), in order');
L.push('  skipped: [ { key, name, reason, fn?, blocks? } ],  // keys of NAMES the page cannot open; see the end of this file');
  L.push('  views: { <key>: {');
  L.push('      key, name,                             // const NAMES (page title of the view)');
  L.push('      label,                                 // const SUBL (short name used in the navigation)');
  L.push('      purpose,                               // const PURP');
  L.push('      group, subgroup?,                      // const HEADS / GRP');
  L.push('      titles?: { vs, gcc, sf },              // page title per party, only for party-split views (const PTYV)');
  L.push('      parties: { vs:[block..], gcc?:[block..], sf?:[block..] },');
  L.push('      variants?: [ { state, value, label, party:"vs", default?, at, replace, blocks:[block..] } ]');
  L.push('  } } }');
  L.push('```');
  L.push('');
  L.push('The file is written with one view per line, so `git diff` shows which views changed.');
  L.push('');
  L.push('`parties.vs` is the default render ("GCC vs Studio Five"). `gcc` and `sf` exist only for the party-split views (' + (Object.values(record.views).filter(v => v.parties.gcc).map(v => '`' + v.key + '`').join(', ')) + ').');
  L.push('');
  L.push('### Variants');
  L.push('');
  L.push('`variants` exist for the views whose content depends on a selection made on the page: the zone of `pn` and `sv`, the plan / 3D switch of `pn`, the plan element of `mp`, the form of `tp`. A variant holds only the blocks that change with that selection. `label` is the text printed on the selector button of the page (for `tp`, the form name of const `TPL`).');
  L.push('');
  L.push('To get the full view for a variant: `vs.slice(0, at).concat(variant.blocks, vs.slice(at + replace))`, where `vs` is `parties.vs` (top-level blocks). The variant marked `default:true` is the one already inside `parties.vs`. Two states of one view (`pn`: `zone` and `mode`) are independent; each is recorded against the default of the other.');
  L.push('');
  L.push('## Blocks');
  L.push('');
  L.push('Blocks are in reading order. Only `details` nests blocks.');
  L.push('');
  L.push('| type | fields always present | meaning |');
  L.push('|---|---|---|');
  L.push('| `heading` | `level`, `text` | A heading. `level` is 2, 3 or 4 (level 1 is the page title, `view.name`). `text` is the title itself. |');
  L.push('| `text` | `text` | A paragraph or a loose line. |');
  L.push('| `list` | `items` | Each item is a string, or `{ text, items?, ... }` when it carries a link, a tone, parts, a swatch or nested items. |');
  L.push('| `table` | `head`, `rows` | `head` is an array of strings (empty when the page shows no header row). `rows` is an array of rows; a row is an array of cells; a cell is `{ text, links?, status?, ... }`. Rows can have different lengths. |');
  L.push('| `kpis` | `items` | A strip of cards. Each item is `{ label, value, note }`, all three always present, possibly empty. |');
  L.push('| `figure` | `src`, `caption` | An image. `src` is relative to the repo root (the folder of `workspace.html`). |');
  L.push('| `details` | `summary`, `blocks` | A collapsible section (`<details>`) with its own blocks. |');
  L.push('| `note` | `text` | A drawing that is not repeated here. `text` is `chart: <name>` or `graphic: <name>`. `labels` holds the texts written in it. |');
  L.push('');
  L.push('### The rule for `text`');
  L.push('');
  L.push('`text` is the complete visible text of the element in reading order, with link labels and status pills included. Pieces the page lays out on separate lines inside one cell or item are joined with a line break (`\\n`). Where the markup puts two elements next to each other with no space (the page separates them with CSS), one space is inserted. Optional fields repeat parts of the text with their meaning; they never add text.');
  L.push('');
  L.push('Three exceptions, each marked:');
  L.push('');
  L.push('- Cards (`kpis`): the text is split over `label`, `value`, `note`.');
  L.push('- Headings: the pieces around the title are in `index`, `label`, `sub`, `count`, not in `text`.');
  L.push('- Text that is not printed on the page but sits in an attribute: hover texts (`title`, `fromTitle`, lists with `role:"chart"`) and icon labels (`icon`).');
  L.push('');
  L.push('### Optional fields');
  L.push('');
  L.push('| field | on | meaning |');
  L.push('|---|---|---|');
  L.push('| `links` | text, heading, list item, cell, kpi item, figure | `[{ label, href }]` for a real link; `[{ label, view }]` for a jump to another view key of this record (`template` is added when it opens one form of `tp`). |');
  L.push('| `linkOnly` | text, cell, list item | `true` when the whole text is link labels (for example `Email ↗`): render the links, not the text. |');
  L.push('| `status`, `tone` | text, heading, list item, cell, kpi item | `status` is the text of the status pill inside. `tone` is the colour the page gives it: `green`, `amber`, `red`, `blue`, `grey`. `tone` without `status` is coloured text (red = late). |');
  L.push('| `runs` | text, heading, list item, cell | The same text cut into runs, present only when it mixes plain text with bold, links, pills or form values: `[{ text, b?, href?, view?, template?, pill?, tone?, title?, icon?, field? }]`. Joining `runs[].text` gives `text`. |');
  L.push('| `b` | text, cell | The whole text is bold on the page (row title, value, WBS row). |');
  L.push('| `title` | cell, text, run | Hover text (`title` attribute) that says more than the text, for example the dates of a Gantt bar, the source of a milestone, `Likelihood 4 × Impact 4 = 16`. |');
  L.push('| `fromTitle` | cell | The cell text is the hover text of a chart mark (a bar, a milestone), not text printed on the page. |');
  L.push('| `icon` | cell, run; heading | On a cell or run: the text is the label of an icon (`High priority`, `Medium priority`, `Low priority`). On a heading: the symbol printed before the title. |');
  L.push('| `field`, `options` | cell, text, run | `field:true`: the text is the value a form field shows when the page opens (templates of `tp`). `options`: the choices of a drop-down list. |');
  L.push('| `label`, `body` | text | A line that starts with a small caption: `label` is the caption, `body` the rest (`text` holds both). |');
L.push('| `index`, `label`, `sub`, `count` | heading | The ordinal printed before the title (`01`), a chip before it (a date), the second line or what follows the title (several pieces are joined with a line break), a counter badge. |');
  L.push('| `role` | text, list, table, kpis, note | See the next table. |');
  L.push('| `cls` | any block, cell, kpi item, list item | CSS class of the source element (`kpis`, `stats`, `mepg`, `pzsteps`, `nt` ...). Use it to recognise a component; see the list below. |');
  L.push('| `parts` | text, list item, kpi item | The separate pieces of a card in order: `[{ role, text, cls?, tone?, links? }]`, role one of `title`, `label`, `text`, `index`, `meta`, `status`, `link`, `datum` (a hover text), `icon`, `glyph` (a symbol only). Present when the split into label / value / note is not obvious. |');
  L.push('| `ordered` | list | `true` for a numbered list. |');
  L.push('| `labels` | list (role chart), figure, note | Texts printed in a chart or on a drawing (axis ticks, legend, zone names). |');
  L.push('| `source` | note | Where the numbers of the chart live in `workspace.html` (a const name), when known. |');
  L.push('| `header`, `colspan`, `rowspan` | cell | `header:true` is a `<th>` inside the body (row header). A row made of one cell with a `colspan` is a section row. |');
  L.push('| `headRows` | table | All header rows when the page has more than one (`head` is the last). |');
  L.push('| `rowIds`, `rowCls` | table | Per row: the action id of the row (`data-id`, for example `GCC-32`; empty string when none) and, for `role:"rows"`, the CSS class of the row. |');
  L.push('| `href`, `view`, `group`, `template`, `id`, `action`, `swatch` | kpi item, list item, text | The card is a link / opens a view / opens a navigation group (then `view` is its first view) / opens a form / is an action item / calls a page function (`{ fn, arg }`: `pvOpen` + panorama key, `zSel` + zone key, `mpSel` + element, `svSel` + zone) / shows a colour sample (hex). |');
  L.push('| `active` | kpi item (role filter-counts) | The filter in use when the page opens. |');
  L.push('| `alt`, `overlay`, `missing` | figure | Alt text; the name of the drawing laid over the image (its texts are in `labels`); `missing:true` if the file is not in the repo. |');
  L.push('| `open` | details | The section is open by default. |');
  L.push('');
  L.push('| role | on | meaning |');
  L.push('|---|---|---|');
  L.push('| `label` | text | A small caption line above a heading or a panel. |');
  L.push('| `chips` | list | A row of pills or stage chips; items carry `tone`. |');
  L.push('| `legend` | list | A chart legend; items carry `swatch`. |');
  L.push('| `labels` | list | Loose labels: an axis, category names, tick boxes of a form. |');
  L.push('| `chart` | note, list | The note names the chart. The list that follows holds its marks: `items` are the hover texts of the bars (label and value), `labels` the texts printed around them. |');
  L.push('| `graphic` | note | A drawn plan; `labels` are the texts on it. |');
  L.push('| `rows` | table | A table built from rows of cards (board cards, checklist, timeline, Gantt rows, correspondence log): no header, one cell per piece. |');
  L.push('| `filter-counts` | kpis | The counters printed on the filter buttons of the view (`label` = filter, `value` = count). |');
  L.push('| `title-attr` | text | A lone hover text. |');
  L.push('');
  L.push('### How cards become `kpis`');
  L.push('');
  L.push('`value` is the emphasised (bold) piece of the card. `label` is what stands before it; when nothing stands before it, the first piece after it. `note` is what remains (line breaks between pieces). Examples from the page: `Stage now / Schematic design / Per the GCC master schedule` gives label, value, note; `208 / guest rooms to complete` gives value, label. A row of cards with no emphasised piece, with an action id, or with more than four pieces becomes a `table` with `role:"rows"`.');
  L.push('');
  L.push('### Classes worth knowing (`cls`)');
  L.push('');
  L.push('| cls | where | meaning (from the page CSS) |');
  L.push('|---|---|---|');
  L.push('| `kpis`, `stats`, `pzst` | kpis | KPI tiles. In `stats` an item `tone` of green or red is the colour of the value. |');
  L.push('| `pzsteps` | kpis (view `hm`) | Programme steps: `label` is the step number; item `cls` `c` = the current step, `d` = done. |');
  L.push('| `pzwho` | kpis (view `hm`) | The four parties; item `cls` `me` = GCC. |');
  L.push('| `mepg` | kpis (view `hm`) | Building services: `status` (also `label`) is the chip (Under study, Decided ...), `value` the service, `note` the text. |');
  L.push('| `hmts`, `tools-grid` | kpis | Cards that open a view, a navigation group or a form (`view`, `group`, `template`). |');
  L.push('| `pns` | list, role chips | Stage chips of a zone or plan element: `tone` green = done, amber = running, grey = not started. |');
  L.push('| `pnt` | table, role rows (views `pn`, `pg`) | Programme strip: stage, bar hover text, dates. The bar cell `cls` is `pnb d` (done), `pnb a` (running) or `pnb n` (not started). The first row has one more cell, `Today` (`cls` `pnti`): the label of the today line. |');
  L.push('| `pnmm` | kpis (view `pn`) | Before / Current / After of a zone. |');
  L.push('| `rmx` | table (view `rk`) | Risk matrix: cell `cls` `lo` / `md` / `hi`, cell `title` gives likelihood × impact, cell text the risk ids. |');
  L.push('| `nt` | text | A grey note line above or under a table. |');
  L.push('| `bar l`, `bar w` | cell `cls` (view `t`) | Timeline bar: `l` = late, `w` = waiting. |');
  L.push('| `rw ms` | `rowCls` (view `t`) | A milestone row. |');
L.push('| `dn` | table `cls` or `rowCls` (view `c`) | Checklist rows already done. |');
  L.push('| `header`, `la-h`, `tm`, `grp`, `tpsec` | heading | Headings built from a card header, a day of the look-ahead, a month, a timeline group, a form section. |');
  L.push('');
  L.push('### What is left out');
  L.push('');
  L.push('- Buttons that only filter, select or scroll (their counters are kept, see `filter-counts`), tick boxes, decorative icons, avatar initials (the party name follows as text), bar and dot geometry.');
  L.push('- Chart geometry. The texts and hover texts of charts are kept; the numeric series are the workspace consts (`project.json`).');
  L.push('- The page itself shortens long action titles with `…` in the board, list, timeline and checklist views; the full titles are in const `D` (`project.json`).');
  L.push('- The board view `b` is recorded with every column fully expanded (the page shows 8 open and 5 done cards until "Show more" is pressed).');
  L.push('');
  L.push('### Minimal renderer');
  L.push('');
  L.push('```js');
  L.push('function renderBlocks(blocks, h) {            // h(tag, attrs, children) -> node');
  L.push('  return blocks.map(b => {');
  L.push("    if (b.type === 'heading') return h('h' + b.level, {}, [b.index ? b.index + ' ' : '', b.text, b.sub ? h('small', {}, [' ' + b.sub]) : '']);");
  L.push("    if (b.type === 'text')    return h('p', { class: b.cls || '' }, inline(b, h));");
  L.push("    if (b.type === 'note')    return h('p', { class: 'note' }, [b.text]);");
  L.push("    if (b.type === 'list')    return h(b.ordered ? 'ol' : 'ul', {}, b.items.map(function li(i) { return typeof i === 'string' ? h('li', {}, [i]) : h('li', {}, inline(i, h).concat(i.items ? [h('ul', {}, i.items.map(li))] : [])); }));");
  L.push("    if (b.type === 'table')   return h('table', {}, [h('thead', {}, [h('tr', {}, b.head.map(t => h('th', {}, [t])))]), h('tbody', {}, b.rows.map(r => h('tr', {}, r.map(c => h(c.header ? 'th' : 'td', c.colspan ? { colspan: c.colspan } : {}, inline(c, h))))))]);");
  L.push("    if (b.type === 'kpis')    return h('div', { class: 'kpis' }, b.items.map(i => h('div', {}, [h('small', {}, [i.label]), h('b', {}, [i.value]), h('span', {}, [i.note])])));");
  L.push("    if (b.type === 'figure')  return h('figure', {}, [h('img', { src: b.src, alt: b.alt || b.caption }), h('figcaption', {}, [b.caption])]);");
  L.push("    if (b.type === 'details') return h('details', {}, [h('summary', {}, [b.summary])].concat(renderBlocks(b.blocks, h)));");
  L.push('  });');
  L.push('}');
  L.push('function inline(x, h) {                       // text with its bold, pills and links');
  L.push("  const one = { text: x.text, b: x.b, tone: x.tone, pill: !!x.status && x.status === x.text, href: x.linkOnly && x.links.length === 1 ? x.links[0].href : undefined };");
  L.push("  return (x.runs || [one]).map(r => r.href ? h('a', { href: r.href, target: '_blank', rel: 'noopener' }, [r.text]) : r.pill ? h('span', { class: 'pill ' + (r.tone || 'grey') }, [r.text]) : r.b ? h('b', {}, [r.text]) : r.text);");
  L.push('}');
  L.push('```');
  L.push('');
  L.push('## Views');
  L.push('');
  L.push('Block counts are top-level blocks plus the blocks inside `details`, for the default render (`vs`).');
  L.push('');
  L.push('| key | name | group | purpose | renders | blocks (vs) | by type (vs) | variants |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const v of Object.values(record.views)) {
    const t = countTypes(v.parties.vs);
    const tot = Object.values(t).reduce((a, b) => a + b, 0);
    const byType = Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
    const renders = Object.keys(v.parties).map(p => { if (p === 'vs') return 'vs'; const tt = countTypes(v.parties[p]); return `${p} (${Object.values(tt).reduce((a, b) => a + b, 0)})`; }).join(', ');
    const vs = {}; for (const x of v.variants || []) vs[x.state] = (vs[x.state] || 0) + 1;
    L.push(`| \`${v.key}\` | ${esc(v.name)} | ${esc(v.group + (v.subgroup ? ' › ' + v.subgroup : ''))} | ${esc(v.purpose)} | ${renders} | ${tot} | ${byType} | ${Object.entries(vs).map(([k, n]) => `${k} × ${n}`).join(', ') || '–'} |`);
  }
  L.push('');
  const withVar = Object.values(record.views).filter(v => v.variants);
  if (withVar.length) {
    L.push('### Variants');
    L.push('');
    L.push('| view | state | value | label | blocks |');
    L.push('|---|---|---|---|---|');
    for (const v of withVar) for (const x of v.variants) { const t = countTypes(x.blocks); L.push(`| \`${v.key}\` | ${x.state} | \`${x.value}\`${x.default ? ' (default)' : ''} | ${esc(x.label)} | ${Object.values(t).reduce((a, b) => a + b, 0)} |`); }
    L.push('');
  }
  if (record.skipped.length) {
    L.push('### Skipped view keys');
    L.push('');
L.push('These keys are in `NAMES` but the page cannot open them, so they are not in `views`. Where `draw()` still names a function for the key, the blocks that function builds are kept in `skipped[].blocks` (same block format). The navigation lists `pg` and `ce` for programme and cost instead. Their figures are not always the same as in the live views (for example the GCC bar of detailed design and IFT ends 11 Feb 2027 in `s` and 8 Feb 2027 in `pg`), so do not mix them with the live views.');
    L.push('');
    for (const s of record.skipped) L.push(`- \`${s.key}\` (${s.name}): ${s.reason}.` + (s.blocks ? ` Blocks kept from \`${s.fn}()\`: ${Object.entries(countTypes(s.blocks)).map(([k, n]) => `${k} ${n}`).join(', ')}.` : ''));
    L.push('');
  }
  return L.join('\n');
}

if (require.main === module) main();
module.exports = { parseHTML, htmlToBlocks, decodeEntities, blocksText, countTypes };
