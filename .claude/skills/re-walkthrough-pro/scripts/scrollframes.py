"""Turn each shot clip into a WebP frame sequence for the website's scroll film.

Usage:
    python3 scrollframes.py SHOTLIST.json CLIPS_DIR SITE_ASSET_DIR [--fps 12] [--width 1600]

For every shot with a clip, writes SITE_ASSET_DIR/<id>/f0001.webp ... and updates
SITE_ASSET_DIR/manifest.json, which film.html reads. Shots without a clip keep their
still image (the film page shows it with a slow scroll-driven camera move).
"""
import glob
import json
import os
import subprocess
import sys


def main():
    a = sys.argv[1:]
    if len(a) < 3:
        sys.exit(__doc__)
    spec, clips, site = json.load(open(a[0])), os.path.abspath(a[1]), os.path.abspath(a[2])
    fps = int(a[a.index("--fps") + 1]) if "--fps" in a else 12
    width = int(a[a.index("--width") + 1]) if "--width" in a else 1600
    man_path = os.path.join(site, "manifest.json")
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    chapters = {c["id"]: c for c in manifest.get("chapters", [])}
    for s in spec["shots"]:
        ch = chapters.setdefault(s["id"], {"id": s["id"]})
        for k in ("title", "kicker", "text", "still"):
            if k in s:
                ch[k] = s[k]
        clip = os.path.join(clips, s["id"] + ".mp4")
        if not os.path.exists(clip):
            ch.setdefault("frames", 0)
            continue
        d = os.path.join(site, s["id"])
        os.makedirs(d, exist_ok=True)
        for old in glob.glob(os.path.join(d, "f*.webp")):
            os.remove(old)
        t0, t1 = s.get("trim", [0, None])
        cmd = ["ffmpeg", "-y", "-v", "error", "-ss", str(t0)]
        if t1:
            cmd += ["-t", str(t1 - t0)]
        cmd += ["-i", clip, "-vf", f"fps={fps},scale={width}:-2", "-c:v", "libwebp", "-quality", "72",
                os.path.join(d, "f%04d.webp")]
        subprocess.run(cmd, check=True)
        ch["frames"] = len(glob.glob(os.path.join(d, "f*.webp")))
        ch["dir"] = os.path.relpath(d, os.path.dirname(site)).replace(os.sep, "/")
        print(f"{s['id']}: {ch['frames']} frames")
    order = [s["id"] for s in spec["shots"]]
    manifest["title"] = spec.get("title", manifest.get("title", ""))
    manifest["subtitle"] = spec.get("subtitle", manifest.get("subtitle", ""))
    manifest["chapters"] = [chapters[i] for i in order]
    json.dump(manifest, open(man_path, "w"), indent=1)
    print("WROTE", man_path)


if __name__ == "__main__":
    main()
