#!/usr/bin/env python3
"""Resumable Mapillary facade-params upgrade for GlenTheftAuto (Clydebank / Dalmuir).

The Mapillary client token is read at runtime from MAPILLARY_TOKEN, or from the file
MAPILLARY_TOKEN_FILE (path to a local token file, not in the repo). It is never written
to cache, logs, or the repo.

Cache (outside the repo): metadata, matches, 1024 px thumbs, parsed walls.
Only the derived 8-byte params file is written into the repo.

  python3 tools/gta-facades/bake_mapillary.py --cache /path/outside/repo --out-dir world

Stages (all default; already-finished stages are skipped unless --force):
  meta     tile the bbox and list images (id, lon/lat, heading, thumb url, is_pano)
  match    ray-cast each perspective photo to the nearest OSM wall within 40 m
  download 1024 px thumbs for the best photo per claimed wall (capped)
  parse    cheap CV on the rectified wall
  bake     merge with existing Commons-derived parsed walls and rewrite gta-facades-params.bin.gz
"""
import argparse, hashlib, io, json, math, os, sys, time, urllib.parse, urllib.request
from collections import defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from facade_common import load_buildings, ll_to_xz, walls_of
import match_photos
import parse_facades
import bake_params

UA = 'glencraft-facade-baker/1.0 (https://github.com/Whatever4567/glencraft-clean)'
BBOX = (55.893, -4.43, 55.915, -4.38)   # S, W, N, E
# Mapillary Graph API: ~2000 cap per bbox request; small tiles stay under it.

def token():
    env = os.environ.get('MAPILLARY_TOKEN', '').strip()
    if env: return env
    path = os.environ.get('MAPILLARY_TOKEN_FILE', '')
    if not path:
        sys.exit('Set MAPILLARY_TOKEN or MAPILLARY_TOKEN_FILE; the token is never stored in the repo')
    try:
        t = open(path).read().strip()
    except FileNotFoundError:
        sys.exit('Mapillary token file not found')
    if not t: sys.exit('Mapillary token file is empty')
    return t

