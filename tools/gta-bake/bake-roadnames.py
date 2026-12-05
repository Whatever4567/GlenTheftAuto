#!/usr/bin/env python3
"""Bake major road-name labels (trunk/primary/secondary/tertiary with a name) for the GlenTheftAuto minimap into world/gta-roadnames.json.
Each entry: [name, lat, lon, bearing_deg] at the midpoint of a way (one label per ~500 m of road). (c) OpenStreetMap contributors, ODbL."""
import json, math, subprocess, sys, time, urllib.parse, urllib.request
BBOX = (55.848, -4.4575, 55.9355, -4.21964126107074)
EPS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://z.overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter']

def main(out='world/gta-roadnames.json'):
    s, w, n, e = BBOX; res = []; seen = {}
    for iy in range(3):
        for ix in range(4):
            b = '%f,%f,%f,%f' % (s + (n - s) * iy / 3, w + (e - w) * ix / 4, s + (n - s) * (iy + 1) / 3, w + (e - w) * (ix + 1) / 4)
            q = '[out:json][timeout:100];way["highway"~"^(trunk|primary|secondary|tertiary)$"]["name"](%s);out geom;' % b
            for k in range(8):
                try:
                    d = json.loads(subprocess.run(['curl', '-s', '-m', '150', '-A', 'glencraft/1.0', '--data-urlencode', 'data=' + q, EPS[k % len(EPS)]], capture_output=True).stdout); break
                except Exception as ex: print('retry', ex, file=sys.stderr); time.sleep(8 * (k + 1))
            else: continue
            for el in d['elements']:
                g = el.get('geometry') or []
                if len(g) < 2: continue
                L = sum(math.hypot((g[i + 1]['lon'] - g[i]['lon']) * 62000, (g[i + 1]['lat'] - g[i]['lat']) * 111000) for i in range(len(g) - 1))
                if L < 120: continue
                m = len(g) // 2; a, c = g[max(0, m - 1)], g[min(len(g) - 1, m)]
                brg = math.degrees(math.atan2((c['lon'] - a['lon']) * 0.56, c['lat'] - a['lat'])) % 360
                nm = el['tags']['name']; k2 = (nm, round(g[m]['lat'] * 200), round(g[m]['lon'] * 120))
                if k2 in seen: continue
                seen[k2] = 1; res.append([nm, round(g[m]['lat'], 5), round(g[m]['lon'], 5), round(brg)])
            time.sleep(2)
    json.dump(res, open(out, 'w'), separators=(',', ':')); print(len(res), 'labels ->', out)
if __name__ == '__main__': main(*sys.argv[1:])
