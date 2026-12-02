// The project timeline: every dated fact in the project record drawn on one sheet, like a
// programme chart. The GCC master schedule and the Studio Five programme run as two fine bands
// along a central time axis; milestones, meetings and decisions sit above it, design
// submissions, RFIs, actions due and correspondence below. Today is taken from the clock, so
// past, current and next are always true; lateness and day counts are worked out here from the
// dates in the record (formulas in world/data/SCHEMA.md). States are shown in the record's own
// words; an item the record gives no state has none here.
//
// Route: #/timeline   ?focus=YYYY-MM-DD (centre on a date)   ?area=<areaId>   ?party=<G|A|S|O>
// Data:  resort/data/calendar.json, world/data/project.json (+ graph.json for places),
//        world/data/updates.json and world/data/journey.json (dayZero) when present.
import { h, set, icon, clamp, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { fmtDate, today, toDate, iso, dayDiff, statusTone, phaseOf, NOT_AVAILABLE } from '../core/format.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const DAY = 864e5;

/* ---------- vocabulary ---------- */
// side: -1 above the axis, 1 below. rows: label rows a lane may use before labels give way.
const LANES = [
  { id: 'dec', label: 'Decisions', one: 'decision', many: 'decisions', side: -1, rows: 2 },
  { id: 'mt', label: 'Meetings', one: 'meeting', many: 'meetings', side: -1, rows: 2 },
  { id: 'ms', label: 'Milestones', one: 'milestone', many: 'milestones', side: -1, rows: 3 },
  { id: 'sub', label: 'Design submissions', one: 'submission', many: 'submissions', side: 1, rows: 2 },
  { id: 'rfi', label: 'RFI', one: 'RFI', many: 'RFIs', side: 1, rows: 3 },
  { id: 'act', label: 'Actions due', one: 'action due', many: 'actions due', side: 1, rows: 3 },
  { id: 'doc', label: 'Correspondence', one: 'record', many: 'records', side: 1, rows: 2 },
];
const LANE = Object.fromEntries(LANES.map(l => [l.id, l]));
const LANE_ORDER = { ms: 0, mt: 1, dec: 2, sub: 3, rfi: 4, act: 5, doc: 6, phase: 7 };
const SCALES = { w: { label: 'Weeks', ppd: 18 }, m: { label: 'Months', ppd: 5.2 }, y: { label: 'Programme', ppd: 1.45 } };
const SCHED = { gcc: 'GCC master schedule', sf: 'Studio Five programme' };
const SCHED_TAG = { gcc: 'GCC', sf: 'SF' };
const AREA_ORDER = ['rooms', 'restaurant', 'kitchen', 'rooftop', 'pool', 'landscape', 'spa', 'staff', 'site', 'utilities'];
const AREA_FALLBACK = { rooms: 'Guest Rooms', restaurant: 'Restaurant', kitchen: 'Kitchen', rooftop: 'Rooftop Bar', pool: 'Swimming Pool', landscape: 'Landscape', spa: 'Spa', staff: 'Staff Accommodation', site: 'Site Works', utilities: 'Utilities' };
const GLYPH = {
  ms: '<path d="M6 .9 11.1 6 6 11.1 .9 6Z"/>',
  mt: '<circle cx="6" cy="6" r="4.6"/>',
  dec: '<path d="M6 1.3 11 10.5H1Z"/>',
  sub: '<rect x="1.7" y="1.7" width="8.6" height="8.6"/>',
  rfi: '<rect x=".9" y="3.1" width="10.2" height="5.8" rx="2.9"/>',
  act: '<path d="M2.8 11.3V1.2h7.4L8.6 4l1.6 2.8H2.8"/>',
  doc: '<circle cx="6" cy="6" r="3"/>',
  phase: '<rect x=".6" y="4.2" width="10.8" height="3.6"/>',
};
// geometry of the horizontal sheet (px)
const G = { top: 40, row: 24, lpad: 9, brow: 25, bpad: 8, axis: 62, bottom: 14 };

/* ---------- small helpers ---------- */
const isoOk = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const addDays = (d, n) => { const x = new Date(toDate(d)); x.setDate(x.getDate() + n); return x; };
const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const days = n => plural(n, 'day', 'days');
function shortText(t, n = 70) {
  t = String(t || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n), i = cut.lastIndexOf(' ');
  return (i > n * 0.6 ? cut.slice(0, i) : cut).replace(/[\s,;:·–—-]+$/, '') + '…';
}
function p6Short(name) {
  let s = String(name || '').replace(/\s*…\s*$/, '').trim();
  const first = s.split(' - ')[0];
  if (first.length >= 10) s = first;
  const bare = s.replace(/\s*\([^)]*\)?\s*$/, '').trim();
  return bare.length >= 8 ? bare : s;
}
// reference tokens used to recognise the same event in two sources (MOM-07 = MOM-007, RFI-004 = RFI-04)
const TOKEN_RE = /\b(MOM-0*\d+|RFI-0*\d+|RFP)\b/g;
const tokens = t => new Set((String(t || '').toUpperCase().match(TOKEN_RE) || []).map(x => x.replace(/-0*(\d+)$/, (m, n) => '-' + n.padStart(2, '0'))));
const shares = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
function partiesIn(text) {
  const t = String(text || ''), out = [];
  if (/\bGCC\b|\bPMC\b/.test(t)) out.push('G');
  if (/AICHT|\bOwner\b/.test(t)) out.push('A');
  if (/Studio Five|\bSF\b/.test(t)) out.push('S');
  if (/Operator|\bJAZ\b|\bJaz\b|\bGM\b/.test(t)) out.push('O');
  return out;
}
function glyph(kind) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 12 12'); s.setAttribute('class', 'tl-g tl-g--' + kind); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = GLYPH[kind] || GLYPH.doc;
  return s;
}
const statusEl = (text, cls = '') => h('span.status.wrap-ok' + cls, { class: 'status--' + statusTone(text) }, text);
let measureCtx = null;
const FACE = 'Geist, Inter, system-ui, sans-serif';
function measure(text, font = '500 11.5px ' + FACE) {
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  return Math.ceil(measureCtx.measureText(String(text)).width);
}

/* ---------- reading the record ---------- */
async function loadSources() {
  const [cal, upd, journey, proj] = await Promise.all([
    data.loadOptional('calendar', { events: [] }), data.loadOptional('updates'), data.loadOptional('journey'),
    data.project().catch(e => { console.warn('[timeline] project data', e); return null; })]);
  const C = name => { const rows = proj ? (proj.collections || proj)[name] : null; return Array.isArray(rows) ? rows : []; };
  return { C, cal: cal || { events: [] }, upd, journey, generated: proj?.generated || cal?.generated || null };
}

