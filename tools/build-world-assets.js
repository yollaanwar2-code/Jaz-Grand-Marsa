// Asset registry generator:  node tools/build-world-assets.js   (run from the repo root)
//
// Every image the project world may show is registered here with what it IS (provenance), where
// it comes from (source), its design status (approval) and how it may be used (restrictions).
// The viewer derives every on-screen label from this registry, so existing site imagery,
// Studio Five design, GCC concepts and schematic drawings can never be mixed up by accident.
//
// Output: world/data/assets/_base.json   (ids are stable; they are derived from the file names)
// Area authors may refine titles/captions/related records in world/data/assets/<area>.json;
// tools/build-world-index.js merges everything into world/data/assets.json and validates it.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
process.chdir(path.join(__dirname, '..'));

const SF_RESORT = 'Studio Five · Resort Concept Presentation Rev 01 · 16 Nov 2026';
const SF_ROOM = 'Studio Five · Family Room Mock-Up Design Presentation Rev 04 · 16 Nov 2026';
const SF_LAYOUTS = 'Studio Five · Resort Masterplan & Room Layouts Rev 01 · 16 Nov 2026';
const SF_VIEWS = 'Studio Five · concept design render set · Nov 2026';
const APPROVAL = {
  sfResort: 'Concept design · Rev 01 issued, under GCC review · not approved design',
  sfRoom: 'Concept design · mock-up Rev 04 is the current revision',
  site: 'Existing condition · GCC site visit, Aug 2026',
  gcc: 'GCC concept · for discussion · not approved design',
  gccSch: 'GCC schematic · not to scale · not a design document',
  sat: 'Existing condition · satellite imagery (Esri World Imagery)',
};
const RESTRICT = {
  sf: 'Studio Five design material: show only as proposed design (state "sf") or inside Design · Studio Five. Never present as existing condition or as GCC work.',
  site: 'Real photograph: show only as current site (state "current"). Never present as proposed design.',
  gcc: 'GCC concept image: always labelled "GCC concept · for discussion". Never present as approved or as Studio Five design.',
  gccSch: 'GCC drawing: always labelled "GCC schematic · not to scale".',
  sat: 'Satellite image: existing condition only.',
};

function sizes(files) {
  // one Python call for all image sizes (PIL is already used by the media pipeline)
  const py = 'import sys,json\nfrom PIL import Image\nout={}\nfor f in sys.argv[1:]:\n    try:\n        out[f]=Image.open(f).size\n    except Exception as e:\n        out[f]=None\nprint(json.dumps(out))';
  return JSON.parse(execFileSync('python3', ['-c', py, ...files], { maxBuffer: 1 << 24 }).toString());
}
const ls = (dir, re) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => re.test(f)).sort().map(f => `${dir}/${f}`) : []);
const human = s => s.replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase());

// Studio Five's own manifest gives labels and responsive files for the stills already on the site
const sfManifest = JSON.parse(fs.readFileSync('resort/data/studio-five-assets.json', 'utf8'));
const bySrc = Object.fromEntries(sfManifest.map(a => [a.src, a]));
const srcset = src => { const m = bySrc[src]; if (!m) return null; return Object.fromEntries(Object.entries(m.files).map(([w, f]) => [w, 'resort/img/' + f])); };

const A = [];
const add = a => A.push(a);

