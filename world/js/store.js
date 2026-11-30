// Data loading, indexes, relationships, project day. Missing files resolve to empty structures.
const ROOT = window.WORLD_ROOT || '../';
const J = async (u, d) => { try { const r = await fetch(u); if (!r.ok) throw 0; return await r.json(); } catch (e) { return d; } };

export const store = {
  root: ROOT,
  src: p => (p && /^(https?:|data:)/.test(p)) ? p : ROOT + p,
  world: {}, project: {}, areas: new Map(), scenes: new Map(), assets: new Map(), drawings: new Map(),
  rooms: {}, tech: {}, journey: {}, tours: {}, thumbsIndex: new Set(),
  visited: new Set(),

  async load() {
    const D = 'data/';
    const [world, project, rooms, tech, journey, tours, thumbs] = await Promise.all([
      J(D + 'world.json', {}), J(D + 'project.json', {}), J(D + 'rooms.json', {}), J(D + 'tech.json', {}),
      J(D + 'journey.json', {}), J(D + 'tours.json', {}), J('thumbs/index.json', [])]);
    Object.assign(this, { world, project, rooms, tech, journey, tours });
    this.thumbsIndex = new Set(thumbs);
    const addAssets = o => { for (const [id, a] of Object.entries(o || {})) if (!this.assets.has(id)) this.assets.set(id, { ...a, id }); };
    [world, rooms, tech, journey].forEach(o => addAssets(o.assets));
    (world.drawings || []).forEach(d => this.drawings.set(d.id, d));
    const files = await Promise.all((world.areas || []).map(id => J(D + `areas/${id}.json`, null)));
    (world.areas || []).forEach((id, i) => {
      const a = files[i]; if (!a) return;
      this.areas.set(id, a);
      addAssets(a.assets);
      (a.scenes || []).forEach(s => this.scenes.set(s.id, { ...s, areaId: id }));
      (a.drawings || []).forEach(d => this.drawings.set(d.id, { ...d, areaId: id }));
    });
    try { this.visited = new Set(JSON.parse(localStorage.getItem('jgm-visited') || '[]')); } catch (e) { }
  },

  asset(id) { return this.assets.get(id) || null; },
  label(a) {
    a = typeof a === 'string' ? this.asset(a) : a; if (!a) return '';
    if (a.state === 'existing') return 'Existing · site photo';
    if (a.state === 'concept') return 'GCC concept · for discussion';
    const s5 = /studio five/i.test(a.source || '');
    if (a.type === 'pano360') return s5 ? 'Proposed 360° · Studio Five' : 'Proposed 360°';
    if (a.type === 'plan' || a.type === 'drawing') return s5 ? 'Drawing · Studio Five' : 'Drawing';
    return s5 ? 'Proposed render · Studio Five' : 'Proposed render';
  },
  thumb(a) {
    a = typeof a === 'string' ? this.asset(a) : a; if (!a) return '';
    return this.thumbsIndex.has(a.id) ? `${ROOT}world/thumbs/${a.id}.jpg` : this.src(a.src);
  },
  markVisited(id) {
    if (this.visited.has(id)) return; this.visited.add(id);
    try { localStorage.setItem('jgm-visited', JSON.stringify([...this.visited])); } catch (e) { }
  },
  areaVisited(areaId) {
    const a = this.areas.get(areaId); const sc = (a && a.scenes) || [];
    return sc.length ? sc.filter(s => this.visited.has(s.id)).length : 0;
  },

  // pick a scene view: explicit view id, else matching state, else default
  pickView(scene, want) {
    const vs = scene.views || [];
    return vs.find(v => v.id === want) || vs.find(v => v.state === want) || vs.find(v => v.id === scene.default) || vs[0] || null;
  },
  sceneUrl(id, want) { return `#/scene/${id}${want ? '?v=' + want : ''}`; },

  // register items related to an area by explicit links + keyword match
  related(areaId) {
    const a = this.areas.get(areaId), p = this.project || {};
    const out = { actions: [], rfis: [], moms: [], submittals: [], risks: [], decisions: [], issues: [] };
    if (!a) return out;
    const kw = (a.match || []).map(s => s.toLowerCase());
    const L = a.links || {};
    const reg = { actions: p.actions, rfis: p.rfi, moms: p.mom, submittals: p.submittals, risks: p.risks, decisions: p.decisions, issues: p.issues };
    const linkKey = { actions: 'actions', rfis: 'rfi', moms: 'mom', submittals: 'submittals', risks: 'risks', decisions: 'decisions', issues: 'issues' };
    for (const k of Object.keys(out)) {
      const items = reg[k] || [], ids = new Set(L[linkKey[k]] || []);
      out[k] = items.filter(i => ids.has(i.id) || (kw.length && kw.some(w => (i.search || '').includes(w))));
    }
    return out;
  },

  projectDay(d) {
    const meta = this.project.meta || {};
    const c = new Date((meta.commencement || '2026-10-18') + 'T00:00');
    const now = d ? new Date(d) : new Date(); now.setHours(0, 0, 0, 0);
    const day = Math.floor((now - c) / 864e5) + 1;
    const st = ((this.project.stages || {}).gcc || []);
    const iso = now.toISOString().slice(0, 10);
    const cur = st.find(s => s.start <= iso && s.end >= iso);
    const nxt = (this.project.milestones || []).filter(m => m.date && m.date >= iso).sort((a, b) => a.date.localeCompare(b.date))[0];
    return { day, dateISO: iso, stage: cur ? cur.name : null, stageRange: cur ? [cur.start, cur.end] : null, nextMilestone: nxt || null };
  }
};
