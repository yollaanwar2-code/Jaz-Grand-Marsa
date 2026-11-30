// End-to-end QA of the project world (Playwright, Chromium):
//   node tools/serve.js &            (or any static server on the repo root)
//   node tools/qa-world.cjs [baseUrl=http://127.0.0.1:8765] [outDir=./qa-out] [--quick] [--only=routes|scenes]
//
// Checks, on desktop (1440x900) and phone (390x844):
//  - every route of the app (static list + every room type/tab, technical system, drawing, design section,
//    journey chapter, intelligence register) renders without console errors, page errors or failed requests
//  - every place (scene) and every one of its views loads its image, shows its provenance badge, and has
//    no visible error panel; nav hotspots are clicked and must arrive at their target place
//  - no "undefined", "null", "NaN" or "[object Object]" leaks into visible text
//  - no horizontal page overflow on the phone
// Writes a screenshot per route/view and qa-report.json; exits 1 if any check fails.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const flags = args.filter(a => a.startsWith('--'));
const pos = args.filter(a => !a.startsWith('--'));
const BASE = (pos[0] || 'http://127.0.0.1:8765').replace(/\/$/, '');
const OUT = path.resolve(pos[1] || 'qa-out');
const QUICK = flags.includes('--quick');
const ONLY = (flags.find(f => f.startsWith('--only=')) || '').slice(7);
fs.mkdirSync(OUT, { recursive: true });
const ROOT = path.join(__dirname, '..');
const J = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return null; } };

const LEAK = /(^|[^\w-])(undefined|NaN|\[object Object\])([^\w-]|$)|(^|\s)null(\s|$)/;
const results = []; let failures = 0;
const fail = (where, msg) => { failures++; results.push({ where, ok: false, msg }); console.log('  FAIL', where, '-', msg); };
const pass = (where, extra) => results.push({ where, ok: true, ...extra });

function routes() {
  const r = ['', 'overview', 'map', 'map/zoneb', 'map/site', 'rooms', 'technical', 'drawings', 'design', 'journey', 'timeline', 'intel', 'graph', 'does-not-exist'];
  const areas = (J('world/data/areas.json') || {}).areas || [];
  for (const a of areas) r.push('area/' + a.id);
  const rooms = areas.find(a => a.id === 'rooms');
  for (const t of rooms?.roomTypes || []) for (const tab of ['', '/plan', '/details', '/design']) r.push(`rooms/${t.id}${tab}`);
  for (const s of (J('world/data/technical.json') || {}).systems || []) r.push('technical/' + s.id);
  for (const id of Object.keys((J('world/data/drawings.json') || {}).drawings || {})) r.push('drawings/' + id);
  for (const s of (J('world/data/design.json') || {}).sections || []) if (s.id) r.push('design/' + s.id);
  for (const c of (J('world/data/journey.json') || {}).chapters || []) r.push('journey/' + c.id);
  for (const m of ['programme', 'lookahead', 'cost', 'procurement', 'design', 'submittals', 'rfi', 'documents', 'mom', 'backlog', 'checklists', 'risks', 'decisions', 'reports']) r.push('intel/' + m);
  r.push('graph/' + encodeURIComponent('area:rooftop'), 'graph/' + encodeURIComponent('rfis:JGM-SF-RFI-004'), 'intel/rfi/JGM-SF-RFI-004', 'intel/mom/MOM-07');
  return [...new Set(r)];
}

async function watch(page, bucket) {
  page.on('console', m => { if (m.type() === 'error') bucket.push('console: ' + m.text().slice(0, 300)); });
  page.on('pageerror', e => bucket.push('pageerror: ' + e.message.slice(0, 300)));
  page.on('requestfailed', r => { if (!/fonts\.(googleapis|gstatic)/.test(r.url())) bucket.push('requestfailed: ' + r.url()); });
  page.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) bucket.push(`http ${r.status()}: ${r.url()}`); });
}
async function textLeaks(page) {
  return page.evaluate(src => {
    const re = new RegExp(src);
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { const t = n.textContent; if (!t.trim()) continue; const el = n.parentElement; if (!el || el.closest('script,style,noscript')) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue; if (re.test(t)) out.push(t.trim().slice(0, 80)); }
    return out.slice(0, 5);
  }, LEAK.source);
}
const slug = s => (s || 'home').replace(/[^a-z0-9]+/gi, '_').slice(0, 80);

