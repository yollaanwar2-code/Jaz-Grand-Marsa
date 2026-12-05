# JGM · Live task tracker

Updated 5 Dec 2026 · branch `claude/jaz-grand-marsa-build-03jcav`

Statuses: Not Started · In Progress · Under Review · Testing · Completed · Blocked.
A task is Completed only when it has been implemented and tested, with evidence listed here.
A render or a written plan alone does not complete a task.

## 1 · Connected resources (directive §01, §29.9)

| ID | Resource | Access | Status | Evidence / remaining |
|---|---|---|---|---|
| R-01 | GitHub repository | push works | Completed | Checked 4 Dec 2026 with `git ls-remote origin`: gh-pages answers at `9d7ab01`. Re-check at each publish |
| R-02 | Outlook, Studio Five correspondence | works | In Progress | 1 Dec 2026 masterplan email and attachments found. Other threads not searched |
| R-03 | Studio Five Rev 03 PDF, 30 Nov 2026 (103 pp, 21.7 MB) | text only through the connector | Under Review | Text read (contents, element list, room list, covers). Drawings are images and were not inspected |
| R-04 | Studio Five DWG, guest room layouts (3.06 MB) | attachment exists | Not Started | Not opened. Needs a DWG reader in the container |
| R-05 | Studio Five DWG, resort masterplan and restaurant (1.61 MB) | attachment exists | Not Started | Not opened. Needs a DWG reader in the container |
| R-06 | SharePoint project folders | works | In Progress | 171 hits. Only the first page has been read |
| R-07 | Google Drive project ZIP | downloaded | In Progress | Batch 1 inventoried (inventory kept outside the repo). Later batches pending |
| R-08 | Google Earth Web | works | In Progress | Top-down captures only. Oblique view not available |
| R-09 | Studio Five website (studio-five.net) | not fetched yet | Not Started | Address taken from the Studio Five correspondence |
| R-10 | OneDrive link | 403 | Blocked | Needs access from the owner |
| R-11 | Dropbox / WeTransfer links | reachable | Not Started | Not reviewed |

## 2 · Masterplan (directive §07, phase 2)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| M-01 | Exclude Staff Accommodation from the current masterplan | P1 | — | Testing | Removed the Staff group from the Master Plan list (`world/js/views/map.js`), the Staff pin on the satellite (source `world/data/areas/staff.json`, its `map` block; `world/data/areas.json` is regenerated from it) and the Staff label (`world/data/map.json`). The record stays as a future workstream. QA: 169 checks, 0 failures (run 4 Dec 2026). The satellite check (no Staff group, pin or label) was not saved, so repeat it and keep the result before Completed. Commit `087ccd9` |
| M-02 | Correct the masterplan to Studio Five Rev 03 (30 Nov 2026) | P1 | R-03, R-04, R-05 | Blocked | The masterplan picture is still Rev 01 (16 Nov). The connector gives text only, so the Rev 03 page images and DWG geometry cannot be traced into the container yet |
| M-03 | Check the element list against the site data | P1 | R-03 | In Progress | Text search of the site data: restaurant 506 and hall 354 covers appear. Piazza 288 covers does not appear. Open piazza 128 appears in one file only. Medical aid, towel kiosk, shower points, accessible toilet and kids' area appear. Drawing-level comparison waits on M-02 |
| M-04 | Restaurant and piazza figures | P2 | R-03 | Not Started | Rev 03: restaurant 506 covers (354 hall, 152 terrace); piazza 288 (160 shaded, 128 open). Check the site copy against these |
| M-05 | Entrance and circulation rebuilt as a visual introduction | P2 | M-02 | Not Started | Plan-based entrance still in place |

