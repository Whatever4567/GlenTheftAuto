#!/usr/bin/env python3
"""Bake Skulpter's real Dalmuir ground (Scottish Public Sector LiDAR DTM, OGL v3) into light files for GLX-CUBEGROUND.
In : the terrain share folder (index.json + dtm/4m + dtm/1m 16-bit PNGs, height_m = -20 + v*0.01).
Out: world/cube-ground/dtm4.bin.gz (whole area, 4 m), world/cube-ground/dtm1_x{X}_z{Z}.bin.gz (512 m tiles, 1 m),
     world/cube-ground/tex32.png (Glencraft grass top, dirt, stone, gravel, each shrunk to 32x32 so one texel = one 0.25 m cube).
File = uint32 LE header length + JSON header + int16 LE samples in 5 cm steps. Each row stores its first sample as the change from the
previous row's first sample, then each next sample as the change from its left neighbour. Gzip makes it small,
and the phone undoes it with a running sum: no PNG or 16-bit image decoding at runtime.
Usage: python3 bake-cube-ground.py TERRAIN_DIR REPO_DIR"""
import sys, os, json, gzip, struct, numpy as np
from PIL import Image
src, repo = sys.argv[1], sys.argv[2]
out = os.path.join(repo, 'world', 'cube-ground'); os.makedirs(out, exist_ok=True)
idx = json.load(open(os.path.join(src, 'index.json')))
def load(t):
    a = np.array(Image.open(os.path.join(src, t['file'])), dtype=np.int64)   # 16-bit, value = cm + 2000
    assert a.min() > 0
    return a - 2000   # centimetres above sea level
def enc(a, hd):
    a = np.round(a / 5.0).astype(np.int64); d = np.empty_like(a)   # 5 cm steps: 5x finer than the 0.25 m cube step, and gzip packs it far smaller; d = np.empty_like(a)
    d[:, 1:] = a[:, 1:] - a[:, :-1]; d[0, 0] = a[0, 0]; d[1:, 0] = a[1:, 0] - a[:-1, 0]
    assert d.min() >= -32768 and d.max() <= 32767
    h = json.dumps(hd, separators=(',', ':')).encode()
    return gzip.compress(struct.pack('<I', len(h)) + h + d.astype('<i2').tobytes(), 9, mtime=0)
A = idx['area']; t4 = [t for t in idx['tiles'] if t['layer'] == 'dtm' and t['lod'] == '4m']
W = (A['x1'] - A['x0']) // 4 + 1; H = (A['z1'] - A['z0']) // 4 + 1
g = np.full((H, W), -999999, np.int64)
for t in t4:
    a = load(t); i0 = (t['x0'] - A['x0']) // 4; j0 = (t['z0'] - A['z0']) // 4
    hh, ww = a.shape; hh = min(hh, H - j0); ww = min(ww, W - i0); g[j0:j0 + hh, i0:i0 + ww] = a[:hh, :ww]
assert g.min() > -999999
b = enc(g, {'x0': A['x0'], 'z0': A['z0'], 'step': 4, 'W': W, 'H': H, 'unit': 0.05})
open(os.path.join(out, 'dtm4.bin.gz'), 'wb').write(b); print('dtm4', W, H, len(b))
tot = 0; tiles = []
for t in [t for t in idx['tiles'] if t['layer'] == 'dtm' and t['lod'] == '1m']:
    a = load(t); hh, ww = a.shape
    b = enc(a, {'x0': t['x0'], 'z0': t['z0'], 'step': 1, 'W': ww, 'H': hh, 'unit': 0.05})
    fn = 'dtm1_x%d_z%d.bin.gz' % (t['x0'], t['z0']); open(os.path.join(out, fn), 'wb').write(b); tot += len(b); tiles.append([t['x0'], t['z0']])
print('dtm1', len(tiles), tot)
json.dump({'area': A, 'tile1': 512, 'tiles1': sorted(tiles), 'credit': ['Contains Scottish Government data \u00a9 Crown copyright, OGL v3', 'Contains modified Copernicus Sentinel data 2026']}, open(os.path.join(out, 'index.json'), 'w'), separators=(',', ':'))
tex = Image.new('RGB', (128, 32))
for k, f in enumerate(['grass_top-1393', 'dirt-1478', 'stone-1403', 'gravel-1478']):
    sm = np.asarray(Image.open(os.path.join(repo, 'assets', 'tex', f + '.webp')).convert('RGB').resize((32, 32), Image.LANCZOS), np.float32)
    sm = np.clip(sm.mean((0, 1)) + (sm - sm.mean((0, 1))) * 1.7, 0, 255)   # shrinking to 32 px flattens the detail: put the texture's own contrast back
    tex.paste(Image.fromarray(sm.astype(np.uint8)), (k * 32, 0))
tex.save(os.path.join(out, 'tex32.png'), optimize=True); print('tex', os.path.getsize(os.path.join(out, 'tex32.png')))
