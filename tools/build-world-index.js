// Index + validation for the project world:  node tools/build-world-index.js   (repo root)
//
// Merges the per-area source files into what the browser loads, and refuses to pass content that
// would mislead a visitor:
//   world/data/areas/<id>.json     -> world/data/areas.json
//   world/data/assets/*.json       -> world/data/assets.json      (_base.json first, area files refine)
//   world/data/scenes/<area>.json  -> world/data/scenes/index.json (scene id -> file, area, title ...)
// Checks: files exist; a 360 label is only ever given to a real 2:1 panorama; a view's state
// agrees with what its image is (site photo = current, Studio Five = sf, GCC concept = gcc);
// hotspots use the right coordinates; every link (scene, asset, project record) resolves; no place
// is a dead end. Exit code 1 if anything is wrong (use --warn-only while authoring).
const fs = require('fs');
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const D = 'world/data';
const errors = [], warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { err(f, 'invalid JSON: ' + e.message); return null; } };
const list = (dir, skip = []) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json') && !skip.includes(f)).sort() : []);

const STATE_OF = { 'site-photo': 'current', 'site-360': 'current', satellite: 'current', 'sf-360': 'sf', 'sf-render': 'sf', 'sf-plan': 'sf', 'sf-reference': 'sf', 'gcc-concept': 'gcc', 'gcc-360': 'gcc', 'gcc-3d': 'gcc', 'gcc-model': 'gcc', 'gcc-schematic': 'gcc', 'gcc-diagram': 'gcc' };
const KINDS = ['pano360', 'still', 'photo', 'plan', 'satellite', 'wide', 'reference', 'diagram'];
const TIMES = ['day', 'sunset', 'night'];
const HOT = ['nav', 'info', 'look', 'data', 'plan', 'link', 'fx'];

/* ---------- assets ---------- */
const assets = {};
for (const f of ['_base.json', ...list(`${D}/assets`, ['_base.json'])]) {
  const j = readJson(`${D}/assets/${f}`); if (!j) continue;
  for (const [id, a] of Object.entries(j.assets || {})) {
    if (f !== '_base.json' && assets[id] && a.src && assets[id].src !== a.src) warn(`assets/${f}`, `${id}: src differs from the base registry (base kept unless you mean a different file)`);
    assets[id] = { ...(assets[id] || {}), ...a, id };
  }
}
for (const [id, a] of Object.entries(assets)) {
  const w = `asset ${id}`;
  if (!a.src) { err(w, 'no src'); continue; }
  if (!fs.existsSync(a.src)) err(w, `file not found: ${a.src}`);
  if (!STATE_OF[a.provenance]) err(w, `unknown provenance "${a.provenance}"`);
  if (!KINDS.includes(a.kind)) err(w, `unknown kind "${a.kind}"`);
  if (a.kind === 'pano360' && a.w && a.h && Math.abs(a.w / a.h - 2) > 0.02) err(w, `kind pano360 but the image is ${a.w}x${a.h} (not 2:1): this is not a 360° panorama`);
  if (a.kind === 'pano360' && !/(-360)$/.test(a.provenance)) err(w, `kind pano360 needs a 360 provenance (sf-360, site-360 or gcc-360), got ${a.provenance}`);
  if (/-360$/.test(a.provenance) && a.kind !== 'pano360') err(w, `provenance ${a.provenance} is only for real 2:1 panoramas`);
  if (a.kind !== 'pano360' && /360/.test(a.title || '')) err(w, `title says 360 but the image is not a panorama: "${a.title}"`);
  if (a.time && !TIMES.includes(a.time)) err(w, `unknown time "${a.time}"`);
  for (const k of ['lo', 'original']) if (a[k] && !fs.existsSync(a[k])) err(w, `${k} file not found: ${a[k]}`);
  for (const f of Object.values(a.srcset || {})) if (!fs.existsSync(f)) err(w, `srcset file not found: ${f}`);
  if (a.thumb && !fs.existsSync(a.thumb)) delete a.thumb; // thumbnails are optional until the media pipeline has run
  if (!a.source) warn(w, 'no source line');
}

/* ---------- areas ---------- */
const areas = [];
for (const f of list(`${D}/areas`)) { const j = readJson(`${D}/areas/${f}`); if (j) { if (j.id !== f.replace('.json', '')) err(`areas/${f}`, `id "${j.id}" must match the file name`); areas.push(j); } }
areas.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
const areaIds = new Set(areas.map(a => a.id));

