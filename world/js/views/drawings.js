// Drawings: every plan in the asset registry as one set. #/drawings is the cover sheet of the set (number,
// title, source, revision and date, status as recorded, the places that use each sheet), with the item-tag
// key and the compare plates. #/drawings/<asset id> opens one sheet full screen on paper, with its zones and
// item tags as an interactive overlay and its connections: the places drawn on it, the area, the records,
// the presentation it comes from. #/drawings/compare?pair=standard|family sets a room plan beside its
// accessible version, with the differences listed from what is drawn.
//
// Data: world/data/drawings.json (zones, tags, notes, compare), the asset registry (provenance), record.json
// (presentation status, view "rn"), project.json (records), the scene files (places that reference a drawing).
import { h, set, icon, img, clamp, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { badge, credit, provenance } from '../core/labels.js';
import { fmtDate, statusTone, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityRow } from '../core/entity.js';
import { createPlanView } from '../engine/flat.js';
import { pickSrc } from '../engine/stage.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const GROUPS = [
  ['sf', 'Studio Five', 'Resort Masterplan & Room Layouts · Rev 01'],
  ['gcc', 'GCC schematics', 'Diagrams drawn by GCC · not to scale · not design documents'],
  ['current', 'Existing condition', 'The site as it stands'],
];
const KINDS = ['plan', 'satellite'];

/* ---------- small helpers ---------- */
const svg = (tag, attrs = {}) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };
const pts = poly => poly.map(p => p.join(',')).join(' ');
function inside(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const polysOf = z => [z.polygon, ...(z.polygons || [])].filter(Boolean);
const inZone = (p, z) => !!p && polysOf(z).some(pl => inside(p, pl));
function bbox(polys) {
  let x0 = 100, y0 = 100, x1 = 0, y1 = 0;
  for (const pl of polys) for (const [x, y] of pl) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
const centroid = poly => { const b = bbox([poly]); return { x: b.cx, y: b.cy }; };
const isoOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const familyOf = code => String(code || '').split('-')[0];

/* ---------- everything the set needs, loaded once per mount ---------- */
async function loadSet() {
  const [dr, rec] = await Promise.all([
    data.loadOptional('drawings', { drawings: {}, compare: [], tagFamilies: null }),
    data.loadOptional('record', null),
    data.project().catch(() => null),
  ]);
  const meta = dr.drawings || {};
  // the set: every plan / satellite asset in the registry, in the order of drawings.json, then any not yet described
  const all = Object.values(data.assets).filter(a => KINDS.includes(a.kind));
  const order = Object.keys(meta);
  all.sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.id.localeCompare(b.id);
  });
  const sheets = all.map((a, i) => {
    const m = meta[a.id] || {};
    const grp = m.group || provenance(a).state;
    return { id: a.id, asset: a, m, group: grp === 'sf' || grp === 'gcc' ? grp : 'current', no: m.number || String(i + 1).padStart(2, '0') };
  });
  return { dr, rec, sheets, places: await placesOf(), presentations: presentationRows(rec) };
}

/** Rows of the record's presentation table (view "rn"): [{title, date, contents, status, href}]. */
function presentationRows(rec) {
  const blocks = rec?.views?.rn?.parties?.vs || [];
  const t = blocks.find(b => b.type === 'table' && (b.head || []).includes('Presentation'));
  return (t?.rows || []).map(r => ({
    title: r[0]?.text || '', date: r[1]?.text || '', contents: r[2]?.text || '', status: r[3]?.status || r[3]?.text || '',
    href: (r[4]?.links || [])[0]?.href || null,
  }));
}
/** The presentation a drawing comes from, as the record lists it (matched by the SharePoint link of sfDocuments). */
function presentationOf(sheet, S) {
  if (!sheet.m.sfd) return null;
  const doc = data.entity('sfDocuments:' + sheet.m.sfd);
  const row = doc?.url ? S.presentations.find(p => p.href === doc.url) : null;
  return { doc, row };
}
/** Status to show for a sheet: the record's own words for the presentation, else the registry's approval line. */
function statusOf(sheet, S) {
  const p = presentationOf(sheet, S);
  if (p?.row?.status) return { text: p.row.status, src: `Record: Renders and design presentations · ${p.row.title}` };
  if (sheet.m.sfd) return { text: null, src: null };
  return { text: sheet.asset.approval || null, src: 'Asset registry' };
}

