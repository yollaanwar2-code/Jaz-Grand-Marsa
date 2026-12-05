// Any project record, opened beside the place the visitor is in: what it says, its status in the
// record's own words, its source, and what it connects to (the project graph). The same sheet
// serves every register, so a room leads to its drawing, its RFI, its cost line, its MOM action.
//
//   openEntity('rfis:JGM-SF-RFI-004', app)      a record
//   openEntity('area:rooftop', app)             the project-control sheet of an area
//   entityTitle(ref), entityLabel(ref), entityRow(ref, app)   building blocks for other views
import { h, icon, esc, set } from './dom.js';
import { data } from './data.js';
import { fmtDate, fmtMoney, statusTone, today, toDate, dayDiff, DATA_REQUIRED } from './format.js';

const PARTY = { G: 'GCC', A: 'AICHT', S: 'Studio Five', O: 'Operator (Jaz)', gcc: 'GCC', aicht: 'AICHT', 'studio-five': 'Studio Five', operator: 'Operator (Jaz)', sf: 'Studio Five' };
const d = v => (v ? fmtDate(v) : null);
const money = v => (v == null ? null : fmtMoney(v, 'full'));

// How each register introduces a record. fields: [label, key | fn]. Anything not listed is still reachable in the workspace.
const CFG = {
  actions: { label: 'Action', route: 'intel/backlog', title: r => r.shortTitle || r.task, status: r => actionStatus(r),
    fields: [['Task', 'task'], ['Responsible', r => PARTY[r.partyCode] || r.party], ['Owner', 'owner'], ['Priority', r => ({ P1: 'High', P2: 'Medium', P3: 'Low' }[r.priority] || r.priority)], ['Due', r => [d(r.dueISO), r.dueText].filter(Boolean).join(' · ')], ['Waiting on / next', 'waitingOn'], ['Reference', 'ref'], ['GCC role', r => r.gccRole && [r.gccRole.getFrom && 'get from ' + r.gccRole.getFrom, 'GCC reviews', r.gccRole.sendTo && 'send to ' + r.gccRole.sendTo].filter(Boolean).join(' → ')]], links: r => r.refLinks },
  closedActions: { label: 'Closed action', route: 'intel/backlog', title: r => r.shortTitle || r.summary, status: r => r.status, fields: [['Summary', 'summary'], ['Reference', 'ref'], ['Evidence', 'evidence']], links: r => r.refLinks },
  clientActions: { label: 'Client action', route: 'intel/mom', title: r => r.item, status: r => clientStatus(r), fields: [['Owner', 'owner'], ['Source', r => [r.source, r.sourceDateText].filter(Boolean).join(' · ')], ['Due', r => d(r.dueISO)], ['Evidence', 'evidence']] },
  meetings: { label: 'Meeting', route: r => 'intel/mom/' + encodeURIComponent(r.id), title: r => `${r.id} · ${r.focus}`, status: r => r.status, fields: [['Held', r => d(r.meetingDateISO)], ['Minutes issued', r => d(r.issuedISO)], ['Focus', 'focus'], ['Note', 'linkNote']], links: r => [r.issueEmailLink && { label: 'Minutes (email)', url: r.issueEmailLink }, r.emailCopyLink && { label: r.emailCopyLabel || 'Email copy', url: r.emailCopyLink }] },
  rfis: { label: 'RFI', route: r => 'intel/rfi/' + encodeURIComponent(r.id), title: r => `${r.no} · ${r.subject}`, status: r => r.status, fields: [['Subject', 'subject'], ['Discipline', 'discipline'], ['Raised', r => d(r.raisedISO)], ['Raised by', r => PARTY[r.raisedByCode] || r.raisedBy], ['Answered', r => d(r.answeredISO)], ['Note', 'note']], links: r => [r.link && { label: 'RFI (email)', url: r.link }] },
  submittals: { label: 'Submittal', route: r => 'intel/submittals/' + encodeURIComponent(r.id), title: r => r.title, status: r => r.status, fields: [['Reference', 'ref'], ['Discipline', 'discipline'], ['Revision', 'rev'], ['Submitted', r => d(r.submittedISO)], ['Review note', 'reviewNote']], links: r => [r.link && { label: 'Submission', url: r.link }] },
  transmittals: { label: 'Transmittal', route: 'intel/documents', title: r => r.description, status: r => r.status, fields: [['Reference', 'ref'], ['Date', r => d(r.dateISO)], ['To', r => PARTY[r.toCode] || r.to], ['Method', 'method']], links: r => [r.link && { label: 'Transmittal', url: r.link }] },
  documents: { label: 'Document', route: 'intel/documents', title: r => r.title, status: r => r.status, fields: [['Date', r => d(r.dateISO)], ['Reference', 'ref'], ['From', r => PARTY[r.fromCode] || r.from], ['To', r => PARTY[r.toCode] || r.to], ['Held in', 'source']], links: r => [r.link && { label: 'Open document', url: r.link }] },
  forwardingCheck: { label: 'Client input', route: 'intel/mom', title: r => r.item, status: r => r.status, fields: [['Received', r => d(r.dateISO)], ['From', r => PARTY[r.fromCode] || r.from], ['Note', 'note']], links: r => [r.link && { label: 'Source email', url: r.link }] },
  risks: { label: 'Risk', route: r => 'intel/risks/' + encodeURIComponent(r.id), title: r => r.risk, status: r => `${r.rating} · ${r.status}`, fields: [['Category', 'category'], ['Likelihood × impact', r => `${r.likelihood} × ${r.impact} = ${r.score}`], ['Response', 'response'], ['Action', 'action'], ['Owner', 'owner'], ['Trend', 'trend']] },
  issues: { label: 'Issue', route: 'intel/risks', title: r => r.issue, status: r => r.priority, fields: [['Category', 'category'], ['Owner', 'owner']], links: r => [r.sourceLink && { label: 'Source', url: r.sourceLink }] },
  decisions: { label: 'Decision', route: 'intel/decisions', title: r => r.decision, status: r => r.status, fields: [['Decided by', 'by'], ['Date', r => r.dateText || d(r.dateISO)]], links: r => [r.recordLink && { label: 'Record', url: r.recordLink }] },
  zones: { label: 'Project zone', route: 'intel/reports', title: r => r.name, status: r => (r.stages || []).find(s => s.state === 'active')?.name, fields: [['Package', 'package'], ['Scope', 'scope'], ['Where it stands', 'now'], ['GCC estimate (OCE Rev.00)', r => (r.budgetEGP ? money(r.budgetEGP) : null)], ['Stages', r => (r.stages || []).map(s => `${s.state === 'done' ? '✓ ' : s.state === 'active' ? '● ' : ''}${s.name}`).join('  ·  ')]] },
  estimatePackages: { label: 'Cost package', route: 'intel/cost', title: r => r.name, fields: [['GCC estimate (OCE Rev.00)', r => money(r.amountEGP)]] },
  costLines: { label: 'Cost line', route: 'intel/cost', title: r => `${r.item} · ${r.group}`, status: r => r.pageVariance?.status, fields: [['GCC budget', r => money(r.gccEGP)], ['GCC reference', 'gccRef'], ['Studio Five estimate', r => money(r.sfEGP)], ['Studio Five reference', 'sfRef'], ['Variance', r => r.pageVariance && [r.pageVariance.varianceText, r.pageVariance.variancePctText].filter(Boolean).join(' · ')], ['Note', 'note']] },
  boqTracker: { label: 'BOQ', route: 'intel/procurement', title: r => `${r.package} · ${r.item}`, status: r => r.sfStatus, fields: [['Studio Five', r => [r.sfStatus, r.sfSubmitted, r.sfSubmittedDateText, r.sfDueText && 'due ' + r.sfDueText].filter(Boolean).join(' · ')], ['GCC', r => [r.gccStatus, r.gccLevelOfDetail].filter(Boolean).join(' · ')]], links: r => [r.sfSourceLink && { label: 'Studio Five source', url: r.sfSourceLink }, r.gccSourceLink && { label: 'GCC source', url: r.gccSourceLink }] },
  programmePhases: { label: 'Programme phase', route: 'intel/programme', title: r => `${r.phase} · ${r.partyName}`, status: r => phaseWord(r.startISO, r.endISO), fields: [['Schedule', r => (r.party === 'gcc' ? 'GCC master schedule' : 'Studio Five programme')], ['Start', r => d(r.startISO)], ['End', r => d(r.endISO)], ['Activity ref', 'activityRef']] },
  programmeMilestones: { label: 'Milestone', route: 'intel/programme', title: r => r.milestone, fields: [['Group', 'group'], ['Studio Five date', r => d(r.sfDateISO)], ['Studio Five ref', 'sfRef'], ['GCC date', r => d(r.gccDateISO)], ['GCC ref', 'gccRef'], ['Note', 'note']] },
  timelineMilestones: { label: 'Dated item', route: 'timeline', title: r => r.label, status: r => r.status, fields: [['Date', r => d(r.dateISO)], ['Reference', 'ref']] },
  disciplines: { label: 'Discipline', route: 'intel/design', title: r => r.name, fields: [['Firm', 'firm'], ['Stages', r => (r.stages || []).map(s => `${s.name}: ${s.status}${s.dateISO ? ' (' + fmtDate(s.dateISO, 'short') + ')' : ''}`).join('  ·  ')]] },
  p6Gcc: { label: 'GCC schedule activity', route: 'intel/programme', title: r => `${r.id} · ${r.name}`, fields: [['Start', r => r.start || d(r.startISO)], ['Finish', r => r.finish || d(r.finishISO)], ['Original duration (days)', 'originalDuration'], ['Total float', 'totalFloat']] },
  p6Sf: { label: 'Studio Five schedule activity', route: 'intel/programme', title: r => `${r.id} · ${r.name}`, fields: [['Start', r => r.start || d(r.startISO)], ['Finish', r => r.finish || d(r.finishISO)], ['Original duration (days)', 'originalDuration'], ['Total float', 'totalFloat']] },
  lookAhead: { label: 'Look-ahead slot', route: 'intel/lookahead', title: r => r.title, fields: [['Day', r => [r.day, r.time].filter(Boolean).join(' · ')], ['Kind', 'kind'], ['Note', 'note']] },
  masterPlanElements: { label: 'Master plan element', route: 'map', title: r => `${r.id} · ${r.name}`, fields: [['Description', 'description']] },
  sfDocuments: { label: 'Studio Five document', route: 'design/presentations', title: r => (r.path || '').split('/').pop().replace(/\.pdf$/i, ''), fields: [['Folder', r => (r.path || '').split('/').slice(0, -1).join(' / ')]], links: r => [r.url && { label: 'Open on SharePoint', url: r.url }] },
};
const ORDER = ['zones', 'estimatePackages', 'costLines', 'boqTracker', 'programmePhases', 'programmeMilestones', 'rfis', 'submittals', 'decisions', 'risks', 'issues', 'meetings', 'actions', 'clientActions', 'forwardingCheck', 'closedActions', 'transmittals', 'documents', 'disciplines', 'masterPlanElements', 'sfDocuments', 'timelineMilestones', 'lookAhead', 'p6Gcc', 'p6Sf'];
const PLURAL = { zones: 'Project zones', estimatePackages: 'Cost', costLines: 'Cost lines', boqTracker: 'BOQ', programmePhases: 'Programme', programmeMilestones: 'Milestones', rfis: 'RFI', submittals: 'Submittals', decisions: 'Decisions', risks: 'Risks', issues: 'Issues', meetings: 'Meetings', actions: 'Open actions', clientActions: 'Client actions', forwardingCheck: 'Client inputs', closedActions: 'Closed actions', transmittals: 'Transmittals', documents: 'Documents', disciplines: 'Disciplines', masterPlanElements: 'Master plan', sfDocuments: 'Studio Five documents', timelineMilestones: 'Dated items', lookAhead: 'Look-ahead', p6Gcc: 'GCC schedule (P6)', p6Sf: 'Studio Five schedule (P6)' };

