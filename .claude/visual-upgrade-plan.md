# Site visual upgrade - plan (29 Nov 2026)

Goal: the project site looks and moves like a luxury real-estate site - real-looking imagery, a cinematic scroll film, a room walkthrough, and a live 3D site on real Google 3D - without breaking anything that works today. Current stage: **master plan**; **staff accommodation** comes next.

Reference style: the TikTok references the user shared (RE Walkthrough Pro = photos -> Higgsfield -> ffmpeg; "Claude Code + 3D skills" walkable interiors; scroll-film luxury sites).

## Needed from the user
- [ ] **Higgsfield** connected at claude.ai/customize/connectors, then a new session (connectors load at session start).
- [ ] **Google Maps Platform browser key** with *Map Tiles API* enabled, restricted to the site's address (HTTP referrer `yollaanwar2-code.github.io/*`). It is visible in the page source by design; the referrer restriction is what protects it. Google's terms do not allow downloading tiles to host them ourselves, so the page streams them.
- Uploading the site's own images to Higgsfield: OK (already public on the site). Keep prompts generic, with no project, client or brand names.

## Work items
1. **New "own" concept images** (GCC's alternatives): start from GCC's own 3D views (`assets/own-*.jpg`, `assets/p360/*-after.jpg`, `assets/room3d-*.jpg`). Keep GCC's layout and composition, render them photoreal in **Studio Five's materials** (oak-look joinery, warm ivory walls, terracotta leather, warm-stone porcelain, matt black metal, Crema Marfil marble) and develop the design further so it reads as a distinct GCC option rather than a copy of Studio Five. Order: rooftop bar -> guest room -> fountain piazza -> aerial hero -> pool. Higgsfield image model, then animate the best ones.
2. **Cinematic scroll film** (`film.html`) and **room walkthrough MP4**: skill `re-walkthrough-pro`, shot list `shots/jgm-journey.json` (Studio Five renders as start frames) -> Higgsfield clips -> `stitch.py` / `scrollframes.py`.
3. **Moving water everywhere, 3D and 2D**:
   - 3D (`assets/jgm3d.js`): vertex waves on pools, animated sea, fountain jets (particles), palms swaying. Today's water only scrolls a normal map.
   - 2D plans and images: a progressive-enhancement WebGL layer (`assets/livewater.js`) that animates the pool-blue pixels of plan images; static image stays as fallback.
4. **Walk control**: on-screen joystick (phone) + WASD/arrow keys in both 3D viewers.
5. **Full site on Google 3D** (`site3d.html`): Google Photorealistic 3D Tiles via `3d-tiles-renderer@0.4.28` + three 0.170 (import map from jsDelivr), `GoogleCloudAuthPlugin` (core/plugins), `ReorientationPlugin` at lat 25.5960, lon 34.6120 (OSM: JAZ Grand Marsa). `TileFlatteningPlugin` to flatten the tiles under Zone B, then place the 29 Nov master plan on top (draped plan image with live water first, then the 3D model). Joystick walk + orbit. Attribution shown as Google requires.
6. **Update to the 29 Nov packages** in OneDrive `Microsoft Copilot Chat Files`: "Resort Masterplan + Restaurant - 29.11.2026" and "Staff Accommodation Prototypes - 29.11.2026". Read before updating the master plan pages; staff accommodation is the next topic.

## Rules
- Do not break the current site: new features are additive; test at phone and desktop width (Playwright screenshots) before every commit.
- Label concept visuals "Concept - for discussion"; credit Studio Five where their renders are the start frames.
- Never fake AI output when a tool is missing; say what is blocked.
