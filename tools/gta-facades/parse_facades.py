#!/usr/bin/env python3
"""Stage 2: rectify each matched photo onto its OSM wall and parse it with cheap CV (numpy only).
Per wall: wall colour, bay:storey ratio, window width/height fractions, shopfront + fascia colour, door position, each with a 0..3 confidence.
Scale-free measures are used on purpose: Geograph geotags are only good to ~10-100 m, so absolute metres from the photo are unreliable,
but ratios inside one facade survive a wrong camera distance."""
import hashlib, json, math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from facade_common import load_buildings, walls_of, WALL_PALETTE, SHOP_PALETTE, nearest

PXM = 16.0          # rectified pixels per metre
CAM_H, HFOV = 1.6, 55.0

def rectify(img, cam, hd, a, d, L, s0, s1, H):
    """Wall strip [s0,s1] (metres along wall from corner a, along dir d) x [0,H] metres -> (rgb, valid mask). Pinhole, level camera."""
    h, w = img.shape[:2]
    nW = max(8, int((s1 - s0) * PXM)); nH = max(8, int(H * PXM))
    s = s0 + (np.arange(nW) + 0.5) / PXM; y = H - (np.arange(nH) + 0.5) / PXM
    S, Y = np.meshgrid(s, y)
    px = a[0] + d[0] * S - cam[0]; pz = a[1] + d[1] * S - cam[1]
    fx, fz = math.sin(math.radians(hd)), -math.cos(math.radians(hd)); rx, rz = -fz, fx    # forward, right
    depth = px * fx + pz * fz; lat = px * rx + pz * rz
    f = (w / 2) / math.tan(math.radians(HFOV / 2))
    with np.errstate(all='ignore'):
        u = w / 2 + f * lat / depth; v = h / 2 - f * (Y - CAM_H) / depth
    ok = (depth > 1) & (u >= 0) & (u < w) & (v >= 0) & (v < h)
    ui = np.clip(np.nan_to_num(u), 0, w - 1).astype(int); vi = np.clip(np.nan_to_num(v), 0, h - 1).astype(int)
    out = img[vi, ui]; out[~ok] = 0
    return out, ok

def period(profile, lo, hi):
    """Dominant period (px) of a 1D profile in [lo,hi] by autocorrelation; returns (period, strength 0..1)."""
    p = profile - profile.mean()
    if len(p) < hi * 1.25 or p.std() < 1e-3: return None, 0.0
    ac = np.correlate(p, p, 'full')[len(p) - 1:]; ac = ac / (ac[0] + 1e-9)
    lo, hi = int(lo), min(int(hi), len(ac) - 2)
    if hi <= lo + 1: return None, 0.0
    k = lo + int(np.argmax(ac[lo:hi])); return float(k), float(max(0.0, ac[k]))

def fold_frac(profile, per):
    """Fraction of one period that is 'window' (above half of the folded max)."""
    n = int(round(per)); m = len(profile) // n
    if m < 1 or n < 3: return None
    f = profile[:m * n].reshape(m, n).mean(0); f = f - f.min()
    if f.max() < 1e-3: return None
    return float((f > f.max() * 0.5).mean())

