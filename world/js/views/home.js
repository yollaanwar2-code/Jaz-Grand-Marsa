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

    /* ---------- hero ----------
       The opening: the aerial of the whole resort, wide, then a slow push-in on our part of the site. When it
       arrives the title steps aside and the places appear on the image as clear buttons: press one to walk in.
       Without an aerial that carries a zoom target and places (overview.json "enter"), the hero falls back to the film. */
    const frames = h('div.hm-frames');
    const prov = h('div.hm-prov');
    const enter = home?.enter || null;
    const aerial = enter ? data.asset(enter.asset) : null;
    const spots = (enter?.spots || []).filter(sp => data.sceneMeta(sp.to));
    const canEnter = !!(aerial && aerial.zoom && spots.length);
    const hasTour = (tours.tours || []).length > 0;

    const spotLayer = h('div.hm-spots', { 'aria-label': 'Places to enter' });
    let withSound = true;
    const soundChip = h('button.hm-chip', { type: 'button', 'aria-pressed': 'true', onclick: () => { withSound = !withSound; soundChip.setAttribute('aria-pressed', String(withSound)); soundChip.lastChild.textContent = withSound ? 'Sound on entry' : 'Sound off'; } }, icon('sound', 14), h('span', 'Sound on entry'));
    const strip = h('div.hm-enter',
      h('p.hm-enter-hint', h('b', 'Choose a place to enter'), h('span', 'Drag to look around inside. Labels on the image take you on to the next place.')),
      h('div.hm-enter-links',
        soundChip,
        h('a.hm-chip', { href: app.href('map') }, 'Master Plan'),
        hasTour ? h('button.hm-chip', { type: 'button', onclick: () => app.startTour(tours.tours[0].id) }, 'Guided tour') : null,
        h('a.hm-chip', { href: app.href('film') }, icon('film', 14), h('span', 'Project film'))));
    const intro = h('div.hm-hero-in',
      h('span.kicker', 'Marsa Alam · Red Sea · Egypt'),
      h('h1.display', 'JAZ Grand', h('br'), 'Marsa'),
      h('p.hm-sub', 'The Project World'),
      h('p.lead', home?.headline?.lead || 'Completing a Red Sea resort while it stays open: guest rooms, a new pool landscape, a restaurant with a rooftop bar, and staff accommodation. Explore the project as a place.'),
      h('div.hm-cta',
        canEnter ? h('button.btn.btn--solid', { type: 'button', onclick: () => arrive() }, 'Enter the resort', icon('arrow', 15)) : h('a.btn.btn--solid', { href: app.href('map') }, 'Enter the Master Plan', icon('arrow', 15)),
        canEnter ? h('a.btn', { href: app.href('map') }, 'Master Plan') : (hasTour ? h('button.btn', { type: 'button', onclick: () => app.startTour(tours.tours[0].id) }, icon('route', 15), 'Guided tour') : null),
        h('a.btn', { href: app.href(canEnter ? 'film' : 'journey') }, icon('film', 15), canEnter ? 'Project film' : 'Construction journey')));
    const filmEl = h('video.hm-film', { src: 'world/media/film/jgm-concept-film.mp4', poster: 'world/media/film/jgm-concept-film-poster.webp', playsinline: '', loop: '', preload: 'auto', 'aria-label': 'The project film' });
    filmEl.muted = true; filmEl.autoplay = true;
    const filmSound = h('button.hm-chip', { type: 'button', 'aria-pressed': 'false', onclick: () => { filmEl.muted = !filmEl.muted; if (!filmEl.muted) { const sb = document.getElementById('soundBtn'); if (sb?.getAttribute('aria-pressed') === 'true') sb.click(); filmEl.play().catch(() => {}); } filmSound.setAttribute('aria-pressed', String(!filmEl.muted)); filmSound.lastChild.textContent = filmEl.muted ? 'Film sound' : 'Sound on'; } }, icon('sound', 14), h('span', 'Film sound'));
    const filmStrip = h('div.hm-enter.hm-enter--film',
      h('div.hm-enter-links', h('b.hm-enter-lab', 'Enter'), ...spots.map(sp => h('a.hm-chip.hm-chip--go', { href: app.href('scene/' + sp.to) }, sp.label))),
      h('div.hm-enter-links', filmSound, h('a.hm-chip', { href: app.href('map') }, 'Master Plan'), hasTour ? h('button.hm-chip', { type: 'button', onclick: () => app.startTour(tours.tours[0].id) }, 'Guided tour') : null, h('a.hm-chip', { href: app.href('film') }, icon('film', 14), h('span', 'Full screen'))));
    const hero = h('section.hm-hero.on-image.has-film',
      frames, filmEl, h('div.hm-veil'), intro, canEnter ? spotLayer : null, canEnter ? strip : null, filmStrip,
      prov,
      h('a.hm-scroll', { href: '#hm-id', onclick: e => { e.preventDefault(); document.getElementById('hm-id')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' }); }, 'aria-label': 'Scroll to the project' }, h('span', 'The project'), h('i')));

    filmEl.addEventListener('error', () => { hero.classList.remove('has-film'); filmEl.remove(); filmStrip.remove(); });      // no film: the aerial entrance as before
    filmEl.play?.().catch(() => {});
    let fi = -1, timer = 0, arriveTimer = 0, arrived = false, leaving = false;
    let frame = null;

    /** Where a point of the aerial (percent of the image) sits in the hero once the push-in has arrived. */
    function spotXY(sp) {
      const r = hero.getBoundingClientRect(), W = r.width, H = r.height, z = aerial.zoom;
      const s0 = Math.max(W / aerial.w, H / aerial.h), dw = aerial.w * s0, dh = aerial.h * s0;   // background-size: cover
      const ex = (W - dw) * 0.5 + sp.x / 100 * dw, ey = (H - dh) * 0.55 + sp.y / 100 * dh;        // background-position: 50% 55%
      const ox = z.x / 100 * W, oy = z.y / 100 * H;
      return { x: ox + (ex - ox) * z.scale, y: oy + (ey - oy) * z.scale, W, H };
    }
    function placeSpots() {
      if (!canEnter) return;
      let inside = 0;
      for (const el of spotLayer.children) {
        const p = spotXY(el._sp);
        const ok = p.x > 24 && p.x < p.W - 24 && p.y > 96 && p.y < p.H - 150;
        el.style.left = p.x.toFixed(1) + 'px'; el.style.top = p.y.toFixed(1) + 'px';
        // near a side edge the label hangs inward from its point, so it never runs off the image
        el.dataset.side = p.x > p.W - 130 ? 'right' : p.x < 130 ? 'left' : '';
        el.dataset.off = ok ? '0' : '1'; if (ok) inside++;
      }
      // a narrow screen shows too little of the aerial to carry the buttons on it: list them instead
      hero.classList.toggle('is-list', inside < Math.min(4, spotLayer.children.length));
    }
    async function goIn(sp, el) {
      if (leaving) return; leaving = true;
      if (withSound && document.getElementById('soundBtn')?.getAttribute('aria-pressed') !== 'true') document.getElementById('soundBtn')?.click();   // this press is the gesture a browser needs before sound
      if (!reducedMotion()) {
        const hr = hero.getBoundingClientRect(), br = el.getBoundingClientRect();
        frames.style.transformOrigin = `${(br.left + br.width / 2 - hr.left).toFixed(0)}px ${(br.top + br.height / 2 - hr.top).toFixed(0)}px`;
        hero.classList.add('is-leaving');
        await new Promise(r => setTimeout(r, 720));
      }
      app.go('scene/' + sp.to);
    }
    function arrive() {
      if (arrived || !canEnter) return; arrived = true;
      clearTimeout(arriveTimer);
      if (frame) { frame.style.transition = 'opacity 2.2s cubic-bezier(.2,.7,.2,1), transform 1.1s cubic-bezier(.3,.1,.2,1)'; frame.style.transform = `scale(${aerial.zoom.scale})`; }
      placeSpots();
      hero.classList.add('is-arrived');
    }
    if (canEnter) {
      for (const sp of spots) {
        const el = h('button.hm-spot', { type: 'button', onclick: e => goIn(sp, e.currentTarget) }, h('i'), h('span', sp.label));
        el._sp = sp; spotLayer.append(el);
      }
    }

    function nextFrame() {
      if (!film.length) return;
      fi = (fi + 1) % film.length; const a = canEnter ? aerial : film[fi];
      // a frame with a zoom target opens wide and pushes in on our part of the site, the rest of the site stays visible around it
      const z = a.zoom && !reducedMotion() ? a.zoom : null;
      const f = h('div.hm-frame', { style: { backgroundImage: `url("${pickSrc(a)}")`, transformOrigin: a.zoom ? `${a.zoom.x}% ${a.zoom.y}%` : null, animation: a.zoom ? 'none' : null, transition: z ? 'opacity 2.2s cubic-bezier(.2,.7,.2,1), transform 9s cubic-bezier(.45,.05,.25,1)' : null } });
      frames.append(f); frame = f;
      requestAnimationFrame(() => requestAnimationFrame(() => { f.classList.add('on'); if (z) f.style.transform = `scale(${z.scale})`; else if (a.zoom) f.style.transform = `scale(${a.zoom.scale})`; }));
      [...frames.children].slice(0, -1).forEach(o => { o.classList.add('out'); setTimeout(() => o.remove(), 2200); });
      set(prov, badge(a), h('span', a.title));
      if (canEnter) { arriveTimer = setTimeout(arrive, z ? 8200 : 600); return; }   // the aerial stays: it is the way in, not one frame of a loop
      // warm the next image
      const n = film[(fi + 1) % film.length]; if (n) { const im = new Image(); im.src = pickSrc(n); }
      if (!reducedMotion() && film.length > 1) timer = setTimeout(nextFrame, 7200);
    }
    nextFrame();
    const onResize = () => { if (arrived) placeSpots(); };
    addEventListener('resize', onResize);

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
          way('ift', 'Mock-up tender drawings', 'Studio Five IFT Rev 02, 8 Dec 2026: 25 plans and elevations of the family room.'),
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


    /* ---------- the scroll film ----------
       A full-screen film that holds still while the page scrolls over it: a few huge lines come up out of the picture, hold,
       and dissolve into the next, the film drifting underneath. No library: one sticky stage, one smoothed scroll value.
       The film is the Studio Five based project film already on the site; every line is a plain statement of the project. */
    const CH = [
      { k: 'Marsa Alam · Red Sea · Egypt', t: ['JAZ Grand Marsa'], s: 'The Project World', first: true },
      { k: 'The brief', t: ['A resort that', '<i>stays open</i>'], s: 'while the rest of it is completed around the guests' },
      { k: 'The water', t: ['A new', '<i>pool landscape</i>'], s: 'footbridges, islands, a kiosk and a splash pad for children' },
      { k: 'The table', t: ['A restaurant,', '<i>a rooftop bar</i>'], s: 'indoors, on the terrace and above it' },
      { k: 'The rooms', t: ['Guest rooms,', '<i>redrawn</i>'], s: 'a family room, a standard room and their bathrooms' },
      { k: 'The people', t: ['A home for', '<i>the team</i>'], s: 'staff accommodation, built beside the resort' },
      { k: 'Now', t: ['Walk <i>in</i>'], s: 'choose a place and look around', last: true },
    ];
    let story = null, storyRaf = 0, storyOff = null;
    if (!reducedMotion() && home?.scrollFilm !== false) {
      const sFilm = h('video.hm-story-film', { src: 'world/media/film/jgm-concept-film.mp4', poster: 'world/media/film/jgm-concept-film-poster.webp', playsinline: '', loop: '', preload: 'auto', 'aria-hidden': 'true', tabindex: '-1' });
      sFilm.muted = true; sFilm.autoplay = true;
      const chEls = CH.map((c, i) => h('div.hm-ch', { 'data-i': i },
        h('span.hm-ch-k', c.k),
        h('span.hm-ch-n', String(i + 1).padStart(2, '0') + ' / ' + String(CH.length).padStart(2, '0')),
        h('h2.hm-ch-t', c.t.map((ln, j) => h('span.hm-ch-l', { style: { '--j': j } }, h('span', { html: ln })))),
        h('p.hm-ch-s', c.s),
        c.last ? h('div.hm-ch-go', h('button.btn.btn--solid', { type: 'button', onclick: () => document.getElementById('hm-hero')?.scrollIntoView({ behavior: 'smooth' }) }, 'Enter the resort', icon('arrow', 15)), h('a.btn', { href: app.href('map') }, 'Master Plan')) : null));
      const bar = h('div.hm-story-bar', h('i'));
      const cue = h('div.hm-story-cue', h('span', 'Scroll'), h('i'));
      const pin = h('div.hm-story-pin', sFilm, h('div.hm-story-veil'), ...chEls, bar, cue);
      story = h('section.hm-story', { 'aria-label': 'The project in a few lines' }, pin);
      story.style.height = (CH.length * 82 + 40) + 'vh';
      sFilm.play?.().catch(() => {});
      let target = 0, cur = 0;
      const measure = () => { const r = story.getBoundingClientRect(); const span = Math.max(1, r.height - innerHeight); target = Math.min(1, Math.max(0, -r.top / span)); };
      const frame = () => {
        storyRaf = 0; measure();
        cur += (target - cur) * 0.14; if (Math.abs(target - cur) < 0.0004) cur = target;
        const n = CH.length;
        chEls.forEach((el, i) => {
          const local = (cur * n) - (i + 0.5);                 // -0.5 .. 0.5 across this line's share of the scroll
          const a = Math.abs(local) * 2;                       // 0 at the centre, 1 at its edges
          let o = a < 0.5 ? 1 : Math.max(0, 1 - (a - 0.5) / 0.4);
          if (i === 0 && local < 0) o = 1;                     // the first line is there from the start
          if (CH[i].last && local > 0) o = 1;                  // the last line stays
          el.style.opacity = o.toFixed(3);
          el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
          el.style.pointerEvents = o > 0.6 ? 'auto' : 'none';
          el.style.setProperty('--d', (local * 90).toFixed(1));  // drifts up as you scroll
          el.style.setProperty('--o', o.toFixed(3));
        });
        sFilm.style.transform = `scale(${(1.04 + cur * 0.1).toFixed(4)})`;
        bar.firstChild.style.transform = `scaleX(${cur.toFixed(4)})`;
        cue.style.opacity = String(Math.max(0, 1 - cur * 12));
        if (Math.abs(target - cur) > 0.0004) storyRaf = requestAnimationFrame(frame);
      };
      const kick = () => { if (!storyRaf) storyRaf = requestAnimationFrame(frame); };
      addEventListener('scroll', kick, { passive: true }); addEventListener('resize', kick);
      storyOff = () => { removeEventListener('scroll', kick); removeEventListener('resize', kick); cancelAnimationFrame(storyRaf); };
      sFilm.addEventListener('error', () => { sFilm.style.display = 'none'; pin.style.background = 'linear-gradient(180deg,#14130f,#0a0a0a)'; });
      requestAnimationFrame(frame);
    }

    hero.id = 'hm-hero';
    for (const el of [story, hero, id, news, doors, about, parties]) if (el) root.append(el);
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    root.querySelectorAll('.hm-door,.tile,.facts > div,.hm-cell').forEach((el, i) => { el.classList.add('rv'); el.style.transitionDelay = (i % 6) * 60 + 'ms'; io.observe(el); });
    document.body.classList.add('is-film');   // the opening film runs without notices
    return { unmount() { storyOff?.(); clearTimeout(timer); clearTimeout(arriveTimer); removeEventListener('resize', onResize); io.disconnect(); document.body.classList.remove('is-film'); } };
  },
};
