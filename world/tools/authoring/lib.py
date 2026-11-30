import json, os
from PIL import Image

R = '/home/user/Jaz-Grand-Marsa'
OUT = R + '/world/data/areas'
os.makedirs(OUT, exist_ok=True)


def aid(path):
    p = path.replace('\\', '/')
    n = os.path.splitext(os.path.basename(p))[0].lower().replace('_', '-')
    if p.startswith('assets/before/'): return 'site-before-' + n
    if p.startswith('assets/site/'): return 'site-' + n
    if p.startswith('assets/sf/'):
        sub = p.split('/')[2]
        return f's5-{sub}-{n}'
    if p.startswith('resort/img/gcc-'): return n.replace('-1600', '').replace('-800', '')
    if p.startswith('assets/plan2d/'): return 'gcc-plan2d-' + n
    if p.startswith('assets/gcc-'): return n
    if p.startswith('assets/'): return 'site-' + n
    raise ValueError(p)


TIMES = {'day': 'day', 'dusk': 'dusk', 'night': 'night', 'sunset': 'sunset', None: None}


def A(path, title, area, time='day', note='', type=None, state=None, date=None, source=None, status=None):
    """Asset record with real pixel size and deterministic id."""
    i = aid(path)
    im = Image.open(f'{R}/{path}')
    w, h = im.size
    if i.startswith('site-'):
        st, src, stat, ty = 'existing', 'Site visit · GCC', 'Site record', 'photo'
    elif i.startswith('s5-'):
        sub = path.split('/')[2]
        st, src, stat = 'proposed', 'Studio Five', 'Concept design · as submitted'
        ty = {'360': 'pano360', 'plan': 'plan'}.get(sub, 'render')
    else:
        st, src, stat, ty = 'concept', 'GCC', 'GCC concept · for discussion', 'render'
        if i.startswith('gcc-plan2d'): ty = 'plan'
    a = {'id': i, 'src': path, 'w': w, 'h': h, 'type': type or ty, 'state': state or st, 'source': source or src,
         'status': status or stat, 'time': time, 'area': area, 'title': title, 'date': date, 'people': False, 'note': note}
    if a['type'] == 'pano360':
        assert w == 2 * h, (path, w, h)
    return a


def write_area(a):
    path = f"{OUT}/{a['id']}.json"
    json.dump(a, open(path, 'w'), indent=1, ensure_ascii=False)
    print('wrote', a['id'], len(a.get('scenes', [])), 'scenes', len(a.get('assets', {})), 'assets')


def pano(id, asset, state='proposed', time='day', yaw=0, pitch=0, fov=80):
    return {'id': id, 'state': state, 'time': time, 'mode': 'pano', 'asset': asset, 'yaw': yaw, 'pitch': pitch, 'fov': fov}


def still(id, asset, state, time='day', fit=None):
    v = {'id': id, 'state': state, 'time': time, 'mode': 'still', 'asset': asset}
    if fit: v['fit'] = fit
    return v


def mv(id, view, to, label, yaw=None, pitch=None, x=None, y=None, toView=None):
    h = {'id': id, 'view': view, 'type': 'move', 'to': to, 'label': label}
    if yaw is not None: h.update(yaw=yaw, pitch=pitch)
    else: h.update(x=x, y=y)
    if toView: h['toView'] = toView
    return h


def info(id, view, label, text, yaw=None, pitch=None, x=None, y=None):
    h = {'id': id, 'view': view, 'type': 'info', 'label': label, 'text': text}
    if yaw is not None: h.update(yaw=yaw, pitch=pitch)
    else: h.update(x=x, y=y)
    return h


def add(assets, *items):
    for it in items:
        assets[it['id']] = it
    return items
