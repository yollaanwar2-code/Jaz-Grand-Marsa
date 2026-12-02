// Flat image viewers: "still" viewpoints (renders and site photographs that fill the screen and
// can be panned and zoomed like looking through a window) and "plan" views (drawings shown whole,
// zoomable, with pins and regions). Both implement the common Viewer interface (world/README.md).
//
// Coordinates: x, y in percent of the image (0..100, origin top-left); zoom 1 = base fit.
//
// createStill(container, { src, lo, w, h, initial:{x,y,zoom}, drift:{from:[x,y,w,h], to:[x,y,w,h]} })
// createPlanView(container, { src, lo, w, h, initial, maxZoom, padding })
//
// viewer.overlay is an element that is transformed together with the image; children placed with
// left/top in percent (or an <svg viewBox="0 0 100 100" preserveAspectRatio="none">) stay glued
// to the drawing. Use it for polygons and regions. Pins that must keep their size use project().
import { h, clamp, lerp, ease, loadImage, reducedMotion } from '../core/dom.js';

function createFlat(container, opts, mode) {
  const { src, lo = null, initial = {}, label = '' } = opts;
  const cover = mode === 'still';
  const maxZoom = opts.maxZoom ?? (cover ? 2.6 : 7);
  const pad = opts.padding ?? (cover ? 0 : 0.06);
  const el = h('div.viewer', { class: cover ? 'viewer--still' : 'viewer--plan', tabindex: '0', role: 'application', 'aria-label': label || (cover ? 'Image view. Drag to look around, scroll or pinch to zoom.' : 'Drawing. Drag to move, scroll or pinch to zoom, arrow keys to move.') });
  const world = h('div.viewer-world');
  const image = h('img.viewer-img', { alt: opts.alt || '', draggable: 'false', decoding: 'async' });
  const overlay = h('div.viewer-overlay');
  world.append(image, overlay); el.append(world); container.append(el);

  let iw = opts.w || 1600, ih = opts.h || 900;           // intrinsic size of the image
  let W = 1, H = 1, base = 1;                              // viewport and base scale
  const view = { x: initial.x ?? 50, y: initial.y ?? 50, zoom: clamp(initial.zoom ?? 1, 1, maxZoom) };
  const listeners = new Set();
  let destroyed = false, interactive = true, raf = 0, anim = null, animDone = null;
  let parallax = { x: 0, y: 0, tx: 0, ty: 0 }, driftOn = false, driftT0 = 0, idleOn = !!opts.idleMotion, lastMove = performance.now();
  let resolveReady, resolveFull;
  const ready = new Promise(r => (resolveReady = r)), full = new Promise(r => (resolveFull = r));

  const scale = () => base * view.zoom;
  function limits() {
    // keep the image covering the viewport (still) or keep it from leaving the viewport (plan)
    const s = scale(), vw = W / s, vh = H / s;               // viewport size in image px
    const hx = vw / 2 / iw * 100, hy = vh / 2 / ih * 100;     // half viewport in percent
    if (cover) return { minX: Math.min(50, hx), maxX: Math.max(50, 100 - hx), minY: Math.min(50, hy), maxY: Math.max(50, 100 - hy) };
    return { minX: Math.min(50, hx * 0.5), maxX: Math.max(50, 100 - hx * 0.5), minY: Math.min(50, hy * 0.5), maxY: Math.max(50, 100 - hy * 0.5) };
  }
  function constrain() {
    view.zoom = clamp(view.zoom, 1, maxZoom);
    const l = limits();
    view.x = clamp(view.x, l.minX, l.maxX); view.y = clamp(view.y, l.minY, l.maxY);
  }
  function apply() {
    raf = 0; if (destroyed) return;
    const now = performance.now();
    if (anim) anim(now);
    // gentle life: slow parallax under the pointer and an optional slow drift when idle
    parallax.x = lerp(parallax.x, parallax.tx, 0.06); parallax.y = lerp(parallax.y, parallax.ty, 0.06);
    let dx = 0, dy = 0;
    if (cover && !reducedMotion()) {
      dx = parallax.x; dy = parallax.y;
      if (idleOn && now - lastMove > 4000) { const t = (now - lastMove - 4000) / 1000; dx += Math.sin(t * 0.11) * 0.9; dy += Math.cos(t * 0.09) * 0.5; }
    }
    constrain();
    const s = scale();
    const tx = W / 2 - (view.x + dx) / 100 * iw * s, ty = H / 2 - (view.y + dy) / 100 * ih * s;
    world.style.transform = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(${s.toFixed(5)})`;
    for (const fn of listeners) fn(view);
    const moving = anim || Math.abs(parallax.x - parallax.tx) > 0.01 || Math.abs(parallax.y - parallax.ty) > 0.01 || (cover && idleOn && !reducedMotion());
    if (moving) schedule();
  }
  const schedule = () => { if (!raf && !destroyed) raf = requestAnimationFrame(apply); };
  const touch = () => { lastMove = performance.now(); schedule(); };

  function resize() {
    const r = el.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    base = cover ? Math.max(W / iw, H / ih) : Math.min(W * (1 - pad * 2) / iw, H * (1 - pad * 2) / ih);
    world.style.width = iw + 'px'; world.style.height = ih + 'px';
    schedule();
  }
  const ro = new ResizeObserver(resize); ro.observe(el);

  function project(p) {
    const s = scale();
    const x = W / 2 + ((p.x - view.x - (cover ? parallax.x : 0)) / 100) * iw * s, y = H / 2 + ((p.y - view.y - (cover ? parallax.y : 0)) / 100) * ih * s;
    return { x, y, visible: x >= -20 && x <= W + 20 && y >= -20 && y <= H + 20, scale: s / base };
  }
  function unproject(sx, sy) { const s = scale(); return { x: view.x + (sx - W / 2) / (iw * s) * 100, y: view.y + (sy - H / 2) / (ih * s) * 100 }; }

  // --- input
  const ptrs = new Map(); let pinch0 = 0, zoom0 = 1, last = null, moved = 0;
  function down(e) {
    if (!interactive) return;
    el.setPointerCapture?.(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); cancelAnim(); moved = 0;
    if (ptrs.size === 1) { last = [e.clientX, e.clientY]; el.classList.add('is-dragging'); }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom0 = view.zoom; }
  }
  function move(e) {
    if (!ptrs.has(e.pointerId)) {
      if (cover && e.pointerType === 'mouse' && interactive) { const r = el.getBoundingClientRect(); parallax.tx = ((e.clientX - r.left) / W - 0.5) * 1.2; parallax.ty = ((e.clientY - r.top) / H - 0.5) * 0.8; schedule(); }
      return;
    }
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2 && pinch0 > 0) { const [a, b] = [...ptrs.values()]; view.zoom = clamp(zoom0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch0, 1, maxZoom); touch(); return; }
    if (!last) return;
    const s = scale(), dx = e.clientX - last[0], dy = e.clientY - last[1];
    moved += Math.abs(dx) + Math.abs(dy);
    view.x -= dx / (iw * s) * 100; view.y -= dy / (ih * s) * 100; last = [e.clientX, e.clientY]; touch();
  }
  function up(e) {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0;
    if (ptrs.size === 0) { last = null; el.classList.remove('is-dragging'); } else last = [...ptrs.values()][0];
  }
  function zoomAt(factor, sx = W / 2, sy = H / 2) {
    const before = unproject(sx, sy); view.zoom = clamp(view.zoom * factor, 1, maxZoom);
    const after = unproject(sx, sy); view.x += before.x - after.x; view.y += before.y - after.y; touch();
  }
  function wheel(e) { if (!interactive) return; e.preventDefault(); cancelAnim(); const r = el.getBoundingClientRect(); zoomAt(1 - clamp(e.deltaY, -120, 120) * 0.0016, e.clientX - r.left, e.clientY - r.top); }
  function key(e) {
    if (!interactive) return;
    const st = 6 / view.zoom, map = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] };
    if (map[e.key]) { e.preventDefault(); cancelAnim(); view.x += map[e.key][0]; view.y += map[e.key][1]; touch(); }
    else if (e.key === '+' || e.key === '=') zoomAt(1.25); else if (e.key === '-' || e.key === '_') zoomAt(0.8);
  }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('pointerleave', () => { parallax.tx = 0; parallax.ty = 0; schedule(); });
  el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('keydown', key);
  el.addEventListener('dblclick', e => { if (!interactive) return; const r = el.getBoundingClientRect(); const p = unproject(e.clientX - r.left, e.clientY - r.top); lookAt({ x: p.x, y: p.y, zoom: view.zoom > maxZoom * 0.6 ? 1 : Math.min(maxZoom, view.zoom * 1.9) }, 500); });

  function cancelAnim() { if (anim) { anim = null; animDone?.(false); animDone = null; } }
  /** Move/zoom the view. target: {x,y,zoom}. Resolves true on arrival, false if interrupted. */
  function lookAt(target = {}, ms = 900) {
    cancelAnim();
    const from = { ...view }, to = { x: target.x ?? view.x, y: target.y ?? view.y, zoom: clamp(target.zoom ?? view.zoom, 1, maxZoom) };
    if (ms <= 0 || reducedMotion()) { Object.assign(view, to); touch(); return Promise.resolve(true); }
    return new Promise(res => {
      const t0 = performance.now(); animDone = res;
      anim = now => {
        const k = clamp((now - t0) / ms, 0, 1), e = ease(k);
        // zoom interpolated geometrically so it feels constant-speed
        view.zoom = from.zoom * Math.pow(to.zoom / from.zoom, e); view.x = lerp(from.x, to.x, e); view.y = lerp(from.y, to.y, e);
        if (k >= 1) { anim = null; animDone = null; res(true); }
      };
      schedule();
    });
  }
  /** Slow cinematic move from one rectangle of the image to another ([x,y,w,h] in percent, or a view { x, y, zoom }). */
  function drift(from, to, ms = 14000) {
    if (!from || !to) return Promise.resolve(false);
    // a rectangle [x,y,w,h] in percent, or a view { x, y, zoom } given directly
    const rect = r => Array.isArray(r) ? { x: r[0] + r[2] / 2, y: r[1] + r[3] / 2, zoom: clamp(Math.min(W / (r[2] / 100 * iw * base), H / (r[3] / 100 * ih * base)), 1, maxZoom) } : { x: r.x ?? 50, y: r.y ?? 50, zoom: clamp(r.zoom ?? 1, 1, maxZoom) };
    const a = rect(from), b = rect(to); Object.assign(view, a); schedule();
    if (reducedMotion()) { Object.assign(view, b); schedule(); return Promise.resolve(true); }
    cancelAnim();
    return new Promise(res => {
      const t0 = performance.now(); animDone = res;
      anim = now => { const k = clamp((now - t0) / ms, 0, 1), e = k * k * (3 - 2 * k); view.zoom = a.zoom * Math.pow(b.zoom / a.zoom, e); view.x = lerp(a.x, b.x, e); view.y = lerp(a.y, b.y, e); if (k >= 1) { anim = null; animDone = null; res(true); } };
      schedule();
    });
  }

  async function load() {
    if (lo) loadImage(lo).then(im => { if (im && !image.dataset.full && !destroyed) { image.src = lo; if (!opts.w) { iw = im.naturalWidth * (opts.loScale || 1); ih = im.naturalHeight * (opts.loScale || 1); } resize(); el.classList.add('is-lo'); resolveReady(true); } });
    const im = await loadImage(src);
    if (destroyed) return;
    if (im) {
      image.dataset.full = '1'; image.src = src; iw = opts.w || im.naturalWidth; ih = opts.h || im.naturalHeight;
      resize(); el.classList.remove('is-lo'); el.classList.add('is-full'); resolveReady(true); resolveFull(true);
      if (opts.drift && cover) drift(opts.drift.from, opts.drift.to, opts.drift.ms);
    } else {
      el.classList.add('viewer--failed'); el.append(h('p.viewer-note', 'This image could not be loaded.'));
      resolveReady(false); resolveFull(false);
    }
  }
  resize(); load();

  return {
    el, overlay, image, kind: cover ? 'still' : 'plan', ready, full, project, unproject, lookAt, drift, zoomAt,
    getView: () => ({ ...view }),
    setView(v) { cancelAnim(); Object.assign(view, v); touch(); },
    get size() { return { w: iw, h: ih }; },
    /** true when the last pointer gesture was a drag, so a click handler can ignore it */
    get wasDragged() { return moved > 6; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setInteractive(v) { interactive = !!v; el.classList.toggle('is-locked', !interactive); },
    setIdleMotion(v) { idleOn = !!v; lastMove = performance.now(); schedule(); },
    /** The visitor is active (e.g. the pointer moves over a hotspot): hold the idle drift. */
    poke() { lastMove = performance.now(); },
    fadeTo(v, immediate = false) { el.style.transition = immediate ? 'none' : ''; el.style.opacity = v; return new Promise(r => setTimeout(r, immediate ? 0 : 520)); },
    resize,
    destroy() { destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); listeners.clear(); el.remove(); },
  };
}

export const createStill = (container, opts = {}) => createFlat(container, opts, 'still');
export const createPlanView = (container, opts = {}) => createFlat(container, opts, 'plan');