/** Places of the world that reference each drawing: scenes (drawings, plan hotspots, views, map position) and areas. */
async function placesOf() {
  const idx = data.sceneIndex || {};
  const files = [...new Set(Object.values(idx).map(m => m.file).filter(Boolean))];
  const loaded = await Promise.all(files.map(f => data.loadOptional('scenes/' + f, { scenes: [] })));
  const out = {};
  const add = (asset, s, at, via) => {
    if (!asset) return;
    const list = (out[asset] ||= []);
    let e = list.find(x => x.id === s.id);
    if (!e) { e = { id: s.id, title: s.title, area: s.area, room: s.room, zone: s.zone, ats: [], via: new Set() }; list.push(e); }
    if (at && typeof at.x === 'number') e.ats.push({ x: at.x, y: at.y });
    e.via.add(via);
  };
  for (const j of loaded) for (const s of j?.scenes || []) {
    if (!idx[s.id]) continue;
    for (const d of s.drawings || []) add(typeof d === 'string' ? d : d.asset, s, d.at, 'drawing');
    for (const v of s.views || []) {
      const a = data.asset(v.asset);
      if (a && KINDS.includes(a.kind)) add(a.id, s, null, 'view');
      for (const hs of v.hotspots || []) if (hs.type === 'plan') add(hs.asset, s, hs.at, 'plan');
    }
    if (s.map?.level === 'zoneb') add('plan-masterplan', s, s.map, 'map');
    if (s.map?.level === 'site') add('sat-layout', s, s.map, 'map');
  }
  return out;
}
const areasOf = id => data.areas.filter(a => (a.drawings || []).includes(id) || (a.map?.level === 'zoneb' && id === 'plan-masterplan') || (a.map?.level === 'site' && id === 'sat-layout'));

