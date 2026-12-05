# JAZ Grand Marsa · The Project World

The site is one explorable project environment: a world map (the Master Plan), places you enter and
look around in (360° where a real panorama exists), and the project record (programme, cost,
procurement, MOM, RFI, risks, decisions) attached to those places. It is a static site: plain
HTML, CSS and ES modules, no build step for the browser code, served as-is by GitHub Pages.

```
index.html                 app shell (root of the site)
world/css/world.css        design system: tokens, type, chrome, shared primitives
world/css/<view>.css       one stylesheet per view, loaded with the view
world/js/app.js            shell: routes, chrome, panel, view lifecycle  (exports `app`)
world/js/core/             dom, bus, router, data, labels (provenance), format, progress, entity
world/js/engine/           pano (360 WebGL), flat (still + plan), stage (scene manager), hotspots, audio, tour
world/js/views/            one module per screen (see "View contract")
world/data/                everything the screens show (JSON)
world/media/               derived media: seam-corrected panoramas, previews, thumbnails
tools/                     generators and checks (Node / Python), run from the repo root
workspace.html             the document workspace: single source of truth for the PM registers
resort/                    calendar page and Studio Five responsive images (still used)
```

## Non-negotiable content rules

1. **Nothing is invented.** Costs, dates, statuses, quantities, approvals and decisions come from
   `world/data/*.json`, which is generated from the project record. If the record does not hold a
   fact, show `Data required` (a fact someone must supply) or `Not available yet` (something that
   will exist later, e.g. a render not yet issued). Use `DATA_REQUIRED` / `NOT_AVAILABLE` from
   `core/format.js` and the `.na` class. Never round, extrapolate or "tidy" a figure.
2. **Every image says what it is.** The label on an image always comes from the asset registry via
   `core/labels.js` (`badge(asset)`, `provenanceLabel(asset)`), never typed by hand:
   `Current site · photograph`, `Proposed 360° · Studio Five`, `Studio Five proposed · still render`,
   `Studio Five · drawing`, `GCC concept · for discussion`, `GCC schematic · not to scale`.
   Only a real 2:1 panorama may be called 360°. There is no 360° capture of the existing site.
3. **Three states, never mixed:** `current` (site photographs, satellite), `sf` (Studio Five proposed
   design), `gcc` (GCC concept, for discussion). A view shows exactly one state and its badge.
   Studio Five material appears only as proposed design or inside *Design · Studio Five*.
4. **No dead ends.** From everywhere: a way on, a way back, and the Master Plan (the shell provides
   the "Master Plan" pin and the breadcrumb; views add their own onward links).
5. Sources are shown: a fact carries `src` (document / register reference) wherever the data has one.
6. No stock or unrelated media, no emoji, no neon, no dashboard chrome. Quiet, architectural,
   editorial. Copy is short, plain British English, factual; no marketing adjectives.

## Data

| File | What | Made by |
|---|---|---|
| `data/project.json` | PM registers as collections of records with ids (see `data/SCHEMA.md`) | `tools/build-world-data.js` from `workspace.html` |
| `data/record.json` | every workspace view as generic blocks (see `data/SCHEMA-RECORD.md`) | `tools/build-world-record.js` |
| `data/assets/_base.json` | asset registry base | `tools/build-world-assets.js` |
| `data/assets/<area>.json` | refinements / extra assets per area (same shape) | authored |
| `data/areas/<id>.json` | one area of the world | authored |
| `data/scenes/<area>.json` | the places of an area: views, hotspots | authored |
| `data/assets.json`, `data/areas.json`, `data/scenes/index.json` | merged, validated | `tools/build-world-index.js` |
| `data/graph.json` | relations between records and areas | `tools/build-world-graph.js` |
| `data/tours.json`, `data/technical.json`, `data/journey.json` … | view data | authored / generated |
| `resort/data/calendar.json` | dated events | `resort/tools/build-calendar.js` |

