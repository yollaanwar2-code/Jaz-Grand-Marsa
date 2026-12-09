// JAZ Grand Marsa · The Project World: application shell.
// Owns the chrome (top bar, breadcrumb, panel, menu, "Master Plan" return pin) and the view
// lifecycle. Every screen is a view module (world/js/views/*.js) mounted into <main id="view">.
// See world/README.md for the contracts.
import { h, $, $$, icon, loadCss, esc, reducedMotion, set } from './core/dom.js';
import { bus } from './core/bus.js';
import { router } from './core/router.js';
import { data } from './core/data.js';
import { progress } from './core/progress.js';
import { today, toDate, dayDiff, fmtDate } from './core/format.js';

const V = name => () => import(`./views/${name}.js`);

/* ---------- routes: one world, many places ---------- */
router
  .register('', V('home'))
  .register('overview', V('overview'))
  .register('map', V('map'))
  .register('map/:level', V('map'))
  .register('area/:area', V('scene'))
  .register('scene/:id', V('scene'))
  .register('rooms', V('rooms'))
  .register('rooms/:type', V('rooms'))
  .register('rooms/:type/:tab', V('rooms'))
  .register('technical', V('technical'))
  .register('technical/:system', V('technical'))
  .register('technical/:system/:item', V('technical'))
  .register('drawings', V('drawings'))
  .register('drawings/:id', V('drawings'))
  .register('ift', V('ift'))
  .register('design', V('design'))
  .register('design/:section', V('design'))
  .register('film', V('film'))
  .register('journey', V('journey'))
  .register('journey/:chapter', V('journey'))
  .register('timeline', V('timeline'))
  .register('intel', V('intel'))
  .register('intel/:module', V('intel'))
  .register('intel/:module/:id', V('intel'))
  .register('graph', V('graph'))
  .register('graph/:ref', V('graph'));
router.setNotFound(V('notfound'));

const NAV = [
  { label: 'Master Plan', path: 'map', match: /^(map|area|scene)/ },
  { label: 'Rooms', path: 'rooms', match: /^rooms/ },
  { label: 'Journey', path: 'journey', match: /^(journey|timeline)/ },
  { label: 'Technical', path: 'technical', match: /^(technical|drawings)/ },
  { label: 'Intelligence', path: 'intel', match: /^(intel|graph)/ },
  { label: 'Overview', path: 'overview', match: /^(overview|design)/ },
];
const MENU = [
  ['Explore', [
    ['Master Plan', 'map', 'The world map: every zone of the project'],
    ['Guest Rooms', 'rooms', 'Room types, 360°, plans, bathroom, terrace'],
    ['Restaurant', 'area/restaurant', 'Dining hall, terrace, service'],
    ['Kitchen', 'area/kitchen', 'Back of house and food service'],
    ['Rooftop Bar', 'area/rooftop', 'GCC concept · latest Operator brief'],
    ['Swimming Pool', 'area/pool', 'Lagoon pool, kids, pavilions'],
    ['Spa', 'area/spa', 'Optional package on the beach'],
    ['Staff Accommodation', 'area/staff', 'The priority package'],
    ['Landscape', 'area/landscape', 'Gardens, piazza, paths'],
    ['Site Works & Utilities', 'area/site', 'Existing site, roads, networks'],
  ]],
  ['Understand', [
    ['Project Overview', 'overview', 'What, where, done, next, decisions'],
    ['Construction Journey', 'journey', 'The project film, day by day'],
    ['Project Timeline', 'timeline', 'Past, current, next'],
    ['Technical · MEP & Electrical', 'technical', 'Systems, layers, locations'],
    ['Drawings', 'drawings', 'Plans in context'],
    ['Family room · IFT drawings', 'ift', 'Studio Five tender sheets, Rev 02, 8 Dec 2026'],
    ['Design · Studio Five', 'design', 'Proposed design, schemes, materials'],
  ]],
  ['Control', [
    ['Project Intelligence', 'intel', 'Programme, cost, procurement, design'],
    ['Project Graph', 'graph', 'How everything connects'],
    ['MOM · RFI · Submittals', 'intel/mom', 'Meetings and correspondence'],
    ['Risks & Decisions', 'intel/risks', 'Registers'],
  ]],
];

