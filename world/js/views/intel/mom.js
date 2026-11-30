// Meetings (MOM): the weekly progress meetings as one line of stations, each with the actions it
// raised (open and closed) and the client items it recorded; the meeting opens below with its
// facts, its sources and the places its actions concern. Then what MOM-07 agreed and where it
// stands, the latest notes from the Operator (both from the workspace narrative of the overview),
// what AICHT and the Operator must give (client action items), and whether those inputs reached
// Studio Five (forwarding check).
//
// #/intel/mom/<MOM-0n> opens one meeting; #/intel/mom/<client item or forwarding id> finds its row.
import { h, set } from '../../core/dom.js';
import { data } from '../../core/data.js';
import { pageHead, section, kpis, table, status, party, out, na, fmtDate, today, toDate, NOT_AVAILABLE } from './kit.js';
import { asOfLine, actionCmp, isLate, dueNode, caShown, caDone, caCmp, caDue, places, placeTally, scale, labelFilters, pressFilter, focusRow, jumps, titleParts, tickLine, areasOf, areaName, PRI } from './backlog.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// "7-1-1/2" -> 7-1-1, 7-1-2 ; "7-2-1…5" -> 7-2-1 … 7-2-5 ; "7-3.1-1" -> itself
function expandRef(ref) {
  const m = String(ref || '').trim().match(/^(.*-)(\d+)(?:\/(\d+)|…(\d+))?$/);
  if (!m) return [String(ref || '').trim()];
  const a = +m[2], b = +(m[3] || m[4] || m[2]);
  return b >= a && b - a < 12 ? Array.from({ length: b - a + 1 }, (_, i) => m[1] + (a + i)) : [m[1] + a];
}
const refTokens = s => String(s || '').match(/\d+-\d+(?:\.\d+)?-\d+/g) || [];

