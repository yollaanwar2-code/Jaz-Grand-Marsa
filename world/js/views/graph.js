// The project graph: how the record hangs together, drawn like a sheet of the drawing set.
//
//   #/graph              the areas of the world against the kinds of record: how many records tie
//                        each area to each kind, with the open and the late ones marked
//   #/graph/<ref>        one record (or area:<id>) at the left and everything it connects to, in
//                        columns by kind, in the order of the chain
//                        place -> design -> RFI -> submittal -> procurement -> cost -> programme
//                        -> meetings and actions -> risks -> decisions; each node shows its status
//   ?kind=<kind>         brings one column of the drawing forward (used by the matrix cells)
//
// Relations come only from world/data/graph.json (tools/build-world-graph.js) and from the links an
// area's own sheet lists (world/data/areas/<id>.json "links"). Every line says how the relation is
// known: by id in the record, named in the record's text, or the text is about that part of the
// project, so an inferred relation is never read as a formal one. Records one step further (joined
// through a linked record) are listed under their column, without a line to the chosen node.
import { h, set, icon, tween, reducedMotion, lerp } from '../core/dom.js';
import { data } from '../core/data.js';
import { router } from '../core/router.js';
import { fmtDate, fmtRange, fmtMoney, statusTone, today, toDate, dayDiff, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityTitle, entityStatus, entityRoute, collectionLabel, collectionPlural } from '../core/entity.js';

/* ---------- the chain: kinds of record, in order ---------- */
const KINDS = [
  { id: 'place', label: 'Place', colls: ['area', 'zones', 'masterPlanElements'], note: 'Areas of the world, project zones, master plan elements' },
  { id: 'design', label: 'Design / Drawings', colls: ['sfDocuments', 'disciplines', 'documents', 'transmittals'], note: 'Studio Five documents, discipline status, the document register and transmittals' },
  { id: 'rfi', label: 'RFI', colls: ['rfis'], note: 'RFI log' },
  { id: 'submittals', label: 'Submittals', colls: ['submittals'], note: 'Submittals register' },
  { id: 'procurement', label: 'Procurement (BOQ)', colls: ['boqTracker'], note: 'BOQ tracker' },
  { id: 'cost', label: 'Cost', colls: ['estimatePackages', 'costLines'], note: 'GCC estimate by package, MEP cost lines' },
  { id: 'programme', label: 'Programme', colls: ['programmePhases', 'programmeMilestones', 'timelineMilestones', 'p6Gcc', 'p6Sf'], note: 'Programme phases, milestones, dated items, P6 activities' },
  { id: 'meetings', label: 'Meetings & actions', colls: ['meetings', 'actions', 'clientActions', 'forwardingCheck', 'lookAhead', 'closedActions'], note: 'Minutes, open and closed actions, client actions and inputs, look-ahead' },
  { id: 'risks', label: 'Risks', colls: ['risks', 'issues'], note: 'Risk register and issues log' },
  { id: 'decisions', label: 'Decisions', colls: ['decisions'], note: 'Decision log' },
];
const OTHER = { id: 'other', label: 'Other records', colls: [], note: 'Records of other registers' };
const ALL_KINDS = [...KINDS, OTHER];
const MATRIX_KINDS = KINDS.filter(k => k.id !== 'place');
const COLL_KIND = Object.fromEntries(KINDS.flatMap(k => k.colls.map(c => [c, k.id])));
const COLL_ORDER = Object.fromEntries(KINDS.flatMap(k => k.colls).map((c, i) => [c, i]));
const kindOf = id => ALL_KINDS.find(k => k.id === id) || OTHER;

// Area ids are fixed by the world (README). Names come from the area files; until an area file
// exists, the name the shell's menu already uses stands in.
const AREA_ORDER = ['rooms', 'restaurant', 'kitchen', 'rooftop', 'pool', 'landscape', 'spa', 'staff', 'site', 'utilities'];
const AREA_NAME = { rooms: 'Guest Rooms', restaurant: 'Restaurant', kitchen: 'Kitchen', rooftop: 'Rooftop Bar', pool: 'Swimming Pool', landscape: 'Landscape', spa: 'Spa', staff: 'Staff Accommodation', site: 'Site Works', utilities: 'Utilities' };

/* ---------- how a relation is known ---------- */
const RANK = { ref: 4, area: 3, cites: 2, about: 1 };
const LINK_ORDER = ['ref', 'area', 'cites', 'about'];
const LINK_FALLBACK = { ref: 'linked by id in the record', cites: "named in the record's text", about: "the record's text is about this part of the project", area: "listed on the area's own sheet in the world" };
const linkWords = k => (data.graph?.kinds || {})[k] || LINK_FALLBACK[k] || k;
const HUB = 12;               // a record linked to more than this many is a crossroads: nothing is inferred through it