/* ---------- scenes ---------- */
const scenes = {}; const sceneFiles = {};
for (const f of list(`${D}/scenes`, ['index.json'])) {
  const j = readJson(`${D}/scenes/${f}`); if (!j) continue;
  for (const s of j.scenes || []) {
    if (!s.id) { err(`scenes/${f}`, 'scene without id'); continue; }
    if (scenes[s.id]) err(`scenes/${f}`, `duplicate scene id ${s.id} (also in ${sceneFiles[s.id]})`);
    scenes[s.id] = s; sceneFiles[s.id] = f.replace('.json', '');
  }
}
let project = null; if (fs.existsSync(`${D}/project.json`)) project = readJson(`${D}/project.json`);
const entityRefs = new Set();
if (project) for (const [coll, rows] of Object.entries(project.collections || project)) if (Array.isArray(rows)) for (const r of rows) if (r && r.id != null) entityRefs.add(`${coll}:${r.id}`);
const refOk = ref => !project || entityRefs.has(ref) || /^area:/.test(ref) && areaIds.has(ref.slice(5));

for (const [id, s] of Object.entries(scenes)) {
  const w = `scene ${id}`;
  if (!areaIds.has(s.area)) err(w, `unknown area "${s.area}"`);
  if (!s.title) err(w, 'no title');
  if (!Array.isArray(s.views) || !s.views.length) { err(w, 'no views'); continue; }
  const viewIds = new Set();
  if (s.defaultView && !s.views.some(v => v.id === s.defaultView)) err(w, `defaultView "${s.defaultView}" is not one of its views`);
  for (const v of s.views) {
    const wv = `${w} view ${v.id}`;
    if (!v.id) err(w, 'view without id'); if (viewIds.has(v.id)) err(w, `duplicate view id ${v.id}`); viewIds.add(v.id);
    const a = assets[v.asset];
    if (!a) { err(wv, `unknown asset "${v.asset}"`); continue; }
    const st = STATE_OF[a.provenance];
    if (v.state !== st) err(wv, `state "${v.state}" does not agree with the image, which is ${a.provenance} (must be "${st}")`);
    if (v.time && !TIMES.includes(v.time)) err(wv, `unknown time "${v.time}"`);
    if (v.time && a.time && v.time !== a.time) err(wv, `time "${v.time}" but the image is registered as "${a.time}"`);
    const pano = a.kind === 'pano360';
    if (!pano && /360/.test([v.caption, v.label].filter(Boolean).join(' '))) err(wv, 'caption says 360 but the image is not a panorama');
    if (v.initial) { const ok = pano ? 'yaw' in v.initial : 'x' in v.initial; if (!ok) err(wv, `initial view must use ${pano ? 'yaw/pitch/fov' : 'x/y/zoom'}`); }
    const hs = new Set();
    for (const hsp of v.hotspots || []) {
      const wh = `${wv} hotspot ${hsp.id}`;
      if (!hsp.id) err(wv, 'hotspot without id'); if (hs.has(hsp.id)) err(wv, `duplicate hotspot id ${hsp.id}`); hs.add(hsp.id);
      if (!HOT.includes(hsp.type)) err(wh, `unknown type "${hsp.type}"`);
      if (pano ? !(typeof hsp.yaw === 'number' && typeof hsp.pitch === 'number') : !(typeof hsp.x === 'number' && typeof hsp.y === 'number')) err(wh, `needs ${pano ? 'yaw and pitch (degrees)' : 'x and y (percent)'}`);
      if (pano && (Math.abs(hsp.yaw) > 180 || Math.abs(hsp.pitch) > 90)) err(wh, 'yaw/pitch out of range');
      if (!pano && (hsp.x < 0 || hsp.x > 100 || hsp.y < 0 || hsp.y > 100)) err(wh, 'x/y must be 0..100');
      if (hsp.type === 'nav') {
        if (!scenes[hsp.to]) err(wh, `nav target scene "${hsp.to}" does not exist`);
        else if (hsp.toView && !scenes[hsp.to].views?.some(x => x.id === hsp.toView)) err(wh, `nav target view "${hsp.toView}" does not exist in ${hsp.to}`);
        if (!hsp.label) err(wh, 'nav hotspot needs a label');
      }
      if (hsp.type === 'info' && !(hsp.title && hsp.text)) err(wh, 'info hotspot needs title and text');
      if (hsp.type === 'look' && !hsp.label) err(wh, 'look hotspot needs a label');
      if (hsp.type === 'data' && !refOk(hsp.ref)) err(wh, `record "${hsp.ref}" not found in project.json`);
      if (hsp.type === 'plan' && !assets[hsp.asset]) err(wh, `plan asset "${hsp.asset}" not found`);
    }
  }
  for (const k of ['next', 'prev']) if (s[k] && !scenes[s[k]]) err(w, `${k} "${s[k]}" does not exist`);
  for (const r of s.links || []) if (!refOk(r)) warn(w, `linked record "${r}" not found in project.json`);
  for (const d of s.drawings || []) if (!assets[d.asset || d]) err(w, `drawing asset "${d.asset || d}" not found`);
  if (s.map && !(typeof s.map.x === 'number' && typeof s.map.y === 'number')) err(w, 'map needs x and y (percent)');
}
// no dead ends: from every scene a visitor must be able to move on (nav hotspot, next/prev, or siblings in the area rail)
for (const [id, s] of Object.entries(scenes)) {
  const siblings = Object.values(scenes).filter(x => x.area === s.area).length;
  const out = (s.views || []).some(v => (v.hotspots || []).some(hh => hh.type === 'nav')) || s.next || s.prev;
  if (!out && siblings < 2) warn(`scene ${id}`, 'no onward navigation (only the Master Plan return): add a nav hotspot or next/prev');
}
for (const a of areas) {
  const w = `area ${a.id}`;
  if (!a.name) err(w, 'no name');
  if (a.entry && !scenes[a.entry]) err(w, `entry scene "${a.entry}" does not exist`);
  if (!a.entry && !a.route) err(w, 'needs an entry scene or a route');
  if (a.cover && !assets[a.cover]) err(w, `cover asset "${a.cover}" not found`);
  for (const d of a.drawings || []) if (!assets[d]) err(w, `drawing asset "${d}" not found`);
  for (const [k, refs] of Object.entries(a.links || {})) for (const r of refs || []) if (!refOk(`${k}:${r}`) && !refOk(r)) warn(w, `linked record "${k}:${r}" not found in project.json`);
  if (a.map && a.map.pin && !(a.map.pin.x >= 0 && a.map.pin.x <= 100 && a.map.pin.y >= 0 && a.map.pin.y <= 100)) err(w, 'map pin must be 0..100 percent');
}

