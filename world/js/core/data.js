// Data layer. Everything the experience shows comes from JSON under world/data (generated from the
// project record) or resort/data. Loaded lazily, cached, never mutated.
//
//   await data.load('areas')            -> world/data/areas.json
//   await data.load('scenes/pool')      -> world/data/scenes/pool.json
//   await data.scene('pool-main')       -> scene object (finds the right scenes file through the index)
//   data.asset('sf360-mainpool')        -> asset registry entry (after data.ready)
//   data.area('pool')                   -> area object (after data.ready)
//   data.entity('rfis:RFI-004')         -> record from project.json (after data.load('project'))
import { bus } from './bus.js';

const BASE = 'world/data/';
const SPECIAL = { calendar: 'resort/data/calendar.json', sfassets: 'resort/data/studio-five-assets.json' };
const cache = new Map();
const VERSION = '1';

async function fetchJson(url) {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + VERSION);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

let areasById = {}, assets = {}, sceneIndex = {}, project = null, graph = null, entityIndex = null;

export const data = {
  /** Load a data file by short name. Rejects only if the file is missing; callers that can live without it use loadOptional. */
  load(name) {
    if (!cache.has(name)) cache.set(name, fetchJson(SPECIAL[name] || `${BASE}${name}.json`).catch(e => { cache.delete(name); throw e; }));
    return cache.get(name);
  },
  async loadOptional(name, fallback = null) { try { return await this.load(name); } catch (e) { console.warn('[data] optional file missing:', name); return fallback; } },

  /** Called once at boot: areas + asset registry + scene index. */
  async init() {
    const [ar, as, idx] = await Promise.all([this.load('areas'), this.load('assets'), this.loadOptional('scenes/index', { scenes: {} })]);
    areasById = Object.fromEntries((ar.areas || []).map(a => [a.id, a]));
    assets = as.assets || {};
    sceneIndex = idx.scenes || {};
    bus.emit('data:ready');
    return this;
  },

  get areas() { return Object.values(areasById).sort((a, b) => (a.order ?? 99) - (b.order ?? 99)); },
  area: id => areasById[id] || null,
  asset: id => assets[id] || null,
  get assets() { return assets; },
  /** scene id -> {file, area, title, cover}; from world/data/scenes/index.json */
  sceneMeta: id => sceneIndex[id] || null,
  get sceneIndex() { return sceneIndex; },

  /** Full scene object, or null if unknown. */
  async scene(id) {
    const meta = sceneIndex[id];
    if (!meta) return null;
    const file = await this.loadOptional('scenes/' + meta.file, { scenes: [] });
    const sc = (file.scenes || []).find(s => s.id === id) || null;
    // bathrooms and showers: one combined experience. Studio Five and GCC views sit together under "Proposed design"; each image keeps its own honest label.
    if (sc && sc.mergeProposed && !sc._merged) { sc._merged = true; for (const v of sc.views || []) if (v.state === 'gcc') v.state = 'sf'; }
    return sc;
  },
  /** All scenes of an area, in order. */
  async scenesOf(areaId) {
    const files = [...new Set(Object.values(sceneIndex).filter(m => m.area === areaId).map(m => m.file))];
    const out = [];
    for (const f of files) { const j = await this.loadOptional('scenes/' + f, { scenes: [] }); out.push(...(j.scenes || []).filter(s => s.area === areaId)); }
    return out;
  },

  /** Project registers (project.json) and the relationship graph (graph.json). */
  async project() {
    if (!project) {
      [project, graph] = await Promise.all([this.load('project'), this.loadOptional('graph', { links: [], areas: {} })]);
      entityIndex = new Map();
      for (const [coll, rows] of Object.entries(project.collections || project)) {
        if (!Array.isArray(rows)) continue;
        for (const row of rows) if (row && row.id != null) entityIndex.set(`${coll}:${row.id}`, { ...row, _coll: coll, _ref: `${coll}:${row.id}` });
      }
    }
    return project;
  },
  /** Collection rows: await data.collection('rfis') */
  async collection(name) { const p = await this.project(); return (p.collections || p)[name] || []; },
  /** entity('rfis:RFI-004') -> row (with _coll, _ref) or null. Needs project() first. */
  entity: ref => entityIndex?.get(ref) || null,
  /** Refs related to a ref or to 'area:<id>': [{ref, rel}] */
  related(ref) {
    if (!graph) return [];
    const out = [];
    for (const [a, b, rel] of graph.links || []) { if (a === ref) out.push({ ref: b, rel: rel || '' }); else if (b === ref) out.push({ ref: a, rel: rel || '' }); }
    return out;
  },
  get graph() { return graph; },
};
