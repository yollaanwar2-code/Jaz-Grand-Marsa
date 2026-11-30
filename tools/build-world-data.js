#!/usr/bin/env node
// Generates the structured project registers for "JAZ Grand Marsa - The Project World".
//
//   node tools/build-world-data.js            (run from the repo root)
//   JGM_BUILD_DATE=2026-11-30 node tools/build-world-data.js
//
// Reads every register straight out of workspace.html through tools/lib/workspace-vm.js (the workspace
// page stays the single source of truth; no project value is typed into this script) and writes
//   world/data/project.json   the registers, as arrays of plain objects with stable ids
//   world/data/SCHEMA.md      what every collection and field means, and the formulas the page uses
//
// Rules this script follows:
//   - A value is copied exactly as it stands in workspace.html. Dates stay ISO strings, amounts stay numbers.
//   - Where the page itself derives something (short titles, reference links, the GCC role flow, risk
//     score) the page's own function is called, or the page's rendered table is parsed, instead of
//     re-typing the rule here.
//   - Nothing that depends on today's date is stored on a register row (lateness, current phase).
//     SCHEMA.md gives the formulas so the browser computes them when the page is viewed.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadWorkspace } = require('./lib/workspace-vm');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'world', 'data');
const BUILD_DATE = process.env.JGM_BUILD_DATE || new Date().toISOString().slice(0, 10);

const ws = loadWorkspace();
const warnings = [];
const warn = m => { warnings.push(m); };

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const plain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));   // detach from the vm realm
const C = name => { const v = ws.get(name); if (v === undefined) throw new Error(`workspace.html: const ${name} not found`); return plain(v); };
const str = v => (v == null ? '' : String(v));              // text fields are always strings
const opt = v => (v == null || v === '' ? null : v);        // dates, links, numbers: null when the source has none
const pad = (n, w = 2) => String(n).padStart(w, '0');
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
// '22 Nov 2026' -> '2026-11-22'. Only a complete day-month-year text converts; anything else stays text only.
const isoFromText = t => { const m = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(String(t || '').trim()); return m && MONTHS[m[2]] ? `${m[3]}-${MONTHS[m[2]]}-${pad(m[1])}` : null; };
const linkKind = u => (!u ? null : /drive\.google/.test(u) ? 'drive' : /outlook\.office/.test(u) ? 'outlook' : /sharepoint\.com/.test(u) ? 'sharepoint' : /earth\.google|google\.com\/maps/.test(u) ? 'map' : 'other');
// ids of the form <prefix>-<date>-<nn>, numbered in source order within the same date
function datedIds(rows, prefix, dateOf) {
  const seen = {};
  return rows.map(r => { const d = dateOf(r) || 'nodate'; seen[d] = (seen[d] || 0) + 1; return `${prefix}-${d}-${pad(seen[d])}`; });
}
function uniqueIds(ids) { const seen = {}; return ids.map(id => { seen[id] = (seen[id] || 0) + 1; return seen[id] === 1 ? id : `${id}-${seen[id]}`; }); }

// ---------------------------------------------------------------------------------------------
// a small tolerant HTML reader, used only on HTML the workspace page renders itself
// ---------------------------------------------------------------------------------------------
const VOID = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'col', 'source', 'wbr']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => String(s).replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()]));
function parseAttrs(raw) {
  const a = {}; const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g; let m;
  while ((m = re.exec(raw))) a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return a;
}
function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, children: [] }; const stack = [root];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g; let last = 0, m;
  const text = t => { if (t) stack[stack.length - 1].children.push(t); };
  while ((m = re.exec(html))) {
    text(html.slice(last, m.index)); last = re.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) { stack.length = i; break; } continue; }
    const node = { tag, attrs: parseAttrs(m[3].replace(/\/\s*$/, '')), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!/\/\s*$/.test(m[3]) && !VOID.has(tag)) stack.push(node);
  }
  text(html.slice(last));
  return root;
}
const cls = n => (n.attrs && n.attrs.class) || '';
const hasClass = (n, c) => new RegExp(`(^|\\s)${c}(\\s|$)`).test(cls(n));
const INLINE = new Set(['b', 'i', 'em', 'strong', 'a', 'u', 'sup', 'sub']);
const SKIP_TAGS = new Set(['svg', 'script', 'style', 'select', 'input', 'canvas']);
const skipNode = n => SKIP_TAGS.has(n.tag) || hasClass(n, 'av') || hasClass(n, 'tico') || hasClass(n, 'lbi') || hasClass(n, 'pri');
function rawText(n) {
  if (typeof n === 'string') return n;
  if (skipNode(n)) return '';
  return ` ${n.children.map(rawText).join('')} `;       // every element boundary is a word break; tidy() closes the gap before punctuation
}
const tidy = s => decode(s).replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').replace(/\( /g, '(').replace(/ (['\u2019]s\b)/g, '$1').trim();
const textOf = n => tidy(rawText(n));
function findAll(n, test, acc = []) { if (typeof n === 'string') return acc; if (test(n)) acc.push(n); for (const c of n.children) findAll(c, test, acc); return acc; }
const stripArrow = s => s.replace(/\s*[↗→]\s*$/, '').trim();
// external links (<a href>) and in-site jumps (data-v = workspace view key, data-tpk = template code)
function linksOf(n) {
  const out = [];
  for (const a of findAll(n, x => (x.tag === 'a' && x.attrs.href) || x.attrs['data-v'] !== undefined || (x.attrs['data-tpk'] !== undefined && x.attrs['data-tpk'] !== ''))) {
    if (skipNode(a)) continue;
    const label = stripArrow(textOf(a));
    if (a.tag === 'a') out.push({ label, url: a.attrs.href });
    else { const l = { label }; if (a.attrs['data-v'] !== undefined) l.view = a.attrs['data-v']; if (a.attrs['data-tpk']) l.template = a.attrs['data-tpk']; out.push(l); }
  }
  return out;
}
function tableOf(t) {
  const rowsOf = sec => findAll(sec, x => x.tag === 'tr');
  const thead = t.children.find(c => c.tag === 'thead'); const tbodies = t.children.filter(c => c.tag === 'tbody');
  const headers = thead ? findAll(thead, x => x.tag === 'th').map(textOf) : [];
  const trs = tbodies.length ? tbodies.flatMap(rowsOf) : rowsOf(t).filter(r => !thead || !findAll(thead, x => x === r).length);
  const rows = trs.map(tr => {
    const cellNodes = tr.children.filter(c => c.tag === 'td' || c.tag === 'th');
    const cells = cellNodes.map(textOf); const links = [];
    cellNodes.forEach((c, col) => linksOf(c).forEach(l => links.push({ col, ...l })));
    const row = { cells }; if (links.length) row.links = links; return row;
  });
  return { headers, rows };
}
const tablesOf = html => findAll(parseHtml(html), x => x.tag === 'table').map(tableOf);

// Turn one rendered workspace view into a flat list of content blocks (headings, notes, lists, tables, cards).
const HARD = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'table', 'img', 'figure', 'details', 'summary', 'section', 'dl', 'nav']);
const hasHard = n => n.children.some(c => typeof c !== 'string' && !skipNode(c) && (HARD.has(c.tag) || hasHard(c)));
function partsOf(n, acc = []) {
  for (const c of n.children) {
    if (typeof c === 'string') { const t = tidy(c); if (t) acc.push({ tag: 'text', text: t }); continue; }
    if (skipNode(c)) continue;
    const kids = c.children.filter(x => typeof x !== 'string' && !skipNode(x));
    const loose = c.children.some(x => typeof x === 'string' && tidy(x));
    if (kids.length && (loose || kids.some(x => !INLINE.has(x.tag)))) { partsOf(c, acc); continue; }   // label and value sit side by side: one piece each
    const t = textOf(c); if (!t) continue;
    const p = { tag: c.tag, text: t }; if (cls(c)) p.class = cls(c); acc.push(p);
  }
  return acc;
}
function blocksOf(html, opts = {}) {
  const out = []; let under = '';
  const push = b => { if (under && b.type !== 'heading') b.under = under; out.push(b); };
  const withLinks = (b, n) => { const l = linksOf(n); if (l.length) b.links = l; return b; };
  (function walk(n) {
    if (typeof n === 'string') { const t = tidy(n); if (t) push({ type: 'text', text: t }); return; }
    if (skipNode(n)) return;
    if (n.tag === 'button' && (hasClass(n, 'f') || hasClass(n, 'pill') || hasClass(n, 'more'))) return;   // filter chips and toggles
    if (n.tag === 'nav') return;
    if (/^h[1-6]$/.test(n.tag) || n.tag === 'summary') { const t = textOf(n); if (t) { under = t; out.push({ type: 'heading', level: n.tag === 'summary' ? 0 : +n.tag[1], text: t }); } return; }
    if (n.tag === 'table') {
      const t = tableOf(n);
      if (opts.stubTables) { push({ type: 'table', headers: t.headers, rowCount: t.rows.length, rowsOmitted: true }); return; }
      const b = { type: 'table', headers: t.headers, rows: t.rows }; if (n.attrs.class) b.class = n.attrs.class; push(b); return;
    }
    if (n.tag === 'ul' || n.tag === 'ol') {
      const items = n.children.filter(c => typeof c !== 'string' && c.tag === 'li').map(li => withLinks({ text: textOf(li) }, li)).filter(i => i.text);
      if (items.length) { const b = { type: 'list', ordered: n.tag === 'ol', items }; if (n.attrs.class) b.class = n.attrs.class; push(b); } return;
    }
    if (n.tag === 'img') { push({ type: 'image', src: n.attrs.src || '', alt: decode(n.attrs.alt || '') }); return; }
    if (n.tag === 'p' || n.tag === 'figcaption') { const t = textOf(n); if (t) push(withLinks({ type: hasClass(n, 'nt') ? 'note' : 'text', text: t }, n)); return; }
    // a small box (KPI tile, status tile, chart row, button): at most six text pieces and no heading, paragraph, list or table inside
    if (n.tag !== '#root' && !hasHard(n)) {
      const parts = partsOf(n);
      if (parts.length <= 6) {
        const t = textOf(n); if (!t || !/[A-Za-z\u0600-\u06FF]/.test(t)) return;        // nothing but digits or arrows: decoration
        if (parts.length < 2 && opts.dropLoneCards) return;
        const b = { type: 'card', text: t }; if (cls(n)) b.class = cls(n);
        if (parts.length > 1) b.parts = parts;
        push(withLinks(b, n)); return;
      }
    }
    for (const c of n.children) walk(c);
  })(parseHtml(html));
  return out;
}

// ---------------------------------------------------------------------------------------------
// source consts (read once)
// ---------------------------------------------------------------------------------------------
const P = C('P'), ORDER = C('ORDER'), LK = C('LK'), DN = C('DN'), EM = C('EM'), SFD = C('SFD');
const partyOf = code => (P[code] ? P[code].k : null);
const SP = p => ws.call('SP', p);                       // SharePoint URL, built by the page's own function
const pageShort = t => ws.call('short', t);            // the page's card/list title shortener
// what the page shows in the "Source and links" cell for a reference text
function refInfo(ref) {
  const root = parseHtml(ws.call('refCell', ref));
  const links = findAll(root, x => x.tag === 'a' && x.attrs.href).map(a => ({ label: stripArrow(textOf(a)), url: a.attrs.href }));
  const na = findAll(root, x => hasClass(x, 'na')).map(textOf)[0] || '';
  return { links, note: na };
}
// MOM numbers a reference text points at. The page reads item numbers as <MOM no>-<section>-<item>
// (its link rules use ^7-, "/ 7-", ^1-, ^[2-6]- and MOM-0N); the same reading is applied to every "/"-separated part.
function meetingIdsOf(ref) {
  const out = new Set();
  for (const part of String(ref || '').split(/\s*\/\s*/)) {
    let m = /^(\d)-/.exec(part.trim()); if (m) out.add('MOM-0' + m[1]);
    for (const x of part.matchAll(/MOM-0*(\d{1,2})\b/g)) out.add('MOM-' + pad(+x[1]));
  }
  return [...out].sort();
}

const data = {};       // collection name -> rows
const SPECS = [];      // schema documentation, in output order
function collection(name, spec, rows) {
  if (data[name]) throw new Error('duplicate collection ' + name);
  const ids = rows.map(r => r.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) throw new Error(`${name}: duplicate ids ${[...new Set(dup)].join(', ')}`);
  if (ids.some(x => x == null || x === '')) throw new Error(`${name}: a row has no id`);
  const keys = new Set(rows.flatMap(r => Object.keys(r)));
  for (const k of keys) if (!(k in spec.fields)) warn(`${name}: field "${k}" is not documented`);
  for (const k of Object.keys(spec.fields)) if (!keys.has(k) && rows.length) warn(`${name}: documented field "${k}" never appears`);
  data[name] = rows; SPECS.push({ name, ...spec });
  return rows;
}

// ---------------------------------------------------------------------------------------------
// 1. parties
// ---------------------------------------------------------------------------------------------
{
  const order = [...ORDER, ...Object.keys(P).filter(k => !ORDER.includes(k))];
  collection('parties', {
    title: 'Project parties', source: 'P, ORDER',
    what: 'The parties the workspace tracks. Every register that names a party uses the one-letter code.',
    usedBy: 'Party filter buttons, avatars and "From → To" cells on every view. ORDER fixes the display order G, A, S, O.',
    fields: { id: 'Stable id, the page key (P[code].k)', code: 'One-letter code used by all registers (G, A, S, O)', name: 'Display name (P[code].n)', short: 'Short label used in tables and avatars (P[code].s)', role: 'Role text (P[code].r)', order: 'Display order from ORDER, 0-based' },
  }, order.map((code, i) => ({ id: P[code].k, code, name: P[code].n, short: P[code].s, role: P[code].r, order: i })));
}

