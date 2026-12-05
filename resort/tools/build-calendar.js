// Build resort/data/calendar.json from the project data in ../workspace.html.
// Run from the repo root:  node resort/tools/build-calendar.js
const fs = require('fs');
const html = fs.readFileSync('workspace.html', 'utf8');

function grab(name) {
  const start = html.indexOf(`const ${name}=`);
  if (start < 0) throw new Error(`${name} not found`);
  // find the end of the statement: matching bracket depth back to 0 followed by ';'
  let i = html.indexOf('=', start) + 1, depth = 0, inStr = null, esc = false;
  for (; i < html.length; i++) {
    const c = html[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  return Function(`return (${html.slice(html.indexOf('=', start) + 1, i)})`)();
}

const D = grab('D');        // [id, party, task, ref, dueISO, dueText, status, prio, owner, waiting]
const P = grab('P');
const GPH = grab('GPH');

const events = [];
const add = e => events.push(e);

// Programme stages (GCC master schedule and Studio Five programme)
for (const [who, label] of [['gcc', 'GCC master schedule'], ['sf', 'Studio Five programme']]) {
  for (const [name, start, end, ref] of GPH[who]) {
    add({ type: 'stage', source: label, title: name, start, end, ref });
    add({ type: 'milestone', source: label, date: start, title: `${name} starts`, ref });
    add({ type: 'milestone', source: label, date: end, title: `${name} ends`, ref });
  }
}

// Open actions with a due date
for (const r of D) {
  const [id, p, task, ref, due, dueText, status, prio, owner, waiting] = r;
  if (!due) continue;
  add({ type: 'action', date: due, id: id.replace('*', ''), title: task, ref, status, prio,
        party: P[p] ? P[p].n : p, owner, waiting: waiting && waiting !== '—' ? waiting : '' });
}

// Meetings and key dated items known from the project record
const fixed = [
  ['2026-09-02', 'meeting', 'RFP issued', 'RFP'],
  ['2026-10-18', 'milestone', 'Commencement', 'Contract'],
  ['2026-11-23', 'meeting', 'MOM-07 coordination meeting', 'GCC-AICHT-JGM-MOM-07'],
  ['2026-11-27', 'milestone', 'Operator answers RFI-004 (rooftop bar)', 'JGM-RFI-004'],
  ['2026-11-29', 'meeting', 'Operator meeting: rooftop bar and staff accommodation (no minutes issued)', 'GCC emails of 29 Nov'],
  ['2026-11-29', 'milestone', 'GCC formal reply to RFI-004 (rooftop bar), Rev 00 issued for review', 'GCC-JGM-SF-RFI-004-REPLY'],
  ['2026-11-29', 'milestone', 'GCC staff accommodation clarifications to Studio Five', 'Email: Staff Accommodation Clarifications'],
  ['2026-11-29', 'milestone', 'Existing connecting rooms sent to Studio Five (24, ground floor only)', 'MOM-07 7-3.1-2'],
  ['2026-11-29', 'milestone', 'GCC comments on the revised baseline programme; resubmission requested', 'SF-JGM-PLN-001'],
  ['2026-11-29', 'milestone', 'Contract draft rev001 sent to AICHT for approval', 'JAZ-AICHT-SF-Contract rev001'],
  ['2026-11-29', 'milestone', 'HVAC feasibility studies and staff BODR Rev 01 received from Studio Five', 'MOM-06 6-3.1-1 / 6-4-3'],
  ['2026-11-30', 'meeting', 'MOM-08 coordination meeting, 12:00', 'GCC-AICHT-JGM-MOM-08'],
  ['2026-11-30', 'milestone', 'Rooftop bar proposal due from Studio Five', 'MOM-07 7-3.3-1'],
  ['2027-01-31', 'milestone', 'All design stages complete (Owner target, MOM-07)', 'MOM-07 7-1-1'],
];
for (const [date, type, title, ref] of fixed) add({ type, date, title, ref, source: 'Project record' });

events.sort((a, b) => (a.date || a.start).localeCompare(b.date || b.start));
const out = { generated: new Date().toISOString().slice(0, 10), events };
fs.writeFileSync('resort/data/calendar.json', JSON.stringify(out, null, 1));
console.log(`calendar.json: ${events.length} events`);
