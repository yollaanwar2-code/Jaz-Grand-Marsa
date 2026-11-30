// Bootstrap, hash router, persistent chrome, view registry.
import { store } from './store.js';
import * as ui from './ui.js';
const { h, fmtDate } = ui;

const VIEW_FILES = ['area', 'hero', 'overview', 'map', 'scene', 'rooms', 'tech', 'drawings', 'design', 'journey', 'intel', 'tour'];
const views = [];
let current = null, prevHash = null, histStack = [];

const root = document.getElementById('root');
const viewEl = h('div', { id: 'view' });
const chromeEl = h('div', { id: 'chrome' });
root.append(viewEl, chromeEl);

/* ---------- chrome ---------- */
const C = {
  top: h('div', { class: 'c-top paper' }),
  crumbs: h('div', { class: 'c-crumbs' }),
  prov: h('div', { class: 'c-prov', hidden: true }),
  switches: h('div', { class: 'c-switches' }),
  toast: h('div', { class: 'c-toast' }),
  panel: h('div', { class: 'c-panel' }),
  state: {}
};
const btnMap = h('a', { class: 'c-btn', href: '#/map', 'aria-label': 'Master plan' }, h('span', null, 'Map'));
const btnTour = h('a', { class: 'c-btn', href: '#/tour/grand' }, h('span', null, 'Tour'));
const btnIndex = h('button', { class: 'c-btn', onclick: () => openIndex() }, h('span', null, 'Index'));
const btnSound = h('button', { class: 'c-btn', 'aria-pressed': 'false', 'aria-label': 'Sound', onclick: toggleSound }, h('span', null, 'Sound off'));
const btnDossier = h('button', { class: 'c-btn', hidden: true, onclick: () => openDossier() }, h('span', null, 'Dossier'));
const dayChip = h('div', { class: 'c-day', hidden: true });
C.top.append(h('a', { class: 'c-mark', href: '#/' }, 'JAZ Grand Marsa', h('small', null, 'The project world')), btnDossier, btnTour, btnMap, btnIndex, btnSound, dayChip);
chromeEl.append(C.top, C.crumbs, C.prov, C.switches, C.toast, C.panel);

let audio = null;
async function toggleSound() {
  if (!audio) { try { audio = (await import('./audio.js')).audio; } catch (e) { toast('Sound is not available yet'); return; } }
  const on = audio.toggle();
  btnSound.setAttribute('aria-pressed', on); btnSound.firstChild.textContent = on ? 'Sound on' : 'Sound off';
  if (on && C.state.audio) audio.zone(C.state.audio);
}
function toast(t) { C.toast.textContent = t; C.toast.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => C.toast.classList.remove('on'), 2400); }

const chrome = {
  set(o = {}) {
    C.state = o;
    const dark = (o.theme || 'paper') === 'dark';
    C.top.className = 'c-top ' + (dark ? 'dark' : 'paper');
    C.crumbs.className = 'c-crumbs' + (dark ? '' : ' paper');
    C.crumbs.replaceChildren(...(o.crumbs || []).flatMap((c, i, a) => {
      const el = c.href ? h('a', { href: c.href }, c.label) : h('span', null, c.label);
      return i < a.length - 1 ? [el, h('i', null, '/')] : [el];
    }));
    C.crumbs.style.display = (o.crumbs && o.crumbs.length && !o.noCrumbs) ? '' : 'none';
    C.prov.hidden = !o.provenance; C.prov.textContent = o.provenance || '';
    C.switches.replaceChildren(...(o.switches || []).map(sw => {
      const seg = h('div', { class: 'c-seg', role: 'group', 'aria-label': sw.label || sw.id });
      sw.options.forEach(op => seg.append(h('button', { 'aria-pressed': String(op.id === sw.value), onclick: () => { sw.onChange(op.id); } }, op.label)));
      return seg;
    }));
    btnDossier.hidden = !o.dossier;
    if (o.audio !== undefined && audio) audio.zone(o.audio);
  },
  toast
};
function updateDay() {
  const d = store.projectDay();
  if (!d || !(store.project.meta)) { dayChip.hidden = true; return; }
  dayChip.hidden = false;
  dayChip.replaceChildren(h('b', null, 'Day ' + String(d.day).padStart(3, '0')), d.stage || 'Project');
}

