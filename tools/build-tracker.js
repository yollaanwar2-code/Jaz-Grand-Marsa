// Builds world/data/tracker.json from TASK-TRACKER.md, the one source of the task list.
//   node tools/build-tracker.js           write world/data/tracker.json
//   node tools/build-tracker.js --check   exit 1 if the file on disk does not match the markdown
//
// Refuses to write when: the tracker's legend does not name the six statuses; a row has a status
// outside those six; an ID is not like "AB-12" or "A-12" or is used twice; a row's cells do not match its
// table's header; a table row sits outside a "## N ·" section; a gap item is not numbered in order; a
// decision is not a bold title line; a "depends on" ID is not a task in the file; a task is Completed
// with no evidence, or with a placeholder for evidence (a dash, "n/a", "tbc").
// The tracker's own rule: a task is Completed only when it has been implemented and tested, with
// the evidence written in the file.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'TASK-TRACKER.md');
const OUT = path.join(ROOT, 'world/data/tracker.json');

const STATUSES = ['Not Started', 'In Progress', 'Under Review', 'Testing', 'Completed', 'Blocked'];
const PLACEHOLDER = /^(n\/a|none|tbc|tbd|todo|[-–—]+)$/i;
const COLUMN = {
  id: 'id', task: 'title', resource: 'title', item: 'title', access: 'access', priority: 'priority',
  'depends on': 'depends', status: 'status', 'evidence / remaining': 'evidence',
};

const errors = [];
const bad = (line, msg) => errors.push(`TASK-TRACKER.md:${line}: ${msg}`);
const plain = s => String(s).replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
const slugify = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function parse(text) {
  const lines = text.split('\n');
  const legend = lines.find(l => l.startsWith('Statuses:')) || '';
  for (const s of STATUSES) if (!legend.includes(s)) bad(1, `the legend does not name the status "${s}"`);

  const upd = lines.map(l => l.match(/^Updated (.+?) ·/)).find(Boolean);
  const updated = upd ? upd[1] : null;
  if (!updated) bad(3, 'no "Updated <date> ·" line');

  const sections = [];
  const seen = new Map();
  let sec = null, header = null, sepPending = false;

  lines.forEach((raw, i) => {
    const ln = i + 1;
    const line = raw.trimEnd();

    const h2 = line.match(/^## (\d+) · (.+)$/);
    if (h2) {
      let title = h2[2], ref = '';
      const m = title.match(/^(.*?)\s*\((directive[^)]*)\)\s*$/);
      if (m) { title = m[1]; ref = m[2]; }
      sec = { n: Number(h2[1]), title: plain(title), ref: plain(ref), rows: [], gaps: [], decisions: [] };
      sections.push(sec);
      header = null; sepPending = false;
      return;
    }
    if (!sec) {
      if (line.startsWith('|')) bad(ln, 'table row before the first "## N ·" section');
      return;
    }

    if (line.startsWith('|')) {
      const cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      if (!header) {
        header = cells.map(c => c.toLowerCase());
        header.forEach(c => { if (!COLUMN[c]) bad(ln, `unknown column "${c}"`); });
        sepPending = true;
        return;
      }
      if (sepPending) { sepPending = false; return; }
      if (cells.length !== header.length) { bad(ln, `row has ${cells.length} cells, the header has ${header.length}`); return; }

      const row = {};
      header.forEach((c, j) => { if (COLUMN[c]) row[COLUMN[c]] = plain(cells[j]); });
      if (!/^[A-Z]{1,2}-\d{2}$/.test(row.id || '')) bad(ln, `bad ID "${row.id || ''}"`);
      else if (seen.has(row.id)) bad(ln, `ID ${row.id} is also on line ${seen.get(row.id)}`);
      else seen.set(row.id, ln);
      if (!STATUSES.includes(row.status)) bad(ln, `${row.id}: status "${row.status}" is not one of the six`);
      if (!row.title) bad(ln, `${row.id}: no task text`);
      if (row.status === 'Completed' && (!row.evidence || PLACEHOLDER.test(row.evidence))) bad(ln, `${row.id}: Completed with no evidence`);
      sec.rows.push(row);
      return;
    }
    header = null; sepPending = false;

    const g = line.match(/^(\d+)\. (.+)$/);
    if (g && /gap/i.test(sec.title)) {
      if (Number(g[1]) !== sec.gaps.length + 1) bad(ln, `gap ${g[1]} is out of order`);
      sec.gaps.push({ n: Number(g[1]), text: plain(g[2]) });
      return;
    }
    if (/decision/i.test(sec.title) && line.startsWith('- ')) {
      const d = line.match(/^- \*\*(.+?)\*\*\s*(.*)$/);
      if (d) sec.decisions.push({ title: plain(d[1]), text: plain(d[2]) });
      else bad(ln, 'a decision must start with a bold title: "- **Title** text"');
    }
  });

  for (const s of sections) for (const r of s.rows) {
    for (const id of (r.depends || '').match(/\b[A-Z]{1,2}-\d{2}\b/g) || []) {
      if (!seen.has(id)) bad(seen.get(r.id) || 1, `${r.id}: depends on ${id}, which is not a task in this file`);
    }
  }

  return { updated, sections };
}

function build(parsed) {
  const counts = Object.fromEntries(STATUSES.map(s => [s, 0]));
  let total = 0;
  for (const s of parsed.sections) for (const r of s.rows) {
    if (STATUSES.includes(r.status)) counts[r.status]++;
    total++;
  }
  return {
    source: 'TASK-TRACKER.md',
    updated: parsed.updated,
    statuses: STATUSES,
    total,
    counts,
    sections: parsed.sections.map(s => ({
      n: s.n, title: s.title, slug: slugify(s.title), ref: s.ref,
      rows: s.rows, gaps: s.gaps, decisions: s.decisions,
    })),
  };
}

// The tracker's CSS keeps its own copy of the site's colour tokens. Each token it declares must exist in
// world/css/world.css with the same value, so the two copies cannot drift apart without the build failing.
function paletteOf(file) {
  const css = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const out = new Map();
  for (const m of css.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    if (!out.has(m[1])) out.set(m[1], m[2].toUpperCase());
  }
  return out;
}
function checkPalette() {
  const site = paletteOf('world/css/world.css');
  for (const [name, value] of paletteOf('world/css/tracker.css')) {
    if (!site.has(name)) errors.push(`world/css/tracker.css: --${name} is not a token in world/css/world.css`);
    else if (site.get(name) !== value) {
      errors.push(`world/css/tracker.css: --${name} is ${value}, but world/css/world.css has ${site.get(name)}`);
    }
  }
}

const check = process.argv.includes('--check');
const parsed = parse(fs.readFileSync(SRC, 'utf8'));
if (!parsed.sections.length) bad(1, 'no "## N · Title" sections found');
checkPalette();
if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} problem(s). ${path.relative(ROOT, OUT)} was not written.`);
  process.exit(1);
}

const data = build(parsed);
const json = JSON.stringify(data, null, 2) + '\n';

if (check) {
  const disk = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (disk !== json) {
    console.error(`${path.relative(ROOT, OUT)} is out of date. Run: node tools/build-tracker.js`);
    process.exit(1);
  }
  console.log(`OK: ${data.total} tasks in ${data.sections.length} sections; the tracker data matches TASK-TRACKER.md`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, json);
console.log(`Wrote ${path.relative(ROOT, OUT)}: ${data.total} tasks in ${data.sections.length} sections`);