function actionStatus(r) {
  const late = r.forcedLate || (r.dueISO && toDate(r.dueISO) < today());
  if (late && r.status !== 'Done') { const n = r.dueISO ? dayDiff(today(), r.dueISO) : 0; return n > 0 ? `${r.status} · ${n} d late` : `${r.status} · overdue`; }
  return r.status;
}
function clientStatus(r) { return r.status === 'Open' && r.dueISO && toDate(r.dueISO) < today() ? 'Overdue' : r.status; }
function phaseWord(a, b) { const t = today(); return toDate(b) < t ? 'Completed' : toDate(a) > t ? 'Next' : 'Current'; }

export const collectionLabel = c => CFG[c]?.label || c;
export const collectionPlural = c => PLURAL[c] || c;
export function entityTitle(ref) { const e = data.entity(ref); if (!e) return ref; const c = CFG[e._coll]; return String((c?.title ? c.title(e) : e.title || e.name || e.id) ?? e.id); }
export function entityStatus(ref) { const e = data.entity(ref); const c = e && CFG[e._coll]; return (c?.status && c.status(e)) || ''; }
const routeOf = (c, e) => (typeof c?.route === 'function' ? c.route(e) : c?.route);
export function entityRoute(ref) { const e = data.entity(ref); return e ? routeOf(CFG[e._coll], e) : null; }