(async () => {
  const browser = await chromium.launch();
  const profiles = (QUICK || ONLY === 'walks') ? [['desk', { viewport: { width: 1440, height: 900 } }]] : [['desk', { viewport: { width: 1440, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]];
  for (const [pname, opts] of profiles) {
    const ctx = await browser.newContext(opts);
    // ---------- routes ----------
    if (ONLY !== 'scenes' && ONLY !== 'walks') {
      console.log(`\n[${pname}] routes`);
      for (const r of routes()) {
        const page = await ctx.newPage(); const errs = []; await watch(page, errs);
        const where = `${pname} #/${r}`;
        try {
          await page.goto(`${BASE}/#/${r}`, { waitUntil: 'load' });
          await page.waitForFunction(() => !document.body.classList.contains('is-booting') && document.querySelector('#view')?.children.length > 0, null, { timeout: 15000 });
          await page.waitForTimeout(r.startsWith('journey') ? 2500 : 1300);
          const leaks = await textLeaks(page);
          const overflow = pname === 'phone' ? await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) : 0;
          const errPanel = await page.$('.page-msg h1');
          const errText = errPanel ? await errPanel.innerText() : '';
          await page.screenshot({ path: path.join(OUT, `${pname}-route-${slug(r)}.png`) });
          const bad = errs.filter(e => !/http 404: .*world\/data\/(tours|overview|journey|updates|map|technical|drawings|design)\.json/.test(e));
          if (bad.length) fail(where, bad.join(' | '));
          else if (leaks.length) fail(where, 'text leak: ' + leaks.join(' / '));
          else if (overflow > 2) fail(where, `horizontal overflow ${overflow}px`);
          else if (r !== 'does-not-exist' && /could not be opened|Something is missing/.test(errText)) fail(where, 'view error panel: ' + errText);
          else pass(where);
        } catch (e) { fail(where, 'exception: ' + e.message.split('\n')[0]); try { await page.screenshot({ path: path.join(OUT, `${pname}-route-${slug(r)}-ERR.png`) }); } catch (x) { /* ignore */ } }
        await page.close();
      }
    }
    // ---------- places ----------
    if (ONLY !== 'routes') {
      console.log(`\n[${pname}] places`);
      const idx = (J('world/data/scenes/index.json') || {}).scenes || {};
      const files = {}; for (const f of fs.readdirSync(path.join(ROOT, 'world/data/scenes')).filter(f => f.endsWith('.json') && f !== 'index.json')) for (const s of (J('world/data/scenes/' + f) || {}).scenes || []) files[s.id] = s;
      const page = await ctx.newPage(); const errs = []; await watch(page, errs);
      await page.goto(`${BASE}/#/map`); await page.waitForTimeout(1200);
      for (const id of Object.keys(idx)) {
        const sc = files[id]; if (!sc) { fail(`${pname} scene ${id}`, 'not found in scene files'); continue; }
        for (const v of (ONLY === 'walks' ? [] : QUICK ? sc.views.slice(0, 1) : sc.views)) {
          const where = `${pname} scene ${id} view ${v.id}`; errs.length = 0;
          try {
            await page.evaluate(([id, v]) => JGM.router.go('scene/' + id, { v }), [id, v.id]);
            await page.waitForFunction(([id, v]) => { const l = document.querySelector('.stage-layer.on:last-child'); return location.hash.includes(id) && l && document.querySelector('.stage')?.dataset.state; }, [id, v.id], { timeout: 20000 });
            await page.waitForTimeout(1400);
            const st = await page.evaluate(() => ({ err: document.querySelector('.stage-error')?.innerText || '', prov: document.querySelector('.stage-prov .prov')?.innerText || '', hs: document.querySelectorAll('.hs').length, title: document.querySelector('.stage-head h1')?.innerText || '' }));
            const leaks = await textLeaks(page);
            if (!(pname === 'phone' && QUICK)) await page.screenshot({ path: path.join(OUT, `${pname}-scene-${slug(id)}-${slug(v.id)}.png`) });
            const bad = errs.filter(e => !/favicon/.test(e));
            if (st.err) fail(where, 'error panel: ' + st.err.replace(/\s+/g, ' '));
            else if (!st.prov) fail(where, 'no provenance badge');
            else if (bad.length) fail(where, bad.join(' | '));
            else if (leaks.length) fail(where, 'text leak: ' + leaks.join(' / '));
            else pass(where, { hotspots: st.hs });
          } catch (e) { fail(where, 'exception: ' + e.message.split('\n')[0]); }
        }
        // walk every nav hotspot of the default view once (desktop only)
        if (pname === 'desk' && !QUICK) {
          const dv = sc.views.find(v => v.id === sc.defaultView) || sc.views[0];
          for (const hs of (dv.hotspots || []).filter(x => x.type === 'nav')) {
            const where = `walk ${id} -> ${hs.to} (${hs.id})`;
            try {
              await page.evaluate(([id, v]) => JGM.router.go('scene/' + id, { v }), [id, dv.id]);
              // wait until the place is really shown: its title in the head and its own hotspot in the layer
              await page.waitForFunction(([title, hid]) => document.querySelector('.stage-head h1')?.textContent === title && document.querySelector(`.hs[data-id="${hid}"]`), [sc.title, hs.id], { timeout: 15000 }).catch(() => {});
              await page.waitForTimeout(300);
              const ok = await page.evaluate(hid => { const b = document.querySelector(`.hs[data-id="${hid}"]`); if (!b) return false; b.click(); return true; }, hs.id);
              if (!ok) { fail(where, 'hotspot button not found'); continue; }
              await page.waitForFunction(to => location.hash.includes('scene/' + to), hs.to, { timeout: 8000 });
              pass(where);
            } catch (e) { fail(where, 'did not arrive: ' + e.message.split('\n')[0]); }
          }
        }
      }
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'qa-report.json'), JSON.stringify({ base: BASE, when: new Date().toISOString(), failures, checks: results.length, results }, null, 1));
  console.log(`\n${results.length} checks, ${failures} failure(s). Report: ${path.join(OUT, 'qa-report.json')}`);
  process.exit(failures ? 1 : 0);
})();
