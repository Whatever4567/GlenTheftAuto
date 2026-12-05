"""Shared helpers for the GlenTheftAuto facade-params baker: building bin loader, projection, wall frames, palette."""
import gzip, json, math, struct

# Limited, consistent game palette (Clydebank materials). Index = byte value in gta-facades-params.bin.
WALL_PALETTE = [  # 32 wall colours
    (214, 190, 150), (200, 172, 130), (186, 158, 120), (226, 206, 168),   # 0-3 blond sandstone light..dark, cream stone
    (176, 112, 92), (158, 96, 78), (140, 84, 70), (190, 132, 108),         # 4-7 red sandstone
    (238, 236, 228), (226, 220, 204), (212, 206, 192), (196, 192, 184),   # 8-11 white / cream / grey harl
    (178, 176, 170), (150, 150, 146), (120, 122, 122), (96, 98, 100),     # 12-15 pebbledash / concrete greys
    (176, 106, 74), (156, 92, 66), (132, 80, 60), (196, 150, 110),        # 16-19 red / brown / buff brick
    (206, 186, 150), (170, 146, 112), (110, 86, 70), (80, 66, 58),        # 20-23 buff, tan, dark brown, very dark
    (226, 214, 176), (210, 196, 120), (150, 170, 180), (120, 140, 150),   # 24-27 yellow cream, ochre, blue-grey cladding
    (160, 168, 150), (140, 120, 130), (200, 200, 196), (60, 62, 66)]      # 28-31 sage, mauve-brick, light concrete, charcoal
FRAME_PALETTE = [(236, 234, 226), (66, 42, 34), (58, 62, 68), (70, 96, 128), (40, 70, 50), (120, 30, 30), (180, 170, 150), (20, 20, 22)]
SHOP_PALETTE = [(150, 50, 44), (40, 70, 130), (30, 110, 70), (30, 30, 34), (220, 200, 60), (200, 110, 40), (120, 40, 110), (230, 230, 230),
                (90, 160, 200), (180, 30, 40), (60, 60, 120), (110, 70, 40), (200, 60, 120), (20, 90, 90), (160, 160, 160), (240, 140, 140)]
STYLES = ['tenement', 'modern_flat', 'shop_row', 'terraced', 'semi', 'tower', 'industrial', 'civic']
WALLMATS = ['ashlar', 'render', 'brick', 'panel', 'corrugated', 'block']

def nearest(pal, rgb):
    """Palette snap that weights hue (chromaticity) over brightness, so a dull red sandstone stays red, not tan."""
    def f(c):
        t = sum(c) + 1e-6; return (t / 765.0, c[0] / t, c[2] / t)
    a = f(rgb); best, bi = 1e9, 0
    for i, p in enumerate(pal):
        b = f(p); d = (a[0] - b[0]) ** 2 + 40 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
        if d < best: best, bi = d, i
    return bi

def load_buildings(path):
    """Same order as the game: tile-major, k within tile. Returns hdr, list of dicts (gi = global index, id = ti*4096+k)."""
    b = gzip.open(path).read()
    hl = struct.unpack('<I', b[:4])[0]; hdr = json.loads(b[4:4 + hl]); o = 4 + hl
    ol = struct.unpack('<I', b[o:o + 4])[0]; o += 4
    offs = struct.unpack('<%dI' % (ol // 4), b[o:o + ol]); o += ol
    data = b[o:]; q = hdr['q']; out = []; tstart = []
    for ti in range(len(offs) - 1):
        p = offs[ti]; end = offs[ti + 1]; k = 0; tstart.append(len(out))
        while p < end:
            cls, roof, flags, nr = data[p], data[p + 1], data[p + 2], data[p + 3]
            h, mh = struct.unpack_from('<HH', data, p + 4); col = tuple(data[p + 8:p + 11])
            p += 12; rings = []
            for r in range(nr):
                n, x, z = struct.unpack_from('<HHH', data, p); p += 6
                pts = [(x * q, z * q)]
                for i in range(1, n):
                    dx, dz = struct.unpack_from('<hh', data, p); p += 4; x += dx; z += dz; pts.append((x * q, z * q))
                rings.append(pts)
            r0 = rings[0]; cx = sum(t[0] for t in r0) / len(r0); cz = sum(t[1] for t in r0) / len(r0)
            a2 = sum(r0[i][0] * r0[(i + 1) % len(r0)][1] - r0[(i + 1) % len(r0)][0] * r0[i][1] for i in range(len(r0)))
            out.append({'gi': len(out), 'id': ti * 4096 + k, 'ti': ti, 'cls': cls, 'roof': roof, 'flags': flags, 'h': h / 10, 'mh': mh / 10,
                        'col': col, 'ring': r0, 'c': (cx, cz), 'area': abs(a2) / 2}); k += 1
    tstart.append(len(out))
    return hdr, out, tstart

def ll_to_xz(hdr, lat, lon):
    s, w, n, e = hdr['bbox']
    return ((lon - w) / (e - w) * hdr['NX'] * hdr['cell'], (n - lat) / (n - s) * hdr['NZ'] * hdr['cell'])

def walls_of(b, min_len=3.0):
    """(i, a, b, mid, dir(left->right seen from outside), outward normal, L). Ring is CCW in (x,z) (positive area)."""
    ring = b['ring']; n = len(ring)
    a2 = sum(ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1] for i in range(n))
    for i in range(n):
        ax, az = ring[i]; bx, bz = ring[(i + 1) % n]; L = math.hypot(bx - ax, bz - az)
        if L < min_len: continue
        dx, dz = (bx - ax) / L, (bz - az) / L
        nx, nz = dz, -dx
        if a2 < 0: nx, nz = -nx, -nz
        yield i, (ax, az), (bx, bz), ((ax + bx) / 2, (az + bz) / 2), (nz, -nx), (nx, nz), L
