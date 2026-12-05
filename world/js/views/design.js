// Design · Studio Five: the proposed design as Studio Five submitted it, kept in its own chapter so
// it is never confused with the site as it stands or with GCC's own concepts. A monograph in eight
// chapters: presentations, master plan, spaces, guest rooms, bathroom, palette and materials, the
// 360° views, and, set apart at the end, the GCC concept images for discussion.
//
// Data: world/data/design.json (texts written from the images and the record, asset ids, record
// links), the asset registry (every image's provenance, source and approval), record.json view "rn"
// (the presentations register as GCC recorded it), project.json (sfDocuments, submittals,
// masterPlanElements, actions ...), drawings.json (outlines of the master plan elements, optional)
// and the scene files (where an image is also a place in the world).
// Routes: #/design  ·  #/design/<section>  (presentations, masterplan, spaces, rooms, bathroom,
// materials, panoramas, gcc). Moving between sections scrolls inside the same page.
import { h, set, put, icon, img, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { badge, credit, provenance, STATES } from '../core/labels.js';
import { fmtDate, statusTone, toDate, today, iso, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityRow } from '../core/entity.js';

let SECTIONS = []; // kept for the title function (it runs after mount)

/* ---------- small helpers ---------- */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** "16 Nov 2026" -> "2026-11-16"; anything else -> null. */
function parseDay(t) {
  const m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/.exec(String(t || '').trim());
  return m && m[2].toLowerCase() in MON ? iso(new Date(+m[3], MON[m[2].toLowerCase()], +m[1])) : null;
}
const cellText = c => (c == null ? '' : typeof c === 'object' ? String(c.text ?? '') : String(c));
const cellHref = c => (c && typeof c === 'object' ? (c.links || []).find(l => l.href)?.href || null : null);
const norm = u => { try { return decodeURIComponent(String(u || '')).trim(); } catch (e) { return String(u || '').trim(); } };
const na = (t = DATA_REQUIRED) => h('span.na', t);
const ext = (href, label) => (href ? h('a.dg-ext', { href, target: '_blank', rel: 'noopener' }, label, ' ↗') : null);

/** The right file for the space an image takes on screen. */
function srcFor(a, cssW = 800) {
  if (!a) return '';
  const want = cssW * Math.min(window.devicePixelRatio || 1, 2);
  if (a.kind === 'pano360') return want <= 520 && a.thumb ? a.thumb : a.lo || a.thumb || a.src;
  if (a.thumb && want <= 500) return a.thumb;
  const list = Object.entries(a.srcset || {}).map(([w, f]) => [+w, f]).sort((x, y) => x[0] - y[0]);
  for (const [w, f] of list) if (w >= want * 0.85) return f;
  return a.src || list[list.length - 1]?.[1] || '';
}
const ratioOf = a => (a?.w && a?.h ? `${a.w} / ${a.h}` : '3 / 2');

/** Where each image is also a place in the world: asset id -> [{scene, view, state, title, area}]. */
async function placeIndex() {
  const files = [...new Set(Object.values(data.sceneIndex).map(m => m.file))];
  const loaded = await Promise.all(files.map(f => data.loadOptional('scenes/' + f, { scenes: [] })));
  const map = new Map();
  for (const f of loaded) for (const s of f?.scenes || []) for (const v of s.views || []) {
    if (!v.asset) continue;
    if (!map.has(v.asset)) map.set(v.asset, []);
    map.get(v.asset).push({ scene: s.id, view: v.id, state: v.state, title: s.title, area: s.area });
  }
  return map;
}

export default {
  id: 'design',
  title: r => { const s = SECTIONS.find(x => x.id === r?.params?.section); return s ? `${s.title} · Design · Studio Five` : 'Design · Studio Five'; },
  css: ['world/css/design.css'], theme: 'light', immersive: false,

  async mount(root, route, app) {
    app.setAudioZone('none');
    const [cfg, rec, drw] = await Promise.all([data.loadOptional('design'), data.loadOptional('record'), data.loadOptional('drawings')]);
    await data.project().catch(() => null);
    if (!cfg) {
      app.setCrumbs([{ label: 'Design · Studio Five' }]);
      root.append(h('section.page-msg', h('span.kicker', 'Design · Studio Five'), h('h1', 'This chapter is not available'),
        h('p', 'The design chapter could not be loaded. The drawings and the places of the world are unaffected.'),
        h('div.chips', h('a.btn', { href: app.href('drawings') }, 'Drawings'), h('a.btn', { href: app.href('map') }, 'Back to the Master Plan'))));
      return {};
    }
    SECTIONS = cfg.sections || [];
    const [places, sfDocs, MPE] = await Promise.all([placeIndex().catch(() => new Map()), data.collection('sfDocuments').catch(() => []), data.collection('masterPlanElements').catch(() => [])]);
    const docByUrl = new Map(sfDocs.filter(d => d.url).map(d => [norm(d.url), d.id]));
    let lightbox = null;

    /** The scene (and view) that shows an image in the world. */
    function placeOf(id) {
      const a = data.asset(id); const list = places.get(id) || [];
      if (!list.length) return null;
      const st = provenance(a).state;
      const best = [...list].sort((x, y) => ((y.state === st) * 2 + (y.area === a?.area)) - ((x.state === st) * 2 + (x.area === a?.area)))[0];
      return { ...best, href: app.href('scene/' + best.scene, { v: best.view }) };
    }
    const inWorld = (id, label = 'In the world') => { const p = placeOf(id); return p ? h('a.dg-in', { href: p.href, 'aria-label': `${label}: ${p.title}` }, label, h('span', p.title)) : null; };

    /** One plate: the image, its provenance badge, its caption; a tap enlarges it. */
    function plate(id, o = {}) {
      const a = data.asset(id);
      const cls = ['dg-fig', o.cls || ''].join(' ').trim();
      if (!a) return h('figure', { class: cls }, h('div.img-missing.dg-missing', { style: { aspectRatio: o.ratio || '3 / 2' } }, h('span', NOT_AVAILABLE)), o.label ? h('figcaption.dg-cap', h('span.dg-cap-t', h('b', o.label))) : null);
      const group = (o.group || [id]).filter(x => data.asset(x) && data.asset(x).kind !== 'pano360');
      const cap = o.cap === false ? null : o.cap ?? a.title;
      return h('figure', { class: cls },
        h('button.dg-fig-btn', { type: 'button', style: { aspectRatio: o.ratio || ratioOf(a) }, 'aria-label': `Enlarge: ${a.title}`, onclick: () => openLightbox(group, Math.max(0, group.indexOf(id))) },
          img(srcFor(a, o.w || 800), a.title), badge(a, { compact: o.compact !== false }), o.overlay || null),
        cap || o.label || o.place !== false ? h('figcaption.dg-cap',
          h('span.dg-cap-t', o.label ? h('b', o.label) : null, cap ? h('span', cap) : null),
          o.place === false ? null : inWorld(id)) : null);
    }

    /* ---------- lightbox: the image large, zoomable, with its label and its place ---------- */
    async function openLightbox(ids, start) {
      const list = ids.map(x => data.asset(x)).filter(Boolean);
      if (!list.length) return;
      closeLightbox();
      let createPlanView;
      try { ({ createPlanView } = await import('../engine/flat.js')); } catch (e) { console.error('[design] viewer', e); app.toast('The image viewer is not available'); return; }
      const before = document.activeElement;
      const stage = h('div.dg-lb-stage'), meta = h('div.dg-lb-meta'), count = h('span.dg-lb-n.num');
      const prev = h('button.tool.dg-lb-go', { type: 'button', 'aria-label': 'Previous image', onclick: () => show(i - 1) }, icon('back'));
      const next = h('button.tool.dg-lb-go', { type: 'button', 'aria-label': 'Next image', onclick: () => show(i + 1) }, icon('arrow'));
      const close = h('button.tool.dg-lb-x', { type: 'button', 'aria-label': 'Close the image', onclick: () => closeLightbox() }, icon('close'));
      const el = h('div.dg-lb.on-image', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Image' },
        h('div.dg-lb-top', h('span.kicker', 'Design · Studio Five'), count, close), stage,
        h('div.dg-lb-bot', list.length > 1 ? prev : h('span'), meta, list.length > 1 ? next : h('span')));
      let i = 0, viewer = null;
      function show(k) {
        i = (k + list.length) % list.length; const a = list[i];
        try { viewer?.destroy(); } catch (e) { /* already gone */ }
        stage.replaceChildren();
        viewer = createPlanView(stage, { src: srcFor(a, Math.max(innerWidth, 1200)), lo: a.thumb || null, w: a.w, h: a.h, maxZoom: 5, padding: 0.02, alt: a.title });
        count.textContent = list.length > 1 ? `${i + 1} / ${list.length}` : '';
        const p = placeOf(a.id);
        set(meta, badge(a), h('b', a.title), credit(a) ? h('span.small', credit(a)) : null,
          p ? h('a.more', { href: p.href, onclick: () => closeLightbox({ restore: false }) }, 'See it in the world · ' + p.title) : null);
      }
      function key(e) {
        if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
        else if (e.key === 'ArrowLeft' && list.length > 1) { e.preventDefault(); show(i - 1); }
        else if (e.key === 'ArrowRight' && list.length > 1) { e.preventDefault(); show(i + 1); }
        else if (e.key === 'Tab') { const f = [...el.querySelectorAll('button,a[href],[tabindex="0"]')].filter(x => x.offsetParent !== null); if (f.length) { const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } }
        // the viewer is modal: no key reaches the page or the shell (the shell's "m" would leave for the map)
        e.stopPropagation();
      }
      addEventListener('keydown', key, true);
      document.body.append(el); document.body.classList.add('dg-lb-open');
      requestAnimationFrame(() => el.classList.add('on'));
      lightbox = { el, destroy: () => { try { viewer?.destroy(); } catch (e) { /* gone */ } removeEventListener('keydown', key, true); }, before };
      show(start || 0);
      close.focus({ preventScroll: true });
    }
    function closeLightbox({ restore = true } = {}) {
      if (!lightbox) return;
      const lb = lightbox; lightbox = null;
      lb.destroy(); lb.el.remove(); document.body.classList.remove('dg-lb-open');
      if (restore) lb.before?.focus?.({ preventScroll: true });
    }

    /* ---------- the page ---------- */
    const sec = id => SECTIONS.find(s => s.id === id) || { id, no: '', title: id, short: '' };
    const counts = {};
    const chapters = [];
    const add = (id, fn) => {
      try { const node = fn(); if (node) chapters.push(node); }
      catch (e) { console.error('[design]', id, e); chapters.push(chapter(id, h('p.small', 'This chapter could not be drawn from the record. The rest of the page is unaffected.'))); }
    };
    function chapter(id, ...kids) {
      const s = sec(id), gcc = s.separate || id === 'gcc';
      const state = STATES.find(x => x.id === (gcc ? 'gcc' : 'sf'));
      return h('section.dg-ch', { id: 'dg-' + id, class: gcc ? 'dg-ch--gcc' : '', 'aria-labelledby': 'dg-h-' + id },
        h('header.dg-ch-head',
          h('span.dg-ch-no.num', { 'aria-hidden': 'true' }, s.no),
          h('div.dg-ch-t',
            h('span.dg-state', { class: 'dg-state--' + (gcc ? 'gcc' : 'sf') }, h('i'), state ? (state.hint.startsWith(state.label) ? state.hint : `${state.label} · ${state.hint}`) : ''),
            h('h2.h2', { id: 'dg-h-' + id }, s.title),
            s.short ? h('p.dg-ch-short', s.short) : null)),
        kids);
    }

    add('presentations', () => presentations());
    add('masterplan', () => masterplan());
    add('spaces', () => spaces());
    add('rooms', () => rooms());
    add('bathroom', () => bathroom());
    add('materials', () => materials());
    add('panoramas', () => panoramas());
    add('gcc', () => gccChapter());

    /* ---------- cover, contents, chapter index ---------- */
    const cv = cfg.cover || {};
    const coverAsset = data.asset(cv.asset);
    const head = h('header.dg-head.wrap',
      h('span.kicker', cv.kicker || 'Design · Studio Five'),
      h('h1.dg-title', cv.title || 'The proposed design'),
      h('div.dg-head-cols',
        cv.lead ? h('p.lead', cv.lead) : null,
        h('div.dg-head-side',
          cv.note ? h('p.small', cv.note) : null,
          h('ul.dg-legend', { 'aria-label': 'What the labels mean' }, STATES.map(s => h('li', { class: 'dg-legend--' + s.id }, h('i'), h('b', s.label), h('span', s.hint)))),
          cfg.asOf ? h('p.dg-asof', 'As recorded ' + fmtDate(cfg.asOf)) : null)));
    const coverPlate = coverAsset ? h('div.dg-cover.wrap', plate(cv.asset, { w: 1600, cls: 'dg-fig--cover', ratio: '21 / 9', group: (cfg.masterplan?.aerials || []).map(x => x.asset).concat(cv.asset).filter((v, k, arr) => arr.indexOf(v) === k) })) : null;

    const toc = h('nav.dg-toc.wrap', { 'aria-label': 'Contents' },
      h('h2.kicker', 'Contents'),
      h('ol', SECTIONS.map(s => h('li', { class: s.separate ? 'dg-toc--gcc' : '' },
        h('a', { href: app.href('design/' + s.id), onclick: e => sameRoute(e, s.id) },
          h('span.dg-toc-no.num', s.no), h('span.dg-toc-t', h('b', s.title), h('small', s.short)), h('span.dg-toc-n', counts[s.id] || ''))))));

    const indexLinks = SECTIONS.map(s => h('a', { href: app.href('design/' + s.id), dataset: { id: s.id }, class: s.separate ? 'dg-ix--gcc' : '', title: s.title, onclick: e => sameRoute(e, s.id) }, h('span.num', s.no), h('span', String(s.title).split(' · ')[0])));
    const indexList = h('div.dg-index-l', indexLinks);
    const index = h('nav.dg-index', { 'aria-label': 'Chapters' }, h('div.dg-index-in', h('a.dg-index-home', { href: app.href('design'), onclick: e => { if (location.hash === app.href('design')) { e.preventDefault(); scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); } } }, 'Design · Studio Five'), indexList));

    const onward = h('footer.dg-foot.wrap',
      h('span.kicker', 'Continue'),
      h('div.dg-foot-l',
        tile('drawings', 'Drawings', 'The plans in context: master plan, restaurant, the five room layouts.'),
        tile('rooms', 'Guest rooms', 'Walk through the family room in 360° and see the standard room.'),
        tile('intel/design', 'Design management', 'Disciplines, stages, late items, submittals and RFIs.'),
        tile('map', 'Master Plan', 'Every zone of the project as a place you can enter.')),
      h('p.small', 'Studio Five material is proposed design at concept stage, under GCC review, unless the record says otherwise. Files open on SharePoint for people with access to the GCC Technical Office site.'));
    function tile(path, title, text) { return h('a.tile', { href: app.href(path) }, h('span.kicker', 'Go to'), h('b', title), h('p', text)); }

    root.append(h('article.dg', head, coverPlate, toc, index, h('div.dg-body', chapters), onward));

    /* ---------- reading position ---------- */
    function sameRoute(e, id) { if (location.hash === app.href('design/' + id)) { e.preventDefault(); go(id); } }
    function go(id, smooth = true) {
      const el = id && root.querySelector('#dg-' + CSS.escape(id));
      if (!el) { if (!id) scrollTo({ top: 0, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' }); return; }
      el.scrollIntoView({ behavior: smooth && !reducedMotion() ? 'smooth' : 'auto', block: 'start' });
    }
    let raf = 0;
    const barH = () => document.getElementById('bar')?.offsetHeight || 64;
    const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; index.classList.toggle('on', toc.getBoundingClientRect().bottom < barH() + 80); }); };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    const ioCh = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) {
        const id = e.target.id.slice(3);
        indexLinks.forEach(a => a.toggleAttribute('aria-current', a.dataset.id === id));
        const cur = indexLinks.find(a => a.dataset.id === id);
        if (cur && indexList.scrollWidth > indexList.clientWidth) {
          const l = cur.offsetLeft - indexList.offsetLeft, r = l + cur.offsetWidth;
          if (l < indexList.scrollLeft || r > indexList.scrollLeft + indexList.clientWidth) indexList.scrollTo({ left: Math.max(0, l - 24), behavior: reducedMotion() ? 'auto' : 'smooth' });
        }
      }
    }, { rootMargin: '-30% 0px -65% 0px' });
    root.querySelectorAll('.dg-ch').forEach(c => ioCh.observe(c));

    function crumbs(id) {
      const s = SECTIONS.find(x => x.id === id);
      app.setCrumbs(s ? [{ label: 'Design · Studio Five', href: app.href('design') }, { label: s.title }] : [{ label: 'Design · Studio Five' }]);
    }
    crumbs(route.params.section);
    if (route.params.section) requestAnimationFrame(() => go(route.params.section, false));

    return {
      update({ params }) { closeLightbox({ restore: false }); crumbs(params.section); go(params.section); onScroll(); },
      unmount() { closeLightbox({ restore: false }); removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); ioCh.disconnect(); },
    };

    /* ======================================================================================
       01 · Presentations
       ====================================================================================== */
    function presentations() {
      const P = cfg.presentations || {};
      const rn = rec?.views?.rn?.parties?.vs || [];
      const tIdx = rn.findIndex(b => b.type === 'heading' && /presentations/i.test(b.text || ''));
      const table = rn.slice(tIdx + 1).find(b => b.type === 'table') || rn.find(b => b.type === 'table');
      const col = name => (table?.head || []).findIndex(x => x.toLowerCase() === name);
      const rowsP = (table?.rows || []).map(r => {
        const title = cellText(r[col('presentation')]), href = cellHref(r[col('file')]);
        const doc = findDoc(href);
        const link = (P.links || []).find(l => l.match === title) || {};
        const [series, rev] = title.split(' · ');
        return { title, series: series || title, rev: rev || '', dateText: cellText(r[col('date')]), dateISO: parseDay(cellText(r[col('date')])), contents: cellText(r[col('contents')]), status: cellText(r[col('status')]), href, doc, link };
      });
      counts.presentations = rowsP.length ? `${rowsP.length} issues` : '';
      if (!rowsP.length) return chapter('presentations', P.lead ? h('p.dg-text', P.lead) : null, h('p', na(DATA_REQUIRED)), h('p.small', 'The presentations register is not in the record files.'));

      const series = [...new Set(rowsP.map(r => r.series))];
      const current = rowsP.filter(r => statusTone(r.status) === 'now' || /current/i.test(r.status)).length;
      const pendRefs = (P.pending?.refs || []).filter(r => data.entity(r));
      const pendDue = pendRefs.map(r => data.entity(r)?.dueISO).find(Boolean) || null;

      // the issue sequence, drawn on a time line
      const dates = rowsP.map(r => r.dateISO).filter(Boolean).concat(pendDue ? [pendDue] : []).sort();
      let drawing = null;
      if (dates.length) {
        const t0 = toDate(dates[0]), t1 = toDate(dates[dates.length - 1]);
        const a = new Date(t0); a.setDate(a.getDate() - 5); const b = new Date(t1); b.setDate(b.getDate() + 6);
        const span = b - a, x = d => ((toDate(d) - a) / span * 100).toFixed(3) + '%';
        const ticks = []; const c = new Date(a.getFullYear(), a.getMonth(), 1); while (c <= b) { if (c >= a) ticks.push(new Date(c)); c.setMonth(c.getMonth() + 1); }
        const weeks = []; const w = new Date(a); w.setDate(w.getDate() + ((8 - w.getDay()) % 7)); while (w <= b) { weeks.push(new Date(w)); w.setDate(w.getDate() + 7); }
        const now = today(), nowIn = now >= a && now <= b;
        const lanes = series.map(s => ({ label: s, items: rowsP.filter(r => r.series === s && r.dateISO) }));
        const scroller = h('div.dg-seq-scroll');
        requestAnimationFrame(() => { if (scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft = scroller.scrollWidth; });
        drawing = h('figure.dg-seq', { 'aria-label': 'Issue sequence of the Studio Five presentations' },
          put(scroller, h('div.dg-seq-in',
            h('div.dg-seq-axis', h('span.dg-seq-lab'), h('div.dg-seq-track',
              weeks.map(d => h('i.dg-seq-wk', { style: { left: x(d) } })),
              ticks.map(d => h('span.dg-seq-m', { style: { left: x(d) } }, d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }))),
              nowIn ? h('span.dg-seq-today', { style: { left: x(now) } }, h('em', 'Today')) : null)),
            lanes.map(l => h('div.dg-seq-lane', h('span.dg-seq-lab', l.label), h('div.dg-seq-track',
              h('i.dg-seq-line', { style: { left: x(l.items[0]?.dateISO || dates[0]), width: `calc(${x(l.items[l.items.length - 1]?.dateISO || dates[0])} - ${x(l.items[0]?.dateISO || dates[0])})` } }),
              l.items.map((r, k) => h('button.dg-iss', { type: 'button', class: 'dg-iss--' + statusTone(r.status) + (k % 2 ? ' dg-iss--up' : ''), style: { left: x(r.dateISO) }, title: `${r.title} · ${r.dateText} · ${r.status}`, 'aria-label': `${r.title}, ${r.dateText}, ${r.status}`, onclick: () => (r.doc ? app.openEntity('sfDocuments:' + r.doc) : null) },
                h('i'), h('span', r.rev || r.title)))))),
            pendDue ? h('div.dg-seq-lane.dg-seq-lane--wait', h('span.dg-seq-lab', data.entity(pendRefs[0])?.shortTitle || 'Awaited'), h('div.dg-seq-track',
              h('button.dg-iss.dg-iss--wait', { type: 'button', style: { left: x(pendDue) }, title: P.pending?.text || '', 'aria-label': P.pending?.text || 'Awaited', onclick: () => app.openEntity(pendRefs[0]) }, h('i'), h('span', 'Awaited')))) : null)),
          h('figcaption.dg-seq-leg',
            h('span', h('i.dg-k.dg-k--now'), 'Current'), h('span', h('i.dg-k.dg-k--done'), 'Approved'), h('span', h('i.dg-k.dg-k--none'), 'Superseded'),
            pendDue ? h('span', h('i.dg-k.dg-k--wait'), 'Awaited, not in the record') : null,
            h('span.small', 'Statuses as GCC recorded them. Select an issue to open its record.')));
      }

      const reg = h('div.dg-reg', series.map(s => h('section.dg-reg-g',
        h('h3.dg-reg-h', h('span', s), h('b.num', String(rowsP.filter(r => r.series === s).length))),
        h('ol', rowsP.filter(r => r.series === s).map(r => h('li.dg-reg-r', { dataset: r.doc ? { ref: 'sfDocuments:' + r.doc } : null },
          h('span.dg-reg-d', h('b.num', r.dateISO ? fmtDate(r.dateISO, 'short') : r.dateText), h('small', r.dateISO ? String(toDate(r.dateISO).getFullYear()) : '')),
          h('div.dg-reg-m',
            r.doc ? h('button.dg-reg-t', { type: 'button', onclick: () => app.openEntity('sfDocuments:' + r.doc) }, r.rev || r.title) : h('span.dg-reg-t', r.rev || r.title),
            r.contents ? h('p', r.contents) : null,
            r.link.note ? h('p.small', r.link.note) : null),
          h('div.dg-reg-s', r.status ? h('span.status.wrap-ok.status--' + statusTone(r.status), r.status) : na()),
          h('div.dg-reg-l',
            ext(r.href, 'File'),
            (r.link.submittals || []).map(ref => data.entity(ref) ? h('button.dg-chip', { type: 'button', onclick: () => app.openEntity(ref) }, 'Submittal · Rev ' + data.entity(ref).rev) : null),
            (r.link.drawings || []).length ? h('a.dg-chip', { href: app.href('drawings/' + r.link.drawings[0]) }, r.link.drawings.length > 1 ? `${r.link.drawings.length} drawings` : 'Drawing') : null)))))));

      const notes = rn.filter(b => b.type === 'text' && b.links?.length);
      return chapter('presentations',
        h('div.dg-intro', P.lead ? h('p.dg-text', P.lead) : null,
          h('dl.dg-facts', h('div', h('dt', 'Issues on record'), h('dd.num', String(rowsP.length))), h('div', h('dt', 'Current'), h('dd.num', String(current))), h('div', h('dt', 'Series'), h('dd.num', String(series.length))))),
        drawing, reg,
        P.pending ? h('aside.dg-pending', h('span.kicker', 'Awaited'), h('p', P.pending.text), pendRefs.length ? h('div.rel', pendRefs.map(r => entityRow(r, app)).filter(Boolean)) : null) : null,
        h('p.small.dg-fine', P.linkNote || null, notes.map(n => n.links.map(l => ext(l.href, String(l.label || '').replace(/\s*↗\s*$/, ''))))));
    }
    /** The Studio Five document record (sfDocuments) behind a file link of the register. */
    function findDoc(href) { return href ? docByUrl.get(norm(href)) || null : null; }

    /* ======================================================================================
       02 · Master plan
       ====================================================================================== */
    function masterplan() {
      const M = cfg.masterplan || {};
      const plan = data.asset('plan-masterplan');
      const zones = drw?.drawings?.['plan-masterplan']?.zones || [];
      const elements = MPE.length ? MPE : zones.map(z => ({ id: z.id, name: z.name, description: z.text }));
      counts.masterplan = `${elements.length} elements · ${(M.aerials || []).length} aerials`;
      let sel = null;
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'dg-plan-svg'); svg.setAttribute('aria-hidden', 'true');
      const shapes = new Map();
      for (const z of zones) {
        const g = document.createElementNS(svgNS, 'g'); g.setAttribute('class', 'dg-plan-z'); g.dataset.id = z.id;
        for (const pts of [z.polygon, ...(z.polygons || [])].filter(Boolean)) {
          const p = document.createElementNS(svgNS, 'polygon'); p.setAttribute('points', pts.map(q => q.join(',')).join(' ')); p.setAttribute('vector-effect', 'non-scaling-stroke'); g.append(p);
        }
        g.addEventListener('click', () => select(z.id, true));
        svg.append(g); shapes.set(z.id, g);
      }
      const legend = h('ol.dg-leg');
      const spaceByZone = id => (cfg.spaces || []).find(s => s.zone === id);
      function select(id, fromPlan) {
        sel = sel === id && !fromPlan ? null : id;
        shapes.forEach((g, k) => g.classList.toggle('on', k === sel));
        svg.classList.toggle('has-sel', !!sel);
        legend.querySelectorAll('[data-id]').forEach(li => { const on = li.dataset.id === sel; li.classList.toggle('on', on); li.querySelector('.dg-leg-b')?.setAttribute('aria-pressed', String(on)); });
        if (fromPlan && sel) legend.querySelector(`[data-id="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
      set(legend, elements.map(e => {
        const z = zones.find(x => x.id === e.id); const area = z?.area ? data.area(z.area) : null; const sp = spaceByZone(e.id);
        const pano = sp?.panos?.map(placeOf).find(Boolean);
        return h('li', { dataset: { id: e.id } },
          h('button.dg-leg-b', { type: 'button', 'aria-pressed': 'false', disabled: z ? null : true, onclick: () => select(e.id) }, h('span.num', e.id), h('b', e.name)),
          h('p', e.description || ''),
          h('p.dg-leg-l',
            data.entity('masterPlanElements:' + e.id) ? h('button.dg-chip', { type: 'button', onclick: () => app.openEntity('masterPlanElements:' + e.id) }, 'Record') : null,
            area ? h('a.dg-chip', { href: app.href(area.route || 'area/' + area.id) }, 'Enter ' + (area.short || area.name)) : null,
            pano ? h('a.dg-chip.dg-chip--sf', { href: pano.href }, '360° · ' + pano.title) : null));
      }));
      const enlarge = plan ? h('button.tool.dg-plan-zoom', { type: 'button', 'aria-label': 'Enlarge the master plan', onclick: () => openLightbox(['plan-masterplan'], 0) }, icon('expand', 17)) : null;
      const planFig = plan ? h('figure.dg-plan',
        h('div.dg-plan-in', { style: { aspectRatio: ratioOf(plan) } }, img(srcFor(plan, 1400), plan.title), zones.length ? svg : null, badge(plan, { compact: true }), enlarge),
        h('figcaption.dg-cap', h('span.dg-cap-t', h('b', plan.title), h('span', credit(plan))),
          h('span.dg-plan-go', h('a.dg-chip', { href: app.href('drawings/plan-masterplan') }, 'Open the drawing'), h('a.dg-chip', { href: app.href('map/zoneb') }, 'The world map')))) : h('p', na(NOT_AVAILABLE));
      const aer = M.aerials || [];
      const group = aer.map(x => x.asset);
      return chapter('masterplan',
        h('div.dg-intro', M.lead ? h('p.dg-text', M.lead) : null, M.src ? h('p.src', M.src) : null),
        h('div.dg-mp', planFig, h('div.dg-mp-side', h('h3.dg-sub', 'Legend'), h('p.small', zones.length ? 'Select an element to find it on the plan.' : 'The element numbers are printed on the sheet.'), legend)),
        aer.length ? h('div.dg-aer', h('h3.dg-sub', 'From above, at dusk'), h('div.dg-aer-g', aer.map((x, k) => plate(x.asset, { w: k ? 700 : 1400, cls: k ? '' : 'dg-fig--lead', ratio: '16 / 9', cap: x.text, group })))) : null);
    }

    /* ======================================================================================
       03 · Spaces
       ====================================================================================== */
    function spaces() {
      const list = cfg.spaces || [];
      counts.spaces = `${list.length} spaces`;
      return chapter('spaces', h('div.dg-spaces', list.map((s, k) => {
        const area = data.area(s.area);
        const el = s.zone ? MPE.find(e => e.id === s.zone) : null;
        const group = [...(s.day || []), ...(s.dusk || [])];
        const [d0, ...dMore] = s.day || [], [n0, ...nMore] = s.dusk || [];
        const more = [...dMore.map(id => [id, 'Day']), ...nMore.map(id => [id, 'Dusk'])];
        const pair = [d0 ? plate(d0, { w: 760, ratio: '16 / 10', group }) : missing('day'), n0 ? plate(n0, { w: 760, ratio: '16 / 10', group }) : missing('dusk')];
        const panos = (s.panos || []).map(id => ({ id, p: placeOf(id), a: data.asset(id) })).filter(x => x.p);
        const refs = (s.refs || []).map(r => entityRow(r, app)).filter(Boolean);
        return h('article.dg-space', { id: 'dg-space-' + s.id, class: k % 2 ? 'dg-space--alt' : '' },
          h('div.dg-space-t',
            h('span.kicker', [el ? `Element ${el.id}` : null, area?.name].filter(Boolean).join(' · ')),
            h('h3.dg-space-h', s.title),
            h('p.dg-text', s.text),
            panos.length ? h('div.dg-walk', h('span.dg-walk-l', 'Walk in'), panos.map(x => h('a.dg-chip.dg-chip--sf', { href: x.p.href }, icon('eye', 14), x.p.title))) : null,
            area ? h('a.more', { href: app.href(area.route || 'area/' + area.id) }, 'Enter ' + (area.short || area.name)) : null,
            refs.length ? h('div.dg-refs', h('span.dg-walk-l', 'In the record'), h('div.rel', refs)) : null),
          h('div.dg-space-i', h('div.dg-dd', h('span.dg-dd-h', h('i.dg-sun'), 'Day'), h('span.dg-dd-h', h('i.dg-moon'), 'Dusk'), pair),
            more.length ? h('div.dg-more', { class: 'dg-more--' + Math.min(more.length, 3) }, more.map(([id, t]) => plate(id, { w: 520, ratio: '16 / 10', label: t, group }))) : null));
      })));
      function missing(t) { return h('div.dg-none', h('span', na(NOT_AVAILABLE)), h('small', t === 'dusk' ? 'No dusk render of this space in the Studio Five set' : 'No day render of this space in the Studio Five set')); }
    }

    /* ======================================================================================
       04 · Guest rooms
       ====================================================================================== */
    function rooms() {
      const R = cfg.rooms || {};
      const schemes = R.schemes || [], views = R.views || [];
      counts.rooms = schemes.length ? `${schemes.length} top options` : '';
      let vi = 0;
      const seg = h('div.seg.dg-seg', { role: 'group', 'aria-label': 'View of the family room' }, views.map((v, k) => h('button', { type: 'button', 'aria-pressed': String(k === 0), onclick: () => { vi = k; [...seg.children].forEach((b, j) => b.setAttribute('aria-pressed', String(j === k))); draw(); } }, v.label)));
      const crops = h('div.dg-crops'), cols = h('div.dg-schemes');
      function draw() {
        const v = views[vi]; if (!v) return;
        const [x, y, w, hh] = v.detail || [];
        const group = schemes.map(s => v.files?.[s.id]).filter(Boolean);
        set(crops, h('p.dg-sub', 'What changes, as seen', v.detailLabel ? h('small', v.detailLabel) : null),
          h('div.dg-crops-g', schemes.map(s => { const a = data.asset(v.files?.[s.id]); if (!a || v.detail == null) return null;
            const ar = (w * a.w) / (hh * a.h);
            return h('figure.dg-crop', h('button', { type: 'button', 'aria-label': `${s.name}: enlarge`, onclick: () => openLightbox(group, group.indexOf(a.id)), style: { aspectRatio: String(Math.max(1.2, Math.min(ar, 3.2))), backgroundImage: `url("${srcFor(a, 1600)}")`, backgroundSize: `${(100 * 100 / w).toFixed(2)}% ${(100 * 100 / hh).toFixed(2)}%`, backgroundPosition: `${(x / (100 - w) * 100).toFixed(2)}% ${(y / (100 - hh) * 100).toFixed(2)}%` } }),
              h('figcaption', h('b', s.name), h('span', s.visible || ''))); })));
        set(cols, schemes.map(s => { const id = v.files?.[s.id]; const a = data.asset(id);
          const hl = a && v.detail ? h('i.dg-hl', { class: x + w > 60 ? 'dg-hl--r' : null, style: { left: x + '%', top: y + '%', width: w + '%', height: hh + '%' } }, h('span', v.detailLabel || '')) : null;
          return h('div.dg-scheme',
            h('h4.dg-scheme-h', h('span.kicker', 'Top option'), h('b', s.name)),
            id ? plate(id, { w: 760, cap: false, group, overlay: hl, place: true }) : h('p', na(NOT_AVAILABLE)),
            h('p.dg-scheme-v', s.visible || ''), s.record ? h('p.src', s.record) : null);
        }));
      }
      draw();
      const zones = (R.zones || []).map(z => {
        const group = (z.images || []).map(i => i.asset);
        const refs = (z.refs || []).map(r => entityRow(r, app)).filter(Boolean);
        return h('article.dg-zone',
          h('div.dg-zone-t', h('h4.dg-zone-h', z.title), h('p.dg-text', z.text),
            h('p.dg-leg-l', z.plan ? h('a.dg-chip', { href: app.href('drawings/' + z.plan) }, 'On the plan') : null,
              placeOf(group[0]) ? h('a.dg-chip.dg-chip--sf', { href: placeOf(group[0]).href }, 'In the world · ' + placeOf(group[0]).title) : null),
            refs.length ? h('div.rel', refs) : null),
          h('div.dg-zone-i', { class: group.length <= 2 ? 'dg-zone-i--2' : '' }, (z.images || []).map(i => plate(i.asset, { w: group.length <= 2 ? 700 : 480, ratio: group.length <= 2 ? '4 / 3' : '1 / 1', cap: i.label || false, place: false, group }))));
      });
      const S = R.standard;
      const std = S ? h('article.dg-zone.dg-zone--std',
        h('div.dg-zone-t', h('h4.dg-zone-h', S.title), h('p.dg-text', S.text),
          h('p.dg-leg-l', S.plan ? h('a.dg-chip', { href: app.href('drawings/' + S.plan) }, 'On the plan') : null, h('a.dg-chip.dg-chip--sf', { href: app.href('rooms/standard') }, 'The standard room in the world')),
          (S.refs || []).length ? h('div.rel', S.refs.map(r => entityRow(r, app)).filter(Boolean)) : null),
        h('div.dg-std', (S.images || []).map((i, k) => plate(i.asset, { w: k ? 520 : 1000, cls: k ? '' : 'dg-fig--lead', ratio: '16 / 10', cap: false, place: false, group: S.images.map(x => x.asset) })))) : null;
      return chapter('rooms',
        h('div.dg-intro', R.lead ? h('p.dg-text', R.lead) : null),
        h('div.dg-cmp', h('div.dg-cmp-head', h('h3.dg-sub', 'Family room · three top options'), seg), crops, cols,
          h('div.dg-two',
            (R.same || []).length ? h('div', h('h4.dg-sub', 'The same in all three'), h('ul.bullets', R.same.map(t => h('li', t)))) : null,
            h('div', h('h4.dg-sub', 'Which option'), h('dl.dl', h('dt', 'Selected top'), h('dd', na(DATA_REQUIRED), R.selectionRequired ? h('div.small', R.selectionRequired) : null))))),
        zones.length ? h('div.dg-zones', h('h3.dg-sub', 'Family room · the other zones'), zones) : null,
        std,
        h('p', h('a.more', { href: app.href('rooms') }, 'Walk through the guest rooms')));
    }

    /* ======================================================================================
       05 · Bathroom
       ====================================================================================== */
    function bathroom() {
      const B = cfg.bathroom || {};
      const schemes = B.schemes || [], views = B.views || [];
      counts.bathroom = `${schemes.length} schemes · ${views.length} views`;
      let vi = 0;
      const seg = h('div.seg.dg-seg', { role: 'group', 'aria-label': 'View of the bathroom' }, views.map((v, k) => h('button', { type: 'button', 'aria-pressed': String(k === 0), onclick: () => { vi = k; [...seg.children].forEach((b, j) => b.setAttribute('aria-pressed', String(j === k))); draw(); } }, v)));
      const pair = h('div.dg-bath');
      const group = schemes.flatMap(s => s.files || []);
      function draw() {
        strip?.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === vi)));
        set(pair, schemes.map(s => h('div.dg-bath-c',
          h('h4.dg-scheme-h', h('span.kicker', 'Scheme'), h('b', s.name)),
          s.files?.[vi] ? plate(s.files[vi], { w: 700, cap: false, group, place: true }) : h('p', na(NOT_AVAILABLE)))));
      }
      let strip = null;
      draw();
      strip = h('div.dg-bath-strip', views.map((v, k) => h('button', { type: 'button', 'aria-label': `Show ${v}`, 'aria-pressed': String(k === 0), onclick: () => seg.children[k]?.click() },
        h('span.dg-bath-th', schemes.map(s => (s.files?.[k] && data.asset(s.files[k]) ? img(srcFor(data.asset(s.files[k]), 160), '') : null))), h('small', v))));
      return chapter('bathroom',
        h('div.dg-intro', B.lead ? h('p.dg-text', B.lead) : null),
        h('div.dg-cmp', h('div.dg-cmp-head', h('h3.dg-sub', 'Family room bathroom · two schemes'), seg),
          h('div.dg-bath-w', pair, h('aside.dg-bath-side', h('p.dg-walk-l', 'The four views'), strip, B.viewNote ? h('p.small', B.viewNote) : null))),
        h('div.dg-asseen', schemes.map(s => h('div', h('h4.dg-sub', s.name), h('ul.bullets', (s.visible || []).map(t => h('li', t))), s.record ? h('p.src', s.record) : null))),
        h('div.dg-two',
          (B.same || []).length ? h('div', h('h4.dg-sub', 'In both schemes'), h('ul.bullets', B.same.map(t => h('li', t)))) : null,
          (B.notShown || []).length ? h('div', h('h4.dg-sub', 'Not shown in the renders'), h('ul.dg-notshown', B.notShown.map(t => h('li', h('span.na', ''), t))), h('p.small', 'Each of these is a fact the record does not yet hold.')) : null),
        (B.refs || []).length ? h('div.dg-refs', h('h4.dg-sub', 'In the record'), h('div.rel', B.refs.map(r => entityRow(r, app)).filter(Boolean))) : null,
        B.src ? h('p.src', B.src) : null,
        data.sceneMeta('room-family-bathroom') ? h('p', h('a.more', { href: app.href('scene/room-family-bathroom') }, 'Stand in the bathroom · 360°')) : null);
    }

    /* ======================================================================================
       06 · Palette and materials
       ====================================================================================== */
    function materials() {
      const M = cfg.materials || {};
      const pal = M.palette || [], smp = M.samples || [], ffe = M.ffe || [];
      counts.materials = `${pal.length} colours · ${smp.length} samples · ${ffe.length} references`;
      const palNote = (rec?.views?.rn?.parties?.vs || []).find(b => b.type === 'text' && /^Palette:/i.test(b.text || ''));
      const gP = pal.map(p => p.asset), gS = smp.map(p => p.asset), gF = ffe.map(p => p.asset);
      return chapter('materials',
        h('div.dg-intro', M.lead ? h('p.dg-text', M.lead) : null, palNote ? h('p.dg-quote', palNote.text) : null, M.src ? h('p.src', M.src) : null),
        pal.length ? h('section.dg-mat', h('h3.dg-sub', 'Colour boards'), h('div.dg-pal', pal.map(p => h('div.dg-sw',
          plate(p.asset, { w: 360, ratio: '3 / 4', cap: false, place: false, group: gP }),
          h('b.dg-sw-n', p.name), h('p', p.record), h('p.dg-seen', p.visible))))) : null,
        smp.length ? h('section.dg-mat', h('h3.dg-sub', 'Material samples'), h('div.dg-smp', smp.map(p => h('div.dg-sm',
          plate(p.asset, { w: 300, ratio: '1 / 1', cap: false, place: false, group: gS }),
          h('p.dg-sm-h', h('b.num', p.code || '—'), h('span', p.name)), h('p', p.record), h('p.dg-seen', p.visible))))) : null,
        ffe.length ? h('section.dg-mat', h('h3.dg-sub', 'Furniture and lighting references'), h('div.dg-ffe', ffe.map(p => h('div.dg-ff',
          plate(p.asset, { w: 480, ratio: '571 / 301', cap: false, place: false, group: gF }),
          h('b.dg-sw-n', p.name), h('p', p.visible), (p.tags || []).length ? h('p.dg-tags', p.tags.map(t => h('code', t))) : null))),
        M.tagNote ? h('p.small.dg-fine', M.tagNote) : null) : null);
    }

    /* ======================================================================================
       07 · 360° views
       ====================================================================================== */
    function panoramas() {
      const P = cfg.panoramas || {};
      const panos = Object.values(data.assets).filter(a => a.kind === 'pano360' && provenance(a).state === 'sf').map(a => ({ a, p: placeOf(a.id) }));
      counts.panoramas = `${panos.length} panoramas`;
      const order = data.areas.map(x => x.id);
      const byArea = new Map();
      for (const x of panos) { const k = x.p?.area || x.a.area || 'other'; if (!byArea.has(k)) byArea.set(k, []); byArea.get(k).push(x); }
      const groups = [...byArea.entries()].sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99);
      return chapter('panoramas',
        h('div.dg-intro', P.lead ? h('p.dg-text', P.lead) : null),
        groups.map(([areaId, list]) => { const area = data.area(areaId);
          return h('section.dg-pg', h('h3.dg-reg-h', h('span', area?.name || areaId), h('b.num', String(list.length))),
            h('div.dg-panos', list.map(({ a, p }) => h(p ? 'a' : 'div', { class: 'dg-pano', href: p ? p.href : null, 'aria-label': p ? `Walk in: ${p.title}, 360°` : null },
              h('span.dg-pano-i', img(srcFor(a, 520), ''), badge(a, { compact: true })),
              h('span.dg-pano-t', h('b', p?.title || a.title), h('small', p ? 'Walk in · look all around' : NOT_AVAILABLE))))));
        }));
    }

    /* ======================================================================================
       08 · GCC concept · for discussion
       ====================================================================================== */
    function gccChapter() {
      const G = cfg.gcc || {};
      const groups = G.groups || [];
      counts.gcc = `${groups.reduce((n, g) => n + (g.images || []).length, 0)} images`;
      return chapter('gcc',
        h('div.dg-intro', G.lead ? h('p.dg-text', G.lead) : null),
        groups.map(g => { const area = data.area(g.area); const imgs = g.images || [];
          const refs = (g.refs || []).map(r => entityRow(r, app)).filter(Boolean);
          return h('section.dg-gg',
            h('div.dg-gg-t', h('h3.dg-space-h', g.title), h('p.dg-text', g.text),
              area ? h('a.more', { href: app.href(area.route || 'area/' + area.id) }, 'Enter ' + (area.short || area.name)) : null,
              refs.length ? h('div.dg-refs', h('span.dg-walk-l', 'In the record'), h('div.rel', refs)) : null),
            h('div.dg-gg-i', imgs.map((id, k) => plate(id, { w: k ? 520 : 1100, cls: k ? '' : 'dg-fig--lead', ratio: '3 / 2', group: imgs }))));
        }));
    }
  },
};
