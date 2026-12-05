#!/usr/bin/env python3
"""Bake Dalmuir railway details from OpenStreetMap into world/gta-dalmuir.json (game metres, 0.1 m).

railway=rail (tracks), railway=platform / public_transport=platform (platforms), highway=footway (paths; bridge=yes -> footbridge deck),
leisure=park (Dalmuir Park etc.). Overhead-line masts are not mapped in OSM here, so the game derives them along the electrified track.
Station building and the 14-storey flats (building=apartments, building:levels) already come from world/gta-buildings.bin.gz.
(c) OpenStreetMap contributors, ODbL.   Usage: python3 tools/gta-bake/bake-dalmuir.py [--osm dalmuir-osm.json] [--out world/gta-dalmuir.json]
"""
import argparse, json, urllib.parse, urllib.request
BBOX = (55.848, -4.4575, 55.9355, -4.21964126107074); NX, NZ, CELL = 3712, 2432, 4.0
A = '(55.902,-4.448,55.922,-4.405)'
QUERY = ('[out:json][timeout:90];(node["railway"="station"]["name"~"Dalmuir"];way["railway"~"^(rail|platform)$"]%s;way["public_transport"="platform"]%s;'
         'way["leisure"="park"]%s;way["highway"="footway"]%s;);out geom;') % (A, A, A, A)

def xz(p):
    s, w, n, e = BBOX
    return [round((p['lon'] - w) / (e - w) * NX * CELL, 1), round((n - p['lat']) / (n - s) * NZ * CELL, 1)]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--osm'); ap.add_argument('--out', default='world/gta-dalmuir.json'); a = ap.parse_args()
    if a.osm: d = json.load(open(a.osm))
    else: d = json.loads(urllib.request.urlopen(urllib.request.Request('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': QUERY}).encode(), {'User-Agent': 'glencraft/1.0'}), timeout=120).read())
    out = {'rail': [], 'platform': [], 'foot': [], 'bridge': [], 'park': [], 'station': None, 'attribution': 'Railway and paths (c) OpenStreetMap contributors (ODbL)'}
    for e in d['elements']:
        t = e.get('tags', {})
        if e['type'] == 'node': out['station'] = xz(e); continue
        pts = [xz(p) for p in e.get('geometry', [])]
        if len(pts) < 2: continue
        flat = [round(v, 1) for p in pts for v in p]
        if t.get('railway') == 'rail' and t.get('service') not in ('siding', 'yard'): out['rail'].append(flat)
        elif t.get('railway') == 'platform' or t.get('public_transport') == 'platform': out['platform'].append({'closed': pts[0] == pts[-1], 'pts': flat})
        elif t.get('leisure') == 'park': out['park'].append(flat)
        elif t.get('highway') == 'footway': (out['bridge'] if t.get('bridge') else out['foot']).append(flat)
    json.dump(out, open(a.out, 'w'), separators=(',', ':'))
    print({k: (len(v) if isinstance(v, list) else v) for k, v in out.items() if k != 'attribution'})

if __name__ == '__main__': main()
