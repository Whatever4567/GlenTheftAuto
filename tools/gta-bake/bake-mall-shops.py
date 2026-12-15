#!/usr/bin/env python3
"""v1.2.3xx GLX-MALL2: bake the Clyde Shopping Centre shop units into world/gta-mall-shops.json.

Sources (no Google data):
  * OpenStreetMap (ODbL) via the OSM API 0.6 map call: shop=*/amenity=* nodes and shop ways in the centre, the centre footprint
    (way 897327718), cached in --osm (map.json)
  * the centre's own public store directory (clyde-shoppingcentre.co.uk/stores/<shop>/): shop name + unit number + street,
    cached in --dir (directory.json). Only names / unit numbers are used; no logos or images.
Placement: unit slots run along both walls of the real indoor corridors (world/gta-mall.json). Shops that OSM places are snapped to
the nearest slot (anchors); the rest are put in unit-number order along their street, interpolated between the anchors.
Shops OSM places away from the corridors get a street-facing unit on the nearest footprint wall.
  python3 tools/gta-bake/bake-mall-shops.py --osm /tmp/vz-mall/map3.json --dir /tmp/vz-mall/directory.json
"""
import argparse, json, math, os, re, sys, html
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'gta-facades'))
from facade_common import load_buildings, ll_to_xz

FOOT = 897327718
BIG = {1117021669: 'Primark', 1117021668: 'TJ Hughes', 1117021667: 'Dunelm', 1117021671: 'Home Bargains'}
WAYMAP = {'sylvania way': [188983087], 'sylvania way south': [188983087, 188983088], 'carinthia way': [1359593838], 'britannia way': [727464623]}

