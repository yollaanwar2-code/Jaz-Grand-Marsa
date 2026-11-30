# JAZ Grand Marsa: Photoreal Interactive Walkthrough (Plan, Rev 00, 30 Nov 2026)

Concept, for discussion. Nothing here is approved design. Anything not shown in the Studio Five material is marked **PROPOSED**.

## 0. Approach

| Option | Real-time 3D (Unreal / Twinmotion, pixel streaming) | **Image-based cinematic walkthrough (recommended)** |
|---|---|---|
| Looks | Photoreal if a full professional model exists | Photoreal: every view is a finished render or photo-grade image |
| Runs on a phone in a browser | No (needs a GPU server per viewer) | Yes |
| Needs | Full BIM/3D model of every space, a GPU and weeks of specialist work | Approved 360° panoramas + short clips per scene |
| Fit for this project now | Not before detailed design | **Yes**, and it grows as Studio Five issues more views |

So the experience is a chain of **photoreal 360° scenes** (look around freely), joined by **cinematic transition clips** (aerial → arrival → door → lobby…), with **hotspots** to choose where to go and **ambient sound** per zone. No game-style 3D anywhere.

## 1. Experience structure and navigation map

```
FULL SITE (aerial, sunset)
 ├─ ENTER HOTEL → ARRIVAL (entrance forecourt) → LOBBY
 │                                     └─ GUEST ROOMS
 │                                         ├─ SEA VIEW ROOM ─┐
 │                                         ├─ GARDEN VIEW ROOM ├─ BEDROOM ─ BALCONY
 │                                         ├─ RESTAURANT VIEW ROOM ┘   └─ BATHROOM ─ SHOWER / VANITY / WC
 │                                         └─ ACCESSIBLE ROOM ─ BEDROOM ─ ACCESSIBLE BATHROOM
 ├─ POOL (main pool, splash pad, showers & restrooms, towel kiosk)
 ├─ PIAZZA & WATER FEATURE
 ├─ RESTAURANT (indoor dining, buffet, outdoor terrace)
 ├─ ROOFTOP BAR (sunset / night)
 ├─ SPA (PROPOSED: optional package, not activated)
 └─ LANDSCAPE (gardens, paths, beach edge)
```

Every scene has: **Back**, **Map** (site plan with "you are here"), and its own **next choices**. Every scene can be reached from the map in one tap.

## 2. Scenes

| # | Scene | What it shows | Source today | Status |
|---|---|---|---|---|
| S01 | Full site aerial | Buildings, pools, piazza, restaurant, sea, road, entrances | Studio Five night aerials; master plan Rev 01 | Day aerial missing → **render needed** |
| S02 | Arrival | Forecourt, drop-off, entrance arches, planting | Site photo of the existing entrance | **Render needed** |
| S03 | Lobby | Reception, lounge, lighting, materials | None | **PROPOSED** (existing main building lobby, refreshed) |
| S04 | Sea view room | Bedroom facing the sea | Studio Five room renders (orientation not stated) | Needs room location facing east (sea) |
| S05 | Garden view room | Bedroom facing gardens / pool court | Studio Five room 360s | Available (confirm block) |
| S06 | Restaurant view room | Bedroom facing the piazza / restaurant | None | **Render needed** |
| S07 | Accessible room | Turning circles, bed clearances, accessible bathroom | Studio Five accessible plans (family + standard) | 360 **render needed** from the plans |
| S08 | Bathroom (standard) | Shower, WC, vanity, basin, glass, finishes, ceiling, lighting | Studio Five bathroom 360 | Shower not clear → **PROPOSED** shower detail |
| S09 | Accessible bathroom | Roll-in shower, grab bars, seat, basin clearance | Plans only | **Render needed** |
| S10 | Balcony / terrace | View, metal terrace furniture | Studio Five balcony 360 | Available |
| S11 | Main pool | Pool, loungers, parasols, planting, lighting | Studio Five pool 360s | Available |
| S12 | Showers & restrooms | Pavilion, open-air showers | Studio Five restrooms 360 | Available |
| S13 | Piazza & water feature | Fountain, benches, night terrace | Studio Five fountain 360 | Available |
| S14 | Restaurant indoor | Dining, buffet islands, live cooking, circulation | Layout (354 seats indoor); no interior render | **Render needed** (layout-true) |
| S15 | Restaurant terrace | Outdoor dining, pergola | Studio Five pergola 360 | Available |
| S16 | Rooftop bar, sunset | Island bar, lounge and dining seating, planting, pool/sea view | GCC concept renders (rooftop pano) | GCC concept → full 360 needed |
| S17 | Rooftop bar, night | Same, night lighting | None | **Render needed** |
| S18 | Landscape | Gardens, paths, palms, beach edge | Studio Five lawn-paths 360 | Available |
| S19 | Spa | | None | **PROPOSED**, only if activated |