After editing any authored file run `node tools/build-world-index.js` (it fails on anything that
would mislead: wrong state for an image, a "360" label on a flat image, broken links).

### Asset (registry entry)
```json
{ "id": "sf360-mainpool", "src": "world/media/pano/out-mainpool.webp", "original": "assets/sf/360/out-mainpool.jpg",
  "lo": "world/media/lo/out-mainpool.webp", "thumb": "world/media/thumb/sf360-mainpool.webp", "srcset": {"800": "…", "1600": "…"},
  "w": 4096, "h": 2048, "kind": "pano360", "provenance": "sf-360", "time": "day", "area": "pool", "room": "family",
  "title": "Main pool, 360°", "source": "Studio Five · …", "approval": "Concept design · …", "restrictions": "…", "related": ["zones:PL"] }
```
`kind`: `pano360 | still | photo | plan | satellite | wide | reference | diagram`.
`provenance` → state: `site-photo`, `satellite` → `current`; `sf-360`, `sf-render`, `sf-plan`, `sf-reference` → `sf`;
`gcc-concept`, `gcc-360`, `gcc-schematic`, `gcc-diagram` → `gcc`. `time`: `day | sunset | night`.
`gcc-360` is an AI-generated concept panorama supplied by GCC (label: "GCC concept · AI-generated panorama · for discussion").
`gcc-3d` is a 3D study built by GCC on a Studio Five plan (label: "GCC 3D study · on Studio Five’s plan · heights assumed"): walls and
furniture are raised from the shapes the drawing draws, so positions follow the drawing; the cut height, furniture heights, materials and
light are assumed. It is never a Studio Five render.
It is not a full 360 capture, so the asset carries `limits: { yawExtent, pitchMin, pitchMax, fovMax }` and the viewer never
shows the image edge. Never label it as a site capture, as Studio Five design or as approved design.

### Area (`data/areas/<id>.json`)
Area ids are fixed: `rooms, restaurant, kitchen, rooftop, pool, landscape, spa, staff, site, utilities`.
```json
{ "id": "pool", "name": "Swimming Pool", "short": "Pool", "kicker": "Zone B · Package 1 · Resort", "group": "resort", "order": 40,
  "summary": "Two sentences.", "entry": "pool-main", "route": null, "audio": "pool", "cover": "sf-day-mainpool",
  "map": { "level": "zoneb", "pin": {"x": 27, "y": 47}, "polygon": [[x,y], …], "legend": "01" },
  "facts": [ {"label": "Type", "value": "Overflow pool", "src": "MOM-05"} ],
  "status": { "stage": "Concept design", "text": "…", "src": "…", "asOf": "2026-11-29" },
  "links": { "actions": ["GCC-01"], "rfis": ["JGM-SF-RFI-004"], "risks": ["R-03"], "decisions": ["D-03"], "estimatePackages": ["gt-04-pool-and-amenities"], "zones": ["PL"] },
  "drawings": ["plan-masterplan"], "dataRequired": ["…"] }
```
`group`: `resort | staff | site | technical`. `map.level`: `zoneb` (Studio Five master plan image, asset `plan-masterplan`),
`site` (satellite image, asset `sat-layout`). Coordinates are percent of that image. An area without spatial scenes sets `route`
(e.g. `"technical"`) instead of `entry`. `links` keys are collection names of `project.json`; values are record ids.

