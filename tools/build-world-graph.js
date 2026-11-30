// Project graph:  node tools/build-world-graph.js   (repo root; needs world/data/project.json)
//
// Builds the relations between project records, and between records and the areas of the world:
//   Site area -> room -> design -> drawing -> RFI -> submittal -> procurement -> cost -> programme -> MOM action -> status
// Nothing is invented: a link exists only where the record itself says so, in one of three ways:
//   "ref"     an id field of the record points at another record (action.meetingIds, risk.issueIds ...)
//   "cites"   the record's own text names another record (e.g. "RFI-004", "MOM-07", "7-3.3-1", "R-03")
//   "about"   the record's own text names a part of the project (the keyword rules below); this
//             attaches the record to an area of the world
// Output: world/data/graph.json  { links: [[fromRef, toRef, kind]], areas: { areaId: [refs] }, labels }
const fs = require('fs');
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const P = JSON.parse(fs.readFileSync('world/data/project.json', 'utf8'));

// collections that take part in the graph, with the human name of one record
const COLL = {
  actions: 'Action', closedActions: 'Closed action', clientActions: 'Client action', meetings: 'Meeting', rfis: 'RFI',
  submittals: 'Submittal', transmittals: 'Transmittal', documents: 'Document', forwardingCheck: 'Client input',
  risks: 'Risk', issues: 'Issue', decisions: 'Decision', zones: 'Project zone', estimatePackages: 'Cost package',
  costLines: 'Cost line', boqTracker: 'BOQ', programmePhases: 'Programme phase', programmeMilestones: 'Milestone',
  timelineMilestones: 'Dated item', disciplines: 'Discipline', p6Gcc: 'GCC schedule activity', p6Sf: 'Studio Five schedule activity',
  lookAhead: 'Look-ahead slot', masterPlanElements: 'Master plan element', sfDocuments: 'Studio Five document',
};
// which part of the world a text is about (tested against the record's own words only)
const AREA_RULES = {
  rooms: /guest ?rooms?|guestroom|mock-?up|family room|standard room|\bking\b|\btwin\b|connecting|accessible (room|key)|\b20[68][- ]?(keys?|rooms?|key)\b|\bFF&E\b|TP01|room layouts?|bathroom|balcon|room mix|room design|sofa ?bed|wardrobe|mini-?bar/i,
  restaurant: /restaurant|dining|buffet|\bseats?\b|toilet block|licensing/i,
  kitchen: /kitchen|food suppl|off-?loading|service bridge|butchery|bakery|cold store|laundry/i,
  rooftop: /roof ?top|RFI-004|dumb ?waiter|roof bar/i,
  pool: /\bpools?\b|splash|kids|overflow|sand beach|towel kiosk|\bshowers?\b|pool restroom|loungers?/i,
  landscape: /landscape|master ?plan|piazza|water feature|fountain|amphitheat|gardens?|softscape|hardscape|night terrace|irrigation|planting/i,
  spa: /\bspa\b/i,
  staff: /staff (housing|accommodation|complex|buildings?|rooms?|units?|numbers)|staff accom|\bB[1-5]\b|outsourc|level 4\/5|management building/i,
  site: /site visit|site works|entrance|\broads?\b|as-?built|logistics|hoarding|structural (test|assess|safety|core|report)|core tests?|coring|foundations?|survey|shoreline|site handover|mobili[sz]/i,
  utilities: /\bMEP\b|HVAC|\bVRF\b|\bDX\b|electric|generator|transformer|\bRMU\b|\bSTP\b|\bRO\b|sewage|plumbing|fire ?fight|firefighting|hot water|solar|boilers?|utilit|infrastructure|light current|\bELV\b|drain|water (supply|tank|network)|chillers?|\bAC units?\b|air ?condition|lighting/i,
};