// ---------------------------------------------------------------------------------------------
// 2. actions (open) and closed actions
// ---------------------------------------------------------------------------------------------
{
  const D = C('D'), DONE = C('DONE');
  const rows = D.map(r => {
    const id = r[0].replace('*', '');                    // same normalisation as the page: items = D.map(r => ({id: r[0].replace('*','') ...
    const info = refInfo(r[3]);
    const row = {
      id, rawId: r[0], starred: r[0].includes('*'),
      partyCode: r[1], party: partyOf(r[1]),
      task: str(r[2]), shortTitle: pageShort(r[2]), ref: str(r[3]),
      dueISO: opt(r[4]), dueText: str(r[5]), status: str(r[6]), priority: str(r[7]), owner: str(r[8]), waitingOn: str(r[9]),
      forcedLate: r[10] === 1,
      refLinks: info.links, refNote: info.note, meetingIds: meetingIdsOf(r[3]),
      gccRole: null,
    };
    if (r[1] === 'G') { const f = plain(ws.call('flow', { id, t: r[2], nx: r[9] })); row.gccRole = { getFrom: str(f.from), sendTo: str(f.to) }; }
    return row;
  });
  collection('actions', {
    title: 'Open action register', source: 'D (plus RL, MOMC and FLOWX through the page functions refCell, flow and short)',
    what: 'Every open action on the project, one row per action, with the party that owes it.',
    usedBy: 'Board (b), Action register (l), Timeline (t), Checklist (c), Backlog (bl), Look-ahead (la) and the item side panel. The page builds `items` from D with id = D[0] without "*", days = lateDays(row), late = days > 0 or D[10] === 1.',
    fields: {
      id: 'Action key with the asterisk removed, exactly as the page normalises it (e.g. GCC-33)',
      rawId: 'Key as typed in D, with the asterisk if any (e.g. GCC-33*)',
      starred: 'true when the key in D carries "*". The page only strips the asterisk; no function gives it a meaning. Other rows quote starred keys with the asterisk (e.g. "GCC-33*")',
      partyCode: 'Party that owes the action: G, A, S or O (D[1])', party: 'parties.id for partyCode',
      task: 'Full task text (D[2])', shortTitle: 'Shortened title the page shows on cards and lists, from the page function short(task)',
      ref: 'Source reference as typed: MOM item number, RFI, email (D[3])',
      dueISO: 'Due date, ISO, or null when D[4] is empty (TBC, ongoing, on request). Raw value: lateness is computed in the browser',
      dueText: 'Due text shown when the action is not late (D[5]) e.g. "Now", "Before MOM-08", "TBC"',
      status: 'To Do, In Progress or Waiting (D[6])', priority: 'P1 high, P2 medium, P3 low (D[7])',
      owner: 'Person or team responsible inside the party (D[8])', waitingOn: 'Shown as "Waiting on / next" in the side panel (D[9]); "—" means nothing',
      forcedLate: 'true when D[10] === 1: the page shows the action as overdue even without a past due date',
      refLinks: 'Links the page attaches to ref (rule table RL, else the MOM email copy in MOMC): [{label, url}]',
      refNote: 'Text the page shows when no link exists, e.g. "MOM-04 issue email not found in Outlook"; empty otherwise',
      meetingIds: 'meetings.id values the ref points at, read from MOM item numbers (N-x-y = MOM-0N) and "MOM-0N" in ref. Derived by this generator',
      gccRole: 'Only for GCC actions (partyCode G), else null: {getFrom, sendTo} from the page function flow() with the FLOWX overrides; shown as "Get from X → GCC reviews → send to Y"',
    },
  }, rows);

  collection('closedActions', {
    title: 'Closed and cancelled actions', source: 'DONE',
    what: 'Actions already closed (DONE-nn) or cancelled (X-nn), each with its evidence.',
    usedBy: 'Closed actions (x), Checklist (c), Backlog (bl) and the Done column of the Board. The page shows status "Done" when the id starts with DONE and "Cancelled" otherwise.',
    fields: {
      id: 'Key as typed (DONE-01 ... or X-01 ...)', summary: 'What was closed (DONE[1])', shortTitle: 'Page function short(summary)', ref: 'Source reference (DONE[2])',
      evidence: 'Evidence of closure: who, when (DONE[3])', status: '"Done" for DONE-nn, "Cancelled" for X-nn (the page rule)',
      refLinks: 'Links the page attaches to ref: [{label, url}]', refNote: 'Text shown when no link exists', meetingIds: 'meetings.id values the ref points at (derived, same rule as actions)',
    },
  }, DONE.map(r => { const info = refInfo(r[2]); return { id: r[0], summary: str(r[1]), shortTitle: pageShort(r[1]), ref: str(r[2]), evidence: str(r[3]), status: r[0].startsWith('DONE') ? 'Done' : 'Cancelled', refLinks: info.links, refNote: info.note, meetingIds: meetingIdsOf(r[2]) }; }));
}

// ---------------------------------------------------------------------------------------------
// 3. documents, track record, transmittals, submittals
// ---------------------------------------------------------------------------------------------
{
  const DOCS = C('DOCS');      // the page has already merged LK.DOCS into column 7
  const ids = datedIds(DOCS, 'doc', r => r[0]);
  collection('documents', {
    title: 'Document register', source: 'DOCS (link column filled from LK.DOCS by the page)',
    what: 'Official documents found in project emails, links, zip files, the AICHT Google Drive folder and Teams.',
    usedBy: 'Document register (d): newest first, filter by party (from or to) and by source; status lozenge; "Open" link when a link exists.',
    fields: {
      id: 'doc-<date>-<nn>, nn = position among rows of the same date in source order', dateISO: 'Document date (DOCS[0])', title: 'Document title (DOCS[1])', ref: 'Reference or context line under the title (DOCS[2])',
      fromCode: 'Sender party code (DOCS[3])', from: 'parties.id of the sender', toCode: 'Recipient party code (DOCS[4])', to: 'parties.id of the recipient',
      source: 'Where the file lives: Email, Drive, Link, Zip or Teams (DOCS[5])', status: 'Received, Issued, Approved, Draft, Missing or Reference (DOCS[6])',
      link: 'URL or null (DOCS[7], or LK.DOCS[i] when DOCS[7] is empty)', linkKind: 'drive, outlook, sharepoint, other or null (from the URL host)',
    },
  }, DOCS.map((r, i) => ({ id: ids[i], dateISO: opt(r[0]), title: str(r[1]), ref: str(r[2]), fromCode: r[3], from: partyOf(r[3]), toCode: r[4], to: partyOf(r[4]), source: str(r[5]), status: str(r[6]), link: opt(r[7]), linkKind: linkKind(r[7]) })));

  const TR = C('TR'); const tid = datedIds(TR, 'tr', r => r[0]);
  collection('trackRecord', {
    title: 'Track record (correspondence log)', source: 'TR (links from LK.TR by row index)',
    what: 'Dated project events from AICHT\'s RFP of April 2026 onward, with who acted. Source order is chronological.',
    usedBy: 'Studio Five correspondence log (r): grouped by month, filter by party, link to the source email or file.',
    fields: { id: 'tr-<date>-<nn>', dateISO: 'Event date (TR[0])', partyCode: 'Party that acted (TR[1])', party: 'parties.id', event: 'Event text (TR[2])', type: 'Proposal, Contract, Information, Tender, Meeting, Design or Approval (TR[3])', link: 'Source email or file URL, or null (LK.TR[i])', linkKind: 'drive, outlook, sharepoint, other or null' },
  }, TR.map((r, i) => ({ id: tid[i], dateISO: opt(r[0]), partyCode: r[1], party: partyOf(r[1]), event: str(r[2]), type: str(r[3]), link: opt(LK.TR[i]), linkKind: linkKind(LK.TR[i]) })));

  const TX = C('TX'); const xid = datedIds(TX, 'tx', r => r[0]);
  collection('transmittals', {
    title: 'Transmittals register', source: 'TX (links from LK.TX by row index)',
    what: 'Everything GCC has issued, with recipient, method and status.',
    usedBy: 'Transmittal register (tx): newest first; counters Issued (status Sent), To Studio Five, To AICHT, Draft not issued (status other than Sent).',
    fields: { id: 'tx-<date>-<nn>', dateISO: 'Issue date (TX[0])', ref: 'Reference as issued (TX[1])', description: 'What was sent (TX[2])', toCode: 'Recipient party code (TX[3])', to: 'parties.id', method: 'Email, Email + zip, Link or Transmittal (TX[4])', status: 'Sent or Draft (TX[5])', link: 'Email URL or null (LK.TX[i]); the page shows "Not found in Outlook" when null', linkKind: 'drive, outlook, sharepoint, other or null' },
  }, TX.map((r, i) => ({ id: xid[i], dateISO: opt(r[0]), ref: str(r[1]), description: str(r[2]), toCode: r[3], to: partyOf(r[3]), method: str(r[4]), status: str(r[5]), link: opt(LK.TX[i]), linkKind: linkKind(LK.TX[i]) })));

  const SUB = C('SUB'); const sid = datedIds(SUB, 'sub', r => r[0]);
  collection('submittals', {
    title: 'Submittals register', source: 'SUB (links from LK.SUB by row index), DN',
    what: 'Submittals received from Studio Five and its sub-consultants, with revision and review status.',
    usedBy: 'Submittal register (su): newest first, filter by discipline; counters Approved/accepted, Under review, Commented. Discipline status (ds) lists the submittals of each discipline.',
    fields: { id: 'sub-<date>-<nn>', submittedISO: 'Date submitted (SUB[0])', ref: 'Submittal reference or short name (SUB[1])', title: 'Title (SUB[2])', disciplineCode: 'A, S or M (SUB[3])', discipline: 'Discipline name from DN', rev: 'Revision as typed (SUB[4]), e.g. "00", "00/01"', status: 'Received, Commented, Approved, Under review, Not found, Responded, Accepted or Missing (SUB[5])', reviewNote: 'Review note (SUB[6])', link: 'Email or file URL or null (LK.SUB[i])', linkKind: 'drive, outlook, sharepoint, other or null' },
  }, SUB.map((r, i) => ({ id: sid[i], submittedISO: opt(r[0]), ref: str(r[1]), title: str(r[2]), disciplineCode: r[3], discipline: str(DN[r[3]]), rev: str(r[4]), status: str(r[5]), reviewNote: str(r[6]), link: opt(LK.SUB[i]), linkKind: linkKind(LK.SUB[i]) })));
}

// ---------------------------------------------------------------------------------------------
// 4. RFIs and meetings
// ---------------------------------------------------------------------------------------------
{
  const RFI = C('RFI'), RFIL = C('RFIL'), MOM = C('MOM'), MOMC = C('MOMC'), CA = C('CA');
  const allActs = [...data.actions, ...data.closedActions];
  const rfiIds = uniqueIds(RFI.map(r => r[0].replace(/\s+Rev\.?\s*\d+$/i, '').trim()));
  collection('rfis', {
    title: 'RFI log', source: 'RFI, RFIL (email link per row), DN',
    what: 'Requests for information raised by Studio Five and how each was closed. Note in the record: Studio Five used the number "RFI-002" twice, so short tokens such as RFI-002 are not unique.',
    usedBy: 'RFI and meeting log (rf), first table: RFI, Subject, Discipline, Raised, Answered, Days, Status, Note, Link.',
    fields: {
      id: 'RFI number without its revision suffix (e.g. JGM-SF-RFI-004)', no: 'RFI number exactly as typed, with revision (RFI[0])', subject: 'Subject (RFI[1])',
      disciplineCode: 'A, S or M (RFI[2])', discipline: 'Discipline name from DN', raisedISO: 'Date raised or null (RFI[3])', raisedByCode: 'Party code that raised it (RFI[4])', raisedBy: 'parties.id',
      answeredISO: 'Date answered or null (RFI[5])', status: 'Status as typed (RFI[6])', note: 'Note (RFI[7])', link: 'Email URL or null (RFIL[i])',
      relatedActionIds: 'Ids in actions / closedActions whose reference link is this RFI\'s email (matched by URL). Derived by this generator',
    },
  }, RFI.map((r, i) => ({
    id: rfiIds[i], no: str(r[0]), subject: str(r[1]), disciplineCode: r[2], discipline: str(DN[r[2]]), raisedISO: opt(r[3]), raisedByCode: r[4], raisedBy: partyOf(r[4]), answeredISO: opt(r[5]), status: str(r[6]), note: str(r[7]), link: opt(RFIL[i]),
    relatedActionIds: RFIL[i] ? allActs.filter(a => a.refLinks.some(l => l.url === RFIL[i])).map(a => a.id) : [],
  })));

  // the "Link" cell of the meetings table holds two URLs typed inside the render function; read them from the rendered table
  const momTable = tablesOf(ws.call('rfiT')).find(t => t.headers[0] === 'MOM');
  if (!momTable) warn('meetings: the meetings table was not found in rfiT(); issue email links left null');
  const caMeeting = s => { const m = /^MOM-0*(\d{1,2})$/.exec(s); return m ? 'MOM-' + pad(+m[1]) : null; };
  collection('meetings', {
    title: 'Meetings (MOM) log', source: 'MOM, MOMC, and the Link cell rendered by rfiT()',
    what: 'Weekly progress meetings and their minutes. Dates are blank where no email in the GCC mailbox confirms them.',
    usedBy: 'RFI and meeting log (rf), second table: MOM, Meeting, Issued, Status, Main topics, Link. Backlog (bl) uses MOMC to link items of MOM-02 to MOM-06 to an email copy.',
    fields: {
      id: 'MOM number as typed (MOM-01 ... MOM-08)', meetingDateISO: 'Meeting date or null when not confirmed by an email (MOM[1])', issuedISO: 'Date the minutes were issued, or null (MOM[2])', status: 'Status as typed (MOM[3])', focus: 'Main topics (MOM[4])',
      issueEmailLink: 'URL of the issue email shown in the Link cell, or null', linkNote: 'Text of the Link cell when there is no link ("Not found in Outlook"), else empty',
      emailCopyLink: 'URL of an email that carries a copy of the minutes (MOMC), or null', emailCopyLabel: 'Label of that copy exactly as in MOMC, e.g. "MOM-03 (26 Oct) email copy"; empty when none',
      actionIds: 'Ids in actions / closedActions whose ref points at this meeting (derived, see actions.meetingIds)', clientActionIds: 'Ids in clientActions whose source is this meeting (derived)',
    },
  }, MOM.map((r, i) => {
    const n = String(+r[0].replace(/\D/g, '')); const cp = MOMC[n];
    const tr = momTable && momTable.rows.find(x => x.cells[0] === r[0]); const linkCol = momTable ? momTable.headers.indexOf('Link') : -1;
    const l = tr && (tr.links || []).find(x => x.col === linkCol && x.url);
    return {
      id: r[0], meetingDateISO: opt(r[1]), issuedISO: opt(r[2]), status: str(r[3]), focus: str(r[4]),
      issueEmailLink: l ? l.url : null, linkNote: tr && !l ? str(tr.cells[linkCol]) : '',
      emailCopyLink: cp ? cp[0] : null, emailCopyLabel: cp ? stripArrow(cp[1]) : '',
      actionIds: allActs.filter(a => a.meetingIds.includes(r[0])).map(a => a.id),
      clientActionIds: [],   // filled below, once clientActions exist
    };
  }));

  const caSeq = {};
  collection('clientActions', {
    title: 'Client action items', source: 'CA',
    what: 'Every point the client side (AICHT and the Operator) must give, taken from MOM-001 to MOM-007, the site visit report and the latest emails. Items owned by GCC are what GCC collects for the client.',
    usedBy: 'Client action items (ca): filter chips Overdue / Open / Partly / Waiting / Delivered or decided, sorted Overdue, Open, Partly, Waiting, then the rest. Shown status = "Overdue" when status is Open and dueISO is before today, else status.',
    fields: {
      id: 'ca-<source slug>-<nn>, nn = position among rows of the same source', source: 'Where the item comes from, as typed: MOM-001 ... MOM-007, Site visit, Email, Addendum (CA[0])', sourceDateText: 'Date of that source as typed, day and month only (CA[1])',
      meetingId: 'meetings.id when source is a MOM number (MOM-001 -> MOM-01), else null. Derived', item: 'What the client gives (CA[2])', owner: 'Who owes it, as typed (CA[3])', dueISO: 'Due date or null (CA[4])',
      status: 'Open, Partly, Waiting, Delivered, Decided or Closed (CA[5]). "Overdue" is never stored; it is computed', evidence: 'Evidence or current position (CA[6])',
    },
  }, CA.map(r => { const s = slug(r[0]); caSeq[s] = (caSeq[s] || 0) + 1; return { id: `ca-${s}-${pad(caSeq[s])}`, source: str(r[0]), sourceDateText: str(r[1]), meetingId: caMeeting(r[0]), item: str(r[2]), owner: str(r[3]), dueISO: opt(r[4]), status: str(r[5]), evidence: str(r[6]) }; }));
  for (const m of data.meetings) m.clientActionIds = data.clientActions.filter(c => c.meetingId === m.id).map(c => c.id);
}

