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
const HOT_ICON = { fx: 'sun', nav: 'forward', info: 'plus', look: 'eye', data: 'doc', plan: 'plan', link: 'arrow' };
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
  // the navigation bar, as on a BIM viewer: turn or pan in four directions, zoom, and back to the opening view
  const navBtn = (name, label, fn) => h('button', { type: 'button', class: `stage-nav-${name}`, 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); fn(); } }, icon(name === 'in' ? 'plus' : name === 'out' ? 'minus' : name, 15));
  const navbar = h('div.stage-nav', { role: 'group', 'aria-label': 'Move the view' },
    h('div.stage-nav-pad', navBtn('up', 'Look up', () => nudge(0, -1, 0)), navBtn('left', 'Turn left', () => nudge(-1, 0, 0)), navBtn('home', 'Back to the opening view', () => viewer?.lookAt(view.initial || {}, 800)), navBtn('right', 'Turn right', () => nudge(1, 0, 0)), navBtn('down', 'Look down', () => nudge(0, 1, 0))),
    h('div.stage-nav-zoom', navBtn('in', 'Zoom in', () => nudge(0, 0, 1)), navBtn('out', 'Zoom out', () => nudge(0, 0, -1))));
  function nudge(dx, dy, dz) {
    if (!viewer) return; closeInfo(); coachOff?.();
    const g = viewer.getView();
    if (isPano(asset)) viewer.lookAt({ yaw: g.yaw + dx * 28, pitch: clamp(g.pitch - dy * 14, -80, 80), fov: dz ? g.fov * (dz > 0 ? 0.78 : 1.28) : g.fov }, 520);
    else viewer.lookAt({ x: g.x + dx * 9 / g.zoom, y: g.y + dy * 9 / g.zoom, zoom: dz ? g.zoom * (dz > 0 ? 1.3 : 1 / 1.3) : g.zoom }, 420);
  }
  const loading = h('div.stage-loading', { hidden: true }, h('i'), h('span', 'Loading'));
  const veil = h('div.stage-veil');
  el.append(layers, veil, hot, h('div.stage-hud', head, prov, sw, tools, mini, navbar, rail, card, hint), loading);
  container.append(el);

  const pref = { state: opts.state || null, time: opts.time || null };
  // Day or night is the visitor's choice and follows them from place to place. Where a place has a real night image
  // it is shown; where it has not, the day image is graded to a night mood and labelled as simulated.
  const recall = () => { try { return sessionStorage.getItem('jgm.mood'); } catch (e) { return null; } };
  const remember = v => { try { v ? sessionStorage.setItem('jgm.mood', v) : sessionStorage.removeItem('jgm.mood'); } catch (e) { /* private mode */ } };
  let mood = opts.time === 'night' || opts.time === 'day' ? opts.time : recall();
  let tvEl = null, tvHs = null, sim = false, rainOn = false, rainKey = '', fxOn = {};
  let scene = null, view = null, asset = null, viewer = null, layer = null, offChange = null, token = 0, destroyed = false;
  let hotEls = [], openInfo = null, railScenes = [];

  /* ---------- choosing a view ---------- */
  function chooseView(sc, want = {}) {
    const vs = sc.views || [];
    if (want.view) { const v = vs.find(x => x.id === want.view); if (v) return v; }
    const st = want.state || pref.state, tm = want.time || pref.time;
    const byState = st ? vs.filter(v => v.state === st) : [];
    const want2 = want.time || mood || tm;
    if (byState.length) return byState.find(v => want2 && v.time === want2) || byState.find(v => v.id === sc.defaultView) || byState[0];
    const d = vs.find(v => v.id === sc.defaultView) || vs[0];
    // no state asked for: the default view, or its real twin at the chosen time of day
    return (d && want2 && d.time !== want2 && vs.find(v => v.state === d.state && v.time === want2)) || d;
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
    sim = mood === 'night' && v.time !== 'night' && !isPlan(a);
    if (rainOn) { rainOn = false; app.setAudioFx?.('shower', false); }
    fxOn = {}; app.setAudioFx?.('shower', false); app.setAudioFx?.('faucet', false); app.setAudioFx?.('tv', false); tvHs = null; if (tvEl) tvEl.hidden = true;
    const newLayer = h('div.stage-layer');
    layers.append(newLayer);
    const limited = !!a.limits?.yawExtent;   // a panorama that is not a full wrap-around capture
    loading.hidden = false; loading.lastChild.textContent = isPano(a) ? (limited ? 'Loading panorama' : 'Loading 360°') : 'Loading';
    const initial = o.look || prevView || v.initial || {};
    let nv;
    try {
      if (isPano(a)) {
        const target = { yaw: initial.yaw ?? 0, pitch: initial.pitch ?? 0, fov: initial.fov ?? 92 };
        nv = createPano(newLayer, { src: a.src, lo: a.lo, initial: transition === 'walk' ? { ...target, fov: clamp(target.fov - 16, 38, 108) } : target, water: v.water || [], limits: a.limits || undefined, night: sim, idleMotion: true, label: `${sc.title}: ${limited ? 'panoramic view' : '360° view'}. Drag to look around.` });
        if (transition === 'walk') nv.ready.then(() => nv.lookAt(target, 1300));
      } else if (isPlan(a)) {
        nv = createPlanView(newLayer, { src: pickSrc(a, innerWidth * 2), lo: a.thumb, w: a.w, h: a.h, initial: v.initial, padding: v.sheet ? 0.015 : undefined, label: `${sc.title}: drawing. Drag to move, scroll to zoom.`, alt: a.title });
      } else {
        nv = createStill(newLayer, { src: pickSrc(a), lo: a.thumb, w: a.w, h: a.h, initial: v.initial, drift: o.look ? null : v.drift, idleMotion: true, label: `${sc.title}: image view. Drag to look around.`, alt: a.title });
      }
    } catch (e) { console.error('[stage] viewer', e); newLayer.remove(); fail('This view could not be shown on this device.'); return false; }
    viewer = nv; layer = newLayer;
    if (nv.kind === 'pano') attachTouch(nv);
    el.dataset.kind = nv.kind; el.dataset.state = v.state; el.classList.toggle('is-light', isPlan(a));
    el.classList.toggle('is-sheet', !!v.sheet);   // a full drawing sheet carries its own title block
    newLayer.dataset.mood = sim ? 'night' : '';

    const ok = await nv.ready;
    if (my !== token || destroyed) { nv.destroy(); newLayer.remove(); return false; }
    if (ok === false) { loading.hidden = true; nv.destroy(); newLayer.remove(); viewer = prev.viewer; layer = prev.layer; fail('This image could not be loaded.', true); return false; }
    nv.full.then(() => { if (viewer === nv) loading.hidden = true; });

    // cross-fade layers
    // From the site as it stands to a design of the same place: the new picture rises over the old one from the ground up, as if built.
    const build = !!prev.viewer && prev.view?.state === 'current' && v.state !== 'current' && sameScene && !reducedMotion();
    if (build) {
      newLayer.classList.add('on', 'is-build'); const line = h('i.stage-buildline'); el.append(line);
      prev.offChange?.(); const old = prev; setTimeout(() => { old.viewer.destroy(); old.layer.remove(); line.remove(); newLayer.classList.remove('is-build'); }, 2700);
    } else {
      requestAnimationFrame(() => newLayer.classList.add('on'));
      if (prev.viewer) {
        prev.offChange?.(); prev.layer.classList.add('is-leaving');
        const old = prev; setTimeout(() => { old.viewer.destroy(); old.layer.remove(); }, transition === 'cut' ? 0 : 900);
      }
    }
    el.classList.remove('has-error');
    $('.stage-error', el)?.remove();

    buildHotspots(); buildHead(); buildProv(); buildSwitch(); buildTools(); buildMini();
    await buildRail();
    if (my !== token) return false;
    offChange = nv.onChange(place); place(); buildWalker();
    hot.classList.remove('is-out');
    showHint();

    const first = progress.visit(sc.id);
    app.setAudioZone?.(sc.audio || data.area(sc.area)?.audio || 'none');
    applyMood(false);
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
        h('span.hs-dot', hs.type === 'fx' && hs.effect === 'water' ? h('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7 }, h('path', { d: 'M12 3 C12 3 5.5 10.2 5.5 14.5 a6.5 6.5 0 0 0 13 0 C18.5 10.2 12 3 12 3 Z' })) : icon(HOT_ICON[hs.type] || 'plus', hs.type === 'nav' ? 22 : hs.type === 'info' ? 10 : 13)), label ? h('span.hs-label', label) : null);
      if (hs.type === 'fx') { if (hs.effect === 'light' && fxOn[hs.id] === undefined) fxOn[hs.id] = true; b.setAttribute('aria-pressed', String(!!fxOn[hs.id])); }
      b.addEventListener('click', e => { e.stopPropagation(); activate(hs, b, seenKey); });
      b.addEventListener('focus', () => { const p = viewer.project(hs); if (!p.visible) viewer.lookAt(isPano(asset) ? { yaw: hs.yaw, pitch: hs.pitch } : { x: hs.x, y: hs.y }, 500); });
      return { hs, b };
    });
    set(hot, ...hotEls.map(x => x.b));
  }
  /* a figure that moves along a route drawn on a flat picture (a wheelchair user in the accessible rooms) */
  let walker = null, walkRaf = 0;
  function buildWalker() {
    cancelAnimationFrame(walkRaf); walker?.remove(); walker = null;
    const w = view.walker; if (!w || !w.path || w.path.length < 2 || isPano(asset)) return;
    walker = h('i.stage-walker', { title: w.label || '' }, icon('wheelchair', 18)); hot.append(walker);
    const P = w.path, seg = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])), total = seg.reduce((a, b) => a + b, 0), T = (w.seconds || 28) * 1000, t0 = performance.now();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = now => {
      if (!walker || destroyed || !viewer) return;
      let d = still ? 0 : ((now - t0) % T) / T * total, i = 0; while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
      const k = seg[i] ? Math.min(1, d / seg[i]) : 0, p = viewer.project({ x: P[i][0] + (P[i + 1][0] - P[i][0]) * k, y: P[i][1] + (P[i + 1][1] - P[i][1]) * k });
      const vr = viewer.el.getBoundingClientRect(), sr = el.getBoundingClientRect();
      walker.style.transform = `translate3d(${(p.x + vr.left - sr.left).toFixed(1)}px,${(p.y + vr.top - sr.top).toFixed(1)}px,0)`;
      walkRaf = requestAnimationFrame(step);
    };
    walkRaf = requestAnimationFrame(step);
  }
  function place() {
    if (!viewer) return;
    const W = el.clientWidth, H = el.clientHeight;
    // the viewer may be set in from the stage (a drawing keeps clear of the title band): markers follow the viewer
    const vr = viewer.el.getBoundingClientRect(), sr = el.getBoundingClientRect(), ox = vr.left - sr.left, oy = vr.top - sr.top;
    for (const { hs, b } of hotEls) {
      const p = viewer.project(hs); p.x += ox; p.y += oy;
      const vis = p.visible && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40;
      if (vis) { b.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; if (b.hidden) b.hidden = false; if (hs.type === 'nav') b.style.setProperty('--dir', `${clamp((p.x - W / 2) / (W / 2) * 38, -38, 38).toFixed(0)}deg`); }
      else if (!b.hidden) b.hidden = true;
    }
    if (tvHs && tvEl && viewer.project) {
      const P = (tvHs.screen || []).map(([yaw, pitch]) => viewer.project({ yaw, pitch }));
      if (P.length === 4 && P.every(q => !q.behind)) { tvEl.style.display = ''; tvEl.style.clipPath = 'polygon(' + P.map(q => `${(q.x + ox).toFixed(1)}px ${(q.y + oy).toFixed(1)}px`).join(',') + ')'; }
      else tvEl.style.display = 'none';
    }
    if (view.rain && viewer.setRain) {
      // falling water. A shower works like a sensor head: it runs while the visitor is facing it (or walks up to it) and
      // stops when they turn away; water play (always) runs all day. Showers also run after dark (they are indoors-style fittings).
      const g = viewer.getView(), boxes = view.rain.boxes || [];
      const dist = bx => { let d = Math.abs(g.yaw - (bx.yawFrom + bx.yawTo) / 2) % 360; return d > 180 ? 360 - d : d; };
      let on, use;
      if (view.rain.always) { on = !isNight() && boxes.length > 0; use = boxes.slice(0, 2); }
      else {
        const near = boxes.map(bx => ({ bx, d: dist(bx) })).filter(o => o.d < g.fov / 2 + 8).sort((x, y) => x.d - y.d).slice(0, 2);
        on = near.length > 0 && g.fov <= Math.max(view.rain.fov || 0, 98); use = near.map(o => o.bx);
      }
      const key = on ? use.map(bx => bx.yawFrom).join() : '';
      if (on !== rainOn) { rainOn = on; rainKey = key; viewer.setRain(on ? (use.length > 1 ? use : use[0]) : null, on ? 1 : 0); if (!view.rain.always) app.setAudioFx?.('shower', on); }
      else if (on && !view.rain.always && key !== rainKey) { rainKey = key; viewer.setRain(use.length > 1 ? use : use[0], 1); }
    }
    if (miniCone && isPano(asset) && scene.map && typeof scene.map.bearing0 === 'number') miniCone.style.transform = `rotate(${(scene.map.bearing0 + viewer.getView().yaw).toFixed(1)}deg)`;
  }
  /* Touch objects in the picture itself: no icons. A tap on a tap, a shower, a lamp (anything listed as an "fx" hotspot of the
     view) makes it react; the pointer turns into a hand over such objects. A drag is still a look-around. */
  function fxAt(pt) {
    const ang = (a, b) => { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
    let best = null, bd = 1e9;
    for (const hs of (view?.hotspots || [])) {
      if (hs.type !== 'fx') continue;
      const inBox = (hs.boxes || []).some(b => ang(pt.yaw, (b.yawFrom + b.yawTo) / 2) <= Math.abs(b.yawTo - b.yawFrom) / 2 + 2.5 && pt.pitch >= b.pitchFrom - 3 && pt.pitch <= b.pitchTo + 3);
      const d = Math.hypot(ang(pt.yaw, hs.yaw) * Math.cos(pt.pitch * Math.PI / 180), pt.pitch - hs.pitch);
      const hit = inBox || d <= (hs.hit ?? 9);
      if (hit && d < bd) { bd = d; best = hs; }
    }
    return best;
  }
  function attachTouch(v) {
    let down = null;
    const rel = e => { const r = v.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    v.el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; });
    v.el.addEventListener('pointerup', e => {
      if (!down || v !== viewer) return;
      const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]), dt = performance.now() - down[2]; down = null;
      if (moved > 7 || dt > 450 || e.target.closest?.('.hs, button')) return;
      const [x, y] = rel(e), hs = fxAt(v.unproject(x, y));
      if (!hs) return;
      const b = hotEls.find(q => q.hs === hs)?.b || document.createElement('button');
      toggleFx(hs, b);
      const ring = h('span.tap-ring', { style: { left: x + 'px', top: y + 'px' } }); v.el.append(ring); setTimeout(() => ring.remove(), 700);
    });
    v.el.addEventListener('pointermove', e => { if (e.buttons) return; const [x, y] = rel(e); v.el.style.cursor = fxAt(v.unproject(x, y)) ? 'pointer' : ''; });
  }
  /* touch effects: a faucet or shower runs when touched and stops when touched again; the room lights go off and on */
  function toggleFx(hs, b) {
    if (hs.effect === 'go' && hs.sound) { app.audioShot?.(hs.sound); app.toast?.(hs.sound === 'slide' ? 'Sliding the door open' : 'Opening the door'); setTimeout(() => toggleFx({ ...hs, sound: null }, b), 650); return; }
    if (hs.effect === 'panel') { app.audioShot?.('chime'); app.toast?.(hs.message || 'Calling reception'); emit('fx', { hotspot: hs, on: true }); return; }
    if (hs.effect === 'tv') {
      const on = !fxOn[hs.id]; fxOn[hs.id] = on; b.setAttribute('aria-pressed', String(on)); app.audioShot?.('click'); app.setAudioFx?.('tv', on);
      if (on) { tvHs = hs; if (!tvEl) { tvEl = h('div.tv-screen', h('span.tv-logo', 'JAZ'), h('span.tv-line', 'Welcome to Jaz Grand Marsa')); el.append(tvEl); } tvEl.hidden = false; place(); }
      else { tvHs = null; if (tvEl) tvEl.hidden = true; }
      emit('fx', { hotspot: hs, on }); return;
    }
    if (hs.effect === 'go') { closeInfo(); if (opts.onNavigate) opts.onNavigate(hs.to, hs.toView || null, hs); else open(hs.to, { view: hs.toView, transition: 'fade' }); return; }
    const on = !(fxOn[hs.id] ?? (hs.effect === 'light')); fxOn[hs.id] = on; b.setAttribute('aria-pressed', String(on));
    if (hs.effect === 'water') {
      const boxes = (view.hotspots || []).filter(x => x.type === 'fx' && x.effect === 'water' && fxOn[x.id]).flatMap(x => x.boxes || []).slice(0, 2);
      if (hs.visual) viewer.setRain?.(boxes.length ? (boxes.length > 1 ? boxes : boxes[0]) : null, boxes.length ? 1 : 0);   // bathrooms: sound only, no drawn water
      app.toast?.(on ? (hs.sound === 'faucet' ? 'Tap running' : 'Shower running') : (hs.sound === 'faucet' ? 'Tap off' : 'Shower off'));
      app.setAudioFx?.(hs.sound || 'shower', on);
    } else if (hs.effect === 'light') {
      viewer.setDim?.(on ? false : true);       // pressed = lights on
    }
    emit('fx', { hotspot: hs, on });
  }
  function activate(hs, b, seenKey) {
    emit('hotspot', { hotspot: hs, scene, view });
    if (hs.type === 'nav') {
      coachOff?.();
      if (opts.onNavigate) opts.onNavigate(hs.to, hs.toView || null, hs); else open(hs.to, { view: hs.toView, transition: 'walk', from: hs });
    } else if (hs.type === 'info') {
      if (progress.found(seenKey)) b.classList.add('is-seen');
      viewer.lookAt(isPano(asset) ? { yaw: hs.yaw, pitch: clamp(hs.pitch + 4, -80, 80) } : { x: hs.x, y: hs.y }, 700);
      showInfo(hs);
    } else if (hs.type === 'look') { closeInfo(); viewer.lookAt({ yaw: hs.yaw, pitch: hs.pitch, fov: hs.fov, x: hs.x, y: hs.y, zoom: hs.zoom }, 1100); }
    else if (hs.type === 'fx') toggleFx(hs, b);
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
    set(prov, badge(asset), h('span.stage-credit', { title: credit(asset) }, asset.title || ''),
      sim ? h('span.stage-sim', 'Night mood · simulated from this image') : null,
      (view.jets || view.rain) && isPano(asset) ? h('span.stage-sim.stage-sim--fx', isNight() ? 'Water off at night' : view.rain && !view.rain.always ? 'Zoom in on a shower to run the water · effect added here' : 'Moving water · effect added in this walk-through') : null);
  }
  const isNight = () => sim || view?.time === 'night';
  /** Day or night as it now stands: the grade on the image, water features, and the ambience. */
  function applyMood(rebuild = true) {
    if (!view) return;
    sim = mood === 'night' && view.time !== 'night' && !isPlan(asset);
    if (layer) layer.dataset.mood = sim ? 'night' : '';
    if (layer) layer.dataset.lamps = view.lamps ? '1' : '';
    viewer?.setLamps?.(!!view.lamps);
    viewer?.setNight?.(sim);
    viewer?.setWater?.(true);        // water keeps moving after dark (pool lights on); only jets and falling water rest
    viewer?.setJets?.(view.jets || null, view.jets && !isNight() ? 1 : 0);
    app.setAudioNight?.(isNight());
    el.dataset.time = isNight() ? 'night' : 'day';
    if (rebuild) { buildProv(); buildSwitch(); place(); }
  }
  function buildSwitch() {
    const vs = scene.views || [], kids = [];
    if (hud.states) {
      const have = new Set(vs.map(v => v.state));
      const note = st => (scene.unavailable || []).find(u => u.state === st && !u.time)?.note || NOT_AVAILABLE;
      kids.push(h('div.seg', { role: 'group', 'aria-label': 'Project state' }, STATES.filter(s => s.id !== 'gcc').map(s => h('button', { type: 'button', 'aria-pressed': String(view.state === s.id), disabled: !have.has(s.id), title: have.has(s.id) ? s.hint : `${s.label}: ${note(s.id)}`, onclick: () => setState(s.id) }, s.label))));
    }
    if (hud.times && !isPlan(asset)) {
      // Day and Night are always offered. A real image of that time is used where the place has one; night is otherwise
      // a simulated grade of the image on screen. Day cannot be made out of a night image, so it is offered only if real.
      const real = new Set(vs.filter(v => v.state === view.state).map(v => v.time || 'day'));
      const now = sim ? 'night' : (view.time || 'day');
      const list = TIMES.filter(t => t.id !== 'sunset' || real.has('sunset'));
      kids.push(h('div.seg.seg--time', { role: 'group', 'aria-label': 'Time of day' }, list.map(t => {
        const can = t.id === 'night' || real.has(t.id);
        const tip = !can ? `${t.label}: ${NOT_AVAILABLE} for this place` : t.id === 'night' && !real.has('night') ? 'Night: a night mood simulated from this image' : t.label;
        return h('button', { type: 'button', 'aria-pressed': String(now === t.id), disabled: !can, title: tip, onclick: () => setTime(t.id) }, icon(t.icon, 15), h('span', t.label));
      })));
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
    const before = (scene.views || []).find(x => x.state === 'current'), after = (scene.views || []).find(x => x.id === 'gcc-after') || (scene.views || []).find(x => x.state !== 'current' && !isPlan(data.asset(x.asset)));
    if (before && after) kids.push(h('button.chip.chip--build', { type: 'button', title: 'See the site as it stands, then the design rise over it', onclick: async () => { await setView(before.id); setTimeout(() => setView(after.id), 1100); } }, icon('layers', 14), 'Before → after'));
    kids.push(h('button.chip.chip--how', { type: 'button', title: 'How to move', onclick: () => showCoach() }, icon('forward', 14), 'How to move'));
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
  let hinted = false, coachOff = null;
  const knowsHow = () => { try { return localStorage.getItem('jgm.howto') === '1'; } catch (e) { return false; } };
  /** How to move, shown in full the first time someone stands in a place, and again from the "How to move" chip. */
  function showCoach() {
    coachOff?.();
    const pano = isPano(asset), touch = isTouch();
    const nav = hotEls.find(x => x.hs.type === 'nav' && !x.b.hidden) || hotEls.find(x => x.hs.type === 'nav');
    const box = h('div.stage-coach', { role: 'dialog', 'aria-label': 'How to move' },
      h('span.kicker', 'How to move'),
      h('ul',
        h('li', h('i.stage-coach-ic.is-drag', icon(pano ? 'compass' : 'expand', 18)), h('span', h('b', pano ? 'Drag to look around' : 'Drag to move the picture'), touch ? 'Pinch to zoom in and out.' : 'Scroll to zoom in and out.')),
        nav ? h('li', h('i.stage-coach-ic.is-walk', icon('forward', 20)), h('span', h('b', 'Press an arrow on the floor'), 'It walks you to the place written under it.')) : null,
        getComputedStyle(navbar).display !== 'none' ? h('li', h('i.stage-coach-ic', icon('right', 16)), h('span', h('b', 'Or use the arrows on the right'), 'Turn, look up and down, zoom, and go back to the first view.')) : null,
        h('li', h('i.stage-coach-ic.is-plus', icon('plus', 12)), h('span', h('b', 'Press a small plus'), 'It tells you what you are looking at.')),
        h('li', h('i.stage-coach-ic', icon('moon', 16)), h('span', h('b', 'Day and Night'), 'The switch below changes the light and the sound.'))),
      h('button.btn.btn--sm.btn--solid', { type: 'button', onclick: () => coachOff?.() }, 'Got it'));
    el.querySelector('.stage-hud').append(box);
    requestAnimationFrame(() => box.classList.add('on'));
    if (nav) { nav.b.classList.add('is-coach'); if (nav.b.hidden && viewer) viewer.lookAt(isPano(asset) ? { yaw: nav.hs.yaw, pitch: (nav.hs.pitch ?? 0) * 0.4 } : { x: nav.hs.x, y: nav.hs.y }, 900); }
    const t = setTimeout(() => coachOff?.(), 16000);
    coachOff = () => { clearTimeout(t); coachOff = null; box.classList.remove('on'); setTimeout(() => box.remove(), 400); hotEls.forEach(x => x.b.classList.remove('is-coach')); try { localStorage.setItem('jgm.howto', '1'); } catch (e) { /* private mode */ } };
  }
  function showHint() {
    if (!hud.hint || hinted) return; hinted = true;
    if (!knowsHow() && !document.body.classList.contains('touring')) { showCoach(); return; }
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
    const vs = (scene.views || []).filter(x => x.state === view.state);
    const real = vs.find(x => x.time === time) || (time === 'day' ? vs.find(x => !x.time) : null);
    if (!real && time !== 'night') { app.toast(`${TIMES.find(t => t.id === time)?.label || time}: ${NOT_AVAILABLE.toLowerCase()} for this place`); return false; }
    mood = time === 'night' || time === 'day' ? time : null; remember(mood);
    if (time === 'night' && !real) { applyMood(); return true; }               // no night image: the mood is simulated on the one we have
    if (real === view || (time === 'day' && (view.time || 'day') === 'day')) { applyMood(); return true; }
    return setView(real.id);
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
    destroy() { destroyed = true; token++; cancelAnimationFrame(walkRaf); offChange?.(); if (rainOn) app.setAudioFx?.('shower', false); app.setAudioNight?.(false); try { viewer?.destroy(); } catch (e) { /* ignore */ } el.remove(); },
  };
  return api;
}
