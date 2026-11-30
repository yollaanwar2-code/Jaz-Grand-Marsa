// Hash router. Routes look like  #/map   #/scene/pool-main?v=sf-day   #/rooms/family/plan
// A route maps to a lazily imported view module (see world/README.md, "View contract").
import { bus } from './bus.js';

const routes = [];          // {pattern, keys, re, load}
let current = null;         // {path, params, query, route}
let notFound = null;

function compile(pattern) {
  const keys = [];
  const re = new RegExp('^' + pattern.split('/').map(seg => {
    if (seg.startsWith(':')) {
      const opt = seg.endsWith('?'); keys.push(seg.replace(/^:|\?$/g, ''));
      return opt ? '(?:/([^/]+))?' : '/([^/]+)';
    }
    if (seg === '*') { keys.push('rest'); return '(?:/(.*))?'; }
    return '/' + seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('').replace(/^\//, '') + '$');
  return { keys, re };
}

export function parseHash(hash = location.hash) {
  let s = hash.replace(/^#\/?/, '');
  const qi = s.indexOf('?');
  const query = {};
  if (qi >= 0) { new URLSearchParams(s.slice(qi + 1)).forEach((v, k) => (query[k] = v)); s = s.slice(0, qi); }
  return { path: s.replace(/\/+$/, ''), query };
}

export const router = {
  /** register('scene/:id', () => import('../views/scene.js')) */
  register(pattern, load) { routes.push({ pattern, load, ...compile(pattern) }); return this; },
  setNotFound(load) { notFound = load; },
  match(path) {
    for (const r of routes) {
      const m = r.re.exec(path);
      if (m) { const params = {}; r.keys.forEach((k, i) => { if (m[i + 1] != null) params[k] = decodeURIComponent(m[i + 1]); }); return { route: r, params }; }
    }
    return null;
  },
  /** Build an href: router.href('scene/pool-main', {v:'sf-day'}) -> '#/scene/pool-main?v=sf-day' */
  href(path, query) {
    const q = query && Object.keys(query).length ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
    return '#/' + String(path).replace(/^#?\/?/, '') + q;
  },
  go(path, query, { replace = false } = {}) {
    const href = path.startsWith('#') ? path : this.href(path, query);
    if (replace) { history.replaceState(null, '', href); onChange(); } else if (location.hash === href) onChange(); else location.hash = href;
  },
  /** Update the query of the current route without a full remount (views receive update()). */
  setQuery(patch, { replace = true } = {}) {
    const { path, query } = parseHash();
    this.go(path, { ...query, ...patch }, { replace });
  },
  back(fallback = 'map') { if (history.length > 1 && document.referrer !== '' || history.state !== null || history.length > 2) history.back(); else this.go(fallback); },
  get current() { return current; },
  start() { addEventListener('hashchange', onChange); onChange(); },
};

function onChange() {
  const { path, query } = parseHash();
  const m = router.match(path) || (notFound ? { route: { pattern: '*', load: notFound }, params: { rest: path } } : null);
  if (!m) return;
  const prev = current;
  current = { path, query, params: m.params, route: m.route };
  bus.emit('route', { ...current, prev });
}
