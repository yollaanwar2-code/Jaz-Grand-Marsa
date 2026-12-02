// The scene manager. A "place" (scene) is shown through one of its views; a view is one image of
// that place in one project state (current site / Studio Five proposed / GCC concept) at one time
// of day. The stage picks the right viewer for the image (360 panorama, still viewpoint, drawing),
// draws the hotspots, says what the image is (provenance badge, from the asset registry), offers
// the states and times that really exist, shows where you are (minimap, viewpoint rail) and walks
// you from place to place.
//
//   const stage = createStage(container, app, { hud:{...}, tools:[...], onNavigate(sceneId, viewId, hotspot) })
//   await stage.open('pool-main', { view, state, time, look, transition:'walk'|'fade'|'cut' })
//   stage.setState('current'); stage.setTime('night'); stage.setView(id); stage.lookAt({...}); stage.goStop(id)
//   stage.on('scene'|'view'|'info'|'hotspot', fn); stage.destroy()
import { h, $, icon, img, clamp, reducedMotion, isTouch, loadImage, set } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { data } from '../core/data.js';
import { progress } from '../core/progress.js';
import { badge, credit, provenance, STATES, TIMES } from '../core/labels.js';
import { NOT_AVAILABLE } from '../core/format.js';
import { createPano } from './pano.js';
import { createStill, createPlanView } from './flat.js';

const MAP_ASSET = { zoneb: 'plan-masterplan', site: 'sat-layout' };
const HOT_ICON = { nav: 'walk', info: 'plus', look: 'eye', data: 'doc', plan: 'plan', link: 'arrow' };
const isPano = a => a?.kind === 'pano360';
const isPlan = a => ['plan', 'satellite', 'diagram'].includes(a?.kind);

/** Best file for a flat asset at the current viewport. */
export function pickSrc(asset, cssWidth = innerWidth) {
  if (!asset) return '';
  const want = cssWidth * Math.min(devicePixelRatio || 1, 2);
  const set = Object.entries(asset.srcset || {}).map(([w, f]) => [+w, f]).sort((a, b) => a[0] - b[0]);
  for (const [w, f] of set) if (w >= want * 0.85) return f;
  return asset.src;
}

