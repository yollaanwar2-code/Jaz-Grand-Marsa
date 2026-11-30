export default {
  name: 'hero',
  match: p => p.length === 0,
  async mount(el, route, ctx) {
    const { h } = ctx.ui, { store } = ctx;
    const a = store.asset('gcc-aerial');
    ctx.chrome.set({ theme: 'dark', noCrumbs: true, provenance: a ? store.label(a) : null });
    el.classList.add('immersive');
    const w = store.world.project || {};
    el.append(h('section', { class: 'hero' },
      a ? h('img', { src: store.src(a.src), alt: 'The resort from above, GCC concept', fetchpriority: 'high' }) : null,
      h('div', { class: 'in' },
        h('span', { class: 'w-label' }, w.place || 'Marsa Alam · Red Sea · Egypt'),
        h('h1', { class: 'w-display' }, 'JAZ Grand', h('br'), 'Marsa'),
        h('p', null, w.line || ''),
        h('div', { class: 'act' },
          h('a', { class: 'w-btn on-dark light', href: '#/map', style: { background: '#fff', color: '#141414', borderColor: '#fff' } }, 'Enter the project'),
          h('a', { class: 'w-btn on-dark light', href: '#/tour/grand' }, 'Guided tour'),
          h('a', { class: 'w-btn on-dark light', href: '#/overview' }, 'Project overview'),
          h('a', { class: 'w-btn on-dark light', href: store.root + 'resort/' }, 'Resort website')))
    ));
  },
  unmount() {}
};