/** Every dated fact, as one list of items. Nothing is added that the record does not hold. */
function buildModel(src, now) {
  const { C, cal, upd } = src;
  const items = [], undated = [];
  const add = it => { if (!isoOk(it.date)) return null; it.parties ||= []; it.also ||= []; it.alsoTitles ||= []; items.push(it); return it; };

  const pn = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator (Jaz)' };
  for (const p of C('parties')) if (p.code && p.name) pn[p.code] = p.name;

  /* milestones: the programme comparison (both dates), then P6 milestones it does not already name */
  const tk = C('programmeMilestones');
  const tkRefs = tk.map(r => `${r.sfRef || ''} ${r.gccRef || ''}`).join(' | ');
  for (const r of tk) {
    const ent = 'programmeMilestones:' + r.id;
    if (r.sfDateISO) add({ id: 'tk-sf-' + r.id, lane: 'ms', date: r.sfDateISO, title: r.milestone, sched: 'sf', ref: r.sfRef ? 'SF-JGM-PLN-001 Rev02 · ' + r.sfRef : '', parties: ['S'], entity: ent, src: 'Studio Five Baseline Programme Rev 02', note: r.note, planned: true });
    if (r.gccDateISO) add({ id: 'tk-gcc-' + r.id, lane: 'ms', date: r.gccDateISO, title: r.milestone, sched: 'gcc', ref: r.gccRef ? 'Master Schedule · ' + r.gccRef : '', parties: ['G'], entity: ent, src: 'GCC Project Master Schedule', note: r.note, planned: true });
  }
  for (const [coll, sched] of [['p6Gcc', 'gcc'], ['p6Sf', 'sf']]) {
    for (const r of C(coll)) {
      if (r.type !== 'M') continue;
      const idRe = new RegExp('(^|[^A-Z0-9])' + String(r.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^0-9]|$)');
      if (idRe.test(tkRefs)) continue;
      const actual = !!(r.startActual || r.finishActual);
      add({ id: `${coll}-${r.id}`, lane: 'ms', date: r.startISO || r.finishISO, title: r.name, short: p6Short(r.name), sched, ref: `${r.id} · ${sched === 'gcc' ? 'GCC master schedule (P6)' : 'Studio Five programme (P6)'}`,
        state: actual ? 'Actual date' : '', stateNote: actual ? 'The schedule marks this date “A”, an actual date.' : '', parties: [sched === 'gcc' ? 'G' : 'S'], entity: `${coll}:${r.id}`,
        src: sched === 'gcc' ? 'GCC Project Master Schedule (Detailed)' : 'Studio Five Baseline Programme Rev 02', planned: !actual });
    }
  }
  /* meetings and minutes */
  for (const r of C('meetings')) {
    const ent = 'meetings:' + r.id;
    if (r.meetingDateISO) add({ id: 'mt-' + r.id, lane: 'mt', date: r.meetingDateISO, title: `${r.id} · ${r.focus}`, short: `${r.id} ${r.focus}`, state: r.status, ref: r.id, entity: ent, key: r.id, src: 'Meetings (MOM) log', planned: /planned/i.test(r.status || ''), first: true });
    else undated.push({ ref: ent, label: r.id, why: 'meeting date not confirmed by an email' });
    if (r.issuedISO) add({ id: 'mtm-' + r.id, lane: 'mt', date: r.issuedISO, title: `${r.id} minutes issued`, state: r.status, ref: r.id, parties: ['G'], entity: ent, key: r.id + '-minutes', src: 'Meetings (MOM) log' });
  }

  for (const r of C('timelineMilestones')) {
    const meeting = /meeting/i.test(r.label);
    const mom = [...tokens(r.label)].find(t => t.startsWith('MOM-'));
    add({ id: 'tm-' + r.id, lane: meeting ? 'mt' : 'ms', date: r.dateISO, title: r.label, state: r.status, ref: r.ref, entity: 'timelineMilestones:' + r.id, key: meeting ? mom || null : null, src: 'Timeline milestones', planned: true });
  }

  /* design submissions, RFIs, decisions */
  for (const r of C('submittals')) add({ id: 'sub-' + r.id, lane: 'sub', date: r.submittedISO, title: r.title, short: `${r.ref}${r.rev ? ' · Rev ' + r.rev : ''}`, state: r.status, stateNote: r.reviewNote || '', ref: [r.ref, r.rev && 'Rev ' + r.rev, r.discipline].filter(Boolean).join(' · '), parties: ['S'], entity: 'submittals:' + r.id, src: 'Submittals register' });
  for (const r of C('rfis')) {
    const a = isoOk(r.raisedISO) ? r.raisedISO : null, b = isoOk(r.answeredISO) ? r.answeredISO : null;
    if (!a && !b) { undated.push({ ref: 'rfis:' + r.id, label: r.id, why: 'no date in the register' }); continue; }
    add({ id: 'rfi-' + r.id, lane: 'rfi', date: a || b, end: a && b && b !== a ? b : null, raised: a, answered: b, title: `${r.no} · ${r.subject}`, short: `${r.id} · ${r.subject}`, state: r.status, stateNote: r.note || '', ref: r.no, parties: [r.raisedByCode].filter(Boolean), entity: 'rfis:' + r.id, src: 'RFI log', key: [...tokens(r.id)][0] || r.id });
  }
  for (const r of C('decisions')) {
    if (!isoOk(r.dateISO)) { undated.push({ ref: 'decisions:' + r.id, label: r.id, why: r.dateText ? `dated “${r.dateText}”` : 'no date in the decision log' }); continue; }
    add({ id: 'dec-' + r.id, lane: 'dec', date: r.dateISO, title: r.decision, short: `${r.id} · ${r.decision}`, state: r.status, ref: `${r.id} · decided by ${r.by}`, parties: partiesIn(r.by), entity: 'decisions:' + r.id, src: 'Decision log' });
  }

  /* actions due: lateness is computed from the due date, the register status is kept beside it */
  let undatedActions = 0;
  const actions = C('actions');
  for (const r of actions) {
    if (!isoOk(r.dueISO)) { undatedActions++; continue; }
    const lateDays = Math.max(0, dayDiff(now, r.dueISO));
    const late = lateDays > 0 || !!r.forcedLate;
    add({ id: 'act-' + r.id, lane: 'act', date: r.dueISO, title: r.task, short: `${r.id} · ${r.shortTitle || r.task}`, state: late ? 'Overdue' : r.status,
      stateNote: late ? `${r.status} in the register${lateDays ? ' · ' + days(lateDays) + ' late' : ''}` : (r.dueText && !/^\d/.test(r.dueText) ? 'Due: ' + r.dueText : ''),
      ref: r.ref, parties: [r.partyCode].filter(Boolean), entity: 'actions:' + r.id, src: 'Open action register', planned: true, open: true, late, prio: r.priority });
  }
  for (const r of C('clientActions')) {
    if (!isoOk(r.dueISO)) continue;
    const late = r.status === 'Open' && toDate(r.dueISO) < now;
    const lateDays = late ? dayDiff(now, r.dueISO) : 0;
    add({ id: 'ca-' + r.id, lane: 'act', date: r.dueISO, title: r.item, short: `${r.source} · ${r.item}`, state: late ? 'Overdue' : r.status, stateNote: late ? `Open in the register · ${days(lateDays)} late` : '',
      ref: [r.source, r.sourceDateText].filter(Boolean).join(' · '), parties: partiesIn(r.owner), entity: 'clientActions:' + r.id, src: 'Client action items', planned: true, open: r.status === 'Open', late });
  }
  if (!actions.length) { // project.json not readable: the calendar carries the dated open actions
    for (const e of cal.events || []) if (e.type === 'action' && isoOk(e.date)) {
      const lateDays = Math.max(0, dayDiff(now, e.date));
      add({ id: 'cal-act-' + e.id, lane: 'act', date: e.date, title: e.title, short: `${e.id} · ${shortText(e.title, 60)}`, state: lateDays > 0 ? 'Overdue' : e.status, stateNote: lateDays > 0 ? `${e.status} in the register · ${days(lateDays)} late` : '', ref: e.ref, parties: partiesIn(e.party), src: 'Project calendar', planned: true, open: true, late: lateDays > 0 });
    }
  }

  /* correspondence: the track record, the document register (reference files dated before the project are left out), transmittals */
  for (const r of C('trackRecord')) add({ id: 'tr-' + r.id, lane: 'doc', date: r.dateISO, title: r.event, short: shortText(r.event, 80), kind: r.type, ref: r.type ? 'Track record · ' + r.type : 'Track record', parties: [r.partyCode].filter(Boolean), entity: 'trackRecord:' + r.id, src: 'Track record (correspondence log)' });
  for (const r of C('documents')) {
    if (r.status === 'Reference') continue;
    add({ id: 'doc-' + r.id, lane: 'doc', date: r.dateISO, title: r.title, short: shortText(r.title, 80), state: r.status, ref: r.ref, parties: [...new Set([r.fromCode, r.toCode].filter(Boolean))], entity: 'documents:' + r.id, src: 'Document register', from: r.fromCode, to: r.toCode });
  }
  for (const r of C('transmittals')) add({ id: 'tx-' + r.id, lane: 'doc', date: r.dateISO, title: r.description, short: shortText(`${r.ref} · ${r.description}`, 80), state: r.status, ref: r.ref, parties: [...new Set(['G', r.toCode].filter(Boolean))], entity: 'transmittals:' + r.id, src: 'Transmittals register', from: 'G', to: r.toCode });

  /* the latest written items (world/data/updates.json), when another part of the world has written them */
  const updItems = Array.isArray(upd?.items) ? upd.items : Array.isArray(upd?.updates) ? upd.updates : Array.isArray(upd) ? upd : [];
  for (const [i, it] of updItems.entries()) {
    const date = it.date || it.dateISO;
    if (!isoOk(date) || !it.title) continue;
    const ent = (it.refs || []).find(r => data.entity(r)) || null;
    add({ id: 'upd-' + (it.id || i), lane: /meeting/i.test(`${it.kind || ''} ${it.type || ''} ${it.title}`) ? 'mt' : 'doc', date, title: it.title, short: shortText(it.title, 80), text: it.text || '',
      state: it.status || '', kind: it.kind || it.type || '', ref: it.ref || it.src || it.source || '', parties: partiesIn(it.by || it.from || it.party || it.issuedBy || ''), entity: ent,
      also: (it.refs || []).filter(r => r !== ent && data.entity(r)), areas: (it.areas || []).filter(a => typeof a === 'string'), src: upd?.title || 'Latest written record', fromUpdates: true });
  }

  /* the project calendar: dated record items not held in a register (programme stage dates are drawn as bands) */
  for (const e of cal.events || []) {
    if (!isoOk(e.date) || e.source !== 'Project record' || (e.type !== 'meeting' && e.type !== 'milestone')) continue;
    add({ id: 'cal-' + e.date + '-' + norm(e.title).replace(/ /g, '-'), lane: e.type === 'meeting' ? 'mt' : 'ms', date: e.date, title: e.title, ref: e.ref, parties: partiesIn(e.title.replace(/\bmeeting\b/gi, '')), src: 'Project calendar', planned: /\bdue\b|target|planned/i.test(e.title), calendar: true });
  }

  const merged = mergeTwins(items);
  for (const it of merged) {
    it.short ||= shortText(it.title, 80);
    it.tok = undefined;
    const refs = [it.entity, ...it.also].filter(Boolean);
    const areas = new Set(it.areas || []);
    for (const r of refs) for (const x of data.related(r)) if (x.ref.startsWith('area:')) areas.add(x.ref.slice(5));
    it.areas = [...areas];
  }
  merged.sort((a, b) => a.date.localeCompare(b.date) || LANE_ORDER[a.lane] - LANE_ORDER[b.lane]);

  /* programme phases: the two bands */
  let phases = C('programmePhases').filter(p => isoOk(p.startISO) && isoOk(p.endISO))
    .map(p => ({ id: p.id, sched: p.party === 'sf' ? 'sf' : 'gcc', name: p.phase, start: p.startISO, end: p.endISO, ref: p.activityRef, entity: 'programmePhases:' + p.id, order: p.order ?? 0 }));
  if (!phases.length) phases = (cal.events || []).filter(e => e.type === 'stage' && isoOk(e.start) && isoOk(e.end))
    .map((e, i) => ({ id: 'cal-stage-' + i, sched: /Studio Five/.test(e.source) ? 'sf' : 'gcc', name: e.title, start: e.start, end: e.end, ref: e.ref, entity: null, order: i }));
  for (const s of ['gcc', 'sf']) packPhases(phases.filter(p => p.sched === s));

  return { items: merged, phases, undated, undatedActions, partyNames: pn };
}