/** One clickable row for a record: [type] title … status */
export function entityRow(ref, app, { showType = true } = {}) {
  const e = data.entity(ref); if (!e) return null;
  const st = entityStatus(ref);
  return h('button', { type: 'button', dataset: { ref }, onclick: () => openEntity(ref, app) },
    showType ? h('span.t', collectionLabel(e._coll)) : h('span.t', String(e.id)),
    h('span', entityTitle(ref)),
    st ? h('span.status.wrap-ok.status--' + statusTone(st), st) : h('span.go', '→'));
}

/** Related records of a ref, grouped by register, as DOM. limit = rows per group before "show all". */
export function relatedBlocks(ref, app, { limit = 6, skip = [] } = {}) {
  const rel = data.related(ref).filter(r => !skip.includes(r.ref));
  const areas = rel.filter(r => r.ref.startsWith('area:')).map(r => data.area(r.ref.slice(5))).filter(Boolean);
  const groups = {};
  for (const r of rel) { if (r.ref.startsWith('area:')) continue; const e = data.entity(r.ref); if (!e) continue; (groups[e._coll] ||= []).push(r.ref); }
  const out = [];
  if (areas.length) out.push(h('section', h('h3', 'Where this is in the world'), h('div.chips', areas.map(a => h('a.chip', { href: app.href(a.route || 'area/' + a.id), onclick: () => app.panel.close() }, a.name)))));
  for (const coll of ORDER.filter(c => groups[c])) {
    const refs = groups[coll].sort(); const list = h('div.rel');
    const draw = all => set(list, ...refs.slice(0, all ? refs.length : limit).map(r => entityRow(r, app, { showType: false })),
      !all && refs.length > limit ? h('button', { type: 'button', onclick: () => draw(true) }, h('span.t', ''), h('span', `Show all ${refs.length}`), h('span.go', '+')) : null);
    draw(false);
    out.push(h('section', h('h3', `${collectionPlural(coll)} · ${refs.length}`), list));
  }
  return out;
}