/* ---------- chrome ---------- */
const view = $('#view'), bar = $('#bar'), crumbs = $('#crumbs'), panelEl = $('#panel'), scrim = $('#scrim'), sheet = $('#sheet'), homePin = $('#homePin');
let controller = null, activeModule = null, navToken = 0;

function buildChrome() {
  $('#barNav').append(...NAV.map(n => h('a', { href: router.href(n.path), dataset: { path: n.path } }, n.label)));
  $('#soundBtn').append(icon('mute'));
  $('#menuBtn').append(icon('menu'));
  homePin.querySelector('.home-pin-ico').append(icon('compass', 22));

  $('#menuBtn').addEventListener('click', () => toggleSheet(true));
  $('#soundBtn').addEventListener('click', toggleSound);
  scrim.addEventListener('click', () => app.panel.close());
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!sheet.hidden) toggleSheet(false); else if (app.panel.isOpen) app.panel.close(); }
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey) router.go('map');
  });

  sheet.append(
    h('div.sheet-top', h('a.bar-brand', { href: '#/' }, h('b', 'JAZ Grand Marsa'), h('small', 'The Project World')),
      h('button.tool', { type: 'button', 'aria-label': 'Close menu', onclick: () => toggleSheet(false) }, icon('close'))),
    h('div.sheet-cols', MENU.map(([title, items]) => h('section', h('h2.kicker', title),
      h('ul', items.map(([label, path, hint]) => h('li', h('a', { href: router.href(path) }, h('b', label), h('span', hint)))))))),
    h('div.sheet-foot',
      h('a', { href: 'resort/calendar.html' }, 'Project calendar'),
      h('a', { href: 'tracker.html' }, 'Task tracker'),
      h('a', { href: 'workspace.html' }, 'Document workspace'),
      h('a', { href: 'lite/index.html' }, 'Light, text-only version'),
      h('span.sheet-prog', { id: 'sheetProg' })),
  );
  sheet.addEventListener('click', e => { if (e.target.closest('a')) toggleSheet(false); });
}

function toggleSheet(open, { focus = true } = {}) {
  if (sheet.hidden === !open) return;
  sheet.hidden = !open;
  $('#menuBtn').setAttribute('aria-expanded', open);
  document.body.classList.toggle('sheet-open', open);
  if (open) {
    const s = progress.stats();
    $('#sheetProg').textContent = s.total ? `Explored ${s.visited} of ${s.total} places` : '';
    sheet.querySelector('a,button')?.focus();
  } else if (focus) $('#menuBtn').focus();
}

/* ---------- sound ---------- */
let audioMod = null;
async function toggleSound() {
  const btn = $('#soundBtn');
  try {
    audioMod ||= (await import('./engine/audio.js')).audio;
    if (app._zone) audioMod.setZone(app._zone);
    audioMod.setNight(!!app._night); for (const [k, v] of Object.entries(app._fx || {})) audioMod.setFx(k, v);
    const on = await audioMod.toggle();
    btn.setAttribute('aria-pressed', on);
    btn.setAttribute('aria-label', 'Ambient sound: ' + (on ? 'on' : 'off'));
    set(btn, icon(on ? 'sound' : 'mute'));
    if (on) app.toast('Ambient sound on');
  } catch (e) { console.warn('[audio]', e); app.toast('Sound is not available in this browser'); }
}
/** Views tell the app which ambience fits where the visitor stands. No-op until sound is switched on. */
function setAudioZone(zone) { app._zone = zone; audioMod?.setZone(zone); }
/** Day or night for the ambience, and short-lived layers such as a running shower. No-ops until sound is on. */
function setAudioNight(v) { app._night = !!v; audioMod?.setNight(!!v); }
function audioShot(name) { audioMod?.shot?.(name); }
function setAudioFx(name, on) { (app._fx ||= {})[name] = !!on; audioMod?.setFx(name, !!on); }