/** The same event held in two sources becomes one item; the second source is kept as "also on record". */
function mergeTwins(items) {
  const out = [], byDate = new Map();
  for (const it of items) it.tok = tokens(`${it.title} ${it.ref || ''}`);
  const absorb = (into, it) => {
    if (it.entity && it.entity !== into.entity && !into.also.includes(it.entity)) into.also.push(it.entity);
    for (const r of it.also) if (r !== into.entity && !into.also.includes(r)) into.also.push(r);
    if (norm(it.title) !== norm(into.title)) into.alsoTitles.push({ title: it.title, src: it.src });
    if (!into.state && it.state) into.state = it.state;
    if (it.areas?.length) into.areas = [...new Set([...(into.areas || []), ...it.areas])];
    if (it.text && !into.text) into.text = it.text;
    for (const p of it.parties) if (!into.parties.includes(p)) into.parties.push(p);
  };
  for (const it of items) {
    const same = byDate.get(it.date) || [];
    let twin = null;
    if (it.key) twin = same.find(o => o.lane === it.lane && o.key === it.key);
    if (!twin && it.entity) twin = same.find(o => o.entity === it.entity && o.lane === it.lane);
    if (!twin && (!it.entity || it.fromUpdates)) {
      twin = same.find(o => o.lane === it.lane && o.entity && (norm(o.title) === norm(it.title) || shares(o.tok, it.tok) || it.lane === 'mt'));
      if (!twin && it.calendar) twin = same.find(o => o.entity && [...it.tok].some(t => (t.startsWith('RFI-') || t === 'RFP') && o.tok.has(t)));
    }
    if (twin) { absorb(twin, it); continue; }
    same.push(it); byDate.set(it.date, same); out.push(it);
  }
  return out;
}

/** Overlapping phases of one schedule share the band on separate rows (row 0 is the main sequence). */
function packPhases(list) {
  const ends = [];
  for (const p of [...list].sort((a, b) => a.start.localeCompare(b.start) || a.order - b.order)) {
    let r = ends.findIndex(e => dayDiff(p.start, e) >= 0);
    if (r < 0) { r = ends.length; ends.push(p.end); } else ends[r] = p.end;
    p.row = r;
  }
}

/* ---------- time ---------- */
function timeOf(it, now) {
  if (it.end) return phaseOf(it.date, it.end, now);
  const d = dayDiff(it.date, now);
  return d < 0 ? 'past' : d > 0 ? 'next' : 'current';
}
function whenText(d, now) {
  const n = dayDiff(d, now);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? `In ${days(n)}` : `${days(-n)} ago`;
}

