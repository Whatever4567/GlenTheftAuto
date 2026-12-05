#!/usr/bin/env python3
"""Drop photo facades that are not confidently on a real, street-facing wall of a building tall enough to carry the photo.
Checks per 'bid:edge': building class/height, wall length >= 6 m, the point 4 m in front of the wall mid is open (not inside another footprint),
and no other footprint wall runs within 1 m in front of it (party wall). Rewrites world/facades/index.json + CREDITS.md in place.
Usage: python3 tools/gta-facades/verify-facades.py world/gta-buildings.bin.gz world/facades/index.json"""
import gzip, json, struct, sys, math
bp, ip = sys.argv[1:3]
b = gzip.open(bp).read(); hl = struct.unpack_from('<I', b, 0)[0]; o = 4 + hl; ol = struct.unpack_from('<I', b, o)[0]; o += 4
offs = struct.unpack_from('<%dI' % (ol // 4), b, o); o += ol; D = o
B = {}
for ti in range(len(offs) - 1):
    p = D + offs[ti]; e = D + offs[ti + 1]; idx = 0
    while p < e:
        cls, roof, fl, nr = b[p:p + 4]; h = struct.unpack_from('<H', b, p + 4)[0] / 10; q = p + 12; rings = []
        for r in range(nr):
            n = struct.unpack_from('<H', b, q)[0]; x, z = struct.unpack_from('<HH', b, q + 2); q += 6; pts = [(x * .25, z * .25)]
            for i in range(1, n):
                dx, dz = struct.unpack_from('<hh', b, q); q += 4; x += dx; z += dz; pts.append((x * .25, z * .25))
            rings.append(pts)
        B[ti * 4096 + idx] = (cls, h, rings); idx += 1; p = q
def inside(pt, ring):
    x, z = pt; c = False
    for i in range(len(ring)):
        a, d = ring[i], ring[(i + 1) % len(ring)]
        if (a[1] > z) != (d[1] > z) and x < (d[0] - a[0]) * (z - a[1]) / (d[1] - a[1]) + a[0]: c = not c
    return c
def near(pt, r):
    return [k for k, v in B.items() if abs(v[2][0][0][0] - pt[0]) < 300 and abs(v[2][0][0][1] - pt[1]) < 300 and any(math.hypot(q[0] - pt[0], q[1] - pt[1]) < r + 80 for q in v[2][0])]
j = json.load(open(ip)); keep = {}; why = {}
for k, v in j['map'].items():
    bid, ed = map(int, k.split(':')); cls, h, rings = B[bid]; r = rings[0]; a, c = r[ed], r[(ed + 1) % len(r)]
    L = math.hypot(c[0] - a[0], c[1] - a[1]); mx, mz = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
    nx, nz = (c[1] - a[1]) / L, -(c[0] - a[0]) / L
    cx = sum(p[0] for p in r) / len(r); cz = sum(p[1] for p in r) / len(r)
    if (mx - cx) * nx + (mz - cz) * nz < 0: nx, nz = -nx, -nz
    bad = None
    if cls not in (0, 1, 3, 4, 6, 9) or h < 5.5: bad = 'class/height'
    elif L < 6: bad = 'short wall'
    else:
        for bb in near((mx, mz), 10):
            for ring in B[bb][2][:1]:
                if bb != bid and (inside((mx + nx * 4, mz + nz * 4), ring) or inside((mx + nx * 0.6, mz + nz * 0.6), ring)): bad = 'blocked by building %d' % bb
    if bad: why[k] = bad
    else: keep[k] = v
print(len(j['map']), '->', len(keep), why)
used = []; nm = {}
for k, v in keep.items():
    if v[3] not in used: used.append(v[3])
    nm[k] = [v[0], v[1], v[2], used.index(v[3])]
j['map'] = nm; j['credits'] = [j['credits'][i] for i in used]
json.dump(j, open(ip, 'w'), separators=(',', ':'))
open(ip.replace('index.json', 'CREDITS.md'), 'w').write('# Facade photo credits\n\nEach facade atlas cell is a rectified crop of one of these freely licensed photos (no Google imagery). Registration is approximate.\n\n' + '\n'.join('- %s - %s, %s (%s) %s' % (c['file'], c['by'], c['licence'], c['source'], c['url']) for c in j['credits']) + '\n')
