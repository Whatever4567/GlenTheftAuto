#!/usr/bin/env python3
"""Bake the real trees of the GlenTheftAuto map from OpenStreetMap (Overpass API) into world/gta-trees.bin.gz.

Only trees OSM actually maps are kept:
  natural=tree            one tree per node (height / leaf_type / genus read when present)
  natural=tree_row        a tree every ~8 m along the line
  natural=wood, landuse=forest, leisure=park   sparse trees inside the mapped polygon (wood/forest ~1 per 120 m2, park ~1 per 700 m2)
No random scatter outside mapped areas. Same bbox and projection as gta-clyde-glasgow.bin.gz.

File: 4-byte header length, JSON header, then N x 6 bytes: u16 x, u16 z (0.5 m units, game metres), u8 kind (0 broadleaf, 1 conifer), u8 height (0.5 m units, 0 = unknown).
(c) OpenStreetMap contributors, ODbL.   Usage: python3 tools/gta-bake/bake-trees.py [--out world/gta-trees.bin.gz]
"""
import argparse, gzip, json, math, random, struct, sys, time, urllib.parse, urllib.request
BBOX = (55.848, -4.4575, 55.9355, -4.21964126107074); NX, NZ, CELL = 3712, 2432, 4.0

EPS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://z.overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter']

def to_xz(lat, lon):
    s, w, n, e = BBOX
    return ((lon - w) / (e - w) * NX * CELL, (n - lat) / (n - s) * NZ * CELL)

def overpass(q):
    # curl is far more reliable than urllib against overpass-api.de from some hosts (TLS EOFs)
    import subprocess
    for k in range(8):
        r = subprocess.run(['curl', '-s', '-m', '170', '-A', 'glencraft-tree-baker/1.0', '--data-urlencode', 'data=' + q, EPS[k % len(EPS)]], capture_output=True)
        try:
            return json.loads(r.stdout)
        except Exception as e:
            print('retry', k, r.stdout[:80], file=sys.stderr); time.sleep(6 * (k + 1))
    raise SystemExit('overpass failed')

def pip(pt, ring):
    x, z = pt; ins = False; n = len(ring)
    for i in range(n):
        x1, z1 = ring[i]; x2, z2 = ring[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1) + x1: ins = not ins
    return ins

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--out', default='world/gta-trees.bin.gz'); a = ap.parse_args()
    s, w, n, e = BBOX; els = {}
    ny, nx = 6, 8
    for iy in range(ny):
        for ix in range(nx):
            b = '%f,%f,%f,%f' % (s + (n - s) * iy / ny, w + (e - w) * ix / nx, s + (n - s) * (iy + 1) / ny, w + (e - w) * (ix + 1) / nx)
            q = ('[out:json][timeout:120];(node["natural"="tree"](%s);way["natural"="tree_row"](%s);way["natural"="wood"](%s);way["landuse"="forest"](%s);way["leisure"="park"](%s);'
                 'relation["natural"="wood"](%s);relation["landuse"="forest"](%s);relation["leisure"="park"](%s););out geom;') % ((b,) * 8)
            for el in overpass(q)['elements']: els[(el['type'], el['id'])] = el
            time.sleep(2)
            print('chunk', iy, ix, len(els), file=sys.stderr)
    rnd = random.Random(1524); trees = []
    def add(lat, lon, tags, jitter=0):
        x, z = to_xz(lat, lon)
        if not (0 <= x < NX * CELL and 0 <= z < NZ * CELL): return
        con = 1 if (tags.get('leaf_type') == 'needleleaved' or tags.get('genus') in ('Pinus', 'Picea', 'Abies', 'Larix')) else 0
        try: h = int(min(120, float(str(tags.get('height', '0')).split()[0]) * 2))
        except Exception: h = 0
        trees.append((round(x * 2), round(z * 2), con, h))
    for el in els.values():
        t = el.get('tags', {})
        if el['type'] == 'node': add(el['lat'], el['lon'], t); continue
        if t.get('natural') == 'tree_row' and 'geometry' in el:
            pts = [to_xz(p['lat'], p['lon']) for p in el['geometry']]; carry = 0
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                L = math.hypot(bx - ax, bz - az); d = carry
                while d < L:
                    f = d / L; trees.append((round((ax + (bx - ax) * f) * 2), round((az + (bz - az) * f) * 2), 0, 0)); d += 8
                carry = d - L
            continue
        rings = []
        if el['type'] == 'way' and 'geometry' in el: rings.append(('outer', [to_xz(p['lat'], p['lon']) for p in el['geometry']]))
        elif el['type'] == 'relation':
            for m in el.get('members', []):
                if m.get('geometry') and m.get('role') in ('outer', 'inner'): rings.append((m['role'], [to_xz(p['lat'], p['lon']) for p in m['geometry']]))
        inner = [r for k, r in rings if k == 'inner']; park = t.get('leisure') == 'park'; per = 700 if park else 120
        for k, r in rings:
            if k != 'outer' or len(r) < 4: continue
            xs = [p[0] for p in r]; zs = [p[1] for p in r]; st = math.sqrt(per); cnt = 0
            gx = min(xs)
            while gx < max(xs) and cnt < 500:
                gz = min(zs)
                while gz < max(zs) and cnt < 500:
                    p = (gx + rnd.random() * st, gz + rnd.random() * st)
                    if pip(p, r) and not any(pip(p, h) for h in inner):
                        trees.append((round(p[0] * 2), round(p[1] * 2), 1 if (not park and rnd.random() < 0.35) else 0, 0)); cnt += 1
                    gz += st
                gx += st
    seen = set(); out = []
    for t in trees:                                              # drop duplicates closer than 1 m
        k = (t[0] // 2, t[1] // 2)
        if k in seen or not (0 <= t[0] < 65536 and 0 <= t[1] < 65536): continue
        seen.add(k); out.append(t)
    hdr = json.dumps({'v': 1, 'n': len(out), 'unit': 0.5, 'bbox': BBOX, 'attribution': 'Trees (c) OpenStreetMap contributors (ODbL)'}).encode()
    body = b''.join(struct.pack('<HHBB', *t) for t in out)
    with gzip.open(a.out, 'wb', 9) as f: f.write(struct.pack('<I', len(hdr)) + hdr + body)
    print(len(out), 'trees ->', a.out)

if __name__ == '__main__': main()