export default {
  id: 'timeline', title: 'Project Timeline', css: ['world/css/timeline.css'], theme: 'light', immersive: false,

  async mount(root, route, app) {
    app.setCrumbs([{ label: 'Construction journey', href: app.href('journey') }, { label: 'Project timeline' }]);
    app.setAudioZone('none');
    const shell = h('div.tl');
    root.append(shell);
    set(shell, h('div.wrap.tl-wait', h('span.kicker', 'Project timeline'), h('p.small', 'Reading the project record')));

    const now = today(), nowISO = iso(now);
    const src = await loadSources();
    const model = buildModel(src, now);
    const zero = isoOk(src.journey?.dayZero?.date) ? src.journey.dayZero.date : null;
    const dayN = d => (zero && dayDiff(d, zero) >= 0 ? dayDiff(d, zero) + 1 : null);
    const dayLabel = d => { const n = dayN(d); return n ? 'Day ' + String(n).padStart(3, '0') : ''; };
    const partyName = c => model.partyNames[c] || c;
    const areaName = id => data.area(id)?.short || data.area(id)?.name || AREA_FALLBACK[id] || id;
    const areaHref = id => (data.area(id) ? app.href(data.area(id).route || 'area/' + id) : null);

    if (!model.items.length && !model.phases.length) {
      set(shell, h('section.page-msg', h('span.kicker', 'Project timeline'), h('h1', NOT_AVAILABLE),
        h('p', 'No dated facts could be read from the project record. The rest of the project world is unaffected.'),
        h('a.btn', { href: app.href('map') }, 'Back to the Master Plan')));
      return {};
    }

    /* ---------- state ---------- */
    const areasPresent = AREA_ORDER.filter(a => model.items.some(i => i.areas.includes(a)))
      .concat([...new Set(model.items.flatMap(i => i.areas))].filter(a => !AREA_ORDER.includes(a)));
    const st = { lanes: new Set(LANES.map(l => l.id)), party: '', area: '', scale: 'w', focus: null, card: null, filtersOpen: false,
      vFrom: nowISO, vTo: iso(addDays(now, 30)) };
    const applyQuery = q => {
      st.area = q.area && areasPresent.includes(q.area) ? q.area : '';
      st.party = q.party && model.partyNames[q.party] ? q.party : '';
      st.focus = isoOk(q.focus) ? q.focus : null;
    };
    applyQuery(route.query || {});

    const visible = it => st.lanes.has(it.lane) && (!st.party || it.parties.includes(st.party)) && (!st.area || it.areas.includes(st.area));
    const scoped = it => (!st.party || it.parties.includes(st.party)) && (!st.area || it.areas.includes(st.area));

    /* ---------- span of the sheet ---------- */
    const allDates = [...model.items.flatMap(i => [i.date, i.end].filter(Boolean)), ...model.phases.flatMap(p => [p.start, p.end]), nowISO];
    const minD = allDates.reduce((a, b) => (b < a ? b : a)), maxD = allDates.reduce((a, b) => (b > a ? b : a));
    const s0 = addDays(minD, -12), s1 = addDays(maxD, 24);
    const span = { t0: new Date(s0.getFullYear(), s0.getMonth(), 1), t1: new Date(s1.getFullYear(), s1.getMonth() + 1, 0) };
    span.days = dayDiff(span.t1, span.t0) + 1;
    const firstItem = model.items[0];

    /* ---------- page head ---------- */
    const curPhases = s => model.phases.filter(p => p.sched === s && phaseOf(p.start, p.end, now) === 'current').sort((a, b) => b.start.localeCompare(a.start) || a.row - b.row);
    const phaseDay = p => ({ n: dayDiff(now, p.start) + 1, len: dayDiff(p.end, p.start) + 1 });
    const nextMs = () => {
      const pool = model.items.filter(i => i.lane === 'ms' && i.date > nowISO);
      return pool.find(scoped) || pool[0] || null;
    };
    function phaseFact(s) {
      const cur = curPhases(s);
      if (!cur.length) {
        const nx = model.phases.filter(p => p.sched === s && p.start > nowISO).sort((a, b) => a.start.localeCompare(b.start))[0];
        return h('div', h('span.kicker', SCHED[s]), nx ? h('b.num.tl-fact-phase', nx.name) : h('b.na', NOT_AVAILABLE), h('span.small', nx ? `Next phase · starts ${fmtDate(nx.start)}` : 'No phase on record for today'));
      }
      const main = cur[0], d = phaseDay(main);
      const others = cur.slice(1).map(p => { const e = dayDiff(p.end, now); return e === 0 ? `${p.name} ends today` : `${p.name}, day ${phaseDay(p).n} of ${phaseDay(p).len}`; });
      return h('button.tl-fact-btn', { type: 'button', onclick: () => main.entity ? app.openEntity(main.entity) : null, 'aria-label': `${SCHED[s]}: ${main.name}, day ${d.n} of ${d.len}. Open the record.` },
        h('span.kicker', SCHED[s]), h('b.num.tl-fact-phase', main.name),
        h('span.small', `Day ${d.n} of ${d.len} · until ${fmtDate(main.end)}`, others.length ? h('br') : null, others.join(' · ')));
    }
    function head() {
      const nm = nextMs();
      const facts = [
        h('div', h('span.kicker', 'Today'), h('b.num', fmtDate(now, 'short')), h('span.small', fmtDate(now, 'long'))),
        zero ? h('div', h('span.kicker', 'Project day'), h('b.num', String(dayN(nowISO)).padStart(3, '0')), h('span.small', `Since ${String(src.journey.dayZero.label || 'day zero').replace(/^./, c => c.toLowerCase())}, ${fmtDate(zero)}`)) : null,
        phaseFact('gcc'), phaseFact('sf'),
        h('button.tl-fact-btn', { type: 'button', onclick: () => jumpNext(), disabled: !nm }, h('span.kicker', 'Next milestone'),
          nm ? h('b.num', fmtDate(nm.date, 'short')) : h('b.na', NOT_AVAILABLE), h('span.small', nm ? `${nm.short}${nm.sched ? ' · ' + SCHED_TAG[nm.sched] : ''} · ${whenText(nm.date, now).toLowerCase()}` : '')),
      ].filter(Boolean);
      return h('header.wrap.tl-head',
        h('span.kicker', 'Project timeline'),
        h('h1.h1', 'Past, current, ', h('span.italic', 'next')),
        h('p.lead', 'Every dated fact in the project record on one sheet: the GCC master schedule and the Studio Five programme, milestones, meetings, design submissions, RFIs, decisions and actions due. Today is taken from your clock; lateness and day counts are worked out from the dates in the record.'),
        h('div.facts.tl-facts', { class: facts.length >= 5 ? 'facts--5' : '' }, facts),
        h('p.small.tl-asof', [src.generated ? `Project record as built on ${fmtDate(src.generated)}.` : null, 'States are the record’s own words; “Overdue” is computed for open items whose due date has passed.'].filter(Boolean).join(' ')));
    }

    /* ---------- controls ---------- */
    const ctl = h('section.wrap.tl-ctl', { 'aria-label': 'Timeline controls' });
    function counts() { const c = {}; for (const it of model.items) if (scoped(it)) c[it.lane] = (c[it.lane] || 0) + 1; return c; }
    function drawControls() {
      const c = counts(), mode = vertical();
      const nFilters = (st.party ? 1 : 0) + (st.area ? 1 : 0) + (LANES.length - st.lanes.size ? 1 : 0);
      const chip = (label, pressed, onclick) => h('button.chip', { type: 'button', 'aria-pressed': String(pressed), onclick }, label);
      set(ctl,
        h('div.tl-ctl-bar',
          h('div.tl-ctl-g.tl-jump', { role: 'group', 'aria-label': 'Go to' }, h('span.kicker', 'Go to'),
            h('div.tl-jump-b',
              h('button.btn.btn--sm', { type: 'button', onclick: () => jumpStart() }, 'Start'),
              h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => jumpToday() }, 'Today'),
              h('button.btn.btn--sm', { type: 'button', onclick: () => jumpNext(), disabled: !nextMs() }, 'Next milestone'))),
          mode ? null : h('div.tl-ctl-g', h('span.kicker', 'Scale'),
            h('div.seg', { role: 'group', 'aria-label': 'Scale' }, Object.entries(SCALES).map(([k, s]) => h('button', { type: 'button', 'aria-pressed': String(st.scale === k), onclick: () => setScale(k) }, s.label)))),
          mode ? null : h('p.small.tl-range', { 'aria-live': 'polite' }),
          h('button.tl-ctl-tog', { type: 'button', 'aria-expanded': String(st.filtersOpen), 'aria-controls': 'tl-filters', onclick: () => { st.filtersOpen = !st.filtersOpen; drawControls(); } },
            h('span', 'Filters'), nFilters ? h('b.num', String(nFilters)) : null, icon(st.filtersOpen ? 'minus' : 'plus', 14))),
        h('div.tl-ctl-panel#tl-filters', { class: st.filtersOpen ? 'is-open' : '' },
          h('div.tl-ctl-g', { role: 'group', 'aria-label': 'Lanes' }, h('span.kicker', 'Show'),
            h('div.chips.tl-chips', LANES.map(l => h('button.chip.tl-lane-chip', { type: 'button', 'aria-pressed': String(st.lanes.has(l.id)), onclick: () => toggleLane(l.id), 'aria-label': `${l.label}: ${c[l.id] || 0} on record` },
              glyph(l.id), h('span', l.label), h('em.num', String(c[l.id] || 0)))))),
          h('div.tl-ctl-g', { role: 'group', 'aria-label': 'Party' }, h('span.kicker', 'Party'),
            h('div.chips.tl-chips', chip('All parties', !st.party, () => setParty('')), Object.entries(model.partyNames).map(([code, name]) => chip(name, st.party === code, () => setParty(code))))),
          areasPresent.length ? h('div.tl-ctl-g', { role: 'group', 'aria-label': 'Area' }, h('span.kicker', 'Area'),
            h('div.chips.tl-chips', chip('Whole project', !st.area, () => setArea('')), areasPresent.map(a => chip(areaName(a), st.area === a, () => setArea(a))))) : null,
          h('p.small.tl-ctl-note', 'Party shows what that party issued, raised, received or owes. Area follows the links of the project graph from each record to the places of the world.')));
      updateRange();
    }
    function toggleLane(id) { if (st.lanes.has(id)) st.lanes.delete(id); else st.lanes.add(id); if (!st.lanes.size) st.lanes.add(id); redraw(); }
    function setParty(p) { st.party = p; app.router.setQuery({ party: p || null }); redraw(); }
    function setArea(a) { st.area = a; app.router.setQuery({ area: a || null }); redraw(); }

    /* ---------- the sheet (tablet and desktop): a horizontal programme chart ---------- */
    const board = h('section.tl-board', { 'aria-label': 'Timeline' });
    let H = null; // horizontal elements
    const ppd = () => SCALES[st.scale].ppd;
    const dx = d => dayDiff(d, span.t0) * ppd();            // left edge of a day
    const X = d => dx(d) + ppd() / 2;                         // centre of a day

    function drawSheet() {
      const P = ppd(), W = Math.ceil(span.days * P), labels = st.scale !== 'y', maxLabel = st.scale === 'w' ? 230 : 156;
      const vis = model.items.filter(visible);
      const up = LANES.filter(l => l.side < 0 && st.lanes.has(l.id)), down = LANES.filter(l => l.side > 0 && st.lanes.has(l.id));
      const packed = {};
      for (const l of [...up, ...down]) packed[l.id] = packLane(l, vis.filter(i => i.lane === l.id), labels, maxLabel);
      const laneH = l => Math.max(1, packed[l.id].rows) * G.row + 2 * G.lpad;
      const bandRows = s => Math.max(1, ...model.phases.filter(p => p.sched === s).map(p => p.row + 1));
      const bandH = s => bandRows(s) * G.brow + 2 * G.bpad;

      // vertical layout, top to bottom
      const rows = []; let y = G.top;
      for (const l of up) { rows.push({ kind: 'lane', lane: l, y, h: laneH(l) }); y += laneH(l); }
      rows.push({ kind: 'band', sched: 'gcc', y, h: bandH('gcc') }); y += bandH('gcc');
      const axisY = y; rows.push({ kind: 'axis', y, h: G.axis }); y += G.axis;
      rows.push({ kind: 'band', sched: 'sf', y, h: bandH('sf') }); y += bandH('sf');
      for (const l of down) { rows.push({ kind: 'lane', lane: l, y, h: laneH(l) }); y += laneH(l); }
      const total = y + G.bottom;

      const canvas = h('div.tl-canvas', { style: { width: W + 'px', height: total + 'px' } });
      const side = h('div.tl-side', { style: { height: total + 'px' } });
      const tX = X(nowISO);

      // the past is drawn on a light grey ground
      canvas.append(h('div.tl-pastbg', { style: { width: tX + 'px' } }));
      // month and week rules
      const grid = h('div.tl-grid');
      for (let m = new Date(span.t0); m <= span.t1; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) grid.append(h('i.tl-rule-m', { style: { left: dx(m) + 'px' } }));
      if (st.scale === 'w') for (let d = firstMonday(span.t0); d <= span.t1; d = addDays(d, 7)) grid.append(h('i.tl-rule-w', { style: { left: dx(d) + 'px' } }));
      canvas.append(grid);

      for (const r of rows) {
        if (r.kind === 'lane') {
          const l = r.lane, el = h('div.tl-lane', { class: 'tl-lane--' + l.id + (l.side < 0 ? ' is-up' : ' is-down'), style: { top: r.y + 'px', height: r.h + 'px' } });
          for (const c of packed[l.id].clusters) {
            const top = l.side < 0 ? r.h - G.lpad - (c.row + 1) * G.row : G.lpad + c.row * G.row;
            if (c.x2 != null) el.append(h('i.tl-span', { class: 'is-' + c.time, style: { left: c.x + 'px', width: Math.max(2, c.x2 - c.x) + 'px', top: (top + G.row / 2 - 0.5) + 'px' } }, h('b', { style: { left: (c.x2 - c.x) + 'px' } })));
            el.append(markEl(c, l, top));
          }
          if (!packed[l.id].clusters.length) el.append(h('span.tl-lane-empty.small', { style: { left: Math.max(16, tX + 18) + 'px' } }, 'Nothing on record for this filter'));
          canvas.append(el);
          side.append(h('div.tl-side-row', { class: l.side < 0 ? 'is-up' : 'is-down', style: { top: r.y + 'px', height: r.h + 'px' } }, glyph(l.id), h('span', l.label), h('em.num', String(packed[l.id].count))));
        } else if (r.kind === 'band') {
          const el = h('div.tl-band', { class: 'tl-band--' + r.sched, style: { top: r.y + 'px', height: r.h + 'px' } });
          for (const p of model.phases.filter(x => x.sched === r.sched)) {
            const a = dx(p.start), b = dx(p.end) + P, t = phaseOf(p.start, p.end, now);
            const top = r.sched === 'gcc' ? r.h - G.bpad - (p.row + 1) * G.brow : G.bpad + p.row * G.brow;
            const d = phaseDay(p);
            const label = t === 'current' ? `${p.name} · day ${d.n} of ${d.len}` : p.name;
            const btn = h('button.tl-ph', { type: 'button', class: `is-${t} ${r.sched === 'gcc' ? 'is-up' : 'is-down'}`, style: { left: a + 'px', width: Math.max(3, b - a) + 'px', top: top + 'px' },
              'aria-label': `${SCHED[r.sched]}: ${p.name}, ${fmtDate(p.start)} to ${fmtDate(p.end)}, ${t === 'current' ? 'current, day ' + d.n + ' of ' + d.len : t}.`, title: `${p.name} · ${fmtDate(p.start)} – ${fmtDate(p.end)}`,
              onclick: e => { if (dragMoved) return; if (st.card?.anchor === e.currentTarget) { closeCard(); return; } openCard({ phase: p }, e.currentTarget); } },
              h('i.tl-ph-bar'), h('span.tl-ph-t', label));
            el.append(btn);
          }
          canvas.append(el);
          side.append(h('div.tl-side-row.tl-side-band', { class: r.sched === 'gcc' ? 'is-up' : 'is-down', style: { top: r.y + 'px', height: r.h + 'px' } }, h('i.tl-side-sw', { class: 'c-' + r.sched }), h('span', SCHED[r.sched])));
        } else {
          canvas.append(axisEl(r.y));
          side.append(h('div.tl-side-row.tl-side-axis', { style: { top: r.y + 'px', height: r.h + 'px' } }, h('span', st.scale === 'w' ? 'Weeks' : 'Months'), zero ? h('span', 'Project day') : null));
        }
      }
      // today, earlier, next
      canvas.append(h('div.tl-today', { style: { left: tX + 'px' } },
        h('span.tl-today-pill', 'Today · ', fmtDate(now, 'short'), zero ? ' · ' + dayLabel(nowISO) : ''),
        h('span.tl-today-prev.kicker', 'Earlier'), h('span.tl-today-next.kicker', 'Next')));
      if (st.focus) canvas.append(h('div.tl-focus', { style: { left: X(st.focus) + 'px' } }, h('span', 'Focus · ' + fmtDate(st.focus, 'short'))));
      if (zero && zero >= iso(span.t0)) canvas.append(h('div.tl-zero', { style: { left: X(zero) + 'px', top: (axisY + 2) + 'px' } }, h('span', 'Day 001')));
      const guide = h('div.tl-guide', { hidden: true }, h('span'));
      canvas.append(guide);

      const scroller = h('div.tl-scroll', { tabindex: '0', role: 'region', 'aria-label': 'Project timeline. Scroll or drag sideways to move in time; use the arrow keys when focused.' }, canvas);
      const card = h('div.tl-card', { hidden: true, role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Timeline item' });
      const frame = h('div.tl-frame', side, scroller, card);
      H = { frame, scroller, canvas, side, card, guide, W, total };
      bindDrag(scroller);
      scroller.addEventListener('scroll', onScroll, { passive: true });
      return frame;
    }

    function firstMonday(d) { const x = new Date(d); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() + (wd ? 7 - wd : 0)); return x; }

    function axisEl(y) {
      const P = ppd(), el = h('div.tl-axis', { class: 'is-' + st.scale, style: { top: y + 'px', height: G.axis + 'px' } });
      el.append(h('i.tl-axis-line'));
      for (let m = new Date(span.t0); m <= span.t1; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
        const first = m.getTime() === span.t0.getTime(), jan = m.getMonth() === 0;
        const name = st.scale === 'y' ? m.toLocaleDateString('en-GB', { month: 'short' }) : m.toLocaleDateString('en-GB', { month: 'long' });
        el.append(h('span.tl-ax-m', { class: jan ? 'is-jan' : '', style: { left: dx(m) + 'px' } }, name, (first || jan) ? h('em', String(m.getFullYear())) : null));
        if (zero && st.scale === 'm' && dayN(iso(m))) el.append(h('span.tl-ax-d', { style: { left: dx(m) + 'px' } }, 'Day ' + dayN(iso(m))));
      }
      if (st.scale !== 'y') for (let d = firstMonday(span.t0); d <= span.t1; d = addDays(d, 7)) {
        el.append(h('i.tl-ax-wt', { style: { left: dx(d) + 'px' } }));
        if (st.scale === 'w') {
          el.append(h('span.tl-ax-w', { style: { left: dx(d) + 'px' } }, String(d.getDate())));
          const n = dayN(iso(d)); if (n) el.append(h('span.tl-ax-d', { style: { left: dx(d) + 'px' } }, 'Day ' + n));
        }
      }
      if (zero && st.scale === 'y') for (let n = 100; ; n += 100) { const d = addDays(zero, n - 1); if (d > span.t1) break; el.append(h('span.tl-ax-d', { style: { left: dx(d) + 'px' } }, 'Day ' + n)); }
      el.append(h('i.tl-ax-now', { style: { left: X(nowISO) + 'px' } }));
      return el;
    }

    /** Group a lane's items that fall on (nearly) the same date, then stack them on rows so labels never collide. */
    function packLane(lane, list, labels, maxLabel) {
      const P = ppd(), thr = lane.id === 'rfi' ? 0.5 : Math.max(11, P * 0.98);
      const sorted = list.map(it => ({ it, x: X(it.date), x2: it.end ? X(it.end) : null })).sort((a, b) => a.x - b.x || LANE_ORDER[a.it.lane] - LANE_ORDER[b.it.lane]);
      const clusters = [];
      for (const s of sorted) {
        const last = clusters[clusters.length - 1];
        if (last && s.x - last.x < thr) { last.items.push(s.it); if (s.x2 != null) last.x2 = Math.max(last.x2 ?? s.x2, s.x2); }
        else clusters.push({ x: s.x, x2: s.x2, items: [s.it] });
      }
      for (const c of clusters) {
        const times = new Set(c.items.map(i => timeOf(i, now)));
        c.time = times.has('current') ? 'current' : times.size === 1 ? [...times][0] : 'current';
        if (c.items.length > 1 && dayDiff(c.items[c.items.length - 1].date, c.items[0].date) === 0) c.time = timeOf(c.items[0], now);
        const scheds = new Set(c.items.map(i => i.sched || ''));
        c.sched = scheds.size === 1 ? [...scheds][0] : '';
        c.alert = c.items.some(i => statusTone(i.state) === 'alert');
        c.planned = c.items.every(i => i.planned);
        c.label = clusterLabel(c, lane);
        c.tag = c.items.length === 1 && c.items[0].sched ? SCHED_TAG[c.items[0].sched] : c.sameTitle && c.items.every(i => i.sched) ? [...new Set(c.items.map(i => SCHED_TAG[i.sched]))].join(' · ') : '';
        c.countW = c.items.length > 1 ? measure(String(c.items.length), '600 10px ' + FACE) + 6 : 0;
        c.textW = labels ? Math.min(maxLabel, measure(c.label, c.alert ? '600 11.5px ' + FACE : undefined) + (c.tag ? measure(' ' + c.tag, '600 9px ' + FACE) + 10 : 0)) : 0;
      }
      const ends = Array(lane.rows).fill(-Infinity), last = Array(lane.rows).fill(null), GAP = 10;
      for (const c of clusters) {
        const left = c.x - 7;
        let r = ends.findIndex(e => e + GAP <= left);
        if (r < 0) {
          r = ends.indexOf(Math.min(...ends));
          const p = last[r];
          if (p) { const room = left - GAP - (p.x + 8 + p.countW + 6); p.textW = room >= 34 ? Math.min(p.textW, room) : 0; }
        }
        c.row = r; last[r] = c;
        ends[r] = Math.max(c.x + 8 + c.countW + (c.textW ? 6 + c.textW : 0), c.x2 != null ? c.x2 + 6 : -Infinity);
      }
      return { clusters, rows: clusters.length ? Math.max(...clusters.map(c => c.row + 1)) : 1, count: list.length };
    }
    function clusterLabel(c, lane) {
      const its = c.items;
      if (its.length === 1) return its[0].short || its[0].title;
      c.sameTitle = new Set(its.map(i => norm(i.title))).size === 1;
      if (c.sameTitle) return its[0].short || its[0].title;
      const late = its.filter(i => i.late).length;
      return plural(its.length, lane.one, lane.many) + (late ? ` · ${late} overdue` : '');
    }
    function markEl(c, lane, top) {
      const n = c.items.length, first = c.items[0];
      const cls = ['is-' + c.time, c.alert ? 'is-alert' : '', c.planned ? 'is-plan' : 'is-rec', c.sched ? 'c-' + c.sched : '', c.textW ? '' : 'is-bare', st.focus && c.items.some(i => i.date === st.focus) ? 'is-focus' : ''].filter(Boolean).join(' ');
      const aria = `${n > 1 ? plural(n, lane.one, lane.many) : LANE[lane.id].one.replace(/^./, s => s.toUpperCase())}, ${fmtDate(first.date)}${n === 1 ? ': ' + first.title : ''}${first.state && n === 1 ? '. ' + first.state : ''}. ${whenText(first.date, now)}.`;
      const b = h('button.tl-mk', { type: 'button', class: cls, style: { left: (c.x - 7) + 'px', top: top + 'px' }, 'aria-label': aria, title: n === 1 ? `${fmtDate(first.date)} · ${first.title}` : `${fmtDate(first.date)} · ${c.label}`,
        onclick: e => { if (dragMoved) return; if (st.card?.anchor === e.currentTarget) { closeCard(); return; } openCard({ cluster: c, lane }, e.currentTarget); }, onfocus: () => showGuide(c.x, first.date), onblur: hideGuide, onmouseenter: () => showGuide(c.x, first.date), onmouseleave: hideGuide },
        glyph(lane.id), n > 1 ? h('span.tl-mk-n.num', String(n)) : null,
        c.textW ? h('span.tl-mk-t', { style: { maxWidth: c.textW + 'px' } }, c.label, c.tag ? h('em', c.tag) : null) : null);
      b._cluster = c; b._items = c.items;
      return b;
    }
    function showGuide(x, d) { if (!H) return; H.guide.hidden = false; H.guide.style.left = x + 'px'; H.guide.firstChild.textContent = fmtDate(d, 'short'); }
    function hideGuide() { if (H && !st.card) H.guide.hidden = true; }

    /* dragging the sheet with a mouse (touch scrolls natively) */
    let dragMoved = false;
    function bindDrag(sc) {
      let x0 = 0, s0 = 0, id = null;
      sc.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        id = e.pointerId; x0 = e.clientX; s0 = sc.scrollLeft; dragMoved = false;
      });
      sc.addEventListener('pointermove', e => {
        if (id !== e.pointerId) return;
        const d = e.clientX - x0;
        if (!dragMoved && Math.abs(d) > 5) { dragMoved = true; sc.setPointerCapture(id); sc.classList.add('is-dragging'); closeCard(); }
        if (dragMoved) sc.scrollLeft = s0 - d;
      });
      const end = e => { if (id !== e.pointerId) return; id = null; sc.classList.remove('is-dragging'); if (dragMoved) setTimeout(() => { dragMoved = false; }, 0); };
      sc.addEventListener('pointerup', end); sc.addEventListener('pointercancel', end);
    }
    let rangeRaf = 0;
    function onScroll() {
      if (st.card) placeCard();
      cancelAnimationFrame(rangeRaf); rangeRaf = requestAnimationFrame(updateRange);
    }
    function centreISO() { if (!H) return nowISO; const c = (H.scroller.scrollLeft + H.scroller.clientWidth * 0.42) / ppd(); return iso(addDays(span.t0, Math.floor(c))); }
    function updateRange() {
      const el = ctl.querySelector('.tl-range'); if (!el || !H) return;
      const a = addDays(span.t0, Math.floor(H.scroller.scrollLeft / ppd())), b = addDays(span.t0, Math.floor((H.scroller.scrollLeft + H.scroller.clientWidth) / ppd()));
      el.textContent = `Showing ${fmtDate(a, 'short')} ${a.getFullYear() !== b.getFullYear() ? a.getFullYear() + ' ' : ''}– ${fmtDate(b)}`;
    }
    function scrollToDate(d, { at = 0.42, smooth = true } = {}) {
      if (!H) return;
      const left = clamp(X(d) - H.scroller.clientWidth * at, 0, H.scroller.scrollWidth);
      H.scroller.scrollTo({ left, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
    }
    function setScale(k) {
      if (k === st.scale) return;
      const c = centreISO(); st.scale = k; closeCard();
      drawControls(); drawBoard(); scrollToDate(c, { smooth: false });
    }

    /* ---------- cards: what a mark holds ---------- */
    function itemBlock(it, { compact = false } = {}) {
      const t = timeOf(it, now), lane = LANE[it.lane];
      const dateLine = it.end
        ? [`Raised ${fmtDate(it.raised)}`, `answered ${fmtDate(it.answered)}`, days(dayDiff(it.answered, it.raised))].join(' · ')
        : `${fmtDate(it.date, 'long')} · ${whenText(it.date, now)}`;
      const rows = [
        ['Date', h('span', dateLine, dayN(it.date) ? h('span.tl-ci-day', ' · ' + dayLabel(it.date)) : null)],
        it.lane === 'rfi' && !it.raised ? ['Raised', h('span.na', 'Not dated in the register')] : null,
        it.state ? ['State', h('span', statusEl(it.state), it.stateNote ? h('span.tl-ci-note', it.stateNote) : null)]
          : it.planned && t === 'past' ? ['State', h('span.tl-ci-note', 'Planned date. This entry carries no actual date or state.')] : null,
        it.kind && !it.state ? ['Kind', it.kind] : null,
        it.ref ? ['Reference', it.ref] : null,
        it.parties.length ? [it.lane === 'act' ? 'Owed by' : it.from ? 'From → to' : 'Party', it.from ? [it.from, it.to].filter(Boolean).map(partyName).join(' → ') : it.parties.map(partyName).join(', ')] : null,
        it.note ? ['Note', it.note] : null,
        it.text && !compact ? ['Summary', it.text] : null,
        ['Source', it.entity ? `${it.src} · ${it.entity.split(':').slice(1).join(':')}` : it.src],
        it.alsoTitles.length && !compact ? ['Also on record', it.alsoTitles.map(a => `${a.title} (${a.src})`).join(' · ')] : null,
      ].filter(Boolean);
      const places = it.areas.filter(a => data.area(a));
      return h('article.tl-ci', { class: 'is-' + t },
        h('header.tl-ci-k', glyph(it.lane), h('span.kicker', [lane?.label, it.sched && SCHED[it.sched]].filter(Boolean).join(' · '))),
        h(compact ? 'h4.tl-ci-t' : 'h3.tl-ci-t', it.title),
        h('dl.tl-ci-dl', rows.flatMap(([k, v]) => [h('dt', k), h('dd', v)])),
        (it.entity || places.length) ? h('div.tl-ci-act',
          it.entity ? h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => { closeCard(); app.openEntity(it.entity); } }, 'Open the record') : null,
          places.length ? h('div.tl-ci-places', h('span.kicker', 'In the world'), places.map(a => h('a.chip', { href: areaHref(a), onclick: () => closeCard() }, areaName(a)))) : null) : null);
    }
    function phaseBlock(p) {
      const t = phaseOf(p.start, p.end, now), d = phaseDay(p);
      const timing = t === 'current' ? `Current · day ${d.n} of ${d.len}${dayDiff(p.end, now) === 0 ? ' · ends today' : ' · ' + days(dayDiff(p.end, now)) + ' to go'}` : t === 'past' ? `Past · ended ${whenText(p.end, now).toLowerCase()}` : `Next · starts ${whenText(p.start, now).toLowerCase()}`;
      const areas = p.entity ? data.related(p.entity).filter(x => x.ref.startsWith('area:')).map(x => x.ref.slice(5)).filter(a => data.area(a)) : [];
      return h('article.tl-ci', { class: 'is-' + t },
        h('header.tl-ci-k', glyph('phase'), h('span.kicker', 'Programme phase · ' + SCHED[p.sched])),
        h('h3.tl-ci-t', p.name),
        h('dl.tl-ci-dl',
          h('dt', 'Dates'), h('dd', `${fmtDate(p.start)} – ${fmtDate(p.end)} · ${days(d.len)}`),
          h('dt', 'Timing'), h('dd', timing),
          p.ref ? [h('dt', 'Activities'), h('dd', p.ref)] : null,
          h('dt', 'Source'), h('dd', p.sched === 'gcc' ? 'GCC Project Master Schedule · programme phases' : 'Studio Five Baseline Programme Rev 02 · programme phases')),
        h('div.tl-ci-act',
          p.entity ? h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => { closeCard(); app.openEntity(p.entity); } }, 'Open the record') : null,
          h('a.btn.btn--sm', { href: app.href('intel/programme'), onclick: () => closeCard() }, 'Programme register'),
          areas.length ? h('div.tl-ci-places', h('span.kicker', 'In the world'), areas.map(a => h('a.chip', { href: areaHref(a), onclick: () => closeCard() }, areaName(a)))) : null));
    }
    function openCard(what, anchor) {
      if (!H) return;
      const { card } = H;
      st.card = { what, anchor };
      let body;
      if (what.phase) body = phaseBlock(what.phase);
      else {
        const c = what.cluster, its = [...c.items].sort((a, b) => a.date.localeCompare(b.date) || (b.late ? 1 : 0) - (a.late ? 1 : 0));
        body = its.length === 1 ? itemBlock(its[0]) : h('div.tl-card-list',
          h('header.tl-card-lh', h('span.kicker', `${plural(its.length, what.lane.one, what.lane.many)} · ${fmtDate(its[0].date, 'short')}${its[its.length - 1].date !== its[0].date ? ' – ' + fmtDate(its[its.length - 1].date, 'short') : ''}`),
            h('h3.tl-ci-t', its.length && dayDiff(its[its.length - 1].date, its[0].date) === 0 ? fmtDate(its[0].date, 'long') : `${fmtDate(its[0].date)} – ${fmtDate(its[its.length - 1].date)}`)),
          its.map(it => itemBlock(it, { compact: true })));
        showGuide(c.x, its[0].date);
      }
      set(card, h('button.tool.tl-card-x', { type: 'button', 'aria-label': 'Close', onclick: () => closeCard(true) }, icon('close', 16)), body);
      card.hidden = false;
      anchor.classList.add('is-open');
      placeCard();
      requestAnimationFrame(() => card.classList.add('on'));
      card.querySelector('.tl-card-x').focus({ preventScroll: true });
    }
    function placeCard() {
      if (!H || !st.card) return;
      const { frame, card, scroller } = H, a = st.card.anchor;
      const fr = frame.getBoundingClientRect(), ar = a.getBoundingClientRect(), sr = scroller.getBoundingClientRect();
      if (ar.right < sr.left + 20 || ar.left > sr.right - 10) { closeCard(); return; }
      const w = Math.min(380, fr.width - 24);
      card.style.width = w + 'px';
      const left = clamp(ar.left - fr.left - 24, 12, fr.width - w - 12);
      const below = ar.top - fr.top < fr.height * 0.5;
      card.style.left = left + 'px';
      if (below) { card.style.top = (ar.bottom - fr.top + 10) + 'px'; card.style.bottom = 'auto'; }
      else { card.style.top = 'auto'; card.style.bottom = (fr.bottom - ar.top + 10) + 'px'; }
      card.classList.toggle('is-below', below);
    }
    function closeCard(refocus = false) {
      if (!st.card || !H) return;
      const a = st.card.anchor; st.card = null;
      H.card.classList.remove('on'); H.card.hidden = true; a?.classList.remove('is-open'); H.guide.hidden = true;
      if (refocus && a?.isConnected) a.focus({ preventScroll: true });
    }
    const onDocDown = e => { if (st.card && H && !H.card.contains(e.target) && !st.card.anchor.contains(e.target)) closeCard(); };
    const onKey = e => { if (e.key === 'Escape' && st.card && !app.panel.isOpen) closeCard(true); };
    document.addEventListener('pointerdown', onDocDown, true);
    addEventListener('keydown', onKey);

    /* ---------- the vertical timeline (phones): same data, same filters, starting at today ---------- */
    let V = null;
    function drawVertical() {
      const vis = model.items.filter(visible);
      const before = vis.filter(i => i.date < st.vFrom), after = vis.filter(i => i.date > st.vTo);
      const shown = vis.filter(i => i.date >= st.vFrom && i.date <= st.vTo);
      const phaseRows = model.phases.filter(p => p.start >= st.vFrom && p.start <= st.vTo).map(p => ({ phaseStart: p, date: p.start }));
      const byDate = new Map();
      for (const it of [...phaseRows, ...shown]) { const l = byDate.get(it.date) || []; l.push(it); byDate.set(it.date, l); }
      if (!byDate.has(nowISO)) byDate.set(nowISO, []);
      const dates = [...byDate.keys()].sort();
      const rail = d => ['gcc', 'sf'].map(s => { const on = model.phases.some(p => p.sched === s && p.start <= d && p.end >= d); return h('i', { class: `c-${s}${on ? ' on' : ''}` }); });
      const months = [];
      for (const d of dates) { const m = d.slice(0, 7); if (!months.length || months[months.length - 1].m !== m) months.push({ m, dates: [] }); months[months.length - 1].dates.push(d); }

      const dayRow = d => {
        const list = byDate.get(d), t = d < nowISO ? 'past' : d > nowISO ? 'next' : 'current', dt = toDate(d);
        const isToday = d === nowISO;
        return h('li.tl-v-day', { class: 'is-' + t + (isToday ? ' tl-v-today' : '') + (st.focus === d ? ' is-focus' : ''), dataset: { date: d }, id: isToday ? 'tl-v-today' : null },
          h('div.tl-v-date', isToday ? h('span.kicker', 'Today') : null, h('b.num', String(dt.getDate())), h('span', dt.toLocaleDateString('en-GB', { weekday: 'short' })), dayN(d) ? h('small', dayLabel(d)) : null),
          h('div.tl-v-rail', { 'aria-hidden': 'true' }, rail(d)),
          h('div.tl-v-items',
            isToday ? h('p.tl-v-todayline', fmtDate(now, 'long'), zero ? ' · project ' + dayLabel(d).toLowerCase() : '') : null,
            list.length ? list.map(vItem) : h('p.small.tl-v-none', 'Nothing dated today in this view.')));
      };
      const monthBlock = mo => h('section.tl-v-month', { class: mo.m < nowISO.slice(0, 7) ? 'is-past' : '' },
        h('h3.tl-v-mh', toDate(mo.m + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })),
        h('ol.tl-v-days', mo.dates.map(dayRow)));

      const el = h('div.tl-v',
        h('div.tl-v-edge.is-up',
          h('span.kicker', 'Earlier'),
          before.length ? h('div.tl-v-more',
            h('button.btn.btn--sm', { type: 'button', onclick: () => revealEarlier(false) }, `Show earlier · ${before.length}`),
            h('button.btn.btn--sm.btn--quiet', { type: 'button', onclick: () => revealEarlier(true) }, 'From the start')) : h('p.small', 'This is the start of the record.')),
        months.map(monthBlock),
        h('div.tl-v-edge.is-down',
          after.length ? h('div.tl-v-more',
            h('button.btn.btn--sm', { type: 'button', onclick: () => revealLater(false) }, `Show later · ${after.length}`),
            h('button.btn.btn--sm.btn--quiet', { type: 'button', onclick: () => revealLater(true) }, 'To the end')) : h('p.small', 'This is the last dated item on record.')));
      V = { el };
      return el;
    }
    function vItem(it) {
      if (it.phaseStart) {
        const p = it.phaseStart;
        return h('div.tl-v-it.tl-v-phase', { class: 'c-' + p.sched },
          h('button.tl-v-head', { type: 'button', onclick: () => p.entity ? app.openEntity(p.entity) : null, 'aria-label': `${SCHED[p.sched]}: ${p.name} begins, until ${fmtDate(p.end)}. Open the record.` },
            glyph('phase'), h('span.tl-v-t', h('b', p.name + ' begins'), h('small', `${SCHED[p.sched]} · until ${fmtDate(p.end)} · ${days(phaseDay(p).len)}`))));
      }
      const t = timeOf(it, now), alert = statusTone(it.state) === 'alert';
      const wrap = h('div.tl-v-it', { class: [`is-${t}`, alert ? 'is-alert' : '', it.planned ? 'is-plan' : 'is-rec', it.sched ? 'c-' + it.sched : ''].filter(Boolean).join(' '), dataset: { id: it.id } });
      const body = h('div.tl-v-card', { hidden: true });
      const btn = h('button.tl-v-head', { type: 'button', 'aria-expanded': 'false', onclick: () => {
        const open = body.hidden; body.hidden = !open; btn.setAttribute('aria-expanded', String(open));
        if (open && !body.firstChild) body.append(itemBlock(it));
      } },
        glyph(it.lane), h('span.tl-v-t', h('b', it.short || it.title), h('small', [LANE[it.lane]?.label, it.sched && SCHED_TAG[it.sched]].filter(Boolean).join(' · '))),
        it.state ? statusEl(it.state, '.tl-v-st') : null);
      wrap.append(btn, body);
      return wrap;
    }
    function keepAnchor(fn) {
      const a = document.getElementById('tl-v-today'), y0 = a ? a.getBoundingClientRect().top : null;
      fn();
      const b = document.getElementById('tl-v-today');
      if (y0 != null && b) scrollBy(0, b.getBoundingClientRect().top - y0);
    }
    function revealEarlier(all) {
      keepAnchor(() => {
        const vis = model.items.filter(visible).filter(i => i.date < st.vFrom);
        if (all || !vis.length) st.vFrom = minD;
        else { const step = st.vFrom === nowISO ? 14 : 31; let f = iso(addDays(st.vFrom, -step)); if (!vis.some(i => i.date >= f)) f = vis[vis.length - 1].date; st.vFrom = f < minD ? minD : f; }
        drawBoard();
      });
    }
    function revealLater(all) {
      const vis = model.items.filter(visible).filter(i => i.date > st.vTo);
      if (all || !vis.length) st.vTo = maxD;
      else { let t = iso(addDays(st.vTo, 61)); if (!vis.some(i => i.date <= t)) t = vis[0].date; st.vTo = t; }
      drawBoard();
    }

    /* ---------- at a glance ---------- */
    const glance = h('section.wrap.tl-glance', { 'aria-label': 'At a glance' });
    function drawGlance() {
      const vis = model.items.filter(visible);
      const lo = iso(addDays(now, -14)), hi = iso(addDays(now, 30));
      const just = vis.filter(i => i.lane !== 'act' && i.date >= lo && i.date < nowISO).sort((a, b) => b.date.localeCompare(a.date) || LANE_ORDER[a.lane] - LANE_ORDER[b.lane]);
      const fellDue = vis.filter(i => i.lane === 'act' && i.open && i.late && i.date >= lo && i.date < nowISO).length;
      const todayList = vis.filter(i => i.date === nowISO || (i.end && i.date < nowISO && i.end > nowISO));
      const next = vis.filter(i => i.date > nowISO && i.date <= hi).sort((a, b) => a.date.localeCompare(b.date) || LANE_ORDER[a.lane] - LANE_ORDER[b.lane]);
      const overdue = model.items.filter(i => i.lane === 'act' && i.open && i.late && scoped(i)).length;
      const cur = [...curPhases('gcc'), ...curPhases('sf')];

      const row = it => h('li', { class: 'is-' + timeOf(it, now) + (statusTone(it.state) === 'alert' ? ' is-alert' : '') + (it.planned ? ' is-plan' : ' is-rec') + (it.sched ? ' c-' + it.sched : '') },
        h('button.tl-gl-row', { type: 'button', onclick: () => (it.entity ? app.openEntity(it.entity) : locate(it)), 'aria-label': `${fmtDate(it.date)}: ${it.title}${it.state ? '. ' + it.state : ''}. ${it.entity ? 'Open the record' : 'Show on the timeline'}.` },
          h('span.tl-gl-d.num', fmtDate(it.date, 'short')), glyph(it.lane),
          h('span.tl-gl-b', h('b', it.short || it.title), h('small', [LANE[it.lane]?.label, it.sched && SCHED_TAG[it.sched], it.state].filter(Boolean).join(' · ')))),
        h('button.tl-gl-loc', { type: 'button', 'aria-label': 'Show on the timeline', title: 'Show on the timeline', onclick: () => locate(it) }, icon('arrow', 14)));
      const list = (arr, empty, n = 7) => {
        const ol = h('ol.tl-gl-list');
        const draw = all => set(ol, arr.length ? arr.slice(0, all ? arr.length : n).map(row) : h('li.tl-gl-empty', h('span.small', empty)),
          !all && arr.length > n ? h('li.tl-gl-more', h('button.more', { type: 'button', onclick: () => draw(true) }, `Show all ${arr.length}`)) : null);
        draw(false);
        return ol;
      };
      const phaseRow = p => { const d = phaseDay(p), endsToday = dayDiff(p.end, now) === 0;
        return h('li.is-current.c-' + p.sched, h('button.tl-gl-row.tl-gl-phase', { type: 'button', onclick: () => p.entity ? app.openEntity(p.entity) : null },
          h('span.tl-gl-d.num', `${d.n}/${d.len}`), glyph('phase'),
          h('span.tl-gl-b', h('b', p.name), h('small', `${SCHED[p.sched]} · day ${d.n} of ${d.len}${endsToday ? ' · ends today' : ' · until ' + fmtDate(p.end, 'short')}`)))); };

      set(glance,
        h('div.tl-gl-head', h('span.kicker', 'At a glance'), h('h2.h3', 'What has just happened, what is happening now, what comes next'),
          (st.party || st.area) ? h('p.small', 'Filtered: ', [st.party && partyName(st.party), st.area && areaName(st.area)].filter(Boolean).join(' · ')) : null),
        h('div.tl-gl-cols',
          h('section.tl-gl-col.is-past',
            h('header', h('span.kicker', 'Just happened'), h('h3', 'Last 14 days'), h('p.small', `${fmtDate(lo, 'short')} – ${fmtDate(addDays(now, -1))}`)),
            list(just, 'Nothing dated in the last 14 days for this filter.'),
            fellDue ? h('p.small.tl-gl-foot', `${plural(fellDue, 'open action', 'open actions')} fell due in these 14 days and ${fellDue === 1 ? 'is' : 'are'} past due.`) : null),
          h('section.tl-gl-col.is-current',
            h('header', h('span.kicker', 'Now'), h('h3', fmtDate(now, 'long')), h('p.small', zero ? 'Project ' + dayLabel(nowISO).toLowerCase() : 'Today')),
            cur.length ? h('ol.tl-gl-list.tl-gl-phases', cur.map(phaseRow)) : null,
            list(todayList, 'Nothing else is dated today for this filter.', 9),
            overdue ? h('p.tl-gl-foot', h('a.more', { href: app.href('intel/backlog') }, `${plural(overdue, 'open action is', 'open actions are')} past due`)) : null),
          h('section.tl-gl-col.is-next',
            h('header', h('span.kicker', 'Next'), h('h3', 'Next 30 days'), h('p.small', `${fmtDate(addDays(now, 1), 'short')} – ${fmtDate(hi)}`)),
            list(next, 'Nothing dated in the next 30 days for this filter.'))));
    }

    /* ---------- legend, undated, onward ---------- */
    function legend() {
      const sw = (cls, kind, text) => h('li', h('span.tl-lg-sw', { class: cls }, glyph(kind)), h('span', text));
      return h('div.wrap.tl-legend',
        h('ul.tl-lg',
          sw('is-rec is-next', 'ms', 'Filled: recorded on that date'),
          sw('is-plan is-next', 'ms', 'Outline: planned or due date'),
          sw('is-plan is-next c-gcc', 'ms', 'GCC master schedule'),
          sw('is-plan is-next c-sf', 'ms', 'Studio Five programme'),
          sw('is-plan is-alert', 'act', 'Overdue (computed) or missing'),
          h('li', h('span.tl-lg-past'), h('span', vertical() ? 'Past, on the shaded ground above today' : 'Past, on the shaded ground left of today'))),
        undatedNote());
    }
    function undatedNote() {
      if (!model.undated.length && !model.undatedActions) return null;
      return h('p.small.tl-undated', 'Not on the sheet, because the record gives no date: ',
        model.undated.map((u, i) => [i ? ', ' : '', h('button.tl-link', { type: 'button', onclick: () => app.openEntity(u.ref) }, u.label), ` (${u.why})`]),
        model.undatedActions ? [model.undated.length ? '; ' : '', h('a.tl-link', { href: app.href('intel/backlog') }, plural(model.undatedActions, 'open action', 'open actions')), ' without a due date (TBC, ongoing or on request)'] : null, '.');
    }
    const onward = h('footer.wrap.tl-foot',
      h('div.cols-4',
        h('a.tile', { href: app.href('journey') }, h('span.kicker', 'Film'), h('b', 'Construction journey'), h('p', 'The project chapter by chapter, from day one to today.')),
        h('a.tile', { href: app.href('intel/programme') }, h('span.kicker', 'Register'), h('b', 'Programme'), h('p', 'Both schedules side by side, milestone by milestone.')),
        h('a.tile', { href: app.href('intel/mom') }, h('span.kicker', 'Register'), h('b', 'Meetings and actions'), h('p', 'Minutes, actions and client inputs.')),
        h('a.tile', { href: app.href('map') }, h('span.kicker', 'World'), h('b', 'Master Plan'), h('p', 'Back to the places the records concern.'))),
      h('p.small', h('a.tl-link', { href: 'resort/calendar.html' }, 'Project calendar'), ' · ', h('a.tl-link', { href: 'workspace.html' }, 'Document workspace')));

    /* ---------- locating and jumping ---------- */
    function locate(it) {
      if (!st.lanes.has(it.lane)) { st.lanes.add(it.lane); drawControls(); }
      if (vertical()) {
        if (it.date < st.vFrom) st.vFrom = it.date;
        if (it.date > st.vTo) st.vTo = it.date;
        drawBoard();
        const row = V?.el.querySelector(`.tl-v-it[data-id="${CSS.escape(it.id)}"]`);
        if (row) { row.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); const b = row.querySelector('.tl-v-head'); if (b?.getAttribute('aria-expanded') === 'false') b.click(); row.classList.add('is-flash'); setTimeout(() => row.classList.remove('is-flash'), 1600); }
        return;
      }
      drawBoard();
      board.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      scrollToDate(it.date, { smooth: false });
      const mk = [...H.canvas.querySelectorAll('.tl-mk')].find(b => b._items?.includes(it));
      if (mk) setTimeout(() => openCard({ cluster: mk._cluster, lane: LANE[it.lane] }, mk), reducedMotion() ? 0 : 450);
    }
    function jumpStart() {
      if (vertical()) { revealEarlier(true); V?.el.querySelector('.tl-v-month')?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); return; }
      closeCard(); H?.scroller.scrollTo({ left: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    function jumpToday() {
      if (vertical()) { document.getElementById('tl-v-today')?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); return; }
      closeCard(); scrollToDate(nowISO);
    }
    function jumpNext() { const m = nextMs(); if (m) locate(m); }

    /* ---------- drawing ---------- */
    const mq = matchMedia('(max-width: 719px)');
    const vertical = () => mq.matches;
    function drawBoard() {
      const keep = H ? H.scroller.scrollLeft : null;
      closeCard(); H = null; V = null;
      if (vertical()) set(board, drawVertical(), legend());
      else {
        set(board, drawSheet(), legend());
        if (keep != null) H.scroller.scrollLeft = keep;
        updateRange();
      }
    }
    function redraw() {
      const c = vertical() ? null : centreISO();
      drawControls(); drawBoard(); drawGlance();
      if (c) scrollToDate(c, { smooth: false });
    }

    set(shell, head(), ctl, board, glance, onward);
    drawControls(); drawBoard(); drawGlance();
    // first position: the focus date, else today
    if (!vertical()) requestAnimationFrame(() => scrollToDate(st.focus || nowISO, { smooth: false }));
    else if (st.focus) locateDate(st.focus);
    function locateDate(d) {
      if (vertical()) {
        if (d < st.vFrom) st.vFrom = d; if (d > st.vTo) st.vTo = d; drawBoard();
        const row = V?.el.querySelector(`.tl-v-day[data-date="${d}"]`) || [...(V?.el.querySelectorAll('.tl-v-day') || [])].find(r => r.dataset.date >= d);
        row?.scrollIntoView({ block: 'center' });
      } else scrollToDate(d, { smooth: true });
    }

    // Labels are measured in the page's own face. If it had not loaded at the first draw, the sheet is drawn once more when it has.
    let alive = true;
    const faceProbe = () => measure('Programme 0123456789') + measure('Programme 0123456789', '600 11.5px ' + FACE);
    const face0 = faceProbe();
    document.fonts?.ready?.then(() => { if (alive && H && !vertical() && faceProbe() !== face0) drawBoard(); });

    let wasV = vertical();
    const onMq = () => { const v = vertical(); if (v === wasV) return; wasV = v; drawControls(); drawBoard(); if (!v) requestAnimationFrame(() => scrollToDate(st.focus || nowISO, { smooth: false })); };
    mq.addEventListener('change', onMq);
    const onResize = () => { if (st.card) placeCard(); };
    addEventListener('resize', onResize, { passive: true });

    return {
      update({ query }) {
        const before = `${st.area}|${st.party}|${st.focus}`;
        applyQuery(query || {});
        if (`${st.area}|${st.party}|${st.focus}` === before) return;
        drawControls(); drawBoard(); drawGlance();
        if (st.focus) locateDate(st.focus); else if (!vertical()) scrollToDate(nowISO, { smooth: false });
      },
      unmount() {
        alive = false;
        document.removeEventListener('pointerdown', onDocDown, true);
        removeEventListener('keydown', onKey); removeEventListener('resize', onResize);
        mq.removeEventListener('change', onMq); cancelAnimationFrame(rangeRaf);
      },
    };
  },
};
