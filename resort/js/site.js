// Small, static helpers: header state, mobile menu, programme and "coming up" from calendar.json
(function () {
  const hdr = document.getElementById('hdr');
  const hero = document.querySelector('.hero');
  const setHdr = () => hdr.classList.toggle('solid', !hero || window.scrollY > hero.offsetHeight - 90);
  setHdr(); addEventListener('scroll', setHdr, { passive: true });

  const sheet = document.getElementById('sheet'), btn = document.getElementById('menuBtn');
  const open = v => { sheet.classList.toggle('open', v); btn.setAttribute('aria-expanded', v); document.body.style.overflow = v ? 'hidden' : ''; };
  btn && btn.addEventListener('click', () => open(true));
  document.getElementById('menuClose')?.addEventListener('click', () => open(false));
  sheet?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => open(false)));

  const fmt = (d, o) => new Date(d + 'T00:00').toLocaleDateString('en-GB', o);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const iso = d => d.toISOString().slice(0, 10);
  fetch('data/calendar.json').then(r => r.json()).then(({ events }) => {
    const prog = document.getElementById('prog');
    if (prog) {
      const st = events.filter(e => e.type === 'stage' && e.source === 'GCC master schedule');
      prog.innerHTML = st.map(s => {
        const a = new Date(s.start + 'T00:00'), b = new Date(s.end + 'T00:00');
        const cls = b < today ? 'done' : a <= today ? 'now' : '';
        return `<li class="${cls}"><b>${s.title}</b><span class="when">${fmt(s.start, { day: 'numeric', month: 'short' })} – ${fmt(s.end, { day: 'numeric', month: 'short', year: 'numeric' })}</span></li>`;
      }).join('');
    }
    const up = document.getElementById('upcoming');
    if (up) {
      const t = iso(today);
      const next = events.filter(e => e.date && e.date >= t && e.type !== 'stage').slice(0, 5);
      up.innerHTML = next.map(e => `<li><span class="d">${fmt(e.date, { day: 'numeric' })}<small>${fmt(e.date, { month: 'short' })}</small></span><span><span class="label">${e.type === 'action' ? (e.party || 'Action') : e.type}</span><br>${e.title}</span></li>`).join('') ||
        '<li><span class="small">Nothing scheduled.</span></li>';
    }
  }).catch(() => {});
})();
