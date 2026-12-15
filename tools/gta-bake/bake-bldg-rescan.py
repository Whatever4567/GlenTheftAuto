# ---- v1.2.30x GLX-BLDG-RESCAN (Visualz, BLO-16): world/microcube/bldg-rescan.bin.gz ----
# Frankie (t151): "all the other buildings need a new scan update with all the map data". Every game building (world/gta-buildings.bin.gz)
# is re-measured from the 1 m Scottish Public Sector LiDAR (Phase 5, 2020-21, OGL v3; Skulpter's resample in gta-microcube-share/terrain):
#  - height: p90 of the DSM inside the footprint (0.5 m inset) minus the LOWEST bare-ground (DTM) sample along the walls, because the game
#    stands every building on the lowest ground round its walls (bldBase). Tree canopy over a small roof: median + 1.1 m.
#  - eave: p12 of the roof pixels (DSM above ground + 1.5 m) -> roof rise = top - eave; storeys from the eave.
#  - roof shape: least-squares fit of flat / gable (ridge along either axis) / hip planes in the footprint's own rotated rectangle.
# Material / colour: Skulpter's buildings-ref.json (OSM tags + LiDAR + Geograph photos + street/era inference) matched by centroid (7 m),
# mapped onto real Clydebank palettes (harl/roughcast creams and greys, red/blonde sandstone, red/buff brick, grey cladding; slate,
# grey/brown/red concrete tile, felt). Small per-building jitter so a street never repeats exactly. OSM tags (roof:shape, building:levels)
# win when present (they are inside buildings-ref with 'osm' source). No Google data of any kind.
# Record (24 bytes, sorted by id): u32 id, u16 cx*2, u16 cz*2, u16 top*10 (0 = keep game), u8 rise*10, u8 roof (0 flat 1 gable 2 hip
# 255 keep), u8 floors (0 keep), u8 kit cls (255 keep), u8 mat (FP_MATS idx, 255 keep), u8 conf bits (1 lidar h, 2 lidar roof,
# 4 photo/osm material, 8 osm roof, 16 landmark), u8 wall r,g,b, u8 roof r,g,b, u8 cover (0 slate 1 tile 2 flat 3 metal), u8 kind
# (1 house 2 tenement 3 flats 4 outbuilding 5 shop 6 civic 7 shed). Landmarks + every Dalmuir shop: world/microcube/bldg-landmarks.json (facade extras).
# Clydebank Shopping Centre (OSM way 897327718) is skipped: its shell belongs to the mall-interior work.
# Usage: python3 bake-bldg-rescan.py TERRAIN_DIR BUILDINGS_REF_JSON OUT
import gzip, json, struct, sys, glob, re, math, hashlib
import numpy as np
from PIL import Image

def contains(poly, P):
    x = P[:, 0]; z = P[:, 1]; ins = np.zeros(len(P), bool); n = len(poly)
    for i in range(n):
        ax, az = poly[i]; bx, bz = poly[(i + 1) % n]
        c = ((az > z) != (bz > z))
        with np.errstate(divide='ignore', invalid='ignore'):
            xi = ax + (z - az) * (bx - ax) / (bz - az)
        ins ^= c & (x < xi)
    return ins

def edist(poly, P):
    d = np.full(len(P), 1e9); n = len(poly)
    for i in range(n):
        ax, az = poly[i]; bx, bz = poly[(i + 1) % n]; ex, ez = bx - ax, bz - az; L2 = ex * ex + ez * ez or 1e-9
        t = np.clip(((P[:, 0] - ax) * ex + (P[:, 1] - az) * ez) / L2, 0, 1)
        d = np.minimum(d, np.hypot(P[:, 0] - ax - t * ex, P[:, 1] - az - t * ez))
    return d

