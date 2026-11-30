// Tiny DOM helpers and shared formatters
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmtDate = (iso, o) => iso ? new Date(iso + 'T00:00').toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const fmtEGP = n => n == null ? 'Data Required' : n >= 1e9 ? `EGP ${(n / 1e9).toFixed(2)} bn` : `EGP ${(n / 1e6).toFixed(1)} m`;
export function statusChip(text, s) { return h('span', { class: 'w-status', 'data-s': s || 'open' }, text); }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
