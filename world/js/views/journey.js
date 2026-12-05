// Construction journey: the project film. A full-screen sequence, chapter by chapter, made only of
// project media (site photographs of August 2026, Studio Five renders, drawings and 360° panoramas,
// GCC concepts where that is all there is), with the project record as narration: period, recorded
// status, facts with their source, and a living project-day counter that counts from Day 001 as the
// film moves through time. Watch it, pause it, scrub it, open the record, or step into the place.
//
// Routes: #/journey (from the start), #/journey/<chapter> (from that chapter).
// Data: world/data/journey.json (chapters, days, dayZero), project.json (records, computed counts).
// Reduced motion: no autoplay and no camera moves; a still sequence stepped shot by shot.
import { h, set, $, icon, clamp, lerp, reducedMotion, loadImage } from '../core/dom.js';
import { data } from '../core/data.js';
import { router } from '../core/router.js';
import { badge, credit } from '../core/labels.js';
import { fmtDate, statusTone, today, toDate, dayDiff, iso, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { entityRow, entityStatus } from '../core/entity.js';
import { createPano, supportsWebGL } from '../engine/pano.js';
import { pickSrc } from '../engine/stage.js';

const TITLE_HOLD = 3.4;      // s: the chapter title alone before the narration starts
const PER_CHAR = 0.06;       // s per character of narration (subtitle reading pace)
const SENT_MIN = 4.6, SENT_MAX = 15;
const TAIL = 1.8, CH_MIN = 16, END_MIN = 30;
const COUNT_S = 2.6;         // s: the counter runs to the chapter's day
const DAY = 864e5;
const easeSine = k => 0.5 - Math.cos(Math.PI * clamp(k, 0, 1)) / 2;
const easeOut = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
const pad3 = n => String(Math.abs(n)).padStart(3, '0');
const short = d => fmtDate(d, 'short');

export default {
  id: 'journey', title: 'Construction journey', css: ['world/css/journey.css'], theme: 'dark', immersive: true,

  async mount(root, route, app) {
    app.setHomePin(false);                       // the film has its own way back to the Master Plan
    app.setCrumbs([{ label: 'Construction journey' }]);
    const journey = await data.loadOptional('journey');
    if (!journey?.chapters?.length) return unavailable(root, app);
    const proj = await data.project().catch(() => null);
    const P = name => (proj ? (proj.collections || proj)[name] || [] : []);

    const RM = reducedMotion();
    const webgl = supportsWebGL();
    const zero = journey.dayZero?.date || null;
    const dayOf = d => (zero && d ? dayDiff(d, zero) + 1 : null);
    /** The calendar date of project day n (calendar arithmetic, so a DST change never shifts it a day). */
    const dayDate = n => { const d = toDate(zero); d.setDate(d.getDate() + n - 1); return d; };
    const now0 = today();
    const todayN = dayOf(now0);
    const days = (journey.days || []).filter(d => d.date).map(d => ({ ...d, n: dayOf(d.date) })).sort((a, b) => a.date.localeCompare(b.date));
    const film = buildFilm(journey.chapters);
    const N = film.chapters.length;

    /* ---------- DOM ---------- */
    const layersEl = h('div.jy-layers');
    const shotBadge = h('div.jy-shot-badge');
    const shotCap = h('p.jy-shot-cap');
    const shotGo = h('div.jy-shot-go');
    const shotEl = h('div.jy-shot', shotBadge, shotCap, shotGo);
    const countLbl = h('small'), countNum = h('b', { 'aria-hidden': 'true' }), countTxt = h('span');
    const countEl = h('div.jy-count', { role: 'status', 'aria-live': 'off' }, countLbl, countNum, countTxt);
    const stage = h('div.jy-stage', layersEl, h('div.jy-veil'), shotEl, countEl);

    const kickerEl = h('p.jy-kicker'), titleEl = h('h1.jy-h'), whenEl = h('p.jy-when'), statusEl = h('p.jy-status');
    const sayEl = h('p.jy-say', { 'aria-live': 'polite' });
    const capPhone = h('p.jy-cap-phone');
    const endEl = h('section.jy-end', { hidden: true, 'aria-label': 'Current status' });
    const titles = h('div.jy-titles', kickerEl, titleEl, whenEl, statusEl, sayEl);
    const main = h('div.jy-main', capPhone, titles, endEl);
    const ledger = h('aside.jy-ledger', { 'aria-label': 'On the record' });

    const prevBtn = ctl('back', RM ? 'Previous image' : 'Previous chapter', () => step(-1));
    const playBtn = ctl('play', 'Play', () => toggle(), 'jy-ctl--play');
    const nextBtn = ctl('arrow', RM ? 'Next image' : 'Next chapter', () => step(1));
    playBtn.hidden = RM;
    const soundBtn = ctl('mute', 'Ambient sound: off', () => $('#soundBtn')?.click(), 'jy-ctl--sound');
    const chapLbl = h('button.jy-chap', { type: 'button', onclick: openIndex, 'aria-label': 'All chapters' });
    const recordBtn = h('button.jy-btn', { type: 'button', onclick: () => openRecord(film.chapters[cur]) }, icon('doc', 15), h('span', 'The record'));
    const indexBtn = h('button.jy-btn.jy-btn--index', { type: 'button', onclick: openIndex }, icon('grid', 15), h('span', 'Chapters'));
    const exploreBtn = h('a.jy-btn.jy-btn--go', { href: app.href('map') }, icon('pin', 15), h('span.jy-go-l', 'Explore this place'), h('small'));
    const mapBtn = h('a.jy-btn', { href: app.href('map'), 'aria-label': 'Back to the Master Plan' }, icon('map', 15), h('span', 'Master Plan'));
    const segs = film.chapters.map(c => h('span.jy-seg', { style: `--w:${c.dur.toFixed(2)}` }, h('i')));
    const track = h('div.jy-track', { role: 'slider', tabindex: '0', 'aria-label': 'Film position', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(film.total)) }, segs);
    const cal = h('div.jy-cal', { 'aria-hidden': 'true' });
    const rail = h('nav.jy-rail', { 'aria-label': 'Film controls' },
      h('div.jy-ctl-row', h('div.jy-ctls', prevBtn, playBtn, nextBtn), chapLbl, h('div.jy-acts', indexBtn, recordBtn, exploreBtn, mapBtn, soundBtn)),
      track, cal);
    const ui = h('div.jy-ui', main, ledger, rail);
    const wrap = h('div.jy', { class: RM ? 'is-still' : '' }, stage, ui);
    root.append(wrap);

    /* ---------- state ---------- */
    let t = 0, playing = false, raf = 0, last = 0, cur = -1, curShot = null, scrubbing = false, wasPlaying = false, ended = false;
    let layers = [], W = 1, H = 1, sayIdx = -2, factEls = [], countFrom = null, countState = '', resumeAfterPanel = false, resumeAfterHide = false, blend = null;
    const sceneCache = new Map();

    const ro = new ResizeObserver(() => { const r = stage.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); layers.forEach(L => apply(L)); drawCal(); });
    ro.observe(stage);

    /* ---------- the film's clock ---------- */
    function buildFilm(chs) {
      let at = 0;
      const out = chs.map((c, i) => {
        const sentences = splitSentences(c.text || '');
        let d = TITLE_HOLD;
        const sents = sentences.map(s => { const len = clamp(s.length * PER_CHAR, SENT_MIN, SENT_MAX); const o = { text: s, a: d, b: d + len }; d += len; return o; });
        const dur = Math.max(c.id === 'now' || c.pending ? END_MIN : CH_MIN, d + TAIL);
        const media = (c.media || []).map(m => ({ ...m, asset: data.asset(m.asset) })).filter(m => m.asset);
        const n = Math.max(1, media.length);
        const shots = media.map((m, k) => ({ ...m, chapter: i, k, t0: at + dur * k / n, t1: at + dur * (k + 1) / n }));
        const ch = { ...c, index: i, t0: at, t1: at + dur, dur, sentences: sents.map(s => ({ text: s.text, t0: at + s.a, t1: at + s.b })), shots };
        at += dur; return ch;
      });
      return { chapters: out, total: at, shots: out.flatMap(c => c.shots) };
    }
    const chapterAt = x => { for (let i = N - 1; i >= 0; i--) if (x >= film.chapters[i].t0) return i; return 0; };
    const shotAt = (ch, x) => { let s = ch.shots[0] || null; for (const sh of ch.shots) if (x >= sh.t0) s = sh; return s; };

    function frame(now) {
      raf = 0; if (!playing) return;
      // a frame's timestamp can precede the performance.now() taken in play(): never let time run backwards
      const dt = clamp((now - last) / 1000, 0, 0.1); last = Math.max(last, now);
      t += dt;
      if (t >= film.total - 0.01) { t = film.total - 0.01; render(); pause(); ended = true; syncPlay(); return; }
      render();
      raf = requestAnimationFrame(frame);
    }
    function play() {
      if (RM) { step(1, true); return; }
      if (ended || t >= film.total - 0.05) { ended = false; t = 0; }
      if (playing) return;
      playing = true; last = performance.now();
      layers.forEach(L => { if (L.viewer?.setInteractive) { L.viewer.setInteractive(false); if (L.userMoved && L.viewer.getView) blend = { L, from: L.viewer.getView(), t0: performance.now() }; L.userMoved = false; } });
      syncPlay(); raf = requestAnimationFrame(frame);
    }
    function pause() {
      playing = false; cancelAnimationFrame(raf); raf = 0;
      layers.forEach(L => L.viewer?.setInteractive?.(true));
      syncPlay();
    }
    function toggle() { playing ? pause() : play(); }
    function seek(x, { keep = true } = {}) { t = clamp(x, 0, film.total - 0.01); ended = false; layers.forEach(L => (L.userMoved = false)); render(); if (!keep) pause(); }
    function seekChapter(i, autoplay) { i = clamp(i, 0, N - 1); seek(film.chapters[i].t0 + 0.001); if (autoplay && !RM) play(); }
    /** Prev / next: chapters while the film runs; shots in the still sequence of reduced motion. */
    function step(dir, fromPlay = false) {
      if (RM) {
        const all = film.shots; let k = curShot ? all.indexOf(curShot) : -1;
        if (!all.length) { seekChapter(cur + dir); return; }
        if (k < 0) k = 0; else k = clamp(k + dir, 0, all.length - 1);
        if (fromPlay && curShot === all[all.length - 1]) k = 0;
        seek(all[k].t0 + 0.002); return;
      }
      const ch = film.chapters[cur];
      if (dir < 0 && ch && t - ch.t0 > 3) return seekChapter(cur, playing);
      seekChapter(cur + dir, playing);
    }
    function syncPlay() {
      const lbl = RM ? 'Next shot' : playing ? 'Pause' : ended ? 'Play again' : 'Play';
      set(playBtn, icon(RM ? 'arrow' : playing ? 'pause' : 'play', 18));
      playBtn.setAttribute('aria-label', lbl); playBtn.title = lbl;
      wrap.classList.toggle('is-playing', playing);
      if (cur >= 0) reveal(film.chapters[cur]);
    }

    /* ---------- render at time t ---------- */
    function render() {
      const ci = chapterAt(t);
      if (ci !== cur) enterChapter(ci);
      const ch = film.chapters[ci];
      const sh = shotAt(ch, t);
      if (sh !== curShot && !(scrubbing && sh?.move?.pano)) enterShot(sh);
      for (const L of layers) apply(L);
      narrate(ch);
      reveal(ch);
      counter(ch);
      for (let i = 0; i < N; i++) { const c = film.chapters[i]; const k = i < ci ? 1 : i > ci ? 0 : clamp((t - c.t0) / c.dur, 0, 1); segs[i].firstChild.style.width = (k * 100).toFixed(2) + '%'; }
      track.setAttribute('aria-valuenow', String(Math.round(t)));
    }

    function enterChapter(i) {
      const prev = cur; cur = i;
      const ch = film.chapters[i];
      const nn = String(i + 1).padStart(2, '0');
      app.setCrumbs([{ label: 'Construction journey', href: app.href('journey') }, { label: ch.title }]);
      document.title = `${ch.title} · Construction journey · JAZ Grand Marsa`;
      const want = router.href('journey/' + ch.id);
      if (location.hash !== want) history.replaceState(null, '', want);
      app.setAudioZone(ch.audio || 'none');
      segs.forEach((s, k) => s.classList.toggle('on', k === i));
      track.setAttribute('aria-valuetext', `Chapter ${i + 1} of ${N}: ${ch.title}`);
      set(chapLbl, h('span.n', `${nn} / ${String(N).padStart(2, '0')}`), h('span.t', ch.title));
      const isEnd = !!(ch.pending || ch.decisions);
      wrap.classList.toggle('is-end', isEnd);
      wrap.classList.toggle('has-ledger', !isEnd);

      // title block
      set(kickerEl, h('span', nn), ch.kicker ? ` · ${ch.kicker}` : null);
      titleEl.textContent = ch.title;
      set(whenEl, ...whenLine(ch));
      const st = isEnd ? phaseNow() : ch.status;
      set(statusEl, st ? h('span.status.wrap-ok.status--' + statusTone(st), st) : null, st && ch.statusSrc ? h('span.jy-src', ch.statusSrc) : null);
      statusEl.hidden = !st;
      titles.classList.remove('jy-in'); void titles.offsetWidth; titles.classList.add('jy-in');
      sayIdx = -2; sayEl.classList.remove('on');
      if (RM) { sayEl.textContent = ch.text || ''; sayEl.classList.add('on', 'is-full'); }

      // the place in the world
      const pl = placeOf(ch);
      exploreBtn.href = pl.href; exploreBtn.setAttribute('aria-label', `Explore this place: ${pl.name}`);
      set(exploreBtn.querySelector('small'), pl.name);

      buildLedger(ch);
      set(endEl, isEnd ? buildEnd(ch) : null); endEl.hidden = !isEnd;
      main.scrollTop = 0;

      // counter runs from what it shows now to the chapter's day
      const here = ch.at === 'today' ? todayN : ch.at ? dayOf(ch.at) : null;
      countFrom = prev < 0 || shownDay == null ? here : shownDay;
      countState = '';
      drawCal();
    }

    /* ---------- shots: stills with a slow camera move, panoramas turning ---------- */
    function enterShot(sh) {
      curShot = sh;
      layers.forEach(L => retire(L));
      if (!sh) { set(shotBadge); shotCap.textContent = ''; capPhone.textContent = ''; set(shotGo); return; }
      const L = makeLayer(sh); layers.push(L);
      wrap.dataset.shot = sh.asset.kind || 'still';            // drawings are paper-white: the veil deepens for them
      set(shotBadge, badge(sh.asset));
      shotCap.textContent = sh.caption || sh.asset.title || '';
      set(capPhone, badge(sh.asset, { compact: true }), h('span', sh.caption || sh.asset.title || ''));
      set(shotGo);
      if (sh.move?.pano) sceneFor(sh.asset).then(sc => { if (curShot === sh && sc) set(shotGo, h('a.jy-step-in', { href: app.href('scene/' + sc.id, sc.view ? { v: sc.view } : null) }, 'Step into this 360°', icon('arrow', 13))); });
      // warm the next shots
      const all = film.shots, k = all.indexOf(sh);
      for (const n of all.slice(k + 1, k + 3)) { if (n.move?.pano) { loadImage(n.asset.lo); } else loadImage(pickSrc(n.asset, needW(n))); }
    }
    function makeLayer(sh) {
      const a = sh.asset;
      const el = h('div.jy-layer', { class: 'is-' + (a.kind || 'still') });
      layersEl.append(el);
      const L = { sh, el, viewer: null, img: null, dead: false, pano: !!sh.move?.pano };
      if (L.pano) {
        const m = sh.move, mid = RM ? (m.yawFrom + m.yawTo) / 2 : m.yawFrom;
        L.viewer = createPano(el, { src: a.src, lo: a.lo, initial: { yaw: mid, pitch: m.pitch ?? 0, fov: m.fov ?? 90 }, label: `${a.title}. 360° view.` });
        L.viewer.setInteractive?.(!playing);
        L.viewer.ready.then(() => { if (!L.dead) el.classList.add('on'); });
      } else {
        const img = h('img.jy-img', { alt: a.title || '', decoding: 'async', draggable: 'false', style: { width: a.w + 'px', height: a.h + 'px' } });
        el.append(img); L.img = img;
        const full = pickSrc(a, needW(sh));
        let shown = false;
        const showLo = setTimeout(() => { if (!shown && a.thumb && !L.dead) { img.src = a.thumb; img.classList.add('is-lo'); img.onload = () => el.classList.add('on'); } }, 900);
        loadImage(full).then(im => {
          clearTimeout(showLo); if (L.dead) return;
          if (im) { shown = true; img.onload = null; img.src = full; img.classList.remove('is-lo'); el.classList.add('on'); }
          else { el.classList.add('on', 'is-missing'); el.append(h('p.jy-missing', 'This image could not be loaded.')); }
        });
      }
      apply(L);
      return L;
    }
    function retire(L) {
      if (L.dead) return; L.dead = true;
      L.el.classList.remove('on'); L.el.classList.add('off');
      setTimeout(() => { L.viewer?.destroy?.(); L.el.remove(); layers = layers.filter(x => x !== L); }, RM ? 0 : 1500);
    }
    /** Image width (CSS px) the shot needs at its closest framing, to choose the file. */
    function needW(sh) { const a = sh.asset, m = sh.move || {}; const rs = [m.from, m.to].filter(Boolean); const s = Math.max(1, ...rs.map(r => fit(a, r).s)); return Math.min(a.w * s, 3200); }
    function fit(a, r) {
      const base = Math.max(W / a.w, H / a.h);
      const s = Math.max(base, W / (r[2] / 100 * a.w), H / (r[3] / 100 * a.h));
      return { s, cx: r[0] + r[2] / 2, cy: r[1] + r[3] / 2 };
    }
    function apply(L) {
      const sh = L.sh;
      let k = (t - sh.t0) / Math.max(0.1, sh.t1 - sh.t0);
      k = RM ? 1 : clamp(k, 0, L.dead ? 1.1 : 1);
      if (L.pano) {
        if (!L.viewer?.setView || (!playing && L.userMoved)) return;
        const m = sh.move;
        let yaw = RM ? (m.yawFrom + m.yawTo) / 2 : lerp(m.yawFrom, m.yawTo, easeSine(k));
        let pitch = m.pitch ?? 0, fov = m.fov ?? 90;
        if (blend && blend.L === L) {                     // ease back from where the visitor left the view
          const b = clamp((performance.now() - blend.t0) / 900, 0, 1), e = easeOut(b);
          const dy = ((yaw - blend.from.yaw + 540) % 360) - 180;
          yaw = blend.from.yaw + dy * e; pitch = lerp(blend.from.pitch, pitch, e); fov = lerp(blend.from.fov, fov, e);
          if (b >= 1) blend = null;
        }
        L.viewer.setView({ yaw, pitch, fov });
        return;
      }
      if (!L.img) return;
      const a = sh.asset;
      const narrow = W / H < 1.15;
      const mv = narrow && sh.phone ? sh.phone : sh.move;
      const A = fit(a, mv.from || [0, 0, 100, 100]), B = fit(a, mv.to || mv.from || [0, 0, 100, 100]);
      const e = easeSine(k);
      const s = A.s * Math.pow(B.s / A.s, e), cx = lerp(A.cx, B.cx, e), cy = lerp(A.cy, B.cy, e);
      const tx = clamp(W / 2 - cx / 100 * a.w * s, W - a.w * s, 0), ty = clamp(H / 2 - cy / 100 * a.h * s, H - a.h * s, 0);
      L.img.style.transform = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(${s.toFixed(5)})`;
    }
    async function sceneFor(asset) {
      if (sceneCache.has(asset.id)) return sceneCache.get(asset.id);
      let found = null;
      for (const [id, m] of Object.entries(data.sceneIndex || {})) if (m.cover === asset.id) { found = { id }; break; }
      if (!found && asset.area) {
        try { for (const s of await data.scenesOf(asset.area)) { const v = (s.views || []).find(x => x.asset === asset.id); if (v) { found = { id: s.id, view: v.id }; break; } } } catch (e) { /* scenes are optional */ }
      }
      sceneCache.set(asset.id, found);
      return found;
    }

    /* ---------- narration: one sentence at a time, like subtitles ---------- */
    function narrate(ch) {
      if (RM) return;
      let k = -1;
      ch.sentences.forEach((s, i) => { if (t >= s.t0) k = i; });
      if (k === sayIdx) return;
      sayIdx = k;
      sayEl.classList.remove('on');
      clearTimeout(narrate.tm);
      narrate.tm = setTimeout(() => { if (k < 0) { sayEl.textContent = ''; return; } sayEl.textContent = ch.sentences[k].text; sayEl.classList.add('on'); keepInView(sayEl); }, playing ? 260 : 0);
    }
    /** Phones: the words scroll below the picture; bring the sentence being read into view while the film plays. */
    function keepInView(el) {
      if (!playing || main.scrollHeight <= main.clientHeight + 2) return;
      const mr = main.getBoundingClientRect(), r = el.getBoundingClientRect();
      if (r.bottom > mr.bottom - 10) main.scrollTo({ top: main.scrollTop + r.bottom - mr.bottom + 18, behavior: 'smooth' });
    }
    function reveal(ch) {
      if (!factEls.length) return;
      const span = Math.max(4, ch.dur * 0.55), step = Math.min(2.2, span / factEls.length);
      factEls.forEach((el, i) => { const on = RM || !playing || t >= ch.t0 + TITLE_HOLD * 0.7 + i * step; if (el._on !== on) { el._on = on; el.classList.toggle('on', on); } });
    }

    /* ---------- the project-day counter ---------- */
    let shownDay = null;
    function counter(ch) {
      const target = ch.at === 'today' ? now0 : ch.at ? toDate(ch.at) : null;
      if (!zero) { countEl.hidden = true; return; }
      if (!target) {
        if (countState !== 'none') { countState = 'none'; shownDay = countFrom; countEl.className = 'jy-count is-none'; countLbl.textContent = 'Project day'; countNum.textContent = 'No date on record'; countTxt.textContent = 'Not in either programme'; countEl.setAttribute('aria-label', 'No date on record for this chapter'); }
        return;
      }
      const to = dayOf(target);
      const from = countFrom == null ? to : countFrom;
      const k = RM ? 1 : easeOut((t - ch.t0) / COUNT_S);
      const n = Math.round(lerp(from, to, k));
      const state = `${n}|${k >= 1}`;
      if (state === countState) return;
      countState = state; shownDay = n;
      const isToday = ch.at === 'today';
      const date = dayDate(n);
      const planned = n > todayN;
      countEl.className = 'jy-count' + (planned ? ' is-planned' : '') + (n < 1 ? ' is-before' : '');
      if (n < 1) { countLbl.textContent = 'Before Day 001'; countNum.textContent = short(date); }
      else { countLbl.textContent = isToday && k >= 1 ? 'Project day · today' : planned ? 'Planned · project day' : 'Project day'; countNum.textContent = pad3(n); }
      const ev = k >= 1 ? days.find(d => d.date === iso(target)) || null : eventNear(from, n);
      countTxt.textContent = [fmtDate(date), ev?.title].filter(Boolean).join(' · ');
      if (k >= 1) countEl.setAttribute('aria-label', `${n < 1 ? 'Before Day 001' : (planned ? 'Planned, project day ' : 'Project day ') + n}, ${fmtDate(date)}${ev ? ', ' + ev.title : ''}`);
    }
    function eventNear(from, n) {
      const lo = Math.min(from, n), hi = Math.max(from, n);
      let best = null;
      for (const d of days) if (d.n != null && d.n >= lo && d.n <= hi && (from <= n ? d.n <= n : d.n >= n)) best = from <= n ? d : best || d;
      return best;
    }

    /* ---------- what a chapter says: period, place, facts, records ---------- */
    function whenLine(ch) {
      if (ch.pending || ch.decisions) return [h('span', todayN > 0 ? `Project day ${pad3(todayN)}` : 'Before Day 001'), h('span', fmtDate(now0, 'long')), h('span.jy-dim', 'computed')];
      const p = ch.period;
      if (!p) return [h('span.na', 'No date on record')];
      const a = toDate(p.start), b = toDate(p.end);
      const range = rangeText(p);
      let rel;
      if (b < now0) rel = 'earlier';
      else if (a > now0) { const n = dayDiff(a, now0); rel = `planned · starts in ${n} day${n === 1 ? '' : 's'}`; }
      else rel = 'in the programme now';
      return [h('span', range), p.label ? h('span.jy-dim', p.label) : null, h('span.jy-rel', rel)];
    }
    /** "18 Oct 2026", "19 Oct – 30 Nov 2026", "23 Aug 2026 – 30 Nov 2027" */
    function rangeText(p) {
      const a = toDate(p.start), b = toDate(p.end);
      if (p.start === p.end) return fmtDate(a);
      return `${short(a)}${a.getFullYear() !== b.getFullYear() ? ' ' + a.getFullYear() : ''} – ${fmtDate(b)}`;
    }
    function placeOf(ch) {
      const p = ch.place || {};
      if (p.area) {
        const a = data.area(p.area);
        if (a) return { href: app.href(a.route || 'area/' + a.id), name: a.short || a.name };
        // the area's file may not be there yet: its places still are
        const sid = Object.keys(data.sceneIndex || {}).find(id => data.sceneMeta(id)?.area === p.area);
        if (sid) return { href: app.href('scene/' + sid), name: p.label || data.sceneMeta(sid).title || 'This place' };
        return { href: app.href('map'), name: 'Master Plan' };
      }
      if (p.route) return { href: app.href(p.route), name: p.label || p.route };
      return { href: app.href('map'), name: 'Master Plan' };
    }
    function factValue(f) {
      let v = f.value;
      if (f.compute) v = computeFact(f);
      return v;
    }
    function factNode(f) {
      const v = factValue(f);
      const na = v == null || v === '';
      const isStatus = f.compute === 'status' && !na;
      return h('div.jy-fact',
        h('span.k', f.label),
        na ? h('span.v.na', f.missing === 'na' ? NOT_AVAILABLE : DATA_REQUIRED)
          : isStatus ? h('span.v', h('span.status.wrap-ok.status--' + statusTone(v), v)) : h('span.v', String(v)),
        f.src ? h('span.s', f.src) : null);
    }
    function computeFact(f) {
      if (f.compute === 'status') return f.ref ? entityStatus(f.ref) || null : null;
      if (f.compute === 'daysTo') { const n = dayDiff(f.date, now0); return n > 0 ? `${n} day${n === 1 ? '' : 's'} · ${fmtDate(f.date)}` : `Planned date reached · ${fmtDate(f.date)}`; }
      if (f.compute === 'openActions') {
        const rows = P('actions'); if (!rows.length) return null;
        const late = rows.filter(isLate).length;
        return `${rows.length} open, of which ${late} overdue`;
      }
      if (f.compute === 'phaseNow') return phaseNow();
      if (f.compute === 'mepBoth') {
        const both = P('costLines').filter(r => r.sfEGP != null && r.gccEGP != null);
        if (!both.length) return null;
        const sum = k => both.reduce((s, r) => s + r[k], 0), egp = v => 'EGP ' + Math.round(v).toLocaleString('en-US');
        return `Studio Five ${egp(sum('sfEGP'))} · GCC ${egp(sum('gccEGP'))} · ${both.length} lines`;
      }
      return null;
    }
    function isLate(r) {
      const d = r.dueISO ? Math.max(0, Math.round((now0 - toDate(r.dueISO)) / DAY)) : 0;
      return d > 0 || !!r.forcedLate;
    }
    /** GCC phases that hold today (the overview's own reading of the master schedule). */
    function phaseNow() {
      const ph = P('programmePhases').filter(p => p.party === 'gcc' && p.startISO && p.endISO);
      if (!ph.length) return null;
      const curr = ph.filter(p => toDate(p.startISO) <= now0 && now0 <= toDate(p.endISO));
      if (!curr.length) { const nx = ph.filter(p => toDate(p.startISO) > now0).sort((a, b) => a.startISO.localeCompare(b.startISO))[0]; return nx ? `Next: ${nx.phase}, from ${fmtDate(nx.startISO)}` : null; }
      return curr.map(p => p.phase + (+toDate(p.endISO) === +now0 ? ' (closes today)' : +toDate(p.startISO) === +now0 ? ' (starts today)' : ` (to ${short(p.endISO)})`)).join(' · ');
    }
    function placesOf(ch) {
      const ids = new Set();
      if (ch.place?.area) ids.add(ch.place.area);
      for (const r of ch.refs || []) for (const x of data.related(r)) if (x.ref.startsWith('area:')) ids.add(x.ref.slice(5));
      return [...ids].map(id => data.area(id)).filter(Boolean);
    }
    function recordRows(refs, limit) {
      const rows = (refs || []).map(r => entityRow(r, app, { showType: true })).filter(Boolean);
      return limit ? rows.slice(0, limit) : rows;
    }
    function buildLedger(ch) {
      factEls = [];
      if (ch.pending || ch.decisions) { set(ledger); return; }
      const facts = (ch.facts || []).map(f => { const el = factNode(f); factEls.push(el); return el; });
      const g = ch.graphic === 'meetings' ? meetingsGraphic() : null;
      const recs = recordRows(ch.refs, 3);
      const places = placesOf(ch);
      set(ledger,
        h('p.jy-led-k', 'On the record'),
        facts,
        g,
        ch.dataRequired ? h('div.jy-led-req', h('span.k', DATA_REQUIRED), h('p', ch.dataRequired)) : null,
        recs.length ? h('div.jy-led-recs', h('span.k', 'Records'), h('div.rel', recs), (ch.refs || []).length > recs.length ? h('button.jy-more', { type: 'button', onclick: () => openRecord(ch) }, `All ${(ch.refs || []).length} records`) : null) : null,
        places.length ? h('div.jy-led-places', h('span.k', 'In the world'), h('div.chips', places.map(a => h('a.chip', { href: app.href(a.route || 'area/' + a.id) }, a.short || a.name)))) : null);
      reveal(ch);
    }
    function meetingsGraphic() {
      const rows = P('meetings'); if (!rows.length) return null;
      return h('div.jy-moms', h('span.k', 'Weekly meetings'),
        h('ol', rows.map(m => h('li', h('button', { type: 'button', onclick: () => openRef('meetings:' + m.id) },
          h('b', m.id), h('span.d', m.meetingDateISO ? short(m.meetingDateISO) : 'Date not on record'),
          h('span.status.wrap-ok.status--' + statusTone(m.status), m.status))))));
    }

    /* ---------- the end: where the project stands today ---------- */
    function buildEnd(ch) {
      const facts = (ch.facts || []).map(f => ({ ...f, v: factValue(f) }));
      const upcoming = nextOnRecord(4);
      const items = (list, cls) => h('ul.jy-end-list', { class: cls }, (list || []).map(x => h('li', h('button', { type: 'button', onclick: () => x.ref && openRef(x.ref), disabled: !x.ref || !data.entity(x.ref) },
        h('span', x.text), x.by ? h('small', x.by) : h('small.na', 'Owner not stated')))));
      return [
        h('div.jy-end-head', facts.map(f => h('div', h('span.k', f.label), f.v == null ? h('b.na', DATA_REQUIRED) : h('b', String(f.v)), f.src ? h('span.s', f.src) : null))),
        programmeGraphic(),
        h('div.jy-end-cols',
          h('section', h('h2.k', 'Next on the record'), upcoming.length ? h('ul.jy-end-next', upcoming.map(u => h('li', h('button', { type: 'button', onclick: () => u.ref && openRef(u.ref), disabled: !u.ref },
            h('b', short(u.date)), h('span', u.title), u.status ? h('small.status.wrap-ok.status--' + statusTone(u.status), u.status) : null)))) : h('p.na', NOT_AVAILABLE)),
          h('section', h('h2.k', 'Pending'), items(ch.pending)),
          h('section', h('h2.k', 'Requires a decision'), items(ch.decisions))),
        h('p.jy-end-note', journey.recordNote || ''),
        h('div.jy-end-act',
          h('a.btn.btn--sm', { href: app.href('overview') }, 'Project overview'),
          h('a.btn.btn--sm', { href: app.href('intel') }, 'Project intelligence'),
          h('a.btn.btn--sm', { href: app.href('map') }, 'Back to the Master Plan')),
      ];
    }
    /** The next dated items on record from today: milestones of both programmes and the timeline. */
    function nextOnRecord(limit) {
      const out = [];
      for (const m of P('timelineMilestones')) if (m.dateISO && toDate(m.dateISO) >= now0) out.push({ date: m.dateISO, title: m.label, status: m.status, ref: 'timelineMilestones:' + m.id });
      for (const m of P('programmeMilestones')) {
        const opts = [['sfDateISO', 'Studio Five'], ['gccDateISO', 'GCC']].filter(([k]) => m[k] && toDate(m[k]) >= now0);
        for (const [k, who] of opts) out.push({ date: m[k], title: `${m.milestone} · ${who}`, ref: 'programmeMilestones:' + m.id });
      }
      for (const mt of P('meetings')) if (mt.meetingDateISO && toDate(mt.meetingDateISO) >= now0) out.push({ date: mt.meetingDateISO, title: `${mt.id} · ${mt.focus}`, status: mt.status, ref: 'meetings:' + mt.id });
      const seen = new Set();
      return out.sort((a, b) => a.date.localeCompare(b.date)).filter(x => { const key = x.date + x.title.slice(0, 18); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, limit);
    }
    function programmeGraphic() {
      const ph = P('programmePhases').filter(p => p.party === 'gcc' && p.startISO && p.endISO);
      if (!ph.length) return null;
      const a = Math.min(...ph.map(p => +toDate(p.startISO))), b = Math.max(...ph.map(p => +toDate(p.endISO)));
      const x = d => clamp((+toDate(d) - a) / (b - a) * 100, 0, 100);
      const target = P('timelineMilestones').find(m => /end of january/i.test(m.label));
      const tx = clamp((+now0 - a) / (b - a) * 100, 0, 100);
      return h('figure.jy-prog', { 'aria-label': 'GCC master schedule phases with today marked' },
        h('figcaption', h('span.k', 'GCC master schedule'), h('span.s', 'Programme phases as issued; today computed')),
        h('div.jy-prog-rows',
          ph.map(p => { const s = phaseState(p); return h('button.jy-prog-row', { type: 'button', class: 'is-' + s, onclick: () => openRef('programmePhases:' + p.id) },
            h('span.l', p.phase), h('span.bar', h('i', { style: { left: x(p.startISO) + '%', width: Math.max(0.8, x(p.endISO) - x(p.startISO)) + '%' } })),
            h('span.d', `${short(p.startISO)} – ${short(p.endISO)}`)); }),
          h('span.jy-prog-today', { style: `--x:${tx.toFixed(2)}%` }, h('em', 'Today')),
          target ? h('span.jy-prog-mark', { style: `--x:${x(target.dateISO).toFixed(2)}%` }, h('em', 'Owner target')) : null));
    }
    const phaseState = p => (toDate(p.endISO) < now0 ? 'past' : toDate(p.startISO) > now0 ? 'next' : 'now');

    /* ---------- the calendar under the chapters: time, today, the chapter's period ---------- */
    function drawCal() {
      const tl = journey.timeline || {};
      const A = +toDate(tl.start || '2026-08-01'), B = +toDate(tl.end || '2027-12-31');
      const x = d => clamp((+toDate(d) - A) / (B - A) * 100, 0, 100);
      const ticks = [];
      const d = new Date(A); d.setDate(1);
      let first = true;
      while (+d <= B) {
        const m = d.getMonth(), q = m % 3 === 0;
        const lbl = q ? d.toLocaleDateString('en-GB', first || m === 0 ? { month: 'short', year: 'numeric' } : { month: 'short' }) : null;
        if (q) first = false;
        ticks.push(h('span.jy-tick', { class: q ? 'q' + (m === 0 ? ' y' : '') : '', style: { left: x(d) + '%' } }, lbl ? h('em', lbl) : null));
        d.setMonth(m + 1);
      }
      const ch = film.chapters[cur];
      const p = ch?.period;
      const at = ch?.at === 'today' ? now0 : ch?.at;
      set(cal, h('span.jy-axis'), ticks,
        days.map(e => h('span.jy-ev', { class: toDate(e.date) > now0 ? 'is-next' : '', style: { left: x(e.date) + '%' } })),
        p ? h('span.jy-per', { style: { left: x(p.start) + '%', width: Math.max(0.5, x(p.end) - x(p.start)) + '%' } }) : null,
        at ? h('span.jy-at', { style: { left: x(at) + '%' } }) : null,
        zero ? h('span.jy-zero', { style: { left: x(zero) + '%' } }, h('em', 'Day 001')) : null,
        h('span.jy-today', { style: { left: x(now0) + '%' } }, h('em', 'Today')));
    }

    /* ---------- panels: the record of a chapter, the list of chapters ---------- */
    function openRef(ref) { app.openEntity(ref); }
    function openRecord(ch) {
      if (!ch) return;
      const pl = placeOf(ch), places = placesOf(ch);
      const nn = String(ch.index + 1).padStart(2, '0');
      const st = ch.pending ? phaseNow() : ch.status;
      app.panel.open({
        kicker: `Construction journey · ${nn} / ${N}`, title: ch.title, wide: true,
        body: [
          h('p.jy-p-when', ...whenLine(ch).filter(Boolean).flatMap((n, i) => (i ? [' · ', n] : [n]))),
          st ? h('p', h('span.status.wrap-ok.status--' + statusTone(st), st), ch.statusSrc ? h('span.src.jy-p-src', ch.statusSrc) : null) : null,
          h('p', ch.text),
          (ch.facts || []).length ? h('section', h('h3', 'Facts on record'), h('dl.dl', ch.facts.flatMap(f => { const v = factValue(f); return [h('dt', f.label), h('dd', v == null || v === '' ? h('span.na', f.missing === 'na' ? NOT_AVAILABLE : DATA_REQUIRED) : String(v), f.src ? h('div.src', f.src) : null)]; }))) : null,
          ch.pending ? h('section', h('h3', 'Pending'), h('ul.bullets', ch.pending.map(x => h('li', x.text, x.by ? ` · ${x.by}` : '')))) : null,
          ch.decisions ? h('section', h('h3', 'Requires a decision'), h('ul.bullets', ch.decisions.map(x => h('li', x.text, x.by ? ` · ${x.by}` : '')))) : null,
          ch.dataRequired ? h('section', h('h3', DATA_REQUIRED), h('p', ch.dataRequired)) : null,
          places.length ? h('section', h('h3', 'Where this is in the world'), h('div.chips', places.map(a => h('a.chip', { href: app.href(a.route || 'area/' + a.id), onclick: () => app.panel.close() }, a.name)))) : null,
          (ch.refs || []).length ? h('section', h('h3', `Records · ${recordRows(ch.refs).length}`), h('div.rel', recordRows(ch.refs))) : null,
          ch.shots.length ? h('section', h('h3', 'In this chapter'), h('div.jy-p-media', ch.shots.map(s => h('figure', h('div.jy-p-fig', h('img', { src: s.asset.thumb || pickSrc(s.asset, 480), alt: s.asset.title || '', loading: 'lazy' }), badge(s.asset, { compact: true })), h('figcaption', h('span', s.caption), h('span', credit(s.asset))))))) : null,
        ],
        foot: [h('a.btn.btn--sm.btn--solid', { href: pl.href, onclick: () => app.panel.close() }, `Explore this place · ${pl.name}`), h('a.btn.btn--sm', { href: app.href('map'), onclick: () => app.panel.close() }, 'Master Plan')],
      });
    }
    function openIndex() {
      app.panel.open({
        kicker: 'Construction journey', title: 'Chapters',
        body: h('ol.jy-index', film.chapters.map((c, i) => {
          const st = c.pending ? phaseNow() : c.status;
          return h('li', h('button', { type: 'button', 'aria-current': i === cur ? 'true' : null, onclick: () => { resumeAfterPanel = false; app.panel.close(); seekChapter(i, true); } },
            h('span.n', String(i + 1).padStart(2, '0')),
            h('span.b', h('b', c.title), h('small', c.period ? rangeText(c.period) : c.pending || c.decisions ? `Today · ${fmtDate(now0)}` : 'No date on record')),
            st ? h('span.status.wrap-ok.status--' + statusTone(st), st) : null));
        })),
      });
    }

    /* ---------- input ---------- */
    function ctl(ico, label, onclick, cls = '') { return h('button.jy-ctl', { type: 'button', class: cls, 'aria-label': label, title: label, onclick }, icon(ico, 18)); }
    function posAt(clientX) { const r = track.getBoundingClientRect(); const fx = clamp((clientX - r.left) / r.width, 0, 1); // segments are proportional to duration, with small gaps
      let acc = 0; const gaps = 3 * (N - 1), wAll = r.width - gaps; const px = fx * r.width;
      for (const c of film.chapters) { const w = c.dur / film.total * wAll; if (px <= acc + w || c.index === N - 1) return c.t0 + clamp((px - acc) / w, 0, 1) * c.dur; acc += w + 3; }
      return 0; }
    track.addEventListener('pointerdown', e => {
      track.setPointerCapture?.(e.pointerId); scrubbing = true; wasPlaying = playing; if (playing) pause();
      wrap.classList.add('is-scrubbing'); seek(posAt(e.clientX));
    });
    track.addEventListener('pointermove', e => { if (scrubbing) seek(posAt(e.clientX)); });
    const endScrub = () => { if (!scrubbing) return; scrubbing = false; wrap.classList.remove('is-scrubbing'); render(); if (wasPlaying) play(); };
    track.addEventListener('pointerup', endScrub); track.addEventListener('pointercancel', endScrub); track.addEventListener('lostpointercapture', endScrub);
    track.addEventListener('keydown', e => {
      const map = { ArrowLeft: () => seek(t - 5), ArrowRight: () => seek(t + 5), PageUp: () => seekChapter(cur - 1, playing), PageDown: () => seekChapter(cur + 1, playing), Home: () => seekChapter(0, playing), End: () => seekChapter(N - 1, playing) };
      if (map[e.key]) { e.preventDefault(); map[e.key](); }
    });
    function onKey(e) {
      if (app.panel.isOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.('input,textarea,select,[contenteditable],[role=slider]')) return;
      const onControl = e.target.closest?.('button,a');
      if ((e.key === ' ' || e.key === 'k') && !onControl) { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowRight' && !onControl) { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft' && !onControl) { e.preventDefault(); step(-1); }
    }
    addEventListener('keydown', onKey);
    // a visitor who drags a paused panorama keeps their view until the film plays again
    stage.addEventListener('pointerdown', () => { if (!playing) layers.forEach(L => { if (L.pano && !L.dead) L.userMoved = true; }); });
    // any panel (a record, the chapter list) pauses the film; closing it lets the film go on
    const offPanel = app.bus.on('panel', ({ open }) => {
      if (open) { if (playing) { pause(); resumeAfterPanel = true; } }
      else if (resumeAfterPanel) { resumeAfterPanel = false; play(); }
    });
    function onVis() { if (document.hidden && playing) { resumeAfterHide = true; pause(); } else if (!document.hidden && resumeAfterHide) { resumeAfterHide = false; play(); } }
    document.addEventListener('visibilitychange', onVis);
    // the sound button mirrors the shell's, which owns the audio engine
    const shellSound = $('#soundBtn');
    const syncSound = () => { const on = shellSound?.getAttribute('aria-pressed') === 'true'; soundBtn.setAttribute('aria-pressed', String(on)); soundBtn.setAttribute('aria-label', 'Ambient sound: ' + (on ? 'on' : 'off')); soundBtn.title = soundBtn.getAttribute('aria-label'); set(soundBtn, icon(on ? 'sound' : 'mute', 18)); };
    const mo = shellSound ? new MutationObserver(syncSound) : null;
    mo?.observe(shellSound, { attributes: true, attributeFilter: ['aria-pressed'] });
    syncSound();
    if (!shellSound) soundBtn.hidden = true;

    /* ---------- go ---------- */
    function startFrom(params) {
      const id = params?.chapter;
      let i = id ? film.chapters.findIndex(c => c.id === id) : 0;
      if (i < 0) { app.toast('There is no chapter called “' + id + '”'); i = 0; }
      t = film.chapters[i].t0 + 0.001; ended = false;
      render();
    }
    { const r = stage.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); }
    startFrom(route.params);
    syncPlay();
    let autoTimer = RM ? 0 : setTimeout(() => { autoTimer = 0; if (!playing && cur >= 0 && !app.panel.isOpen) play(); }, 900);

    return {
      update({ params }) {
        const id = params?.chapter;
        if (id && film.chapters[cur]?.id === id) return;   // our own URL bookkeeping
        if (!id && cur === 0 && t < 1) return;
        startFrom(params);
        if (!RM && !playing) play();
      },
      unmount() {
        clearTimeout(autoTimer); pause(); clearTimeout(narrate.tm);
        removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis);
        offPanel?.(); mo?.disconnect(); ro.disconnect();
        layers.forEach(L => { L.dead = true; L.viewer?.destroy?.(); });
        app.setAudioZone('none'); app.setHomePin(true);
      },
    };
  },
};

/** Narration is read one sentence at a time. Sentences end with . ? or ! before a capital or a figure. */
function splitSentences(text) {
  return String(text).split(/(?<=[.?!])\s+(?=[A-Z0-9“])/).map(s => s.trim()).filter(Boolean);
}

function unavailable(root, app) {
  root.append(h('section.page-msg.on-image', { style: { position: 'absolute', inset: '0', background: 'var(--night)', alignContent: 'center' } },
    h('span.kicker', 'Construction journey'), h('h1', 'The project film is not available'),
    h('p', 'The chapters of the journey could not be loaded. The rest of the project world is intact.'),
    h('a.btn', { href: app.href('map') }, 'Back to the Master Plan')));
  return { unmount() { app.setHomePin(true); } };
}