// ---------------------------------------------------------------------------------------------
// 5. forwarding check, disciplines
// ---------------------------------------------------------------------------------------------
{
  const FW = C('FW'), FWL = C('FWL'); const fid = datedIds(FW, 'fw', r => r[0]);
  collection('forwardingCheck', {
    title: 'Forwarding check (client input tracking)', source: 'FW (links from LK.FW, short labels from FWL, both by row index)',
    what: 'Every input GCC received from AICHT or the Operator that Studio Five needs, and whether it reached Studio Five. "Reached" means SF was copied or GCC forwarded it.',
    usedBy: 'Client input tracking (fw): "Not yet sent" rows first, then newest first; counters per status. Look-ahead (la) points at rows by index and labels the link with FWL. Project library (lb) counts rows per party.',
    fields: { id: 'fw-<date>-<nn>', index: '0-based position in FW; lookAhead.forwardingIndexes refers to it', dateISO: 'Date received (FW[0])', item: 'What it is (FW[1])', fromCode: 'A or O (FW[2])', from: 'parties.id', status: 'Reached SF, Not yet sent, Partly or Not for SF (FW[3]); the page prints "Not yet" for "Not yet sent"', note: 'Note (FW[4])', link: 'Source email URL or null (LK.FW[i])', shortLabel: 'Short label used for the link in the look-ahead (FWL[i])' },
  }, FW.map((r, i) => ({ id: fid[i], index: i, dateISO: opt(r[0]), item: str(r[1]), fromCode: r[2], from: partyOf(r[2]), status: str(r[3]), note: str(r[4]), link: opt(LK.FW[i]), shortLabel: str(FWL[i]) })));

  const DSC = C('DSC');
  collection('disciplines', {
    title: 'Discipline status', source: 'DSC (submittals joined from SUB by discipline code)',
    what: 'The design team split by discipline: stages, items that are late and items still to submit. Studio Five leads and is responsible for its sub-consultants.',
    usedBy: 'Discipline status (ds): percent of stages done = round(stages with status Done / stages × 100); each late item shows days late = round((today − dueISO) / 86 400 000).',
    fields: {
      id: 'Discipline code A, S or M (DSC.k)', name: 'Discipline name (DSC.n)', firm: 'Firm responsible (DSC.f)',
      stages: '[{name, dateISO|null, status}] from DSC.stage; status is Done, In progress, Late or Not started',
      lateItems: '[{ref, item, dueISO}] from DSC.late: items past their due date in MOM-06 / MOM-07 or GCC instructions, as of the date in the page note',
      nextItems: '[{ref, item, dueISO|null, dueText}] from DSC.next: still to submit. dueISO is set when the source holds a date; dueText keeps the source text when it is not a date (e.g. "TBC") and is empty otherwise',
      submittalIds: 'submittals.id rows of this discipline (same join as the page)',
    },
  }, DSC.map(d => ({
    id: d.k, name: str(d.n), firm: str(d.f),
    stages: d.stage.map(s => ({ name: str(s[0]), dateISO: opt(s[1]), status: str(s[2]) })),
    lateItems: d.late.map(x => ({ ref: str(x[0]), item: str(x[1]), dueISO: opt(x[2]) })),
    nextItems: d.next.map(x => { const iso = /^\d{4}-\d{2}-\d{2}$/.test(x[2]); return { ref: str(x[0]), item: str(x[1]), dueISO: iso ? x[2] : null, dueText: iso ? '' : str(x[2]) }; }),
    submittalIds: data.submittals.filter(s => s.disciplineCode === d.k).map(s => s.id),
  })));
}

// ---------------------------------------------------------------------------------------------
// 6. programme: comparison sources, milestones, phases, P6 schedules, timeline milestones
// ---------------------------------------------------------------------------------------------
{
  const TSRC = C('TSRC');
  collection('comparisonSources', {
    title: 'Source documents of the programme and cost comparisons', source: 'TSRC, EM',
    what: 'The documents the GCC vs Studio Five comparisons are built on.',
    usedBy: 'Master programme (pg) shows the rows at even positions (programme documents); Cost estimate (ce) shows the rows at odd positions (cost documents). Each card opens the email EM[partyKey].',
    fields: { id: 'tsrc-<partyKey>-<topic>', partyKey: 'sf or gcc (TSRC[0])', partyName: 'Studio Five or GCC (TSRC[1])', topic: 'programme or cost, from the row position exactly as the page splits them', title: 'Document title (TSRC[2])', file: 'File name(s) (TSRC[3])', note: 'When received or issued (TSRC[4])', emailLink: 'Email that carries the file: EM.sf or EM.gcc' },
  }, TSRC.map((r, j) => ({ id: `tsrc-${r[0]}-${j % 2 === 0 ? 'programme' : 'cost'}`, partyKey: r[0], partyName: str(r[1]), topic: j % 2 === 0 ? 'programme' : 'cost', title: str(r[2]), file: str(r[3]), note: str(r[4]), emailLink: opt(EM[r[0]]) })));

  const TK = C('TK'); const tkIds = uniqueIds(TK.map(r => 'tk-' + slug(r[1])));
  collection('programmeMilestones', {
    title: 'Milestones: Studio Five Rev 02 vs GCC master schedule', source: 'TK',
    what: 'Milestone by milestone, the date Studio Five proposes (Baseline Programme Rev 02) against the date in the GCC Project Master Schedule, each with the activity ID or page it comes from.',
    usedBy: 'Master programme (pg), table "Milestones". Difference = round((gccDateISO − sfDateISO) / 86 400 000): 0 "Same day", positive "SF n days earlier", negative "SF n days later", "n/a" when a date is missing. The SF reference is printed as "SF-JGM-PLN-001 Rev02 · <sfRef>", the GCC one as "Master Schedule · <gccRef>".',
    fields: { id: 'tk-<milestone slug>', group: 'Group heading (TK[0])', milestone: 'Milestone (TK[1])', sfDateISO: 'Studio Five date or null (TK[2])', sfRef: 'Where it is in the SF programme (TK[3])', gccDateISO: 'GCC date, or null when the GCC schedule has no such step (TK[4])', gccRef: 'Where it is in the GCC schedule, or the reason there is none (TK[5])', note: 'Note (TK[6])' },
  }, TK.map((r, i) => ({ id: tkIds[i], group: str(r[0]), milestone: str(r[1]), sfDateISO: opt(r[2]), sfRef: str(r[3]), gccDateISO: opt(r[4]), gccRef: str(r[5]), note: str(r[6]) })));

  const GPH = C('GPH'), PTL = C('PTL');
  collection('programmePhases', {
    title: 'Programme phases (bar chart rows)', source: 'GPH.gcc, GPH.sf',
    what: 'Summary phases for each party: the GCC Project Master Schedule and the Studio Five Baseline Programme Rev 02.',
    usedBy: 'Programme diagram on pg, the per-party programme (pg with party GCC or Studio Five), "Where we are" and "Key dates" on the overview (hm) and the programme strip on Project now (pn). hm and pn use the GCC rows only.',
    fields: { id: 'gph-<party>-<phase slug>', party: 'gcc or sf (key of GPH)', partyName: 'GCC or Studio Five (PTL)', order: 'Position in the party list, 0-based', phase: 'Phase name', startISO: 'Start', endISO: 'Finish', activityRef: 'Activity IDs behind the bar' },
  }, Object.keys(GPH).flatMap(k => GPH[k].map((p, i) => ({ id: `gph-${k}-${slug(p[0])}`, party: k, partyName: str(PTL[k]), order: i, phase: str(p[0]), startISO: opt(p[1]), endISO: opt(p[2]), activityRef: str(p[3]) }))));

  const p6 = (name, constName, who) => {
    const rows = C(constName);
    collection(name, {
      title: `Primavera P6 schedule: ${who}`, source: constName,
      what: `WBS elements, activities and milestones of the ${who}, rebuilt on the workspace page from the issued PDF. Durations in working days as issued.`,
      usedBy: 'Primavera P6 schedule (p6): indented by level, bar from start to finish, milestone diamond, red when total float is "0" and the row is not a WBS element. An "A" after a date marks an actual date.',
      fields: {
        id: 'Activity ID or WBS code exactly as issued (col 2)', type: 'W = WBS element, A = activity, M = milestone (col 0)', level: 'Indent level, 1 = top (col 1)', name: 'Activity or WBS name (col 3); a trailing "…" is in the source',
        originalDuration: 'Original duration in working days, number (col 4)', start: 'Start exactly as typed, may end in "A" (col 5)', startISO: 'Start without the "A"', startActual: 'true when start ends in "A" (actual date)',
        finish: 'Finish exactly as typed, may end in "A" (col 6)', finishISO: 'Finish without the "A"', finishActual: 'true when finish ends in "A"', totalFloat: 'Total float exactly as typed: a string of days, or null where the source has none (col 7)',
        order: 'Row position, 0-based; the list order is the WBS order',
      },
    }, rows.map((r, i) => ({ id: str(r[2]), type: r[0], level: r[1], name: str(r[3]), originalDuration: r[4], start: str(r[5]), startISO: opt(str(r[5]).replace(/A$/, '')), startActual: /A$/.test(str(r[5])), finish: str(r[6]), finishISO: opt(str(r[6]).replace(/A$/, '')), finishActual: /A$/.test(str(r[6])), totalFloat: r[7] == null ? null : r[7], order: i })));
  };
  p6('p6Gcc', 'P6G', 'GCC Project Master Schedule (Detailed)');
  p6('p6Sf', 'P6S', 'Studio Five Baseline Programme Rev 02 (P6 Project SF)');

  const MS = C('MS'); const mid = datedIds(MS, 'ms', r => r[0]);
  collection('timelineMilestones', {
    title: 'Timeline milestones', source: 'MS',
    what: 'Near-term meetings and target dates drawn as diamonds above the action timeline.',
    usedBy: 'Timeline (t), group "Schedule milestones": diamond at the date, lozenge with the status (Agreed, Proposed, other).',
    fields: { id: 'ms-<date>-<nn>', dateISO: 'Date (MS[0])', label: 'Milestone text (MS[1])', ref: 'Source reference, shown as the tooltip (MS[2])', status: 'Agreed, Proposed or Shared by SF (MS[3])' },
  }, MS.map((r, i) => ({ id: mid[i], dateISO: opt(r[0]), label: str(r[1]), ref: str(r[2]), status: str(r[3]) })));
}

// ---------------------------------------------------------------------------------------------
// 7. cost: comparison lines, GCC estimate by package, cash flow, summary figures
// ---------------------------------------------------------------------------------------------
{
  const CK = C('CK');
  const ckId = uniqueIds(CK.map(r => `ck-${slug(r[0]).split('-')[0]}-${slug(r[1])}`));
  // variance, % and status are rendered by the page inside tcT('ce'); read them back from that table
  const ceTables = tablesOf(ws.view('ce', 'vs'));
  const variance = (group, item) => {
    const t = ceTables.find(x => x.headers[0] === group && x.headers.includes('Var. %')); if (!t) return null;
    const row = t.rows.find(x => x.cells[0] === item); if (!row) return null;
    return { varianceText: row.cells[t.headers.indexOf('Variance')], variancePctText: row.cells[t.headers.indexOf('Var. %')], status: row.cells[t.headers.indexOf('Status')] };
  };
  collection('costLines', {
    title: 'MEP cost comparison lines: GCC budget vs Studio Five estimate', source: 'CK (page-rendered variance read from the Cost estimate view)',
    what: 'Line by line, the Studio Five preliminary MEP estimate against the GCC Order of Cost Estimate Rev.00, each value with the line it comes from. EGP, excluding VAT.',
    usedBy: 'Cost estimate (ce): bar chart of the Resort lines, variance report per group, "References by document". Variance = sfEGP − gccEGP; % = variance / gccEGP × 100; status: within ±10% "Within ±10%", up to 25% "Review", above "Reconcile", "Not comparable" when a side is null.',
    fields: {
      id: 'ck-<group first word>-<item slug>', group: 'Resort MEP (208 rooms) or Staff accommodation MEP (CK[0])', item: 'Line item (CK[1])', sfEGP: 'Studio Five amount in EGP, or null when not priced (CK[2])', sfRef: 'Line in the Studio Five estimate (CK[3])',
      gccEGP: 'GCC amount in EGP, or null when not priced on its own (CK[4])', gccRef: 'Line in the GCC OCE Rev.00 (CK[5])', note: 'Comment (CK[6])',
      pageVariance: 'What the page prints for this line: {varianceText, variancePctText, status}, e.g. "+7.98M", "+17%", "Review". Rounded for display by the page; compute from sfEGP and gccEGP when an exact figure is needed',
    },
  }, CK.map((r, i) => { const v = variance(r[0], r[1]); if (!v) warn(`costLines: no rendered variance row for "${r[1]}"`); return { id: ckId[i], group: str(r[0]), item: str(r[1]), sfEGP: opt(r[2]), sfRef: str(r[3]), gccEGP: opt(r[4]), gccRef: str(r[5]), note: str(r[6]), pageVariance: v }; }));

  const GT = C('GT');
  collection('estimatePackages', {
    title: 'GCC estimate by package (OCE Rev.00)', source: 'GT',
    what: 'The elements of the GCC Order of Cost Estimate GCC-JGM-COST-OCE-001 Rev.00, base cost in EGP excluding VAT. Their sum is the base scope.',
    usedBy: 'BOQ (bq) "GCC priced BOQ summary", Cost estimate for GCC (bar chart), and the budget on each zone in Project now. Share = amountEGP / sum of all rows × 100, one decimal.',
    fields: { id: 'gt-<nn>-<name slug>', order: 'Position, 0-based', name: 'Element (GT[0])', amountEGP: 'Base amount in EGP (GT[1])' },
  }, GT.map((r, i) => ({ id: `gt-${pad(i + 1)}-${slug(r[0])}`, order: i, name: str(r[0]), amountEGP: r[1] })));

  const CF = C('CF'); const series = Object.keys(CF).filter(k => k !== 'm');
  collection('cashFlow', {
    title: 'Construction cash flow forecast', source: 'CF',
    what: 'Indicative monthly spend in EGP million, including the 25% contingency and 15% escalation, per package. A GCC planning forecast for funding, not a contractor payment schedule.',
    usedBy: 'Cost estimate (ce): stacked columns per month, S-curve of the running total, table with row and column totals (one decimal).',
    fields: { id: 'cf-<month slug>', order: 'Position, 0-based', month: 'Month label as typed (CF.m)', p0: 'P0 mock-up rooms, EGP million (CF.P0)', p1: 'P1 resort components, EGP million (CF.P1)', p2: 'P2 staff accommodation, EGP million (CF.P2)' },
  }, CF.m.map((m, i) => { const row = { id: 'cf-' + slug(m), order: i, month: str(m) }; for (const k of series) row[k.toLowerCase()] = CF[k][i]; return row; }));

  // headline figures typed inside render functions: read them from what the page renders
  const sum = [];
  const bq = tablesOf(ws.view('bq', 'vs')).find(t => t.headers[0] === 'Element' && t.headers[1] === 'Amount');
  const packageNames = new Set(GT.map(r => r[0]));
  if (bq) for (const r of bq.rows) { if (packageNames.has(r.cells[0])) continue; const n = /^EGP ([\d,]+)$/.exec(r.cells[1]); sum.push({ id: 'cs-' + slug(r.cells[0]), label: r.cells[0], valueText: r.cells[1], amountEGP: n ? Number(n[1].replace(/,/g, '')) : null, sourceView: 'bq', sourceBlock: 'GCC priced BOQ summary (OCE Rev.00)' }); }
  else warn('costSummary: BOQ summary table not found in view bq');
  const ceBlocks = blocksOf(ws.view('ce', 'vs'), { stubTables: true });
  const firstCost = ceBlocks.findIndex(b => b.type === 'heading' && b.text === 'Cost summary');
  if (firstCost >= 0) for (let i = firstCost + 1; i < ceBlocks.length && ceBlocks[i].type === 'card'; i++) {
    const p = ceBlocks[i].parts || []; const label = (p.find(x => x.tag === 'text') || {}).text, val = (p.find(x => x.tag === 'b') || {}).text;
    if (label && val) sum.push({ id: 'cs-ce-' + slug(label), label, valueText: val, amountEGP: null, sourceView: 'ce', sourceBlock: 'Cost summary' });
  } else warn('costSummary: "Cost summary" cards not found in view ce');
  // the old cost view (costT, key "m") is the only place that types the Studio Five MEP totals and the optional items
  // as full EGP figures: read the literals from the function text in workspace.html
  const costSrc = String(ws.get('costT'));
  const lit = [...costSrc.matchAll(/<div>([^<$]+)<b>\$\{M\((\d+)\)\}<\/b><\/div>/g), ...costSrc.matchAll(/<td>([^<$]+)<\/td><td[^>]*>\$\{M\((\d+)\)\}<\/td>/g)];
  if (!lit.length) warn('costSummary: no figures found in the text of costT()');
  for (const m of lit) sum.push({ id: 'cs-m-' + slug(m[1]), label: m[1], valueText: tidy(ws.call('M', Number(m[2]))), amountEGP: Number(m[2]), sourceView: 'm', sourceBlock: 'costT() function text' });
  collection('costSummary', {
    title: 'Cost summary figures', source: 'Figures typed inside the render functions bqT(), costChartsT() and costT(): read from the rendered views bq and ce, and from the text of costT()',
    what: 'Headline figures of the GCC Order of Cost Estimate Rev.00 (base cost, contingency, escalation, total budget, optional items, grand total) and the two Studio Five MEP totals. EGP excluding VAT. The same figure appears more than once when more than one view prints it; the rows agree.',
    usedBy: 'BOQ (bq) summary rows under the packages; Cost estimate (ce) "Cost summary" strip; the old cost view "m" (costT), which cannot be opened but holds the full EGP figures for the Studio Five MEP totals and the optional items.',
    fields: { id: 'cs-<label slug> (from bq), cs-ce-<label slug> (from ce) or cs-m-<label slug> (from costT)', label: 'Label as printed', valueText: 'Value as the page prints it ("EGP 214,740,285" on bq; millions with at most two decimals elsewhere, e.g. "40.74M")', amountEGP: 'Exact EGP amount as a number when the source holds the full figure (bq rows and costT rows); null for the ce cards, which are typed in millions only', sourceView: 'Workspace view key the figure comes from (m = the old cost view)', sourceBlock: 'Heading it sits under, or "costT() function text"' },
  }, sum);
}