/* ---------- reading a record ---------- */
const sameYear = d => toDate(d)?.getFullYear() === today().getFullYear();
const dl = d => (d ? fmtDate(d, sameYear(d) ? 'short' : 'medium') : '');
const PARTY = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator (Jaz)' };
const CODE = {
  actions: e => e.id, closedActions: e => e.id, clientActions: e => e.source, meetings: e => e.id, rfis: e => e.no || e.id,
  submittals: e => [e.ref, e.rev && 'Rev ' + e.rev].filter(Boolean).join(' · '), transmittals: e => e.ref, documents: e => e.ref,
  forwardingCheck: e => PARTY[e.fromCode] && 'From ' + PARTY[e.fromCode], risks: e => e.id, issues: e => e.id, decisions: e => e.id,
  zones: e => 'Zone ' + e.id, estimatePackages: () => 'OCE Rev.00', costLines: e => e.group, boqTracker: e => e.package,
  programmePhases: e => (e.party === 'gcc' ? 'GCC master schedule' : 'Studio Five programme'), disciplines: e => 'Discipline ' + e.id,
  p6Gcc: e => e.id, p6Sf: e => e.id, lookAhead: e => [e.day, e.time].filter(Boolean).join(' · '), masterPlanElements: e => 'No. ' + e.id,
  sfDocuments: () => 'SharePoint', timelineMilestones: e => e.ref,
};
const TITLE = {
  rfis: e => e.subject, meetings: e => e.focus || e.id, p6Gcc: e => e.name, p6Sf: e => e.name, masterPlanElements: e => e.name,
  costLines: e => e.item, boqTracker: e => e.item, programmePhases: e => e.phase, risks: e => e.risk, issues: e => e.issue,
};
const META = {
  actions: e => (e.dueISO ? 'Due ' + dl(e.dueISO) : e.dueText), closedActions: e => e.evidence, clientActions: e => (e.dueISO ? 'Due ' + dl(e.dueISO) : e.owner),
  meetings: e => (e.meetingDateISO ? 'Held ' + dl(e.meetingDateISO) : e.issuedISO ? 'Issued ' + dl(e.issuedISO) : ''),
  rfis: e => (e.raisedISO ? 'Raised ' + dl(e.raisedISO) : ''), submittals: e => (e.submittedISO ? 'Submitted ' + dl(e.submittedISO) : ''),
  transmittals: e => dl(e.dateISO), documents: e => dl(e.dateISO), forwardingCheck: e => (e.dateISO ? 'Received ' + dl(e.dateISO) : ''),
  risks: e => [e.category, e.score != null && 'score ' + e.score].filter(Boolean).join(' · '), issues: e => e.category, decisions: e => e.dateText,
  zones: e => e.package, estimatePackages: e => (e.amountEGP != null ? fmtMoney(e.amountEGP, 'full') : DATA_REQUIRED),
  costLines: e => [e.pageVariance?.varianceText, e.pageVariance?.variancePctText].filter(Boolean).join(' · '),
  boqTracker: e => (e.sfDueText ? 'Due ' + e.sfDueText : e.sfSubmittedDateText), programmePhases: e => (e.startISO ? fmtRange(e.startISO, e.endISO) : ''),
  programmeMilestones: e => (e.gccDateISO ? 'GCC ' + dl(e.gccDateISO) : e.sfDateISO ? 'Studio Five ' + dl(e.sfDateISO) : ''),
  timelineMilestones: e => dl(e.dateISO), disciplines: e => e.firm, p6Gcc: e => (e.startISO ? fmtRange(e.startISO, e.finishISO) : ''),
  p6Sf: e => (e.startISO ? fmtRange(e.startISO, e.finishISO) : ''), lookAhead: e => e.kind,
};
const DATE = {
  actions: e => e.dueISO, clientActions: e => e.dueISO, meetings: e => e.meetingDateISO || e.issuedISO, rfis: e => e.raisedISO, submittals: e => e.submittedISO,
  transmittals: e => e.dateISO, documents: e => e.dateISO, forwardingCheck: e => e.dateISO, decisions: e => e.dateISO, programmePhases: e => e.startISO,
  programmeMilestones: e => e.gccDateISO || e.sfDateISO, timelineMilestones: e => e.dateISO, p6Gcc: e => e.startISO, p6Sf: e => e.startISO,
};
const ID_LIKE = new Set(['actions', 'closedActions', 'meetings', 'rfis', 'risks', 'issues', 'decisions', 'zones', 'p6Gcc', 'p6Sf', 'disciplines', 'masterPlanElements']);
const txt = v => (v == null || v === '—' || v === '–' ? '' : String(v).trim());

/** Days late by the workspace formulas (SCHEMA.md, "Derived values"): actions and client actions only. -1 = overdue without a date. */
function lateDays(e) {
  if (e._coll === 'actions') { const d = e.dueISO ? Math.max(0, dayDiff(today(), e.dueISO)) : 0; return d || (e.forcedLate ? -1 : 0); }
  if (e._coll === 'clientActions') return e.status === 'Open' && e.dueISO && toDate(e.dueISO) < today() ? Math.max(1, dayDiff(today(), e.dueISO)) : 0;
  return 0;
}
// Statuses the shared vocabulary leaves neutral although the wording says something is still to come.
const OPEN_WORDS = /not submitted|awaiting|commented|to be confirmed|for approval|reconcile|\breview\b|pending|planned/i;
const isOpen = n => !!n.late || (!!n.status && (['now', 'next', 'wait', 'alert'].includes(statusTone(n.status)) || (statusTone(n.status) === 'none' && OPEN_WORDS.test(n.status))));
const urgency = n => (n.late ? 0 : { alert: 1, now: 2, wait: 3, next: 4, none: 5, done: 6 }[statusTone(n.status)] ?? 5);
const byUrgency = (a, b) => urgency(a) - urgency(b) || (COLL_ORDER[a.coll] ?? 99) - (COLL_ORDER[b.coll] ?? 99) || String(b.date || '').localeCompare(String(a.date || '')) || a.title.localeCompare(b.title);

/* ---------- the index: adjacency and nodes, built once per data load ---------- */
let IX = null;
function index() {
  const g = data.graph || { links: [], areas: {} };
  if (IX && IX.g === g && IX.nAreas === data.areas.length) return IX;
  const adj = new Map();
  const known = r => typeof r === 'string' && (r.startsWith('area:') || !!data.entity(r));
  const add = (a, b, k) => { let m = adj.get(a); if (!m) adj.set(a, (m = new Map())); const cur = m.get(b); if (!cur || (RANK[k] || 0) > (RANK[cur] || 0)) m.set(b, k); };
  for (const l of g.links || []) { const [a, b, k = 'about'] = l; if (a !== b && known(a) && known(b)) { add(a, b, k); add(b, a, k); } }
  for (const ar of data.areas) for (const [coll, ids] of Object.entries(ar.links || {})) for (const id of [].concat(ids || [])) {
    const r = `${coll}:${id}`; if (data.entity(r)) { add('area:' + ar.id, r, 'area'); add(r, 'area:' + ar.id, 'area'); }
  }
  const ids = new Set([...data.areas.map(a => a.id), ...Object.keys(g.areas || {})]);
  const ord = id => data.area(id)?.order ?? 1000 + (AREA_ORDER.includes(id) ? AREA_ORDER.indexOf(id) : 99);
  IX = { g, adj, nAreas: data.areas.length, areaIds: [...ids].sort((a, b) => ord(a) - ord(b)), nodes: new Map(), search: null };
  return IX;
}
const deg = r => IX.adj.get(r)?.size || 0;
const areaName = id => data.area(id)?.name || AREA_NAME[id] || id;
const areaHref = id => { const a = data.area(id); return a?.route || 'area/' + id; };
const zonesOf = id => [...(IX.adj.get('area:' + id) || new Map()).keys()].filter(r => r.startsWith('zones:')).map(r => 'Zone ' + r.slice(6));

