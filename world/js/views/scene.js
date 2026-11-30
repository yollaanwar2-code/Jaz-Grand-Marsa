// Scene manager: 360° pano or still, existing / proposed / concept and day / dusk / night states, hotspots, walking.
import { Pano, Still } from '../pano.js';

const STATE_LABEL = { existing: 'Existing', proposed: 'Proposed', concept: 'GCC concept' };
const TIME_LABEL = { day: 'Day', sunset: 'Sunset', dusk: 'Dusk', night: 'Night' };
let viewer = null, token = 0;

export default {
  name: 'scene',
  match: p => p[0] === 'scene',
  async mount(el, route, ctx) {
    const { h } = ctx.ui, { store } = ctx, my = ++token;
    const scene = store.scenes.get(route.path[1]);
    if (!scene) { el.append(h('div', { class: 'w-paper' }, h('div', { class: 'w-wrap' }, h('p', { class: 'empty' }, 'This place is not available yet.'), h('a', { class: 'w-btn', href: '#/map' }, 'Back to the master plan')))); return; }
    const area = store.areas.get(scene.areaId) || {};
    el.classList.add('immersive');
    const stage = h('div', { class: 'stage fade' }); el.append(stage);
    const cap = h('div', { class: 'cap' }); const cardHost = h('div'); stage.append(cap);
    let view = store.pickView(scene, route.query.v);
    let fading = false;

    const leave = (hash) => { if (fading) return; fading = true; stage.classList.add('fade'); setTimeout(() => ctx.go(hash), 230); };

    const onHotspot = (hs) => {
      if (hs.type === 'move' && hs.to) {
        const wantState = hs.toView || (view && view.state);
        leave(store.sceneUrl(hs.to, wantState));
      } else if (hs.type === 'enter' && hs.href) leave(hs.href);
      else if (hs.type === 'info') showCard(hs);
    };
    const showCard = hs => {
      cardHost.replaceChildren(h('div', { class: 'card' }, h('button', { onclick: () => cardHost.replaceChildren() }, 'Close'), h('span', { class: 'w-label', style: { color: 'rgba(255,255,255,.7)' } }, 'Detail'), h('h4', null, hs.label || ''), h('p', null, hs.text || '')));
    };

    async function render(v) {
      view = v; cardHost.replaceChildren();
      const asset = store.asset(v.asset);
      stage.classList.toggle('paperfit', v.fit === 'contain');
      stage.style.top = v.fit === 'contain' ? 'var(--bar)' : '0';
      if (viewer) { viewer.destroy(); viewer = null; }
      stage.querySelectorAll('.veil').forEach(x => x.remove());
      if (!asset) { stage.append(h('p', { class: 'empty', style: { padding: '120px 24px', color: '#fff' } }, 'This view is not available yet.')); stage.classList.remove('fade'); return; }
      const hsList = (scene.hotspots || []).filter(x => !x.view || x.view === v.id);
      try {
        if (v.mode === 'pano') {
          viewer = new Pano(stage, {});
          await viewer.load(store.src(asset.src), { yaw: v.yaw, pitch: v.pitch, fov: v.fov });
          if (my !== token) return;
          viewer.setHotspots(hsList, onHotspot);
        } else {
          viewer = new Still(stage, { fit: v.fit || 'cover', alt: asset.title });
          await viewer.load(store.src(asset.src));
          if (my !== token) return;
          viewer.setHotspots(hsList, onHotspot);
        }
      } catch (e) {
        console.warn(e); stage.append(h('p', { class: 'empty', style: { padding: '120px 24px', color: v.fit === 'contain' ? '#141414' : '#fff' } }, 'This view could not be loaded.'));
      }
      if (v.fit !== 'contain') stage.insertBefore(h('div', { class: 'veil' }), stage.querySelector('.hs-layer'));
      stage.append(cap, cardHost);
      cap.replaceChildren(h('span', { class: 'w-label' }, area.short || area.name || ''), h('h2', null, scene.title), scene.caption ? h('p', null, scene.caption) : null);
      requestAnimationFrame(() => stage.classList.remove('fade'));
      store.markVisited(scene.id);
      chromeFor(v);
      preload();
    }

    function chromeFor(v) {
      const asset = store.asset(v.asset);
      const states = [...new Set((scene.views || []).map(x => x.state))];
      const times = [...new Set((scene.views || []).filter(x => x.state === v.state).map(x => x.time).filter(Boolean))];
      const switches = [];
      if (states.length > 1) switches.push({ id: 'state', label: 'State', value: v.state, options: states.map(s => ({ id: s, label: STATE_LABEL[s] || s })), onChange: s => render(store.pickView(scene, s)).then(sync) });
      if (times.length > 1) switches.push({ id: 'time', label: 'Time of day', value: v.time, options: times.map(t => ({ id: t, label: TIME_LABEL[t] || t })), onChange: t => { const nv = (scene.views || []).find(x => x.state === v.state && x.time === t); if (nv) render(nv).then(sync); } });
      ctx.chrome.set({
        theme: v.fit === 'contain' ? 'paper' : 'dark',
        crumbs: [{ label: 'Master plan', href: '#/map' }, { label: area.short || area.name || 'Area', href: `#/area/${scene.areaId}` }, { label: scene.title }],
        provenance: asset ? store.label(asset) : null,
        switches, dossier: { areaId: scene.areaId }, audio: scene.audio || null
      });
    }
    const sync = () => { try { history.replaceState(null, '', `#/scene/${scene.id}?v=${view.id}`); } catch (e) { } };

    function preload() {
      (scene.hotspots || []).filter(x => x.type === 'move' && x.to).slice(0, 4).forEach(x => {
        const t = store.scenes.get(x.to), tv = t && store.pickView(t, view.state), a = tv && store.asset(tv.asset);
        if (a) { const i = new Image(); i.src = store.src(a.src); }
      });
    }

    ctx.chrome.set({ theme: 'dark', crumbs: [{ label: 'Master plan', href: '#/map' }, { label: scene.title }], dossier: { areaId: scene.areaId } });
    if (!view) { stage.append(h('p', { class: 'empty', style: { padding: '120px 24px', color: '#fff' } }, 'This place has no view yet.')); stage.classList.remove('fade'); return; }
    await render(view);
  },
  unmount() { token++; if (viewer) { viewer.destroy(); viewer = null; } }
};