function recordBody(e, app) {
  const c = CFG[e._coll] || { fields: Object.keys(e).filter(k => !k.startsWith('_') && typeof e[k] !== 'object').map(k => [k, k]) };
  const rows = (c.fields || []).map(([label, key]) => [label, typeof key === 'function' ? key(e) : e[key]]).filter(([, v]) => v != null && v !== '' && v !== '—');
  const st = c.status && c.status(e);
  const links = (c.links ? c.links(e) || [] : []).filter(l => l && l.url);
  return [
    st ? h('p', h('span.status.wrap-ok.status--' + statusTone(st), st)) : null,
    h('dl.dl', rows.flatMap(([k, v]) => [h('dt', k), h('dd', String(v))])),
    links.length ? h('section', h('h3', 'Source'), h('div.rel', links.map(l => h('a', { href: l.url, target: '_blank', rel: 'noopener' }, h('span.t', 'Record'), h('span', l.label || 'Open'), h('span.go', '↗'))),
      ), h('p.small', 'Source links open for people with access to the GCC project mailbox and SharePoint.')) : null,
    ...relatedBlocks(e._ref, app),
  ];
}

async function areaBody(area, app) {
  const st = area.status || {};
  const rel = relatedBlocks('area:' + area.id, app, { limit: 5 });
  return [
    area.summary ? h('p', area.summary) : null,
    st.text ? h('section', h('h3', 'Where it stands'), h('p', st.stage ? h('span.status.wrap-ok.status--' + statusTone(st.stage), st.stage) : null), h('p', st.text), st.src ? h('p.src', st.src + (st.asOf ? ' · as of ' + fmtDate(st.asOf) : '')) : null) : null,
    (area.facts || []).length ? h('section', h('h3', 'Facts on record'), h('dl.dl', area.facts.flatMap(f => [h('dt', f.label), h('dd', f.value ?? DATA_REQUIRED, f.src ? h('div.src', f.src) : null)]))) : null,
    (area.sheets || []).length ? h('section', h('h3', 'Sheets'), h('div.chips', area.sheets.map(sh => h('button.chip', { type: 'button', onclick: async () => (await import('./blocks.js')).openSheet(sh, app, area.name) }, sh.label)))) : null,
    (area.dataRequired || []).length ? h('section', h('h3', 'Data required'), h('ul.bullets', area.dataRequired.map(t => h('li', t)))) : null,
    ...(rel.length ? rel : [h('p.small', 'No project records are linked to this area yet.')]),
  ];
}