const refs = new Map();           // ref -> {coll, row, text}
const textOf = row => Object.entries(row).filter(([k, v]) => typeof v === 'string' && !/link|url|href/i.test(k) && !/^https?:/.test(v)).map(([, v]) => v).join(' · ')
  + ' ' + JSON.stringify(Object.values(row).filter(v => v && typeof v === 'object' && !Array.isArray(v)).map(o => Object.values(o).filter(x => typeof x === 'string' && !/^https?:/.test(x)))).replace(/[\[\]"]/g, ' ')
  + ' ' + (Array.isArray(row.lateItems) ? row.lateItems.map(x => x.item).join(' ') : '') + ' ' + (Array.isArray(row.nextItems) ? row.nextItems.map(x => x.item).join(' ') : '');
for (const coll of Object.keys(COLL)) for (const row of P[coll] || []) if (row && row.id != null) refs.set(`${coll}:${row.id}`, { coll, row, text: textOf(row) });

const links = new Map();          // "a|b" -> kind  (undirected, first kind wins: ref > cites > about)
const RANK = { ref: 3, cites: 2, about: 1 };
function link(a, b, kind) {
  if (!a || !b || a === b) return;
  if (!a.startsWith('area:') && !refs.has(a)) return; if (!b.startsWith('area:') && !refs.has(b)) return;
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  if (!links.has(key) || RANK[kind] > RANK[links.get(key)]) links.set(key, kind);
}
const findAction = id => (refs.has('actions:' + id) ? 'actions:' + id : refs.has('closedActions:' + id) ? 'closedActions:' + id : null);

// 1. explicit id fields
for (const [ref, { coll, row }] of refs) {
  for (const m of row.meetingIds || []) link(ref, 'meetings:' + m, 'ref');
  if (row.meetingId) link(ref, 'meetings:' + row.meetingId, 'ref');
  for (const a of row.actionIds || []) link(ref, findAction(a), 'ref');
  for (const a of row.relatedActionIds || []) link(ref, findAction(a), 'ref');
  for (const c of row.clientActionIds || []) link(ref, 'clientActions:' + c, 'ref');
  for (const i of row.issueIds || []) link(ref, 'issues:' + i, 'ref');
  if (row.linkedRiskId) link(ref, 'risks:' + row.linkedRiskId, 'ref');
  for (const s of row.submittalIds || []) link(ref, 'submittals:' + s, 'ref');
  if (row.actionId) link(ref, findAction(row.actionId), 'ref');
  for (const f of row.forwardingIds || []) link(ref, 'forwardingCheck:' + f, 'ref');
  if (coll === 'zones') { const pk = (P.estimatePackages || []).find(e => e.name === row.name || e.name.startsWith(row.name)); if (pk) link(ref, 'estimatePackages:' + pk.id, 'ref'); for (const k of ['before', 'after']) if (row[k]?.sfDocumentId) link(ref, 'sfDocuments:' + row[k].sfDocumentId, 'ref'); }
}
// 2. citations in the record's own text
const rfiByNo = {}; for (const r of P.rfis || []) { const m = /RFI-0*(\d+)/.exec(r.id); if (m) rfiByNo[+m[1]] ??= []; if (m) rfiByNo[+m[1]].push(r.id); }
for (const [ref, { coll, text }] of refs) {
  for (const m of text.matchAll(/\bRFI[- ]?0*(\d{1,3})\b/gi)) {
    // "RFI-004" is the rooftop RFI; the kitchen RFI is SF-JGM-RFI-002 and the mock-up one JGM-RFI-002: only link when unambiguous
    const c = rfiByNo[+m[1]] || []; const exact = (P.rfis || []).find(r => text.includes(r.id));
    if (exact) link(ref, 'rfis:' + exact.id, 'cites'); else if (c.length === 1) link(ref, 'rfis:' + c[0], 'cites');
  }
  for (const m of text.matchAll(/\bMOM[- ]?0*(\d{1,2})\b/gi)) link(ref, 'meetings:MOM-' + String(+m[1]).padStart(2, '0'), 'cites');
  for (const m of text.matchAll(/(?:^|[\s(,;:])([1-9])-\d+(?:\.\d+)?-\d+(?:[\/-]\d+)?\b/g)) if (coll !== 'p6Gcc' && coll !== 'p6Sf') link(ref, 'meetings:MOM-0' + m[1], 'cites'); // MOM item refs such as 7-3.3-1
  for (const m of text.matchAll(/\bR-(\d\d)\b/g)) link(ref, 'risks:R-' + m[1], 'cites');
  for (const m of text.matchAll(/\bD-(\d\d)\b/g)) link(ref, 'decisions:D-' + m[1], 'cites');
  for (const m of text.matchAll(/\bI-(\d\d)\b/g)) link(ref, 'issues:I-' + m[1], 'cites');
  for (const m of text.matchAll(/\b(GCC|SF|AICHT|OP)-(\d{2})\b/g)) link(ref, findAction(`${m[1]}-${m[2]}`), 'cites');
}
// 3. area tagging
const areas = Object.fromEntries(Object.keys(AREA_RULES).map(a => [a, []]));
const ZONE_AREA = { P0: ['rooms'], G: ['rooms'], R: ['restaurant', 'kitchen', 'rooftop'], PL: ['pool'], L: ['landscape', 'site'], U: ['utilities'], S: ['staff'], SU: ['staff', 'utilities'], SP: ['spa'] };
const PKG_AREA = [[/mock-up|guest rooms/i, ['rooms']], [/restaurant/i, ['restaurant', 'kitchen']], [/pool/i, ['pool']], [/masterplan|landscape/i, ['landscape']], [/resort utilities/i, ['utilities']], [/staff buildings/i, ['staff']], [/staff complex utilities/i, ['staff', 'utilities']]];
const MPE_AREA = { '01': 'pool', '02': 'pool', '03': 'pool', '04': 'pool', '05': 'pool', '06': 'pool', '07': 'landscape', '08': 'restaurant', '09': 'kitchen', '10': 'site' };
for (const [ref, { coll, row, text }] of refs) {
  let hit = [];
  if (coll === 'zones') hit = ZONE_AREA[row.id] || [];
  else if (coll === 'estimatePackages') hit = (PKG_AREA.find(([re]) => re.test(row.name)) || [, []])[1];
  else if (coll === 'masterPlanElements') hit = MPE_AREA[row.id] ? [MPE_AREA[row.id]] : [];
  else if (coll === 'costLines') hit = [...new Set(['utilities', /staff/i.test(row.group) ? 'staff' : null, /kitchen|restaurant/i.test(row.item) ? 'kitchen' : null, /guest rooms/i.test(row.item) ? 'rooms' : null].filter(Boolean))];
  else hit = Object.entries(AREA_RULES).filter(([, re]) => re.test(text)).map(([a]) => a);
  for (const a of hit) { link('area:' + a, ref, coll === 'zones' || coll === 'estimatePackages' || coll === 'masterPlanElements' ? 'ref' : 'about'); }
}
const out = [...links].map(([k, kind]) => [...k.split('|'), kind]);
for (const [a, b] of out) { const ar = a.startsWith('area:') ? a : b.startsWith('area:') ? b : null; if (ar) areas[ar.slice(5)]?.push(ar === a ? b : a); }
for (const a of Object.keys(areas)) areas[a].sort();

const labels = Object.fromEntries(Object.entries(COLL));
fs.writeFileSync('world/data/graph.json', JSON.stringify({ generated: P.generated, source: 'world/data/project.json', kinds: { ref: 'linked by id in the record', cites: 'named in the record\'s text', about: 'the record\'s text is about this part of the project' }, labels, areas, links: out }));
const byKind = {}; for (const [, , k] of out) byKind[k] = (byKind[k] || 0) + 1;
console.log(`${refs.size} records · ${out.length} links`, byKind);
console.log(Object.entries(areas).map(([a, r]) => `${a}:${r.length}`).join('  '));
