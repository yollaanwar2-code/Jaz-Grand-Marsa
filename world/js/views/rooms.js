// Guest Rooms · the Room Explorer. The 208 keys of Zone B as an architectural way of choosing a room
// and stepping into it: the room types side by side (keys, image, what makes each different, the mix
// drawn to scale), then each type as four sheets that share one header:
//   Experience  the room walked as a sequence of zones, 360° where Studio Five made one, plan in hand
//   Plan        the Studio Five layout with its viewpoints and the details drawn on it
//   Details     facts, sheets, mock-up status and the records behind the room
//   Design      the finish options seen side by side, the palette, the drawings
//
// Routes: #/rooms                                  the chooser
//         #/rooms/<type>[/<tab>]                   tab = experience (default) | plan | details | design
//         #/rooms/<type>?scene=<id>&v=<view>       a place in the room (shareable)
//         #/rooms/<type>/plan?at=<id>&pv=<view>    a viewpoint or a detail selected on the plan
// Data: areas/rooms.json (roomTypes, sheets), scenes/rooms.json (places with room and zone),
//       drawings.json (zones drawn on each plan, optional), design.json (detail crops, palette, optional),
//       project.json (records). Nothing here is typed by hand: labels of zones are vocabulary only.
import { h, set, icon, img, clamp, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { router } from '../core/router.js';
import { badge, credit, provenance } from '../core/labels.js';
import { fmtDate, fmtMoney, statusTone, today, dayDiff, phaseOf, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityRow, entityTitle, entityStatus, collectionLabel, collectionPlural } from '../core/entity.js';
import { renderBlocks } from '../core/blocks.js';
import { createStage, pickSrc } from '../engine/stage.js';
import { createPlanView } from '../engine/flat.js';

const TABS = [['experience', 'Experience'], ['plan', 'Plan'], ['details', 'Details'], ['design', 'Design']];
/* The room as a sequence. Labels are vocabulary; whether a zone has a place comes from the scene files. */
const ZONES = [
  { id: 'entrance', label: 'Entrance', subs: [{ id: 'wardrobe', label: 'Wardrobe', optional: true }] },
  { id: 'sofabeds', label: 'Sofa beds', drawn: 'sofa' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'desk', label: 'Desk' },
  { id: 'bathroom', label: 'Bathroom', subs: [{ id: 'vanity', label: 'Vanity' }, { id: 'shower', label: 'Shower' }, { id: 'wc', label: 'WC' }] },
  { id: 'terrace', label: 'Terrace' },
];
const ZONE_LABEL = Object.fromEntries([...ZONES.flatMap(z => [[z.id, z.label], ...(z.subs || []).map(s => [s.id, s.label])]), ['plan', 'Plan']]);
const MAIN_OF = Object.fromEntries(ZONES.flatMap(z => [[z.id, z.id], ...(z.subs || []).map(s => [s.id, z.id])]));
const BATH = new Set(['bathroom', 'vanity', 'shower', 'wc']);
/* zone of the sequence -> zone ids drawn on the plans (world/data/drawings.json) */
const DRAWN = { entrance: ['entrance', 'entrance-a'], sofabeds: ['sofa'], bedroom: ['bedroom', 'bedroom-a'], bathroom: ['bath', 'bath-a'], terrace: ['terrace', 'terrace-a'] };
const MAP_ASSET = { zoneb: 'plan-masterplan', site: 'sat-layout' };
const REC_ORDER = ['zones', 'decisions', 'rfis', 'submittals', 'clientActions', 'actions', 'forwardingCheck', 'risks', 'issues', 'estimatePackages', 'costLines', 'boqTracker', 'programmeMilestones', 'programmePhases', 'meetings', 'transmittals', 'documents', 'sfDocuments', 'closedActions', 'trackRecord'];
const SVGNS = 'http://www.w3.org/2000/svg';
const phone = () => matchMedia('(max-width: 820px)').matches;

/* ---------- small vocabulary ---------- */
const na = (t = DATA_REQUIRED) => h('span.na', t);
const src = t => (t ? h('p.src', t) : null);
const pad = n => String(n).padStart(2, '0');
const val = v => (v == null || v === '' ? na() : v === NOT_AVAILABLE ? na(NOT_AVAILABLE) : String(v));
const svg = (tag, attrs = {}) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function srcsetOf(a) {
  const s = Object.entries(a?.srcset || {}).map(([w, f]) => `${f} ${w}w`);
  if (s.length && a.w && !Object.keys(a.srcset).includes(String(a.w))) s.push(`${a.src} ${a.w}w`);
  return s.join(', ');
}
/** A registry image at a sensible size (responsive when the registry has a srcset). */
function picture(a, { width = 900, sizes = '100vw', alt } = {}) {
  if (!a) return h('div.img-missing', { role: 'img', 'aria-label': NOT_AVAILABLE }, h('span', NOT_AVAILABLE));
  const ss = srcsetOf(a);
  return img(pickSrc(a, width), alt ?? a.title ?? '', ss ? { srcset: ss, sizes } : {});
}
const lightBadge = a => { const b = badge(a, { compact: true }); b.classList.add('prov--light'); return b; };
function inside(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const polysOf = z => [z.polygon, ...(z.polygons || [])].filter(Boolean);
function bbox(polys) {
  let x0 = 100, y0 = 100, x1 = 0, y1 = 0;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
/** Days between a date and today, in words (computed in the browser, never stored). */
function relDays(isoDate) {
  if (!isoDate) return '';
  const n = dayDiff(isoDate, today());
  return n === 0 ? 'Today' : n > 0 ? `In ${plural(n, 'day', 'days')}` : `${plural(-n, 'day', 'days')} ago`;
}

export default {
  id: 'rooms', css: ['world/css/stage.css', 'world/css/rooms.css'], theme: 'light', immersive: true,
  title: r => {
    const t = (data.area('rooms')?.roomTypes || []).find(x => x.id === r?.params?.type);
    if (!t) return 'Guest Rooms';
    const tab = TABS.find(([id]) => id === r?.params?.tab);
    const place = (!tab || tab[0] === 'experience') && r?.query?.scene ? data.sceneMeta(r.query.scene)?.title : null;
    return [place || (tab && tab[0] !== 'experience' ? tab[1] : null), t.name, 'Guest Rooms'].filter(Boolean).join(' · ');
  },

  async mount(root, route, app) {
    const area = data.area('rooms');
    const types = (area?.roomTypes || []).filter(t => t && t.id);
    const [scenes, drawings, design] = await Promise.all([
      data.scenesOf('rooms').catch(e => { console.warn('[rooms] scenes', e); return []; }),
      data.loadOptional('drawings', null),
      data.loadOptional('design', null),
      data.project().catch(e => { console.warn('[rooms] project data', e); return null; }),
    ]);
    const byId = new Map(scenes.map(s => [s.id, s]));
    const typeById = id => types.find(t => t.id === id) || null;
    const sheetsById = new Map((area?.sheets || []).map(s => [s.id, s]));
    for (const s of scenes) for (const sh of s.sheets || []) if (sh?.id && !sheetsById.has(sh.id)) sheetsById.set(sh.id, sh);
    const drawingOf = assetId => drawings?.drawings?.[assetId] || null;

    const wrap = h('div.rm');
    const body = h('div.rm-body');
    const bar = h('header.rm-bar', { hidden: true });
    wrap.append(body, bar);
    root.append(wrap);

    const cur = { type: null, tab: null };
    let ctl = null;

    /* ---------- the places of a room type, and the room as a sequence of zones ---------- */
    function placesOf(t) {
      const order = (t.scenes || []).filter(id => byId.get(id)?.room === t.id);
      const rest = scenes.filter(s => s.room === t.id && !order.includes(s.id)).map(s => s.id);
      return [...order, ...rest].map(id => byId.get(id));
    }
    const coverAsset = id => data.asset(data.sceneMeta(id)?.cover);
    // a true 360 only: a limited concept panorama (asset.limits.yawExtent) is not counted or tagged as 360°
    const isPanoPlace = id => { const a = coverAsset(id); return a?.kind === 'pano360' && !a?.limits?.yawExtent; };

    function zoneModel(t) {
      const ps = placesOf(t).filter(s => s.zone && s.zone !== 'plan');
      const own = {};
      for (const s of ps) (own[s.zone] ||= []).push(s.id);
      // places of another room type that this type's own places lead to, for zones it has no place of
      // (e.g. the standard bathroom, drawn the same as the family one and shown with its renders)
      const shared = {};
      for (const s of placesOf(t)) for (const v of s.views || []) for (const hs of v.hotspots || []) {
        if (hs.type !== 'nav' || !hs.to) continue;
        const m = data.sceneMeta(hs.to);
        if (!m || m.area !== 'rooms' || m.room === t.id || !m.zone || own[m.zone]) continue;
        if (!(shared[m.zone] ||= []).includes(hs.to)) shared[m.zone].push(hs.to);
      }
      const drawn = new Set((drawingOf(t.plan)?.zones || []).map(z => z.id));
      const has = id => !!(own[id] || shared[id]);
      const mk = z => ({ id: z.id, label: z.label, own: own[z.id] || [], shared: shared[z.id] || [] });
      const out = [];
      for (const z of ZONES) {
        if (z.drawn && !has(z.id) && !drawn.has(z.drawn)) continue;   // a zone this room does not have
        out.push({ ...mk(z), subs: (z.subs || []).filter(s => !s.optional || has(s.id)).map(mk) });
      }
      return out;
    }
    const targetOf = z => z.own[0] || z.shared[0] || (z.subs || []).map(s => s.own[0] || s.shared[0]).find(Boolean) || null;
    /** Which room type a place belongs to in the explorer: a shared place stays with the type that borrows it. */
    function typeFor(sceneId, t) {
      const m = data.sceneMeta(sceneId);
      if (!m || m.area !== 'rooms' || !m.room || m.room === t.id || !typeById(m.room)) return t.id;
      const flat = zoneModel(t).flatMap(z => [z, ...(z.subs || [])]);
      const z = flat.find(x => x.id === m.zone);
      return z && !z.own.length && z.shared.includes(sceneId) ? t.id : m.room;
    }
    function coverOf(t) {
      const ok = a => a && a.kind === 'still' && provenance(a).state === 'sf';
      const ac = data.asset(area?.cover);
      if (ok(ac) && ac.room === t.id) return ac;
      const ps = placesOf(t);
      for (const zone of ['bedroom', null]) for (const s of ps) { if (zone && s.zone !== zone) continue; const a = coverAsset(s.id); if (ok(a)) return a; }
      return null;
    }
    /** Where a still or a view is seen in the room: {scene, view} of the first place that shows the asset. */
    function whereShown(assetId) {
      for (const s of scenes) for (const v of s.views || []) if (v.asset === assetId) return { scene: s, view: v };
      return null;
    }
    const tabPath = (tid, tab) => (tab && tab !== 'experience' ? `rooms/${tid}/${tab}` : `rooms/${tid}`);
    const xpHref = (tid, sceneId, viewId) => app.href(`rooms/${tid}`, sceneId ? { scene: sceneId, v: viewId || null } : null);

    /* ---------- chrome: breadcrumb and the shared header of a room type ---------- */
    function crumbs(last) {
      const t = cur.type;
      if (!t) return app.setCrumbs([{ label: area?.name || 'Guest Rooms' }]);
      app.setCrumbs([{ label: area.name, href: app.href('rooms') }, { label: t.name, href: app.href(`rooms/${t.id}`) }, { label: last }]);
    }
    function drawBar() {
      const t = cur.type, tab = cur.tab;
      set(bar, h('div.rm-bar-in',
        h('nav.rm-types', { 'aria-label': 'Room types' }, types.map(x => h('a', { href: app.href(tabPath(x.id, tab)), 'aria-current': x.id === t.id ? 'page' : null },
          h('span', x.short || x.name), x.keys != null ? h('small', String(x.keys)) : null))),
        h('label.rm-pick', h('span.rm-pick-k', 'Room'),
          h('select', { 'aria-label': 'Room type', onchange: e => router.go(tabPath(e.target.value, tab)) },
            types.map(x => { const k = x.keys != null ? ` · ${plural(x.keys, 'key', 'keys')}` : ''; const full = x.name + k;
              return h('option', { value: x.id, selected: x.id === t.id }, full.length > 25 && x.short ? x.short + k : full); }))),
        h('nav.rm-tabs', { 'aria-label': `${t.name}: views` }, TABS.map(([id, label]) => h('a', { href: app.href(tabPath(t.id, id)), 'aria-current': id === tab ? 'page' : null }, label)))));
      bar.hidden = false;
    }
    function missing(msg, withTypes = false) {
      try { ctl?.destroy(); } catch (e) { /* ignore */ }
      ctl = null; cur.type = null; cur.tab = null; bar.hidden = true;
      wrap.dataset.mode = 'chooser'; wrap.dataset.tab = 'chooser'; wrap.classList.remove('rm--light'); app.setTheme('light');
      app.setCrumbs([{ label: area?.name || 'Guest Rooms', href: app.href('rooms') }, { label: 'Not available' }]);
      set(body, h('div.rm-page', h('section.page-msg', h('span.kicker', NOT_AVAILABLE), h('h1', 'This room is not in the project world'), h('p', msg),
        withTypes && types.length ? h('div.chips', types.map(t => h('a.chip', { href: app.href(`rooms/${t.id}`) }, t.name))) : null,
        h('div.chips', h('a.btn.btn--sm', { href: app.href('rooms') }, 'All room types'), h('a.btn.btn--sm.btn--quiet', { href: app.href('map') }, 'Back to the Master Plan')))));
    }

    /* ---------- routing inside the view ---------- */
    async function show({ params, query }) {
      if (!area || !types.length) return missing('The guest rooms are not in the project data yet.');
      const t = params.type ? typeById(params.type) : null;
      if (params.type && !t) return missing(`There is no room type called “${params.type}”.`, true);
      const tab = t ? (TABS.some(([id]) => id === (params.tab || 'experience')) ? (params.tab || 'experience') : null) : null;
      if (t && !tab) { router.go(`rooms/${t.id}`, null, { replace: true }); return; }
      if (ctl && cur.type === t && cur.tab === tab && ctl.update) { await ctl.update(query); return; }
      if (ctl && t && cur.tab === 'experience' && tab === 'experience' && ctl.retype) { cur.type = t; drawBar(); await ctl.retype(t, query); return; }
      try { ctl?.destroy(); } catch (e) { console.error('[rooms] destroy', e); }
      ctl = null; cur.type = t; cur.tab = tab;
      wrap.dataset.mode = t ? 'type' : 'chooser'; wrap.dataset.tab = tab || 'chooser';
      app.setTheme(tab === 'experience' ? 'dark' : 'light');
      if (t) drawBar(); else { set(bar); bar.hidden = true; }
      set(body);
      ctl = !t ? chooser() : tab === 'experience' ? experience(t, query) : tab === 'plan' ? planTab(t, query) : tab === 'details' ? details(t) : designTab(t);
      if (ctl?.ready) await ctl.ready;
    }

    /* =====================================================================================
       #/rooms : the room types as an editorial chooser
       ===================================================================================== */
    function roomMix() {
      const sh = sheetsById.get('room-mix');
      const tb = (sh?.blocks || []).find(b => b.type === 'table' && (b.head || []).includes('Keys') && (b.head || []).includes('Room type'));
      const txt = c => String((c && typeof c === 'object' ? c.text : c) ?? '');
      if (tb) {
        const iT = tb.head.indexOf('Room type'), iB = tb.head.indexOf('Bed'), iK = tb.head.indexOf('Keys');
        const rows = (tb.rows || []).map(r => {
          const name = txt(r[iT]), t = types.find(x => x.name === name);
          return { name, bed: iB >= 0 ? txt(r[iB]) : '', keys: Number(txt(r[iK])), type: t?.id || null };
        }).filter(r => r.name && !/^total$/i.test(r.name) && Number.isFinite(r.keys) && r.keys > 0);
        if (rows.length) return { rows, src: tb.src || '' };
      }
      const rows = types.filter(t => typeof t.keys === 'number' && !t.id.startsWith('accessible')).map(t => ({ name: t.name, bed: '', keys: t.keys, type: t.id }));
      return { rows, src: rows.map(r => typeById(r.type)?.src).filter(Boolean)[0] || '' };
    }
    function mark360() { return h('span.rm-360', { title: 'Studio Five 360° views of this room' }, '360°'); }

    function chooser() {
      crumbs(); app.setAudioZone('room');
      const page = h('div.rm-page.rm-ch', { tabindex: '-1' });
      const mix = roomMix();
      const total = mix.rows.reduce((s, r) => s + r.keys, 0);
      const inMix = new Set(mix.rows.map(r => r.type).filter(Boolean));
      const others = types.filter(t => !inMix.has(t.id));
      const withImage = types.filter(t => coverOf(t)), planOnly = types.filter(t => !coverOf(t));
      const num = new Map(types.map((t, i) => [t.id, pad(i + 1)]));
      const st = area.status || {};

      const head = h('header.rm-ch-head.wrap',
        h('div.rm-ch-head-a', h('span.kicker', area.kicker || ''), h('h1.h1', area.name), h('p.lead', area.summary || '')),
        h('aside.rm-ch-now', h('span.kicker', 'Where it stands'),
          st.stage ? h('p', h('span.status.wrap-ok.status--' + statusTone(st.stage), st.stage)) : null,
          st.text ? h('p.rm-ch-now-t', st.text) : na(),
          st.src ? h('p.src', st.src + (st.asOf ? ` · as of ${fmtDate(st.asOf)}` : '')) : null,
          h('button.more', { type: 'button', onclick: () => app.openEntity('area:rooms') }, 'Project control')));

      const mixEl = h('section.rm-mix.wrap', { 'aria-labelledby': 'rm-mix-h' },
        h('div.rm-mix-head', h('h2.kicker#rm-mix-h', 'The mix of keys'), h('p', h('b.num', String(total)), h('span', 'keys, drawn to scale'))),
        h('div.rm-mix-bar', { role: 'img', 'aria-label': `${mix.rows.map(r => `${r.keys} ${r.name.toLowerCase()}${r.bed ? ', ' + r.bed.toLowerCase() : ''}`).join('; ')}. ${total} keys in all.` },
          mix.rows.map((r, i) => h(r.type ? 'a' : 'span', { class: 'rm-seg rm-seg--' + i, href: r.type ? app.href(`rooms/${r.type}`) : null, style: { flexGrow: r.keys }, tabindex: '-1', 'aria-hidden': 'true' }))),
        h('ol.rm-mix-legend', mix.rows.map((r, i) => h('li', { style: { flexGrow: r.keys } },
          h(r.type ? 'a' : 'span', { href: r.type ? app.href(`rooms/${r.type}`) : null },
            h('i.rm-sw', { class: 'rm-seg--' + i }), h('b.num', String(r.keys)), h('span', r.name, r.bed ? h('small', r.bed) : null))))),
        others.length ? h('ul.rm-mix-also', others.map(t => h('li',
          h('a', { href: app.href(`rooms/${t.id}`) }, t.name), t.keys != null ? h('b.num', String(t.keys)) : na(),
          t.keysNote ? h('span', t.keysNote) : null))) : null,
        src(mix.src));

      const typesEl = h('section.rm-ch-types', { 'aria-label': 'Room types' }, withImage.map((t, i) => typeRow(t, num.get(t.id), i)));
      const plansEl = planOnly.length ? h('section.rm-ch-plans.wrap', { 'aria-labelledby': 'rm-plans-h' },
        h('header.rm-sec-head', h('h2.kicker#rm-plans-h', 'Drawn on plan'), h('p', 'Studio Five has drawn these rooms on plan; renders and 360° views are not available yet.')),
        h('div.rm-ch-grid', planOnly.map(t => planCard(t, num.get(t.id))))) : null;
      const reqEl = (area.dataRequired || []).length ? h('section.rm-ch-req.wrap', h('header.rm-sec-head', h('h2.kicker', 'Not on record yet'), h('p', 'Facts the guest rooms still need from the project parties.')),
        h('ul.rm-req', area.dataRequired.map(x => h('li', x)))) : null;
      const foot = h('footer.rm-ch-foot.wrap',
        h('a.tile', { href: app.href('map', { area: 'rooms' }) }, h('span.kicker', 'Master Plan'), h('b', 'Where the room blocks are'), h('p', 'Zone B on the Studio Five master plan.')),
        h('a.tile', { href: app.href('drawings') }, h('span.kicker', 'Drawings'), h('b', 'The room layouts'), h('p', 'Every plan of the set, with its zones and item tags.')),
        h('a.tile', { href: app.href('design') }, h('span.kicker', 'Design · Studio Five'), h('b', 'The proposed design'), h('p', 'Presentations, schemes and the palette, as submitted.')));
      set(page, head, mixEl, typesEl, plansEl, reqEl, foot);
      body.append(page);
      requestAnimationFrame(() => page.focus({ preventScroll: true }));
      return { update() {}, destroy() {} };
    }
    function typeHead(t, n, level = 'h2') {
      return [h('span.rm-n', n), h(level + '.rm-ch-name', t.name),
        h('p.rm-keys', t.keys != null ? [h('b.num', String(t.keys)), h('span', t.keys === 1 ? 'key' : 'keys')] : [na(), h('span', 'number of keys')])];
    }
    function typeActs(t) {
      return h('div.rm-ch-act',
        h('a.btn.btn--solid', { href: app.href(`rooms/${t.id}`) }, 'Enter', icon('arrow', 15)),
        t.has360 ? mark360() : null,
        h('a.more', { href: app.href(`rooms/${t.id}/plan`) }, 'Plan'),
        h('a.more', { href: app.href(`rooms/${t.id}/details`) }, 'Details'));
    }
    function typeRow(t, n, i) {
      const a = coverOf(t);
      return h('article.rm-ch-row', { class: i % 2 ? 'rm-ch-row--alt' : '' },
        h('a.rm-ch-fig', { href: app.href(`rooms/${t.id}`), 'aria-label': `Enter the ${t.name.toLowerCase()}` },
          picture(a, { width: 1200, sizes: '(min-width: 1000px) 60vw, 100vw' }), badge(a, { compact: true })),
        h('div.rm-ch-txt',
          ...typeHead(t, n),
          t.keysNote ? h('p.rm-ch-note', t.keysNote) : null, src(t.src),
          h('p.rm-ch-sum', t.summary || ''),
          t.orientation?.text ? h('div.rm-ch-or', h('span.kicker', 'Orientation and views'), h('p', t.orientation.text), src(t.orientation.src)) : null,
          typeActs(t)));
    }
    function planCard(t, n) {
      const a = data.asset(t.plan), dr = drawingOf(t.plan);
      return h('article.rm-ch-card',
        h('a.rm-ch-sheet', { href: app.href(`rooms/${t.id}`), 'aria-label': `Enter the ${t.name.toLowerCase()}` },
          h('div.rm-ch-sheet-img', a ? img(pickSrc(a, 900), a.title) : h('div.img-missing', h('span', NOT_AVAILABLE)), a ? lightBadge(a) : null),
          h('div.rm-ch-sheet-tb', h('span', dr?.number ? `Sheet ${dr.number}` : (a?.title || '')), h('span', [dr?.rev, dr?.date ? fmtDate(dr.date) : null].filter(Boolean).join(' · ')))),
        h('div.rm-ch-txt.rm-ch-txt--card',
          ...typeHead(t, n, 'h3'),
          t.keysNote ? h('p.rm-ch-note', t.keysNote) : null,
          h('p.rm-ch-sum', t.summary || ''),
          t.orientation?.text ? h('div.rm-ch-or', h('span.kicker', 'Orientation and views'), h('p', t.orientation.text), src(t.orientation.src)) : null,
          typeActs(t)));
    }

    /* =====================================================================================
       Experience: the stage, the room as a sequence of zones, the plan in hand
       ===================================================================================== */
    function experience(t0, query0) {
      let t = t0;
      crumbs('Experience');
      const xp = h('div.rm-xp');
      const stageBox = h('div.rm-xp-stage');
      const titleEl = h('div.rm-xp-title');
      const zonesEl = h('nav.rm-zones', { 'aria-label': 'The room in sequence' });
      const side = h('div.rm-xp-side', titleEl, zonesEl);
      const inset = h('div.rm-inset', { hidden: true });
      xp.append(stageBox, h('div.rm-xp-shade'), side, inset);
      body.append(xp);
      let pendingFrom = null, walkNext = false, selfView = false, offViewer = null, insetOpen = !phone() && innerHeight > 500;

      const stage = createStage(stageBox, app, {
        hud: { title: false, minimap: false },
        tools: [{ label: 'Project control', icon: 'graph', onClick: () => app.openEntity('area:rooms') }],
        railFilter: meta => meta.room === t.id && meta.zone !== 'plan',
        onNavigate: (id, viewId, hs) => navigate(id, { view: viewId, from: hs }),
        onView: (id, viewId) => { selfView = true; router.go(`rooms/${t.id}`, { scene: id, v: viewId }, { replace: true }); },
        onOpenPlan: assetId => {
          const owner = types.find(x => x.plan === assetId);
          if (!owner) return false;
          router.go(`rooms/${owner.id}/plan`, { at: stage.scene?.id });
          return true;
        },
      });
      stage.on('scene', sync); stage.on('view', sync);

      function navigate(id, { view = null, from = null } = {}) {
        const m = data.sceneMeta(id);
        if (!m) return app.toast('This place is not in the project world');
        if (m.area !== 'rooms') return router.go('scene/' + id, view ? { v: view } : null);
        const tid = typeFor(id, t);
        if (tid === t.id && stage.scene?.id === id && !view) return;
        pendingFrom = from; walkNext = true;
        router.go(`rooms/${tid}`, { scene: id, v: view });
      }
      const sceneFor = id => (id && data.sceneMeta(id)?.area === 'rooms' ? id : null);
      async function go(query) {
        const want = sceneFor(query.scene) || t.entry;
        // a place of another room type that this one does not borrow: show it with its own type
        const tid = typeFor(want, t);
        if (tid !== t.id) { router.go(`rooms/${tid}`, query, { replace: true }); return; }
        if (selfView) { selfView = false; if (stage.scene?.id === want) return; }
        if (stage.scene?.id === want && (!query.v || stage.view?.id === query.v)) { sync(); return; }
        const from = pendingFrom, walk = walkNext; pendingFrom = null; walkNext = false;
        const ok = await stage.open(want, { view: query.v || undefined, from, transition: from || walk ? 'walk' : undefined });
        if (!ok && !stage.scene) { set(titleEl, h('span.kicker', t.name), h('h1', NOT_AVAILABLE)); set(zonesEl); inset.hidden = true; }
      }

      function sync() {
        const sc = stage.scene, v = stage.view;
        if (!sc) return;
        const light = stage.el.classList.contains('is-light');
        xp.classList.toggle('is-light', light); wrap.classList.toggle('rm--light', light); app.setTheme(light ? 'light' : 'dark');
        xp.classList.toggle('has-rail', !!stage.el.querySelector('.stage-rail:not([hidden])'));
        drawTitle(sc, v); drawZones(sc); drawInset(sc);
        crumbs(sc.zone === 'plan' ? 'Experience · on plan' : (ZONE_LABEL[sc.zone] || sc.title));
        app.setAudioZone(sc.audio || (BATH.has(sc.zone) ? 'bathroom' : 'room'));
        document.title = `${sc.title} · ${t.name} · JAZ Grand Marsa`;
      }
      function drawTitle(sc, v) {
        const other = sc.room && sc.room !== t.id ? typeById(sc.room) : null;
        const note = other ? (t.facts || []).find(f => String(f.value || '').toLowerCase().includes(other.name.toLowerCase())) : null;
        set(titleEl,
          h('span.kicker', sc.kicker || t.name),
          h('h1', sc.title),
          // the place's summary describes its main view; another view says what its own image is
          (() => { const c = v?.caption || (!v || v.id === sc.defaultView ? sc.summary : data.asset(v.asset)?.title || sc.summary); return c ? h('p.rm-xp-sum', c) : null; })(),
          other ? h('p.rm-xp-shared', h('b', `${other.name} view`), note ? ` · ${note.value}` : '') : null);
        requestAnimationFrame(() => xp.style.setProperty('--rm-th', titleEl.offsetHeight + 'px'));
      }

      /* the zone strip */
      function drawnZonesFor(assetId) { return drawingOf(assetId)?.zones || []; }
      function drawZones(sc) {
        const onPlan = stage.viewer?.kind === 'plan' && stage.asset?.id === t.plan;
        const drawn = onPlan ? drawnZonesFor(t.plan) : [];
        const lookAt = zid => { const zs = drawn.filter(z => (DRAWN[zid] || []).includes(z.id)); return zs.length ? bbox(zs.flatMap(polysOf)) : null; };
        const curMain = MAIN_OF[sc.zone] || null;
        const model = zoneModel(t);
        const item = (z, isSub) => {
          const target = z.own[0] || z.shared[0] || (isSub ? null : targetOf(z));
          const look = !target ? lookAt(z.id) : null;
          const kind = target ? (z.own.length ? 'own' : z.shared.length ? 'shared' : (z.subs || []).some(s => s.own.length) ? 'own' : 'shared') : look ? 'plan' : 'none';
          const isCur = isSub ? sc.zone === z.id : curMain === z.id;
          const act = () => { if (target) navigate(target); else if (look) stage.lookAt({ x: look.x, y: look.y, zoom: clamp(Math.min(70 / Math.max(look.w, 1), 70 / Math.max(look.h, 1)), 1, 3) }, 900); };
          const meta = () => {
            if (kind === 'none') return na(NOT_AVAILABLE);
            if (kind === 'plan') return h('span.rm-z-m', 'On the plan');
            if (kind === 'shared') { const r = typeById(data.sceneMeta(z.shared[0] || target)?.room); return h('span.rm-z-m', r ? `${r.short || r.name} view` : 'Shared view'); }
            const ids = z.own.length ? z.own : [target];
            const pano = ids.some(isPanoPlace);
            return h('span.rm-z-m', ids.length > 1 ? `${ids.length} views${pano ? ' · 360°' : ''}` : pano ? '360°' : '1 view');
          };
          return { z, target, look, kind, isCur, act, meta };
        };
        const items = model.map(z => ({ main: item(z, false), subs: (z.subs || []).map(s => item(s, true)) }));
        set(zonesEl,
          h('div.rm-zones-head', h('span.kicker', 'The room in sequence'), onPlan ? h('span.rm-zones-note', 'Plan only · renders not available yet') : null),
          h('ol.rm-zl', items.map(({ main, subs }, i) => {
            const offSubs = subs.filter(s => s.kind === 'none'), onSubs = subs.filter(s => s.kind !== 'none');
            const here = main.isCur && main.z.own.length > 1 && !phone() ? main.z.own : null;
            return h('li.rm-z', { 'data-kind': main.kind, 'aria-current': main.isCur ? 'step' : null },
              h('button.rm-z-b', { type: 'button', disabled: main.kind === 'none', 'aria-label': `${main.z.label}${main.kind === 'none' ? ': ' + NOT_AVAILABLE.toLowerCase() : ''}`, onclick: main.act },
                h('span.rm-z-n', pad(i + 1)), h('span.rm-z-l', main.z.label), main.meta()),
              subs.length ? h('div.rm-z-subs',
                onSubs.map(s => h('button.rm-zs', { type: 'button', 'data-kind': s.kind, 'aria-current': s.isCur ? 'true' : null, onclick: s.act }, s.z.label, s.kind === 'shared' && main.kind !== 'shared' ? h('small', `${typeById(data.sceneMeta(s.target)?.room)?.short || 'Shared'} view`) : null)),
                offSubs.length ? h('span.rm-zs-off', offSubs.map(s => s.z.label).join(' · '), ' ', na(NOT_AVAILABLE)) : null) : null,
              here ? h('ol.rm-z-here', { 'aria-label': `Views in the ${main.z.label.toLowerCase()}` }, here.map(id => h('li', h('button', { type: 'button', 'aria-current': id === sc.id ? 'true' : null, onclick: () => navigate(id) },
                data.sceneMeta(id)?.title || id, isPanoPlace(id) ? h('small', '360°') : null)))) : null);
          })));
        // keep the current zone in view where the strip scrolls sideways (phones), without moving anything else
        const list = zonesEl.querySelector('.rm-zl'), on = list?.querySelector('[aria-current="step"]');
        if (list && on && list.scrollWidth > list.clientWidth + 2) list.scrollLeft = Math.max(0, on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2);
      }

      /* the plan in hand: where you stand, the other viewpoints, the way you look */
      function drawInset(sc) {
        offViewer?.(); offViewer = null;
        const m = sc.map;
        const assetId = m ? (m.asset || MAP_ASSET[m.level]) : t.plan;
        const pa = data.asset(assetId) || data.asset(t.plan);
        if (!pa || stage.asset?.id === pa.id) { inset.hidden = true; xp.classList.remove('has-inset'); return; }
        const here = m && pa.id === assetId && typeof m.x === 'number' ? m : null;
        const roomId = sc.room || t.id;
        const onThis = scenes.filter(s => s.room === roomId && s.map && (s.map.asset || MAP_ASSET[s.map.level]) === pa.id && typeof s.map.x === 'number');
        const firstOfMain = new Set();
        const seenMain = new Set();
        for (const s of placesOf(typeById(roomId) || t).filter(s => onThis.includes(s))) { const mz = MAIN_OF[s.zone] || s.zone; if (!seenMain.has(mz)) { seenMain.add(mz); firstOfMain.add(s.id); } }
        let cone = null;
        const dots = onThis.map(s => {
          const isHere = s.id === sc.id;
          if (isHere) cone = stage.viewer?.kind === 'pano' && typeof s.map.bearing0 === 'number' ? h('span.rm-cone') : null;
          return h('button.rm-dot', { type: 'button', class: (isHere ? 'is-here' : '') + (firstOfMain.has(s.id) || isHere ? '' : ' rm-dot--minor'), style: { left: s.map.x + '%', top: s.map.y + '%' },
            'aria-label': isHere ? `You are here: ${s.title}` : `Go to ${s.title}`, 'aria-current': isHere ? 'location' : null, title: s.title, onclick: () => { if (!isHere) navigate(s.id); } }, isHere ? cone : null, h('i'));
        });
        const fig = h('figure.rm-inset-fig', { id: 'rm-inset-fig', hidden: !insetOpen },
          h('div.rm-inset-img', { style: { aspectRatio: `${pa.w || 16} / ${pa.h || 9}` } }, h('img', { src: pickSrc(pa, 640), alt: pa.title || 'Plan', draggable: 'false' }), dots, lightBadge(pa)),
          h('figcaption', h('span', pa.title || '', here ? h('em', ' · you are here') : null),
            types.some(x => x.plan === pa.id)
              ? h('a.rm-inset-open', { href: app.href(`rooms/${types.find(x => x.plan === pa.id).id}/plan`, { at: sc.id }) }, 'Open the plan')
              : h('a.rm-inset-open', { href: app.href('map', { at: sc.id }) }, 'Open the Master Plan')));
        const tog = h('button.rm-inset-tog', { type: 'button', 'aria-expanded': String(insetOpen), 'aria-controls': 'rm-inset-fig', onclick: () => {
          insetOpen = !insetOpen; fig.hidden = !insetOpen; tog.setAttribute('aria-expanded', String(insetOpen)); set(tog, icon('plan', 16), h('span', insetOpen ? 'Hide plan' : 'Plan')); xp.classList.toggle('inset-open', insetOpen);
        } }, icon('plan', 16), h('span', insetOpen ? 'Hide plan' : 'Plan'));
        set(inset, tog, fig);
        inset.hidden = false; xp.classList.add('has-inset'); xp.classList.toggle('inset-open', insetOpen);
        if (cone && here) {
          const upd = () => { const v = stage.viewer?.getView?.(); if (v && typeof v.yaw === 'number') cone.style.transform = `rotate(${(here.bearing0 + v.yaw).toFixed(1)}deg)`; };
          offViewer = stage.viewer.onChange(upd); upd();
        }
      }

      const ready = go(query0);
      return {
        ready,
        update: go,
        async retype(nt, q) { t = nt; crumbs('Experience'); await go(q); sync(); },
        destroy() { offViewer?.(); stage.destroy(); wrap.classList.remove('rm--light'); },
      };
    }

    /* =====================================================================================
       Plan: the Studio Five layout with its viewpoints and the details drawn on it
       ===================================================================================== */
    function planTab(t, query0) {
      crumbs('Plan'); app.setAudioZone('room');
      const place = placesOf(t).find(s => s.zone === 'plan') || null;
      const views = (place?.views || []).filter(v => data.asset(v.asset));
      const defView = views.find(v => v.id === place?.defaultView) || views.find(v => v.asset === t.plan) || views[0] || null;
      const pl = h('div.rm-pl');
      const stageEl = h('div.rm-pl-stage');
      const pinLayer = h('div.rm-pl-pins');
      const foot = h('div.rm-pl-foot');
      const zoomEl = h('div.rm-pl-zoom',
        h('button.tool', { type: 'button', 'aria-label': 'Zoom in', onclick: () => viewer?.zoomAt(1.4) }, icon('plus', 16)),
        h('button.tool', { type: 'button', 'aria-label': 'Zoom out', onclick: () => viewer?.zoomAt(0.7) }, icon('minus', 16)),
        h('button.tool', { type: 'button', 'aria-label': 'Whole plan', onclick: () => viewer?.lookAt({ x: 50, y: 50, zoom: 1 }, 700) }, icon('expand', 16)));
      const side = h('aside.rm-pl-side', { 'aria-label': 'On this plan' });
      pl.append(stageEl, side);
      body.append(pl);
      let view = null, asset = null, viewer = null, offPlace = null, sel = null, pins = [], items = [], svgEl = null, zones = [];
      const selEl = h('div.rm-pl-sel', { 'aria-live': 'polite' });

      const zonesAt = p => zones.filter(z => polysOf(z).some(pl2 => inside(p, pl2))).map(z => z.id);
      function seeItFor(it) {
        if (it.type === 'nav') return it.to;
        if (it.type !== 'info') return null;
        const W = asset.w || 100, H = asset.h || 100;
        const dist = (p, q) => Math.hypot((p.x - q.x) * W / 100, (p.y - q.y) * H / 100);
        const zs = zonesAt(it);
        const sameZone = p => !zs.length || zonesAt(p).some(z => zs.includes(z));
        // 1. a place whose drawing marker (what it looks at) is by this point, in the same drawn zone
        let best = null, bd = Infinity;
        for (const s of scenes) for (const d of s.drawings || []) {
          if ((d.asset || d) !== asset.id || !d.at || !sameZone(d.at)) continue;
          const dd = dist(d.at, it); if (dd < bd) { bd = dd; best = s.id; }
        }
        if (best && bd <= W * 0.12) return best;
        if (!zs.length) return null;
        // 2. a viewpoint drawn on this plan inside the same zone
        const nav = items.filter(x => x.type === 'nav' && x.to && data.sceneMeta(x.to)?.zone !== 'plan' && sameZone(x)).sort((p, q) => dist(p, it) - dist(q, it));
        if (nav.length) return nav[0].to;
        // 3. a place standing on this plan inside the same zone
        const st = scenes.filter(s => s.map?.asset === asset.id && typeof s.map.x === 'number' && sameZone(s.map)).sort((p, q) => dist(p.map, it) - dist(q.map, it));
        return st[0]?.id || null;
      }
      function goSee(id) {
        const m = data.sceneMeta(id); if (!m) return;
        if (m.area !== 'rooms') return router.go('scene/' + id);
        if (m.zone === 'plan' && m.room && typeById(m.room)) return router.go(`rooms/${m.room}/plan`);
        router.go(`rooms/${typeFor(id, t)}`, { scene: id });
      }

      function open(q) {
        const v = views.find(x => x.id === q.pv) || defView;
        const a = v ? data.asset(v.asset) : data.asset(t.plan);
        if (!a) { set(stageEl, h('div.page-msg', h('span.kicker', NOT_AVAILABLE), h('p', 'The plan of this room is not registered.'))); drawSide(); return; }
        if (viewer && view === v) { selectFrom(q); return; }
        view = v; asset = a; offPlace?.(); viewer?.destroy(); sel = null;
        zones = drawingOf(a.id)?.zones || [];
        items = (v?.hotspots || []).filter(x => typeof x.x === 'number' && typeof x.y === 'number' && ['nav', 'info', 'data'].includes(x.type));
        viewer = createPlanView(stageEl, { src: pickSrc(a, Math.min(2400, innerWidth * 1.6)), lo: a.thumb, w: a.w, h: a.h, maxZoom: 5, padding: phone() ? 0.04 : 0.06, label: `${a.title}. Drag to move, scroll or pinch to zoom.`, alt: a.title });
        stageEl.append(pinLayer, foot, zoomEl);
        // the zones of the drawing, glued to it
        svgEl = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'rm-pl-zones' });
        for (const z of zones) for (const p of polysOf(z)) { const e = svg('polygon', { points: p.map(xy => xy.join(',')).join(' '), 'vector-effect': 'non-scaling-stroke', 'data-zone': z.id }); svgEl.append(e); }
        viewer.overlay.append(svgEl);
        let ni = 0, nv = 0;
        pins = items.map(it => {
          const n = it.type === 'info' ? ++ni : it.type === 'nav' ? ++nv : null;
          it._n = n;
          const label = it.type === 'info' ? it.title : it.label || it.title || '';
          const node = h('button.rm-pin', { type: 'button', class: 'rm-pin--' + it.type, 'aria-label': (it.type === 'nav' ? 'Viewpoint: ' : it.type === 'data' ? 'Record: ' : 'Detail: ') + label, onclick: () => { if (!viewer.wasDragged) select(it); } },
            h('span.rm-pin-d', it.type === 'info' ? String(n) : it.type === 'data' ? icon('doc', 13) : icon('eye', 14)), h('span.rm-pin-l', label));
          pinLayer.append(node);
          return { it, node };
        });
        set(pinLayer, ...pins.map(p => p.node));
        set(foot, lightBadge(a));
        offPlace = viewer.onChange(placePins); placePins();
        drawSide();
        viewer.full.then(() => selectFrom(q));
      }
      function placePins() {
        if (!viewer) return;
        for (const { it, node } of pins) { const p = viewer.project(it); node.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; }
        pinLayer.dataset.zoom = viewer.getView().zoom > 1.6 ? 'near' : 'far';
      }
      function selectFrom(q) {
        const at = q.at;
        if (!at) return;
        const it = items.find(x => x.id === at) || items.find(x => x.type === 'nav' && x.to === at);
        if (it && it !== sel) select(it, { url: false });
        else if (!it && data.sceneMeta(at)) {
          // a place of this room without a viewpoint pin: show where it stands, if it stands on this plan
          const s = byId.get(at);
          if (s?.map && s.map.asset === asset.id) select({ id: at, type: 'nav', to: at, x: s.map.x, y: s.map.y, label: s.title, _temp: true }, { url: false });
        }
      }
      function select(it, { fly = true, url = true } = {}) {
        sel = it;
        if (it._temp && !pins.some(p => p.it === it)) {
          pins = pins.filter(p => !p.it._temp);
          pinLayer.querySelectorAll('.rm-pin--temp').forEach(n => n.remove());
          const node = h('button.rm-pin.rm-pin--nav.rm-pin--temp', { type: 'button', 'aria-label': 'Viewpoint: ' + it.label }, h('span.rm-pin-d', icon('eye', 14)), h('span.rm-pin-l', it.label));
          pinLayer.append(node); pins.push({ it, node }); placePins();
        }
        pins.forEach(p => p.node.classList.toggle('on', p.it === it));
        side.querySelectorAll('[data-item]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.item === it.id)));
        const zs = zonesAt(it);
        svgEl?.querySelectorAll('polygon').forEach(p => p.classList.toggle('on', zs.includes(p.dataset.zone)));
        if (fly) viewer.lookAt({ x: it.x, y: it.y, zoom: Math.max(viewer.getView().zoom, phone() ? 2.4 : 2) }, 800);
        set(selEl, ...detail(it, zs));
        if (phone()) side.scrollTo({ top: Math.max(0, selEl.offsetTop - 12), behavior: reducedMotion() ? 'auto' : 'smooth' });
        if (url) router.go(`rooms/${t.id}/plan`, { pv: view && view !== defView ? view.id : null, at: it.id }, { replace: true });
      }
      function detail(it, zs) {
        const zoneNames = zones.filter(z => zs.includes(z.id)).map(z => z.name);
        const close = h('button.tool.rm-pl-sel-x', { type: 'button', 'aria-label': 'Clear the selection', onclick: clearSel }, icon('close', 16));
        if (it.type === 'data') {
          const e = data.entity(it.ref), st = e ? entityStatus(it.ref) : '';
          return [close, h('span.kicker', e ? `${collectionLabel(e._coll)} · ${e.id}` : 'Record'), h('h3', e ? entityTitle(it.ref) : it.label || it.ref),
            st ? h('p', h('span.status.wrap-ok.status--' + statusTone(st), st)) : null,
            h('div.rm-pl-sel-act', h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => app.openEntity(it.ref) }, 'Open the record'))];
        }
        const see = seeItFor(it), sm = see ? data.sceneMeta(see) : null, target = see ? byId.get(see) : null;
        const isPlanTarget = sm?.zone === 'plan';
        const kicker = it.type === 'nav' ? (isPlanTarget ? 'Another plan' : `Viewpoint${see && isPanoPlace(see) ? ' · 360°' : ''}`) : (it.topic ? String(it.topic) : 'On the drawing');
        const where = zoneNames.filter(n => n.toLowerCase() !== kicker.toLowerCase());
        return [close,
          h('span.kicker', kicker + (where.length ? ` · ${where.join(', ')}` : '')),
          h('h3', it.type === 'info' ? it.title : (it.label || target?.title || '')),
          it.type === 'info' && it.text ? h('p', it.text) : target?.summary ? h('p', target.summary) : null,
          it.src ? src(it.src) : null,
          h('div.rm-pl-sel-act',
            see ? h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => goSee(see) }, isPlanTarget ? 'Open that plan' : 'See it', icon('arrow', 14)) : h('p.rm-pl-none', 'See it: ', na(NOT_AVAILABLE)),
            see && !isPlanTarget && sm ? h('span.small', `${sm.title}${sm.room && sm.room !== t.id ? ` · ${typeById(sm.room)?.name || ''}` : ''}`) : null)];
      }
      function clearSel() {
        sel = null; pins.forEach(p => p.node.classList.remove('on'));
        side.querySelectorAll('[data-item]').forEach(b => b.setAttribute('aria-pressed', 'false'));
        svgEl?.querySelectorAll('polygon.on').forEach(p => p.classList.remove('on'));
        set(selEl, h('p.rm-pl-hint', 'Select a viewpoint or a detail, on the plan or in the lists below.'));
        router.go(`rooms/${t.id}/plan`, { pv: view && view !== defView ? view.id : null }, { replace: true });
      }
      function row(it) {
        const label = it.type === 'info' ? it.title : it.label || it.title || '';
        const see = it.type === 'nav' ? it.to : null;
        return h('li', h('button', { type: 'button', 'data-item': it.id, 'aria-pressed': 'false', onclick: () => select(it) },
          h('span.rm-pl-n', it.type === 'info' ? pad(it._n) : h('i.rm-pl-eye')), h('span', label), see && isPanoPlace(see) && !/360/.test(label) ? h('small', '360°') : null));
      }
      function drawSide() {
        const a = asset || data.asset(t.plan), dr = a ? drawingOf(a.id) : null;
        const access = items.filter(x => x.type === 'info' && x.topic === 'access');
        const info = items.filter(x => x.type === 'info' && x.topic !== 'access');
        const navs = items.filter(x => x.type === 'nav');
        const recs = [...new Set([...items.filter(x => x.type === 'data').map(x => x.ref), ...(place?.links || [])])].filter(r => data.entity(r));
        const cmp = (drawings?.compare || []).find(c => c.b === t.plan);
        const cmpType = cmp ? types.find(x => x.plan === cmp.a) : null;
        set(side,
          h('header.rm-pl-head',
            h('span.kicker', [a ? provenance(a).short : null, dr?.number ? `Sheet ${dr.number}` : null, dr?.rev, dr?.date ? fmtDate(dr.date) : null].filter(Boolean).join(' · ')),
            h('h2', a?.title || t.name),
            (dr?.summary || place?.summary) ? h('p', dr?.summary || place.summary) : null,
            a && credit(a) ? h('p.src', credit(a)) : null,
            views.length > 1 ? h('div.seg.rm-pl-views', { role: 'group', 'aria-label': 'Drawing' }, views.map(v => h('button', { type: 'button', 'aria-pressed': String(v === view), onclick: () => router.go(`rooms/${t.id}/plan`, v !== defView ? { pv: v.id } : null, { replace: true }) }, provenance(data.asset(v.asset)).short))) : null),
          selEl,
          access.length ? h('section.rm-pl-sec', h('h3', `Accessibility features · ${access.length}`), h('ol.rm-pl-list', access.map(row))) : null,
          navs.length ? h('section.rm-pl-sec', h('h3', `Viewpoints · ${navs.length}`), h('ol.rm-pl-list.rm-pl-list--nav', navs.map(row))) : null,
          info.length ? h('section.rm-pl-sec', h('h3', `On the drawing · ${info.length}`), h('ol.rm-pl-list', info.map(row))) : null,
          cmp ? h('section.rm-pl-sec', h('h3', cmpType ? `Compared with the ${cmpType.name.toLowerCase()}` : cmp.title),
            h('ul.bullets', (cmp.differences || []).map(d => h('li', d.text))),
            cmp.same ? h('p.small', cmp.same) : null,
            h('p', h('a.more', { href: app.href('drawings/compare', { pair: cmp.id }) }, 'Compare the two plans'))) : null,
          recs.length ? h('section.rm-pl-sec', h('h3', `In the record · ${recs.length}`), h('div.rel', recs.map(r => entityRow(r, app)).filter(Boolean))) : null,
          (place?.facts || []).length ? h('section.rm-pl-sec', h('h3', 'Facts on record'), h('dl.dl', place.facts.flatMap(f => [h('dt', f.label), h('dd', val(f.value), f.src ? h('div.src', f.src) : null)]))) : null,
          h('footer.rm-pl-links', a ? h('a.btn.btn--sm', { href: app.href('drawings/' + a.id) }, 'Open in Drawings') : null,
            t.has360 || placesOf(t).some(s => s.zone !== 'plan') ? h('a.btn.btn--sm.btn--quiet', { href: app.href(`rooms/${t.id}`) }, 'Walk the room') : null));
        if (!sel) set(selEl, h('p.rm-pl-hint', items.length ? 'Select a viewpoint or a detail, on the plan or in the lists below.' : 'No viewpoints or details are marked on this plan yet.'));
      }
      open(query0);
      return { update: q => open(q), destroy() { offPlace?.(); viewer?.destroy(); } };
    }

    /* =====================================================================================
       Details: facts, orientation, mock-up, sheets, what is missing, the records
       ===================================================================================== */
    function details(t) {
      crumbs('Details'); app.setAudioZone('room');
      const page = h('div.rm-page.rm-dt', { tabindex: '-1' });
      const ps = placesOf(t);
      const walk = ps.filter(s => s.zone !== 'plan');
      // a place belongs to the room when it stands on the room's own plan (or has no position); others are nearby
      const inRoom = s => !s.map || s.map.asset === t.plan;
      const panos = walk.filter(s => inRoom(s) && isPanoPlace(s.id));
      const nearPanos = walk.filter(s => !inRoom(s) && isPanoPlace(s.id));
      const dr = drawingOf(t.plan), plan = data.asset(t.plan);
      const sheets = (t.sheets || []).map(id => sheetsById.get(id)).filter(Boolean);
      const mockZone = (area.links?.zones || []).map(id => data.entity('zones:' + id)).find(z => z && /mock-up/i.test(z.name || ''));
      const hasMock = mockZone && String(mockZone.name).toLowerCase().includes(String(t.short || t.name).toLowerCase());

      const secs = [];
      const sec = (id, title, ...kids) => { secs.push([id, title]); return h('section.rm-dt-sec', { id: 'rm-' + id }, h('header.rm-dt-h', h('h2', title)), ...kids); };

      const figures = h('div.facts.rm-dt-figs',
        h('div', t.keys != null ? h('b.num', String(t.keys)) : h('b', na()), h('span.kicker', 'Keys'), t.keysNote ? h('span.small', t.keysNote) : null),
        h('div', walk.length ? h('b.num', String(walk.length)) : h('b', na(NOT_AVAILABLE)), h('span.kicker', 'Places to explore'), h('span.small', walk.length ? `${plural(panos.length + nearPanos.length, 'Studio Five 360° view', 'Studio Five 360° views')}; the rest are still renders` : 'Plan only: renders and 360° views are not available yet')),
        h('div', panos.length ? h('b.num', String(panos.length)) : h('b', na(NOT_AVAILABLE)), h('span.kicker', '360° views in the room'),
          h('span.small', panos.length ? panos.map(s => s.title).join(' · ') : 'No panorama of this room type on record', nearPanos.length ? `. Also ${nearPanos.map(s => s.title.toLowerCase()).join(', ')}, placed on the master plan, not on the room plan` : '')),
        h('div', dr?.rev ? h('b.num', dr.rev.replace(/^Rev\s*/i, 'Rev ')) : h('b', na()), h('span.kicker', 'Plan revision'), h('span.small', [dr?.source || (plan ? credit(plan) : ''), dr?.date ? fmtDate(dr.date) : null].filter(Boolean).join(' · '))));

      const factsEl = sec('facts', 'Facts on record', h('dl.dl.rm-dt-dl', (t.facts || []).flatMap(f => [h('dt', f.label), h('dd', val(f.value), f.src ? h('div.src', f.src) : null)])), src(t.src));
      const orEl = t.orientation ? sec('orientation', 'Orientation and views', h('p.rm-dt-p', t.orientation.text || DATA_REQUIRED), src(t.orientation.src)) : null;
      const mockEl = hasMock ? sec('mockup', 'Mock-up room · status', ...mockBlock(mockZone)) : null;
      const sheetsEl = sheets.length ? sec('sheets', 'Sheets on record', h('div.rm-sheets', sheets.map((sh, i) =>
        h('details.rm-sheet', { id: 'rm-sheet-' + sh.id },
          h('summary', h('span.rm-sheet-n', `S-${pad(i + 1)}`), h('span.rm-sheet-t', h('b', sh.title || sh.label), sh.kicker ? h('small', sh.kicker) : null), h('i.rm-sheet-x', { 'aria-hidden': 'true' })),
          renderBlocks(sh.blocks || [], app, 'blk.rm-sheet-b'))))) : null;
      const reqEl = (t.dataRequired || []).length ? sec('missing', 'Not on record yet', h('ul.rm-req', t.dataRequired.map(x => h('li', x)))) : null;
      const recEl = sec('records', 'In the record', ...recordsBlock(t, ps));

      const onward = h('nav.rm-dt-next', { 'aria-label': 'More about this room' },
        h('a.tile', { href: app.href(`rooms/${t.id}`) }, h('span.kicker', 'Experience'), h('b', t.has360 ? 'Walk the room in 360°' : 'Walk the room'), h('p', 'The room as a sequence of zones, plan in hand.')),
        h('a.tile', { href: app.href(`rooms/${t.id}/plan`) }, h('span.kicker', 'Plan'), h('b', 'The layout'), h('p', 'Viewpoints and the details drawn on the plan.')),
        h('a.tile', { href: app.href(`rooms/${t.id}/design`) }, h('span.kicker', 'Design'), h('b', 'Finish options'), h('p', 'What Studio Five has rendered, side by side.')));

      const index = h('nav.rm-dt-index', { 'aria-label': 'On this sheet' }, h('span.kicker', 'On this sheet'),
        h('ol', secs.map(([id, title]) => h('li', h('button', { type: 'button', onclick: () => page.querySelector('#rm-' + id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }) }, title)))));
      set(page, h('div.wrap.rm-dt-in',
        h('header.rm-dt-head', h('span.kicker', `Details · ${area.name}`), h('h1.h1', t.name), t.summary ? h('p.lead', t.summary) : null, figures),
        h('div.rm-dt-grid', h('aside.rm-dt-aside', index), h('div.rm-dt-main', factsEl, orEl, mockEl, sheetsEl, reqEl, recEl, onward))));
      body.append(page);
      requestAnimationFrame(() => page.focus({ preventScroll: true }));
      return { update() {}, destroy() {} };
    }
    function mockBlock(z) {
      const pkgs = (area.links?.estimatePackages || []).map(id => data.entity('estimatePackages:' + id)).filter(e => e && /mock-up/i.test(e.name || ''));
      const ms = (area.links?.programmeMilestones || []).map(id => data.entity('programmeMilestones:' + id)).filter(Boolean);
      const ph = (area.links?.programmePhases || []).map(id => data.entity('programmePhases:' + id)).filter(Boolean);
      const word = { done: 'Done', active: 'Active', notStarted: 'Not started' };
      return [
        h('div.rm-mk',
          h('div.rm-mk-now', h('span.kicker', `${z.package || 'Package'} · where it stands`), h('p', z.now || DATA_REQUIRED), z.scope ? h('p.small', z.scope) : null,
            h('button.more', { type: 'button', onclick: () => app.openEntity('zones:' + z.id) }, 'The project zone')),
          (z.stages || []).length ? h('ol.rm-mk-stages', { 'aria-label': 'Stages' }, z.stages.map(s => h('li', { class: 'is-' + s.state }, h('i'), h('span', s.name), h('small', word[s.state] || s.state)))) : null),
        pkgs.length ? h('dl.dl', pkgs.flatMap(p => [h('dt', 'GCC estimate · OCE Rev.00'), h('dd', fmtMoney(p.amountEGP, 'full'), h('div.src', p.name))])) : null,
        ms.length ? h('div.blk-table', h('h4.blk-h4', 'Milestones · Studio Five Rev 02 against the GCC master schedule'), h('div.reg-scroll', h('table.reg.rm-mk-reg',
          h('thead', h('tr', h('th', 'Milestone'), h('th', 'Studio Five'), h('th', 'GCC'), h('th', 'From today'))),
          h('tbody', ms.map(m => h('tr', { tabindex: '0', 'data-ref': 'programmeMilestones:' + m.id, onclick: () => app.openEntity('programmeMilestones:' + m.id), onkeydown: e => { if (e.key === 'Enter') app.openEntity('programmeMilestones:' + m.id); } },
            h('td', m.milestone, m.note ? h('span.small.rm-block', m.note) : null), h('td.nowrap', m.sfDateISO ? fmtDate(m.sfDateISO) : na()), h('td.nowrap', m.gccDateISO ? fmtDate(m.gccDateISO) : na()),
            h('td.nowrap.rm-rel-d', m.gccDateISO ? relDays(m.gccDateISO) : '')))))), h('p.src', 'Programme milestones of the project record; days from today computed from the GCC date.')) : null,
        ph.length ? h('div.rel', ph.map(p => { const w = phaseOf(p.startISO, p.endISO); const st = w === 'past' ? 'Completed' : w === 'current' ? 'Current' : 'Next';
          return h('button', { type: 'button', onclick: () => app.openEntity('programmePhases:' + p.id) }, h('span.t', p.partyName), h('span', `${p.phase} · ${fmtDate(p.startISO, 'short')} – ${fmtDate(p.endISO)}`), h('span.status.status--' + statusTone(st), st)); })) : null,
        sheetsById.get('tp01') ? h('p', h('button.more', { type: 'button', onclick: () => { const d = document.getElementById('rm-sheet-tp01'); if (d) { d.open = true; d.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }); } } }, 'The TP01 sheet')) : null,
      ];
    }
    function recordsBlock(t, ps) {
      const refs = new Set();
      for (const s of ps) {
        for (const r of s.links || []) refs.add(r);
        for (const v of s.views || []) for (const hs of v.hotspots || []) if (hs.type === 'data' && hs.ref) refs.add(hs.ref);
      }
      const groups = {}; const areas = [];
      for (const r of refs) {
        if (r.startsWith('area:')) { const a = data.area(r.slice(5)); if (a) areas.push(a); continue; }
        const e = data.entity(r); if (!e) continue; (groups[e._coll] ||= []).push(r);
      }
      const colls = Object.keys(groups).sort((a, b) => (REC_ORDER.indexOf(a) + 1 || 99) - (REC_ORDER.indexOf(b) + 1 || 99));
      return [
        colls.length ? h('div.rm-recs', colls.map(c => h('div.rm-recs-g', h('h3', `${collectionPlural(c)} · ${groups[c].length}`), h('div.rel', groups[c].sort().map(r => entityRow(r, app, { showType: false })).filter(Boolean))))) : h('p.small', 'No project records are attached to the places of this room type yet.'),
        areas.length ? h('div.rm-recs-areas', h('span.kicker', 'Where this leads in the world'), h('div.chips', areas.map(a => h('a.chip', { href: app.href(a.route || 'area/' + a.id) }, a.name)))) : null,
        h('div.rm-recs-all', h('button.btn.btn--sm', { type: 'button', onclick: () => app.openEntity('area:rooms') }, 'Every record of the guest rooms'), h('a.btn.btn--sm.btn--quiet', { href: app.href('graph/' + encodeURIComponent('area:rooms')) }, 'In the project graph')),
      ];
    }

    /* =====================================================================================
       Design: the finish options seen side by side, the palette, the drawings
       ===================================================================================== */
    function designTab(t) {
      crumbs('Design'); app.setAudioZone('room');
      const page = h('div.rm-page.rm-de', { tabindex: '-1' });
      const own = t.schemes || [];
      const groups = [];
      for (const s of own) { let g = groups.find(x => x.name === s.group); if (!g) groups.push(g = { name: s.group, schemes: [] }); g.schemes.push(s); }
      // a bathroom drawn the same as another type's: show that type's bathroom schemes, with the fact that says so
      if (!groups.some(g => /bath/i.test(g.name))) {
        for (const o of types) {
          if (o === t) continue;
          const fact = (t.facts || []).find(f => /bath/i.test(`${f.label} ${f.value}`) && String(f.value || '').toLowerCase().includes(o.name.toLowerCase()));
          const sch = (o.schemes || []).filter(s => /bath/i.test(s.group || ''));
          if (fact && sch.length) { groups.push({ name: sch[0].group, schemes: sch, from: o, fact }); break; }
        }
      }
      const stills = [...new Set(placesOf(t).flatMap(s => (s.views || []).filter(v => v.state === 'sf' && data.asset(v.asset)?.kind === 'still').map(v => v.asset)))];
      const plan = data.asset(t.plan);
      const finishes = sheetsById.get('finishes');
      const palLead = (finishes?.blocks || []).find(b => b.type === 'text')?.text;
      const pal = design?.materials;
      const showPalette = pal && (pal.palette?.length || pal.samples?.length) && (own.length || (t.sheets || []).includes('finishes'));
      const sel = design?.rooms?.selectionRequired;
      const dsec = id => (design?.sections || []).some(s => s.id === id) ? `design/${id}` : 'design';

      set(page, h('div.wrap.rm-de-in',
        h('header.rm-de-head',
          h('span.kicker', 'Design · Studio Five · proposed, concept stage'),
          h('h1.h1', t.name),
          h('p.lead', own.length
            ? 'Each finish option is shown from the same viewpoints, side by side, with what changes as seen in the renders.'
            : stills.length ? 'The renders Studio Five has made of this room. No finish options are rendered for this room type.' : 'Studio Five has drawn this room on plan. Renders and 360° views are not available yet.'),
          own.length && sel ? h('p.rm-de-sel', h('span.status.status--wait', sel)) : null),
        ...groups.filter(g => !g.from).map(g => compareBlock(t, g)),
        !own.length && stills.length ? h('section.rm-de-sec', h('header.rm-sec-head', h('h2.kicker', `Renders · ${stills.length}`), h('p', 'Select a render to see it in the room.')),
          h('div.rm-gal', stills.map(id => { const a = data.asset(id), w = whereShown(id); return h('a.rm-cell', { href: w ? xpHref(typeFor(w.scene.id, t), w.scene.id, w.view.id) : '#' },
            h('figure', h('div.rm-cell-img', picture(a, { width: 700, sizes: '(min-width: 1000px) 33vw, 100vw' }), badge(a, { compact: true })), h('figcaption', h('span', w?.scene.title || a.title)))); }))) : null,
        ...groups.filter(g => g.from).map(g => compareBlock(t, g)),
        !stills.length && !own.length ? h('section.rm-de-sec', h('header.rm-sec-head', h('h2.kicker', 'The plan'), h('p', 'Renders: ', na(NOT_AVAILABLE))),
          h('a.rm-de-plan', { href: app.href(`rooms/${t.id}/plan`) }, h('div.rm-de-plan-img', plan ? img(pickSrc(plan, 1600), plan.title) : na(NOT_AVAILABLE), plan ? lightBadge(plan) : null),
            h('span.rm-de-plan-cap', plan?.title || '', h('em', 'Open the plan')))) : null,
        showPalette ? paletteBlock(pal, palLead) : null,
        h('nav.rm-de-next', { 'aria-label': 'Design and drawings' },
          h('a.tile', { href: app.href(dsec('rooms')) }, h('span.kicker', 'Design · Studio Five'), h('b', 'The guest rooms, as submitted'), h('p', 'The proposed design in its own chapter.')),
          groups.some(g => /bath/i.test(g.name)) ? h('a.tile', { href: app.href(dsec('bathroom')) }, h('span.kicker', 'Design · Studio Five'), h('b', 'The bathroom'), h('p', 'The eight bathroom renders, read one by one.')) : null,
          plan ? h('a.tile', { href: app.href('drawings/' + plan.id) }, h('span.kicker', 'Drawings'), h('b', plan.title), h('p', 'The sheet with its zones and item tags.')) : null)));
      body.append(page);
      requestAnimationFrame(() => page.focus({ preventScroll: true }));
      return { update() {}, destroy() {} };
    }
    function compareBlock(t, g) {
      const n = g.schemes.length;
      const rows = Math.max(...g.schemes.map(s => (s.assets || []).length), 0);
      const first = data.asset(g.schemes[0]?.assets?.[0]);
      // tall renders read better with the options as rows and the viewpoints as columns
      const tall = !!first && first.h > first.w;
      const place = (c, r) => (tall ? `grid-column:${r + 2};grid-row:${c + 1}` : `grid-column:${c + 1};grid-row:${r + 2}`);
      const cells = [];
      g.schemes.forEach((s, c) => {
        const tid = typeFor(s.scene, t);
        cells.push(h('div.rm-cmp-hd', { style: tall ? `grid-column:1;grid-row:${c + 1}` : `grid-column:${c + 1};grid-row:1` }, h('div.rm-cmp-hd-in',
          h('span.rm-n', String.fromCharCode(65 + c)), h('h3', s.label), s.visible ? h('p', s.visible) : null,
          s.scene ? h('a.more', { href: xpHref(tid, s.scene, s.view) }, 'See it in the room') : null)));
        (s.assets || []).forEach((id, r) => {
          const a = data.asset(id), w = whereShown(id);
          cells.push(h('a.rm-cell', { href: w ? xpHref(typeFor(w.scene.id, t), w.scene.id, w.view.id) : xpHref(tid, s.scene, s.view), style: place(c, r) },
            h('figure', h('div.rm-cell-img', picture(a, { width: tall ? 520 : 640, sizes: tall ? `(min-width: 1000px) ${Math.round(80 / (rows + 1))}vw, 60vw` : `(min-width: 1000px) ${Math.round(80 / n)}vw, 80vw` }), a ? badge(a, { compact: true }) : null),
              h('figcaption', h('span', w?.scene.title || a?.title || ''), tall ? null : h('small', s.label)))));
        });
      });
      // detail crops of what changes (design.json), when every option of the group has one
      const crops = tall ? [] : (design?.rooms?.views || []).filter(v => v.detail && g.schemes.every(s => (s.assets || []).includes(v.files?.[s.id])));
      crops.forEach((v, k) => {
        g.schemes.forEach((s, c) => {
          const a = data.asset(v.files[s.id]); if (!a) return;
          const [x, y, w, hh] = v.detail;
          cells.push(h('div.rm-crop-c', { style: `grid-column:${c + 1};grid-row:${rows + 2 + k}` },
            h('div.rm-crop', { role: 'img', 'aria-label': `${v.detailLabel || 'Detail'}, ${s.label}`, style: `background-image:url("${pickSrc(a, 1600)}");background-size:${(100 / w * 100).toFixed(2)}% auto;background-position:${(x / Math.max(0.01, 100 - w) * 100).toFixed(2)}% ${(y / Math.max(0.01, 100 - hh) * 100).toFixed(2)}%;aspect-ratio:${((w * (a.w || 16)) / (hh * (a.h || 9))).toFixed(3)}` }, badge(a, { compact: true })),
            h('p.small', `Detail · ${v.detailLabel || ''}`)));
        });
      });
      const same = /bath/i.test(g.name) ? design?.bathroom?.same : /bed/i.test(g.name) ? design?.rooms?.same : null;
      return h('section.rm-de-sec.rm-cmp',
        h('header.rm-sec-head', h('h2.kicker', `${g.name} · ${plural(n, 'option', 'options')}`),
          g.from ? h('p', `Shown with the ${g.from.name.toLowerCase()} renders. `, g.fact.value, src(g.fact.src)) : h('p', tall ? 'The same viewpoints in every row; only the finish changes.' : 'The same viewpoints in every column; only the finish changes.')),
        h('div.rm-cmp-scroll', h('div.rm-cmp-grid', { class: tall ? 'rm-cmp-grid--t' : '', style: `--n:${n};--m:${rows}` }, cells)),
        same?.length ? h('div.rm-cmp-same', h('span.kicker', 'The same in every option'), h('ul.bullets', same.map(x => h('li', x)))) : null);
    }
    function paletteBlock(pal, lead) {
      const sw = (m, code) => { const a = data.asset(m.asset); return h('figure.rm-sw-f', h('div.rm-sw-img', picture(a, { width: 300, sizes: '160px' }), a ? badge(a, { compact: true }) : null),
        h('figcaption', code ? h('b', code) : null, h('span', m.name || a?.title || ''), m.record ? h('small', m.record) : null)); };
      return h('section.rm-de-sec.rm-pal',
        h('header.rm-sec-head', h('h2.kicker', 'Palette and materials'), h('p', lead || pal.lead || ''), src(pal.src)),
        (pal.palette || []).length ? h('div.rm-pal-row', pal.palette.map(m => sw(m))) : null,
        (pal.samples || []).length ? h('div.rm-pal-grid', pal.samples.map(m => sw(m, m.code))) : null);
    }

    /* ---------- go ---------- */
    await show(route);
    return {
      update: show,
      unmount() { try { ctl?.destroy(); } catch (e) { /* ignore */ } ctl = null; app.setAudioZone('none'); },
    };
  },
};