// --- Studio Five 360 renders (seam-corrected copies in world/media/pano, originals untouched)
const PANO = {
  'out-mainpool': ['sf360-mainpool', 'pool', 'Main pool, 360°'], 'out-poolside': ['sf360-poolside', 'pool', 'Poolside, 360°'],
  'out-kiosk': ['sf360-kiosk', 'pool', 'Pool kiosk, 360°'], 'out-splashpad': ['sf360-splashpad', 'pool', 'Kids\' splash pad, 360°'],
  'toilets-showers': ['sf360-restrooms', 'pool', 'Pool restrooms and showers, 360°'], 'out-fountain': ['sf360-fountain', 'landscape', 'Fountain piazza, 360°'],
  'out-pergola': ['sf360-pergola', 'restaurant', 'Restaurant terrace, 360°'], 'out-lawnpaths': ['sf360-lawnpaths', 'landscape', 'Lawns and garden paths, 360°'],
  'out-balcony': ['sf360-balcony', 'rooms', 'Guest-room balcony, 360°'], 'room-1-corridor': ['sf360-room-corridor', 'rooms', 'Family room: entrance corridor, 360°'],
  'room-2-sofabeds': ['sf360-room-sofabeds', 'rooms', 'Family room: sofa-bed zone, 360°'], 'room-3-bedroom': ['sf360-room-bedroom', 'rooms', 'Family room: bedroom, 360°'],
  'room-4-bedroom-desk': ['sf360-room-desk', 'rooms', 'Family room: bedroom, desk side, 360°'], 'room-5-bathroom': ['sf360-room-bathroom', 'rooms', 'Family room: bathroom, 360°'],
};
for (const f of ls('assets/sf/360', /\.jpg$/)) {
  const base = path.basename(f, '.jpg'); const m = PANO[base]; if (!m) continue;
  const room = base.startsWith('room-') || base === 'out-balcony';
  add({ id: m[0], src: `world/media/pano/${base}.webp`, original: f, lo: `world/media/lo/${base}.webp`, w: 4096, h: 2048, kind: 'pano360', provenance: 'sf-360',
    time: 'day', area: m[1], room: room ? 'family' : undefined, title: m[2], source: room ? SF_ROOM.replace('Design Presentation', '360° views') : SF_VIEWS,
    approval: room ? APPROVAL.sfRoom : APPROVAL.sfResort, restrictions: RESTRICT.sf });
}

// --- Studio Five stills: day and dusk exteriors
const AREA_OF = { mainpool: 'pool', poolside: 'pool', kiosk: 'pool', splashpad: 'pool', fountain: 'landscape', pergola: 'restaurant', lawnpaths: 'landscape', balcony: 'rooms',
  'aerial-pools': 'pool', 'aerial-sea': 'site', 'kids-splash-pad': 'pool', 'lagoon-pool': 'pool', 'plaza-aerial': 'landscape', 'pool-courtyard': 'pool', 'pool-gardens': 'landscape', 'pools-overhead': 'pool', 'restaurant-pergola': 'restaurant', 'splash-pad-close': 'pool' };
for (const f of ls('assets/sf/day', /\.jpg$/)) {
  const n = path.basename(f, '.jpg');
  add({ id: 'sf-day-' + n, src: f, kind: 'still', provenance: 'sf-render', time: 'day', area: AREA_OF[n] || 'landscape', title: bySrc[f]?.label || human(n), srcset: srcset(f), source: SF_VIEWS, approval: APPROVAL.sfResort, restrictions: RESTRICT.sf });
}
for (const f of ls('assets/sf/ext', /\.jpg$/)) {
  const n = path.basename(f, '.jpg').replace(/^night-/, '');
  add({ id: 'sf-night-' + n, src: f, kind: 'still', provenance: 'sf-render', time: 'night', area: AREA_OF[n] || 'landscape', title: bySrc[f]?.label || human(n) + ' at dusk', srcset: srcset(f), source: SF_VIEWS, approval: APPROVAL.sfResort, restrictions: RESTRICT.sf });
}
// --- Studio Five interiors: room and bathroom renders, design references
for (const f of ls('assets/sf/int', /\.jpg$/)) {
  const n = path.basename(f, '.jpg');
  const ref = /^(ff-|m-|pal-)/.test(n);
  add({ id: 'sf-int-' + n, src: f, kind: ref ? 'reference' : 'still', provenance: ref ? 'sf-reference' : 'sf-render', time: ref ? undefined : 'day', area: 'rooms',
    room: /^std-/.test(n) ? 'standard' : ref ? undefined : 'family', title: bySrc[f]?.label || human(n), srcset: srcset(f), source: SF_ROOM, approval: APPROVAL.sfRoom, restrictions: RESTRICT.sf });
}
// --- Studio Five drawings
const PLAN = { plan1_masterplan: ['plan-masterplan', 'site', 'Master plan · Rev 01'], plan2_restaurant: ['plan-restaurant', 'restaurant', 'Restaurant and kitchen layout'], plan3_family: ['plan-family', 'rooms', 'Family room plan'],
  plan4_standard: ['plan-standard', 'rooms', 'Standard room plan'], plan5_accessible_family: ['plan-accessible-family', 'rooms', 'Accessible family room plan'], plan6_accessible_standard: ['plan-accessible-standard', 'rooms', 'Accessible standard room plan'], plan7_connecting: ['plan-connecting', 'rooms', 'Connecting standard rooms plan'] };