/* ---------- index overlay ---------- */
function panel(title, bodyEl) {
  C.panel.replaceChildren(h('div', { class: 'c-sheet' }, h('button', { class: 'c-close', onclick: closePanel }, 'Close'), h('span', { class: 'w-label' }, title), bodyEl));
  C.panel.classList.add('on');
}
function closePanel() { C.panel.classList.remove('on'); }
C.panel.addEventListener('click', e => { if (e.target === C.panel) closePanel(); });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (C.panel.classList.contains('on')) closePanel(); else if (location.hash && !/^#\/(map)?$/.test(location.hash)) back(); } if ((e.key === 'm' || e.key === 'M') && !e.target.closest('input,textarea')) location.hash = '#/map'; });

function openIndex() {
  const rows = [...store.areas.values()].map((a, i) => {
    const n = (a.scenes || []).length, v = store.areaVisited(a.id);
    return h('li', null, h('a', { href: `#/area/${a.id}`, onclick: closePanel }, h('em', null, String(i + 1).padStart(2, '0')), h('b', null, a.name), h('span', { class: v ? 'vis' : '' }, n ? `${v}/${n} places` : 'Information')));
  });
  const layers = [['Master plan', '#/map'], ['Guest room explorer', '#/rooms'], ['MEP and electrical', '#/tech'], ['Drawings', '#/drawings'], ['Design · Studio Five', '#/design'], ['Construction journey', '#/journey'], ['Project intelligence', '#/intel'], ['Project overview', '#/overview']];
  panel('Index', h('div', null, h('h3', { class: 'w-h3' }, 'Everywhere in the project'), h('ul', { class: 'ix-list' }, rows),
    h('h3', { class: 'w-h3', style: { marginTop: '28px' } }, 'Layers'),
    h('ul', { class: 'ix-list' }, layers.map(([t, href], i) => h('li', null, h('a', { href, onclick: closePanel }, h('em', null, '·'), h('b', null, t), h('span', null, '')))))));
}
function openDossier() {
  const id = C.state.dossier && C.state.dossier.areaId, a = store.areas.get(id); if (!a) return;
  const rel = store.related(id), body = h('div', null);
  body.append(h('h3', { class: 'w-h3' }, a.name), h('p', { class: 'w-body' }, a.summary || ''));
  if (a.status) body.append(h('p', { class: 'w-small', style: { marginTop: '14px' } }, h('b', null, 'Status: '), a.status.text, a.status.asOf ? ` (as of ${fmtDate(a.status.asOf)})` : ''));
  if ((a.facts || []).length) body.append(h('ul', { class: 'w-list', style: { marginTop: '16px' } }, a.facts.map(f => h('li', null, h('span', { class: 'w-label' }, f.k), h('div', null, f.v), f.src ? h('div', { class: 'w-small' }, 'Source: ' + f.src) : null))));
  const groups = [['Open actions', rel.actions], ['RFIs', rel.rfis], ['Minutes of meeting', rel.moms], ['Submittals', rel.submittals], ['Decisions', rel.decisions], ['Risks', rel.risks], ['Issues', rel.issues]].filter(g => g[1].length);
  groups.forEach(([t, items]) => body.append(h('h4', { class: 'w-label', style: { margin: '22px 0 6px' } }, `${t} · ${items.length}`), h('ul', { class: 'w-list' }, items.slice(0, 6).map(i => h('li', null, h('b', null, i.id + ' '), i.title, i.status ? h('div', { class: 'w-small' }, i.status + (i.date ? ' · ' + fmtDate(i.date) : '')) : null)))));
  if (!groups.length && !(a.facts || []).length) body.append(h('p', { class: 'empty' }, 'Not Available Yet'));
  if ((a.missing || []).length) body.append(h('h4', { class: 'w-label', style: { margin: '22px 0 6px' } }, 'Not yet available'), h('ul', { class: 'w-list' }, a.missing.map(m => h('li', null, m.what, h('div', { class: 'w-small' }, m.note || 'Not Available Yet')))));
  panel('Dossier', body);
}

/* ---------- router ---------- */
function parse() {
  const raw = location.hash.replace(/^#\/?/, ''), [p, q = ''] = raw.split('?');
  const path = p.split('/').filter(Boolean).map(decodeURIComponent);
  return { path, query: Object.fromEntries(new URLSearchParams(q)), hash: location.hash || '#/' };
}
function go(hash) { location.hash = hash; }
function back() {
  histStack.pop(); const prev = histStack.pop();
  if (prev && prev !== location.hash) go(prev); else go('#/map');
}
const ctx = { store, go, back, chrome, ui, audio: { zone(z) { C.state.audio = z; if (audio) audio.zone(z); } }, panel, closePanel };

async function route() {
  const r = parse();
  if (histStack[histStack.length - 1] !== r.hash) histStack.push(r.hash);
  if (histStack.length > 50) histStack.shift();
  closePanel();
  if (current && current.unmount) { try { current.unmount(); } catch (e) { console.error(e); } }
  viewEl.replaceChildren(); viewEl.scrollTop = 0; viewEl.className = '';
  chrome.set({ theme: 'paper' });
  const v = views.find(x => { try { return x.match(r.path); } catch (e) { return false; } });
  current = v || null;
  if (!v) { viewEl.append(h('div', { class: 'w-paper' }, h('div', { class: 'w-wrap' }, h('p', { class: 'empty' }, 'This place does not exist yet.'), h('a', { class: 'w-btn', href: '#/map' }, 'Back to the master plan')))); return; }
  try { await v.mount(viewEl, r, ctx); } catch (e) {
    console.error(e);
    viewEl.replaceChildren(h('div', { class: 'w-paper' }, h('div', { class: 'w-wrap' }, h('p', { class: 'empty' }, 'This place could not be opened.'), h('a', { class: 'w-btn', href: '#/map' }, 'Back to the master plan'))));
  }
}

async function boot() {
  // legacy links
  if (/^#(pv=|film|3d)/.test(location.hash)) { location.replace(store.root + 'workspace.html' + location.hash); return; }
  await store.load(); updateDay();
  for (const f of VIEW_FILES) {
    try { const m = await import(`./views/${f}.js`); views.push(m.default); } catch (e) { /* view not built yet */ }
  }
  addEventListener('hashchange', route);
  if (!location.hash) location.replace('#/');
  route();
}
boot();
window.__world = { store, ctx };
