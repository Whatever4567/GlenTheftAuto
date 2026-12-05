#!/usr/bin/env python3
"""v1.2.231: re-match ALL open street photos (Mapillary 2048 px + KartaView 2048 px) in the Clydebank town-centre bbox
to OSM walls and merge the measurements into world/gta-facades-params.bin.gz (same 8-byte format).

Photos live in a cache OUTSIDE the repo (see tools/gta-facades/README.md); only derived params are committed.
Wikimedia Commons / Geograph stills carry no camera heading, so their already-parsed walls (--base-parsed) are kept as the base.

  python3 tools/gta-facades/bake_open_photos.py --cache /workspace/cache/clydebank-streetphotos --work /workspace/cache/clydebank-streetphotos/bake \
      --base-parsed /path/merged-parsed.json --out-dir world
"""
import argparse, csv, hashlib, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bake_mapillary as bm
import bake_params

TOWN = (55.895, -4.415, 55.910, -4.385)   # S, W, N, E

def load_photos(cache, work):
    img = os.path.join(work, 'img'); os.makedirs(img, exist_ok=True)
    photos = []
    def link(pid, src):
        dst = os.path.join(img, hashlib.md5(pid.encode()).hexdigest() + '.jpg')
        if not os.path.exists(dst): os.symlink(src, dst)
    mdir = os.path.join(cache, 'mapillary')
    for m in json.load(open(os.path.join(mdir, 'images-meta.json'))):
        src = os.path.join(mdir, 'img_2048', m['id'] + '.jpg')
        if m.get('heading') is None or not os.path.exists(src): continue
        link(m['id'], src)
        photos.append({'id': m['id'], 'll': [m['lat'], m['lon']], 'heading': float(m['heading']), 'is_pano': bool(m['is_pano']), 'src': 'mapillary'})
    kdir = os.path.join(cache, 'kartaview')
    for k in json.load(open(os.path.join(kdir, 'images-meta.json'))):
        src = os.path.join(kdir, 'img_2048', str(k['id']) + '.jpg'); pid = 'kv%s' % k['id']
        h = k.get('heading')
        if h is None or not os.path.exists(src): continue
        link(pid, src)
        photos.append({'id': pid, 'll': [float(k['lat']), float(k['lng'])], 'heading': float(h), 'is_pano': False, 'src': 'kartaview', 'seq': k.get('sequence_id'), 'idx': k.get('sequence_index')})
    return photos

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', required=True); ap.add_argument('--work', required=True)
    ap.add_argument('--buildings', default='world/gta-buildings.bin.gz'); ap.add_argument('--out-dir', default='world')
    ap.add_argument('--tags', required=True); ap.add_argument('--pois', required=True)
    ap.add_argument('--base-parsed', required=True)
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True)
    bm.BBOX = TOWN
    photos = load_photos(a.cache, a.work)
    print('photos', len(photos), 'mapillary', sum(p['src'] == 'mapillary' for p in photos), 'kartaview', sum(p['src'] == 'kartaview' for p in photos))
    # bake_mapillary stages read/write <cache>/img, so point them at the work dir
    matches = bm.stage_match(a.work, a.buildings, photos, force=True)
    parsed = bm.stage_parse(a.work, a.buildings, photos, matches, force=True)
    by_id = {p['id']: p for p in photos}
    for r in parsed:
        p = by_id[r['photo']]
        if p['src'] == 'kartaview':
            r.update({'by': 'KartaView contributor', 'lic': 'CC BY-SA 4.0', 'src': 'kartaview',
                      'page': 'https://kartaview.org/details/%s/%s' % (p['seq'], p['idx'])})
    base = {}
    for r in json.load(open(a.base_parsed)):
        r = dict(r); r.setdefault('src', 'commons'); base[r['gi']] = r
    q = lambda x: x.get('colour_conf', 0) + x.get('grid_conf', 0) + x.get('shop_conf', 0) + 2 * x.get('face', 0)
    n_new = n_over = 0
    for r in parsed:
        old = base.get(r['gi'])
        if old is None: base[r['gi']] = r; n_new += 1
        elif q(r) >= q(old) - 0.5: base[r['gi']] = r; n_over += 1
    mp = os.path.join(a.work, 'merged-parsed.json'); json.dump(list(base.values()), open(mp, 'w'))
    bake_params.main(a.buildings, a.tags, a.pois, mp, os.path.join(a.out_dir, 'gta-facades-params.bin.gz'), os.path.join(a.work, 'bake-report.json'))
    n_src = {}
    for r in base.values(): n_src[r.get('src')] = n_src.get(r.get('src'), 0) + 1
    st = {'photos_matched': len({r['photo'] for r in parsed}), 'walls_parsed': len(parsed), 'new_buildings': n_new, 'replaced': n_over,
          'photo_buildings_total': len(base), 'by_src': n_src,
          'used_mapillary': len({r['photo'] for r in parsed if r.get('src') == 'mapillary'}),
          'used_kartaview': len({r['photo'] for r in parsed if r.get('src') == 'kartaview'})}
    json.dump(st, open(os.path.join(a.work, 'stats.json'), 'w'), indent=1); print('STATS', json.dumps(st))

if __name__ == '__main__': main()
