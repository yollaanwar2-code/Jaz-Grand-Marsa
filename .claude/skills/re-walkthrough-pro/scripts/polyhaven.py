"""Download and cache CC0 assets from Poly Haven (textures, HDRIs, models).

Only asset ids are sent to Poly Haven - never project names or details.
Cache: $POLYHAVEN_CACHE or ~/.cache/polyhaven
"""
import json
import os
import urllib.request

API = "https://api.polyhaven.com"
CACHE = os.environ.get("POLYHAVEN_CACHE", os.path.expanduser("~/.cache/polyhaven"))
UA = {"User-Agent": "blender-walkthrough/1.0"}


def _get(url, dest=None):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    if dest:
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest + ".part", "wb") as f:
            f.write(data)
        os.replace(dest + ".part", dest)
        return dest
    return data


def _files(asset_id):
    path = os.path.join(CACHE, "_meta", asset_id + ".json")
    if not os.path.exists(path):
        _get(f"{API}/files/{asset_id}", path)
    return json.load(open(path))


def _pick(d, res):
    """Return d[res] or the nearest smaller/larger resolution available."""
    if res in d:
        return d[res]
    order = ["1k", "2k", "4k", "8k"]
    for r in order[order.index(res)::-1] + order[order.index(res):]:
        if r in d:
            return d[r]
    raise KeyError(res)


def texture(asset_id, res="2k"):
    """Return {'diff','rough','nor','arm','disp'} -> local jpg paths (missing maps omitted)."""
    f = _files(asset_id)
    keys = {"diff": "Diffuse", "rough": "Rough", "nor": "nor_gl", "arm": "arm", "disp": "Displacement"}
    out = {}
    for short, key in keys.items():
        if key not in f:
            continue
        entry = _pick(f[key], res)
        fmt = entry.get("jpg") or entry.get("png")
        if not fmt:
            continue
        dest = os.path.join(CACHE, "textures", asset_id, os.path.basename(fmt["url"]))
        if not os.path.exists(dest):
            _get(fmt["url"], dest)
        out[short] = dest
    return out


def hdri(asset_id, res="2k"):
    f = _files(asset_id)
    entry = _pick(f["hdri"], res)
    fmt = entry.get("hdr") or entry.get("exr")
    dest = os.path.join(CACHE, "hdris", os.path.basename(fmt["url"]))
    if not os.path.exists(dest):
        _get(fmt["url"], dest)
    return dest


def model(asset_id, res="1k"):
    """Download a glTF model with its textures; return the .gltf path."""
    f = _files(asset_id)
    entry = _pick(f["gltf"], res)["gltf"]
    root = os.path.join(CACHE, "models", asset_id, res)
    main = os.path.join(root, os.path.basename(entry["url"]))
    if not os.path.exists(main):
        for rel, inc in entry.get("include", {}).items():
            dest = os.path.join(root, rel)
            if not os.path.exists(dest):
                _get(inc["url"], dest)
        _get(entry["url"], main)
    return main


if __name__ == "__main__":
    import sys
    kind, aid = sys.argv[1], sys.argv[2]
    print({"texture": texture, "hdri": hdri, "model": model}[kind](aid))
