#!/usr/bin/env python3
"""v1.2.306 GLX-INTERIOR: bake walk-in interior sites (cinema, supermarket) into world/gta-interiors.json.
For each OSM building way: the largest rectangle inside the footprint (aligned with its longest wall, 1 m grid, inset 0.6 m),
the front = the rectangle side nearest the real entrance (OSM entrance node, else a given approach point), and the door offset.
Frame (same as the mall units): cx,cz = middle of the front side; u = along the front; f = outward normal; w x d = width x depth.
Sources: © OpenStreetMap contributors (ODbL). Layout facts: Cinema Treasures (Omniplex Clydebank: 10 screens, 2,530 seats, 200-385 per screen,
square lobby, box office at the front, concessions at the back, two mirror wings of five screens).
  python3 tools/gta-bake/bake-interiors.py --osm /tmp/vz-mall/map3.json --osm /tmp/vz-mall/map4.json
"""
import argparse, json, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gta-facades'))
from facade_common import load_buildings, ll_to_xz
SITES = [
  {'id': 'omniplex', 'way': 897327719, 'kind': 'cinema', 'name': 'OMNIPLEX', 'osm': 1975747348, 'screens': 10, 'seats': 2530},
  {'id': 'asda', 'way': 118929618, 'kind': 'supermarket', 'name': 'ASDA', 'approach': (3504.0, 3480.0)},
]
def pip(x, z, ring):
    c = False; n = len(ring)
    for i in range(n):
        x1, z1 = ring[i]; x2, z2 = ring[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1: c = not c
    return c
def maxrect(grid):
    H = len(grid); Wd = len(grid[0]); h = [0] * Wd; best = (0, 0, 0, 0, 0)
    for r in range(H):
        for c in range(Wd): h[c] = h[c] + 1 if grid[r][c] else 0
        st = []
        for c in range(Wd + 1):
            cur = h[c] if c < Wd else 0; start = c
            while st and st[-1][1] >= cur:
                s0, hh = st.pop(); area = hh * (c - s0)
                if area > best[0]: best = (area, r - hh + 1, s0, r, c - 1)
                start = s0
            st.append((start, cur))
    return best
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--osm', action='append'); ap.add_argument('--out', default='world/gta-interiors.json'); ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    a = ap.parse_args(); hdr, _, _ = load_buildings(a.buildings)
    el = []; [el.extend(json.load(open(f))['elements']) for f in a.osm]
    nodes = {e['id']: e for e in el if e['type'] == 'node'}; ways = {e['id']: e for e in el if e['type'] == 'way'}
    XZ = lambda n: ll_to_xz(hdr, nodes[n]['lat'], nodes[n]['lon'])
    out = []
    for S in SITES:
        w = ways[S['way']]; ring = [XZ(n) for n in w['nodes']]; ring = ring[:-1] if ring[0] == ring[-1] else ring
        ents = [XZ(n) for n in w['nodes'] if (nodes[n].get('tags') or {}).get('entrance')]
        L = max(range(len(ring)), key=lambda i: math.dist(ring[i], ring[(i + 1) % len(ring)]))
        ax, az = ring[L]; bx, bz = ring[(L + 1) % len(ring)]; ang = math.atan2(bz - az, bx - ax); ca, sa = math.cos(ang), math.sin(ang)
        loc = [((x - ax) * ca + (z - az) * sa, -(x - ax) * sa + (z - az) * ca) for x, z in ring]
        u0 = min(p[0] for p in loc) - 1; u1 = max(p[0] for p in loc) + 1; v0 = min(p[1] for p in loc) - 1; v1 = max(p[1] for p in loc) + 1
        G = [[pip(u0 + c + 0.5, v0 + r + 0.5, loc) for c in range(int(u1 - u0))] for r in range(int(v1 - v0))]
        _, r0, c0, r1, c1 = maxrect(G)
        U0, U1, V0, V1 = u0 + c0 + 0.6, u0 + c1 + 1 - 0.6, v0 + r0 + 0.6, v0 + r1 + 1 - 0.6
        P = lambda u, v: (ax + u * ca - v * sa, az + u * sa + v * ca)
        tgt = ents[0] if ents else S['approach']
        sides = [((U0 + U1) / 2, V0, (0, -1)), ((U0 + U1) / 2, V1, (0, 1)), (U0, (V0 + V1) / 2, (-1, 0)), (U1, (V0 + V1) / 2, (1, 0))]
        best = None
        for (mu, mv, n) in sides:
            # distance from target to this side segment
            if n[1]: pa, pb = P(U0, mv), P(U1, mv)
            else: pa, pb = P(mu, V0), P(mu, V1)
            ex, ez = pb[0] - pa[0], pb[1] - pa[1]; t = max(0, min(1, ((tgt[0] - pa[0]) * ex + (tgt[1] - pa[1]) * ez) / (ex * ex + ez * ez)))
            d = math.hypot(tgt[0] - pa[0] - t * ex, tgt[1] - pa[1] - t * ez)
            if best is None or d < best[0]: best = (d, pa, pb, t, n)
        _, pa, pb, t, n = best
        cx, cz = (pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2; wlen = math.dist(pa, pb); ux, uz = (pb[0] - pa[0]) / wlen, (pb[1] - pa[1]) / wlen
        fx, fz = uz, -ux
        if pip(cx + fx * 2, cz + fz * 2, ring): fx, fz = -fx, -fz
        dep = (V1 - V0) if n[1] else (U1 - U0)
        du = (t - 0.5) * wlen
        r = dict(S); r.pop('approach', None)
        r.update({'cx': round(cx, 2), 'cz': round(cz, 2), 'ux': round(ux, 4), 'uz': round(uz, 4), 'fx': round(fx, 4), 'fz': round(fz, 4), 'w': round(wlen, 1), 'd': round(dep, 1), 'du': round(du, 1), 'ent': bool(ents)})
        out.append(r); print(r)
    json.dump({'src': 'OpenStreetMap contributors (ODbL); Cinema Treasures (Omniplex Clydebank facts); baked by tools/gta-bake/bake-interiors.py', 'sites': out}, open(a.out, 'w'), separators=(',', ':'))
if __name__ == '__main__': main()
