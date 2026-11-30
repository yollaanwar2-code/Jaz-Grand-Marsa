#!/usr/bin/env python3
"""Hotspot authoring aid: write a gridded preview of an equirectangular panorama.

Convention used by the world viewer (world/js/engine/pano.js):
  yaw   = (x / W) * 360 - 180     image centre = yaw 0, left edge = -180, right edge = +180
  pitch = 90 - (y / H) * 180      horizon = 0, up = +90, down = -90

Usage: python3 tools/pano-grid.py <pano.jpg> <out.jpg> [width=2400]
"""
import sys
from PIL import Image, ImageDraw, ImageFont

src, out = sys.argv[1], sys.argv[2]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 2400
im = Image.open(src).convert('RGB')
H = W // 2
im = im.resize((W, H), Image.LANCZOS)
d = ImageDraw.Draw(im, 'RGBA')
try:
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', max(14, W // 110))
except Exception:
    f = ImageFont.load_default()
for yaw in range(-180, 181, 10):
    x = (yaw + 180) / 360 * W
    major = yaw % 30 == 0
    d.line([(x, 0), (x, H)], fill=(255, 255, 255, 150 if major else 50), width=2 if major else 1)
    if major:
        for y in (6, H // 2 + 6, H - 26):
            d.rectangle([x + 3, y, x + 62, y + 20], fill=(0, 0, 0, 150))
            d.text((x + 6, y + 2), f'{yaw:+d}', fill=(255, 255, 0, 255), font=f)
for pitch in range(-80, 81, 10):
    y = (90 - pitch) / 180 * H
    major = pitch % 30 == 0
    d.line([(0, y), (W, y)], fill=(255, 255, 255, 150 if major else 50), width=2 if major else 1)
    if pitch % 20 == 0:
        for x in (4, W // 2 + 70):
            d.rectangle([x, y + 2, x + 56, y + 22], fill=(0, 0, 0, 150))
            d.text((x + 3, y + 4), f'p{pitch:+d}', fill=(0, 255, 255, 255), font=f)
im.save(out, quality=88)
print(out, im.size)
