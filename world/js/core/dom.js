// Tiny DOM helpers shared by every module. No framework.

/** h('div.card', {onclick, dataset:{id}, html:'<b>x</b>'}, child, 'text', [more]) */
export function h(sel, attrs, ...kids) {
  if (attrs != null && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  // 'tag#id.class.class' in any order
  let tag = '', id = ''; const cls = [];
  for (const t of String(sel).match(/[.#]?[^.#]+/g) || []) { if (t[0] === '.') cls.push(t.slice(1)); else if (t[0] === '#') id = t.slice(1); else tag = t; }
  const SVG = ['svg', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'text', 'ellipse', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'use', 'tspan', 'title', 'pattern', 'image', 'marker', 'filter', 'feGaussianBlur'];
  const isSvg = SVG.includes(tag);
  const el = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag || 'div');
  if (id) el.id = id;
  if (cls.length) el.setAttribute('class', cls.join(' '));
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', [el.getAttribute('class'), v].filter(Boolean).join(' '));
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sv == null) continue; if (sk.startsWith('--')) el.style.setProperty(sk, String(sv)); else el.style[sk] = sv; } }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
/** Replace the children of el. Unlike el.replaceChildren(), null/false children are skipped and arrays are flattened. */
export function set(el, ...kids) { el.replaceChildren(); add(el, kids); return el; }
/** Append children, skipping null/false and flattening arrays. */
export function put(el, ...kids) { add(el, kids); return el; }
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = () => matchMedia('(hover: none), (pointer: coarse)').matches;

/** Promise-based tween. fn(k) is called with eased 0..1. Resolves when done; cancel via returned .cancel(). */
export function tween(ms, fn, easing = ease) {
  let raf = 0, cancelled = false, done;
  const p = new Promise(res => {
    done = res;
    if (ms <= 0 || reducedMotion()) { fn(1); return res(true); }
    const t0 = performance.now();
    const step = now => {
      if (cancelled) return res(false);
      const k = clamp((now - t0) / ms, 0, 1);
      fn(easing(k));
      if (k < 1) raf = requestAnimationFrame(step); else res(true);
    };
    raf = requestAnimationFrame(step);
  });
  p.cancel = () => { cancelled = true; cancelAnimationFrame(raf); done(false); };
  return p;
}

const cssLoaded = new Map();
/** Load a stylesheet once (path relative to the site root). */
export function loadCss(href) {
  if (cssLoaded.has(href)) return cssLoaded.get(href);
  const p = new Promise(res => {
    const l = h('link', { rel: 'stylesheet', href });
    l.onload = () => res(true); l.onerror = () => res(false);
    document.head.append(l);
  });
  cssLoaded.set(href, p);
  return p;
}

/** Preload an image; resolves with the HTMLImageElement, or null when it cannot be loaded (never rejects). */
export function loadImage(src) {
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

/** <img> that degrades gracefully: if the file is missing it is replaced by a quiet "not available" tile. */
export function img(src, alt = '', attrs = {}) {
  const el = h('img', { src, alt, loading: 'lazy', decoding: 'async', ...attrs });
  el.addEventListener('error', () => {
    const t = h('div.img-missing', { role: 'img', 'aria-label': alt || 'Image not available' }, h('span', 'Image not available'));
    if (el.className) t.className += ' ' + el.className;
    el.replaceWith(t);
  }, { once: true });
  return el;
}

/** Inline icon set (stroke icons, 24 box). icon('compass') -> <svg> */
const ICONS = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  sound: '<path d="M4 10v4h3l5 4V6L7 10H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  mute: '<path d="M4 10v4h3l5 4V6L7 10H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plan: '<rect x="3" y="4" width="18" height="16"/><path d="M3 10h8v10M11 4v3M15 10h6M15 10v5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5M3 17l9 5 9-5" opacity=".6"/>',
  door: '<path d="M6 21V3h10v18M4 21h16"/><path d="M13 12v.5"/>',
  walk: '<circle cx="13" cy="4.5" r="1.6"/><path d="M9 21l2-6-2-3 1-5 4 2 3 2M13 13l2 3 1 5M10 7L7 9v3"/>',
  pin: '<path d="M12 21s7-6.1 7-11.5A7 7 0 005 9.5C5 14.900 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.100 2.100M17 17l2.100 2.100M4.9 19.100L7 17M17 7l2.100-2.100"/>',
  sunset: '<path d="M3 18h18M6 14a6 6 0 0112 0M12 4v4M5 8l2 2M19 8l-2 2M1 22h22"/>',
  moon: '<path d="M20 14.500A8 8 0 019.500 4a8 8 0 1010.500 10.500z"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  graph: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><circle cx="12" cy="12" r="2"/><path d="M7 12h3M13.500 10.700L17.400 6.500M13.500 13.300l3.900 4.200"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
  bolt: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
  drop: '<path d="M12 3s6 6.300 6 11a6 6 0 01-12 0c0-4.700 6-11 6-11z"/>',
  fan: '<circle cx="12" cy="12" r="1.500"/><path d="M12 10.500C12 7 10 4 7.500 4S5 8 8 10l2.700 1.300M13.500 12c3.500 0 6.500-2 6.500-4.500S16 5 14 8l-1.300 2.700M12 13.500c0 3.500 2 6.500 4.500 6.500s2.500-4-.5-6l-2.700-1.300M10.500 12C7 12 4 14 4 16.500S8 19 10 16l1.300-2.700"/>',
  flame: '<path d="M12 22a7 7 0 007-7c0-4-3-6-4-10-2 1.500-3 3.500-3 6-1.500-1-2-2.500-2-4-2 2-5 4.500-5 8a7 7 0 007 7z"/>',
  bed: '<path d="M3 18v-6a3 3 0 013-3h12a3 3 0 013 3v6M3 15h18M7 9V7h4v2M3 18v2M21 18v2"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  forward: '<path d="M6 12.5l6-6 6 6M6 18.5l6-6 6 6"/>',
  wheelchair: '<circle cx="9.5" cy="4.2" r="1.7"/><path d="M9.5 7.2v6.3h5.2l2.6 5.2M9.5 10h4.6"/><path d="M7.4 12.2a4.6 4.6 0 107.2 5.4"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  minus: '<path d="M5 12h14"/>',
  home: '<path d="M4 11l8-7 8 7M6.5 9.5V20h11V9.5"/>',
  minus: '<path d="M5 12h14"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  route: '<circle cx="6" cy="18" r="2.500"/><circle cx="18" cy="6" r="2.500"/><path d="M8.500 18H15a3 3 0 000-6H9a3 3 0 010-6h6.500"/>',
  film: '<rect x="3" y="4" width="18" height="16"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/>',
};
export function icon(name, size = 18) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.4');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  s.classList.add('ico'); s.innerHTML = ICONS[name] || ICONS.info;
  return s;
}
export const hasIcon = n => n in ICONS;
