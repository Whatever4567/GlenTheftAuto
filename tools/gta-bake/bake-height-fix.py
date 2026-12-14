import numpy as np
def contains(poly,P):
  x=P[:,0];z=P[:,1];ins=np.zeros(len(P),bool);n=len(poly)
  for i in range(n):
    ax,az=poly[i];bx,bz=poly[(i+1)%n]
    c=((az>z)!=(bz>z))
    with np.errstate(divide='ignore',invalid='ignore'):
      xi=ax+(z-az)*(bx-ax)/(bz-az)
    ins^= c & (x<xi)
  return ins

# ---- v1.2.279 placement audit (Visualz): world/microcube/height-fix.json ----
# Decodes world/gta-buildings.bin.gz, matches world/microcube/buildings-ref.bin.gz by centroid (7 m, as brefApply does), samples
# Skulpter's 1 m nDSM tiles (gta-microcube-share/terrain/ndsm/1m, Scottish Public Sector LiDAR, OGL v3) inside each footprint and writes
# a height fix where buildings-ref has no medium+ height and the game is more than 3 m off the LiDAR roof (p90; median+1.1 when a tree canopy
# overhangs a small roof). Post-LiDAR new-build terraces (nDSM ~0, but present on Esri World Imagery) get 8.5 m. Footprint positions were
# checked against Esri World Imagery (reference only, no pixels kept) and agree to about 1 m, matching Skulpter's own ±1 m LiDAR fit.
# Usage: python3 bake-height-fix.py NDSM_DIR  (the five Dalmuir Court 'T' rows were added by hand from the same nDSM numbers)

import gzip, json, struct, sys, glob, re, os
from PIL import Image
def main(ndsm_dir, root='.'):
    b = gzip.open(root + '/world/gta-buildings.bin.gz').read()
    hl = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + hl]); o = 4 + hl
    ol = struct.unpack('<I', b[o:o + 4])[0]; o += 4
    offs = struct.unpack('<%dI' % (ol // 4), b[o:o + ol]); o += ol; d = b[o:]; q = h['q']; B = []
    for ti in range(len(offs) - 1):
        p, e, k = offs[ti], offs[ti + 1], 0
        while p < e:
            cls, nr = d[p], d[p + 3]; hh = struct.unpack('<H', d[p + 4:p + 6])[0] / 10; p += 12; rings = []
            for _ in range(nr):
                n, x, z = struct.unpack('<HHH', d[p:p + 6]); p += 6; pts = [(x * q, z * q)]
                for i in range(1, n):
                    dx, dz = struct.unpack('<hh', d[p:p + 4]); p += 4; x += dx; z += dz; pts.append((x * q, z * q))
                rings.append(pts)
            B.append(dict(id=ti * 4096 + k, cls=cls, h=hh, ring=rings[0])); k += 1
    rb = gzip.open(root + '/world/microcube/buildings-ref.bin.gz').read(); n = struct.unpack('<I', rb[4:8])[0]; idx = {}
    for i in range(n):
        oo = 8 + 16 * i; x, z = struct.unpack('<HH', rb[oo:oo + 4]); hm = struct.unpack('<H', rb[oo + 4:oo + 6])[0] / 10
        idx.setdefault((int(x / 2) >> 4, int(z / 2) >> 4), []).append((x / 2, z / 2, hm, (rb[oo + 8] >> 6) & 3))
    ovr = {e['id'] for e in json.load(open(root + '/world/gta-overrides.json'))['b']}
    T = {}
    for f in glob.glob(ndsm_dir + '/*.png'):
        m = re.search(r'x(\d+)_z(\d+)', f); T[(int(m[1]), int(m[2]))] = f
    cache = {}
    def tile(k):
        if k not in cache:
            a = np.array(Image.open(T[k])).astype(np.float32); cache[k] = np.where(a == 0, np.nan, -20 + a * 0.01)
        return cache[k]
    fix = []
    for bb in B:
        if bb['id'] in ovr: continue
        pts = np.array(bb['ring']); cx, cz = pts.mean(0)
        if (int(pts[0][0]) // 512 * 512, int(pts[0][1]) // 512 * 512) not in T: continue
        best, bd = None, 49
        for gx in range((int(cx) >> 4) - 1, (int(cx) >> 4) + 2):
            for gz in range((int(cz) >> 4) - 1, (int(cz) >> 4) + 2):
                for r in idx.get((gx, gz), []):
                    dd = (r[0] - cx) ** 2 + (r[1] - cz) ** 2
                    if dd < bd: bd, best = dd, r
        if best and best[3] >= 1 and best[2] >= 2.5: continue
        x0, z0 = pts.min(0); x1, z1 = pts.max(0)
        X, Z = np.meshgrid(np.arange(np.ceil(x0), np.floor(x1) + 1), np.arange(np.ceil(z0), np.floor(z1) + 1))
        P = np.c_[X.ravel(), Z.ravel()]
        if len(P) < 6: continue
        ins = contains(pts, P)
        if ins.sum() < 20: continue
        vals = np.array([tile((x // 512 * 512, z // 512 * 512))[z % 512, x % 512] for x, z in P[ins].astype(int) if (x // 512 * 512, z // 512 * 512) in T])
        vals = vals[~np.isnan(vals)]
        if len(vals) < 6: continue
        p90, med = float(np.percentile(vals, 90)), float(np.median(vals))
        if p90 >= 2.5:
            t = p90 if p90 - med <= 5 else med + 1.1
            if abs(bb['h'] - t) > 3: fix.append([bb['id'], round(cx, 1), round(cz, 1), round(t, 1), 'L'])
        elif p90 < 1.5 and bb['cls'] == 0 and ins.sum() < 320 and bb['h'] > 10:
            fix.append([bb['id'], round(cx, 1), round(cz, 1), 8.5, 'N'])
    return fix
if __name__ == '__main__':
    print(json.dumps(main(sys.argv[1]), separators=(',', ':')))
