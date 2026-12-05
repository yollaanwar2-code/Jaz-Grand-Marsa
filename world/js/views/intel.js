// Project Intelligence: the control room of the project, in the same architectural language as
// the rest of the world. This file is the frame (index, navigation between registers, routing);
// each register is a module in ./intel/<id>.js with the contract:
//
//   export default {
//     id: 'programme', title: 'Programme', kicker: 'Schedule',
//     async render(root, { id, query }, app) { … return optional cleanup function }
//   }
//
// `id` (optional) is the third path segment: #/intel/rfi/JGM-SF-RFI-004 focuses one record.
import { h, loadCss, set } from '../core/dom.js';
import { data } from '../core/data.js';

/** The registers, in reading order. `file` defaults to the id. */
export const MODULES = [
  { group: 'Time', id: 'programme', title: 'Programme', hint: 'Phases, Gantt, milestones, both schedules' },
  { group: 'Time', id: 'lookahead', title: 'Look-ahead', hint: 'The coming working days' },
  { group: 'Money', id: 'cost', title: 'Cost', hint: 'Estimate by package, MEP comparison, cash flow' },
  { group: 'Money', id: 'procurement', title: 'Procurement', hint: 'Tender TP01, BOQ, consultant tender' },
  { group: 'Design', id: 'design', title: 'Design management', hint: 'Disciplines, stages, design status' },
  { group: 'Design', id: 'submittals', title: 'Submittals', hint: 'Register and review status' },
  { group: 'Design', id: 'rfi', title: 'RFI', hint: 'Requests for information' },
  { group: 'Design', id: 'documents', title: 'Document control', hint: 'Library, transmittals, registers' },
  { group: 'Meetings', id: 'mom', title: 'MOM', hint: 'Meetings, actions, client inputs' },
  { group: 'Meetings', id: 'backlog', title: 'Backlog', hint: 'Every open and closed action' },
  { group: 'Meetings', id: 'checklists', title: 'Checklists', hint: 'What each party owes' },
  { group: 'Control', id: 'risks', title: 'Risks & issues', hint: 'Register, mitigation, issues log' },
  { group: 'Control', id: 'decisions', title: 'Decisions', hint: 'Decision log and what awaits decision' },
  { group: 'Control', id: 'reports', title: 'Reporting', hint: 'Status at a glance, by party and by zone' },
];

export default {
  id: 'intel', title: r => (MODULES.find(m => m.id === r?.params?.module)?.title || 'Project Intelligence'),
  css: ['world/css/intel.css'], theme: 'light', immersive: false,
  async mount(root, route, app) {
    let cleanup = null, current = null;
    const nav = h('nav.ix-nav', { 'aria-label': 'Registers' });
    const body = h('div.ix-body');
    root.append(h('div.ix', nav, body));
    await data.project().catch(() => null);

    const drawNav = active => set(nav, 
      h('a.ix-nav-home', { href: app.href('intel'), 'aria-current': active ? null : 'page' }, 'Intelligence'),
      ...[...new Set(MODULES.map(m => m.group))].map(g => h('div.ix-nav-group', h('span.kicker', g),
        MODULES.filter(m => m.group === g).map(m => h('a', { href: app.href('intel/' + m.id), 'aria-current': m.id === active ? 'page' : null }, m.title)))));

    async function show({ params, query }) {
      const mod = MODULES.find(m => m.id === params.module);
      const key = (mod?.id || 'index') + '/' + (params.id || '');
      try { cleanup?.(); } catch (e) { console.error(e); } cleanup = null;
      drawNav(mod?.id);
      root.querySelector('.ix')?.classList.toggle('ix--home', !mod);
      body.replaceChildren();
      body.className = 'ix-body ix-body--' + (mod?.id || 'index');
      app.setCrumbs(mod ? [{ label: 'Project Intelligence', href: app.href('intel') }, { label: mod.title }] : [{ label: 'Project Intelligence' }]);
      current = key;
      try {
        const m = (await import(`./intel/${mod ? (mod.file || mod.id) : 'index'}.js`)).default;
        if (current !== key) return;
        if (m.css) await Promise.all(m.css.map(loadCss));
        cleanup = (await m.render(body, { id: params.id, query }, app)) || null;
      } catch (e) {
        console.error('[intel]', key, e);
        set(body, h('section.page-msg', h('span.kicker', 'Register not available'), h('h1', mod?.title || 'Project Intelligence'),
          h('p', 'This register could not be opened. The other registers and the document workspace are unaffected.'),
          h('a.btn', { href: 'workspace.html' }, 'Open the document workspace')));
      }
      if (!params.id) scrollTo(0, 0);
    }
    await show(route);
    return { update: show, unmount() { try { cleanup?.(); } catch (e) { /* ignore */ } } };
  },
};
