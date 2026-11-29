---
name: re-walkthrough-pro
description: Turn renders or photos of a property into a cinematic, real-looking walkthrough - room by room or area by area - by animating each still with Higgsfield (AI image-to-video), stitching the clips with ffmpeg, and publishing them as a scroll-driven film on the website. Use when the user asks for a walkthrough video, a cinematic tour, "make the renders move/real", a reel of the project, or a scroll film like luxury real-estate sites. Blender scripts are included as a fallback when no AI video tool is connected.
argument-hint: "[shot list | area] [16x9 | 9x16]"
---

# RE Walkthrough Pro

Stills in, cinematic walkthrough out:

```
start images ──► Higgsfield image-to-video (one clip per shot) ──► stitch.py ──► MP4 (16:9 + 9:16)
                                                              └──► scrollframes.py ──► film.html scroll film
```

Paths below are relative to this skill folder unless they start with `assets/` (the website repo).

## 0. Check the tools

- **Higgsfield** - look for Higgsfield MCP tools (names containing `higgsfield`). Load them with ToolSearch if deferred.
  If missing, tell the user once: add Higgsfield's MCP at claude.ai/customize/connectors, then start a new session (connectors load at session start). Continue with everything that does not need it. **Never stand in for Higgsfield with fake "AI" clips.**
- **ffmpeg / ffprobe** - `which ffmpeg`.

## 1. Shot list

Write or reuse a shot list JSON (example: `shots/jgm-journey.json`). One shot = one start image + one camera move, 4-6 s:

```json
{"id": "05-bedroom", "still": "assets/sf/int/bed-crema-2.jpg", "kicker": "The room",
 "title": "The bed wall, oak and terracotta", "text": "One-line caption for the site",
 "motion": "slow forward glide toward the window, sheer curtains move, sunlight shifts", "camera": "push in", "seconds": 5}
```

Order shots as a guest journey: arrival from above → public spaces → door → room zones → terrace/view → evening finale.

**Start images, best first:** the designer's own renders (most realistic and true to design) → accurate 3D-model frames turned photoreal with a Higgsfield image model while keeping the composition → real site photos edited to the finished design (before → after). Look at every start image before using it.

## 2. Confidentiality - before anything leaves the repo

Uploading start images to Higgsfield sends them to a third party. For a client project, **ask the user to confirm** that the images may go to an outside AI service (design deliverables are often confidential under the contract). Keep prompts generic: no project, client, operator or brand names, no figures.

## 3. Generate clips with Higgsfield

For each shot:
1. Upload / reference the start image and call Higgsfield's image-to-video tool with the shot's `motion` prompt and duration. Prefer its most realistic video model; 16:9; 5 s.
2. Prompt recipe: *camera move + what moves naturally (water, curtains, palms, light) + light/time of day + "steady cinematic camera, photorealistic, no text, no people close to camera"*. Keep architecture static - ask for **slow** moves; fast moves make AI warp walls and furniture.
3. Download each result to `OUT/clips/<id>.mp4` (OUT = a scratchpad folder).
4. **Watch every clip** (extract 4 frames with ffmpeg and look at them). Reject warped geometry, melting furniture, extra doors, garbled text or logos; regenerate with a slower move or shorter duration. Note which clips were regenerated.

## 4. Stitch the film

```bash
python3 scripts/stitch.py shots/jgm-journey.json OUT [--clips DIR] [--music track.mp3] [--no-titles]
```

Crossfades of 0.8 s, serif lower-third titles from `title`/`kicker`, fade in/out. Writes `walkthrough-16x9.mp4` (site, presentations) and `walkthrough-9x16.mp4` (phones, reels). Check a few frames of each, then send them with SendUserFile. Only use music the user supplies or that is licensed for this use.

## 5. Publish the scroll film on the website

```bash
python3 scripts/scrollframes.py shots/jgm-journey.json OUT/clips assets/walk
```

Writes `assets/walk/<id>/f0001.webp…` and `assets/walk/manifest.json`. `film.html` (repo root) reads the manifest: each chapter is a sticky full-screen canvas that scrubs through its frames as the visitor scrolls, with the title fading in. Chapters without a clip show their still with a slow scroll-driven camera move, so the page works before every clip exists. Keep frames ≤ 1600 px wide and ~12 fps of scroll frames to stay light on phones. Screenshot the page at phone and desktop width before committing.

## 6. Label it

Every output is a concept visual: caption it "Concept - for discussion" and credit the designer of the start images ("Design by Studio Five"). AI video is a mood piece, not a design document - say so when it is shown next to drawings.

## Fallback: Blender (no AI video tool)

`scripts/walkthrough.py` builds a room from a JSON spec and renders stills plus a camera-path MP4 with Cycles on CPU (`examples/guest-room.json`). `scripts/polyhaven.py` fetches CC0 photo-scanned textures, HDRIs and furniture models. Accurate to dimensions, less lifelike than AI video, minutes per frame. See the header of each script for usage.