**Views must be true:** sea = east of the site; Zone B rooms are inland, so a real sea-view room must be in a block whose window faces east with a clear line to the sea. Each room scene states its block and orientation; if no 208-key room truly sees the sea, the Sea View scene is marked "from an upper floor / not in Zone B" rather than faked.

## 3. Assets

Per scene: one **equirectangular 360° image, 8K × 4K** (6K minimum), photoreal, same time of day as its neighbours; plus **one 4–6 s transition clip** (MP4, 1080p, slow camera) between linked scenes.

- **Available now (Studio Five 360s):** pool, poolside, splash pad, kiosk, fountain plaza, restaurant pergola, lawn paths, restrooms, room corridor, sofa beds, bedroom, bedroom desk, bathroom, balcony.
- **Real site photos (Before):** all outdoor zones, staff blocks, seaside foundations.
- **To produce (≈ 9 × 360°):** day aerial, arrival, lobby, sea-view room, restaurant-view room, accessible room, accessible bathroom, restaurant interior, rooftop night (+ full rooftop sunset 360).
- **Clips to produce (≈ 10):** aerial descent, arrival approach, door to lobby, lobby to corridor, corridor to room, room to balcony, room to bathroom, pool glide, restaurant walk-in, rooftop reveal at sunset.
- **How to produce:** best = request from Studio Five (they hold the model); alternative = AI image-to-image from their renders/plans with Higgsfield or Blockade Labs (paid), each marked PROPOSED and checked against the drawings.

## 4. Camera paths (transition clips)

| Clip | From → To | Move | Duration |
|---|---|---|---|
| C01 | Sky → S01 aerial | Slow descent and orbit over the pool court, sunset | 8 s |
| C02 | S01 → S02 | Glide down to the entrance forecourt | 6 s |
| C03 | S02 → S03 | Eye-level walk through the entrance arches into the lobby | 6 s |
| C04 | S03 → room corridor | Walk past reception to the guest-room corridor | 5 s |
| C05 | Corridor → S04–S07 | Door opens, walk to the window, settle facing the view | 5 s |
| C06 | Room → S10 balcony | Glide through the glass doors, turn to the view | 4 s |
| C07 | Room → S08/S09 bathroom | Turn and step into the bathroom | 4 s |
| C08 | S01 → S11 pool | Low glide along the water edge | 6 s |
| C09 | S13 → S14 restaurant | Walk from the piazza through the folding glass | 6 s |
| C10 | S14 → S16 rooftop | Rise up the guest stair to the rooftop, reveal the view | 6 s |

Camera rules: eye height 1.6 m inside, 1.7 m outside; slow, steady moves; no shake; architecture stays straight (vertical lines vertical).

## 5. Audio zones (ambient, subtle, looping, cross-faded on scene change)

| Zone | Scenes | Sound | Level |
|---|---|---|---|
| Sea | S01, S16, S17, beach edge | Distant soft waves | Low |
| Arrival | S02 | Light breeze, distant footsteps, soft fountain | Low |
| Lobby | S03, corridor | Quiet hotel ambience, soft music, faint voices | Very low |
| Room | S04–S07, S10 | Near silence, AC hum; balcony: breeze + birds | Very low |
| Bathroom | S08, S09 | Small-room tone; shower hotspot: running water | Low |
| Pool | S11, S12 | Water lapping, children far off, palms in wind | Low |
| Piazza | S13 | Fountain water | Low |
| Restaurant | S14, S15 | Soft cutlery and voices, background music | Low |
| Rooftop | S16, S17 | Wind, distant sea, soft lounge music (night) | Low |

Royalty-free, licensed recordings only. Sound starts muted until the visitor taps "Sound on" (browsers require a tap).

## 6. Interactive choices

- **Hotspots** inside each 360 (circle with a label): go to the next scene (doors, stairs, paths).
- **Room chooser** in the corridor: Sea View · Garden View · Restaurant View · Accessible Room. Each card states the real orientation.
- **Inside a room:** Bedroom · Balcony · Bathroom. Inside the bathroom: Shower · Vanity · WC (camera turns to each).
- **Info hotspots:** material, finish, accessibility clearance, "PROPOSED" tags.
- **Time of day** (rooftop, pool, piazza): Sunset / Night.
- **Before / After** button wherever a site photo exists.
- **Map** button: master plan with every scene as a dot.

## 7. Build sequence

1. Navigation shell + map + audio engine + existing Studio Five 360s (pool, plaza, restaurant terrace, landscape, room, bathroom, balcony). *Possible now.*
2. Room chooser with orientation, using available room 360s; missing views shown as "coming".
3. Produce missing 360s and clips (Section 3), check each against the drawings, add them.
4. Polish: transitions, sound mix, phone testing.

## 8. Information needed

- Which blocks / floors give a true sea view, garden view and restaurant view (to label rooms honestly).
- Studio Five 360s or renders for: lobby, accessible room and bathroom, restaurant interior, arrival, day aerial.
- Shower detail for the standard bathroom (not clear in the current views).
- Whether the spa is in scope.
