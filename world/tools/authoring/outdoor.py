import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from lib import *

SRC_PLAN = 'Studio Five master plan Rev 01 · 16 Nov 2026'
NXT = lambda id, v, to, label, x=86, y=84: mv(id, v, to, 'Next: ' + label, x=x, y=y)

# ------------------------------------------------------------------ POOL
a = {}
mainpool = A('assets/sf/360/out-mainpool.jpg', 'Main pool, proposed 360°', 'pool')
poolside = A('assets/sf/360/out-poolside.jpg', 'Poolside, proposed 360°', 'pool')
kiosk = A('assets/sf/360/out-kiosk.jpg', 'Pool kiosk, proposed 360°', 'pool')
showers = A('assets/sf/360/toilets-showers.jpg', 'Pool restrooms, proposed 360°', 'pool')
lagoon_dusk = A('assets/sf/ext/night-lagoon-pool.jpg', 'Lagoon pool at dusk', 'pool', time='dusk')
courtyard_dusk = A('assets/sf/ext/night-pool-courtyard.jpg', 'Pool courtyard at dusk', 'pool', time='dusk')
pool_day = A('assets/sf/day/poolside.jpg', 'Poolside loungers', 'pool')
ex_shell = A('assets/before/01-02-pool-shell-close.jpg', 'The pool shell today', 'pool')
ex_wall = A('assets/before/01-04-pool-wall.jpg', 'Pool wall today', 'pool')
ex_path = A('assets/before/01-05-room-blocks-and-path.jpg', 'Path and room blocks today', 'pool')
add(a, mainpool, poolside, kiosk, showers, lagoon_dusk, courtyard_dusk, pool_day, ex_shell, ex_wall, ex_path)

