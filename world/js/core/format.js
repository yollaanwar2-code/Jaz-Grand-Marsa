// Dates, money and status vocabulary. One place, so every view speaks the same way.

export const toDate = d => (d instanceof Date ? d : d ? new Date(String(d).length <= 10 ? d + 'T00:00:00' : d) : null);
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const iso = d => { d = toDate(d); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; };
export const dayDiff = (a, b) => Math.round((toDate(a) - toDate(b)) / 864e5);

export function fmtDate(d, style = 'medium') {
  d = toDate(d); if (!d || isNaN(d)) return '';
  const o = style === 'short' ? { day: 'numeric', month: 'short' }
    : style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    : style === 'month' ? { month: 'short', year: 'numeric' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  return d.toLocaleDateString('en-GB', o);
}
export const fmtRange = (a, b) => `${fmtDate(a, 'short')} – ${fmtDate(b)}`;

/** EGP money. fmtMoney(363941000) -> "EGP 363.9M"; fmtMoney(v,'full') -> "EGP 363,941,000". null -> "Data required". */
export function fmtMoney(v, style = 'short') {
  if (v == null || v === '' || isNaN(v)) return 'Data required';
  if (style === 'full') return 'EGP ' + Math.round(v).toLocaleString('en-US');
  const a = Math.abs(v);
  if (a >= 1e9) return 'EGP ' + (v / 1e9).toFixed(2) + ' bn';
  if (a >= 1e6) return 'EGP ' + (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M';
  if (a >= 1e3) return 'EGP ' + (v / 1e3).toLocaleString('en-US', { maximumFractionDigits: 0 }) + 'k';
  return 'EGP ' + v;
}
export const fmtNum = v => (v == null || isNaN(v) ? 'Data required' : Number(v).toLocaleString('en-US'));

/** The two honest placeholders for missing facts. Never invent a value. */
export const DATA_REQUIRED = 'Data required';
export const NOT_AVAILABLE = 'Not available yet';

/** Map any status wording in the record onto one of six tones used for colour only (the text shown stays the record's own). */
export function statusTone(s) {
  s = String(s || '').toLowerCase();
  if (!s) return 'none';
  if (/(overdue|late|blocked|rejected|not signed|missing|not found|high)/.test(s)) return 'alert';
  if (/(done|closed|approved|accepted|signed|issued|delivered|reached|completed|responded|received|decided|priced)/.test(s)) return 'done';
  if (/(in progress|under review|running|current|ongoing|being|partly|partial|medium)/.test(s)) return 'now';
  if (/(next|upcoming|planned|proposed|to do|scheduled|due)/.test(s)) return 'next';
  if (/(waiting|pending|open|not yet|tbc|to be confirmed|draft|optional|standing|low)/.test(s)) return 'wait';
  return 'none';
}

/** Where a dated range sits against today: 'past' | 'current' | 'next'. */
export function phaseOf(start, end, now = today()) {
  const a = toDate(start), b = toDate(end || start);
  if (b < now) return 'past';
  if (a > now) return 'next';
  return 'current';
}