def load_buildings(root):
    b = gzip.open(root + '/world/gta-buildings.bin.gz').read()
    hl = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + hl]); o = 4 + hl
    ol = struct.unpack('<I', b[o:o + 4])[0]; o += 4
    offs = struct.unpack('<%dI' % (ol // 4), b[o:o + ol]); o += ol; d = b[o:]; q = h['q']; B = []
    for ti in range(len(offs) - 1):
        p, e, k = offs[ti], offs[ti + 1], 0
        while p < e:
            cls, roof, flags, nr = d[p], d[p + 1], d[p + 2], d[p + 3]; hh = struct.unpack('<H', d[p + 4:p + 6])[0] / 10; mh = struct.unpack('<H', d[p + 6:p + 8])[0] / 10; p += 12; rings = []
            for _ in range(nr):
                n, x, z = struct.unpack('<HHH', d[p:p + 6]); p += 6; pts = [(x * q, z * q)]
                for i in range(1, n):
                    dx, dz = struct.unpack('<hh', d[p:p + 4]); p += 4; x += dx; z += dz; pts.append((x * q, z * q))
                rings.append(pts)
            B.append(dict(id=ti * 4096 + k, cls=cls, roof=roof, flags=flags, h=hh, mh=mh, ring=rings[0], nr=nr)); k += 1
    return B

def hsh(i, s):
    return int(hashlib.md5(('%d:%d' % (i, s)).encode()).hexdigest()[:8], 16) / 4294967296.0

def jit(c, i, a=0.06):
    j = 1 + (hsh(i, 7) - 0.5) * a * 2; w = (hsh(i, 9) - 0.5) * a
    return [max(0, min(1, c[0] * j * (1 + w))), max(0, min(1, c[1] * j)), max(0, min(1, c[2] * j * (1 - w)))]

def pick(lst, i, s=3):
    return lst[int(hsh(i, s) * len(lst)) % len(lst)]

# real palettes (sRGB 0..1)
HARL_CREAM = [[0.89, 0.87, 0.81], [0.86, 0.82, 0.72], [0.82, 0.78, 0.68], [0.91, 0.90, 0.86], [0.84, 0.80, 0.73]]
HARL_GREY = [[0.72, 0.71, 0.68], [0.64, 0.64, 0.62], [0.78, 0.77, 0.74], [0.68, 0.66, 0.62]]
HARL_WHITE = [[0.93, 0.92, 0.89], [0.90, 0.90, 0.87]]
RED_SAND = [[0.62, 0.37, 0.30], [0.56, 0.33, 0.27], [0.66, 0.41, 0.33], [0.59, 0.35, 0.29]]
BLOND_SAND = [[0.78, 0.68, 0.52], [0.73, 0.63, 0.48], [0.82, 0.73, 0.57]]
RED_BRICK = [[0.60, 0.36, 0.27], [0.53, 0.31, 0.24], [0.66, 0.43, 0.32], [0.57, 0.38, 0.30]]
BUFF_BRICK = [[0.76, 0.62, 0.45], [0.70, 0.57, 0.41], [0.80, 0.67, 0.50]]
CLAD = [[0.58, 0.62, 0.65], [0.52, 0.56, 0.60], [0.63, 0.65, 0.66]]
CONC = [[0.66, 0.65, 0.62], [0.60, 0.59, 0.57], [0.72, 0.71, 0.68]]
R_SLATE = [[0.30, 0.31, 0.34], [0.34, 0.35, 0.38], [0.27, 0.28, 0.31]]
R_TGREY = [[0.38, 0.38, 0.40], [0.33, 0.33, 0.35], [0.43, 0.43, 0.44]]
R_TBROWN = [[0.40, 0.33, 0.28], [0.36, 0.30, 0.26]]
R_TRED = [[0.55, 0.37, 0.31], [0.50, 0.34, 0.29], [0.58, 0.40, 0.33]]   # v1.2.303: Esri World Imagery check (Faifley / Mountblow terraces, by eye, no pixels kept): weathered salmon-brown concrete tile, not pink
R_FELT = [[0.28, 0.28, 0.29], [0.33, 0.33, 0.34], [0.46, 0.45, 0.43]]
R_METAL = [[0.55, 0.57, 0.58], [0.48, 0.51, 0.53]]
KIND = {'house': 1, 'tenement': 2, 'flats': 3, 'outbuilding': 4, 'shop': 5, 'church': 6, 'school': 6, 'civic': 6, 'bigshed': 7, 'industrial': 7, 'tower': 3}
MATS = ['ashlar', 'render', 'brick', 'panel', 'corrugated', 'block']

# v1.2.310 regional roof prior: Esri World Imagery check (5 areas, median over ~1.2 m round every house centre, nothing kept): the same 'grey' roofs read
# clearly warmer (brown / salmon concrete tile) at Mountblow (R/B 1.45), Faifley (1.36), Hardgate (1.30) and Duntocher (1.25) than on Dalmuir's slate
# (1.15). Skulpter's roof text is mixed there, so the grey / brown split is nudged towards brown round those estates (game metres, 1 unit = 1 m).
WARM = [(821, 1642, 0.30, 380), (3942, 986, 0.20, 380), (2900, 1600, 0.13, 320), (2500, 1250, 0.07, 320)]
def brown_bias(gb):
    pts = gb.get('ring') or []
    if not pts: return 0.0
    cx = sum(q[0] for q in pts) / len(pts); cz = sum(q[1] for q in pts) / len(pts); w = 0.0
    for x, z, a, r in WARM: w = max(w, a * math.exp(-(((cx - x) ** 2 + (cz - z) ** 2) / (r * r))))
    return w

def material(r, i, gb):
    """-> (wall rgb, mat idx, kit cls, roof rgb, cover, photo_or_osm)"""
    k = r.get('k', 'house') if r else None
    wm = (r.get('wm') or ['', 'l', ''])[0].lower() if r else ''
    wc = (r.get('wc') or ['', 'l', ''])[0].lower() if r else ''
    rc = (r.get('rc') or ['', 'l', ''])[0].lower() if r else ''
    src = ((r.get('wc') or ['', 'l', ''])[2] if r else '') or ''
    photo = 'geo' in src or (r and (r.get('wc') or ['', 'l'])[1] in ('m', 'h'))
    u = hsh(i, 11)
    if not r:   # outside Skulpter's sheet: game class default, real palette
        c = gb['cls']
        if c == 0: w, m, kc = pick(BLOND_SAND, i), 0, 0
        elif c == 1: w, m, kc = pick(RED_SAND, i), 0, 1
        elif c == 2: w, m, kc = pick(HARL_CREAM + HARL_GREY, i), 1, 2
        elif c == 3: w, m, kc = pick(RED_BRICK + BUFF_BRICK, i), 2, 3
        else: return None
    elif 'sandstone' in wm or 'sandstone' in wc:
        red = 'red' in wc and not ('blonde/red' in wc and u < 0.5)
        if 'red/blonde' in wc and u > 0.7: red = False
        w, m, kc = (pick(RED_SAND, i), 0, 1) if red or wc == '' else (pick(BLOND_SAND, i), 0, 0)
    elif 'cladding' in wm and 'metal' in wm:
        w, m, kc = pick(CLAD, i), 4, 5
    elif 'panel' in wm or 'concrete frame' in wm:
        w, m, kc = (pick(RED_BRICK, i) if 'red' in wc else pick(CONC, i)), 3, 7
    elif wm.startswith('brick/block') or k == 'outbuilding':
        w, m, kc = (pick(CONC, i) if u < 0.55 else pick(BUFF_BRICK + RED_BRICK, i, 5)), (5 if u < 0.55 else 2), 8 if k == 'outbuilding' else 3
    elif 'brick' in wm and ('render' in wm or 'harl' in wm):
        # mixed streets: about half brick (new-builds / interwar brick), half harled
        if u < 0.5: w, m, kc = pick(RED_BRICK + BUFF_BRICK, i, 5), 2, 3
        else: w, m, kc = pick(HARL_CREAM + HARL_WHITE, i, 5), 1, 2
    elif 'brick' in wm:
        w, m, kc = (pick(BUFF_BRICK, i) if 'buff' in wc or 'yellow' in wc else pick(RED_BRICK, i)), 2, 3
    else:   # harled render / roughcast
        if 'grey' in wc and u < 0.45: w = pick(HARL_GREY, i, 5)
        elif 'white' in wc and u < 0.25: w = pick(HARL_WHITE, i, 5)
        elif 'beige' in wc or 'buff' in wc: w = pick([[0.84, 0.78, 0.66], [0.80, 0.74, 0.62], [0.86, 0.82, 0.72]], i, 5)
        else:
            # Clydebank council estates: roughcast spans clean cream to weathered grey; ~25% of houses are grey-harled
            w = pick(HARL_GREY, i, 5) if u < 0.25 else pick(HARL_CREAM, i, 5)
        m, kc = 1, 2
    # roof
    v = hsh(i, 13); wb = brown_bias(gb) if gb else 0.0
    if 'slate' in rc: rr, cov = pick(R_SLATE, i, 17), 0
    elif 'felt' in rc or 'flat' in rc or 'membrane' in rc:
        rr, cov = (pick(R_FELT, i, 17), 2) if not ('tile' in rc and v < 0.5) else (pick(R_TGREY, i, 17), 1)
    elif 'metal' in rc: rr, cov = pick(R_METAL, i, 17), 3
    elif 'red concrete' == rc[:12]: rr, cov = pick(R_TRED, i, 17), 1
    elif 'brown' in rc and 'grey' not in rc: rr, cov = (pick(R_TBROWN, i, 17) if v < 0.6 else pick(R_TRED, i, 17)), 1
    elif 'dark grey' in rc: rr, cov = pick(R_SLATE + R_TGREY, i, 17), 1
    elif 'red' in rc:   # grey/brown/red concrete tile: mostly grey, some brown, some terracotta (as on the target terraces)
        rr, cov = (pick(R_TGREY, i, 17) if v + wb < 0.6 else pick(R_TBROWN, i, 17) if v + wb < 0.8 else pick(R_TRED, i, 17)), 1
    elif 'brown' in rc: rr, cov = (pick(R_TGREY, i, 17) if v + wb < 0.65 else pick(R_TBROWN, i, 17)), 1
    elif not r and gb['cls'] in (0, 1): rr, cov = pick(R_SLATE, i, 17), 0
    else: rr, cov = (pick(R_TBROWN, i, 17) if v < wb * 0.9 else pick(R_TGREY, i, 17)), 1
    return jit(w, i), m, kc, jit(rr, i, 0.04), cov, bool(photo)

LMS = []; LMOUT = []; MALL = None; STREET_FP = {'bay': 3.1, 'ww': 0.5, 'wh': 1.75, 'sill': 0.85, 'gf': 3.6, 'frame': 0}
RED_TEN = [[0.60, 0.34, 0.27], [0.56, 0.31, 0.25], [0.63, 0.37, 0.29]]
def street_rule(r, cx, cz):
    # Dalmuir red sandstone tenements (Geograph 670816 / 7076431 / 7586010: Dumbarton Road + Dunn Street): red ashlar, 4 storeys, tall sash windows in white frames, slate
    if not r or r.get('k') != 'tenement' or r.get('l') != 'Dalmuir' or r.get('s') not in ('Dumbarton Road', 'Dunn Street', 'Agamemnon Street', 'Stewart Street', 'Swindon Street', 'Burns Street'): return None
    def f(mt, i):
        return (pick(RED_TEN, i, 5), 0, 1, pick(R_SLATE, i, 17), 0, True)
    return f
def main(tdir, refp, out, root='.'):
    global MALL
    MALL = ref_c = None
    B = load_buildings(root)
    ovr = {e['id'] for e in json.load(open(root + '/world/gta-overrides.json'))['b']}
    ref = json.load(open(refp)); idx = {}
    if 'w897327718' in ref: MALL = ref['w897327718']['c']
    try:
        for L_ in json.load(open(root + '/tools/gta-bake/landmarks-dalmuir.json'))['l']: L_['hit'] = None; LMS.append(L_)
    except FileNotFoundError: pass
    for kk, v in ref.items():
        if kk == '_meta' or 'c' not in v: continue
        x, z = v['c']; idx.setdefault((int(x) >> 4, int(z) >> 4), []).append((x, z, v))
    T = {}
    for lay in ('ndsm', 'dsm', 'dtm'):
        for f in glob.glob('%s/%s/1m/*.png' % (tdir, lay)):
            m = re.search(r'x(\d+)_z(\d+)', f); T[(lay, int(m[1]), int(m[2]))] = f
    cache = {}
    def tile(lay, k):
        kk = (lay,) + k
        if kk not in cache:
            if len(cache) > 60: cache.clear()
            a = np.array(Image.open(T[kk])).astype(np.float32); cache[kk] = np.where(a == 0, np.nan, -20 + a * 0.01)
        return cache[kk]
    def samp(lay, P):
        P = np.round(P).astype(int); outv = np.full(len(P), np.nan)
        kx = P[:, 0] // 512 * 512; kz = P[:, 1] // 512 * 512
        for key in set(zip(kx.tolist(), kz.tolist())):
            if (lay,) + key not in T: continue
            s = (kx == key[0]) & (kz == key[1]); t = tile(lay, key)
            outv[s] = t[P[s, 1] - key[1], P[s, 0] - key[0]]
        return outv
    recs = []; st = dict(tall=[], n=0, lid=0, roofl=0, ref=0, keep=0, flat=0, gable=0, hip=0, ovr=0, nolid=0, small=0, dh=[])
    order = sorted(B, key=lambda b: (int(np.mean([p[0] for p in b['ring']])) // 512, int(np.mean([p[1] for p in b['ring']])) // 512))
    for bb in order:
        st['n'] += 1
        if bb['id'] in ovr: st['ovr'] += 1; continue
        pts = np.array(bb['ring']); cx, cz = pts.mean(0)
        # buildings-ref match
        best, bd = None, 49
        for gx in range((int(cx) >> 4) - 1, (int(cx) >> 4) + 2):
            for gz in range((int(cz) >> 4) - 1, (int(cz) >> 4) + 2):
                for r in idx.get((gx, gz), []):
                    dd = (r[0] - cx) ** 2 + (r[1] - cz) ** 2
                    if dd < bd: bd, best = dd, r
        r = best[2] if best else None
        if MALL and ((cx - MALL[0]) ** 2 + (cz - MALL[1]) ** 2 < 49 or (3300 < cx < 3480 and 3280 < cz < 3610 and (x1_ := pts[:, 0].max()) - pts[:, 0].min() > 40)): st['mall'] = st.get('mall', 0) + 1; continue
        LMk = None
        for L_ in LMS:
            if L_['hit'] is None or True:
                inside = contains(pts, np.array([[L_['x'], L_['z']]]))[0]
                if inside or (L_.get('kit') is None and (cx - L_['x']) ** 2 + (cz - L_['z']) ** 2 < 3600 and edist(pts, np.array([[L_['x'], L_['z']]]))[0] < 6): LMk = L_; break   # shop nodes often sit on the pavement edge
        if r is None and LMk is None and street_rule(None, cx, cz) is None: pass
        if r: st['ref'] += 1
        top = 0.0; rise = 0.0; roof = 255; floors = 0; conf = 0
        x0, z0 = pts.min(0); x1, z1 = pts.max(0)
        inlid = 512 <= cx < 5632 and 0 <= cz < 4096 and ('ndsm', int(cx) // 512 * 512, int(cz) // 512 * 512) in T
        if inlid and (x1 - x0) * (z1 - z0) < 250000:
            X, Z = np.meshgrid(np.arange(np.ceil(x0), np.floor(x1) + 1), np.arange(np.ceil(z0), np.floor(z1) + 1))
            P = np.c_[X.ravel(), Z.ravel()]
            ins = contains(pts, P) if len(P) else np.zeros(0, bool)
            Pi = P[ins]
            if len(Pi) >= 8:
                ed = edist(pts, Pi); core = Pi[ed >= 0.5] if (ed >= 0.5).sum() >= 6 else Pi
                nd = samp('ndsm', core); ds = samp('dsm', core); ok = ~np.isnan(nd) & ~np.isnan(ds); core, nd, ds = core[ok], nd[ok], ds[ok]
                # ground the game stands it on: lowest DTM along the walls (sampled every 1 m, 0.7 m outside)
                per = []
                for i in range(len(pts)):
                    a, b2 = pts[i], pts[(i + 1) % len(pts)]; L = math.hypot(*(b2 - a)); s = max(1, int(L))
                    nx_, nz_ = (b2[1] - a[1]) / (L or 1), -(b2[0] - a[0]) / (L or 1)
                    for t in range(s): q = a + (b2 - a) * t / s; per.append((q[0] + nx_ * 0.7, q[1] + nz_ * 0.7)); per.append((q[0] - nx_ * 0.7, q[1] - nz_ * 0.7))
                gt = samp('dtm', np.array(per)); gt = gt[~np.isnan(gt)]
                if len(nd) >= 6 and len(gt):
                    g0 = float(gt.min())
                    p90, med = float(np.percentile(nd, 90)), float(np.median(nd))
                    if p90 >= 2.2:
                        dtop = float(np.percentile(ds, 90)) - g0
                        if p90 - med > 5 and len(nd) < 300: dtop = float(np.median(ds)) + 1.1 - g0   # tree canopy over a small roof
                        top = max(2.5, min(120, dtop)); conf |= 1; st['lid'] += 1; st['dh'].append(top - bb['h'])
                        rp = nd > 1.5; roofs = ds[rp]
                        eave = float(np.percentile(roofs, 12)) - g0 if rp.sum() >= 6 else top
                        # roof shape fit in the footprint's rotated rectangle
                        L = [(math.hypot(*(pts[(i + 1) % len(pts)] - pts[i])), i) for i in range(len(pts))]; _, li = max(L)
                        ux, uz = (pts[(li + 1) % len(pts)] - pts[li]) / max(1e-6, max(L)[0])
                        U = (pts[:, 0] - cx) * ux + (pts[:, 1] - cz) * uz; V = -(pts[:, 0] - cx) * uz + (pts[:, 1] - cz) * ux
                        uc, vc = (U.min() + U.max()) / 2, (V.min() + V.max()) / 2; a_, c_ = (U.max() - U.min()) / 2, (V.max() - V.min()) / 2
                        cu = (core[:, 0] - cx) * ux + (core[:, 1] - cz) * uz - uc; cv = -(core[:, 0] - cx) * uz + (core[:, 1] - cz) * ux - vc
                        du, dv = np.abs(cu), np.abs(cv); y = ds[rp] if rp.sum() >= 12 else None
                        sh = 2 * min(a_, c_)
                        fill = len(Pi) / max(1, 4 * a_ * c_)
                        if y is not None and sh > 3:
                            du2, dv2 = du[rp], dv[rp]
                            def fit(f):
                                A = np.c_[np.ones(len(y)), -f]; co, res, *_ = np.linalg.lstsq(A, y, rcond=None); e = float(((A @ co - y) ** 2).sum()); return e, co[1]
                            ef = float(((y - y.mean()) ** 2).sum()) + 1e-6
                            if a_ >= c_: fl, fs, fh = dv2, du2, np.maximum(dv2, du2 - (a_ - c_))
                            else: fl, fs, fh = du2, dv2, np.maximum(du2, dv2 - (c_ - a_))
                            eg, bg = fit(fl); eg2, bg2 = fit(fs); eh, bh = fit(fh)
                            best_e, kind, slope = min((eg, 1, bg), (eg2, 1, bg2), (eh, 2, bh))
                            gain = 1 - best_e / ef
                            if slope < 0.12 or gain < 0.3 or (top - eave) < 0.9: roof = 0; st['flat'] += 1
                            else:
                                if kind == 2 and eh > 0.88 * min(eg, eg2): kind = 1
                                roof = kind; st['gable' if kind == 1 else 'hip'] += 1
                            conf |= 2; st['roofl'] += 1
                        elif y is not None:
                            roof = 0 if (top - eave) < 0.9 else 255
                        if roof in (1, 2): rise = max(1.0, min(6.0, top - eave, sh * 0.62))
                        wall = top - rise if roof in (1, 2) else top
                        floors = max(1, min(30, int(round(wall / 3.0)) if roof == 0 else (int(round(wall / 3.4)) if wall >= 11.5 else int(round((wall + 0.3) / 2.75)))))
                    elif p90 < 1.2: st['small'] += 1   # nothing standing in 2020-21 LiDAR (new build after, or demolished): leave the game height
        else:
            st['nolid'] += 1
        # OSM tags via buildings-ref (source 'osm' = tag)
        if r:
            rs = r.get('rs'); lv = r.get('st')
            if rs and 'osm' in rs[2]:
                roof = {'gable': 1, 'hip': 2, 'pyramid': 2, 'flat': 0}.get(rs[0], roof); conf |= 8
            if lv and lv[2] == 'osm': floors = int(lv[0])
            if not (conf & 2) and rs and rs[1] in ('m', 'h') and not rs[0].startswith('complex'):
                roof = {'gable': 1, 'hip': 2, 'pyramid': 2, 'flat': 0, 'skillion': 0}.get(rs[0], roof)
            if not (conf & 1) and r.get('h') and r['h'][1] in ('m', 'h') and r['h'][0] >= 2.5: top = float(r['h'][0])
        if not r and not (conf & 1) and roof == 255: st['keep'] += 1; continue   # outside the LiDAR box and Skulpter's sheet: the game's own look stays
        mt = material(r, bb['id'], bb)
        sr = street_rule(r, cx, cz)
        fx = {}
        if sr: mt, fx = sr(mt, bb['id']), dict(STREET_FP)
        if LMk:
            LMk['hit'] = (LMk['hit'] or 0) + 1; conf |= 16
            w_, m_, k_, rr_, cov_, ph_ = mt if mt else ([0.7, 0.7, 0.7], 1, 2, [0.3, 0.3, 0.3], 2, False)
            if 'wall' in LMk: w_ = jit(LMk['wall'], bb['id'], 0.03)
            if 'mat' in LMk: m_ = MATS.index(LMk['mat'])
            if 'kit' in LMk: k_ = LMk['kit']
            if 'roofc' in LMk: rr_, cov_ = LMk['roofc'], LMk.get('cov', cov_)
            if 'roof' in LMk: roof = LMk['roof']
            if 'floors' in LMk: floors = LMk['floors']
            mt = (w_, m_, k_, rr_, cov_, True); fx.update(LMk.get('fp', {})); fx['name'] = LMk['name']
        if fx: LMOUT.append([bb['id'], round(cx, 1), round(cz, 1), fx])
        if mt is None and top == 0 and roof == 255: st['keep'] += 1; continue
        if mt is None: wcol, mi, kc, rcol, cov, ph = [0, 0, 0], 255, 255, [0, 0, 0], 255, False
        else: wcol, mi, kc, rcol, cov, ph = mt
        if ph: conf |= 4
        recs.append(struct.pack('<IHHHBBBBBB3B3BBB', bb['id'], int(round(cx * 2)), int(round(cz * 2)), int(round(top * 10)), int(round(rise * 10)), roof, floors, kc, mi, conf,
                                *[int(round(v * 255)) for v in wcol], *[int(round(v * 255)) for v in rcol], cov if cov != 255 else 255, KIND.get((r or {}).get('k'), 0)))
    recs.sort(key=lambda s: struct.unpack('<I', s[:4])[0])
    blob = b'GRS1' + struct.pack('<I', len(recs)) + b''.join(recs)
    gzip.open(out, 'wb', 9).write(blob)
    # v1.2.303 shopfronts: each named shop gets its own front on the footprint edge nearest its point (glazing, door, fascia sign with its name)
    cen = np.array([np.mean(b['ring'], 0) for b in B]); SF = []
    for L_ in LMS:
        sg = L_.get('sign')
        if not sg: continue
        P0 = np.array([L_['x'], L_['z']]); near = np.where(((cen - P0) ** 2).sum(1) < 80 ** 2)[0]; best = None
        for bi in near:
            pts = np.array(B[bi]['ring'])
            if B[bi]['id'] in ovr: continue
            for i in range(len(pts)):
                a, b2 = pts[i], pts[(i + 1) % len(pts)]; e = b2 - a; Lg = math.hypot(*e)
                if Lg < 3: continue
                t = max(0, min(1, float(np.dot(P0 - a, e) / (Lg * Lg)))); q = a + e * t; dd = math.hypot(*(P0 - q))
                if best is None or dd < best[0]: best = (dd, bi, a, b2, t, Lg)
        if not best or best[0] > 12: continue
        dd, bi, a, b2, t, Lg = best; e = (b2 - a) / Lg; c0 = np.mean(B[bi]['ring'], 0); nrm = np.array([e[1], -e[0]])
        if np.dot((a + b2) / 2 - c0, nrm) < 0: nrm = -nrm
        w = sg['w'] or Lg - 1.0; w = min(w, Lg - 0.6); tm = max(w / 2 + 0.3, min(Lg - w / 2 - 0.3, t * Lg))
        p0 = a + e * (tm - w / 2); p1 = a + e * (tm + w / 2)
        SF.append([round(float(p0[0]), 2), round(float(p0[1]), 2), round(float(p1[0]), 2), round(float(p1[1]), 2), round(float(nrm[0]), 3), round(float(nrm[1]), 3), sg['text'], sg['fc'], sg['tc'], int(sg.get('cross', 0)), B[bi]['id'], {k: sg[k] for k in ('gym',) if k in sg}])
    st['shopfronts'] = len(SF)
    json.dump({'sf': SF, 'src': 'Visualz BLO-16: OSM shop/amenity nodes (ODbL, maps.mail.ru Overpass mirror 15 Dec 2026) + Geograph photos (CC BY-SA 2.0) 7586010, 4136385, 7077310, 670816, 7076431', 'b': LMOUT}, open(out.replace('bldg-rescan.bin.gz', 'bldg-landmarks.json'), 'w'), separators=(',', ':'))
    st['landmarks'] = {L_['name']: L_['hit'] for L_ in LMS}
    dh = np.array(st.pop('dh'))
    st['recs'] = len(recs); st['bytes_raw'] = len(blob)
    if len(dh): st['dh_abs_med'] = round(float(np.median(np.abs(dh))), 2); st['dh_gt3'] = int((np.abs(dh) > 3).sum())
    print(json.dumps(st))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
