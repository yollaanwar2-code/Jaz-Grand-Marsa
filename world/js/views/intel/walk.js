// Walk the site, inside the control room: a few 360 views you can drag around, picked from a short list.
// Real photographs of the existing site are labelled as such. AI concept views are labelled as concepts
// for discussion and are never shown as the existing site or as an approved design.
import { h } from '../../core/dom.js';
import { createPano } from '../../engine/pano.js';

const LABEL = {
  real: 'Existing site · 360° photograph',
  concept: 'Concept 360° · AI-generated · for discussion, not approved design',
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
    viewer = createPano(box, { src: it.src, lo: it.lo, initial: it.initial, label: it.title });
    tag.textContent = LABEL[it.kind] || LABEL.concept;
    tag.classList.toggle('is-concept', it.kind !== 'real');
    name.textContent = it.title;
    thumbs.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', b.dataset.id === it.id ? 'true' : 'false'));
  }

  items.forEach(it => thumbs.append(h('button.iw-thumb', { type: 'button', 'data-id': it.id, onclick: () => show(it) }, it.title)));
  show(items[0]);

  return h('section.iw', { 'aria-label': 'Walk the site' },
    h('div.iw-head', h('span.kicker', 'Walk the site'), h('p.small', 'Drag to look around. Pick a place below.')),
    h('div.iw-frame', box, h('div.iw-cap', tag, name)),
    thumbs);
}
