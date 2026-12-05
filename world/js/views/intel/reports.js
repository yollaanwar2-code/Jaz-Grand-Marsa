// Reporting: status at a glance. Every project zone with its stage strip, where it stands in the
// record's words, its GCC estimate and its places in the world; every party with what it owes and
// what is late; every design discipline with its stages, late items and what is still to submit;
// the contract and meeting status as recorded; and the site as it stands, plot by plot.
// Counts and lateness are worked out here, against today; the words are the record's.
import { h, img } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { fmtDate, fmtMoney, today, dayDiff, DATA_REQUIRED } from '../../core/format.js';
import { badge } from '../../core/labels.js';
import { pageHead, section, kpis, narrative, status, na, out } from './kit.js';
import { areasOf, places, isLate, byUrgency, lateText, clientOpen, clientShown, phaseState, daysUntil, safe, asOfLine, scrollToEl, openParty, row, rowList, dateLead, srcOf, areaHref, areaName } from './index.js';

/** Zone state, the workspace rule: the early package runs; a zone with an active stage is in design. */
const zoneState = z => (z.id === 'P0' || /early package/i.test(z.package || '') ? 'Early package running' : (z.stages || []).some(s => s.code === 'a' || s.state === 'active') ? 'In design' : 'Not started');
const zoneTone = w => (w === 'Not started' ? 'wait' : 'now');
const STAGE_WORD = { done: 'done', active: 'current', notStarted: 'not started' };

