#!/usr/bin/env python3
"""Bake real street-level facade photos into texture atlases for GlenTheftAuto (Clydebank).

Source: Mapillary street-level images (CC-BY-SA 4.0), downloaded with YOUR free Mapillary client token.
No Google imagery is used or allowed. Output goes to world/facades/ (index.json + atlasN.webp).
The game loads that folder if present and falls back to the procedural facades if it is missing.

  export MAPILLARY_TOKEN=MLY|xxxx|xxxx          # https://www.mapillary.com/dashboard/developers
  python3 tools/gta-facades/bake-facades.py --out world/facades [--bbox S W N E] [--max 800]
  python3 tools/gta-facades/bake-facades.py --selftest   # checks the rectifier maths on a synthetic panorama, no network

How a facade is made: each building wall (a footprint edge) is a rectangle in the world. For the best image
near it (6-25 m away, on the street side of the wall, looking at it) every output pixel of the rectangle is
ray-cast into the image: equirectangular for 360 images (exact given camera position + compass angle),
pinhole with an assumed 65 degree horizontal FOV for flat images. Camera height is assumed 2.5 m.
Needs: numpy, Pillow.
"""
import argparse, gzip, io, json, math, os, struct, sys, urllib.parse, urllib.request
import numpy as np
from PIL import Image

CELL_W, CELL_H = 256, 128          # one facade cell: 12 m wide x 6 m high of wall (ground floor up)
FACADE_W_M, FACADE_H_M = 12.0, 6.0
ATLAS_W, ATLAS_H = 2048, 1024
CAM_H = 2.5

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

def xz_to_ll(hdr, x, z):
    s, w, n, e = hdr['bbox']
    return (n - z / (hdr['NZ'] * hdr['cell']) * (n - s), w + x / (hdr['NX'] * hdr['cell']) * (e - w))

def rectify(img, kind, cam_xz, heading_deg, wall_mid, wall_dir, outward, hfov=65.0):
    """img: HxWx3 uint8. World frame: x east, z south. Returns CELL_H x CELL_W x 3 or None.
    wall_dir: unit vector along the wall as seen left-to-right from the street; outward: unit normal pointing to the street."""
    H, W = img.shape[:2]
    cols = (np.arange(CELL_W) + 0.5) / CELL_W - 0.5
    rows = (np.arange(CELL_H) + 0.5) / CELL_H
    s = cols * FACADE_W_M
    y = FACADE_H_M * (1 - rows)                                   # height above ground, top row = 6 m
    S, Y = np.meshgrid(s, y)
    px = wall_mid[0] + wall_dir[0] * S - cam_xz[0]
    pz = wall_mid[1] + wall_dir[1] * S - cam_xz[1]
    dy = Y - CAM_H
    bearing = np.degrees(np.arctan2(px, -pz))                     # compass bearing: north = -z
    rel = (bearing - heading_deg + 180) % 360 - 180
    horiz = np.hypot(px, pz)
    if kind == 'spherical':
        u = 0.5 + rel / 360.0
        v = 0.5 - np.degrees(np.arctan2(dy, horiz)) / 180.0
    else:
        f = 0.5 / math.tan(math.radians(hfov / 2))
        r = np.radians(rel)
        with np.errstate(all='ignore'):
            u = 0.5 + np.tan(r) / (2 * math.tan(math.radians(hfov / 2)))
            v = 0.5 - (dy / (horiz * np.cos(r))) * f * (W / H) / W * 1.0
        bad = (np.abs(rel) > hfov / 2 - 2) | ~np.isfinite(u) | ~np.isfinite(v) | (v < 0) | (v > 1)
        if bad.mean() > 0.15: return None
        u = np.clip(u, 0, 1); v = np.clip(np.nan_to_num(v, nan=0.5), 0, 1)
    x = np.clip((u * W).astype(int), 0, W - 1); yy = np.clip((v * H).astype(int), 0, H - 1)
    return img[yy, x]

