#!/usr/bin/env python3
"""Stage 3: every building gets 8 bytes of facade params -> world/gta-facades-params.bin.gz (keyed by building order in gta-buildings.bin.gz).
Photo-derived fields (parse_facades.py) win; otherwise inferred from OSM tags, LiDAR height, shop POIs and nearby photo-parsed buildings of the
same style, then seeded per building so no two are identical.

Record (8 bytes):
  b0 style(3) | wallmat(3)<<3 | shop(1)<<6 | photo(1)<<7
  b1 wall colour idx(5) | frame idx(3)<<5
  b2 floors-1(4) | chimney(1)<<4 | dormer(1)<<5 | gf height code(2)<<6   (gf = 2.7, 3.2, 3.8, 4.4 m)
  b3 bay code(5) (bay = 1.6 + 0.16k m) | win width code(3)<<5 (frac = 0.28 + 0.08k)
  b4 win height code(4) (m = 0.6 + 0.12k) | sill code(2)<<4 (0.5, 0.8, 1.0, 2.6 m) | door type(2)<<6 (0 none, 1 single, 2 close, 3 double)
  b5 door pos(4) (fraction of the street wall, k/15) | shop colour(4)<<4
  b6 confidence 0..3: colour | grid<<2 | shop<<4 | door<<6
  b7 reserved (0). Per-building jitter of bay/window sizes is seeded in the game from the building index, so it costs no bytes.
File: b'GFP1', u32 n, u32 nTiles, u32 tileStart[nTiles+1], n*8 bytes; gzip."""
import gzip, json, math, os, struct, sys, hashlib
sys.path.insert(0, os.path.dirname(__file__))
from facade_common import load_buildings, WALL_PALETTE, SHOP_PALETTE, STYLES, WALLMATS, nearest

T, MF, SH, TE, SE, TO, IN, CI = range(8)
DEF = {  # style: stH, gf, bay, winW frac, winH m, sill, door, colours, frames, wallmat
    T:  (3.3, 3.6, 3.2, 0.38, 1.9, 0.9, 2, [0, 1, 2, 3], [0, 0, 1, 6], 0),
    MF: (2.8, 2.8, 3.0, 0.45, 1.3, 0.9, 1, [8, 9, 10, 12, 16, 19, 20], [0, 2, 0, 7], 1),
    SH: (3.6, 4.4, 4.0, 0.60, 1.4, 0.9, 0, [11, 12, 30, 20, 9], [2, 7, 0, 2], 3),
    TE: (2.7, 2.7, 2.8, 0.45, 1.25, 0.85, 1, [8, 9, 10, 11, 12, 16, 24], [0, 0, 2, 4], 1),
    SE: (2.7, 2.7, 3.0, 0.45, 1.25, 0.85, 1, [8, 9, 10, 12, 16, 17, 20, 24], [0, 0, 2, 5], 1),
    TO: (2.8, 3.0, 2.8, 0.55, 1.2, 0.9, 3, [8, 24, 30, 13, 10], [2, 0, 7, 2], 3),
    IN: (4.5, 4.5, 6.0, 0.30, 0.7, 2.6, 3, [12, 13, 26, 27, 28, 14], [2, 7, 2, 3], 4),
    CI: (4.0, 4.4, 3.5, 0.45, 2.2, 0.9, 3, [0, 2, 4, 20, 21], [1, 2, 0, 1], 0)}
BRICK = {16, 17, 18, 19, 22, 29}; STONE = {0, 1, 2, 3, 4, 5, 6, 7}; HARL = {8, 9, 10, 11, 12, 24, 25}

ALLOWED = {T: [0, 1, 2, 3, 4, 5, 6, 7, 12, 20, 21], CI: [0, 1, 2, 3, 4, 20, 21, 12], SH: list(range(8, 22)) + [24, 30], TO: [8, 9, 10, 11, 12, 13, 24, 30, 26]}
def photo_colour(rgb, st):
    """Geograph shots are often dull/overcast: lift exposure and chroma to a typical facade, then snap to the style's palette subset."""
    y = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2]; k = max(1.0, min(2.4, 170.0 / max(1.0, y)))
    m = sum(rgb) / 3; c = tuple(min(255, max(0, (m + (v - m) * 1.35) * k)) for v in rgb); al = ALLOWED.get(st)   # undo haze: +35% chroma
    if not al: return nearest(WALL_PALETTE, c)
    return al[nearest([WALL_PALETTE[i] for i in al], c)]

