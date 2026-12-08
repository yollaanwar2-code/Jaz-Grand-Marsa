// Studio Five's Issued-for-Tender drawings for the family room mock-up (Rev 02, 8 December 2026):
// all 25 architecture and interior sheets, as issued. Nothing is redrawn; each sheet opens full size.
import { h } from '../core/dom.js';

const SHEETS = [
  ['JGM-P3-AR-001', 'Cover sheet', 'NTS', 'Cover'], ['JGM-P3-AR-002', 'Drawing list', 'NTS', 'Cover'],
  ['JGM-P3-AR-101', 'As-built plan', '1:25', 'Plans'], ['JGM-P3-AR-102', 'Demolition plan', '1:25', 'Plans'], ['JGM-P3-AR-103', 'Masonry plan', '1:25', 'Plans'],
  ['JGM-P3-AR-104', 'Wall cladding plan', '1:25', 'Plans'], ['JGM-P3-AR-105', 'Furniture plan', '1:25', 'Plans'], ['JGM-P3-AR-106', 'Flooring plan', '1:25', 'Plans'],
  ['JGM-P3-AR-107', 'Ceiling plan', '1:25', 'Plans'], ['JGM-P3-AR-108', 'Reflected ceiling plan', '1:25', 'Plans'], ['JGM-P3-AR-109', 'Lighting plan, wall', '1:25', 'Plans'],
  ['JGM-P3-AR-110', 'Electrical plan', '1:25', 'Plans'], ['JGM-P3-AR-111', 'Elevation key plan', '1:25', 'Plans'],
  ['JGM-P3-AR-201', 'Elevations 1 and 4', '1:20', 'Elevations'], ['JGM-P3-AR-202', 'Elevation 2', '1:20', 'Elevations'], ['JGM-P3-AR-203', 'Elevations 3 and 3A', '1:20', 'Elevations'],
  ['JGM-P3-AR-204', 'Elevations 5 and 7', '1:20', 'Elevations'], ['JGM-P3-AR-205', 'Elevation 6', '1:20', 'Elevations'], ['JGM-P3-AR-206', 'Elevation 8', '1:20', 'Elevations'],
  ['JGM-P3-AR-207', 'Elevation 9', '1:20', 'Elevations'], ['JGM-P3-AR-208', 'Elevation 9*', '1:20', 'Elevations'], ['JGM-P3-AR-209', 'Elevation 10', '1:20', 'Elevations'],
  ['JGM-P3-AR-210', 'Elevations 11, 13 and 13*', '1:20', 'Elevations'], ['JGM-P3-AR-211', 'Elevation 12', '1:20', 'Elevations'], ['JGM-P3-AR-212', 'Elevation 14', '1:20', 'Elevations'],
];
const M = 'world/media/ift/';

export default {
  id: 'ift', title: 'Family room mock-up · IFT drawings', css: ['world/css/ift.css'], theme: 'light', immersive: false,
  mount(root, route, app) {
    app.setCrumbs([{ label: 'Rooms', href: app.href('rooms') }, { label: 'IFT drawings' }]);
    app.setAudioZone('none');
    let group = 'All';
    const grid = h('div.ift-grid');
    const lb = h('div.ift-lb', { hidden: true, onclick: e => { if (e.target === lb || e.target.classList.contains('ift-x')) close(); } });
    const close = () => { lb.hidden = true; lb.replaceChildren(); document.body.style.overflow = ''; };
    const onKey = e => { if (e.key === 'Escape' && !lb.hidden) close(); };
    addEventListener('keydown', onKey);
    const open = i => {
      const [no, title, scale] = SHEETS[i];
      lb.replaceChildren(
        h('button.ift-x', { type: 'button', 'aria-label': 'Close' }, 'Close'),
        h('div.ift-lb-in', h('img', { src: `${M}ift-${String(i + 1).padStart(2, '0')}.webp`, alt: `${title}, ${no}` }),
          h('p', h('b', `${no} · ${title}`), ` · scale ${scale} at A1 · Studio Five · IFT Rev 02 · 8 December 2026. The sheet is shown as issued; read figured dimensions on the PDF.`)));
      lb.hidden = false; document.body.style.overflow = 'hidden';
    };
    const draw = () => {
      grid.replaceChildren(...SHEETS.map((s, i) => [s, i]).filter(([s]) => group === 'All' || s[3] === group).map(([s, i]) =>
        h('button.ift-card', { type: 'button', onclick: () => open(i) },
          h('img', { src: `${M}ift-${String(i + 1).padStart(2, '0')}-t.webp`, alt: '', loading: 'lazy' }),
          h('span.kicker', s[0]), h('b', s[1]), h('small', `${s[3]} · ${s[2]}`))));
    };
    const tabs = h('div.ift-tabs', ['All', 'Plans', 'Elevations', 'Cover'].map(g => h('button', { type: 'button', 'aria-pressed': String(g === 'All'), onclick: e => { group = g; tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); draw(); } }, g)));
    draw();
    root.append(h('section.ift',
      h('div.wrap',
        h('span.kicker', 'Studio Five · Issued for Tender · Revision 02 · 8 December 2026'),
        h('h1.h1', 'Family room mock-up', h('br'), h('span.italic', 'the tender drawings')),
        h('p.lead', 'The 25 architecture and interior sheets of the mock-up room package, as Studio Five issued them: plans at 1:25 and elevations at 1:20. They sit with the MEP drawings, the bills of quantities and the specifications in the same package.'),
        h('div.ift-cta',
          h('a.btn.btn--solid', { href: M + 'jgm-sf-p3-arch-package-rev02.pdf', target: '_blank', rel: 'noopener' }, 'Open the full PDF (6 MB)'),
          h('a.btn', { href: app.href('rooms') }, 'Guest rooms')),
        tabs, grid),
      lb));
    return { unmount() { removeEventListener('keydown', onKey); document.body.style.overflow = ''; } };
  },
};
