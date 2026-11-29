"""Build a 3D interior from a JSON spec and render a camera walkthrough.

Usage:
    python3 walkthrough.py spec.json OUT_DIR [--draft] [--stills-only] [--video-only]

Outputs in OUT_DIR:
    stills/<NN>-<label>.png   one still per camera waypoint
    walkthrough.mp4           camera moving through every waypoint
    scene.blend               editable scene for desktop Blender

Spec format: see ../references/spec-format.md
Units are metres. x = width (east), y = depth (north), z = up.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

# ---------------------------------------------------------------- styles
STYLES = {
    # Red Sea coast: sand, bleached oak, sea teal, brushed brass
    "coastal-modern": {
        "wall": (0.93, 0.90, 0.84), "floor": (0.72, 0.60, 0.46), "ceiling": (0.96, 0.95, 0.92),
        "wood": (0.55, 0.40, 0.27), "fabric": (0.88, 0.85, 0.78), "accent": (0.10, 0.42, 0.45),
        "metal": (0.78, 0.62, 0.35), "stone": (0.82, 0.78, 0.70),
        "floor_rough": 0.45, "sun": 4.0, "sun_color": (1.0, 0.95, 0.86), "lamp_temp": (1.0, 0.86, 0.68),
    },
    # Nubian / Marsa Alam vernacular: earth plaster, terracotta, indigo, palm wood
    "nubian-earth": {
        "wall": (0.80, 0.62, 0.45), "floor": (0.60, 0.42, 0.30), "ceiling": (0.86, 0.74, 0.58),
        "wood": (0.40, 0.27, 0.17), "fabric": (0.90, 0.84, 0.72), "accent": (0.14, 0.22, 0.48),
        "metal": (0.55, 0.40, 0.25), "stone": (0.70, 0.58, 0.45),
        "floor_rough": 0.7, "sun": 4.5, "sun_color": (1.0, 0.90, 0.78), "lamp_temp": (1.0, 0.80, 0.58),
    },
    # Quiet luxury: warm greige, walnut, travertine, champagne metal
    "warm-minimal": {
        "wall": (0.86, 0.83, 0.78), "floor": (0.42, 0.30, 0.21), "ceiling": (0.93, 0.92, 0.89),
        "wood": (0.30, 0.20, 0.13), "fabric": (0.80, 0.76, 0.70), "accent": (0.45, 0.38, 0.30),
        "metal": (0.80, 0.70, 0.52), "stone": (0.86, 0.80, 0.70),
        "floor_rough": 0.35, "sun": 3.5, "sun_color": (1.0, 0.96, 0.90), "lamp_temp": (1.0, 0.84, 0.64),
    },
}

_mats = {}


def mat(name, color, rough=0.5, metallic=0.0, transmission=0.0, emission=0.0):
    key = (name, tuple(color), rough, metallic, transmission, emission)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    if transmission:
        b.inputs["Transmission Weight"].default_value = transmission
        b.inputs["IOR"].default_value = 1.45
    if emission:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emission
    _mats[key] = m
    return m


def collection(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    return c


def box(name, center, size, material, coll, bevel=0.0, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.rotation_euler[2] = math.radians(rot_z)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(material)
    if bevel:
        m = o.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = 3
    for c in o.users_collection:
        c.objects.unlink(o)
    coll.objects.link(o)
    return o


def cylinder(name, center, radius, depth, material, coll):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=center, vertices=32)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    for c in o.users_collection:
        c.objects.unlink(o)
    coll.objects.link(o)
    return o


# ---------------------------------------------------------------- furniture
# Each preset: list of parts (offset from item origin at floor level, size, material key, bevel)
FURNITURE = {
    "bed_king": [((0, 0, 0.2), (1.9, 2.1, 0.4), "wood", 0.02),
                 ((0, 0, 0.52), (1.82, 2.0, 0.24), "fabric", 0.06),
                 ((0, 1.1, 0.6), (2.1, 0.08, 1.2), "wood", 0.01),
                 ((-0.45, 0.8, 0.72), (0.75, 0.35, 0.18), "fabric", 0.07),
                 ((0.45, 0.8, 0.72), (0.75, 0.35, 0.18), "fabric", 0.07),
                 ((0, -0.6, 0.66), (1.86, 0.6, 0.04), "accent", 0.01)],
    "bed_twin": [((0, 0, 0.2), (1.0, 2.0, 0.4), "wood", 0.02),
                 ((0, 0, 0.52), (0.95, 1.95, 0.24), "fabric", 0.06),
                 ((0, 0.75, 0.72), (0.7, 0.35, 0.18), "fabric", 0.07)],
    "nightstand": [((0, 0, 0.25), (0.5, 0.42, 0.5), "wood", 0.01)],
    "sofa": [((0, 0, 0.22), (2.2, 0.9, 0.44), "fabric", 0.05),
             ((0, 0.38, 0.55), (2.2, 0.16, 0.66), "fabric", 0.05),
             ((-1.04, 0, 0.42), (0.14, 0.9, 0.42), "fabric", 0.04),
             ((1.04, 0, 0.42), (0.14, 0.9, 0.42), "fabric", 0.04)],
    "armchair": [((0, 0, 0.22), (0.85, 0.85, 0.44), "fabric", 0.05),
                 ((0, 0.35, 0.55), (0.85, 0.15, 0.66), "fabric", 0.05)],
    "coffee_table": [((0, 0, 0.38), (1.1, 0.6, 0.05), "stone", 0.01),
                     ((0, 0, 0.18), (0.9, 0.4, 0.36), "wood", 0.0)],
    "dining_table": [((0, 0, 0.74), (1.8, 0.9, 0.05), "wood", 0.01),
                     ((0, 0, 0.37), (0.12, 0.6, 0.72), "metal", 0.0)],
    "chair": [((0, 0, 0.45), (0.45, 0.45, 0.05), "wood", 0.01),
              ((0, 0.2, 0.7), (0.45, 0.04, 0.5), "wood", 0.01),
              ((0, 0, 0.22), (0.4, 0.4, 0.44), "metal", 0.0)],
    "desk": [((0, 0, 0.74), (1.4, 0.6, 0.04), "wood", 0.01),
             ((0.6, 0, 0.37), (0.05, 0.55, 0.72), "wood", 0.0),
             ((-0.6, 0, 0.37), (0.05, 0.55, 0.72), "wood", 0.0)],
    "wardrobe": [((0, 0, 1.2), (1.6, 0.6, 2.4), "wood", 0.01)],
    "tv_unit": [((0, 0, 0.25), (1.8, 0.45, 0.5), "wood", 0.01),
                ((0, 0, 1.25), (1.4, 0.05, 0.8), "screen", 0.0)],
    "vanity": [((0, 0, 0.85), (1.4, 0.55, 0.08), "stone", 0.01),
               ((0, 0.25, 1.5), (1.2, 0.02, 0.9), "mirror", 0.0)],
    "bathtub": [((0, 0, 0.3), (1.7, 0.8, 0.6), "white", 0.08)],
    "shower": [((0, 0, 1.1), (1.2, 0.02, 2.2), "glass", 0.0),
               ((0, 0.5, 0.02), (1.2, 1.0, 0.04), "stone", 0.0)],
    "rug": [((0, 0, 0.005), (2.4, 1.7, 0.01), "accent", 0.0)],
    "plant": "plant",
    "floor_lamp": "floor_lamp",
    "pendant": "pendant",
    "sunbed": [((0, 0, 0.3), (0.7, 1.95, 0.1), "wood", 0.01),
               ((0, 0, 0.38), (0.65, 1.9, 0.07), "fabric", 0.03),
               ((0, 0.7, 0.55), (0.65, 0.5, 0.06), "fabric", 0.03)],
    "bar_counter": [((0, 0, 0.55), (3.0, 0.6, 1.1), "wood", 0.01),
                    ((0, 0, 1.12), (3.1, 0.7, 0.05), "stone", 0.01)],
    "stool": "stool",
}


def place(item, origin, style, coll):
    kind = item["type"]
    x, y = item["pos"]
    ox, oy = origin
    base = Vector((ox + x, oy + y, 0))
    rot = item.get("rot", 0)
    name = item.get("name", kind)
    s = style
    mats = {
        "wood": mat("Wood", s["wood"], 0.45), "fabric": mat("Fabric", s["fabric"], 0.9),
        "accent": mat("Accent", s["accent"], 0.8), "metal": mat("Metal", s["metal"], 0.3, 1.0),
        "stone": mat("Stone", s["stone"], 0.3), "white": mat("Ceramic", (0.95, 0.95, 0.94), 0.15),
        "glass": mat("Glass", (0.95, 0.98, 1.0), 0.02, 0, 1.0), "mirror": mat("Mirror", (0.95, 0.95, 0.95), 0.02, 1.0),
        "screen": mat("Screen", (0.02, 0.02, 0.025), 0.15),
    }
    preset = FURNITURE.get(kind)
    if preset is None:  # generic box: {"type":"box","size":[w,d,h],"material":"wood"}
        w, d, h = item.get("size", (1, 1, 1))
        return [box(name, base + Vector((0, 0, h / 2)), (w, d, h), mats[item.get("material", "wood")], coll, 0.01, rot)]
    if preset == "plant":
        pot = cylinder(name + "_Pot", base + Vector((0, 0, 0.25)), 0.22, 0.5, mats["stone"], coll)
        bpy.ops.mesh.primitive_ico_sphere_add(radius=0.45, subdivisions=2, location=base + Vector((0, 0, 1.0)))
        leaf = bpy.context.active_object
        leaf.name = name + "_Leaves"
        leaf.scale = (1, 1, 1.4)
        leaf.data.materials.append(mat("Leaf", (0.12, 0.30, 0.12), 0.7))
        for c in leaf.users_collection:
            c.objects.unlink(leaf)
        coll.objects.link(leaf)
        return [pot, leaf]
    if preset == "floor_lamp":
        pole = cylinder(name + "_Pole", base + Vector((0, 0, 0.8)), 0.015, 1.6, mats["metal"], coll)
        shade = cylinder(name + "_Shade", base + Vector((0, 0, 1.55)), 0.22, 0.3, mat("Shade", (1, 0.93, 0.8), 0.9, emission=1.5), coll)
        light(name + "_Light", base + Vector((0, 0, 1.5)), 60, s["lamp_temp"], 0.3)
        return [pole, shade]
    if preset == "pendant":
        z = item.get("z", 2.3)
        shade = cylinder(name, base + Vector((0, 0, z)), 0.25, 0.25, mat("Pendant", s["metal"], 0.35, 1.0), coll)
        light(name + "_Light", base + Vector((0, 0, z - 0.2)), 80, s["lamp_temp"], 0.2)
        return [shade]
    if preset == "stool":
        seat = cylinder(name + "_Seat", base + Vector((0, 0, 0.75)), 0.2, 0.06, mats["fabric"], coll)
        leg = cylinder(name + "_Leg", base + Vector((0, 0, 0.37)), 0.025, 0.74, mats["metal"], coll)
        return [seat, leg]
    objs = []
    r = math.radians(rot)
    for off, size, mkey, bev in preset:
        ox_, oy_, oz_ = off
        rx = ox_ * math.cos(r) - oy_ * math.sin(r)
        ry = ox_ * math.sin(r) + oy_ * math.cos(r)
        objs.append(box(f"{name}_{len(objs)}", base + Vector((rx, ry, oz_)), size, mats[mkey], coll, bev, rot))
    return objs


# ---------------------------------------------------------------- architecture
def light(name, loc, watts, color, size=0.5, kind="AREA", rot=(0, 0, 0)):
    data = bpy.data.lights.new(name, kind)
    data.energy = watts
    data.color = color
    if kind == "AREA":
        data.size = size
    o = bpy.data.objects.new(name, data)
    o.location = loc
    o.rotation_euler = rot
    collection("Lighting").objects.link(o)
    return o


def build_room(room, style):
    coll = collection("Architecture")
    ox, oy = room.get("origin", (0, 0))
    W, D = room["size"]
    H = room.get("height", 3.0)
    t = 0.15
    name = room["name"]
    floor_m = mat(f"Floor_{style['name']}", style["floor"], style["floor_rough"])
    wall_m = mat("Wall", style["wall"], 0.85)
    ceil_m = mat("Ceiling", style["ceiling"], 0.9)
    glass_m = mat("WindowGlass", (0.9, 0.95, 1.0), 0.0, 0, 1.0)
    frame_m = mat("Frame", style["metal"], 0.35, 1.0)

    box(f"{name}_Floor", (ox + W / 2, oy + D / 2, -0.05), (W, D, 0.1), floor_m, coll)
    if room.get("ceiling", True):
        box(f"{name}_Ceiling", (ox + W / 2, oy + D / 2, H + 0.05), (W, D, 0.1), ceil_m, coll)

    # openings per wall: {"wall":"N","offset":center_along_wall,"width":w,"sill":z0,"height":h,"kind":"window|door|open"}
    openings = {k: [] for k in "NSEW"}
    for op in room.get("openings", []):
        openings[op["wall"]].append(op)

    walls = {  # wall: (start point, direction, length)
        "S": (Vector((ox, oy - t / 2, 0)), Vector((1, 0, 0)), W),
        "N": (Vector((ox, oy + D + t / 2, 0)), Vector((1, 0, 0)), W),
        "W": (Vector((ox - t / 2, oy, 0)), Vector((0, 1, 0)), D),
        "E": (Vector((ox + W + t / 2, oy, 0)), Vector((0, 1, 0)), D),
    }
    for wname, (start, dirv, length) in walls.items():
        if wname in room.get("omit_walls", []):
            continue
        ops = sorted(openings[wname], key=lambda o: o.get("offset", length / 2))
        segs, cur = [], 0.0
        for op in ops:
            c = op.get("offset", length / 2)
            a, b = c - op["width"] / 2, c + op["width"] / 2
            if a > cur:
                segs.append((cur, a, 0, H))
            sill = op.get("sill", 0 if op.get("kind") in ("door", "open") else 0.9)
            top = sill + op.get("height", 2.1 if op.get("kind") == "door" else 1.5)
            if sill > 0:
                segs.append((a, b, 0, sill))
            if top < H:
                segs.append((a, b, top, H))
            if op.get("kind", "window") == "window":
                mid = start + dirv * c + Vector((0, 0, (sill + top) / 2))
                gsize = (op["width"], 0.02, top - sill) if dirv.x else (0.02, op["width"], top - sill)
                box(f"{name}_{wname}_Glass", mid, gsize, glass_m, coll)
                fsize = (op["width"], t + 0.02, 0.05) if dirv.x else (t + 0.02, op["width"], 0.05)
                box(f"{name}_{wname}_Sill", start + dirv * c + Vector((0, 0, sill)), fsize, frame_m, coll)
            cur = b
        if cur < length:
            segs.append((cur, length, 0, H))
        for i, (a, b, z0, z1) in enumerate(segs):
            mid = start + dirv * ((a + b) / 2) + Vector((0, 0, (z0 + z1) / 2))
            size = (b - a + (t if dirv.x else 0), t, z1 - z0) if dirv.x else (t, b - a, z1 - z0)
            box(f"{name}_Wall{wname}{i}", mid, size, wall_m, coll)

    furn = collection("Furniture")
    for item in room.get("furniture", []):
        place(item, (ox, oy), style, furn)

    # soft ceiling fill so interiors never go black
    if room.get("ceiling", True):
        light(f"{name}_Fill", (ox + W / 2, oy + D / 2, H - 0.05), room.get("fill_watts", 25 * W * D / 10), style["lamp_temp"], min(W, D) * 0.6)


def setup_world(spec, style):
    world = bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    sky = nt.nodes.new("ShaderNodeTexSky")
    if "sky_type" in sky.bl_rna.properties:
        try:
            sky.sky_type = "NISHITA"
        except TypeError:
            pass
    sun_elev = math.radians(spec.get("sun_elevation", 35))
    sun_rot = math.radians(spec.get("sun_azimuth", 200))
    for attr, val in (("sun_elevation", sun_elev), ("sun_rotation", sun_rot)):
        if hasattr(sky, attr):
            setattr(sky, attr, val)
    nt.links.new(sky.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = spec.get("sky_strength", 0.35)
    sun = light("Sun", (0, 0, 20), style["sun"] * spec.get("sun_scale", 1.0), style["sun_color"], kind="SUN",
                rot=(math.pi / 2 - sun_elev, 0, sun_rot))
    sun.data.angle = math.radians(2)
    # ground plane outside (sand), optional sea plane beyond a given y
    sand = tuple(c * 0.75 for c in style["stone"])
    box("Ground", (0, 0, -0.6), (400, 400, 0.02), mat("Ground", sand, 0.9), collection("Architecture"))
    sea = spec.get("sea")
    if sea:
        y0 = sea.get("y", 15)
        water = mat("Sea", tuple(sea.get("color", (0.02, 0.22, 0.30))), 0.05)
        box("Sea", (0, y0 + 200, -0.55), (400, 400, 0.02), water, collection("Architecture"))


# ---------------------------------------------------------------- camera path
def setup_camera(spec):
    scene = bpy.context.scene
    path = spec["path"]
    cam_data = bpy.data.cameras.new("WalkCam")
    cam_data.lens = spec.get("lens", 20)
    cam_data.clip_start = 0.05
    cam = bpy.data.objects.new("WalkCam", cam_data)
    target = bpy.data.objects.new("WalkTarget", None)
    for o in (cam, target):
        collection("Cameras").objects.link(o)
    tc = cam.constraints.new("TRACK_TO")
    tc.target = target
    tc.track_axis = "TRACK_NEGATIVE_Z"
    tc.up_axis = "UP_Y"
    scene.camera = cam

    fps = spec.get("fps", 24)
    scene.render.fps = fps
    # time per leg proportional to distance, plus optional holds
    dists = [(Vector(path[i]["pos"]) - Vector(path[i - 1]["pos"])).length for i in range(1, len(path))]
    total_move = spec.get("seconds", max(6, len(path) * 3)) - sum(p.get("hold", 0) for p in path)
    speed = sum(dists) / max(total_move, 1) if sum(dists) else 1
    frame, keys = 1, []
    for i, p in enumerate(path):
        if i:
            frame += max(1, round(dists[i - 1] / speed * fps))
        keys.append(frame)
        for o, val in ((cam, p["pos"]), (target, p["look"])):
            o.location = val
            o.keyframe_insert("location", frame=frame)
        if p.get("hold"):
            frame += round(p["hold"] * fps)
            for o in (cam, target):
                o.keyframe_insert("location", frame=frame)
    scene.frame_start, scene.frame_end = 1, frame
    for o in (cam, target):
        ad = o.animation_data
        if ad and ad.action:
            for fc in getattr(ad.action, "fcurves", []):
                for kp in fc.keyframe_points:
                    kp.interpolation = "BEZIER"
                    kp.easing = "EASE_IN_OUT"
    return keys


# ---------------------------------------------------------------- render
def configure_render(spec, draft):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.render.use_persistent_data = True
    res = spec.get("resolution", [1280, 720])
    s.render.resolution_x, s.render.resolution_y = res
    s.render.resolution_percentage = 50 if draft else 100
    s.view_settings.view_transform = "AgX"
    s.view_settings.exposure = spec.get("exposure", -1.0)
    for look in ("AgX - Medium High Contrast", "Medium High Contrast"):
        try:
            s.view_settings.look = look
            break
        except TypeError:
            continue
    return s


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        sys.exit(__doc__)
    spec = json.load(open(args[0]))
    out = os.path.abspath(args[1])
    draft = "--draft" in args
    os.makedirs(os.path.join(out, "stills"), exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    style = dict(STYLES[spec.get("style", "coastal-modern")])
    style["name"] = spec.get("style", "coastal-modern")
    style.update(spec.get("style_overrides", {}))
    for room in spec["rooms"]:
        build_room(room, style)
    setup_world(spec, style)
    keys = setup_camera(spec)
    s = configure_render(spec, draft)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "scene.blend"))

    if "--video-only" not in args:
        s.cycles.samples = spec.get("still_samples", 24 if draft else 128)
        s.render.image_settings.file_format = "PNG"
        for i, (p, f) in enumerate(zip(spec["path"], keys)):
            s.frame_set(f + round(p.get("hold", 0) * s.render.fps / 2))
            label = p.get("label", f"view{i + 1}").lower().replace(" ", "-")
            s.render.filepath = os.path.join(out, "stills", f"{i + 1:02d}-{label}.png")
            bpy.ops.render.render(write_still=True)
            print("STILL", s.render.filepath, flush=True)

    if "--stills-only" not in args:
        s.cycles.samples = spec.get("video_samples", 6 if draft else 24)
        im = s.render.image_settings
        if "media_type" in im.bl_rna.properties:
            im.media_type = "VIDEO"
        im.file_format = "FFMPEG"
        s.render.ffmpeg.format = "MPEG4"
        s.render.ffmpeg.codec = "H264"
        s.render.ffmpeg.constant_rate_factor = "HIGH"
        tmp = os.path.join(out, "walk_")
        s.render.filepath = tmp
        bpy.ops.render.render(animation=True)
        for fn in os.listdir(out):
            if fn.startswith("walk_") and fn.endswith(".mp4"):
                os.replace(os.path.join(out, fn), os.path.join(out, "walkthrough.mp4"))
        print("VIDEO", os.path.join(out, "walkthrough.mp4"), f"frames={s.frame_end}", flush=True)


if __name__ == "__main__":
    main()
