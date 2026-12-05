// Guided tours: a route through the world with a caption at each stop. The tour only drives what
// a visitor could do by hand (go to a place, turn to look at something, open a section), so it can
// be paused or left at any stop and exploration simply continues from there.
//
//   tour.start('grand', app)    tours come from world/data/tours.json:
//   { "tours": [ { "id", "title", "summary", "minutes", "steps": [
//       { "scene": "pool-main", "view": "sf-day", "look": {"yaw":20,"pitch":-5,"fov":80}, "caption": "…", "seconds": 10 },
//       { "route": "map", "caption": "…" } ] } ] }
import { h, icon, set, reducedMotion } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { data } from '../core/data.js';
import { progress } from '../core/progress.js';

let bar = null, state = null, timer = 0, raf = 0, offScene = null;

function build() {
  bar = h('div.tourbar', { role: 'region', 'aria-label': 'Guided tour' });
  document.body.append(bar);
}
function draw() {
  const { t, i, paused } = state, s = t.steps[i];
  set(bar,
    h('div.tourbar-prog', h('i', { style: { width: ((i + 1) / t.steps.length * 100) + '%' } })),
    h('div.tourbar-in',
      h('div.tourbar-txt', h('span.kicker', `${t.title} · ${i + 1} of ${t.steps.length}`), h('p', { 'aria-live': 'polite' }, s.caption || '')),
      h('div.tourbar-ctl',
        h('button.tool', { type: 'button', 'aria-label': 'Previous stop', disabled: i === 0, onclick: () => go(i - 1) }, icon('back', 16)),
        h('button.tool', { type: 'button', 'aria-label': paused ? 'Continue the tour' : 'Pause the tour', onclick: () => { state.paused = !state.paused; draw(); schedule(); } }, icon(paused ? 'play' : 'pause', 16)),
        h('button.tool', { type: 'button', 'aria-label': 'Next stop', onclick: () => go(i + 1) }, icon('arrow', 16)),
        h('button.tourbar-exit', { type: 'button', onclick: () => stop(true) }, 'Explore freely'))));
}
function schedule() {
  clearTimeout(timer);
  if (!state || state.paused) return;
  const s = state.t.steps[state.i];
  timer = setTimeout(() => go(state.i + 1), (s.seconds || 11) * 1000);
}
function go(i) {
  if (!state) return;
  const { t, app } = state;
  if (i >= t.steps.length) { progress.tourDone(t.id); app.toast('End of the tour. The world is yours to explore.'); return stop(false); }
  state.i = Math.max(0, i);
  const s = t.steps[state.i];
  draw(); schedule();
  if (s.scene) {
    const cur = app.router.current;
    const same = cur?.params?.id === s.scene && (!s.view || cur.query?.v === s.view);
    if (same) { if (s.look && state.stage) state.stage.lookAt(s.look, reducedMotion() ? 0 : 2600); }
    else app.go('scene/' + s.scene, s.view ? { v: s.view } : null);
  } else if (s.route) app.go(s.route, s.query || null);
}
function stop(say) {
  clearTimeout(timer); cancelAnimationFrame(raf); offScene?.(); offScene = null;
  if (bar) { bar.classList.remove('on'); const b = bar; bar = null; setTimeout(() => b.remove(), 400); }
  document.body.classList.remove('touring');
  if (say && state) state.app.toast('Free exploration');
  state = null;
}

export const tour = {
  get active() { return !!state; },
  async list() { const j = await data.loadOptional('tours', { tours: [] }); return j.tours || []; },
  async start(id, app) {
    const t = (await this.list()).find(x => x.id === id);
    if (!t || !t.steps?.length) { app.toast('This tour is not available yet'); return false; }
    if (state) stop(false);
    if (!bar) build();
    state = { t, i: 0, paused: false, app, stage: null };
    document.body.classList.add('touring');
    requestAnimationFrame(() => bar.classList.add('on'));
    offScene = bus.on('scene', ({ scene, stage }) => {
      if (!state) return; state.stage = stage;
      const s = state.t.steps[state.i];
      if (s?.scene === scene.id && s.look) setTimeout(() => state && stage.lookAt(s.look, reducedMotion() ? 0 : 2800), 900);
    });
    go(0);
    return true;
  },
  stop: () => stop(true),
};
