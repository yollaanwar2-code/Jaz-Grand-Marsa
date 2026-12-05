// Walk the concept, inside the control room: a few 360 views you can drag around, picked from a short list.
// Every view here is an AI concept image, labelled as a concept for discussion. None is a photograph of the
// existing site, a Studio Five design, or an approved design.
import { h } from '../../core/dom.js';
import { createPano } from '../../engine/pano.js';

const LABEL = {
  concept: 'GCC concept · AI-generated panorama · for discussion, not approved design',
};

export async function walkSection() {
  const data = await fetch('world/data/walk360.json').then(r => r.json()).catch(() => ({ items: [] }));
  const items = data.items || [];
  if (!items.length) return null;

  const box = h('div.iw-view');
  const tag = h('span.iw-tag');
  const name = h('b.iw-name');
  const thumbs = h('div.iw-thumbs');
  let viewer = null;

  function show(it) {
    if (viewer) viewer.destroy();
    box.replaceChildren();
    viewer = createPano(box, { src: it.src, lo: it.lo, initial: it.initial, limits: it.limits, label: `${it.title}: concept panorama. Drag to look around.` });
    tag.textContent = LABEL[it.kind] || LABEL.concept;
    tag.classList.add('is-concept');
    name.textContent = it.title;
    thumbs.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', b.dataset.id === it.id ? 'true' : 'false'));
  }

  items.forEach(it => thumbs.append(h('button.iw-thumb', { type: 'button', 'data-id': it.id, onclick: () => show(it) }, it.title)));
  show(items[0]);

  return h('section.iw', { 'aria-label': 'Walk the concept' },
    h('div.iw-head', h('span.kicker', 'Walk the concept'), h('p.small', 'Drag to look around. Pick a place below.')),
    h('div.iw-frame', box, h('div.iw-cap', tag, name)),
    thumbs);
}