// ---------------------------------------------------------------------------------------------
// 8. look-ahead
// ---------------------------------------------------------------------------------------------
{
  const LA = C('LA'); const rows = []; const dayIds = uniqueIds(LA.map(d => 'la-' + slug(d.d)));
  LA.forEach((d, di) => d.t.forEach((r, si) => {
    const act = data.actions.find(a => a.id === r[1]);
    rows.push({
      id: `${dayIds[di]}-${pad(si + 1)}`, day: str(d.d), dayTag: str(d.tag), dayOrder: di, slotOrder: si,
      time: str(r[0]), itemRef: str(r[1]), actionId: act ? act.id : null, title: str(r[2]), kind: str(r[3]),
      forwardingIndexes: r[4], forwardingIds: r[4].map(i => (data.forwardingCheck[i] ? data.forwardingCheck[i].id : null)), note: str(r[5]),
    });
  }));
  collection('lookAhead', {
    title: 'Look-ahead plan', source: 'LA (one row per time slot; FW rows joined by index)',
    what: 'GCC\'s plan for the coming working days (Sunday to Thursday), a time slot for each action.',
    usedBy: 'Look-ahead (la): one table per day with the day tag; a row opens the action when itemRef is an open action; links come from the action\'s refLinks plus the forwarding rows; the last cell shows "Overdue" or the action status.',
    fields: {
      id: 'la-<day slug>-<nn>', day: 'Day heading as typed, e.g. "Sun 29 Nov", "6 to 10 Dec" (LA.d)', dayTag: 'Tag of the day (LA.tag)', dayOrder: 'Position of the day, 0-based', slotOrder: 'Position inside the day, 0-based',
      time: 'Time slot or day text as typed (col 0)', itemRef: 'Action key, or a local key such as FW-1 or WK-1 that is not an action (col 1)', actionId: 'actions.id when itemRef is an open action, else null', title: 'What to do (col 2)', kind: 'Send, Meeting, Chase or Review (col 3)',
      forwardingIndexes: 'Indexes into FW exactly as typed (col 4)', forwardingIds: 'forwardingCheck.id for those indexes', note: 'Note (col 5)',
    },
  }, rows);
}

// ---------------------------------------------------------------------------------------------
// 9. consultant tender: correspondence and bidders
// ---------------------------------------------------------------------------------------------
{
  const GTR = C('GTR'), GF = C('GF');
  const gid = uniqueIds(GTR.map(r => 'gtr-' + r[0].replace(/[-:]/g, '').replace('T', '-')));
  collection('tenderCorrespondence', {
    title: 'Consultant tender correspondence log', source: 'GTR',
    what: 'All tender-stage emails in GCC\'s Outlook, from the invitations of 31 Aug 2026 to the Letter of Award for Studio Five.',
    usedBy: 'Consultant tender correspondence log (ra): filter by firm; Consultant RFP (rp) counts emails per type for each tender stage.',
    fields: { id: 'gtr-<yyyymmdd>-<hhmm>', dateTime: 'Date and time exactly as typed, local, no zone (GTR[0])', dateISO: 'Date part', time: 'Time part hh:mm', from: 'Sender as typed (GTR[1])', to: 'Recipient as typed (GTR[2])', description: 'What the email is (GTR[3])', link: 'Outlook URL (GTR[4])', type: 'Tender, Invitation, Reply, Query, Submission, Clarification, BAFO, Evaluation or Award (GTR[5])' },
  }, GTR.map((r, i) => ({ id: gid[i], dateTime: str(r[0]), dateISO: r[0].slice(0, 10), time: r[0].slice(11), from: str(r[1]), to: str(r[2]), description: str(r[3]), link: opt(r[4]), type: str(r[5]) })));

  const bt = tablesOf(ws.call('gtrT')).find(t => t.headers[0] === 'Firm');
  if (!bt) warn('bidders: "Bidders at a glance" table not found in gtrT()');
  const cell = (firm, h) => { const row = bt && bt.rows.find(x => x.cells[0] === firm); return row ? row.cells[bt.headers.indexOf(h)] : ''; };
  collection('bidders', {
    title: 'Design consultant bidders', source: 'GF (flags read from the "Bidders at a glance" table rendered by gtrT())',
    what: 'The firms invited to the design consultancy tender and what GCC\'s Outlook holds for each. A dash means that email is not in GCC\'s Outlook, not that the firm did not submit.',
    usedBy: 'Consultant tender correspondence log (ra), table "Bidders at a glance", and the firm filter chips.',
    fields: { id: 'bidder-<firm slug>', firm: 'Firm name (GF)', invited: 'true when an Invitation email to the firm is in GTR', replied: 'true when a Reply email from the firm is in GTR', proposalEmailInOutlook: 'true when a Submission email from or to the firm is in GTR', bafo: 'true when a BAFO email from the firm is in GTR', outcome: 'Awarded or Not awarded, as printed', correspondenceIds: 'tenderCorrespondence.id rows where the firm is sender or recipient' },
  }, GF.map(f => ({ id: 'bidder-' + slug(f), firm: f, invited: cell(f, 'Invited') === '✓', replied: cell(f, 'Replied') === '✓', proposalEmailInOutlook: cell(f, 'Proposal email in Outlook') === '✓', bafo: cell(f, 'BAFO') === '✓', outcome: cell(f, 'Outcome'), correspondenceIds: data.tenderCorrespondence.filter(r => r.from === f || r.to === f).map(r => r.id) })));
}

// ---------------------------------------------------------------------------------------------
// 10. risks, issues, decisions
// ---------------------------------------------------------------------------------------------
{
  const RA = C('RA'), RISK = C('RISK'), ISS = C('ISS'), DEC = C('DEC');
  collection('risks', {
    title: 'Risk register', source: 'RA (this is the list the page renders; RAF is RA filtered by owner)',
    what: 'All project risks with likelihood, impact, response, action and owner. Reviewed at each weekly meeting.',
    usedBy: 'Risk assessment (rk), Risk register (rr), Mitigation plan (rm). Score = likelihood × impact; High at 15 or more, Medium 8 to 14, Low under 8; lists are sorted by score, highest first. With the party switch, GCC shows rows whose owner contains "GCC", Studio Five those containing "Studio Five".',
    fields: {
      id: 'Risk id (RA[0])', risk: 'Risk text (RA[1])', category: 'Category (RA[2])', likelihood: '1 Rare to 5 Almost certain (RA[3])', impact: '1 Negligible to 5 Severe (RA[4])', response: 'Mitigate, Avoid or Accept (RA[5])', action: 'Mitigation action (RA[6])', owner: 'Owner as typed (RA[7])', status: 'Status (RA[8])', trend: '↔ steady, ↑ rising, or New (RA[9])',
      score: 'likelihood × impact, from the page function rsc()', rating: 'High, Medium or Low, from the page function rlv(score)', issueIds: 'issues.id rows linked to this risk (issues.linkedRiskId)',
    },
  }, RA.map(r => ({ id: r[0], risk: str(r[1]), category: str(r[2]), likelihood: r[3], impact: r[4], response: str(r[5]), action: str(r[6]), owner: str(r[7]), status: str(r[8]), trend: str(r[9]), score: ws.call('rsc', r), rating: ws.call('rlv', ws.call('rsc', r)), issueIds: ISS.filter(i => i[5] === r[0]).map(i => i[0]) })));

  collection('risksLegacy', {
    title: 'Earlier risk list (not rendered)', source: 'RISK',
    what: 'An earlier, shorter risk list that is still declared in workspace.html. No render function reads it: every risk view uses RA. Kept for traceability; use `risks`.',
    usedBy: 'Not used by any view. Its ids are the first ids of RA; where the wording differs it is listed under "Differences inside workspace.html".',
    fields: { id: 'Risk id (RISK[0])', risk: 'Risk text (RISK[1])', category: 'Category (RISK[2])', col3: 'First rating word (High / Medium). No render function reads RISK, so whether this is likelihood or impact is not stated anywhere', col4: 'Second rating word (High / Medium); meaning not stated, see col3', action: 'Mitigation action (RISK[5])', owner: 'Owner (RISK[6])', status: 'Status (RISK[7])' },
  }, RISK.map(r => ({ id: r[0], risk: str(r[1]), category: str(r[2]), col3: str(r[3]), col4: str(r[4]), action: str(r[5]), owner: str(r[6]), status: str(r[7]) })));

  collection('issues', {
    title: 'Issues log', source: 'ISS',
    what: 'Risks that have already happened and need action now.',
    usedBy: 'Issues log (ri). With the party switch, GCC shows rows whose owner contains "GCC", Studio Five those containing "Studio Five".',
    fields: { id: 'Issue id (ISS[0])', issue: 'Issue text (ISS[1])', category: 'Category (ISS[2])', priority: 'High, Medium or Low (ISS[3])', owner: 'Owner (ISS[4])', linkedRiskId: 'risks.id (ISS[5])', sourceLink: 'Source email URL or null (ISS[6])' },
  }, ISS.map(r => ({ id: r[0], issue: str(r[1]), category: str(r[2]), priority: str(r[3]), owner: str(r[4]), linkedRiskId: opt(r[5]), sourceLink: opt(r[6]) })));

  collection('decisions', {
    title: 'Decision log', source: 'DEC',
    what: 'Decisions agreed on the project, with who made them and the record.',
    usedBy: 'Decision log (dl): ID, Decision, By, Date, Status, Record.',
    fields: { id: 'Decision id (DEC[0])', decision: 'Decision text (DEC[1])', by: 'Who decided (DEC[2])', dateText: 'Date as typed, e.g. "22 Nov 2026"; empty when the source has none (DEC[3])', dateISO: 'dateText as ISO when it is a full date, else null', status: 'Status (DEC[4])', recordLink: 'Email that records it, or null (DEC[5])' },
  }, DEC.map(r => ({ id: r[0], decision: str(r[1]), by: str(r[2]), dateText: str(r[3]), dateISO: isoFromText(r[3]), status: str(r[4]), recordLink: opt(r[5]) })));
}

// ---------------------------------------------------------------------------------------------
// 11. BOQ tracker
// ---------------------------------------------------------------------------------------------
{
  const BQD = C('BQD'); const seq = {};
  const gccT = tablesOf(ws.call('bqD', 'gcc')).find(t => t.headers[0] === 'Package');
  const gccLink = item => { const r = gccT && gccT.rows.find(x => x.cells[1] === item); const l = r && (r.links || []).find(x => x.url); return l ? l.url : null; };
  collection('boqTracker', {
    title: 'BOQ tracker', source: 'BQD (GCC source link read from the table rendered by bqD("gcc"))',
    what: 'For each package and trade: what Studio Five has submitted as a bill of quantities, what is due, and whether GCC has priced it in the OCE Rev.00.',
    usedBy: 'BOQ (bq), table "BOQ tracker: what exists, who submitted it, what is due". Counters: SF BOQs received = rows with sfStatus Received, out of (rows − 1); Partial; Not submitted; GCC priced = rows with gccStatus Priced.',
    fields: {
      id: 'bq-<package code>-<nn>', package: 'Package as typed: P0 Mock-up rooms, P1 Resort, P2 Staff accommodation, P3 Spa (BQD[0])', item: 'Trade or item (BQD[1])', sfStatus: 'Studio Five status: Received, Pending, Partial, Not submitted or Not required (BQD[2])', sfSubmitted: 'What was submitted, "–" when nothing (BQD[3])',
      sfSubmittedDateText: 'When it was submitted, as typed; may be "See email" or empty (BQD[4])', sfDueText: 'Submission due, as typed (BQD[5])', gccStatus: 'GCC status: Priced, Not priced or N/A (BQD[6])', gccLevelOfDetail: 'GCC level of detail (BQD[7])', sfSourceLink: 'Source email for the Studio Five side, or null (BQD[8])',
      gccSourceLink: 'Source email the page shows for the GCC side (the OCE Rev.00 email, shown when gccStatus is Priced), or null',
    },
  }, BQD.map(r => { const p = slug(r[0]).split('-')[0]; seq[p] = (seq[p] || 0) + 1; return { id: `bq-${p}-${pad(seq[p])}`, package: str(r[0]), item: str(r[1]), sfStatus: str(r[2]), sfSubmitted: str(r[3]), sfSubmittedDateText: str(r[4]), sfDueText: str(r[5]), gccStatus: str(r[6]), gccLevelOfDetail: str(r[7]), sfSourceLink: opt(r[8]), gccSourceLink: gccLink(r[1]) }; }));
}

