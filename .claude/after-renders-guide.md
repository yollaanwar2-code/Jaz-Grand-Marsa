# Real "After" renders - how to set it up

Idea: for every spot, start from the **real site photo** (the Before) and let AI turn it into the **finished design from exactly the same camera angle**. Before and After then line up perfectly, and the After looks like a real photo.

## 1. Connect the AI image tool (once)

1. Make a Higgsfield account at higgsfield.ai and buy credits. Image edits and short videos use credits.
2. Find Higgsfield's MCP / "connect to Claude" link on their site.
3. Open https://claude.ai/customize/connectors → add a custom connector → paste that link → sign in to Higgsfield.
4. Start a **new** Claude Code session on the **Jaz-Grand-Marsa** environment. Connectors only load when a session starts.

No other plugin is needed: the skills (`re-walkthrough-pro`, `ui-ux-pro-max`, `blender`) are already in this repo.

## 2. Paste this into the new session

> Read `.claude/after-renders-guide.md` and `.claude/visual-upgrade-plan.md`. Use Higgsfield to make a photoreal After for every 360 spot: start from each spot's site photo (the `ph:` image in index.html), keep the exact camera angle, and turn it into the finished design using the prompts in the guide and Studio Five's materials. Show me each result before putting it on the site. Then put the approved ones in the 360 viewer as After, keep GCC 3D as a third button, test on phone and desktop, and merge to main.

## 3. Prompts per spot (also usable by hand in Higgsfield or Copilot)

Every prompt starts with the **base**, then adds the spot line. Upload the site photo as the input image.

**Base:** *Transform this construction-site photo into the finished luxury resort, keeping the exact same camera position, lens and horizon. Photorealistic architectural photograph, late-afternoon golden sun, soft long shadows, clear pale-blue sky with warm haze near the horizon. Materials: warm sandstone-terracotta plaster facades, cream stone frames, oak-look timber, matt black metal, warm travertine paving, Crema Marfil marble. Lush green lawns, tall date palms, flowering bougainvillea. Clean and finished, no construction, no scaffolding, no text, no logos, no people close to camera.*

| Spot | Site photo (Before) | Add to the base |
|---|---|---|
| Main pool | `assets/before/01-02-pool-shell-close.jpg` | *The empty pool shell becomes a deep-blue free-form pool with smooth travertine coping, in-water sun loungers, one row of dark-green parasols with taupe loungers, palms on planted islands.* |
| Splash pad | `assets/before/03-01-path-and-dry-land.jpg` | *The dry land becomes a colourful children's splash pad on a round paved plaza, low water jets, soft safety surface, palms and lawn around.* |
| Fountain piazza | `assets/dv-land.jpg` | *The open dry land becomes a circular paved piazza with a white tiered fountain at the centre on a round lawn, benches, palms, paths to the room blocks.* |
| Restaurant terrace | `assets/before/01-06-room-blocks-and-pergola.jpg` | *A new single-storey restaurant with a timber pergola terrace, outdoor dining tables, warm string lights starting to glow.* |
| Rooftop bar | `assets/before/01-01-area-b-overview.jpg` | *From high up: a rooftop bar on a flat roof overlooking the pool, island bar counter in oak and black metal, lounge sofas and cafe tables, pivoting louvres on the pool side, warm low lighting at dusk.* |
| Gardens | `assets/before/03-02-dry-garden-edge.jpg` | *The dry garden edge becomes lush lawn with curving travertine paths, palm groves, low flowering shrubs, garden lights.* |
| Main entrance | `assets/dv-arrival.jpg` | *Keep the arched entrance building and fountain; refresh it with crisp render, new planting, warm evening lighting.* |
| Spa by the sea | `assets/before/05-01-seaside-foundations-rebar.jpg` | *The old foundations become a low, light spa pavilion on the beach with a timber deck, an infinity pool facing the Red Sea, white sun beds.* |
| Staff housing | `assets/before/04-02-staff-block-entrance.jpg` | *The unfinished concrete frame becomes a finished three-storey staff building: plastered walls, shaded access galleries, simple metal railings, clean courtyard with trees.* |
| Room block | `assets/before/02-01-room-block-facade.jpg` | *The room block finished: fresh warm render, cream frames, dark glass balcony doors, planted terraces, lawn in front.* |

## 4. Rules
- Prompts stay generic: no project, client or operator names go to outside tools.
- Label every result "Concept - for discussion"; AI images are mood images, not design documents.
- Look at every image before it goes on the site; regenerate if walls, pools or buildings come out warped.