export function createStage(container, app, opts = {}) {
  const hud = { title: true, states: true, times: true, rail: true, minimap: true, tools: true, hint: true, ...(opts.hud || {}) };
  const listeners = {};
  const emit = (e, p) => (listeners[e] || []).forEach(fn => { try { fn(p); } catch (err) { console.error('[stage]', e, err); } });

  const el = h('div.stage');
  const layers = h('div.stage-layers');
  const hot = h('div.stage-hot', { 'aria-label': 'Things to see and places to go from here' });
  const head = h('header.stage-head');
  const prov = h('div.stage-prov');
  const sw = h('div.stage-switch');
  const tools = h('div.stage-tools');
  const rail = h('nav.stage-rail', { 'aria-label': 'Viewpoints in this area' });
  const mini = h('div.stage-mini');
  const card = h('aside.stage-card', { hidden: true, 'aria-live': 'polite' });
  const hint = h('div.stage-hint', { hidden: true });
  const loading = h('div.stage-loading', { hidden: true }, h('i'), h('span', 'Loading'));
  const veil = h('div.stage-veil');
  el.append(layers, veil, hot, h('div.stage-hud', head, prov, sw, tools, mini, rail, card, hint), loading);
  container.append(el);

  const pref = { state: opts.state || null, time: opts.time || null };
  let scene = null, view = null, asset = null, viewer = null, layer = null, offChange = null, token = 0, destroyed = false;
  let hotEls = [], openInfo = null, railScenes = [];

  /* ---------- choosing a view ---------- */
  function chooseView(sc, want = {}) {
    const vs = sc.views || [];
    if (want.view) { const v = vs.find(x => x.id === want.view); if (v) return v; }
    const st = want.state || pref.state, tm = want.time || pref.time;
    const byState = st ? vs.filter(v => v.state === st) : [];
    if (byState.length) return byState.find(v => tm && v.time === tm) || byState.find(v => v.id === sc.defaultView) || byState[0];
    return vs.find(v => v.id === sc.defaultView) || vs[0];
  }

  /* ---------- opening a place ---------- */
  async function open(sceneId, o = {}) {
    const my = ++token;
    closeInfo();
    let sc;
    try { sc = await data.scene(sceneId); } catch (e) { sc = null; }
    if (my !== token || destroyed) return false;
    if (!sc) { fail(`This place (“${sceneId}”) is not in the project world.`); return false; }
    const v = chooseView(sc, o);
    const a = v && data.asset(v.asset);
    if (!v || !a) { scene = sc; fail('The image for this place is not registered.'); return false; }
    const sameScene = scene && scene.id === sc.id;
    const prev = { viewer, layer, offChange, asset, view };
    const prevView = viewer && sameScene && isPano(prev.asset) && isPano(a) ? viewer.getView() : null;

    // walk: turn towards where we are going, lean in, then cross to the new place
    const transition = reducedMotion() ? 'cut' : (o.transition || (prev.viewer ? (sameScene ? 'fade' : 'walk') : 'fade'));
    if (prev.viewer && transition === 'walk' && o.from) {
      hot.classList.add('is-out');
      const f = o.from, cur = prev.viewer.getView();
      if (prev.viewer.kind === 'pano' && typeof f.yaw === 'number') prev.viewer.lookAt({ yaw: f.yaw, pitch: (f.pitch ?? 0) * 0.5, fov: Math.max(40, cur.fov - 30) }, 620);
      else if (typeof f.x === 'number') prev.viewer.lookAt({ x: f.x, y: f.y, zoom: Math.min(2.4, (cur.zoom || 1) * 1.5) }, 620);
      await wait(360);
      if (my !== token) return false;
    }

    scene = sc; view = v; asset = a;
    pref.state = v.state; if (v.time) pref.time = v.time;
    const newLayer = h('div.stage-layer');
    layers.append(newLayer);
    const limited = !!a.limits?.yawExtent;   // a panorama that is not a full wrap-around capture
    loading.hidden = false; loading.lastChild.textContent = isPano(a) ? (limited ? 'Loading panorama' : 'Loading 360°') : 'Loading';
    const initial = o.look || prevView || v.initial || {};
    let nv;
    try {
      if (isPano(a)) {
        const target = { yaw: initial.yaw ?? 0, pitch: initial.pitch ?? 0, fov: initial.fov ?? 92 };
        nv = createPano(newLayer, { src: a.src, lo: a.lo, initial: transition === 'walk' ? { ...target, fov: clamp(target.fov - 16, 38, 108) } : target, water: v.water || [], limits: a.limits || undefined, idleMotion: true, label: `${sc.title}: ${limited ? 'panoramic view' : '360° view'}. Drag to look around.` });
        if (transition === 'walk') nv.ready.then(() => nv.lookAt(target, 1300));
      } else if (isPlan(a)) {
        nv = createPlanView(newLayer, { src: pickSrc(a, innerWidth * 2), lo: a.thumb, w: a.w, h: a.h, initial: v.initial, padding: v.sheet ? 0.015 : undefined, label: `${sc.title}: drawing. Drag to move, scroll to zoom.`, alt: a.title });
      } else {
        nv = createStill(newLayer, { src: pickSrc(a), lo: a.thumb, w: a.w, h: a.h, initial: v.initial, drift: o.look ? null : v.drift, idleMotion: true, label: `${sc.title}: image view. Drag to look around.`, alt: a.title });
      }
    } catch (e) { console.error('[stage] viewer', e); newLayer.remove(); fail('This view could not be shown on this device.'); return false; }
    viewer = nv; layer = newLayer;
    el.dataset.kind = nv.kind; el.dataset.state = v.state; el.classList.toggle('is-light', isPlan(a));
    el.classList.toggle('is-sheet', !!v.sheet);   // a full drawing sheet carries its own title block

    const ok = await nv.ready;
    if (my !== token || destroyed) { nv.destroy(); newLayer.remove(); return false; }
    if (ok === false) { loading.hidden = true; nv.destroy(); newLayer.remove(); viewer = prev.viewer; layer = prev.layer; fail('This image could not be loaded.', true); return false; }
    nv.full.then(() => { if (viewer === nv) loading.hidden = true; });

    // cross-fade layers
    requestAnimationFrame(() => newLayer.classList.add('on'));
    if (prev.viewer) {
      prev.offChange?.(); prev.layer.classList.add('is-leaving');
      const old = prev; setTimeout(() => { old.viewer.destroy(); old.layer.remove(); }, transition === 'cut' ? 0 : 900);
    }
    el.classList.remove('has-error');
    $('.stage-error', el)?.remove();

    buildHotspots(); buildHead(); buildProv(); buildSwitch(); buildTools(); buildMini();
    await buildRail();
    if (my !== token) return false;
    offChange = nv.onChange(place); place();
    hot.classList.remove('is-out');
    showHint();

    const first = progress.visit(sc.id);
    app.setAudioZone?.(sc.audio || data.area(sc.area)?.audio || 'none');
    bus.emit('scene', { scene: sc, view: v, first, stage: api });
    emit(sameScene ? 'view' : 'scene', { scene: sc, view: v });
    if (o.stop) goStop(o.stop);
    return true;
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));

  function fail(msg, keepOld = false) {
    loading.hidden = true;
    if (!keepOld) { hot.replaceChildren(); hotEls = []; }
    el.classList.add('has-error');
    $('.stage-error', el)?.remove();
    const others = (scene?.views || []).filter(v => v !== view && data.asset(v.asset));
    el.append(h('div.stage-error', h('span.kicker', NOT_AVAILABLE), h('p', msg),
      h('div.chips', others.slice(0, 3).map(v => h('button.chip', { type: 'button', onclick: () => setView(v.id) }, provenance(data.asset(v.asset)).short)),
        h('a.chip', { href: app.href('map') }, 'Back to the Master Plan'))));
  }

  /* ---------- hotspots ---------- */
  function buildHotspots() {
    hotEls = (view.hotspots || []).map(hs => {
      const seenKey = `${scene.id}/${view.id}/${hs.id}`;
      const label = hs.label || hs.title || '';
      const b = h('button.hs', { type: 'button', class: `hs--${hs.type}` + (hs.type === 'info' && progress.seenSpot(seenKey) ? ' is-seen' : ''), 'aria-label': (hs.type === 'nav' ? 'Go: ' : hs.type === 'info' ? 'Detail: ' : '') + label, dataset: { id: hs.id, type: hs.type } },
        h('span.hs-dot', icon(HOT_ICON[hs.type] || 'plus', hs.type === 'nav' ? 20 : 14)), label ? h('span.hs-label', label) : null);
      b.addEventListener('click', e => { e.stopPropagation(); activate(hs, b, seenKey); });
      b.addEventListener('focus', () => { const p = viewer.project(hs); if (!p.visible) viewer.lookAt(isPano(asset) ? { yaw: hs.yaw, pitch: hs.pitch } : { x: hs.x, y: hs.y }, 500); });
      return { hs, b };
    });
    set(hot, ...hotEls.map(x => x.b));
  }
  function place() {
    if (!viewer) return;
    const W = el.clientWidth, H = el.clientHeight;
    for (const { hs, b } of hotEls) {
      const p = viewer.project(hs);
      const vis = p.visible && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40;
      if (vis) { b.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; if (b.hidden) b.hidden = false; }
      else if (!b.hidden) b.hidden = true;
    }
    if (miniCone && isPano(asset) && scene.map && typeof scene.map.bearing0 === 'number') miniCone.style.transform = `rotate(${(scene.map.bearing0 + viewer.getView().yaw).toFixed(1)}deg)`;
  }
  function activate(hs, b, seenKey) {
    emit('hotspot', { hotspot: hs, scene, view });
    if (hs.type === 'nav') {
      if (opts.onNavigate) opts.onNavigate(hs.to, hs.toView || null, hs); else open(hs.to, { view: hs.toView, transition: 'walk', from: hs });
    } else if (hs.type === 'info') {
      if (progress.found(seenKey)) b.classList.add('is-seen');
      viewer.lookAt(isPano(asset) ? { yaw: hs.yaw, pitch: clamp(hs.pitch + 4, -80, 80) } : { x: hs.x, y: hs.y }, 700);
      showInfo(hs);
    } else if (hs.type === 'look') { closeInfo(); viewer.lookAt({ yaw: hs.yaw, pitch: hs.pitch, fov: hs.fov, x: hs.x, y: hs.y, zoom: hs.zoom }, 1100); }
    else if (hs.type === 'data') app.openEntity(hs.ref);
    else if (hs.type === 'plan') openPlan(hs.asset, hs.at, hs.label);
    else if (hs.type === 'link' && hs.route) app.go(hs.route);
  }
  function showInfo(hs) {
    openInfo = hs.id;
    const all = (view.hotspots || []).filter(x => x.type === 'info'), i = all.indexOf(hs);
    set(card, 
      h('div.stage-card-top', h('span.kicker', hs.topic ? String(hs.topic) : 'Detail', all.length > 1 ? ` · ${i + 1} of ${all.length}` : ''), h('button.tool', { type: 'button', 'aria-label': 'Close', onclick: closeInfo }, icon('close', 16))),
      h('h3', hs.title), h('p', hs.text), hs.src ? h('p.src', hs.src) : null,
      h('div.stage-card-foot',
        hs.ref ? h('button.more', { type: 'button', onclick: () => app.openEntity(hs.ref) }, 'Project record') : null,
        all.length > 1 ? h('button.more', { type: 'button', onclick: () => { const n = all[(i + 1) % all.length]; const t = hotEls.find(x => x.hs === n); activate(n, t.b, `${scene.id}/${view.id}/${n.id}`); } }, 'Next detail') : null));
    card.hidden = false; requestAnimationFrame(() => card.classList.add('on'));
    viewer.setIdleMotion(false);
    hotEls.forEach(x => x.b.classList.toggle('is-open', x.hs === hs));
    emit('info', { hotspot: hs, scene, view });
  }
  function closeInfo() { if (openInfo) viewer?.setIdleMotion(true); openInfo = null; card.classList.remove('on'); card.hidden = true; hotEls.forEach(x => x.b.classList.remove('is-open')); }

  /** A drawing opened beside the place, with a marker where the place is. */
  function openPlan(assetId, at, title) {
    if (opts.onOpenPlan && opts.onOpenPlan(assetId, at) !== false) return;
    const a = data.asset(assetId); if (!a) return app.toast('This drawing is not registered');
    const box = h('div.stage-planbox');
    const body = app.panel.open({ kicker: provenance(a).label, title: a.title || title || 'Drawing', wide: true, body: [box, h('p.src', credit(a))],
      foot: [h('a.btn.btn--sm', { href: app.href('drawings/' + a.id), onclick: () => app.panel.close() }, 'Open in Drawings')], onClose: () => pv?.destroy() });
    const pv = createPlanView(box, { src: pickSrc(a, 1400), lo: a.thumb, w: a.w, h: a.h, padding: 0.02 });
    if (at) { const m = h('i.stage-planmark'); box.append(m); pv.onChange(() => { const p = pv.project(at); m.style.transform = `translate3d(${p.x}px,${p.y}px,0)`; }); pv.full.then(() => pv.lookAt({ x: at.x, y: at.y, zoom: 2.2 }, 900)); }
    return body;
  }

  /* ---------- HUD ---------- */
  function buildHead() {
    if (!hud.title) { head.hidden = true; return; }
    const area = data.area(scene.area);
    set(head, h('span.kicker', scene.kicker || area?.name || ''), h('h1', scene.title), (view.caption || scene.summary) ? h('p', view.caption || scene.summary) : null);
  }
  function buildProv() {
    set(prov, badge(asset), h('span.stage-credit', { title: credit(asset) }, asset.title || ''));
  }
  function buildSwitch() {
    const vs = scene.views || [], kids = [];
    if (hud.states) {
      const have = new Set(vs.map(v => v.state));
      const note = st => (scene.unavailable || []).find(u => u.state === st && !u.time)?.note || NOT_AVAILABLE;
      kids.push(h('div.seg', { role: 'group', 'aria-label': 'Project state' }, STATES.map(s => h('button', { type: 'button', 'aria-pressed': String(view.state === s.id), disabled: !have.has(s.id), title: have.has(s.id) ? s.hint : `${s.label}: ${note(s.id)}`, onclick: () => setState(s.id) }, s.label))));
    }
    if (hud.times) {
      const inState = vs.filter(v => v.state === view.state && v.time);
      const times = new Set(inState.map(v => v.time));
      if (times.size > 1) kids.push(h('div.seg.seg--time', { role: 'group', 'aria-label': 'Time of day' }, TIMES.map(t => h('button', { type: 'button', 'aria-pressed': String(view.time === t.id), disabled: !times.has(t.id), title: times.has(t.id) ? t.label : `${t.label}: ${NOT_AVAILABLE}`, onclick: () => setTime(t.id) }, icon(t.icon, 15), h('span', t.label)))));
    }
    // several views of the same state and time (e.g. two finish schemes): offer them by name
    const same = vs.filter(v => v.state === view.state && (v.time || null) === (view.time || null));
    if (same.length > 1) kids.push(h('div.seg.seg--alt', { role: 'group', 'aria-label': 'Alternatives' }, same.map(v => h('button', { type: 'button', 'aria-pressed': String(v === view), onclick: () => setView(v.id) }, v.label || data.asset(v.asset)?.title || v.id))));
    set(sw, ...kids);
  }
  function buildTools() {
    if (!hud.tools) { tools.hidden = true; return; }
    const kids = [];
    for (const s of scene.stops || []) kids.push(h('button.chip.chip--stop', { type: 'button', onclick: () => goStop(s.id) }, s.label));
    const infos = (view.hotspots || []).filter(x => x.type === 'info');
    if (infos.length) kids.push(h('button.chip', { type: 'button', title: 'Step through the details of this view', onclick: () => { const n = infos.find(x => !progress.seenSpot(`${scene.id}/${view.id}/${x.id}`)) || infos[0]; const t = hotEls.find(x => x.hs === n); activate(n, t.b, `${scene.id}/${view.id}/${n.id}`); } }, icon('plus', 14), `${infos.length} details`));
    for (const d of (scene.drawings || []).slice(0, 2)) { const a = data.asset(d.asset || d); if (a) kids.push(h('button.chip', { type: 'button', onclick: () => openPlan(a.id, d.at) }, icon('plan', 14), a.kind === 'plan' ? 'Plan' : a.title)); }
    for (const t of opts.tools || []) kids.push(h('button.chip', { type: 'button', onclick: () => t.onClick({ scene, view, stage: api }) }, t.icon ? icon(t.icon, 14) : null, t.label));
    kids.push(h('button.chip.chip--fs', { type: 'button', 'aria-label': 'Full screen', title: 'Full screen', onclick: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); } }, icon('expand', 14)));
    set(tools, ...kids);
  }
  let miniCone = null;
  function buildMini() {
    miniCone = null;
    const m = scene.map; const ma = m && data.asset(m.asset || MAP_ASSET[m.level]);
    if (!hud.minimap || !m || !ma) { mini.hidden = true; return; }
    mini.hidden = false;
    const ar = (ma.w || 16) / (ma.h || 9);
    // zoom the minimap around the viewpoint so the dot is readable
    const z = m.level === 'site' ? 1.6 : ar > 2.2 ? 1.2 : 2.2;
    const im = h('img', { src: ma.thumb || pickSrc(ma, 480), alt: '', draggable: 'false' });
    const dot = h('i.stage-mini-dot'); miniCone = isPano(asset) && typeof m.bearing0 === 'number' ? h('i.stage-mini-cone') : null;
    const inner = h('div.stage-mini-in', { style: { aspectRatio: String(ar), width: `${z * 100}%`, left: `${clamp(50 - m.x * z, 100 - z * 100, 0)}%`, top: '0' } }, im, h('span.stage-mini-at', { style: { left: m.x + '%', top: m.y + '%' } }, miniCone, dot));
    const frame = h('button.stage-mini-frame', { type: 'button', 'aria-label': 'Where you are. Open the plan.', title: 'Where you are · open the plan', onclick: () => { if (opts.onOpenMap && opts.onOpenMap(scene) !== false) return; openPlan(ma.id, { x: m.x, y: m.y }); } }, inner);
    frame.style.aspectRatio = String(Math.min(ar, 1.6));
    // vertical centring once the size is known
    requestAnimationFrame(() => { const fh = frame.clientHeight, ih = inner.clientHeight; if (ih > fh) inner.style.top = clamp(fh / 2 - (m.y / 100) * ih, fh - ih, 0) + 'px'; else inner.style.top = (fh - ih) / 2 + 'px'; });
    set(mini, frame, h('span.stage-mini-cap', ma.kind === 'satellite' ? 'Satellite' : 'You are here'));
  }
  async function buildRail() {
    if (!hud.rail) { rail.hidden = true; return; }
    const idx = data.sceneIndex;
    let ids = Object.keys(idx).filter(id => idx[id].area === scene.area && (!scene.room || idx[id].room === scene.room));
    if (opts.railFilter) ids = ids.filter(id => opts.railFilter(idx[id], id, scene));
    railScenes = ids;
    if (ids.length < 2) { rail.hidden = true; return; }
    rail.hidden = false;
    const i = ids.indexOf(scene.id);
    const go = id => { if (opts.onNavigate) opts.onNavigate(id, null, null); else open(id, { transition: 'fade' }); };
    set(rail, 
      h('button.stage-rail-arrow', { type: 'button', 'aria-label': 'Previous viewpoint', disabled: i <= 0, onclick: () => go(ids[i - 1]) }, icon('back', 16)),
      h('ol', ids.map((id, k) => { const a = data.asset(idx[id].cover); return h('li', h('button', { type: 'button', 'aria-current': id === scene.id ? 'true' : null, class: progress.seen(id) ? 'is-seen' : '', title: idx[id].title, onclick: () => go(id) },
        a ? h('img', { src: a.thumb || a.lo || pickSrc(a, 200), alt: '', loading: 'lazy' }) : null, h('span', h('em', String(k + 1).padStart(2, '0')), idx[id].title))); })),
      h('button.stage-rail-arrow', { type: 'button', 'aria-label': 'Next viewpoint', disabled: i >= ids.length - 1, onclick: () => go(ids[i + 1]) }, icon('arrow', 16)));
    rail.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
  let hinted = false;
  function showHint() {
    if (!hud.hint || hinted) return; hinted = true;
    const pano = isPano(asset);
    set(hint, icon(pano ? 'compass' : 'expand', 16), h('span', pano ? (isTouch() ? 'Drag to look around · pinch to zoom' : 'Drag to look around · scroll to zoom') : (isTouch() ? 'Drag to move · pinch to zoom' : 'Drag to move · scroll to zoom')));
    hint.hidden = false; requestAnimationFrame(() => hint.classList.add('on'));
    const off = () => { hint.classList.remove('on'); setTimeout(() => (hint.hidden = true), 500); el.removeEventListener('pointerdown', off); };
    el.addEventListener('pointerdown', off); setTimeout(off, 6500);
  }

  /* ---------- switching ---------- */
  function setView(id) { if (!scene) return false; opts.onView?.(scene.id, id); return open(scene.id, { view: id, transition: 'fade' }); }
  function setState(state) {
    if (!scene) return false;
    const c = (scene.views || []).filter(v => v.state === state);
    if (!c.length) { app.toast(`${STATES.find(s => s.id === state)?.label || state}: ${NOT_AVAILABLE.toLowerCase()} for this place`); return false; }
    const v = c.find(x => x.time && x.time === view.time) || c.find(x => x.id === scene.defaultView) || c[0];
    return setView(v.id);
  }
  function setTime(time) {
    if (!scene) return false;
    const v = (scene.views || []).find(x => x.state === view.state && x.time === time);
    if (!v) { app.toast(`${TIMES.find(t => t.id === time)?.label || time}: ${NOT_AVAILABLE.toLowerCase()} for this place`); return false; }
    return setView(v.id);
  }
  function goStop(id) { const s = (scene?.stops || []).find(x => x.id === id); if (s && viewer) { closeInfo(); return viewer.lookAt(s, 1200); } return false; }

  el.addEventListener('keydown', e => { if (e.key === 'Escape' && openInfo) { closeInfo(); e.stopPropagation(); } });
  el.addEventListener('pointermove', () => viewer?.poke?.(), { passive: true });

  const api = {
    el, open, setView, setState, setTime, goStop, closeInfo, openPlan,
    lookAt: (t, ms) => viewer?.lookAt(t, ms),
    get scene() { return scene; }, get view() { return view; }, get viewer() { return viewer; }, get asset() { return asset; }, get rail() { return railScenes; },
    on(evt, fn) { (listeners[evt] ||= []).push(fn); return () => { listeners[evt] = listeners[evt].filter(f => f !== fn); }; },
    setHud(part, show) { hud[part] = show; if (scene) { buildHead(); buildSwitch(); buildTools(); buildMini(); buildRail(); } },
    destroy() { destroyed = true; token++; offChange?.(); try { viewer?.destroy(); } catch (e) { /* ignore */ } el.remove(); },
  };
  return api;
}