def h32(*a): return int.from_bytes(hashlib.md5(('%r' % (a,)).encode()).digest()[:4], 'little')
def pip(x, z, ring):
    c = False; n = len(ring)
    for i in range(n):
        ax, az = ring[i]; bx, bz = ring[(i + 1) % n]
        if (az > z) != (bz > z) and x < ax + (z - az) * (bx - ax) / (bz - az): c = not c
    return c

def rlev(tg):
    try: return float((tg.get('roof:levels') or '0').split(';')[0])
    except ValueError: return 0

def style_of(b, tg):
    bt = tg.get('building', 'yes'); h = b['h']; cls = b['cls']
    if cls == 7 or h >= 24: return TO
    if cls in (5, 8): return IN
    if cls in (6, 9): return CI
    if cls == 4: return SH if h < 16 else MF
    if cls in (0, 1): return T
    if bt in ('terrace',): return TE
    if bt in ('semidetached_house', 'semi'): return SE
    if bt in ('apartments', 'residential', 'flats') or h >= 9: return MF
    if bt in ('house', 'detached', 'bungalow'): return SE
    return TE if b['area'] < 75 else SE

def main(bpath, tags_path, pois_path, parsed_path, out, report):
    hdr, blds, tstart = load_buildings(bpath)
    G = 16.0; grid = {}
    for b in blds: grid.setdefault((int(b['c'][0] // G), int(b['c'][1] // G)), []).append(b['gi'])
    def near(x, z, r):
        for gx in range(int((x - r) // G), int((x + r) // G) + 1):
            for gz in range(int((z - r) // G), int((z + r) // G) + 1): yield from grid.get((gx, gz), [])
    tags = [{} for _ in blds]
    for x, z, tg in json.load(open(tags_path)):
        best = None
        for gi in near(x, z, 6):
            d = math.hypot(blds[gi]['c'][0] - x, blds[gi]['c'][1] - z)
            if d < 4 and (best is None or d < best[0]): best = (d, gi)
        if best: tags[best[1]] = tg
    shop_poi = {}
    for x, z, kind, name in (json.load(open(pois_path)) if os.path.exists(pois_path) else []):
        for gi in near(x, z, 40):
            if math.hypot(blds[gi]['c'][0] - x, blds[gi]['c'][1] - z) < 60 and pip(x, z, blds[gi]['ring']): shop_poi[gi] = name or kind; break
    parsed = {}
    for r in json.load(open(parsed_path)):
        q = r['colour_conf'] + r['grid_conf'] + r.get('shop_conf', 0) + 2 * r['face']
        if r['gi'] not in parsed or q > parsed[r['gi']]['_q']: r['_q'] = q; parsed[r['gi']] = r
    styles = [style_of(b, tags[b['gi']]) for b in blds]
    photo_by_style = {}
    for gi, r in parsed.items(): photo_by_style.setdefault(styles[gi], []).append(gi)
    pg = {}
    for gi in parsed: pg.setdefault((int(blds[gi]['c'][0] // 64), int(blds[gi]['c'][1] // 64)), []).append(gi)
    def photo_neigh(b, st):
        best = None; cx, cz = b['c']
        for gx in range(int(cx // 64) - 1, int(cx // 64) + 2):
            for gz in range(int(cz // 64) - 1, int(cz // 64) + 2):
                for gi in pg.get((gx, gz), []):
                    if styles[gi] != st or gi == b['gi']: continue
                    d = math.hypot(blds[gi]['c'][0] - cx, blds[gi]['c'][1] - cz)
                    if d < 70 and (best is None or d < best[0]): best = (d, gi)
        return parsed[best[1]] if best else None
    rec = bytearray(); st_n = {'photo': 0, 'neighbour': 0, 'osm_colour': 0, 'inferred': 0, 'shop': 0, 'shop_poi': 0}; style_n = [0] * 8
    for b in blds:
        gi = b['gi']; tg = tags[gi]; st = styles[gi]; style_n[st] += 1; hv = h32(gi)
        stH, gf, bay, ww, wh, sill, door, cols, frames, wm = DEF[st]
        rnd = lambda k, n: (h32(gi, k) % n)
        jit = lambda k, a: 1 + ((h32(gi, k) % 1000) / 1000 - 0.5) * a
        colour = cols[rnd('c', len(cols))] if st != T else ([4, 5, 6, 7] if b['cls'] == 1 else [0, 1, 2, 3])[rnd('c', 4)]
        cc = gc = sc = dc = 0; shop = st == SH; shopc = rnd('sc', 16); door_s = (rnd('d', 15) + 0.5) / 15 if st in (TE, SE, MF) else 0.5; photo = 0
        if b['flags'] & 2: colour = nearest(WALL_PALETTE, b['col']); cc = 2; st_n['osm_colour'] += 1
        if gi in shop_poi: shop = True; shopc = h32(shop_poi[gi]) % 16; sc = 2; st_n['shop_poi'] += 1
        r = parsed.get(gi); src = r or photo_neigh(b, st)
        if src:
            w8 = 1.0 if r else 0.0
            if src['colour_conf'] >= (1 if r else 2) and not (b['flags'] & 2): colour = photo_colour(src['colour_rgb'], st); cc = src['colour_conf'] if r else 1
            if src['grid_conf'] >= 1:
                if src.get('bay_ratio') and 0.55 < src['bay_ratio'] < 1.7: bay = max(2.0, min(6.0, src['bay_ratio'] * stH))
                if src.get('win_w'): ww = max(0.25, min(0.85, src['win_w']))
                if src.get('win_h'): wh = max(0.7, min(2.3, src['win_h'] * stH))
                gc = src['grid_conf'] if r else 1
            if r:
                photo = 1
                if r.get('shop_conf', 0) >= 2 and not sc: shop = r['shop']; sc = r['shop_conf']
                if r.get('shop') and 'shop_colour' in r: shopc = r['shop_colour']
                if 'door_s' in r: door_s = r['door_s']; dc = r['door_conf']
            st_n['photo' if r else 'neighbour'] += 1
        elif not (b['flags'] & 2): st_n['inferred'] += 1
        st_n['shop'] += shop
        wall_h = max(2.5, b['h'] - (2.2 if b['roof'] else 0.3) - b['mh'])
        if st in (T, TE, SE, MF) and wall_h > 0: floors = max(2 if b['h'] >= 5 else 1, min(7, round(b['h'] / 3.2)))     # LiDAR height / ~3.2 m per storey (height includes the roof)
        else: floors = max(1, min(16, round((wall_h - gf) / stH) + 1)) if wall_h > gf else 1
        if st == IN: floors = 1 if wall_h < 9 else 2
        if colour in BRICK and wm in (0, 1): wm = 2
        elif colour in STONE and wm in (1, 3): wm = 0
        elif colour in HARL and wm == 0 and st not in (T, CI): wm = 1
        if st == IN and b['cls'] == 8: wm = 5
        roof = tg.get('roof:shape', ''); chim = int(st in (T, TE, SE) and b['roof'] > 0); dorm = int(roof == 'dormer' or rlev(tg) > 0)
        gfc = min(3, max(0, round((gf - 2.7) / 0.57))); bayc = min(31, max(0, round((bay - 1.6) / 0.16))); wwc = min(7, max(0, round((ww - 0.28) / 0.08)))
        whc = min(15, max(0, round((wh - 0.6) / 0.12))); sillc = {0.5: 0, 0.8: 1, 0.85: 1, 0.9: 1, 1.0: 2}.get(sill, 3 if sill > 2 else 1)
        frame = frames[rnd('f', len(frames))]
        rec += bytes([st | wm << 3 | int(shop) << 6 | photo << 7, colour | frame << 5, (floors - 1) | chim << 4 | dorm << 5 | gfc << 6,
                      bayc | wwc << 5, whc | sillc << 4 | door << 6, min(15, int(door_s * 15)) | shopc << 4, cc | gc << 2 | sc << 4 | dc << 6, 0])
    head = b'GFP1' + struct.pack('<II', len(blds), len(tstart) - 1) + struct.pack('<%dI' % len(tstart), *tstart)
    data = gzip.compress(head + bytes(rec), 9); open(out, 'wb').write(data)
    st_n.update({'buildings': len(blds), 'bytes_gz': len(data), 'bytes_raw': len(head) + len(rec), 'styles': dict(zip(STYLES, style_n)),
                 'photo_walls_parsed': len(parsed)})
    json.dump(st_n, open(report, 'w'), indent=1); print(json.dumps(st_n))
    credits = {}
    for r in parsed.values(): credits[r['photo']] = (r['by'], r['lic'], r['page'])
    return credits

if __name__ == '__main__':
    cr = main(*sys.argv[1:7])
    if len(sys.argv) > 7:
        with open(sys.argv[7], 'w') as f:
            f.write('# Facade params photo credits\n\nBuilding facade parameters (wall colour, window grid, shopfront, door) in world/gta-facades-params.bin.gz were measured '
                    'automatically from these freely licensed photos. No photo pixels are shipped and no Google imagery is used.\n\n')
            for k, (by, lic, page) in sorted(cr.items()): f.write('- %s - %s, %s %s\n' % (k.replace('File:', ''), by, lic, page))
