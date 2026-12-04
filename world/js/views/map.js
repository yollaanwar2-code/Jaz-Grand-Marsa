// The Master Plan: the world map of the project. Every area of the world is a pin or a region on
// a real drawing (Studio Five master plan for Zone B) or on the satellite image of the existing
// site. Select an area to see what it is and where it stands; enter it to explore.
//
// Routes: #/map (default level), #/map/zoneb, #/map/site ; ?area=<id> selects an area, ?at=<sceneId>
// marks the place the visitor has just come back from.
// Data: world/data/map.json (levels, regions, labels), areas (pins, polygons), scene index (viewpoints).
import { h, set, icon, img, clamp } from '../core/dom.js';
import { data } from '../core/data.js';
import { router } from '../core/router.js';
import { progress } from '../core/progress.js';
import { badge, credit } from '../core/labels.js';
import { statusTone, NOT_AVAILABLE } from '../core/format.js';
import { createPlanView } from '../engine/flat.js';
import { pickSrc } from '../engine/stage.js';

// Staff Accommodation is outside the current resort masterplan (a separate future workstream), so its group is not listed here.
const GROUPS = [['resort', 'The resort · Zone B'], ['site', 'Site'], ['technical', 'Infrastructure']];
const poly = pts => pts.map(p => p.join(',')).join(' ');
const SVGNS = 'http://www.w3.org/2000/svg';

