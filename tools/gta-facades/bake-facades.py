#!/usr/bin/env python3
"""Bake real street-level facade photos into texture atlases for GlenTheftAuto (Clydebank). No API key needed.

Sources (free to read, CC-licensed, no Google imagery):
  commons    Wikimedia Commons geotagged photos (many are Geograph, CC BY-SA 2.0). Camera position and compass heading come
             from the file's {{Location|lat|lon|...heading:N}} template; author and licence from the API's extmetadata.
  kartaview  KartaView (OpenStreetCam) public API v2, https://api.kartaview.org/2.0/photo/ (CC BY-SA 4.0).
  mapillary  optional, only when MAPILLARY_TOKEN is set (CC BY-SA 4.0).

  python3 tools/gta-facades/bake-facades.py --out world/facades          # commons + kartaview
  python3 tools/gta-facades/bake-facades.py --selftest                   # maths check, no network

How a facade is made: a photo claims the building wall that its compass ray hits (4-45 m ahead, wall facing the camera,
not too oblique). Geotags are only good to ~10-50 m, so the camera is re-placed on that ray in front of the wall (6-30 m
back) and every pixel of the wall rectangle (6 m high, the wall's whole length) is ray-cast into the photo (pinhole,
62 degree horizontal FOV, camera 1.6 m up). Only walls beside the named main streets (Overpass geometry) are baked.
One photo per wall, one wall per photo. Cells are 256x128 px in 2048x1024 webp atlases; index.json carries per-photo
credits. Needs: numpy, Pillow.
"""
import argparse, gzip, html, io, json, math, os, re, struct, sys, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image

CELL_W, CELL_H = 256, 128          # one facade cell: the wall's full length x 6 m high (ground up)
FACADE_H_M = 6.0
ATLAS_W, ATLAS_H = 2048, 1024
CAM_H, HFOV = 1.6, 62.0
UA = 'glencraft-facade-baker/1.0 (https://github.com/Whatever4567/glencraft)'
STREETS = ['Kilbowie Road', 'Dumbarton Road', 'Glasgow Road', 'Alexander Street', 'Chalmers Street', 'Sylvania Way']
OK_LIC = re.compile(r'^(CC BY(-SA)? \d\.\d|CC0|Public domain|PD)', re.I)