function nodeOf(ref) {
  if (IX.nodes.has(ref)) return IX.nodes.get(ref);
  let n = null;
  if (ref.startsWith('area:')) {
    const id = ref.slice(5), a = data.area(id);
    n = { ref, coll: 'area', kind: 'place', type: 'Area', code: txt(a?.kicker) || zonesOf(id).join(' · '), title: areaName(id), status: txt(a?.status?.stage), meta: '', date: '', late: 0, area: id, exists: !!a };
  } else {
    const e = data.entity(ref);
    if (e) {
      const c = e._coll;
      n = { ref, coll: c, kind: COLL_KIND[c] || 'other', type: collectionLabel(c), code: txt(CODE[c]?.(e)), title: txt(TITLE[c]?.(e)) || txt(entityTitle(ref)) || String(e.id),
        status: txt(entityStatus(ref)), meta: txt(META[c]?.(e)), date: DATE[c]?.(e) || '', late: lateDays(e) };
    }
  }
  IX.nodes.set(ref, n);
  return n;
}
function shortLabel(ref) {
  const n = IX && nodeOf(ref); if (!n) return ref;
  if (n.coll === 'area') return n.title;
  if (ID_LIKE.has(n.coll)) return `${n.type} ${ref.slice(n.coll.length + 1)}`;
  return n.title;
}

/* ---------- a node's neighbourhood: direct links, and records one step further ---------- */
function neighbourhood(ref) {
  const direct = IX.adj.get(ref) || new Map();
  const further = new Map();
  for (const [n] of direct) {
    if (n.startsWith('area:')) continue;
    const nn = IX.adj.get(n); if (!nn || nn.size > HUB) continue;
    for (const [m] of nn) { if (m === ref || direct.has(m)) continue; (further.get(m) || further.set(m, []).get(m)).push(n); }
  }
  const cols = ALL_KINDS.map(k => ({ k, direct: [], further: [] }));
  const col = id => cols.find(c => c.k.id === id) || cols[cols.length - 1];
  for (const [r, link] of direct) { const n = nodeOf(r); if (n) col(n.kind).direct.push({ ...n, link }); }
  for (const [r, via] of further) { const n = nodeOf(r); if (n) col(n.kind).further.push({ ...n, via }); }
  for (const c of cols) { c.direct.sort(byUrgency); c.further.sort((a, b) => b.via.length - a.via.length || byUrgency(a, b)); c.further = c.further.slice(0, 24); }
  return { cols, nDirect: direct.size, nFurther: further.size, byLink: LINK_ORDER.map(k => [k, [...direct.values()].filter(v => v === k).length]).filter(([, n]) => n) };
}

/* ---------- the path walked through the graph (per browser tab) ---------- */
const TRAIL_KEY = 'jgm.graph.trail';
const readTrail = () => { try { const t = JSON.parse(sessionStorage.getItem(TRAIL_KEY) || '[]'); return Array.isArray(t) ? t.filter(x => typeof x === 'string') : []; } catch (e) { return []; } };
const saveTrail = t => { try { sessionStorage.setItem(TRAIL_KEY, JSON.stringify(t)); } catch (e) { /* private mode: the path lives for this page only */ } };

/* ---------- small pieces ---------- */
const kindSample = k => h('svg.gr-sample', { viewBox: '0 0 30 8', width: 30, height: 8, 'aria-hidden': 'true' }, h('path', { d: 'M1 4.5H29', class: 'gr-br gr-br--' + k }));
const statusEl = s => (s ? h('span.status.wrap-ok.status--' + statusTone(s), s) : null);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pluralColl = c => (c === 'area' ? 'Areas' : collectionPlural(c));

