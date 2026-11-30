// Area landing: goes straight into the area's entry scene; areas without scenes show their record.
export default {
  name: 'area',
  match: p => p[0] === 'area',
  async mount(el, route, ctx) {
    const { h, fmtDate } = ctx.ui, { store } = ctx;
    const a = store.areas.get(route.path[1]);
    if (!a) { el.append(h('div', { class: 'w-paper' }, h('div', { class: 'w-wrap' }, h('p', { class: 'empty' }, 'This place is not available yet.'), h('a', { class: 'w-btn', href: '#/map' }, 'Back to the master plan')))); return; }
    const entry = a.entry && store.scenes.get(a.entry);
    if (entry) { location.replace(store.sceneUrl(entry.id)); return; }
    ctx.chrome.set({ theme: 'paper', crumbs: [{ label: 'Master plan', href: '#/map' }, { label: a.short || a.name }], dossier: { areaId: a.id }, audio: 'site' });
    const rel = store.related(a.id);
    const wrap = h('div', { class: 'w-wrap' },
      h('span', { class: 'w-label' }, a.kicker || ''), h('h1', { class: 'w-h2', style: { margin: '14px 0 16px' } }, a.name),
      h('p', { class: 'w-lead' }, a.summary || ''));
    if (a.status) wrap.append(h('p', { class: 'w-small', style: { marginTop: '14px' } }, h('b', null, 'Status: '), a.status.text, a.status.asOf ? ` (as of ${fmtDate(a.status.asOf)})` : '', a.status.src ? ` · ${a.status.src}` : ''));
    if ((a.facts || []).length) wrap.append(h('h3', { class: 'w-label', style: { margin: '36px 0 10px' } }, 'Recorded facts'), h('ul', { class: 'w-list' }, a.facts.map(f => h('li', null, h('span', { class: 'w-label' }, f.k), h('div', null, f.v), f.src ? h('div', { class: 'w-small' }, 'Source: ' + f.src) : null))));
    const groups = [['Open actions', rel.actions], ['RFIs', rel.rfis], ['Minutes of meeting', rel.moms], ['Decisions', rel.decisions], ['Risks', rel.risks]].filter(g => g[1].length);
    groups.forEach(([t, items]) => wrap.append(h('h3', { class: 'w-label', style: { margin: '30px 0 10px' } }, `${t} · ${items.length}`), h('ul', { class: 'w-list' }, items.slice(0, 8).map(i => h('li', null, h('b', null, i.id + ' '), i.title, i.status ? h('div', { class: 'w-small' }, i.status + (i.date ? ' · ' + fmtDate(i.date) : '')) : null)))));
    if ((a.missing || []).length) wrap.append(h('h3', { class: 'w-label', style: { margin: '30px 0 10px' } }, 'Not yet available'), h('ul', { class: 'w-list' }, a.missing.map(m => h('li', null, m.what, h('div', { class: 'w-small' }, m.note || 'Not Available Yet')))));
    wrap.append(h('div', { style: { marginTop: '40px' } }, h('a', { class: 'w-btn solid', href: '#/map' }, 'Back to the master plan')));
    el.append(h('div', { class: 'w-paper' }, wrap));
  },
  unmount() {}
};
