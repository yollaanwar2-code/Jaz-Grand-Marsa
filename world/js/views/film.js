// The concept film: one video with real camera movement through the places, and a plain statement of what it is.
// Every picture in it is a concept image (GCC, AI-generated) or Studio Five's proposed design where labelled;
// camera movement, moving water and the night are effects added in the making of the film.
import { h, icon } from '../core/dom.js';

const SRC = 'world/media/film/jgm-concept-film.mp4';
const POSTER = 'world/media/film/jgm-concept-film-poster.webp';

export default {
  id: 'film', title: 'Concept film', css: ['world/css/film.css'], theme: 'dark', immersive: true,
  mount(root, ctx, app) {
    app.setCrumbs([{ label: 'Concept film' }]);
    const video = h('video.fm-video', { src: SRC, poster: POSTER, playsinline: '', preload: 'metadata', controls: '', 'aria-label': 'JAZ Grand Marsa concept film, 1 minute 26 seconds' });
    const play = h('button.fm-play', { type: 'button', 'aria-label': 'Play the film' }, h('i', icon('play', 30)), h('span', 'Play the film'), h('small', '1 min 26 s · with sound'));
    const start = () => {
      const sb = document.getElementById('soundBtn');            // the film carries its own sound: the ambience steps aside
      if (sb?.getAttribute('aria-pressed') === 'true') sb.click();
      video.play().catch(() => {});
    };
    play.addEventListener('click', start);
    video.addEventListener('play', () => root.querySelector('.fm')?.classList.add('is-playing'));
    video.addEventListener('ended', () => root.querySelector('.fm')?.classList.remove('is-playing'));
    video.addEventListener('error', () => { play.hidden = true; note.textContent = 'The film could not be loaded on this connection. Use the download link below.'; });
    const note = h('p.fm-note', 'Studio Five’s proposed design (their dusk aerial and their 360 views) together with GCC concept panoramas for the showers, the dining hall, the bar and the bedroom, which are AI-generated. For discussion, not approved design. The camera movement, the moving water and the night were added in making the film.');
    root.append(h('section.fm',
      h('div.fm-stage', video, play),
      h('div.fm-foot',
        h('div', h('span.kicker', 'Concept film · for discussion'), h('h1.fm-title', 'JAZ Grand Marsa')),
        note,
        h('div.fm-actions',
          h('a.btn.btn--solid', { href: app.href('scene/pool-main') }, icon('forward', 15), 'Walk in yourself'),
          h('a.btn', { href: app.href('map') }, 'Master Plan'),
          h('a.btn', { href: SRC, download: 'JAZ-Grand-Marsa-concept-film.mp4' }, 'Download the film')))));
    document.body.classList.add('is-film');
    return { unmount() { try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) { /* ignore */ } document.body.classList.remove('is-film'); } };
  },
};