### Scene (`data/scenes/<area>.json` → `{ "scenes": [ … ] }`)
```json
{ "id": "pool-main", "area": "pool", "title": "Main pool", "kicker": "Lagoon pool · deck level", "summary": "Shown on arrival.",
  "room": "family", "zone": "bathroom",              // guest rooms only: room type and zone (entrance|sofabeds|bedroom|desk|bathroom|vanity|shower|wc|terrace|plan)
  "audio": "pool", "map": { "level": "zoneb", "x": 27.5, "y": 49, "bearing0": 135 },
  "defaultView": "sf-day",
  "views": [
    { "id": "sf-day", "state": "sf", "time": "day", "asset": "sf360-mainpool", "initial": {"yaw": 20, "pitch": -6, "fov": 92},
      "water": [ {"yawFrom": -60, "yawTo": 80, "pitchFrom": -40, "pitchTo": -3} ], "caption": "optional",
      "hotspots": [
        { "id": "to-poolside", "type": "nav",  "to": "pool-side", "toView": "sf-day", "yaw": 64, "pitch": -12, "label": "Walk to the poolside" },
        { "id": "island",      "type": "info", "yaw": -8, "pitch": -9, "title": "Planted island", "text": "One sentence of what is there.", "topic": "planting", "src": "optional source" },
        { "id": "look-shower", "type": "look", "yaw": 120, "pitch": -5, "fov": 60, "label": "Shower" },
        { "id": "rfi-004",     "type": "data", "ref": "rfis:JGM-SF-RFI-004", "yaw": 10, "pitch": 4, "label": "RFI-004" },
        { "id": "on-plan",     "type": "plan", "asset": "plan-family", "at": {"x": 12, "y": 30}, "yaw": 0, "pitch": -40, "label": "See on the plan" } ] },
    { "id": "current", "state": "current", "asset": "site-pool-shell-close", "initial": {"x": 50, "y": 50, "zoom": 1},
      "drift": {"from": [0,0,100,100], "to": [20,20,60,60]}, "hotspots": [ { "id": "rebar", "type": "info", "x": 40, "y": 62, "title": "…", "text": "…" } ] } ],
  "unavailable": [ { "state": "gcc", "note": "No GCC concept for this place." } ],
  "stops": [ { "id": "vanity", "label": "Vanity", "yaw": 40, "pitch": -8, "fov": 62 } ],
  "facts": [ {"label": "…", "value": "…", "src": "…"} ], "links": ["rfis:JGM-SF-RFI-004"], "drawings": [ {"asset": "plan-masterplan", "at": {"x": 27, "y": 49}} ],
  "next": "pool-side", "prev": null }
```
Hotspots use `yaw`,`pitch` (degrees) on `pano360` assets and `x`,`y` (percent of the image) on everything else.
Panorama convention: yaw 0 = centre of the image, + to the right (−180…180); pitch 0 = horizon, + up. `tools/pano-grid.py`
draws a gridded preview and `tools/pano-peek.py` renders a perspective check with a cross at a yaw/pitch.
`map.bearing0` = the map direction that yaw 0 faces, degrees clockwise from map-up (for the minimap cone).
A place may have several views: one per state and time of day. Only states/times that really have an image exist;
`unavailable` explains the missing ones in the record's own terms.

### Entity references
`<collection>:<id>` into `project.json`, e.g. `rfis:JGM-SF-RFI-004`, `actions:GCC-09`, `meetings:MOM-07`, `risks:R-03`, `decisions:D-01`,
`zones:PL`, `estimatePackages:gt-04-pool-and-amenities`, `submittals:sub-2026-10-21-01` (see `data/SCHEMA.md` for every collection); `area:<id>` for an
area. `app.openEntity(ref)` shows any record in the panel with its connections (`data.related(ref)`).

## Core API (import from `world/js/core/*.js`)

