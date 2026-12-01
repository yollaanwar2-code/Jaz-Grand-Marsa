// The opening of the project world: a slow film of the real project (the site as it stands, then
// the proposed design), the project's identity line (project day, phase, next milestone), and the
// ways in: the Master Plan, a guided tour, the construction journey. Below: every area as a door.
import { h, set, icon, img, reducedMotion } from '../core/dom.js';
import { data } from '../core/data.js';
import { badge, credit } from '../core/labels.js';
import { fmtDate, today, toDate, dayDiff, phaseOf, statusTone, NOT_AVAILABLE, DATA_REQUIRED } from '../core/format.js';
import { pickSrc } from '../engine/stage.js';
import { progress } from '../core/progress.js';

// The opening sequence: registry ids only, so each frame carries its true label.
const FILM = ['site-now-areab', 'site-pool-shell-close', 'sf-night-aerial-sea', 'sf-day-mainpool', 'sf-night-lagoon-pool', 'sf-night-plaza-aerial'];

export default {
  id: 'home', title: 'The Project World', css: ['world/css/home.css'], theme: 'dark', immersive: false,

  async mount(root, route, app) {
    app.setCrumbs([]);
    app.setAudioZone('sea');
    const [home, journey, cal, tours, upd] = await Promise.all([
      data.loadOptional('overview'), data.loadOptional('journey'), data.loadOptional('calendar', { events: [] }), data.loadOptional('tours', { tours: [] }), data.loadOptional('updates')]);
    await data.project().catch(() => null);
    const phases = (await data.collection('programmePhases').catch(() => [])).filter(p => p.party === 'gcc');
    const now = today();
    const cur = phases.filter(p => phaseOf(p.startISO, p.endISO, now) === 'current' && !/mock-up/i.test(p.phase));
    const nextEv = (cal.events || []).filter(e => e.date && toDate(e.date) >= now && e.type === 'milestone').sort((a, b) => a.date.localeCompare(b.date))[0];
    const film = (home?.film || FILM).map(id => data.asset(id)).filter(Boolean);

    /* ---------- hero ---------- */
    const frames = h('div.hm-frames');
    const prov = h('div.hm-prov');
    const hero = h('section.hm-hero.on-image',
      frames, h('div.hm-veil'),
      h('div.hm-hero-in',
        h('span.kicker', 'Marsa Alam · Red Sea · Egypt'),
        h('h1.display', 'JAZ Grand', h('br'), 'Marsa'),
        h('p.hm-sub', 'The Project World'),
        h('p.lead', home?.headline?.lead || 'Completing a Red Sea resort while it stays open: guest rooms, a new pool landscape, a restaurant with a rooftop bar, and staff accommodation. Explore the project as a place.'),
        h('div.hm-cta',
          h('a.btn.btn--solid', { href: app.href('map') }, 'Enter the Master Plan', icon('arrow', 15)),
          (tours.tours || []).length ? h('button.btn', { type: 'button', onclick: () => app.startTour(tours.tours[0].id) }, icon('route', 15), 'Guided tour') : null,
          h('a.btn', { href: app.href('journey') }, icon('film', 15), 'Construction journey'))),
      prov,
      h('a.hm-scroll', { href: '#hm-id', onclick: e => { e.preventDefault(); document.getElementById('hm-id')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' }); }, 'aria-label': 'Scroll to the project' }, h('span', 'The project'), h('i')));

    let fi = -1, timer = 0;
    function nextFrame() {
      if (!film.length) return;
      fi = (fi + 1) % film.length; const a = film[fi];
      // a frame with a zoom target opens wide and pushes in on our part of the site, the rest of the site stays visible around it
      const z = a.zoom && !reducedMotion() ? a.zoom : null;
      const f = h('div.hm-frame', { style: { backgroundImage: `url("${pickSrc(a)}")`, transformOrigin: z ? `${z.x}% ${z.y}%` : null, animation: z ? 'none' : null, transition: z ? 'opacity 2.2s cubic-bezier(.2,.7,.2,1), transform 9s cubic-bezier(.45,.05,.25,1)' : null } });
      frames.append(f); requestAnimationFrame(() => requestAnimationFrame(() => { f.classList.add('on'); if (z) f.style.transform = `scale(${z.scale})`; }));
      [...frames.children].slice(0, -1).forEach(o => { o.classList.add('out'); setTimeout(() => o.remove(), 2200); });
      set(prov, badge(a));   // the provenance label stays (required for concept images); no caption text over the film
      // warm the next image
      const n = film[(fi + 1) % film.length]; if (n) { const im = new Image(); im.src = pickSrc(n); }
      if (!reducedMotion() && film.length > 1) timer = setTimeout(nextFrame, a.zoom && !reducedMotion() ? 10000 : 7200);
    }
    nextFrame();

    /* ---------- project identity line ---------- */
    const id = h('section.hm-id#hm-id', { 'aria-label': 'Project identity' },
      h('div.wrap.hm-id-in',
        cell('Project', 'JGM', 'JAZ Grand Marsa · Marsa Alam'),
        cell('Project day', app.day ? String(app.day.n).padStart(3, '0') : null, app.day ? `Since ${app.day.label.toLowerCase()}, ${fmtDate(app.day.zero)}` : DATA_REQUIRED),
        cell('Today', fmtDate(now, 'short'), fmtDate(now, 'long')),
        cell('Phase', cur.length ? cur.map(p => p.phase).join(' · ') : null, cur.length ? `GCC master schedule · until ${fmtDate(cur[cur.length - 1].endISO)}` : DATA_REQUIRED, true),
        cell('Next milestone', nextEv ? fmtDate(nextEv.date, 'short') : null, nextEv ? nextEv.title : NOT_AVAILABLE, true)));
    function cell(label, value, note, wide) { return h('a.hm-cell', { class: wide ? 'hm-cell--wide' : '', href: app.href(label === 'Project' ? 'overview' : 'journey') }, h('span.kicker', label), value ? h('b.num', value) : h('b.na', DATA_REQUIRED), h('small', note || '')); }

    /* ---------- latest on record ---------- */
    const latest = (upd?.items || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 4);
    const news = latest.length ? h('section.sec.sec--tight.hm-news',
      h('div.wrap',
        h('div.hm-news-head', h('span.kicker', 'Latest on record'), upd.note ? h('span.small', upd.note) : null),
        h('ol.hm-news-list', latest.map(it => h('li',
          h('span.hm-news-date.num', fmtDate(it.date, 'short')),
          h('div', h('b', it.title), h('p', it.text),
            h('div.hm-news-foot', it.kind ? h('span.status.status--' + (it.kind === 'written record' ? 'done' : 'wait'), it.kind) : null,
              (it.areas || []).slice(0, 3).map(a => data.area(a) ? h('a.more', { href: app.href('area/' + a) }, data.area(a).short || data.area(a).name) : null),
              (it.refs || []).slice(0, 1).map(r => h('button.more', { type: 'button', onclick: () => app.openEntity(r) }, 'Record'))))))),
        h('p', h('a.more', { href: app.href('timeline') }, 'The project timeline')))) : null;

    /* ---------- the doors ---------- */
    const areas = data.areas;
    const door = (a, i) => { const c = data.asset(a.cover); const st = progress.stats(a.id);
      return h('a.hm-door.card-img', { href: app.href(a.route || 'area/' + a.id), class: i % 5 === 0 ? 'hm-door--wide' : '' },
        c ? img(pickSrc(c, 900), '') : h('div.img-missing', h('span', NOT_AVAILABLE)),
        c ? badge(c, { compact: true }) : null,
        h('div.cap', h('div', h('small', a.kicker || ''), h('b', a.name)), h('small', st.total ? `${st.visited}/${st.total} explored` : '')));
    };
    const doors = h('section.sec.sec--night.hm-doors',
      h('div.wrap',
        h('div.head', h('div', h('span.kicker', 'The world'), h('h2.h2', 'Every part of the project', h('br'), h('span.italic', 'is a place you can enter'))),
          h('div', h('p.lead', 'Start from the Master Plan, or go straight to a place. Each one shows the site as it stands, the proposed design, and the project record behind it.'),
            h('p', { style: { marginTop: '18px' } }, h('a.more', { href: app.href('map') }, 'Open the Master Plan')))),
        h('div.hm-grid', areas.map(door))));

    /* ---------- what the project is, in the record's own figures ---------- */
    const facts = home?.headline?.facts || [];
    const about = h('section.sec.hm-about',
      h('div.wrap',
        h('div.head', h('div', h('span.kicker', 'The project'), h('h2.h2', home?.headline?.title || 'What is being built')),
          h('p.lead', home?.headline?.text || 'The project overview answers what is being built, where it stands, what is pending and what needs a decision, with the source of every statement.')),
        facts.length ? h('div.facts', facts.slice(0, 4).map(f => h('div', h('b.num', f.value), h('span.kicker', f.label), f.src ? h('span.src', f.src) : null))) : null,
        h('div.cols-3.hm-ways',
          way('overview', 'Project overview', 'What, where, done, designed, procured, pending, next, decisions.'),
          way('journey', 'Construction journey', 'The project film: from project start to today, phase by phase.'),
          way('rooms', 'Guest rooms', 'Every room type: 360°, plan, bathroom, terrace, details.'),
          way('technical', 'Building services', 'MEP and electrical systems, layer by layer, place by place.'),
          way('intel', 'Project intelligence', 'Programme, cost, procurement, MOM, RFI, risks, decisions.'),
          way('design', 'Design · Studio Five', 'The proposed design as submitted: schemes, materials, drawings.'))));
    function way(path, title, text) { return h('a.tile', { href: app.href(path) }, h('span.kicker', path === 'intel' ? 'Control' : path === 'technical' ? 'Technical' : 'Explore'), h('b', title), h('p', text)); }

    /* ---------- parties ---------- */
    const parties = h('footer.hm-foot',
      h('div.wrap',
        h('div.cols-4.hm-parties',
          party('Owner', 'AICHT', 'Arab International Co. for Hotels & Tourism'), party('Project management', 'GCC', 'Greenfield Consulting Corporation'),
          party('Design', 'Studio Five', 'Design consultant, with Rigid, EMDEG and Q-Ram'), party('Operator', 'JAZ', 'Jaz Hotels & Resorts')),
        h('p.small', 'Renders, 360° views and drawings marked Studio Five are proposed design at concept stage. Images marked GCC concept are for discussion and are not approved design. Photographs show the existing site. Figures come from the project record; where the record is silent the site says so.'),
        h('nav.hm-foot-nav', h('a', { href: 'resort/calendar.html' }, 'Project calendar'), h('a', { href: 'workspace.html' }, 'Document workspace'), h('a', { href: 'lite/index.html' }, 'Light version'), h('a', { href: app.href('map') }, 'Master Plan'))));
    function party(role, name, full) { return h('div', h('span.kicker', role), h('b', name), h('span.small', full)); }

    for (const el of [hero, id, news, doors, about, parties]) if (el) root.append(el);
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    root.querySelectorAll('.hm-door,.tile,.facts > div,.hm-cell').forEach((el, i) => { el.classList.add('rv'); el.style.transitionDelay = (i % 6) * 60 + 'ms'; io.observe(el); });
    document.body.classList.add('is-film');   // the opening film runs without notices
    return { unmount() { clearTimeout(timer); io.disconnect(); document.body.classList.remove('is-film'); } };
  },
};
