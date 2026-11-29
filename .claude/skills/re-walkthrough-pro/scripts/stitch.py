"""Stitch per-shot clips into one cinematic walkthrough with ffmpeg.

Usage:
    python3 stitch.py SHOTLIST.json OUT_DIR [--clips DIR] [--music FILE] [--no-titles]

SHOTLIST.json: {"title": "...", "subtitle": "...", "shots": [{"id": "01-entry", "title": "Arrival", "trim": [0, 5]}, ...]}
Clips are read from DIR/<id>.mp4 (default: OUT_DIR/clips). Missing clips are reported, never faked.

Writes:
    OUT_DIR/walkthrough-16x9.mp4   1920x1080, for the website and presentations
    OUT_DIR/walkthrough-9x16.mp4   1080x1920 centre crop, for phones / reels
"""
import json
import os
import subprocess
import sys

FPS = 24
XF = 0.8  # crossfade seconds
FONT_SERIF = next((f for f in (
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSerif.ttf") if os.path.exists(f)), None)


def probe_duration(path):
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                   "-of", "csv=p=0", path], text=True)
    return float(out.strip())


def esc(text):
    return text.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")


def title_filter(text, sub, dur, w, h):
    """Fade a serif title in and out over the lower third."""
    if not FONT_SERIF or not text:
        return ""
    a = f"if(lt(t,0.6),0,if(lt(t,1.4),(t-0.6)/0.8,if(lt(t,{dur - 1.2:.2f}),1,max(0,({dur - 0.4:.2f}-t)/0.8))))"
    size = int(h * 0.062)
    f = (f",drawtext=fontfile={FONT_SERIF}:text='{esc(text)}':fontcolor=white:fontsize={size}"
         f":x=(w-text_w)/2:y=h*0.78:alpha='{a}':shadowcolor=black@0.45:shadowx=0:shadowy=2")
    if sub:
        f += (f",drawtext=fontfile={FONT_SERIF}:text='{esc(sub.upper())}':fontcolor=white@0.85"
              f":fontsize={int(size * 0.36)}:x=(w-text_w)/2:y=h*0.78-{int(size * 0.75)}:alpha='{a}'")
    return f


def build(shots, clips_dir, out_path, w, h, titles, music):
    inputs, chains, durs = [], [], []
    for i, s in enumerate(shots):
        clip = os.path.join(clips_dir, s["id"] + ".mp4")
        t0, t1 = s.get("trim", [0, None])
        full = probe_duration(clip)
        t1 = min(t1 or full, full)
        dur = t1 - t0
        durs.append(dur)
        inputs += ["-ss", str(t0), "-t", str(dur), "-i", clip]
        vf = (f"[{i}:v]fps={FPS},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,"
              f"format=yuv420p")
        if titles:
            vf += title_filter(s.get("title", ""), s.get("kicker", ""), dur, w, h)
        chains.append(vf + f"[v{i}]")
    # crossfade chain
    last, offset = "v0", 0.0
    for i in range(1, len(shots)):
        offset += durs[i - 1] - XF
        nxt = f"x{i}"
        chains.append(f"[{last}][v{i}]xfade=transition=fade:duration={XF}:offset={offset:.3f}[{nxt}]")
        last = nxt
    total = sum(durs) - XF * (len(shots) - 1)
    chains.append(f"[{last}]fade=t=in:st=0:d=0.8,fade=t=out:st={total - 1.0:.3f}:d=1.0[vout]")
    cmd = ["ffmpeg", "-y", "-v", "error", *inputs]
    maps = ["-map", "[vout]"]
    if music:
        cmd += ["-i", music]
        chains.append(f"[{len(shots)}:a]atrim=0:{total:.3f},afade=t=in:d=1,afade=t=out:st={total - 2:.3f}:d=2[aout]")
        maps += ["-map", "[aout]"]
    cmd += ["-filter_complex", ";".join(chains), *maps, "-c:v", "libx264", "-preset", "slow", "-crf", "18",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    if music:
        cmd += ["-c:a", "aac", "-b:a", "192k"]
    cmd.append(out_path)
    subprocess.run(cmd, check=True)
    return total


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        sys.exit(__doc__)
    spec = json.load(open(args[0]))
    out = os.path.abspath(args[1])
    clips = os.path.join(out, "clips")
    music = None
    if "--clips" in args:
        clips = os.path.abspath(args[args.index("--clips") + 1])
    if "--music" in args:
        music = os.path.abspath(args[args.index("--music") + 1])
    titles = "--no-titles" not in args
    shots = spec["shots"]
    missing = [s["id"] for s in shots if not os.path.exists(os.path.join(clips, s["id"] + ".mp4"))]
    if missing:
        sys.exit(f"Missing clips in {clips}: {', '.join(missing)}\nGenerate them first (see SKILL.md step 3).")
    os.makedirs(out, exist_ok=True)
    for name, (w, h) in (("walkthrough-16x9.mp4", (1920, 1080)), ("walkthrough-9x16.mp4", (1080, 1920))):
        total = build(shots, clips, os.path.join(out, name), w, h, titles, music)
        print(f"WROTE {os.path.join(out, name)} ({total:.1f}s)")


if __name__ == "__main__":
    main()