```js
import { h, set, put, $, $$, esc, icon, img, loadImage, loadCss, tween, clamp, lerp, ease, reducedMotion, isTouch } from '../core/dom.js';
import { bus } from '../core/bus.js';                       // bus.on(evt, fn) -> off ; bus.emit(evt, payload)
import { router } from '../core/router.js';                 // router.go('scene/pool-main', {v:'sf-day'}) ; router.href(path, query) ; router.setQuery({v}) ; router.current
import { data } from '../core/data.js';                     // data.areas, data.area(id), data.asset(id), data.assets, data.sceneIndex, data.sceneMeta(id)
                                                             // await data.scene(id) ; await data.scenesOf(areaId) ; await data.load('journey') ; await data.loadOptional(name, fallback)
                                                             // await data.project() ; await data.collection('rfis') ; data.entity('rfis:RFI-004') ; data.related(ref)
import { badge, credit, provenance, provenanceLabel, STATES, TIMES, PROVENANCE } from '../core/labels.js';
import { fmtDate, fmtRange, fmtMoney, fmtNum, statusTone, phaseOf, today, toDate, iso, dayDiff, DATA_REQUIRED, NOT_AVAILABLE } from '../core/format.js';
import { progress } from '../core/progress.js';             // progress.visit(sceneId), found(spotId), seen(id), stats(areaId?)
```
`h('div.cls', {onclick, dataset, html, style}, …children)` builds DOM (null/false children are skipped, arrays flattened).
`set(el, …children)` replaces an element's children and `put(el, …children)` appends, with the same null handling:
**never call `el.replaceChildren(x)` / `el.append(x)` with a value that can be null** (the browser prints the word "null"). `img(src, alt)` degrades to a quiet tile if a file is
missing. `statusTone(text)` returns `done|now|next|wait|alert|none` for the `.status--<tone>` dot; the text shown stays the record's.

### View contract (`world/js/views/<id>.js`)
```js
export default {
  id: 'map',                       // also the CSS scope: classes start with a short prefix of the view
  title: 'Master Plan',            // or (route) => string
  css: ['world/css/map.css'],      // loaded before mount
  theme: 'dark',                   // 'dark' | 'light'  (chrome colours)
  immersive: true,                 // true: the view fills the viewport (position:fixed), no page scroll
  async mount(root, { params, query, path }, app) {
    app.setCrumbs([{ label: 'Guest Rooms', href: app.href('rooms') }, { label: 'Family room' }]);   // "Master Plan" is prepended by the shell
    …
    return { update({ params, query, path }) { /* same view, new route: move without remount */ }, unmount() { /* remove listeners, destroy viewers */ } };
  },
};
```
`app`: `go(path, query)`, `href(path, query)`, `setCrumbs([...])`, `setTheme('dark'|'light')`, `setAudioZone(zone)`,
`panel.open({kicker, title, body, foot, wide, onClose})` / `panel.close()`, `toast(text)`, `openEntity(ref)`, `startTour(id)`,
`day` (`{n, zero, label, source}` or null), plus `router`, `data`, `bus`, `progress`.
Bus events: `route`, `view {id,path}`, `data:ready`, `progress {type,id,first}`, `panel {open}`, `scene {scene, view}` (emitted by the stage).

Routes (already registered in `app.js`): `''` home · `overview` · `map`, `map/:level` · `area/:area`, `scene/:id` (both → `views/scene.js`) ·
`rooms/:type?/:tab?` · `technical/:system?/:item?` · `drawings/:id?` · `design/:section?` · `journey/:chapter?` · `timeline` ·
`intel/:module?/:id?` · `graph/:ref?`.

### Viewer interface (`engine/pano.js`, `engine/flat.js`)
`createPano(container, {src, lo, initial:{yaw,pitch,fov}, water, idleMotion})`,
`createStill(container, {src, lo, w, h, initial:{x,y,zoom}, drift, idleMotion})`,
`createPlanView(container, {src, lo, w, h, initial, maxZoom, padding})` all return:
`el`, `kind` (`pano|still|plan`), `ready` / `full` (promises: first frame / full resolution; resolve `false` if the file is missing),
`project(pos) → {x, y, visible}` in container pixels (`pos` = `{yaw,pitch}` or `{x,y}`), `unproject(sx, sy)`,
`getView()`, `setView(v)`, `lookAt(target, ms) → Promise<boolean>`, `onChange(fn) → off` (fires whenever the view moves:
position hotspots here), `setInteractive(bool)`, `setIdleMotion(bool)`, `fadeTo(0..1)`, `resize()`, `destroy()`.
Flat viewers also have `overlay` (an element glued to the image: put an `<svg viewBox="0 0 100 100" preserveAspectRatio="none">`
in it for regions), `drift(fromRect, toRect, ms)`, `zoomAt(factor)`, `size`, `wasDragged`.

