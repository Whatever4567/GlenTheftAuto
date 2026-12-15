#!/usr/bin/env python3
"""Fetch every OSM shop/amenity POI of the game map via the OSM API 0.6 /map call in 0.01 deg tiles (Overpass mirrors are down/banned).
(c) OpenStreetMap contributors, ODbL.  python3 fetch-shops-osm.py OUT.json"""
import json, sys, time, urllib.request, concurrent.futures as cf
LAT0, LON0, LAT1, LON1 = 55.848, -4.4575, 55.9355, -4.21964
AM = {'cafe','restaurant','fast_food','pharmacy','bank','post_office','library','pub','bar','dentist','doctors','gym','cinema','bookmaker','vets','clinic','community_centre','nightclub','ice_cream','food_court','kindergarten','school','place_of_worship','townhall','police','fire_station','hospital','social_facility','fuel','car_wash'}
def tile(a):
    la, lo = a; url = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=%.5f,%.5f,%.5f,%.5f' % (lo, la, lo + 0.01, la + 0.01)
    for t in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'GlenTheftAuto-bake/1.0 (game map; frankie)'}); d = json.load(urllib.request.urlopen(req, timeout=90)); break
        except Exception as e:
            err = str(e); time.sleep(3 + 5 * t); d = None
    if d is None: return {'err': err, 'at': a}
    el = d['elements']; nodes = {e['id']: e for e in el if e['type'] == 'node'}; out = []
    for e in el:
        t = e.get('tags') or {}
        if not ('shop' in t or t.get('amenity') in AM or t.get('leisure') in ('fitness_centre', 'sports_centre') or t.get('office')): continue
        if e['type'] == 'node': ll = (e['lat'], e['lon'])
        elif e['type'] == 'way':
            pts = [nodes[n] for n in e['nodes'] if n in nodes]
            if not pts: continue
            ll = (sum(p['lat'] for p in pts) / len(pts), sum(p['lon'] for p in pts) / len(pts))
        else: continue
        out.append({'t': e['type'][0], 'id': e['id'], 'lat': round(ll[0], 6), 'lon': round(ll[1], 6), 'tags': {k: v for k, v in t.items() if k in ('name', 'shop', 'amenity', 'leisure', 'office', 'brand', 'level', 'addr:housenumber', 'addr:street', 'addr:unit', 'opening_hours')}})
    return out
tiles = []; la = LAT0
while la < LAT1:
    lo = LON0
    while lo < LON1: tiles.append((round(la, 5), round(lo, 5))); lo += 0.01
    la += 0.01
res = {}; bad = []
with cf.ThreadPoolExecutor(5) as ex:
    for r in ex.map(tile, tiles):
        if isinstance(r, dict): bad.append(r); continue
        for p in r: res[(p['t'], p['id'])] = p
json.dump({'src': 'OpenStreetMap contributors (ODbL), OSM API 0.6 map tiles', 'pois': list(res.values())}, open(sys.argv[1], 'w'), separators=(',', ':'))
print(len(tiles), 'tiles', len(res), 'pois', len(bad), 'failed', bad[:3])