for (const f of ls('assets/sf/plan', /\.jpg$/)) {
  const m = PLAN[path.basename(f, '.jpg')]; if (!m) continue;
  add({ id: m[0], src: f, kind: 'plan', provenance: 'sf-plan', area: m[1], room: m[0].replace(/^plan-/, '').match(/^(family|standard|accessible-family|accessible-standard|connecting)$/)?.[0], title: m[2], srcset: srcset(f), source: SF_LAYOUTS, approval: APPROVAL.sfResort, restrictions: RESTRICT.sf });
}

// --- real photographs of the existing site
const SITE_AREA = n => (/staff/.test(n) ? 'staff' : /seaside|found|spa/.test(n) ? 'spa' : /pool/.test(n) ? 'pool' : /arrival/.test(n) ? 'site' : /room-block|block|rooms/.test(n) ? 'rooms' : 'site');
for (const f of ls('assets/before', /\.jpg$/)) { const n = path.basename(f, '.jpg').replace(/^\d\d-\d\d-/, ''); add({ id: 'site-' + n, src: f, kind: 'photo', provenance: 'site-photo', area: SITE_AREA(n), title: human(n), source: 'GCC site visit photographs · Aug 2026', approval: APPROVAL.site, restrictions: RESTRICT.site }); }
for (const f of ls('assets', /^now-.*\.jpg$/)) { const n = path.basename(f, '.jpg'); add({ id: 'site-' + n, src: f, kind: 'photo', provenance: 'site-photo', area: SITE_AREA(n), title: human(n.replace(/^now-/, '')), source: 'GCC site visit photographs · Aug 2026', approval: APPROVAL.site, restrictions: RESTRICT.site }); }
for (const f of ls('assets', /^dv-.*\.jpg$/)) { const n = path.basename(f, '.jpg'); add({ id: 'site-' + n, src: f, kind: 'photo', provenance: 'site-photo', area: SITE_AREA(n), title: human(n.replace(/^dv-/, '')), source: 'GCC site visit photographs · Aug 2026', approval: APPROVAL.site, restrictions: RESTRICT.site }); }
for (const f of ls('assets/site', /\.jpg$/)) { const n = path.basename(f, '.jpg'); add({ id: 'site-' + n, src: f, kind: 'photo', provenance: 'site-photo', area: SITE_AREA(n), title: human(n.replace(/^sv208-/, '')), source: 'GCC site visit photographs · Aug 2026', approval: APPROVAL.site, restrictions: RESTRICT.site }); }
add({ id: 'sat-layout', src: 'assets/gl-layout.jpg', kind: 'satellite', provenance: 'satellite', area: 'site', title: 'The resort from above, north up', source: 'Esri World Imagery', approval: APPROVAL.sat, restrictions: RESTRICT.sat });