/* ---------- project day ---------- */
async function initDay() {
  const j = await data.loadOptional('journey');
  const zero = j?.dayZero?.date;
  if (!zero) return;
  const n = dayDiff(today(), zero) + 1;
  app.day = { n, zero, label: j.dayZero.label, source: j.dayZero.source };
  const chip = $('#dayChip');
  if (n > 0) {
    set(chip, h('small', 'Project day'), h('b', String(n).padStart(3, '0')));
    chip.title = `Day ${n} since ${j.dayZero.label} (${fmtDate(zero)})`;
    chip.classList.add('on');
  }
}

/* ---------- panel (drawer on desktop, sheet on phones) ---------- */
const panel = {
  isOpen: false, _onClose: null, _last: null,
  /** panel.open({kicker, title, body: Node|string|Node[], foot: Node[], wide, onClose}) */
  open({ kicker = '', title = '', body = null, foot = null, wide = false, onClose = null, className = '' } = {}) {
    this._last = document.activeElement;
    this._onClose = onClose;
    panelEl.className = 'panel' + (wide ? ' panel--wide' : '') + (className ? ' ' + className : '');
    const bodyEl = h('div.panel-body');
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.append(...[].concat(body).filter(Boolean));
    set(panelEl, 
      h('header.panel-head', h('div', kicker && h('span.kicker', kicker), h('h2', { id: 'panelTitle' }, title)),
        h('button.tool', { type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, icon('close'))),
      bodyEl, foot && h('footer.panel-foot', foot));
    panelEl.hidden = false; scrim.hidden = false;
    panelEl.setAttribute('aria-labelledby', 'panelTitle');
    requestAnimationFrame(() => { panelEl.classList.add('on'); scrim.classList.add('on'); });
    this.isOpen = true; document.body.classList.add('panel-open');
    panelEl.querySelector('.panel-head button').focus({ preventScroll: true });
    bus.emit('panel', { open: true });
    return bodyEl;
  },
  close() {
    if (!this.isOpen) return;
    this.isOpen = false; document.body.classList.remove('panel-open');
    panelEl.classList.remove('on'); scrim.classList.remove('on');
    setTimeout(() => { if (!this.isOpen) { panelEl.hidden = true; scrim.hidden = true; } }, 320);
    const cb = this._onClose; this._onClose = null; cb?.();
    this._last?.focus?.({ preventScroll: true });
    bus.emit('panel', { open: false });
  },
};

/* ---------- public app API handed to every view ---------- */
export const app = {
  router, data, bus, progress, panel, day: null, _zone: null,
  go: (path, query, opts) => router.go(path, query, opts),
  href: (path, query) => router.href(path, query),
  /** Breadcrumb: [{label, href?}] . "Master Plan" is always prepended by the shell. */
  setCrumbs(items = []) {
    const all = [{ label: 'Master Plan', href: router.href('map') }, ...items];
    set(crumbs, ...all.flatMap((c, i) => [
      i ? h('span.sep', { 'aria-hidden': 'true' }, '/') : null,
      c.href && i < all.length - 1 ? h('a', { href: c.href }, c.label) : h('span', { 'aria-current': i === all.length - 1 ? 'page' : null }, c.label),
    ]).filter(Boolean));
    crumbs.hidden = items.length === 0;
  },
  setTheme(theme) { document.body.classList.toggle('theme-dark', theme === 'dark'); document.body.classList.toggle('theme-light', theme !== 'dark'); },
  setHomePin(show) { homePin.hidden = !show; },
  setAudioZone, setAudioNight, setAudioFx, audioShot,
  toast(text, { ms = 2600 } = {}) {
    if (document.body.classList.contains('is-film')) return;   // no notices over the opening film
    const t = h('div.toast', text); $('#toasts').append(t);
    requestAnimationFrame(() => t.classList.add('on'));
    setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 400); }, ms);
  },
  /** Open any project record in the panel: app.openEntity('rfis:RFI-004'), or an area's control sheet: 'area:pool'. */
  async openEntity(ref) {
    try { const m = await import('./core/entity.js'); return m.openEntity(ref, app); }
    catch (e) { console.error('[entity]', e); app.toast('This record could not be opened'); }
  },
  /** Start a guided tour by id (world/data/tours.json). */
  async startTour(id) {
    try { const m = await import('./engine/tour.js'); return m.tour.start(id, app); }
    catch (e) { console.error('[tour]', e); app.toast('The guided tour could not be started'); }
  },
};
window.JGM = app; // for debugging and tests