### Stage (`engine/stage.js`): the scene manager
```js
const stage = createStage(container, app, { hud: {title, states, times, rail, minimap, tools}, onNavigate(sceneId, viewId, hotspot) });
await stage.open(sceneId, { view, state, time, look, transition: 'walk' | 'fade' | 'cut' });
stage.scene, stage.view, stage.viewer; stage.setView(id); stage.setState('current'|'sf'|'gcc'); stage.setTime('day'|'sunset'|'night');
stage.lookAt(target, ms); stage.goStop(stopId); stage.on('scene'|'view'|'hotspot'|'info', fn); stage.destroy();
```
The stage picks the right viewer for the view's asset kind, draws the hotspots, the provenance badge, the state and
time switches (missing ones are shown disabled with the `unavailable` note), the viewpoint rail and the minimap, and
runs the walk transition between places.

### Audio (`engine/audio.js`)
`audio.toggle() → Promise<boolean>`, `audio.setZone(zone)`, `audio.enabled`. Zones: `sea, pool, piazza, garden, room, bathroom,
restaurant, kitchen, rooftop, spa, site, staff, technical, none`. Synthesised in the browser (no audio files), cross-faded.
Views call `app.setAudioZone(zone)`; nothing plays until the visitor switches sound on.

## Style

Tokens and primitives are in `world/css/world.css`: `.kicker`, `.display .h1 .h2 .h3 .h4 .lead .body .small`, `.btn (--solid --gcc --quiet --sm)`,
`.more`, `.chip`, `.seg` (segmented control), `.tabs`, `.status--{done,now,next,wait,alert}`, `.na`, `.prov`, `.frame`, `.ratio .r-*`,
`.facts`, `.dl`, `.reg` (register table; wrap in `.reg-scroll`), `.list-rows`, `.bullets`, `.tile`, `.card-img`, `.rel`, `.glass`, `.on-image`,
`.wrap`, `.sec (--cream --paper --night --tight)`, `.head`, `.page-head`, `.cols-2/3/4`, `.rv` (reveal on scroll).
Colours: white, near-black `--ink`, neutral greys (`--cream --sand --line --mut`), and one green in three lightness steps
(`--gcc` deep, `--sea` mid, `--land` light). The older names `--terra --brick` now resolve to black and `--brass --ochre` to greys,
so nothing is told apart by a second hue: alerts read by weight and solid fill, categories by lightness step plus shape or dash.
Theme variables to use in view CSS: `--bg --fg --fg2 --dim --rule --surface --surface2`.
Type: Geist for everything (`var(--serif)` and `var(--sans)` both resolve to it), upright only: no italics.
Places: every image view offers Day and Night. Night uses a real night image where the place has one, otherwise a mood simulated from the
image on screen and labelled as such. Water effects (`view.rain`, `view.jets`) are added in the walk-through, labelled, and off at night.
Images marked `enlarged` in the asset data were enlarged from their source with an AI upscaler; nothing was added to the picture.
Prefix a view's classes with its id (`.map-…`, `.rm-…`, `.tech-…`). Controls are at least 40 px to touch, never hover-only,
real `<button>`/`<a>` elements with labels, visible focus. Respect `prefers-reduced-motion`. Phones first for layout
(375 px), then enrich at 820 px and 1200 px.

## Tools
```
node tools/build-world-data.js      # project.json from workspace.html
node tools/build-world-record.js    # record.json from workspace.html
node tools/build-world-assets.js    # asset registry base
python3 tools/build-world-media.py  # seam-corrected panoramas, previews, thumbnails
node tools/build-world-graph.js     # relations
node tools/build-world-index.js     # merge + validate (run last)
node tools/serve.js                 # http://127.0.0.1:8765/
```