def load_buildings(path):
    b = gzip.open(path).read()
    hl = struct.unpack('<I', b[:4])[0]; hdr = json.loads(b[4:4 + hl]); o = 4 + hl
    ol = struct.unpack('<I', b[o:o + 4])[0]; o += 4
    offs = struct.unpack('<%dI' % (ol // 4), b[o:o + ol]); o += ol
    data = b[o:]; q = hdr['q']; out = []
    for ti in range(len(offs) - 1):
        p = offs[ti]; end = offs[ti + 1]; k = 0
        while p < end:
            cls, roof, flags, nr = data[p], data[p + 1], data[p + 2], data[p + 3]
            h = struct.unpack_from('<H', data, p + 4)[0] / 10
            p += 12; rings = []
            for r in range(nr):
                n, x, z = struct.unpack_from('<HHH', data, p); p += 6
                pts = [(x * q, z * q)]
                for i in range(1, n):
                    dx, dz = struct.unpack_from('<hh', data, p); p += 4; x += dx; z += dz; pts.append((x * q, z * q))
                rings.append(pts)
            out.append({'id': ti * 4096 + k, 'cls': cls, 'h': h, 'ring': rings[0]}); k += 1
    return hdr, out

def ll_to_xz(hdr, lat, lon):
    s, w, n, e = hdr['bbox']
    return ((lon - w) / (e - w) * hdr['NX'] * hdr['cell'], (n - lat) / (n - s) * hdr['NZ'] * hdr['cell'])

def edge_frames(ring):
    """(edge index, mid, left-to-right dir seen from outside, outward normal, length) for each wall."""
    n = len(ring); a2 = sum(ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1] for i in range(n))
    for i in range(n):
        ax, az = ring[i]; bx, bz = ring[(i + 1) % n]; L = math.hypot(bx - ax, bz - az)
        if L < 5: continue
        dx, dz = (bx - ax) / L, (bz - az) / L
        nx, nz = dz, -dx                                          # outward normal when the ring winds with positive (x,z) area
        if a2 < 0: nx, nz = -nx, -nz
        yield i, ((ax + bx) / 2, (az + bz) / 2), (nz, -nx), (nx, nz), L

def rectify(img, cam_xz, heading_deg, wall_mid, wall_dir, wall_len, hfov=HFOV, cam_h=CAM_H, max_bad=0.18):
    """Flat photo -> CELL_H x CELL_W wall texture, or None. World: x east, z south (compass north = -z)."""
    H, W = img.shape[:2]
    s = ((np.arange(CELL_W) + 0.5) / CELL_W - 0.5) * wall_len
    y = FACADE_H_M * (1 - (np.arange(CELL_H) + 0.5) / CELL_H)
    S, Y = np.meshgrid(s, y)
    px = wall_mid[0] + wall_dir[0] * S - cam_xz[0]; pz = wall_mid[1] + wall_dir[1] * S - cam_xz[1]
    dy = Y - cam_h
    rel = np.radians((np.degrees(np.arctan2(px, -pz)) - heading_deg + 180) % 360 - 180)
    depth = np.hypot(px, pz) * np.cos(rel)
    tf = math.tan(math.radians(hfov / 2))
    with np.errstate(all='ignore'):
        u = 0.5 + (np.hypot(px, pz) * np.sin(rel) / depth) / (2 * tf)
        v = 0.5 - (dy / depth) / (2 * tf) * (W / H)
    bad = (depth < 1) | ~np.isfinite(u) | ~np.isfinite(v) | (u < 0) | (u > 1) | (v < 0) | (v > 1)
    if bad.mean() > max_bad: return None
    u = np.clip(np.nan_to_num(u, nan=0.5), 0, 1); v = np.clip(np.nan_to_num(v, nan=0.5), 0, 1)
    return img[np.clip((v * H).astype(int), 0, H - 1), np.clip((u * W).astype(int), 0, W - 1)]

def ray_wall(cam, theta, walls):
    """First wall hit by the compass ray: (t, wall, hit point) with t in 4..45 m, wall facing the camera within 60 degrees."""
    d = (math.sin(math.radians(theta)), -math.cos(math.radians(theta))); best = None
    for w in walls:
        (ax, az), (bx, bz) = w['a'], w['b']; ex, ez = bx - ax, bz - az
        den = d[0] * ez - d[1] * ex
        if abs(den) < 1e-9: continue
        t = ((ax - cam[0]) * ez - (az - cam[1]) * ex) / den; u = ((ax - cam[0]) * d[1] - (az - cam[1]) * d[0]) / den
        if t < 4 or t > 45 or u < 0 or u > 1: continue
        if -(d[0] * w['n'][0] + d[1] * w['n'][1]) < 0.5: continue
        if best is None or t < best[0]: best = (t, w, (cam[0] + d[0] * t, cam[1] + d[1] * t))
    return best

def http(url, data=None, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers={'User-Agent': UA}), timeout=60) as r: return r.read()
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(2 + 3 * k)

def streets_xz(hdr, bbox, cache):
    """Named main-street polylines in game metres (Overpass, cached)."""
    if cache and os.path.exists(cache): d = json.load(open(cache))
    else:
        s, w, n, e = bbox
        q = 'way["highway"]["name"~"^(%s)$"](%f,%f,%f,%f);out geom;' % ('|'.join(STREETS), s, w, n, e)
        d = json.loads(http('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': '[out:json][timeout:60];' + q}).encode()))
        if cache: json.dump(d, open(cache, 'w'))
    return [[ll_to_xz(hdr, p['lat'], p['lon']) for p in el['geometry']] for el in d['elements']]

def dist_to_lines(pt, lines):
    best = 1e9
    for ln in lines:
        for (ax, az), (bx, bz) in zip(ln, ln[1:]):
            ex, ez = bx - ax, bz - az; L2 = ex * ex + ez * ez or 1
            t = max(0, min(1, ((pt[0] - ax) * ex + (pt[1] - az) * ez) / L2)); best = min(best, math.hypot(pt[0] - ax - t * ex, pt[1] - az - t * ez))
    return best