def parse(rgb, ok, wallH):
    hgt, wid = ok.shape; P = rgb.astype(np.float32); R, G, B = P[..., 0], P[..., 1], P[..., 2]
    Y = 0.3 * R + 0.59 * G + 0.11 * B; mx = P.max(-1); mn = P.min(-1); sat = (mx - mn) / (mx + 1)
    ym = (np.arange(hgt)[:, None] * 0 + (hgt - 1 - np.arange(hgt))[:, None]) / PXM * np.ones((1, wid))   # metres above ground per pixel
    sky = (B > R + 12) & (Y > 150); veg = (G > R + 6) & (G > B + 6); car = ym < 1.3
    res = {'valid': float(ok.mean())}
    wallpx = ok & ~sky & ~veg & ~car & (sat < 0.45)
    up = wallpx & (ym > 3.6)
    sel = up if up.sum() > 400 else wallpx
    if sel.sum() < 300: return None
    Ysel = Y[sel]; lum_med = np.median(Ysel)
    bright = sel & (Y > lum_med * 0.8)             # exclude windows from the colour sample
    col = tuple(int(v) for v in np.median(P[bright if bright.sum() > 200 else sel], axis=0))
    res['colour'] = nearest(WALL_PALETTE, col); res['colour_rgb'] = col
    res['colour_conf'] = 3 if bright.sum() > 3000 else 2 if bright.sum() > 800 else 1
    # window grid on the upper floors: polarity-free (windows may be darker or lighter than the wall)
    dark = ok & ~sky & (Y < lum_med * 0.72)
    y0b = 3.4 if wallH > 8.5 else 1.0
    band = ok & (ym > y0b) & (ym < wallH - 0.3) & ~sky & ~veg
    clutter = ((sky | veg) & ok & (ym > 3.4)).sum() / max(1, (ok & (ym > 3.4)).sum())
    res['clutter'] = float(clutter)
    if clutter > 0.35: res['colour_conf'] = min(res['colour_conf'], 1)
    rows_ok = band.mean(1) > 0.5; cols_ok = band[rows_ok].mean(0) > 0.6 if rows_ok.any() else rows_ok[:0]
    res['rows'] = int(rows_ok.sum()); res['cols'] = int(cols_ok.sum())
    res['grid_conf'] = 0
    if clutter < 0.3 and rows_ok.sum() > 2.5 * PXM * 1.3 and cols_ok.sum() > 1.8 * PXM * 2.5:
        Ys = Y[rows_ok][:, cols_ok]
        gx = np.abs(np.diff(Ys, axis=1)); gy = np.abs(np.diff(Ys, axis=0))
        colp = gx.mean(0); rowp = gy.mean(1)
        ph, s1 = period(colp, 1.8 * PXM, 6.0 * PXM)
        pv, s2 = period(rowp, 2.5 * PXM, 4.2 * PXM)
        diff = (np.abs(Ys - np.median(Ys)) > 22).astype(np.float32)
        if ph and pv and s1 > 0.12:
            res['bay_ratio'] = ph / pv; res['grid_strength'] = (s1, s2)
            res['win_w'] = fold_frac(diff.mean(0), ph); res['win_h'] = fold_frac(diff.mean(1), pv) if s2 > 0.12 else None
            st = min(s1, s2) if s2 > 0.12 else s1 * 0.5
            res['grid_conf'] = 3 if st > 0.4 else 2 if st > 0.25 else 1 if st > 0.12 else 0
    # ground floor: shopfront = big dark/glazed area plus a saturated fascia band
    g = ok & (ym > 0.9) & (ym < 2.9); fz = ok & (ym > 2.8) & (ym < 4.0)
    if g.sum() > 300 and fz.sum() > 200 and clutter < 0.5:
        gdark = (dark & g).sum() / g.sum(); fsat = ((sat > 0.32) & fz & ~sky & ~veg).sum() / fz.sum()
        shop = gdark > 0.4 and (fsat > 0.18 or gdark > 0.6)
        res['shop'] = bool(shop); res['shop_conf'] = 3 if (gdark > 0.5 and fsat > 0.3) else 2 if shop or gdark < 0.2 else 1
        if shop:
            m = (sat > 0.32) & fz & ~sky & ~veg
            res['shop_colour'] = nearest(SHOP_PALETTE, tuple(int(v) for v in np.median(P[m], axis=0))) if m.sum() > 60 else 3
        # door: dark full-height run 0.8-1.8 m wide in the 0-2.2 m band, not a shopfront
        dz = ok & (ym > 0.2) & (ym < 2.1)
        if not shop and dz.sum() > 200:
            cp = (dark & dz).sum(0) / np.maximum(1, dz.sum(0)); runs = []; st = None
            for i, v in enumerate(list(cp > 0.7) + [False]):
                if v and st is None: st = i
                if not v and st is not None: runs.append((st, i)); st = None
            runs = [r for r in runs if 0.8 * PXM <= r[1] - r[0] <= 1.8 * PXM]
            if runs: r = max(runs, key=lambda r: r[1] - r[0]); res['door_px'] = (r[0] + r[1]) / 2 / wid; res['door_conf'] = 1 if len(runs) > 1 else 2
    return res