export default {
  id: 'graph', css: ['world/css/graph.css'], theme: 'light', immersive: false,
  title: r => (r?.params?.ref && IX ? 'Project Graph · ' + shortLabel(r.params.ref) : 'Project Graph'),

  async mount(root, route, app) {
    let pending = null, drawEl = null, focusEl = null, gridEl = null, svgEl = null, ro = null, raf = 0, reveal = null, ghostT = null, alive = true;
    let clip = null, clipBox = null, revealK = 1, edge = null;
    const page = h('div.gr');
    const headEl = h('header.gr-head');
    const bodyEl = h('div.gr-body');
    set(root, set(page, headEl, bodyEl));

    try { await data.project(); }
    catch (e) {
      console.error('[graph] project data', e);
      app.setCrumbs([{ label: 'Project Intelligence', href: app.href('intel') }, { label: 'Project Graph' }]);
      set(page, h('section.page-msg', h('span.kicker', NOT_AVAILABLE), h('h1', 'The project record could not be loaded'),
        h('p', 'The graph is drawn from the project registers. The rest of the project world is unaffected.'),
        h('div.gr-msg-act', h('a.btn.btn--solid', { href: app.href('map') }, 'Back to the Master Plan'), h('a.btn', { href: 'workspace.html' }, 'Document workspace'))));
      return {};
    }
    index();

    /* ---------- search: any record or area by id or words ---------- */
    const search = (() => {
      const input = h('input.gr-sr-in#grSearch', { type: 'search', placeholder: 'RFI-004, MOM-07, rooftop, P0 …', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go',
        role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'grResults', 'aria-autocomplete': 'list' });
      const list = h('ul.gr-sr-list#grResults', { role: 'listbox', 'aria-label': 'Records and areas found', hidden: true });
      const el = h('div.gr-sr', { role: 'search' },
        h('label.gr-sr-field', icon('search', 16), h('span.sr', 'Find a record or an area by its number or words'), input,
          h('kbd.gr-sr-key', { 'aria-hidden': 'true' }, '/')),
        list);
      let hits = [], active = -1, blurT = 0;
      const compact = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
      async function build() {
        if (IX.search) return IX.search;
        const p = await data.project(); const out = [];
        const colls = [...new Set([...Object.keys(IX.g.labels || {}), ...Object.keys(COLL_KIND)])].filter(c => c !== 'area');
        for (const c of colls) {
          const rows = (p.collections || p)[c];
          if (!Array.isArray(rows)) continue;
          for (const row of rows) {
            if (!row || row.id == null) continue;
            const ref = `${c}:${row.id}`, n = nodeOf(ref); if (!n) continue;
            const extra = [row.ref, row.no, row.subject, row.task, row.item, row.description, row.name, row.focus, row.package, row.milestone, row.label].filter(v => typeof v === 'string');
            out.push({ ref, coll: c, n, id: compact(row.id), code: compact(n.code), title: compact(n.title), text: compact([row.id, n.code, n.title, n.status, ...extra].join(' ')), words: n.title.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean) });
          }
        }
        for (const id of IX.areaIds) {
          const n = nodeOf('area:' + id), a = data.area(id);
          out.push({ ref: 'area:' + id, coll: 'area', n, id: compact(id), code: compact(n.code), title: compact(n.title), text: compact([id, n.title, a?.short, a?.kicker, n.code].join(' ')), words: n.title.toLowerCase().split(/\s+/) });
        }
        return (IX.search = out);
      }
      function score(x, q, toks) {
        if (!toks.every(t => x.text.includes(t))) return -1;
        // the record's own number first, then the reference it carries, then its words
        let s = 0;
        if (x.id === q) s += 1000; else if (x.id.endsWith(q)) s += 800; else if (x.id.startsWith(q)) s += 700; else if (x.id.includes(q)) s += 450;
        else if (x.code === q) s += 600; else if (x.code.startsWith(q)) s += 400; else if (x.code.includes(q)) s += 250;
        if (x.title.startsWith(q)) s += 120;
        if (toks.every(t => x.words.some(w => compact(w).startsWith(t)))) s += 80;
        if (x.coll === 'area') s += 60;
        return s + Math.min(deg(x.ref), 30);
      }
      async function run() {
        const raw = input.value.trim();
        if (!raw) return close();
        const all = await build();
        const toks = raw.split(/\s+/).map(compact).filter(Boolean), q = compact(raw);
        hits = all.map(x => [x, score(x, q, toks)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([x]) => x);
        active = hits.length ? 0 : -1;
        draw();
      }
      function draw() {
        set(list, hits.length ? hits.map((x, i) => h('li.gr-sr-opt', { id: 'grOpt' + i, role: 'option', 'aria-selected': String(i === active), dataset: { ref: x.ref },
          onpointerdown: e => e.preventDefault(), onclick: () => pick(x.ref) },
          h('span.gr-sr-k', x.n.type, x.n.code ? ' · ' + x.n.code : ''), h('span.gr-sr-t', x.n.title),
          h('span.gr-sr-s', statusEl(x.n.status), h('span', plural(deg(x.ref), 'connection', 'connections')))))
          : h('li.gr-sr-none', { role: 'presentation' }, 'No record or area matches “' + input.value.trim() + '”.'));
        list.hidden = false; input.setAttribute('aria-expanded', 'true');
        input.setAttribute('aria-activedescendant', active >= 0 ? 'grOpt' + active : '');
        list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
      }
      function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); hits = []; active = -1; }
      function pick(ref) { input.value = ''; close(); input.blur(); go(ref); }
      input.addEventListener('input', run);
      input.addEventListener('focus', () => { clearTimeout(blurT); if (input.value.trim()) run(); build(); });
      input.addEventListener('blur', () => { blurT = setTimeout(close, 120); });
      input.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!hits.length) return; e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; draw(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (hits[active]) pick(hits[active].ref); }
        else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); close(); } else input.blur(); }
      });
      return { el, focus: () => input.focus() };
    })();
    function onKey(e) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,textarea,select,[contenteditable]') || app.panel.isOpen) return;
      e.preventDefault(); search.focus();
    }
    addEventListener('keydown', onKey);

    /* ---------- moving through the graph ---------- */
    function go(ref, query) { router.go('graph/' + encodeURIComponent(ref), query || null); }
    function recentre(ref, fromEl, query) {
      const rect = fromEl?.getBoundingClientRect?.();
      pending = rect && rect.width ? { ref, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } } : null;
      if (reducedMotion() || !fromEl) return go(ref, query);
      bodyEl.classList.add('is-leaving');
      fromEl.classList.add('is-picked');
      setTimeout(() => { if (alive) go(ref, query); }, 170);
    }

    /* ---------- overview: areas against kinds of record ---------- */
    function renderOverview() {
      app.setCrumbs([{ label: 'Project Intelligence', href: app.href('intel') }, { label: 'Project Graph' }]);
      const g = IX.g, nLinks = (g.links || []).length;
      headEl.className = 'gr-head';
      set(headEl,
        h('div.gr-head-t',
          h('span.kicker', 'Project Intelligence · Project graph'),
          h('h1.gr-h1', 'Project Graph'),
          h('p.lead.gr-lead', 'Every RFI, submittal, cost line, programme activity, minute and action is tied to the places it concerns; each number below counts the records that connect one area of the world to one kind of record.')),
        h('div.gr-head-s', h('div.gr-sr-wrap', h('span.kicker.gr-sr-label', { 'aria-hidden': 'true' }, 'Find any record or area'), search.el),
          h('p.small.gr-asof', nLinks ? `${nLinks.toLocaleString('en-GB')} relations worked out from the project record${g.generated ? ' of ' + fmtDate(g.generated) : ''}.` : 'The relations file is not available yet: the counts below stay empty until it is.')));

      // the matrix
      const rows = IX.areaIds.map(id => {
        const cells = Object.fromEntries(MATRIX_KINDS.map(k => [k.id, { n: 0, open: 0, late: 0 }]));
        let total = 0;
        for (const r of (IX.adj.get('area:' + id) || new Map()).keys()) {
          const n = nodeOf(r); if (!n || n.coll === 'area') continue;
          total++;
          const c = cells[n.kind]; if (!c) continue;
          c.n++; if (n.late) c.late++; if (isOpen(n)) c.open++;
        }
        return { id, cells, total };
      });
      const distinct = Object.fromEntries(MATRIX_KINDS.map(k => [k.id, new Set()]));
      const all = new Set();
      for (const id of IX.areaIds) for (const r of (IX.adj.get('area:' + id) || new Map()).keys()) { const n = nodeOf(r); if (!n || n.coll === 'area') continue; all.add(r); distinct[n.kind]?.add(r); }

      const cellEl = (row, k) => {
        const c = row.cells[k.id], name = areaName(row.id);
        if (!c.n) return h('div.gr-mx-cell.is-empty', { role: 'cell' }, h('span.gr-mx-k', { 'aria-hidden': 'true' }, k.label), h('span.gr-mx-dash', { 'aria-label': 'No records' }, '—'));
        return h('div.gr-mx-cell', { role: 'cell' },
          h('button.gr-mx-btn', { type: 'button', dataset: { area: row.id, kind: k.id },
            'aria-label': `${name}, ${k.label}: ${plural(c.n, 'record', 'records')}${c.open ? ', ' + c.open + ' open' : ''}${c.late ? ', ' + c.late + ' late' : ''}. Show them in the graph.`,
            onclick: ev => recentre('area:' + row.id, ev.currentTarget, { kind: k.id }) },
            h('span.gr-mx-k', { 'aria-hidden': 'true' }, k.label),
            h('b.gr-mx-n.num', String(c.n)),
            h('span.gr-mx-marks', { 'aria-hidden': 'true' },
              c.open ? h('span.gr-mk.gr-mk--open', `${c.open} open`) : null,
              c.late ? h('span.gr-mk.gr-mk--late', `${c.late} late`) : null)));
      };
      const mx = h('div.gr-mx', { role: 'table', 'aria-label': 'Records connecting each area of the world to each kind of record', 'aria-rowcount': String(rows.length + 2) },
        h('div.gr-mx-row.gr-mx-head', { role: 'row' },
          h('span.gr-mx-c0', { role: 'columnheader' }, 'Area of the world'),
          MATRIX_KINDS.map(k => h('span.gr-mx-ch', { role: 'columnheader', title: k.note }, k.label)),
          h('span.gr-mx-ch.gr-mx-tot', { role: 'columnheader' }, 'All records')),
        rows.map((row, i) => h('div.gr-mx-row', { role: 'row', dataset: { area: row.id } },
          h('div.gr-mx-c0', { role: 'rowheader' },
            h('button.gr-mx-area', { type: 'button', 'aria-label': `${areaName(row.id)}: ${plural(row.total, 'record', 'records')}. Show its connections in the graph.`, onclick: ev => recentre('area:' + row.id, ev.currentTarget.closest('.gr-mx-row')) },
              h('span.gr-mx-no', String(i + 1).padStart(2, '0')),
              h('span.gr-mx-name', areaName(row.id)),
              h('span.gr-mx-sub', nodeOf('area:' + row.id).code || h('span.na', DATA_REQUIRED)),
              h('span.gr-mx-count', plural(row.total, 'record', 'records')),
              h('span.gr-mx-go', { 'aria-hidden': 'true' }, icon('arrow', 15)))),
          MATRIX_KINDS.map(k => cellEl(row, k)),
          h('div.gr-mx-tot', { role: 'cell' }, h('b.num', String(row.total))))),
        h('div.gr-mx-row.gr-mx-foot', { role: 'row' },
          h('span.gr-mx-c0', { role: 'rowheader' }, 'All areas', h('small', 'each record counted once')),
          MATRIX_KINDS.map(k => h('span.gr-mx-cell', { role: 'cell' }, h('span.gr-mx-k', { 'aria-hidden': 'true' }, k.label), distinct[k.id].size ? h('b.num', String(distinct[k.id].size)) : h('span.gr-mx-dash', '—'))),
          h('span.gr-mx-tot', { role: 'cell' }, h('b.num', String(all.size)))));

      // the records most of the thread runs through
      const hubs = [...IX.adj.keys()].filter(r => !r.startsWith('area:') && nodeOf(r)).sort((a, b) => deg(b) - deg(a) || a.localeCompare(b)).slice(0, 8);
      const areaRel = {};
      for (const id of IX.areaIds) for (const k of (IX.adj.get('area:' + id) || new Map()).values()) areaRel[k] = (areaRel[k] || 0) + 1;
      const kinds = LINK_ORDER.filter(k => areaRel[k]);
      const nByKind = k => areaRel[k] || 0;

      const scroller = h('div.gr-mx-scroll', mx), mxWrap = h('div.gr-mx-wrap', scroller);
      edge = () => mxWrap.classList.toggle('can-r', scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft > 4);
      scroller.addEventListener('scroll', edge, { passive: true });
      requestAnimationFrame(() => edge?.());
      set(bodyEl,
        h('section.gr-sheet', { 'aria-label': 'Areas against kinds of record' },
          mxWrap,
          h('div.gr-key',
            h('div.gr-key-g', h('span.kicker', 'Reading the sheet'),
              h('ul.gr-key-l',
                h('li', h('b.num', '12'), h('span', 'records connect the area to that kind of record. A record about two areas counts in both rows.')),
                h('li', h('span.gr-mk.gr-mk--open', 'open'), h('span', 'its status, in the record’s own words, reads as in progress, waiting, planned or flagged.')),
                h('li', h('span.gr-mk.gr-mk--late', 'late'), h('span', 'an action or client action past its due date, worked out today in your browser from the dates in the record.')))),
            h('div.gr-key-g', h('span.kicker', 'How a record is tied to an area'),
              h('ul.gr-key-l', kinds.map(k => h('li', kindSample(k), h('span', linkWords(k) + (nByKind(k) ? ` · ${nByKind(k).toLocaleString('en-GB')} relations` : ''))))),
              h('p.small', 'A record joins an area when an id field points at it, when its text names it, or when its text is about that part of the project. Choose a number or an area to follow the thread.')))),
        hubs.length ? h('section.gr-hubs', { 'aria-labelledby': 'grHubsH' },
          h('div.gr-sec-h', h('h2#grHubsH.gr-h2', 'Where the threads meet'), h('p.small', 'The records with the most connections. Open the record, or follow it in the graph.')),
          h('ol.gr-hub-list', hubs.map((r, i) => { const n = nodeOf(r); return h('li.gr-hub',
            h('button.gr-hub-main', { type: 'button', onclick: () => app.openEntity(r), 'aria-label': `Open the record: ${n.type} ${n.code}, ${n.title}` },
              h('span.gr-hub-no', String(i + 1).padStart(2, '0')),
              h('span.gr-hub-b', h('span.gr-node-k', n.type, n.code ? ' · ' + n.code : ''), h('span.gr-hub-t', n.title), statusEl(n.status)),
              h('span.gr-hub-n', h('b.num', String(deg(r))), h('small', 'connections'))),
            h('button.gr-hub-go', { type: 'button', 'aria-label': 'Follow in the graph: ' + n.title, onclick: ev => recentre(r, ev.currentTarget.closest('.gr-hub')) }, h('span', 'Follow'), icon('arrow', 14))); }))) : null);
    }

    /* ---------- focus: one node and its connections ---------- */
    function trailFor(ref) {
      let t = readTrail();
      const i = t.indexOf(ref);
      if (i >= 0) t = t.slice(0, i + 1);
      else if (t.length && IX.adj.get(t[t.length - 1])?.has(ref)) t.push(ref);
      else t = [ref];
      t = t.filter(r => nodeOf(r)).slice(-10);
      saveTrail(t);
      return t;
    }

    function nodeEl(n, far = false) {
      const label = `${n.type}${n.code ? ' ' + n.code : ''}: ${n.title}`;
      const main = h('button.gr-node-main', { type: 'button', 'aria-label': `Centre the graph on ${label}${n.status ? '. Status: ' + n.status : ''}${n.link ? '. ' + linkWords(n.link) : ''}`,
        onclick: ev => recentre(n.ref, ev.currentTarget.closest('.gr-node')) },
        h('span.gr-node-k', n.type, n.code ? h('span', ' · ' + n.code) : null),
        h('span.gr-node-t', n.title),
        n.status || n.meta ? h('span.gr-node-s', statusEl(n.status), n.meta ? h('span.gr-node-m', n.meta) : null) : null,
        far && n.via?.length ? h('span.gr-node-via', 'Through ' + n.via.slice(0, 2).map(shortLabel).join(', ') + (n.via.length > 2 ? ` and ${n.via.length - 2} more` : '')) : null);
      const second = n.coll === 'area'
        ? (n.exists ? h('a.gr-node-x', { href: app.href(areaHref(n.area)), 'aria-label': 'Enter the place: ' + n.title, title: 'Enter the place' }, icon('walk', 17)) : null)
        : h('button.gr-node-x', { type: 'button', 'aria-label': 'Open the record: ' + label, title: 'Open record', onclick: () => app.openEntity(n.ref) }, icon('doc', 17));
      return h('div.gr-node', { class: [far ? 'gr-node--far' : '', second ? '' : 'gr-node--one'].filter(Boolean).join(' '), dataset: n.link ? { ref: n.ref, link: n.link } : { ref: n.ref } }, main, second);
    }

    function colEl(c, i, picked) {
      const { k, direct, further } = c;
      const limit = picked ? Infinity : matchMedia('(max-width: 639px)').matches ? 5 : 6;
      const list = h('div.gr-col-list');
      const drawList = all => set(list, direct.slice(0, all ? direct.length : limit).map(n => nodeEl(n)),
        !all && direct.length > limit ? h('button.gr-more', { type: 'button', onclick: () => drawList(true) }, `Show all ${direct.length}`, icon('plus', 13)) : null);
      drawList(false);
      const counts = k.colls.length > 1 || !k.colls.length ? [...new Set(direct.map(n => n.coll))].sort((a, b) => (COLL_ORDER[a] ?? 99) - (COLL_ORDER[b] ?? 99)).map(cl => `${pluralColl(cl)} ${direct.filter(n => n.coll === cl).length}`) : [];
      let far = null;
      if (further.length) {
        const farList = h('div.gr-far-list');
        const farLimit = picked ? Infinity : 4;
        const drawFar = all => set(farList, further.slice(0, all ? further.length : farLimit).map(n => nodeEl(n, true)),
          !all && further.length > farLimit ? h('button.gr-more', { type: 'button', onclick: () => drawFar(true) }, `Show all ${further.length}`, icon('plus', 13)) : null);
        const tog = h('button.gr-far-h', { type: 'button', 'aria-label': `One step further: ${plural(further.length, 'record', 'records')} joined through a linked record` });
        const paint = o => {
          tog.setAttribute('aria-expanded', String(o));
          set(tog, h('span', 'One step further'), h('b.num', String(further.length)), icon(o ? 'minus' : 'plus', 13));
          if (o) drawFar(false); else set(farList);
        };
        tog.addEventListener('click', () => paint(tog.getAttribute('aria-expanded') !== 'true'));
        paint(!direct.length || picked);
        far = h('div.gr-far', tog, farList);
      }
      return h('section.gr-col', { class: picked ? 'is-picked' : '', tabindex: picked ? '-1' : null, dataset: { kind: k.id }, style: { '--i': i }, 'aria-label': `${k.label}: ${plural(direct.length, 'linked record', 'linked records')}${further.length ? ', ' + further.length + ' one step further' : ''}` },
        h('header.gr-col-h', h('h2.gr-col-k', k.label), h('b.gr-col-n.num', direct.length ? String(direct.length) : '—'),
          counts.length ? h('p.gr-col-sub', counts.join(' · ')) : null),
        list, far);
    }

    function renderFocus(ref, kind) {
      const n = nodeOf(ref);
      if (!n) {
        app.setCrumbs([{ label: 'Project Intelligence', href: app.href('intel') }, { label: 'Project Graph', href: app.href('graph') }, { label: 'Not found' }]);
        headEl.className = 'gr-head gr-head--focus';
        set(headEl, h('div.gr-head-t', h('span.kicker', 'Project graph')), h('div.gr-head-s', search.el));
        set(bodyEl, h('section.page-msg.gr-missing', h('span.kicker', 'Not in the project data'), h('h1', `There is no record “${ref}”`),
          h('p', 'Find it by its number or by words in the search above, or start again from the areas of the world.'),
          h('div.gr-msg-act', h('a.btn.btn--solid', { href: app.href('graph') }, 'All areas'), h('a.btn', { href: app.href('map') }, 'Master Plan'))));
        drawEl = null;
        return;
      }
      const nb = neighbourhood(ref);
      const trail = trailFor(ref);
      app.setCrumbs([{ label: 'Project Intelligence', href: app.href('intel') }, { label: 'Project Graph', href: app.href('graph') }, { label: shortLabel(ref) }]);
      document.title = `Project Graph · ${shortLabel(ref)} · JAZ Grand Marsa`;

      headEl.className = 'gr-head gr-head--focus';
      set(headEl,
        h('nav.gr-trail', { 'aria-label': 'Your path through the graph' },
          h('span.kicker', 'Path'),
          h('ol', h('li', h('a', { href: app.href('graph') }, 'All areas')),
            trail.map((r, i) => h('li', i === trail.length - 1 ? h('span', { 'aria-current': 'page' }, shortLabel(r)) : h('a', { href: app.href('graph/' + encodeURIComponent(r)) }, shortLabel(r)))))),
        h('div.gr-head-s', search.el));

      // the chosen node
      const area = n.coll === 'area' ? data.area(n.area) : null;
      const route = n.coll === 'area' ? null : entityRoute(ref);
      focusEl = h('article.gr-focus', { 'aria-labelledby': 'grFocusT' },
        h('div.gr-focus-a',
          h('span.kicker', n.coll === 'area' ? 'Area of the world' : n.type, n.code ? ' · ' + n.code : ''),
          h('h1#grFocusT.gr-focus-t', n.title),
          n.status || n.meta ? h('p.gr-focus-s', statusEl(n.status), n.meta ? h('span', n.meta) : null) : null,
          area?.summary ? h('p.gr-focus-p', area.summary) : null,
          area?.status?.text ? h('p.gr-focus-p', area.status.text, area.status.src ? h('span.src', area.status.src + (area.status.asOf ? ' · as of ' + fmtDate(area.status.asOf) : '')) : null) : null),
        h('div.gr-focus-b',
          h('dl.gr-focus-l',
            h('dt', 'Connections'), h('dd', h('b.num', String(nb.nDirect))),
            nb.byLink.flatMap(([k, c]) => [h('dt', kindSample(k), h('span', linkWords(k))), h('dd', String(c))]),
            nb.nFurther ? [h('dt', h('span.gr-sample.gr-sample--far', { 'aria-hidden': 'true' }), h('span', 'one step further, through a linked record')), h('dd', String(nb.nFurther))] : null),
          h('div.gr-focus-act',
            n.coll !== 'area' || n.exists ? h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => app.openEntity(ref) }, n.coll === 'area' ? 'Open project control' : 'Open record') : null,
            n.coll === 'area' && n.exists ? h('a.btn.btn--sm', { href: app.href(areaHref(n.area)) }, 'Enter the place', icon('arrow', 14)) : null,
            route ? h('a.more.gr-focus-reg', { href: app.href(route) }, 'In the register') : null),
          n.coll === 'area' && !n.exists ? h('p.small.gr-focus-na', h('span.na', NOT_AVAILABLE), ' The place itself is not open in the world yet.') : null));

      const shown = nb.cols.filter(c => c.direct.length || c.further.length);
      const absent = nb.cols.filter(c => c.k.id !== 'other' && !c.direct.length && !c.further.length);
      gridEl = h('div.gr-grid', shown.map((c, i) => colEl(c, i, c.k.id === kind)));
      svgEl = h('svg.gr-lines', { 'aria-hidden': 'true', focusable: 'false' });
      drawEl = h('div.gr-draw', { class: shown.length ? '' : 'is-alone' }, svgEl, focusEl, shown.length ? gridEl : h('p.gr-alone', 'No other record connects to this one in the project record.'));

      set(bodyEl,
        drawEl,
        absent.length && shown.length ? h('p.gr-absent', h('span.kicker', 'Not connected in the record'), h('span', absent.map(c => c.k.label).join(' · '))) : null,
        h('section.gr-key.gr-key--focus',
          h('div.gr-key-g', h('span.kicker', 'How each line is known'),
            h('ul.gr-key-l', LINK_ORDER.filter(k => k !== 'area' || nb.byLink.some(([x]) => x === 'area')).map(k => h('li', kindSample(k), h('span', linkWords(k)))),
              h('li', h('span.gr-sample.gr-sample--far', { 'aria-hidden': 'true' }), h('span', 'one step further: joined to a linked record, not to this one; no line is drawn')))),
          h('div.gr-key-g', h('span.kicker', 'Moving through the graph'),
            h('p.small', 'Select any record to put it at the centre; your path is kept above, and the browser’s back button walks it back. The page icon opens the full record with its sources.'))));

      bodyEl.classList.remove('is-leaving');
      ro?.disconnect();
      ro = new ResizeObserver(() => schedule());
      ro.observe(drawEl);
      const from = pending && pending.ref === ref ? pending.rect : null;
      pending = null;
      requestAnimationFrame(() => {
        if (!alive || !drawEl?.isConnected) return;
        const top = drawEl.getBoundingClientRect().top;
        if (!kind && (top < 0 || top > innerHeight * 0.55)) scrollTo({ top: 0, behavior: 'auto' });
        drawLines(true);
        const picked = kind && gridEl.querySelector(`.gr-col[data-kind="${kind}"]`);
        const toPicked = () => { if (picked && alive) { const r = picked.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.6) picked.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); picked.focus({ preventScroll: true }); } };
        if (from && !reducedMotion()) ghost(from, focusEl).then(toPicked); else toPicked();
      });
    }

    /* ---------- the drawing: hairline routing from the chosen node to every linked node ---------- */
    function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => drawLines(false)); }
    function drawLines(animate) {
      if (!alive || !drawEl?.isConnected || !gridEl?.isConnected) return;
      const box = drawEl.getBoundingClientRect();
      const P = el => { const r = el.getBoundingClientRect(); return { l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top }; };
      const W = Math.ceil(box.width), H = Math.ceil(drawEl.scrollHeight);
      const F = P(focusEl), G = P(gridEl);
      const R = 7, INSET = 7, ATT = 20;
      const px = v => Math.round(v) + 0.5;
      const cols = [...gridEl.children].filter(el => el.classList.contains('gr-col')).map(el => ({ b: P(el), nodes: [...el.querySelectorAll(':scope > .gr-col-list > .gr-node[data-link]')].map(nd => ({ b: P(nd), link: nd.dataset.link })) }));
      const aside = G.l > F.r + 4;
      const rows = [];
      for (const c of cols) { let row = rows.find(x => Math.abs(x.top - c.b.t) < 6); if (!row) rows.push((row = { top: c.b.t, cols: [] })); row.cols.push(c); }
      const lrows = rows.map(r => ({ top: px(r.top), linked: r.cols.filter(c => c.nodes.length) })).filter(r => r.linked.length);
      const railX = c => px(c.b.l + INSET);
      const segs = [], branches = [], dots = [];
      if (lrows.length) {
        const first = lrows[0], last = lrows[lrows.length - 1];
        const spineX = aside ? px(G.l - 32) : px(G.l + INSET);
        const lastAttach = c => px(c.nodes[c.nodes.length - 1].b.t + ATT);
        // 1. from the chosen node to the spine. Beside the drawing: the node's top rule runs on as the
        //    bus of the first row. Above it (tablet, phone): the spine drops from the node's lower edge.
        let busRows = lrows, spineTop;
        if (aside) {
          const oy = px(F.t);
          if (first.top === oy) {
            const end = railX(first.linked[first.linked.length - 1]);
            segs.push(`M${px(F.r)} ${oy}H${end - R}Q${end} ${oy} ${end} ${oy + R}`);
            busRows = lrows.slice(1); spineTop = oy;
          } else { segs.push(`M${px(F.r)} ${oy}H${spineX - R}Q${spineX} ${oy} ${spineX} ${oy + R}`); spineTop = oy + R; }
          dots.push([px(F.r), oy, 3.2]);
        } else { spineTop = px(F.b); dots.push([spineX, spineTop, 3.2]); }
        // 2. the spine down to the last row
        const lastBus = busRows[busRows.length - 1];
        if (aside && lastBus) segs.push(`M${spineX} ${spineTop}V${lastBus.top - R}Q${spineX} ${lastBus.top} ${spineX + R} ${lastBus.top}`);
        else if (!aside) segs.push(`M${spineX} ${spineTop}V${last.top}`);
        // 3. a bus along the top of each row, then a rail down each linked column, a branch to each node
        lrows.forEach(row => {
          const lastCol = row.linked[row.linked.length - 1], endX = railX(lastCol);
          const onTrunk = !busRows.includes(row);
          const hasBus = !onTrunk && endX > spineX + 1;
          if (hasBus) {
            const startX = aside && row === lastBus ? spineX + R : spineX;
            if (endX - R > startX) segs.push(`M${startX} ${row.top}H${endX - R}Q${endX} ${row.top} ${endX} ${row.top + R}`);
          }
          for (const c of row.linked) {
            const x = railX(c), cornered = c === lastCol && (onTrunk || hasBus);
            const y0 = cornered ? row.top + R : row.top, y1 = lastAttach(c) - R;
            if (y1 > y0) segs.push(`M${x} ${y0}V${y1}`);
            dots.push([x, row.top, 2.2]);
            for (const nd of c.nodes) { const y = px(nd.b.t + ATT); branches.push([`M${x} ${y - R}Q${x} ${y} ${x + R} ${y}H${Math.round(nd.b.l)}`, nd.link]); }
          }
        });
      }
      clip = h('rect', { x: 0, y: 0 });
      clipBox = { W, H, aside };
      set(svgEl,
        h('defs', h('clipPath', { id: 'grClip' }, clip)),
        h('g', { 'clip-path': 'url(#grClip)' },
          segs.map(d => h('path.gr-ln', { d })),
          branches.map(([d, k]) => h('path', { d, class: 'gr-br gr-br--' + k })),
          dots.map(([x, y, r]) => h('circle.gr-dot', { cx: x, cy: y, r }))));
      svgEl.setAttribute('width', W); svgEl.setAttribute('height', H);
      svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
      if (animate && !reducedMotion()) {
        reveal?.cancel?.(); revealK = 0; applyClip();
        reveal = tween(aside ? 820 : 900, k => { revealK = k; applyClip(); });
      } else applyClip();
    }
    // The lines are revealed in drawing order (left to right beside the node, top to bottom below it).
    // A redraw while the reveal runs keeps its progress.
    function applyClip() {
      if (!clip || !clipBox) return;
      const { W, H, aside } = clipBox;
      clip.setAttribute('width', (aside ? W * revealK : W).toFixed(1));
      clip.setAttribute('height', (aside ? H : H * revealK).toFixed(1));
    }

    /* ---------- the selected node travels to the centre ---------- */
    function ghost(from, toEl) {
      return new Promise(res => {
        const to = toEl.getBoundingClientRect();
        if (!to.width) return res();
        const g = h('div.gr-ghost', { 'aria-hidden': 'true' });
        document.body.append(g);
        toEl.classList.add('is-arriving');
        ghostT?.cancel?.();
        const place = k => Object.assign(g.style, { left: lerp(from.left, to.left, k) + 'px', top: lerp(from.top, to.top, k) + 'px', width: lerp(from.width, to.width, k) + 'px', height: lerp(from.height, to.height, k) + 'px' });
        place(0);
        ghostT = tween(560, place);
        ghostT.then(() => { g.remove(); toEl.classList.remove('is-arriving'); res(); });
      });
    }

    /* ---------- routing ---------- */
    function show({ params, query }) {
      ro?.disconnect(); ro = null; reveal?.cancel?.(); revealK = 1; clip = null; clipBox = null; edge = null;
      const ref = params.ref || null;
      if (ref) renderFocus(ref, query.kind || null);
      else { drawEl = null; pending = null; saveTrail([]); bodyEl.classList.remove('is-leaving'); renderOverview(); scrollTo({ top: 0, behavior: 'auto' }); }
    }
    const onResize = () => { schedule(); edge?.(); };
    addEventListener('resize', onResize);
    document.fonts?.ready?.then(() => schedule());
    show(route);

    return {
      update: show,
      unmount() {
        alive = false;
        removeEventListener('keydown', onKey); removeEventListener('resize', onResize);
        ro?.disconnect(); cancelAnimationFrame(raf); reveal?.cancel?.(); ghostT?.cancel?.();
        document.querySelectorAll('.gr-ghost').forEach(g => g.remove());
      },
    };
  },
};