## 3 · Rooms and accessibility (directive §08–10, §09)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| RM-01 | 3D studies of the five room types, day and night, built from Studio Five plans | P1 | — | Testing | Family, standard, accessible family, accessible standard, connecting. Stills only. Commits `dc54d41` and `a806a60` touch `world/data/assets/rooms3d.json`; the images are in `world/media/rooms3d`. The room model script credited in `rooms3d.json` is not in the repo, so the studies cannot be rebuilt from it. No test recorded |
| RM-02 | Accessible bathroom studied on its own | P1 | R-03 | Not Started | Rev 03 treats it as common to both accessible rooms |
| RM-03 | Wheelchair clearance test (door width, turning circle, toilet, shower, bed) | P1 | RM-01 | In Progress | Route drawn on the 2D plan only. No measured test yet |
| RM-04 | King and twin allocation for connecting standard rooms | P2 | client | Blocked | Studio Five needs room numbers from the AutoCAD plan first |
| RM-05 | Walkthrough and 360° for every room type | P2 | RM-01 | Not Started | |
| RM-06 | Corridors between rooms, with lift lobbies and stairs | P2 | R-04 | Not Started | Corridor data not in the record yet |
| RM-07 | Wheelchair avatar that can be controlled | P1 | EX-01 | Not Started | Current walker is a 2D route, not a controllable avatar |

## 4 · Restaurant, rooftop, kitchen (directive §11, §12)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| RS-01 | Rooftop bar stacked above the restaurant (3D study) | P1 | — | In Progress | Stacked 3D study (day and night) in commit `da721c1`. Interior and 360 of the rooftop not done |
| RS-02 | Restaurant interior and 360 | P1 | R-03 | In Progress | 360 of the hall exists. Rev 03 furniture and bar layout not yet matched |
| RS-03 | Kitchen layout, equipment, back-of-house routes | P2 | R-03, R-04 | Not Started | Rev 03 has three kitchen plans. The Operator's equipment list is still awaited |

## 5 · Pools, water, landscape (directive §14, §15, §26)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| PL-01 | Fountain architectural base restored | P1 | — | Testing | Commit `da721c1` restores the stone base in the fountain study. No on-site check recorded yet |
| PL-02 | Sunbeds not submerged in pool water | P1 | decision | Under Review | Rev 03 p.01 draws in-water loungers along the west lobe of the main pool. This conflicts with the directive's rule. See §13 |
| PL-03 | Pool construction sequence, stages 01–15 | P2 | structural and MEP pool drawings | Not Started | Pool drawings not yet inventoried |
| PL-04 | Water animation and day/night operation | P1 | — | Testing | Jets, rain and water features switch with the day/night setting. No test is recorded for it. Check in the browser at day and at night before it is Completed |

## 6 · Audio (directive §17, §27.4)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| AU-01 | Location-based sound zones (sea, pool, splash pad, shower, night) | P1 | — | Testing | Sound zones coded in `world/js/engine/audio.js`. No playback test recorded. Test each zone before Completed |
| AU-02 | Footsteps that change with the ground surface | P2 | EX-01 | Not Started | |
| AU-03 | Construction-site and spa ambience | P2 | CS-02 | Not Started | Sounds must come from licensed or original sources |
| AU-04 | Positional 3D audio and distance attenuation | P2 | EX-01 | Not Started | |

## 7 · Experience engine (directive §19, §27.1–27.2, §27.14)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| EX-01 | First-person walking: forward, back, strafe, turn, look up and down, eye height | P1 | — | Testing | Built in `world/js/engine/walk.js`, `world/js/views/walk.js`, `world/css/walk.css`, route `walk` in `world/js/app.js`. Test: `node tools/qa-walk.cjs <output dir>` (36 headless checks at 1440×900 and 390×844: speeds, turns, limits, drag, focus-gated keys, Ctrl and Cmd shortcuts, HUD, context loss, screen density, reach of the Master Plan button), 36/36 on 5 Dec 2026. Site QA `tools/qa-world.cjs --quick`: 169 checks, 0 failures. No project geometry; eye height is a reference value only. Not yet tried on a real phone or touch screen. Completed only after a person has walked it |
| EX-02 | Collision detection (walls, furniture, equipment) | P1 | EX-01 | Not Started | Needs wall data for the test ground and the project, which the repo does not hold yet |
| EX-03 | Keyboard, mouse, touch and gamepad input | P2 | EX-01 | In Progress | Keyboard and mouse drag work in EX-01 and are covered by its checks. Walking by touch and gamepad are not started |
| EX-04 | Third-person follow camera | P3 | EX-01 | Not Started | |
| EX-05 | First working prototype: one integrated zone (corridor, guest room, MEP, building) | P1 | EX-01, EX-02, CS-03, RM-01 | Not Started | Named as the first working prototype in the 4 Dec screenshots (RF-01). Those are AI-chat replies shared by the client, not a verified brief. No walkable zone exists yet. Guest-room stills exist (RM-01) |