pool_scenes = [
 {'id': 'pool-main', 'title': 'Main pool', 'caption': 'The lagoon pool in two lobes, planted islands and in-water loungers.',
  'plan': {'drawing': 'dwg-master-plan', 'x': 28, 'y': 46, 'dir': 0},
  'views': [pano('proposed', mainpool['id'], yaw=0, pitch=2, fov=82), still('proposed-dusk', lagoon_dusk['id'], 'proposed', 'dusk'), still('existing', ex_shell['id'], 'existing')],
  'default': 'proposed', 'audio': 'pool',
  'hotspots': [
    mv('to-poolside', 'proposed', 'pool-poolside', 'Sun deck', yaw=-150, pitch=-20),
    mv('to-kiosk', 'proposed', 'pool-kiosk', 'Pool kiosk', yaw=113, pitch=1),
    mv('to-splash', 'proposed', 'kids-splash', 'Splash pad', yaw=131, pitch=-1),
    mv('to-balcony', 'proposed', 'room-family-balcony', 'Guest rooms', yaw=55, pitch=7),
    info('i-bridge', 'proposed', 'Footbridge', 'A footbridge crosses the lagoon to the planted island, as drawn on the Studio Five master plan.', yaw=-65, pitch=-30),
    info('i-island', 'proposed', 'Planted island', 'Planted island inside the lagoon. Pool layout: ' + SRC_PLAN + '.', yaw=-37, pitch=-12),
    mv('d-poolside', 'proposed-dusk', 'pool-poolside', 'Sun deck', x=18, y=70),
    NXT('e-next', 'existing', 'pool-poolside', 'Sun deck')]},
 {'id': 'pool-poolside', 'title': 'Sun deck', 'caption': 'Timber and stone deck terraces with sun loungers, looking onto the lagoon.',
  'plan': {'drawing': 'dwg-master-plan', 'x': 24, 'y': 52, 'dir': 90},
  'views': [pano('proposed', poolside['id'], yaw=60, pitch=0), still('proposed-day', pool_day['id'], 'proposed', 'day'), still('existing', ex_wall['id'], 'existing')],
  'default': 'proposed', 'audio': 'pool',
  'hotspots': [
    mv('to-main', 'proposed', 'pool-main', 'Lagoon pool', yaw=90, pitch=-8),
    mv('to-kiosk', 'proposed', 'pool-kiosk', 'Pool kiosk', yaw=3, pitch=4),
    mv('to-balcony', 'proposed', 'room-family-balcony', 'Guest rooms', yaw=-80, pitch=9),
    NXT('e-next', 'existing', 'pool-kiosk', 'Pool kiosk')]},
 {'id': 'pool-kiosk', 'title': 'Pool kiosk', 'caption': 'The towel kiosk on the north side of the deck, with the restroom pavilion beside it.',
  'plan': {'drawing': 'dwg-master-plan', 'x': 42.8, 'y': 32, 'dir': 0},
  'views': [pano('proposed', kiosk['id'], yaw=0, pitch=2), still('existing', ex_path['id'], 'existing')],
  'default': 'proposed', 'audio': 'pool',
  'hotspots': [
    info('i-kiosk', 'proposed', 'Towel kiosk', 'Towel kiosk and medical aid: a small service pavilion on the north side of the deck (Studio Five master plan, item 06).', yaw=12, pitch=3),
    mv('to-restrooms', 'proposed', 'pool-showers', 'Restrooms', yaw=-72, pitch=2),
    mv('to-main', 'proposed', 'pool-main', 'Lagoon pool', yaw=110, pitch=-2),
    mv('to-poolside', 'proposed', 'pool-poolside', 'Sun deck', yaw=-170, pitch=-18),
    mv('to-splash', 'proposed', 'kids-splash', 'Splash pad', yaw=63, pitch=1),
    NXT('e-next', 'existing', 'kids-splash', 'Splash pad zone')]},
 {'id': 'pool-showers', 'title': 'Pool restrooms', 'caption': 'Inside a pool restroom pavilion: washbasins, bench and the shaded circulation. Open-air showers are drawn on the plan.',
  'plan': {'drawing': 'dwg-master-plan', 'x': 37.5, 'y': 31.8, 'dir': 0},
  'views': [pano('proposed', showers['id'], yaw=10, pitch=0)],
  'default': 'proposed', 'audio': 'bathroom',
  'hotspots': [
    mv('to-kiosk', 'proposed', 'pool-kiosk', 'Back outside', yaw=-14, pitch=4),
    info('i-basins', 'proposed', 'Washbasins', 'Vessel basins on a timber vanity, with round mirrors and woven pendant lights, as rendered by Studio Five.', yaw=22, pitch=6),
    info('i-timber', 'proposed', 'Timber-clad volume', 'A curved timber-clad volume forms the end of the washing area in the Studio Five render.', yaw=62, pitch=-5),
    info('i-bench', 'proposed', 'Bench and artwork', 'A timber bench and framed artwork in the circulation, in the Studio Five render.', yaw=-83, pitch=5)]},
]
pool = {
 'id': 'pool', 'name': 'Swimming pool and deck', 'short': 'Pool', 'kicker': 'Zone B · Project A',
 'summary': 'A free-form lagoon pool in two lobes with planted islands and a footbridge, timber and stone deck terraces, loungers, two restroom pavilions, three shower points and a towel kiosk.',
 'map': {'x': 28, 'y': 46, 'ref': '01'}, 'zn': 'PL',
 'facts': [
  {'k': 'Scope', 'v': 'Swimming pool, pool deck and amenities.', 'src': 'workspace · zone PL'},
  {'k': 'Master plan items', 'v': '01 main pool, 02 kids\' pool, 04 pool restrooms (two pavilions: male, female, accessible toilet, janitor\'s closet), 05 showers (three points), 06 towel kiosk and first aid.', 'src': 'workspace · master plan legend'},
  {'k': 'Direction given', 'v': 'Amphitheatre, overflow pool and splash zone (MOM-005, 6 Oct).', 'src': 'workspace · client actions, MOM-001 item'},
  {'k': 'Open action SF-12', 'v': 'Replace palm reed matting on the toilets and the pool kiosk (Studio Five, in progress).', 'src': 'workspace · action register SF-12'}],
 'status': {'text': 'Concept design in progress, due 30 Nov 2026.', 'asOf': '2026-11-30', 'src': 'workspace · zone PL'},
 'match': ['pool', 'overflow', 'lounger', 'deck', 'kiosk', 'restroom', 'shower', 'sun deck', 'water feature'],
 'links': {}, 'entry': 'pool-main', 'scenes': pool_scenes, 'assets': a,
 'drawings': [],
 'missing': [{'what': 'Open-air shower points: a dedicated view', 'note': 'Not Available Yet'}, {'what': 'Night 360° of the pool', 'note': 'Not Available Yet: Studio Five has dusk renders only'}, {'what': 'Existing restrooms and kiosk', 'note': 'Not built; no site photo'}]}
write_area(pool)

