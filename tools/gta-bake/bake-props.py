#!/usr/bin/env python3
"""v1.2.231: bake Mapillary map features (street lights, poles, traffic lights, signs, benches, bins, junction boxes, bike racks)
for Clydebank town centre into world/gta-props.json.gz.  Only {type, x, z, heading} are stored; no images, no tokens.

Snapping (done here, in game x/z metres): each feature is moved onto the pavement of the nearest drivable OSM road (world/gta-roads.json.gz,
kerb at the way's half width, pavement 2.5 m wide); features inside an OSM building footprint are pushed out to the pavement or dropped.
Height is NOT baked: the game puts every prop on heightAt(x, z) at load time so it follows the smoothed terrain.

  python3 tools/gta-bake/bake-props.py --features features.json --out world/gta-props.json.gz
  python3 tools/gta-bake/bake-props.py --fetch features.json     # downloads the features (token from MAPILLARY_TOKEN_FILE, never stored)

Map features: (c) Mapillary contributors, CC BY-SA 4.0.
"""
import argparse, gzip, json, math, os, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gta-facades'))
from facade_common import load_buildings, ll_to_xz

TOWN = (55.895, -4.415, 55.910, -4.385)   # S, W, N, E
KINDS = ['light', 'pole', 'tlight', 'sign', 'bench', 'bin', 'jbox', 'rack']
# Mapillary object_value prefix -> (kind, pavement offset from the kerb in metres)
MAP = [('object--street-light', 'light', 0.9), ('object--support--utility-pole', 'pole', 1.2),
       ('object--traffic-light', 'tlight', 0.6), ('object--traffic-sign', 'sign', 0.8), ('object--sign--back', 'sign', 0.8),
       ('object--sign--information', 'sign', 0.8), ('object--bench', 'bench', 1.7), ('object--trash-can', 'bin', 1.0),
       ('object--junction-box', 'jbox', 1.6), ('object--bike-rack', 'rack', 1.6)]
REG = ('regulatory--', 'warning--', 'information--')   # tile-less traffic-sign classes (e.g. regulatory--turn-left--g1)

def fetch(path):
    tok = os.environ.get('MAPILLARY_TOKEN', '').strip() or open(os.environ['MAPILLARY_TOKEN_FILE']).read().strip()
    S, W, N, E = TOWN; out = {}
    for i in range(3):
        for j in range(2):
            b = (W + (E - W) * i / 3, S + (N - S) * j / 2, W + (E - W) * (i + 1) / 3, S + (N - S) * (j + 1) / 2)
            qs = urllib.parse.urlencode({'fields': 'id,geometry,object_value,aligned_direction', 'bbox': '%.6f,%.6f,%.6f,%.6f' % b, 'limit': 2000})
            req = urllib.request.Request('https://graph.mapillary.com/map_features?' + qs, headers={'Authorization': 'OAuth ' + tok})
            for f in json.load(urllib.request.urlopen(req, timeout=90)).get('data', []): out[f['id']] = f
    json.dump({'features': list(out.values())}, open(path, 'w')); print('fetched', len(out))

