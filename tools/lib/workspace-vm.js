// Loads the project data that lives in workspace.html into Node, without duplicating it.
// The workspace page keeps being the single source of truth for the PM registers; the world
// data files (world/data/*.json) are generated from it.
//
//   const ws = require('./lib/workspace-vm').loadWorkspace();
//   ws.get('D')            -> value of a top-level const/let/function in the workspace script
//   ws.has('RA')           -> boolean
//   ws.view('hm')          -> HTML string the workspace renders for a view key (hm, pn, tn, ...)
//   ws.call('hmT')         -> call a top-level function and return its result
//   ws.names()             -> names of every top-level const/let declared in the script
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function stubEl() {
  const store = { innerHTML: '', textContent: '', value: '', hidden: false, src: '' };
  const classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  const style = new Proxy({}, { get: (t, k) => (k === 'setProperty' ? () => {} : t[k] ?? ''), set: (t, k, v) => ((t[k] = v), true) });
  return new Proxy(store, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'classList') return classList;
      if (k === 'style') return style;
      if (k === 'dataset') return {};
      if (k === 'children' || k === 'childNodes') return [];
      if (k === 'querySelectorAll') return () => [];
      if (k === 'querySelector' || k === 'closest' || k === 'getContext') return () => null;
      if (k === 'getBoundingClientRect') return () => ({ top: 0, left: 0, width: 0, height: 0 });
      if (k === 'clientWidth' || k === 'clientHeight' || k === 'offsetHeight' || k === 'scrollTop') return 0;
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function loadWorkspace(file) {
  file = file || path.join(__dirname, '..', '..', 'workspace.html');
  const html = fs.readFileSync(file, 'utf8');
  // the main inline script: the one that declares the party table `const P=`
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const main = scripts.find(s => s.includes('const P={') && s.includes('const D=['));
  if (!main) throw new Error('workspace.html: main data script not found');

  const els = {};
  const document = {
    getElementById: id => (els[id] ||= stubEl()),
    querySelector: () => stubEl(), querySelectorAll: () => [],
    createElement: () => stubEl(), addEventListener() {},
    body: stubEl(), head: stubEl(), documentElement: stubEl(),
  };
  const sandbox = {
    document, console,
    location: { hash: '', href: 'http://localhost/workspace.html', search: '' },
    sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {}, removeEventListener() {}, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance: { now: () => 0 },
    Image: function () { return stubEl(); }, navigator: { userAgent: 'node' }, innerWidth: 1280, innerHeight: 800,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(main, ctx, { filename: 'workspace.html<script>' });

  const names = [...main.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm)].map(m => m[1]);
  const get = name => vm.runInContext(`(typeof ${name}==='undefined'?undefined:${name})`, ctx);
  return {
    get, has: name => get(name) !== undefined,
    names: () => [...new Set(names)],
    call: (fn, ...args) => { sandbox.__a = args; return vm.runInContext(`${fn}(...__a)`, ctx); },
    // render one workspace view to HTML, exactly as the page would
    view: (key, party) => {
      sandbox.__k = key; sandbox.__p = party || 'vs';
      vm.runInContext(`view=__k;pty=__p;draw()`, ctx);
      return els.out ? els.out.innerHTML : '';
    },
    html, script: main,
  };
}
module.exports = { loadWorkspace };

if (require.main === module) {
  const ws = loadWorkspace();
  const n = ws.names();
  console.log(n.length, 'top-level declarations');
  for (const k of n) { const v = ws.get(k); if (Array.isArray(v)) console.log(k.padEnd(8), 'array', v.length); else if (v && typeof v === 'object') console.log(k.padEnd(8), 'object', Object.keys(v).length); }
  for (const k of ['hm', 'pn', 'tn', 'sk', 'gs', 'ct', 'rp', 'fd', 'pp', 'rg', 'dl', 'rk', 'ce', 'pg', 'p6', 'bq', 'mp', 'sv', 'rn', 'ca', 'lb', 'sd', 'la', 'c', 'bl', 'x', 't']) {
    try { console.log('view', k.padEnd(3), ws.view(k).length, 'chars'); } catch (e) { console.log('view', k, 'ERR', e.message); }
  }
}