def grid_in_photo(img, face):
    """Fallback grid read straight from the photo's centre (no registration needed): bay:storey ratio and window fractions in image space,
    horizontal period corrected for the viewing angle."""
    h, w = img.shape[:2]; Y = (0.3 * img[..., 0] + 0.59 * img[..., 1] + 0.11 * img[..., 2]).astype(np.float32)
    P = img.astype(np.float32); sky = (P[..., 2] > P[..., 0] + 12) & (Y > 150); veg = (P[..., 1] > P[..., 0] + 6) & (P[..., 1] > P[..., 2] + 6)
    r0, r1, c0, c1 = int(h * 0.12), int(h * 0.72), int(w * 0.15), int(w * 0.85)
    sub = Y[r0:r1, c0:c1]; bad = (sky | veg)[r0:r1, c0:c1]
    if bad.mean() > 0.3: return None
    colp = np.abs(np.diff(sub, axis=1)).mean(0); rowp = np.abs(np.diff(sub, axis=0)).mean(1)
    ph, s1 = period(colp, w / 28, w / 4); pv, s2 = period(rowp, h / 16, h / 3.2)
    if not ph or not pv or min(s1, s2) < 0.15: return None
    diff = (np.abs(sub - np.median(sub)) > 22).astype(np.float32)
    return {'bay_ratio': ph / max(0.5, face) / pv, 'win_w': fold_frac(diff.mean(0), ph), 'win_h': fold_frac(diff.mean(1), pv),
            'grid_conf': 2 if min(s1, s2) > 0.3 else 1, 'grid_src': 'photo'}

def main(bpath, photos_path, matches_path, imgdir, out, dbgdir=None):
    hdr, blds, _ = load_buildings(bpath); ph = {p['id']: p for p in json.load(open(photos_path))}
    res = []
    for m in json.load(open(matches_path)):
        fn = os.path.join(imgdir, hashlib.md5(m['photo'].encode()).hexdigest() + '.jpg')
        if not os.path.exists(fn): continue
        b = blds[m['gi']]; w = [x for x in walls_of(b) if x[0] == m['wall']][0]; i, a, bb, mid, d, nr, L = w
        img = np.array(Image.open(fn).convert('RGB'))
        if img.shape[1] < img.shape[0] * 0.9: continue                      # portrait shots: skip, usually details
        hit = m['hit']; hs = (hit[0] - a[0]) * d[0] + (hit[1] - a[1]) * d[1]
        rad = math.radians(m['heading']); fwd = (math.sin(rad), -math.cos(rad))
        cam = (hit[0] - fwd[0] * m['dist'], hit[1] - fwd[1] * m['dist'])
        s0 = max(0.0, hs - 12); s1 = min(L, hs + 12); wallH = max(3.0, min(16.0, b['h'] - (3.0 if b['roof'] else 0.0)))
        rgb, ok = rectify(img, cam, m['heading'], a, d, L, s0, s1, wallH)
        if ok.mean() < 0.35: continue
        r = parse(rgb, ok, wallH)
        if not r: continue
        if r['grid_conf'] < 2 and m['face'] > 0.6:
            g2 = grid_in_photo(img, m['face'])
            if g2 and g2['grid_conf'] > r['grid_conf']: r.update(g2)
        if 'door_px' in r: r['door_s'] = (s0 + r.pop('door_px') * (s1 - s0)) / L
        r.update({'gi': m['gi'], 'wall': m['wall'], 'photo': m['photo'], 'by': ph[m['photo']]['by'], 'lic': ph[m['photo']]['lic'], 'page': ph[m['photo']]['page'],
                  'face': m['face'], 'how': m['how']})
        res.append(r)
        if dbgdir: Image.fromarray(rgb).save(os.path.join(dbgdir, '%d_%d.jpg' % (m['gi'], m['wall'])), quality=80)
    json.dump(res, open(out, 'w'))
    print(len(res), 'parsed walls,', len({r['gi'] for r in res}), 'buildings; grid conf>=2:', sum(r['grid_conf'] >= 2 for r in res), 'shops:', sum(bool(r.get('shop')) for r in res))

if __name__ == '__main__': main(*sys.argv[1:7])