def pip(x, z, ring):
    c = False; n = len(ring)
    for i in range(n):
        x1, z1 = ring[i]; x2, z2 = ring[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1: c = not c
    return c

def norm(s): return re.sub(r'[^a-z0-9]', '', html.unescape(s or '').lower().replace('&', 'and'))

CATS = [  # (category, keywords in name or osm type)
 ('food', ['mcdonald', 'subway', 'greggs', 'domino', 'nando', 'booffi', 'costa', 'cafe', 'café', 'fika', 'bread', 'foodfillas', 'graham', 'fast_food', 'restaurant', 'marmaris', 'butcher', 'gobstopper', 'candy']),
 ('gym', ['gym', 'tenpin']),
 ('salon', ['barber', 'nails', 'hair', 'brows', 'tan', 'supercuts', 'beauty', 'glamour']),
 ('jewel', ['jewel', 'pandora', 'warren james', 'ramsdens', 'harvey', 'cash generator', 'perfume', 'fragrance']),
 ('bank', ['bank', 'tsb', 'virgin money', 'post office', 'post_office', 'travel', 'tui', 'eurochange', 'ladbrokes', 'gaming', 'shopmobility', 'mobility', 'timpson', 'max spielmann', 'specsavers', 'optician', 'hearing']),
 ('tech', ['ee', 'o2', 'vodafone', 'cex', 'fixstation', 'game', 'mobile', 'vap', 'onebeyond', 'reverence', 'argos', 'catalogue']),
 ('fridge', ['iceland', 'frozen']),
 ('big', ['primark', 'tj hughes', 'dunelm', 'home bargains', 'b & m', 'b&m', 'poundland', 'savers', 'the works', 'home plus', 'entertainer', 'semichem', 'jupiter', 'bhf furniture', 'department', 'variety']),
 ('pharm', ['boots', 'superdrug', 'holland', 'chemist', 'pharmacy']),
 ('clothes', ['fashion', 'new look', 'bonmarch', 'moda', 'jd sports', 'image wear', 'officers club', 'deichmann', 'trespass', 'babywear', 'celtic', 'mr cooper', 'clothes', 'debra', 'hospice', 'chest, heart', 'market hall']),
 ('cards', ['card', 'gift', 'crafty', 'flowers', 'news', 'wrap']),
]
def cat_of(name, typ=''):
    s = (name or '').lower() + ' ' + (typ or '')
    for c, kws in CATS:
        for k in kws:
            if (len(k) <= 3 and re.search(r'\b' + re.escape(k) + r'\b', s)) or (len(k) > 3 and k in s): return c
    return 'shop'

BRAND = {  # plain fascia colour, text colour (no logos)
 'boots': ('#0b2d6b', '#ffffff'), 'bootsopticians': ('#0b2d6b', '#ffffff'), 'greggs': ('#00558f', '#ffd200'), 'primark': ('#1aa7d9', '#ffffff'),
 'superdrug': ('#d6006e', '#ffffff'), 'costacoffee': ('#6d1f37', '#ffffff'), 'mcdonalds': ('#c8102e', '#ffc72c'), 'subway': ('#008c15', '#ffc600'),
 'nandos': ('#1a1a1a', '#e2231a'), 'iceland': ('#d2212e', '#ffffff'), 'poundland': ('#5aa832', '#ffffff'), 'bandm': ('#4b2b7f', '#ffffff'),
 'homebargains': ('#e2231a', '#ffffff'), 'cardfactory': ('#e4007c', '#ffffff'), 'ee': ('#007b85', '#ffe800'), 'o2': ('#0019a5', '#ffffff'),
 'vodafone': ('#e60000', '#ffffff'), 'tsb': ('#0a3a7a', '#ffffff'), 'royalbankofscotland': ('#1d2b5c', '#ffffff'), 'postoffice': ('#e10a0a', '#ffd400'),
 'clydebankpostoffice': ('#e10a0a', '#ffd400'), 'specsavers': ('#00843d', '#ffffff'), 'hollandandbarrett': ('#006241', '#ffffff'), 'newlook': ('#111111', '#ffffff'),
 'deichmann': ('#e2001a', '#ffffff'), 'pandora': ('#111111', '#ffffff'), 'celticshop': ('#00843d', '#ffffff'), 'dunelm': ('#f08a00', '#ffffff'),
 'tjhughes': ('#c8102e', '#ffffff'), 'ladbrokes': ('#e2231a', '#ffffff'), 'cex': ('#e2231a', '#ffffff'), 'dominospizza': ('#006491', '#ffffff'),
 'dominos': ('#006491', '#ffffff'), 'jdsports': ('#111111', '#ffcc00'), 'theworks': ('#e3e0d8', '#c8102e'), 'savers': ('#e5007e', '#ffffff'),
 'theentertainer': ('#ffcc00', '#c8102e'), 'puregym': ('#111111', '#00b5e2'), 'argos': ('#d42114', '#ffffff'), 'tui': ('#0a2b5c', '#d40e14'),
 'haystravel': ('#3a2c7a', '#ffffff'), 'barrheadtravel': ('#00205b', '#ffffff'), 'virginmoney': ('#cc0000', '#ffffff'), 'timpson': ('#00264d', '#ffffff'),
 'maxspielmann': ('#00264d', '#ffffff'), 'thefragranceshop': ('#111111', '#ffffff'), 'theperfumeshop': ('#2b2b2b', '#ffffff'), 'warrenjames': ('#111111', '#d4af37'),
 'ramsdens': ('#5b2c83', '#ffffff'), 'harveyandthompson': ('#00205b', '#ffffff'), 'cashgenerator': ('#f5a800', '#1a1a1a'), 'officersclub': ('#1a1a1a', '#ffffff'),
 'bonmarche': ('#7a1f4b', '#ffffff'), 'trespass': ('#1a1a1a', '#ffffff'), 'supercuts': ('#d6001c', '#ffffff'), 'omniplex': ('#e30613', '#ffffff'),
 'booffi': ('#2b2b2b', '#f2c440'), 'glamour': ('#e6a6c4', '#3a1a2a'), 'debra': ('#5a2a82', '#ffffff'), 'eurochange': ('#00843d', '#ffffff'),
}
MUTED = ['#3e5a6e', '#6e4a3a', '#4a6a4a', '#5a4a6e', '#6e6a3a', '#3a5a5a', '#7a3a3a', '#2e3e5e', '#5e5e5e', '#4e3a2a']

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--osm', required=True); ap.add_argument('--dir', required=True)
    ap.add_argument('--mall', default='world/gta-mall.json'); ap.add_argument('--out', default='world/gta-mall-shops.json')
    ap.add_argument('--buildings', default='world/gta-buildings.bin.gz')
    a = ap.parse_args()
    hdr, _, _ = load_buildings(a.buildings)
    el = json.load(open(a.osm))['elements']
    nodes = {e['id']: e for e in el if e['type'] == 'node'}; ways = {e['id']: e for e in el if e['type'] == 'way'}
    XZ = lambda la, lo: ll_to_xz(hdr, la, lo)
    wxz = lambda w: [XZ(nodes[n]['lat'], nodes[n]['lon']) for n in w['nodes'] if n in nodes]
    ring = wxz(ways[FOOT]); ring = ring[:-1] if ring[0] == ring[-1] else ring
    M = json.load(open(a.mall))
    cors = []
    for c in M['cors']:
        P = [(c['pts'][i], c['pts'][i + 1]) for i in range(0, len(c['pts']), 2)]
        cors.append({'id': c['id'], 'name': c['name'], 'hw': c['hw'], 'P': P})
    ents = M['ents']
    def strip_dist(x, z, skip=None):   # signed distance outside the nearest corridor strip (<0 inside)
        best = 1e9
        for c in cors:
            if c['id'] == skip: continue
            P = c['P']
            for i in range(len(P) - 1):
                ax, az = P[i]; bx, bz = P[i + 1]; ex, ez = bx - ax, bz - az; L2 = ex * ex + ez * ez or 1
                t = max(0, min(1, ((x - ax) * ex + (z - az) * ez) / L2)); best = min(best, math.hypot(x - ax - t * ex, z - az - t * ez) - c['hw'])
        return best
    # ---- slots ----
    slots = []
    for c in cors:
        P = c['P']; hw = c['hw']; cum = 0
        door_end = [any(math.hypot(e['x'] - P[k][0], e['z'] - P[k][1]) < 1.5 for e in ents) for k in (0, -1)]
        tot = sum(math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(len(P) - 1))
        for i in range(len(P) - 1):
            ax, az = P[i]; bx, bz = P[i + 1]; L = math.hypot(bx - ax, bz - az)
            if L < 4: cum += L; continue
            dx, dz = (bx - ax) / L, (bz - az) / L; nx, nz = -dz, dx
            nb = max(1, round(L / 7.0)); bw = L / nb
            for sd in (-1, 1):
                for k in range(nb):
                    tm = (k + 0.5) * bw; T = cum + tm
                    if (door_end[0] and T < 8) or (door_end[1] and T > tot - 8): continue
                    if hw < 3.2: continue
                    wx, wz = ax + dx * tm + nx * sd * hw, az + dz * tm + nz * sd * hw
                    if strip_dist(wx, wz, c['id']) < 1.0: continue
                    if not pip(wx - nx * sd * 0.5, wz - nz * sd * 0.5, ring): pass
                    slots.append({'cor': c['id'], 'T': T, 'x': wx, 'z': wz, 'ux': dx, 'uz': dz, 'fx': -nx * sd, 'fz': -nz * sd, 'w': bw - 0.2, 'shop': None})
            cum += L
    # room depth behind each slot: clip to the footprint and away from other corridors
    def room_ok(s, d, w, taken):
        bx, bz = -s['fx'], -s['fz']
        for vi in range(1, int(d) + 1):
            for ui in (-0.42, -0.2, 0, 0.2, 0.42):
                x = s['x'] + bx * vi + s['ux'] * ui * w; z = s['z'] + bz * vi + s['uz'] * ui * w
                if not pip(x, z, ring) or strip_dist(x, z) < 0.6: return False
                for r in taken:
                    lx, lz = x - r['cx'], z - r['cz']
                    if abs(lx * r['ux'] + lz * r['uz']) < r['w'] / 2 - 0.05 and -0.3 < -(lx * r['fx'] + lz * r['fz']) < r['d'] + 0.3: return False
        return True
    taken = []
    def fit(s, dmax):
        d = dmax
        while d >= 4 and not room_ok(s, d, s['w'], taken): d -= 1
        return d if d >= 4 else 0
    # ---- shops ----
    osm = []
    for e in el:
        t = e.get('tags') or {}
        typ = t.get('shop') or (t.get('amenity') if t.get('amenity') in ('cafe', 'restaurant', 'fast_food', 'pharmacy', 'bank', 'post_office', 'cinema') else None)
        if not typ or typ in ('mall', 'vacant'): continue
        if e['type'] == 'node': x, z = XZ(e['lat'], e['lon']); poly = None
        elif e['type'] == 'way' and e['id'] in BIG: poly = wxz(e); x = sum(p[0] for p in poly) / len(poly); z = sum(p[1] for p in poly) / len(poly)
        else: continue
        if not (pip(x, z, ring) or poly): continue
        osm.append({'id': e['id'], 'name': t.get('name') or t.get('brand'), 'typ': typ, 'x': x, 'z': z, 'poly': poly})
    D = json.load(open(a.dir))
    D = [d for d in D if not re.search(r'asda|omniplex', d['name'].lower())]   # own buildings: get their own interiors
    for d in D: d['name'] = html.unescape(d['name']); d['key'] = norm(d['name'])
    out = []
    def nearest_slot(x, z, cor_ids=None, poly=None):
        best = None
        for s in slots:
            if s['shop'] or (cor_ids and s['cor'] not in cor_ids): continue
            if poly: dd = min(math.hypot(s['x'] - p[0], s['z'] - p[1]) for p in poly)
            else: dd = math.hypot(s['x'] - x, s['z'] - z)
            if best is None or dd < best[0]: best = (dd, s)
        return best
    def place(s, shop, big=False):
        s['shop'] = shop; dmax = 22 if big else 12
        d = fit(s, dmax)
        cx, cz = s['x'], s['z']
        r = {'cx': round(cx, 2), 'cz': round(cz, 2), 'ux': round(s['ux'], 4), 'uz': round(s['uz'], 4), 'fx': round(s['fx'], 4), 'fz': round(s['fz'], 4), 'w': round(s['w'], 2), 'd': d}
        if d: taken.append(r)
        r.update(shop); out.append(r)
    def dir_match(name):
        k = norm(name)
        for d in D:
            if d['key'] and (d['key'] == k or (len(k) > 3 and (d['key'].startswith(k) or k.startswith(d['key']) or k.endswith(d['key'])))): return d
        return None
    anchors = {}   # cor -> [(num, T)]
    used = set()
    # big OSM stores first, then OSM nodes
    for o in sorted(osm, key=lambda o: 0 if o['poly'] else 1):
        dm = dir_match(o['name'] or '')
        cand = nearest_slot(o['x'], o['z'], poly=o['poly'])
        if not cand: continue
        dist, s = cand
        sh = {'n': o['name'], 'k': cat_of(o['name'], o['typ']), 'src': 'osm' + ('+dir' if dm else ''), 'osm': o['id']}
        if dm: sh['unit'] = (dm['num'] or '') + ' ' + (dm['way'] or ''); used.add(dm['u'])
        if dist > 12 and not o['poly']:
            # street-facing unit on the nearest footprint wall
            best = None
            for i in range(len(ring)):
                ax, az = ring[i]; bx, bz = ring[(i + 1) % len(ring)]; ex, ez = bx - ax, bz - az; L = math.hypot(ex, ez) or 1
                t = max(0, min(1, ((o['x'] - ax) * ex + (o['z'] - az) * ez) / (L * L))); px, pz = ax + t * ex, az + t * ez
                dd = math.hypot(o['x'] - px, o['z'] - pz)
                if L > 6 and (best is None or dd < best[0]): best = (dd, px, pz, ex / L, ez / L)
            if best and best[0] < 25:
                _, px, pz, ux, uz = best; fx, fz = uz, -ux
                if pip(px + fx * 2, pz + fz * 2, ring): fx, fz = -fx, -fz
                s2 = {'cor': 0, 'T': 0, 'x': px, 'z': pz, 'ux': ux, 'uz': uz, 'fx': fx, 'fz': fz, 'w': 6.8, 'shop': None}
                sh['out'] = 1; place(s2, sh); continue
        if dm and dm['way'] and dm['num']:
            anchors.setdefault(dm['way'].lower(), []).append((int(re.match(r'\d+', dm['num']).group()), s['T'], s['cor']))
        place(s, sh, big=bool(o['poly']))
    # directory shops by unit number
    for way, cids in WAYMAP.items():
        lst = sorted([d for d in D if d['u'] not in used and (d['way'] or '').lower() == way and d['num']], key=lambda d: int(re.match(r'\d+', d['num']).group()))
        anc = sorted(anchors.get(way, []))
        cs = [s for s in slots if s['cor'] in cids]
        if not cs: continue
        Tmin, Tmax = min(s['T'] for s in cs), max(s['T'] for s in cs)
        nums = [int(re.match(r'\d+', d['num']).group()) for d in lst] or [0]
        def predT(n):
            A = [x for x in anc if x[2] == cids[0]]
            if len(A) >= 2:
                for i in range(len(A) - 1):
                    if A[i][0] <= n <= A[i + 1][0] or i == len(A) - 2 or n < A[0][0]:
                        n0, t0, _ = A[i]; n1, t1, _ = A[i + 1]
                        return t0 + (t1 - t0) * (n - n0) / ((n1 - n0) or 1)
            if len(A) == 1: return A[0][1] + (n - A[0][0]) * 1.5
            lo, hi = min(nums), max(nums); return Tmin + (Tmax - Tmin) * (n - lo) / ((hi - lo) or 1)
        for d in lst:
            n = int(re.match(r'\d+', d['num']).group()); tp = max(Tmin, min(Tmax, predT(n)))
            if way == 'sylvania way south': tp = Tmax - (Tmax - Tmin) * 0.25 * (n / 60.0)
            fr = [s for s in cs if not s['shop']]
            if not fr: fr = [s for s in slots if not s['shop']]
            if not fr: break
            s = min(fr, key=lambda s: abs(s['T'] - tp) + (0 if s['cor'] in cids else 50))
            used.add(d['u']); place(s, {'n': d['name'], 'k': cat_of(d['name']), 'src': 'dir', 'unit': d['num'] + ' ' + d['way']})
    # leftover directory shops without a street -> any free slot; remaining slots -> vacant (TO LET)
    for d in D:
        if d['u'] in used or d['name'].startswith('http') or d['way'] and d['way'].lower() not in WAYMAP: continue
        fr = [s for s in slots if not s['shop']]
        if not fr: break
        used.add(d['u']); place(fr[len(fr) // 2], {'n': d['name'], 'k': cat_of(d['name']), 'src': 'dir'})
    for s in slots:
        if not s['shop']: place(s, {'n': '', 'k': 'vacant', 'src': 'slot'})
    for r in out:
        b = BRAND.get(norm(r['n'])); 
        if not b:
            h = sum(ord(ch) for ch in r['n']) if r['n'] else 0; b = (MUTED[h % len(MUTED)], '#ffffff')
        r['bc'], r['tc'] = b
    res = {'src': 'OpenStreetMap contributors (ODbL) shop positions + footprint way %d; unit names/numbers from the centre public store directory (clyde-shoppingcentre.co.uk/stores); placement baked by tools/gta-bake/bake-mall-shops.py' % FOOT,
           'shops': out}
    json.dump(res, open(a.out, 'w'), separators=(',', ':'))
    real = [r for r in out if r['k'] != 'vacant']
    print(len(slots), 'slots;', len(real), 'shops (', sum(1 for r in real if r['src'].startswith('osm')), 'osm-placed,', sum(1 for r in real if r['src'] == 'dir'), 'directory ) ;',
          sum(1 for r in real if r['d']), 'enterable;', len(out) - len(real), 'vacant')
    for r in real: print(' ', r['src'], r['k'], r['n'], r.get('unit', ''), round(r['cx']), round(r['cz']), 'd', r['d'], 'out' if r.get('out') else '')
    print('unplaced dir:', [d['name'] for d in D if d['u'] not in used])

if __name__ == '__main__': main()