# ------------------------------------------------------------------ KIDS
a = {}
splash = A('assets/sf/360/out-splashpad.jpg', 'Splash pad, proposed 360°', 'kids')
splash_day = A('assets/sf/day/splashpad.jpg', 'Splash pad by day', 'kids')
splash_dusk = A('assets/sf/ext/night-kids-splash-pad.jpg', 'Splash pad at dusk', 'kids', time='dusk')
ex_dry = A('assets/before/03-01-path-and-dry-land.jpg', 'Path and dry land today', 'kids')
add(a, splash, splash_day, splash_dusk, ex_dry)
kids = {
 'id': 'kids', 'name': 'Kids water games', 'short': 'Splash pad', 'kicker': 'Zone B · Project A',
 'summary': 'A splash pad on its own paved circle north of the pool deck, with sun-lounger sets either side, and the children\'s pool in the east lobe.',
 'map': {'x': 49, 'y': 30, 'ref': '03'}, 'zn': 'PL',
 'facts': [{'k': 'Master plan items', 'v': '03 kids\' water games (splash pad), 02 kids\' pool inside the pool deck.', 'src': 'workspace · master plan legend'},
           {'k': 'Open action SF-11', 'v': 'Confirm the kids splash zone (Studio Five, in progress; to confirm in MOM-08).', 'src': 'workspace · action register SF-11'}],
 'status': {'text': 'Concept design in progress, due 30 Nov 2026.', 'asOf': '2026-11-30', 'src': 'workspace · zone PL'},
 'match': ['splash', 'kids', 'children'], 'links': {}, 'entry': 'kids-splash',
 'scenes': [{'id': 'kids-splash', 'title': 'Splash pad', 'caption': 'A paved circle for water play, with the children\'s pool and the lagoon beyond.',
   'plan': {'drawing': 'dwg-master-plan', 'x': 49, 'y': 30, 'dir': 0},
   'views': [pano('proposed', splash['id'], yaw=0, pitch=-6), still('proposed-day', splash_day['id'], 'proposed', 'day'), still('proposed-dusk', splash_dusk['id'], 'proposed', 'dusk'), still('existing', ex_dry['id'], 'existing')],
   'default': 'proposed', 'audio': 'pool',
   'hotspots': [
     info('i-splash', 'proposed', 'Splash pad', 'Splash pad north of the deck on its own paved circle, with sun-lounger sets either side (Studio Five master plan, item 03).', yaw=0, pitch=-10),
     mv('to-main', 'proposed', 'pool-main', 'Main pool', yaw=-110, pitch=-10),
     mv('to-kiosk', 'proposed', 'pool-kiosk', 'Pool kiosk', yaw=-43, pitch=2),
     mv('to-paths', 'proposed', 'landscape-paths', 'Garden paths', yaw=62, pitch=-9),
     NXT('e-next', 'existing', 'piazza-fountain', 'Piazza')]}],
 'assets': a, 'drawings': [],
 'missing': [{'what': 'Night 360° of the splash pad', 'note': 'Not Available Yet: dusk render only'}]}
write_area(kids)

