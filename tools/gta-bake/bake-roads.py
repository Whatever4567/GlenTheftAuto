#!/usr/bin/env python3
"""Bake the drivable OSM road network of the GlenTheftAuto map into world/gta-roads.json.gz.
Only real roads: motorway..residential, unclassified, living_street and their links. Service, parking aisles, footways, paths, tracks,
cycleways, steps, pedestrian areas, tunnels and areas are NOT baked, so nothing is drawn over car parks or open ground.
File: gzip JSON {"v":1,"w":[[rank,flags,widthDm,[x,z,...dm ints...]],...],"j":[[x,z,maxHalfWidth]...junction nodes (3+ road ends meet) in game metres]}
 flags: 1 oneway, 2 roundabout, 4 give-way bar at the START end, 8 give-way bar at the END end, 16 bridge
Same bbox and projection as gta-clyde-glasgow.bin.gz. (c) OpenStreetMap contributors, ODbL.
Usage: python3 tools/gta-bake/bake-roads.py [out]"""
import gzip, json, math, subprocess, sys, time
BBOX = (55.848, -4.4575, 55.9355, -4.21964126107074); NX, NZ, CELL = 3712, 2432, 4.0
EPS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://z.overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter']
RANK = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 6, 'living_street': 7}
WID = {0: 7.6, 1: 7.4, 2: 7.4, 3: 7.0, 4: 6.4, 5: 5.8, 6: 5.6, 7: 4.4}
HW = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$'

def to_xz(lat, lon):
    s, w, n, e = BBOX
    return ((lon - w) / (e - w) * NX * CELL, (n - lat) / (n - s) * NZ * CELL)

def overpass(q):
    for k in range(10):
        r = subprocess.run(['curl', '-s', '-m', '170', '-A', 'glencraft-road-baker/1.0', '--data-urlencode', 'data=' + q, EPS[k % len(EPS)]], capture_output=True)
        try: return json.loads(r.stdout)
        except Exception: print('retry', k, file=sys.stderr); time.sleep(6 * (k + 1))
    raise SystemExit('overpass failed')

def main(out='world/gta-roads.json.gz'):
    s, w, n, e = BBOX; ways = {}
    for iy in range(4):
        for ix in range(5):
            b = '%f,%f,%f,%f' % (s + (n - s) * iy / 4, w + (e - w) * ix / 5, s + (n - s) * (iy + 1) / 4, w + (e - w) * (ix + 1) / 5)
            d = overpass('[out:json][timeout:120];way["highway"~"%s"]["area"!="yes"]["tunnel"!~"."]["access"!~"^(private|no)$"](%s);out geom;' % (HW, b))
            for el in d['elements']: ways[el['id']] = el
            print(iy, ix, len(ways), file=sys.stderr); time.sleep(1.5)
    inc = {}          # node -> [(way id, interior?)]
    for wid, el in ways.items():
        ns = el['nodes']
        for i, nd in enumerate(ns): inc.setdefault(nd, []).append((wid, 0 < i < len(ns) - 1))
    def info(el):
        t = el['tags']; h = t['highway']; link = h.endswith('_link'); h = h.replace('_link', ''); r = RANK[h]
        ow = t.get('oneway') in ('yes', '1', 'true') or t.get('junction') == 'roundabout' or h == 'motorway'
        wd = WID[r] if not link else 4.2
        try: wd = float(str(t['width']).split()[0])
        except Exception:
            try: wd = max(3.2, float(t['lanes']) * 3.1 * (1 if ow else 1.0))
            except Exception:
                if ow and not link and r >= 2: wd = max(4.2, wd * 0.72)
        return r + (0.5 if link else 0), ow, max(3.0, min(wd, 16.0)), t.get('junction') == 'roundabout', 'bridge' in t
    res = []; juncs = {}
    for wid, el in ways.items():
        g = el.get('geometry') or []
        if len(g) < 2: continue
        rk, ow, wd, rb, br = info(el); ns = el['nodes']; fl = (1 if ow else 0) | (2 if rb else 0) | (16 if br else 0)
        for end, nd in ((0, ns[0]), (1, ns[-1])):
            for ow2, interior in inc[nd]:
                if ow2 == wid: continue
                o = ways[ow2]; orank = info(o)[0]
                if (interior and orank <= rk + 0.01) or orank < rk - 0.01:
                    if wd >= 4.0 and not rb: fl |= 4 if end == 0 else 8
                    break
        pts = []
        for p in g:
            x, z = to_xz(p['lat'], p['lon']); pts += [round(x * 10), round(z * 10)]
        res.append([rk, fl, round(wd * 10), pts])
    for nd, l in inc.items():
        if sum(2 if i else 1 for _, i in l) >= 3:
            # position from any incident way
            wid, _ = l[0]; el = ways[wid]; i = el['nodes'].index(nd); p = el['geometry'][i]; x, z = to_xz(p['lat'], p['lon']); mh = max(info(ways[a])[2] for a, _ in l) / 2; juncs[nd] = [round(x, 1), round(z, 1), round(mh, 1)]
    json.dump({'v': 1, 'w': res, 'j': list(juncs.values())}, gzip.open(out, 'wt'), separators=(',', ':'))
    print(len(res), 'ways', len(juncs), 'junctions ->', out)
if __name__ == '__main__': main(*sys.argv[1:])