/* ====================================================================================== */
export default {
  id: 'drawings', css: ['world/css/drawings.css'], theme: 'light', immersive: false,
  title: r => { const id = r?.params?.id; if (!id) return 'Drawings'; if (id === 'compare') return 'Compare room plans · Drawings'; return (data.asset(id)?.title || 'Drawing') + ' · Drawings'; },

  async mount(root, route, app) {
    let S = null, sheetCtl = null, current = null;
    const host = h('div.dr');
    root.append(host);
    try { S = await loadSet(); }
    catch (e) {
      console.error('[drawings]', e);
      S = { dr: { drawings: {}, compare: [] }, rec: null, sheets: [], places: {}, presentations: [] };
    }

    function lockScroll(on) { document.body.classList.toggle('immersive', on); document.body.classList.toggle('dr-open', on); }

    async function show({ params, query }) {
      const id = params.id || '';
      const key = id === 'compare' ? 'compare:' + (query.pair || '') : id;
      if (current === key && sheetCtl?.select) { sheetCtl.select(query); return; }
      current = key;
      sheetCtl?.destroy?.(); sheetCtl = null;
      if (!id) { lockScroll(false); renderIndex(); scrollTo(0, 0); return; }
      if (id === 'compare') { lockScroll(false); renderCompare(query.pair); scrollTo(0, 0); return; }
      const sheet = S.sheets.find(s => s.id === id);
      if (!sheet) { lockScroll(false); renderMissing(id); return; }
      lockScroll(true);
      sheetCtl = renderSheet(sheet, query);
    }

    /* ---------------------------------------------------------------- index: the cover sheet */
    function renderIndex() {
      app.setCrumbs([{ label: 'Drawings' }]);
      document.title = 'Drawings · JAZ Grand Marsa';
      const total = S.sheets.length;
      const block = (label, value, cls) => h('div.dr-tb-cell', { class: cls || '' }, h('span.kicker', label), h('b', value));
      const head = h('header.dr-cover-head.wrap',
        h('div.dr-cover-title',
          h('span.kicker', 'Drawings · the set on record'),
          h('h1.h1', 'The drawing set'),
          h('p.lead', 'Every plan the project world is built on, kept as one set: Studio Five\'s master plan and layouts, GCC\'s schematics, and the satellite image of the site as it stands. Open a sheet to read it zone by zone, tag by tag, and to see where it leads in the world and in the record.')),
        h('div.dr-tb', { role: 'group', 'aria-label': 'Title block' },
          block('Project', 'JAZ Grand Marsa', 'dr-tb-wide'),
          block('Location', 'Marsa Alam · Red Sea'),
          block('Owner', 'AICHT'),
          block('Project manager', 'GCC'),
          block('Design consultant', 'Studio Five'),
          block('Operator', 'JAZ Hotels & Resorts'),
          block('Sheets', String(total).padStart(2, '0')),
          block('Set as of', fmtDate(new Date()), 'dr-tb-wide')));

      const rows = GROUPS.map(([g, title, sub]) => {
        const list = S.sheets.filter(s => s.group === g);
        if (!list.length) return null;
        return h('section.dr-group',
          h('header.dr-group-head', h('h2.kicker', title), h('span.small', sub)),
          h('div.dr-rows', { role: 'list' }, list.map(s => indexRow(s))));
      });
      const legendHead = h('div.dr-rowhead', { 'aria-hidden': 'true' }, h('span', 'No.'), h('span', ''), h('span', 'Sheet'), h('span', 'Source'), h('span', 'Revision · date'), h('span', 'Status'), h('span', 'Places'));

      const cmp = (S.dr.compare || []).filter(c => data.asset(c.a) && data.asset(c.b));
      const compare = cmp.length ? h('section.dr-sec.wrap',
        h('div.dr-sec-head', h('span.kicker', 'Compare'), h('h2.h3', 'Room plans beside their accessible versions'), h('p.small', 'The same frontage drawn twice: what changes for a wheelchair user, read from the plans.')),
        h('div.dr-cmp-tiles', cmp.map(c => h('a.dr-cmp-tile', { href: app.href('drawings/compare', { pair: c.id }) },
          h('div.dr-cmp-pair', [c.a, c.b].map(id => { const a = data.asset(id); return h('figure', img(a.thumb || pickSrc(a, 400), a.title), h('figcaption', a.title)); })),
          h('div.dr-cmp-tile-foot', h('b', c.title), h('span.small', plural((c.differences || []).length, 'difference', 'differences') + ' drawn'), h('span.more', 'Compare')))))) : null;

      const tf = S.dr.tagFamilies;
      const tags = tf ? h('section.dr-sec.wrap',
        h('div.dr-sec-head', h('span.kicker', 'Item tags'), h('h2.h3', 'How the room plans are tagged'), h('p.small', tf.note)),
        h('div.dr-tagkey', tf.families.map(f => h('div.dr-tagfam',
          h('div.dr-tagfam-head', h('b.num', f.code), h('span', f.name)),
          h('ul', Object.entries(f.items).map(([k, v]) => h('li', h('code', `${f.code}-${k}`), h('span', { class: /not decoded/.test(v) ? 'na' : '' }, v)))))))) : null;

      set_(h('div.dr-index',
        head,
        h('section.dr-sheetlist.wrap', { 'aria-label': 'Sheet index' }, legendHead, rows),
        h('div.dr-foot.wrap', h('p.small', 'Numbers are the order of this set; the sheets on record carry no drawing numbers of their own. Page numbers are given where the record states them. Status is the record\'s own wording for the presentation a sheet comes from.')),
        compare, tags,
        h('nav.dr-onward.wrap', { 'aria-label': 'Onward' },
          h('a.tile', { href: app.href('map') }, h('span.kicker', 'The world'), h('b', 'Master Plan'), h('p', 'The master plan sheet as a map you can walk into.')),
          h('a.tile', { href: app.href('design') }, h('span.kicker', 'Design · Studio Five'), h('b', 'The proposed design'), h('p', 'Presentations, spaces, rooms, finishes and materials.')),
          h('a.tile', { href: app.href('rooms') }, h('span.kicker', 'Explore'), h('b', 'Guest rooms'), h('p', 'The rooms drawn here, in 360° where a panorama exists.')))));
    }
    function indexRow(s) {
      const a = s.asset, st = statusOf(s, S), places = S.places[s.id] || [], areas = areasOf(s.id);
      const pres = presentationOf(s, S);
      const date = s.m.date && isoOk(s.m.date) ? fmtDate(s.m.date) : null;
      const n = places.length + areas.length;
      return h('a.dr-row', { href: app.href('drawings/' + s.id), role: 'listitem' },
        h('span.dr-no.num', s.no),
        h('span.dr-thumb', img(a.thumb || pickSrc(a, 240), '')),
        h('span.dr-title', h('b', s.m.title || a.title), h('small', [s.m.kind, s.m.page].filter(Boolean).join(' · ') || provenance(a).short)),
        h('span.dr-meta',
          h('span.dr-src', s.m.source || a.source || DATA_REQUIRED),
          h('span.dr-rev', s.m.rev ? h('span', s.m.rev) : h('span.na', 'Not stated'), date ? h('small', date) : (s.m.group === 'sf' ? h('small.na', DATA_REQUIRED) : null)),
          h('span.dr-st', st.text ? h('span.status.wrap-ok.status--' + statusTone(st.text), st.text) : h('span.na', pres ? DATA_REQUIRED : NOT_AVAILABLE)),
          h('span.dr-places', n ? h('span', plural(n, 'place', 'places')) : h('span.na', 'None yet'))));
    }

    /* ---------------------------------------------------------------- one sheet, full screen */
    function renderSheet(sheet, query) {
      const a = sheet.asset, m = sheet.m, i = S.sheets.indexOf(sheet);
      const prev = S.sheets[i - 1], next = S.sheets[i + 1];
      const zones = m.zones || [], tags = m.tags || [];
      const places = S.places[sheet.id] || [], areas = areasOf(sheet.id);
      app.setCrumbs([{ label: 'Drawings', href: app.href('drawings') }, { label: m.title || a.title }]);
      document.title = `${m.title || a.title} · Drawings · JAZ Grand Marsa`;

      let mode = 'zones', sel = null, expanded = false;
      const stage = h('div.dr-stage');
      const labels = h('div.dr-labels', { 'aria-hidden': 'true' });
      const selBox = h('section.dr-sel', { 'aria-live': 'polite' });
      const aside = h('aside.dr-aside', { 'aria-label': 'About this drawing' });
      const modeSeg = h('div.seg.dr-mode', { role: 'group', 'aria-label': 'Overlay' });
      const root2 = h('div.dr-sheet', { class: provenance(a).state === 'current' ? 'dr-sheet--photo' : '' },
        h('div.dr-stagewrap', stage, labels,
          h('div.dr-tools',
            h('a.dr-tool', { href: app.href('drawings'), 'aria-label': 'Back to the drawing set' }, icon('grid', 16), h('span', 'Set')),
            h('span.dr-tools-sep'),
            prev ? h('a.dr-tool', { href: app.href('drawings/' + prev.id), 'aria-label': `Previous sheet: ${prev.m.title || prev.asset.title}` }, icon('back', 16)) : h('span.dr-tool.is-off', { 'aria-hidden': 'true' }, icon('back', 16)),
            h('span.dr-sheetno.num', `${sheet.no} / ${String(S.sheets.length).padStart(2, '0')}`),
            next ? h('a.dr-tool', { href: app.href('drawings/' + next.id), 'aria-label': `Next sheet: ${next.m.title || next.asset.title}` }, icon('arrow', 16)) : h('span.dr-tool.is-off', { 'aria-hidden': 'true' }, icon('arrow', 16))),
          h('div.dr-zoom',
            h('button.dr-tool', { type: 'button', 'aria-label': 'Zoom in', onclick: () => viewer.zoomAt(1.4) }, icon('plus', 16)),
            h('button.dr-tool', { type: 'button', 'aria-label': 'Zoom out', onclick: () => viewer.zoomAt(1 / 1.4) }, icon('minus', 16)),
            h('button.dr-tool', { type: 'button', 'aria-label': 'Show the whole sheet', onclick: () => viewer.lookAt({ x: 50, y: 50, zoom: 1 }, 600) }, icon('expand', 16))),
          h('div.dr-stagefoot', badge(a), modeSeg)),
        aside);
      set_(root2);

      const viewer = createPlanView(stage, { src: pickSrc(a, Math.min(innerWidth * 2, 2600)), lo: a.thumb, w: a.w, h: a.h, maxZoom: 8, padding: innerWidth < 900 ? 0.03 : 0.05, label: `${m.title || a.title}. Drag to move, scroll or pinch to zoom.`, alt: a.title });

      /* overlay: zones and tags in the image's own percent space */
      const ov = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'dr-ov' });
      const zoneEls = new Map(), tagEls = [];
      for (const z of zones) {
        const g = svg('g', { class: 'dr-z', 'data-zone': z.id });
        for (const pl of polysOf(z)) { const p = svg('polygon', { points: pts(pl), 'vector-effect': 'non-scaling-stroke' }); g.append(p); }
        const t = svg('title'); t.textContent = z.name; g.append(t);
        g.addEventListener('click', () => { if (!viewer.wasDragged) select({ zone: z.id }, true); });
        ov.append(g); zoneEls.set(z.id, g);
      }
      tags.forEach((t, k) => {
        const r = svg('rect', { x: t.x - t.w / 2, y: t.y - t.h / 2, width: t.w, height: t.h, class: 'dr-t', 'vector-effect': 'non-scaling-stroke' });
        const tt = svg('title'); tt.textContent = `${t.code} · ${t.object}`; r.append(tt);
        r.addEventListener('click', e => { e.stopPropagation(); if (!viewer.wasDragged) select({ tag: k }, true); });
        ov.append(r); tagEls.push(r);
      });
      viewer.overlay.append(ov);

      /* zone names that keep their size: only for zones without a number printed on the sheet */
      const lab = zones.filter(z => !z.label).map(z => { const c = centroid(z.polygon); const node = h('span.dr-zl', z.name); labels.append(node); return { c, node, z }; });
      const place = () => {
        const v = viewer.getView();
        for (const L of lab) { const p = viewer.project(L.c); L.node.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; L.node.classList.toggle('is-off', !p.visible); }
        labels.dataset.zoom = v.zoom > 1.6 ? 'near' : 'far';
      };
      const offChange = viewer.onChange(place);

      /* overlay modes */
      const MODES = [['zones', 'Zones'], ['tags', tags.length ? 'Tags' : null], ['plain', 'Drawing']].filter(x => x[1]);
      if (!zones.length && !tags.length) modeSeg.hidden = true;
      function setMode(md) {
        mode = md; root2.dataset.mode = md;
        modeSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === md)));
      }
      set(modeSeg, MODES.map(([k, l]) => h('button', { type: 'button', dataset: { mode: k }, 'aria-pressed': 'false', onclick: () => setMode(k) }, l)));
      setMode(zones.length ? 'zones' : tags.length ? 'tags' : 'plain');

      /* where each tag sits */
      const tagZone = t => zones.find(z => inZone(t, z));
      const placesIn = z => places.filter(p => p.ats.some(at => inZone(at, z)));

      /* ---- aside ---- */
      const pres = presentationOf(sheet, S), st = statusOf(sheet, S);
      const date = m.date && isoOk(m.date) ? fmtDate(m.date) : null;
      const relRefs = [...new Set([...(m.refs || []), ...(m.sfd ? data.related('sfDocuments:' + m.sfd).map(r => r.ref) : [])])].filter(r => data.entity(r) && r !== 'sfDocuments:' + m.sfd);
      const sceneLink = p => h('a.dr-place', { href: app.href('scene/' + p.id) }, h('span.t', data.area(p.area)?.short || data.area(p.area)?.name || 'Place'), h('span', p.title), h('span.go', '→'));

      const zoneList = zones.length ? h('section.dr-block',
        h('h3', m.id === 'plan-masterplan' || zones.some(z => z.label) ? 'Numbered on the sheet' : 'Spaces on the drawing'),
        h('div.dr-list', zones.map(z => h('button', { type: 'button', dataset: { zone: z.id }, onclick: () => select({ zone: z.id }, true) },
          h('span.n.num', z.label || ''), h('span', z.name), h('span.go', placesIn(z).length ? plural(placesIn(z).length, 'place', 'places') : ''))))) : null;

      let tagList = null;
      if (tags.length) {
        const byZone = new Map();
        tags.forEach((t, k) => { const z = tagZone(t); const key = z ? z.id : ''; if (!byZone.has(key)) byZone.set(key, []); byZone.get(key).push([t, k]); });
        const isRoom = tags.some(t => /^[A-Z]{2}-[A-Z]{2}-\d{2}$/.test(t.code));
        tagList = h('section.dr-block',
          h('h3', isRoom ? `Item tags · ${tags.length}` : `Labels on the sheet · ${tags.length}`),
          isRoom ? h('p.small', 'Codes as printed. The reading of each family (FN furniture, FC floor covering, AW art and mirrors, LT lighting, EQ equipment) is inferred from the drawing.') : null,
          [...byZone.entries()].map(([zid, list]) => h('div.dr-tgroup',
            zid ? h('h4.kicker', zones.find(z => z.id === zid)?.name) : null,
            h('div.dr-list.dr-list--tags', list.map(([t, k]) => h('button', { type: 'button', dataset: { tag: k }, onclick: () => select({ tag: k }, true) },
              h('code', t.code), h('span', t.object)))))));
      }

      const placeBlock = h('section.dr-block', h('h3', 'In the world'),
        places.length || areas.length ? [
          areas.length ? h('div.chips.dr-areas', areas.map(ar => h('a.chip', { href: app.href(ar.route || 'area/' + ar.id) }, ar.name))) : null,
          places.length ? h('div.rel', places.map(sceneLink)) : null,
          sheet.id === 'plan-masterplan' ? h('a.more', { href: app.href('map/zoneb') }, 'Open as the Master Plan') : null,
          sheet.id === 'sat-layout' ? h('a.more', { href: app.href('map/site') }, 'Open as the map of the site today') : null,
        ] : h('p.small', 'No place in the project world references this sheet yet.'));

      const recBlock = relRefs.length ? h('section.dr-block', h('h3', `In the record · ${relRefs.length}`), h('div.rel', relRefs.map(r => entityRow(r, app)))) : null;

      const presBlock = h('section.dr-block', h('h3', 'Source'),
        h('dl.dl',
          h('dt', 'Drawn by'), h('dd', m.source || a.source || DATA_REQUIRED),
          pres?.row ? [h('dt', 'Presentation'), h('dd', pres.row.title, pres.row.date ? h('div.src', 'Issued ' + pres.row.date) : null)] : null,
          h('dt', 'Registry'), h('dd', credit(a) || DATA_REQUIRED)),
        pres?.doc ? h('div.rel', entityRow('sfDocuments:' + m.sfd, app), pres.doc.url ? h('a', { href: pres.doc.url, target: '_blank', rel: 'noopener' }, h('span.t', 'SharePoint'), h('span', 'Open the presentation'), h('span.go', '↗')) : null) : null,
        pres?.doc ? h('p.small', 'SharePoint opens for people with access to the GCC Technical Office site.') : null);

      const notes = (m.notes || []).length ? h('section.dr-block', h('h3', 'Notes'), h('ul.bullets', m.notes.map(n => h('li', n.text, n.src ? h('div.src', n.src) : null)))) : null;
      const cmp = m.pair ? (S.dr.compare || []).find(c => c.id === m.pair) : null;

      set(aside,
        h('div.dr-aside-handle', h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => toggle() }, h('span.dr-grip', { 'aria-hidden': 'true' }), h('span.dr-handle-txt', 'Sheet details'))),
        h('div.dr-aside-in',
          h('header.dr-aside-head',
            h('span.kicker', [`Sheet ${sheet.no}`, m.kind, m.page].filter(Boolean).join(' · ')),
            h('h1', m.title || a.title),
            m.summary ? h('p.dr-summary', m.summary) : null,
            h('dl.dr-hmeta',
              h('div', h('dt', 'Source'), h('dd', m.source || a.source || DATA_REQUIRED)),
              h('div', h('dt', 'Revision'), h('dd', m.rev || h('span.na', 'Not stated'))),
              h('div', h('dt', 'Date'), h('dd', date || h('span.na', m.group === 'sf' ? DATA_REQUIRED : 'Not stated'))),
              h('div', h('dt', 'Status'), h('dd', st.text ? h('span.status.wrap-ok.status--' + statusTone(st.text), st.text) : h('span.na', DATA_REQUIRED))))),
          selBox,
          zoneList, tagList, placeBlock, recBlock, presBlock, notes,
          cmp ? h('section.dr-block', h('h3', 'Compare'), h('a.btn.btn--sm', { href: app.href('drawings/compare', { pair: cmp.id }) }, cmp.title, icon('arrow', 14))) : null,
          h('nav.dr-aside-nav',
            prev ? h('a', { href: app.href('drawings/' + prev.id) }, h('small', 'Previous'), h('b', prev.m.title || prev.asset.title)) : h('span'),
            next ? h('a', { href: app.href('drawings/' + next.id) }, h('small', 'Next'), h('b', next.m.title || next.asset.title)) : h('span'))));
      function toggle(open = !expanded) {
        expanded = open; aside.classList.toggle('is-open', open);
        aside.querySelector('.dr-aside-handle button').setAttribute('aria-expanded', String(open));
      }

      /* ---- selection ---- */
      function select(q = {}, fly = false) {
        const z = q.zone != null ? zones.find(x => x.id === String(q.zone)) : null;
        let ti = q.tag != null ? (typeof q.tag === 'number' ? q.tag : /^\d+$/.test(q.tag) ? +q.tag : tags.findIndex(t => t.code === q.tag)) : -1;
        const t = ti >= 0 ? tags[ti] : null;
        sel = z ? { zone: z } : t ? { tag: t, ti } : null;
        zoneEls.forEach((g, id) => g.classList.toggle('on', !!z && id === z.id));
        tagEls.forEach((r, k) => r.classList.toggle('on', k === ti && !!t));
        aside.querySelectorAll('[data-zone]').forEach(b => b.classList.toggle('on', !!z && b.dataset.zone === z.id));
        aside.querySelectorAll('[data-tag]').forEach(b => b.classList.toggle('on', !!t && +b.dataset.tag === ti));
        if (!sel) { set(selBox); selBox.hidden = true; return; }
        selBox.hidden = false;
        if (z) {
          const inside2 = placesIn(z), ar = z.area && data.area(z.area);
          const refs = (z.refs || []).filter(r => data.entity(r));
          const zt = tags.filter(tg => inZone(tg, z));
          set(selBox,
            h('div.dr-sel-head', h('span.kicker', z.label ? `Number ${z.label} on the sheet` : 'Space'), h('button.tool', { type: 'button', 'aria-label': 'Clear selection', onclick: () => clear() }, icon('close', 15))),
            h('h2', z.name), h('p', z.text), z.src ? h('p.src', z.src) : null,
            zt.length ? h('p.small', 'Tags in this space: ', zt.map(tg => tg.code).filter((c, k, arr) => arr.indexOf(c) === k).join(' · ')) : null,
            inside2.length || ar ? h('div.dr-sel-go', ar ? h('a.btn.btn--sm.btn--solid', { href: app.href(ar.route || 'area/' + ar.id) }, 'Enter ' + (ar.short || ar.name), icon('arrow', 14)) : null,
              inside2.map(p => h('a.btn.btn--sm', { href: app.href('scene/' + p.id) }, p.title, icon('arrow', 14)))) : null,
            refs.length ? h('div.rel', refs.map(r => entityRow(r, app))) : null);
          if (fly) { const b = bbox(polysOf(z)); const s = viewer.size; const zoom = clamp(Math.min(100 / Math.max(b.w, 1), 100 / Math.max(b.h, 1)) * 0.62, 1, 5); viewer.lookAt({ x: b.cx, y: b.cy, zoom: s ? zoom : 1 }, 700); }
        } else {
          const tz = tagZone(t), fam = familyOf(t.code);
          const famRow = S.dr.tagFamilies?.families?.find(f => f.code === fam);
          const pair = t.code.split('-')[1];
          const reading = famRow ? [famRow.name, famRow.items?.[pair]].filter(Boolean).join(' · ') : '';
          const same = tags.filter(x => x.code === t.code).length;
          set(selBox,
            h('div.dr-sel-head', h('span.kicker', /^[A-Z]{2}-[A-Z]{2}-\d{2}$/.test(t.code) ? 'Item tag' : 'Label on the sheet'), h('button.tool', { type: 'button', 'aria-label': 'Clear selection', onclick: () => clear() }, icon('close', 15))),
            h('h2', h('code.dr-code', t.code)),
            h('p', t.object),
            reading ? h('p.small', 'Reading, inferred from the drawing: ', reading) : null,
            tz ? h('p.small', 'In: ', h('button.dr-inline', { type: 'button', onclick: () => select({ zone: tz.id }, true) }, tz.name)) : null,
            same > 1 ? h('p.small', `Printed ${same} times on this sheet.`) : null);
          if (fly) viewer.lookAt({ x: t.x, y: t.y, zoom: Math.max(viewer.getView().zoom, innerWidth < 700 ? 4 : 3) }, 650);
        }
        if (innerWidth < 900 && fly) toggle(true);
        const qs = z ? { zone: z.id } : t ? { tag: t.code } : null;
        history.replaceState(null, '', app.href('drawings/' + sheet.id, qs));
      }
      function clear() { select({}); history.replaceState(null, '', app.href('drawings/' + sheet.id)); }
      selBox.hidden = true;
      const onKey = e => { if (e.key === 'Escape' && sel && !app.panel.isOpen) clear(); };
      addEventListener('keydown', onKey);
      viewer.ready.then(() => { place(); if (query.zone || query.tag) select(query, true); });

      return {
        select: q => select(q, true),
        destroy() { removeEventListener('keydown', onKey); offChange(); viewer.destroy(); },
      };
    }

    /* ---------------------------------------------------------------- compare */
    function renderCompare(pairId) {
      const list = (S.dr.compare || []).filter(c => data.asset(c.a) && data.asset(c.b));
      const c = list.find(x => x.id === pairId) || list[0];
      app.setCrumbs([{ label: 'Drawings', href: app.href('drawings') }, { label: 'Compare' }]);
      if (!c) { renderMissing('compare'); return; }
      document.title = `Compare: ${c.title} · Drawings · JAZ Grand Marsa`;
      const plates = {};
      const plate = (side, id) => {
        const a = data.asset(id), m = S.dr.drawings?.[id] || {};
        const ov = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'dr-ov dr-ov--hl', 'aria-hidden': 'true' });
        const fig = h('figure.dr-plate',
          h('div.dr-plate-img', { style: { aspectRatio: `${a.w} / ${a.h}` } }, img(pickSrc(a, innerWidth < 900 ? innerWidth : innerWidth / 2), a.title), ov),
          h('figcaption', h('span', h('b', m.title || a.title), h('small', [m.source, m.rev, m.date && fmtDate(m.date)].filter(Boolean).join(' · '))), badge(a, { compact: true }),
            h('a.more', { href: app.href('drawings/' + id) }, 'Open the sheet')));
        plates[side] = { ov, m, a };
        return fig;
      };
      const diffs = c.differences || [];
      let on = -1;
      function highlight(k) {
        on = on === k ? -1 : k;
        listEl.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === on)));
        for (const side of ['a', 'b']) {
          const P = plates[side]; set(P.ov);
          if (on < 0) continue;
          const d = diffs[on];
          for (const zid of d.zones || []) { const z = (P.m.zones || []).find(x => x.id === zid); if (z) for (const pl of polysOf(z)) P.ov.append(svg('polygon', { points: pts(pl), class: 'dr-hl', 'vector-effect': 'non-scaling-stroke' })); }
          for (const code of (side === 'a' ? d.tagsA : d.tagsB) || []) for (const t of (P.m.tags || []).filter(x => x.code === code)) P.ov.append(svg('rect', { x: t.x - t.w / 2 - 0.6, y: t.y - t.h / 2 - 0.8, width: t.w + 1.2, height: t.h + 1.6, class: 'dr-hl dr-hl--tag', 'vector-effect': 'non-scaling-stroke' }));
        }
      }
      const listEl = h('ol.dr-diffs', diffs.map((d, k) => h('li', h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => highlight(k) }, h('span.n.num', String(k + 1).padStart(2, '0')), h('span', d.text)))));
      const refs = [...new Set(c.refs || [])].filter(r => data.entity(r));
      set_(h('div.dr-compare',
        h('header.page-head.wrap', h('span.kicker', 'Drawings · compare'), h('h1.h1', c.title),
          h('p.lead', 'Two Studio Five sheets from the same presentation, side by side. Select a difference to mark it on both plans.'),
          list.length > 1 ? h('div.seg.dr-pairs', { role: 'group', 'aria-label': 'Pair' }, list.map(x => h('a', { href: app.href('drawings/compare', { pair: x.id }), 'aria-current': x.id === c.id ? 'page' : null }, x.title))) : null),
        h('section.wrap.dr-plates', plate('a', c.a), plate('b', c.b)),
        h('section.wrap.dr-cmp-body',
          h('div', h('h2.kicker.dr-h', `What is drawn differently · ${diffs.length}`), listEl, c.same ? h('p.dr-same', c.same) : null,
            h('p.small', 'Read from the two drawings; the sheets carry no dimensions, so nothing here is a measured clearance.')),
          refs.length ? h('div', h('h2.kicker.dr-h', 'In the record'), h('div.rel', refs.map(r => entityRow(r, app)))) : null)));
    }

    function renderMissing(id) {
      app.setCrumbs([{ label: 'Drawings', href: app.href('drawings') }, { label: 'Not available' }]);
      set_(h('section.page-msg', h('span.kicker', 'Not in the drawing set'), h('h1', 'There is no sheet called “' + id + '”'),
        h('p', 'The set lists every drawing the project world holds.'), h('a.btn.btn--solid', { href: app.href('drawings') }, 'Open the drawing set')));
    }
    function set_(node) { set(host, node); }

    await show(route);
    return {
      update: show,
      unmount() { sheetCtl?.destroy?.(); lockScroll(false); },
    };
  },
};