// --- GCC concept images (photoreal concept tier only; the low-poly model outputs are not registered)
const GCC = { aerial: ['site', 'day', 'The resort from above'], 'roof-sunset': ['rooftop', 'sunset', 'Rooftop bar at sunset'], 'roof-island': ['rooftop', 'sunset', 'Rooftop bar: the island bar'], 'roof-barzone': ['rooftop', 'day', 'Rooftop bar: bar counter'],
  'roof-initial': ['rooftop', 'sunset', 'Rooftop bar: lounge'], 'room-arrival': ['rooms', 'day', 'Guest room'], 'room-types': ['rooms', 'day', 'Guest room, alternative'], 'room-window': ['rooms', 'day', 'Guest room: by the window'] };
for (const [n, [area, time, title]] of Object.entries(GCC)) {
  const f = `resort/img/gcc-${n}-1600.jpg`; if (!fs.existsSync(f)) continue;
  add({ id: 'gcc-' + n, src: f, kind: 'still', provenance: 'gcc-concept', time, area, title, srcset: { 800: `resort/img/gcc-${n}-800.jpg`, 1600: f }, source: 'GCC concept image', approval: APPROVAL.gcc, restrictions: RESTRICT.gcc });
}
add({ id: 'gcc-rooftop-wide', src: 'assets/gcc-rooftop-pano.jpg', kind: 'wide', provenance: 'gcc-concept', time: 'sunset', area: 'rooftop', title: 'Rooftop bar: wide concept view', source: 'GCC concept image', approval: APPROVAL.gcc, restrictions: RESTRICT.gcc + ' A wide concept view, not a 360° capture.' });
add({ id: 'gcc-room-wide', src: 'assets/gcc-room-pano.jpg', kind: 'wide', provenance: 'gcc-concept', time: 'day', area: 'rooms', title: 'Guest room: wide concept view', source: 'GCC concept image', approval: APPROVAL.gcc, restrictions: RESTRICT.gcc + ' A wide concept view, not a 360° capture.' });
for (const f of ls('lite/assets/cv', /\.jpg$/)) { const n = path.basename(f, '.jpg'); const area = { balcony: 'rooms', bath: 'rooms', bedroom: 'rooms', piazza: 'landscape', pool: 'pool', restaurant: 'restaurant' }[n] || 'site'; add({ id: 'gcc-cv-' + n, src: f, kind: 'still', provenance: 'gcc-concept', area, title: 'Concept view: ' + n, source: 'GCC concept image', approval: APPROVAL.gcc, restrictions: RESTRICT.gcc }); }
for (const f of ls('assets/plan2d', /\.jpg$/)) { const n = path.basename(f, '.jpg'); add({ id: 'gcc-plan2d-' + n, src: f, kind: 'plan', provenance: 'gcc-schematic', area: 'rooms', room: n, title: human(n) + ' room: GCC schematic plan', source: 'GCC schematic, drawn from the room design Rev 04 / layouts Rev 01', approval: APPROVAL.gccSch, restrictions: RESTRICT.gccSch }); }

// sizes
const sz = sizes(A.filter(a => !a.w).map(a => a.src));
for (const a of A) { if (!a.w) { const s = sz[a.src]; if (s) { a.w = s[0]; a.h = s[1]; } } a.thumb = `world/media/thumb/${a.id}.webp`; for (const k of Object.keys(a)) if (a[k] === undefined || a[k] === null) delete a[k]; }
const ids = new Set(); for (const a of A) { if (ids.has(a.id)) throw new Error('duplicate asset id ' + a.id); ids.add(a.id); if (!fs.existsSync(a.src)) throw new Error('missing file ' + a.src); }

fs.mkdirSync('world/data/assets', { recursive: true });
fs.writeFileSync('world/data/assets/_base.json', JSON.stringify({ note: 'Generated by tools/build-world-assets.js. Do not edit by hand; refine in world/data/assets/<area>.json.', assets: Object.fromEntries(A.map(a => [a.id, a])) }, null, 1));
const by = {}; for (const a of A) by[a.provenance] = (by[a.provenance] || 0) + 1;
console.log(A.length, 'assets registered', by);