## 8 · Construction, MEP, demolition (directive §20, §21, §27.3, §27.5–27.11)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| CS-01 | Existing site reconstruction as a walkable scene | P1 | R-08, site photos | Not Started | The site photos are unverified as to location (see gaps) |
| CS-02 | Construction sequence for each building | P1 | programme data | Not Started | Programme phases exist in the record, not as a sequence per building |
| CS-03 | Electrical walkthrough: panels, routes, fixtures | P2 | electrical drawings | Not Started | Electrical drawings not yet inventoried |
| CS-04 | MEP coordination, open-ceiling view | P2 | CS-03 | Not Started | |
| CS-05 | Demolition and replacement, with what is kept, removed and added | P2 | verified decisions | Not Started | Needs a verified decision list. No demolition is invented |
| CS-06 | Open-building inspection: structure, floor build-ups, ducts, pipes | P3 | CS-04 | Not Started | |
| CS-07 | Construction film | P2 | CS-02 | Not Started | The existing concept film is not a construction record |
| CS-08 | Before / during / after comparison | P2 | CS-02 | In Progress | Before and after renders exist. "During" missing |

## 9 · Studio Five study and GCC identity (directive §02, §03, §29.5)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| SF-01 | Study the Studio Five package: concept, materials, room types, restaurant | P1 | R-03 | In Progress | Rev 03 text read (cover, contents, masterplan, restaurant, room list). Drawings not yet inspected |
| SF-02 | Original GCC Concept as the primary reference (bedroom) | P1 | — | In Progress | Used for the room studies. Full bedroom match not checked |
| SF-03 | Remove people from architectural renders | P1 | — | Not Started | New 3D stills contain no people. Existing AI concept images have not been scanned, and no detector has been run |
| SF-04 | Replace weak AI concept images | P2 | client direction | Not Started | Client judged them weak |

## 10 · Website and delivery (directive §04–06, §J, §24 phase 6)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| WB-01 | Minimal GCC website redesign | P2 | — | Not Started | |
| WB-02 | Google Earth context section | P2 | R-08 | In Progress | Captures exist. Oblique view not available |
| WB-03 | Publish changes to gh-pages | P1 | — | Testing | Previous publishes followed the same fast-forward method |
| WB-04 | Task tracker as a dashboard page (`tracker.html`), read from this file | P1 | — | Under Review | Built by `tools/build-tracker.js` into `world/data/tracker.json`. Left navigation, status table and search, in the site's palette (`world/css/world.css`). Browser check on 5 Dec 2026 at 390 px and 1440 px: no console errors, no page scroll, By section columns add up to Tasks. Held at Under Review: a check proves the code runs, not that the design is accepted, and the client has not yet reviewed this layout. It shows the file as it stood at the last build, so it updates at each publish, not in real time |
| WB-05 | Reading of the 4 Dec request "website as dashboard": a plain dashboard of this tracker | P2 | client | Under Review | Read as the tracker page. The reading needs the client's confirmation |
| WB-06 | Apply the white page brief (pure white, small regular type, no cards, charts or images, tiny GCC green touches) to JGM pages | P2 | client | Under Review | Set out for the GCC proposal page on 3 Dec. The 3 Dec white brief was applied to the tracker page without the client's confirmation, which was wrong. The tracker now uses the site's palette (`world/css/world.css`), following master prompt section 04 (restrained colour, generous white space, no cards, no decorative elements). The client confirms which brief applies to JGM pages |

## 11 · Process (directive §23, §29)

