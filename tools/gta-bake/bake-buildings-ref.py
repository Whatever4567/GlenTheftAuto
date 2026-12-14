# Bake Skulpter's buildings-ref.json (3.5 MB, 7281 OSM buildings) into world/microcube/buildings-ref.bin.gz for GLX-MICROCUBE.
# 16 bytes per building:
#  0 u16 x*2, 2 u16 z*2 (game units, footprint centroid), 4 u16 height dm, 6 u8 storeys,
#  7 u8 roof shape (bits 0-2: 0 flat, 1 gable/skillion, 2 hip/pyramid, 7 unknown/complex) | conf << 3 (0 low, 1 med, 2 high) | flat-roof hint << 5
#  8 u8 wall class (bits 0-3: 0 blonde sandstone, 1 red sandstone, 2 harled render, 3 brick, 15 keep game kit) | conf << 4 | h-conf << 6
#  9-11 wall colour RGB (ambiguous lists like "cream/white/beige" pick one option per building by hash, so streets vary like the real ones)
#  12 u8 roof cover (bits 0-3: 0 slate/grey tile, 1 red/brown tile, 2 flat felt/membrane, 3 metal, 15 unknown) | conf << 4
#  13-15 roof tint RGB (multiplier on the game's slate / clay roof material, 128 = 1.0)
import json, gzip, struct, sys, zlib
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src)); recs = [(k, v) for k, v in d.items() if not k.startswith('_')]
CF = {'l': 0, 'm': 1, 'h': 2}
def pick(key, opts):
    return opts[zlib.crc32(key.encode()) % len(opts)]
WC = {'cream': (234, 225, 204), 'white': (238, 236, 230), 'beige': (220, 205, 178), 'grey': (196, 196, 192), 'buff': (214, 190, 146), 'blonde': (218, 196, 150),
      'red': (150, 78, 60), 'red-brown': (138, 74, 58), 'terracotta': (164, 88, 62), 'brown': (120, 82, 62), 'light grey': (205, 205, 200), 'yellow': (214, 192, 130)}
def wall_rgb(key, s):
    s = s.lower()
    if 'sandstone' in s:
        if 'red/blonde' in s or 'blonde/red' in s: return pick(key, [(150, 82, 64), (212, 186, 140)])
        return (152, 82, 64) if 'red' in s else (212, 186, 140)
    if 'cladding' in s and 'grey/blue' in s: return pick(key, [(150, 156, 164), (120, 136, 156)])
    first = s.split(',')[0].split(' or ')[0]
    words = [w for w in first.replace('render', '').replace('brick', '').replace('with', ' ').split() if w]
    toks = []
    for w in words:
        for t in w.split('/'):
            t = t.strip('()')
            if t in WC: toks.append(t)
    if not toks: return None
    return WC[pick(key, toks)]
def wall_cls(key, s):
    s = s.lower()
    if 'sandstone' in s:
        if 'red/blonde' in s or 'blonde/red' in s: return pick(key, [1, 0])
        return 1 if 'red' in s else 0
    if 'cladding' in s or 'concrete' in s or 'metal' in s or 'prefab' in s: return 15
    if s.startswith('brick or harled') or s.startswith('brick and/or') or s.startswith('brick/render'): return pick(key, [3, 2])
    if 'harl' in s or s.startswith('render'): return 2
    if 'brick' in s: return 3
    return 15
def roof(key, s):
    s = s.lower()
    if 'flat' in s or 'felt' in s or 'membrane' in s: return 2, (100, 100, 102)
    if 'metal' in s: return 3, (150, 152, 156)
    if 'slate' in s: return 0, (100, 102, 108) if 'dark' in s else (118, 120, 126)
    if 'tile' in s:
        if 'dark grey' in s: return 0, (96, 98, 102)
        opts = []
        for t in ['grey', 'brown', 'red']:
            if t in s: opts.append(t)
        c = pick(key + 'r', opts or ['grey'])
        return (0, (122, 122, 124)) if c == 'grey' else (1, (112, 92, 84)) if c == 'brown' else (1, (136, 112, 104))
    if 'grey' in s: return 0, (118, 120, 126)
    return 15, (128, 128, 128)
SH = {'flat': 0, 'gable': 1, 'skillion': 1, 'hip': 2, 'pyramid': 2}
recs = [(k, v) for k, v in recs if v.get("c") and v["c"][0] >= 0 and v["c"][1] >= 0]
buf = bytearray(struct.pack("<4sI", b"BREF", len(recs)))
for key, v in recs:
    c = v.get('c'); 
    if not c or c[0] < 0 or c[1] < 0: continue   # Old Kilpatrick west of the game map edge (x < 0) is skipped
    h = v.get('h', [0, 'l'])
    st = v.get('st', [0, 'l'])
    rs = v.get('rs', ['', 'l']); shape = SH.get(rs[0], 7); flathint = 1 if 'flat' in rs[0] else 0
    wm = v.get('wm', ['', 'l']); wc = v.get('wc', ['', 'l']); rc = v.get('rc', ['', 'l'])
    cls = wall_cls(key, str(wm[0])); rgb = wall_rgb(key, str(wc[0])) or (0, 0, 0)
    cov, tint = roof(key, str(rc[0]))
    rec = struct.pack('<HHHBBB3BB3B', min(65535, int(round(c[0] * 2))), min(65535, int(round(c[1] * 2))), min(65535, int(round(float(h[0] or 0) * 10))), min(255, int(st[0] or 0)),
                      (shape & 7) | (CF.get(rs[1], 0) << 3) | (flathint << 5), (cls & 15) | (CF.get(wm[1], 0) << 4) | (CF.get(h[1], 0) << 6), *rgb, (cov & 15) | (CF.get(rc[1], 0) << 4), *tint)
    buf += rec
gz = gzip.compress(bytes(buf), 9); open(out, 'wb').write(gz)
print('n', len(recs), 'raw', len(buf), 'gz', len(gz))
