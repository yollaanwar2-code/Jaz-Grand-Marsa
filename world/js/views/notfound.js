// Unknown address: never a blank screen, always a way back into the world.
import { h } from '../core/dom.js';
export default {
  id: 'notfound', title: 'Not found', theme: 'light',
  mount(root, { params }, app) {
    app.setCrumbs([{ label: 'Not found' }]);
    root.append(h('section.page-msg',
      h('span.kicker', 'This address is not part of the project world'),
      h('h1', 'There is nothing at “' + (params.rest || '') + '”'),
      h('p', 'The Master Plan shows every place you can go.'),
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
        h('a.btn.btn--solid', { href: app.href('map') }, 'Open the Master Plan'),
        h('a.btn', { href: app.href('overview') }, 'Project overview'))));
  },
};
