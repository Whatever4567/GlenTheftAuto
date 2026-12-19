#!/usr/bin/env python3
"""GLX-EARTHTEX v2 (EAD-3): Real Clydebank CC-BY-SA Photo Facade bake + Frankie map crop.
Reads world/gta-buildings.bin.gz (73,390 OSM footprints) and Skulpter's buildings-ref.json
(7,281 West Dunbartonshire OSM + LiDAR records). Assigns every building inside Frankie's
exact cropped Clydebank rectangle (X: 0..4865, Z: 0..4319 -> 8,842 buildings) one of 18
real perspective-rectified CC-BY-SA Clydebank photographic facade categories."""
import gzip, json, struct, math, sys, collections, os

REPO = sys.argv[1] if len(sys.argv) > 1 else '/workspace/ead3/repo'
REF = sys.argv[2] if len(sys.argv) > 2 else '/workspace/gta-microcube-share/buildings/buildings-ref.json'

# Frankie's exact cropped map rectangle (from template-matching his cropped screenshot against /tmp/gta_full_map.png)
CROP_X0, CROP_X1 = 0.0, 4865.0
CROP_Z0, CROP_Z1 = 0.0, 4319.0

CATS = [
    'none',
    'tenement_red_sandstone',
    'tenement_blonde_sandstone',
    'tenement_red_shopfront',
    'flats_harled_walkup',
    'flats_white_modern',
    'flats_brick_walkup',
    'semi_roughcast_cream',
    'semi_roughcast_white',
    'terrace_sandstone_dalmuir',
    'terrace_brick_modern',
    'cottage_rubble_hardgate',
    'tower_overclad_cream',
    'shop_parade_coop',
    'church_red_sandstone',
    'church_modern_render',
    'civic_ashlar_clydebank',
    'industrial_clad_cbank',
    'school_modern_cbank',
]
CI = {c: i for i, c in enumerate(CATS)}

