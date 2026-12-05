#!/usr/bin/env python3
"""Step 2: write real LiDAR heights + roof shape into world/gta-buildings.bin.gz (in place; offsets/footprints unchanged).

Input : world/gta-buildings.bin.gz, nDSM from bake-lidar-ndsm.py (Scottish Public Sector LiDAR, OGL v3).
For every footprint with >=50 % LiDAR coverage: height = 90th percentile of (DSM-DTM) inside the footprint (roof peak; 75th for big
multi-level roofs), roof = flat when the roof is within ~1 m of level, else gable (an existing gable/hip is kept). flags |= 1 (real height).
Usage: python3 bake-lidar-heights.py NDSM.npz IN.bin.gz OUT.bin.gz   (needs numpy, pyproj, pillow)
"""
import sys, gzip, json, struct, numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
nd = np.load(sys.argv[1]); A = nd['ndsm'].astype(np.float32); E0, N1 = int(nd['e0']), int(nd['n1']); H, W = A.shape
buf = bytearray(gzip.open(sys.argv[2]).read())
hl = struct.unpack_from('<I', buf, 0)[0]; hdr = json.loads(bytes(buf[4:4 + hl])); o = 4 + hl
ol = struct.unpack_from('<I', buf, o)[0]; o += 4
offs = struct.unpack_from('<%dI' % (ol // 4), buf, o); o += ol; D0 = o
LAT0, LON0, LAT1, LON1 = hdr['bbox']; NX, NZ, CELL, Q = hdr['NX'], hdr['NZ'], hdr['cell'], hdr['q']; WX, WZ = NX * CELL, NZ * CELL
tr = Transformer.from_crs(4326, 27700, always_xy=True)
st = {'seen': 0, 'patched': 0, 'nocov': 0, 'low': 0}; diffs = []
for ti in range(len(offs) - 1):
    p = D0 + offs[ti]; end = D0 + offs[ti + 1]
    while p < end:
        cls, roof, flags, nr = buf[p], buf[p + 1], buf[p + 2], buf[p + 3]
        h = struct.unpack_from('<H', buf, p + 4)[0] / 10.0
        q = p + 12; rings = []
        for r in range(nr):
            n = struct.unpack_from('<H', buf, q)[0]; x, z = struct.unpack_from('<HH', buf, q + 2); q += 6
            pts = [(x, z)]
            for i in range(1, n):
                dx, dz = struct.unpack_from('<hh', buf, q); q += 4; x += dx; z += dz; pts.append((x, z))
            rings.append(np.array(pts, np.float64) * Q)
        rec = p; p = q
        o0 = rings[0]; cx, cz = o0[:, 0].mean(), o0[:, 1].mean()
        lon0 = LON0 + cx / WX * (LON1 - LON0); lat0 = LAT1 - cz / WZ * (LAT1 - LAT0)
        e, n = tr.transform(lon0, lat0)
        if not (E0 + 40 < e < E0 + W - 40 and N1 - H + 40 < n < N1 - 40): continue
        st['seen'] += 1
        lon = LON0 + o0[:, 0] / WX * (LON1 - LON0); lat = LAT1 - o0[:, 1] / WZ * (LAT1 - LAT0)
        ee, nn = tr.transform(lon, lat)
        c0, c1 = int(ee.min() - E0) - 1, int(ee.max() - E0) + 2; r0, r1 = int(N1 - nn.max()) - 1, int(N1 - nn.min()) + 2
        if c1 - c0 > 400 or r1 - r0 > 400: continue
        sub = A[max(r0, 0):r1, max(c0, 0):c1]
        if sub.size == 0: continue
        img = Image.new('L', (sub.shape[1], sub.shape[0]), 0); dr = ImageDraw.Draw(img)
        for k, ring in enumerate(rings):
            lo, la = LON0 + ring[:, 0] / WX * (LON1 - LON0), LAT1 - ring[:, 1] / WZ * (LAT1 - LAT0)
            e2, n2 = tr.transform(lo, la)
            dr.polygon([(float(a - E0 - max(c0, 0)), float(N1 - b - max(r0, 0))) for a, b in zip(e2, n2)], fill=255 if k == 0 else 0)
        m = np.array(img) > 0
        if m.sum() < 8: continue
        er = m.copy(); er[1:] &= m[:-1]; er[:-1] &= m[1:]; er[:, 1:] &= m[:, :-1]; er[:, :-1] &= m[:, 1:]     # 1 px inset
        if er.sum() >= 6: m = er
        v = sub[m]; ok = v > -90
        if ok.mean() < 0.5 or ok.sum() < 6: st['nocov'] += 1; continue
        v = np.clip(v[ok], 0, None)
        p15, p50, p75, p90 = np.percentile(v, [15, 50, 75, 90])
        if p50 < 1.8: st['low'] += 1; continue
        area = float(m.sum()) * 1.0
        top = p75 if area > 1500 else p90
        if not (2.5 <= top <= 160): continue
        newroof = roof
        if area <= 1500:
            if p90 - p15 < 1.0: newroof = 0
            elif roof == 0 and cls in (0, 1, 2, 3, 6) and p90 - p15 >= 1.6: newroof = 1
        diffs.append(top - h)
        struct.pack_into('<H', buf, rec + 4, min(65535, int(round(top * 10)))); buf[rec + 1] = newroof; buf[rec + 2] = flags | 1
        st['patched'] += 1
d = np.array(diffs)
print(st, 'median dh %.1f  mean|dh| %.1f' % (np.median(d), np.abs(d).mean()) if len(d) else '')
hdr['stats'] = dict(hdr.get('stats', {}), lidar=st['patched'])
hdr['attribution'] = hdr.get('attribution', '') + '; building heights/roofs from Scottish Public Sector LiDAR (Phases 1-3), Crown copyright Scottish Government, SEPA and Fugro, Open Government Licence v3'
hb = json.dumps(hdr, separators=(',', ':')).encode()
out = struct.pack('<I', len(hb)) + hb + bytes(buf[4 + hl:])
with gzip.GzipFile(sys.argv[3], 'wb', 9, mtime=0) as f: f.write(out)
print('wrote', sys.argv[3])
