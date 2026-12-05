// A place in the world. Hosts the stage for the routes  #/area/<areaId>  and  #/scene/<sceneId>?v=<view>.
// Moving from place to place stays inside this view (no remount), so 360 -> 360 is one continuous walk.
import { h } from '../core/dom.js';
import { data } from '../core/data.js';
import { router } from '../core/router.js';
import { createStage } from '../engine/stage.js';
import { openSheet } from '../core/blocks.js';

export default {
  id: 'scene', css: ['world/css/stage.css'], theme: 'dark', immersive: true,
  title: r => { const m = data.sceneMeta(r?.params?.id); return m?.title || data.area(r?.params?.area)?.name || 'Explore'; },

  async mount(root, route, app) {
    let pendingFrom = null, lastArea = null, selfView = false, requested = null;
    const stage = createStage(root, app, {
      tools: [
        { label: 'Project control', icon: 'graph', onClick: ({ scene }) => app.openEntity('area:' + scene.area) },
      ],
      onNavigate(sceneId, viewId, hotspot) { pendingFrom = hotspot; router.go('scene/' + sceneId, viewId ? { v: viewId } : null); },
      onView(sceneId, viewId) { selfView = true; requested = sceneId + '|' + viewId; router.go('scene/' + sceneId, { v: viewId }, { replace: true }); },
      onOpenMap(scene) { if (scene.map?.level === 'zoneb' || scene.map?.level === 'site') { router.go('map/' + scene.map.level, { at: scene.id }); return true; } return false; },
    });
    stage.on('scene', ({ scene, view }) => { crumbs(scene); sheets(scene); theme(view); });
    stage.on('view', ({ scene, view }) => { crumbs(scene); theme(view); placeSheets(); });
    // drawings are shown on paper: the chrome switches to its light theme so it stays readable
    function theme(view) { const k = data.asset(view?.asset)?.kind; app.setTheme(['plan', 'diagram'].includes(k) ? 'light' : 'dark'); }

    // Sheets: structured information an area or a place carries (unit schedule, operator brief ...).
    // They appear as chips on the place and open beside it.
    const sheetBar = h('div.scene-sheets');
    root.append(sheetBar);
    let showAllSheets = false;
    function sheets(scene) {
      const area = data.area(scene.area);
      const list = [...(scene.sheets || []), ...(area?.sheets || [])];
      const MAX = 3, shown = showAllSheets ? list : list.slice(0, MAX);
      sheetBar.replaceChildren(...shown.map(sh => h('button.chip', { type: 'button', onclick: () => openSheet(sh, app, area?.name || '') }, sh.label)),
        ...(list.length > MAX ? [h('button.chip.chip--more', { type: 'button', 'aria-expanded': String(showAllSheets), onclick: () => { showAllSheets = !showAllSheets; sheets(scene); } }, showAllSheets ? 'Fewer sheets' : `All sheets (${list.length})`)] : []));
      sheetBar.hidden = !list.length;
      placeSheets();
    }
    // the sheets sit right under the title block, whatever its height
    function placeSheets() {
      requestAnimationFrame(() => {
        const head = root.querySelector('.stage-head'); if (!head || innerWidth <= 820) { sheetBar.style.top = ''; return; }
        const r = head.getBoundingClientRect(), base = root.getBoundingClientRect().top;
        sheetBar.style.top = Math.round(r.bottom - base + 16) + 'px';
      });
    }
    addEventListener('resize', placeSheets);

    function crumbs(scene) {
      const area = data.area(scene.area);
      app.setCrumbs([area && { label: area.name, href: app.href('area/' + area.id) }, { label: scene.title }].filter(Boolean));
      document.title = `${scene.title} · ${area?.name || ''} · JAZ Grand Marsa`;
      if (area && lastArea !== area.id) { if (lastArea !== null) app.toast('Entering ' + area.name); lastArea = area.id; }
    }

    async function show({ params, query }) {
      if (selfView) { selfView = false; return; }               // the stage already switched the view itself
      let id = params.id;
      if (params.area) {
        const area = data.area(params.area);
        if (!area) return notHere(`There is no area called “${params.area}”.`);
        if (!area.entry) return router.go(area.route || 'map', null, { replace: true });
        return router.go('scene/' + area.entry, query, { replace: true });
      }
      if (!data.sceneMeta(id)) return notHere(`There is no place called “${id}”.`);
      const from = pendingFrom; pendingFrom = null;
      // skip only a repeat of the request already being shown (a walk may still be in flight: compare
      // with what was last requested, not with what the stage shows yet)
      const key = id + '|' + (query.v || '');
      if (requested === key || (!query.v && requested?.startsWith(id + '|'))) return;
      requested = key;
      const ok = await stage.open(id, { view: query.v, state: query.state, time: query.time, stop: query.stop, from, transition: from ? 'walk' : undefined });
      if (ok === false && requested === key) requested = null;
    }
    function notHere(msg) {
      app.setCrumbs([{ label: 'Not available' }]);
      root.append(h('section.page-msg.on-image', { style: { position: 'absolute', inset: '0', zIndex: 5, background: 'var(--night)' } },
        h('span.kicker', 'Not part of the project world'), h('h1', 'This place is not available'), h('p', msg),
        h('a.btn', { href: app.href('map') }, 'Back to the Master Plan')));
    }
    await show(route);
    return { update: show, unmount() { removeEventListener('resize', placeSheets); stage.destroy(); app.setAudioZone('none'); } };
  },
};