// ---------------------------------------------------------------------------------------------
// 12. place: zones, master plan, site zones, site walk, map links, Studio Five documents
// ---------------------------------------------------------------------------------------------
{
  const ZN = C('ZN'); const ST = { d: 'done', a: 'active', n: 'notStarted' };
  const media = m => { const sfd = m[2] && m[2].startsWith('sfd:') ? m[2].slice(4) : null; return { title: str(m[0]), note: str(m[1]), ref: str(m[2]), sfDocumentId: sfd, url: sfd ? SP(SFD[sfd]) : opt(m[2]) }; };
  collection('zones', {
    title: 'Project zones (Project now)', source: 'ZN (links through SFD and the page function SP)',
    what: 'The scope zones of the project with package, GCC budget, scope, stage strip and where each stands now.',
    usedBy: 'Project now (pn): zone chips and the detail panel. A zone is "early package running" for P0, "in design" when a stage is active, else "not started". The budget line is shown only when budgetEGP is not 0. "Current" shows the active stage name, or "Not started".',
    fields: {
      id: 'Zone key (key of ZN)', order: 'Position, 0-based', name: 'Zone name (n)', package: 'Package line (p)', budgetEGP: 'GCC estimate OCE Rev.00 in EGP (b); 0 means no figure is shown', scope: 'Scope text (sc)',
      stages: '[{name, code, state}] from st: code d/a/n as typed, state done/active/notStarted', now: 'Where it stands now (now)',
      before: '{title, note, ref, sfDocumentId, url} from bf; url null when nothing is on file', after: '{title, note, ref, sfDocumentId, url} from af; ref "sfd:<key>" points at sfDocuments and url is the SharePoint file',
      detailView: 'Workspace view key the panel links to (v)',
    },
  }, Object.keys(ZN).map((k, i) => { const z = ZN[k]; return { id: k, order: i, name: str(z.n), package: str(z.p), budgetEGP: z.b, scope: str(z.sc), stages: z.st.map(s => ({ name: str(s[0]), code: s[1], state: ST[s[1]] || str(s[1]) })), now: str(z.now), before: media(z.bf), after: media(z.af), detailView: str(z.v) }; }));

  const MPE = C('MPE');
  collection('masterPlanElements', {
    title: 'Master plan elements (Studio Five Rev 01)', source: 'MPE',
    what: 'The numbered elements of the Studio Five resort master plan, concept design Rev 01 (16 Nov 2026), with a one-line description. Numbers follow the Studio Five legend.',
    usedBy: 'Master plan (mp): numbered schematic and element panel. The page says positions on its schematic are indicative, not to scale.',
    fields: { id: 'Element number on the Studio Five plan, two digits (key of MPE)', name: 'Element name', description: 'Description' },
  }, Object.keys(MPE).sort().map(k => ({ id: k, name: str(MPE[k][0]), description: str(MPE[k][1]) })));

  const MPK = C('MPK');
  collection('masterPlanKeys', {
    title: '"Start from above" plan keys (GCC 3D plan)', source: 'MPK',
    what: 'Numbered markers on the GCC 3D plan image assets/gp-top.jpg ("3D plan by GCC, not to scale"). This numbering is the page\'s own and differs from the Studio Five legend in masterPlanElements.',
    usedBy: 'The "Start from above" overlay (mpOpen): marker at xPct/yPct of the image; a tap runs target ("cv:n" opens a 360 view, "dv:n" opens site walk stop n).',
    fields: { id: 'Marker number as typed, two digits (MPK[0])', xPct: 'Left position, percent of image width (MPK[1])', yPct: 'Top position, percent of image height (MPK[2])', name: 'Place name (MPK[3])', actionLabel: 'What the tap does, as printed (MPK[4])', target: 'Target as typed: "cv:<n>" or "dv:<n>" (MPK[5])', image: 'Image the markers sit on, as written in mpOpen()' },
  }, MPK.map(m => ({ id: m[0], xPct: m[1], yPct: m[2], name: str(m[3]), actionLabel: str(m[4]), target: str(m[5]), image: (/src="([^"]+)" alt="Master plan"/.exec(String(ws.get('mpOpen'))) || [])[1] || null })));

  const SVZ = C('SVZ');
  collection('siteZones', {
    title: 'Site zones on the satellite view', source: 'SVZ',
    what: 'Zones of the existing resort drawn over the satellite image assets/gl-layout.jpg, each with the project it belongs to and its design stage.',
    usedBy: 'Site location (sv): clickable overlay (SVG viewBox 0 0 522 635 stretched over the image) and the "Selected zone" panel.',
    fields: { id: 'Zone key (SVZ[0])', name: 'Zone name (SVZ[1])', project: 'Project it belongs to (SVZ[2])', shapeSvg: 'SVG shape in the 522 × 635 overlay, as typed (SVZ[3])', description: 'What is there (SVZ[4])', stage: 'Design stage text (text of SVZ[5])', stageTone: 'Lozenge colour class of SVZ[5]: w amber, d green, g green, p blue, r red', note: 'Note (SVZ[6])' },
  }, SVZ.map(r => { const n = parseHtml(r[5]); const sp = findAll(n, x => x.tag === 'span')[0]; return { id: r[0], name: str(r[1]), project: str(r[2]), shapeSvg: str(r[3]), description: str(r[4]), stage: textOf(n), stageTone: sp ? cls(sp).replace(/\bloz\b/, '').trim() : '', note: str(r[6]) }; }));

  const DVS = C('DVS');
  const afu = z => { if (z.afu) { const m = /^SP\('(.*)'\)$/.exec(z.afu); if (m) return SP(m[1]); warn(`siteWalk: unreadable afu on ${z.k}`); return null; } return z.af ? SP(SFD[z.af]) : null; };
  collection('siteWalk', {
    title: 'Site walk stops (before and after)', source: 'DVS',
    what: 'The stops of the guided walk: what stands there today, what the project changes, the decisions and Operator comments to date, the history from existing to current coordination, and the photos and renders for each.',
    usedBy: 'The full-screen walk (dvOpen / dvGo): Before / Compare / After, brief and history panel, status chips, site-visit thumbnails, pin on the layout plan.',
    fields: {
      id: 'Slug of the stop key', order: 'Stop position, 0-based (the index dvGo takes)', key: 'Stop key as typed (k)', title: 'Title (t)', today: 'What is there today (p)', after: 'What the project changes (ch)',
      image: 'Main "before" image (img)', image2: 'Second "before" image shown on the right 40%, or null (img2)', mapPin: '{xPct, yPct} of the pin on assets/gl-layout.jpg, or null when the stop is off that plan (map)',
      briefHeading: 'Heading of the brief panel (bh); empty when the stop has no brief', brief: 'Bullet list of decisions and comments to date (brief)',
      history: '[{stage, text, tone, tag}] from hx: stage label, text, colour class (d green, w grey) and the tag printed beside the stage', chips: '[{label, tone}] status chips from st (tone w amber, d grey)',
      afterDocumentId: 'sfDocuments.id of the design document (af), or null', afterLabel: 'Label of the "after" document or its status (afl)', afterUrl: 'SharePoint URL of that document (from afu or af), or null',
      siteVisitPhotos: '[{src, caption}] from sv; the page captions them "Site visit evidence · 17 Aug 2026 · approximate viewpoint based on site documentation"', renders: '[{src, caption, isPlan}] from ren; isPlan true marks a drawing rather than a render',
    },
  }, DVS.map((z, i) => ({
    id: slug(z.k), order: i, key: str(z.k), title: str(z.t), today: str(z.p), after: str(z.ch), image: opt(z.img), image2: opt(z.img2), mapPin: z.map ? { xPct: z.map[0], yPct: z.map[1] } : null,
    briefHeading: str(z.bh), brief: z.brief || [], history: (z.hx || []).map(h => ({ stage: str(h[0]), text: str(h[1]), tone: str(h[2]), tag: str(h[3]) })), chips: (z.st || []).map(c => ({ label: str(c[0]), tone: str(c[1]) })),
    afterDocumentId: opt(z.af), afterLabel: str(z.afl), afterUrl: afu(z),
    siteVisitPhotos: (z.sv || []).map(v => ({ src: v[0], caption: str(v[1]) })), renders: (z.ren || []).map(v => ({ src: v[0], caption: str(v[1]), isPlan: !!v[2] })),
  })));

  const GE = C('GE');
  collection('mapLinks', {
    title: 'Map links', source: 'GE',
    what: 'Google Earth and Google Maps links for the resort and the staff accommodation site. The coordinates are inside the URLs.',
    usedBy: 'Site location (sv) and the staff photo caption on Project now (pn).',
    fields: { id: 'Key of GE: proj (GCC Google Earth project), resE / resM (resort in Earth / Maps), stE / stM (staff site in Earth / Maps)', url: 'URL', lat: 'Latitude read from the URL, or null', lng: 'Longitude read from the URL, or null' },
  }, Object.keys(GE).map(k => { const m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(GE[k]); return { id: k, url: GE[k], lat: m ? Number(m[1]) : null, lng: m ? Number(m[2]) : null }; }));

  collection('sfDocuments', {
    title: 'Studio Five design documents on SharePoint', source: 'SFD (URL through the page function SP)',
    what: 'SharePoint paths of the Studio Five presentations the page links to.',
    usedBy: 'Renders and presentations (rn), Master plan (mp), zones (pn) and the site walk. Links open only for people with access to the GCC Technical Office site.',
    fields: { id: 'Key of SFD', path: 'Path under the project root folder on SharePoint', url: 'Full SharePoint URL' },
  }, Object.keys(SFD).map(k => ({ id: k, path: SFD[k], url: SP(SFD[k]) })));
}

// ---------------------------------------------------------------------------------------------
// 13. media registers: 360 tour, growth sequences, room gallery, film chapters, concept views
// ---------------------------------------------------------------------------------------------
{
  const PVS = C('PVS');
  collection('tour360', {
    title: '360° tour views', source: 'PVS',
    what: 'Views of the 360° viewer: for each place the panorama shown as "After", and where they exist the "Before" panorama, the site photo and the GCC renders.',
    usedBy: 'pvOpen / pvGo. "Before" shows sitePhoto (flat photo, captioned "Before · the site today (site photo)") when present, else beforePano. "After" shows gccConceptRender as a flat image captioned "After · GCC concept render · for discussion" when present, else the panorama. The caption reads "After: 360° render by Studio Five" when studioFiveRender is true, "After: GCC 3D model of the site" when only a before panorama exists, else "360° design view by Studio Five". The button bar leaves out views whose panorama is under assets/p360/ and that have no gccConceptRender.',
    fields: { id: 'View key (key of PVS)', order: 'Position, 0-based', title: 'Title (t)', pano: 'Main panorama (f)', studioFiveRender: 'true when s5 is 1', gccModelPano: 'GCC 3D model panorama, or null (m)', sitePhoto: 'Site photo for "Before", or null (ph)', beforePano: '"Before" panorama, or null (b)', gccConceptRender: 'GCC concept render shown flat as "After", or null (fa)', flagX: 'true when x is 1. No function reads x, so its meaning is not stated (the rows that carry it are the ones listed after the "Landscape design" label in the button bar)' },
  }, Object.keys(PVS).map((k, i) => { const z = PVS[k]; return { id: k, order: i, title: str(z.t), pano: opt(z.f), studioFiveRender: z.s5 === 1, gccModelPano: opt(z.m), sitePhoto: opt(z.ph), beforePano: opt(z.b), gccConceptRender: opt(z.fa), flagX: z.x === 1 }; }));

  const GW = C('GW');
  collection('growthSequences', {
    title: '"Today to design" image sequences', source: 'GW',
    what: 'Places with a 16-frame sequence from "Today" to "The design".',
    usedBy: 'gwGo / gwDraw: sprite assets/grow/<key>.webp, 4 × 4 frames; label "Today" at frame 0, "Building…" between, "The design" at the end.',
    fields: { id: 'Sequence key (GW[0])', order: 'Position, 0-based', label: 'Tab label (GW[1])', sprite: 'Sprite path the page builds: assets/grow/<key>.webp' },
  }, GW.map((g, i) => ({ id: g[0], order: i, label: str(g[1]), sprite: `assets/grow/${g[0]}.webp` })));

  const FLT = C('FLT');
  collection('roomGallery', {
    title: 'Room types gallery', source: 'FLT',
    what: 'Studio Five images by room type: family room, standard room, and the materials and colours board (material codes M-01 to M-09, colours, FF&E concepts).',
    usedBy: '"Explore room types" in the film (flRooms / flType / flView); caption "<group> · <caption> · Design by Studio Five".',
    fields: { id: 'Slug of the group name', order: 'Position, 0-based', name: 'Group name (n)', has360: 'true when pv is 1: the group offers the 360° view', images: '[{src, caption}] from v' },
  }, FLT.map((t, i) => ({ id: slug(t.n), order: i, name: str(t.n), has360: t.pv === 1, images: t.v.map(x => ({ src: x[0], caption: str(x[1]) })) })));

  const FLC = C('FLC');
  collection('filmChapters', {
    title: 'Film chapters', source: 'FLC',
    what: 'Chapter buttons of the opening film and the frame each one jumps to.',
    usedBy: 'flSeek(i) in the film controls.',
    fields: { id: 'flc-<label slug>', order: 'Position, 0-based', label: 'Chapter label (FLC[0])', frame: 'Frame index the chapter jumps to (FLC[1])' },
  }, FLC.map((c, i) => ({ id: 'flc-' + slug(c[0]), order: i, label: str(c[0]), frame: c[1] })));

  // the captions of the opening film are typed inside dvR(): open the film in the loader and read what it renders
  let film = null;
  try { ws.call('dvOpen'); film = parseHtml(ws.get('document').getElementById('dv').innerHTML); } catch (e) { warn(`filmCaptions: the film did not render (${e.message})`); }
  const piece = (n, c) => { const x = findAll(n, y => hasClass(y, c))[0]; return x ? textOf(x) : ''; };
  const tagText = (n, t) => { const x = n.children.find(y => typeof y !== 'string' && y.tag === t); return x ? textOf(x) : ''; };
  const capRows = [];
  if (film) {
    const intro = findAll(film, x => hasClass(x, 'flin2'))[0];
    if (intro) capRows.push({ id: 'film-intro', kind: 'intro', fromFrame: null, toFrame: null, kicker: piece(intro, 'flk'), title: piece(intro, 'flt'), text: ['flsc', 'flpm', 'flby', 'flcl'].map(c => piece(intro, c)).filter(Boolean).join(' | ') });
    findAll(film, x => hasClass(x, 'flcap') && x.attrs['data-a'] !== undefined).forEach((c, i) => capRows.push({ id: 'film-cap-' + pad(i + 1), kind: 'caption', fromFrame: Number(c.attrs['data-a']), toFrame: Number(c.attrs['data-b']), kicker: tagText(c, 'small'), title: tagText(c, 'b'), text: tagText(c, 'span') }));
    const rc = findAll(film, x => hasClass(x, 'flrc'))[0];
    if (rc) capRows.push({ id: 'film-room-types', kind: 'roomTypes', fromFrame: null, toFrame: null, kicker: tagText(rc, 'small'), title: tagText(rc, 'b'), text: tagText(rc, 'span') });
    const end = findAll(film, x => hasClass(x, 'flend'))[0];
    if (end) capRows.push({ id: 'film-end', kind: 'end', fromFrame: null, toFrame: null, kicker: piece(end, 'dvkick'), title: piece(end, 'dvt'), text: findAll(end, x => x.tag === 'button').map(textOf).join(' | ') });
    const note = findAll(film, x => hasClass(x, 'flnote'))[0];
    if (note) capRows.push({ id: 'film-note', kind: 'note', fromFrame: null, toFrame: null, kicker: '', title: '', text: textOf(note) });
  }
  collection('filmCaptions', {
    title: 'Opening film: captions and cards', source: 'Text typed inside dvR(), read from the film overlay the page renders (dvOpen)',
    what: 'The words of the opening film: the intro card, the timed captions, the room-types caption, the end card and the note that says what the imagery is.',
    usedBy: 'The film overlay. A caption fades in over 4 frames from fromFrame and out over 4 frames before toFrame. The note shown is the one for the master-plan part of the film; flInit() swaps it for a family-room wording from frame 166.',
    fields: { id: 'film-intro, film-cap-<nn>, film-room-types, film-end or film-note', kind: 'intro, caption, roomTypes, end or note', fromFrame: 'First frame of a timed caption (data-a), else null', toFrame: 'Last frame of a timed caption (data-b), else null', kicker: 'Small line above the title', title: 'Main line; empty where the page fills it at run time', text: 'Body text; for the intro and the end card, the remaining lines or button labels joined with " | "' },
  }, capRows);

  const CVS = C('CVS');
  collection('conceptViews', {
    title: 'Concept image viewer (switched off)', source: 'CVS',
    what: 'Flat concept images (assets/cv/<key>.jpg) with hotspots that jump between them. The viewer labels them "Concept imagery, AI-generated · not the approved design". cvOpen() now returns pvOpen("s_pool") on its first line, so this viewer no longer opens.',
    usedBy: 'Not reachable: cvOpen() hands over to the 360° tour before using CVS.',
    fields: { id: 'Image key (k)', order: 'Position, 0-based; hotspot targets refer to it', title: 'Title (t)', image: 'Image path the page builds: assets/cv/<key>.jpg', width: 'Image width in px (w)', height: 'Image height in px (h)', hotspots: '[{targetOrder, targetId, x, y}] from l: jump target and position as a fraction of width and height' },
  }, CVS.map((z, i) => ({ id: z.k, order: i, title: str(z.t), image: `assets/cv/${z.k}.jpg`, width: z.w, height: z.h, hotspots: z.l.map(l => ({ targetOrder: l[0], targetId: CVS[l[0]] ? CVS[l[0]].k : null, x: l[1], y: l[2] })) })));
}

// ---------------------------------------------------------------------------------------------
// 14. templates, workspace view catalogue, link tables
// ---------------------------------------------------------------------------------------------
{
  const TPL = C('TPL'), FRM = C('FRM');
  collection('templates', {
    title: 'Project templates and forms', source: 'TPL (names and purposes only), FRM',
    what: 'GCC standard forms (GCC-PMO-DCC series) and project templates. Only the catalogue (code, name, group, purpose, original file) is exported; the form fields, columns and tick boxes stay in workspace.html.',
    usedBy: 'Templates (tp): cards grouped by group; numbering GCC-AICHT-JGM-<code>-<serial>. Registers (rg) links later-stage registers to a template by code.',
    fields: { id: 'Template code (TPL[0])', name: 'Form name (TPL[1])', group: 'Group heading (TPL[2])', purpose: 'Purpose line (TPL[3])', formFile: 'File name of the original GCC form, empty for project templates (TPL[4])', formUrl: 'SharePoint URL of the original form (FRM + encoded file name), or null' },
  }, TPL.map(t => ({ id: t[0], name: str(t[1]), group: str(t[2]), purpose: str(t[3]), formFile: str(t[4]), formUrl: t[4] ? FRM + encodeURIComponent(t[4]) : null })));

  const HEADS = C('HEADS'), GRP = C('GRP'), SUBL = C('SUBL'), NAMES = C('NAMES'), PURP = C('PURP'), PTYV = C('PTYV');
  collection('workspaceSections', {
    title: 'Workspace sections', source: 'HEADS, GRP',
    what: 'The top-level sections of the workspace page and the views under each.',
    usedBy: 'Top navigation (navR). GRP splits section 3 into two groups.',
    fields: { id: 'sec-<nn>-<name slug>', order: 'Position in HEADS, 0-based', name: 'Section name', viewIds: 'workspaceViews.id in display order', groups: '[{name, viewIds}] from GRP when the section is split into groups, else []' },
  }, HEADS.map((h, i) => ({ id: `sec-${pad(i)}-${slug(h[0])}`, order: i, name: str(h[0]), viewIds: h[1], groups: (GRP[i] || []).map(g => ({ name: str(g[0]), viewIds: g[1] })) })));

  const keys = [...new Set([...HEADS.flatMap(h => h[1]), ...Object.keys(NAMES), ...Object.keys(SUBL), ...Object.keys(PURP)])];
  collection('workspaceViews', {
    title: 'Workspace view catalogue', source: 'HEADS, GRP, SUBL, NAMES, PURP, PTYV',
    what: 'Every view key of the workspace page with its section, navigation label, page title and purpose line.',
    usedBy: 'Navigation, breadcrumb ("<section> › <navLabel>"), page title (title) and the purpose line under it. Views with partySwitch offer GCC / Studio Five / GCC vs Studio Five.',
    fields: { id: 'View key', sectionId: 'workspaceSections.id, or null when the key is not in the navigation', section: 'Section name, empty when not in the navigation', group: 'Group name inside the section (GRP), empty when none', navLabel: 'Short label in the navigation (SUBL); empty when none', title: 'Page title (NAMES)', purpose: 'Purpose line (PURP); empty when none', partySwitch: 'true when the key is in PTYV', inNavigation: 'false for keys that only exist in NAMES (s and m): draw() fails on them because they belong to no section, so they cannot be opened' },
  }, keys.map(k => {
    const hi = HEADS.findIndex(h => h[1].includes(k)); const g = hi >= 0 && GRP[hi] ? GRP[hi].find(x => x[1].includes(k)) : null;
    return { id: k, sectionId: hi >= 0 ? data.workspaceSections[hi].id : null, section: hi >= 0 ? HEADS[hi][0] : '', group: g ? g[0] : '', navLabel: str(SUBL[k]), title: str(NAMES[k]), purpose: str(PURP[k]), partySwitch: PTYV.includes(k), inNavigation: hi >= 0 };
  }));

  const RLraw = ws.get('RL');    // holds RegExp objects: read pattern and flags before cloning
  const RL = []; for (let i = 0; i < RLraw.length; i++) RL.push({ pattern: RLraw[i][0].source, flags: RLraw[i][0].flags, links: plain(RLraw[i][1]) });
  collection('refLinkRules', {
    title: 'Reference link rules', source: 'RL',
    what: 'The rule table that attaches source emails to a reference text: the first rule whose pattern matches the reference wins. Already applied to actions.refLinks and closedActions.refLinks.',
    usedBy: 'refLinks(ref) / refCell(ref) in the Backlog, the look-ahead and the item side panel.',
    fields: { id: 'rl-<nn> in rule order', order: 'Rule position, 0-based (first match wins)', pattern: 'Regular expression source', flags: 'Regular expression flags', links: '[{label, url}] attached when the pattern matches' },
  }, RL.map((r, i) => ({ id: 'rl-' + pad(i + 1), order: i, pattern: r.pattern, flags: r.flags, links: r.links.filter(x => x[1]).map(x => ({ label: str(x[0]), url: x[1] })) })));

  collection('sourceEmails', {
    title: 'Source emails of the comparisons', source: 'EM, MAIL_TP01',
    what: 'The Outlook links the programme, cost and tender views use as their source. Links open only for people with access to the GCC project mailbox.',
    usedBy: 'EM.sf and EM.gcc: every "Open ↗" on pg, p6, ce and bq. EM.mom7: the "MOM-07" link beside milestone notes that cite MOM-07. MAIL_TP01: the TP01 tender documents email on tn, bq and dl.',
    fields: { id: 'Key of EM, or "tp01" for MAIL_TP01', url: 'Outlook URL', usedIn: 'Records in the other collections that carry this URL, as "<collection>:<id>". Worked out by this generator', usedInViews: 'viewContent ids whose blocks link to this URL. Worked out by this generator' },
  }, [...Object.keys(EM).map(k => ({ id: k, url: EM[k], usedIn: [], usedInViews: [] })), { id: 'tp01', url: C('MAIL_TP01'), usedIn: [], usedInViews: [] }]);
}

// ---------------------------------------------------------------------------------------------
// 15. superseded comparison tables (declared, only read by two views that cannot be opened)
// ---------------------------------------------------------------------------------------------
{
  const SCH = C('SCH'), KD = C('KD'), CR = C('CR'), CS = C('CS');
  const legacyNote = 'Read only by the old view "s" (schedT) / "m" (costT). Those keys are in no section, so draw() fails on them and they cannot be opened; the live comparisons are programmeMilestones + programmePhases and costLines.';
  collection('legacySchedulePhases', {
    title: 'Superseded: schedule comparison by phase', source: 'SCH',
    what: 'An earlier phase-by-phase comparison of Studio Five and GCC dates. Superseded by programmePhases. Some dates differ from the current tables; see "Differences inside workspace.html" at the end of SCHEMA.md.',
    usedBy: legacyNote,
    fields: { id: 'sch-<phase slug>', phase: 'Phase (SCH[0])', sfStartISO: 'Studio Five start (SCH[1])', sfEndISO: 'Studio Five end (SCH[2])', gccStartISO: 'GCC start (SCH[3])', gccEndISO: 'GCC end (SCH[4])' },
  }, SCH.map(r => ({ id: 'sch-' + slug(r[0]), phase: str(r[0]), sfStartISO: opt(r[1]), sfEndISO: opt(r[2]), gccStartISO: opt(r[3]), gccEndISO: opt(r[4]) })));
  collection('legacyKeyDates', {
    title: 'Superseded: key dates side by side', source: 'KD',
    what: 'An earlier key-date table (Studio Five Rev 02 against the GCC master schedule). Superseded by programmeMilestones.',
    usedBy: legacyNote,
    fields: { id: 'kd-<milestone slug>', milestone: 'Milestone (KD[0])', sfDateISO: 'Studio Five Rev 02 date (KD[1])', gccDateISO: 'GCC master schedule date (KD[2])' },
  }, KD.map(r => ({ id: 'kd-' + slug(r[0]), milestone: str(r[0]), sfDateISO: opt(r[1]), gccDateISO: opt(r[2]) })));
  const cost = (name, constName, rows, scope) => collection(name, {
    title: `Superseded: ${scope} MEP cost comparison`, source: constName,
    what: `An earlier ${scope} MEP comparison, GCC against Studio Five, in EGP. Superseded by costLines, which carries the same lines with their references.`,
    usedBy: legacyNote,
    fields: { id: `${constName.toLowerCase()}-<item slug>`, item: 'Line item (col 0)', gccEGP: 'GCC amount in EGP or null (col 1)', sfEGP: 'Studio Five amount in EGP or null (col 2)', note: 'Note (col 3)' },
  }, rows.map(r => ({ id: `${constName.toLowerCase()}-${slug(r[0])}`, item: str(r[0]), gccEGP: opt(r[1]), sfEGP: opt(r[2]), note: str(r[3]) })));
  cost('legacyResortMepCost', 'CR', CR, 'resort');
  cost('legacyStaffMepCost', 'CS', CS, 'staff accommodation');
}

// ---------------------------------------------------------------------------------------------
// 16. content typed inside the render functions (not in any const): read from the rendered views
// ---------------------------------------------------------------------------------------------
const VIEW_RENDERED_ON = new Date().toISOString().slice(0, 10);
{
  // views whose tables are one of the registers above: keep their notes and headings, leave the rows to the collection
  const REGISTER_TABLES = { bl: ['actions', 'closedActions'], d: ['documents'], la: ['lookAhead'], rk: ['risks'], rr: ['risks'], rm: ['risks'], ri: ['issues'], dl: ['decisions'], ca: ['clientActions'], r: ['trackRecord'], ra: ['tenderCorrespondence', 'bidders'], tx: ['transmittals'], su: ['submittals'], rf: ['rfis', 'meetings'], fw: ['forwardingCheck'], ds: ['disciplines'] };
  const SKIP = new Set(['b', 'l', 't', 'c', 'x', 'tp', 'p6']);  // pure renderings of actions / templates; p6 in "vs" mode is the pg page again
  const CHARTS = new Set(['pg', 'ce']);                         // chart axis ticks and legends come out as single words: leave them out
  const DATE_DEPENDENT = { hm: 'In "Status today", the row "Open action items" (count and overdue count) is worked out from the day the generator ran; so is the step marked current in "Where we are" (class "c" on the card).', pn: 'The cards "Stage now" and "Construction start" ("... days from today") are worked out from the day the generator ran.' };
  const rows = [];
  for (const v of data.workspaceViews.filter(x => x.inNavigation && !SKIP.has(x.id))) {
    let html; try { html = ws.view(v.id, 'vs'); } catch (e) { warn(`viewContent: view ${v.id} did not render (${e.message})`); continue; }
    const reg = !!REGISTER_TABLES[v.id];
    let blocks = blocksOf(html, { stubTables: reg, dropLoneCards: CHARTS.has(v.id) });
    if (reg) blocks = blocks.filter(b => b.type !== 'card' && b.type !== 'image');   // tiles and rows of a register view repeat the register, some with today's lateness
    rows.push({ id: v.id, title: v.title, partyMode: v.partySwitch ? 'vs' : '', registerCollections: REGISTER_TABLES[v.id] || [], dateDependent: DATE_DEPENDENT[v.id] || '', blocks: blocks.map((b, i) => ({ n: i, ...b })) });
  }
  collection('viewContent', {
    title: 'Content typed inside the page functions', source: 'The HTML each view renders (ws.view(key, "vs")), read back into blocks',
    what: 'Much of the record is typed inside the render functions and is in no const: the Operator updates, the MOM-07 status table and "Building services" on the overview (hm); tender steps, tender documents, proposed contractors and the TP01 log (tn); contract documents and the AICHT legal comments (ct); RFP stages (rp); stakeholders and the communication matrix (sk); scope of services (gs); submitted documents (sd); folders (fd); plans (pp); registers (rg); presentations (rn); room layouts (mp). This collection carries that content exactly as the page prints it, as an ordered list of blocks per view.',
    usedBy: 'Each row is one workspace view in "GCC vs Studio Five" mode. Views b, l, t, c, x and tp are left out: they only redraw `actions`, `closedActions` and `templates`. p6 is left out too: in this mode it shows the pg page again, and its per-party pages are `p6Gcc` and `p6Sf`. For views that draw a register, registerCollections names the collection to use: table rows are left out (rowsOmitted, headers kept) and so are tiles and images; headings, notes and lists are kept. On pg and ce, single-word chart labels (axis ticks, month names) are left out.',
    fields: {
      id: 'Workspace view key (workspaceViews.id)', title: 'Page title of the view', partyMode: '"vs" when the view has the party switch (rendered as GCC vs Studio Five), else empty',
      registerCollections: 'Collections that hold the rows of this view\'s tables; empty when the tables are kept here', dateDependent: 'Empty, or a sentence naming the blocks whose text depends on the day the generator ran (see top-level viewContentRenderedOn). Recompute those in the browser',
      blocks: 'Ordered blocks. Every block has n (position) and type; all but headings have `under` (text of the nearest heading above). heading: {level 1-6, or 0 for a fold-out summary, text}. note / text: {text, links?}. list: {ordered, items:[{text, links?}]}. table: {headers, rows:[{cells:[text], links?:[{col, label, url | view | template}]}]} or {headers, rowCount, rowsOmitted:true}. card: {text, class?, parts?:[{tag, text, class?}], links?} for a KPI tile, status tile or other small box; parts gives the label / value / note pieces in order. image: {src, alt}. links: {label, url} for an outside link, {label, view} for a jump to a workspace view, {label, template} for a template',
    },
  }, rows);
}

// ---------------------------------------------------------------------------------------------
// enums and constants (small lookups; not row collections)
// ---------------------------------------------------------------------------------------------
const enums = {
  boardColumns: C('COLS'), documentSources: C('SRC'), disciplineNames: DN, partyViewLabels: C('PTL'), partySwitchViews: C('PTYV'), bidderFirms: C('GF'), forwardingShortLabels: C('FWL'),
  formParties: C('PARTIES'), formDisciplines: C('DISC'), formStatuses: C('STAT'), reviewCodes: C('CODE'), formPackages: C('PKG'),
};
const ENUM_DOC = {
  boardColumns: ['COLS', 'Status columns of the action board'], documentSources: ['SRC', 'Source filter chips of the document register'], disciplineNames: ['DN', 'Discipline code to name (A, S, M)'],
  partyViewLabels: ['PTL', 'Labels of the party switch (gcc, sf, vs)'], partySwitchViews: ['PTYV', 'View keys that offer the party switch'], bidderFirms: ['GF', 'The invited design firms, in filter order'],
  forwardingShortLabels: ['FWL', 'Short label per FW row, by index'], formParties: ['PARTIES', 'Party choices on the forms'], formDisciplines: ['DISC', 'Discipline choices on the forms'], formStatuses: ['STAT', 'Status choices on the forms'],
  reviewCodes: ['CODE', 'Review status codes A to D used on submittal forms'], formPackages: ['PKG', 'Package choices on the forms (Project A / B / C, TP01, General)'],
};
const FL1 = C('FL1');
const constants = { filmFrameCount: FL1.length, filmSpriteGrid: [Math.max(...FL1.map(f => f[1])) + 1, Math.max(...FL1.map(f => f[2])) + 1], filmSprites: [...new Set(FL1.map(f => f[0]))], MOM8: C('MOM8'), sharePointProjectRoot: C('SPB'), sharePointStudioFiveTenderFolder: C('SFR'), sharePointDesignPackagesFolder: C('DP'), sharePointProposalFolder: C('PRP'), sharePointFormsFolder: C('FRM'), driveBase: C('DRV') };
const CONST_DOC = {
  filmFrameCount: ['FL1', 'Number of frames of the opening film (the frame numbers in filmChapters and filmCaptions count these)'], filmSpriteGrid: ['FL1', 'Frames per sprite image: [columns, rows]; frame k is in sprite floor(k / (columns × rows))'], filmSprites: ['FL1', 'Sprite images of the film, in order'],
  MOM8: ['MOM8', 'A date constant. No function reads it; it equals the MOM-08 meeting date in `meetings`'], sharePointProjectRoot: ['SPB', 'Root folder of the project on the GCC SharePoint; SP(path) appends an encoded path to it'],
  sharePointStudioFiveTenderFolder: ['SFR', 'Folder of the Studio Five tender submission, relative to the root'], sharePointDesignPackagesFolder: ['DP', 'Design packages folder, relative to the root'],
  sharePointProposalFolder: ['PRP', 'Folder of the GCC proposal to AICHT'], sharePointFormsFolder: ['FRM', 'Folder of the GCC standard forms'], driveBase: ['DRV', 'Google Drive base URL that the Drive links in DOCS start with'],
};

// ---------------------------------------------------------------------------------------------
// checks
// ---------------------------------------------------------------------------------------------
// every const of the script is either exported, or listed here with the reason it is not
const MAPPED = 'P ORDER MOM8 D DONE DOCS SCH KD CR CS GT MS NAMES SRC TR TX SUB RFIL RFI MOM FW CA DSC DN LK RL MOMC EM TSRC TK CK GPH P6G P6S CF LA FWL GTR GF PARTIES DISC STAT CODE PKG TPL RISK HEADS GRP SUBL RA ISS DEC ZN BQD SFD MPE GE SVZ FLOWX PURP DVS FLC GW PVS CVS MPK PTYV PTL COLS SPB SFR DP PRP FRM DRV MAIL_TP01 FLT FL1'.split(' ');
const NOT_DATA = {
  items: 'derived from D at page load (carries that day\'s lateness)', done: 'derived from DONE', RAF: 'RA filtered by the party switch', C5: 'chart colours', today: 'the day the page is opened',
  FL2: 'a second film frame table that nothing draws (the film uses FL1)', FLRM: 'empty list', flII: 'run-time image cache', flImg: 'run-time image cache', flRmI: 'run-time image cache', showAll: 'run-time view state', gwIm: 'run-time image cache', pvTex: 'run-time texture cache',
};
// every declaration in the script, wherever it sits on its line
const declared = new Set(ws.names());
for (const m of ws.script.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)) declared.add(m[1]);
for (const m of ws.script.matchAll(/[,;]\s*([A-Za-z_$][\w$]*)\s*=\s*(?=[\[{]|Array\.from)/g)) declared.add(m[1]);
const unmapped = [...declared].filter(n => { let v; try { v = ws.get(n); } catch (e) { return false; } return v !== null && typeof v === 'object' && !MAPPED.includes(n) && !(n in NOT_DATA); });
if (unmapped.length) warn('data consts not mapped: ' + unmapped.join(', '));

// where a URL or a file path is used: "<collection>:<id>"
const whereUsed = (value, only) => { const needle = JSON.stringify(value).slice(1, -1); const out = []; for (const [name, rows] of Object.entries(data)) { if (only ? !only.includes(name) : (name === 'viewContent' || name === 'sourceEmails')) continue; for (const r of rows) if (JSON.stringify(r).includes(needle)) out.push(`${name}:${r.id}`); } return out; };
for (const e of data.sourceEmails) { e.usedIn = whereUsed(e.url); e.usedInViews = whereUsed(e.url, ['viewContent']).map(x => x.split(':')[1]); }

// image paths named by the registers: do the files exist in the repo?
const assetRefs = new Set();
(function scan(v) { if (typeof v === 'string') { if (/^assets\/[^\s"']+\.(jpg|jpeg|png|webp|svg)$/i.test(v)) assetRefs.add(v); } else if (Array.isArray(v)) v.forEach(scan); else if (v && typeof v === 'object') Object.values(v).forEach(scan); })({ data, constants });
const missingAssets = [...assetRefs].filter(p => !fs.existsSync(path.join(ROOT, p))).sort();

// differences between tables inside workspace.html, found by comparing rows with the same name
const differences = [];
{
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const k of data.legacyKeyDates) {
    const t = data.programmeMilestones.find(x => norm(x.milestone) === norm(k.milestone)); if (!t) continue;
    if (t.sfDateISO !== k.sfDateISO) differences.push(`Milestone "${k.milestone}", Studio Five date: legacyKeyDates (KD) ${k.sfDateISO}, programmeMilestones (TK) ${t.sfDateISO}.`);
    if (t.gccDateISO !== k.gccDateISO) differences.push(`Milestone "${k.milestone}", GCC date: legacyKeyDates (KD) ${k.gccDateISO}, programmeMilestones (TK) ${t.gccDateISO}.`);
  }
  for (const s of data.legacySchedulePhases) for (const side of ['gcc', 'sf']) {
    const g = data.programmePhases.find(x => x.party === side && norm(x.phase) === norm(s.phase)); if (!g) continue;
    const a = side === 'gcc' ? [s.gccStartISO, s.gccEndISO] : [s.sfStartISO, s.sfEndISO];
    if (a[0] !== g.startISO || a[1] !== g.endISO) differences.push(`Phase "${s.phase}", ${side === 'gcc' ? 'GCC' : 'Studio Five'}: legacySchedulePhases (SCH) ${a[0]} to ${a[1]}, programmePhases (GPH) ${g.startISO} to ${g.endISO}.`);
  }
  for (const [legacy, name] of [[data.legacyResortMepCost, 'CR'], [data.legacyStaffMepCost, 'CS']]) for (const l of legacy) {
    const c = data.costLines.find(x => norm(x.item) === norm(l.item)); if (!c) continue;
    if (c.gccEGP !== l.gccEGP || c.sfEGP !== l.sfEGP) differences.push(`Cost line "${l.item}": ${name} GCC ${l.gccEGP} / SF ${l.sfEGP}, costLines (CK) GCC ${c.gccEGP} / SF ${c.sfEGP}.`);
  }
  for (const l of data.risksLegacy) { const r = data.risks.find(x => x.id === l.id); if (r && r.risk !== l.risk) differences.push(`Risk ${l.id} wording: risksLegacy (RISK) "${l.risk}"; risks (RA) "${r.risk}".`); }
  const base = data.estimatePackages.reduce((a, r) => a + r.amountEGP, 0); const printed = data.costSummary.find(x => x.id === 'cs-base-cost');
  if (printed && printed.amountEGP !== base) differences.push(`Base cost: sum of estimatePackages ${base}, printed ${printed.amountEGP}.`);
  const zsum = data.zones.reduce((a, z) => a + z.budgetEGP, 0); if (zsum !== base) differences.push(`Zone budgets add up to ${zsum}; estimatePackages add up to ${base}.`);
  for (const z of data.zones) { const p = data.estimatePackages.find(x => norm(x.name) === norm(z.name)); if (p && p.amountEGP !== z.budgetEGP) differences.push(`Zone "${z.name}" budget ${z.budgetEGP} differs from estimatePackages ${p.amountEGP}.`); }
  const m8 = data.meetings.find(m => m.id === 'MOM-08'); if (m8 && m8.meetingDateISO !== constants.MOM8) differences.push(`MOM8 constant ${constants.MOM8} differs from the MOM-08 meeting date ${m8.meetingDateISO}.`);
}

// ---------------------------------------------------------------------------------------------
// write project.json
// ---------------------------------------------------------------------------------------------
const index = SPECS.map(s => ({ name: s.name, title: s.title, source: s.source, rows: data[s.name].length }));
const project = {
  generated: BUILD_DATE,
  source: 'workspace.html',
  sourceSha256: crypto.createHash('sha256').update(ws.html).digest('hex'),
  generator: 'tools/build-world-data.js',
  schema: 'world/data/SCHEMA.md',
  viewContentRenderedOn: VIEW_RENDERED_ON,
  index,
  enums,
  constants,
  ...data,
};
// one row per line: small enough to ship, still readable and diff-friendly
function serialise(obj) {
  const lines = Object.entries(obj).map(([k, v]) => {
    if (Array.isArray(v) && v.length && v.every(r => r && typeof r === 'object' && !Array.isArray(r))) {
      const rowLine = r => (Array.isArray(r.blocks)
        ? '{' + Object.entries(r).map(([rk, rv]) => JSON.stringify(rk) + ':' + (rk === 'blocks' ? '[\n   ' + rv.map(b => JSON.stringify(b)).join(',\n   ') + '\n  ]' : JSON.stringify(rv))).join(',') + '}'
        : JSON.stringify(r));
      return ` ${JSON.stringify(k)}: [\n  ${v.map(rowLine).join(',\n  ')}\n ]`;
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) return ` ${JSON.stringify(k)}: {\n  ${Object.entries(v).map(([a, b]) => JSON.stringify(a) + ': ' + JSON.stringify(b)).join(',\n  ')}\n }`;
    return ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  });
  return '{\n' + lines.join(',\n') + '\n}\n';
}
fs.mkdirSync(OUT_DIR, { recursive: true });
const jsonPath = path.join(OUT_DIR, 'project.json');
const jsonText = serialise(project);
if (JSON.stringify(JSON.parse(jsonText)) !== JSON.stringify(project)) throw new Error('project.json: serialised text does not read back to the same data');
fs.writeFileSync(jsonPath, jsonText);

// ---------------------------------------------------------------------------------------------
// write SCHEMA.md
// ---------------------------------------------------------------------------------------------
const openPoints = [];
{
  const starred = data.actions.filter(a => a.starred).map(a => a.rawId);
  if (starred.length) openPoints.push(`\`actions.starred\`: ${starred.length} action keys carry "*" in the source (${starred.join(', ')}). The page strips the asterisk and gives it no meaning.`);
  openPoints.push('`risksLegacy.col3`, `risksLegacy.col4`: two rating words per row; no function reads RISK, so the meaning of the two columns is not stated.');
  openPoints.push('`tour360.flagX`: the source flag `x` is read by no function.');
  openPoints.push('`constants.MOM8`: read by no function.');
  const tok = {}; for (const r of data.rfis) { const m = /RFI-\d+/.exec(r.no); if (m) (tok[m[0]] = tok[m[0]] || []).push(r.no); }
  const dupTok = Object.entries(tok).filter(([, v]) => v.length > 1).map(([k, v]) => `${k} is in ${v.map(x => `"${x}"`).join(' and ')}`);
  openPoints.push(`\`rfis\`: short RFI tokens are not unique${dupTok.length ? ' (' + dupTok.join('; ') + ')' : ''}, and notes in the record use other short numbers for the same RFIs (see \`rfis.note\` and the "RFIs" card of the Project library in \`viewContent\`). Point at an RFI by \`rfis.id\`.`);
  const noDate = data.meetings.filter(m => !m.meetingDateISO).map(m => m.id);
  if (noDate.length) openPoints.push(`\`meetings\`: ${noDate.join(', ')} have no meeting date in the register (the page: "dates are left blank where no email confirms them"). \`clientActions.sourceDateText\` and \`meetings.emailCopyLabel\` carry day-and-month texts for some of them; they are kept as typed and are not copied into \`meetingDateISO\`.`);
  const dd = data.viewContent.filter(v => v.dateDependent).map(v => v.id);
  openPoints.push(`\`viewContent\`: rendered on ${VIEW_RENDERED_ON}. ${dd.length ? 'Rows ' + dd.join(', ') + ' hold a few figures that depend on that day; their `dateDependent` field names them.' : ''} Several page notes carry their own "as of" date; they are kept as typed.`);
  const unlinked = ['transmittals', 'submittals', 'trackRecord', 'documents'].map(n => `${n} ${data[n].filter(r => !r.link).length} of ${data[n].length}`);
  openPoints.push(`Rows without a source link: ${unlinked.join(', ')}. The page prints "Not found in Outlook" in the transmittal, submittal, forwarding and RFI tables and leaves the cell empty elsewhere.`);
  openPoints.push('Fee and bond amounts are not in workspace.html (its Submitted documents page says they are kept off the page), so they are not here.');
}
// dates typed inside page functions that the formulas below quote: read them from the function text
const fnDate = (fn, re) => { const m = re.exec(String(ws.get(fn))); if (!m) warn(`SCHEMA: date not found in ${fn}()`); return m ? m.slice(1) : ['?', '?']; };
const tlWin = fnDate('tline', /d0=new Date\('([\d-]+)T00:00:00'\),d1=new Date\('([\d-]+)T00:00:00'\)/);
const consStart = fnDate('pnT', /new Date\('([\d-]+)'\)-now/)[0];
const consPhase = data.programmePhases.filter(x => x.party === 'gcc' && x.startISO === consStart).map(x => `"${x.phase}"`);
const exampleOf = v => { let s = JSON.stringify(v); if (s === undefined) s = 'null'; s = s.replace(/\|/g, '\\|'); return s.length > 110 ? s.slice(0, 107) + '…' : s; };
const exampleFor = (rows, f) => { const r = rows.find(x => x[f] != null && x[f] !== '' && !(Array.isArray(x[f]) && !x[f].length)) || rows[0]; return r ? exampleOf(r[f]) : ''; };
let md = `# world/data/project.json: schema

Generated by \`node tools/build-world-data.js\` on ${BUILD_DATE} from \`workspace.html\` (sha256 \`${project.sourceSha256.slice(0, 16)}…\`). Do not edit either file by hand: change \`workspace.html\`, then run the generator again.

\`project.json\` holds the project registers of JAZ Grand Marsa as arrays of plain objects. Every project value is copied from \`workspace.html\`; none is typed into the generator. Where the page derives a value, the generator calls the page's own function or reads the table the page renders. Fields the generator works out itself (joins between registers) say so in their meaning.

## Reading the file

- Top level: \`generated\` (build date, \`JGM_BUILD_DATE\` or the day of the run), \`source\`, \`sourceSha256\`, \`generator\`, \`schema\`, \`viewContentRenderedOn\`, \`index\` (name, title, source const and row count of every collection), \`enums\`, \`constants\`, then one key per collection.
- Every row has a stable \`id\`. Refer to a record as \`<collection>:<id>\`, e.g. \`actions:GCC-01\`, \`risks:R-06\`, \`meetings:MOM-07\`, \`rfis:JGM-SF-RFI-004\`.
- Text fields are always strings; an empty string means the source has nothing there. A dash ("—" or "–") is copied as typed and also means "none".
- Date fields end in \`ISO\` and hold \`YYYY-MM-DD\`, or \`null\` when the source has no date. Dates the source keeps as words ("22 Nov 2026", "TBC", "Sprint 1") stay in a \`...Text\` field exactly as typed.
- Links (\`link\`, \`...Link\`, \`url\`) hold the full URL or \`null\`. Outlook links open only for people with access to the GCC project mailbox, SharePoint links for people with access to the GCC Technical Office site, Drive links for people the AICHT folder is shared with.
- Amounts are numbers in EGP excluding VAT unless the field name or its note says EGP million. \`null\` means not priced.
- Party codes: ${data.parties.map(p => `\`${p.code}\` ${p.name} (${p.role})`).join(', ')}.
- Nothing that depends on today's date is stored on a register row. Lateness, the current phase and the "Overdue" status are computed in the browser with the formulas in "Derived values the browser should compute".

## Collections

| Collection | Rows | Source const | What it is |
|---|---:|---|---|
${SPECS.map(s => `| \`${s.name}\` | ${data[s.name].length} | ${s.source.replace(/\|/g, '\\|')} | ${s.title} |`).join('\n')}

`;
for (const s of SPECS) {
  const rows = data[s.name];
  md += `### ${s.name}\n\n${s.title}. ${s.what}\n\n- Source: ${s.source}\n- Rows: ${rows.length}\n- How the workspace page uses it: ${s.usedBy}\n\n| Field | Meaning | Example |\n|---|---|---|\n`;
  for (const [f, meaning] of Object.entries(s.fields)) md += `| \`${f}\` | ${meaning.replace(/\|/g, '\\|')} | \`${exampleFor(rows, f).replace(/`/g, "'")}\` |\n`;
  md += '\n';
}
// where each table and list of viewContent sits, so a builder can find "tender steps" or "legal comments" without reading every block
md += `### viewContent map

Tables and lists held in \`viewContent\`, by view. \`n\` is the block position inside the view's \`blocks\`. Tables marked "rows in" are not repeated here; use the collection named.

| View | n | Under the heading | Kind | Columns, or first item | Rows |
|---|---:|---|---|---|---:|
`;
const mdCell = t => String(t).replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const clip = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
for (const v of data.viewContent) for (const b of v.blocks) {
  if (b.type === 'table') md += `| \`${v.id}\` | ${b.n} | ${mdCell(clip(b.under || '', 70))} | table${b.rowsOmitted ? ', rows in ' + v.registerCollections.map(x => '`' + x + '`').join(' / ') : ''} | ${mdCell(clip(b.headers.length ? b.headers.join(' · ') : (b.rows && b.rows[0] ? '(no header row) ' + b.rows[0].cells.join(' · ') : ''), 120))} | ${b.rowsOmitted ? b.rowCount : b.rows.length} |\n`;
  else if (b.type === 'list') md += `| \`${v.id}\` | ${b.n} | ${mdCell(clip(b.under || '', 70))} | ${b.ordered ? 'numbered list' : 'list'} | ${mdCell(clip(b.items[0].text, 120))} | ${b.items.length} |\n`;
}
md += `
## enums

Small lookups, each an array or map copied from one const.

| Key | Source const | What it is | Value |
|---|---|---|---|
${Object.keys(enums).map(k => `| \`${k}\` | ${ENUM_DOC[k][0]} | ${ENUM_DOC[k][1]} | \`${exampleOf(enums[k])}\` |`).join('\n')}

## constants

| Key | Source const | What it is | Value |
|---|---|---|---|
${Object.keys(constants).map(k => `| \`${k}\` | ${CONST_DOC[k][0]} | ${CONST_DOC[k][1]} | \`${exampleOf(constants[k])}\` |`).join('\n')}

## Link tables and where they went

| Const | What it holds | Where it is in project.json |
|---|---|---|
| \`LK.TR\`, \`LK.TX\`, \`LK.SUB\`, \`LK.FW\` | One source link per row, by row index | \`link\` on \`trackRecord\`, \`transmittals\`, \`submittals\`, \`forwardingCheck\` |
| \`LK.DOCS\` | Links for document rows whose own link is empty | \`documents.link\` (the page merges it at load) |
| \`RFIL\` | One email link per RFI row | \`rfis.link\` |
| \`RL\` | Rules that attach emails to a reference text | \`refLinkRules\`; already applied in \`actions.refLinks\` and \`closedActions.refLinks\` |
| \`MOMC\` | Email copies of MOM-02, MOM-03 and MOM-06 | \`meetings.emailCopyLink\`, \`meetings.emailCopyLabel\`; also the fallback inside \`refLinks\` |
| \`EM\`, \`MAIL_TP01\` | Source emails of the programme, cost and TP01 comparisons | \`sourceEmails\`; \`comparisonSources.emailLink\` |
| \`FLOWX\` | Hand-set "get from / send to" for some GCC actions | \`actions.gccRole\` (the page function flow() applies it before its text rules) |
| \`FWL\` | Short label per forwarding row | \`forwardingCheck.shortLabel\`, \`enums.forwardingShortLabels\` |
| \`SFD\`, \`GE\` | Studio Five document paths, map links | \`sfDocuments\`, \`mapLinks\` |

## Consts that are not exported, and why

| Const | Reason |
|---|---|
${Object.entries(NOT_DATA).map(([k, v]) => `| \`${k}\` | ${v} |`).join('\n')}
| functions, \`let\` state (party, view, pty, zsel …), helpers (esc, AV, PRI, loz, lnk …) | page behaviour, not project data |
| \`TPL\` fields, table columns, tick boxes and remarks (columns 5, 6 and 7) | form layout; only code, name, group, purpose and original file are exported |

## Derived values the browser should compute

These are the rules of the workspace page, transcribed from its functions as they stand in the \`workspace.html\` this file was built from. \`today\` is the viewer's local date at 00:00; \`now\` is the viewer's current time. One day is 86 400 000 ms. Note that the overview and Project now use two different rules for the current phase: on the last day of a phase the overview still shows that phase, Project now already shows the next one.

| Value | Formula on the workspace page |
|---|---|
| Action late days | \`lateDays = dueISO ? max(0, round((today − Date(dueISO + 'T00:00:00')) / 86400000)) : 0\` |
| Action is late | \`late = lateDays > 0 \\|\\| forcedLate\` |
| Action due label | late: \`lateDays ? lateDays + 'd late' : 'Overdue'\`; not late: \`dueText\` |
| Action counters | Open = number of \`actions\` (filtered by party when a party is picked); Overdue = those with \`late\`; High priority = \`priority === 'P1'\`; Done = \`closedActions\` whose id starts with \`DONE\`; Cancelled = id starts with \`X-\` |
| Action sort | late first, then more days late first, then priority P1, P2, P3 |
| Board rail | "Overdue & high priority" = status not Waiting and (late or P1); "Waiting on others" = status Waiting |
| Priority label | P1 High, P2 Medium, P3 Low |
| Timeline bar | window ${tlWin[0]} to ${tlWin[1]} (typed in tline()); a late action is drawn from its due date to today |
| Client action shown status | \`status === 'Open' && dueISO && Date(dueISO + 'T00:00:00') < today ? 'Overdue' : status\`; "Delivered or decided" = status matches Delivered, Decided or Closed |
| Discipline progress | \`round(stages with status 'Done' / stages.length × 100)\` percent of stages done |
| Discipline late item | \`round((today − Date(dueISO + 'T00:00:00')) / 86400000)\` + "d late" |
| RFI days to answer | \`answeredISO && raisedISO ? round((Date(answeredISO) − Date(raisedISO)) / 86400000) : ''\` |
| Milestone difference | \`d = round((Date(gccDateISO) − Date(sfDateISO)) / 86400000)\`; null when a date is missing: "n/a"; 0: "Same day"; d > 0: "SF d day(s) earlier"; d < 0: "SF −d day(s) later" |
| Current phase (overview "Where we are") | over the GCC rows of \`programmePhases\` in order: \`ci = max(0, first index where now <= Date(endISO + 'T23:59'))\`; rows before ci are done, row ci is current (when every phase is past, the page falls back to the first row) |
| Phase status (per-party programme) | \`Date(endISO) < now\` Done; else \`Date(startISO) <= now\` In progress; else Planned. Days = \`round((Date(endISO) − Date(startISO)) / 86400000)\` |
| Stage now (Project now) | GCC rows of \`programmePhases\` without "staff accommodation" in the name; current = rows with \`Date(startISO) <= now <= Date(endISO)\`, names joined with " · " (", resort" removed); "Design" when none |
| Days to construction start | \`max(0, ceil((Date('${consStart}') − now) / 86400000))\`; the date is typed in pnT()${consPhase.length ? ' and is the GCC start of ' + consPhase.join(' and ') + ' in \`programmePhases\`' : ' and matches no GCC start date in \`programmePhases\`'} |
| P6 critical | \`totalFloat === '0' && type !== 'W'\` (drawn red) |
| P6 counts | WBS elements = type W; activities = type not W; milestones = type M |
| Risk score and rating | \`score = likelihood × impact\`; \`rating = score >= 15 ? 'High' : score >= 8 ? 'Medium' : 'Low'\` (already in \`risks.score\`, \`risks.rating\`) |
| Risk ownership split | GCC owns when \`owner\` contains "GCC"; Studio Five owns when it contains "Studio Five"; shared when both; others when neither |
| Cost variance | \`variance = sfEGP − gccEGP\`; \`pct = variance / gccEGP × 100\`; status: null "Not comparable", \\|pct\\| <= 10 "Within ±10%", <= 25 "Review", else "Reconcile". Subtotals use only lines priced by both |
| Estimate base cost | sum of \`estimatePackages.amountEGP\`; share of a package = \`amountEGP / base × 100\` to one decimal |
| Money display | millions: \`(v / 1e6)\` with at most 2 decimals + "M"; full: "EGP " + rounded value with thousands separators (en-US) |
| Cash flow totals | month total = \`p0 + p1 + p2\`; S-curve = running sum of the month totals; row total = sum over months, one decimal |
| Zone state | P0: early package running; any stage with code a: in design; else not started. "Current" = name of the active stage or "Not started" |
| BOQ counters | SF BOQs received = rows with \`sfStatus === 'Received'\` of (rows − 1); Partial = \`sfStatus === 'Partial'\`; Not submitted likewise; GCC priced = \`gccStatus === 'Priced'\` |
| Bidder flags | invited = an Invitation email to the firm; replied = a Reply from it; proposal = a Submission from or to it; BAFO = a BAFO from it (all in \`tenderCorrespondence\`) |
| Transmittal counters | Issued = status Sent; To Studio Five = toCode S; To AICHT = toCode A; Draft, not issued = status other than Sent |
| Submittal counters | Approved / accepted = status matches Approved or Accepted; Under GCC review = "Under review"; Commented = "Commented" |
| Forwarding order | "Not yet sent" rows first, then newest first |
| Status colour | page function stc(status), first match wins, case-sensitive unless noted: Missing, Not found → amber; Approved, Accepted, Closed, Reached, Sent, Done, Issued, Responded → green; Not yet, Late, Draft → amber; review, Partly, progress, Answered, Planned (any case) → blue; anything else grey |
| Overview "Status today" | Open action items = number of \`actions\`; overdue = those with \`late\` |

## Differences inside workspace.html

Found by the generator by comparing rows with the same name in two tables. The first table named is the superseded one; use the second.

${differences.length ? differences.map(d => `- ${d}`).join('\n') : '- None found.'}

## Image paths named by the registers

${assetRefs.size} image paths are named in the registers (site walk, 360° tour, room gallery, growth sequences, concept views, film sprites). ${missingAssets.length ? `${missingAssets.length} of them are not in the repository:\n\n${missingAssets.map(p => `- \`${p}\` (named by ${whereUsed(p).join(', ')})`).join('\n')}` : 'All of them exist in the repository.'}

## Open points for whoever uses this file

${openPoints.map(x => `- ${x}`).join('\n')}
`;
const mdPath = path.join(OUT_DIR, 'SCHEMA.md');
fs.writeFileSync(mdPath, md);