export default {
  id: 'map', title: 'Master Plan', css: ['world/css/map.css'], theme: 'light', immersive: true,

  async mount(root, route, app) {
    const cfg = await data.loadOptional('map', { default: 'zoneb', levels: [{ id: 'zoneb', tab: 'Master plan', title: 'Master plan', asset: 'plan-masterplan', theme: 'light' }, { id: 'site', tab: 'Site today', title: 'The site today', asset: 'sat-layout', theme: 'dark' }] });
    const tours = (await data.loadOptional('tours', { tours: [] })).tours || [];
    const areas = data.areas;
    let level = null, viewer = null, off = null, selected = null, pins = [], dots = [], svg = null;

    const stageEl = h('div.map-stage');
    const pinLayer = h('div.map-pins');
    const rail = h('aside.map-rail', { 'aria-label': 'Areas of the project' });
    const card = h('section.map-card', { hidden: true, 'aria-live': 'polite' });
    const foot = h('div.map-foot');
    const wrap = h('div.map', stageEl, pinLayer, foot, rail, card);
    root.append(wrap);
    app.setCrumbs([]);
    app.setAudioZone('site');

    const levelOf = a => a.map?.level || 'zoneb';
    const scenesOf = areaId => Object.entries(data.sceneIndex).filter(([, m]) => m.area === areaId);
    const count = areaId => { const s = progress.stats(areaId); return s.total ? `${s.visited}/${s.total}` : ''; };

    /* ---------- rail: the list of areas ---------- */
    function drawRail() {
      const st = progress.stats();
      set(rail,
        h('header.map-rail-head',
          h('span.kicker', 'The world map'), h('h1', 'Master Plan'),
          h('p', 'Choose an area, enter it, explore, and come back here at any time.'),
          h('div.seg.map-levels', { role: 'group', 'aria-label': 'Map' }, cfg.levels.map(l => h('button', { type: 'button', 'aria-pressed': String(l.id === level.id), onclick: () => router.go('map/' + l.id) }, l.tab || l.title)))),
        h('div.map-rail-list',
          GROUPS.map(([g, label]) => { const list = areas.filter(a => (a.group || 'resort') === g); if (!list.length) return null;
            return h('section', h('h2.kicker', label), h('ul', list.map(a => h('li', h('button', { type: 'button', class: selected?.id === a.id ? 'on' : '', dataset: { area: a.id }, onclick: () => select(a.id), onmouseenter: () => hover(a.id, true), onmouseleave: () => hover(a.id, false) },
              h('span.n', String(areas.indexOf(a) + 1).padStart(2, '0')), h('b', a.name), h('i', count(a.id)))))));
          })),
        h('footer.map-rail-foot',
          h('div.map-prog', h('span.kicker', 'Free exploration'), h('span.small', st.total ? `${st.visited} of ${st.total} places explored` : ''), h('i', h('i', { style: { width: st.pct + '%' } }))),
          tours.length ? h('div.map-tours', tours.slice(0, 3).map(t => h('button.btn.btn--sm', { type: 'button', onclick: () => app.startTour(t.id) }, icon('route', 14), `${t.title}${t.minutes ? ' · ' + t.minutes + ' min' : ''}`))) : null));
    }

    /* ---------- the drawing ---------- */
    function openLevel(id) {
      const next = cfg.levels.find(l => l.id === id) || cfg.levels.find(l => l.id === cfg.default) || cfg.levels[0];
      if (level && next.id === level.id) return;
      level = next; off?.(); viewer?.destroy(); pins = []; dots = [];
      const a = data.asset(level.asset);
      wrap.dataset.level = level.id; wrap.classList.toggle('map--dark', level.theme === 'dark');
      app.setTheme(level.theme || 'light');
      if (!a) { set(stageEl, h('div.page-msg', h('span.kicker', NOT_AVAILABLE), h('p', 'The drawing for this map is not registered.'))); return; }
      viewer = createPlanView(stageEl, { src: pickSrc(a, innerWidth * 1.5), lo: a.thumb, w: a.w, h: a.h, maxZoom: 6, padding: innerWidth < 900 ? 0.03 : 0.07, label: `${level.title}. Drag to move, scroll to zoom, select an area to enter it.`, alt: a.title });
      // regions (drawn in the image's own percent space, so they stay glued to the drawing)
      svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('map-regions');
      viewer.overlay.append(svg);
      const region = (pts, cls, onclick, title) => { const p = document.createElementNS(SVGNS, 'polygon'); p.setAttribute('points', poly(pts)); p.setAttribute('class', cls); p.setAttribute('vector-effect', 'non-scaling-stroke'); if (title) { const t = document.createElementNS(SVGNS, 'title'); t.textContent = title; p.append(t); } p.addEventListener('click', () => { if (!viewer.wasDragged) onclick(); }); svg.append(p); return p; };
      for (const a2 of areas.filter(x => levelOf(x) === level.id)) for (const pts of [a2.map?.polygon, ...(a2.map?.polygons || [])].filter(Boolean)) region(pts, 'map-region', () => select(a2.id), a2.name).dataset.area = a2.id;
      for (const r of level.regions || []) for (const pts of r.polygons || []) region(pts, 'map-region map-region--link', () => (r.area ? select(r.area) : r.to ? router.go(r.to) : null), r.label).dataset.region = r.id;

      // pins: areas on this level, labels, and regions that lead elsewhere
      const mk = (pos, node) => { pins.push({ pos, node }); return node; };
      set(pinLayer,
        (level.labels || []).map(l => mk(l, h('span.map-label', { class: l.kind ? 'map-label--' + l.kind : '' }, l.text))),
        (level.regions || []).filter(r => r.pin).map(r => mk(r.pin, h('button.map-jump', { type: 'button', onclick: () => (r.area ? select(r.area) : router.go(r.to)) }, h('span', r.label), icon('arrow', 14)))),
        areas.filter(a2 => levelOf(a2) === level.id && a2.map?.pin).map(a2 => mk(a2.map.pin, h('button.map-pin', { type: 'button', dataset: { area: a2.id }, 'aria-label': `${a2.name}. Select to see the area.`, onclick: () => select(a2.id), ondblclick: () => enter(a2), onmouseenter: () => hover(a2.id, true), onmouseleave: () => hover(a2.id, false) },
          h('span.map-pin-dot', a2.map.legend || String(areas.indexOf(a2) + 1).padStart(2, '0')), h('span.map-pin-label', a2.short || a2.name)))));
      off = viewer.onChange(place); place();
      const a0 = data.asset(level.asset);
      set(foot, badge(a0, { compact: false }), h('span.map-credit', [level.note || a0.title, credit(a0)].filter(Boolean).join(' · ')));
      drawRail();
    }
    function place() {
      const W = pinLayer.clientWidth;
      for (const { pos, node } of pins.concat(dots)) {
        const p = viewer.project(pos); let x = p.x;
        // a text label or jump button near the edge of the frame slides inwards instead of being cut off
        if (node.matches('.map-label,.map-jump')) { const half = node.offsetWidth / 2 + 8; x = Math.min(Math.max(x, Math.min(x + half, half)), Math.max(x - half, W - half)); }
        node.style.transform = `translate3d(${x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
      }
      pinLayer.dataset.zoom = viewer.getView().zoom > 1.7 ? 'near' : 'far';
    }
    function hover(id, on) {
      svg?.querySelectorAll(`[data-area="${id}"]`).forEach(p => p.classList.toggle('is-hover', on));
      pinLayer.querySelector(`.map-pin[data-area="${id}"]`)?.classList.toggle('is-hover', on);
    }

    /* ---------- selecting and entering ---------- */
    function enter(a) { router.go(a.route || 'area/' + a.id); }
    function select(id, { fly = true, quiet = false } = {}) {
      const a = data.area(id); if (!a) return;
      if (levelOf(a) !== level.id) { router.go('map/' + levelOf(a), { area: id }); return; }
      selected = a;
      rail.querySelectorAll('button[data-area]').forEach(b => b.classList.toggle('on', b.dataset.area === id));
      pinLayer.querySelectorAll('.map-pin').forEach(b => b.classList.toggle('on', b.dataset.area === id));
      svg?.querySelectorAll('.map-region').forEach(p => p.classList.toggle('on', p.dataset.area === id));
      if (fly && a.map?.pin) viewer.lookAt({ x: a.map.pin.x, y: a.map.pin.y, zoom: a.map.zoom || 2.1 }, 900);
      // viewpoints of this area on this drawing
      dots.forEach(d => d.node.remove());
      dots = scenesOf(id).filter(([, m]) => m.map && m.map.level === level.id).map(([sid, m]) => {
        const node = h('button.map-dot', { type: 'button', class: progress.seen(sid) ? 'is-seen' : '', 'aria-label': `Go to ${m.title}`, onclick: () => router.go('scene/' + sid) }, h('span', m.title));
        pinLayer.append(node); return { pos: m.map, node };
      });
      place();
      const cover = data.asset(a.cover), scs = scenesOf(id), st = a.status || {};
      const has360 = scs.some(([, m]) => data.asset(m.cover)?.kind === 'pano360');
      set(card,
        h('button.tool.map-card-x', { type: 'button', 'aria-label': 'Close', onclick: deselect }, icon('close', 16)),
        cover ? h('figure.map-card-img', img(cover.thumb || pickSrc(cover, 480), cover.title || a.name), badge(cover, { compact: true })) : null,
        h('div.map-card-body',
          h('span.kicker', a.kicker || ''), h('h2', a.name), a.summary ? h('p', a.summary) : null,
          st.stage || st.text ? h('p.map-card-status', st.stage ? h('span.status.wrap-ok.status--' + statusTone(st.stage), st.stage) : null, st.text ? h('span', st.text) : null) : null,
          (a.facts || []).length ? h('dl.dl', a.facts.slice(0, 3).flatMap(f => [h('dt', f.label), h('dd', f.value)])) : null,
          h('div.map-card-act',
            h('button.btn.btn--solid', { type: 'button', onclick: () => enter(a) }, a.entry ? (has360 ? 'Enter · 360°' : 'Enter') : 'Open', icon('arrow', 15)),
            h('button.btn.btn--quiet', { type: 'button', onclick: () => app.openEntity('area:' + a.id) }, 'Project control')),
          scs.length ? h('p.small', `${scs.length} ${scs.length === 1 ? 'place' : 'places'} to explore${count(id) ? ' · ' + count(id) + ' visited' : ''}`) : null));
      card.hidden = false; requestAnimationFrame(() => card.classList.add('on'));
      wrap.classList.add('has-card');
      if (!quiet) router.go('map/' + level.id, { area: id }, { replace: true });
    }
    function deselect() {
      selected = null; card.classList.remove('on'); card.hidden = true; wrap.classList.remove('has-card');
      dots.forEach(d => d.node.remove()); dots = [];
      rail.querySelectorAll('button.on').forEach(b => b.classList.remove('on'));
      pinLayer.querySelectorAll('.map-pin.on').forEach(b => b.classList.remove('on'));
      svg?.querySelectorAll('.map-region.on').forEach(p => p.classList.remove('on'));
      viewer?.lookAt({ x: 50, y: 50, zoom: 1 }, 800);
      history.replaceState(null, '', router.href('map/' + level.id));
    }

    function show({ params, query }) {
      const at = query.at && data.sceneMeta(query.at);
      const wantLevel = params.level || (at?.map?.level) || (query.area && data.area(query.area) && levelOf(data.area(query.area))) || level?.id || cfg.default;
      openLevel(wantLevel);
      const areaId = query.area || at?.area;
      if (areaId && data.area(areaId) && levelOf(data.area(areaId)) === level.id) { if (selected?.id !== areaId) viewer.full.then(() => select(areaId, { quiet: true })); }
      else if (selected && !query.area) deselect();
      document.title = `${level.title} · Master Plan · JAZ Grand Marsa`;
    }
    const offProg = app.bus.on('progress', () => drawRail());
    addEventListener('keydown', onKey);
    function onKey(e) { if (e.key === 'Escape' && selected && !app.panel.isOpen) deselect(); if (e.key === 'Enter' && selected && document.activeElement?.closest('.map-pin,.map-rail-list')) enter(selected); }
    show(route);
    return { update: show, unmount() { removeEventListener('keydown', onKey); offProg(); off?.(); viewer?.destroy(); } };
  },
};