raw = gzip.open(os.path.join(REPO, 'world/gta-buildings.bin.gz')).read()
hl = struct.unpack_from('<I', raw, 0)[0]; H = json.loads(raw[4:4 + hl]); o = 4 + hl
ol = struct.unpack_from('<I', raw, o)[0]; o += 4
offs = struct.unpack_from('<%dI' % (ol // 4), raw, o); o += ol
dv = raw[o:]; q = H['q']; ntiles = len(offs) - 1

ovr_ids = set()
try:
    J = json.load(open(os.path.join(REPO, 'world/gta-overrides.json')))
    ovr_ids = {e['id'] for e in J.get('b', [])}
except Exception:
    pass

def h01(i, s):
    x = (i * 374761393 + s * 668265263) & 0xffffffff
    x = ((x ^ (x >> 13)) * 1274126177) & 0xffffffff
    return ((x ^ (x >> 16)) & 0xffff) / 65536.0

B = []; ts = [0]
for ti in range(ntiles):
    p, end, k = offs[ti], offs[ti + 1], 0
    while p < end:
        cls, roof, flags, nr = dv[p], dv[p + 1], dv[p + 2], dv[p + 3]
        h = struct.unpack_from('<H', dv, p + 4)[0] / 10.0; p += 12
        ring0 = []
        for r in range(nr):
            n, x, z = struct.unpack_from('<HHH', dv, p); p += 6
            pts = [(x * q, z * q)]
            for _ in range(1, n):
                dx, dz = struct.unpack_from('<hh', dv, p); p += 4; x += dx; z += dz; pts.append((x * q, z * q))
            if r == 0: ring0 = pts
        B.append(dict(id=ti * 4096 + k, cls=cls, roof=roof, flags=flags, h=h, ring=ring0))
        k += 1
    ts.append(len(B))

def geom(pts):
    n = len(pts)
    if n < 3: return 0.0, 0.0, 0.0
    a = cx = cz = 0.0
    for i in range(n):
        x0, z0 = pts[i]; x1, z1 = pts[(i + 1) % n]
        c = x0 * z1 - x1 * z0; a += c; cx += (x0 + x1) * c; cz += (z0 + z1) * c
    if abs(a) < 1e-6:
        cx = sum(p[0] for p in pts) / n; cz = sum(p[1] for p in pts) / n
    else:
        cx /= 3 * a; cz /= 3 * a
    return abs(a) / 2.0, cx, cz

R = json.load(open(REF)); R.pop('_meta', None)
V = lambda v, f: (v.get(f) or [None])[0] if isinstance(v.get(f), list) else v.get(f)
grid = collections.defaultdict(list)
for key, v in R.items():
    c = v.get('c')
    if c: grid[(int(c[0] // 16), int(c[1] // 16))].append(key)

cat = bytearray(len(B))
in_crop = 0
counts = collections.Counter()

for idx, b in enumerate(B):
    area, cx, cz = geom(b['ring'])
    if not (CROP_X0 <= cx <= CROP_X1 and CROP_Z0 <= cz <= CROP_Z1):
        cat[idx] = 0
        continue
    in_crop += 1
    if b['id'] in ovr_ids:
        cat[idx] = 0
        counts['override_kept'] += 1
        continue
    # Match reference record
    bk, bd = None, 64.0
    gx, gz = int(cx // 16), int(cz // 16)
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            for key in grid.get((gx + dx, gz + dz), ()):
                rc = R[key]['c']; d = (rc[0] - cx) ** 2 + (rc[1] - cz) ** 2
                if d < bd: bd, bk = d, key
    v = R.get(bk) if bk else None
    c_name = 'semi_roughcast_cream'
    if v:
        k = v['k']
        wm = (V(v, 'wm') or '').lower()
        wc = (V(v, 'wc') or '').lower()
        era = (V(v, 'era') or '').lower()
        st = (V(v, 's') or '').lower()
        if k == 'tower':
            c_name = 'tower_overclad_cream'
        elif k == 'tenement':
            if 'dumbarton road' in st or 'kilbowie road' in st or 'glasgow road' in st:
                c_name = 'tenement_red_shopfront' if h01(b['id'], 1) < 0.55 else ('tenement_blonde_sandstone' if h01(b['id'], 2) < 0.45 else 'tenement_red_sandstone')
            else:
                c_name = 'tenement_blonde_sandstone' if 'blonde' in wc else 'tenement_red_sandstone'
        elif k == 'flats':
            if 'brick' in wm or 'red' in wc:
                c_name = 'flats_brick_walkup'
            elif 'white' in wc or '1990s' in era or '2000s' in era:
                c_name = 'flats_white_modern'
            else:
                c_name = 'flats_harled_walkup'
        elif k == 'church':
            c_name = 'church_red_sandstone' if 'sandstone' in wm else 'church_modern_render'
        elif k == 'school':
            c_name = 'school_modern_cbank'
        elif k == 'civic':
            c_name = 'civic_ashlar_clydebank'
        elif k == 'shop':
            c_name = 'shop_parade_coop'
        elif k in ('bigshed', 'industrial'):
            c_name = 'industrial_clad_cbank'
        elif k == 'outbuilding' or area < 28:
            c_name = 'industrial_clad_cbank'
        else:
            # Houses: match actual Clydebank estate materials!
            if 'sandstone' in wm or 'beardmore' in st:
                c_name = 'terrace_sandstone_dalmuir' if area >= 70 else 'cottage_rubble_hardgate'
            elif 'village core' in era and h01(b['id'], 5) < 0.28:
                c_name = 'cottage_rubble_hardgate'
            elif 'brick' in wm and not 'harl' in wm:
                c_name = 'terrace_brick_modern'
            elif ('linnvale' in (v.get('l') or '').lower() or 'white' in wc) and h01(b['id'], 7) < 0.55:
                c_name = 'semi_roughcast_white'
            elif 'later 20th' in era or '1980s' in era or '1990s' in era:
                c_name = 'terrace_brick_modern' if h01(b['id'], 9) < 0.55 else 'semi_roughcast_cream'
            else:
                c_name = 'semi_roughcast_cream' if h01(b['id'], 11) < 0.62 else 'semi_roughcast_white'
    else:
        # Buildings inside crop without a buildings-ref entry (e.g. south of Clyde / edge)
        cls, h = b['cls'], b['h']
        if cls == 7 or h >= 24: c_name = 'tower_overclad_cream'
        elif cls == 4: c_name = 'shop_parade_coop'
        elif cls in (5, 8): c_name = 'industrial_clad_cbank'
        elif cls == 6: c_name = 'civic_ashlar_clydebank'
        elif cls == 9: c_name = 'school_modern_cbank'
        elif cls == 1 and h >= 10: c_name = 'tenement_red_sandstone'
        elif cls == 0 and h >= 10: c_name = 'tenement_blonde_sandstone'
        elif h >= 8.5: c_name = 'flats_harled_walkup'
        elif cls == 3: c_name = 'terrace_brick_modern'
        else: c_name = 'semi_roughcast_cream' if h01(b['id'], 13) < 0.6 else 'semi_roughcast_white'
    cat[idx] = CI[c_name]
    counts[c_name] += 1

hdr = json.dumps({'v': 2, 'cats': CATS, 'n': len(B), 'nt': ntiles, 'crop': [CROP_X0, CROP_X1, CROP_Z0, CROP_Z1]}).encode()
out = struct.pack('<4sI', b'EKT2', len(hdr)) + hdr + struct.pack('<%dI' % len(ts), *ts) + bytes(cat)
out_path = os.path.join(REPO, 'world/gta-earthtex.bin.gz')
gzip.open(out_path, 'wb', 9).write(out)
import shutil
shutil.copy(out_path, '/tmp/earth-handoff/map/world/gta-earthtex.bin.gz')
print(f"Baked {out_path} ({os.path.getsize(out_path)} bytes gz). In-crop buildings: {in_crop}/{len(B)}")
for k, n in counts.most_common():
    print(f"  {k:28s}: {n}")