// ---------------------------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------------------------
JSON.parse(fs.readFileSync(jsonPath, 'utf8'));   // the file parses
console.log(`project.json  ${(fs.statSync(jsonPath).size / 1024).toFixed(0)} KB   generated ${BUILD_DATE}   source sha256 ${project.sourceSha256.slice(0, 12)}`);
console.log(`SCHEMA.md     ${(fs.statSync(mdPath).size / 1024).toFixed(0)} KB\n`);
console.log('Collection'.padEnd(24) + 'Rows'.padStart(6) + '  Source');
console.log('-'.repeat(24) + ' ' + '-'.repeat(5) + '  ' + '-'.repeat(40));
for (const s of SPECS) console.log(s.name.padEnd(24) + String(data[s.name].length).padStart(6) + '  ' + s.source.slice(0, 70));
console.log(`\n${SPECS.length} collections, ${SPECS.reduce((a, s) => a + data[s.name].length, 0)} rows; ${Object.keys(enums).length} enums; ${Object.keys(constants).length} constants`);
console.log(`image paths named: ${assetRefs.size}, missing from the repo: ${missingAssets.length}${missingAssets.length ? ' (' + missingAssets.join(', ') + ')' : ''}`);
console.log(`differences inside workspace.html: ${differences.length}`);
if (warnings.length) { console.log(`\nWARNINGS (${warnings.length})`); for (const w of warnings) console.log('  - ' + w); }
