// Master plan hub: the world map. Click an area, enter it, go deeper, return here.
export default {
  name: 'map',
  match: p => p[0] === 'map',
  async mount(el, route, ctx) {
    const { h } = ctx.ui, { store } = ctx;
    ctx.chrome.set({ theme: 'paper', crumbs: [{ label: 'Master plan' }], audio: 'site' });
    el.classList.add('immersive');
    const dwg = store.drawings.get('dwg-master-plan'), asset = dwg && store.asset(dwg.asset);
    const areas = [...store.areas.values()];
    const onMap = areas.filter(a => a.map && a.map.x != null && !a.map.offmap);
    const off = areas.filter(a => !a.map || a.map.offmap || a.map.x == null);
    let sel = route.query.a && store.areas.get(route.query.a) ? route.query.a : null;

    const card = h('div', { class: 'map-card' });
    const mkBtns = new Map(), listBtns = new Map();

    const select = id => {
      sel = id;
      mkBtns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === id)));
      listBtns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === id)));
      const a = store.areas.get(id);
      if (!a) { card.replaceChildren(h('span', { class: 'w-label' }, 'Choose a place'), h('h2', { class: 'w-h2' }, 'Where would you like to go?'), h('p', { class: 'w-body' }, 'Tap a number on the plan, or pick from the list. Every place opens in 360° or in plan, and always leads back here.')); return; }
      const n = (a.scenes || []).length, v = store.areaVisited(id);
      card.replaceChildren(
        h('span', { class: 'w-label' }, a.kicker || ''),
        h('h2', { class: 'w-h2' }, a.name),
        h('p', { class: 'w-body' }, a.summary || ''),
        a.status ? h('p', { class: 'w-small', style: { marginTop: '10px' } }, h('b', null, 'Status: '), a.status.text, a.status.asOf ? ` (as of ${ctx.ui.fmtDate(a.status.asOf)})` : '') : null,
        a.map && a.map.offmap ? h('p', { class: 'w-small' }, 'Off the master plan: ' + (a.map.offmap.note || '')) : null,
        h('div', { class: 'acts' },
          h('a', { class: 'w-btn solid', href: `#/area/${id}` }, n ? 'Enter' : 'Open'),
          n ? h('span', { class: 'w-small', style: { alignSelf: 'center' } }, `${v}/${n} places explored`) : null));
    };

    const box = h('div', { class: 'box' });
    if (asset) box.append(h('img', { src: store.src(asset.src), alt: 'Resort master plan by Studio Five', width: asset.w, height: asset.h }));
    else box.append(h('p', { class: 'empty' }, 'Master plan not available yet'));
    onMap.forEach(a => {
      const vis = store.areaVisited(a.id) > 0;
      const b = h('button', { class: 'mk' + (vis ? ' vis' : ''), style: { left: a.map.x + '%', top: a.map.y + '%' }, 'aria-label': a.name, 'aria-pressed': 'false', onclick: () => select(a.id) }, a.map.ref || String(a.name[0]));
      mkBtns.set(a.id, b); box.append(b);
    });

    const listRow = (a, i) => { const b = h('button', { 'aria-pressed': 'false', onclick: () => select(a.id) }, h('em', null, a.map && a.map.ref ? a.map.ref : '·'), h('b', null, a.short || a.name), h('span', null, (a.scenes || []).length ? `${(a.scenes || []).length} places` : 'Info')); listBtns.set(a.id, b); return h('li', null, b); };
    const side = h('div', { class: 'map-side' },
      card,
      h('div', { class: 'map-modes' },
        h('a', { class: 'w-btn', href: '#/tour/grand' }, 'Guided tour'),
        h('a', { class: 'w-btn', href: '#/rooms' }, 'Guest rooms'),
        h('a', { class: 'w-btn', href: '#/journey' }, 'Journey')),
      h('div', null, h('span', { class: 'w-label' }, 'On the plan'), h('ul', { class: 'map-areas', style: { marginTop: '8px' } }, onMap.map(listRow))),
      off.length ? h('div', null, h('span', { class: 'w-label' }, 'Beyond the plan'), h('ul', { class: 'map-areas', style: { marginTop: '8px' } }, off.map(listRow))) : null);

    el.append(h('div', { class: 'map-wrap' }, h('div', { class: 'map-main' },
      h('div', { class: 'map-plan' }, box, h('p', { class: 'w-small', style: { margin: '8px 2px 0' } }, asset ? `${store.label(asset)} · ${asset.title}. Green dot: you have been there.` : '')),
      side)));
    select(sel);
  },
  unmount() {}
};
