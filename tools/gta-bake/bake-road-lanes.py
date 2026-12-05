#!/usr/bin/env python3
"""v1.2.234: OSM lane data for Kilbowie Road (A8014, Clydebank) -> world/gta-road-lanes.json (ODbL, (c) OpenStreetMap contributors).
Each entry: [lanes, oneway(0/1), x0, z0, x1, z1, ...] in world metres. The game matches its road ribbons to these polylines to draw OSM lane lines
and a darker asphalt on that road. Needs network (Overpass).

  python3 tools/gta-bake/bake-road-lanes.py --out world/gta-road-lanes.json
"""
import argparse, json, os, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gta-facades'))
from facade_common import load_buildings, ll_to_xz

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--out', default='world/gta-road-lanes.json'); ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    ap.add_argument('--osm-json', help='Overpass JSON saved earlier (out tags geom), skips the network'); ap.add_argument('--name', default='Kilbowie Road'); ap.add_argument('--bbox', default='55.895,-4.43,55.925,-4.39')
    a = ap.parse_args()
    hdr = load_buildings(a.buildings)[0]
    q = '[out:json][timeout:40];way["name"="%s"]["highway"](%s);out tags geom;' % (a.name, a.bbox)
    d = json.load(open(a.osm_json)) if a.osm_json else None
    for ep in () if d else ('https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'):
        try:
            req = urllib.request.Request(ep, urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'glencraft-facade-baker/1.0'})
            d = json.load(urllib.request.urlopen(req, timeout=90)); break
        except Exception as e: print('overpass', ep, 'failed', type(e).__name__)
    if d is None: sys.exit('Overpass unavailable')
    out = []
    for e in d['elements']:
        t = e['tags']
        if t.get('bridge') == 'yes': continue
        ow = 1 if t.get('oneway') == 'yes' else 0
        lanes = int(t['lanes']) if t.get('lanes', '').isdigit() else 2
        pts = []
        for g in e['geometry']:
            x, z = ll_to_xz(hdr, g['lat'], g['lon']); pts += [round(x, 1), round(z, 1)]
        out.append([lanes, ow] + pts)
    json.dump({'name': a.name, 'src': 'OpenStreetMap contributors (ODbL)', 'ways': out}, open(a.out, 'w'), separators=(',', ':'))
    print(len(out), 'ways ->', a.out)

if __name__ == '__main__': main()