export default {
  id: 'reports', title: 'Reporting', css: ['world/css/intel-a.css'],

  async render(root, { id }, app) {
    const project = await data.project();
    const C = n => data.collection(n).catch(() => []);
    const [zones, actions, parties, client, disc, subs, phases] = await Promise.all(['zones', 'actions', 'parties', 'clientActions', 'disciplines', 'submittals', 'programmePhases'].map(C));
    const rec = await data.loadOptional('record');
    const t = today(), now = new Date();
    const Z = zones.slice().sort((a, b) => a.order - b.order);
    const late = actions.filter(isLate);

    root.classList.add('ia', 'ia-r');
    root.append(pageHead({
      kicker: 'Control · Reporting',
      title: 'Status at a glance',
      lead: 'Where every project zone, every party and every design discipline stands, in the record’s own words, with lateness worked out against today.',
      asOf: asOfLine(project),
    }));
    root.append(
      safe('Reporting figures', () => figures()),
      safe('By project zone', () => byZone()),
      safe('By party', () => byParty()),
      safe('By discipline', () => byDiscipline()),
      safe('Contract and meetings', () => recorded()),
      safe('The site as it stands', () => site()),
      safe('Design consultant appointment', () => appointment()),
    );
    fillNarratives();

    /* ---------- figures ---------- */
    function figures() {
      const states = Z.map(zoneState);
      const allStages = Z.flatMap(z => z.stages || []);
      const done = allStages.filter(s => s.state === 'done').length;
      const lateDesign = disc.reduce((n, d) => n + (d.lateItems || []).length, 0);
      const gcc = phases.filter(p => p.party === 'gcc');
      const con = gcc.filter(p => /construction/i.test(p.phase)).sort((a, b) => a.startISO.localeCompare(b.startISO))[0];
      return kpis([
        { label: 'Project zones', value: Z.length, note: ['Early package running', 'In design', 'Not started'].map(w => [states.filter(s => s === w).length, w.toLowerCase()]).filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ') },
        { label: 'Zone stages done', value: `${done} of ${allStages.length}`, note: 'across the stage strips of every zone' },
        { label: 'Open actions', value: actions.length, note: `${late.length} late today, ${actions.filter(a => a.status === 'Waiting').length} waiting`, tone: late.length ? 'alert' : '', href: app.href('intel/backlog') },
        { label: 'Late design items', value: lateDesign, note: disc.map(d => `${d.name.split(' ')[0]} ${(d.lateItems || []).length}`).join(' · '), tone: lateDesign ? 'alert' : '', href: app.href('intel/design') },
        { label: 'Construction start', value: con ? daysUntil(con.startISO) : null, note: con ? `days to ${fmtDate(con.startISO)}, GCC master schedule` : DATA_REQUIRED },
      ]);
    }

    /* ---------- by zone ---------- */
    function byZone() {
      const slots = Math.max(1, ...Z.map(z => (z.stages || []).length));
      const zone = z => {
        const st = zoneState(z), areas = areasOf('zones:' + z.id);
        const sideline = (k, o) => o && (o.title || o.note) ? h('div.ia-r-ba-i', h('span.kicker', k), h('span', h('b', o.title || ''), o.note ? h('small', o.note) : null, o.url ? out(o.url, 'Open') : null)) : null;
        return h('article.ia-r-zone', { id: 'ia-r-zone-' + z.id, dataset: { ref: 'zones:' + z.id } },
          h('div.ia-r-zhead',
            h('span.kicker', z.package),
            h('button.ia-r-zname', { type: 'button', onclick: () => app.openEntity('zones:' + z.id) }, z.name),
            h('span.ia-r-zst', status(st))),
          h('ol.ia-r-strip', { style: '--n:' + slots, 'aria-label': `Stages of ${z.name}` }, (z.stages || []).map(s => h('li', { class: 'is-' + s.state }, h('i'), h('span', h('span.ia-r-st-mark', { 'aria-hidden': 'true' }, s.state === 'done' ? '✓' : s.state === 'active' ? '●' : ''), s.name, h('span.ia-hide', `: ${STAGE_WORD[s.state] || s.state}`))))),
          h('div.ia-r-zbud', z.budgetEGP ? [h('b.num', fmtMoney(z.budgetEGP, 'full')), h('small', 'GCC estimate (OCE Rev.00)')] : [na('No figure in OCE Rev.00'), h('small', 'GCC estimate')]),
          h('p.ia-r-now', h('span.kicker', 'Where it stands'), z.now || na()),
          h('div.ia-r-ba', sideline('Before', z.before), sideline('After', z.after)),
          h('div.ia-r-zfoot', places(app, areas, { label: 'In the world', max: 5 }), h('button.more', { type: 'button', onclick: () => app.openEntity('zones:' + z.id) }, 'Open the record')));
      };
      return section('By project zone', h('div.ia-r-zones', Z.map(zone)),
        h('div.ia-r-narr', { dataset: { narr: 'pn-site' } }),
        h('p.small.ia-legend-line', h('span', h('i.ia-r-key.is-done'), 'Stage done'), h('span', h('i.ia-r-key.is-active'), 'Current stage'), h('span', h('i.ia-r-key.is-notStarted'), 'Not started')),
        { note: 'Each scope zone with its stages, where it stands now, its GCC estimate and the places of the world it covers.' });
    }

    /* ---------- by party ---------- */
    function byParty() {
      const P = parties.slice().sort((a, b) => a.order - b.order);
      const max = Math.max(1, ...P.map(p => actions.filter(a => a.partyCode === p.code).length));
      const pct = n => (n / max * 100).toFixed(2) + '%';
      const rows = P.map(p => {
        const mine = actions.filter(a => a.partyCode === p.code), l = mine.filter(isLate), w = mine.filter(a => a.status === 'Waiting' && !isLate(a));
        const key = p.code === 'A' ? /AICHT/ : p.code === 'O' ? /Operator/ : null;
        const items = key ? client.filter(r => key.test(r.owner || '') && clientOpen(r)) : [];
        const worst = l.slice().sort(byUrgency)[0];
        const fig = (n, label, cls) => h('span.ia-r-fig', { class: cls || null }, h('b.num', String(n)), h('small', label));
        return h('button.ia-r-party', { type: 'button', onclick: () => openParty(app, p.code), 'aria-label': `${p.name}: ${mine.length} open, ${l.length} late. Open the list.` },
          h('span.ia-r-pname', h('b', p.name), h('small', p.role)),
          h('span.ia-r-figs', fig(mine.length, 'open'), fig(l.length, 'late', l.length ? 'is-alert' : ''), fig(mine.filter(a => a.status === 'Waiting').length, 'waiting'), fig(mine.filter(a => a.priority === 'P1').length, 'high priority'),
            key ? fig(items.length, 'client items', items.some(r => clientShown(r) === 'Overdue') ? 'is-alert' : '') : null),
          h('span.ia-stack', { 'aria-hidden': 'true' }, h('i.is-late', { style: { width: pct(l.length) } }), h('i.is-wait', { style: { width: pct(w.length) } }), h('i', { style: { width: pct(mine.length - l.length - w.length) } })),
          h('span.small.ia-r-worst', worst ? [h('span', 'Most overdue · '), `${worst.shortTitle || worst.task} · ${lateText(worst)}`] : 'Nothing late'));
      });
      return section('By party', h('div.ia-r-parties', rows),
        h('div.ia-legend', h('p.ia-legend-line', h('span', h('i.ia-key.is-late'), 'Late'), h('span', h('i.ia-key.is-wait'), 'Waiting'), h('span', h('i.ia-key'), 'Other open actions')),
          h('p.small', 'Open actions in the register by the party that owes them; client items are what AICHT and the Operator still have to give. Select a party for its full list.')),
        { note: 'What each party owes, what is late today and what waits on someone else.' });
    }

    /* ---------- by discipline ---------- */
    function byDiscipline() {
      const S = new Map(subs.map(s => [s.id, s]));
      const art = d => {
        const st = d.stages || [], doneN = st.filter(s => s.status === 'Done').length, pct = st.length ? Math.round(doneN / st.length * 100) : null;
        const subsOf = (d.submittalIds || []).map(i => S.get(i)).filter(Boolean).sort((a, b) => String(b.submittedISO || '').localeCompare(String(a.submittedISO || '')));
        const lateItems = (d.lateItems || []).slice().sort((a, b) => String(a.dueISO || '').localeCompare(String(b.dueISO || '')));
        const counts = {}; subsOf.forEach(s => (counts[s.status] = (counts[s.status] || 0) + 1));
        return h('article.ia-r-disc', { id: 'ia-r-disc-' + d.id },
          h('span.kicker', d.firm),
          h('button.ia-r-dname', { type: 'button', onclick: () => app.openEntity('disciplines:' + d.id) }, d.name),
          h('div.ia-r-pct', pct == null ? na() : [h('b.num', `${pct}%`), h('small', `of stages done · ${doneN} of ${st.length}`)]),
          h('ol.ia-r-dstages', { style: '--n:' + Math.max(1, st.length) }, st.map(s => h('li', { class: 'is-' + String(s.status).toLowerCase().replace(/\s+/g, '-') }, h('i'),
            h('span.ia-r-ds-t', s.name), h('span.ia-r-ds-m', s.dateISO ? fmtDate(s.dateISO) : '', status(s.status))))),
          h('h4.ia-r-h4', `Late · ${lateItems.length}`),
          lateItems.length ? h('ul.ia-r-items', lateItems.map(i => { const n = i.dueISO ? Math.max(0, dayDiff(t, i.dueISO)) : 0;
            return h('li', h('span.ia-r-i-lead.is-alert', h('b.num', n ? String(n) : '—'), h('small', n ? 'd late' : '')), h('span', h('span.ia-r-i-t', i.item), h('small', [i.ref, i.dueISO ? 'due ' + fmtDate(i.dueISO) : ''].filter(Boolean).join(' · ')))); }))
            : h('p.small.ia-empty', 'Nothing late.'),
          h('h4.ia-r-h4', `Still to submit · ${(d.nextItems || []).length}`),
          (d.nextItems || []).length ? h('ul.ia-r-items', d.nextItems.map(i => { const dl = i.dueISO ? dateLead(i.dueISO) : null;
            return h('li', h('span.ia-r-i-lead', dl ? [h('b.num', dl.lead), h('small', dl.leadNote)] : h('small', i.dueText || 'no date')), h('span', h('span.ia-r-i-t', i.item), h('small', i.ref))); }))
            : h('p.small.ia-empty', 'Nothing listed.'),
          h('h4.ia-r-h4', `Submitted · ${subsOf.length}`),
          subsOf.length ? h('p.small.ia-r-counts', Object.entries(counts).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(' · ')) : null,
          rowList(subsOf, s => row(app, { ref: 'submittals:' + s.id, ...dateLead(s.submittedISO), title: s.title, meta: [`Rev ${s.rev}`, s.status].filter(Boolean).join(' · ') }), { limit: 3, empty: 'No submittal on record.' }),
          places(app, areasOf('disciplines:' + d.id), { label: 'In the world', max: 6 }));
      };
      return section('By discipline', h('div.ia-r-discs', disc.map(art)),
        h('p.small', 'Late means past the due date in MOM-06, MOM-07 or a GCC instruction, worked out today. Studio Five leads and is responsible for its sub-consultants.'),
        { note: 'The design team split by discipline: stages, what is late, what is still to submit, and what has been submitted.' });
    }

    /* ---------- contract and meetings, as recorded ---------- */
    function recorded() {
      const hm = rec?.views?.hm?.parties?.vs || [];
      const st = hm.find(b => b.type === 'details' && /status today/i.test(b.summary || ''));
      const mom = hm.find(b => b.type === 'details' && /MOM-0\d/.test(b.summary || ''));
      const gcc = phases.filter(p => p.party === 'gcc');
      const cur = gcc.filter(p => phaseState(p, now).key === 'now' && !/mock-up/i.test(p.phase));
      // rows that depend on the day are worked out here; the others are the record's words
      const live = { 'Open action items': `${actions.length}, of which ${late.length} late today`, 'Current stage': cur.length ? `${cur.map(p => p.phase).join(' · ')} (GCC master schedule, today)` : null };
      const tbl = st?.blocks?.find(b => b.type === 'table');
      const rowsSt = (tbl?.rows || []).map(r => [r[0]?.text, live[r[0]?.text] ?? r[1]?.text, r[1]?.status ? r[1].status : null, live[r[0]?.text] != null]).filter(r => r[0]);
      const momLink = data.entity('meetings:MOM-07');
      return section('Contract, tender and the last meeting',
        h('div.ix-two.ix-two--wide',
          h('div', h('h3.ia-sub', h('span', mom ? mom.summary : 'Last meeting'), h('small', 'What was agreed and where each point stands, as recorded')),
            h('div.ia-r-narr', { dataset: { narr: 'hm-mom' } }),
            h('p', momLink ? h('button.more', { type: 'button', onclick: () => app.openEntity('meetings:MOM-07') }, 'MOM-07 in the meetings log') : null, ' ', h('a.more', { href: app.href('intel/mom') }, 'All meetings'))),
          h('div', h('h3.ia-sub', h('span', 'Status today'), h('small', 'From the project overview of the record')),
            rowsSt.length ? h('dl.dl.ia-r-dl', rowsSt.flatMap(([k, v, s, isLive]) => [h('dt', k), h('dd', v || na(), isLive ? h('small.ia-r-live', 'worked out today') : null)])) : na())),
        { note: 'The contractual status, the next meeting and the points of the last weekly meeting, in the record’s own words.' });
    }

    /* ---------- the site as it stands ---------- */
    function site() {
      const pn = rec?.views?.pn?.parties?.vs || [];
      const assets = data.assets || {};
      const bySrc = src => Object.values(assets).find(a => a.src === src || a.original === src);
      const figs = pn.filter(b => b.type === 'figure' && b.action?.fn === 'zSel').map(b => ({ b, a: bySrc(b.src), zone: b.action.arg })).filter(x => x.a);
      if (!figs.length) return null;
      return section('The site as it stands',
        h('div.ia-r-plots', figs.map(({ b, a, zone }) => {
          const z = zones.find(x => x.id === zone);
          const ids = [a.area, ...areasOf(z ? 'zones:' + z.id : [])].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i);
          return h('figure.ia-r-plot',
            h('a.ia-r-plot-img', { href: areaHref(app, ids[0]), 'aria-label': `Enter ${areaName(ids[0])}` }, h('div.ratio.r-land', img(srcOf(a, 640), b.alt || a.title || '')), badge(a, { compact: true })),
            h('figcaption', h('span', b.caption.replace(/\s*Google Earth\s*↗\s*$/, '')), (b.links || []).filter(l => l.href).map(l => out(l.href, l.label.replace(/\s*↗\s*$/, ''))),
              places(app, ids, { label: 'In the world' })));
        })),
        { note: 'The three plots of the project, as photographed at the GCC site visit, each leading into its place in the world.' });
    }

    /* ---------- how the design consultant was appointed ---------- */
    function appointment() {
      return section('How the design consultant was appointed', h('div.ia-r-narr', { dataset: { narr: 'rp-stages' } }),
        h('p', h('a.more', { href: app.href('intel/procurement') }, 'Procurement register')),
        { note: 'The consultant tender GCC ran for AICHT, stage by stage, from the RFP record.' });
    }

    async function fillNarratives() {
      const fill = async (key, view, pick) => { const slot = root.querySelector(`[data-narr="${key}"]`); if (!slot) return; const n = await narrative(view, app, { pick }); slot.append(n); };
      await Promise.all([
        fill('hm-mom', 'hm', b => { const d = b.find(x => x.type === 'details' && /MOM-0\d/.test(x.summary || '')); return d ? d.blocks : []; }),
        fill('pn-site', 'pn', b => b.filter(x => x.type === 'text' && x.cls === 'nt' && /site visit/i.test(x.text || ''))),
        fill('rp-stages', 'rp', b => { const i = b.findIndex(x => x.type === 'heading' && /tender stages/i.test(x.text || '')); return i < 0 ? [] : b.slice(i + 1, i + 2); }),
      ]);
    }

    /* ---------- focus: #/intel/reports/<zone id | discipline id | party code> ---------- */
    if (id) {
      const zone = zones.find(z => z.id === id), d = disc.find(x => x.id === id);
      const sel = zone ? '#ia-r-zone-' + CSS.escape(id) : d ? '#ia-r-disc-' + CSS.escape(id) : '';
      const el = sel ? root.querySelector(sel) : null;
      if (el) { el.classList.add('is-focus'); setTimeout(() => scrollToEl(el), 80); app.openEntity(zone ? 'zones:' + id : 'disciplines:' + id); }
      else if (parties.some(p => p.code === id)) openParty(app, id);
    }
  },
};