def edge_frames(ring):
    """Yield (edge index, mid, left-to-right dir seen from outside, outward normal, length) for each wall."""
    n = len(ring); a2 = sum(ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1] for i in range(n))
    for i in range(n):
        ax, az = ring[i]; bx, bz = ring[(i + 1) % n]; L = math.hypot(bx - ax, bz - az)
        if L < 5: continue
        dx, dz = (bx - ax) / L, (bz - az) / L
        nx, nz = dz, -dx                                          # outward normal when the ring winds with positive (x,z) area
        if a2 < 0: nx, nz = -nx, -nz
        # outward normal n, viewer faces -n; left-to-right = (nz, -nx)
        yield i, ((ax + bx) / 2, (az + bz) / 2), (nz, -nx), (nx, nz), L

def pick_images(imgs_xz, mid, outward):
    best = None
    for im in imgs_xz:
        dx, dz = im['xz'][0] - mid[0], im['xz'][1] - mid[1]; d = math.hypot(dx, dz)
        if d < 6 or d > 25: continue
        if (dx * outward[0] + dz * outward[1]) / d < 0.5: continue          # camera must be on the street side
        brg = math.degrees(math.atan2(-dx, dz)) % 360                         # bearing from camera to wall
        face = abs((brg - im['heading'] + 180) % 360 - 180)
        if im['kind'] != 'spherical' and face > 25: continue
        sc = abs(d - 12) + (face * 0.1 if im['kind'] != 'spherical' else 3)
        if best is None or sc < best[0]: best = (sc, im)
    return best[1] if best else None

def api(url):
    with urllib.request.urlopen(url, timeout=60) as r: return r.read()

def fetch_images(hdr, bbox, token, cache):
    s, w, n, e = bbox; out = []; step = 0.004
    la = s
    while la < n:
        lo = w
        while lo < e:
            q = urllib.parse.urlencode({'access_token': token, 'bbox': '%f,%f,%f,%f' % (lo, la, min(lo + step, e), min(la + step, n)), 'limit': 2000,
                'fields': 'id,computed_geometry,computed_compass_angle,camera_type,thumb_2048_url,creator'})
            d = json.loads(api('https://graph.mapillary.com/images?' + q))
            for it in d.get('data', []):
                if 'computed_geometry' not in it or it.get('computed_compass_angle') is None: continue
                lon, lat = it['computed_geometry']['coordinates']
                out.append({'id': it['id'], 'xz': ll_to_xz(hdr, lat, lon), 'heading': it['computed_compass_angle'],
                            'kind': 'spherical' if it.get('camera_type') in ('spherical', 'equirectangular') else 'flat',
                            'url': it.get('thumb_2048_url'), 'by': (it.get('creator') or {}).get('username', '')})
            lo += step
        la += step
    return out

