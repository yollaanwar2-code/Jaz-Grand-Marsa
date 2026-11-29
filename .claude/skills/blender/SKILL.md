---
name: blender
description: Build and render 3D scenes with Blender (headless, via the `bpy` Python module) — interior and architecture concepts, room layouts, massing models, furniture mockups, product shots, and exports (.blend, .glb, .fbx, .obj, .stl). Use when the user asks for a 3D model, 3D render, Blender scene, or a visual of a space (guest room, lobby, pool, rooftop, restaurant) from dimensions or a sketch.
---

# Blender (headless)

Blender runs here as a Python module: `import bpy`. There is no Blender window — build scenes in code, render to images, and save `.blend` files the user can open in desktop Blender.

## Setup check

```bash
python3 -c "import bpy; print(bpy.app.version_string)" || pip install bpy==5.3.0
```

`bpy` needs the matching Python (bpy 5.x → Python 3.13). If install fails, tell the user rather than faking renders.

## Workflow

1. **Clarify the brief** — space type, real dimensions (metres), style/materials, camera views wanted, output (stills, .blend, .glb).
2. **Write a script** in the scratchpad (e.g. `scene_room.py`), not in the repo unless asked. Start from an empty scene:
   ```python
   import bpy
   bpy.ops.wm.read_factory_settings(use_empty=True)
   ```
3. **Model in real units** (1 unit = 1 m). Build walls/floor/ceiling from cubes scaled to dimensions; keep objects named (`obj.name = "Bed_King"`) and grouped in collections (Architecture, Furniture, Lighting, Cameras).
4. **Materials** — Principled BSDF. Set Base Color, Roughness, Metallic; for glass use Transmission Weight = 1. Keep a small palette dict at the top of the script so the style is easy to change.
5. **Lighting** — a Sun lamp for daylight through windows plus area lights for interiors; for exteriors a Nishita sky (`ShaderNodeTexSky`) on the world.
6. **Camera** — eye-level interiors at 1.6 m, focal length 16–24 mm for rooms; aim with a Track To constraint on an empty.
7. **Render** — this machine is CPU-only (4 cores):
   ```python
   s = bpy.context.scene
   s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'
   s.cycles.samples = 64          # drafts 16–32, finals 128–256
   s.cycles.use_denoising = True
   s.render.resolution_x, s.render.resolution_y = 1600, 900
   s.view_settings.view_transform = 'AgX'
   s.render.filepath = "/abs/path/render.png"
   bpy.ops.render.render(write_still=True)
   ```
   Use `BLENDER_EEVEE_NEXT` for fast previews. Run long renders in the background.
8. **Look at the output** with the Read tool before showing it; fix obvious problems (black frame, camera inside a wall, blown-out lights).
9. **Deliver** — send renders with SendUserFile; save the scene with `bpy.ops.wm.save_as_mainfile(filepath=".../scene.blend")`; export with `bpy.ops.export_scene.gltf(filepath=".../scene.glb")` for web/AR viewing.

## Tips

- Run scripts as `python3 script.py`; Blender log noise can be filtered with `| grep -v '^Fra:'`.
- Bevel edges (Bevel modifier, 0.005–0.02 m) to make furniture read as real.
- For drawings → model: ask for key dimensions instead of guessing from a photo.
- Combine with the `ui-ux-pro-max` / `brand` skills for palettes and with `jaz-architect` for the Jaz Grand Marsa project brief.
