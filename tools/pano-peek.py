#!/usr/bin/env python3
"""Render a perspective view out of an equirectangular panorama (to check a hotspot position).

Usage: python3 tools/pano-peek.py <pano.jpg> <yaw> <pitch> <fov> <out.jpg> [w=1200] [h=800]
A red cross is drawn at the view centre (the given yaw/pitch).
Same convention as tools/pano-grid.py.
"""
import sys, math
import numpy as np
from PIL import Image, ImageDraw

src = sys.argv[1]; yaw = math.radians(float(sys.argv[2])); pitch = math.radians(float(sys.argv[3]))
fov = math.radians(float(sys.argv[4])); out = sys.argv[5]
w = int(sys.argv[6]) if len(sys.argv) > 6 else 1200
h = int(sys.argv[7]) if len(sys.argv) > 7 else 800
im = np.asarray(Image.open(src).convert('RGB')); H, W = im.shape[:2]
f = (w / 2) / math.tan(fov / 2)
xs, ys = np.meshgrid(np.arange(w) - w / 2 + .5, np.arange(h) - h / 2 + .5)
x, y, z = xs, -ys, np.full_like(xs, f, dtype=float)
# rotate by pitch (around X), then yaw (around Y)
cp, sp = math.cos(pitch), math.sin(pitch)
y2 = y * cp + z * sp; z2 = -y * sp + z * cp
cy, sy = math.cos(yaw), math.sin(yaw)
x3 = x * cy + z2 * sy; z3 = -x * sy + z2 * cy
lon = np.arctan2(x3, z3); lat = np.arctan2(y2, np.hypot(x3, z3))
u = ((lon / (2 * math.pi) + .5) * W).astype(int) % W
v = np.clip(((.5 - lat / math.pi) * H).astype(int), 0, H - 1)
res = Image.fromarray(im[v, u])
d = ImageDraw.Draw(res); cx, cyy = w // 2, h // 2
d.line([(cx - 18, cyy), (cx + 18, cyy)], fill=(255, 0, 0), width=3); d.line([(cx, cyy - 18), (cx, cyy + 18)], fill=(255, 0, 0), width=3)
res.save(out, quality=88); print(out)
