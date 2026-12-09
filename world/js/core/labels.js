// Provenance: what an image IS. The label a visitor reads is always derived from the asset
// registry (world/data/assets.json), never typed by hand in a view, so a render can never be
// passed off as a site capture, and concept material can never read as approved design.
import { h } from './dom.js';

export const PROVENANCE = {
  'site-photo':   { state: 'current', label: 'Current site · photograph',            short: 'Current site',          tone: 'current', is360: false },
  'site-360':     { state: 'current', label: 'Current 360° · site capture',           short: 'Current 360°',          tone: 'current', is360: true },
  'satellite':    { state: 'current', label: 'Current site · satellite imagery',      short: 'Satellite',             tone: 'current', is360: false },
  'sf-360':       { state: 'sf',      label: 'Proposed 360° · Studio Five',           short: 'Proposed 360°',         tone: 'sf',      is360: true },
  'sf-render':    { state: 'sf',      label: 'Studio Five proposed · still render',   short: 'Studio Five proposed',  tone: 'sf',      is360: false },
  'sf-plan':      { state: 'sf',      label: 'Studio Five · drawing',                 short: 'Studio Five drawing',   tone: 'sf',      is360: false },
  'sf-reference': { state: 'sf',      label: 'Studio Five · design reference',        short: 'Design reference',      tone: 'sf',      is360: false },
  'gcc-concept':  { state: 'gcc',     label: 'GCC concept · for discussion',          short: 'GCC concept',           tone: 'gcc',     is360: false },
  'gcc-360':      { state: 'gcc',     label: 'GCC concept · AI-generated panorama · for discussion', short: 'GCC concept panorama', tone: 'gcc', is360: true },
  'gcc-schematic':{ state: 'gcc',     label: 'GCC schematic · not to scale',          short: 'GCC schematic',         tone: 'gcc',     is360: false },
  'gcc-model':  { state: 'gcc',     label: 'GCC design study · 3D model · massing and heights assumed', short: 'GCC design study', tone: 'gcc', is360: false },
  'gcc-3d':       { state: 'gcc',     label: 'GCC 3D study · on Studio Five’s plan · heights assumed', short: 'GCC 3D study', tone: 'gcc', is360: false },
  'gcc-diagram':  { state: 'gcc',     label: 'Architectural visualization · schematic from the project record', short: 'Schematic', tone: 'gcc', is360: false },
};

/** The three project states a place can be seen in. Order is the order of the switcher. */
export const STATES = [
  { id: 'current', label: 'Current site',     hint: 'The site as it stands' },
  { id: 'sf',      label: 'Design',  hint: 'Studio Five design, with GCC concept images where none exists' },
  { id: 'gcc',     label: 'GCC concept',      hint: 'GCC concept · for discussion' },
];
export const TIMES = [
  { id: 'day', label: 'Day', icon: 'sun' },
  { id: 'sunset', label: 'Sunset', icon: 'sunset' },
  { id: 'night', label: 'Night', icon: 'moon' },
];

export function provenance(asset) { return PROVENANCE[asset?.provenance] || { state: 'sf', label: 'Architectural visualization', short: 'Visualization', tone: 'none', is360: false }; }

/** Full label for an asset, e.g. "Proposed 360° · Studio Five". */
export function provenanceLabel(asset) { return provenance(asset).label; }

/** Badge element shown on every image. badge(asset, {compact}) */
export function badge(asset, { compact = false } = {}) {
  const p = provenance(asset);
  const el = h('span.prov', { class: 'prov--' + p.tone, title: [p.label, asset?.source, asset?.approval].filter(Boolean).join(' · ') },
    h('i'), compact ? p.short : p.label);
  return el;
}

/** One line of credit under an image: source and approval status as recorded in the registry. */
export function credit(asset) { return [asset?.source, asset?.approval].filter(Boolean).join(' · '); }