export default {
  id: 'mom', title: 'MOM', css: ['world/css/intel-c.css'],
  async render(root, { id, query = {} }, app) {
    const project = await data.project();
    const [meetings, actions, closed, client, fw] = await Promise.all(['meetings', 'actions', 'closedActions', 'clientActions', 'forwardingCheck'].map(c => data.collection(c)));
    const rec = await data.loadOptional('record');
    const now = today();
    const aById = new Map(actions.map(a => [a.id, a])), cById = new Map(closed.map(c => [c.id, c])), caById = new Map(client.map(c => [c.id, c]));

    /* ---------- meetings ---------- */
    const M = meetings.map((m, i) => {
      const acts = (m.actionIds || []).map(x => aById.get(x)).filter(Boolean).sort(actionCmp);
      const done = (m.actionIds || []).map(x => cById.get(x)).filter(Boolean);
      const cas = (m.clientActionIds || []).map(x => caById.get(x)).filter(Boolean);
      const d = m.meetingDateISO;
      const cited = d ? '' : ((m.emailCopyLabel || '').match(/\((\d{1,2} [A-Z][a-z]{2})\)/)?.[1] || cas.find(c => c.sourceDateText)?.sourceDateText || '');
      const rel = !d ? 'undated' : toDate(d) < now ? 'past' : +toDate(d) === +now ? 'today' : 'next';
      const dueHere = actions.filter(a => (a.dueText || '').includes(m.id) || (d && a.dueISO === d)).sort(actionCmp);
      return { m, i, acts, done, cas, cited, rel, dueHere, refs: [...acts.map(a => 'actions:' + a.id), ...done.map(c => 'closedActions:' + c.id), ...cas.map(c => 'clientActions:' + c.id), 'meetings:' + m.id] };
    });
    const held = M.filter(x => x.m.meetingDateISO && x.rel === 'past');
    const lastHeld = held[held.length - 1] || M.filter(x => x.rel !== 'next').pop() || M[0];
    const next = M.find(x => x.rel === 'today' || x.rel === 'next');
    const openFromMinutes = [...new Set(M.flatMap(x => x.acts.map(a => a.id)))].map(x => aById.get(x));
    const caOpen = client.filter(r => !caDone(r.status));
    const caOver = client.filter(r => caShown(r) === 'Overdue');

    // narrative of the workspace: meetings note (rf), the overview details (hm), client items (ca), forwarding (fw)
    const blocks = k => rec?.views?.[k]?.parties?.vs || [];
    const rfBlocks = blocks('rf'); const rfI = rfBlocks.findIndex(b => b.type === 'heading' && /meetings log/i.test(b.text));
    const meetNote = rfI >= 0 ? rfBlocks.slice(rfI + 1).find(b => b.type === 'text')?.text : '';
    const hmDetails = blocks('hm').filter(b => b.type === 'details');
    const opNotes = hmDetails.find(b => /latest from the operator/i.test(b.summary || ''));
    const statusTables = hmDetails.filter(b => /^MOM-\d+/.test(b.summary || '') && (b.blocks || []).some(x => x.type === 'table'));
    const caIntro = blocks('ca').find(b => b.type === 'text')?.text || '';
    const caFolder = blocks('ca').flatMap(b => b.links || []).find(l => /MOM/i.test(l.href || ''));
    const fwIntro = blocks('fw').find(b => b.type === 'text')?.text || '';

    /* ---------- head ---------- */
    const head = pageHead({ kicker: 'Meetings · MOM', title: 'Meetings',
      lead: 'The weekly progress meetings: when each was held, when its minutes were issued, what it raised and what is still open, and what the client side must give.',
      asOf: asOfLine(project) });
    const figs = kpis([
      { label: 'Meetings on record', value: meetings.length, note: meetNote ? meetNote.split('.')[0] : `${meetings.filter(m => m.issuedISO).length} with minutes issued` },
      { label: 'Open actions from the minutes', value: openFromMinutes.length, note: `${openFromMinutes.filter(isLate).length} overdue today`, href: app.href('intel/backlog') },
      { label: 'Client items open', value: caOpen.length, note: `${caOver.length} overdue · ${client.length - caOpen.length} delivered or decided`, tone: caOver.length ? 'alert' : null },
      { label: 'Next meeting', value: next ? fmtDate(next.m.meetingDateISO, 'short') : null, note: next ? `${next.m.id} · ${next.rel === 'today' ? 'today' : 'in ' + Math.round((toDate(next.m.meetingDateISO) - now) / 864e5) + ' days'} · ${next.m.status}` : NOT_AVAILABLE },
    ]);

    /* ---------- the line of meetings ---------- */
    const unit = (cls, title) => h('i', { class: cls, title });
    const stationEls = new Map();
    const line = h('ol.ic-mom-line', { 'aria-label': 'Meetings in order' }, M.map(x => {
      const m = x.m, d = m.meetingDateISO;
      const b = h('button.ic-mom-st', { type: 'button', class: 'is-' + x.rel + (m.issuedISO ? ' has-min' : ''), 'aria-pressed': 'false', onclick: () => select(m.id, { user: true }),
        'aria-label': `${m.id}, ${d ? 'held ' + fmtDate(d) : 'date not confirmed'}. ${m.focus}. ${x.acts.length} open actions, ${x.done.length} closed, ${x.cas.length} client items. Open this meeting` },
        h('span.ic-mom-no.num', m.id.replace(/^MOM-0?/, '').padStart(2, '0')),
        h('span.ic-mom-node', { 'aria-hidden': 'true' }),
        h('span.ic-mom-date', d ? fmtDate(d, 'short') : h('span.na', 'Date not confirmed'), x.rel === 'today' ? h('em', 'Today') : null),
        x.cited ? h('small.ic-mom-cited', `cited as ${x.cited}`) : null,
        h('span.ic-mom-min', m.issuedISO ? `Minutes issued ${fmtDate(m.issuedISO, 'short')}` : (x.rel === 'next' || x.rel === 'today') ? m.status : 'Minutes not on record'),
        h('span.ic-mom-focus', m.focus),
        h('span.ic-mom-units', { 'aria-hidden': 'true' },
          x.acts.map(a => unit(isLate(a) ? 'u-late' : 'u-open', `${a.id} · ${isLate(a) ? 'overdue' : a.status}`)),
          x.done.map(c => unit(c.status === 'Done' ? 'u-done' : 'u-canc', `${c.id} · ${c.status}`))),
        x.cas.length ? h('span.ic-mom-units.ic-mom-units--ca', { 'aria-hidden': 'true' }, x.cas.map(c => unit(caDone(c.status) ? 'u-cdone' : caShown(c) === 'Overdue' ? 'u-clate' : 'u-copen', `${c.source} · ${caShown(c)}`))) : null,
        h('span.ic-mom-n', x.acts.length + x.done.length ? `${x.acts.length} open · ${x.done.length} closed` : 'No action on record', x.cas.length ? h('small', `${x.cas.length} client ${x.cas.length === 1 ? 'item' : 'items'}`) : null));
      stationEls.set(m.id, b);
      return h('li', b);
    }));
    const legend = h('div.ic-mom-leg', { 'aria-hidden': 'true' },
      h('span', h('i.u-late'), 'Action overdue'), h('span', h('i.u-open'), 'Action open'), h('span', h('i.u-done'), 'Closed'), h('span', h('i.u-canc'), 'Cancelled'),
      h('span', h('i.u-clate'), 'Client item overdue'), h('span', h('i.u-copen'), 'Client item open'), h('span', h('i.u-cdone'), 'Delivered or decided'));

    /* ---------- one meeting ---------- */
    const detailEl = h('div.ic-mom-detail', { 'aria-live': 'polite' });
    function detail(x) {
      const m = x.m, d = m.meetingDateISO, k = M.indexOf(x), prev = M[k - 1], nxt = M[k + 1];
      const srcLinks = [out(m.issueEmailLink, 'Minutes (issue email)'), out(m.emailCopyLink, m.emailCopyLabel || 'Email copy')].filter(Boolean);
      const facts = h('dl.dl.ic-mom-facts',
        h('dt', 'Held'), h('dd', d ? fmtDate(d, 'long') : [na('Not confirmed by an email'), x.cited ? h('small.ic-sub', `Cited as ${x.cited} in the record`) : null]),
        h('dt', 'Minutes issued'), h('dd', m.issuedISO ? fmtDate(m.issuedISO, 'long') : na(m.linkNote || (x.rel === 'past' || x.rel === 'undated' ? 'Not on record' : NOT_AVAILABLE))),
        h('dt', 'Status'), h('dd', status(m.status)),
        h('dt', 'Main topics'), h('dd', m.focus || na()),
        h('dt', 'Sources'), h('dd', srcLinks.length ? h('span.ic-links', srcLinks) : na(m.linkNote || 'No source email on record')));
      const actsList = x.acts.length + x.done.length ? h('ol.ic-ck-list',
        x.acts.map(a => { const t = titleParts(a.shortTitle, a.task); return tickLine({ ref: 'actions:' + a.id, id: a.id, tag: party(a.partyCode), ...t, detail: t.detail, due: dueNode(a), statusText: a.status, late: isLate(a), places: places('actions:' + a.id, app) }, app); }),
        x.done.map(c => { const t = titleParts(c.shortTitle, c.summary); return tickLine({ ref: 'closedActions:' + c.id, id: c.id, ...t, due: h('span.ic-due.ic-due--ev', c.evidence || ''), statusText: c.status, done: true, places: places('closedActions:' + c.id, app) }, app); }))
        : h('p.ic-empty', 'No action in the register points at this meeting.');
      const caList = x.cas.length ? h('ol.ic-ck-list', [...x.cas].sort(caCmp).map(r => tickLine({ ref: 'clientActions:' + r.id, id: r.owner, title: r.item, detail: r.evidence, due: caDue(r), statusText: caShown(r), done: caDone(r.status), late: caShown(r) === 'Overdue', places: places('clientActions:' + r.id, app) }, app))) : null;
      const dueList = x.dueHere.length ? h('ol.ic-ck-list', x.dueHere.map(a => { const t = titleParts(a.shortTitle, a.task); return tickLine({ ref: 'actions:' + a.id, id: a.id, tag: party(a.partyCode), ...t, due: dueNode(a), statusText: a.status, late: isLate(a) }, app); })) : null;
      return [
        h('header.ic-mom-dh',
          h('div', h('span.kicker', `Meeting ${k + 1} of ${M.length}`), h('h3.ic-mom-dt', h('span.num', m.id), ' ', h('span.ic-mom-dtf', m.focus))),
          h('div.ic-mom-nav',
            h('button.btn.btn--sm.btn--quiet', { type: 'button', disabled: !prev, 'aria-label': prev ? `Previous meeting, ${prev.m.id}` : 'No previous meeting', onclick: () => prev && select(prev.m.id, { user: true }) }, '←', prev ? prev.m.id : ''),
            h('button.btn.btn--sm.btn--quiet', { type: 'button', disabled: !nxt, 'aria-label': nxt ? `Next meeting, ${nxt.m.id}` : 'No later meeting', onclick: () => nxt && select(nxt.m.id, { user: true }) }, nxt ? nxt.m.id : '', '→'),
            h('button.btn.btn--sm', { type: 'button', onclick: () => app.openEntity('meetings:' + m.id) }, 'Record and connections'))),
        h('div.ic-mom-dbody',
          h('div.ic-mom-dside', facts, placeTally(x.refs, app, { title: 'Places its records concern' }) || h('p.small', 'No place of the world is linked to this meeting’s records yet.')),
          h('div.ic-mom-dmain',
            h('h4.ic-ck-h', 'Actions raised', h('span', `${x.acts.length} open · ${x.done.length} closed`)), actsList,
            caList ? [h('h4.ic-ck-h', 'Client action items recorded', h('span', `${x.cas.filter(c => !caDone(c.status)).length} open · ${x.cas.filter(c => caDone(c.status)).length} done`)), caList] : null,
            dueList ? [h('h4.ic-ck-h', 'Due at this meeting', h('span', String(x.dueHere.length))), h('p.small.ic-ck-hn', 'Open actions whose due date is the meeting day, or whose due text names this meeting.'), dueList] : null)),
      ];
    }
    function select(mid, { user = false } = {}) {
      const x = M.find(y => y.m.id === mid) || lastHeld;
      stationEls.forEach((b, k) => b.setAttribute('aria-pressed', String(k === x.m.id)));
      set(detailEl, detail(x));
      if (user) {
        history.replaceState(null, '', app.href('intel/mom/' + x.m.id));
        const st = stationEls.get(x.m.id); st?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce() ? 'auto' : 'smooth' });
        const top = detailEl.getBoundingClientRect().top;
        if (top < 80 || top > innerHeight * 0.7) detailEl.scrollIntoView({ block: 'start', behavior: reduce() ? 'auto' : 'smooth' });
      }
    }

    /* ---------- what MOM-07 agreed and where it stands (workspace overview) ---------- */
    const allActs = [...actions.map(a => ({ ref: 'actions:' + a.id, id: a.id, rec: a })), ...closed.map(c => ({ ref: 'closedActions:' + c.id, id: c.id, rec: c }))];
    const statusSecs = statusTables.map(dt => {
      const t = dt.blocks.find(b => b.type === 'table'); const note = dt.blocks.find(b => b.type === 'text')?.text;
      const mid = dt.summary.match(/^MOM-\d+/)[0];
      const rows = t.rows.map(r => {
        const [ref, item, by, st] = r.map(c => (c && typeof c === 'object' ? c.text : c) || '');
        const toks = expandRef(ref);
        const linked = allActs.filter(a => refTokens(a.rec.ref).some(tk => toks.includes(tk)));
        return { ref, item, by, st, linked };
      });
      return section(dt.summary, h('div.reg-scroll.ic-agreed', h('table.reg',
        h('thead', h('tr', ['Ref', 'Item', 'By', 'Where it stands', 'In the register'].map((x, i) => h('th', { class: i === 4 ? 'ic-col-links' : null }, x)))),
        h('tbody', rows.map(r => h('tr', h('td', h('span.id', r.ref)), h('td', r.item), h('td.ic-nw', r.by), h('td', status(r.st)),
          h('td.ic-col-links', r.linked.length ? h('span.ic-refs', r.linked.map(a => h('button.ic-ref', { type: 'button', class: a.ref.startsWith('closed') ? 'is-closed' : isLate(a.rec) ? 'is-late' : '', onclick: () => app.openEntity(a.ref), 'aria-label': `Open ${a.id}` }, a.id))) : h('span.small', '—'))))))),
        note ? h('p.small.ic-note', note) : null,
        { id: 'ic-mom-agreed', note: `As the workspace overview states it. The last column finds the actions whose reference carries the same item number; select one to open it. ${stationEls.has(mid) ? '' : ''}` });
    });

    /* ---------- latest from the Operator (workspace overview) ---------- */
    let opSec = null;
    if (opNotes) {
      const entries = []; let cur = null;
      for (const b of opNotes.blocks || []) {
        if (b.type === 'heading') { cur = { date: b.label || '', title: b.text, items: [] }; entries.push(cur); }
        else if (b.type === 'list' && cur) cur.items.push(...(b.items || []).map(i => (typeof i === 'string' ? i : i.text)));
        else if (b.type === 'text' && cur) cur.items.push(b.text);
      }
      const rfis = await data.collection('rfis');
      opSec = section('Latest from the Operator', h('div.ic-op', entries.map(e => {
        const tok = (e.title.match(/RFI-\d+/) || [])[0];
        const hits = tok ? rfis.filter(r => r.id.endsWith(tok)) : [];
        const rfiRef = hits.length === 1 ? 'rfis:' + hits[0].id : null;
        return h('article.ic-op-e',
          h('div.ic-op-date', e.date ? h('b.num', e.date) : na('Date not stated')),
          h('div.ic-op-body', h('h4.ic-op-t', e.title),
            h('ul.bullets', e.items.map(t => h('li', t))),
            rfiRef ? h('p.ic-op-links', h('button.ic-ref', { type: 'button', onclick: () => app.openEntity(rfiRef) }, hits[0].no || hits[0].id), places(rfiRef, app)) : null));
      })), { id: 'ic-mom-op', note: 'What the Operator asked for, as the workspace overview records it. Dates are day and month as written there.' });
    }

    /* ---------- client action items ---------- */
    const CA_STATES = [['Overdue', 'alert'], ['Open', 'next'], ['Partly', 'now'], ['Waiting', 'wait'], ['Delivered or decided', 'done']];
    const caCount = s => (s === 'Delivered or decided' ? client.filter(r => caDone(r.status)).length : client.filter(r => caShown(r) === s).length);
    const caRows = [...client].map((r, i) => ({ r, i })).sort((a, b) => caCmp(a.r, b.r) || a.i - b.i).map(x => x.r);
    const caTable = labelFilters(table({
      app, refOf: r => 'clientActions:' + r.id, search: 'Search items, owners, evidence',
      columns: [
        { key: 'source', label: 'Source', cls: 'ic-col-key', render: r => h('span.ic-key', h('span.id', r.source), r.sourceDateText ? h('span.ic-pri', r.sourceDateText) : null), sort: r => (r.meetingId || 'Z') + r.id },
        { key: 'item', label: 'What the client gives', cls: 'ic-col-act', render: r => h('span.ic-act', h('b', r.item), places('clientActions:' + r.id, app)), text: r => `${r.item} ${areasOf('clientActions:' + r.id).map(areaName).join(' ')}` },
        { key: 'owner', label: 'Owner', render: r => h('span.ic-who', r.owner) },
        { key: 'due', label: 'Due', cls: 'ic-col-due', render: r => caDue(r), sort: r => r.dueISO || '9999' },
        { key: 'status', label: 'Status', cls: 'ic-col-st', render: r => status(caShown(r)), text: r => caShown(r), sort: r => ({ Overdue: 0, Open: 1, Partly: 2, Waiting: 3 }[caShown(r)] ?? 5) },
        { key: 'evidence', label: 'Evidence or position', cls: 'ic-col-src', render: r => (r.evidence ? h('span.ic-src', r.evidence) : null) },
      ],
      rows: caRows,
      filters: [
        { key: 'st', label: 'Status', options: CA_STATES.map(([s]) => [s, s]), test: (r, v) => (v === 'Delivered or decided' ? caDone(r.status) : caShown(r) === v) },
        { key: 'own', label: 'Owner', options: [['AICHT', 'AICHT'], ['Operator', 'Operator'], ['GCC', 'GCC']], test: (r, v) => (r.owner || '').includes(v) },
      ],
      empty: 'No client item matches these filters.',
    }));
    caTable.classList.add('ic-stack', 'ic-stack--ca');
    const caScale = scale(CA_STATES.map(([s, tone]) => ({ key: s, label: s, value: caCount(s), tone })), { label: 'Client items by status', onPick: i => { pressFilter(caTable, 'Status', i.key); caTable.scrollIntoView({ block: 'start', behavior: reduce() ? 'auto' : 'smooth' }); } });
    const caSec = section('What AICHT and the Operator must give', caIntro ? h('p.ic-note', caIntro) : null, caScale, caTable,
      caFolder ? h('p.small', 'Meeting minutes: ', out(caFolder.href, 'Folder on SharePoint')) : null,
      { id: 'ic-mom-ca', note: 'Client action items from the minutes. “Overdue” is worked out today: an Open item past its due date.' });

    /* ---------- forwarding check ---------- */
    const FW_STATES = [['Not yet sent', 'next'], ['Partly', 'now'], ['Reached SF', 'done'], ['Not for SF', 'mute']];
    const fwRows = [...fw].sort((a, b) => ((b.status === 'Not yet sent') - (a.status === 'Not yet sent')) || String(b.dateISO || '').localeCompare(String(a.dateISO || '')));
    const fwTable = labelFilters(table({
      app, refOf: r => 'forwardingCheck:' + r.id, search: 'Search inputs and notes',
      columns: [
        { key: 'dateISO', label: 'Received', cls: 'ic-col-key', render: r => h('span.ic-key', h('span.id', r.dateISO ? fmtDate(r.dateISO, 'short') : '—'), h('span.ic-pri', r.dateISO ? r.dateISO.slice(0, 4) : '')), sort: r => r.dateISO || '' },
        { key: 'item', label: 'What it is', cls: 'ic-col-act', render: r => h('span.ic-act', h('b', r.item), places('forwardingCheck:' + r.id, app)), text: r => r.item },
        { key: 'from', label: 'From', render: r => h('span.ic-who', party(r.fromCode)), text: r => party(r.fromCode) },
        { key: 'status', label: 'Sent to Studio Five?', cls: 'ic-col-st', render: r => status(r.status), sort: r => FW_STATES.findIndex(([s]) => s === r.status) },
        { key: 'note', label: 'Note', cls: 'ic-col-src', render: r => h('span.ic-src', r.note || '', out(r.link, 'Source email')), text: r => r.note },
      ],
      rows: fwRows,
      filters: [
        { key: 'st', label: 'Sent to SF', options: FW_STATES.map(([s]) => [s, s]), test: (r, v) => r.status === v },
        { key: 'from', label: 'From', options: [['A', 'AICHT'], ['O', 'Operator (Jaz)']], test: (r, v) => r.fromCode === v },
      ],
      empty: 'No input matches these filters.',
    }));
    fwTable.classList.add('ic-stack', 'ic-stack--fw');
    const fwScale = scale(FW_STATES.map(([s, tone]) => ({ key: s, label: s, value: fw.filter(r => r.status === s).length, tone })), { label: 'Client inputs by forwarding status', onPick: i => { pressFilter(fwTable, 'Sent to SF', i.key); fwTable.scrollIntoView({ block: 'start', behavior: reduce() ? 'auto' : 'smooth' }); } });
    const fwSec = section('Did the client’s inputs reach Studio Five?', fwIntro ? h('p.ic-note', fwIntro) : null, fwScale, fwTable,
      { id: 'ic-mom-fw', note: '“Not yet sent” first, then newest first, as the workspace orders them.' });

    /* ---------- page ---------- */
    root.append(h('div.ic.ic-mom', head, figs,
      jumps([['The meetings', 'ic-mom-line'], ...(statusSecs.length ? [['What MOM-07 agreed', 'ic-mom-agreed']] : []), ...(opSec ? [['From the Operator', 'ic-mom-op']] : []), ['Client items', 'ic-mom-ca'], ['Forwarding check', 'ic-mom-fw']]),
      section('The meetings', h('div.ic-mom-scroll', line), legend, detailEl, { id: 'ic-mom-line', note: meetNote || 'Select a meeting to open it.' }),
      statusSecs, opSec, caSec, fwSec));

    /* ---------- focus ---------- */
    const mid = id && M.find(x => x.m.id.toLowerCase() === String(id).toLowerCase())?.m.id;
    select(mid || lastHeld.m.id);
    if (mid) requestAnimationFrame(() => { stationEls.get(mid)?.scrollIntoView({ block: 'nearest', inline: 'center' }); document.getElementById('ic-mom-line')?.scrollIntoView({ block: 'start' }); });
    else if (id) {
      const ref = ['clientActions', 'forwardingCheck'].map(c => `${c}:${id}`).find(r => data.entity(r));
      if (ref) focusRow(root, ref, app); else app.toast(`${id} is not in the meetings record`);
    }
  },
};