def pip(x, z, ring):
    c = False; n = len(ring)
    for i in range(n):
        x1, z1 = ring[i]; x2, z2 = ring[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1: c = not c
    return c

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--features'); ap.add_argument('--fetch'); ap.add_argument('--out', default='world/gta-props.json.gz')
    ap.add_argument('--buildings', default='world/gta-buildings.bin.gz'); ap.add_argument('--roads', default='world/gta-roads.json.gz')
    a = ap.parse_args()
    if a.fetch: return fetch(a.fetch)
    feats = json.load(open(a.features))['features']
    hdr, blds, _ = load_buildings(a.buildings)
    J = json.loads(gzip.open(a.roads).read())
    segs = []          # (ax, az, bx, bz, hw)
    for rk, fl, hw20, pts in J['w']:
        hw = hw20 / 20.0
        for k in range(len(pts) // 2 - 1):
            segs.append((pts[2 * k] / 10, pts[2 * k + 1] / 10, pts[2 * k + 2] / 10, pts[2 * k + 3] / 10, hw))
    G = 32.0; sg = {}
    for s in segs:
        for gx in range(int((min(s[0], s[2]) - 8) // G), int((max(s[0], s[2]) + 8) // G) + 1):
            for gz in range(int((min(s[1], s[3]) - 8) // G), int((max(s[1], s[3]) + 8) // G) + 1): sg.setdefault((gx, gz), []).append(s)
    bg = {}
    for b in blds:
        xs = [p[0] for p in b['ring']]; zs = [p[1] for p in b['ring']]
        for gx in range(int(min(xs) // G), int(max(xs) // G) + 1):
            for gz in range(int(min(zs) // G), int(max(zs) // G) + 1): bg.setdefault((gx, gz), []).append(b)
    def nearest_road(x, z):
        best = None
        for s in sg.get((int(x // G), int(z // G)), []):
            ex, ez = s[2] - s[0], s[3] - s[1]; L2 = ex * ex + ez * ez or 1
            t = max(0, min(1, ((x - s[0]) * ex + (z - s[1]) * ez) / L2)); px, pz = s[0] + t * ex, s[1] + t * ez
            d = math.hypot(x - px, z - pz)
            if best is None or d - s[4] < best[0] - best[3]: best = (d, px, pz, s[4], ex, ez)
        return best
    def in_bld(x, z):
        return any(pip(x, z, b['ring']) for b in bg.get((int(x // G), int(z // G)), []))
    out, stat, seen = [], {}, set()
    for f in feats:
        v = f.get('object_value', ''); kind = None
        for pre, k, off in MAP:
            if v.startswith(pre): kind, off0 = k, off; break
        if kind is None: continue
        lon, lat = f['geometry']['coordinates']
        x, z = ll_to_xz(hdr, lat, lon); x0, z0 = x, z
        r = nearest_road(x, z); head = None
        if r:
            d, px, pz, hw, ex, ez = r
            if d <= hw + 4.5:
                nx, nz = (x - px) / (d or 1), (z - pz) / (d or 1)
                if d < 1e-6: nx, nz = -ez / math.hypot(ex, ez), ex / math.hypot(ex, ez)
                dd = hw + off0 if d < hw + 0.2 else min(max(d, hw + 0.5), hw + 3.0)
                x, z = px + nx * dd, pz + nz * dd; head = (-nx, -nz)       # faces the road
        if in_bld(x, z):
            stat['in_building'] = stat.get('in_building', 0) + 1
            if not r or not (r[0] <= r[3] + 4.5): stat['dropped_in_building'] = stat.get('dropped_in_building', 0) + 1; continue
            x, z = x0, z0   # try the raw position once more before giving up
            if in_bld(x, z): stat['dropped_in_building'] = stat.get('dropped_in_building', 0) + 1; continue
        ad = f.get('aligned_direction')
        if kind in ('tlight', 'sign') and ad is not None: hx, hz = math.sin(math.radians(ad)), -math.cos(math.radians(ad))
        elif head: hx, hz = head
        elif ad is not None: hx, hz = math.sin(math.radians(ad)), -math.cos(math.radians(ad))
        else: hx, hz = 0.0, -1.0
        key = (kind, round(x / 1.2), round(z / 1.2))
        if key in seen: stat['dup'] = stat.get('dup', 0) + 1; continue
        seen.add(key)
        hd = int(round(math.degrees(math.atan2(hx, -hz)))) % 360        # bearing, 0 = -z (north), 90 = +x (east)
        out += [KINDS.index(kind), int(round(x * 10)), int(round(z * 10)), hd]
        stat[kind] = stat.get(kind, 0) + 1
    doc = {'v': 1, 'k': KINDS, 'unit': 0.1, 'p': out,
           'credit': 'Map features (c) Mapillary contributors, CC BY-SA 4.0; roads and buildings (c) OpenStreetMap contributors (ODbL)'}
    with gzip.GzipFile(a.out, 'wb', 9, mtime=0) as g: g.write(json.dumps(doc, separators=(',', ':')).encode())
    print('props', len(out) // 4, json.dumps(stat), os.path.getsize(a.out), 'bytes')

if __name__ == '__main__': main()
