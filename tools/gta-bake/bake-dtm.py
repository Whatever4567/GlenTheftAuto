#!/usr/bin/env python3
"""Bake real LiDAR ground heights (DTM, bare earth, metres above sea level) for the Dalmuir area onto the GTA 4 m grid.
Source: Scottish Public Sector LiDAR (Phase 1/2/3) DTM, s3://srsp-open-data, Crown copyright Scottish Government, SEPA and Fugro (2020), OGL v3.
Out: world/gta-dtm.bin.gz = JSON header line + uint16 decimetres (65535 = no data), row-major over cells x0..x0+W, z0..z0+H of the 4 m map grid.
Usage: python3 bake-dtm.py OUT.bin.gz"""
import sys, gzip, json, time, numpy as np, rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from concurrent.futures import ThreadPoolExecutor
from pyproj import Transformer
B = 'https://srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/'
E0, E1, N0, N1 = 246200, 251600, 668600, 673000
SRC = [('phase-1', '%s_1M_%s_PHASE1', 'NS46', (240000, 660000, 250000, 666000)), ('phase-1', '%s_1M_%s_PHASE1', 'NS47', (240000, 671000, 250000, 680000)),
       ('phase-1', '%s_1M_%s_PHASE1', 'NS57', (250000, 671000, 260000, 680000)),
       ('phase-2', '%s_1M_%s_PHASE2', 'NS46', (240000, 665000, 245000, 670000)), ('phase-2', '%s_1M_%s_PHASE2', 'NS47', (240000, 670000, 250000, 680000)),
       ('phase-2', '%s_1M_%s_PHASE2', 'NS57', (250000, 670000, 260000, 680000)),
       ('phase-3', '%s_50CM_%s_PHASE3', 'NS46NE', (245000, 665000, 250000, 670000)), ('phase-3', '%s_50CM_%s_PHASE3', 'NS47SE', (245000, 670000, 250000, 675000)),
       ('phase-3', '%s_50CM_%s_PHASE3', 'NS56NW', (250000, 665000, 255000, 670000)), ('phase-3', '%s_50CM_%s_PHASE3', 'NS57SW', (250000, 670000, 255000, 675000))]
for ph in ('phase-5', 'phase-6', 'phase-4'):
    for t, bb in (('NS46NE', (245000, 665000, 250000, 670000)), ('NS47SE', (245000, 670000, 250000, 675000)), ('NS56NW', (250000, 665000, 255000, 670000)), ('NS57SW', (250000, 670000, 255000, 675000))):
        SRC.append((ph, '%s_50CM_%s_' + ph.upper().replace('-', ''), t, bb))
W, H = E1 - E0, N1 - N0
out = np.full((H, W), np.nan, np.float32)
def job(a):
    ph, pat, t, bb, e0, n0 = a
    e1, n1 = min(e0 + 900, bb[2], E1), min(n0 + 900, bb[3], N1)
    for k in range(4):
        try:
            with rasterio.open('%s%s/dtm/27700/gridded/%s.tif' % (B, ph, (pat % (t, 'DTM')))) as d:
                w = from_bounds(e0, n0, e1, n1, d.transform)
                x = d.read(1, window=w, out_shape=(int(n1 - n0), int(e1 - e0)), resampling=Resampling.nearest, masked=True)
                return (int(N1 - n1), int(e0 - E0), x.astype(np.float32).filled(np.nan))
        except Exception as ex:
            err = ex
            if 'not exist' in str(ex) or '404' in str(ex): return None
            time.sleep(2 * (k + 1))
    print('fail', a, err, flush=True); return None
jobs = []
for ph, pat, t, bb in SRC:
    for e0 in range(max(E0, bb[0]), min(E1, bb[2]), 900):
        for n0 in range(max(N0, bb[1]), min(N1, bb[3]), 900): jobs.append((ph, pat, t, bb, e0, n0))
print(len(jobs), 'blocks', flush=True)
t0 = time.time()
with ThreadPoolExecutor(6) as ex:
    for i, r in enumerate(ex.map(job, jobs)):
        if r is None: continue
        r0, c0, nd = r; cur = out[r0:r0 + nd.shape[0], c0:c0 + nd.shape[1]]
        m = np.isnan(cur) & np.isfinite(nd); cur[m] = nd[m]
        if i % 10 == 0: print(i, len(jobs), round(time.time() - t0), 's', flush=True)
print("coverage", np.isfinite(out).mean()); np.save("/tmp/dtm1m.npy", out[::50, ::50])
# 4 m grid of the GTA map
LAT0, LON0, LAT1, LON1 = 55.848, -4.4575, 55.9355, -4.21964126107074; NX, NZ, CELL = 3712, 2432, 4.0
tr = Transformer.from_crs(4326, 27700, always_xy=True)
x0, x1, z0, z1 = 0, NX, 0, NZ
# find cell window covering the lidar rect
def cell_en(ix, iz):
    lon = LON0 + (ix + 0.5) / NX * (LON1 - LON0); lat = LAT1 - (iz + 0.5) / NZ * (LAT1 - LAT0)
    return tr.transform(lon, lat)
ixs = np.arange(NX); izs = np.arange(NZ)
E, N = tr.transform(LON0 + (ixs + 0.5) / NX * (LON1 - LON0), np.full(NX, (LAT0 + LAT1) / 2))
cx = np.where((E >= E0) & (E < E1))[0]
E2, N2 = tr.transform(np.full(NZ, (LON0 + LON1) / 2), LAT1 - (izs + 0.5) / NZ * (LAT1 - LAT0))
cz = np.where((N2 >= N0) & (N2 < N1))[0]
x0, x1, z0, z1 = cx[0], cx[-1] + 1, cz[0], cz[-1] + 1
gx, gz = np.meshgrid(np.arange(x0, x1), np.arange(z0, z1))
lon = LON0 + (gx + 0.5) / NX * (LON1 - LON0); lat = LAT1 - (gz + 0.5) / NZ * (LAT1 - LAT0)
E, N = tr.transform(lon, lat)
# 4x4 block mean of the 1 m DTM (nan-aware) then sample
import warnings; warnings.simplefilter('ignore')
c = int(round(CELL))
Hc, Wc = (H // c) * c, (W // c) * c
blk = np.nanmean(out[:Hc, :Wc].reshape(Hc // c, c, Wc // c, c), axis=(1, 3))
ci = np.clip(((E - E0) / c).astype(int), 0, Wc // c - 1); ri = np.clip(((N1 - N) / c).astype(int), 0, Hc // c - 1)
v = blk[ri, ci]
inside = (E >= E0) & (E < E1) & (N >= N0) & (N < N1)
v[~inside] = np.nan
u = np.where(np.isfinite(v), np.clip(np.round(v * 10), 0, 65534), 65535).astype('<u2')
hdr = json.dumps({'x0': int(x0), 'z0': int(z0), 'W': int(x1 - x0), 'H': int(z1 - z0), 'unit': 0.1, 'nodata': 65535, 'src': 'Scottish Public Sector LiDAR DTM, OGL v3'}).encode()
with gzip.open(sys.argv[1], 'wb', 9) as f:
    f.write(len(hdr).to_bytes(4, 'little')); f.write(hdr); f.write(u.tobytes())
print('wrote', x0, z0, x1 - x0, z1 - z0, 'valid', float((u != 65535).mean()), 'range', float(np.nanmin(v)), float(np.nanmax(v)))
# station cell for sanity
for nm, (la, lo) in {'station': (55.9293, -4.4283)}.items(): pass
