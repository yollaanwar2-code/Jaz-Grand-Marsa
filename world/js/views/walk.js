// The walk test (tracker item EX-01): first-person movement on a plain ground with a metre grid.
// It shows no project geometry. The engine is world/js/engine/walk.js.
import { h } from '../core/dom.js';
import { createWalk } from '../engine/walk.js';

export default {
  id: 'walk', title: 'Walk test', css: ['world/css/walk.css'], theme: 'dark', immersive: true,
  mount(root, ctx, app) {
    app.setCrumbs([{ label: 'Walk test' }]);

    const canvas = h('canvas.wk-canvas', {
      tabindex: '0',
      role: 'application',
      'aria-label': 'First-person test ground with no project geometry. Click the view, then use the keys.',
    });
    const hudRoot = h('dl.wk-hud', { 'aria-label': 'Position and view' });
    const hud = {
      root: hudRoot,
      pos: h('dd', { text: '' }),
      heading: h('dd', { text: '' }),
      look: h('dd', { text: '' }),
      eye: h('dd', { text: '' }),
    };
    hudRoot.append(
      h('dt', { text: 'Position (grid)' }), hud.pos,
      h('dt', { text: 'Heading (grid)' }), hud.heading,
      h('dt', { text: 'Look' }), hud.look,
      h('dt', { text: 'Eye height (reference)' }), hud.eye);

    const stage = h('div.wk-stage', canvas, hudRoot);
    const keys = [
      ['W  S', 'Walk forward and back'],
      ['A  D', 'Strafe left and right'],
      ['←  →', 'Turn left and right'],
      ['↑  ↓', 'Look up and down'],
      ['Q  E', 'Eye height down and up'],
      ['Shift', 'Run'],
      ['Drag', 'Turn and look, with the mouse or one finger'],
    ];
    const foot = h('div.wk-foot',
      h('div.wk-head',
        h('span.kicker', { text: 'Walk test' }),
        h('h1.wk-title', { text: 'Walk on the test ground' })),
      h('p.wk-note', {
        text: 'Click the view first, then use the keys. The ground is plain, with a metre grid, to test the walking controls. '
          + 'It holds no project geometry: no building, wall or route is shown here, and walls and collision are not in this test yet.',
      }),
      h('div.wk-actions', h('a.btn', { href: app.href('map') }, 'Master Plan')),
      h('dl.wk-keys', keys.map(([k, v]) => h('div.wk-key', h('dt', h('kbd', { text: k })), h('dd', { text: v })))),
      h('p.wk-phone', { text: 'On a phone, drag to look around. Walking by touch is not in this test yet.' }));

    root.append(h('section.wk', stage, foot));

    const walk = createWalk(canvas, hud);
    if (!walk) {
      hudRoot.remove();
      canvas.replaceWith(h('p.wk-nogl', { text: 'This browser cannot show the test ground, because it has no WebGL.' }));
    }
    return {
      unmount() {
        try { walk && walk.destroy(); } catch (e) { /* the canvas is going away anyway */ }
      },
    };
  },
};
