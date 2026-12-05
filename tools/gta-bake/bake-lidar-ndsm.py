#!/usr/bin/env python3
"""Step 1 of the LiDAR building-height bake: build a 1 m nDSM (DSM - DTM, metres above ground) for the Clydebank / Dalmuir area.

Source: Scottish Public Sector LiDAR Phase 3 (50 cm DSM + DTM GeoTIFFs, flown 2015-16 for SPEN) from the public bucket
s3://srsp-open-data (Scottish Remote Sensing Portal). Crown copyright Scottish Government, SEPA and Fugro (2020), Open Government Licence v3.
Reads only the needed windows over HTTPS range requests (no full tile downloads).
Usage: python3 bake-lidar-ndsm.py OUT.npz     (needs rasterio, numpy)
"""
import sys, time, numpy as np, rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from concurrent.futures import ThreadPoolExecutor
B = 'https://srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/'
E0, E1, N0, N1 = 246200, 251600, 668600, 673000          # region of interest (BNG metres)
# Sources in priority order; later ones only fill cells earlier ones left empty. (kind, file stem pattern, bounds E0,N0,E1,N1)
SRC = [('phase-1', '%s_1M_%s_PHASE1', 'NS46', (240000, 660000, 250000, 666000)), ('phase-1', '%s_1M_%s_PHASE1', 'NS47', (240000, 671000, 250000, 680000)),
       ('phase-1', '%s_1M_%s_PHASE1', 'NS57', (250000, 671000, 260000, 680000)),
       ('phase-2', '%s_1M_%s_PHASE2', 'NS46', (240000, 665000, 245000, 670000)), ('phase-2', '%s_1M_%s_PHASE2', 'NS47', (240000, 670000, 250000, 680000)),
       ('phase-2', '%s_1M_%s_PHASE2', 'NS57', (250000, 670000, 260000, 680000)),
       ('phase-3', '%s_50CM_%s_PHASE3', 'NS46NE', (245000, 665000, 250000, 670000)), ('phase-3', '%s_50CM_%s_PHASE3', 'NS47SE', (245000, 670000, 250000, 675000)),
       ('phase-3', '%s_50CM_%s_PHASE3', 'NS56NW', (250000, 665000, 255000, 670000)), ('phase-3', '%s_50CM_%s_PHASE3', 'NS57SW', (250000, 670000, 255000, 675000))]
W, H = E1 - E0, N1 - N0
out = np.full((H, W), np.nan, np.float32)               # row 0 = northern edge
def job(args):
    ph, pat, t, bb, e0, n0 = args
    e1, n1 = min(e0 + 900, bb[2], E1), min(n0 + 900, bb[3], N1)
    if e1 <= e0 or n1 <= n0: return None
    got = []
    for kind in ('dsm', 'dtm'):
        for k in range(4):
            try:
                with rasterio.open('%s%s/%s/27700/gridded/%s.tif' % (B, ph, kind, pat % (t, kind.upper()))) as d:
                    w = from_bounds(e0, n0, e1, n1, d.transform)
                    a = d.read(1, window=w, out_shape=(int(n1 - n0), int(e1 - e0)), resampling=Resampling.average, masked=True)
                    got.append(a.astype(np.float32).filled(np.nan)); break
            except Exception as ex:
                time.sleep(2 * (k + 1))
        else: return None
    return (int(N1 - n1), int(e0 - E0), got[0] - got[1])
jobs = []
for src in SRC:
    ph, pat, t, bb = src
    for e0 in range(max(E0, bb[0]), min(E1, bb[2]), 900):
        for n0 in range(max(N0, bb[1]), min(N1, bb[3]), 900): jobs.append((ph, pat, t, bb, e0, n0))
print(len(jobs), 'blocks', flush=True)
t0 = time.time(); done = 0
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(job, jobs):        # map keeps the priority order of SRC
        done += 1
        if r is None: continue
        r0, c0, nd = r; cur = out[r0:r0 + nd.shape[0], c0:c0 + nd.shape[1]]
        m = np.isnan(cur) & np.isfinite(nd); cur[m] = nd[m]
        if done % 10 == 0: print(done, '/', len(jobs), round(time.time() - t0), 's', flush=True)
np.savez_compressed(sys.argv[1], ndsm=np.nan_to_num(out, nan=-99).astype(np.float16), e0=E0, n1=N1)
print('saved', np.isfinite(out).mean(), 'coverage', round(time.time() - t0), 's')