/* ---------- view lifecycle ---------- */
async function show({ path, params, query, route }) {
  const token = ++navToken;
  toggleSheet(false, { focus: false });
  $$('#barNav a').forEach(a => { const n = NAV.find(x => x.path === a.dataset.path); a.toggleAttribute('aria-current', !!n?.match.test(path || '')); });

  let mod;
  try { mod = (await route.load()).default; }
  catch (e) { console.error('[view] failed to load', path, e); mod = errorView(path, e); }
  if (token !== navToken) return;

  // same view module: let it move inside its own world (no remount, so 360 -> 360 stays seamless)
  if (mod === activeModule && controller?.update) {
    try { await controller.update({ params, query, path }); } catch (e) { console.error('[view] update', e); }
    afterShow(mod, path); return;
  }

  if (app.panel.isOpen) app.panel.close();
  view.classList.add('is-leaving');
  await new Promise(r => setTimeout(r, reducedMotion() ? 0 : 160));
  if (token !== navToken) return;
  try { controller?.unmount?.(); } catch (e) { console.error('[view] unmount', e); }
  controller = null; activeModule = mod;
  await Promise.all((mod.css || []).map(loadCss));
  if (token !== navToken) return;

  view.replaceChildren();
  view.className = 'view view--' + (mod.id || 'x') + (mod.immersive ? ' is-immersive' : ' is-page');
  document.body.classList.toggle('immersive', !!mod.immersive);
  app.setTheme(mod.theme || (mod.immersive ? 'dark' : 'light'));
  app.setHomePin(mod.id !== 'map' && mod.id !== 'home');
  crumbs.hidden = mod.id === 'home' || mod.id === 'map';
  if (!mod.immersive) scrollTo(0, 0);
  try { controller = (await mod.mount(view, { params, query, path }, app)) || null; }
  catch (e) {
    console.error('[view] mount failed', path, e);
    view.replaceChildren(); controller = errorView(path, e).mount(view) || null;
  }
  if (token !== navToken) return;
  view.classList.remove('is-leaving'); view.classList.add('is-entering');
  setTimeout(() => view.classList.remove('is-entering'), 600);
  afterShow(mod, path);
}
function afterShow(mod, path) {
  document.title = (mod.title ? (typeof mod.title === 'function' ? mod.title(router.current) : mod.title) + ' · ' : '') + 'JAZ Grand Marsa';
  bus.emit('view', { id: mod.id, path });
}
function errorView(path, err) {
  return {
    id: 'error', theme: 'light',
    mount(root) {
      root.append(h('section.page-msg',
        h('span.kicker', 'This place could not be opened'),
        h('h1', 'Something is missing here'),
        h('p', 'The rest of the project world is intact. You can go back to the Master Plan and continue from there.'),
        h('p.small', String(err?.message || err || '')),
        h('a.btn', { href: router.href('map') }, 'Back to the Master Plan')));
      app.setCrumbs([{ label: 'Not available' }]);
    },
  };
}

/* ---------- boot ---------- */
async function boot() {
  buildChrome();
  bus.on('route', show);
  bus.on('progress', e => { if (e.type === 'scene' && e.first) { const s = progress.stats(); if (s.total && s.visited === s.total) app.toast('You have explored every place in the project world'); } });
  try { await data.init(); }
  catch (e) {
    console.error('[boot] data', e);
    $('#boot').classList.add('failed');
    $('#boot .boot-in').append(h('p.small', 'The project data could not be loaded. Please reload the page.'));
    return;
  }
  initDay();
  router.start();
  const b = $('#boot'); document.body.classList.remove('is-booting');
  b.classList.add('done'); setTimeout(() => b.remove(), 900);
  bar.classList.toggle('scrolled', scrollY > 24);
  addEventListener('scroll', () => bar.classList.toggle('scrolled', scrollY > 24), { passive: true });
}
boot();