# ------------------------------------------------------------------ PIAZZA
a = {}
fountain = A('assets/sf/360/out-fountain.jpg', 'Fountain piazza, proposed 360°', 'piazza')
fountain_day = A('assets/sf/day/fountain.jpg', 'Fountain piazza by day', 'piazza')
plaza_aerial = A('assets/sf/ext/night-plaza-aerial.jpg', 'Piazza and restaurant from above at dusk', 'piazza', time='dusk')
ex_land = A('assets/dv-land.jpg', 'The open land between the pool and the main building', 'piazza')
add(a, fountain, fountain_day, plaza_aerial, ex_land)
piazza = {
 'id': 'piazza', 'name': 'Fountain piazza', 'short': 'Piazza', 'kicker': 'Zone B · Project A',
 'summary': 'A circular plaza between the pool and the restaurant with the water feature at its centre. Studio Five is turning the water feature into a carved void and showing a night terrace around it.',
 'map': {'x': 66, 'y': 44.5, 'ref': '07'}, 'zn': 'L',
 'facts': [
  {'k': 'Master plan item', 'v': '07 water feature and main piazza: circular plaza between the pool and the restaurant, the water feature at its centre.', 'src': 'workspace · master plan legend'},
  {'k': 'Open action SF-10', 'v': 'Turn the water feature into a carved void (Studio Five, in progress).', 'src': 'workspace · action register SF-10'},
  {'k': 'Open action SF-18', 'v': 'Night terrace around the water feature: seating and shaded split (item 6-3.2-1, Studio Five, to do).', 'src': 'workspace · action register SF-18'}],
 'status': {'text': 'Concept masterplan in progress, due 30 Nov 2026.', 'asOf': '2026-11-30', 'src': 'workspace · zone L'},
 'match': ['piazza', 'water feature', 'fountain', 'night terrace', 'amphitheatre'], 'links': {}, 'entry': 'piazza-fountain',
 'scenes': [{'id': 'piazza-fountain', 'title': 'Fountain piazza', 'caption': 'The piazza links the pool court to the restaurant. The restaurant pergola frames its far side.',
   'plan': {'drawing': 'dwg-master-plan', 'x': 66, 'y': 44.5, 'dir': 0},
   'views': [pano('proposed', fountain['id'], yaw=0, pitch=-4), still('proposed-day', fountain_day['id'], 'proposed', 'day'), still('proposed-dusk', plaza_aerial['id'], 'proposed', 'dusk'), still('existing', ex_land['id'], 'existing')],
   'default': 'proposed', 'audio': 'garden',
   'hotspots': [
     info('i-fountain', 'proposed', 'Water feature', 'Circular plaza with the water feature at its centre (Studio Five master plan, item 07).', yaw=0, pitch=-8),
     mv('to-restaurant', 'proposed', 'restaurant-terrace', 'Restaurant', yaw=150, pitch=-1),
     mv('to-splash', 'proposed', 'kids-splash', 'Splash pad', yaw=68, pitch=1),
     mv('to-pool', 'proposed', 'pool-main', 'Towards the pool', yaw=36, pitch=1),
     mv('to-paths', 'proposed', 'landscape-paths', 'Garden paths', yaw=-52, pitch=0),
     mv('d-restaurant', 'proposed-dusk', 'restaurant-terrace', 'Restaurant', x=35, y=60),
     NXT('e-next', 'existing', 'landscape-paths', 'Gardens')]}],
 'assets': a, 'drawings': [],
 'missing': [{'what': 'Night terrace around the water feature', 'note': 'Not Available Yet: open item with Studio Five'}]}
write_area(piazza)

# ------------------------------------------------------------------ LANDSCAPE
a = {}
lawn = A('assets/sf/360/out-lawnpaths.jpg', 'Garden paths, proposed 360°', 'landscape')
lawn_day = A('assets/sf/day/lawnpaths.jpg', 'Lawns and garden paths', 'landscape')
night_gardens = A('assets/sf/ext/night-pool-gardens.jpg', 'Pool gardens at dusk', 'landscape', time='dusk')
ex_garden = A('assets/before/03-02-dry-garden-edge.jpg', 'The dry garden edge today', 'landscape')
add(a, lawn, lawn_day, night_gardens, ex_garden)
landscape = {
 'id': 'landscape', 'name': 'Landscape and gardens', 'short': 'Gardens', 'kicker': 'Zone B · Project A',
 'summary': 'Resort masterplan, hardscape, softscape and external works: curving paths through lawns and palm groves linking the room blocks, pool and piazza.',
 'map': {'x': 62, 'y': 24, 'ref': '·'}, 'zn': 'L',
 'facts': [{'k': 'Scope', 'v': 'Resort masterplan, hardscape, softscape and external works.', 'src': 'workspace · zone L'}],
 'status': {'text': 'Concept masterplan in progress, due 30 Nov 2026.', 'asOf': '2026-11-30', 'src': 'workspace · zone L'},
 'match': ['landscape', 'garden', 'planting', 'softscape', 'hardscape', 'external works'], 'links': {}, 'entry': 'landscape-paths',
 'scenes': [{'id': 'landscape-paths', 'title': 'Garden paths', 'caption': 'Paths between the room blocks lead down to the pool.',
   'plan': {'drawing': 'dwg-master-plan', 'x': 62, 'y': 24, 'dir': 0},
   'views': [pano('proposed', lawn['id'], yaw=0, pitch=2), still('proposed-day', lawn_day['id'], 'proposed', 'day'), still('proposed-dusk', night_gardens['id'], 'proposed', 'dusk'), still('existing', ex_garden['id'], 'existing')],
   'default': 'proposed', 'audio': 'garden',
   'hotspots': [
     mv('to-pool', 'proposed', 'pool-main', 'Pool', yaw=0, pitch=3),
     mv('to-balcony', 'proposed', 'room-family-balcony', 'Garden balcony', yaw=100, pitch=12),
     mv('d-pool', 'proposed-dusk', 'pool-main', 'Pool', x=50, y=62),
     NXT('e-next', 'existing', 'rooms-block-exterior', 'Room blocks')]}],
 'assets': a, 'drawings': [],
 'missing': [{'what': 'Planting schedule and species', 'note': 'Data Required'}]}
write_area(landscape)
