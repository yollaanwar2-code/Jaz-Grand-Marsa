#!/usr/bin/env python3
"""Derived media for the project world (run from the repo root):  python3 tools/build-world-media.py

Never edits the source renders in assets/. Writes to world/media/:
  pano/<name>.webp   Studio Five 360 renders, 4096x2048, with the left/right seam made continuous
                     (several renders have a visible step where the two edges of the image meet;
                     the step is spread over a narrow band on each side, nothing is repainted).
  lo/<name>.webp     1024x512 previews of the panoramas, shown instantly while the full image loads.
  thumb/<id>.webp    480 px thumbnails of stills, photographs and plans for cards, rails and minimaps.
The list of thumbnails comes from world/data/assets.json when it exists (every registered asset).
"""
import glob, json, os, sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
for d in ('world/media/pano', 'world/media/lo', 'world/media/thumb'):
    os.makedirs(d, exist_ok=True)

def smooth(v, k=15):
    pad = k // 2
    vp = np.pad(v, ((pad, pad), (0, 0)), mode='edge')
    ker = np.ones(k) / k
    return np.stack([np.convolve(vp[:, c], ker, mode='valid') for c in range(v.shape[1])], axis=1)

def fix_seam(a):
    """a: float array HxWx3. Make column 0 and column W-1 meet, by a tapered offset on both sides."""
    H, W, _ = a.shape
    left = a[:, :3].mean(axis=1); right = a[:, -3:].mean(axis=1)
    delta = smooth(right - left)                      # H x 3
    mag = float(np.abs(delta).mean())
    band = int(W * (0.03 if mag < 15 else 0.06 if mag < 35 else 0.10))
    t = np.linspace(0, 1, band); w = (1 - (t * t * (3 - 2 * t)))            # 1 at the seam -> 0
    a[:, :band] += (delta[:, None, :] * 0.5) * w[None, :, None]
    a[:, W - band:] -= (delta[:, None, :] * 0.5) * w[::-1][None, :, None]
    return np.clip(a, 0, 255), mag, band

def newer(src, out):
    return (not os.path.exists(out)) or os.path.getmtime(src) > os.path.getmtime(out)

force = '--force' in sys.argv
n = 0
for src in sorted(glob.glob('assets/sf/360/*.jpg')):
    name = os.path.splitext(os.path.basename(src))[0]
    out, lo = f'world/media/pano/{name}.webp', f'world/media/lo/{name}.webp'
    if not force and not newer(src, out) and not newer(src, lo):
        continue
    im = Image.open(src).convert('RGB')
    if im.size != (4096, 2048):
        im = im.resize((4096, 2048), Image.LANCZOS)
    a, mag, band = fix_seam(np.asarray(im).astype(np.float32))
    fixed = Image.fromarray(a.astype(np.uint8))
    fixed.save(out, 'WEBP', quality=86, method=6)
    fixed.resize((1024, 512), Image.LANCZOS).save(lo, 'WEBP', quality=62, method=6)
    print(f'pano {name:24s} seam step {mag:5.1f} band {band:4d}px -> {os.path.getsize(out)//1024} KB, lo {os.path.getsize(lo)//1024} KB')
    n += 1

# thumbnails for every registered asset (and a low-res preview for large flat images)
reg = 'world/data/assets.json'
if os.path.exists(reg):
    assets = json.load(open(reg)).get('assets', {})
    for aid, a in assets.items():
        src = a.get('src')
        if not src or not os.path.exists(src):
            continue
        out = f'world/media/thumb/{aid}.webp'
        if force or newer(src, out):
            im = Image.open(src).convert('RGB')
            im.thumbnail((480, 480), Image.LANCZOS)
            im.save(out, 'WEBP', quality=70, method=6); n += 1
print(n, 'files written')
