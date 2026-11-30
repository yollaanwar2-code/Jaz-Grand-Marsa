# JAZ Grand Marsa · The Project World: handoff (30 Nov 2026)

Status: **work in progress, not linked from the live site yet.** The live site (root `index.html` → `resort/`) is unchanged.
Open the world locally: `python3 -m http.server 8765` in the repo root, then `http://localhost:8765/world/`.

## Read first
`world/CONTRACT.md` is the binding spec (rules, routes, schemas, ids, visual system). Rules in short: no invented project data (use "Data Required" / "Not Available Yet"); label every image existing / proposed (Studio Five) / GCC concept; never call a still a 360°; no 3D-model look; no stock media.

## Built and working (tested only by loading; QA still to do)
- `world/index.html` app shell, `css/world.css` (visual system), `js/app.js` (router, chrome: Map, Tour, Index, Sound, Dossier, provenance, switches), `js/store.js` (data, related items, project day), `js/ui.js`.
- `js/pano.js`: WebGL 360° viewer (drag, pinch, wheel, arrows, hotspots by yaw/pitch) and Still viewer (zoom/pan, hotspots by percent).
- Views: `hero.js`, `map.js` (master plan hub), `scene.js` (pano or still, Existing / Proposed / Concept and Day / Dusk switches, walking by hotspots), `area.js`.
- Data written: `data/world.json`, `data/areas/{pool,kids,piazza,landscape}.json` (Studio Five 360s with hotspots placed on real positions, existing site photos, dusk renders; facts only from the record).
- Authoring scripts (regenerate area JSON): `tools/authoring/lib.py`, `tools/authoring/outdoor.py`. Hotspot yaw/pitch were read from annotated copies of each 360° (yaw ruler every 30°).

## Not built yet (in this order)
1. `data/areas/`: guest-rooms (family walk: entry → sofa beds → bedroom → desk → bathroom → vanity / shower / WC → balcony), restaurant, kitchen, rooftop-bar, spa, staff, site-works, utilities, main-building; `rooms.json`, `tech.json`, `journey.json`, `tours.json`, `project.json` (extract from `workspace.html`; see CONTRACT 5 and 9.5).
2. Views: rooms (room explorer + plan viewer), tech (MEP / electrical), drawings, design (Studio Five), journey, intel (programme, cost, procurement, MOM, RFI, submittals, risks, decisions, graph), tour, overview, audio (`js/audio.js`, WebAudio only).
3. `scene.js` still needs: `variant` switch (e.g. bathroom finish 1 / 2), `Still` dark letterbox for portrait photos (only plans/drawings should use the white "paper" fit).
4. QA on desktop and phone, then switch the root `index.html` to the world.

## Facts verified while building (use these)
- Room 360° hotspot positions (yaw, pitch) were placed for: entry (wardrobe yaw -90, bathroom door yaw 56, sofa-bed opening yaw 172), sofa beds (back to entry yaw -112, bedroom door yaw 83), bedroom (balcony door yaw 72, back door yaw -105, desk yaw 175), desk view (door yaw -4, balcony yaw -170), bathroom (door yaw -88, WC yaw -2, vanity yaw 80, shower yaw 155), balcony (room glass door yaw -120, restaurant pergola yaw 78, fountain yaw 18).
- Family plan positions (percent on Studio Five plan3): entry (7,62), bathroom (15,38), vanity (13,25), shower (21,25), WC (6,36), sofa beds (35,62), bedroom (58,62), desk (62,78), balcony (88,50).
- Room material schedule on record: M-01 floor rough anti-slip porcelain; M-02 walls warm ivory washable paint; M-03 joinery oak-look HPL; M-04 bath walls rough-finish porcelain; M-05 tops Crema Marfil marble 20 mm honed; M-06 headboard terracotta leather FR; M-07 curtains (sheer, drapery, blackout); M-08 matt black aluminium / PVD steel; M-09 chrome stainless 316 hardware; ceiling white matt paint on gypsum.
- Operator brief for the rooftop bar, accessible rooms (4 keys, ground floor), 29 Nov meeting outcomes: in `workspace.html` (home template `hmT`), cited in CONTRACT.

## To correct on the resort site (`resort/index.html`)
The three family-room "schemes" (Crema / Carrara / Glass) were named from file names, and the captions "Crema Marfil marble / White marble / Glass partition" are an inference, not a record. Studio Five's three renders differ only slightly (finishes on side tables and desk). Re-caption them as "Scheme 1, 2, 3 (Studio Five)" until Studio Five names them.

## Other work done this session (already live)
Resort website (`resort/`), project calendar (`resort/calendar.html`), workspace moved to `workspace.html`, 360 Before/After with real site photos, GCC concept rooftop and room pictures, missing-views list (`resort/MISSING-VIEWS.md`).
