# Bake world/microcube/landcover.png for GLX-MICROCUBE terrain-to-blocks.
# Classes: the game's own OSM surface layer (world/clydebank.bin.gz layer 's', ODbL), 1168x1168 cells, 4 m.
# Colour: per-class palette, gently modulated by Copernicus Sentinel-2 (Skulpter's s2_overview.png) on vegetated classes inside the LiDAR area.
# Alpha = cube-look group * 32 + 16 (see GRP) so the shader can pick the cube look per surface. No Google data.
import gzip, json, numpy as np, sys
from PIL import Image, ImageFilter
repo = sys.argv[1]; out = sys.argv[2]
b = gzip.open(repo + '/world/clydebank.bin.gz').read()
hl = int.from_bytes(b[:4], 'little'); h = json.loads(b[4:4 + hl]); N = h['N']; o = 4 + hl
L = {k: np.frombuffer(b[o + i * N * N:o + (i + 1) * N * N], dtype=np.uint8).reshape(N, N) for i, k in enumerate(h['layers'])}
s = (L['s'] & 127).astype(np.int32)
# clean speckle: 3x3 mode filter only for vegetated classes (keeps roads/paths crisp)
img = Image.fromarray(s.astype(np.uint8)); md = np.array(img.filter(ImageFilter.ModeFilter(3))).astype(np.int32)
VEG = {0, 1, 7, 8, 10, 13, 14, 15, 21, 24, 25, 18, 19, 23}
vm = np.isin(s, list(VEG)) & np.isin(md, list(VEG)); s = np.where(vm, md, s)
P = {0: (104, 142, 60), 1: (96, 150, 58), 2: (88, 90, 94), 3: (84, 86, 90), 4: (170, 165, 154), 5: (58, 96, 138), 6: (64, 104, 140), 7: (106, 128, 56),
     8: (90, 154, 56), 9: (196, 180, 140), 10: (96, 138, 64), 11: (112, 114, 118), 12: (122, 114, 104), 13: (78, 142, 54), 14: (112, 140, 66), 15: (122, 86, 76),
     16: (150, 150, 146), 17: (196, 180, 140), 18: (100, 140, 62), 19: (100, 140, 62), 20: (176, 174, 168), 21: (100, 140, 62), 22: (138, 138, 136), 23: (100, 140, 62),
     24: (146, 140, 78), 25: (64, 98, 44), 26: (110, 92, 70)}
pal = np.zeros((32, 3), np.float32)
for k, v in P.items(): pal[k] = v
rgb = pal[s]
# Sentinel-2 modulation (luminance + slight hue) for vegetated cells inside the S2 overview (x 512..5632, z 0..4096 game units, 4 m px)
try:
    S2 = np.asarray(Image.open(sys.argv[3]).convert('RGB').filter(ImageFilter.MedianFilter(5)), np.float32)
    lon0, lon1, lat0, lat1 = -4.4575, -4.21964126107074, 55.9355, 55.848
    bb = h['bbox']  # S, W, N, E
    ii, jj = np.meshgrid(np.arange(N), np.arange(N))
    lon = bb[1] + (ii + 0.5) / N * (bb[3] - bb[1]); lat = bb[2] - (jj + 0.5) / N * (bb[2] - bb[0])
    gx = (lon - lon0) / (lon1 - lon0) * 14848; gz = (lat0 - lat) / (lat0 - lat1) * 9728
    px = np.round((gx - 512) / 4).astype(int); pz = np.round(gz / 4).astype(int)
    ok = (px >= 0) & (pz >= 0) & (px < S2.shape[1]) & (pz < S2.shape[0]) & np.isin(s, list(VEG))
    sc = S2[np.clip(pz, 0, S2.shape[0] - 1), np.clip(px, 0, S2.shape[1] - 1)]
    lum = sc.mean(axis=2); lm = np.median(lum[ok]) if ok.any() else 1
    k = np.clip(lum / max(lm, 1), 0.82, 1.18)[..., None]
    hue = sc / np.maximum(sc.mean(axis=2, keepdims=True), 1)
    mod = rgb * k * (0.85 + 0.15 * hue)
    rgb = np.where(ok[..., None], rgb * 0.45 + mod * 0.55, rgb)
    print('s2 cells', int(ok.sum()))
except Exception as e:
    print('no s2', e)
GRP = {7: [21], 1: [0, 1, 8, 10, 13, 14, 18, 19, 23], 2: [7, 15, 26], 3: [2, 3, 4, 11, 12, 16, 20, 22, 9, 17], 4: [5, 6], 5: [25], 6: [24]}
g = np.ones_like(s)
for k, v in GRP.items(): g[np.isin(s, v)] = k
a = (g * 32 + 16).astype(np.uint8)   # alpha = cube look group: 7 residential gardens (lawn look + hedges), 1 lawn, 2 rough/heather, 3 hard paving, 4 water, 5 wood floor, 6 farm
outa = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), a])
Image.fromarray(outa, 'RGBA').save(out, optimize=True)
print('bbox', h['bbox'], 'N', N)