def selftest():
    # synthetic panorama: bearing encoded in colour; wall 15 m due north of the camera, facing south
    W, H = 2048, 1024; img = np.zeros((H, W, 3), np.uint8)
    for x in range(W): img[:, x, 0] = (x * 255) // W
    img[:, :, 1] = np.linspace(0, 255, H).astype(np.uint8)[:, None]
    cam = (100.0, 100.0); mid = (100.0, 85.0)                      # wall is north (z smaller) of camera
    out = rectify(img, 'spherical', cam, 0.0, mid, (1.0, 0.0), (0.0, 1.0))   # from the south looking north, left-to-right is +x (east)
    c = out[CELL_H // 2, CELL_W // 2]; l = out[CELL_H // 2, 5]; r = out[CELL_H // 2, CELL_W - 5]
    assert abs(int(c[0]) - 127) < 4, c                               # heading 0 = image centre -> red ~127
    assert l[0] < c[0] < r[0], (l, c, r)                            # east is to the right
    assert out[5, CELL_W // 2][1] < out[CELL_H - 5, CELL_W // 2][1], 'top of facade must come from the upper half of the panorama'
    ring = [(0, 0), (10, 0), (10, 8), (0, 8)]
    fr = list(edge_frames(ring)); assert len(fr) == 4
    for i, mid2, d, nrm, L in fr:
        assert abs(d[0] * nrm[0] + d[1] * nrm[1]) < 1e-9
        assert (mid2[0] - 5) * nrm[0] + (mid2[1] - 4) * nrm[1] > 0, 'normal must point away from the footprint'
    ims = [{'xz': (5, -12), 'heading': 180, 'kind': 'flat'}, {'xz': (5, 30), 'heading': 0, 'kind': 'flat'}]
    outward = [f[3] for f in fr if f[1] == (5.0, 0.0)][0]
    assert outward[1] < 0 and pick_images(ims, (5, 0), outward) is ims[0]
    print('selftest ok (rectifier, frames, picker)'); return 0

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='world/facades'); ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    ap.add_argument('--bbox', nargs=4, type=float, default=[55.8960, -4.4180, 55.9060, -4.3990], metavar=('S', 'W', 'N', 'E'))
    ap.add_argument('--max', type=int, default=800); ap.add_argument('--selftest', action='store_true')
    a = ap.parse_args()
    if a.selftest: return selftest()
    token = os.environ.get('MAPILLARY_TOKEN')
    if not token: print('Set MAPILLARY_TOKEN (free client token: https://www.mapillary.com/dashboard/developers)'); return 2
    hdr, blds = load_buildings(a.buildings)
    imgs = fetch_images(hdr, a.bbox, token, None); print(len(imgs), 'images in bbox')
    grid = {}
    for im in imgs: grid.setdefault((int(im['xz'][0] // 30), int(im['xz'][1] // 30)), []).append(im)
    os.makedirs(a.out, exist_ok=True); cells = []; mapping = {}; credits = set(); cache = {}
    S, W_, N, E = a.bbox; x0, z0 = ll_to_xz(hdr, N, W_); x1, z1 = ll_to_xz(hdr, S, E)
    for b in blds:
        if b['cls'] > 4 or b['h'] < 5 or len(cells) >= a.max: continue
        cx = sum(p[0] for p in b['ring']) / len(b['ring']); cz = sum(p[1] for p in b['ring']) / len(b['ring'])
        if not (x0 <= cx <= x1 and z0 <= cz <= z1): continue
        for i, mid, d, nrm, L in edge_frames(b['ring']):
            if L < 8 or len(cells) >= a.max: continue
            near = [im for gx in range(int(mid[0] // 30) - 1, int(mid[0] // 30) + 2) for gz in range(int(mid[1] // 30) - 1, int(mid[1] // 30) + 2) for im in grid.get((gx, gz), [])]
            im = pick_images(near, mid, nrm)
            if not im or not im['url']: continue
            if im['id'] not in cache:
                try: cache[im['id']] = np.array(Image.open(io.BytesIO(api(im['url']))).convert('RGB'))
                except Exception as ex: cache[im['id']] = None
                if len(cache) > 40: cache.pop(next(iter(cache)))
            arr = cache[im['id']]
            if arr is None: continue
            cell = rectify(arr, im['kind'], im['xz'], im['heading'], mid, d, None)
            if cell is None: continue
            mapping['%d:%d' % (b['id'], i)] = len(cells); cells.append(cell)
            if im['by']: credits.add(im['by'])
    per = (ATLAS_W // CELL_W) * (ATLAS_H // CELL_H); atlases = []
    for ai in range(0, len(cells), per):
        at = Image.new('RGB', (ATLAS_W, ATLAS_H))
        for k, c in enumerate(cells[ai:ai + per]):
            at.paste(Image.fromarray(c), ((k % (ATLAS_W // CELL_W)) * CELL_W, (k // (ATLAS_W // CELL_W)) * CELL_H))
        fn = 'atlas%d.webp' % (ai // per); at.save(os.path.join(a.out, fn), quality=72); atlases.append(fn)
    idx = {'cell': [CELL_W, CELL_H], 'size': [ATLAS_W, ATLAS_H], 'wallM': [FACADE_W_M, FACADE_H_M], 'atlas': atlases,
           'map': {k: [v // per, (v % per) % (ATLAS_W // CELL_W), (v % per) // (ATLAS_W // CELL_W)] for k, v in mapping.items()},
           'credits': 'Street-level imagery (c) Mapillary contributors, CC-BY-SA 4.0: ' + ', '.join(sorted(credits))}
    json.dump(idx, open(os.path.join(a.out, 'index.json'), 'w'), separators=(',', ':'))
    print(len(cells), 'facades,', len(atlases), 'atlases ->', a.out); return 0

if __name__ == '__main__': sys.exit(main())