/* ---------- guided tours ---------- */
if (fs.existsSync(`${D}/tours.json`)) {
  const t = readJson(`${D}/tours.json`);
  for (const tour of t?.tours || []) {
    if (!tour.id || !tour.title) err('tours.json', 'tour without id or title');
    (tour.steps || []).forEach((st, i) => {
      const w = `tour ${tour.id} step ${i + 1}`;
      if (st.scene) { if (!scenes[st.scene]) err(w, `scene "${st.scene}" does not exist`); else if (st.view && !scenes[st.scene].views?.some(v => v.id === st.view)) err(w, `view "${st.view}" does not exist in ${st.scene}`); }
      else if (!st.route) err(w, 'needs a scene or a route');
      if (!st.caption) warn(w, 'no caption');
    });
  }
}

/* ---------- write ---------- */
const index = {};
for (const [id, s] of Object.entries(scenes)) {
  const dv = s.views?.find(v => v.id === s.defaultView) || s.views?.[0];
  index[id] = { file: sceneFiles[id], area: s.area, title: s.title, room: s.room, zone: s.zone, cover: dv?.asset, states: [...new Set((s.views || []).map(v => v.state))], map: s.map };
  for (const k of Object.keys(index[id])) if (index[id][k] === undefined) delete index[id][k];
}
if (!errors.length || process.argv.includes('--warn-only')) {
  fs.writeFileSync(`${D}/assets.json`, JSON.stringify({ assets }, null, 0));
  fs.writeFileSync(`${D}/areas.json`, JSON.stringify({ areas }, null, 1));
  fs.mkdirSync(`${D}/scenes`, { recursive: true });
  fs.writeFileSync(`${D}/scenes/index.json`, JSON.stringify({ scenes: index }, null, 0));
}
const used = new Set(Object.values(scenes).flatMap(s => (s.views || []).map(v => v.asset)));
console.log(`assets ${Object.keys(assets).length} (${used.size} used in scenes) · areas ${areas.length} · scenes ${Object.keys(scenes).length} · views ${Object.values(scenes).reduce((n, s) => n + (s.views?.length || 0), 0)} · hotspots ${Object.values(scenes).reduce((n, s) => n + (s.views || []).reduce((m, v) => m + (v.hotspots?.length || 0), 0), 0)}`);
if (warnings.length) console.log(`\n${warnings.length} warning(s):\n  ` + warnings.join('\n  '));
if (errors.length) { console.error(`\n${errors.length} ERROR(S):\n  ` + errors.join('\n  ')); if (!process.argv.includes('--warn-only')) process.exit(1); }
else console.log('\nOK: the world data is consistent.');