def api(path_qs, tok, tries=4):
    """GET graph.mapillary.com. Token goes in the query; the full URL is never printed."""
    url = 'https://graph.mapillary.com/' + path_qs
    # append token without logging
    sep = '&' if '?' in path_qs else '?'
    full = url + sep + urllib.parse.urlencode({'access_token': tok})
    last = None
    for k in range(tries):
        try:
            req = urllib.request.Request(full, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:
            last = e
            code = getattr(getattr(e, 'code', None), '__int__', lambda: None)() if hasattr(e, 'code') else None
            if hasattr(e, 'code'): code = e.code
            time.sleep(2 + 3 * k)
    raise RuntimeError('Mapillary API failed after retries (HTTP %s)' % (getattr(last, 'code', '?')))

def tiles(s, w, n, e, dlat=0.004, dlon=0.005):
    la = s
    while la < n - 1e-9:
        lo = w
        while lo < e - 1e-9:
            yield (round(lo, 6), round(la, 6), round(min(lo + dlon, e), 6), round(min(la + dlat, n), 6))
            lo += dlon
        la += dlat

def stage_meta(cache, tok, force=False):
    outp = os.path.join(cache, 'mapillary-meta.json')
    if os.path.exists(outp) and not force:
        d = json.load(open(outp)); print('meta: resume', len(d), 'images'); return d
    s, w, n, e = BBOX
    by_id = {}
    tlist = list(tiles(s, w, n, e))
    for i, (x0, y0, x1, y1) in enumerate(tlist):
        after = None; page = 0
        while True:
            qs = 'images?' + urllib.parse.urlencode({
                'bbox': '%s,%s,%s,%s' % (x0, y0, x1, y1),
                'limit': 2000,
                'fields': 'id,computed_geometry,computed_compass_angle,compass_angle,thumb_1024_url,is_pano,camera_type',
            })
            if after: qs += '&' + urllib.parse.urlencode({'after': after})
            d = api(qs, tok)
            for it in d.get('data', []):
                g = it.get('computed_geometry') or {}
                coords = (g.get('coordinates') or [None, None])
                lon, lat = (coords + [None, None])[:2]
                ang = it.get('computed_compass_angle')
                if ang is None: ang = it.get('compass_angle')
                if lat is None or lon is None or ang is None or not it.get('thumb_1024_url'): continue
                if not (s <= lat <= n and w <= lon <= e): continue
                by_id[it['id']] = {
                    'id': it['id'], 'll': [lat, lon], 'heading': float(ang),
                    'url': it['thumb_1024_url'], 'is_pano': bool(it.get('is_pano') or it.get('camera_type') == 'spherical'),
                    'cam': it.get('camera_type') or '',
                }
            page += 1
            curs = (d.get('paging') or {}).get('cursors') or {}
            after = curs.get('after')
            if not after or not d.get('data'): break
            if page > 20: break
        if (i + 1) % 10 == 0 or i == len(tlist) - 1:
            print('meta: tile', i + 1, '/', len(tlist), 'images', len(by_id))
    out = list(by_id.values())
    json.dump(out, open(outp, 'w'))
    persp = sum(1 for x in out if not x['is_pano'])
    print('meta: wrote', len(out), 'images,', persp, 'perspective,', len(out) - persp, 'pano')
    return out

def stage_match(cache, buildings, photos, force=False):
    """Perspective shots: best wall in a wide FOV. Panoramas: every reasonably frontal wall within 30 m
    (a 360 image sees both sides of the street)."""
    outp = os.path.join(cache, 'mapillary-matches.json')
    if os.path.exists(outp) and not force:
        m = json.load(open(outp)); print('match: resume', len(m), 'walls'); return m
    hdr, blds, _ = load_buildings(buildings)
    S, W, N, E = BBOX
    x0, z0 = ll_to_xz(hdr, N, W); x1, z1 = ll_to_xz(hdr, S, E)
    G = 32.0; grid = {}
    for b in blds:
        if b['h'] < 3 or b['cls'] == 8: continue
        cx, cz = b['c']
        if not (x0 - 80 < cx < x1 + 80 and z0 - 80 < cz < z1 + 80): continue
        for w in walls_of(b, min_len=3.5):
            i, a, bb, mid, d, nr, L = w
            grid.setdefault((int(mid[0] // G), int(mid[1] // G)), []).append((b['gi'], i, a, bb, mid, d, nr, L))
    def near(x, z, r):
        out = []
        for gx in range(int((x - r) // G), int((x + r) // G) + 1):
            for gz in range(int((z - r) // G), int((z + r) // G) + 1):
                out += grid.get((gx, gz), [])
        return out
    half_p = math.radians(60)   # ~120 deg FOV for perspective
    claims = {}
    n_p = n_s = 0
    for p in photos:
        cam = ll_to_xz(hdr, *p['ll'])
        hd = p['heading']
        fx, fz = math.sin(math.radians(hd)), -math.cos(math.radians(hd))
        pano = bool(p.get('is_pano'))
        rmax = 30.0 if pano else 40.0
        cands = []
        for w in near(cam[0], cam[1], rmax):
            gi, i, a, bb, mid, d, nr, L = w
            ex, ez = bb[0] - a[0], bb[1] - a[1]
            t = max(0.0, min(1.0, ((cam[0] - a[0]) * ex + (cam[1] - a[1]) * ez) / (L * L or 1)))
            hx, hz = a[0] + ex * t, a[1] + ez * t
            vx, vz = hx - cam[0], hz - cam[1]
            dist = math.hypot(vx, vz)
            if dist < 4 or dist > rmax: continue
            face = ((cam[0] - hx) * nr[0] + (cam[1] - hz) * nr[1]) / (dist or 1)
            if face < (0.4 if pano else 0.3): continue
            rel = math.atan2(fx * vz - fz * vx, fx * vx + fz * vz)
            if not pano and abs(rel) > half_p: continue
            # for a pano, heading used later is the direction TO the wall, not the stored front
            look = (math.degrees(math.atan2(vx, -vz)) % 360) if pano else hd
            score = abs(dist - 12) - 10 * face + (0 if pano else 2 * abs(rel))
            rec = {'photo': p['id'], 'gi': gi, 'wall': i, 'hit': [hx, hz], 'heading': look,
                   'dist': dist, 'face': face, 'how': 'pano' if pano else 'fov', 'pano': pano}
            cands.append((score, rec))
        if pano:
            n_s += 1
            cands.sort(key=lambda t: t[0])
            cands = cands[:6]   # at most 6 walls per pano
        elif cands:
            n_p += 1
            cands = [min(cands, key=lambda t: t[0])]
        for score, rec in cands:
            key = (rec['gi'], rec['wall'])
            if key not in claims or score < claims[key][0]:
                claims[key] = (score, rec)
    out = [c[1] for c in claims.values()]
    json.dump(out, open(outp, 'w'))
    print('match: perspective-used', n_p, 'panos-used', n_s, '->', len(out), 'walls,', len({r["gi"] for r in out}), 'buildings')
    return out

def pick_downloads(matches, cap):
    """Best photo per wall, then cap by unique photos (prefer more frontal, mid-range)."""
    best = {}
    for m in matches:
        key = (m['gi'], m['wall'])
        score = -8 * m.get('face', 0) + abs(m.get('dist', 14) - 14)
        if key not in best or score < best[key][0]: best[key] = (score, m)
    # one photo may claim several walls; keep unique photos, best first
    by_photo = {}
    for score, m in sorted(best.values(), key=lambda t: t[0]):
        by_photo.setdefault(m['photo'], m)
    picked = list(by_photo.values())[:cap]
    return picked, best

def stage_download(cache, photos, picked, force=False):
    imgdir = os.path.join(cache, 'img')
    os.makedirs(imgdir, exist_ok=True)
    by_id = {p['id']: p for p in photos}
    ok = fail = skip = 0
    for i, m in enumerate(picked):
        fn = os.path.join(imgdir, hashlib.md5(m['photo'].encode()).hexdigest() + '.jpg')
        if os.path.exists(fn) and os.path.getsize(fn) > 1000 and not force:
            skip += 1; ok += 1; continue
        ph = by_id.get(m['photo'])
        if not ph: fail += 1; continue
        try:
            req = urllib.request.Request(ph['url'], headers={'User-Agent': UA})
            data = urllib.request.urlopen(req, timeout=60).read()
            open(fn, 'wb').write(data); ok += 1
        except Exception:
            fail += 1
        if (i + 1) % 100 == 0: print('download:', i + 1, '/', len(picked), 'ok', ok, 'fail', fail)
        time.sleep(0.02)
    print('download: ok', ok, 'skip_existing_in_ok', skip, 'fail', fail)
    return ok, fail

def rectify_equirect(img, cam, photo_hd, a, d, s0, s1, H, cam_h=1.6):
    """Sample an equirectangular pano onto the wall rectangle. photo_hd is the yaw at image centre (Mapillary compass)."""
    import numpy as np
    h, w = img.shape[:2]
    nW = max(8, int((s1 - s0) * parse_facades.PXM)); nH = max(8, int(H * parse_facades.PXM))
    s = s0 + (np.arange(nW) + 0.5) / parse_facades.PXM
    y = H - (np.arange(nH) + 0.5) / parse_facades.PXM
    S, Y = np.meshgrid(s, y)
    px = a[0] + d[0] * S - cam[0]; pz = a[1] + d[1] * S - cam[1]
    horiz = np.hypot(px, pz)
    yaw = np.degrees(np.arctan2(px, -pz))
    rel = (yaw - photo_hd + 180) % 360 - 180
    pitch = np.arctan2(Y - cam_h, np.maximum(horiz, 0.05))
    u = (rel / 360.0 + 0.5) * w
    v = (0.5 - pitch / math.pi) * h
    ok = (horiz > 1) & (v >= 0) & (v < h)
    ui = np.clip(np.nan_to_num(u), 0, w - 1).astype(int)
    vi = np.clip(np.nan_to_num(v), 0, h - 1).astype(int)
    out = img[vi, ui]; out = out.copy(); out[~ok] = 0
    return out, ok

def stage_parse(cache, buildings, photos, matches, force=False):
    import numpy as np
    from PIL import Image
    outp = os.path.join(cache, 'mapillary-parsed.json')
    if os.path.exists(outp) and not force:
        r = json.load(open(outp)); print('parse: resume', len(r), 'walls'); return r
    hdr, blds, _ = load_buildings(buildings)
    by_id = {p['id']: p for p in photos}
    imgdir = os.path.join(cache, 'img')
    res = []
    for m in matches:
        fn = os.path.join(imgdir, hashlib.md5(m['photo'].encode()).hexdigest() + '.jpg')
        if not os.path.exists(fn): continue
        b = blds[m['gi']]
        ws = [x for x in walls_of(b) if x[0] == m['wall']]
        if not ws: continue
        i, a, bb, dirc, nr, L = None, None, None, None, None, None
        i, a, bb, mid, dirc, nr, L = ws[0]
        try:
            img = np.array(Image.open(fn).convert('RGB'))
        except Exception:
            continue
        ph = by_id[m['photo']]
        hit = m['hit']; hs = (hit[0] - a[0]) * dirc[0] + (hit[1] - a[1]) * dirc[1]
        # camera stays at the geotag (Mapillary positions are good to a few metres)
        cam = ll_to_xz(hdr, *ph['ll'])
        s0 = max(0.0, hs - 14); s1 = min(L, hs + 14)
        wallH = max(3.0, min(16.0, b['h'] - (3.0 if b['roof'] else 0.0)))
        if m.get('pano') or ph.get('is_pano'):
            rgb, ok = rectify_equirect(img, cam, ph['heading'], a, dirc, s0, s1, wallH)
        else:
            # re-place only if needed; use true cam + true heading for perspective
            rgb, ok = parse_facades.rectify(img, cam, ph['heading'], a, dirc, L, s0, s1, wallH)
        if ok.mean() < 0.35: continue
        r = parse_facades.parse(rgb, ok, wallH)
        if not r: continue
        if r.get('grid_conf', 0) < 2:
            g2 = parse_facades.grid_in_photo(rgb, m['face'])
            if g2 and g2['grid_conf'] > r['grid_conf']: r.update(g2)
        if 'door_px' in r:
            r['door_s'] = (s0 + r.pop('door_px') * (s1 - s0)) / L
        r.update({'gi': m['gi'], 'wall': m['wall'], 'photo': m['photo'],
                  'by': 'Mapillary contributor', 'lic': 'CC BY-SA 4.0',
                  'page': 'https://www.mapillary.com/app/?pKey=%s' % m['photo'],
                  'face': m['face'], 'how': m.get('how', 'fov'), 'src': 'mapillary'})
        res.append(r)
    json.dump(res, open(outp, 'w'))
    print(len(res), 'parsed walls,', len({r["gi"] for r in res}), 'buildings; grid conf>=2:',
          sum(r['grid_conf'] >= 2 for r in res), 'shops:', sum(bool(r.get('shop')) for r in res))
    return res

def stage_bake(cache, parsed_mly, args):
    # merge with Commons parsed (Mapillary wins on equal or better confidence)
    commons = args.commons_parsed
    merged = {}
    if commons and os.path.exists(commons):
        for r in json.load(open(commons)):
            r = dict(r); r.setdefault('src', 'commons'); merged[r['gi']] = r
    n_c = len(merged)
    n_new = n_over = 0
    for r in parsed_mly:
        r = dict(r); r['src'] = 'mapillary'; r['by'] = 'Mapillary contributor'; r['lic'] = 'CC BY-SA 4.0'
        r['page'] = 'https://www.mapillary.com/app/?pKey=%s' % r['photo']
        old = merged.get(r['gi'])
        def q(x):
            return x.get('colour_conf', 0) + x.get('grid_conf', 0) + x.get('shop_conf', 0) + 2 * x.get('face', 0)
        if old is None:
            merged[r['gi']] = r; n_new += 1
        elif q(r) >= q(old) - 0.5:
            merged[r['gi']] = r; n_over += 1
    mp = os.path.join(cache, 'merged-parsed.json')
    json.dump(list(merged.values()), open(mp, 'w'))
    print('bake: commons buildings', n_c, 'mapillary new', n_new, 'replaced', n_over, 'total photo buildings', len(merged))
    report = os.path.join(cache, 'bake-report.json')
    credits_path = os.path.join(args.out_dir, 'FACADE-PARAMS-CREDITS.md')
    bake_params.main(args.buildings, args.tags, args.pois, mp, os.path.join(args.out_dir, 'gta-facades-params.bin.gz'), report, )
    # bake_params.main returns credits dict when used as above... check signature
    return report, n_new, n_over, n_c, len(merged)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default='/workspace/gta-229-notes/cache/mapillary')
    ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    ap.add_argument('--out-dir', default='world')
    ap.add_argument('--tags', default='/workspace/gta-facade-pipeline-notes/cache/osm-tags.json')
    ap.add_argument('--pois', default='/workspace/gta-facade-pipeline-notes/cache/osm-pois.json')
    ap.add_argument('--commons-parsed', default='/workspace/gta-facade-pipeline-notes/cache/parsed.json')
    ap.add_argument('--cap', type=int, default=2500, help='max unique thumbs to download')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--stages', default='meta,match,download,parse,bake')
    args = ap.parse_args()
    os.makedirs(args.cache, exist_ok=True)
    tok = None
    stages = args.stages.split(',')
    photos = matches = parsed = None
    if 'meta' in stages or 'match' in stages or 'download' in stages or 'parse' in stages:
        tok = token() if 'meta' in stages else None
    if 'meta' in stages:
        photos = stage_meta(args.cache, token(), args.force)
    else:
        photos = json.load(open(os.path.join(args.cache, 'mapillary-meta.json')))
    if 'match' in stages:
        matches = stage_match(args.cache, args.buildings, photos, args.force)
    else:
        mp = os.path.join(args.cache, 'mapillary-matches.json')
        matches = json.load(open(mp)) if os.path.exists(mp) else []
    picked, _best = pick_downloads(matches, args.cap)
    print('pick: unique photos to download', len(picked), 'of claimed walls', len({(m['gi'], m['wall']) for m in matches}))
    json.dump(picked, open(os.path.join(args.cache, 'mapillary-picked.json'), 'w'))
    if 'download' in stages:
        stage_download(args.cache, photos, picked, args.force)
    if 'parse' in stages:
        parsed = stage_parse(args.cache, args.buildings, photos, picked, args.force)
    else:
        pp = os.path.join(args.cache, 'mapillary-parsed.json')
        parsed = json.load(open(pp)) if os.path.exists(pp) else []
    if 'bake' in stages:
        # bake_params.main signature: bpath, tags, pois, parsed, out, report  and optional credits path as argv
        report = os.path.join(args.cache, 'bake-report.json')
        cred = os.path.join(args.out_dir, 'FACADE-PARAMS-CREDITS.md')
        # merge first
        commons = args.commons_parsed
        merged = {}
        if commons and os.path.exists(commons):
            for r in json.load(open(commons)):
                r = dict(r); r.setdefault('src', 'commons'); merged[r['gi']] = r
        n_c = len(merged); n_new = n_over = 0
        def q(x):
            return x.get('colour_conf', 0) + x.get('grid_conf', 0) + x.get('shop_conf', 0) + 2 * x.get('face', 0)
        for r in parsed:
            r = dict(r); r['src'] = 'mapillary'; r['by'] = 'Mapillary contributor'; r['lic'] = 'CC BY-SA 4.0'
            r['page'] = 'https://www.mapillary.com/app/?pKey=%s' % r['photo']
            old = merged.get(r['gi'])
            if old is None:
                merged[r['gi']] = r; n_new += 1
            elif q(r) >= q(old) - 0.5:
                merged[r['gi']] = r; n_over += 1
        mp = os.path.join(args.cache, 'merged-parsed.json')
        json.dump(list(merged.values()), open(mp, 'w'))
        n_mly_b = sum(1 for r in merged.values() if r.get('src') == 'mapillary')
        print('bake: commons kept', n_c - n_over, 'mapillary new', n_new, 'replaced', n_over, 'mapillary buildings', n_mly_b, 'total photo', len(merged))
        bake_params.main(args.buildings, args.tags, args.pois, mp, os.path.join(args.out_dir, 'gta-facades-params.bin.gz'), report)
        # rewrite credits: keep Commons entries, add Mapillary summary (do not list thousands of ids)
        prev = ''
        if os.path.exists(cred):
            prev = open(cred).read()
        lines = [ln for ln in prev.splitlines(True) if 'Mapillary' not in ln]
        if not lines:
            lines = ['# Facade params photo credits\n', '\n',
                     'Building facade parameters in world/gta-facades-params.bin.gz were measured automatically from freely licensed photos. No photo pixels are shipped and no Google imagery is used.\n', '\n']
        extra = ('\n## Mapillary (v1.2.229)\n\n'
                 'Additional parameters were measured from **Mapillary** street-level photographs '
                 '(© Mapillary contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), '
                 'https://www.mapillary.com). %d unique 1024 px thumbnails were used, covering %d buildings '
                 '(%d new, %d replacing a weaker earlier measurement). Individual image pages follow the form '
                 'https://www.mapillary.com/app/?pKey={id}. No Mapillary pixels or tokens are shipped.\n' %
                 (len(picked), n_mly_b, n_new, n_over))
        # keep existing commons bullets, append section at end
        if not any('Mapillary (v1.2.229)' in ln for ln in lines):
            open(cred, 'w').write(''.join(lines).rstrip() + '\n' + extra)
        stats = {'mapillary_photos_used': len(picked), 'mapillary_buildings': n_mly_b,
                 'mapillary_new': n_new, 'mapillary_replaced': n_over, 'photo_buildings_total': len(merged)}
        json.dump(stats, open(os.path.join(args.cache, 'stats.json'), 'w'), indent=1)
        print('STATS', json.dumps(stats))
    return 0

if __name__ == '__main__':
    sys.exit(main())
