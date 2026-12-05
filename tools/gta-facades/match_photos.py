#!/usr/bin/env python3
"""Stage 1: claim one building facade (wall) per free-licensed photo by ray-casting from the camera.
Commons/Geograph: camera {{Location}} + {{Object location}} (subject) or compass heading. KartaView: position + heading.
Output: JSON list of matches {photo, gi, wall i, cam(x,z re-placed), heading, dist}."""
import json, math, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from facade_common import load_buildings, ll_to_xz, walls_of

def main(bpath, photos_path, out, bbox=(55.893, -4.43, 55.915, -4.38)):
    hdr, blds, _ = load_buildings(bpath)
    S, W, N, E = bbox; x0, z0 = ll_to_xz(hdr, N, W); x1, z1 = ll_to_xz(hdr, S, E)
    G = 32.0; grid = {}
    for b in blds:
        if b['h'] < 3 or b['cls'] == 8: continue
        cx, cz = b['c']
        if not (x0 - 100 < cx < x1 + 100 and z0 - 100 < cz < z1 + 100): continue
        for w in walls_of(b):
            i, a, bb, mid, d, nr, L = w
            grid.setdefault((int(mid[0] // G), int(mid[1] // G)), []).append((b['gi'], i, a, bb, mid, d, nr, L))
    def near(x, z, r):
        out = []
        for gx in range(int((x - r) // G), int((x + r) // G) + 1):
            for gz in range(int((z - r) // G), int((z + r) // G) + 1): out += grid.get((gx, gz), [])
        return out
    photos = json.load(open(photos_path)); res = []
    for ph in photos:
        cam = ll_to_xz(hdr, *ph['ll'])
        if ph.get('obj'):
            ob = ll_to_xz(hdr, *ph['obj']); dx, dz = ob[0] - cam[0], ob[1] - cam[1]; D = math.hypot(dx, dz)
            if D < 3: continue
            hd = math.degrees(math.atan2(dx, -dz)) % 360
            if ph.get('heading') is not None and abs(((ph['heading'] - hd + 180) % 360) - 180) > 50: hd = ph['heading']   # bad obj point
            # subject point: the wall nearest the object location that faces the camera
            best = None
            for w in near(ob[0], ob[1], 25):
                gi, i, a, bb, mid, d, nr, L = w
                ex, ez = bb[0] - a[0], bb[1] - a[1]; t = max(0, min(1, ((ob[0] - a[0]) * ex + (ob[1] - a[1]) * ez) / (L * L)))
                px, pz = a[0] + ex * t, a[1] + ez * t; dist = math.hypot(ob[0] - px, ob[1] - pz)
                vx, vz = cam[0] - px, cam[1] - pz; vl = math.hypot(vx, vz) or 1
                face = (vx * nr[0] + vz * nr[1]) / vl
                if face < 0.35 or dist > 20: continue
                sc = dist - 6 * face - min(L, 20) * 0.15
                if best is None or sc < best[0]: best = (sc, w, (px, pz), face)
            if best:
                sc, w, hit, face = best; D = max(8.0, min(40.0, math.hypot(cam[0] - hit[0], cam[1] - hit[1])))
                hd = math.degrees(math.atan2(hit[0] - cam[0], -(hit[1] - cam[1]))) % 360
                res.append({'photo': ph['id'], 'gi': w[0], 'wall': w[1], 'hit': hit, 'heading': hd, 'dist': D, 'face': face, 'how': 'object'}); continue
        if ph.get('heading') is None: continue
        hd = ph['heading']; d = (math.sin(math.radians(hd)), -math.cos(math.radians(hd))); best = None
        for w in near(cam[0] + d[0] * 25, cam[1] + d[1] * 25, 30):
            gi, i, a, bb, mid, dd, nr, L = w
            ex, ez = bb[0] - a[0], bb[1] - a[1]; den = d[0] * ez - d[1] * ex
            if abs(den) < 1e-9: continue
            t = ((a[0] - cam[0]) * ez - (a[1] - cam[1]) * ex) / den; u = ((a[0] - cam[0]) * d[1] - (a[1] - cam[1]) * d[0]) / den
            face = -(d[0] * nr[0] + d[1] * nr[1])
            if t < 4 or t > 50 or u < 0 or u > 1 or face < 0.5: continue
            if best is None or t < best[0]: best = (t, w, (cam[0] + d[0] * t, cam[1] + d[1] * t), face)
        if best:
            t, w, hit, face = best
            res.append({'photo': ph['id'], 'gi': w[0], 'wall': w[1], 'hit': hit, 'heading': hd, 'dist': max(8.0, min(40.0, t)), 'face': face, 'how': 'heading'})
    json.dump(res, open(out, 'w'))
    print(len(photos), 'photos ->', len(res), 'wall matches,', len({r['gi'] for r in res}), 'buildings')

if __name__ == '__main__': main(*sys.argv[1:4])