export async function openEntity(ref, app) {
  await data.project();
  if (ref.startsWith('area:')) {
    const area = data.area(ref.slice(5));
    if (!area) return app.toast('This area is not in the project world');
    return app.panel.open({ kicker: 'Project control · ' + (area.kicker || 'Area'), title: area.name, wide: true, body: await areaBody(area, app),
      foot: [h('a.btn.btn--sm.btn--solid', { href: app.href(area.route || 'area/' + area.id), onclick: () => app.panel.close() }, 'Enter ' + (area.short || area.name)), h('a.btn.btn--sm', { href: app.href('graph/' + encodeURIComponent(ref)), onclick: () => app.panel.close() }, 'See in the project graph')] });
  }
  const e = data.entity(ref);
  if (!e) return app.toast('This record is not in the project data');
  const c = CFG[e._coll] || {};
  return app.panel.open({ kicker: `${c.label || e._coll} · ${e.id}`, title: entityTitle(ref), body: recordBody(e, app),
    foot: [c.route ? h('a.btn.btn--sm', { href: app.href(routeOf(c, e)), onclick: () => app.panel.close() }, 'Open the register') : null,
      h('a.btn.btn--sm', { href: app.href('graph/' + encodeURIComponent(ref)), onclick: () => app.panel.close() }, 'See in the project graph')] });
}
