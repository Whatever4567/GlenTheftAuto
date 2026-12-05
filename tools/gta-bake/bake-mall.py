#!/usr/bin/env python3
"""v1.2.235: bake the Clyde Shopping Centre walk-in data into world/gta-mall.json.

From OpenStreetMap (ODbL, Geofabrik scotland-latest.osm.pbf), in game x/z metres:
  * the indoor pedestrian ways (covered=yes, indoor=yes, level 0): Sylvannia Way, Carinthia Way, Britannia Way and the cross passage
    -> these are the concourses; the game builds floor / shopfront walls / ceiling along them
  * the level-0 entrance=* nodes that sit on the centre's footprint (way 897327718) -> door positions, with the wall's outward normal
Level 1 (upper deck) ways and entrances, the management-office door and entrances that are not on this footprint are left out.

  python3 tools/gta-bake/bake-mall.py [--pbf scotland.osm.pbf] [--cache extract.json] --out world/gta-mall.json
"""
import argparse, json, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gta-facades'))
from facade_common import load_buildings, ll_to_xz

S, W, N, E = 55.898, -4.411, 55.906, -4.398
FOOT = 897327718
HW = {188983087: 4.5, 1359593838: 3.6, 727464623: 3.6, 188983088: 2.6}   # half widths (m) of the walkable strip per way

def extract(pbf):
    import osmium
    out = []
    for o in osmium.FileProcessor(pbf).with_locations():
        if o.is_node():
            if o.location.valid() and S <= o.location.lat <= N and W <= o.location.lon <= E and 'entrance' in o.tags:
                out.append({'t': 'n', 'id': o.id, 'tags': dict(o.tags), 'll': [o.location.lat, o.location.lon]})
        elif o.is_way() and (o.id == FOOT or o.id in HW):
            out.append({'t': 'w', 'id': o.id, 'tags': dict(o.tags), 'g': [[n.lat, n.lon] for n in o.nodes]})
    return out

def pip(x, z, ring):
    c = False; n = len(ring)
    for i in range(n):
        x1, z1 = ring[i]; x2, z2 = ring[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1: c = not c
    return c

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pbf', default='scotland.osm.pbf'); ap.add_argument('--cache'); ap.add_argument('--out', default='world/gta-mall.json')
    ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    a = ap.parse_args()
    if a.cache and os.path.exists(a.cache): data = json.load(open(a.cache))
    else:
        data = extract(a.pbf)
        if a.cache: json.dump(data, open(a.cache, 'w'))
    hdr, _, _ = load_buildings(a.buildings)
    xz = lambda ll: ll_to_xz(hdr, ll[0], ll[1])
    ways = {e['id']: e for e in data if e['t'] == 'w'}
    ring = [xz(p) for p in ways[FOOT]['g']]
    cors = []
    for wid, hw in HW.items():
        w = ways[wid]; assert w['tags'].get('level') in ('0', None) and w['tags'].get('indoor') == 'yes', wid
        cors.append({'id': wid, 'name': w['tags'].get('name', ''), 'hw': hw, 'pts': [round(v, 1) for p in w['g'] for v in xz(p)]})
    ents = []
    for e in data:
        if e['t'] != 'n' or e['tags'].get('level') not in (None, '0') or 'description' in e['tags']: continue
        x, z = xz(e['ll'])
        best = None
        for i in range(len(ring)):
            ax, az = ring[i]; bx, bz = ring[(i + 1) % len(ring)]; ex, ez = bx - ax, bz - az; L2 = ex * ex + ez * ez or 1
            t = max(0, min(1, ((x - ax) * ex + (z - az) * ez) / L2)); d = math.hypot(x - ax - t * ex, z - az - t * ez)
            if best is None or d < best[0]: best = (d, ex, ez)
        if best[0] > 1.5: continue                      # not on the centre's footprint
        L = math.hypot(best[1], best[2]) or 1; nx, nz = best[2] / L, -best[1] / L
        if pip(x + nx * 2, z + nz * 2, ring): nx, nz = -nx, -nz   # outward normal
        ents.append({'id': e['id'], 'x': round(x, 1), 'z': round(z, 1), 'nx': round(nx, 3), 'nz': round(nz, 3)})
    out = {'src': 'OpenStreetMap contributors (ODbL): indoor pedestrian ways + entrance nodes, footprint way %d' % FOOT, 'cors': cors, 'ents': ents}
    json.dump(out, open(a.out, 'w'), separators=(',', ':')); print(len(cors), 'corridors', len(ents), 'entrances', ents)

if __name__ == '__main__': main()
