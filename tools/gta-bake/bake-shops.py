#!/usr/bin/env python3
"""v1.2.307 GLX-SHOPS: bake walk-in street-shop units for every OSM shop/amenity POI on the map -> world/gta-shops.json
Sources: OpenStreetMap POIs (ODbL; tools/gta-bake/fetch-shops-osm.py, OSM API tiles), building footprints (world/gta-buildings.bin.gz),
and for the Dalmuir fronts the buildings agent's shopfront segments (tools/gta-bake/shops-sf-dalmuir.json) so doors line up.
Each unit: front on a footprint wall (nearest to the POI), frame u along the front, f outward, w x d room, du door offset.
  python3 tools/gta-bake/bake-shops.py --pois /tmp/vz-mall/pois.json
"""
import argparse, json, math, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gta-facades'))
from facade_common import load_buildings, ll_to_xz, walls_of
def pip(x, z, ring):
    c = False; n = len(ring)
    for i in range(n):
        x1, z1 = ring[i]; x2, z2 = ring[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1: c = not c
    return c
SHOP = {'supermarket': 'big', 'convenience': 'big', 'general': 'big', 'variety_store': 'big', 'department_store': 'big', 'greengrocer': 'big', 'newsagent': 'cards', 'kiosk': 'cards', 'gift': 'cards', 'stationery': 'cards', 'florist': 'cards', 'books': 'cards', 'toys': 'cards',
  'bakery': 'food', 'butcher': 'food', 'confectionery': 'food', 'deli': 'food', 'alcohol': 'big', 'beverages': 'big', 'convenience;': 'big', 'chemist': 'pharm', 'cosmetics': 'pharm', 'health_food': 'pharm', 'optician': 'bank', 'hairdresser': 'salon', 'beauty': 'salon', 'barber': 'salon', 'tattoo': 'salon', 'nails': 'salon',
  'clothes': 'clothes', 'shoes': 'clothes', 'boutique': 'clothes', 'fashion_accessories': 'clothes', 'charity': 'clothes', 'second_hand': 'clothes', 'mobile_phone': 'tech', 'electronics': 'tech', 'computer': 'tech', 'video_games': 'tech', 'jewelry': 'jewel', 'watches': 'jewel', 'pawnbroker': 'jewel',
  'hardware': 'big', 'doityourself': 'big', 'furniture': 'big', 'bed': 'big', 'carpet': 'big', 'interior_decoration': 'big', 'houseware': 'big', 'bicycle': 'big', 'car_repair': 'big', 'car': 'big', 'tyres': 'big', 'pet': 'big', 'garden_centre': 'big', 'frozen_food': 'fridge',
  'travel_agency': 'bank', 'bookmaker': 'bank', 'betting': 'bank', 'copyshop': 'bank', 'dry_cleaning': 'bank', 'laundry': 'bank', 'funeral_directors': 'bank', 'estate_agent': 'bank', 'vacant': 'vacant'}
AMEN = {'cafe': 'food', 'restaurant': 'food', 'fast_food': 'food', 'pub': 'food', 'bar': 'food', 'ice_cream': 'food', 'food_court': 'food', 'nightclub': 'food', 'pharmacy': 'pharm', 'bank': 'bank', 'post_office': 'bank', 'library': 'bank', 'dentist': 'bank', 'doctors': 'bank', 'clinic': 'bank', 'vets': 'bank', 'bookmaker': 'bank', 'community_centre': 'bank', 'gym': 'gym', 'cinema': 'big'}
def cat(t):
    if t.get('shop') in SHOP: return SHOP[t['shop']]
    if t.get('amenity') in AMEN: return AMEN[t['amenity']]
    if t.get('leisure') in ('fitness_centre', 'sports_centre'): return 'gym'
    if t.get('shop'): return 'shop'
    return None
BR = {'food': ('#7a3b2a', '#ffffff'), 'big': ('#2f6a3a', '#ffffff'), 'cards': ('#5a3a7a', '#ffffff'), 'pharm': ('#1f7a4a', '#ffffff'), 'bank': ('#1f3a5c', '#ffffff'), 'salon': ('#7a3a5a', '#ffffff'), 'clothes': ('#3a3a42', '#ffffff'), 'tech': ('#1f4a7a', '#ffffff'), 'jewel': ('#2a2a2e', '#d4af37'), 'gym': ('#111111', '#f2c440'), 'fridge': ('#b01e2a', '#ffffff'), 'shop': ('#4a5a6a', '#ffffff')}
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--pois', required=True); ap.add_argument('--sf', default=os.path.join(os.path.dirname(__file__), 'shops-sf-dalmuir.json'))
    ap.add_argument('--out', default='world/gta-shops.json'); ap.add_argument('--buildings', default='world/gta-buildings.bin.gz'); a = ap.parse_args()
    hdr, B, _ = load_buildings(a.buildings)
    P = json.load(open(a.pois))['pois']
    grid = {}
    for b in B:
        if b['area'] < 25 or b['h'] < 2.5: continue
        xs = [p[0] for p in b['ring']]; zs = [p[1] for p in b['ring']]
        for gx in range(int(min(xs) // 64), int(max(xs) // 64) + 1):
            for gz in range(int(min(zs) // 64), int(max(zs) // 64) + 1): grid.setdefault((gx, gz), []).append(b)
    skip = lambda x, z: 3290 < x < 3640 and 3225 < z < 3612   # Clyde Shopping Centre + Omniplex + Asda have their own interiors
    units = []; byw = {}
    for p in P:
        t = p['tags']; c = cat(t); x, z = ll_to_xz(hdr, p['lat'], p['lon'])
        if not c or c == 'vacant' or skip(x, z) or not t.get('name'): continue
        cand = grid.get((int(x // 64), int(z // 64)), [])
        inb = [b for b in cand if pip(x, z, b['ring'])]
        best = None
        for b in (inb or cand):
            for (i, A, Bp, M, U, Nn, L) in walls_of(b, 3.0):
                ex, ez = Bp[0] - A[0], Bp[1] - A[1]; tt = max(0, min(1, ((x - A[0]) * ex + (z - A[1]) * ez) / (L * L))); dd = math.hypot(x - A[0] - tt * ex, z - A[1] - tt * ez)
                if dd < (best[0] if best else (40 if inb else 14)): best = (dd, b, i, A, Bp, Nn, L, tt)
        if not best: continue
        _, b, i, A, Bp, Nn, L, tt = best
        byw.setdefault((b['gi'], i), []).append({'p': p, 't': t, 'c': c, 'b': b, 'A': A, 'B': Bp, 'N': Nn, 'L': L, 'tt': tt, 'x': x, 'z': z})
    SFL = json.load(open(a.sf))['sf']
    SFK = {'Clydebank & Real Co-op': 'big', 'Terminus Store': 'big', 'Dalmuir Barber Shop': 'salon', 'Day-Today Express': 'big', 'The Mountblow': 'food', 'Villa Bakery': 'food', 'Picasso': 'food', 'Takeaway': 'food', 'Hardware': 'big', 'Newsagent': 'cards', 'Dalmuir Pharmacy': 'pharm'}
    sfmid = []
    for s in SFL:
        sfmid.append(((s['a'][0] + s['b'][0]) / 2, (s['a'][1] + s['b'][1]) / 2))
    for k in list(byw.keys()):   # OSM POIs standing at a known Dalmuir front are replaced by that front
        byw[k] = [r for r in byw[k] if min(math.hypot(r['x'] - m[0], r['z'] - m[1]) for m in sfmid) > 16]
    SF = {}
    for (gi, wi), lst in byw.items():
        if not lst: continue
        lst.sort(key=lambda r: r['tt']); L = lst[0]['L']; A = lst[0]['A']; Bp = lst[0]['B']; ux, uz = (Bp[0] - A[0]) / L, (Bp[1] - A[1]) / L
        for k, r in enumerate(lst):
            lo = 0 if k == 0 else (lst[k - 1]['tt'] + r['tt']) / 2 * L; hi = L if k == len(lst) - 1 else (lst[k + 1]['tt'] + r['tt']) / 2 * L
            w = min(hi - lo, 9.0 if r['c'] != 'big' else 16.0); cu = max(lo + w / 2, min(hi - w / 2, r['tt'] * L)) if hi - lo > w else (lo + hi) / 2
            if w < 2.8: continue
            r['w'] = w; r['u0'] = cu
    out = []
    for s in SFL:
        sl = math.hypot(s['b'][0] - s['a'][0], s['b'][1] - s['a'][1]); ux, uz = (s['b'][0] - s['a'][0]) / sl, (s['b'][1] - s['a'][1]) / sl; nx, nz = s['n']
        mx, mz = (s['a'][0] + s['b'][0]) / 2 - nx * 1.0, (s['a'][1] + s['b'][1]) / 2 - nz * 1.0
        bb = next((b for b in grid.get((int(mx // 64), int(mz // 64)), []) if pip(mx, mz, b['ring'])), None)
        if not bb: print('no building for', s['name']); continue
        gym = s.get('gym'); w = sl - 3.4 if gym else sl; cx, cz = s['a'][0] + ux * w / 2, s['a'][1] + uz * w / 2
        d = 0.0
        while d < 22.0 and all(pip(cx - nx * (d + 0.5) + ux * f * w, cz - nz * (d + 0.5) + uz * f * w, bb['ring']) for f in (-0.4, 0, 0.4)): d += 0.5
        d -= 0.4; k = SFK.get(s['name'], 'shop'); bc = '#%02x%02x%02x' % tuple(int(v * 255) for v in s['fc']); tc = '#%02x%02x%02x' % tuple(int(v * 255) for v in s['tc'])
        o = {'n': s['name'].replace('Clydebank & Real Co-op', 'Co-op Food'), 'k': k, 'cx': round(cx, 2), 'cz': round(cz, 2), 'ux': round(ux, 4), 'uz': round(uz, 4), 'fx': round(nx, 4), 'fz': round(nz, 4), 'w': round(w, 1), 'd': round(min(d, 22), 1), 'du': round(-w / 2 + 0.9, 1), 'bc': bc, 'tc': tc, 'sf': 1, 'b': bb['gi']}
        out.append(o); print('sf', o['n'], o['k'], o['w'], o['d'])
        if gym:
            out.append({'n': gym['text'], 'k': 'gymup', 'cx': round(cx + ux * (w / 2 + 1.7), 2), 'cz': round(cz + uz * (w / 2 + 1.7), 2), 'ux': o['ux'], 'uz': o['uz'], 'fx': o['fx'], 'fz': o['fz'], 'w': 3.4, 'd': o['d'], 'du': 0.85, 'bc': '#111111', 'tc': '#ffffff', 'span': round(sl, 1), 'sf': 1, 'b': o['b']})
    for (gi, wi), lst in byw.items():
        for r in lst:
            if 'w' not in r: continue
            A, Bp, L = r['A'], r['B'], r['L']; ux, uz = (Bp[0] - A[0]) / L, (Bp[1] - A[1]) / L; nx, nz = r['N']
            cx, cz = A[0] + ux * r['u0'], A[1] + uz * r['u0']; w = r['w']; du = 0.0; sf = 0; name = r['t'].get('name') or ''
            gym = None
            s = SF.get(name) or next((v for k, v in SF.items() if name and (name.lower() in k.lower() or k.lower() in name.lower())), None)
            if s and math.hypot((s['a'][0] + s['b'][0]) / 2 - cx, (s['a'][1] + s['b'][1]) / 2 - cz) < 30:
                sl = math.hypot(s['b'][0] - s['a'][0], s['b'][1] - s['a'][1]); sux, suz = (s['b'][0] - s['a'][0]) / sl, (s['b'][1] - s['a'][1]) / sl
                ux, uz, nx, nz = sux, suz, s['n'][0], s['n'][1]; sf = 1
                if s.get('gym'): w = sl - 3.4; gym = {'span': sl, 'text': s['gym']['text']}
                else: w = sl
                cx, cz = s['a'][0] + ux * w / 2, s['a'][1] + uz * w / 2; du = -w / 2 + 0.9
            # depth: inwards until the footprint ends (sampling across the unit)
            d = 0.0; ring = r['b']['ring']
            while d < 22.0:
                ok = all(pip(cx - nx * (d + 0.5) + ux * f * w, cz - nz * (d + 0.5) + uz * f * w, ring) for f in (-0.4, 0, 0.4))
                if not ok: break
                d += 0.5
            d -= 0.4
            if d < 3.4: continue
            k = r['c']; bc, tc = BR.get(k, BR['shop'])
            o = {'n': name, 'k': k, 'cx': round(cx, 2), 'cz': round(cz, 2), 'ux': round(ux, 4), 'uz': round(uz, 4), 'fx': round(nx, 4), 'fz': round(nz, 4), 'w': round(w, 1), 'd': round(min(d, 22), 1), 'du': round(du, 1), 'bc': bc, 'tc': tc, 'osm': r['p']['id'], 'b': r['b']['gi']}
            if sf: o['sf'] = 1
            if s: o['bc'] = '#%02x%02x%02x' % tuple(int(v * 255) for v in s['fc']); o['tc'] = '#%02x%02x%02x' % tuple(int(v * 255) for v in s['tc'])
            out.append(o)
            if gym:
                gx = cx + ux * (w / 2 + 1.7); gz = cz + uz * (w / 2 + 1.7)
                out.append({'n': gym['text'], 'k': 'gymup', 'cx': round(gx, 2), 'cz': round(gz, 2), 'ux': o['ux'], 'uz': o['uz'], 'fx': o['fx'], 'fz': o['fz'], 'w': 3.4, 'd': o['d'], 'du': 0.85 - 1.7 + 0.0, 'bc': '#111111', 'tc': '#ffffff', 'span': round(gym['span'], 1), 'sf': 1, 'b': o['b']})
    json.dump({'src': 'OpenStreetMap contributors (ODbL) POIs; footprints of the game map; Dalmuir front segments from the buildings pass', 'shops': out}, open(a.out, 'w'), separators=(',', ':'))
    import collections; print(len(P), 'pois ->', len(out), 'units;', collections.Counter(o['k'] for o in out).most_common(14), 'sf', sum(1 for o in out if o.get('sf')))
if __name__ == '__main__': main()