| ID | Task | Priority | Depends on | Status | Evidence / remaining |
|---|---|---|---|---|---|
| PR-01 | Master project knowledge register | P1 | R-06, R-07 | In Progress | Batch 1 only |
| PR-02 | Gaps and errors list | P1 | — | In Progress | See §12 |
| PR-03 | Sheet-by-sheet drawing review | P1 | R-04, R-05 | Not Started | No drawing has been reviewed visually yet |

## 12 · Gaps and errors

1. The masterplan picture is Rev 01, and Rev 03 (30 Nov) is not yet on it.
2. The "Current site" photos are not verified as this site. Earlier notes say they do not show today's site.
3. Studio Five's Rev 03 shows in-water loungers. The directive says sunbeds must not be submerged.
4. The Studio Five DWG files have not been opened.
5. SharePoint has 171 hits, and only the first page has been read.
6. OneDrive returns 403.
7. The electrical, structural, MEP, kitchen-equipment and pool drawings are not yet inventoried.
8. The king and twin allocation for connecting rooms is waiting on Studio Five's room numbers.
9. The Google Earth captures are top-down only.
10. The earlier GCC AI concept images are judged weak by the client and have not been replaced.
11. The first-person walking experience (EX-01 to EX-03) does not exist yet.
12. Rev 03 gives a piazza of 288 covers (160 shaded, 128 open). The site data has no 288 figure.
13. The 14 reference images uploaded on 4 Dec have no source, date or location. None is a verified JGM record.
14. Whether the white page brief (3 Dec, for the GCC proposal page) applies to the JGM site is not confirmed. It is applied to the tracker page only.
15. A document received on 4 Dec belongs to another project. It is not used, and its contents are not stored here or on the site.
16. PL-04 (day and night water) is at Testing: no test is recorded yet.

## 13 · Decisions

- **Staff Accommodation** stays in the data as a future workstream. It is hidden from the current masterplan, and no replacement location is invented.
- **"Back kitchen & staff zone"** on the Rev 03 masterplan is read as the restaurant's kitchen staff, not Staff Accommodation. It is kept. The repo's record of it cites Rev 01, and the Rev 03 wording is not in the repo, so this reading needs checking against the drawing (M-02).
- **In-water loungers (PL-02)** conflict between the client's directive and Studio Five's drawing. The directive's rule applies. The site still shows in-water loungers in the main-pool caption (`world/data/assets/outdoor.json:109`); that fix is not done yet, and the drawing conflict goes to the client.
- **Dashboard (WB-04)** reads this file through `tools/build-tracker.js`. It shows each status as recorded here. A task reads Completed only when this file says so. The build refuses a Completed task with no evidence, or with a placeholder such as a dash.
- **Imagined results (4 Dec screenshots, RF-01)** map to existing tasks: the first-person site to EX-01 to EX-03; the construction and MEP simulator to CS-03 and CS-04; the GCC architectural experience to SF-01, SF-02 and RM-01; the pool and landscape transformation to PL-01 to PL-03; before, construction and after to CS-08, CS-02 and CS-07. The first working prototype is EX-05.
- **Reference images (RF-01) and the reference pack (RF-02)** are inspiration only. They are not copied into the site and are not records of JGM.
- **Another project's document** received on 4 Dec is not used. Nothing from it is stored in this repository or on the site.

## 14 · Reference material received (not site records)

| ID | Item | Access | Status | Evidence / remaining |
|---|---|---|---|---|
| RF-01 | 14 images uploaded 4 Dec 2026: 7 phone screenshots of AI chat replies, 6 photos or renders of unknown origin, 1 coloured 3D services render | files in the upload folder | Under Review | Inspiration only. Source, date and location unknown, so none is treated as a record of JGM. Some look computer-generated. The written requirements in the screenshots repeat items already in the directive and tracked here |
| RF-02 | Reference pack, 4 Dec 2026 (PDF, 3 pages read): 5 visual categories, 12 source pages | file in the upload folder | Under Review | The source pages are not the original image links from the earlier reply, and they have not been opened. Visual inspiration only. Some sources need permission or a licence before any reuse |