def commons_photos(bbox, hdr):
    """Geotagged Commons files with a heading, licence ok. Returns photo dicts."""
    api = lambda p: json.loads(http('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(dict(p, format='json'))))
    s, w, n, e = bbox; titles = {}
    la = s + 0.0035
    while la < n + 0.0035:
        lo = w + 0.0055
        while lo < e + 0.0055:
            r = api({'action': 'query', 'list': 'geosearch', 'gscoord': '%f|%f' % (la, lo), 'gsradius': 500, 'gslimit': 500, 'gsnamespace': 6})
            for g in r['query']['geosearch']: titles[g['title']] = (g['lat'], g['lon'])
            lo += 0.0055
        la += 0.0035
    out = []; T = list(titles)
    for i in range(0, len(T), 40):
        r = api({'action': 'query', 'titles': '|'.join(T[i:i + 40]), 'prop': 'revisions|imageinfo', 'rvprop': 'content', 'rvslots': 'main',
                 'iiprop': 'url|size|mime|extmetadata', 'iiurlwidth': 1024, 'iiextmetadatafilter': 'Artist|LicenseShortName|LicenseUrl'})
        for pg in r['query']['pages'].values():
            try:
                txt = pg['revisions'][0]['slots']['main']['*']; ii = pg['imageinfo'][0]
                m = re.search(r'\{\{(?:Location|Object location)(?: dec)?\|([-\d.]+)\|([-\d.]+)([^}]*)\}\}', txt, re.I)
                hd = re.search(r'heading:(\d+(?:\.\d+)?)', m.group(3)) if m else None
                if not hd or ii.get('mime') != 'image/jpeg': continue
                md = ii['extmetadata']; lic = md.get('LicenseShortName', {}).get('value', '')
                if not OK_LIC.match(lic): continue
                by = html.unescape(re.sub('<[^>]+>', '', md.get('Artist', {}).get('value', ''))).strip()[:80] or 'unknown'
                out.append({'src': 'commons', 'id': pg['title'], 'll': (float(m.group(1)), float(m.group(2))), 'heading': float(hd.group(1)),
                            'url': ii['thumburl'], 'by': by, 'lic': lic, 'page': ii['descriptionurl']})
            except Exception: pass
        time.sleep(0.5)
    return out

def kartaview_photos(bbox):
    out = {}; s, w, n, e = bbox; la = s
    while la <= n:
        lo = w
        while lo <= e:
            try:
                d = json.loads(http('https://api.kartaview.org/2.0/photo/?lat=%.5f&lng=%.5f&radius=450&itemsPerPage=100' % (la, lo)))
                for p in d['result']['data']:
                    if p.get('heading') in (None, '') or not p.get('fileurlProc'): continue
                    out[p['id']] = {'src': 'kartaview', 'id': p['id'], 'll': (float(p['lat']), float(p['lng'])), 'heading': float(p['heading']), 'url': p['fileurlProc'],
                                    'by': 'KartaView contributor %s' % p.get('user', ''), 'lic': 'CC BY-SA 4.0', 'page': 'https://kartaview.org/details/%s/%s/' % (p['sequenceId'], p['sequenceIndex'])}
            except Exception as ex: print('kartaview', ex)
            lo += 0.0065
        la += 0.004
    return list(out.values())

def mapillary_photos(bbox, token):
    out = []; s, w, n, e = bbox; la = s
    while la < n:
        lo = w
        while lo < e:
            q = urllib.parse.urlencode({'access_token': token, 'bbox': '%f,%f,%f,%f' % (lo, la, lo + 0.004, la + 0.004), 'limit': 2000, 'fields': 'id,computed_geometry,computed_compass_angle,camera_type,thumb_2048_url,creator'})
            for it in json.loads(http('https://graph.mapillary.com/images?' + q)).get('data', []):
                if 'computed_geometry' not in it or it.get('computed_compass_angle') is None or it.get('camera_type') == 'spherical': continue
                lon, lat = it['computed_geometry']['coordinates']
                out.append({'src': 'mapillary', 'id': it['id'], 'll': (lat, lon), 'heading': it['computed_compass_angle'], 'url': it['thumb_2048_url'],
                            'by': (it.get('creator') or {}).get('username', 'Mapillary contributor'), 'lic': 'CC BY-SA 4.0', 'page': 'https://www.mapillary.com/app/?pKey=%s' % it['id']})
            lo += 0.004
        la += 0.004
    return out

def selftest():
    # synthetic photo: horizontal position encoded in red; camera 14 m south of a wall, looking north
    W, H = 1024, 768; img = np.zeros((H, W, 3), np.uint8); img[:, :, 0] = (np.arange(W) * 255 // W)[None, :]; img[:, :, 1] = np.linspace(255, 0, H).astype(np.uint8)[:, None]
    cam = (100.0, 100.0); mid = (100.0, 86.0); wall_len = 10.0
    out = rectify(img, cam, 0.0, mid, (1.0, 0.0), wall_len)                  # seen from the south, left-to-right = +x
    assert out is not None
    c = out[CELL_H // 2, CELL_W // 2]; l = out[CELL_H // 2, 3]; r = out[CELL_H // 2, CELL_W - 3]
    assert abs(int(c[0]) - 127) < 6 and l[0] < c[0] < r[0], (l, c, r)
    assert out[2, CELL_W // 2][1] > out[CELL_H - 3, CELL_W // 2][1] - 1, 'top of facade should come from the upper image rows'
    # scale: the 10 m wall at 14 m with 62deg hfov spans 10/14 rad ~ 37 deg of 62 -> 59% of the width
    cols = out[CELL_H // 2, :, 0].astype(int); assert abs((cols[-1] - cols[0]) / 255 - 0.59) < 0.05, (cols[0], cols[-1])
    assert rectify(img, cam, 180.0, mid, (1.0, 0.0), wall_len) is None       # looking away
    ring = [(0, 0), (10, 0), (10, 8), (0, 8)]; fr = list(edge_frames(ring))
    for i, m2, d, nr, L in fr:
        assert (m2[0] - 5) * nr[0] + (m2[1] - 4) * nr[1] > 0 and abs(d[0] * nr[0] + d[1] * nr[1]) < 1e-9
    walls = [{'a': ring[i], 'b': ring[(i + 1) % 4], 'n': [f for f in fr if f[0] == i][0][3]} for i in range(4)]
    t, w, hit = ray_wall((5, -20), 180.0, walls); assert abs(t - 20) < 1e-6 and w['n'][1] < 0   # looking south hits the near (z=0) wall
    assert ray_wall((5, -20), 0.0, walls) is None
    print('selftest ok (rectifier, frames, ray-wall)'); return 0

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='world/facades'); ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    ap.add_argument('--bbox', nargs=4, type=float, default=[55.8985, -4.4120, 55.9060, -4.3990], metavar=('S', 'W', 'N', 'E'))
    ap.add_argument('--sources', default='commons,kartaview'); ap.add_argument('--max', type=int, default=400)
    ap.add_argument('--street-m', type=float, default=40.0, help='only walls within this many metres of a named main street')
    ap.add_argument('--cache', default='/tmp/gta-facade-cache'); ap.add_argument('--selftest', action='store_true')
    a = ap.parse_args()
    if a.selftest: return selftest()
    os.makedirs(a.cache, exist_ok=True); os.makedirs(a.out, exist_ok=True)
    hdr, blds = load_buildings(a.buildings)
    lines = streets_xz(hdr, [a.bbox[0] - 0.003, a.bbox[1] - 0.003, a.bbox[2] + 0.003, a.bbox[3] + 0.003], os.path.join(a.cache, 'streets.json'))
    S, W_, N, E = a.bbox; x0, z0 = ll_to_xz(hdr, N, W_); x1, z1 = ll_to_xz(hdr, S, E)
    walls = []
    for b in blds:
        if b['h'] < 4: continue
        for i, mid, d, nr, L in edge_frames(b['ring']):
            if L < 6 or L > 40 or not (x0 <= mid[0] <= x1 and z0 <= mid[1] <= z1): continue
            if dist_to_lines((mid[0] + nr[0] * 6, mid[1] + nr[1] * 6), lines) > a.street_m: continue
            walls.append({'key': '%d:%d' % (b['id'], i), 'a': b['ring'][i], 'b': b['ring'][(i + 1) % len(b['ring'])], 'mid': mid, 'dir': d, 'n': nr, 'L': L})
    print(len(walls), 'main-street walls')
    photos = []
    for src in a.sources.split(','):
        pf = os.path.join(a.cache, src + '.json')
        if os.path.exists(pf): got = json.load(open(pf))
        else:
            got = commons_photos(a.bbox, hdr) if src == 'commons' else kartaview_photos(a.bbox) if src == 'kartaview' else mapillary_photos(a.bbox, os.environ['MAPILLARY_TOKEN'])
            json.dump(got, open(pf, 'w'))
        print(src, len(got), 'photos with heading'); photos += got
    # each photo claims the nearest wall on its ray; each wall keeps the photo with the best (short, frontal) ray
    claims = {}
    for ph in photos:
        cam = ll_to_xz(hdr, *ph['ll']); hit = None
        for dth in (0, -10, 10):                                   # compass headings are rough: also try a few degrees either side
            hd = ph['heading'] + dth; hit = ray_wall(cam, hd, walls)
            if hit: break
        if not hit: continue
        t, w, pt = hit; frontal = -(math.sin(math.radians(hd)) * w['n'][0] - math.cos(math.radians(hd)) * w['n'][1])
        score = abs(t - 14) - 8 * frontal
        if w['key'] not in claims or score < claims[w['key']][0]: claims[w['key']] = (score, ph, t, w, pt, hd)
    print(len(claims), 'walls claimed by a photo')
    cells = []; mapping = {}; credits = []; cred_idx = {}; seen = {}
    for key, (score, ph, t, w, pt, hd) in sorted(claims.items(), key=lambda kv: kv[1][0]):
        if len(cells) >= a.max: break
        if ph['id'] not in seen:
            try: seen[ph['id']] = np.array(Image.open(io.BytesIO(http(ph['url']))).convert('RGB'))
            except Exception as ex: seen[ph['id']] = None
            if len(seen) > 30: seen.pop(next(iter(seen)))
        arr = seen[ph['id']]
        if arr is None: continue
        d = (math.sin(math.radians(hd)), -math.cos(math.radians(hd))); back = max(6.0, min(30.0, t))
        cam = (pt[0] - d[0] * back, pt[1] - d[1] * back)
        cell = rectify(arr, cam, hd, w['mid'], w['dir'], w['L'])
        if cell is None: continue
        if ph['id'] not in cred_idx:
            cred_idx[ph['id']] = len(credits); credits.append({'file': ph['id'], 'by': ph['by'], 'licence': ph['lic'], 'url': ph['page'], 'source': ph['src']})
        mapping[key] = (len(cells), cred_idx[ph['id']]); cells.append(cell)
    per = (ATLAS_W // CELL_W) * (ATLAS_H // CELL_H); cols = ATLAS_W // CELL_W; atlases = []
    for ai in range(0, len(cells), per):
        at = Image.new('RGB', (ATLAS_W, ATLAS_H))
        for k, c in enumerate(cells[ai:ai + per]): at.paste(Image.fromarray(c), ((k % cols) * CELL_W, (k // cols) * CELL_H))
        fn = 'atlas%d.webp' % (ai // per); at.save(os.path.join(a.out, fn), quality=68, method=6); atlases.append(fn)
    idx = {'cell': [CELL_W, CELL_H], 'size': [ATLAS_W, ATLAS_H], 'wallM': [0, FACADE_H_M], 'atlas': atlases,
           'map': {k: [v[0] // per, (v[0] % per) % cols, (v[0] % per) // cols, v[1]] for k, v in mapping.items()}, 'credits': credits}
    json.dump(idx, open(os.path.join(a.out, 'index.json'), 'w'), separators=(',', ':'))
    with open(os.path.join(a.out, 'CREDITS.md'), 'w') as f:
        f.write('# Facade photo credits\n\nEach facade atlas cell is a rectified crop of one of these freely licensed photos (no Google imagery).\n\n')
        for c in credits: f.write('- %s - %s, %s (%s) %s\n' % (c['file'], c['by'], c['licence'], c['source'], c['url']))
    print(len(cells), 'facades,', len(atlases), 'atlases,', sum(os.path.getsize(os.path.join(a.out, x)) for x in atlases) // 1024, 'KB ->', a.out); return 0

if __name__ == '__main__': sys.exit(main())
